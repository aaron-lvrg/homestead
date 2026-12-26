// The backup worker: `node backup.js`, run as its own container from the same image as the app (see docker-compose.yml).
// Once a day it dumps the whole database to /backups, and if a bucket is set, encrypts the file and uploads it to any
// S3-compatible storage (Cloudflare R2, Backblaze B2, MinIO, AWS). Settings and Today read how it went from the "backup-status" setting.
//   BACKUP_TIME=03:00          when, in the TZ time zone
//   BACKUP_KEEP_DAYS=30        how long files stay in /backups. Nothing is ever deleted from the bucket: use its own lifecycle rules
//   BACKUP_S3_ENDPOINT / BACKUP_S3_BUCKET / BACKUP_S3_KEY / BACKUP_S3_SECRET   all four turn on uploads
//   BACKUP_S3_REGION=auto      R2 takes "auto", AWS and B2 need the real one
//   BACKUP_S3_PREFIX           a folder inside the bucket, e.g. homestead/
//   BACKUP_PASSPHRASE          encrypts what's uploaded. Without it nothing is uploaded, unless BACKUP_UNENCRYPTED=true
import { spawn } from "node:child_process";
import { createCipheriv, createHash, createHmac, pbkdf2Sync, randomBytes } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, readdir, readFile, rename, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import { createGzip } from "node:zlib";
import pg from "pg";

export function backupConfig(env = process.env) {
  const v = (k) => (env[`BACKUP_${k}`] ?? "").trim();
  const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(v("TIME")) ? v("TIME") : "03:00";
  const keepDays = Number(v("KEEP_DAYS")) > 0 ? Number(v("KEEP_DAYS")) : 30;
  const base = { time, keepDays, dir: v("DIR") || "/backups", s3: null, passphrase: env.BACKUP_PASSPHRASE || "", destination: null, problem: null };
  const need = ["S3_ENDPOINT", "S3_BUCKET", "S3_KEY", "S3_SECRET"], missing = need.filter((k) => !v(k));
  if (missing.length === need.length) return base;
  if (missing.length) return { ...base, problem: `Uploads need ${missing.map((k) => `BACKUP_${k}`).join(", ")} as well` };
  let url;
  try { url = new URL(v("S3_ENDPOINT")); } catch { /* reported below */ }
  if (!url || !/^https?:$/.test(url.protocol)) return { ...base, problem: "BACKUP_S3_ENDPOINT should be an address like https://<account>.r2.cloudflarestorage.com" };
  if (!base.passphrase && v("UNENCRYPTED") !== "true")
    return { ...base, problem: "Set BACKUP_PASSPHRASE to encrypt uploads, or BACKUP_UNENCRYPTED=true to upload them as they are" };
  const bucket = v("S3_BUCKET");
  // R2 shows its endpoint with the bucket already on the end
  const endpoint = url.href.replace(/\/+$/, "").replace(new RegExp(`/${bucket.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`), "");
  return { ...base, destination: `${bucket} on ${url.host}`,
    s3: { endpoint, bucket, key: v("S3_KEY"), secret: v("S3_SECRET"), region: v("S3_REGION") || "auto", prefix: v("S3_PREFIX").replace(/^\/+/, "") } };
}

// Is a backup due? Yes if none has worked since the last scheduled time, or the destination changed. After a failure it waits an hour.
export function backupDue(status, cfg, now = new Date()) {
  if (status?.lastTry && status.error && now - new Date(status.lastTry) < 3600e3) return false;
  if (!status?.lastOk || (status.destination ?? null) !== cfg.destination) return true;
  const slot = new Date(now);
  slot.setHours(...cfg.time.split(":").map(Number), 0, 0);
  if (slot > now) slot.setDate(slot.getDate() - 1);
  return new Date(status.lastOk) < slot;
}

// Same format as `openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -md sha256`, so a backup can be opened without Homestead.
export function encrypt(data, passphrase, salt = randomBytes(8)) {
  const k = pbkdf2Sync(passphrase, salt, 600000, 48, "sha256");
  const c = createCipheriv("aes-256-cbc", k.subarray(0, 32), k.subarray(32));
  return Buffer.concat([Buffer.from("Salted__"), salt, c.update(data), c.final()]);
}

const sha = (x) => createHash("sha256").update(x).digest("hex");
const hmac = (key, x) => createHmac("sha256", key).update(x).digest();
const enc = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

// A signed PUT (AWS Signature Version 4), which every S3-compatible store accepts.
export function signedPut(s3, name, body, now = new Date()) {
  const url = new URL(`${s3.endpoint}/${enc(s3.bucket)}/${`${s3.prefix}${name}`.split("/").map(enc).join("/")}`);
  const date = now.toISOString().replace(/[-:]|\.\d{3}/g, ""), day = date.slice(0, 8), scope = `${day}/${s3.region}/s3/aws4_request`;
  const signed = { host: url.host, "x-amz-content-sha256": sha(body), "x-amz-date": date };
  const names = Object.keys(signed).join(";");
  const request = ["PUT", url.pathname, "", ...Object.entries(signed).map(([k, v]) => `${k}:${v}`), "", names, signed["x-amz-content-sha256"]].join("\n");
  const key = hmac(hmac(hmac(hmac(`AWS4${s3.secret}`, day), s3.region), "s3"), "aws4_request");
  const signature = createHmac("sha256", key).update(["AWS4-HMAC-SHA256", date, scope, sha(request)].join("\n")).digest("hex");
  const { host, ...headers } = signed; // fetch sets the host itself
  return { url: url.href, headers: { ...headers, authorization: `AWS4-HMAC-SHA256 Credential=${s3.key}/${scope}, SignedHeaders=${names}, Signature=${signature}` } };
}

