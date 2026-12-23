import { useEffect, useState } from "react";
import { Button, Card, Input, Tabs, toast } from "@heroui/react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowDownToLine, Copy } from "@gravity-ui/icons";
import { useData } from "../data.jsx";
import { DAYS, DEFAULT_REGION, addMonths, dateLabel, isCalendarMonths, isoDate, money, monthKey, paydayFor, periodLabel, wantsReminder } from "../calc.js";
import { MAKE_ACCOUNT, post, signOut } from "../Login.jsx";
import { ColorField, CommitInput, DataTable, FilterTabs, PageHeader, Pick, Reveal, SettingRow, Toggle, confirmDelete, setLook, useLook } from "../ui.jsx";
import { BackupStatus, VersionStatus, useSystem } from "../system.jsx";
import { DEFAULT_NAME, clearChats, useAssistantName } from "./Ask.jsx";
import { currentSub, pushSupported, sendTest, turnOff, turnOn } from "../push.js";

// One group of settings: its name and what it's for on the left, the controls on the right. Stacked on phones,
// and a card on the welcome screens, which borrow a few of these.
// `wide` keeps the heading on top at every size, for a table that needs the room.
function Group({ title, description, wide, children }) {
  return (
    <Card className={`section p-4 sm:p-6 gap-4 ${wide ? "" : "settings-group"}`}>
      <div>
        <h2 className="section-title text-[15px] font-medium">{title}</h2>
        {description && <p className="text-sm text-muted mt-1">{description}</p>}
      </div>
      <div className="flex flex-col gap-4 min-w-0">{children}</div>
    </Card>
  );
}

