import { SOON_DAYS } from './config.js';
import { MONTHS, todayIso, daysUntil, fromParts, formatDate } from './dates.js';
import { INGREDIENTS, guessIngredient } from './ingredients.js';
import { RECIPES } from './recipe-data.js';
import { shelf, expiring, stock, takeCans, findBatch } from './model.js';
import { rankRecipes, mergeSearches } from './match.js';
import { loadAll, saveAll } from './db.js';
import { makeBackup, readBackup } from './backup.js';
import { lookupProduct, mealsWith, mealDetails } from './lookup.js';
import { startScan, cameraProblem, loadReader } from './scanner.js';
import { normalize } from './barcode.js';

const $ = (s, el = document) => el.querySelector(s);
const sheet = $('#sheet'), view = $('#view');

// ---- Safe HTML: every value is escaped unless it came from html`` itself.
class Html extends String {}
const esc = (v) => (v instanceof Html ? v : Array.isArray(v) ? v.map(esc).join('') : v == null || v === false ? ''
  : String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`));
const html = (parts, ...vals) => new Html(parts.reduce((out, p, i) => out + esc(vals[i - 1]) + p));

const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const newId = () => crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;

// ---- State
let state = { products: [], batches: [] };
let tab = 'cans', search = '', picked = new Set(), online = null, deferredInstall = null;
let ready = false;
let saving = Promise.resolve();

/** Apply a change, show it, and store it. Storage problems are reported and the change is taken back. */
function commit(next, message, undoable = true) {
  const before = state;
  state = next;
  render();
  if (message) toast(message, undoable ? () => commit(before, 'Undone', false) : null);
  saving = saving.then(() => saveAll(next)).catch(() => {
    if (state === next) state = before;
    render();
    toast('That didn\'t save. Your phone may be out of storage.');
  });
  navigator.storage?.persist?.().catch(() => {});
}
const product = (id) => state.products.find((p) => p.id === id);
const without = (id) => state.batches.filter((b) => b.id !== id);
const withQty = (id, qty) => (qty > 0 ? state.batches.map((b) => (b.id === id ? { ...b, qty } : b)) : without(id));

// ---- Pieces
function canArt(date, group) {
  const g = group || '';
  if (!date) return html`<span class="can words ${g}" aria-hidden="true"><b>No</b><small>date</small></span>`;
  const d = daysUntil(date);
  if (d < 0) return html`<span class="can words ${g}" aria-hidden="true"><b>Past</b><small>date</small></span>`;
  if (d === 0) return html`<span class="can words ${g}" aria-hidden="true"><b>Today</b></span>`;
  const [n, unit] = d < 100 ? [d, d === 1 ? 'day' : 'days'] : d < 730 ? [Math.floor(d / 30.44), 'mos'] : [Math.floor(d / 365.25), 'yrs'];
  return html`<span class="can ${g}" aria-hidden="true"><b>${n}</b><small>${unit}</small></span>`;
}
const groupOf = (p) => INGREDIENTS[p.ingredient]?.group;
function when(b) {
  if (!b.date) return 'No date recorded';
  const d = daysUntil(b.date), date = formatDate(b.date, b.dayKnown);
  if (d < 0) return `Best by ${date}, ${plural(-d, 'day')} ago`;
  if (d === 0) return `Best by ${date}, today`;
  return `Best by ${date}`;
}

// ---- Screens
const screens = {
  cans() {
    const rows = shelf(state.products, state.batches);
    if (!rows.length) return html`${installNote()}<div class="empty"><h2>Your shelf is empty</h2>
      <p>Scan the barcode on a can, then enter the date printed on it. CanKeeper sorts your cans by what to use first.</p>
      <button class="btn" data-do="manual">Add a can without scanning</button></div>`;
    return html`${installNote()}
      <label class="field lead"><span>Find a can</span><input type="search" id="search" value="${search}" autocomplete="off" enterkeyhint="search"></label>
      <div id="can-list">${canList(rows)}</div>
      <p><button class="plain" data-do="manual">Add a can without scanning</button></p>`;
  },
  expiring() {
    const e = expiring(state.products, state.batches, todayIso(), SOON_DAYS);
    const soon = [...e.week, ...e.later].reduce((n, r) => n + r.batch.qty, 0);
    const list = (rows) => html`<ul class="shelves">${rows.map(({ batch, product: p }) => html`<li>
      <button class="open" data-do="product" data-id="${p.id}">${canArt(batch.date, groupOf(p))}<span class="what"><span class="name">${p.name}</span>
      <span class="soft small">${when(batch)}</span><span class="small">${plural(batch.qty, 'can')}</span></span></button>
      <button class="btn slim" data-do="use" data-id="${batch.id}" aria-label="Use one can of ${p.name}">Use one</button></li>`)}</ul>`;
    return html`
      ${soon ? html`<p class="lead">${plural(soon, 'can')} to use in the next ${SOON_DAYS} days.</p>
        <p class="lead"><a class="btn main" href="#recipes">Find recipes for ${soon === 1 ? 'it' : 'these'}</a></p>`
    : html`<div class="empty"><h2>Nothing expires in the next ${SOON_DAYS} days</h2><p>${state.batches.length ? 'Cans show up here as their dates get close.' : 'Scan your cans to start tracking their dates.'}</p></div>`}
      ${e.week.length > 0 && html`<section><h2 class="lead">Within a week</h2>${list(e.week)}</section>`}
      ${e.later.length > 0 && html`<section><h2 class="lead">8 to ${SOON_DAYS} days</h2>${list(e.later)}</section>`}
      ${e.past.length > 0 && html`<section><h2 class="lead">Past date</h2>
        <div class="note alert">Dates on most cans are about best quality. Throw out any can that is swollen, leaking, rusted or badly dented, whatever its date. Never use infant formula past its date.</div>${list(e.past)}</section>`}`;
  },
  recipes() {
    const s = stock(state.products, state.batches, todayIso(), SOON_DAYS);
    const soon = Object.keys(s).filter((id) => s[id].soon).sort((a, b) => s[a].days - s[b].days);
    picked = new Set([...picked].filter((id) => soon.includes(id)));
    if (!soon.length) {
      const e = expiring(state.products, state.batches, todayIso(), SOON_DAYS);
      const unmatched = [...e.week, ...e.later];
      return html`<div class="empty"><h2>No expiring cans to cook with yet</h2>
        <p>${unmatched.length ? 'Some cans expire soon, but CanKeeper doesn\'t know what to cook them as. Open one and choose what it counts as in recipes.' : `Recipes appear here when a can is within ${SOON_DAYS} days of its date.`}</p>
        ${unmatched.length > 0 && html`<a class="btn" href="#expiring">See expiring cans</a>`}</div>`;
    }
    const matches = rankRecipes(RECIPES, s).filter((m) => [...picked].every((id) => m.slots.some((x) => x.id === id && x.soon)));
    return html`<p class="lead">Recipes that use the most expiring cans come first. Tap a food to see only recipes that use it.</p>
      <div class="chips" role="group" aria-label="Expiring foods">${soon.map((id) => html`<button class="chip" data-do="pick" data-id="${id}" aria-pressed="${picked.has(id)}">${INGREDIENTS[id].label}</button>`)}</div>
      ${matches.length ? html`<ul class="recipes">${matches.map(recipeCard)}</ul>` : html`<p class="lead">No built-in recipe uses ${picked.size > 1 ? 'all of those together' : 'that can'}. Try the online search below.</p>`}
      <section><h2 class="lead">More from the web</h2>${onlineSection(soon)}</section>`;
  },
};
const TITLES = { cans: 'Cans', expiring: 'Expiring soon', recipes: 'Recipes' };

function canList(rows = shelf(state.products, state.batches)) {
  const q = search.trim().toLowerCase();
  const hits = q ? rows.filter((r) => `${r.product.name} ${r.product.brand} ${r.product.code}`.toLowerCase().includes(q)) : rows;
  if (!hits.length) return html`<p class="lead">No cans match “${search}”.</p>`;
  return html`<ul class="shelves">${hits.map(({ product: p, batches, qty }) => html`<li>
    <button class="open" data-do="product" data-id="${p.id}">${canArt(batches[0].date, groupOf(p))}<span class="what"><span class="name">${p.name}</span>
    ${p.brand && html`<span class="soft small">${p.brand}</span>`}<span class="soft small">${when(batches[0])}${batches.length > 1 && `, plus ${plural(batches.length - 1, 'other date')}`}</span></span>
    <span class="count" aria-label="${plural(qty, 'can')}">×${qty}</span></button></li>`)}</ul>`;
}

function installNote() {
  if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) return '';
  try { if (localStorage.getItem('hide-install')) return ''; } catch { /* storage blocked */ }
  const ios = /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (!ios && !deferredInstall) return '';
  return html`<div class="note"><p><strong>Install CanKeeper first.</strong> ${ios
    ? 'In Safari, tap Share, then Add to Home Screen. The installed app keeps its own list, so install it before you add cans.'
    : 'It opens like any other app and works without a connection.'}</p>
    ${!ios && html`<button class="plain" data-do="install">Install</button>`}<button class="plain" data-do="hide-install">Not now</button></div>`;
}

const tag = (id) => html`<span class="tag ${INGREDIENTS[id].group}">${INGREDIENTS[id].label}</span>`;
function recipeCard(m) {
  const missing = m.missing.map((x) => INGREDIENTS[x.id ?? x.slot.any[0]].label.toLowerCase());
  return html`<li><button class="recipe" data-do="recipe" data-id="${m.recipe.id}"><h3>${m.recipe.name}</h3>
    <span>Uses ${plural(m.soonCans, 'expiring can')}</span><span class="uses">${m.slots.filter((x) => x.soon).map((x) => tag(x.id))}</span>
    <span class="soft small">${m.recipe.minutes} minutes, serves ${m.recipe.serves}. ${missing.length ? `You'd still need: ${missing.join(', ')}.` : 'You have every can it needs.'}</span></button></li>`;
}

function onlineSection(soon) {
  const key = soon.join();
  if (online?.key !== key) online = null;
  if (!online) return html`<p class="lead soft">Search TheMealDB for recipes using your expiring foods. Only the food names are sent.</p><button class="btn" data-do="online">Find more online</button>`;
  if (online.busy) return html`<p>Searching…</p>`;
  if (online.error) return html`<p class="lead">${online.error}</p><button class="btn" data-do="online">Try again</button>`;
  const hits = online.meals.filter((m) => [...picked].every((id) => m.uses.includes(id))).slice(0, 15);
  if (!hits.length) return html`<p>TheMealDB has no recipes for ${picked.size ? 'that selection' : 'these foods'}.</p>`;
  return html`<p class="lead soft">From TheMealDB. These often assume fresh or dried food, so adjust amounts and cooking times for canned.</p>
    <ul class="recipes">${hits.map((m) => html`<li><button class="recipe" data-do="meal" data-id="${m.id}"><h3>${m.name}</h3><span class="uses">${m.uses.map(tag)}</span></button></li>`)}</ul>`;
}

function render() {
  if (!ready) return;
  $('#title').textContent = TITLES[tab];
  document.title = `${TITLES[tab]} | CanKeeper`;
  document.querySelectorAll('[data-tab]').forEach((a) => (a.dataset.tab === tab ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  view.innerHTML = screens[tab]();
  const e = expiring(state.products, state.batches, todayIso(), SOON_DAYS);
  const n = [...e.week, ...e.later].reduce((t, r) => t + r.batch.qty, 0);
  $('#badge').hidden = !n;
  $('#badge').innerHTML = n ? html`${n}` : '';
}

let toastTimer;
function toast(text, undo) {
  // Inside an open sheet the page behind is inert, so the message has to live in the sheet.
  const box = $('#toast');
  (sheet.open ? sheet : document.body).append(box);
  box.innerHTML = html`<div><span>${text}</span>${undo && html`<button>Undo</button>`}</div>`;
  if (undo) $('button', box).onclick = () => { box.innerHTML = ''; undo(); if (sheet.open) closeSheet(); };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.innerHTML = ''; }, undo ? 7000 : 4500);
}

// ---- Sheets
let onClose = null;
function openSheet(title, body) {
  onClose?.(); onClose = null;
  document.body.append($('#toast'));
  sheet.innerHTML = html`<div class="sheet"><header><h2 id="sheet-title" tabindex="-1">${title}</h2><button class="plain" data-do="close">Close</button></header>${body}</div>`;
  if (!sheet.open) sheet.showModal();
  sheet.scrollTop = 0;
  $('#sheet-title').focus({ preventScroll: true });
}
const closeSheet = () => sheet.close();
sheet.addEventListener('close', () => { onClose?.(); onClose = null; document.body.append($('#toast')); sheet.innerHTML = ''; });
sheet.addEventListener('click', (e) => { if (e.target === sheet) closeSheet(); });

async function scanSheet() {
  openSheet('Scan a can', html`<div class="stack"><div class="camera"><video playsinline muted autoplay></video><button class="btn slim" id="torch" hidden aria-pressed="false">Light</button></div>
    <p id="scan-help">Hold the can's barcode inside the box, about 6 inches away. Turn the can so the bars look flat.</p>
    <form id="code-form" class="row"><label class="field grow"><span>Or type the barcode</span><input type="text" id="code" inputmode="numeric" autocomplete="off"></label><button class="btn slim">Look up</button></form>
    <p class="error" id="code-error" role="alert"></p>
    <button class="btn" data-do="manual">No barcode</button></div>`);
  let ctl = null, closed = false;
  onClose = () => { closed = true; ctl?.stop(); };
  $('#code-form').onsubmit = (e) => {
    e.preventDefault();
    const code = normalize($('#code').value);
    if (code) addSheet(code);
    else $('#code-error').textContent = 'That number isn\'t a complete barcode. Type every digit, including the small ones at each end.';
  };
  const c = await startScan($('video', sheet), (code) => { if (!closed) { navigator.vibrate?.(60); addSheet(code); } }, (err) => {
    if (closed) return;
    $('.camera', sheet).hidden = true;
    $('#scan-help').textContent = cameraProblem(err);
  });
  ctl = c;
  if (closed) { c.stop(); return; }
  if (c.torch) {
    const b = $('#torch');
    b.hidden = false;
    b.onclick = () => { const on = b.getAttribute('aria-pressed') !== 'true'; c.torch(on).then(() => b.setAttribute('aria-pressed', on)).catch(() => { b.hidden = true; }); };
  }
}

const stepper = (qty) => html`<div class="step"><button type="button" data-step="-1" aria-label="One fewer">−</button><output id="qty">${qty}</output><button type="button" data-step="1" aria-label="One more">+</button></div>`;
const ingredientSelect = (value) => html`<label class="field"><span>Counts as, in recipes</span><select id="f-ing"><option value="">Not used in recipes</option>
  ${Object.values(INGREDIENTS).sort((a, b) => a.label.localeCompare(b.label)).map((i) => html`<option value="${i.id}" ${i.id === value && 'selected'}>${i.label}</option>`)}</select></label>`;

function dateFields(b) {
  const [y, m, d] = b?.date ? b.date.split('-').map(Number) : [];
  const day = b?.dayKnown ? d : 0;
  const now = new Date().getFullYear(), from = Math.min(now - 5, y || now);
  const years = Array.from({ length: now + 11 - from }, (_, i) => from + i);
  const opt = (v, label, on) => html`<option value="${v}" ${on && 'selected'}>${label}</option>`;
  return html`<fieldset><legend>Date printed on the can</legend><div class="date">
    <select id="f-month" aria-label="Month">${opt('', 'Month', !m)}${MONTHS.map((n, i) => opt(i + 1, `${i + 1} ${n}`, m === i + 1))}</select>
    <select id="f-day" aria-label="Day">${opt('0', 'No day', !day)}${Array.from({ length: 31 }, (_, i) => opt(i + 1, i + 1, day === i + 1))}</select>
    <select id="f-year" aria-label="Year">${opt('', 'Year', !y)}${years.map((n) => opt(n, n, y === n))}</select></div>
    <p class="small soft" id="date-says">If the can shows only a month and year, leave the day as “No day”.</p>
    <label class="check"><input type="checkbox" id="f-undated" ${b && !b.date && 'checked'}> No date I can read</label></fieldset>`;
}
function readDate() {
  if ($('#f-undated').checked) return { date: null, dayKnown: true };
  const m = +$('#f-month').value, d = +$('#f-day').value, y = +$('#f-year').value;
  if (!m || !y) return { error: 'Choose the month and year printed on the can, or tick “No date I can read”.' };
  const date = fromParts(y, m, d);
  return date ? { date, dayKnown: d > 0 } : { error: `${MONTHS[m - 1]} ${y} doesn't have a day ${d}. Check the date on the can.` };
}
function wireDate() {
  const says = $('#date-says'), first = says.textContent;
  const update = () => {
    const off = $('#f-undated').checked;
    ['#f-month', '#f-day', '#f-year'].forEach((s) => { $(s).disabled = off; });
    const r = readDate();
    $('#form-error').textContent = '';
    if (off) { says.textContent = 'You can add a date later. Until then this can won\'t appear under Expiring.'; return; }
    if (!r.date) { says.textContent = first; return; }
    const n = daysUntil(r.date);
    says.textContent = `${formatDate(r.date)}: ${n < 0 ? `${plural(-n, 'day')} ago` : n === 0 ? 'today' : `${plural(n, 'day')} from now`}.`;
  };
  ['#f-month', '#f-day', '#f-year', '#f-undated'].forEach((s) => $(s).addEventListener('change', update));
  update();
}
function wireStepper() {
  sheet.querySelectorAll('[data-step]').forEach((b) => { b.onclick = () => { const o = $('#qty'); o.textContent = Math.min(999, Math.max(1, +o.textContent + +b.dataset.step)); }; });
}

