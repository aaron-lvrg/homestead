// The money half of Today: getting started, the headline numbers, the month's to-dos and bills coming up.
import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ChevronDown, ChevronRight } from "@gravity-ui/icons";
import { Button, Card } from "@heroui/react";
import { activeAccounts, netWorthNow, netWorthSeries } from "../../../shared/accounts.js";
import { nextDue } from "../../../shared/bills.js";
import { weeklyPots } from "../../../shared/budget.js";
import { addMonths, checkinDayName, dateLabel, daysBetween, isoDate, monthLabel } from "../../../shared/dates.js";
import { money, sum } from "../../../shared/format.js";
import { monthKey, periodRange } from "../../../shared/paydays.js";
import { paydayDone, paydayList } from "../../../shared/potplan.js";
import { streak, tickSet } from "../../../shared/routine.js";
import { FilterTabs } from "../../components/FilterTabs.jsx";
import { InfoTip } from "../../components/InfoTip.jsx";
import { Reveal } from "../../components/Reveal.jsx";
import { CaughtUp, Section } from "../../components/Section.jsx";
import { Stat } from "../../components/Stat.jsx";
import { Tick } from "../../components/Tick.jsx";
import { useData } from "../../data.jsx";
import { dueText } from "../bills/Bills.jsx";
import { LeftoverActions, useLeftovers } from "../budget/Payday.jsx";
import { PaydayModal } from "../budget/PaydayList.jsx";
import { useStartMonth } from "../budget/useStartMonth.js";
import { useBalanceCheck } from "../checkin/BalanceCheck.jsx";
import { billsToConfirm, checkedInThisWeek } from "../checkin/status.js";
import { TodosDue, useTodosDue } from "../todos/Todos.jsx";

function Task({ done, title, children }) {
  return (
    <li className="flex gap-3 py-3 border-b border-separator last:border-0">
      <Tick done={done} className="size-5 mt-px" />
      <div className="flex-1 min-w-0 flex flex-col gap-2">
        <p className={`text-sm ${done ? "text-muted" : "font-medium"}`}>{title}<span className="sr-only">{done ? " (done)" : " (to do)"}</span></p>
        {!done && children}
      </div>
    </li>
  );
}

const Go = ({ to, children }) => (
  <Link to={to} className="inline-flex items-center gap-1 text-sm text-muted hover:text-foreground transition-colors self-start whitespace-nowrap py-1 -my-1">
    {children}<ChevronRight className="size-3.5" />
  </Link>
);

// Setup steps tick off as each thing exists; the card goes away once all are done.
export function GettingStarted() {
  const { db } = useData();
  const setup = [
    { done: db.settings.some((x) => x.id === "people"), title: "Put in your names", to: "/settings", link: "Settings" },
    { done: db.bills.length > 0, title: "Add your bills and subscriptions", to: "/bills", link: "Bills" },
    { done: db.accounts.length > 0, title: "Add your bank accounts, savings and debts", to: "/accounts", link: "Net worth" },
    { done: db.pots.length > 0, title: "Create savings pots for what you're saving for", to: "/pots", link: "Savings pots" },
    { done: db.budget_months.length > 0, title: "Plan your first monthly budget", to: "/budget", link: "Monthly budget" },
  ];
  const left = setup.filter((t) => !t.done).length;
  if (!left) return null;
  return (
    <Section title="Getting started" meta={`${setup.length - left} of ${setup.length} done`} description="Do them in any order. They tick off by themselves as you go">
      <ol className="flex flex-col">
        {setup.map((t) => <Task key={t.to} done={t.done} title={t.title}><Go to={t.to}>{t.link}</Go></Task>)}
      </ol>
    </Section>
  );
}

