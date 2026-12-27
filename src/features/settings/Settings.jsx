import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ArrowDownToLine } from "@gravity-ui/icons";
import { Button, Tabs } from "@heroui/react";
import { DAYS } from "../../../shared/dates.js";
import { wantsReminder } from "../../../shared/reminders.js";
import { ColorField, CommitInput } from "../../components/fields.jsx";
import { FilterTabs } from "../../components/FilterTabs.jsx";
import { PageHeader } from "../../components/PageHeader.jsx";
import { SettingRow, Toggle } from "../../components/SettingRow.jsx";
import { useData } from "../../data.jsx";
import { DEMO } from "../../demo/demo.js";
import { Account } from "./Account.jsx";
import { AiModel } from "./AiModel.jsx";
import { ApiKeys, Mcp } from "./ApiKeys.jsx";
import { Appearance } from "./Appearance.jsx";
import { Copyable } from "./Copyable.jsx";
import { Group, panel } from "./Group.jsx";
import { Paydays } from "./Paydays.jsx";
import { Region } from "./Region.jsx";
import { Restore } from "./Restore.jsx";
import { BackupStatus, useSystem, VersionStatus } from "./system.jsx";
import { ThisPhone } from "./ThisPhone.jsx";

export default function Settings() {
  const { people, me, setting, setSetting } = useData();
  const split = setting("split", { needs: 50, wants: 30, savings: 20 });
  const rem = setting("reminders", {});
  const { system, refresh } = useSystem();
  const setRem = (patch) => setSetting("reminders", { ...rem, ...patch });
  const [whose, setWhose] = useState(me || "a"); // starts on whoever this device belongs to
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
              <Toggle label="Payday" hint={`On ${people[whose]}'s own payday: how much to move, and where`} {...remind("payday")} />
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
        <Group title="Version" description="Homestead looks for a newer version once a day, or when you press Check now">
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

const TABS = [["general", "General"], ["reminders", "Reminders", "Alerts"], ["appearance", "Appearance", "Look"], ["data", "Data"], ["api", "API"]]
  .filter(([id]) => !DEMO || id === "general" || id === "appearance"); // the rest need a server
