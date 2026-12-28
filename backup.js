import { isIsoDate } from './dates.js';
import { INGREDIENTS } from './ingredients.js';

export const makeBackup = ({ products, batches }) => JSON.stringify({ app: 'can-keeper', version: 1, products, batches }, null, 1);

/** Read a backup file, keeping only well-formed rows. Throws if it isn't one of ours. */
export function readBackup(text) {
  let raw;
  try { raw = JSON.parse(text); } catch { throw new Error('That file isn\'t a CanKeeper backup.'); }
  if (raw?.app !== 'can-keeper' || !Array.isArray(raw.products) || !Array.isArray(raw.batches)) throw new Error('That file isn\'t a CanKeeper backup.');
  const str = (v, max = 200) => (typeof v === 'string' ? v.slice(0, max) : '');
  const products = raw.products.filter((p) => p && str(p.id) && str(p.name)).map((p) => ({
    id: str(p.id), code: str(p.code), name: str(p.name), brand: str(p.brand),
    ingredient: Object.hasOwn(INGREDIENTS, p.ingredient) ? p.ingredient : null,
  }));
  const ids = new Set(products.map((p) => p.id));
  const batches = raw.batches.filter((b) => b && str(b.id) && ids.has(b.productId) && Number.isInteger(b.qty) && b.qty > 0 && (b.date === null || isIsoDate(b.date)))
    .map((b) => ({ id: str(b.id), productId: b.productId, date: b.date, dayKnown: b.dayKnown !== false, qty: Math.min(b.qty, 999), addedAt: Number(b.addedAt) || 0 }));
  return { products, batches, skipped: raw.products.length + raw.batches.length - products.length - batches.length };
}
