import assert from "node:assert/strict";
import { test } from "node:test";
import { aisleOf, pickMeals, shoppingList } from "../shared/food.js";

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
