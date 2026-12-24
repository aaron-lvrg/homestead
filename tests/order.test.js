import assert from "node:assert/strict";
import { test } from "node:test";
import { byOrder, moveRow } from "../shared/order.js";

const row = (id, sort) => ({ id, sort, created_at: "2026-01-01" });
const all = [row("house", 0), row("hers", 1), row("isa", 2), row("closed", 3), row("loan", 4)];
const mine = all.filter((r) => r.id !== "hers" && r.id !== "closed");
const after = (rows, changes) => rows.map((r) => ({ ...r, ...changes.find((c) => c.id === r.id)?.patch })).sort(byOrder).map((r) => r.id);

test("a row moves up, down and to the end", () => {
  assert.deepEqual(after(all, moveRow(all, all, "loan", 0)), ["loan", "house", "hers", "isa", "closed"]);
  assert.deepEqual(after(all, moveRow(all, all, "house", 2)), ["hers", "isa", "house", "closed", "loan"]);
  assert.deepEqual(after(all, moveRow(all, all, "house", 9)), ["hers", "isa", "closed", "loan", "house"]);
  assert.deepEqual(moveRow(all, all, "isa", 2), []); // put back where it was: nothing to save
  assert.deepEqual(moveRow(all, all, "gone", 0), []);
});

test("rows you can't see keep their place", () => {
  assert.deepEqual(after(all, moveRow(all, mine, "loan", 1)), ["house", "hers", "loan", "isa", "closed"]);
  assert.deepEqual(after(all, moveRow(all, mine, "house", 2)), ["hers", "isa", "closed", "loan", "house"]);
});

test("the first move keeps the order on screen for the rest", () => {
  const fresh = ["biggest", "middle", "debt"].map((id) => row(id, 0));
  assert.deepEqual(after(fresh, moveRow(fresh, fresh, "debt", 0)), ["debt", "biggest", "middle"]);
});
