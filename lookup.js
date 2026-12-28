// The only two places the app talks to the internet.
import { MEALDB_KEY } from './config.js';

async function getJson(url, ms = 8000) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctl.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally { clearTimeout(timer); }
}

/** Open Food Facts: product name and brand for a barcode, or null if it isn't listed. */
export async function lookupProduct(code) {
  const data = await getJson(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=product_name,product_name_en,brands,quantity`);
  const p = data?.product;
  const name = (p?.product_name_en || p?.product_name || '').trim();
  return name ? { name, brand: String(p.brands || '').split(',')[0].trim() } : null;
}

const MEALDB = `https://www.themealdb.com/api/json/v1/${MEALDB_KEY}/`;

export async function mealsWith(name) {
  return (await getJson(`${MEALDB}filter.php?i=${encodeURIComponent(name.toLowerCase().replaceAll(' ', '_'))}`))?.meals ?? [];
}

export async function mealDetails(id) {
  const m = (await getJson(`${MEALDB}lookup.php?i=${encodeURIComponent(id)}`))?.meals?.[0];
  if (!m) return null;
  const items = [];
  for (let i = 1; i <= 20; i++) {
    const what = (m[`strIngredient${i}`] || '').trim();
    if (what) items.push(`${(m[`strMeasure${i}`] || '').trim()} ${what}`.trim());
  }
  return { name: m.strMeal, items, steps: String(m.strInstructions || '').split(/\r?\n+/).map((s) => s.trim()).filter((s) => s && !/^(step\s*)?\d+[.:]?$/i.test(s)), source: /^https?:\/\//.test(m.strSource || '') ? m.strSource : '' };
}
