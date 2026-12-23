// Homestead API: one generic REST endpoint per whitelisted table + static file serving.
//   GET    /api/:table          -> all rows (data is household-sized, so no paging)
//   POST   /api/:table          -> insert, returns row
//   PATCH  /api/:table/:id      -> update given columns, returns row
//   DELETE /api/:table/:id
//   GET    /api/export          -> every table as JSON (backup)
//   POST   /api/restore         -> replace everything with an export file
// Columns are whitelisted from the live schema, so only SCHEMA below needs editing to add a field.
import http from "node:http";
import { readFile } from "node:fs/promises";
import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { extname, join, normalize } from "node:path";
import { gzipSync } from "node:zlib";
import pg from "pg";
import webpush from "web-push";
import { AUTH_TABLES, setupAuth } from "./auth.js";
import { publicApi } from "./api-v1.js";
import { askApi } from "./ask.js";
import { updateChecker } from "./update.js";
import { HEADERS, badAuthBody, clientAddress, crossSite, headerText, readText } from "./guard.js";
import { addDays, backupProblem, debtBalances, debtProblem, isoDate, monthKey, monthLabel, morningNote, periodRange, region, routineNudge, rowProblem, setPayday, setRegion, tickSet, wantsReminder } from "./src/calc.js";

pg.types.setTypeParser(1700, parseFloat); // numeric -> number
pg.types.setTypeParser(1082, (v) => v); // date -> 'YYYY-MM-DD' string, no timezone shifts

const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings (id text PRIMARY KEY, value jsonb, created_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS budget_months (id text PRIMARY KEY, notes text, created_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS budget_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), month text NOT NULL REFERENCES budget_months ON DELETE CASCADE,
  grp text NOT NULL, name text NOT NULL DEFAULT '', owner text NOT NULL DEFAULT 'joint',
  planned numeric NOT NULL DEFAULT 0, actual numeric, created_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS bills (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL DEFAULT '', amount numeric NOT NULL DEFAULT 0,
  frequency text NOT NULL DEFAULT 'monthly', start_date date NOT NULL DEFAULT CURRENT_DATE, owner text NOT NULL DEFAULT 'joint',
  category text NOT NULL DEFAULT 'bill', active boolean NOT NULL DEFAULT true, created_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS pots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL DEFAULT '', target numeric NOT NULL DEFAULT 0,
  monthly numeric NOT NULL DEFAULT 0, owner text NOT NULL DEFAULT 'joint', created_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS pot_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), pot_id uuid NOT NULL REFERENCES pots ON DELETE CASCADE,
  date date NOT NULL DEFAULT CURRENT_DATE, amount numeric NOT NULL, note text NOT NULL DEFAULT '', created_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL DEFAULT '', type text NOT NULL DEFAULT 'current',
  owner text NOT NULL DEFAULT 'joint', archived boolean NOT NULL DEFAULT false, created_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS account_balances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), account_id uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
  date date NOT NULL DEFAULT CURRENT_DATE, balance numeric NOT NULL, created_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS lists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL DEFAULT '', budget numeric NOT NULL DEFAULT 0,
  pot_id uuid REFERENCES pots ON DELETE SET NULL, archived boolean NOT NULL DEFAULT false, created_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS list_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), list_id uuid NOT NULL REFERENCES lists ON DELETE CASCADE,
  name text NOT NULL DEFAULT '', price numeric NOT NULL DEFAULT 0, bought boolean NOT NULL DEFAULT false, created_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS goals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL DEFAULT '', category text NOT NULL DEFAULT 'other',
  target numeric NOT NULL DEFAULT 0, target_date date, pot_id uuid REFERENCES pots ON DELETE SET NULL,
  notes text NOT NULL DEFAULT '', done boolean NOT NULL DEFAULT false, created_at timestamptz DEFAULT now());
ALTER TABLE pots ADD COLUMN IF NOT EXISTS color text;
ALTER TABLE budget_lines ADD COLUMN IF NOT EXISTS weekly boolean NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS spends (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), line_id uuid NOT NULL REFERENCES budget_lines ON DELETE CASCADE,
  date date NOT NULL DEFAULT CURRENT_DATE, amount numeric NOT NULL, note text NOT NULL DEFAULT '', created_at timestamptz DEFAULT now());
ALTER TABLE list_items ADD COLUMN IF NOT EXISTS quantity integer NOT NULL DEFAULT 1 CHECK (quantity > 0);
ALTER TABLE list_items ADD COLUMN IF NOT EXISTS notes text NOT NULL DEFAULT '';
ALTER TABLE budget_lines ADD COLUMN IF NOT EXISTS sort integer NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS bill_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), bill_id uuid NOT NULL REFERENCES bills ON DELETE CASCADE,
  due_date date NOT NULL, amount numeric, status text NOT NULL DEFAULT 'paid' CHECK (status IN ('paid', 'missed')),
  created_at timestamptz DEFAULT now(), UNIQUE (bill_id, due_date));