async function upload(s3, name, body) {
  const { url, headers } = signedPut(s3, name, body);
  const r = await fetch(url, { method: "PUT", headers, body, redirect: "error", signal: AbortSignal.timeout(10 * 60e3) })
    .catch((e) => { throw new Error(`couldn't reach the storage (${e.cause?.code || e.cause?.message || e.message})`); });
  if (r.ok) return;
  const xml = await r.text().catch(() => ""), tag = (t) => xml.match(new RegExp(`<${t}>([^<]*)`))?.[1];
  throw new Error(`the storage replied ${r.status} ${tag("Code") ?? ""} ${tag("Message") ?? ""}`.trim().slice(0, 300)); // the rest of the reply can include the key's id
}

// pg_dump takes the connection from its environment, so the password never shows in the process list.
function pgEnv(address) {
  const u = new URL(address), ssl = u.searchParams.get("sslmode"), d = decodeURIComponent;
  return { PATH: process.env.PATH, PGHOST: d(u.hostname), PGPORT: u.port || "5432", PGUSER: d(u.username), PGPASSWORD: d(u.password), PGDATABASE: d(u.pathname.slice(1)),
    ...(ssl && { PGSSLMODE: ssl === "no-verify" ? "require" : ssl }) };
}
async function dump(file) {
  const p = spawn("pg_dump", ["--clean", "--if-exists", "--no-owner", "--no-privileges"], { env: pgEnv(process.env.DATABASE_URL), stdio: ["ignore", "pipe", "pipe"] });
  let err = "";
  p.stderr.on("data", (x) => { err = (err + x).slice(-500); });
  const exit = new Promise((ok, fail) => { p.on("error", fail); p.on("close", ok); });
  await Promise.all([pipeline(p.stdout, createGzip(), createWriteStream(`${file}.tmp`, { mode: 0o600 })),
    exit.then((code) => { if (code !== 0) throw new Error(err.trim() || `pg_dump stopped with code ${code}`); })]);
  await rename(`${file}.tmp`, file); // only a finished dump gets its real name
}

const MINE = /^(homestead|budget)-\d{4}-\d{2}-\d{2}.*\.sql\.gz(\.tmp)?$/; // budget-: what this container was called before
async function tidy({ dir, keepDays }) {
  for (const f of (await readdir(dir)).filter((x) => MINE.test(x)))
    if (Date.now() - (await stat(join(dir, f))).mtimeMs > keepDays * 86400e3) await rm(join(dir, f));
}

const pad = (n) => String(n).padStart(2, "0");
const stamp = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;

async function runBackup(cfg, now = new Date()) {
  const name = `homestead-${stamp(now)}.sql.gz`, file = join(cfg.dir, name);
  const out = { lastTry: now.toISOString(), destination: cfg.destination, encrypted: !!(cfg.s3 && cfg.passphrase), error: null };
  try {
    await mkdir(cfg.dir, { recursive: true });
    await dump(file);
  } catch (e) {
    await rm(`${file}.tmp`, { force: true }).catch(() => {});
    return { ...out, error: `The database couldn't be copied: ${e.message}` };
  }
  out.lastLocal = now.toISOString();
  out.size = (await stat(file)).size;
  await tidy(cfg).catch((e) => console.error("backup: couldn't clear old files:", e.message)); // only after a good one, so failures never eat the old copies
  if (cfg.problem) return { ...out, error: `Saved on this server only. ${cfg.problem}` };
  if (cfg.s3) {
    try {
      const data = await readFile(file);
      await upload(cfg.s3, cfg.passphrase ? `${name}.enc` : name, cfg.passphrase ? encrypt(data, cfg.passphrase) : data);
    } catch (e) { return { ...out, error: `Saved on this server, but not uploaded: ${e.message}` }; }
  }
  return { ...out, lastOk: now.toISOString() };
}

async function work() {
  const cfg = backupConfig();
  const db = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  db.on("error", (e) => console.error("backup: database:", e.message)); // e.g. the database restarted; the next round reconnects
  const get = async (id) => (await db.query("SELECT value FROM settings WHERE id = $1", [id])).rows[0]?.value ?? null;
  const save = (status) => db.query("INSERT INTO settings (id, value) VALUES ('backup-status', $1) ON CONFLICT (id) DO UPDATE SET value = $1", [JSON.stringify(status)]);
  console.log(`backup: daily at ${cfg.time}, to ${cfg.dir}${cfg.destination ? ` and ${cfg.destination}` : ""}${cfg.problem ? `. ${cfg.problem}` : ""}`);
  for (const s of ["SIGTERM", "SIGINT"]) process.on(s, () => process.exit(0));
  for (;;) {
    try {
      const status = await get("backup-status"), asked = await get("backup-request"), now = new Date();
      const wanted = asked && (!status?.lastTry || new Date(asked) > new Date(status.lastTry));
      if (wanted || backupDue(status, cfg, now)) {
        const result = { ...status, ...(await runBackup(cfg, now)), seen: new Date().toISOString() };
        result.failures = (status?.failures ?? 0) + (result.error ? 1 : 0); // for /metrics
        await save(result);
        console.log(result.error ? `backup FAILED: ${result.error}` : `backup ok: ${result.size} bytes`);
      } else if (!status?.seen || now - new Date(status.seen) > 5 * 60e3) await save({ ...status, seen: now.toISOString() }); // lets the app know someone's here
    } catch (e) { console.error("backup: waiting for the database:", e.message); }
    await new Promise((r) => setTimeout(r, 10e3));
  }
}
if (/[\\/]backup\.js$/.test(process.argv[1] ?? "")) await work();
