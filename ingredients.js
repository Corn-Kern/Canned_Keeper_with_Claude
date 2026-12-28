// What each can counts as in a recipe.
//   id: [label, color group, words that identify it on a product name, TheMealDB ingredient names]
// Rules are tried from longest phrase to shortest, so "green beans" wins over "beans"
// and "tomato soup" never counts as tomatoes.

const T = {
  'black-beans': ['Black beans', 'bean', ['black beans', 'black bean', 'frijoles negros'], ['Black Beans']],
  'kidney-beans': ['Kidney beans', 'bean', ['kidney beans', 'kidney bean', 'red beans'], ['Kidney Beans']],
  'pinto-beans': ['Pinto beans', 'bean', ['pinto beans', 'pinto bean'], ['Pinto Beans']],
  'white-beans': ['White beans', 'bean', ['cannellini', 'great northern', 'navy beans', 'white beans', 'white kidney beans', 'butter beans', 'white bean'], ['Cannellini Beans', 'Butter Beans', 'Haricot Beans']],
  'chickpeas': ['Chickpeas', 'bean', ['chickpeas', 'chick peas', 'chickpea', 'garbanzo', 'garbanzos'], ['Chickpeas']],
  'refried-beans': ['Refried beans', 'bean', ['refried beans', 'refried black beans', 'refried pinto beans', 'refried'], ['Refried Beans']],
  'baked-beans': ['Baked beans', 'bean', ['baked beans', 'pork and beans', 'pork & beans', 'pork n beans'], ['Baked Beans']],
  'lentils': ['Lentils', 'bean', ['lentils', 'lentil'], ['Lentils', 'Brown Lentils']],
  'diced-tomatoes': ['Diced tomatoes', 'tomato', ['diced tomatoes', 'diced tomato', 'petite diced', 'stewed tomatoes', 'whole tomatoes', 'peeled tomatoes', 'whole peeled', 'plum tomatoes', 'chopped tomatoes', 'tomatoes', 'diced tomatoes with green chilies', 'diced tomatoes & green chilies', 'diced tomatoes and green chilies'], ['Chopped Tomatoes', 'Diced Tomatoes', 'Canned Tomatoes']],
  'crushed-tomatoes': ['Crushed tomatoes', 'tomato', ['crushed tomatoes', 'crushed tomato', 'tomato puree', 'ground tomatoes'], ['Chopped Tomatoes', 'Canned Tomatoes']],
  'tomato-sauce': ['Tomato sauce', 'tomato', ['tomato sauce'], ['Tomato Sauce']],
  'tomato-paste': ['Tomato paste', 'tomato', ['tomato paste'], ['Tomato Puree']],
  'enchilada-sauce': ['Enchilada sauce', 'tomato', ['enchilada sauce'], []],
  'corn': ['Corn', 'corn', ['corn', 'sweetcorn', 'sweet corn', 'kernel corn', 'whole kernel'], ['Sweetcorn']],
  'creamed-corn': ['Cream-style corn', 'corn', ['cream style corn', 'cream-style corn', 'creamed corn', 'cream style sweet corn', 'cream style golden sweet corn'], ['Creamed Corn']],
  'green-beans': ['Green beans', 'veg', ['green beans', 'green bean', 'cut green beans', 'french style green beans'], ['Green Beans']],
  'peas': ['Peas', 'veg', ['peas', 'sweet peas'], ['Peas']],
  'carrots': ['Carrots', 'veg', ['carrots', 'carrot'], ['Carrots']],
  'mixed-vegetables': ['Mixed vegetables', 'veg', ['mixed vegetables', 'mixed veg', 'veg-all', 'peas and carrots', 'peas & carrots'], []],
  'potatoes': ['Potatoes', 'corn', ['potatoes', 'sliced potatoes', 'whole new potatoes'], ['Potatoes']],
  'mushrooms': ['Mushrooms', 'bean', ['mushrooms', 'mushroom pieces', 'mushroom stems'], ['Mushrooms']],
  'spinach': ['Spinach', 'veg', ['spinach'], ['Spinach']],
  'artichokes': ['Artichoke hearts', 'veg', ['artichoke hearts', 'artichokes', 'artichoke'], []],
  'beets': ['Beets', 'tomato', ['beets', 'beetroot', 'sliced beets'], ['Beetroot']],
  'green-chiles': ['Green chiles', 'veg', ['green chiles', 'green chilies', 'green chile', 'green chili', 'diced green chiles', 'green chilis'], []],
  'olives': ['Olives', 'veg', ['olives'], ['Black Olives', 'Green Olives']],
  'water-chestnuts': ['Water chestnuts', 'milk', ['water chestnuts', 'water chestnut'], ['Water Chestnut']],
  'pumpkin': ['Pumpkin', 'corn', ['pumpkin'], ['Pumpkin']],
  'tuna': ['Tuna', 'fish', ['tuna', 'albacore'], ['Tuna']],
  'salmon': ['Salmon', 'fish', ['salmon'], ['Salmon']],
  'sardines': ['Sardines', 'fish', ['sardines', 'sardine'], ['Sardines']],
  'clams': ['Clams', 'fish', ['clams', 'chopped clams', 'minced clams'], []],
  'chicken': ['Chicken', 'meat', ['chicken breast', 'chunk chicken', 'chicken'], ['Chicken', 'Chicken Breast']],
  'luncheon-meat': ['Luncheon meat or ham', 'meat', ['luncheon meat', 'luncheon loaf', 'spam', 'ham', 'canned ham'], []],
  'corned-beef': ['Corned beef', 'meat', ['corned beef'], ['Corned Beef']],
  'broth': ['Broth or stock', 'meat', ['chicken broth', 'beef broth', 'vegetable broth', 'broth', 'chicken stock', 'beef stock', 'vegetable stock', 'stock', 'bone broth'], []],
  'cream-of-mushroom': ['Cream of mushroom soup', 'milk', ['cream of mushroom', 'cream of mushroom soup', 'condensed cream of mushroom'], []],
  'cream-of-chicken': ['Cream of chicken soup', 'milk', ['cream of chicken', 'cream of chicken soup'], []],
  'coconut-milk': ['Coconut milk', 'milk', ['coconut milk', 'coconut cream'], ['Coconut Milk']],
  'evaporated-milk': ['Evaporated milk', 'milk', ['evaporated milk'], []],
  'condensed-milk': ['Sweetened condensed milk', 'milk', ['condensed milk', 'sweetened condensed'], ['Condensed Milk']],
  'peaches': ['Peaches', 'fruit', ['peaches', 'peach'], ['Peaches']],
  'pears': ['Pears', 'fruit', ['pears', 'pear halves'], ['Pears']],
  'pineapple': ['Pineapple', 'fruit', ['pineapple'], ['Pineapple']],
  'mandarins': ['Mandarin oranges', 'fruit', ['mandarin oranges', 'mandarin orange', 'mandarins', 'mandarin'], []],
  'fruit-cocktail': ['Fruit cocktail', 'fruit', ['fruit cocktail', 'mixed fruit'], []],
};

