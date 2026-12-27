import assert from "node:assert/strict";
import { test } from "node:test";
import { planPots } from "../shared/potplan.js";
import { personNamed } from "../shared/people.js";
import { eta, goalStatus, monthsTo, pendingTopups, potBalance, potPace, runningSeries, startsLater, startWait } from "../shared/pots.js";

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

test("top-ups count what's already in, however it was added", () => {
  const pots = [{ id: "holiday", monthly: 400 }], at = (rows) => pendingTopups(rows.map((r) => ({ pot_id: "holiday", date: "2026-12-05", ...r })), pots, { key: "2026-12", today: "2026-12-20" });
  assert.equal(at([])[0].left, 400);
  assert.deepEqual(at([{ amount: 300, note: "Payday" }]).map((p) => [p.moved, p.left]), [[300, 100]]);
  assert.deepEqual(at([{ amount: 300, note: "" }, { amount: 100, note: "Monthly top-up" }]), []);
  assert.deepEqual(at([{ amount: 400, note: "Monthly top-up" }, { amount: -250, note: "Flights" }]), []); // spending it doesn't ask for it again
  assert.equal(at([{ amount: 400, note: "Monthly top-up", date: "2026-11-30" }])[0].left, 400); // last month's
  for (const note of ["Starting balance", "Balance went up", "Interest", "Left over from Nov 2026 Food"]) assert.equal(at([{ amount: 400, note }])[0].left, 400, note);
  assert.equal(at([{ amount: 133.33 }, { amount: 133.33 }])[0].left, 133.34);
});

test("a pot can start on a later day", () => {
  const pot = { id: "car", monthly: 100, start_date: "2027-01-29" };
  const left = (p, key, today) => pendingTopups([], [p], { key, today }).length;
  assert.equal(left(pot, "2027-01", "2027-01-28"), 0);
  assert.equal(left(pot, "2027-01", "2027-01-29"), 1);
  assert.equal(left({ ...pot, start_date: null }, "2026-12", "2026-12-25"), 1);
  // a line in the budget is a plan for that month, so it wins
  const [planned] = planPots({ pots: [pot], budget_lines: [{ month: "2026-12", pot_id: "car", planned: 60 }] }, "2026-12");
  assert.equal(startsLater(planned, "2026-12-25"), false);
  assert.equal(left(planned, "2026-12", "2026-12-25"), 1);
  // the goal date moves by the months nothing goes in
  assert.equal(startWait(pot, "2026-12-25"), 0); // next month
  assert.equal(startWait({ ...pot, start_date: "2027-04-01" }, "2026-12-25"), 3);
  assert.equal(startWait(pot, "2027-02-10"), 0);
  assert.equal(monthsTo(0, 800, 100, 0, 3), 11);
  assert.equal(monthsTo(0, 1200, 100, 5, 3), 15);
  assert.equal(goalStatus({ target: 1200, target_date: "2027-12-15" }, 0, 100, "2026-12-15", 0, 3).state, "behind");
});

test("each person is only asked for their own part of a pot", () => {
  const db = { pots: [{ id: "holiday", owner: "joint", monthly: 683 }, { id: "a-car", owner: "a", monthly: 100 }, { id: "gifts", owner: "joint", monthly: 50 }],
    budget_lines: [{ month: "2027-01", pot_id: "holiday", owner: "a", planned: 300 }, { month: "2027-01", pot_id: "holiday", owner: "b", planned: 100 }] };
  const pots = planPots(db, "2027-01");
  const left = (who, rows = []) => Object.fromEntries(pendingTopups(rows.map((r) => ({ date: "2027-01-05", ...r })), pots, { who, key: "2027-01", today: "2027-01-05" }).map((p) => [p.id, p.left]));
  assert.deepEqual(left(), { holiday: 400, "a-car": 100, gifts: 50 });
  assert.deepEqual(left("a"), { holiday: 300, "a-car": 100, gifts: 50 });
  assert.deepEqual(left("b"), { holiday: 100, gifts: 50 });
  const paid = [{ pot_id: "holiday", amount: 300, paid_by: "a" }, { pot_id: "a-car", amount: 100, paid_by: "a" }, { pot_id: "gifts", amount: 50, paid_by: "a" }];
  assert.deepEqual(left("a", paid), {});
  assert.deepEqual(left("b", paid), { holiday: 100 });
  // nobody's name on it: neither is asked for more than the pot is short
  assert.equal(left("a", [{ pot_id: "holiday", amount: 300 }]).holiday, 100);
  assert.equal(left("b", [{ pot_id: "holiday", amount: 400 }]).holiday, undefined);
  assert.equal(left("b", [{ pot_id: "holiday", amount: 350, paid_by: "a" }]).holiday, 50); // the other one put in extra
});

test("whose sign-in is it", () => {
  const people = { a: "Sam", b: "Alex" };
  assert.equal(personNamed("sam", people), "a");
  assert.equal(personNamed("Alex Taylor", people), "b");
  assert.equal(personNamed("Samantha", people), "");
  assert.equal(personNamed("", people), "");
  assert.equal(personNamed(undefined, people), "");
  assert.equal(personNamed("Sam", { a: "Sam", b: "Sam" }), "");
  assert.equal(personNamed("Sam", { a: "", b: "Alex" }), "");
});