export default function Settings() {
  const { people, setting, setSetting } = useData();
  const split = setting("split", { needs: 50, wants: 30, savings: 20 });
  const rem = setting("reminders", {});
  const { system, refresh } = useSystem();
  const setRem = (patch) => setSetting("reminders", { ...rem, ...patch });
  const [whose, setWhose] = useState(() => (readMe() === "b" ? "b" : "a")); // starts on whoever this phone belongs to
  const remind = (kind) => ({ checked: wantsReminder(rem, whose, kind), onChange: (on) => setRem({ [whose]: { ...rem[whose], [kind]: on } }) });
  const [testResult, setTestResult] = useState(null);
  const sendNtfyTest = async () => {
    setTestResult(null);
    const r = await fetch("/api/notify-test", { method: "POST" });
    const body = await r.json().catch(() => ({}));
    setTestResult(r.ok ? { ok: true, text: "Sent. Check your phone" } : { ok: false, text: body.error || "Couldn't send" });
  };
  const total = split.needs + split.wants + split.savings;
  const [params, setParams] = useSearchParams();
  const tab = TABS.some(([id]) => id === params.get("tab")) ? params.get("tab") : "general";

  return (
    <>
      <PageHeader title="Settings" />
      <Tabs selectedKey={tab} onSelectionChange={(k) => setParams({ tab: k }, { replace: true })}>
        {/* On phones the four tabs share the full width so none hide off-screen */}
        <Tabs.ListContainer className="mb-6 w-full sm:w-fit">
          <Tabs.List aria-label="Settings sections" className="w-full sm:w-auto">
            {TABS.map(([id, label, short]) => (
              <Tabs.Tab key={id} id={id} className="flex-1 px-1 sm:px-4 min-h-10">
                <span className="sm:hidden">{short ?? label}</span><span className="hidden sm:inline">{label}</span><Tabs.Indicator />
              </Tabs.Tab>
            ))}
          </Tabs.List>
        </Tabs.ListContainer>
        <Tabs.Panel id="general" className={panel}>
        <Group title="The two of you" description="Names and colours that tag money as yours, theirs or joint">
          <div className="grid gap-6 sm:grid-cols-2">
            {["a", "b"].map((k, i) => (
              <div key={k} className="flex flex-col gap-3">
                <label className="flex flex-col gap-1 text-sm">
                  <span className="font-medium">Person {i + 1}</span>
                  <CommitInput label={`Person ${i + 1}`} value={people[k]} onCommit={(v) => setSetting("people", { ...people, [k]: v || `Person ${i + 1}` })} />
                </label>
                <ColorField label={`${people[k]}'s colour`} defaultValue={people[`${k}Color`] || (k === "a" ? "slate" : "terracotta")}
                  onChange={(c) => setSetting("people", { ...people, [`${k}Color`]: c })} />
              </div>
            ))}
          </div>
        </Group>
        <Region />
        <Group title="Budget split" description="Target share of income. 50/30/20 is a common start">
          <div className="grid grid-cols-3 gap-3">
            {["needs", "wants", "savings"].map((k) => (
              <label key={k} className="flex flex-col gap-1 text-sm">
                <span className="font-medium capitalize">{k} %</span>
                <CommitInput label={`${k} percent`} type="number" value={split[k]} onCommit={(v) => setSetting("split", { ...split, [k]: v ?? 0 })} />
              </label>
            ))}
          </div>
          {total !== 100 && <p className="text-sm text-warning mt-2">These add up to {total}%, not 100%.</p>}
        </Group>
        <Paydays />
        <Group title="Weekly check-in" description="The day you go through the week's spending. Each check-in week starts on this day">
          <label className="flex flex-col gap-1 text-sm w-fit">
            <span className="font-medium">Check-in day</span>
            <select value={rem.checkinDay ?? 5} onChange={(e) => setRem({ checkinDay: Number(e.target.value) })}
              className="picker">
              {DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
            </select>
          </label>
        </Group>
        <Group title="Net worth projection" description="Assumed yearly growth on your savings, investments and pensions. Property and vehicles stay at the value you last entered. 0 = only count what you save">
          <label className="flex flex-col gap-1 text-sm w-40">
            <span className="font-medium">Growth % a year</span>
            <CommitInput label="Growth percent a year" type="number" value={setting("growth", 0)}
              onCommit={(v) => setSetting("growth", Math.max(-20, Math.min(20, v ?? 0)))} />
          </label>
        </Group>
        </Tabs.Panel>
        <Tabs.Panel id="reminders" className={panel}>
        <ThisPhone />
        <Group title="Reminders" description={`Choose for each of you. The times are the same for ${people.a} and ${people.b}`}>
          <FilterTabs label="Whose reminders" value={whose} onChange={setWhose} options={["a", "b"].map((o) => [o, people[o]])} />
          <div className="flex flex-col">
            <Toggle label={`Check-in on ${DAYS[rem.checkinDay ?? 5]}s`} hint="Skipped if you've already done it that week"
              {...remind("checkin")}
              end={<input type="time" aria-label="Check-in reminder time" className="picker" value={rem.time || "18:00"} onChange={(e) => setRem({ time: e.target.value })} />} />
            <Toggle label="Routine nudge" hint="Only if today's baseline isn't all ticked off"
              {...remind("routine")}
              end={<input type="time" aria-label="Routine reminder time" className="picker" value={rem.routineTime || "21:00"} onChange={(e) => setRem({ routineTime: e.target.value })} />} />
            <div className="flex items-center gap-4 pt-5 pb-1">
              <h3 className="flex-1 text-sm font-medium text-muted">In the morning</h3>
              <input type="time" aria-label="Morning reminder time" className="picker" value={rem.morningTime || "08:00"} onChange={(e) => setRem({ morningTime: e.target.value })} />
            </div>
            <div className="flex flex-col pt-2">
              <Toggle label="To-dos" hint={`Due today or overdue: ${people[whose]}'s and joint ones`} {...remind("todos")} />
              <Toggle label="Bills" hint={`The day before one is due: ${people[whose]}'s and joint ones`} {...remind("bills")} />
              <Toggle label="Payday" hint="A nudge to move the month's money" {...remind("payday")} />
              <Toggle label="Backup problems" hint="If there hasn't been a good backup for two days" {...remind("backup")} />
            </div>
          </div>
        </Group>
        <Group title="Delivery" description="Only needed if notifications aren't arriving, or you use ntfy">
          <div className="flex flex-col gap-4 text-sm">
            <label className="flex flex-col gap-1">
              <span className="font-medium">This app's address</span>
              <CommitInput label="This app's address" value={rem.appUrl} placeholder="https://budget.example.com"
                onCommit={(appUrl) => setRem({ appUrl: appUrl.trim() })} />
              <span className="text-xs text-muted">The https:// address you open the app on. Some phones need it to deliver notifications</span>
            </label>
            <details className="text-sm">
              <summary className="cursor-pointer text-muted hover:text-foreground w-fit">Also send to ntfy (optional)</summary>
              <div className="flex flex-col gap-3 mt-3">
                <CommitInput label="ntfy topic address" value={rem.url} placeholder="https://ntfy.sh/pick-a-long-private-name"
                  onCommit={(url) => setRem({ url: url.trim() })} />
                <span className="text-xs text-muted">Gets what either of you has turned on, except the routine nudge. Only joint to-dos and bills are sent, without amounts, because anyone who knows a public ntfy.sh topic can read it.</span>
                <div className="flex items-center gap-3">
                  <Button variant="secondary" size="sm" isDisabled={!rem.url} onPress={sendNtfyTest}>Send a test</Button>
                  {testResult && <span className={`text-sm ${testResult.ok ? "text-success" : "text-danger"}`}>{testResult.text}</span>}
                </div>
              </div>
            </details>
          </div>
        </Group>
        </Tabs.Panel>
        <Tabs.Panel id="appearance" className={panel}>
          <Appearance />
        </Tabs.Panel>
        <Tabs.Panel id="data" className={panel}>
        <Group title="Backup" description="A copy of everything, in case something goes wrong">
          <div className="flex flex-col">
            <BackupStatus system={system} refresh={refresh} />
            <SettingRow label="Download a copy" hint="Leaves out what's inside private lists and pots. Automatic backups have everything"
              action={<Button size="sm" variant="secondary" onPress={() => { window.location.href = "/api/export"; }}><ArrowDownToLine className="size-4" />Download</Button>} />
            <SettingRow label="Restore a copy" hint="Replaces everything here with a file you downloaded" action={<Restore />} />
          </div>
        </Group>
        <Group title="Version" description="Homestead looks for a newer version once a day">
          <VersionStatus system={system}>
            <Copyable label="On your server, where Homestead's docker-compose.yml is" text="docker compose pull && docker compose up -d" />
          </VersionStatus>
        </Group>
        <AiModel />
        <Mcp />
        <Account />
        </Tabs.Panel>
        <Tabs.Panel id="api" className={panel}>
          <ApiKeys />
        </Tabs.Panel>
      </Tabs>
    </>
  );
}

export function Paydays() {
  const { people, setting, setSetting } = useData();
  // older single-payday settings ({ day }) are shown as person 1's
  const stored = setting("payday", {});
  const paydays = stored.day ? { a: { type: "day", ...stored } } : stored;
  const nextPay = (rule) => {
    const today = isoDate();
    const thisMonth = paydayFor(rule, today.slice(0, 7));
    return thisMonth >= today ? thisMonth : paydayFor(rule, addMonths(today.slice(0, 7), 1));
  };
  return (
    <Group title="Paydays" description="Budget months start on the first payday. Not set = calendar months">
      <div className="flex flex-col gap-4">
        {["a", "b"].map((k) => {
          const rule = paydays[k] || { type: "none" };
          const set = (patch) => setSetting("payday", { a: paydays.a, b: paydays.b, [k]: { ...rule, ...patch } });
          return (
            <div key={k} className="flex flex-wrap items-end gap-3">
              <label className="flex flex-col gap-1 text-sm">
                <span className="font-medium">{people[k]} is paid</span>
                <select value={rule.type} onChange={(e) => set({ type: e.target.value })}
                  className="picker">
                  <option value="none">Not set</option>
                  <option value="last-working">On the last working day</option>
                  <option value="last-friday">On the last Friday</option>
                  <option value="day">On a set date</option>
                </select>
              </label>
              {rule.type === "day" && (<>
                <label className="flex flex-col gap-1 text-sm w-24">
                  <span className="font-medium">Day</span>
                  <CommitInput label={`${people[k]} payday`} type="number" value={rule.day ?? 25}
                    onCommit={(v) => set({ day: Math.min(28, Math.max(1, Math.round(v || 1))) })} />
                </label>
                <label className="flex items-center gap-2 text-sm h-10">
                  <input type="checkbox" role="switch" checked={!!rule.weekend} className="toggle" onChange={(e) => set({ weekend: e.target.checked })} />
                  Earlier if it's a weekend
                </label>
              </>)}
              {rule.type !== "none" && (
                <span className="text-xs text-muted h-10 flex items-center tabular-nums">Next: {dateLabel(nextPay(rule))}</span>
              )}
            </div>
          );
        })}
        <p className="text-xs text-muted">
          {isCalendarMonths() ? "Using calendar months."
            : `This month's budget runs ${periodLabel(monthKey())}. Last working day skips weekends and bank holidays.`}
        </p>
      </div>
    </Group>
  );
}

// Notifications are per phone: each one says whose it is, so it only gets the reminders that person chose.
const readMe = () => { try { return localStorage.getItem("this-phone") || ""; } catch { return ""; } };
function ThisPhone() {
  const { people } = useData();
  const [me, setMe] = useState(readMe);
  const [on, setOn] = useState(null); // null = still checking
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { currentSub().then((s) => setOn(!!s)).catch(() => setOn(false)); }, []);
  const run = async (fn, ok) => {
    setBusy(true); setMsg(null);
    try { await fn(); if (ok) setMsg({ ok: true, text: ok }); } catch (e) { setMsg({ ok: false, text: e.message }); } finally { setBusy(false); }
  };
  const choose = (o) => {
    setMe(o);
    try { localStorage.setItem("this-phone", o); } catch { /* private mode */ }
    if (on) run(() => turnOn(o), `Now sending ${people[o]}'s reminders here`);
  };
  const ios = /iphone|ipad/i.test(navigator.userAgent) && !window.matchMedia("(display-mode: standalone)").matches;

  return (
    <Group title="Notifications on this phone" description="Reminders arrive like any other app notification">
      {!pushSupported() ? (
        <p className="text-sm text-muted">
          {ios ? "On iPhone, add this app to your Home Screen (Share → Add to Home Screen), open it from there, then come back here."
            : "This browser can't receive notifications. Open the app on its https:// address, or install it to your home screen."}
        </p>
      ) : (
        <div className="flex flex-col gap-4 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <FilterTabs label="Whose phone this is" value={me} onChange={choose} options={["a", "b"].map((o) => [o, `${people[o]}'s phone`])} />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {on ? (<>
              <span className="text-success">On</span>
              <Button size="sm" variant="secondary" isPending={busy} onPress={() => run(sendTest, "Sent. It should pop up in a few seconds")}>Send a test</Button>
              <Button size="sm" variant="ghost" isDisabled={busy} onPress={() => run(async () => { await turnOff(); setOn(false); })}>Turn off</Button>
            </>) : (
              <Button size="sm" isDisabled={!me || on === null} isPending={busy}
                onPress={() => run(async () => { await turnOn(me); setOn(true); }, "Notifications are on for this phone")}>
                Turn on notifications
              </Button>
            )}
            {!me && <span className="text-xs text-muted">Choose whose phone this is first</span>}
          </div>
          {msg && <p className={msg.ok ? "text-success" : "text-danger"}>{msg.text}</p>}
        </div>
      )}
    </Group>
  );
}

