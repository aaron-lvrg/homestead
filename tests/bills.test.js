import assert from "node:assert/strict";
import { test } from "node:test";
import { publicApi } from "../server/public-api.js";
import { billMonthly, billProblem, dueDatesInMonth, FREQ_LABEL, FREQUENCIES, nextDue } from "../shared/bills.js";
import { monthTotals, visibleFor } from "../shared/budget.js";
import { addDays, addMonths } from "../shared/dates.js";
import { setPayday } from "../shared/paydays.js";
import { shareWeight } from "../shared/split.js";
import { billsToConfirm } from "../src/features/checkin/status.js";

test("dates and bills", () => {
  assert.equal(addMonths("2026-11", 3), "2027-02");
  assert.equal(addMonths("2026-01", -1), "2025-12");
  assert.equal(nextDue({ start_date: "2026-01-31", frequency: "monthly" }, "2026-02-15"), "2026-02-28"); // clamped
  assert.equal(nextDue({ start_date: "2026-01-31", frequency: "monthly" }, "2026-03-01"), "2026-03-31"); // keeps the 31st
  assert.equal(nextDue({ start_date: "2026-11-01", frequency: "weekly" }, "2026-11-09"), "2026-11-15");
  assert.equal(nextDue({ start_date: "2027-05-01", frequency: "yearly" }, "2026-11-15"), "2027-05-01"); // future start
  assert.equal(billMonthly({ amount: 120, frequency: "yearly" }), 10);
  assert.deepEqual(dueDatesInMonth({ start_date: "2026-03-02", frequency: "yearly" }, "2027-03"), ["2027-03-02"]);
  assert.deepEqual(dueDatesInMonth({ start_date: "2026-03-02", frequency: "yearly" }, "2027-04"), []);
  assert.equal(dueDatesInMonth({ start_date: "2026-11-02", frequency: "weekly" }, "2026-11").length, 5); // 2,9,16,23,30
  assert.deepEqual(dueDatesInMonth({ start_date: "2026-12-01", frequency: "monthly" }, "2026-11"), []); // not started yet
});

test("bills every 1, 2, 3 or 6 months", () => {
  const every2 = { start_date: "2027-02-02", frequency: "every-2-months", amount: 20 };
  assert.equal(nextDue(every2, "2027-01-01"), "2027-02-02"); // nothing before it starts
  assert.equal(nextDue(every2, "2027-02-02"), "2027-02-02");
  assert.equal(nextDue(every2, "2027-02-03"), "2027-04-02"); // not March
  assert.equal(nextDue(every2, "2027-12-03"), "2028-02-02"); // over the year end
  assert.deepEqual(dueDatesInMonth(every2, "2027-03"), []);
  assert.deepEqual(dueDatesInMonth(every2, "2027-04"), ["2027-04-02"]);
  const dates = (bill, n) => { const out = []; let d = bill.start_date; while (out.length < n) { d = nextDue(bill, d); out.push(d); d = addDays(d, 1); } return out; };
  assert.deepEqual(dates({ start_date: "2026-12-31", frequency: "every-2-months" }, 5),
    ["2026-12-31", "2027-02-28", "2027-04-30", "2027-06-30", "2027-08-31"]); // shorter months clamp, then back to the 31st
  assert.deepEqual(dates({ start_date: "2027-12-29", frequency: "every-2-months" }, 3), ["2027-12-29", "2028-02-29", "2028-04-29"]); // leap year
  assert.deepEqual(dates({ start_date: "2026-11-30", frequency: "quarterly" }, 3), ["2026-11-30", "2027-02-28", "2027-05-30"]);
  assert.deepEqual(dates({ start_date: "2026-08-31", frequency: "every-6-months" }, 3), ["2026-08-31", "2027-02-28", "2027-08-31"]);
  assert.deepEqual(["weekly", "monthly", "every-2-months", "quarterly", "every-6-months", "yearly"].map((frequency) => billMonthly({ amount: 60, frequency })),
    [260, 60, 30, 20, 10, 5]);
  assert.equal(billMonthly(every2), 10);
  assert.ok(FREQUENCIES.every((f) => FREQ_LABEL[f]));
});

