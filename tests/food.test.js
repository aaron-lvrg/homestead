import assert from "node:assert/strict";
import { test } from "node:test";
import { aisleOf, listItem, newlyGot, pickMeals, readShop, shoppingList, shopLabel, shopSummary } from "../shared/food.js";

test("weekly meals", () => {
  const list = shoppingList([{ ingredients: "2 Onions\nMince\n\n" }, { ingredients: "onions\n3x eggs\nmince" }]);
  assert.deepEqual(list.map((i) => [i.name, i.qty]), [["3x eggs".slice(3), 3], ["Mince", 2], ["Onions", 3]]);
  const meals = [{ id: 1 }, { id: 2 }, { id: 3 }];
  assert.deepEqual(pickMeals(meals, 2, [1]).map((m) => m.id).sort(), [2, 3]);
  assert.equal(pickMeals(meals, 5).length, 3);
});

test("shop aisles", () => {
  const a = (n) => aisleOf(n);
  assert.equal(a("500g beef mince"), "Meat & fish");
  assert.equal(a("Chopped tomatoes"), "Cupboard");
  assert.equal(a("Coconut milk"), "Cupboard");
  assert.equal(a("Milk"), "Dairy & eggs");
  assert.equal(a("Loo roll"), "Household");
  assert.equal(a("onions"), "Fruit & veg");
  assert.equal(a("Steak"), "Meat & fish"); // not "tea"
  assert.equal(a("Wraps"), "Bakery");
  assert.equal(a("Tomato soup"), "Cupboard");
  assert.equal(a("Birthday cake"), "Other");
});

test("a finished shop remembers its items, and a top-up only what it added", () => {
  const items = shoppingList([{ ingredients: "2 onions\nMilk\n500g mince\nBread" }]);
  const first = { shop: { store: "Aldi", items: newlyGot(items, new Set(["onions", "500g mince"]), []).map(listItem), meals: { dinner: ["🍝 Bolognese"] } } };
  assert.deepEqual(first.shop.items, ["500g mince", "2 onions"]);
  assert.equal(shopSummary(first), "1 dinner, 2 items");
  assert.equal(shopLabel(first), "Bolognese · 2 items");
  assert.equal(shopLabel({ shop: { meals: { dinner: ["🍝 A", "3 bean chilli", "C", "🥧 D", "E"] } } }), "A, 3 bean chilli, C +2");
  assert.equal(shopLabel({ shop: { topUp: true, items: ["Milk"] } }), "Top-up · 1 item");
  const got = new Set(["onions", "500g mince", "milk"]);
  assert.deepEqual(newlyGot(items, got, [first]).map(listItem), ["Milk"]);
  assert.equal(newlyGot(items, got, []).length, 3, "deleting the first shop puts its items back");
  for (const shop of ["x", 5, [], { items: "milk", meals: null, store: 3 }]) assert.deepEqual(readShop({ shop }), { store: "", topUp: false, items: [], meals: { dinner: [], lunch: [], breakfast: [] } });
});
