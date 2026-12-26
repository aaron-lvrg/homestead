import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { countFailure, metricsAccess, metricsText } from "../server/metrics.js";

const req = (authorization) => ({ headers: { ...(authorization && { authorization }) } });
const database = (row) => ({ query: async () => ({ rows: [row] }) });
const row = { size: 9000000, started: new Date("2026-12-01T00:00:00Z"), backup: { lastOk: "2026-12-26T03:00:00.000Z", failures: 2 } };

test("metrics are off until they're turned on, and a token always wins over open", () => {
  assert.equal(metricsAccess(req(), {}), 404);
  assert.equal(metricsAccess(req(), { METRICS: "", METRICS_TOKEN: "" }), 404); // how compose passes on a variable that isn't set
  assert.equal(metricsAccess(req(), { METRICS: "true" }), 404);
  assert.equal(metricsAccess(req(), { METRICS: "open" }), 200);
  for (const env of [{ METRICS_TOKEN: "secret" }, { METRICS_TOKEN: "secret", METRICS: "open" }]) {
    assert.equal(metricsAccess(req(), env), 401);
    assert.equal(metricsAccess(req("Bearer wrong"), env), 401);
    assert.equal(metricsAccess(req("Bearer secret"), env), 200);
  }
});

test("metrics show the version, database, last good backup and failed notifications", async () => {
  countFailure("push");
  const text = await metricsText({ db: database(row), version: "1.2.1" });
  assert.match(text, /^homestead_info\{version="1\.2\.1"\} 1$/m);
  assert.match(text, /^homestead_database_up 1$/m);
  assert.match(text, /^homestead_database_size_bytes 9000000$/m);
  assert.match(text, /^homestead_database_start_time_seconds 1796083200$/m);
  assert.match(text, /^homestead_backup_last_success_timestamp_seconds 1798254000$/m);
  assert.match(text, /^homestead_backup_failures_total 2$/m);
  assert.match(text, /^homestead_notification_failures_total\{channel="push"\} 1$/m);
  assert.match(text, /^homestead_notification_failures_total\{channel="ntfy"\} 0$/m);
  assert.ok(text.endsWith("\n"));
});

test("no good backup yet counts as 0, so an alert on its age goes off", async () => {
  for (const backup of [null, { seen: "2026-12-26T03:00:00.000Z" }]) { // no backup container, or one that hasn't made one yet
    const text = await metricsText({ db: database({ ...row, backup }), version: "1.2.1" });
    assert.match(text, /^homestead_backup_last_success_timestamp_seconds 0$/m);
    assert.match(text, /^homestead_backup_failures_total 0$/m);
  }
});

test("metrics still answer when the database is down or stuck", async () => {
  for (const query of [async () => { throw new Error("down"); }, () => new Promise(() => {})]) {
    const text = await metricsText({ db: { query }, version: "1.2.1", wait: 20 });
    assert.match(text, /^homestead_database_up 0$/m);
    assert.doesNotMatch(text, /database_size|backup/);
  }
});

test("docs/metrics.md lists every metric with its type, and none that are gone", async () => {
  const doc = readFileSync(new URL("../docs/metrics.md", import.meta.url), "utf8").split("## What's there")[1].split("\n## ")[0];
  const listed = [...doc.matchAll(/^\| `(\w+)` \| (gauge|counter) \|/gm)].map((m) => `${m[1]} ${m[2]}`);
  const real = [...(await metricsText({ db: database(row), version: "1.2.1" })).matchAll(/^# TYPE (\w+ \w+)$/gm)].map((m) => m[1]);
  assert.deepEqual(listed.sort(), real.sort());
});
