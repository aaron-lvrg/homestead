import assert from "node:assert/strict";
import { test } from "node:test";
import { eta, goalStatus, monthsTo, potBalance, potPace, runningSeries } from "../shared/pots.js";

test("goals and pots", () => {
  assert.equal(monthsTo(300, 300, 50), 0);
  assert.equal(monthsTo(0, 300, 0), Infinity);
  assert.equal(monthsTo(100, 300, 60), 4); // 200/60 rounds up
  assert.equal(eta(2, "2026-11"), "Jan 2027 (2 months)");
  assert.equal(potBalance([{ pot_id: "a", amount: 50 }, { pot_id: "a", amount: -20 }, { pot_id: "b", amount: 9 }], "a"), 30);
  assert.deepEqual(runningSeries([{ date: "2026-02-01", amount: 5 }, { date: "2026-01-01", amount: 10 }, { date: "2026-02-01", amount: 1 }]),
    [{ date: "2026-01-01", value: 10 }, { date: "2026-02-01", value: 16 }]);
  const g = { target: 1200, target_date: "2027-11-15" };
  assert.equal(goalStatus(g, 0, 100, "2026-11-15").state, "on-track"); // 12 months * 100
  assert.equal(goalStatus(g, 0, 50, "2026-11-15").state, "behind");
  assert.equal(goalStatus(g, 1200, 0, "2026-11-15").state, "ready");
});

test("pot pace", () => {
  const p = potPace({ budget: 300, start: "2026-11-01", end: "2026-11-30", today: "2026-11-10",
    spends: [{ date: "2026-11-02", amount: 40 }, { date: "2026-11-09", amount: 30 }, { date: "2026-11-09", amount: -50 }] });
  assert.equal(p.points.length, 30);
  assert.equal(p.expected, 100); // 10 of 30 days of £300
  assert.equal(p.spent, 70); // the -50 is money added, not spending
  assert.equal(p.diff, 30); // £30 under pace
  assert.equal(p.points[10].spent, null); // the 11th is in the future
});
