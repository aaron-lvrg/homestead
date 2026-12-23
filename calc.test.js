import { test } from "node:test";
import assert from "node:assert/strict";
import * as c from "./src/calc.js";
import { balanceCheck, monthTotals, fixedWorth, netWorthNow, netWorthParts, savingsInterest, shareWeight, visibleFor } from "./src/money.js";
import { publicApi } from "./api-v1.js";

test("goals and pots", () => {
  assert.equal(c.monthsTo(300, 300, 50), 0);
  assert.equal(c.monthsTo(0, 300, 0), Infinity);
  assert.equal(c.monthsTo(100, 300, 60), 4); // 200/60 rounds up
  assert.equal(c.eta(2, "2026-11"), "Jan 2027 (2 months)");
  assert.equal(c.potBalance([{ pot_id: "a", amount: 50 }, { pot_id: "a", amount: -20 }, { pot_id: "b", amount: 9 }], "a"), 30);
  assert.deepEqual(c.runningSeries([{ date: "2026-02-01", amount: 5 }, { date: "2026-01-01", amount: 10 }, { date: "2026-02-01", amount: 1 }]),
    [{ date: "2026-01-01", value: 10 }, { date: "2026-02-01", value: 16 }]);
  const g = { target: 1200, target_date: "2027-11-15" };
  assert.equal(c.goalStatus(g, 0, 100, "2026-11-15").state, "on-track"); // 12 months * 100
  assert.equal(c.goalStatus(g, 0, 50, "2026-11-15").state, "behind");
  assert.equal(c.goalStatus(g, 1200, 0, "2026-11-15").state, "ready");
});

test("dates and bills", () => {
  assert.equal(c.addMonths("2026-11", 3), "2027-02");
  assert.equal(c.addMonths("2026-01", -1), "2025-12");
  assert.equal(c.nextDue({ start_date: "2026-01-31", frequency: "monthly" }, "2026-02-15"), "2026-02-28"); // clamped
  assert.equal(c.nextDue({ start_date: "2026-01-31", frequency: "monthly" }, "2026-03-01"), "2026-03-31"); // keeps the 31st
  assert.equal(c.nextDue({ start_date: "2026-11-01", frequency: "weekly" }, "2026-11-09"), "2026-11-15");
  assert.equal(c.nextDue({ start_date: "2027-05-01", frequency: "yearly" }, "2026-11-15"), "2027-05-01"); // future start
  assert.equal(c.billMonthly({ amount: 120, frequency: "yearly" }), 10);
  assert.deepEqual(c.dueDatesInMonth({ start_date: "2026-03-02", frequency: "yearly" }, "2027-03"), ["2027-03-02"]);
  assert.deepEqual(c.dueDatesInMonth({ start_date: "2026-03-02", frequency: "yearly" }, "2027-04"), []);
  assert.equal(c.dueDatesInMonth({ start_date: "2026-11-02", frequency: "weekly" }, "2026-11").length, 5); // 2,9,16,23,30
  assert.deepEqual(c.dueDatesInMonth({ start_date: "2026-12-01", frequency: "monthly" }, "2026-11"), []); // not started yet
});

test("bills every 1, 2, 3 or 6 months", () => {
  const every2 = { start_date: "2027-02-02", frequency: "every-2-months", amount: 20 };
  assert.equal(c.nextDue(every2, "2027-01-01"), "2027-02-02"); // nothing before it starts
  assert.equal(c.nextDue(every2, "2027-02-02"), "2027-02-02");
  assert.equal(c.nextDue(every2, "2027-02-03"), "2027-04-02"); // not March
  assert.equal(c.nextDue(every2, "2027-12-03"), "2028-02-02"); // over the year end
  assert.deepEqual(c.dueDatesInMonth(every2, "2027-03"), []);
  assert.deepEqual(c.dueDatesInMonth(every2, "2027-04"), ["2027-04-02"]);
  const dates = (bill, n) => { const out = []; let d = bill.start_date; while (out.length < n) { d = c.nextDue(bill, d); out.push(d); d = c.addDays(d, 1); } return out; };
  assert.deepEqual(dates({ start_date: "2026-12-31", frequency: "every-2-months" }, 5),
    ["2026-12-31", "2027-02-28", "2027-04-30", "2027-06-30", "2027-08-31"]); // shorter months clamp, then back to the 31st
  assert.deepEqual(dates({ start_date: "2027-12-29", frequency: "every-2-months" }, 3), ["2027-12-29", "2028-02-29", "2028-04-29"]); // leap year
  assert.deepEqual(dates({ start_date: "2026-11-30", frequency: "quarterly" }, 3), ["2026-11-30", "2027-02-28", "2027-05-30"]);
  assert.deepEqual(dates({ start_date: "2026-08-31", frequency: "every-6-months" }, 3), ["2026-08-31", "2027-02-28", "2027-08-31"]);
  assert.deepEqual(["weekly", "monthly", "every-2-months", "quarterly", "every-6-months", "yearly"].map((frequency) => c.billMonthly({ amount: 60, frequency })),
    [260, 60, 30, 20, 10, 5]);
  assert.equal(c.billMonthly(every2), 10);
  assert.ok(c.FREQUENCIES.every((f) => c.FREQ_LABEL[f]));
});

