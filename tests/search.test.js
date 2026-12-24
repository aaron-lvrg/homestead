import assert from "node:assert/strict";
import { test } from "node:test";
import { amountText, matches } from "../shared/search.js";

const row = ["Café Nero", "Weekly spending", "Joint", amountText(-1200)];

test("finds every word, in any order, whatever the accents and capitals", () => {
  assert.ok(matches("cafe", row));
  assert.ok(matches("joint NERO", row));
  assert.ok(matches("  ", row));
  assert.ok(!matches("nero costa", row));
  assert.ok(!matches("false", ["Gym", false, undefined])); // left-out details aren't text
});

test("finds amounts however they're typed", () => {
  for (const q of ["1200", "£1,200", "1,200.00"]) assert.ok(matches(q, row), q);
  assert.ok(!matches("1300", row));
});
