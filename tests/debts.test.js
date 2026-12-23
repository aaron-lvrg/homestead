import assert from "node:assert/strict";
import { test } from "node:test";
import { latestBalance, projectNetWorth } from "../shared/accounts.js";
import { debtBalances, debtPaydown, debtProblem, debtSchedule, payoff } from "../shared/debts.js";

test("debt payoff", () => {
  assert.deepEqual(payoff(1000, 100, 0), { months: 10, interest: 0 });
  const withApr = payoff(1000, 100, 12); // 1% a month
  assert.equal(withApr.months, 11);
  assert.ok(withApr.interest > 50 && withApr.interest < 60);
  assert.equal(payoff(1000, 5, 12), null); // £5 doesn't cover £10 interest
  assert.deepEqual(payoff(0, 50), { months: 0, interest: 0 });
});

test("loans in the projection: fixed payment, 0% interest, stops when cleared", () => {
  const bal = [{ account_id: "l", date: "2026-12-01", balance: 600, created_at: "1" }];
  const loan = (more) => [{ id: "l", type: "debt", ...more }];
  const falls = (more, n) => Array.from({ length: n }, (_, i) => Math.round(debtPaydown(loan(more), bal, i) * 100) / 100);
  assert.deepEqual(falls({ apr: 0, payment: 250 }, 4), [250, 250, 100, 0]);
  assert.deepEqual(falls({ apr: null, payment: 250 }, 1), [250]);
  assert.deepEqual(falls({ apr: 12, payment: 106 }, 2), [100, 101]); // 1% a month comes out of the payment first
  assert.deepEqual(falls({ apr: 12, payment: 1 }, 1), [-5]); // doesn't cover the interest
  assert.deepEqual(falls({ payment: 250, archived: true }, 1), [0]);
  // growth is for savings only: the house stays put while its loan comes down
  const rows = projectNetWorth([{ date: "2026-12-01", value: 1000 + 5000 - 600 }], { planFor: () => 0, growth: 12, ahead: 4,
    fixed: 5000 - 600, fixedPaydown: (i) => debtPaydown(loan({ apr: 0, payment: 250 }), bal, i) });
  assert.equal(Math.round(rows[1].projected), 1010 + 5000 - 350);
  assert.equal(Math.round(rows.at(-1).projected), 1041 + 5000);
});

// Rows for one debt, as account_balances holds them. typed/pay add one; owed is what the app would show.
const ledger = () => {
  const rows = [];
  const add = (r) => { rows.push({ id: `r${rows.length}`, account_id: "d", created_at: new Date(Date.UTC(2026, 11, 1) + rows.length * 1000).toISOString(), balance: 0, paid: null, ...r }); return rows.at(-1).id; };
  const settle = () => { const now = debtBalances(rows); for (const r of rows) if (now.has(r.id)) r.balance = now.get(r.id); };
  return { rows, typed: (date, balance) => add({ date, balance }), pay: (date, paid, rate = 0) => add({ date, paid, rate }),
    drop: (id) => rows.splice(rows.findIndex((r) => r.id === id), 1),
    owed: () => { settle(); return latestBalance(rows, "d").balance; } };
};

test("bills paying off a debt: two bills on one interest-free loan", () => {
  const l = ledger();
  l.typed("2026-12-01", 300);
  const a = l.pay("2026-12-02", 40.5);
  assert.equal(l.owed(), 259.5);
  const b = l.pay("2026-12-16", 20);
  assert.equal(l.owed(), 239.5);
  l.drop(a); // unticked, out of order
  assert.equal(l.owed(), 280);
  l.rows.find((r) => r.id === b).paid = 25; // a different amount came out
  assert.equal(l.owed(), 275);
  l.drop(b);
  assert.equal(l.owed(), 300);
  // both on the same day, no rate at all
  l.pay("2027-01-02", 40.5, null); l.pay("2027-01-02", 20, null);
  assert.equal(l.owed(), 239.5);
  l.pay("2027-02-02", 500); // never below zero
  assert.equal(l.owed(), 0);
});

test("bills paying off a debt: a typed balance is the truth from its date", () => {
  const l = ledger();
  l.typed("2026-12-01", 300);
  const early = l.pay("2026-12-02", 40.5);
  l.typed("2026-12-10", 210);
  assert.equal(l.owed(), 210);
  const late = l.pay("2026-12-05", 20), sameDay = l.pay("2026-12-10", 20); // ticked afterwards, but dated on or before it
  assert.equal(l.owed(), 210);
  for (const id of [early, late, sameDay]) { l.drop(id); assert.equal(l.owed(), 210); }
  l.pay("2026-12-16", 20);
  assert.equal(l.owed(), 190);
  const none = ledger(); // a payment from before the first balance has nothing to come off
  const id = none.pay("2026-11-02", 20); none.typed("2026-12-01", 100);
  assert.equal(debtBalances(none.rows).get(id), null);
  assert.equal(none.rows.at(-1).balance, 100);
});

test("bills paying off a debt: interest comes out of the payment first", () => {
  const month = (days, owed, rate) => owed * rate / 100 * days / 365;
  const l = ledger();
  l.typed("2026-12-02", 200000);
  l.pay("2027-01-02", 1200, 4.5);
  const jan = 200000 - (1200 - month(31, 200000, 4.5));
  assert.ok(Math.abs(l.owed() - jan) < 0.01, `${l.owed()}`);
  // two payments in one month: together they cover one month's interest, not two
  const two = ledger();
  two.typed("2026-12-02", 200000);
  two.pay("2026-12-16", 600, 4.5); two.pay("2027-01-02", 600, 4.5);
  assert.ok(Math.abs(two.owed() - jan) < 2, `${two.owed()} vs ${jan}`);
  // a small first payment doesn't let the second one skip the rest of the interest
  const small = ledger();
  small.typed("2026-12-02", 200000);
  small.pay("2027-01-01", 10, 4.5);
  assert.equal(small.owed(), 200000);
  small.pay("2027-01-02", 1190, 4.5);
  assert.ok(Math.abs(small.owed() - jan) < 0.02, `${small.owed()} vs ${jan}`);
});

test("which accounts a bill can pay off", () => {
  assert.equal(debtProblem({ type: "debt", apr: null }), null);
  assert.equal(debtProblem({ type: "credit", apr: 20 }), null);
  assert.equal(debtProblem({ type: "mortgage", apr: 0 }), null);
  assert.match(debtProblem({ type: "mortgage", name: "House", apr: null }), /Set the interest rate on House/);
  assert.match(debtProblem({ type: "isa" }), /only pay off/);
  assert.match(debtProblem(undefined), /only pay off/);
});

test("debt schedule", () => {
  assert.deepEqual(debtSchedule(1000, 300), [700, 400, 100, 0]);
  assert.equal(debtSchedule(1000, 300).length, payoff(1000, 300).months); // same answer as payoff
  assert.equal(debtSchedule(1200, 100, 12).length, payoff(1200, 100, 12).months);
  assert.deepEqual(debtSchedule(1000, 5, 12), []); // payment doesn't cover the interest
  assert.deepEqual(debtSchedule(0, 100), []);
});
