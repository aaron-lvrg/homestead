// How this install is doing: its version, whether a newer one is out, and the backup worker. Shown on Today (only when
// something needs doing) and in Settings → Data.
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Button, toast } from "@heroui/react";
import { dateLabel, isoDate } from "../../../shared/dates.js";
import { backupProblem, newerVersion } from "../../../shared/status.js";
import { confirmDelete } from "../../components/ConfirmHost.jsx";
import { SettingRow } from "../../components/SettingRow.jsx";
import { useData } from "../../data.jsx";
import { useRemembered } from "../../hooks/useRemembered.js";
import { MAKE_ACCOUNT } from "../signin/Login.jsx";

export function useSystem() {
  const [system, setSystem] = useState(null); // null until it answers, and nothing shows if it never does
  const refresh = useCallback(() => fetch("/api/system").then((r) => (r.ok ? r.json() : null)).then((s) => s && setSystem(s)).catch(() => {}), []);
  useEffect(() => {
    refresh();
    window.addEventListener("system-changed", refresh); // something in Settings that the menu shows too
    return () => window.removeEventListener("system-changed", refresh);
  }, [refresh]);
  const waiting = system?.backup?.waiting;
  useEffect(() => { // while a backup someone asked for is running
    if (!waiting) return;
    const t = setInterval(refresh, 3000);
    return () => clearInterval(t);
  }, [waiting, refresh]);
  return { system, refresh };
}

// good, check or unknown: is this the newest version?
export const versionStatus = ({ update }) => (update.available ? "check" : update.enabled && update.checked && !update.error ? "good" : "unknown");

const when = (iso) => { const d = new Date(iso); return `${dateLabel(isoDate(d))}, ${d.toTimeString().slice(0, 5)}`; };
const size = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);

function Notice({ children, action }) {
  return (
    <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface px-4 py-3 text-sm">
      <div className="min-w-0 flex-1 basis-60">{children}</div>
      <div className="flex flex-wrap items-center gap-2">{action}</div>
    </div>
  );
}

export function SystemNotices() {
  const { system } = useSystem();
  const { setting, setSetting } = useData();
  const problem = backupProblem(system?.backup);
  // After an update, once on each device. A device that's never been here just remembers the version it started with
  const [{ seen }, remember] = useRemembered("seen-version", { seen: null });
  const setSeen = (v) => remember({ seen: v });
  const version = system?.version;
  useEffect(() => { if (version && !seen) setSeen(version); }, [version, seen]);
  const updated = !!version && !!seen && newerVersion(version, seen);
  const latest = system?.update.available ? system.update.latest : null;
  const showUpdate = latest && setting("update-dismissed", null) !== latest.version; // hidden for both of you, until the next one
  const open = system?.open && !setting("demo") && !setting("open-dismissed", false); // no sign-in on this install
  if (!problem && !showUpdate && !open && !updated) return null;
  return (
    <div className="flex flex-col gap-3">
      {open && (
        <Notice action={<>
          <Button size="sm" variant="secondary" onPress={() => window.dispatchEvent(new Event(MAKE_ACCOUNT))}>Turn on sign-in</Button>
          <Button size="sm" variant="ghost" onPress={() => setSetting("open-dismissed", true)}>Hide</Button>
        </>}>
          <p><b className="font-medium">Homestead is open to anyone who can reach it.</b> <span className="text-muted">Make an account to lock it</span></p>
        </Notice>
      )}
      {updated && (
        <Notice action={<>
          <Link to="/whats-new" onClick={() => setSeen(version)} className="button button--secondary button--sm">See what's new</Link>
          <Button size="sm" variant="ghost" onPress={() => setSeen(version)}>Hide</Button>
        </>}>
          <p className="font-medium">You're now on Homestead {version}</p>
        </Notice>
      )}
      {problem && (
        <Notice action={<Link to="/settings?tab=data" className="button button--secondary button--sm">See why</Link>}>
          <p className="font-medium text-warning">{problem}</p>
        </Notice>
      )}
      {showUpdate && (
        <Notice action={<>
          <Link to="/settings?tab=data" className="button button--secondary button--sm">How to update</Link>
          <Button size="sm" variant="ghost" onPress={() => setSetting("update-dismissed", latest.version)}>Hide</Button>
        </>}>
          <p><b className="font-medium">Homestead {latest.version} is out.</b> <span className="text-muted">You have {system.version}</span></p>
        </Notice>
      )}
    </div>
  );
}

