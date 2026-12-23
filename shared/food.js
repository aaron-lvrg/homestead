// Food shop: merge each meal's ingredients (one per line, optional leading count like "2 onions" or "2x onion")
// into one shopping list. Same name (ignoring case) is added up: [{ key, name, qty }].
export function shoppingList(meals) {
  const out = new Map();
  for (const m of meals) for (const raw of (m.ingredients || "").split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const [, n, rest] = line.match(/^(\d+(?:\.\d+)?)\s*x?\s+(.+)$/i) || [, "1", line];
    const key = rest.toLowerCase();
    const item = out.get(key) || { key, name: rest, qty: 0 };
    item.qty += Number(n);
    out.set(key, item);
  }
  return [...out.values()].sort((a, b) => a.key.localeCompare(b.key));
}

// n random meals (Fisher–Yates). Avoids `avoid` (e.g. last week's) when there are enough others.
export function pickMeals(meals, n, avoid = [], rand = Math.random) {
  const shuffle = (xs) => { const a = [...xs]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const fresh = meals.filter((m) => !avoid.includes(m.id));
  return [...shuffle(fresh), ...shuffle(meals.filter((m) => avoid.includes(m.id)))].slice(0, n);
}

// Which part of the shop an ingredient is in, from its name. First match wins, so tins/sauces are checked
// before meat and veg ("chicken stock", "chopped tomatoes", "coconut milk" are cupboard).
// keyword list, anything unknown goes to Other; per-item override if that gets annoying.
export const AISLES = ["Fruit & veg", "Meat & fish", "Dairy & eggs", "Bakery", "Cupboard", "Frozen", "Household", "Other"];
const AISLE_WORDS = [
  ["Household", "loo roll|toilet|kitchen roll|washing|soap|bin bag|foil|cling|toothpaste|shampoo|bleach|sponge|dishwasher|tissue|nappies|wipes"],
  ["Frozen", "frozen|ice cream|ice|peas|chips|fish fingers"],
  ["Cupboard", "soup|mayo|ketchup|mustard|stock|gravy|sauce|paste|seasoning|granules|tin|chopped tomatoes|passata|beans|coconut|tuna|sweetcorn|rice|pasta|spaghetti|penne|noodle|cereal|oats|tea|coffee|flour|sugar|oil|vinegar|stuffing|salsa|soy|spice|herbs|crisps|biscuits|jam|honey|peanut|lentils|chickpeas|squash|juice"],
  ["Meat & fish", "chicken|beef|mince|lamb|pork|sausage|bacon|ham|salmon|fish|cod|haddock|prawn|turkey|steak|pepperoni|chorizo|gammon|duck"],
  ["Dairy & eggs", "milk|cheese|cheddar|mozzarella|parmesan|halloumi|feta|butter|yog|cream|egg|creme fraiche"],
  ["Bakery", "bread|wrap|naan|roll|bagel|pitta|croissant|pizza base|crumpet|muffin|tortilla"],
  ["Fruit & veg", "onion|garlic|potato|carrot|broccoli|pepper|lemon|lime|apple|banana|tomato|salad|lettuce|cucumber|mushroom|spinach|courgette|avocado|berr|grape|orange|ginger|chilli|coriander|basil|parsley|veg|leek|cabbage|cauliflower|celery|pear|melon|kale|beansprout"],
].map(([aisle, words]) => [aisle, new RegExp(`\\b(?:${words})`, "i")]);
export const aisleOf = (name) => AISLE_WORDS.find(([, re]) => re.test(name))?.[0] ?? "Other";
