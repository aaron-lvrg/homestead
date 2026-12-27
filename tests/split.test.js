import assert from "node:assert/strict";
import { test } from "node:test";
import { checkinDayName, checkinWeekStart, setCheckinDay } from "../shared/dates.js";
import { weeksLeft } from "../shared/paydays.js";
import { jointCashFlow, jointPlan, jointSplit } from "../shared/split.js";

test("weekly spending and joint split", () => {
  assert.equal(weeksLeft("2026-11", "2026-11-15"), 3); // 16 days incl. today
  assert.equal(weeksLeft("2026-11", "2026-11-30"), 1);
  assert.equal(weeksLeft("2026-10", "2026-11-15"), 0);
  assert.equal(weeksLeft("2026-12", "2026-11-15"), 5); // 31 days
  assert.deepEqual(jointSplit(2000, 3000, 2000, "income"), { a: 1200, b: 800 });
  assert.deepEqual(jointSplit(1000.01, 1, 1, "equal"), { a: 500.01, b: 500 });
  assert.deepEqual(jointSplit(100, 0, 0, "income"), { a: 50, b: 50 });
  assert.equal(checkinWeekStart("2026-11-15"), "2026-11-13"); // Sunday -> Friday before (the default)
  assert.equal(checkinWeekStart("2026-11-13"), "2026-11-13");
  assert.equal(checkinWeekStart("2026-11-15", 0), "2026-11-15"); // Sunday check-ins
  assert.equal(checkinWeekStart("2026-11-14", 0), "2026-11-08");
  assert.equal(checkinWeekStart("2026-11-16", 1), "2026-11-16"); // Monday
  setCheckinDay(0); assert.equal(checkinDayName(), "Sunday"); assert.equal(checkinWeekStart("2026-11-14"), "2026-11-08");
  setCheckinDay(null); assert.equal(checkinDayName(), "Friday");
});

test("lines transferred separately show each person what goes where", () => {
  const line = (id, owner, planned, more) => ({ id, month: "2027-01", grp: "needs", name: id, owner, planned, paid_from: "", ...more });
  const plan = (lines, mode = "income") => jointPlan({ bills: [], bill_payments: [], budget_months: [], budget_lines: [
    line("Pay", "a", 3000, { grp: "income" }), line("Pay", "b", 2000, { grp: "income" }), ...lines] }, (id, fallback) => (id === "joint-split" ? { "Joint account": mode } : fallback), "2027-01").groups[0];
  const food = line("Food", "joint", 500, { separate: true }), rent = line("Rent", "joint", 1000.01);
  const g = plan([rent, food]);
  assert.deepEqual(g.parts, [{ id: "rest", name: "everything else", a: 600.01, b: 400 }, { id: "Food", name: "Food", a: 300, b: 200 }]);
  assert.deepEqual([g.a, g.b], [900.01, 600]); // what you move in total doesn't change
  assert.deepEqual(plan([rent, { ...food, separate: false }]).parts, []);
  assert.deepEqual(plan([food]).parts.map((p) => p.name), ["Food"]); // nothing else to move
  for (const [a, b] of [[400, 350], [1000, 900]]) { // you each say what you put in: less than it costs, and more
    const own = plan([rent, food, line("a in", "a", a, { paid_from: "Joint account" }), line("b in", "b", b, { paid_from: "Joint account" })]);
    for (const [k, v] of [["a", a], ["b", b]]) assert.equal(Math.round(own.parts.reduce((n, p) => n + p[k], 0) * 100) / 100, v);
  }
});

test("joint cash flow", () => {
  const f = jointCashFlow({ start: "2026-11-27", end: "2026-12-24", opening: 50, moves: [
    { date: "2026-11-27", amount: 1500, label: "Sam in" },
    { date: "2026-12-01", amount: -1100, label: "Mortgage" },
    { date: "2026-11-27", amount: -180, label: "Council tax" },
    { date: "2026-11-30", amount: 1000, label: "Alex in" },
  ] });
  assert.equal(f.points.length, 28);
  assert.equal(f.moves[0].label, "Sam in"); // money in before money out on the same day
  assert.deepEqual(f.low, { date: "2026-12-01", balance: 50 + 1500 - 180 + 1000 - 1100 });
  assert.equal(f.closing, 1270);
  // a bill before the second pay lands: the dip shows
  const g = jointCashFlow({ start: "2026-11-27", end: "2026-12-24", moves: [
    { date: "2026-11-27", amount: 500 }, { date: "2026-11-28", amount: -800 }, { date: "2026-11-30", amount: 900 }] });
  assert.deepEqual(g.low, { date: "2026-11-28", balance: -300 });
});
