import { rowProblem } from "../shared/accounts.js";
import { isoDate } from "../shared/dates.js";
import { debtBalances, debtProblem } from "../shared/debts.js";
import { changeWeek } from "../shared/food.js";
import { LINK_OF, LINKS, potEntryFor, wasCounted } from "../shared/frompot.js";
import { COLS, db } from "./db.js";
import { changed } from "./live.js";
import { applyPassword, mayWrite, redact } from "./privacy.js";

function clean(table, body) {
  const out = {};
  for (const [k, v] of Object.entries(body)) if (COLS[table].has(k) && k !== "created_at") out[k] = v;
  return out;
}

// Every write to bill_payments or account_balances goes through saveRow, so ticking a bill in the app, the API and MCP all do the same.
const PAID_COLS = ["paid", "rate", "payment_id"]; // only set here, never by a request
const ownCols = { account_balances: PAID_COLS, pot_entries: LINKS };
const cleanOwn = (table, data) => { for (const k of ownCols[table] ?? []) delete data[k]; return data; };

// A bill remembers when it was given its pot, so payments from before then stay as they were
async function stampPot(table, id, data) {
  if (table !== "bills" || !("pot_id" in data) || "pot_since" in data) return;
  const was = id && (await db.query("SELECT pot_id FROM bills WHERE id::text = $1", [id])).rows[0]?.pot_id;
  if ((data.pot_id || null) !== (was || null)) data.pot_since = data.pot_id ? isoDate() : null;
}

async function debtLinkProblem(table, id, data) {
  if (table === "bills" && data.debt_id != null)
    return debtProblem((await db.query("SELECT * FROM accounts WHERE id::text = $1", [String(data.debt_id)])).rows[0]);
  if (table === "accounts" && id && ("type" in data || "apr" in data)) { // a linked debt has to stay one that can be paid off
    const { rows } = await db.query("SELECT * FROM accounts WHERE id::text = $1 AND EXISTS (SELECT 1 FROM bills WHERE debt_id = accounts.id)", [id]);
    if (rows[0]) { const bad = debtProblem({ ...rows[0], ...data }); return bad && `A bill pays this off. ${bad}`; }
  }
  return null;
}

// Something paid from a pot takes the money out of it, and puts it back if it's undone. entry: what it took out before.
// Deleting a budget line isn't undoing it: the money was still spent.
async function payFromPot(q, table, before, after, entry) {
  if (!after) { if (entry && table !== "budget_lines") await q.query("DELETE FROM pot_entries WHERE id = $1", [entry.id]); return; }
  const one = async (sql, args) => (await q.query(sql, args)).rows[0];
  const parent = table === "bill_payments" ? { bill: await one("SELECT * FROM bills WHERE id = $1", [after.bill_id]) }
    : table === "spends" ? { line: await one("SELECT * FROM budget_lines WHERE id = $1", [after.line_id]) } : {};
  const want = potEntryFor(table, after, parent);
  if (entry && !want) await q.query("DELETE FROM pot_entries WHERE id = $1", [entry.id]);
  else if (entry) await q.query("UPDATE pot_entries SET pot_id = $2, amount = $3, note = $4, date = $5 WHERE id = $1",
    [entry.id, table === "budget_lines" ? want.pot_id : entry.pot_id, want.amount, want.note, want.date ?? entry.date]);
  else if (want && !wasCounted(table, before)) await q.query(`INSERT INTO pot_entries (pot_id, amount, note, date, ${LINK_OF[table]}) VALUES ($1, $2, $3, $4, $5)`,
    [want.pot_id, want.amount, want.note, want.date ?? isoDate(), after.id]);
}

async function saveRow(table, id, run) {
  if (!LINK_OF[table] && table !== "account_balances") return run(db);
  const q = await db.connect();
  const one = async (sql, args) => (await q.query(sql, args)).rows[0];
  const touched = new Set();
  const lock = async (account) => { touched.add(account); await q.query("SELECT 1 FROM accounts WHERE id = $1 FOR NO KEY UPDATE", [account]); };
  try {
    await q.query("BEGIN");
    const before = id && await one(`SELECT * FROM "${table}" WHERE id::text = $1 FOR UPDATE`, [id]);
    const entry = table === "bill_payments" && before && await one("SELECT * FROM account_balances WHERE payment_id = $1", [before.id]);
    const fromPot = LINK_OF[table] && before && await one(`SELECT * FROM pot_entries WHERE ${LINK_OF[table]} = $1`, [before.id]);
    const result = await run(q);
    const after = result.rows[0]; // none after a delete
    if (LINK_OF[table]) await payFromPot(q, table, before, after, fromPot);
    if (table === "account_balances") for (const r of [before, after]) if (r) await lock(r.account_id);
    if (table === "bill_payments" && (before || after)) {
      const bill = after && await one("SELECT * FROM bills WHERE id = $1", [after.bill_id]);
      const paid = after?.status === "paid", moved = after && before && before.bill_id !== after.bill_id;
      if (entry) {
        await lock(entry.account_id);
        if (paid && !moved) await q.query("UPDATE account_balances SET paid = $2, date = $3 WHERE id = $1", [entry.id, after.amount ?? bill.amount, after.due_date]);
        else await q.query("DELETE FROM account_balances WHERE id = $1", [entry.id]);
      }
      // only a newly paid one starts to count: payments from before the bill was linked stay as they were
      const debt = paid && bill.debt_id && (!before || before.status !== "paid" || moved) && await one("SELECT * FROM accounts WHERE id = $1", [bill.debt_id]);
      if (debt && !debtProblem(debt)) {
        await lock(debt.id);
        await q.query(`INSERT INTO account_balances (account_id, date, balance, paid, rate, payment_id, created_at) VALUES ($1, $2, 0, $3, $4, $5,
          GREATEST(clock_timestamp(), (SELECT max(created_at) + interval '1 millisecond' FROM account_balances WHERE account_id = $1)))`,
        [debt.id, after.due_date, after.amount ?? bill.amount, debt.apr, after.id]);
      }
    }
    for (const account of touched) {
      const { rows } = await q.query("SELECT * FROM account_balances WHERE account_id = $1", [account]);
      const now = debtBalances(rows);
      for (const r of rows) {
        if (!now.has(r.id) || now.get(r.id) === Number(r.balance)) continue;
        if (now.get(r.id) == null) await q.query("DELETE FROM account_balances WHERE id = $1", [r.id]);
        else await q.query("UPDATE account_balances SET balance = $2 WHERE id = $1", [r.id, now.get(r.id)]);
      }
    }
    await q.query("COMMIT");
    return result;
  } catch (e) {
    await q.query("ROLLBACK");
    throw e;
  } finally { q.release(); }
}