test("bills every 2 months in payday-to-payday budgets, with shares", () => {
  const bill = { id: "x", amount: 20, start_date: "2027-02-02", frequency: "every-2-months", owner: "joint", active: true };
  const db = { bills: [bill], bill_payments: [], budget_lines: [], spends: [] };
  const setting = (id, fallback) => fallback;
  const out = (key, owner) => monthTotals(db, visibleFor(owner), key, shareWeight(db, setting, owner)).plannedOut;
  try {
    setPayday({ day: 25 }); // February's budget is 25 Jan - 24 Feb
    assert.deepEqual(["2027-01", "2027-02", "2027-03", "2027-04", "2027-05"].map((k) => out(k)), [0, 20, 0, 20, 0]);
    assert.deepEqual(["2027-02", "2027-03", "2027-04"].map((k) => out(k, "a") + out(k, "b")), [20, 0, 20]);
    // paydays move, so one period can hold two payments of a monthly bill and the next none
    setPayday({ type: "last-friday" }); // 26 Feb - 24 Mar (Good Friday is the 26th), then 25 Mar - 29 Apr
    assert.deepEqual(dueDatesInMonth({ start_date: "2027-01-28", frequency: "monthly" }, "2027-04"), ["2027-03-28", "2027-04-28"]);
    assert.deepEqual(dueDatesInMonth({ start_date: "2027-01-28", frequency: "every-2-months" }, "2027-04"), ["2027-03-28"]);
    assert.deepEqual(dueDatesInMonth({ start_date: "2027-01-28", frequency: "every-2-months" }, "2027-05"), []);
  } finally { setPayday(null); }
});

test("unknown bill frequencies are refused", () => {
  for (const frequency of FREQUENCIES) assert.equal(billProblem({ frequency }), null);
  assert.equal(billProblem({ name: "Water" }), null); // left out: the default, or unchanged
  for (const frequency of ["bimonthly", "Monthly", "", null, 2, "constructor"])
    assert.match(billProblem({ frequency }), /^Unknown bill frequency .*every-2-months/);
});

test("MCP: bill frequencies are listed, and a refused bill comes back as an error", async () => {
  // the same check server/rows.js makes in createRow and updateRow, without a database
  const save = async (...args) => { const data = args.at(-2), error = billProblem(data); return error ? { code: 400, body: { error } } : { code: 200, body: data }; };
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
    for (const f of FREQUENCIES) assert.ok(description.includes(f), `${name} lists ${f}`);
    const bad = await call("tools/call", { name, arguments: { table: "bills", id: "1", data: { frequency: "bimonthly" } } });
    assert.equal(bad.isError, true);
    assert.match(bad.content[0].text, /Unknown bill frequency "bimonthly"/);
    assert.ok(!(await call("tools/call", { name, arguments: { table: "bills", id: "1", data: { frequency: "every-2-months" } } })).isError);
  }
});

test("the check-in lists this week's bills and any still unticked, and drops ticked ones the week after", () => {
  const bill = (id, start_date) => ({ id, name: id, amount: 10, owner: "joint", frequency: "monthly", active: true, start_date });
  const db = { bills: [bill("water", "2026-01-18"), bill("gym", "2026-01-01"), bill("phone", "2026-01-28")],
    bill_payments: [{ id: "p", bill_id: "water", due_date: "2026-12-18", status: "paid", amount: 10, created_at: "2026-12-23T09:00:00Z" }] };
  const on = (today) => billsToConfirm(db, (rows) => rows, today).filter((i) => i.date >= "2026-12-01").map((i) => `${i.bill.id}${i.payment ? " ticked" : ""}`);
  assert.deepEqual(on("2026-12-23"), ["gym", "water ticked"]);
  assert.deepEqual(on("2026-12-30"), ["gym", "phone"]);
  db.settings = [{ id: "demo", value: { tickedTo: "2026-12-19" } }];
  assert.deepEqual(on("2026-12-23"), ["gym"], "sample bills ticked before the last check-in are left out");
});
