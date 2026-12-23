import { randomBytes } from "node:crypto";
import pg from "pg";
import { SCHEMA } from "./schema.js";

pg.types.setTypeParser(1700, parseFloat); // numeric -> number
pg.types.setTypeParser(1082, (v) => v); // date -> 'YYYY-MM-DD' string, no timezone shifts

export const db = new pg.Pool({ connectionString: process.env.DATABASE_URL });
db.on("error", (e) => console.error("database:", e.message)); // a spare connection dropped, e.g. Postgres restarted. The next query reconnects
// Postgres may still be starting (no depends_on, or a reboot), so give it a minute. Then set up one container at a time:
// two starting together would trip over each other's tables and keys. The lock goes when this connection closes.
export let setup;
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
export const COLS = Object.create(null), COL_TYPES = {}; // no prototype, so /api/constructor isn't a table
for (const r of colRows) { (COLS[r.table_name] ??= new Set()).add(r.column_name); (COL_TYPES[r.table_name] ??= {})[r.column_name] = r.data_type; }
delete COLS.push_subs; // only reachable through /api/push-*
delete COLS.api_keys; // only through /api/keys (the app) and never in exports

export const getSetting = async (id, fallback) => (await db.query("SELECT value FROM settings WHERE id = $1", [id])).rows[0]?.value ?? fallback;
export const putSetting = (id, value) => db.query(
  "INSERT INTO settings (id, value) VALUES ($1, $2) ON CONFLICT (id) DO UPDATE SET value = $2", [id, JSON.stringify(value)]);
