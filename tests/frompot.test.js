import assert from "node:assert/strict";
import { test } from "node:test";
import { monthBills, monthTotals, visibleFor } from "../shared/budget.js";
import { addDays, addMonths, isoDate } from "../shared/dates.js";
import { potEntryFor, potsFor, setAsides } from "../shared/frompot.js";
import { monthKey, periodRange, setPayday } from "../shared/paydays.js";
import { paydayDone, paydayList, planPots } from "../shared/potplan.js";
import { shareWeight } from "../shared/split.js";
import { createStore } from "../src/demo/store.js";

const now = monthKey(), line = (id, grp, owner, planned, more) => ({ id, month: now, grp, name: id, owner, planned, paid_from: "", actual: null, weekly: false, ...more });
const bill = (id, owner, amount, more) => ({ id, name: id, owner, amount, active: true, frequency: "monthly", start_date: "2026-01-05", category: "bill", ...more });
const entry = (pot_id, amount, date, more) => ({ id: `${pot_id}${date}${amount}`, pot_id, amount, date, note: "Monthly top-up", ...more });
const home = (more) => ({ budget_months: [{ id: now }], budget_lines: [], bills: [], bill_payments: [], pots: [], pot_entries: [], settings: [], spends: [], ...more });
const none = (id, fallback) => fallback;

test("a yearly bill is saved up for in time", () => {
  setPayday(null);
  const dueIn = (n) => `${Number(addMonths(now, n).slice(0, 4)) - 2}${addMonths(now, n).slice(4)}-02`;
  const db = (n, entries = [], more) => home({ pots: [{ id: "car", monthly: 0, target: 0, ...more }], pot_entries: entries,
    bills: [bill("Insurance", "b", 600, { frequency: "yearly", start_date: dueIn(n), pot_id: "car", pot_since: `${addMonths(now, -11)}-01` })] });
  const need = (...a) => setAsides(db(...a), now).get("Insurance");
  const before = `${addMonths(now, -1)}-10`;
  assert.equal(need(11), 50); // a year to go
  assert.equal(need(2), 200); // started late: due in the third month
  assert.equal(need(2, [entry("car", 300, before)]), 100);
  assert.equal(need(0, [entry("car", 550, before)]), 50); // due this month
  assert.equal(need(2, [entry("car", 700, before)]), undefined); // already enough
  assert.equal(need(2, [entry("car", 300, before), entry("car", 100, `${now}-01`)]), 100); // moving it doesn't change what was asked
  assert.equal(need(2, [entry("car", 300, `${now}-01`, { note: "Starting balance" })]), 100);
  assert.equal(need(2, [entry("car", 300, before)], { target: 4000 }), 50); // a pot with a goal keeps its money for that
  const d = db(2);
  assert.equal(setAsides(d, addMonths(now, 1)).get("Insurance"), 200); // and next month, if this month's is moved
  assert.equal(setAsides(d, addMonths(now, 3)).get("Insurance"), 50); // paid, so it starts again
  const [item] = monthBills(d, (r) => r, now).items;
  assert.deepEqual([item.bill.amount, item.of.amount, item.due.slice(0, 7)], [200, 600, addMonths(now, 2)]);
  assert.equal(monthTotals(d, (r) => r, addMonths(now, 2)).plannedOut, 200); // not £600 on top when it comes out
});

const couple = () => home({
  pots: [{ id: "nails", name: "Nails", owner: "b", monthly: 0 }, { id: "car", name: "Car", owner: "joint", monthly: 0 }, { id: "holiday", name: "Holiday", owner: "joint", monthly: 200 }],
  budget_lines: [line("Pay a", "income", "a", 3000), line("Pay b", "income", "b", 2000), line("Rent", "needs", "joint", 1000), line("Food", "needs", "joint", 500, { separate: true }),
    line("Petrol", "needs", "joint", 100, { pot_id: "car" }), line("Nails", "wants", "b", 40, { pot_id: "nails" }), line("ISA", "savings", "b", 250)],
  bills: [bill("Tax", "joint", 20, { pot_id: "car", pot_since: "2026-01-01" })],
  settings: [{ id: "joint-split", value: { "Joint account": "income" } }],
});
const settingOf = (db) => (id, fallback) => db.settings.find((s) => s.id === id)?.value ?? fallback;

