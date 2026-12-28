import test from 'node:test';
import assert from 'node:assert/strict';
import { daysUntil, fromParts, formatDate, isIsoDate } from '../js/dates.js';
import { normalize, expandUpcE } from '../js/barcode.js';
import { guessIngredient, INGREDIENTS } from '../js/ingredients.js';
import { expiring, shelf, stock, takeCans, findBatch } from '../js/model.js';
import { rankRecipes, mergeSearches } from '../js/match.js';
import { RECIPES } from '../js/recipe-data.js';
import { makeBackup, readBackup } from '../js/backup.js';

const today = '2026-12-28';
const P = (id, ingredient, name = id) => ({ id, code: '', name, brand: '', ingredient });
const B = (id, productId, date, qty = 1, addedAt = 0) => ({ id, productId, date, dayKnown: true, qty, addedAt });

test('dates', () => {
  assert.equal(fromParts(2027, 2, 0), '2027-02-28');
  assert.equal(fromParts(2028, 2, 0), '2028-02-29');
  assert.equal(fromParts(2027, 2, 30), null);
  assert.equal(daysUntil('2027-01-27', today), 30);
  assert.equal(daysUntil('2026-12-27', today), -1);
  assert.equal(daysUntil('2027-03-15', '2027-03-13'), 2); // across the clock change
  assert.equal(formatDate('2027-11-30', false), 'Nov 2027');
  assert.ok(!isIsoDate('2027-13-01') && !isIsoDate('2027-02-29') && isIsoDate('2028-02-29'));
});

test('barcodes', () => {
  assert.equal(normalize('036000291452'), '0036000291452');
  assert.equal(normalize('0036000291452'), '0036000291452');
  assert.equal(normalize('036000291453'), null);
  assert.equal(expandUpcE('01234565'), '012345000065');
  assert.equal(normalize('01234565', 'UPCE'), '0012345000065');
  assert.equal(normalize('96385074', 'EAN8'), '96385074');
  assert.equal(normalize('123'), null);
});

test('product names map to the right ingredient', () => {
  const cases = {
    'Low Sodium Black Beans': 'black-beans', 'Dark Red Kidney Beans': 'kidney-beans', 'White Kidney Beans': 'white-beans',
    'Garbanzo Beans (Chick Peas)': 'chickpeas', 'Vegetarian Baked Beans': 'baked-beans', 'Pork & Beans in tomato sauce': 'baked-beans',
    'Refried Pinto Beans': 'refried-beans', 'Petite Diced Tomatoes': 'diced-tomatoes', 'Diced Tomatoes & Green Chilies': 'diced-tomatoes',
    'Tomato Sauce': 'tomato-sauce', 'Tomato Paste': 'tomato-paste', 'Whole Kernel Sweet Corn': 'corn', 'Cream Style Sweet Corn': 'creamed-corn',
    'Corned Beef': 'corned-beef', 'Corned Beef Hash': null, 'Cut Green Beans': 'green-beans', 'Chunk Light Tuna in Water': 'tuna',
    'Chicken of the Sea Chunk Light Tuna': 'tuna', 'Pineapple Chunks in 100% Pineapple Juice': 'pineapple', 'Pineapple Juice': null,
    'Sliced Peaches in Heavy Syrup': 'peaches', 'Tomato Soup': null, 'Chicken Noodle Soup': null, 'Condensed Cream of Mushroom Soup': 'cream-of-mushroom',
    'Cream of Chicken Soup': 'cream-of-chicken', 'Chicken Broth': 'broth', 'Coconut Milk': 'coconut-milk', 'Coconut Water': null,
    '100% Pure Pumpkin': 'pumpkin', 'Pumpkin Pie Mix': null, 'Black-Eyed Peas': null, 'Sweet Peas': 'peas', 'Tuna Dinner Cat Food': null,
    'Sardines in Olive Oil': 'sardines', 'Evaporated Milk': 'evaporated-milk', 'Sweetened Condensed Milk': 'condensed-milk',
    'Peas & Carrots': 'mixed-vegetables', 'Chicken & Dumplings': null, 'Water Chestnuts': 'water-chestnuts', 'Spaghetti Rings': null, '': null,
  };
  for (const [name, want] of Object.entries(cases)) assert.equal(guessIngredient(name), want, name);
});

test('30-day window includes day 0 and day 30, and past dates are kept apart', () => {
  const products = [P('a', 'corn')];
  const r = expiring(products, [B('1', 'a', '2026-12-27'), B('2', 'a', today), B('3', 'a', '2027-01-04'), B('4', 'a', '2027-01-05'), B('5', 'a', '2027-01-27'), B('6', 'a', '2027-01-28'), B('7', 'a', null)], today, 30);
  const ids = (k) => r[k].map((x) => x.batch.id).join();
  assert.deepEqual([ids('past'), ids('week'), ids('later')], ['1', '2,3', '4,5']);
});

