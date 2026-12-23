import { createHash, randomBytes } from "node:crypto";
import { db } from "./db.js";
import { readJson, send } from "./http.js";

// "lb_" + 32 random bytes: high-entropy, so a plain SHA-256 is enough to store it.
const hashKey = (k) => createHash("sha256").update(k).digest("hex");
export async function keyFor(req) {
  const given = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "") || String(req.headers["x-api-key"] || "");
  if (!given.startsWith("lb_")) return null;
  const { rows } = await db.query("UPDATE api_keys SET last_used = now() WHERE hash = $1 AND (expires_at IS NULL OR expires_at > now()) RETURNING id, name, scope", [hashKey(given)]);
  return rows[0] ?? null;
}
const KEY_COLS = "id, name, scope, prefix, last_used, created_at, expires_at";
export async function keys(req, res, id) {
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
