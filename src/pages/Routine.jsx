import { useEffect, useState } from "react";
import { Button, Card, toast } from "@heroui/react";
import { ChevronLeft, ChevronRight, Plus } from "@gravity-ui/icons";
import { useData } from "../data.jsx";
import { region, addDays, dayScore, isoDate, longestStreak, streak, tickSet, weekCount, weekStart } from "../calc.js";
import { Field, FormModal, PageHeader, Section, SelectField, useEditor } from "../ui.jsx";
import { CHECKIN_KEY } from "./Checkin.jsx";

const pct = (x) => `${Math.round(x * 100)}%`;
const monthDays = (ym) => {
  const out = [];
  for (let d = `${ym}-01`; d.startsWith(ym); d = addDays(d, 1)) out.push(d);
  return out;
};
const shiftMonth = (ym, n) => { const d = new Date(`${ym}-15T12:00:00`); d.setMonth(d.getMonth() + n); return isoDate(d).slice(0, 7); };

// Phones get half a year of squares, bigger screens a whole year.
function useNarrow() {
  const q = "(max-width: 639px)";
  const [narrow, setNarrow] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const on = () => setNarrow(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return narrow;
}

const shade = (s) => (s == null ? undefined : s === 0 ? "var(--color-default)"
  : `color-mix(in oklab, var(--accent) ${25 + s * 75}%, var(--surface))`);

// GitHub-style grid: one column per week (Mon at the top), one square per day, darker = more of the baseline done.
// Tapping a square picks its month for the stats underneath.
function Heatmap({ daily, set, began, ym, onPick, label }) {
  const narrow = useNarrow();
  const today = isoDate();
  const weeks = narrow ? 26 : 53;
  const start = addDays(weekStart(today), -7 * (weeks - 1));
  const cols = Array.from({ length: weeks }, (_, w) => Array.from({ length: 7 }, (_, d) => addDays(start, w * 7 + d)));
  const monthName = (d) => new Date(`${d}T12:00:00`).toLocaleDateString(region().locale, { month: "short" });
  return (
    <div className="flex flex-col gap-1.5">
      <div className="grid gap-[3px] text-[11px] text-muted" style={{ gridTemplateColumns: `repeat(${weeks}, minmax(0, 1fr))` }} aria-hidden>
        {cols.map((c, w) => {
          const first = c.find((d) => d.endsWith("-01") || (w === 0 && d === c[0]));
          return <span key={w} className="whitespace-nowrap overflow-visible">{first && (w === 0 || first.endsWith("-01")) && w < weeks - 2 ? monthName(first) : ""}</span>;
        })}
      </div>
      <div className="grid gap-[3px]" role="img" aria-label={label}
        style={{ gridTemplateColumns: `repeat(${weeks}, minmax(0, 1fr))` }}>
        {cols.map((c, w) => (
          <div key={w} className="grid grid-rows-7 gap-[3px]">
            {c.map((d) => {
              const s = d <= today && d >= began ? dayScore(daily, set, d) ?? 0 : null;
              const picked = d.slice(0, 7) === ym;
              return (
                <button key={d} type="button" tabIndex={-1} disabled={d > today} onClick={() => onPick(d.slice(0, 7))}
                  title={s == null ? d : `${new Date(`${d}T12:00:00`).toLocaleDateString(region().locale, { weekday: "short", day: "numeric", month: "short" })}: ${pct(s)}`}
                  className={`aspect-square swatch ${s == null ? (d > today ? "opacity-0" : "bg-default/40") : ""} ${picked ? "ring-1 ring-foreground/40" : ""}`}
                  style={{ background: shade(s) }} />
              );
            })}
          </div>
        ))}
      </div>
      <div className="flex items-center justify-end gap-1 text-[11px] text-muted mt-1" aria-hidden>
        Less{[0, 0.25, 0.5, 0.75, 1].map((s) => <span key={s} className="size-2.5 swatch" style={{ background: shade(s) }} />)}More
      </div>
    </div>
  );
}

// One person: headline tiles, the year heatmap, and the picked month's stats (how often each item got done).
function PersonMonth({ owner, ym, setYm }) {
  const { db, people, ownerColor, setting } = useData();
  const today = isoDate();
  const items = db.routine_items.filter((i) => i.active).sort((a, b) => a.sort - b.sort);
  const daily = items.filter((i) => i.per === "day");
  const weekly = items.filter((i) => i.per === "week");
  const set = tickSet(db.routine_ticks, owner);
  // count from when the routine started: the oldest item, or the first tick if that's earlier
  const firstTick = db.routine_ticks.filter((t) => t.owner === owner).reduce((m, t) => (t.date < m ? t.date : m), today);
  const began = items.reduce((m, i) => (i.created_at?.slice(0, 10) < m ? i.created_at.slice(0, 10) : m), firstTick);
  const yearAgo = addDays(today, -364);
  const from = began > yearAgo ? began : yearAgo;
  const yearDays = [];
  for (let d = from; d < today; d = addDays(d, 1)) yearDays.push(d); // up to yesterday: today isn't over yet
  const yearScores = yearDays.map((d) => dayScore(daily, set, d) ?? 0);
  const yearAvg = yearScores.length ? yearScores.reduce((a, b) => a + b, 0) / yearScores.length : 0;
  const now = streak(daily, set, today);

  const past = monthDays(ym).filter((d) => d <= today && d >= began);
  const weeks = [...new Set(past.map(weekStart))];
  const checkinLast = setting(CHECKIN_KEY, "") || "";
  const monthName = new Date(`${ym}-15T12:00:00`).toLocaleDateString(region().locale, { month: "long" });
  const tiles = [
    ["Baseline done", yearDays.length ? pct(yearAvg) : "—"],
    ["Full days", String(yearScores.filter((s) => s === 1).length)],
    ["Best streak", `${longestStreak(daily, set, from, today)} days`],
    ["Current streak", `${now.days} day${now.days === 1 ? "" : "s"}`],
  ];

  return (
    <Card className="section p-4 sm:p-6 gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="flex items-center gap-2 text-lg font-medium">
          <span aria-hidden className="size-3 swatch" style={{ background: ownerColor(owner) }} />{people[owner]}
        </span>
        <span className="text-sm text-muted">{began > yearAgo ? `Since ${new Date(`${began}T12:00:00`).toLocaleDateString(region().locale, { day: "numeric", month: "short" })}` : "The last 12 months"}</span>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {tiles.map(([label, value]) => (
          <div key={label} className="flex flex-col gap-0.5">
            <span className="text-lg font-medium tabular-nums">{value}</span>
            <span className="text-xs text-muted">{label}</span>
          </div>
        ))}
      </div>
      <Heatmap daily={daily} set={set} began={began} ym={ym} onPick={setYm}
        label={`${people[owner]}: baseline done ${pct(yearAvg)} of days over the last year`} />

      {past.length > 0 && (
        <div className="grid gap-x-8 gap-y-4 md:grid-cols-2 border-t border-separator pt-4">
          <section className="flex flex-col">
            <h3 className="text-xs font-medium text-muted mb-1">{monthName} · baseline days done</h3>
            {daily.map((i) => {
              const n = past.filter((d) => set.has(`${i.id}|${d}`)).length;
              return (
                <div key={i.id} className="flex items-center gap-2 py-1.5 text-sm">
                  <span aria-hidden className="w-5 text-center">{i.emoji}</span>
                  <span className="flex-1 truncate">{i.name}</span>
                  <span className="tabular-nums text-muted">{n}/{past.length}</span>
                </div>
              );
            })}
          </section>
          <section className="flex flex-col">
            <h3 className="text-xs font-medium text-muted mb-1">{monthName} · weeks on target</h3>
            {weekly.map((i) => {
              const hit = weeks.filter((w) => weekCount(i, set, w, checkinLast) >= i.target).length;
              return (
                <div key={i.id} className="flex items-center gap-2 py-1.5 text-sm">
                  <span aria-hidden className="w-5 text-center">{i.emoji}</span>
                  <span className="flex-1 truncate">{i.name} <span className="text-muted">({i.target}× a week)</span></span>
                  <span className="tabular-nums text-muted">{hit}/{weeks.length}</span>
                </div>
              );
            })}
          </section>
        </div>
      )}
    </Card>
  );
}

function ItemForm({ editing, onClose }) {
  const { db, create, update } = useData();
  const save = async (v) => {
    const data = { name: v.name.trim(), emoji: v.emoji.trim(), per: v.per, target: v.per === "week" ? Math.max(1, Math.min(7, v.target || 1)) : 1 };
    if (editing.id) await update("routine_items", editing.id, data);
    else await create("routine_items", { ...data, sort: Math.max(0, ...db.routine_items.map((i) => i.sort)) + 1 });
  };
  return (
    <FormModal isOpen onClose={onClose} title={editing.id ? "Edit routine item" : "Add to your routine"} numbers={["target"]} onSubmit={save}
      onDelete={editing.id && (async () => {
        await update("routine_items", editing.id, { active: false });
        const id = toast(`Removed ${editing.name}`, { description: "Past ticks stay in your history", timeout: 6000,
          actionProps: { children: "Undo", variant: "secondary", onPress: () => { update("routine_items", editing.id, { active: true }); toast.close(id); } } });
        return true;
      })}>
      <Field label="What" name="name" required defaultValue={editing.name} placeholder="e.g. Read for 10 minutes" />
      <Field label="Emoji (optional)" name="emoji" defaultValue={editing.emoji} placeholder="📚" />
      <SelectField label="How often" name="per" defaultValue={editing.per || "day"}
        options={[{ id: "day", label: "Baseline: every day" }, { id: "week", label: "Desirable: a few times a week" }]} />
      <Field label="Times a week (desirables only)" name="target" type="number" min="1" step="1" defaultValue={editing.target ?? 3} />
    </FormModal>
  );
}

export default function Routine() {
  const { db, owner } = useData();
  const ed = useEditor();
  const [ym, setYm] = useState(isoDate().slice(0, 7));
  const who = owner === "all" ? ["a", "b"] : [owner];
  const items = db.routine_items.filter((i) => i.active).sort((a, b) => a.sort - b.sort);
  const label = new Date(`${ym}-15T12:00:00`).toLocaleDateString(region().locale, { month: "long", year: "numeric" });
  return (
    <>
      <PageHeader title="Routine" description="Your year at a glance: the darker the square, the more of your baseline you did. Tap a square to see that month.">
        <div className="flex items-center justify-center gap-1 w-full sm:w-auto">
          <Button isIconOnly variant="ghost" aria-label="Previous month" onPress={() => setYm(shiftMonth(ym, -1))}><ChevronLeft className="size-4" /></Button>
          <span className="text-sm font-medium w-32 text-center">{label}</span>
          <Button isIconOnly variant="ghost" aria-label="Next month" isDisabled={ym >= isoDate().slice(0, 7)} onPress={() => setYm(shiftMonth(ym, 1))}><ChevronRight className="size-4" /></Button>
        </div>
      </PageHeader>
      <div className="flex flex-col gap-6">
        <div className="grid gap-6">
          {who.map((o) => <PersonMonth key={o} owner={o} ym={ym} setYm={setYm} />)}
        </div>
        <Section title="Your routine" description="Shared by both of you; you each tick your own"
          action={<Button size="sm" variant="secondary" onPress={() => ed.open()}><Plus className="size-4" />Add</Button>}>
          <ul className="grid gap-x-6 sm:grid-cols-2">
            {items.map((i) => (
              <li key={i.id}>
                <button type="button" onClick={() => ed.open(i)} className="w-full flex items-center gap-3 py-2.5 text-left text-sm border-b border-separator hover:text-accent">
                  <span aria-hidden className="w-5 text-center">{i.emoji}</span>
                  <span className="flex-1">{i.name}</span>
                  <span className="text-xs text-muted">{i.per === "day" ? "Every day" : `${i.target}× a week`}</span>
                </button>
              </li>
            ))}
          </ul>
        </Section>
      </div>
      {ed.isOpen && <ItemForm editing={ed.editing} onClose={ed.close} />}
    </>
  );
}