/** Add cans: from a scan (code), typed in by hand (no code), or more of something already listed (productId). */
async function addSheet(code, productId) {
  const known = productId ? product(productId) : code && state.products.find((p) => p.code === code);
  openSheet(known ? 'Add cans' : 'Add a can', html`<form id="add" class="stack">
    <p id="look" role="status">${known ? '' : code ? 'Looking up this barcode…' : ''}</p>
    ${known ? html`<div class="row">${canArt(null, groupOf(known))}<div class="grow"><span class="name">${known.name}</span><span class="soft small">${known.brand}</span></div></div>` : html`
      <label class="field"><span>Name</span><input type="text" id="f-name" autocomplete="off" maxlength="120"></label>
      <label class="field"><span>Brand (optional)</span><input type="text" id="f-brand" autocomplete="off" maxlength="80"></label>${ingredientSelect('')}`}
    ${dateFields()}
    <div class="row"><span class="grow name">How many with this date</span>${stepper(1)}</div>
    <p class="error" id="form-error" role="alert"></p>
    <div class="actions"><button class="btn main" value="scan">Save and scan next</button><button class="btn" value="done">Save</button></div></form>`);
  if (known) $('#look').remove();
  wireDate(); wireStepper();

  const form = $('#add');
  let touchedIng = false;
  if (!known) {
    if (!code) $('#look').remove();
    $('#f-ing').onchange = () => { touchedIng = true; };
    $('#f-name').oninput = () => { if (!touchedIng) $('#f-ing').value = guessIngredient($('#f-name').value) ?? ''; };
  }
  form.onsubmit = (e) => {
    e.preventDefault();
    const err = (t, el) => { $('#form-error').textContent = t; el?.focus(); };
    const name = known ? known.name : $('#f-name').value.trim();
    if (!name) return err('Enter a name for this can.', $('#f-name'));
    const d = readDate();
    if (d.error) return err(d.error);
    const qty = +$('#qty').textContent;
    const p = known || { id: newId(), code: code || '', name, brand: $('#f-brand').value.trim(), ingredient: $('#f-ing').value || null };
    const same = findBatch(state.batches, p.id, d.date, d.dayKnown);
    const batches = same ? withQty(same.id, Math.min(999, same.qty + qty)) : [...state.batches, { id: newId(), productId: p.id, date: d.date, dayKnown: d.dayKnown, qty, addedAt: Date.now() }];
    const again = e.submitter?.value === 'scan';
    if (again) scanSheet(); else closeSheet();
    commit({ products: known ? state.products : [...state.products, p], batches }, `Added ${plural(qty, 'can')} of ${name}`);
  };

  if (!known && code) {
    let text;
    try {
      const found = await lookupProduct(code);
      if (!form.isConnected) return;
      if (found) {
        if (!$('#f-name').value) { $('#f-name').value = found.name; $('#f-name').oninput(); }
        if (!$('#f-brand').value) $('#f-brand').value = found.brand;
        text = 'Found on Open Food Facts. Check that the name matches your can.';
      } else text = 'This barcode isn\'t in Open Food Facts yet. Type the name once and CanKeeper will remember it.';
    } catch { text = navigator.onLine ? 'The product lookup didn\'t respond. Type the name and CanKeeper will remember it.' : 'You\'re offline. Type the name and CanKeeper will remember it.'; }
    if (form.isConnected) $('#look').textContent = text;
  }
}