CREATE TABLE IF NOT EXISTS contributions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), account_id uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
  date date NOT NULL DEFAULT CURRENT_DATE, amount numeric NOT NULL CHECK (amount > 0), note text NOT NULL DEFAULT '', created_at timestamptz DEFAULT now());
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS apr numeric;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS payment numeric;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS in_net_worth boolean; -- null = default for the type
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS color text;
ALTER TABLE pots ADD COLUMN IF NOT EXISTS rate numeric; -- interest, % a year (AER), for projections
ALTER TABLE budget_lines ADD COLUMN IF NOT EXISTS pot_id uuid REFERENCES pots ON DELETE SET NULL; -- a Savings line's pot: sets that pot's monthly top-up -- the account's card colour on Today (a PALETTE or CARD_COLORS id)
ALTER TABLE pots ADD COLUMN IF NOT EXISTS held_in uuid REFERENCES accounts ON DELETE SET NULL; -- null = a bank-app pot
ALTER TABLE budget_lines ADD COLUMN IF NOT EXISTS paid_from text NOT NULL DEFAULT ''; -- for joint lines: which shared account or pot
ALTER TABLE bills ADD COLUMN IF NOT EXISTS grp text CHECK (grp IN ('needs', 'wants')); -- null = by type
ALTER TABLE budget_lines ADD COLUMN IF NOT EXISTS leftover text; -- what happened to unspent weekly money: rolled | pot | kept
ALTER TABLE lists ADD COLUMN IF NOT EXISTS owner text NOT NULL DEFAULT 'joint';
ALTER TABLE lists ADD COLUMN IF NOT EXISTS private boolean NOT NULL DEFAULT false;
ALTER TABLE pots ADD COLUMN IF NOT EXISTS private boolean NOT NULL DEFAULT false;
ALTER TABLE lists ADD COLUMN IF NOT EXISTS secret text; -- scrypt hash of the item's password; never sent to the browser
ALTER TABLE pots ADD COLUMN IF NOT EXISTS secret text;
CREATE TABLE IF NOT EXISTS meals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL DEFAULT '', ingredients text NOT NULL DEFAULT '',
  always boolean NOT NULL DEFAULT false, created_at timestamptz DEFAULT now()); -- always = staples bought every week
ALTER TABLE meals ADD COLUMN IF NOT EXISTS notes text NOT NULL DEFAULT ''; -- recipe link or cooking notes
ALTER TABLE meals ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'dinner'; -- dinner | lunch | breakfast
ALTER TABLE meals ADD COLUMN IF NOT EXISTS emoji text NOT NULL DEFAULT '';
-- A bill can pay off a debt: ticking it adds a balance to that account (see debtBalances in src/calc.js)
ALTER TABLE bills ADD COLUMN IF NOT EXISTS debt_id uuid REFERENCES accounts ON DELETE SET NULL;
ALTER TABLE account_balances ADD COLUMN IF NOT EXISTS paid numeric; -- null = a balance someone typed in; else the bill payment behind this one
ALTER TABLE account_balances ADD COLUMN IF NOT EXISTS rate numeric; -- the debt's interest rate when it was paid
ALTER TABLE account_balances ADD COLUMN IF NOT EXISTS payment_id uuid UNIQUE REFERENCES bill_payments ON DELETE SET NULL; -- null with paid set: the bill was deleted later
-- Routine: baseline things done every day, and desirables with a weekly target (train 3x a week).
-- auto = ticked by something else in the app ('checkin' = the Friday check-in's Done button).
CREATE TABLE IF NOT EXISTS routine_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL DEFAULT '', emoji text NOT NULL DEFAULT '',
  per text NOT NULL DEFAULT 'day' CHECK (per IN ('day', 'week')), target integer NOT NULL DEFAULT 1 CHECK (target > 0),
  auto text, sort integer NOT NULL DEFAULT 0, active boolean NOT NULL DEFAULT true, created_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS routine_ticks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), item_id uuid NOT NULL REFERENCES routine_items ON DELETE CASCADE,
  owner text NOT NULL CHECK (owner IN ('a', 'b')), date date NOT NULL, created_at timestamptz DEFAULT now(),
  UNIQUE (item_id, owner, date));
-- A short starter list for new installs; everyone edits it on the Routine page. Existing databases already have rows.
INSERT INTO routine_items (name, emoji, per, target, auto, sort)
SELECT * FROM (VALUES
  ('Drink some water', '💧', 'day', 1, NULL, 1), ('Get outside', '🌳', 'day', 1, NULL, 2),
  ('Exercise', '🏃', 'week', 3, NULL, 3), ('Weekly money check-in', '💰', 'week', 1, 'checkin', 4)) AS v
WHERE NOT EXISTS (SELECT 1 FROM routine_items);
-- Phones that asked for notifications. Kept out of the generic API (see below).
CREATE TABLE IF NOT EXISTS push_subs (
  endpoint text PRIMARY KEY, owner text NOT NULL CHECK (owner IN ('a', 'b')), keys jsonb NOT NULL, created_at timestamptz DEFAULT now());