test("your own lines can be transferred separately", () => {
  const db = couple(), list = (d = db, who = "b") => paydayList(d, settingOf(d), who, { key: now }), row = (l) => l.rows.find((r) => r.place === "Hair");
  const add = (more) => ({ ...db, budget_lines: [...db.budget_lines, line("Hair", "needs", "b", 60, more)] });
  assert.equal(row(list(add())), undefined);
  assert.deepEqual([row(list(add({ separate: true }))).left, list(add({ separate: true })).left], [60, list().left + 60]);
  assert.equal(row(list(add({ separate: true }), "a")), undefined);
  const ticked = { ...add({ separate: true }), settings: [...db.settings, { id: `joint-${now}`, value: { "line:Hair": { b: isoDate() } } }] };
  assert.deepEqual([row(list(ticked)).left, list(ticked).left], [0, list().left]);
  assert.equal(row(list(add({ separate: true, pot_id: "nails" }))), undefined); // it's in the pot's row instead
  assert.equal(row(list(add({ separate: true, paid_from: "Joint account" }))), undefined); // already in the joint transfer
});

test("you're only offered your own pots and joint ones", () => {
  const pots = [{ id: "his", owner: "a" }, { id: "trip", owner: "joint" }, { id: "hers", owner: "b" }, { id: "secret", owner: "b", locked: true }];
  const ids = (...a) => potsFor(pots, ...a).map((p) => p.id);
  assert.deepEqual(ids("b"), ["hers", "trip"]);
  assert.deepEqual(ids("a"), ["his", "trip"]);
  assert.deepEqual(ids("b", "his"), ["hers", "his", "trip"]); // already on it
  assert.deepEqual(ids("b", "secret"), ["hers", "secret", "trip"]);
  assert.deepEqual(ids("joint"), ["trip", "his", "hers"]);
});

test("payday lists every place to move money to once", () => {
  const db = couple(), list = (who, d = db) => paydayList(d, settingOf(d), who, { key: now });
  const rows = (l) => l.rows.map((r) => [r.place, r.amount, r.left, r.items.map((i) => i.name + " " + i.amount).join()]);
  assert.deepEqual(rows(list("b")), [["Joint account", 600, 600, "everything else 400,Food 200"],
    ["Nails", 40, 40, "Nails 40"], ["Car", 48, 48, "Petrol 40,Tax 8"], ["ISA", 250, 250, ""]]);
  assert.deepEqual(rows(list("a")).at(-1), ["Car", 72, 72, "Petrol 60,Tax 12"]); // joint costs from a pot are shared like the joint account
  assert.deepEqual([list("b").left, list("a").left], [938, 972]);
  assert.deepEqual(list("a").joint.map((r) => [r.place, r.left]), [["Holiday", 200]]);
  const moved = { ...db, pot_entries: [entry("car", 48, isoDate(), { paid_by: "b" }), entry("holiday", 200, isoDate(), { paid_by: "a" })] };
  assert.equal(list("b", moved).rows.find((r) => r.place === "Car").left, 0);
  assert.equal(list("a", moved).rows.find((r) => r.place === "Car").left, 72);
  assert.equal(list("b", moved).joint[0].left, 0);
  // the budget counts it all once: each person's share adds up to everyone's
  const total = (o) => monthTotals(db, visibleFor(o), now, shareWeight(db, settingOf(db), o)).plannedOut;
  assert.deepEqual([total(), Math.round((total("a") + total("b")) * 100) / 100], [1910, 1910]);
});