function productSheet(id) {
  const p = product(id), row = p && shelf([p], state.batches)[0];
  if (!row) return closeSheet();
  openSheet(p.name, html`<div class="stack"><p class="soft">${[p.brand, p.ingredient ? `Counts as ${INGREDIENTS[p.ingredient].label.toLowerCase()} in recipes` : 'Not used in recipes'].filter(Boolean).join('. ')}</p>
    <div>${row.batches.map((b) => html`<div class="batch"><div class="row"><span class="grow"><strong>${plural(b.qty, 'can')}</strong><br><span class="soft">${when(b)}</span></span>
      <button class="btn slim" data-do="use" data-id="${b.id}">Use one</button><button class="btn slim" data-do="batch" data-id="${b.id}">Edit</button></div></div>`)}</div>
    <div class="actions"><button class="btn main" data-do="more" data-id="${p.id}">Add more cans</button><button class="btn" data-do="edit-product" data-id="${p.id}">Edit name or recipe type</button></div></div>`);
}

function batchSheet(id) {
  const b = state.batches.find((x) => x.id === id), p = product(b.productId);
  openSheet(p.name, html`<form id="edit" class="stack">${dateFields(b)}<div class="row"><span class="grow name">How many with this date</span>${stepper(b.qty)}</div>
    <p class="error" id="form-error" role="alert"></p><div class="actions"><button class="btn main">Save changes</button><button type="button" class="btn danger" data-do="remove" data-id="${id}">Remove ${b.qty === 1 ? 'this can' : `these ${b.qty} cans`}</button></div></form>`);
  wireDate(); wireStepper();
  $('#edit').onsubmit = (e) => {
    e.preventDefault();
    const d = readDate();
    if (d.error) { $('#form-error').textContent = d.error; return; }
    const qty = +$('#qty').textContent;
    const same = findBatch(without(id), p.id, d.date, d.dayKnown);
    const batches = same ? without(id).map((x) => (x.id === same.id ? { ...x, qty: Math.min(999, x.qty + qty) } : x))
      : state.batches.map((x) => (x.id === id ? { ...x, date: d.date, dayKnown: d.dayKnown, qty } : x));
    closeSheet();
    commit({ ...state, batches }, 'Changes saved');
  };
}