const TABS = [["general", "General"], ["reminders", "Reminders", "Alerts"], ["appearance", "Appearance", "Look"], ["data", "Data"], ["api", "API"]];
const panel = "flex flex-col gap-6 p-0";

// Base colours: [value, name, deep tone, accent], in the order they show. index.css has what each one does
const BASES = [["navy", "Navy", "#142236", "#3aa6e0"], ["teal", "Teal", "#0f2727", "#5fd6cc"], ["green", "Green", "#16281b", "#78d493"], ["violet", "Violet", "#241d36", "#b9a0ff"],
  ["rose", "Rose", "#321a20", "#ff8aa0"], ["tangerine", "Tangerine", "#2b1f18", "#ff9d5c"], ["gold", "Gold", "#28210f", "#f2c75c"], ["graphite", "Graphite", "#212327", "#b8bdc9"]];

// All per device (saved in the browser).
export function Appearance() {
  const look = useLook();
  return (
    <Group title="Appearance" description="Just for this device">
      <div className="flex flex-col gap-6 text-sm">
        <div className="flex flex-col gap-2">
          <span className="font-medium">Theme</span>
          <FilterTabs label="Theme" value={look.mode} onChange={(v) => setLook({ mode: v })}
            options={[["system", "Match device"], ["light", "Light"], ["dark", "Dark"]]} />
        </div>
        <div className="flex flex-col gap-2">
          <span className="font-medium">Base colour</span>
          <div className="grid grid-cols-4 sm:grid-cols-8 gap-y-3 justify-items-center" role="radiogroup" aria-label="Base colour">
            {BASES.map(([v, name, deep, accent]) => (
              <button key={v} type="button" role="radio" aria-checked={look.base === v} onClick={() => setLook({ base: v })}
                className={`group w-16 flex flex-col items-center gap-1.5 text-xs outline-none ${look.base === v ? "font-medium" : "text-muted hover:text-foreground"}`}>
                <span aria-hidden className={`size-10 swatch ring-offset-2 ring-offset-background group-focus-visible:ring-2 group-focus-visible:ring-focus ${look.base === v ? "ring-2 ring-foreground" : ""}`}
                  style={{ background: `linear-gradient(135deg, ${deep} 50%, ${accent} 50%)` }} />
                {name}
              </button>
            ))}
          </div>
          <span className="text-xs text-muted">Tints the whole app: the background, the cards and the buttons</span>
        </div>
        <div className="flex flex-col gap-2">
          <span className="font-medium">Contrast</span>
          <FilterTabs label="Contrast" value={look.contrast ? "high" : "normal"} onChange={(v) => setLook({ contrast: v === "high" })}
            options={[["normal", "Normal"], ["high", "High"]]} />
          <span className="text-xs text-muted">High is black and white with strong outlines, for easier reading</span>
        </div>
        <div className="flex flex-col gap-2">
          <span className="font-medium">Density</span>
          <FilterTabs label="Density" value={look.density} onChange={(v) => setLook({ density: v })}
            options={[["comfy", "Comfy"], ["compact", "Compact"]]} />
          <span className="text-xs text-muted">Compact tightens spacing and text so more fits on screen</span>
        </div>
      </div>
    </Group>
  );
}

