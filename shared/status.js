import { dateLabel, isoDate } from "./dates.js";

// Is version a ("1.10.0") newer than b? Numbers only, so 1.10 beats 1.9.
export function newerVersion(a, b) {
  const [x, y] = [a, b].map((v) => String(v).split(".").map((n) => parseInt(n, 10) || 0));
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
}

// What to warn about, from the backup worker's status (see backup.js): null if all is well, or if there's no worker to hear from.
// One bad night isn't worth a warning, two are.
export function backupProblem(status, now = new Date()) {
  if (!status?.seen) return null;
  if (!status.lastOk) return status.error ? "Backups aren't working yet" : null;
  return now - new Date(status.lastOk) > 48 * 3600e3 ? `No backup since ${dateLabel(isoDate(new Date(status.lastOk)))}` : null;
}
