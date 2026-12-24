import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { backupConfig, backupDue, encrypt, signedPut } from "../server/backup.js";
import { readRelease, updateChecker } from "../server/update.js";
import { backupProblem, newerVersion } from "../shared/status.js";

const R2 = { BACKUP_S3_ENDPOINT: "https://acc.r2.cloudflarestorage.com", BACKUP_S3_BUCKET: "home", BACKUP_S3_KEY: "k", BACKUP_S3_SECRET: "s" };

test("backup settings", () => {
  assert.deepEqual([backupConfig({}).s3, backupConfig({}).problem, backupConfig({}).time], [null, null, "03:00"]);
  assert.equal(backupConfig({ BACKUP_TIME: "25:00", BACKUP_KEEP_DAYS: "0" }).time, "03:00");
  assert.equal(backupConfig({ BACKUP_KEEP_DAYS: "0" }).keepDays, 30); // never "delete everything"
  assert.match(backupConfig({ ...R2, BACKUP_S3_SECRET: "" }).problem, /BACKUP_S3_SECRET/);
  assert.match(backupConfig(R2).problem, /BACKUP_PASSPHRASE/); // nothing goes up unencrypted by accident
  assert.equal(backupConfig(R2).s3, null);
  assert.equal(backupConfig({ ...R2, BACKUP_UNENCRYPTED: "true" }).problem, null);
  const c = backupConfig({ ...R2, BACKUP_S3_ENDPOINT: "https://acc.r2.cloudflarestorage.com/home/", BACKUP_PASSPHRASE: "p" });
  assert.equal(c.s3.endpoint, "https://acc.r2.cloudflarestorage.com"); // R2 shows it with the bucket on the end
  assert.equal(c.destination, "home on acc.r2.cloudflarestorage.com");
});

test("when a backup is due", () => {
  const cfg = backupConfig({}), at = (s) => new Date(`2026-12-22T${s}:00`), st = (lastOk, more) => ({ lastOk, lastTry: lastOk, destination: null, ...more });
  assert.equal(backupDue(null, cfg, at("12:00")), true); // the first one, straight away
  assert.equal(backupDue(st(at("03:00")), cfg, at("23:00")), false);
  assert.equal(backupDue(st(new Date("2026-12-21T03:00:05")), cfg, at("02:59")), false);
  assert.equal(backupDue(st(new Date("2026-12-21T03:00:05")), cfg, at("03:00")), true);
  assert.equal(backupDue(st(new Date("2026-12-21T03:00:05")), cfg, at("20:00")), true); // it was off at 03:00
  const failed = st(new Date("2026-12-21T03:00:05"), { lastTry: at("03:00"), error: "x" });
  assert.equal(backupDue(failed, cfg, at("03:30")), false); // tries again an hour later
  assert.equal(backupDue(failed, cfg, at("04:01")), true);
  assert.equal(backupDue(st(at("03:00")), backupConfig({ ...R2, BACKUP_PASSPHRASE: "p" }), at("12:00")), true); // just pointed at a bucket
});

test("backup warnings", () => {
  const now = new Date("2026-12-22T12:00:00"), seen = now;
  assert.equal(backupProblem(null, now), null);
  assert.equal(backupProblem({ seen }, now), null);
  assert.match(backupProblem({ seen, error: "x" }, now), /aren't working/);
  assert.equal(backupProblem({ seen, error: "x", lastOk: "2026-12-21T03:00:00" }, now), null); // one bad night
  assert.match(backupProblem({ seen, lastOk: "2026-12-20T03:00:00" }, now), /No backup since/);
});

test("uploads are signed the way S3 expects", () => {
  // the PUT example from AWS's own Signature Version 4 docs can't be used (it signs extra headers), so this pins ours, checked against rclone's S3 server
  const { url, headers } = signedPut({ endpoint: "https://s3.test", bucket: "home", key: "AK", secret: "SK", region: "auto", prefix: "a b/" }, "x.gz", Buffer.from("hi"), new Date("2026-12-22T03:00:00Z"));
  assert.equal(url, "https://s3.test/home/a%20b/x.gz");
  assert.equal(headers["x-amz-date"], "20261222T030000Z");
  assert.match(headers.authorization, /^AWS4-HMAC-SHA256 Credential=AK\/20261222\/auto\/s3\/aws4_request, SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature=[0-9a-f]{64}$/);
});

test("openssl opens an encrypted backup", (t) => {
  if (spawnSync("openssl", ["version"]).status !== 0) return t.skip("no openssl here");
  const args = ["enc", "-d", "-aes-256-cbc", "-pbkdf2", "-iter", "600000", "-md", "sha256", "-pass", "pass:correct horse"];
  const r = spawnSync("openssl", args, { input: encrypt(Buffer.from("every penny"), "correct horse") });
  assert.equal(r.stdout.toString(), "every penny", r.stderr.toString());
});

test("newer versions", () => {
  assert.equal(newerVersion("1.10.0", "1.9.9"), true);
  assert.equal(newerVersion("1.0.0", "1.0.0"), false);
  assert.equal(newerVersion("1.0.0", "1.1.0"), false);
  assert.deepEqual(readRelease({ tag_name: "v1.2.0", html_url: "https://github.com/x", url: "https://api.github.com/y" }), { version: "1.2.0", url: "https://github.com/x" });
  assert.deepEqual(readRelease({ version: "1.2.0", url: "javascript:alert(1)" }), { version: "1.2.0", url: null });
  assert.equal(readRelease({ message: "Not Found" }), null);
});

test("checking for a newer version", async (t) => {
  t.mock.timers.enable({ apis: ["Date", "setInterval"] });
  let asked = 0, reply = () => ({ ok: false, status: 404 });
  const get = async () => { asked++; return reply(); };
  const update = updateChecker("1.0.0", {}, get);
  const [a, b] = await Promise.all([update.check(), update.check()]); // both wait for the one from the start
  assert.equal(asked, 1);
  assert.deepEqual([a.error, a.checked, b.available], ["There's no public release to compare with yet", null, false]);

  reply = () => ({ ok: true, json: async () => ({ tag_name: "v1.1.0", html_url: "https://github.com/x" }) });
  assert.match((await update.check()).error, /no public release/); // too soon to ask again
  t.mock.timers.tick(10_000);
  const c = await update.check();
  assert.deepEqual([asked, c.available, c.latest.version, c.error], [2, true, "1.1.0", null]);

  reply = () => { throw new Error("offline"); };
  t.mock.timers.tick(24 * 3600e3); // the daily one
  const d = await update.check();
  assert.deepEqual([asked, d.available, d.error], [3, true, "Couldn't reach the internet from this server"]); // still knows about 1.1.0

  const off = updateChecker("1.0.0", { UPDATE_CHECK: "false" }, get);
  assert.equal((await off.check()).enabled, false);
  assert.equal(asked, 3);
});