test("bills every 2 months in payday-to-payday budgets, with shares", () => {
  const bill = { id: "x", amount: 20, start_date: "2027-02-02", frequency: "every-2-months", owner: "joint", active: true };
  const db = { bills: [bill], bill_payments: [], budget_lines: [], spends: [] };
  const setting = (id, fallback) => fallback;
  const out = (key, owner) => monthTotals(db, visibleFor(owner), key, shareWeight(db, setting, owner)).plannedOut;
  try {
    c.setPayday({ day: 25 }); // February's budget is 25 Jan - 24 Feb
    assert.deepEqual(["2027-01", "2027-02", "2027-03", "2027-04", "2027-05"].map((k) => out(k)), [0, 20, 0, 20, 0]);
    assert.deepEqual(["2027-02", "2027-03", "2027-04"].map((k) => out(k, "a") + out(k, "b")), [20, 0, 20]);
    // paydays move, so one period can hold two payments of a monthly bill and the next none
    c.setPayday({ type: "last-friday" }); // 26 Feb - 25 Mar, then 26 Mar - 29 Apr
    assert.deepEqual(c.dueDatesInMonth({ start_date: "2027-01-28", frequency: "monthly" }, "2027-04"), ["2027-03-28", "2027-04-28"]);
    assert.deepEqual(c.dueDatesInMonth({ start_date: "2027-01-28", frequency: "every-2-months" }, "2027-04"), ["2027-03-28"]);
    assert.deepEqual(c.dueDatesInMonth({ start_date: "2027-01-28", frequency: "every-2-months" }, "2027-05"), []);
  } finally { c.setPayday(null); }
});

test("unknown bill frequencies are refused", () => {
  for (const frequency of c.FREQUENCIES) assert.equal(c.billProblem({ frequency }), null);
  assert.equal(c.billProblem({ name: "Water" }), null); // left out: the default, or unchanged
  for (const frequency of ["bimonthly", "Monthly", "", null, 2, "constructor"])
    assert.match(c.billProblem({ frequency }), /^Unknown bill frequency .*every-2-months/);
});

test("MCP: bill frequencies are listed, and a refused bill comes back as an error", async () => {
  // the same check server.js makes in createRow and updateRow, without a database
  const save = async (...args) => { const data = args.at(-2), error = c.billProblem(data); return error ? { code: 400, body: { error } } : { code: 200, body: data }; };
  const api = publicApi({ db: null, COLS: { bills: new Set(["frequency"]) }, COL_TYPES: { bills: { frequency: "text" } },
    send: (res, code, body) => { res.body = body; }, readJson: async (req) => req.msg, privacy: async () => ({}), createRow: save, updateRow: save });
  const call = async (method, params) => {
    const res = {};
    await api.handle({ method: "POST", headers: {}, msg: { id: 1, method, params } }, res, new URL("http://x/api/mcp"), { scope: "write" });
    return res.body.result;
  };
  const { tools } = await call("tools/list");
  for (const name of ["create_record", "update_record"]) {
    const { description } = tools.find((t) => t.name === name);
    for (const f of c.FREQUENCIES) assert.ok(description.includes(f), `${name} lists ${f}`);
    const bad = await call("tools/call", { name, arguments: { table: "bills", id: "1", data: { frequency: "bimonthly" } } });
    assert.equal(bad.isError, true);
    assert.match(bad.content[0].text, /Unknown bill frequency "bimonthly"/);
    assert.ok(!(await call("tools/call", { name, arguments: { table: "bills", id: "1", data: { frequency: "every-2-months" } } })).isError);
  }
});