// Currency, date format, and the UK-only extras. Installs from before this setting existed stay on GBP / UK.
const LOCALES = ["en-GB", "en-US", "en-IE", "en-CA", "en-AU", "en-NZ", "en-IN", "en-ZA", "de-DE", "de-AT", "de-CH", "fr-FR", "fr-CA",
  "es-ES", "es-MX", "it-IT", "nl-NL", "pt-PT", "pt-BR", "sv-SE", "nb-NO", "da-DK", "fi-FI", "pl-PL", "cs-CZ", "ja-JP"];
const currencies = () => { try { return Intl.supportedValuesOf("currency"); } catch { return ["GBP", "EUR", "USD"]; } };
export function Region() {
  const { setting, setSetting } = useData();
  const reg = { ...DEFAULT_REGION, ...setting("region", {}) };
  const set = (patch) => setSetting("region", { ...reg, ...patch });
  const name = (code) => { try { return new Intl.DisplayNames([code], { type: "language" }).of(code); } catch { return code; } };
  const cur = (code) => { try { return new Intl.DisplayNames([reg.locale], { type: "currency" }).of(code); } catch { return code; } };
  return (
    <Group title="Currency and region" description="How money and dates look">
      <div className="flex flex-col gap-4 text-sm">
        <div className="flex flex-wrap gap-3">
          <label className="flex flex-col gap-1 min-w-0 max-w-full">
            <span className="font-medium">Currency</span>
            <select value={reg.currency} onChange={(e) => set({ currency: e.target.value })} className="picker">
              {currencies().map((c) => <option key={c} value={c}>{c} · {cur(c)}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 min-w-0 max-w-full">
            <span className="font-medium">Number and date format</span>
            <select value={reg.locale} onChange={(e) => set({ locale: e.target.value })} className="picker">
              {[...new Set([reg.locale, ...LOCALES])].map((l) => <option key={l} value={l}>{name(l)} ({l})</option>)}
            </select>
          </label>
        </div>
        <p className="text-xs text-muted tabular-nums">Looks like {money(1234.5)} · {dateLabel(isoDate())}</p>
        <Toggle label="UK extras" hint={'ISA, Lifetime ISA and pension allowances, the April tax year in Year in review, and England & Wales bank holidays for "last working day" paydays'}
          checked={reg.uk} onChange={(uk) => set({ uk })} />
      </div>
    </Group>
  );
}

// Replace everything with a downloaded backup file.
function Restore() {
  const { reload } = useData();
  const [busy, setBusy] = useState(false);
  const pick = async (file) => {
    if (!file) return;
    if (!(await confirmDelete(`Replace everything with "${file.name}"?`, "Anything added since that backup will be gone.", "Replace"))) return;
    setBusy(true);
    try {
      const r = await fetch("/api/restore", { method: "POST", headers: { "content-type": "application/json" }, body: await file.text() });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(body.error || `Restore failed (${r.status})`);
      await reload();
      toast(`Restored from ${file.name}${body.keptPrivate ? `. ${body.keptPrivate} private item(s) weren't in the file, so they were kept as they are` : ""}`);
    } catch (e) { toast.danger(e.message); } finally { setBusy(false); }
  };
  return (
    <label className={`button button--secondary button--sm cursor-pointer focus-within:outline-2 focus-within:outline-focus ${busy ? "opacity-50 pointer-events-none" : ""}`}>
      {busy ? "Restoring…" : "Choose file"}
      <input type="file" accept=".json,application/json" className="sr-only" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
    </label>
  );
}

// Keys for the public API (/api/v1) and MCP (/api/mcp). The key itself is shown once, right after it's made.
function Copyable({ label, text }) {
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); toast("Copied"); }
    catch { toast.danger("Couldn't copy here. Select the text and copy it instead"); } // the clipboard needs HTTPS
  };
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm text-muted">{label}</span>
      <div className="flex items-start gap-2">
        <code className="flex-1 min-w-0 rounded-xl bg-default px-3 py-2.5 text-sm break-all select-all">{text}</code>
        <Button isIconOnly size="sm" variant="ghost" aria-label={`Copy ${label}`} onPress={copy}><Copy className="size-4" /></Button>
      </div>
    </div>
  );
}