// The top of Today: bills due in the next week, what's left in the weekly pots, net worth, and the routine streak
// for whoever is shown (`who`).
export function AtAGlance({ who }) {
  const { db, visible, people } = useData();
  const key = monthKey();
  const today = isoDate();
  const daily = db.routine_items.filter((i) => i.active && i.per === "day");
  const routine = who.map((o) => ({ o, streak: streak(daily, tickSet(db.routine_ticks, o)).days }));
  const best = routine.reduce((x, y) => (y.streak > x.streak ? y : x), routine[0]);
  const both = (fn) => (routine.length > 1 ? routine.map((r) => `${people[r.o]} ${fn(r)}`).join(" · ") : null);

  const weekly = weeklyPots(db, key, visible, people);
  const left = sum(weekly, "left");
  const dueSoon = visible(db.bills).filter((b) => b.active).map((b) => ({ ...b, due: nextDue(b, today) }))
    .filter((b) => daysBetween(today, b.due) <= 7).sort((a, b) => a.due.localeCompare(b.due));
  const pots = visible(db.pots).filter((p) => !p.locked);
  const accounts = activeAccounts(db, visible);
  const netWorth = netWorthNow(db, accounts, pots);
  const prevNet = netWorthSeries(visible(db.accounts), db.account_balances, pots, db.pot_entries).at(-2);

  return (
    <div className="stat-row grid grid-cols-2 lg:grid-cols-4 gap-6">
      <Link to="/bills" className="contents">
        <Stat label="Bills next 7 days" value={money(sum(dueSoon, "amount"))}
          hint={dueSoon.length ? `${dueSoon.length} bill${dueSoon.length === 1 ? "" : "s"} · ${dueSoon[0].name} ${dueText(dueSoon[0].due, today).toLowerCase()}` : "Nothing due"} />
      </Link>
      {weekly.length > 0 && (
        <Link to="/checkin" className="contents">
          <Stat label="Left to spend" value={money(left)} tone={left < 0 ? "bad" : undefined}
            hint={weekly.slice(0, 2).map((p) => `${p.name} ${money(p.left, 0)}`).join(" · ")} />
        </Link>
      )}
      <Link to="/accounts" className="contents">
        <Stat label="Net worth" value={money(netWorth, 0)} tone={prevNet ? (netWorth >= prevNet.value ? "good" : "bad") : undefined}
          hint={prevNet ? `${netWorth >= prevNet.value ? "+" : "−"}${money(Math.abs(netWorth - prevNet.value), 0)} vs ${dateLabel(prevNet.date)}` : accounts.length ? `${accounts.length} accounts` : "Add accounts to see this"} />
      </Link>
      {daily.length > 0 && (
        <Link to="/routine" className="contents">
          <Stat label="Routine streak" value={`${best?.streak ?? 0} day${best?.streak === 1 ? "" : "s"}`}
            hint={both((r) => r.streak) ?? (best?.streak ? "Days in a row with something ticked" : "Tick something today to start one")} />
        </Link>
      )}
    </div>
  );
}

// One to-do as a single line with a short summary; tapping it opens its buttons underneath, or a window if there's no children.
// done: a finished one that's still worth saying.
function OpenableTask({ title, summary, open, done = false, onToggle, children }) {
  return (
    <li className="border-b border-separator last:border-0">
      <button type="button" onClick={onToggle} {...(children ? { "aria-expanded": open } : { "aria-haspopup": "dialog" })}
        className="w-full flex items-center gap-3 py-3 text-left rounded-md hover:bg-default/40 focus-visible:outline-2 focus-visible:outline-focus">
        <Tick done={done} className="size-5 shrink-0" />
        <span className="flex-1 min-w-0">
          <span className={`block text-sm ${done ? "text-muted" : "font-medium"}`}>{title}</span>
          {summary && <span className="block text-xs text-muted mt-0.5">{summary}</span>}
        </span>
        <ChevronDown className={`size-4 text-muted shrink-0 transition-transform ${open ? "" : "-rotate-90"}`} aria-hidden />
      </button>
      {children && <Reveal open={open}><div className="flex flex-col gap-2 pl-8 pb-3">{children}</div></Reveal>}
    </li>
  );
}