test("net worth carries balances forward and subtracts debts", () => {
  const acc = [{ id: "cur", type: "savings" }, { id: "card", type: "credit" }];
  const bal = [
    { account_id: "cur", date: "2026-01-01", balance: 1000, created_at: "1" },
    { account_id: "card", date: "2026-01-01", balance: 200, created_at: "2" },
    { account_id: "cur", date: "2026-02-01", balance: 1500, created_at: "3" },
  ];
  assert.deepEqual(c.netWorthSeries(acc, bal), [{ date: "2026-01-01", value: 800 }, { date: "2026-02-01", value: 1300 }]);
  assert.equal(c.latestBalance(bal, "cur").balance, 1500);
});

test("weekly spending and joint split", () => {
  assert.equal(c.weeksLeft("2026-11", "2026-11-15"), 3); // 16 days incl. today
  assert.equal(c.weeksLeft("2026-11", "2026-11-30"), 1);
  assert.equal(c.weeksLeft("2026-10", "2026-11-15"), 0);
  assert.equal(c.weeksLeft("2026-12", "2026-11-15"), 5); // 31 days
  assert.deepEqual(c.jointSplit(2000, 3000, 2000, "income"), { a: 1200, b: 800 });
  assert.deepEqual(c.jointSplit(1000.01, 1, 1, "equal"), { a: 500.01, b: 500 });
  assert.deepEqual(c.jointSplit(100, 0, 0, "income"), { a: 50, b: 50 });
  assert.equal(c.checkinWeekStart("2026-11-15"), "2026-11-13"); // Sunday -> Friday before (the default)
  assert.equal(c.checkinWeekStart("2026-11-13"), "2026-11-13");
  assert.equal(c.checkinWeekStart("2026-11-15", 0), "2026-11-15"); // Sunday check-ins
  assert.equal(c.checkinWeekStart("2026-11-14", 0), "2026-11-08");
  assert.equal(c.checkinWeekStart("2026-11-16", 1), "2026-11-16"); // Monday
  c.setCheckinDay(0); assert.equal(c.checkinDayName(), "Sunday"); assert.equal(c.checkinWeekStart("2026-11-14"), "2026-11-08");
  c.setCheckinDay(null); assert.equal(c.checkinDayName(), "Friday");
});

test("net worth projection", () => {
  const series = [{ date: "2026-01-28", value: 1000 }, { date: "2026-03-28", value: 1150 }];
  const rows = c.projectNetWorth(series, { planFor: () => 100, paydown: 0, ahead: 2 });
  assert.equal(rows[1].planned, 1200); // two months of plan from 1000
  assert.equal(rows[1].projected, 1150); // projection starts from the real value
  assert.deepEqual(rows.slice(2).map((r) => [r.date, r.projected]), [["2026-04-28", 1250], ["2026-05-28", 1350]]);
  const grown = c.projectNetWorth([{ date: "2026-01-28", value: 1200 }], { planFor: () => 0, growth: 12, ahead: 1 });
  assert.equal(Math.round(grown[1].projected), 1212); // 1% a month
  const acc = [{ id: "loan", type: "debt" }, { id: "cur", type: "current" }];
  const bal = [{ account_id: "loan", date: "2026-01-01", balance: 1000 }, { account_id: "loan", date: "2026-11-01", balance: 200 },
    { account_id: "cur", date: "2026-01-01", balance: 5 }];
  assert.equal(Math.round(c.debtPaydown(acc, bal)), 80); // 800 over ~10 months
  assert.equal(Math.round(c.debtPaydown(acc, bal, 2)), 40); // only 40 left by the third month
  assert.equal(c.debtPaydown(acc, bal, 3), 0);
});

