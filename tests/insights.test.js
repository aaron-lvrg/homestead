import assert from "node:assert/strict";
import { test } from "node:test";
import { spentAndSaved } from "../shared/budget.js";
import { monthInsights } from "../shared/insights.js";

const line = (month, grp, name, planned, extra = {}) => ({ id: `${month}-${name}`, month, grp, name, planned, actual: null, owner: "joint", ...extra });
const db = (lines) => ({ budget_months: [...new Set(lines.map((l) => l.month))].map((id) => ({ id })), budget_lines: lines, bills: [], bill_payments: [], spends: [] });
const all = (rows) => rows;
const texts = (lines, key, opts) => monthInsights(db(lines), all, key, opts).map((i) => i.text);
const nov = [line("2026-11", "income", "Pay", 1000), line("2026-11", "needs", "Food", 200), line("2026-11", "savings", "ISA", 100)];

test("a month under way is compared by its plan, not half a month's spending", () => {
  const dec = [line("2026-12", "income", "Pay", 1000), line("2026-12", "needs", "Food", 240, { actual: 30 }), line("2026-12", "needs", "Tyres", 150), line("2026-12", "savings", "ISA", 200)];
  assert.deepEqual(texts([...nov, ...dec], "2026-12"), [
    "£410 of this month's income isn't planned yet",
    "Food is planned at £240, £40.00 more than in November",
    "Tyres wasn't there in November: £150",
    "20% of income is set aside for savings, up from 10% in November",
  ]);
});

test("a finished month uses what was spent", () => {
  const dec = [line("2026-12", "income", "Pay", 1000), line("2026-12", "needs", "Food", 240, { actual: 150 }), line("2026-12", "savings", "ISA", 100)];
  assert.deepEqual(texts([...nov, ...dec], "2026-12", { over: true }), [
    "£90.00 less went out than planned",
    "Food came to £150, £50.00 less than in November",
    "10% of income is set aside for savings, the same as November",
  ]);
});

test("a first month has nothing to compare with, and an empty one says nothing", () => {
  assert.deepEqual(texts(nov, "2026-11"), ["£700 of this month's income isn't planned yet", "10% of income is set aside for savings"]);
  assert.deepEqual(texts(nov, "2026-12"), []);
});

test("a month's savings are counted apart from its spending", () => {
  const dec = [line("2026-12", "income", "Pay", 1000), line("2026-12", "needs", "Food", 240, { actual: 250 }), line("2026-12", "wants", "Fun", 60), line("2026-12", "savings", "ISA", 100, { actual: 150 }), line("2026-12", "savings", "Pot", 50)];
  assert.deepEqual(spentAndSaved(db([...nov, ...dec]), all, "2026-12"), { planned: 300, toSave: 150, actual: 250, saved: 200 }); // ISA as filled in, Pot as planned
  assert.deepEqual(spentAndSaved(db(nov), all, "2026-11"), { planned: 200, toSave: 100, actual: null, saved: 100 });
  assert.deepEqual(spentAndSaved(db(nov), all, "2026-11", () => 0.5), { planned: 100, toSave: 50, actual: null, saved: 50 });
});
