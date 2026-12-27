// The home lookups Ask and MCP use, run against a pretend database.
import assert from "node:assert/strict";
import test from "node:test";
import { publicApi } from "../server/public-api.js";
import { addDays, isoDate, weekStart } from "../shared/dates.js";

const today = isoDate(), at = "2026-01-01T00:00:00Z";
const T = {
  settings: [{ id: "people", value: { a: "Sam", b: "Alex" } }, { id: "meal-week", value: { ids: ["m1", "m2", "gone"], got: ["onions"], extras: ["Candles"], removed: ["bread"] } }],
  meals: [{ id: "m1", name: "Bolognese", kind: "dinner", ingredients: "2 onions\nSpaghetti", always: false }, { id: "m2", name: "Soup", kind: "lunch", ingredients: "1 onions\n3 carrots", always: false },
    { id: "m3", name: "Curry", kind: "dinner", ingredients: "Rice", always: false }, { id: "s", name: "Every week", ingredients: "Milk\nBread", always: true }],
  routine_items: [{ id: "w", name: "Water", per: "day", target: 1, sort: 1, active: true }, { id: "r", name: "Read", per: "day", target: 1, sort: 2, active: true }, { id: "x", name: "Exercise", per: "week", target: 3, sort: 3, active: true }],
  routine_ticks: [{ item_id: "w", owner: "a", date: today }, { item_id: "w", owner: "a", date: addDays(today, -1) }, { item_id: "x", owner: "b", date: weekStart(today) }],
  pots: [{ id: "p1", name: "Trip", owner: "joint", target: 1000, monthly: 100 }, { id: "p2", owner: "b", private: true, locked: true, target: 0, monthly: 0 }],
  pot_entries: [{ pot_id: "p1", amount: 400, date: "2026-01-01" }],
  goals: [{ id: "g1", name: "Go away", category: "travel", target: 1000, pot_id: "p1", target_date: null, notes: "", done: false }, { id: "g2", name: "Hush", category: "other", target: 50, pot_id: "p2", target_date: "2999-01-01", notes: "", done: false }],
  todos: [{ id: "t1", title: "Bins", status: "todo", owner: "joint", due: "2026-01-02" }, { id: "t2", title: "Old", status: "done", owner: "a" }],
  spends: [{ id: "f", date: "2026-01-03", amount: "60.00", shop: { store: "Aldi" } }, { id: "g", date: "2026-01-04", amount: "5.00", shop: null }],
  lists: [{ id: "l1", name: "Christmas", owner: "joint", budget: 100, archived: false }, { id: "l2", owner: "b", private: true, locked: true, archived: false }, { id: "l3", name: "Old", owner: "joint", budget: 0, archived: true }],
  list_items: [{ list_id: "l1", name: "Mum", price: 20, quantity: 2, bought: false }, { list_id: "l1", name: "Dad", price: 30, quantity: 1, bought: true }],
};
const names = ["accounts", "account_balances", "bills", "bill_payments", "budget_lines", "budget_months", "contributions", "pot_entries", ...Object.keys(T)];
const api = publicApi({ COLS: Object.fromEntries(names.map((n) => [n, new Set()])), COL_TYPES: {}, privacy: async () => ({}), redact: (_, rows) => rows, send: (res, code, body) => Object.assign(res, { code, body }),
  db: { query: async (sql) => ({ rows: (T[sql.match(/FROM "(\w+)"/)[1]] ?? []).map((r) => ({ created_at: at, ...r })) }) } });
const run = (name, args = {}) => api.readTools.find((t) => t.name === name).run(args);

test("food shop: this week's meals and what's left to buy", async () => {
  const f = await run("get_food_shop");
  assert.deepEqual(f.meals_this_week, { "0 breakfasts": [], "1 lunch": ["Soup"], "1 dinner": ["Bolognese"] });
  assert.deepEqual(f.already_got_no_need_to_buy, ["3 onions"]);
  assert.deepEqual(Object.values(f.still_to_buy).flat().sort(), ["3 carrots", "Candles", "Milk", "Spaghetti"]);
  assert.equal(f.still_to_buy_count, 4);
  assert.deepEqual((await run("get_food_shop", { item: "Onion" })).answer, "3 onions: already got, no need to buy");
  assert.deepEqual((await run("get_food_shop", { item: "milk" })).answer, "Milk: still to buy");
  assert.equal((await run("get_food_shop", { item: "dinner" })).still_to_buy_count, 4);
  assert.deepEqual((await run("get_saved_meals")).saved_meals.map((m) => m.name), ["Bolognese", "Soup", "Curry"]);
});

test("REST: food shop, routine and to-dos for scripts", async () => {
  const get = async (path, key = { name: "k", scope: "read" }) => {
    const res = {};
    await api.handle({ method: "GET" }, res, new URL(`http://x/api/v1/${path}`), key);
    return [res.code, res.body];
  };
  const [code, food] = await get("food-shop");
  assert.equal(code, 200);
  assert.deepEqual(food.meals, { breakfast: [], lunch: ["Soup"], dinner: ["Bolognese"] });
  assert.equal(food.still_to_buy, 4);
  assert.deepEqual(food.shopping_list.filter((i) => /onions|milk/i.test(i.name)).map((i) => [i.name, i.quantity, i.got]).sort(), [["Milk", 1, false], ["onions", 3, true]]);
  assert.deepEqual(food.last_shops, [{ id: "f", date: "2026-01-03", store: "Aldi", cost: 60, top_up: false }]);
  assert.deepEqual((await get("routine?owner=b"))[1].people.map((p) => [p.owner, p.who]), [["b", "Alex"]]);
  const { open_count, open: [bins] } = (await get("todos"))[1];
  assert.deepEqual([open_count, bins.id, bins.owner, bins.who, bins.overdue], [1, "t1", "joint", "both", true]);
  assert.equal((await get("food-shop", null))[0], 401);
});

test("routine: each person's own ticks", async () => {
  const { people: [sam, alex] } = await run("get_routine");
  assert.deepEqual([sam.who, sam.done_today, sam.not_done_today, sam.streak_days], ["Sam", ["Water"], ["Read"], 2]);
  assert.deepEqual([alex.who, alex.streak_days, alex.weekly_goals[0].done_this_week, alex.weekly_goals[0].still_to_do], ["Alex", 0, 1, 2]);
  assert.equal((await run("get_routine", { owner: "b" })).people.length, 1);
});

test("goals and lists: worked out, with private pots and lists left out", async () => {
  const [go, hush] = await run("get_goals");
  assert.deepEqual([go.saved, go.still_needed, go.status], [400, 600, "no date set"]);
  assert.equal(hush.savings_pot, undefined);
  assert.match(hush.status, /no savings pot/);
  const lists = await run("get_lists");
  assert.equal(lists.length, 1);
  assert.deepEqual(lists[0].still_to_buy, [{ name: "2 x Mum", cost_for_all: 40 }]);
  assert.deepEqual([lists[0].spent, lists[0].still_to_buy_cost, lists[0].budget_left_after_everything], [30, 40, 30]);
});