test("payday months", () => {
  c.setPayday({ day: 25 });
  assert.deepEqual(c.periodRange("2026-11"), { start: "2026-10-25", end: "2026-11-24" });
  assert.equal(c.monthKey(new Date(2026, 10, 25)), "2026-12"); // paid 25 Nov -> December's money
  assert.equal(c.periodKeyFor("2026-11-15"), "2026-11");
  assert.deepEqual(c.dueDatesInMonth({ start_date: "2026-01-01", frequency: "monthly" }, "2026-11"), ["2026-11-01"]);
  c.setPayday({ day: 25, weekend: true }); // 25 Oct 2026 is a Sunday -> paid Friday 23rd
  assert.equal(c.periodRange("2026-11").start, "2026-10-23");
  c.setPayday({ day: 5 });
  assert.deepEqual(c.periodRange("2026-11"), { start: "2026-11-05", end: "2026-12-04" });
  c.setPayday({ day: 1 });
  assert.deepEqual(c.periodRange("2026-02"), { start: "2026-02-01", end: "2026-02-28" });
  // Sam: last Friday, Alex: last working day. Month starts on whichever is first.
  c.setPayday({ a: { type: "last-friday" }, b: { type: "last-working" } });
  assert.equal(c.paydayFor({ type: "last-friday" }, "2026-10"), "2026-10-30");
  assert.equal(c.paydayFor({ type: "last-working" }, "2026-08"), "2026-08-28"); // 31 Aug 2026 is a bank holiday Monday
  assert.equal(c.paydayFor({ type: "last-working" }, "2026-10"), "2026-10-30"); // 31 Oct is a Saturday
  assert.equal(c.paydayFor({ type: "last-working" }, "2026-12"), "2026-12-31");
  assert.deepEqual(c.periodRange("2026-11"), { start: "2026-10-30", end: "2026-11-26" }); // next pay Fri 27 Nov
  assert.equal(c.monthKey(new Date(2026, 10, 27)), "2026-12");
  c.setPayday(null);
  assert.equal(c.isCalendarMonths(), true);
});

test("tax years", () => {
  assert.deepEqual(c.taxYear("2026-11-15"), { start: "2026-04-06", end: "2027-04-05", label: "2026/27" });
  assert.equal(c.taxYear("2026-04-05").label, "2025/26");
  assert.equal(c.taxYear("2026-04-06").label, "2026/27");
});

test("debt payoff", () => {
  assert.deepEqual(c.payoff(1000, 100, 0), { months: 10, interest: 0 });
  const withApr = c.payoff(1000, 100, 12); // 1% a month
  assert.equal(withApr.months, 11);
  assert.ok(withApr.interest > 50 && withApr.interest < 60);
  assert.equal(c.payoff(1000, 5, 12), null); // £5 doesn't cover £10 interest
  assert.deepEqual(c.payoff(0, 50), { months: 0, interest: 0 });
});

test("current accounts stay out of net worth unless switched on", () => {
  assert.equal(c.countsInNetWorth({ type: "current" }), false);
  assert.equal(c.countsInNetWorth({ type: "current", in_net_worth: true }), true);
  assert.equal(c.countsInNetWorth({ type: "isa", in_net_worth: false }), false);
  const bal = [{ account_id: "cur", date: "2026-01-01", balance: 900, created_at: "1" }, { account_id: "isa", date: "2026-01-01", balance: 100, created_at: "2" }];
  assert.deepEqual(c.netWorthSeries([{ id: "cur", type: "current" }, { id: "isa", type: "isa" }], bal), [{ date: "2026-01-01", value: 100 }]);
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
  const series = (view) => c.netWorthSeries(db.accounts, db.account_balances, db.pots, db.pot_entries, view);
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
  assert.equal(c.sum(parts, "value"), now("everything"));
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
  assert.equal(c.netWorthSeries(db.accounts, db.account_balances, db.pots, db.pot_entries, "everything").at(-1).value, -11400);
  assert.equal(netWorthNow(db, db.accounts, db.pots), 9600);
});