function editProductSheet(id) {
  const p = product(id);
  openSheet('Edit can', html`<form id="edit" class="stack"><label class="field"><span>Name</span><input type="text" id="f-name" value="${p.name}" maxlength="120" autocomplete="off"></label>
    <label class="field"><span>Brand (optional)</span><input type="text" id="f-brand" value="${p.brand}" maxlength="80" autocomplete="off"></label>${ingredientSelect(p.ingredient)}
    <p class="error" id="form-error" role="alert"></p><button class="btn main">Save changes</button></form>`);
  $('#edit').onsubmit = (e) => {
    e.preventDefault();
    const name = $('#f-name').value.trim();
    if (!name) { $('#form-error').textContent = 'Enter a name for this can.'; return; }
    const next = { ...p, name, brand: $('#f-brand').value.trim(), ingredient: $('#f-ing').value || null };
    closeSheet();
    commit({ ...state, products: state.products.map((x) => (x.id === id ? next : x)) }, 'Changes saved');
  };
}

function recipeSheet(id) {
  const m = rankRecipes(RECIPES, stock(state.products, state.batches, todayIso(), SOON_DAYS)).find((x) => x.recipe.id === id);
  if (!m) return;
  const r = m.recipe;
  openSheet(r.name, html`<div class="stack"><p class="soft">${r.minutes} minutes, serves ${r.serves}</p>
    <h3>From your shelf</h3><ul class="items">${m.slots.map((x) => html`<li class="${!x.short && 'have'}">${x.slot.text}${x.id && x.slot.any.length > 1 && html` <span class="soft">You have ${INGREDIENTS[x.id].label.toLowerCase()}.</span>`}
      ${x.short > 0 && !x.slot.optional && html` <strong>${x.id ? `You're ${plural(x.short, 'can')} short.` : 'Not on your shelf.'}</strong>`}</li>`)}</ul>
    <h3>Also needed</h3><ul class="items">${r.also.map((t) => html`<li>${t}</li>`)}</ul>
    <h3>Steps</h3><ol class="steps">${r.steps.map((t) => html`<li>${t}</li>`)}</ol>
    <button class="btn main" id="made">I made this</button></div>`);
  $('#made').onclick = () => madeSheet(r.name, m.slots.filter((x) => x.id).map((x) => ({ id: x.id, n: Math.min(x.need, x.need - x.short), on: x.soon > 0 || !x.slot.optional })));
}

function madeSheet(name, cans) {
  openSheet('Which cans did you use?', html`<form id="made-form" class="stack"><p>${name}</p><div>${cans.map((c, i) => html`<label class="check"><input type="checkbox" value="${i}" ${c.on && 'checked'}> ${INGREDIENTS[c.id].label}, ${plural(c.n, 'can')}</label>`)}</div>
    <p class="soft small">CanKeeper takes the cans with the soonest dates.</p><button class="btn main">Take these off my shelf</button></form>`);
  $('#made-form').onsubmit = (e) => {
    e.preventDefault();
    let batches = state.batches, n = 0;
    for (const box of sheet.querySelectorAll('input:checked')) {
      const c = cans[box.value];
      for (const t of takeCans(state.products, batches, c.id, c.n, todayIso())) {
        n += t.qty;
        batches = batches.map((b) => (b.id === t.id ? { ...b, qty: b.qty - t.qty } : b)).filter((b) => b.qty > 0);
      }
    }
    closeSheet();
    if (n) commit({ ...state, batches }, `Used ${plural(n, 'can')}`);
  };
}

async function searchOnline() {
  const s = stock(state.products, state.batches, todayIso(), SOON_DAYS);
  const soon = Object.keys(s).filter((id) => s[id].soon).sort((a, b) => s[a].days - s[b].days);
  const mine = online = { key: soon.join(), busy: true };
  render();
  const jobs = soon.slice(0, 10).flatMap((id) => INGREDIENTS[id].mealdb.map((name) => ({ id, name })));
  const done = await Promise.allSettled(jobs.map((j) => mealsWith(j.name)));
  if (online !== mine) return;
  mine.busy = false;
  if (jobs.length && done.every((r) => r.status === 'rejected')) mine.error = navigator.onLine ? 'TheMealDB didn\'t respond.' : 'You\'re offline. The recipes above still work.';
  else mine.meals = mergeSearches(done.flatMap((r, i) => (r.status === 'fulfilled' ? [{ ingredient: jobs[i].id, meals: r.value }] : [])));
  if (tab === 'recipes') render();
}

async function mealSheet(id) {
  const uses = online?.meals.find((m) => m.id === id);
  openSheet(uses.name, html`<p id="meal" role="status">Loading the recipe…</p>`);
  const box = $('#meal');
  let m = null;
  try { m = await mealDetails(id); } catch { /* shown below */ }
  if (!box.isConnected) return;
  if (!m) { box.textContent = 'This recipe didn\'t load. Check your connection and try again.'; return; }
  box.outerHTML = html`<div class="stack"><div class="uses chips">${uses.uses.map(tag)}</div><h3>Ingredients</h3><ul class="items">${m.items.map((t) => html`<li>${t}</li>`)}</ul>
    <h3>Steps</h3><ol class="steps">${m.steps.map((t) => html`<li>${t}</li>`)}</ol>
    <p class="soft small">Recipe from TheMealDB.${m.source && html` <a href="${m.source}" target="_blank" rel="noopener noreferrer">Original recipe</a>`}</p>
    <button class="btn main" id="made">I made this</button></div>`;
  $('#made').onclick = () => madeSheet(m.name, uses.uses.map((i) => ({ id: i, n: 1, on: true })));
}

function settingsSheet() {
  openSheet('Settings', html`<div class="stack"><h3>Backup</h3><p>Your list is stored only on this phone. Save a backup now and then, or use one to move your list to another phone.</p>
    <div class="actions"><button class="btn main" id="export">Save a backup</button><label class="btn" id="import-label">Restore a backup<input type="file" id="import" accept=".json,application/json" hidden></label></div>
    <p class="error" id="form-error" role="alert"></p>
    <h3>About dates</h3><p>When a can shows only a month and year, CanKeeper counts it as good through the last day of that month.</p>
    <h3>Credits</h3><p class="small soft">Product names from Open Food Facts, under the Open Database License. Online recipes from TheMealDB. Barcode reading by ZXing-C++ and zxing-wasm. Looking up a new barcode sends only its number.</p></div>`);
  $('#export').onclick = async () => {
    const file = new File([makeBackup(state)], `cankeeper-backup-${todayIso()}.json`, { type: 'application/json' });
    if (navigator.canShare?.({ files: [file] }) && matchMedia('(pointer: coarse)').matches) {
      try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  };
  $('#import-label').tabIndex = 0;
  $('#import-label').setAttribute('role', 'button');
  $('#import-label').onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('#import').click(); } };
  $('#import').onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const b = readBackup(await file.text());
      const n = b.batches.reduce((t, x) => t + x.qty, 0), had = state.batches.reduce((t, x) => t + x.qty, 0);
      openSheet('Restore this backup?', html`<div class="stack"><p>The backup has ${plural(n, 'can')}. It replaces the ${plural(had, 'can')} on this phone now.</p>
        ${b.skipped > 0 && html`<p class="error">${plural(b.skipped, 'entry', 'entries')} in the file can't be read and will be left out.</p>`}
        <div class="actions"><button class="btn main" id="replace">Replace my list</button><button class="btn" data-do="close">Keep my list</button></div></div>`);
      $('#replace').onclick = () => { closeSheet(); commit({ products: b.products, batches: b.batches }, 'Backup restored'); };
    } catch (err) { $('#form-error').textContent = err.message; }
  };
}

// ---- Actions
const actions = {
  scan: scanSheet, settings: settingsSheet, close: closeSheet, online: searchOnline,
  manual: () => addSheet(null), more: (id) => addSheet(null, id),
  product: productSheet, batch: batchSheet, recipe: recipeSheet, meal: mealSheet, 'edit-product': editProductSheet,
  use(id) {
    const b = state.batches.find((x) => x.id === id);
    if (!b) return;
    commit({ ...state, batches: withQty(id, b.qty - 1) }, `Used one can of ${product(b.productId).name}`);
    if (sheet.open) { productSheet(b.productId); if (sheet.open) sheet.append($('#toast')); }
  },
  remove(id) {
    const b = state.batches.find((x) => x.id === id);
    closeSheet();
    commit({ ...state, batches: without(id) }, `Removed ${plural(b.qty, 'can')}`);
  },
  pick(id) { picked.has(id) ? picked.delete(id) : picked.add(id); render(); $(`[data-do=pick][data-id="${id}"]`)?.focus(); },
  async install() { const p = deferredInstall; deferredInstall = null; await p?.prompt(); render(); },
  'hide-install'() { try { localStorage.setItem('hide-install', '1'); } catch { /* storage blocked */ } $('.note')?.remove(); },
};
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-do]');
  if (el && ready) actions[el.dataset.do](el.dataset.id);
});
view.addEventListener('input', (e) => { if (e.target.id === 'search') { search = e.target.value; $('#can-list').innerHTML = canList(); } });

function route() {
  const next = location.hash.slice(1);
  tab = screens[next] ? next : 'cans';
  if (sheet.open) closeSheet();
  render();
  scrollTo(0, 0);
}
addEventListener('hashchange', route);
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredInstall = e; if (tab === 'cans' && !search) render(); });

// Refresh the day counts when the app is reopened on a later day, and never leave the camera on in the background.
let shownDay = todayIso();
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if ($('video', sheet)) closeSheet(); return; }
  if (shownDay !== todayIso()) { shownDay = todayIso(); render(); }
});

try {
  state = await loadAll();
  ready = true;
  route();
  setTimeout(() => loadReader().catch(() => {}), 1500);
} catch {
  view.innerHTML = html`<div class="note alert">CanKeeper can't open its storage. Turn off private browsing, then reopen the app.</div>`;
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