// Settings → Data → Ask. The address is checked first, which also gets the list of models to choose from.
function AiModel() {
  const { setSetting } = useData();
  const name = useAssistantName();
  const [ai, setAi] = useState(null);
  const [open, setOpen] = useState(false); // no sign-in of any kind
  const [form, setForm] = useState(null); // { url, key, found, model } while setting it up
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    fetch("/api/ask").then((r) => (r.ok ? r.json() : null)).then(setAi).catch(() => {});
    fetch("/api/auth-config").then((r) => r.json()).then((c) => setOpen(!c.enabled && !c.proxy)).catch(() => {});
  }, []);
  const call = async (path, method, body) => {
    setBusy(true);
    try {
      const r = await fetch(path, { method, headers: { "content-type": "application/json" }, body: body && JSON.stringify(body) });
      const answer = r.status === 204 ? {} : await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(answer.error || "That didn't work. Try again");
      return answer;
    } catch (e) { setForm((f) => f && { ...f, error: e.message === "Failed to fetch" ? "Can't reach Homestead" : e.message }); return null; }
    finally { setBusy(false); }
  };
  const change = (patch) => setForm((f) => ({ ...f, error: null, ...patch }));
  const connect = async () => {
    change({});
    const found = await call("/api/ask/models", "POST", { url: form.url, key: form.key });
    if (found) change({ found, url: found.url, model: found.models.includes(form.model) ? form.model : found.models.length === 1 ? found.models[0] : "" });
  };
  const save = async () => {
    change({});
    const saved = await call("/api/ask", "PUT", { url: form.url, key: form.key, model: form.model });
    if (saved) { setAi(saved); setForm(null); window.dispatchEvent(new Event("system-changed")); }
  };
  const remove = async () => {
    if (!(await confirmDelete("Remove this model?", "The Ask button goes, and so do the chats saved in this browser. Nothing else changes.", "Remove"))) return;
    if (await call("/api/ask", "DELETE")) { clearChats(); setAi({ on: false }); window.dispatchEvent(new Event("system-changed")); }
    else toast.danger("Couldn't remove the model. Try again");
  };
  if (!ai) return null;
  const host = (url) => { try { return new URL(url).host; } catch { return url; } };
  const where = (home, url) => (home ? "On your own network, so your figures stay at home"
    : `${host(url)} is outside your network. It sees your questions and the figures it looks up`);
  return (
    <Group title={`${name} (your own AI model)`} description="Optional: everything in Homestead works without it. Chat about your home and money with a model you choose. It can look things up but never change them, and private lists and pots stay locked">
      {!form && (
        <div className="flex flex-col">
          {ai.on ? (
            <SettingRow status={ai.home ? "good" : "check"} label={ai.model} hint={where(ai.home, ai.url)}
              action={ai.byEnv ? null : <>
                <Button size="sm" variant="ghost" className="text-danger" isDisabled={busy} onPress={remove}>Remove</Button>
                <Button size="sm" variant="secondary" onPress={() => setForm({ url: ai.url, key: "", model: ai.model, saved: ai.hasKey && ai.url })}>Change</Button>
              </>}>
              {ai.byEnv && <p className="text-xs text-muted mt-1">Set on the server with AI_URL</p>}
              {open && !ai.home && <p className="text-xs text-warning mt-1">Sign-in is off, so anyone who can open Homestead can use this, and a paid service would charge you for it</p>}
            </SettingRow>
          ) : (
            <SettingRow label="No model yet" hint={ai.error ?? "Works with Ollama, LM Studio and most paid services"}
              action={ai.byEnv ? null : <Button size="sm" variant="secondary" onPress={() => setForm({ url: "", key: "", model: "" })}>Set up</Button>} />
          )}
          {ai.on && <SettingRow label="Name" hint="What it's called, for everyone in the house"
            action={<CommitInput label="Assistant's name" value={name} className="w-36" onCommit={(v) => setSetting("assistant-name", v.trim().slice(0, 40) || DEFAULT_NAME)} />} />}
        </div>
      )}
      {form && (
        <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); if (!busy) (form.found ? form.model.trim() && save() : form.url.trim() && connect()); }}>
          <label className="flex flex-col gap-1.5 text-sm font-medium">Address
            <Input value={form.url} onChange={(e) => change({ url: e.target.value, found: null })} placeholder="http://192.168.1.10:11434" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
            <span className="text-xs text-muted font-normal">Ollama uses port 11434 and LM Studio 1234. Use the computer's address, not localhost, if Homestead runs in Docker</span>
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium">Key
            <Input type="password" autoComplete="off" value={form.key} onChange={(e) => change({ key: e.target.value, found: null })} placeholder={form.saved && form.saved === form.url ? "Saved. Leave empty to keep it" : "Only if it needs one"} />
          </label>
          {form.found && (
            <>
              {form.found.models.length > 0
                ? <Pick label="Model" value={form.model || null} onChange={(model) => change({ model })} options={form.found.models.map((id) => ({ id, label: id }))} />
                : <label className="flex flex-col gap-1.5 text-sm font-medium">Model
                    <Input value={form.model} onChange={(e) => change({ model: e.target.value })} placeholder="Its exact name" autoCapitalize="none" spellCheck={false} />
                  </label>}
              <p className="text-xs text-muted">It needs to support tools (also called function calling), which is how it looks up your figures. Answers are only as good as the model and what you've put in Homestead, and even a good one gets things wrong sometimes.</p>
              <p className={`text-xs ${form.found.home ? "text-muted" : "text-warning"}`}>{where(form.found.home, form.found.url)}.</p>
            </>
          )}
          {form.error && <p role="alert" className="text-sm text-danger">{form.error}</p>}
          <div className="flex gap-2">
            {form.found ? <Button type="submit" isDisabled={busy || !form.model.trim()}>Save</Button>
              : <Button type="submit" isDisabled={busy || !form.url.trim()}>{busy ? "Connecting…" : "Connect"}</Button>}
            <Button variant="ghost" onPress={() => setForm(null)}>Cancel</Button>
          </div>
        </form>
      )}
    </Group>
  );
}