test("loans in the projection: fixed payment, 0% interest, stops when cleared", () => {
  const bal = [{ account_id: "l", date: "2026-12-01", balance: 600, created_at: "1" }];
  const loan = (more) => [{ id: "l", type: "debt", ...more }];
  const falls = (more, n) => Array.from({ length: n }, (_, i) => Math.round(c.debtPaydown(loan(more), bal, i) * 100) / 100);
  assert.deepEqual(falls({ apr: 0, payment: 250 }, 4), [250, 250, 100, 0]);
  assert.deepEqual(falls({ apr: null, payment: 250 }, 1), [250]);
  assert.deepEqual(falls({ apr: 12, payment: 106 }, 2), [100, 101]); // 1% a month comes out of the payment first
  assert.deepEqual(falls({ apr: 12, payment: 1 }, 1), [-5]); // doesn't cover the interest
  assert.deepEqual(falls({ payment: 250, archived: true }, 1), [0]);
  // growth is for savings only: the house stays put while its loan comes down
  const rows = c.projectNetWorth([{ date: "2026-12-01", value: 1000 + 5000 - 600 }], { planFor: () => 0, growth: 12, ahead: 4,
    fixed: 5000 - 600, fixedPaydown: (i) => c.debtPaydown(loan({ apr: 0, payment: 250 }), bal, i) });
  assert.equal(Math.round(rows[1].projected), 1010 + 5000 - 350);
  assert.equal(Math.round(rows.at(-1).projected), 1041 + 5000);
});

// Rows for one debt, as account_balances holds them. typed/pay add one; owed is what the app would show.
const ledger = () => {
  const rows = [];
  const add = (r) => { rows.push({ id: `r${rows.length}`, account_id: "d", created_at: new Date(Date.UTC(2026, 11, 1) + rows.length * 1000).toISOString(), balance: 0, paid: null, ...r }); return rows.at(-1).id; };
  const settle = () => { const now = c.debtBalances(rows); for (const r of rows) if (now.has(r.id)) r.balance = now.get(r.id); };
  return { rows, typed: (date, balance) => add({ date, balance }), pay: (date, paid, rate = 0) => add({ date, paid, rate }),
    drop: (id) => rows.splice(rows.findIndex((r) => r.id === id), 1),
    owed: () => { settle(); return c.latestBalance(rows, "d").balance; } };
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
  assert.equal(c.debtBalances(none.rows).get(id), null);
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
  assert.equal(c.debtProblem({ type: "debt", apr: null }), null);
  assert.equal(c.debtProblem({ type: "credit", apr: 20 }), null);
  assert.equal(c.debtProblem({ type: "mortgage", apr: 0 }), null);
  assert.match(c.debtProblem({ type: "mortgage", name: "House", apr: null }), /Set the interest rate on House/);
  assert.match(c.debtProblem({ type: "isa" }), /only pay off/);
  assert.match(c.debtProblem(undefined), /only pay off/);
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
  for (const { id } of c.ACCOUNT_TYPES) assert.equal(c.rowProblem("accounts", { type: id }), null);
  assert.equal(c.rowProblem("accounts", { name: "ISA" }), null);
  assert.match(c.rowProblem("accounts", { type: "car" }), /^Unknown account type "car".*vehicle/);
  assert.match(c.rowProblem("bills", { frequency: "bimonthly" }), /^Unknown bill frequency/);
  assert.equal(c.rowProblem("todos", { type: "car" }), null);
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
  assert.deepEqual(c.netWorthSeries(acc, bal, pots, entries),
    [{ date: "2026-01-15", value: 100 }, { date: "2026-02-01", value: 5100 }, { date: "2026-02-15", value: 5150 }]);
});

test("weekly meals", () => {
  const list = c.shoppingList([{ ingredients: "2 Onions\nMince\n\n" }, { ingredients: "onions\n3x eggs\nmince" }]);
  assert.deepEqual(list.map((i) => [i.name, i.qty]), [["3x eggs".slice(3), 3], ["Mince", 2], ["Onions", 3]]);
  const meals = [{ id: 1 }, { id: 2 }, { id: 3 }];
  assert.deepEqual(c.pickMeals(meals, 2, [1]).map((m) => m.id).sort(), [2, 3]);
  assert.equal(c.pickMeals(meals, 5).length, 3);
});