test("Today says when payday is sorted, for a few days", () => {
  const { start } = periodRange(now), day = (n) => addDays(start, n), base = couple();
  const at = (n, who, moved, entries, more) => { const d = { ...base, pot_entries: entries, settings: [...base.settings, { id: `joint-${now}`, value: moved }], ...more }; return paydayDone(d, settingOf(d), who, { key: now, today: day(n) }); };
  const a = [entry("car", 72, day(0), { paid_by: "a" }), entry("holiday", 200, day(0), { paid_by: "a" })], b = [entry("car", 48, day(5), { paid_by: "b" }), entry("nails", 40, day(5), { paid_by: "b" })];
  const both = { "Joint account": { a: day(0), b: day(5) }, "line:ISA": { b: day(5) } };
  assert.equal(at(0, "a", {}, []), null); // nothing moved
  assert.deepEqual(at(0, "a", { "Joint account": { a: day(0) } }, a), { waiting: "b" });
  assert.equal(at(0, undefined, { "Joint account": { a: day(0) } }, a), null); // showing both of you: b's row is still there
  assert.equal(at(9, "a", { "Joint account": { a: day(0) } }, a), null); // doesn't wait all month
  for (const who of ["a", "b", undefined]) assert.deepEqual([at(5, who, both, [...a, ...b]), at(8, who, both, [...a, ...b]), at(9, who, both, [...a, ...b])], [{ waiting: null }, { waiting: null }, null]);
  // ticked before ticks had a date, and no pots: goes by payday
  const old = [3, 4].map((n) => at(n, "a", { "Joint account": { a: true, b: true }, "line:ISA": { b: true } }, [], { pots: [], bills: [], budget_lines: base.budget_lines.filter((l) => !l.pot_id) }));
  assert.deepEqual(old, [{ waiting: null }, null]);
  assert.equal(paydayDone(home(), none, "a", { key: now }), null); // nothing planned, nothing to say
});

test("what's paid from a pot comes out of it, and goes back if it's undone", () => {
  const store = createStore(), api = (m, p, b) => { const r = store.handle(m, p, b); if (r.code >= 400) throw new Error(r.body.error); return r.body; };
  const pot = api("POST", "pots", { name: "Nails", opening: 100 }).id, other = api("POST", "pots", { name: "Other" }).id;
  const inPot = (id = pot) => api("GET", "pot_entries").filter((e) => e.pot_id === id).reduce((n, e) => n + e.amount, 0);
  const b = api("POST", "bills", { name: "Gym", amount: 30, pot_id: pot, start_date: "2026-01-01" });
  assert.equal(b.pot_since, isoDate());
  const old = api("POST", "bill_payments", { bill_id: b.id, due_date: "2026-02-01" });
  assert.equal(inPot(), 100); // from before it had a pot
  api("DELETE", `bill_payments/${old.id}`);
  api("PATCH", `bills/${b.id}`, { pot_since: "2026-01-01" });
  const paid = api("POST", "bill_payments", { bill_id: b.id, due_date: "2026-03-01" });
  assert.equal(inPot(), 70);
  api("PATCH", `bill_payments/${paid.id}`, { amount: 35 });
  assert.equal(inPot(), 65);
  api("PATCH", `bill_payments/${paid.id}`, { status: "missed" });
  assert.equal(inPot(), 100);
  api("POST", "budget_months", { id: now });
  const l = api("POST", "budget_lines", { month: now, grp: "wants", name: "Nails", planned: 40, pot_id: pot });
  api("PATCH", `budget_lines/${l.id}`, { actual: 38 });
  api("PATCH", `budget_lines/${l.id}`, { actual: 42 });
  assert.equal(inPot(), 58);
  api("PATCH", `budget_lines/${l.id}`, { pot_id: other });
  assert.deepEqual([inPot(), inPot(other)], [100, -42]);
  api("PATCH", `budget_lines/${l.id}`, { pot_id: pot, actual: null, weekly: true });
  const spend = api("POST", "spends", { line_id: l.id, amount: 12, note: "Top coat" });
  assert.equal(inPot(), 88);
  api("DELETE", `spends/${spend.id}`);
  assert.equal(inPot(), 100);
  api("POST", "spends", { line_id: l.id, amount: 20 });
  api("DELETE", `budget_months/${now}`);
  assert.equal(inPot(), 80); // the budget went, but the money was still spent
  api("POST", "pot_entries", { pot_id: pot, amount: 5, spend_id: "made up" });
  assert.equal(api("GET", "pot_entries").at(-1).spend_id, null);
  assert.equal(potEntryFor("budget_lines", { grp: "savings", pot_id: pot, actual: 50 }), null); // saving goes in, not out
});

test("a pot's own saving and what it pays for are kept apart", () => {
  const [p] = planPots(home({ pots: [{ id: "car", owner: "b", monthly: 100, target: 4000 }], budget_lines: [line("Petrol", "needs", "b", 120, { pot_id: "car" })] }), now);
  assert.deepEqual([p.monthly, p.spending.total, p.spending.b], [100, 120, 120]);
});