// Settings → Data → AI assistants. The keys themselves are made on the API tab.
function Mcp() {
  const address = `${window.location.origin}/api/mcp`;
  return (
    <Group title="AI assistants (MCP)" description="Lets Claude and other assistants answer questions with your live numbers">
      <SettingRow label="Assistants sign in with a key" hint="Read only lets one look things up. Read and write also lets it log spends and edit. Private lists and pots stay locked"
        action={<Link to="/settings?tab=api" className="button button--secondary button--sm">Get a key</Link>} />
      <Copyable label="Server address" text={address} />
      <Copyable label="Claude Code: swap in your key, then run it" text={`claude mcp add --transport http homestead ${address} --header "Authorization: Bearer YOUR_KEY"`} />
    </Group>
  );
}

const LASTS = [["30", "30 days"], ["90", "90 days"], ["365", "1 year"], ["never", "Never"]];
const SCOPES = { read: "Read only", write: "Read and write" };
const day = (iso) => dateLabel(isoDate(new Date(iso)));
function KeyExpiry({ at }) {
  if (!at) return <span className="text-muted">Never</span>;
  const left = new Date(at) - Date.now();
  if (left <= 0) return <span className="text-danger">Expired</span>;
  return <span className={left < 14 * 86400e3 ? "text-warning" : "text-muted"}>{day(at)}</span>;
}

