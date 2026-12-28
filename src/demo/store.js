// A stand-in for the server, for the demo that runs with nothing behind it: the same answers as /api/<table>, from tables kept
// in memory. Follows server/rows.js. tests/demo.test.js covers it.
import { rowProblem } from "../../shared/accounts.js";
import { isoDate } from "../../shared/dates.js";
import { debtBalances, debtProblem } from "../../shared/debts.js";
import { changeWeek } from "../../shared/food.js";
import { LINK_OF, LINKS, potEntryFor, wasCounted } from "../../shared/frompot.js";
import { ROUTINE, TABLES } from "./tables.js";

const OWN_COLS = { account_balances: ["paid", "rate", "payment_id"], pot_entries: LINKS }; // only set here, as on the server
class Refused extends Error {}

function fallback({ fallback: f, type }) {
  if (f === undefined) return null;
  if (f === "gen_random_uuid()") return crypto.randomUUID();
  if (f === "CURRENT_DATE") return isoDate();
  if (f.startsWith("'")) return f.slice(1, -1);
  return type === "boolean" ? f === "true" : Number(f);
}
function value({ name, type, required }, v) {
  if (v === null || v === undefined) { if (required) throw new Refused(`${name} can't be empty`); return null; }
  if (type === "numeric" || type === "integer") {
    if (v === "" || !Number.isFinite(Number(v))) throw new Refused(`${name} has to be a number`);
    return type === "integer" ? Math.round(Number(v)) : Number(v);
  }
  if (type === "date" && !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new Refused(`${name} has to be a date`);
  if (type === "jsonb") return typeof v === "string" ? JSON.parse(v) : structuredClone(v);
  return type === "boolean" ? !!v : String(v);
}

// saved: tables from an earlier visit. onChange runs after every change.
export function createStore({ saved, onChange = () => {} } = {}) {
  const data = Object.fromEntries(Object.keys(TABLES).map((t) => [t, []]));
  let clock = 0; // no two rows share a created_at, so "the latest" is never a tie
  const now = () => { clock = Math.max(Date.now(), clock + 1); return new Date(clock).toISOString(); };
  const find = (t, id) => data[t].find((r) => r.id === id);

  function insert(t, raw) {
    const { columns, unique } = TABLES[t], row = {};
    for (const c of Object.values(columns)) row[c.name] = c.name === "created_at" ? now() : value(c, c.name in raw ? raw[c.name] : fallback(c));
    check(t, row, unique);
    data[t].push(row);
    return row;
  }
  function check(t, row, unique = TABLES[t].unique) {
    for (const cols of [["id"], ...unique]) if (data[t].some((r) => r !== row && cols.every((c) => r[c] === row[c]))) throw new Refused("That's already there");
    for (const c of Object.values(TABLES[t].columns)) if (c.ref && row[c.name] != null && !find(c.ref.table, row[c.name])) throw new Refused(`There's no such ${c.name}`);
  }
  function drop(t, id) {
    data[t] = data[t].filter((r) => r.id !== id);
    for (const [child, { columns }] of Object.entries(TABLES)) for (const { name, ref } of Object.values(columns)) {
      if (ref?.table !== t) continue;
      for (const r of data[child].filter((x) => x[name] === id)) if (ref.cascade) drop(child, r.id); else r[name] = null;
    }
  }

  // Debts: ticking a bill that pays one off adds a balance, and every payment's balance is worked out again (saveRow on the server)
  function settle(account) {
    const rows = data.account_balances.filter((b) => b.account_id === account);
    for (const [id, owed] of debtBalances(rows)) if (owed == null) drop("account_balances", id); else find("account_balances", id).balance = owed;
  }
  function payDebt(before, after) {
    const entry = before && data.account_balances.find((b) => b.payment_id === before.id);
    const bill = after && find("bills", after.bill_id);
    const paid = after?.status === "paid", moved = after && before && before.bill_id !== after.bill_id;
    if (entry && paid && !moved) Object.assign(entry, { paid: after.amount ?? bill.amount, date: after.due_date });
    else if (entry) drop("account_balances", entry.id);
    const debt = paid && bill.debt_id && (!before || before.status !== "paid" || moved) && find("accounts", bill.debt_id);
    if (debt && !debtProblem(debt)) insert("account_balances", { account_id: debt.id, date: after.due_date, balance: 0, paid: after.amount ?? bill.amount, rate: debt.apr, payment_id: after.id });
    for (const id of new Set([entry?.account_id, debt?.id])) if (id) settle(id);
  }
  // Paid from a pot: the money comes out of it (payFromPot on the server)
  const takenFor = (t, row) => LINK_OF[t] && row && data.pot_entries.find((e) => e[LINK_OF[t]] === row.id);
  function payFromPot(t, before, after) {
    if (!LINK_OF[t]) return;
    const entry = takenFor(t, before);
    const want = potEntryFor(t, after, { bill: t === "bill_payments" && find("bills", after.bill_id), line: t === "spends" && find("budget_lines", after.line_id) });
    if (entry && want) Object.assign(entry, want, t !== "budget_lines" && { pot_id: entry.pot_id });
    else if (entry) drop("pot_entries", entry.id);
    else if (want && !wasCounted(t, before)) insert("pot_entries", { ...want, [LINK_OF[t]]: after.id });
  }
  function stampPot(t, before, row) {
    if (t === "bills" && "pot_id" in row && !("pot_since" in row) && (row.pot_id || null) !== (before?.pot_id ?? null)) row.pot_since = row.pot_id ? isoDate() : null;
  }
  function linkProblem(t, id, row) {
    if (t === "bills" && row.debt_id != null) return debtProblem(find("accounts", row.debt_id));
    if (t !== "accounts" || !id || !("type" in row || "apr" in row) || !data.bills.some((b) => b.debt_id === id)) return null;
    const bad = debtProblem({ ...find("accounts", id), ...row });
    return bad && `A bill pays this off. ${bad}`;
  }

  function write(method, t, id, raw = {}) {
    const before = id && find(t, id);
    if (id && !before) return { code: 404, body: { error: "not found" } };
    const old = before && { ...before };
    if (method === "DELETE") {
      if (t === "bill_payments") payDebt(old, null);
      const taken = t !== "budget_lines" && takenFor(t, old);
      if (taken) drop("pot_entries", taken.id);
      drop(t, id);
      if (t === "account_balances") settle(old.account_id);
      return { code: 204, body: null };
    }
    const skip = new Set(["created_at", "private", "secret", ...(id ? ["id"] : []), ...(OWN_COLS[t] ?? [])]);
    const row = Object.fromEntries(Object.entries(raw).filter(([k]) => TABLES[t].columns[k] && !skip.has(k)));
    stampPot(t, before, row);
    const bad = rowProblem(t, row) || linkProblem(t, id, row);
    if (bad) throw new Refused(bad);
    if (!id) {
      const made = insert(t, row);
      if (t === "pots" && Number(raw.opening) > 0) insert("pot_entries", { pot_id: made.id, amount: raw.opening, note: "Starting balance" });
      if (t === "bill_payments") payDebt(null, made);
      payFromPot(t, null, made);
      if (t === "account_balances") settle(made.account_id);
      return { code: 201, body: made };
    }
    if (!Object.keys(row).length) throw new Refused("nothing to update");
    const next = { ...before };
    for (const [k, v] of Object.entries(row)) next[k] = value(TABLES[t].columns[k], v);
    if (t === "account_balances") for (const k of OWN_COLS[t]) next[k] = null; // typed over: now the truth from its date
    data[t] = data[t].map((r) => (r === before ? next : r));
    try { check(t, next); } catch (e) { data[t] = data[t].map((r) => (r === next ? before : r)); throw e; }
    if (t === "bill_payments") payDebt(old, next);
    payFromPot(t, old, next);
    if (t === "account_balances") for (const a of new Set([old.account_id, next.account_id])) settle(a);
    return { code: 200, body: next };
  }

  // handle("POST", "bills", { name: "Water" }) -> { code: 201, body: { id, … } }
  function handle(method, path, raw) {
    if (path === "week") {
      const week = find("settings", "meal-week") ?? insert("settings", { id: "meal-week", value: {} });
      week.value = changeWeek(week.value, raw);
      onChange();
      return { code: 200, body: structuredClone(week) };
    }
    const [t, id] = path.split("/").map(decodeURIComponent);
    if (!Object.hasOwn(TABLES, t)) return { code: 404, body: { error: "Not in the demo" } };
    if (method === "GET") return { code: 200, body: structuredClone(data[t]) };
    if (method !== "POST" && !id) return { code: 405, body: { error: "method not allowed" } };
    try {
      const { code, body } = write(method, t, method === "POST" ? undefined : id, raw);
      if (code < 300) onChange();
      return { code, body: structuredClone(body) };
    } catch (e) {
      if (e instanceof Refused || e instanceof SyntaxError) return { code: 400, body: { error: e.message } };
      throw e;
    }
  }

  // Data saved by an older version of the demo gets any columns added since
  const load = (tables) => { for (const [t, { columns }] of Object.entries(TABLES)) data[t] = (tables[t] ?? []).map((r) => {
    for (const c of Object.values(columns)) if (!(c.name in r)) r[c.name] = fallback(c);
    clock = Math.max(clock, +new Date(r.created_at) || 0);
    return r;
  }); };
  if (saved) load(saved); else for (const r of ROUTINE) insert("routine_items", r);
  return { handle, load, tables: () => data };
}
