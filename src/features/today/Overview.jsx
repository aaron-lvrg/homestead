// The money half of Today: getting started, the headline numbers, the month's to-dos and bills coming up.
import { useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, ChevronRight } from "@gravity-ui/icons";
import { Button, Card } from "@heroui/react";
import { activeAccounts, netWorthNow, netWorthSeries } from "../../../shared/accounts.js";
import { nextDue } from "../../../shared/bills.js";
import { weeklyPots } from "../../../shared/budget.js";
import { addMonths, checkinDayName, dateLabel, daysBetween, isoDate, monthLabel } from "../../../shared/dates.js";
import { money, sum } from "../../../shared/format.js";
import { monthKey, periodRange } from "../../../shared/paydays.js";
import { pendingTopups, startsLater, topupFor } from "../../../shared/pots.js";
import { streak, tickSet } from "../../../shared/routine.js";
import { jointPlan } from "../../../shared/split.js";
import { FilterTabs } from "../../components/FilterTabs.jsx";
import { InfoTip } from "../../components/InfoTip.jsx";
import { Reveal } from "../../components/Reveal.jsx";
import { CaughtUp, Section } from "../../components/Section.jsx";
import { Stat } from "../../components/Stat.jsx";
import { Tick } from "../../components/Tick.jsx";
import { useData } from "../../data.jsx";
import { dueText } from "../bills/Bills.jsx";
import { JointTransfers } from "../budget/JointTransfers.jsx";
import { LeftoverActions, useLeftovers } from "../budget/Payday.jsx";
import { useStartMonth } from "../budget/useStartMonth.js";
import { useBalanceCheck } from "../checkin/BalanceCheck.jsx";
import { billsToConfirm, checkedInThisWeek } from "../checkin/status.js";
import { TopupList } from "../pots/TopupList.jsx";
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

// One to-do as a single line with a short summary; tapping it opens its buttons underneath.
function OpenableTask({ title, summary, open, onToggle, children }) {
  return (
    <li className="border-b border-separator last:border-0">
      <button type="button" onClick={onToggle} aria-expanded={open}
        className="w-full flex items-center gap-3 py-3 text-left rounded-md hover:bg-default/40 focus-visible:outline-2 focus-visible:outline-focus">
        <Tick done={false} className="size-5 shrink-0" />
        <span className="flex-1 min-w-0">
          <span className="block text-sm font-medium">{title}</span>
          {summary && <span className="block text-xs text-muted mt-0.5">{summary}</span>}
        </span>
        <ChevronDown className={`size-4 text-muted shrink-0 transition-transform ${open ? "" : "-rotate-90"}`} aria-hidden />
      </button>
      <Reveal open={open}><div className="flex flex-col gap-2 pl-8 pb-3">{children}</div></Reveal>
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
  const [tab, setTab] = useState("money");
  const mine = useTodosDue();
  const leftovers = useLeftovers();
  const key = monthKey();
  const prevKey = addMonths(key, -1);
  const today = isoDate();
  const balances = useBalanceCheck();
  const lines = visible(db.budget_lines);
  const hasMonth = db.budget_months.some((m) => m.id === key);
  const pending = pendingTopups(db.pot_entries, db.pots, { who });
  const prevExists = db.budget_months.some((m) => m.id === prevKey);
  const prevMissing = lines.filter((l) => l.month === prevKey && l.grp !== "income" && !l.weekly && l.actual == null).length;
  const thisMissing = lines.filter((l) => l.month === key && l.grp !== "income" && !l.weekly && l.actual == null).length;
  const hasWeekly = lines.some((l) => l.month === key && l.weekly);
  const billsToCheck = billsToConfirm(db, visible).filter((i) => !i.payment).length;
  const joint = jointPlan(db, setting, key);

  const jointWho = ["a", "b"].filter((o) => joint.groups.some((g) => g[o] > 0))
    .map((o) => `${people[o]} ${joint.groups.every((g) => !g[o] || g.moved[o]) ? "done" : "to do"}`).join(" · ");

  const places = joint.groups.filter((g) => !who || g[who] > 0), toMove = who ? sum(places, who) : joint.costs;
  const jointDone = who ? places.every((g) => g.moved[who]) : joint.allMoved;

  // One person, one place: what it's made of fits under the title, so it's there without opening anything
  const parts = who && places.length === 1 ? places[0].parts.filter((p) => p[who] > 0) : [];
  const made = parts.length > 0 && parts.map((p) => (
    <span key={p.id} className="block mt-1 relative pl-3.5 before:absolute before:left-0 before:content-['•']"><span className="tabular-nums text-foreground">{money(p[who])}</span> for {p.name}</span>
  ));

  // [show?, done?, title, body, one-line summary]
  const tasks = [
    ...leftovers.items.map((item) => [true, false, `${money(item.left)} left in ${item.name} from ${monthLabel(leftovers.prev, true)}`,
      <LeftoverActions key="l" item={item} prev={leftovers.prev} monthKeyNow={leftovers.key} />, "Choose where it goes"]),
    [true, hasMonth, `Plan ${monthLabel(key)}'s budget`,
      <Button key="b" size="sm" variant="secondary" className="self-start" onPress={() => startMonth(key)}>
        Start {monthLabel(key, true)} {prevExists ? `(copy ${monthLabel(prevKey, true)})` : ""}
      </Button>, prevExists ? `Starts as a copy of ${monthLabel(prevKey, true)}` : "Start from scratch"],
    [hasMonth && toMove > 0, jointDone, places.length > 1 ? `Move money for shared costs (${money(toMove)})` : `Move ${money(toMove)} into ${places[0]?.name}`,
      <JointTransfers key="j" monthKey={key} plan={joint} who={who} />, made || (who ? "Your part" : jointWho)],
    [hasWeekly || billsToCheck > 0, checkedInThisWeek(setting) && !billsToCheck, `${checkinDayName()} check-in: go through this week's spending and bills`, <>
      {billsToCheck > 0 && <p className="text-sm text-muted">{billsToCheck} bill{billsToCheck === 1 ? "" : "s"} to tick off</p>}
      <Go to="/checkin">Open check-in</Go></>, billsToCheck > 0 ? `${billsToCheck} bill${billsToCheck === 1 ? "" : "s"} to tick off` : "Log this week's spends"],
    [db.pots.some((p) => topupFor(p, who) > 0 && !startsLater(p)), !pending.length, "Move money into your pots", <TopupList key="t" pots={pending} who={who} />,
      `${pending.length} pot${pending.length === 1 ? "" : "s"} · ${money(sum(pending, "left"), 0)}`],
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
  const done = tasks.length - open.length;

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
      {open.length === 0 ? <CaughtUp title="All caught up">Nothing to move or check right now. New jobs show up here when they're due.</CaughtUp> : (
        <ul className="flex flex-col">
          {open.map(([, , title, body, summary], i) => {
            const isOpen = openTitle === null ? i === 0 : openTitle === title;
            return (
              <OpenableTask key={title} title={title} summary={summary} open={isOpen}
                onToggle={() => setOpenTitle(isOpen ? "" : title)}>{body}</OpenableTask>
            );
          })}
        </ul>
      )}
      {done > 0 && open.length > 0 && <p className="text-xs text-muted">{done} more already done this month</p>}
      </div>
      <TodosDue tabs={tabs} className={tabs ? `xl:border-0 xl:pt-0 xl:mt-0 ${tab !== "mine" ? "xl:invisible xl:opacity-0" : ""}` : ""} />
      </div>
      </Card>
    </section>
  );
}
