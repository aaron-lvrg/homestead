import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, ChevronRight } from "@gravity-ui/icons";
import { Card } from "@heroui/react";
import { dateLabel, isoDate } from "../../../shared/dates.js";
import { dayScore, streak, weekCount } from "../../../shared/routine.js";
import { Reveal } from "../../components/Reveal.jsx";
import { Rolling } from "../../components/Stat.jsx";
import { useJustDone } from "../../components/Tick.jsx";
import { useData } from "../../data.jsx";
import { useRemembered } from "../../hooks/useRemembered.js";
import { Check } from "./Check.jsx";
import { useRoutine } from "./useRoutine.js";

const CHEERS = [
  [30, "A whole month of it. This is just who you are now."],
  [14, "Two weeks straight. Seriously impressive."],
  [7, "A full week! Habits are forming."],
  [5, "You're on a roll"],
  [3, "Three in a row. Keep it rolling."],
  [2, "Two days in a row. Nice start."],
];
function Streak({ daily, set }) {
  const { days, today } = streak(daily, set);
  if (days < 1) return null;
  const cheer = CHEERS.find(([n]) => days >= n)?.[1];
  const note = today ? cheer || "Today's done" : `Tick something today to make it ${days + 1}`;
  return (
    <p className="text-xs text-muted flex items-center gap-1.5 flex-wrap">
      <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium text-foreground bg-[color-mix(in_oklab,var(--accent)_16%,transparent)]">
        <Rolling>{`${days} day${days === 1 ? "" : "s"}`}</Rolling>
      </span>
      {note}
    </p>
  );
}

// Up to six to a row, then split evenly, so no circle is left on a line of its own
const perRow = (count) => Math.ceil(count / Math.ceil(count / 6));

function HabitCircle({ item, on, onPress }) {
  const just = useJustDone(on);
  return (
    <button type="button" onClick={onPress} aria-pressed={on} aria-label={item.name} title={item.name}
      className={`press w-full aspect-square @lg:size-12 shrink-0 rounded-full border-2 grid place-items-center text-xl transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${
        on ? `border-accent bg-[color-mix(in_oklab,var(--accent)_32%,transparent)] ${just ? "tick-pop" : ""}` : "border-border hover:bg-default"}`}>
      <span aria-hidden>{item.emoji || <span className="text-[15px] font-medium">{item.name.trim().charAt(0).toUpperCase()}</span>}</span>
    </button>
  );
}