// The month's jobs. Only what's still to do is listed (one line each, the first one open); finished ones are counted underneath.
// `tabs`: on wide screens, show the money jobs or your own to-dos, one at a time.
// Both stay in the layout, one on top of the other, so the card is as tall as the longer one and nothing moves when you switch.
export function MonthTodo({ tabs }) {
  const { db, visible, setting, people, owner, me } = useData();
  // moving money is each person's own job: whoever is picked at the top, else whoever this device belongs to. Not known = both of you
  const who = owner !== "all" ? owner : me || undefined;
  const startMonth = useStartMonth();
  const [openTitle, setOpenTitle] = useState(null); // null = the first one
  const [paying, setPaying] = useState(false);
  const { hash } = useLocation(), navigate = useNavigate();
  useEffect(() => { if (hash === "#payday") { setPaying(true); navigate("/", { replace: true }); } }, [hash]); // from the payday reminder
  const [tab, setTab] = useState("money");
  const mine = useTodosDue();
  const leftovers = useLeftovers();
  const key = monthKey();
  const prevKey = addMonths(key, -1);
  const today = isoDate();
  const balances = useBalanceCheck();
  const lines = visible(db.budget_lines);
  const hasMonth = db.budget_months.some((m) => m.id === key);
  const prevExists = db.budget_months.some((m) => m.id === prevKey);
  const prevMissing = lines.filter((l) => l.month === prevKey && l.grp !== "income" && !l.weekly && l.actual == null).length;
  const thisMissing = lines.filter((l) => l.month === key && l.grp !== "income" && !l.weekly && l.actual == null).length;
  const hasWeekly = lines.some((l) => l.month === key && l.weekly);
  const billsToCheck = billsToConfirm(db, visible).filter((i) => !i.payment).length;
  // payday: every transfer still to make, for one of you or both
  const lists = (who ? [who] : ["a", "b"]).map((o) => paydayList(db, setting, o, { key })), sharedLeft = sum(lists[0].joint, "left");
  // joint pots are filled from the joint account, so adding them to what each person moves would count that money twice
  const ownLeft = sum(lists, "left"), places = [...new Set(lists.flatMap((l) => l.rows.filter((r) => r.left > 0).map((r) => r.place)))];
  const payday = ownLeft > 0 ? `Move ${money(ownLeft)}${places.length === 1 ? ` into ${places[0]}` : " on payday"}` : `Move ${money(sharedLeft)} into joint pots`;
  const paydayWho = who ? null : lists.filter((l) => l.rows.length).map((l) => `${people[l.who]} ${l.left > 0 ? money(l.left) : "done"}`).concat(sharedLeft > 0 ? `Joint pots ${money(sharedLeft)}` : []).join(" · ");

  const sorted = paydayDone(db, setting, who, { key, today });

  // [show?, done?, title, body, one-line summary]
  const tasks = [
    ...leftovers.items.map((item) => [true, false, `${money(item.left)} left in ${item.name} from ${monthLabel(leftovers.prev, true)}`,
      <LeftoverActions key="l" item={item} prev={leftovers.prev} monthKeyNow={leftovers.key} />, "Choose where it goes"]),
    [true, hasMonth, `Plan ${monthLabel(key)}'s budget`,
      <Button key="b" size="sm" variant="secondary" className="self-start" onPress={() => startMonth(key)}>
        Start {monthLabel(key, true)} {prevExists ? `(copy ${monthLabel(prevKey, true)})` : ""}
      </Button>, prevExists ? `Starts as a copy of ${monthLabel(prevKey, true)}` : "Start from scratch"],
    [lists.some((l) => l.rows.length || l.joint.length), ownLeft + sharedLeft < 0.005, payday, null, paydayWho],
    [hasWeekly || billsToCheck > 0, checkedInThisWeek(setting) && !billsToCheck, `${checkinDayName()} check-in: go through this week's spending and bills`, <>
      {billsToCheck > 0 && <p className="text-sm text-muted">{billsToCheck} bill{billsToCheck === 1 ? "" : "s"} to tick off</p>}
      <Go to="/checkin">Open check-in</Go></>, billsToCheck > 0 ? `${billsToCheck} bill${billsToCheck === 1 ? "" : "s"} to tick off` : "Log this week's spends"],
    [balances.items.length > 0 && !balances.dismissed, !balances.pending, "Check every balance", <>
      <p className="text-sm text-muted">{balances.pending} of {balances.items.length} accounts and pots not checked this month</p>
      <Go to="/checkin">Open balance check</Go></>, `${balances.pending} not checked this month`],
    [prevExists, !prevMissing, `Fill in what you actually spent in ${monthLabel(prevKey)}`, <>
      <p className="text-sm text-muted">{prevMissing} line{prevMissing === 1 ? "" : "s"} still blank. Check your banking app for each one.</p>
      <Go to={`/budget?m=${prevKey}`}>Open {monthLabel(prevKey, true)}</Go></>, `${prevMissing} line${prevMissing === 1 ? "" : "s"} still blank`],
    [hasMonth && daysBetween(today, periodRange(key).end) <= 6 && thisMissing > 0, false, `Month end: fill in ${monthLabel(key)} actuals`,
      <Go key="m" to={`/budget?m=${key}`}>Open {monthLabel(key, true)}</Go>, `${thisMissing} line${thisMissing === 1 ? "" : "s"} to fill in`],
  ].filter(([show]) => show);
  const open = tasks.filter(([, done]) => !done);
  const done = tasks.length - open.length - (sorted ? 1 : 0);
  const first = open.find(([, , , body]) => body)?.[2];

  return (
    <section className="flex flex-col gap-4 h-full" aria-labelledby="today-todo">
      <div className="flex items-baseline justify-between">
        <h2 id="today-todo" className="text-lg font-medium">To do <InfoTip label="About To do">This month's money jobs (a few minutes a month keeps every number honest), then your own to-dos that are due soon</InfoTip></h2>
        <span className="text-sm text-muted">{monthLabel(key)}</span>
      </div>
      <Card className="flex-1 p-4 sm:p-6 gap-4">
      {tabs && <div className="hidden xl:flex"><FilterTabs label="Which to-dos" value={tab} onChange={setTab} options={[
        ["money", "This month's money", open.length],
        ["mine", <>Your to-dos{mine.overdue > 0 && <span className="ml-1.5 text-danger">{mine.overdue} overdue</span>}</>, mine.overdue ? null : mine.due.length],
      ]} /></div>}
      <div className={`flex-1 flex flex-col gap-4 ${tabs ? "xl:grid xl:*:[grid-area:1/1]" : ""}`}>
      <div className={`flex flex-col gap-4 min-w-0 ${tabs && tab !== "money" ? "xl:invisible xl:opacity-0" : ""}`}>
      <h3 className={`text-sm text-muted -mb-2 ${tabs ? "xl:hidden" : ""}`}>This month's money</h3>
      {open.length === 0 && !sorted ? <CaughtUp title="All caught up">Nothing to move or check right now. New jobs show up here when they're due.</CaughtUp> : (
        <ul className="flex flex-col">
          {open.map(([, , title, body, summary]) => {
            const isOpen = !!body && (openTitle ?? first) === title;
            return (
              <OpenableTask key={title} title={title} summary={summary} open={isOpen}
                onToggle={() => (body ? setOpenTitle(isOpen ? "" : title) : setPaying(true))}>{body}</OpenableTask>
            );
          })}
          {sorted && <OpenableTask done title={sorted.waiting ? "Your side of payday is sorted" : "Payday is all sorted 🎉"}
            summary={sorted.waiting && `${people[sorted.waiting]} still has some to move`} onToggle={() => setPaying(true)} />}
        </ul>
      )}
      {open.length === 0 && sorted && <CaughtUp title="All caught up">Nothing to move or check right now. New jobs show up here when they're due.</CaughtUp>}
      {done > 0 && open.length > 0 && <p className="text-xs text-muted">{done} more already done this month</p>}
      </div>
      <TodosDue tabs={tabs} className={tabs ? `xl:border-0 xl:pt-0 xl:mt-0 ${tab !== "mine" ? "xl:invisible xl:opacity-0" : ""}` : ""} />
      </div>
      </Card>
      {paying && <PaydayModal title={ownLeft + sharedLeft < 0.005 ? "All moved" : payday} monthKey={key} lists={lists} onClose={() => setPaying(false)} />}
    </section>
  );
}
