import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ACCOUNT_TYPES, balanceCheck, countsInNetWorth, fixedWorth, latestBalance, monthlyNetWorth, netWorthNow, netWorthParts, netWorthSeries,
  projectNetWorth, rowProblem, savingsInterest,
} from "../shared/accounts.js";
import { visibleFor } from "../shared/budget.js";
import { debtPaydown } from "../shared/debts.js";
import { sum } from "../shared/format.js";
import { goalStatus, monthsTo } from "../shared/pots.js";

test("net worth carries balances forward and subtracts debts", () => {
  const acc = [{ id: "cur", type: "savings" }, { id: "card", type: "credit" }];
  const bal = [
    { account_id: "cur", date: "2026-01-01", balance: 1000, created_at: "1" },
    { account_id: "card", date: "2026-01-01", balance: 200, created_at: "2" },
    { account_id: "cur", date: "2026-02-01", balance: 1500, created_at: "3" },
  ];
  assert.deepEqual(netWorthSeries(acc, bal), [{ date: "2026-01-01", value: 800 }, { date: "2026-02-01", value: 1300 }]);
  assert.equal(latestBalance(bal, "cur").balance, 1500);
});

test("net worth projection", () => {
  const series = [{ date: "2026-01-28", value: 1000 }, { date: "2026-03-28", value: 1150 }];
  const rows = projectNetWorth(series, { planFor: () => 100, paydown: 0, ahead: 2 });
  assert.equal(rows[1].planned, 1200); // two months of plan from 1000
  assert.equal(rows[1].projected, 1150); // projection starts from the real value
  assert.deepEqual(rows.slice(2).map((r) => [r.date, r.projected]), [["2026-04-28", 1250], ["2026-05-28", 1350]]);
  const grown = projectNetWorth([{ date: "2026-01-28", value: 1200 }], { planFor: () => 0, growth: 12, ahead: 1 });
  assert.equal(Math.round(grown[1].projected), 1212); // 1% a month
  const acc = [{ id: "loan", type: "debt" }, { id: "cur", type: "current" }];
  const bal = [{ account_id: "loan", date: "2026-01-01", balance: 1000 }, { account_id: "loan", date: "2026-11-01", balance: 200 },
    { account_id: "cur", date: "2026-01-01", balance: 5 }];
  assert.equal(Math.round(debtPaydown(acc, bal)), 80); // 800 over ~10 months
  assert.equal(Math.round(debtPaydown(acc, bal, 2)), 40); // only 40 left by the third month
  assert.equal(debtPaydown(acc, bal, 3), 0);
});

test("current accounts stay out of net worth unless switched on", () => {
  assert.equal(countsInNetWorth({ type: "current" }), false);
  assert.equal(countsInNetWorth({ type: "current", in_net_worth: true }), true);
  assert.equal(countsInNetWorth({ type: "isa", in_net_worth: false }), false);
  const bal = [{ account_id: "cur", date: "2026-01-01", balance: 900, created_at: "1" }, { account_id: "isa", date: "2026-01-01", balance: 100, created_at: "2" }];
  assert.deepEqual(netWorthSeries([{ id: "cur", type: "current" }, { id: "isa", type: "isa" }], bal), [{ date: "2026-01-01", value: 100 }]);
});

const HOUSEHOLD = () => ({
  accounts: [{ id: "isa", type: "isa", owner: "a", name: "ISA", in_net_worth: true }, { id: "card", type: "credit", owner: "b", name: "Card" }, { id: "cur", type: "current", owner: "joint", name: "Current" }],
  account_balances: [{ account_id: "isa", date: "2026-10-01", balance: 9000, created_at: "1" }, { account_id: "isa", date: "2026-11-01", balance: 10000, created_at: "2" },
    { account_id: "card", date: "2026-11-01", balance: 500, created_at: "3" }, { account_id: "cur", date: "2026-11-01", balance: 700, created_at: "4" }],
  pots: [{ id: "xmas" }], pot_entries: [{ pot_id: "xmas", date: "2026-11-02", amount: 100, created_at: "5" }],
});
const own = (db, id, type, balance, more = {}) => {
  db.accounts.push({ id, type, owner: "joint", name: id, ...more });
  db.account_balances.push({ account_id: id, date: "2026-12-01", balance, created_at: "9" });
};

