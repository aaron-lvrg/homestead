// GET /metrics, for Prometheus. Off until one of these is set:
//   METRICS_TOKEN   on, for whoever sends "Authorization: Bearer <token>"
//   METRICS=open    on for anyone who can reach the app
// Never put money or names in here: it all gets copied into another system.
import { createHash, timingSafeEqual } from "node:crypto";

const failures = { push: 0, ntfy: 0 }, tokens = { input: 0, output: 0 };
export const countFailure = (channel) => { failures[channel]++; };
export const countTokens = (usage) => { // as the model's server reports it, if it does
  tokens.input += Number(usage?.prompt_tokens) || 0;
  tokens.output += Number(usage?.completion_tokens) || 0;
};
export const metricsOn = (env = process.env) => !!env.METRICS_TOKEN || env.METRICS === "open";

const hash = (s) => createHash("sha256").update(s).digest(); // the same length whatever was sent, which timingSafeEqual needs
export function metricsAccess(req, env = process.env) {
  if (!metricsOn(env)) return 404;
  if (!env.METRICS_TOKEN) return 200;
  const given = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  return timingSafeEqual(hash(given), hash(env.METRICS_TOKEN)) ? 200 : 401;
}

const seconds = (date) => (date ? new Date(date).getTime() / 1000 : 0);

export async function metricsText({ db, version, wait = 5000 }) {
  let timer;
  const late = new Promise((_, fail) => { timer = setTimeout(() => fail(new Error("too slow")), wait); }); // Prometheus gives up after ten seconds
  const found = await Promise.race([late, db.query(`SELECT pg_database_size(current_database())::float8 AS size, pg_postmaster_start_time() AS started,
    (SELECT value FROM settings WHERE id = 'backup-status') AS backup`)]).then((r) => r.rows[0], () => null);
  clearTimeout(timer);

  const out = [];
  const add = (name, type, help, ...values) => out.push(`# HELP ${name} ${help}`, `# TYPE ${name} ${type}`, ...values.map(([value, labels = ""]) => `${name}${labels} ${value}`));
  add("homestead_info", "gauge", "Always 1. The version is in the label.", [1, `{version="${version}"}`]);
  add("process_start_time_seconds", "gauge", "When the app started, as a Unix time.", [Math.round(Date.now() / 1000 - process.uptime())]);
  add("homestead_notification_failures_total", "counter", "Notifications that could not be sent since the app started.",
    ...Object.entries(failures).map(([channel, n]) => [n, `{channel="${channel}"}`]));
  add("homestead_ask_tokens_total", "counter", "Tokens used by Ask since the app started, as reported by the model's server.",
    ...Object.entries(tokens).map(([type, n]) => [n, `{type="${type}"}`]));
  add("homestead_database_up", "gauge", "1 if the app can reach its database.", [found ? 1 : 0]);
  if (found) {
    add("homestead_database_size_bytes", "gauge", "Size of the database.", [found.size]);
    add("homestead_database_start_time_seconds", "gauge", "When Postgres started, as a Unix time.", [seconds(found.started)]);
    add("homestead_backup_last_success_timestamp_seconds", "gauge", "When the last fully successful backup ran, as a Unix time. 0 if there has not been one.", [seconds(found.backup?.lastOk)]);
    add("homestead_backup_failures_total", "counter", "Backups that failed, including ones saved here but not uploaded.", [found.backup?.failures ?? 0]);
  }
  return `${out.join("\n")}\n`;
}