function ApiKeys() {
  const [keys, setKeys] = useState(null);
  const [name, setName] = useState("");
  const [scope, setScope] = useState("read");
  const [lasts, setLasts] = useState("365");
  const [made, setMade] = useState(null);
  const origin = window.location.origin;
  const load = () => fetch("/api/keys").then((r) => r.json()).then(setKeys).catch(() => setKeys([]));
  useEffect(() => { load(); }, []);
  const create = async () => {
    const r = await fetch("/api/keys", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name, scope, days: lasts === "never" ? null : Number(lasts) }) });
    const body = await r.json().catch(() => ({}));
    if (!r.ok) return toast.danger(body.error || "Couldn't make a key");
    setMade(body); setName(""); load();
  };
  const revoke = async (k) => {
    if (!(await confirmDelete(`Revoke "${k.name}"?`, "Anything using it stops working straight away.", "Revoke"))) return;
    const r = await fetch(`/api/keys/${k.id}`, { method: "DELETE" }).catch(() => null);
    if (!r?.ok) return toast.danger(`Couldn't revoke "${k.name}". It still works, so try again`);
    toast(`Revoked "${k.name}"`);
    if (made?.id === k.id) setMade(null);
    load();
  };
  return (<>
    {keys?.length > 0 && (
      <Group wide title="API keys" description="Everything that can reach your numbers from outside the app">
        <DataTable label="API keys" rows={keys}
          columns={[
            { id: "name", label: "Name", sortable: false },
            { id: "scope", label: "Scope", sortable: false, hideOnMobile: true },
            { id: "created", label: "Created", sortable: false, hideOnMobile: true },
            { id: "expires", label: "Expires", sortable: false },
            { id: "revoke", label: <span className="sr-only">Revoke</span>, sortable: false, align: "right" },
          ]}
          renderCell={(k, col) => ({
            name: (
              <span className="flex flex-col gap-0.5 min-w-0">
                <span className="text-sm font-medium break-words">{k.name}</span>
                <span className="text-xs text-muted sm:hidden">{SCOPES[k.scope]} · Made {day(k.created_at)}</span>
                <span className="text-xs text-muted"><code>{k.prefix}…</code> · {k.last_used ? `Used ${day(k.last_used)}` : "Not used yet"}</span>
              </span>
            ),
            scope: <span className="text-sm text-muted whitespace-nowrap">{SCOPES[k.scope]}</span>,
            created: <span className="text-sm text-muted whitespace-nowrap">{day(k.created_at)}</span>,
            expires: <span className="text-sm whitespace-nowrap"><KeyExpiry at={k.expires_at} /></span>,
            revoke: <Button size="sm" variant="ghost" className="text-danger" aria-label={`Revoke ${k.name}`} onPress={() => revoke(k)}>Revoke</Button>,
          })[col]} />
      </Group>
    )}
    <Group title="Make a key" description="For your own scripts, dashboards like Home Assistant, and AI assistants like Claude. Private lists and pots stay locked to every key">
      {made ? (
        <div className="flex flex-col gap-4 rounded-2xl border border-border p-4">
          <p className="text-sm font-medium">Copy “{made.name}” now. You won't be able to see it again</p>
          <Copyable label="Key" text={made.key} />
          <Copyable label="Claude Code: connect it as an MCP server" text={`claude mcp add --transport http homestead ${origin}/api/mcp --header "Authorization: Bearer ${made.key}"`} />
          <Copyable label="Or try it with curl" text={`curl -H "Authorization: Bearer ${made.key}" ${origin}/api/v1/summary`} />
          <Button variant="secondary" className="self-start" onPress={() => setMade(null)}>Done</Button>
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          <label className="flex flex-col gap-1 text-sm"><span className="font-medium">Name</span>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Claude, Home Assistant" />
          </label>
          <div className="flex flex-col gap-2 text-sm">
            <span className="font-medium">What it can do</span>
            <FilterTabs label="What the key can do" value={scope} onChange={setScope} options={[["read", "Read only"], ["write", "Read and write"]]} />
            <span className="text-xs text-muted">{scope === "read" ? "Can see your numbers. Best for AI chats and dashboards" : "Can also log spends, tick bills and edit"}</span>
          </div>
          <div className="flex flex-col gap-2 text-sm">
            <span className="font-medium">Stops working after</span>
            <FilterTabs label="Stops working after" value={lasts} onChange={setLasts} options={LASTS} />
          </div>
          <Button className="self-start" onPress={create}>Make a key</Button>
        </div>
      )}
    </Group>
    <Group title="Docs" description="What the API offers">
      <p className="text-sm text-muted">
        Figures at <code>/api/v1/summary</code>, <code>/months/2026-12</code>, <code>/net-worth</code>, <code>/bills/upcoming</code> and <code>/pots</code>,
        and every table at <code>/api/v1/tables/…</code>. The full description is the OpenAPI spec, which tools like Swagger and Postman can open
      </p>
      <a href="/api/v1/openapi.json" target="_blank" rel="noreferrer" className="text-sm underline self-start">Open the OpenAPI spec</a>
    </Group>
  </>);
}