test("net worth views: a pension, house, car, mortgage or loan doesn't move the savings figure", () => {
  const db = HOUSEHOLD();
  const now = (view, rows = db.accounts) => netWorthNow(db, rows, db.pots, view);
  const series = (view) => netWorthSeries(db.accounts, db.account_balances, db.pots, db.pot_entries, view);
  const before = series();
  assert.equal(now(), 9600);
  assert.equal(now("everything"), 9600); // the same until there's something to add
  own(db, "pension a", "pension", 30000, { owner: "a" });
  own(db, "pension b", "pension", 20000, { owner: "b", in_net_worth: null }); // null = automatic, as the form saves it
  assert.equal(now(), 9600);
  assert.equal(now("everything"), 59600);
  own(db, "house", "property", 250000);
  own(db, "car", "vehicle", 12000, { owner: "a" });
  own(db, "mortgage", "mortgage", 200000);
  own(db, "family loan", "debt", 8000, { apr: 0, payment: 250 });
  assert.equal(now(), 9600);
  assert.deepEqual(series(), before); // no jump, and no extra dates
  assert.equal(now("everything"), 59600 + 250000 + 12000 - 200000 - 8000);
  assert.equal(series("everything").at(-1).value, now("everything"));
  const parts = netWorthParts(db, db.accounts, db.pots);
  assert.deepEqual(parts.map((p) => [p.id, p.value]), [["savings", 9600], ["pension", 50000], ["property", 250000], ["vehicle", 12000], ["mortgage", -200000], ["debt", -8000]]);
  assert.equal(sum(parts, "value"), now("everything"));
  // one person: their own things plus joint ones
  assert.equal(now("everything", visibleFor("b")(db.accounts)), 100 - 500 + 20000 + 250000 - 200000 - 8000);
  // growth applies to savings and pensions, not to the house, the car or their loans
  assert.equal(fixedWorth(db, db.accounts, "everything"), 250000 + 12000 - 200000 - 8000);
  assert.equal(fixedWorth(db, db.accounts, "savings"), 0);
});

test("net worth views: an explicit choice on an account wins", () => {
  const db = HOUSEHOLD();
  const both = () => ["savings", "everything"].map((view) => netWorthNow(db, db.accounts, db.pots, view));
  own(db, "pension", "pension", 30000, { apr: 12 });
  const pension = db.accounts.at(-1);
  assert.deepEqual(both(), [9600, 39600]);
  assert.deepEqual(["savings", "everything"].map((view) => savingsInterest(db, db.accounts, db.pots, view)), [0, 300]);
  pension.in_net_worth = true;
  assert.deepEqual(both(), [39600, 39600]);
  assert.deepEqual(netWorthParts(db, db.accounts, db.pots).map((p) => [p.id, p.value]), [["savings", 39600]]); // not listed twice
  pension.in_net_worth = false;
  assert.deepEqual(both(), [9600, 9600]);
});

test("net worth views: a negative total", () => {
  const db = HOUSEHOLD();
  own(db, "car", "vehicle", 9000);
  own(db, "car loan", "debt", 30000);
  assert.equal(netWorthNow(db, db.accounts, db.pots, "everything"), -11400);
  assert.equal(netWorthSeries(db.accounts, db.account_balances, db.pots, db.pot_entries, "everything").at(-1).value, -11400);
  assert.equal(netWorthNow(db, db.accounts, db.pots), 9600);
});

test("monthly balance check", () => {
  const db = {
    accounts: [{ id: "isa", owner: "a", type: "isa" }, { id: "loan", owner: "joint", type: "debt" }, { id: "new", owner: "b", type: "current" }, { id: "old", owner: "a", type: "savings", archived: true }],
    account_balances: [{ account_id: "isa", date: "2026-12-03", balance: 500, created_at: "1" }, { account_id: "loan", date: "2026-11-20", balance: 300, created_at: "2" },
      { account_id: "loan", date: "2026-12-02", balance: 259.5, paid: 40.5, created_at: "3" }],
    pots: [{ id: "xmas", owner: "joint" }, { id: "inside", owner: "a", held_in: "isa" }, { id: "secret", owner: "b", locked: true }],
    pot_entries: [{ pot_id: "xmas", date: "2026-11-05", amount: 50 }, { pot_id: "xmas", date: "2026-11-25", amount: 25 }],
  };
  const all = (rows) => rows;
  const check = balanceCheck(db, all, null, "2026-12");
  // closed accounts, pots inside an account and locked pots aren't asked about
  assert.deepEqual(check.items.map((i) => [i.id, i.value, i.updated, i.done]),
    [["isa", 500, "2026-12-03", true], ["loan", 259.5, "2026-12-02", false], ["new", null, null, false], ["xmas", 75, "2026-11-25", false]]);
  assert.equal(check.pending, 3); // a bill lowering the loan isn't a check
  const state = { period: "2026-12", pots: ["xmas"], dismissed: ["a"] };
  assert.equal(balanceCheck(db, all, state, "2026-12").pending, 2);
  assert.deepEqual(["all", "a", "b"].map((o) => balanceCheck(db, all, state, "2026-12", o).dismissed), [false, true, false]);
  assert.equal(balanceCheck(db, all, { ...state, dismissed: ["all"] }, "2026-12", "b").dismissed, true);
  const next = balanceCheck(db, all, state, "2027-01", "a"); // a new period asks again
  assert.deepEqual([next.dismissed, next.pending], [false, 4]);
  assert.deepEqual(balanceCheck(db, visibleFor("b"), null, "2026-12", "b").items.map((i) => i.id), ["loan", "new", "xmas"]);
});

