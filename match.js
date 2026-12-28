// Recipe matching. A recipe has can slots; each slot accepts one or more
// ingredients ("kidney, pinto or black beans") and needs a number of cans.

/** Fill as many slots as possible, each ingredient used once, preferring `ids` that come first. */
function assign(slots, ids) {
  const slotOf = new Map(); // slot index -> ingredient
  const place = (id, seen) => {
    for (let i = 0; i < slots.length; i++) {
      if (!slots[i].any.includes(id) || seen.has(i)) continue;
      seen.add(i);
      if (!slotOf.has(i) || place(slotOf.get(i), seen)) { slotOf.set(i, id); return true; }
    }
    return false;
  };
  ids.forEach((id) => place(id, new Set()));
  return slotOf;
}

/** Recipes that use at least one expiring can, those using the most different expiring cans first. */
export function rankRecipes(recipes, stock) {
  const have = Object.keys(stock).filter((id) => stock[id].total > 0);
  const order = [...have].sort((a, b) => (stock[b].soon > 0) - (stock[a].soon > 0) || stock[a].days - stock[b].days);
  return recipes.map((recipe) => {
    const filled = assign(recipe.cans, order);
    const slots = recipe.cans.map((slot, i) => {
      const id = filled.get(i) ?? null;
      const s = id && stock[id];
      const need = slot.n ?? 1;
      return { slot, id, need, soon: s ? Math.min(s.soon, need) : 0, short: Math.max(0, need - (s ? s.total : 0)), days: s ? s.days : Infinity };
    });
    const used = slots.filter((s) => s.soon > 0);
    return {
      recipe, slots,
      kinds: used.length,
      soonCans: used.reduce((n, s) => n + s.soon, 0),
      missing: slots.filter((s) => s.short > 0 && !s.slot.optional),
      days: Math.min(Infinity, ...used.map((s) => s.days)),
    };
  }).filter((m) => m.kinds > 0)
    .sort((a, b) => b.kinds - a.kinds || a.missing.length - b.missing.length || b.soonCans - a.soonCans || a.days - b.days
      || a.recipe.name.localeCompare(b.recipe.name));
}

/** Merge TheMealDB's one-ingredient searches: meals found for the most different cans first. */
export function mergeSearches(results) {
  const meals = new Map();
  for (const { ingredient, meals: found } of results) {
    for (const m of found) {
      const row = meals.get(m.idMeal) ?? { id: m.idMeal, name: m.strMeal, thumb: m.strMealThumb, uses: new Set() };
      row.uses.add(ingredient);
      meals.set(m.idMeal, row);
    }
  }
  return [...meals.values()].map((m) => ({ ...m, uses: [...m.uses] }))
    .sort((a, b) => b.uses.length - a.uses.length || a.name.localeCompare(b.name));
}