export const INGREDIENTS = Object.fromEntries(
  Object.entries(T).map(([id, [label, group, words, mealdb]]) => [id, { id, label, group, words, mealdb }]),
);

// Foods whose names contain an ingredient word but can't stand in for it.
const NOT_INGREDIENTS = [
  'dog', 'cat', 'cats', 'dogs', 'kitten', 'puppy', 'baby food', 'infant',
  'soup', 'chowder', 'stew', 'chili with beans', 'chili no beans', 'chili', 'ravioli', 'spaghetti', 'spaghettios', 'pasta',
  'juice', 'nectar', 'soda', 'drink', 'pie filling', 'pumpkin pie mix', 'hash', 'coconut water', 'corn syrup', 'tomato soup',
  'dumplings', 'chicken salad', 'tuna salad', 'gravy', 'hominy', 'salsa', 'pasta sauce', 'pizza sauce', 'dip', 'vienna',
  'black eyed peas', 'black-eyed peas', 'blackeye peas', 'pigeon peas', 'sweet potatoes', 'candied yams', 'baby corn',
];

const clean = (s) => ` ${String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9&]+/g, ' ').trim()} `;

const RULES = [
  ...Object.values(INGREDIENTS).flatMap((i) => i.words.map((w) => [clean(w), i.id])),
  ...NOT_INGREDIENTS.map((w) => [clean(w), null]),
];

// Words that settle the question whatever else is in the name.
const VETO = ['dog', 'dogs', 'cat', 'cats', 'kitten', 'puppy', 'baby food', 'infant', 'soup', 'chowder', 'stew', 'juice', 'nectar',
  'gravy', 'pie filling', 'pie mix', 'ravioli', 'spaghetti', 'spaghettios', 'hash', 'dumplings', 'drink', 'chicken salad', 'tuna salad', 'noodle'].map(clean);
const SOUPS = ['cream of mushroom', 'cream of chicken'].map(clean);

/** Best guess at what a product counts as in recipes; null when unsure. The user can always change it. */
export function guessIngredient(name) {
  const text = clean(name).replace(' chicken of the sea ', ' '); // a tuna and salmon brand
  // "Beans in tomato sauce", "tuna in olive oil", "chiles in adobo": what follows "in" is the packing liquid.
  const main = text.replace(/ (packed )?in .*/, ' ');
  const named = main.trim() ? main : text;
  if (SOUPS.every((s) => !named.includes(s)) && VETO.some((v) => named.includes(v))) return null;
  for (const t of [main, text]) {
    let best = null;
    for (const [word, id] of RULES) {
      if (t.includes(word) && (!best || word.length > best[0].length)) best = [word, id];
    }
    if (best) return best[1];
  }
  return null;
}
