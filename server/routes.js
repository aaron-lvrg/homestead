import { keys } from "./api-keys.js";
import { COLS, db, getSetting, putSetting } from "./db.js";
import { readJson, send } from "./http.js";
import { changed, live } from "./live.js";
import { ntfy, push, VAPID } from "./notify.js";
import { attempts, makeToken, passwordMatches, privacy, PRIVATE_TABLES, redact } from "./privacy.js";
import { restore } from "./restore.js";
import { createRow, deleteRow, updateRow, updateWeek } from "./rows.js";
import { ask, auth, update, VERSION } from "./services.js";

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
  if (id === "invite" && req.method === "POST")
    return auth.invite && (await auth.config()).enabled ? send(res, 201, await auth.invite()) : send(res, 409, { error: "Sign-in isn't on" });
  if (id === "backup" && req.method === "POST") { // the worker looks for this every few seconds
    if (!running) return send(res, 409, { error: "The backup container isn't running" });
    await putSetting("backup-request", new Date().toISOString());
    return send(res, 202, { ok: true });
  }
  if (id === "update" && req.method === "POST") return send(res, 200, await update.check());
  if (id === "backup" && req.method === "DELETE") { // stopped using it: forget it, so nothing warns about it
    await db.query("DELETE FROM settings WHERE id IN ('backup-status', 'backup-request')");
    return send(res, 204, "");
  }
  send(res, 405, { error: "method not allowed" });
}

export async function api(req, res, [table, id, extra]) {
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
    return send(res, 200, { token: makeToken(key, row.secret) });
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
    const n = await push(rows, "👋 Hello from Homestead", "Notifications are working on this phone.", "/").catch(() => 0);
    return n ? send(res, 200, { ok: true }) : send(res, 502, { error: "Couldn't deliver it. Try turning notifications off and on again" });
  }
  if (table === "export") {
    const all = {};
    const p = await privacy(req);
    for (const t of Object.keys(COLS)) all[t] = redact(t, (await db.query(`SELECT * FROM "${t}" ORDER BY created_at`)).rows, p);
    res.setHeader("content-disposition", `attachment; filename="homestead-${new Date().toISOString().slice(0, 10)}.json"`);
    return send(res, 200, all);
  }
  if (table === "restore" && req.method === "POST") { const done = await restore(await readJson(req, 50e6)); changed(); return send(res, 200, done); }
  if (table === "live" && req.method === "GET") return live(res);
  const tab = req.headers["x-tab"];
  if (table === "week" && req.method === "POST") { const r = await updateWeek(await readJson(req), tab); return send(res, r.code, r.body); }
  if (!COLS[table]) return send(res, 404, { error: "unknown table" });

  const p = await privacy(req);
  if (req.method === "GET" && !id)
    return send(res, 200, redact(table, (await db.query(`SELECT * FROM "${table}" ORDER BY created_at, id`)).rows, p));

  if (req.method === "POST" && !id) { const r = await createRow(table, await readJson(req), p, tab); return send(res, r.code, r.body); }
  if (req.method === "PATCH" && id) { const r = await updateRow(table, id, await readJson(req), p, tab); return send(res, r.code, r.body); }
  // DELETE /api/pots/<id>/forgotten: a private pot or list can go without its password, but never be seen. Only from the app, not with an API key
  if (req.method === "DELETE" && extra === "forgotten" && PRIVATE_TABLES.has(table)) p[table].delete(id);
  if (req.method === "DELETE" && id) { const r = await deleteRow(table, id, p, tab); return send(res, r.code, r.body); }
  send(res, 405, { error: "method not allowed" });
}
