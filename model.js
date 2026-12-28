// Pure inventory logic: no storage and no screen code, so it can be tested on its own.
//   product: { id, code, name, brand, ingredient }
//   batch:   { id, productId, date, dayKnown, qty, addedAt }   one batch = same product, same date
import { daysUntil } from './dates.js';

export const byDate = (a, b) => (a.date || '9999').localeCompare(b.date || '9999') || a.addedAt - b.addedAt;

export function status(date, today, soonDays) {
  if (!date) return 'undated';
  const d = daysUntil(date, today);
  return d < 0 ? 'past' : d <= soonDays ? 'soon' : 'ok';
}

/** The batch these cans belong in, if one with the same product and printed date exists. */
export function findBatch(batches, productId, date, dayKnown) {
  return batches.find((b) => b.productId === productId && b.date === date && (!date || b.dayKnown === dayKnown));
}

/** One entry per product that has cans, soonest date first. */
export function shelf(products, batches) {
  const map = new Map(products.map((p) => [p.id, { product: p, batches: [], qty: 0 }]));
  for (const b of batches) {
    const row = map.get(b.productId);
    if (row && b.qty > 0) { row.batches.push(b); row.qty += b.qty; }
  }
  const rows = [...map.values()].filter((r) => r.batches.length);
  rows.forEach((r) => r.batches.sort(byDate));
  return rows.sort((a, b) => byDate(a.batches[0], b.batches[0]) || a.product.name.localeCompare(b.product.name));
}

/** Batches split for the Expiring tab. */
export function expiring(products, batches, today, soonDays) {
  const name = new Map(products.map((p) => [p.id, p]));
  const out = { past: [], week: [], later: [] };
  for (const b of [...batches].sort(byDate)) {
    if (!b.date || b.qty < 1 || !name.has(b.productId)) continue;
    const d = daysUntil(b.date, today);
    const row = { batch: b, product: name.get(b.productId), days: d };
    if (d < 0) out.past.push(row);
    else if (d <= 7) out.week.push(row);
    else if (d <= soonDays) out.later.push(row);
  }
  return out;
}

/** Cans on hand per recipe ingredient: { id: { soon, total, days } }. Past-date cans are left out. */
export function stock(products, batches, today, soonDays) {
  const kind = new Map(products.map((p) => [p.id, p.ingredient]));
  const out = {};
  for (const b of batches) {
    const id = kind.get(b.productId);
    const s = status(b.date, today, soonDays);
    if (!id || b.qty < 1 || s === 'past') continue;
    const row = (out[id] ??= { soon: 0, total: 0, days: Infinity });
    row.total += b.qty;
    if (s === 'soon') { row.soon += b.qty; row.days = Math.min(row.days, daysUntil(b.date, today)); }
  }
  return out;
}

/** Which batches to take `n` cans of an ingredient from: soonest date first, never past-date cans. */
export function takeCans(products, batches, ingredient, n, today) {
  const ids = new Set(products.filter((p) => p.ingredient === ingredient).map((p) => p.id));
  const taken = [];
  for (const b of [...batches].sort(byDate)) {
    if (n < 1) break;
    if (!ids.has(b.productId) || b.qty < 1 || (b.date && daysUntil(b.date, today) < 0)) continue;
    const k = Math.min(n, b.qty);
    taken.push({ id: b.id, qty: k });
    n -= k;
  }
  return taken;
}
