import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Button, Card, Modal } from "@heroui/react";
import { ChevronDown, ChevronLeft, ChevronRight, Sliders } from "@gravity-ui/icons";
import { useData } from "../data.jsx";
import { DonutChart, Reveal, Rolling, useRemembered, useJustDone } from "../ui.jsx";
import { region, addDays, dateLabel, monthKey, monthLabel, dayScore, isoDate, streak, tickSet, weekCount } from "../calc.js";
import { PaydayCountdown } from "./Payday.jsx";
import { useMonthDonut } from "./Budget.jsx";
import { CHECKIN_KEY } from "./Checkin.jsx";
import { AtAGlance, GettingStarted, MonthTodo } from "./Overview.jsx";
import { SystemNotices } from "../system.jsx";
import { ActivityCard } from "./Activity.jsx";

const greeting = () => { const h = new Date().getHours(); return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"; };

// Ticking routine items for one person on one day. `busy` stops a double tap creating two ticks.
export function useRoutine(owner, date) {
  const { db, create, drop, setting } = useData();
  const [busy, setBusy] = useState({});
  const items = db.routine_items.filter((i) => i.active).sort((a, b) => a.sort - b.sort);
  const set = tickSet(db.routine_ticks, owner);
  const toggle = async (item) => {
    if (busy[item.id]) return;
    setBusy((b) => ({ ...b, [item.id]: true }));
    const tick = db.routine_ticks.find((t) => t.item_id === item.id && t.owner === owner && t.date === date);
    try { if (tick) await drop("routine_ticks", tick.id); else await create("routine_ticks", { item_id: item.id, owner, date }); }
    finally { setBusy((b) => ({ ...b, [item.id]: false })); }
  };
  return {
    daily: items.filter((i) => i.per === "day"), weekly: items.filter((i) => i.per === "week"),
    set, toggle, checkinLast: setting(CHECKIN_KEY, "") || "",
  };
}

export function Check({ done }) {
  const just = useJustDone(done);
  return (
    <span aria-hidden className={`size-7 shrink-0 swatch grid place-items-center transition-colors duration-200 ${done ? `bg-accent text-accent-foreground ${just ? "tick-pop" : ""}` : "border-2 border-border"}`}>
      {done && <svg viewBox="0 0 16 16" className="size-4"><path pathLength="1" className={just ? "tick-draw" : undefined} d="M3.5 8.5l3 3 6-6.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>}
    </span>
  );
}

// Kind words for keeping it going. Only shown from two days in a row.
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

// One daily habit as a circle: tap it and it fills with the accent. The name is in the label, and on hover.
function HabitCircle({ item, on, onPress }) {
  const just = useJustDone(on);
  return (
    <button type="button" onClick={onPress} aria-pressed={on} aria-label={item.name} title={item.name}
      className={`press size-12 shrink-0 rounded-full border-2 grid place-items-center text-xl transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${
        on ? `border-accent bg-[color-mix(in_oklab,var(--accent)_32%,transparent)] ${just ? "tick-pop" : ""}` : "border-border hover:bg-default"}`}>
      <span aria-hidden>{item.emoji || <span className="text-[15px] font-medium">{item.name.trim().charAt(0).toUpperCase()}</span>}</span>
    </button>
  );
}

// One person's routine. Small by default: a circle per daily habit. Opened, it adds the names, the streak and the weekly goals.
// Which way it's left is remembered on each device. The Routine page has the month.
function RoutineCard({ owner, date }) {
  const { people, ownerColor } = useData();
  const { daily, weekly, set, toggle, checkinLast } = useRoutine(owner, date);
  const [{ open }, setOpened] = useRemembered(`routine-open-${owner}`, { open: false });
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
          <div className="px-2 py-0.5 flex flex-wrap gap-2.5">
            {daily.map((i) => <HabitCircle key={i.id} item={i} on={set.has(`${i.id}|${date}`)} onPress={() => toggle(i)} />)}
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

// Where this month's money goes, as planned: the same donut as the budget's Trends tab.
function MonthDonut() {
  const key = monthKey();
  const { planned, bd, data } = useMonthDonut(key);
  if (!planned) return null;
  return (
    <Link to="/budget?view=trends" className="block">
      <Card className="p-4 sm:p-6 gap-3 hover:bg-default/40 transition-colors">
        <p className="text-sm text-muted">{monthLabel(key)}, as planned</p>
        <DonutChart data={data} title={bd.income > 0 ? "Income" : "Planned"} size={180} />
      </Card>
    </Link>
  );
}

// What Today shows, chosen per device (each of you can have your own phone set up differently).
const PARTS = [["glance", "At a glance"], ["routine", "Routine"], ["activity", "Activity"], ["donut", "Month as planned"], ["todo", "To do"]];
function Customise({ shown, setShown, onClose }) {
  const row = "flex items-center justify-between gap-3 py-3 border-b border-separator last:border-0 text-[15px] cursor-pointer";
  return (
    <Modal>
      <Modal.Backdrop isOpen onOpenChange={(o) => !o && onClose()}>
        <Modal.Container>
          <Modal.Dialog className="sm:max-w-sm max-h-[90dvh]">
            <Modal.CloseTrigger />
            <Modal.Header><Modal.Heading>Show on Today</Modal.Heading></Modal.Header>
            <Modal.Body className="flex flex-col pb-2 overflow-y-auto">
              <p className="text-sm text-muted pb-2">Only on this device, so each of you can set up your own</p>
              {PARTS.map(([k, label]) => (
                <label key={k} className={row}>
                  {label}
                  <input type="checkbox" role="switch" className="toggle" checked={shown[k]} onChange={(e) => setShown({ ...shown, [k]: e.target.checked })} />
                </label>
              ))}
            </Modal.Body>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  );
}

export default function Today() {
  const [saved, setShown] = useRemembered("today-parts", {});
  const shown = { ...Object.fromEntries(PARTS.map(([k]) => [k, true])), ...saved }; // a part added later starts shown
  const [customising, setCustomising] = useState(false);
  const { owner, people } = useData();
  const today = isoDate();
  const [date, setDate] = useState(today);
  // "Everyone": both of you, with this phone's owner first (set in Settings → Notifications on this phone)
  const me = (() => { try { return localStorage.getItem("this-phone"); } catch { return null; } })();
  const who = owner !== "all" ? [owner] : me === "b" ? ["b", "a"] : ["a", "b"];
  // say hello by name when we know whose screen this is: the person picked at the top, else this phone's owner
  const name = people[owner !== "all" ? owner : me];
  const isToday = date === today;
  return (
    <>
      <div className="flex flex-col items-center text-center sm:flex-row sm:flex-wrap sm:items-end sm:justify-between sm:text-left gap-4 mb-8 lg:mb-10">
        <div>
          <p className="text-muted text-[15px]">{new Date(date + "T12:00:00").toLocaleDateString(region().locale, { weekday: "long", day: "numeric", month: "long" })}</p>
          <h1 className="text-[32px] leading-[1.15]">{isToday ? greeting() : "Catching up"}{name ? `, ${name}` : ""}</h1>
        </div>
        <div className="flex items-center gap-1">
          <Button isIconOnly variant="ghost" aria-label="Previous day" isDisabled={date <= addDays(today, -6)} onPress={() => setDate(addDays(date, -1))}>
            <ChevronLeft className="size-4" />
          </Button>
          <Button variant="ghost" size="sm" isDisabled={isToday} onPress={() => setDate(today)}>{isToday ? "Today" : dateLabel(date)}</Button>
          <Button isIconOnly variant="ghost" aria-label="Next day" isDisabled={isToday} onPress={() => setDate(addDays(date, 1))}>
            <ChevronRight className="size-4" />
          </Button>
          <Button isIconOnly variant="ghost" aria-label="Choose what shows on Today" onPress={() => setCustomising(true)}>
            <Sliders className="size-4" />
          </Button>
        </div>
      </div>
      {/* At a glance (life and money numbers), then both routines, then the month's money to-dos. */}
      <div className="flex flex-col gap-6 lg:gap-10">
        <SystemNotices />
        <GettingStarted />
        {customising && <Customise shown={shown} setShown={setShown} onClose={() => setCustomising(false)} />}
        {shown.glance && <section className="flex flex-col gap-4" aria-labelledby="today-glance">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4">
            <h2 id="today-glance" className="text-lg font-medium">At a glance</h2>
            <div className="[&>p]:mt-0"><PaydayCountdown /></div>
          </div>
          <AtAGlance who={who} />
        </section>}
        {/* Wide screens: routine and activity on the left, accounts and the month's money on the right.
            Phones: one column, in the order below (the two columns are `contents` there, so `order` sorts them). */}
        <div className={`flex flex-col gap-6 lg:gap-10 xl:items-start ${(shown.routine || shown.activity) && (shown.donut || shown.todo) ? "xl:grid xl:gap-x-8 xl:grid-cols-[minmax(0,1fr)_376px]" : ""}`}>
          <div className="contents xl:flex xl:flex-col xl:gap-10 min-w-0">
            {shown.routine && <section className="order-2 @container flex flex-col gap-4 min-w-0" aria-labelledby="today-routine">
              <div className="flex items-baseline justify-between">
                <h2 id="today-routine" className="text-lg font-medium">Routine</h2>
                <Link to="/routine" className="text-sm text-muted hover:text-foreground">Full routine</Link>
              </div>
              {/* two cards side by side only when the column is wide enough for both */}
              <div className={`grid gap-6 ${who.length > 1 ? "@2xl:grid-cols-2" : ""}`}>
                {who.map((o) => <RoutineCard key={o} owner={o} date={date} />)}
              </div>
            </section>}
            {shown.activity && <div className="order-3"><ActivityCard /></div>}
          </div>
          <section className="contents xl:flex xl:flex-col xl:gap-10 min-w-0" aria-label="Money">
            {shown.donut && <div className="order-4"><MonthDonut /></div>}
            {shown.todo && <div className="order-3"><MonthTodo /></div>}
          </section>
        </div>
      </div>
    </>
  );
}
