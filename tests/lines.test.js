import assert from "node:assert/strict";
import { test } from "node:test";
import { canMoveTo, placeLine } from "../src/features/budget/lineOrder.js";

const line = (id, grp, sort) => ({ id, grp, sort, created_at: `2026-01-0${sort + 1}` });
const lines = [line("rent", "needs", 0), line("food", "needs", 1), line("fuel", "needs", 2), line("fun", "wants", 0), line("gym", "wants", 1), line("isa", "savings", 0)];
const after = (changes, grp) => lines.map((l) => ({ ...l, ...changes.find((c) => c.id === l.id)?.patch })).filter((l) => l.grp === grp).sort((a, b) => a.sort - b.sort).map((l) => l.id);

test("a line moves within its section", () => {
  assert.deepEqual(after(placeLine(lines, "fuel", "needs", 0), "needs"), ["fuel", "rent", "food"]);
  assert.deepEqual(placeLine(lines, "food", "needs", 1), []); // put back where it was: nothing to save
});

test("a line moves from Needs to Wants, where it's dropped", () => {
  const changes = placeLine(lines, "food", "wants", 1);
  assert.deepEqual(after(changes, "wants"), ["fun", "food", "gym"]);
  assert.deepEqual(after(changes, "needs"), ["rent", "fuel"]);
});

test("income and savings lines stay in their section", () => {
  assert.deepEqual(canMoveTo("savings"), ["savings"]);
  assert.deepEqual(placeLine(lines, "isa", "wants", 0), []);
  assert.deepEqual(placeLine(lines, "food", "savings", 0), []);
});