// Each returns { code, body } for the caller to send. `p` is what the request has unlocked (see privacy()), `tab` the page it came from.
const LOCKED = "This is private. Unlock it with its password first";
export async function createRow(table, raw, p, tab) {
  const data = cleanOwn(table, clean(table, raw));
  await stampPot(table, null, data);
  if (!(await mayWrite(null, table, null, data, p))) return { code: 403, body: { error: LOCKED } };
  const bad = rowProblem(table, data) || (await debtLinkProblem(table, null, data)) || applyPassword(table, data, { ...raw, isNew: true });
  if (bad) return { code: 400, body: { error: bad } };
  const keys = Object.keys(data);
  const sql = keys.length
    ? `INSERT INTO "${table}" (${keys.map((k) => `"${k}"`)}) VALUES (${keys.map((_, i) => `$${i + 1}`)}) RETURNING *`
    : `INSERT INTO "${table}" DEFAULT VALUES RETURNING *`;
  const row = (await saveRow(table, null, (q) => q.query(sql, Object.values(data)))).rows[0];
  // a new pot's starting balance goes in with it (a private pot is locked the moment it's saved)
  if (table === "pots" && Number(raw.opening) > 0)
    await db.query("INSERT INTO pot_entries (pot_id, amount, note) VALUES ($1, $2, 'Starting balance')", [row.id, Number(raw.opening)]);
  changed(tab);
  const locked = row.secret ? { lists: new Set(), pots: new Set() } : null;
  if (locked) locked[table].add(String(row.id)); // private: locked from the start, even for whoever made it
  return { code: 201, body: redact(table, [row], locked ?? { lists: new Set(), pots: new Set() })[0] };
}
export async function updateRow(table, id, raw, p, tab) {
  const data = cleanOwn(table, clean(table, raw));
  delete data.id;
  await stampPot(table, id, data);
  if (!(await mayWrite(null, table, id, data, p))) return { code: 403, body: { error: LOCKED } };
  const bad = rowProblem(table, data) || (await debtLinkProblem(table, id, data)) || applyPassword(table, data, raw);
  if (bad) return { code: 400, body: { error: bad } };
  const keys = Object.keys(data);
  if (!keys.length) return { code: 400, body: { error: "nothing to update" } };
  if (table === "account_balances") for (const k of PAID_COLS) { data[k] = null; keys.push(k); } // typed over: now the truth from its date
  const { rows } = await saveRow(table, id, (q) => q.query(
    `UPDATE "${table}" SET ${keys.map((k, i) => `"${k}" = $${i + 2}`)} WHERE id::text = $1 RETURNING *`, [id, ...Object.values(data)]));
  if (!rows.length) return { code: 404, body: { error: "not found" } };
  changed(tab);
  return { code: 200, body: redact(table, rows, p)[0] };
}
export async function deleteRow(table, id, p, tab) {
  if (!(await mayWrite(null, table, id, null, p))) return { code: 403, body: { error: LOCKED } };
  const { rowCount } = await saveRow(table, id, (q) => q.query(`DELETE FROM "${table}" WHERE id::text = $1`, [id]));
  if (rowCount) changed(tab);
  return rowCount ? { code: 204, body: "" } : { code: 404, body: { error: "not found" } };
}

// The food shop's week, changed under a lock so two phones ticking at once don't undo each other
export async function updateWeek(change, tab) {
  const q = await db.connect();
  try {
    await q.query("BEGIN");
    await q.query("INSERT INTO settings (id, value) VALUES ('meal-week', '{}') ON CONFLICT DO NOTHING");
    const { rows: [{ value }] } = await q.query("SELECT value FROM settings WHERE id = 'meal-week' FOR UPDATE");
    const { rows } = await q.query("UPDATE settings SET value = $1 WHERE id = 'meal-week' RETURNING *", [JSON.stringify(changeWeek(value, change))]);
    await q.query("COMMIT");
    changed(tab);
    return { code: 200, body: rows[0] };
  } catch (e) {
    await q.query("ROLLBACK");
    throw e;
  } finally { q.release(); }
}