// Only shown when sign-in is turned on (see auth.js).
function Account() {
  const [cfg, setCfg] = useState(null);
  const [accounts, setAccounts] = useState([]);
  const [link, setLink] = useState(null);
  const [busy, setBusy] = useState(false);
  const [changing, setChanging] = useState(false);
  useEffect(() => {
    fetch("/api/auth-config").then((r) => r.json()).then(setCfg).catch(() => {});
    fetch("/api/system/accounts").then((r) => (r.ok ? r.json() : [])).then(setAccounts).catch(() => {});
  }, []);
  if (cfg?.open) return (
    <Group title="Sign-in" description="Who can open Homestead">
      <SettingRow label="Sign-in is off" hint="Anyone who can open this address can see and change everything. Make the first account, then invite the other person. Every device signs in once"
        action={<Button size="sm" onPress={() => window.dispatchEvent(new Event(MAKE_ACCOUNT))}>Turn on</Button>} />
    </Group>
  );
  if (!cfg?.enabled || cfg.proxy) return null;
  const invite = async () => {
    setBusy(true);
    try {
      const r = await fetch("/api/system/invite", { method: "POST" });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(body.error || "Couldn't make a link");
      setLink({ url: `${window.location.origin}/?invite=${body.code}`, days: body.days });
    } catch (e) { toast.danger(e.message); } finally { setBusy(false); }
  };
  const changePassword = async (e) => {
    e.preventDefault();
    const form = e.currentTarget, { current, next } = Object.fromEntries(new FormData(form));
    try {
      await post("change-password", { currentPassword: current, newPassword: next, revokeOtherSessions: true });
      form.reset();
      setChanging(false);
      toast("Password changed. Your other devices need to sign in again");
    } catch (err) { toast.danger(err.message); }
  };
  const field = (label, props) => (
    <label className="flex flex-col gap-1 text-sm"><span className="font-medium">{label}</span><Input aria-label={label} type="password" required {...props} /></label>
  );
  return (
    <Group title="Sign-in" description="Who can open Homestead">
      <div className="flex flex-col">
        {accounts.map((a) => <SettingRow key={a.email} label={a.name} hint={a.email} />)}
        {!cfg.anyone && (
          <SettingRow label="Invite someone" hint="A link that lets one person make an account"
            action={<Button size="sm" variant="secondary" isPending={busy} onPress={invite}>{link ? "Make another" : "Make a link"}</Button>}>
            {link && (
              <div className="flex flex-col gap-2 pt-3">
                <Copyable label="Invite link" text={link.url} />
                <p className="text-xs text-muted">Works once, for {link.days} days. Making another replaces it</p>
              </div>
            )}
          </SettingRow>
        )}
        {cfg.password && (
          <SettingRow label="Password" hint="Changing it signs you out on your other devices"
            action={<Button size="sm" variant={changing ? "ghost" : "secondary"} aria-expanded={changing} onPress={() => setChanging(!changing)}>{changing ? "Cancel" : "Change"}</Button>}>
            <Reveal open={changing}>
              <form onSubmit={changePassword} className="flex flex-col gap-3 pt-4 pb-1 px-1 -mx-1">
                <div className="grid gap-3 sm:grid-cols-2">
                  {field("Current password", { name: "current", autoComplete: "current-password" })}
                  {field("New password", { name: "next", autoComplete: "new-password", minLength: 8, placeholder: "At least 8 characters" })}
                </div>
                <Button type="submit" size="sm" className="self-start">Save password</Button>
              </form>
            </Reveal>
          </SettingRow>
        )}
        <SettingRow label="This device" hint="You stay signed in for 60 days" action={<Button size="sm" variant="secondary" onPress={signOut}>Sign out</Button>} />
      </div>
    </Group>
  );
}
