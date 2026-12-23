import { Card } from "@heroui/react";
import { addDays, isoDate, weekStart } from "../../../shared/dates.js";
import { region } from "../../../shared/format.js";
import { dayScore, longestStreak, streak, tickSet, weekCount } from "../../../shared/routine.js";
import { useData } from "../../data.jsx";
import { CHECKIN_KEY } from "../checkin/status.js";
import { Heatmap } from "./Heatmap.jsx";
import { monthDays, pct } from "./months.js";

export function PersonMonth({ owner, ym, setYm }) {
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
        <div className="grid gap-x-6 gap-y-4 md:grid-cols-2 border-t border-separator pt-4">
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
