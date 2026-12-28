import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { db, getSetting, putSetting } from "./db.js";

// A list or pot can have its own password, set when it's made. Until a browser unlocks that item with its password,
// the server only sends a stub { id, owner, private, locked } and refuses changes. Unlocking returns a signed token
// ("lists:<id>.<expiry>.<mac>") that the browser sends back in the "x-unlock" header. It stops working if the password is changed.
export const HIDDEN_SETTINGS = new Set(["server-secret", "pins", "vapid", "backup-status", "backup-request", "login", "auth-secret", "invite", "ai", "first-account"]);
export const PRIVATE_TABLES = new Set(["lists", "pots"]);
let SECRET = await getSetting("server-secret", null);
if (!SECRET) { SECRET = randomBytes(32).toString("hex"); await putSetting("server-secret", SECRET); }

const TOKEN_MS = 12 * 3600e3;
const sign = (key, exp, hash) => createHmac("sha256", SECRET).update(`${key}.${exp}.${hash}`).digest("hex"); // hash: of the item's password
export const makeToken = (key, hash) => { const exp = Date.now() + TOKEN_MS; return `${key}.${exp}.${sign(key, exp, hash)}`; };
const same = (x, y) => { const a = Buffer.from(String(x)), b = Buffer.from(String(y)); return a.length === b.length && timingSafeEqual(a, b); };
function readTokens(req) {
  const out = new Map(); // "lists:<id>" -> [expiry, mac]
  for (const t of String(req.headers["x-unlock"] || "").split(",")) {
    const [key, exp, mac, more] = t.trim().split(".");
    if (mac && more === undefined && Number(exp) > Date.now()) out.set(key, [exp, mac]);
  }
  return out;
}
const hashPassword = (pw) => { const salt = randomBytes(16).toString("hex"); return `${salt}:${scryptSync(pw, salt, 32).toString("hex")}`; };
export const passwordMatches = (pw, stored) => { const [salt, h] = String(stored || "").split(":"); return !!h && same(scryptSync(pw, salt, 32).toString("hex"), h); };
const goodPassword = (pw) => typeof pw === "string" && pw.length >= 6 && pw.length <= 200;
export const attempts = {}; // "table:id" -> { n, until }: 5 wrong passwords locks that item for 5 minutes

export async function privacy(req) {
  const tokens = readTokens(req);
  const isOpen = (key, hash) => { const [exp, mac] = tokens.get(key) ?? []; return !!mac && same(sign(key, exp, hash), mac); };
  const ids = async (t) => new Set((await db.query(`SELECT id::text AS id, secret FROM "${t}" WHERE secret IS NOT NULL`)).rows
    .filter((r) => !isOpen(`${t}:${r.id}`, r.secret)).map((r) => r.id));
  return { lists: await ids("lists"), pots: await ids("pots") };
}

// What a request may see of each table. The password hash never leaves the server.
export function redact(table, rows, p) {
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
export async function mayWrite(req, table, id, body, p) {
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
export function applyPassword(table, data, raw) {
  delete data.secret; delete data.private;
  if (!PRIVATE_TABLES.has(table)) return null;
  if (raw.private === false) { data.secret = null; return null; }
  if (raw.password != null && raw.password !== "") {
    if (!goodPassword(raw.password)) return "Passwords need at least 6 characters";
    data.secret = hashPassword(raw.password);
  } else if (raw.private === true && raw.isNew) return "Choose a password for a private item";
  return null;
}