test("shop aisles", () => {
  const a = (n) => c.aisleOf(n);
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

test("routine", () => {
  assert.equal(c.weekStart("2026-11-29"), "2026-11-23"); // Sunday -> Monday before
  assert.equal(c.weekStart("2026-11-23"), "2026-11-23");
  assert.equal(c.addDays("2026-11-30", 2), "2026-12-02");
  const set = c.tickSet([{ item_id: "t", owner: "a", date: "2026-11-24" }, { item_id: "t", owner: "a", date: "2026-11-30" },
    { item_id: "t", owner: "b", date: "2026-11-25" }, { item_id: "w", owner: "a", date: "2026-11-24" }], "a");
  assert.equal(c.weekCount({ id: "t" }, set, "2026-11-29"), 1); // the 30th is next week, b's tick isn't a's
  assert.equal(c.weekCount({ id: "x", auto: "checkin" }, set, "2026-11-29", "2026-11-27"), 1);
  assert.equal(c.weekCount({ id: "x", auto: "checkin" }, set, "2026-11-29", "2026-11-20"), 0);
  assert.equal(c.dayScore([{ id: "t" }, { id: "w" }], set, "2026-11-24"), 1);
  assert.equal(c.dayScore([{ id: "t" }, { id: "w" }], set, "2026-11-25"), 0);
  assert.equal(c.dayScore([], set, "2026-11-25"), null);
});

test("routine streak", () => {
  const daily = [{ id: "x" }, { id: "y" }];
  const both = (d) => [{ item_id: "x", owner: "a", date: d }, { item_id: "y", owner: "a", date: d }];
  const ticks = [...both("2026-11-26"), ...both("2026-11-27"), ...both("2026-11-28"), { item_id: "x", owner: "a", date: "2026-11-29" }];
  const set = c.tickSet(ticks, "a");
  assert.deepEqual(c.streak(daily, set, "2026-11-29"), { days: 4, today: true }); // half a day still counts
  assert.deepEqual(c.streak(daily, set, "2026-11-30"), { days: 4, today: false }); // nothing yet today: still 4
  assert.deepEqual(c.streak(daily, set, "2026-12-01"), { days: 0, today: false }); // nothing on the 30th breaks it
  assert.deepEqual(c.streak([], set, "2026-11-29"), { days: 0, today: false });
});

test("routine nudge wording", () => {
  const daily = [{ id: "w", name: "Water" }, { id: "s", name: "6k steps" }, { id: "c", name: "Cook" }, { id: "h", name: "Hygiene" }];
  const day = (d, ids) => ids.map((id) => ({ item_id: id, owner: "a", date: d }));
  const all = ["w", "s", "c", "h"];
  const set = (ticks) => c.tickSet(ticks, "a");
  assert.equal(c.routineNudge("Sam", daily, set(day("2026-11-29", all)), "2026-11-29"), null);
  assert.deepEqual(c.routineNudge("Sam", daily, set([]), "2026-11-29").title, "🌙 Quick routine check");
  assert.deepEqual(c.routineNudge("Alex", daily, set(day("2026-11-29", ["w", "s", "c"])), "2026-11-29"),
    { title: "🌙 One more for today", body: "Alex, just Hygiene left. Nearly there!" });
  assert.equal(c.routineNudge("", daily, set(day("2026-11-29", ["w"])), "2026-11-29").body, "6k steps, Cook and Hygiene still to tick off today.");
  const streaky = set([...day("2026-11-27", ["w"]), ...day("2026-11-28", all)]);
  assert.deepEqual(c.routineNudge("Sam", daily, streaky, "2026-11-29"),
    { title: "Keep your 2-day streak going", body: "Sam, tick any one of Water, 6k steps, Cook and 1 more to keep it." });
  assert.equal(c.routineNudge("Sam", daily, set([...day("2026-11-28", all), ...day("2026-11-29", ["w"])]), "2026-11-29").title, "🌙 Nearly there");
});

test("each person chooses their reminders, and the old household choice still counts", () => {
  assert.equal(c.wantsReminder({}, "a", "payday"), true);
  assert.equal(c.wantsReminder({}, "a", "todos"), false); // new kinds that would add noise start off
  assert.equal(c.wantsReminder({ payday: false }, "b", "payday"), false); // turned off before each person had a choice
  const cfg = { payday: false, a: { payday: true, bills: true } };
  assert.deepEqual(["a", "b"].map((o) => c.wantsReminder(cfg, o, "payday")), [true, false]);
  assert.deepEqual(["a", "b"].map((o) => c.wantsReminder(cfg, o, "bills")), [true, false]);
});

test("the morning message", () => {
  const today = "2026-12-23";
  const todo = (title, owner, due, status = "todo") => ({ title, owner, due, status });
  const bill = (id, name, owner, start_date, amount = 32, active = true) => ({ id, name, owner, start_date, amount, active, frequency: "monthly" });
  const todos = [todo("Call the plumber", "a", today), todo("Post parcel", "b", today), todo("Book MOT", "joint", "2026-12-20"),
    todo("Later", "a", "2026-12-24"), todo("Finished", "a", today, "done"), todo("Some day", "a", null)];
  const bills = [bill("1", "Broadband", "joint", "2026-11-24"), bill("2", "Gym", "b", "2026-10-24", 19.5), bill("3", "Rent", "joint", "2026-11-23"),
    bill("4", "Old", "joint", "2026-11-24", 5, false)];
  const note = (more) => c.morningNote({ owner: "a", todos, bills, today, ...more });
  assert.deepEqual(note(), { title: "To-dos and bills", path: "/", body: "Due today: Call the plumber. Overdue: Book MOT. Tomorrow: Broadband £32." });
  assert.equal(note({ owner: "b" }).body, "Due today: Post parcel. Overdue: Book MOT. Tomorrow: Broadband £32 and Gym £19.50.");
  assert.equal(note({ owner: "joint", amounts: false }).body, "Overdue: Book MOT. Tomorrow: Broadband."); // ntfy: joint things, no amounts
  assert.deepEqual(note({ todos: [] }), { title: "A bill is due tomorrow", path: "/bills", body: "Tomorrow: Broadband £32." });
  assert.equal(note({ bills: [] }).title, "2 to-dos for today");
  assert.equal(note({ todos: [], payments: [{ bill_id: "1", due_date: "2026-12-24" }] }), null); // already ticked off
  assert.equal(note({ todos: [], bills: [] }), null);
});

test("region: currency and UK-only rules", () => {
  assert.equal(c.money(1234.5), "£1,234.50"); // default stays GBP for existing installs
  c.setRegion({ currency: "EUR", locale: "de-DE", uk: false });
  assert.match(c.money0(1234), /^1\.234\s€$/);
  assert.equal(c.currencySymbol(), "€");
  c.setRegion({ currency: "nope!" }); // bad codes are ignored
  assert.equal(c.currencySymbol(), "€");
  // without UK bank holidays, the last working day of Aug 2026 is Mon 31st (a UK bank holiday)
  assert.equal(c.paydayFor({ type: "last-working" }, "2026-08"), "2026-08-31");
  c.setRegion(null);
  assert.equal(c.paydayFor({ type: "last-working" }, "2026-08"), "2026-08-28");
  assert.equal(c.money(5), "£5.00");
});

test("bank CSV import", () => {
  assert.deepEqual(c.parseCsv('a,b\n"x, y","say ""hi"""\r\n\n1,2'), [["a", "b"], ["x, y", 'say "hi"'], ["1", "2"]]);
  assert.equal(c.parseAmount("-£1,234.56"), -1234.56);
  assert.equal(c.parseAmount("1.234,56"), 1234.56);
  assert.equal(c.parseAmount("(12.00)"), -12);
  assert.ok(Number.isNaN(c.parseAmount("")));
  assert.equal(c.parseDate("31/01/2026"), "2026-01-31");
  assert.equal(c.parseDate("02/03/2026"), "2026-03-02");
  assert.equal(c.parseDate("02/03/2026", true), "2026-02-03");
  assert.equal(c.parseDate("2026-01-05T10:00"), "2026-01-05");
  assert.equal(c.parseDate("5 Jan 26"), "2026-01-05");
  // signed amount column, spends negative (Monzo/Starling style); the salary is ignored
  const signed = "Date,Name,Amount\n01/11/2026,Tesco,-23.40\n02/11/2026,Salary,2000.00\n03/11/2026,\"Cafe, Main St\",-3.10";
  assert.deepEqual(c.parseBankCsv(signed), [
    { date: "2026-11-01", note: "Tesco", amount: 23.4 }, { date: "2026-11-03", note: "Cafe, Main St", amount: 3.1 }]);
  // separate paid out / paid in columns, semicolons and decimal commas
  const split = "Datum;Beschreibung;Paid out;Paid in\n2026-11-04;Rewe;12,50;\n2026-11-05;Refund;;5,00";
  assert.deepEqual(c.parseBankCsv(split), [{ date: "2026-11-04", note: "Rewe", amount: 12.5 }]);
  assert.throws(() => c.parseBankCsv("foo,bar\n1,2"), /date and amount/);
});

test("net worth by month", () => {
  const rows = [
    { date: "2026-10-03", value: 1000 }, { date: "2026-10-30", value: 1200 },
    { date: "2026-11-16", value: 1500, projected: 1500 },
    { date: "2026-12-28", projected: 1900 }, { date: "2027-01-28", projected: 2300 },
  ];
  assert.deepEqual(c.monthlyNetWorth(rows), [
    { month: "2026-10", worth: 1200, change: null },
    { month: "2026-11", worth: 1500, change: 300 },
    { month: "2026-12", worth: 1900, future: true, change: 400 },
    { month: "2027-01", worth: 2300, future: true, change: 400 },
  ]);
  assert.deepEqual(c.monthlyNetWorth(rows, 1).map((m) => m.month), ["2026-11", "2026-12", "2027-01"]);
});

test("longest streak", () => {
  const daily = [{ id: "x" }];
  const set = c.tickSet(["2026-11-01", "2026-11-02", "2026-11-04", "2026-11-05", "2026-11-06"].map((date) => ({ item_id: "x", owner: "a", date })), "a");
  assert.equal(c.longestStreak(daily, set, "2026-11-01", "2026-11-30"), 3);
  assert.equal(c.longestStreak(daily, set, "2026-11-01", "2026-11-02"), 2);
  assert.equal(c.longestStreak([], set, "2026-11-01", "2026-11-30"), 0);
});

test("pot pace", () => {
  const p = c.potPace({ budget: 300, start: "2026-11-01", end: "2026-11-30", today: "2026-11-10",
    spends: [{ date: "2026-11-02", amount: 40 }, { date: "2026-11-09", amount: 30 }, { date: "2026-11-09", amount: -50 }] });
  assert.equal(p.points.length, 30);
  assert.equal(p.expected, 100); // 10 of 30 days of £300
  assert.equal(p.spent, 70); // the -50 is money added, not spending
  assert.equal(p.diff, 30); // £30 under pace
  assert.equal(p.points[10].spent, null); // the 11th is in the future
});

test("joint cash flow", () => {
  const f = c.jointCashFlow({ start: "2026-11-27", end: "2026-12-24", opening: 50, moves: [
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
  const g = c.jointCashFlow({ start: "2026-11-27", end: "2026-12-24", moves: [
    { date: "2026-11-27", amount: 500 }, { date: "2026-11-28", amount: -800 }, { date: "2026-11-30", amount: 900 }] });
  assert.deepEqual(g.low, { date: "2026-11-28", balance: -300 });
});

test("debt schedule", () => {
  assert.deepEqual(c.debtSchedule(1000, 300), [700, 400, 100, 0]);
  assert.equal(c.debtSchedule(1000, 300).length, c.payoff(1000, 300).months); // same answer as payoff
  assert.equal(c.debtSchedule(1200, 100, 12).length, c.payoff(1200, 100, 12).months);
  assert.deepEqual(c.debtSchedule(1000, 5, 12), []); // payment doesn't cover the interest
  assert.deepEqual(c.debtSchedule(0, 100), []);
});

test("interest on savings", () => {
  assert.equal(c.monthsTo(0, 1200, 100, 0), 12);
  assert.equal(c.monthsTo(0, 1200, 100, 5), 12); // £100/month at 5% reaches £1,227 in 12, £1,124 in 11
  assert.equal(c.monthsTo(1000, 1100, 0, 12), 10); // interest alone: 1% a month
  assert.equal(c.monthsTo(1000, 1100, 0, 0), Infinity);
  const g = { target: 1200, target_date: "2027-11-15" };
  const plain = c.goalStatus(g, 0, 100, "2026-11-15").needMonthly;
  const withRate = c.goalStatus(g, 0, 100, "2026-11-15", 5).needMonthly;
  assert.ok(withRate < plain && withRate > 95, `${withRate}`); // interest means a little less each month
  assert.equal(c.goalStatus(g, 1190, 0, "2026-11-15", 5).state, "on-track"); // interest alone gets there
  const series = [{ date: "2026-11-01", value: 1000 }];
  assert.equal(c.projectNetWorth(series, { planFor: () => 0, interest: 10, ahead: 2 }).at(-1).projected, 1020);
});
