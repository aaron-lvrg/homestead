// Food shop: merge each meal's ingredients (one per line, optional leading count like "2 onions" or "2x onion")
// into one shopping list. Same name (ignoring case) is added up: [{ key, name, qty }].
const linesOf = (text) => (text || "").split("\n").map((l) => l.trim()).filter(Boolean);
function readLine(line) {
  const [, n, name] = line.match(/^(\d+(?:\.\d+)?)\s*x?\s+(.+)$/i) || [, "1", line];
  return { key: name.toLowerCase(), name, qty: Number(n) };
}
export function shoppingList(meals) {
  const out = new Map();
  for (const m of meals) for (const line of linesOf(m.ingredients)) {
    const { key, name, qty } = readLine(line);
    const item = out.get(key) || { key, name, qty: 0 };
    item.qty += qty;
    out.set(key, item);
  }
  return [...out.values()].sort((a, b) => a.key.localeCompare(b.key));
}

// This week's list. `removed` hides what the meals and every-week things ask for, so typing one back in as a one-off still adds it.
export function weekList({ extras = [], removed = [] }, meals) {
  const skip = new Set(removed);
  const needed = meals.map((m) => ({ ingredients: linesOf(m.ingredients).filter((l) => !skip.has(readLine(l).key)).join("\n") }));
  return shoppingList([...needed, { ingredients: extras.join("\n") }]);
}

// A change to this week's plan (the "meal-week" setting) says only what's different, so two phones ticking at once both count:
// { set: { ids: [...] }, drop: { got: ["milk"] }, add: { got: ["eggs"] } }, done in that order. Anything else in it is ignored.
// again: it's being sent a second time, so a one-off that's already there isn't added twice.
const WEEK_LISTS = ["ids", "pinned", "got", "extras", "removed", "shops"];
export function changeWeek(plan, { set, drop, add, again } = {}) {
  const next = { ...plan }, counts = set?.counts;
  for (const k of WEEK_LISTS) {
    if (Array.isArray(set?.[k])) next[k] = texts(set[k]);
    const gone = new Set(texts(drop?.[k])), more = texts(add?.[k]);
    if (gone.size) next[k] = texts(next[k]).filter((x) => !gone.has(x));
    if (more.length) next[k] = k === "extras" && !again ? [...texts(next[k]), ...more] : [...new Set([...texts(next[k]), ...more])]; // the same one-off twice means two of them
  }
  if (counts && typeof counts === "object") next.counts = { ...next.counts, ...Object.fromEntries(Object.entries(counts).filter(([, n]) => Number.isInteger(n) && n >= 0)) };
  return next;
}

// The copied list, pasted back from a notes app with ticks added: { keys: ticked items on the list, extras: ticked lines that aren't }.
// Ticks can be on either side of the name, and "- [x]" is how some apps copy a checklist.
const TICK = /[✅✔☑✓]\uFE0F?|\[x\]/giu;
const plain = (s) => s.replace(/[\s\u00a0]+/g, " ").replace(/’/g, "'").trim().toLowerCase();
export function readTicked(text, items) {
  const byName = new Map(items.map((i) => [plain(i.name), i.key]));
  const keys = new Set(), extras = new Map();
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(TICK, " ").replace(/^[\s\u00a0]*[-*•◦][\s\u00a0]+/, "").replace(/[\s\u00a0]+/g, " ").trim();
    if (raw.search(TICK) < 0 || !line || AISLES.some((a) => plain(a) === plain(line))) continue;
    const name = line.replace(/ ?[×x] ?\d+(?:\.\d+)?$/i, "");
    const key = [line, name, readLine(name).name].map((s) => byName.get(plain(s))).find(Boolean);
    if (key) keys.add(key);
    else if (!extras.has(plain(line))) extras.set(plain(line), line);
  }
  return { keys: [...keys], extras: [...extras.values()] };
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

// A finished food shop is a spend with `shop` set: { store, topUp, meals: { dinner: ["🍝 Bolognese"] }, items: ["2 onions", "Milk"] }.
// The API can put anything in there, so read it through this.
const texts = (xs) => (Array.isArray(xs) ? xs.filter((x) => typeof x === "string") : []);
export const readShop = (spend) => ({ store: typeof spend.shop?.store === "string" ? spend.shop.store : "", topUp: spend.shop?.topUp === true, items: texts(spend.shop?.items),
  meals: Object.fromEntries(["dinner", "lunch", "breakfast"].map((k) => [k, texts(spend.shop?.meals?.[k])])) });
export const listItem = (i) => (i.qty === 1 ? i.name : `${i.qty} ${i.name}`); // how the shopping list reads it back

// What's ticked but not in one of this week's earlier shops, so a top-up shop only records what it added.
export function newlyGot(items, got, shops) {
  const had = new Set(shops.flatMap((s) => shoppingList([{ ingredients: readShop(s).items.join("\n") }]).map((i) => i.key)));
  return items.filter((i) => got.has(i.key) && !had.has(i.key));
}

const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export function shopSummary(spend) {
  const { meals, items } = readShop(spend);
  return [meals.dinner.length && count(meals.dinner.length, "dinner"), meals.lunch.length && count(meals.lunch.length, "lunch", "lunches"),
    meals.breakfast.length && count(meals.breakfast.length, "breakfast"), items.length && count(items.length, "item")].filter(Boolean).join(", ");
}
// "Bolognese, Roast chicken, Fajitas +2 · 40 items": the names tell one week from another, where counts are nearly always the same.
export function shopLabel(spend) {
  const { meals, items, topUp } = readShop(spend);
  const names = Object.values(meals).find((xs) => xs.length)?.map((x) => x.replace(/^[^\p{L}\p{N}]+/u, "")) ?? [];
  const more = names.length - 3;
  return [topUp && "Top-up", names.length && names.slice(0, 3).join(", ") + (more > 0 ? ` +${more}` : ""), items.length && count(items.length, "item")].filter(Boolean).join(" · ");
}