test('shelf, batches and using the oldest can first', () => {
  const products = [P('a', 'corn'), P('b', 'corn'), P('c', null)];
  const batches = [B('1', 'a', '2027-06-01', 2), B('2', 'a', '2027-01-10', 1), B('3', 'b', '2027-02-01', 1), B('4', 'b', '2026-12-01', 5), B('5', 'c', null)];
  assert.deepEqual(shelf(products, batches).map((r) => [r.product.id, r.qty]), [['b', 6], ['a', 3], ['c', 1]]);
  assert.deepEqual(takeCans(products, batches, 'corn', 3, today), [{ id: '2', qty: 1 }, { id: '3', qty: 1 }, { id: '1', qty: 1 }]);
  assert.deepEqual(stock(products, batches, today, 30).corn, { soon: 1, total: 4, days: 13 });
  assert.equal(findBatch(batches, 'a', '2027-06-01', true).id, '1');
  assert.equal(findBatch(batches, 'a', '2027-06-02', true), undefined);
});

test('recipes that use the most different expiring cans come first', () => {
  const products = [P('a', 'black-beans'), P('b', 'corn'), P('c', 'diced-tomatoes'), P('d', 'pumpkin')];
  const batches = [B('1', 'a', '2027-01-10', 2), B('2', 'b', '2027-01-10'), B('3', 'c', '2027-01-10'), B('4', 'd', '2028-01-10')];
  const r = rankRecipes(RECIPES, stock(products, batches, today, 30));
  // Pumpkin chili has 3 expiring kinds and 0 missing too, so the one using more cans wins.
  assert.equal(r[0].recipe.id, 'black-bean-soup');
  assert.deepEqual([r[0].kinds, r[0].soonCans, r[0].missing.length], [3, 4, 0]);
  assert.equal(r[1].recipe.id, 'pumpkin-black-bean-chili');
  r.forEach((x, i) => i && assert.ok(r[i - 1].kinds >= x.kinds));
  assert.equal(rankRecipes(RECIPES, {}).length, 0);
});

test('one ingredient never fills two slots, and flexible slots give way', () => {
  const recipe = { id: 'x', name: 'x', cans: [{ any: ['kidney-beans', 'black-beans'] }, { any: ['kidney-beans'] }] };
  const s = (soon) => ({ soon, total: 1, days: 5 });
  assert.equal(rankRecipes([recipe], { 'kidney-beans': s(1) })[0].kinds, 1);
  assert.equal(rankRecipes([recipe], { 'kidney-beans': s(1), 'black-beans': s(1) })[0].kinds, 2);
});

test('expiring cans are preferred over fresher ones in a flexible slot', () => {
  const recipe = { id: 'x', name: 'x', cans: [{ any: ['corn', 'peas'] }] };
  const m = rankRecipes([recipe], { corn: { soon: 0, total: 9, days: Infinity }, peas: { soon: 1, total: 1, days: 3 } })[0];
  assert.equal(m.slots[0].id, 'peas');
});

test('recipe data is well formed', () => {
  assert.equal(new Set(RECIPES.map((r) => r.id)).size, RECIPES.length);
  for (const r of RECIPES) {
    assert.ok(r.name && r.serves && r.minutes && r.also.length && r.steps.length, r.id);
    for (const c of r.cans) {
      assert.ok(c.text, r.id);
      c.any.forEach((id) => assert.ok(INGREDIENTS[id], `${r.id}: ${id}`));
    }
  }
});

test('online results merge by number of cans used', () => {
  const m = (idMeal, strMeal) => ({ idMeal, strMeal, strMealThumb: '' });
  const r = mergeSearches([{ ingredient: 'corn', meals: [m('1', 'A'), m('2', 'B')] }, { ingredient: 'corn', meals: [m('1', 'A')] }, { ingredient: 'tuna', meals: [m('2', 'B')] }]);
  assert.deepEqual(r.map((x) => [x.id, x.uses.length]), [['2', 2], ['1', 1]]);
});

test('backup round trip and bad files', () => {
  const s = { products: [P('a', 'corn', 'Corn')], batches: [B('1', 'a', today)] };
  const { products, batches, skipped } = readBackup(makeBackup(s));
  assert.deepEqual({ products, batches, skipped }, { ...s, skipped: 0 });
  assert.throws(() => readBackup('nope'));
  assert.throws(() => readBackup('{"app":"other"}'));
  const bad = readBackup(JSON.stringify({ app: 'can-keeper', products: s.products, batches: [B('1', 'a', '2027-99-01'), B('2', 'zz', today), B('3', 'a', today, -4)] }));
  assert.equal(bad.batches.length, 0);
  assert.equal(bad.skipped, 3);
});