test("unknown account types are refused", () => {
  for (const { id } of ACCOUNT_TYPES) assert.equal(rowProblem("accounts", { type: id }), null);
  assert.equal(rowProblem("accounts", { name: "ISA" }), null);
  assert.match(rowProblem("accounts", { type: "car" }), /^Unknown account type "car".*vehicle/);
  assert.match(rowProblem("bills", { frequency: "bimonthly" }), /^Unknown bill frequency/);
  assert.equal(rowProblem("todos", { type: "car" }), null);
});

test("pots in net worth: bank-app pots count, pots held in an account don't double count", () => {
  const acc = [{ id: "isa", type: "isa" }];
  const bal = [{ account_id: "isa", date: "2026-02-01", balance: 5000, created_at: "1" }];
  const pots = [{ id: "xmas" }, { id: "emergency", held_in: "isa" }];
  const entries = [
    { pot_id: "xmas", date: "2026-01-15", amount: 100, created_at: "a" },
    { pot_id: "emergency", date: "2026-01-20", amount: 5000, created_at: "b" },
    { pot_id: "xmas", date: "2026-02-15", amount: 50, created_at: "c" },
  ];
  assert.deepEqual(netWorthSeries(acc, bal, pots, entries),
    [{ date: "2026-01-15", value: 100 }, { date: "2026-02-01", value: 5100 }, { date: "2026-02-15", value: 5150 }]);
});

test("net worth by month", () => {
  const rows = [
    { date: "2026-10-03", value: 1000 }, { date: "2026-10-30", value: 1200 },
    { date: "2026-11-16", value: 1500, projected: 1500 },
    { date: "2026-12-28", projected: 1900 }, { date: "2027-01-28", projected: 2300 },
  ];
  assert.deepEqual(monthlyNetWorth(rows), [
    { month: "2026-10", worth: 1200, change: null },
    { month: "2026-11", worth: 1500, change: 300 },
    { month: "2026-12", worth: 1900, future: true, change: 400 },
    { month: "2027-01", worth: 2300, future: true, change: 400 },
  ]);
  assert.deepEqual(monthlyNetWorth(rows, 1).map((m) => m.month), ["2026-11", "2026-12", "2027-01"]);
});

test("interest on savings", () => {
  assert.equal(monthsTo(0, 1200, 100, 0), 12);
  assert.equal(monthsTo(0, 1200, 100, 5), 12); // £100/month at 5% reaches £1,227 in 12, £1,124 in 11
  assert.equal(monthsTo(1000, 1100, 0, 12), 10); // interest alone: 1% a month
  assert.equal(monthsTo(1000, 1100, 0, 0), Infinity);
  const g = { target: 1200, target_date: "2027-11-15" };
  const plain = goalStatus(g, 0, 100, "2026-11-15").needMonthly;
  const withRate = goalStatus(g, 0, 100, "2026-11-15", 5).needMonthly;
  assert.ok(withRate < plain && withRate > 95, `${withRate}`); // interest means a little less each month
  assert.equal(goalStatus(g, 1190, 0, "2026-11-15", 5).state, "on-track"); // interest alone gets there
  const series = [{ date: "2026-11-01", value: 1000 }];
  assert.equal(projectNetWorth(series, { planFor: () => 0, interest: 10, ahead: 2 }).at(-1).projected, 1020);
});