// One person's routine. Small on phones and tablets: a circle per daily habit. Open on computers, it adds the names, the streak and the weekly goals.
// Which way it's left is remembered on each device. The Routine page has the month.
export function RoutineCard({ owner, date }) {
  const { people, ownerColor } = useData();
  const { daily, weekly, set, toggle, checkinLast } = useRoutine(owner, date);
  const [{ open }, setOpened] = useRemembered(`routine-open-${owner}`, { open: window.matchMedia("(min-width: 64rem)").matches });
  const done = daily.filter((i) => set.has(`${i.id}|${date}`)).length;
  const score = dayScore(daily, set, date) ?? 0;
  // The day's moment: once every baseline item is ticked the card takes the lead glow,
  // and the bar sweeps once, only when it happens (not when you open a day that's already done).
  const allDone = daily.length > 0 && done === daily.length;
  const was = useRef(allDone);
  const [sweep, setSweep] = useState(false);
  useEffect(() => { if (allDone && !was.current) setSweep(true); was.current = allDone; }, [allDone]);
  const row = "press flex items-center gap-3 rounded-2xl -mx-2 px-2 py-1.5 sm:py-2 text-left transition-colors";
  return (
    <Card className={`p-4 sm:p-6 gap-3 sm:gap-4 self-start transition-[background,box-shadow] duration-500 ${allDone ? "stat-lead" : ""}`}>
      <button type="button" onClick={() => setOpened({ open: !open })} aria-expanded={open}
        aria-label={`${people[owner]}'s routine, ${done} of ${daily.length} today. ${open ? "Show less" : "Show names and weekly goals"}`}
        className="press -m-2 p-2 rounded-2xl flex items-center justify-between gap-3 text-left focus-visible:outline-2 focus-visible:outline-focus">
        <span className="flex items-center gap-2 font-medium text-[15px]">
          <span aria-hidden className="size-3 swatch" style={{ background: ownerColor(owner) }} />{people[owner]}
        </span>
        <span className="flex items-center gap-2 text-sm text-muted tabular-nums">{done} of {daily.length} today
          <ChevronDown aria-hidden className={`size-4 transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
        </span>
      </button>

      {/* the two versions swap places, so they share one slot with no gap between them */}
      <div className="-mx-2">
        <Reveal open={!open}>
          <div className="@container px-2 py-0.5">
            {daily.length > 0 && (
              <div className="grid gap-2 @lg:flex @lg:flex-wrap @lg:gap-2.5" style={{ gridTemplateColumns: `repeat(${perRow(daily.length)}, minmax(0, 3rem))` }}>
                {daily.map((i) => <HabitCircle key={i.id} item={i} on={set.has(`${i.id}|${date}`)} onPress={() => toggle(i)} />)}
              </div>
            )}
            {daily.length === 0 && <p className="text-sm text-muted">Nothing to do every day yet</p>}
          </div>
        </Reveal>
        <Reveal open={open}>
          <div className="px-2 flex flex-col gap-3 sm:gap-4">
            <div className="h-2 rounded-full bg-default overflow-hidden" role="progressbar" aria-label={`${people[owner]}'s baseline today`}
              aria-valuenow={Math.round(score * 100)} aria-valuemin={0} aria-valuemax={100}>
              <div className={`h-full rounded-full bg-accent transition-[width] duration-500 ${sweep ? "bar-sweep" : ""}`} style={{ width: `${score * 100}%` }}
                onAnimationEnd={() => setSweep(false)} />
            </div>
            {date === isoDate() && <Streak daily={daily} set={set} />}

            <section className="flex flex-col gap-1">
              {daily.map((i) => {
                const on = set.has(`${i.id}|${date}`);
                return (
                  <button key={i.id} type="button" onClick={() => toggle(i)} aria-pressed={on} className={`${row} ${on ? "bg-accent-soft" : "hover:bg-default"}`}>
                    <span aria-hidden className="text-lg w-7 text-center">{i.emoji}</span>
                    <span className={`flex-1 text-[15px] ${on ? "text-muted" : ""}`}>{i.name}</span>
                    <Check done={on} />
                  </button>
                );
              })}
            </section>

            {weekly.length > 0 && (
              <section className="flex flex-col gap-1">
                <h3 className="text-xs font-medium text-muted mb-1 flex items-center justify-between">
                  Desirables · this week
                  <Link to="/routine" className="inline-flex items-center gap-0.5 font-normal hover:text-foreground">Month view<ChevronRight className="size-3.5" /></Link>
                </h3>
                {weekly.map((i) => {
                  const count = weekCount(i, set, date, checkinLast);
                  const hit = count >= i.target;
                  const today = i.auto ? false : set.has(`${i.id}|${date}`);
                  const inner = (<>
                    <span aria-hidden className="text-lg w-7 text-center">{i.emoji}</span>
                    <span className="flex-1 flex flex-col">
                      <span className="text-[15px]">{i.name}</span>
                      <span className="text-xs text-muted">
                        {i.auto ? (hit ? "Done this week" : "Ticks when you check in")
                          : `${count} of ${i.target} this week${today ? " · done today" : ""}`}
                      </span>
                    </span>
                    <span aria-hidden className="flex gap-1">
                      {Array.from({ length: i.target }, (_, n) => (
                        <span key={n} className={`size-2.5 swatch ${n < count ? "bg-accent" : "bg-default"}`} />
                      ))}
                    </span>
                  </>);
                  const cls = `${row} ${hit ? "bg-accent-soft" : "hover:bg-default"}`;
                  return i.auto === "checkin"
                    ? <Link key={i.id} to="/checkin" className={cls}>{inner}</Link>
                    : <button key={i.id} type="button" onClick={() => toggle(i)} aria-pressed={today} className={cls}
                        aria-label={`${i.name}: ${count} of ${i.target} this week. ${today ? "Untick" : "Tick"} for ${dateLabel(date)}`}>{inner}</button>;
                })}
              </section>
            )}
          </div>
        </Reveal>
      </div>
    </Card>
  );
}