DROP TABLE IF EXISTS state;
-- Keys for the public API (/api/v1, /api/mcp). Only a hash is kept; the key itself is shown once when it's made.
CREATE TABLE IF NOT EXISTS todos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), title text NOT NULL DEFAULT '', notes text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'doing', 'done')), owner text NOT NULL DEFAULT 'joint' CHECK (owner IN ('a', 'b', 'joint')),
  due date, done_at timestamptz, created_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS api_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL DEFAULT '', scope text NOT NULL DEFAULT 'read' CHECK (scope IN ('read', 'write')),
  prefix text NOT NULL, hash text NOT NULL UNIQUE, last_used timestamptz, created_at timestamptz DEFAULT now());
ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS expires_at timestamptz; -- null = never
`;

const db = new pg.Pool({ connectionString: process.env.DATABASE_URL });
db.on("error", (e) => console.error("database:", e.message)); // a spare connection dropped, e.g. Postgres restarted. The next query reconnects
// Postgres may still be starting (no depends_on, or a reboot), so give it a minute. Then set up one container at a time:
// two starting together would trip over each other's tables and keys. The lock goes when this connection closes.
let setup;
for (let tries = 1; !setup; tries++) {
  try { setup = await db.connect(); } catch (e) {
    if (tries >= 30 || !["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "ECONNRESET", "57P03"].includes(e.code)) throw e;
    if (tries === 1) console.log("waiting for the database:", e.code);
    await new Promise((r) => setTimeout(r, 2000));
  }
}
await setup.query("SELECT pg_advisory_lock(727274)");
await setup.query(SCHEMA);
// A brand new install asks for sign-in from the start (see auth.js). Backup rows don't count: the worker can get here first.
await db.query(`INSERT INTO settings (id, value) SELECT 'login', '"required"' WHERE NOT EXISTS (SELECT 1 FROM settings WHERE id NOT LIKE 'backup-%')`);
await db.query(`INSERT INTO settings (id, value) VALUES ('auth-secret', $1) ON CONFLICT DO NOTHING`, [JSON.stringify(randomBytes(32).toString("hex"))]);
const { rows: colRows } = await db.query(
  `SELECT table_name, column_name, data_type FROM information_schema.columns WHERE table_schema = 'public' ORDER BY ordinal_position`);
const COLS = Object.create(null), COL_TYPES = {}; // no prototype, so /api/constructor isn't a table
for (const r of colRows) { (COLS[r.table_name] ??= new Set()).add(r.column_name); (COL_TYPES[r.table_name] ??= {})[r.column_name] = r.data_type; }
delete COLS.push_subs; // only reachable through /api/push-*
delete COLS.api_keys; // only through /api/keys (the app) and never in exports
const { rows: login } = await db.query("SELECT id, value FROM settings WHERE id IN ('login', 'auth-secret')");
const auth = await setupAuth(db, { secret: login.find((r) => r.id === "auth-secret").value, required: login.some((r) => r.id === "login") });
for (const t of AUTH_TABLES) delete COLS[t]; // sign-in data never goes through the generic API

const send = (res, code, body, type = "application/json") => {
  res.writeHead(code, { "content-type": type });
  res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
};

async function readJson(req, limit = 1e6) {
  const body = JSON.parse((await readText(req, limit)) || "{}");
  if (typeof body !== "object" || body === null || Array.isArray(body)) throw Object.assign(new Error("bad body"), { code: 400 });
  return body;
}

// Keep only real, writable columns for this table.
function clean(table, body) {
  const out = {};
  for (const [k, v] of Object.entries(body)) if (COLS[table].has(k) && k !== "created_at") out[k] = v;
  return out;
}

// ---- reminders via ntfy (https://ntfy.sh or your own ntfy server) ----
const getSetting = async (id, fallback) => (await db.query("SELECT value FROM settings WHERE id = $1", [id])).rows[0]?.value ?? fallback;
const putSetting = (id, value) => db.query(
  "INSERT INTO settings (id, value) VALUES ($1, $2) ON CONFLICT (id) DO UPDATE SET value = $2", [id, JSON.stringify(value)]);

async function ntfy(cfg, title, message, path = "/") {
  if (!/^https?:\/\/[^/]+\/[^/]+/.test(cfg?.url || "")) throw new Error("Set an ntfy topic address first, like https://ntfy.sh/your-topic");
  const headers = { Title: headerText(title), Tags: "moneybag" };
  if (/^https?:\/\//.test(cfg.appUrl || "")) headers.Click = cfg.appUrl.replace(/\/$/, "") + path;
  const r = await fetch(cfg.url, { method: "POST", headers, body: message, signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error(`ntfy replied ${r.status}`);
}

// ---- notifications straight to the installed app (Web Push) ----
// Keys are made once and kept in settings. Needs the app on HTTPS, which phones require for notifications.
let VAPID = await getSetting("vapid", null);
if (!VAPID) { VAPID = webpush.generateVAPIDKeys(); await putSetting("vapid", VAPID); }
async function push(subs, title, body, path = "/") {
  const cfg = await getSetting("reminders", {});
  // Apple rejects a localhost subject, so use the app's own address when it's set
  const subject = /^https:\/\//.test(cfg.appUrl || "") ? cfg.appUrl : "mailto:reminders@homestead.invalid";
  let sent = 0;
  for (const s of subs) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, JSON.stringify({ title, body, url: path }),
        { vapidDetails: { subject, publicKey: VAPID.publicKey, privateKey: VAPID.privateKey }, TTL: 6 * 3600 });
      sent++;
    } catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) await db.query("DELETE FROM push_subs WHERE endpoint = $1", [s.endpoint]); // phone unsubscribed
      else console.error("push:", e.statusCode, e.body || e.message);
    }
  }
  return sent;
}
const subsFor = async (owner) => (await db.query("SELECT * FROM push_subs WHERE owner = $1", [owner])).rows;

// Runs every few minutes. "reminders-sent" remembers what already went out, for each person and for ntfy, so nothing is sent twice.
// If one of them can't be sent it's tried again next time, without repeating the others.
async function checkReminders(now = new Date()) {
  const cfg = { checkinDay: 5, ...(await getSetting("reminders", {})) };
  const at = { checkin: cfg.time || "18:00", routine: cfg.routineTime || "21:00", morning: cfg.morningTime || "08:00" };
  setPayday(await getSetting("payday", { day: 1 }));
  setRegion(await getSetting("region", null));
  const sent = await getSetting("reminders-sent", {});
  const today = isoDate(now), time = now.toTimeString().slice(0, 5), key = monthKey(now);
  const once = async (id, mark, run) => {
    if (sent[id] === mark) return;
    try { await run(); } catch (e) { return console.error("reminders:", e.message); }
    sent[id] = mark;
    await putSetting("reminders-sent", sent);
  };
  const people = (kind) => ["a", "b"].filter((o) => wantsReminder(cfg, o, kind));
  const tell = async (kind, mark, title, body, path) => { // the same message for everyone who wants this kind
    if (sent[kind] === mark) return; // sent before each person had their own mark
    for (const o of people(kind)) await once(`${kind}-${o}`, mark, async () => push(await subsFor(o), title, body, path));
    if (cfg.url && people(kind).length) await once(`${kind}-ntfy`, mark, () => ntfy(cfg, title, body, path));
  };

  // Check-in day: only if it hasn't been done in the last 6 days
  if (now.getDay() === Number(cfg.checkinDay) && time >= at.checkin && ((await getSetting("checkin-last", "")) || "") < addDays(today, -6))
    await tell("checkin", today, `${region().uk ? "💷" : "💰"} Money check-in time`, "Grab a cuppa and run through this week's spending together. Ten minutes and you're done.", "/checkin");

  if (time >= at.morning) {
    if (periodRange(key).start === today)
      await tell("payday", key, "🎉 Payday!", `${monthLabel(key)} starts today. Set up the budget, then move money into the joint account and pots.`, "/budget");

    // To-dos and bills, as one message each. Marked as done even with nothing to say, so something added at noon doesn't set it off
    const [todos, bills, payments] = (await Promise.all(["todos", "bills", "bill_payments"].map((t) => db.query(`SELECT * FROM ${t} ORDER BY created_at`)))).map((r) => r.rows);
    const note = (owner, who, amounts) => morningNote({ owner, today, amounts, payments, todos: who("todos") ? todos : [], bills: who("bills") ? bills : [] });
    for (const o of ["a", "b"]) await once(`morning-${o}`, today, async () => {
      const m = note(o, (kind) => wantsReminder(cfg, o, kind), true);
      if (m) await push(await subsFor(o), m.title, m.body, m.path);
    });
    if (cfg.url) await once("morning-ntfy", today, async () => {
      const m = note("joint", (kind) => people(kind).length > 0, false); // a shared topic: joint things only, and no amounts
      if (m) await ntfy(cfg, m.title, m.body, m.path);
    });

    // Backups: once when they stop working, then weekly until they're back
    const problem = backupProblem(await getSetting("backup-status", null), now);
    const last = sent["backup-since"];
    if (!problem && last) { delete sent["backup-since"]; await putSetting("reminders-sent", sent); }
    if (problem) {
      const mark = last && today < addDays(last, 7) ? last : today;
      if (mark !== last) { sent["backup-since"] = mark; await putSetting("reminders-sent", sent); }
      await tell("backup", mark, "Backups need a look", `${problem}. Settings shows what went wrong.`, "/settings?tab=data");
    }
  }

  // Nightly: each person whose baseline isn't all ticked gets a nudge on their own phone
  if (time >= at.routine && people("routine").length) {
    const names = await getSetting("people", {});
    const { rows: daily } = await db.query("SELECT id, name FROM routine_items WHERE active AND per = 'day' ORDER BY sort");
    if (daily.length) for (const o of people("routine")) await once(`routine-${o}`, today, async () => {
      const { rows: ticks } = await db.query( // enough history to count a long streak
        "SELECT item_id, owner, to_char(date, 'YYYY-MM-DD') AS date FROM routine_ticks WHERE owner = $1 AND date > $2::date - 400", [o, today]);
      const msg = routineNudge(names[o], daily, tickSet(ticks, o), today);
      if (msg) await push(await subsFor(o), msg.title, msg.body, "/");
    });
  }
}
setInterval(() => checkReminders().catch((e) => console.error("reminders:", e.message)), 5 * 60 * 1000);

// ---- private lists & pots ----
// A list or pot can have its own password, set when it's made. Until a browser unlocks that item with its password,
// the server only sends a stub { id, owner, private, locked } and refuses changes. Unlocking returns a signed token
// ("lists:<id>.<expiry>.<mac>") that the browser sends back in the "x-unlock" header.
const HIDDEN_SETTINGS = new Set(["server-secret", "pins", "vapid", "backup-status", "backup-request", "login", "auth-secret", "invite", "ai", "first-account"]);
const PRIVATE_TABLES = new Set(["lists", "pots"]);
let SECRET = await getSetting("server-secret", null);
if (!SECRET) { SECRET = randomBytes(32).toString("hex"); await putSetting("server-secret", SECRET); }
setup.release(true); // set up: the next container may start
const TOKEN_MS = 12 * 3600e3;
const sign = (key, exp) => createHmac("sha256", SECRET).update(`${key}.${exp}`).digest("hex");
const makeToken = (key) => { const exp = Date.now() + TOKEN_MS; return `${key}.${exp}.${sign(key, exp)}`; };
const same = (x, y) => { const a = Buffer.from(String(x)), b = Buffer.from(String(y)); return a.length === b.length && timingSafeEqual(a, b); };
function unlockedKeys(req) {
  const out = new Set();
  for (const t of String(req.headers["x-unlock"] || "").split(",")) {
    const parts = t.trim().split(".");
    if (parts.length !== 3) continue;
    const [key, exp, mac] = parts;
    if (Number(exp) > Date.now() && same(sign(key, exp), mac)) out.add(key);
  }
  return out;
}
const hashPassword = (pw) => { const salt = randomBytes(16).toString("hex"); return `${salt}:${scryptSync(pw, salt, 32).toString("hex")}`; };
const passwordMatches = (pw, stored) => { const [salt, h] = String(stored || "").split(":"); return !!h && same(scryptSync(pw, salt, 32).toString("hex"), h); };
const goodPassword = (pw) => typeof pw === "string" && pw.length >= 6 && pw.length <= 200;
const attempts = {}; // "table:id" -> { n, until }: 5 wrong passwords locks that item for 5 minutes

async function privacy(req) {
  const open = unlockedKeys(req);
  const ids = async (t) => new Set((await db.query(`SELECT id::text AS id FROM "${t}" WHERE secret IS NOT NULL`)).rows
    .map((r) => r.id).filter((rid) => !open.has(`${t}:${rid}`)));
  return { open, lists: await ids("lists"), pots: await ids("pots") };
}

// What a request may see of each table. The password hash never leaves the server.
function redact(table, rows, p) {
  if (table === "settings") return rows.filter((r) => !HIDDEN_SETTINGS.has(r.id));
  const strip = ({ secret, ...r }) => ({ ...r, private: !!secret });
  if (table === "lists") return rows.map((r) => p.lists.has(String(r.id))
    ? { id: r.id, owner: r.owner, private: true, locked: true, archived: r.archived, created_at: r.created_at }
    : strip({ ...r, pot_id: p.pots.has(String(r.pot_id)) ? null : r.pot_id }));
  if (table === "pots") return rows.map((r) => p.pots.has(String(r.id))
    ? { id: r.id, owner: r.owner, private: true, locked: true, color: r.color, target: 0, monthly: 0, created_at: r.created_at }
    : strip(r));
  if (table === "list_items") return rows.filter((r) => !p.lists.has(String(r.list_id)));
  if (table === "pot_entries") return rows.filter((r) => !p.pots.has(String(r.pot_id)));
  if (table === "goals") return rows.map((r) => (p.pots.has(String(r.pot_id)) ? { ...r, pot_id: null } : r));
  return rows;
}

// May this request change this row? Nothing locked can be changed, added to or deleted.
async function mayWrite(req, table, id, body, p) {
  if (table === "settings") return !HIDDEN_SETTINGS.has(id ?? body?.id);
  if (PRIVATE_TABLES.has(table)) return !(id && p[table].has(String(id)));
  if (table === "list_items" || table === "pot_entries") {
    const parentKey = table === "list_items" ? "list_id" : "pot_id";
    const now = id ? (await db.query(`SELECT * FROM "${table}" WHERE id::text = $1`, [String(id)])).rows[0]?.[parentKey] : undefined;
    const locked = p[table === "list_items" ? "lists" : "pots"];
    return !locked.has(String(now)) && !locked.has(String(body?.[parentKey])); // neither where it is nor where it's going
  }
  return true;
}

// Turn { password, private } from a list/pot form into the stored hash. The hash itself can't be sent in.
function applyPassword(table, data, raw) {
  delete data.secret; delete data.private;
  if (!PRIVATE_TABLES.has(table)) return null;
  if (raw.private === false) { data.secret = null; return null; }        // make it public again
  if (raw.password != null && raw.password !== "") {
    if (!goodPassword(raw.password)) return "Passwords need at least 6 characters";
    data.secret = hashPassword(raw.password);
  } else if (raw.private === true && raw.isNew) return "Choose a password for a private item";
  return null;
}

// ---- bills that pay off a debt ----
// Every write to bill_payments or account_balances goes through saveRow, so ticking a bill in the app, the API and MCP all do the same.
const PAID_COLS = ["paid", "rate", "payment_id"]; // only set here, never by a request
const cleanDebt = (table, data) => { if (table === "account_balances") for (const k of PAID_COLS) delete data[k]; return data; };

async function debtLinkProblem(table, id, data) {
  if (table === "bills" && data.debt_id != null)
    return debtProblem((await db.query("SELECT * FROM accounts WHERE id::text = $1", [String(data.debt_id)])).rows[0]);
  if (table === "accounts" && id && ("type" in data || "apr" in data)) { // a linked debt has to stay one that can be paid off
    const { rows } = await db.query("SELECT * FROM accounts WHERE id::text = $1 AND EXISTS (SELECT 1 FROM bills WHERE debt_id = accounts.id)", [id]);
    if (rows[0]) { const bad = debtProblem({ ...rows[0], ...data }); return bad && `A bill pays this off. ${bad}`; }
  }
  return null;
}

async function saveRow(table, id, run) {
  if (table !== "bill_payments" && table !== "account_balances") return run(db);
  const q = await db.connect();
  const one = async (sql, args) => (await q.query(sql, args)).rows[0];
  const touched = new Set();
  const lock = async (account) => { touched.add(account); await q.query("SELECT 1 FROM accounts WHERE id = $1 FOR NO KEY UPDATE", [account]); };
  try {
    await q.query("BEGIN");
    const before = id && await one(`SELECT * FROM "${table}" WHERE id::text = $1 FOR UPDATE`, [id]);
    const entry = table === "bill_payments" && before && await one("SELECT * FROM account_balances WHERE payment_id = $1", [before.id]);
    const result = await run(q);
    const after = result.rows[0]; // none after a delete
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

// ---- writes, shared by the app's /api/:table and the public /api/v1 ----
// Each returns { code, body } for the caller to send. `p` is what the request has unlocked (see privacy()).
const LOCKED = "This is private. Unlock it with its password first";
async function createRow(table, raw, p) {
  const data = cleanDebt(table, clean(table, raw));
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
  const locked = row.secret ? { lists: new Set(), pots: new Set() } : null;
  if (locked) locked[table].add(String(row.id)); // private: locked from the start, even for whoever made it
  return { code: 201, body: redact(table, [row], locked ?? { lists: new Set(), pots: new Set() })[0] };
}
async function updateRow(table, id, raw, p) {
  const data = cleanDebt(table, clean(table, raw));
  delete data.id;
  if (!(await mayWrite(null, table, id, data, p))) return { code: 403, body: { error: LOCKED } };
  const bad = rowProblem(table, data) || (await debtLinkProblem(table, id, data)) || applyPassword(table, data, raw);
  if (bad) return { code: 400, body: { error: bad } };
  const keys = Object.keys(data);
  if (!keys.length) return { code: 400, body: { error: "nothing to update" } };
  if (table === "account_balances") for (const k of PAID_COLS) { data[k] = null; keys.push(k); } // typed over: now the truth from its date
  const { rows } = await saveRow(table, id, (q) => q.query(
    `UPDATE "${table}" SET ${keys.map((k, i) => `"${k}" = $${i + 2}`)} WHERE id::text = $1 RETURNING *`, [id, ...Object.values(data)]));
  if (!rows.length) return { code: 404, body: { error: "not found" } };
  return { code: 200, body: redact(table, rows, p)[0] };
}
async function deleteRow(table, id, p) {
  if (!(await mayWrite(null, table, id, null, p))) return { code: 403, body: { error: LOCKED } };
  const { rowCount } = await saveRow(table, id, (q) => q.query(`DELETE FROM "${table}" WHERE id::text = $1`, [id]));
  return rowCount ? { code: 204, body: "" } : { code: 404, body: { error: "not found" } };
}

// ---- API keys (Settings -> API) ----
// "lb_" + 32 random bytes: high-entropy, so a plain SHA-256 is enough to store it.
const hashKey = (k) => createHash("sha256").update(k).digest("hex");
async function keyFor(req) {
  const given = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "") || String(req.headers["x-api-key"] || "");
  if (!given.startsWith("lb_")) return null;
  const { rows } = await db.query("UPDATE api_keys SET last_used = now() WHERE hash = $1 AND (expires_at IS NULL OR expires_at > now()) RETURNING id, name, scope", [hashKey(given)]);
  return rows[0] ?? null;
}
const KEY_COLS = "id, name, scope, prefix, last_used, created_at, expires_at";
async function keys(req, res, id) {
  if (req.method === "GET") return send(res, 200, (await db.query(`SELECT ${KEY_COLS} FROM api_keys ORDER BY created_at`)).rows);
  if (req.method === "POST") {
    const { name, scope, days = null } = await readJson(req); // days until it stops working, null = never
    if (!["read", "write"].includes(scope)) return send(res, 400, { error: "scope must be read or write" });
    if (days !== null && !(Number.isInteger(days) && days >= 1 && days <= 3650)) return send(res, 400, { error: "days must be a whole number from 1 to 3650, or null for never" });
    const key = `lb_${randomBytes(32).toString("base64url")}`;
    const row = (await db.query(`INSERT INTO api_keys (name, scope, prefix, hash, expires_at) VALUES ($1, $2, $3, $4, now() + $5::int * interval '1 day') RETURNING ${KEY_COLS}`,
      [String(name || "").trim().slice(0, 80) || "API key", scope, key.slice(0, 10), hashKey(key), days])).rows[0];
    return send(res, 201, { ...row, key }); // the only time the key itself is sent
  }
  if (req.method === "DELETE" && id) {
    await db.query("DELETE FROM api_keys WHERE id::text = $1", [id]);
    return send(res, 204, "");
  }
  send(res, 405, { error: "method not allowed" });
}

// ---- this install: its version, whether there's a newer one, and how the backup worker (backup.js) is doing ----
const { version: VERSION } = JSON.parse(await readFile(new URL("./package.json", import.meta.url), "utf8"));
const update = updateChecker(VERSION);
async function system(req, res, id) {
  const status = await getSetting("backup-status", null);
  const running = !!status?.seen && Date.now() - new Date(status.seen) < 15 * 60e3; // it checks in every five minutes
  if (req.method === "GET" && !id) {
    const { open } = await auth.config();
    const asked = await getSetting("backup-request", null);
    return send(res, 200, { version: VERSION, open: !!open, ask: await ask.on(), update: update(),
      backup: status && { ...status, running, waiting: running && !!asked && !(new Date(asked) <= new Date(status.lastTry ?? 0)) } });
  }
  if (id === "accounts" && req.method === "GET") return send(res, 200, (await auth.accounts?.()) ?? []);
  if (id === "invite" && req.method === "POST") // a link for one more person to make an account with
    return auth.invite && (await auth.config()).enabled ? send(res, 201, await auth.invite()) : send(res, 409, { error: "Sign-in isn't on" });
  if (id === "backup" && req.method === "POST") { // the worker looks for this every few seconds
    if (!running) return send(res, 409, { error: "The backup container isn't running" });
    await putSetting("backup-request", new Date().toISOString());
    return send(res, 202, { ok: true });
  }
  if (id === "backup" && req.method === "DELETE") { // stopped using it: forget it, so nothing warns about it
    await db.query("DELETE FROM settings WHERE id IN ('backup-status', 'backup-request')");
    return send(res, 204, "");
  }
  send(res, 405, { error: "method not allowed" });
}

async function api(req, res, [table, id]) {
  if (table === "system") return system(req, res, id);
  if (table === "keys") return keys(req, res, id);
  if (table === "ask") return ask.handle(req, res, id);
  if (table === "unlock" && req.method === "POST") {
    const { table: t, id: itemId, password } = await readJson(req);
    if (!PRIVATE_TABLES.has(t)) return send(res, 400, { error: "Nothing to unlock" });
    const row = (await db.query(`SELECT secret FROM "${t}" WHERE id::text = $1`, [String(itemId)])).rows[0];
    if (!row?.secret) return send(res, 404, { error: "Not found" });
    const key = `${t}:${itemId}`;
    const a = (attempts[key] ??= { n: 0, until: 0 });
    if (a.until > Date.now()) return send(res, 429, { error: "Too many wrong tries. Wait a few minutes" });
    if (!passwordMatches(String(password ?? ""), row.secret)) {
      a.n += 1;
      if (a.n >= 5) { a.n = 0; a.until = Date.now() + 5 * 60e3; }
      await new Promise((r) => setTimeout(r, 400)); // slow down guessing
      return send(res, 403, { error: "Wrong password" });
    }
    a.n = 0;
    return send(res, 200, { token: makeToken(key) });
  }
  if (table === "notify-test" && req.method === "POST") {
    try { await ntfy(await getSetting("reminders", null), "Homestead", "Test reminder. If you can read this, reminders work."); return send(res, 200, { ok: true }); }
    catch (e) { return send(res, 400, { error: e.message }); }
  }
  // Web Push: the browser gets the public key, then registers this phone as person a's or b's.
  if (table === "push-key" && req.method === "GET") return send(res, 200, { key: VAPID.publicKey });
  if (table === "push-subscribe" && req.method === "POST") {
    const { owner, subscription: sub } = await readJson(req);
    if (!["a", "b"].includes(owner) || !/^https:\/\//.test(sub?.endpoint || "") || !sub?.keys?.p256dh || !sub?.keys?.auth)
      return send(res, 400, { error: "Bad subscription" });
    await db.query(`INSERT INTO push_subs (endpoint, owner, keys) VALUES ($1, $2, $3)
      ON CONFLICT (endpoint) DO UPDATE SET owner = $2, keys = $3`, [sub.endpoint, owner, JSON.stringify(sub.keys)]);
    return send(res, 200, { ok: true });
  }
  if (table === "push-unsubscribe" && req.method === "POST") {
    await db.query("DELETE FROM push_subs WHERE endpoint = $1", [String((await readJson(req)).endpoint || "")]);
    return send(res, 200, { ok: true });
  }
  if (table === "push-test" && req.method === "POST") {
    const { rows } = await db.query("SELECT * FROM push_subs WHERE endpoint = $1", [String((await readJson(req)).endpoint || "")]);
    if (!rows.length) return send(res, 404, { error: "This phone isn't signed up for notifications" });
    const n = await push(rows, "👋 Hello from Homestead", "Notifications are working on this phone.", "/");
    return n ? send(res, 200, { ok: true }) : send(res, 502, { error: "Couldn't deliver it. Try turning notifications off and on again" });
  }
  if (table === "export") {
    const all = {};
    const p = await privacy(req);
    for (const t of Object.keys(COLS)) all[t] = redact(t, (await db.query(`SELECT * FROM "${t}" ORDER BY created_at`)).rows, p);
    res.setHeader("content-disposition", `attachment; filename="homestead-${new Date().toISOString().slice(0, 10)}.json"`);
    return send(res, 200, all);
  }
  if (table === "restore" && req.method === "POST") return send(res, 200, await restore(await readJson(req, 50e6)));
  if (!COLS[table]) return send(res, 404, { error: "unknown table" });

  const p = await privacy(req);
  if (req.method === "GET" && !id)
    return send(res, 200, redact(table, (await db.query(`SELECT * FROM "${table}" ORDER BY created_at, id`)).rows, p));

  if (req.method === "POST" && !id) { const r = await createRow(table, await readJson(req), p); return send(res, r.code, r.body); }
  if (req.method === "PATCH" && id) { const r = await updateRow(table, id, await readJson(req), p); return send(res, r.code, r.body); }
  if (req.method === "DELETE" && id) { const r = await deleteRow(table, id, p); return send(res, r.code, r.body); }
  send(res, 405, { error: "method not allowed" });
}

// Restore an /api/export file. Everything is replaced in one transaction, except:
//  - private lists/pots the backup only has as locked stubs (exports never include their contents): kept as they are now
//  - passwords of private items that still exist under the same id: kept (exports never include them)
//  - server keys, sign-in accounts and phones signed up for notifications: never touched
// Columns the backup doesn't have get their defaults, and columns this version doesn't know are ignored.
// Rows go in after the ones they point to: budget lines after their pots, bills after the debts they pay off.
const RESTORE_ORDER = ["settings", "accounts", "pots", "budget_months", "budget_lines", "spends", "bills", "bill_payments", "account_balances",
  "contributions", "pot_entries", "lists", "list_items", "goals", "meals", "routine_items", "routine_ticks", "todos"];
async function restore(backup) {
  const tables = [...RESTORE_ORDER, ...Object.keys(COLS).filter((t) => !RESTORE_ORDER.includes(t))].filter((t) => COLS[t]);
  if (!Array.isArray(backup.settings) || !Array.isArray(backup.budget_months))
    throw Object.assign(new Error("That doesn't look like a Homestead backup file"), { code: 400 });
  const keep = { lists: [], pots: [] };
  for (const t of PRIVATE_TABLES) keep[t] = (backup[t] ?? []).filter((r) => r.locked).map((r) => String(r.id));
  const client = await db.connect();
  const counts = {};
  try {
    await client.query("BEGIN");
    const secrets = (await client.query(`SELECT 'lists' AS t, id::text, secret FROM lists WHERE secret IS NOT NULL
      UNION ALL SELECT 'pots', id::text, secret FROM pots WHERE secret IS NOT NULL`)).rows;
    for (const t of [...tables].reverse()) {
      if (t === "settings") await client.query("DELETE FROM settings WHERE NOT (id = ANY($1))", [[...HIDDEN_SETTINGS]]);
      else if (PRIVATE_TABLES.has(t)) await client.query(`DELETE FROM "${t}" WHERE NOT (id::text = ANY($1))`, [keep[t]]);
      else if (t === "list_items") await client.query("DELETE FROM list_items WHERE NOT (list_id::text = ANY($1))", [keep.lists]);
      else if (t === "pot_entries") await client.query("DELETE FROM pot_entries WHERE NOT (pot_id::text = ANY($1))", [keep.pots]);
      else await client.query(`DELETE FROM "${t}"`);
    }
    for (const t of tables) {
      counts[t] = 0;
      for (const row of Array.isArray(backup[t]) ? backup[t] : []) {
        if (row?.locked || (t === "settings" && HIDDEN_SETTINGS.has(row?.id))) continue;
        const data = Object.fromEntries(Object.entries(row ?? {}).filter(([k]) => COLS[t].has(k) && k !== "secret"));
        if (t === "settings") data.value = JSON.stringify(row.value ?? null); // jsonb: arrays would otherwise go in as pg arrays
        const keys = Object.keys(data);
        if (!keys.length) continue;
        const { rowCount } = await client.query(`INSERT INTO "${t}" (${keys.map((k) => `"${k}"`)}) VALUES (${keys.map((_, i) => `$${i + 1}`)})
          ON CONFLICT DO NOTHING`, Object.values(data));
        counts[t] += rowCount;
      }
    }
    for (const x of secrets) await client.query(`UPDATE "${x.t}" SET secret = $2 WHERE id::text = $1 AND secret IS NULL`, [x.id, x.secret]);
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally { client.release(); }
  return { ok: true, counts, keptPrivate: keep.lists.length + keep.pots.length };
}

const pub = publicApi({ db, COLS, COL_TYPES, send, readJson, redact, privacy, createRow, updateRow, deleteRow, getSetting });

const ask = askApi({ getSetting, putSetting, dropSetting: (id) => db.query("DELETE FROM settings WHERE id = $1", [id]), tools: pub.readTools, columns: COLS, send, readJson });

const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png",
  ".webmanifest": "application/manifest+json" };

// The built files never change while this runs, so each is read and compressed once.
const files = new Map();
async function page(req, res, path) {
  if (!files.has(path)) {
    const body = await readFile(join("dist", path)).catch(() => null);
    if (!body) return false;
    files.set(path, { body, gz: /\.(html|js|css|svg|webmanifest)$/.test(path) ? gzipSync(body) : null });
  }
  const { body, gz } = files.get(path), zip = gz && /\bgzip\b/.test(req.headers["accept-encoding"] || "");
  // names in assets/ change with their contents, so browsers can keep them. The rest is asked for again, or an update wouldn't show
  res.setHeader("cache-control", /^[/\\]assets[/\\]/.test(path) ? "public, max-age=31536000, immutable" : "no-cache");
  if (gz) res.setHeader("vary", "accept-encoding");
  if (zip) res.setHeader("content-encoding", "gzip");
  send(res, 200, zip ? gz : body, types[extname(path)] || "application/octet-stream");
  return true;
}

const server = http.createServer(async (req, res) => {
  try {
    for (const [k, v] of Object.entries(HEADERS)) res.setHeader(k, v);
    const url = new URL(`http://x${req.url.replace(/^\/+/, "/")}`);
    if (url.pathname.startsWith("/api/auth/") && auth.handler) {
      const bad = badAuthBody(req);
      if (bad) { res.setHeader("connection", "close"); return send(res, bad.code, { error: bad.error }); }
      req.headers["x-forwarded-for"] = clientAddress(req); // what the sign-in limit goes by
      return await auth.handler(req, res);
    }
    if (url.pathname === "/api/auth-config") return send(res, 200, await auth.config());
    // For Docker's HEALTHCHECK and uptime monitors: no sign-in needed, says nothing about your data.
    if (url.pathname === "/api/health") return db.query("SELECT 1").then(() => send(res, 200, { ok: true }), () => send(res, 503, { ok: false, error: "database unreachable" }));
    // The public API answers to an API key (made in Settings -> API), whatever the sign-in setup.
    if (url.pathname.startsWith("/api/v1") || url.pathname === "/api/mcp") return await pub.handle(req, res, url, await keyFor(req));
    if (url.pathname.startsWith("/api/") && !(await auth.allowed(req))) return send(res, 401, { error: "Sign in first" });
    const foreign = url.pathname.startsWith("/api/") && crossSite(req);
    if (foreign) return send(res, foreign.code, { error: foreign.error });
    if (url.pathname.startsWith("/api/")) return await api(req, res, url.pathname.slice(5).split("/").map(decodeURIComponent));
    const path = normalize(url.pathname).replace(/^(\.\.[/\\])+/, "");
    if (path === "/" || !(await page(req, res, path))) await page(req, res, "/index.html"); // also for the app's own addresses, like /budget
  } catch (e) {
    if (e.code === 413 || e.code === 400) return send(res, e.code, { error: e.message });
    if (e instanceof SyntaxError) return send(res, 400, { error: "invalid JSON" });
    if (e instanceof URIError) return send(res, 400, { error: "bad address" });
    if (e.code?.startsWith?.("22") || e.code?.startsWith?.("23")) return send(res, 400, { error: e.message }); // pg data/constraint errors
    console.error(e);
    send(res, 500, { error: "server error" });
  }
});
server.listen(process.env.PORT || 3000, () => console.log("listening on", process.env.PORT || 3000));

// docker stop: finish what's being saved, then go. Without this Docker waits ten seconds and kills it.
for (const signal of ["SIGTERM", "SIGINT"]) process.once(signal, () => {
  setTimeout(() => process.exit(0), 5000).unref();
  server.close(() => db.end().finally(() => process.exit(0)));
  server.closeIdleConnections();
});