export function BackupStatus({ system, refresh }) {
  const b = system?.backup;
  if (!system) return null;
  if (!b?.seen) return <SettingRow label="Automatic backups are off" hint="Add the backup container from the README for a daily copy, on this server or in your own cloud storage" />;
  const ask = async () => {
    const r = await fetch("/api/system/backup", { method: "POST" });
    if (!r.ok) toast.danger((await r.json().catch(() => ({}))).error || "Couldn't start a backup");
    refresh();
  };
  const forget = async () => {
    if (!(await confirmDelete("Stop tracking automatic backups?", "Homestead forgets about the backup container and stops warning you. Backups already made aren't touched.", "Stop tracking"))) return;
    await fetch("/api/system/backup", { method: "DELETE" });
    refresh();
  };
  const kept = !b.destination ? "Kept on this server only. The README shows how to add cloud storage"
    : `Kept on this server and in the bucket ${b.destination}${b.encrypted ? ", encrypted" : ", not encrypted"}`;
  const status = b.error || backupProblem(b) ? "bad" : !b.running || !b.lastOk ? "check" : "good";
  return (
    <SettingRow status={status} label={b.lastOk ? `Last backup ${when(b.lastOk)}${b.size ? ` · ${size(b.size)}` : ""}` : "No backup yet"} hint={kept}
      action={b.running
        ? <Button size="sm" variant="secondary" isPending={b.waiting} onPress={ask}>{b.waiting ? "Backing up…" : "Back up now"}</Button>
        : <Button size="sm" variant="ghost" onPress={forget}>Stop tracking</Button>}>
      {!b.running && <p className="text-sm text-warning pt-2">The backup container isn't running</p>}
      {b.error && <p role="alert" className="text-sm text-danger break-words pt-2">{when(b.lastTry)}: {b.error}</p>}
    </SettingRow>
  );
}

// The AGPL asks for this link. If you run a changed version for other people, point it at your source.
const SOURCE = "https://github.com/aaron-lvrg/homestead";

export function VersionStatus({ system, children }) {
  const [busy, setBusy] = useState(false);
  if (!system) return null;
  const check = async () => {
    setBusy(true);
    const u = await fetch("/api/system/update", { method: "POST" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    setBusy(false);
    if (!u) return toast.danger("Couldn't check for a newer version");
    window.dispatchEvent(new Event("system-changed"));
    if (u.error) toast.warning("Couldn't check for a newer version", { description: u.error });
    else toast.success(u.available ? `Homestead ${u.latest.version} is out` : "You have the newest version");
  };
  const { version, update } = system, { latest } = update;
  const link = "button button--secondary button--sm";
  return (
    <div className="flex flex-col">
      <SettingRow status={versionStatus(system)} label={`Homestead ${version}`} hint={!update.enabled ? "The update check is off" : update.error ? `Couldn't check for a newer version. ${update.error}`
        : !update.checked ? "Checking for a newer version…" : `${update.available ? "The version you have" : "Up to date"}. Checked ${when(update.checked)}`}
        action={<>
          {!update.available && <Link to="/whats-new" className="button button--ghost button--sm max-sm:hidden!">What's new</Link>} {/* phones: the version in the menu goes there */}
          {update.enabled && <Button size="sm" variant="secondary" isPending={busy} onPress={check}>{busy ? "Checking…" : "Check now"}</Button>}
        </>} />
      {update.available && (
        <SettingRow label={`${latest.version} is out`} hint="Your data stays, and the database updates itself. On Coolify or similar, press Redeploy instead"
          action={latest.url && <a href={latest.url} target="_blank" rel="noreferrer" className={link}>What's new</a>}>
          <div className="pt-3">{children}</div>
        </SettingRow>
      )}
      <SettingRow label="Source code" hint="Homestead is open source, under the AGPL-3.0 license"
        action={<a href={SOURCE} target="_blank" rel="noreferrer" className={link}>View on GitHub</a>} />
    </div>
  );
}
