import { useRef, useState } from "react";
import { Area, AreaChart, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Link, useSearchParams } from "react-router-dom";
import { JointPayments, MoneyFlow } from "./WhoPays.jsx";
import { BillForm } from "./Bills.jsx";
import { checkedInThisWeek } from "./Checkin.jsx";
import { Button, Dropdown, Label, Tabs, toast } from "@heroui/react";
import { Calculator, Calendar, ChevronLeft, CircleCheck, ChevronRight, Ellipsis, Grip, Pencil, Plus, Receipt, TrashBin } from "@gravity-ui/icons";
import { useData } from "../data.jsx";
import { region, addDays, jointCashFlow, paydayFor, currencySymbol, addMonths, isCalendarMonths, periodRange, periodLabel, dateLabel, dueDatesInMonth, money, jointSplit, monthKey, monthLabel, sum, shortDay } from "../calc.js";
import { Amount, BarList, DonutChart, TrendChart, GlowDot, useResolvedColors, CommitInput, TrackBars, Dot, Empty, Field, FilterTabs, FormModal, OwnerChip, PersonTabs, PageHeader, Pick, Section, SelectField, Stat, Tick, confirmDelete, useOwnerOptions, usePick, Reveal } from "../ui.jsx";

export const GROUPS = [
  { id: "income", label: "Income" },
  { id: "needs", label: "Needs", help: "Must-pays: bills, food, travel" },
  { id: "wants", label: "Wants", help: "Nice-to-haves" },
  { id: "savings", label: "Savings" },
];
import { DEFAULT_PAID_FROM, OUT, NO_SHARE, fundedPlaces, jointPlan, shareWeight, billGroup, lineActual, lineSpent, monthBills, monthBreakdown, monthTotals, paidAmount, paymentFor, potGroup } from "../money.js";
export function useShare() {
  const { db, setting, owner } = useData();
  return shareWeight(db, setting, owner);
}
// moved to ../money.js (plain JS, so the server's API can use them too); re-exported for the pages that import them from here
export { DEFAULT_PAID_FROM, fundedPlaces, jointPlan, billGroup, lineActual, lineSpent, monthBills, monthBreakdown, monthTotals, paidAmount, paymentFor, potGroup };

// Bills come straight from the Bills page: whatever is actually due in this month (a yearly bill only
// lands in its month). They're fixed costs, so they count as both planned and actual.
// A payment ticked in the weekly check-in can change what a bill actually cost (or that it didn't come out).
// Planned/actual totals for a month's spending and saving, bills included.
// When viewing one person, a joint line counts at that person's share of it (e.g. £250 of a £500 Food pot),
// using the split chosen for the place it's paid from. In the "Everyone" view everything counts in full.
// The Trends tab's breakdowns for the month on screen: where the money goes, the biggest costs,
// the split against your aims, and the savings rate month by month. All planned figures.
const GROUP_COLORS = { needs: "#5b8def", wants: "#ec6a9c", savings: "#3fb68b" };
// The month's plan split into needs, wants, savings and anything unplanned. Also drawn on Today.
export function useMonthDonut(key) {
  const { db, visible, setting } = useData();
  const share = useShare();
  const bd = monthBreakdown(db, visible, key, share);
  const split = setting("split", { needs: 50, wants: 30, savings: 20 });
  const planned = bd.groups.needs + bd.groups.wants + bd.groups.savings;
  const spare = bd.income - planned;
  const data = [
    ...OUT.map((g) => ({ label: GROUPS.find((x) => x.id === g).label, value: bd.groups[g], color: GROUP_COLORS[g],
      note: bd.income > 0 && split[g] != null ? `aim ${split[g]}%` : undefined,
      warn: bd.income > 0 && g !== "savings" && bd.groups[g] / bd.income > (split[g] || 0) / 100 + 0.005 })),
    ...(spare > 0.5 ? [{ label: "Unplanned", value: spare, color: "#8b8698" }] : []),
  ].filter((d) => d.value > 0);
  return { bd, planned, data };
}

function Breakdowns({ monthKey: key }) {
  const { db, visible } = useData();
  const share = useShare();
  const { bd, planned, data: donut } = useMonthDonut(key);
  if (!planned) return null;
  const rate = db.budget_months.map((m) => m.id).sort().slice(-12).map((id) => {
    const b = monthBreakdown(db, visible, id, share);
    return { date: id, value: b.income > 0 ? (b.groups.savings / b.income) * 100 : null };
  }).filter((r) => r.value != null);
  const label = GROUPS.reduce((m, g) => ({ ...m, [g.id]: g.label }), {});
  return (
    // left: where it goes, then the savings rate. Right: every cost, as tall as the left column
    <div className="grid gap-6 lg:grid-cols-2 items-stretch">
      <div className="flex flex-col gap-6 min-w-0 [&>*:last-child]:flex-1">
        <Section title="Where the money goes" meta={`${monthLabel(key)}, as planned`} description="The split of this month's plan. The aims come from your budget split in Settings">
          <DonutChart data={donut} title={bd.income > 0 ? "Income" : "Planned"} />
        </Section>
        {rate.length > 1 && (
          <Section title="Savings rate" description="Share of income going to savings each month">
            <TrendChart data={rate} height={180} headline={`${monthLabel(rate.at(-1).date, true)} savings rate`}
              xFormat={(m) => monthLabel(m, true)} format={(v) => `${Math.round(v)}%`} changeFormat={(v) => `${Math.round(v)} pts`}
              series={[{ key: "value", label: "Saved", color: GROUP_COLORS.savings }]} />
          </Section>
        )}
      </div>
      <Section title="Biggest costs" meta={`${bd.items.length} items`} description="Every line and bill this month, largest first. The bar shows its size next to the biggest" className="min-w-0">
        <BarList paged items={bd.items.map((i) => ({ label: i.name, value: i.amount, color: GROUP_COLORS[i.grp], note: i.bill ? `${label[i.grp]} bill` : label[i.grp] }))} />
      </Section>
    </div>
  );
}

// What the joint account must cover this month, and each person's share of it.
// Uses all rows (ignores the sidebar filter) because the split is about both of you.
// Shared money, grouped by where it's paid from (the joint account, a joint Food pot, ...),
// with what each of you moves into each one. Uses all rows, ignoring the sidebar filter.
const SPLIT_MODES = [["equal", "50/50"], ["income", "By income"]];

// What a split is worked out on: the bills and costs coming out of that account, or what goes in if nothing comes out.
const splitBase = (g) => (g.costs > 0 ? g.costs : g.total);

// Side-by-side: what you each put in now, and what 50/50 or an income split of the costs would be.
function SplitPreview({ g, plan }) {
  const { people } = useData();
  const base = splitBase(g);
  const options = [["Now", { a: g.a, b: g.b }], ["50/50", jointSplit(base, plan.incomeA, plan.incomeB, "equal")]];
  if (plan.incomeA + plan.incomeB > 0) options.push(["By income", jointSplit(base, plan.incomeA, plan.incomeB, "income")]);
  return (
    <div className="mt-2 rounded-md bg-default px-3 py-2 text-xs">
      <p className="text-muted mb-1.5">
        Splitting <span className="text-foreground tabular-nums">{money(g.costs > 0 ? g.costs : g.total)}</span>
      </p>
      <table className="w-full tabular-nums">
        <thead>
          <tr className="text-muted"><th className="text-left font-normal" /><th className="text-right font-normal">{people.a}</th><th className="text-right font-normal">{people.b}</th></tr>
        </thead>
        <tbody>
          {options.map(([label, t]) => (
            <tr key={label} className={label === "Now" ? "font-medium" : ""}>
              <th scope="row" className="text-left font-normal text-muted py-0.5">{label}</th>
              <td className="text-right">{money(t.a)}{label !== "Now" && <Delta v={t.a - g.a} />}</td>
              <td className="text-right">{money(t.b)}{label !== "Now" && <Delta v={t.b - g.b} />}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
const Delta = ({ v }) => (Math.abs(v) < 0.005 ? null
  : <span className={`ml-1.5 ${v > 0 ? "text-warning" : "text-success"}`}>{v > 0 ? "+" : "−"}{money(Math.abs(v))}</span>);

// Which split the current contributions match ("equal", "income", or null for your own split).
function currentSplit(g, plan) {
  if (!g.funded) return g.mode;
  const near = (t) => Math.abs(g.a - t.a) < 0.01 && Math.abs(g.b - t.b) < 0.01;
  if (near(jointSplit(splitBase(g), plan.incomeA, plan.incomeB, "equal"))) return "equal";
  if (plan.incomeA + plan.incomeB > 0 && near(jointSplit(splitBase(g), plan.incomeA, plan.incomeB, "income"))) return "income";
  return null;
}

export function JointTransfers({ monthKey: key, plan, editable = false }) {
  const { db, people, ownerColor, setSetting, update, create } = useData();
  // For a pot you each pay into, picking a split rewrites your two contribution lines to it, same total.
  const applySplit = async (g, mode) => {
    const target = jointSplit(splitBase(g), plan.incomeA, plan.incomeB, mode);
    for (const k of ["a", "b"]) {
      const mine = db.budget_lines.filter((l) => l.month === key && l.owner === k && OUT.includes(l.grp) && l.paid_from?.trim() === g.name);
      const have = sum(mine, "planned");
      if (!mine.length) {
        if (target[k] > 0) await create("budget_lines", { month: key, grp: "needs", owner: k, name: g.name, planned: target[k], paid_from: g.name });
        continue;
      }
      // spread over that person's lines in proportion (usually just one); the last line takes the rounding
      let left = target[k];
      for (const [i, l] of mine.entries()) {
        const amount = i === mine.length - 1 ? left
          : Math.round((have > 0 ? (l.planned / have) * target[k] : target[k] / mine.length) * 100) / 100;
        left = Math.round((left - amount) * 100) / 100;
        if (Math.abs(amount - l.planned) > 0.004) await update("budget_lines", l.id, { planned: amount });
      }
    }
  };
  const setMode = (g, mode) => setSetting("joint-split", {
    ...(typeof plan.splitSetting === "string" ? Object.fromEntries(plan.groups.map((x) => [x.name, plan.splitSetting])) : plan.splitSetting),
    [g.name]: mode,
  });
  const toggle = (g, k) => setSetting(`joint-${key}`, { ...plan.movedAll, [g.name]: { ...g.moved, [k]: !g.moved[k] } });
  return (
    <div className="flex flex-col gap-6">
      {plan.groups.map((g) => (
        <div key={g.name}>
          {(plan.groups.length > 1 || editable) && (
            <div className="text-xs text-muted flex flex-wrap items-center justify-between gap-2 pb-1">
              <span className="text-sm text-foreground font-medium">{g.name} <span className="tabular-nums text-muted font-normal">{money(g.total)}</span></span>
              {editable && (
                <span className="flex flex-wrap items-center gap-2">
                  {g.funded && !currentSplit(g, plan) && <span>Your own split</span>}
                  <FilterTabs label={`How to split ${g.name}`} value={currentSplit(g, plan)} onChange={(id) => (g.funded ? applySplit(g, id) : setMode(g, id))}
                    options={SPLIT_MODES.map(([id, label]) => [id, label, null, undefined,
                      g.funded ? `Set your contributions to ${id === "equal" ? "half each" : "match your incomes"} of what comes out` : undefined])} />
                </span>
              )}
            </div>
          )}
          <ul className="flex flex-col">
            {["a", "b"].filter((k) => g[k] > 0).map((k) => (
              <li key={k} className="flex items-center justify-between gap-3 py-2 border-b border-separator last:border-0">
                <span className="flex items-center gap-2 text-sm min-w-0">
                  <Dot color={ownerColor(k)} />
                  <span className="truncate">{people[k]} <span className="font-medium tabular-nums">{money(g[k])}</span></span>
                </span>
                <button role="checkbox" aria-checked={!!g.moved[k]} aria-label={`${people[k]} has moved the money into ${g.name}`}
                  onClick={() => toggle(g, k)}
                  className="flex items-center gap-2 text-sm text-muted hover:text-foreground rounded-md px-2 py-1 -mr-2 hover:bg-default transition-colors focus-visible:outline-2 focus-visible:outline-focus">
                  <Tick done={!!g.moved[k]} />{g.moved[k] ? "Moved" : "Not yet"}
                </button>
              </li>
            ))}
          </ul>
          {editable && g.funded && (
            <details className="mt-1 text-xs">
              <summary className="text-muted cursor-pointer hover:text-foreground w-fit">Compare 50/50 and by income</summary>
              <SplitPreview g={g} plan={plan} />
            </details>
          )}
          {g.spare != null && (
            <p className="text-xs text-muted pt-2 flex flex-wrap justify-between gap-2">
              <span>Bills <span className="tabular-nums text-foreground">{money(g.costs)}</span></span>
              <span className={`tabular-nums font-medium ${g.spare < 0 ? "text-danger" : "text-success"}`}>
                {g.spare < 0 ? `${money(-g.spare)} short` : `${money(g.spare)} spare`}
              </span>
            </p>
          )}
        </div>
      ))}
    </div>
  );
}

// The joint account: every joint bill plus anything tagged Joint, split 50/50 or by income.
// Joint account through the month: what's in it day by day as each of you gets paid and transfers in,
// and bills and shared costs go out. Shows the lowest point so a bill before the second payday doesn't surprise you.
// Costs without a date (budget lines) are counted on day one; weekly lines from the account go out once a week.
function JointCashFlow({ monthKey: key }) {
  const { db, setting, setSetting, people } = useData();
  const [showAll, setShowAll] = useState(false);
  const [hover, setHover] = useState(null);
  const [lineC, lowC, okC, surface, sep] = useResolvedColors(["var(--color-accent)", "var(--color-danger)", "var(--color-success)", "var(--color-surface)", "var(--color-border)"]);
  const plan = jointPlan(db, setting, key);
  const g = plan.groups.find((x) => x.name === DEFAULT_PAID_FROM);
  if (!g || !g.total) return null;
  const { start, end } = periodRange(key);
  // each person's payday inside this budget month (falls back to the first day)
  const rules = setting("payday", {});
  const payOf = (p) => {
    const rule = rules.type || rules.day ? (p === "a" ? { type: "day", ...rules } : null) : rules[p];
    if (!rule || rule.type === "none") return start;
    for (const m of [addMonths(key, -1), key, addMonths(key, 1)]) { const d = paydayFor(rule, m); if (d >= start && d <= end) return d; }
    return start;
  };
  const buffer = Number(setting("joint-buffer", 0)) || 0;
  const inJoint = (l) => (l.paid_from?.trim() || DEFAULT_PAID_FROM) === DEFAULT_PAID_FROM;
  const lines = db.budget_lines.filter((l) => l.month === key && l.owner === "joint" && OUT.includes(l.grp) && inJoint(l));
  const moves = [
    ...["a", "b"].filter((p) => g[p] > 0).map((p) => ({ date: payOf(p), amount: g[p], label: `${people[p]} pays in` })),
    ...monthBills(db, (rows) => rows.filter((b) => b.owner === "joint"), key).items
      .map(({ bill, date }) => ({ date, amount: -Number(bill.amount), label: bill.name || "Bill" })),
    ...lines.flatMap((l) => (l.weekly
      ? [0, 7, 14, 21].map((n, i) => ({ date: addDays(start, n), amount: -Number(l.planned) / 4, label: `${l.name || "Weekly"} (week ${i + 1})` }))
      : [{ date: start, amount: -Number(l.planned), label: l.name || "Shared cost" }])),
  ];
  const { points, low, moves: sorted, closing } = jointCashFlow({ start, end, opening: buffer, moves });
  const dipped = low.balance < 0;
  const tick = { fontSize: 12, fill: "var(--color-muted)" };
  // hovering (or tapping) a day shows that day's balance and what moved; otherwise the lowest point
  const point = hover != null ? points[hover] : null;
  const day = point ? sorted.filter((m) => m.date === point.date) : [];
  const shownBal = point ? point.balance : low.balance;
  const red = shownBal < 0;
  const dayName = (d) => new Date(`${d}T12:00:00`).toLocaleDateString(region().locale, { weekday: "short", day: "numeric", month: "short" });
  return (
    <Section title="Joint account through the month" description="Money in on each payday, bills out on their dates. Point at a day to see it">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex flex-col gap-4 min-w-0">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex flex-col gap-0.5 min-w-0">
              <span className="text-sm text-muted">{point ? dayName(point.date) : `Lowest point · ${dayName(low.date)}`}</span>
              <div className="flex items-center gap-2 flex-wrap">
                <span key={hover ?? "low"} className={`chart-figure figure ${red ? "text-danger" : ""}`}>
                  {red ? "−" : ""}{money(Math.abs(shownBal), 0)}
                </span>
                {point ? (day.length > 0 && (
                  <span className="text-xs text-muted">
                    {day.length === 1 ? day[0].label : `${day.length} payments`} · <span className={`tabular-nums ${sum(day, "amount") > 0 ? "text-success" : ""}`}>
                      {sum(day, "amount") > 0 ? "+" : "−"}{money(Math.abs(sum(day, "amount")), 0)}</span>
                  </span>
                )) : (
                  <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${dipped
                    ? "text-danger bg-[color-mix(in_oklab,var(--danger)_14%,transparent)]" : "text-success bg-[color-mix(in_oklab,var(--success)_14%,transparent)]"}`}>
                    {dipped ? "Goes overdrawn" : "Stays in credit"}
                  </span>
                )}
              </div>
              <span className="text-xs text-muted tabular-nums">{money(closing, 0)} left at the end of the month</span>
            </div>
            <label className="flex flex-col gap-1 text-xs text-muted w-40">
              Already in it on payday
              <CommitInput label="Already in the joint account on payday" type="number" prefix={currencySymbol()} value={buffer || ""} placeholder="0"
                onCommit={(v) => setSetting("joint-buffer", Math.max(0, Number(v) || 0))} />
            </label>
          </div>
          <ResponsiveContainer width="100%" height={220}>
            <AreaChart data={points} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}
              onMouseMove={(st) => { const i = Number(st?.activeTooltipIndex); setHover(st?.isTooltipActive && Number.isFinite(i) ? i : null); }}
              onMouseLeave={() => setHover(null)}>
              <defs>
                <linearGradient id={`flow-${key}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={lineC} stopOpacity={0.3} />
                  <stop offset="100%" stopColor={lineC} stopOpacity={0} />
                </linearGradient>
              </defs>
              <XAxis dataKey="date" tick={tick} tickFormatter={dateLabel} tickLine={false} axisLine={false} minTickGap={40} tickMargin={10} />
              <YAxis tick={tick} tickFormatter={(v) => money(v, 0)} tickLine={false} axisLine={false} width={64} tickCount={4} />
              <Tooltip content={() => null} cursor={{ stroke: sep, strokeWidth: 1, strokeDasharray: "4 4" }} />
              <ReferenceLine y={0} stroke={sep} strokeDasharray="4 4" />
              <Area type="stepAfter" dataKey="balance" stroke={lineC} strokeWidth={2.5} fill={`url(#flow-${key})`}
                activeDot={(p) => <GlowDot cx={p.cx} cy={p.cy} fill={p.payload.balance < 0 ? lowC : lineC} ring={surface} pulse />}
                isAnimationActive animationDuration={450} />
              {hover == null && <ReferenceDot x={low.date} y={low.balance} r={0} shape={<GlowDot fill={dipped ? lowC : okC} ring={surface} />} />}
            </AreaChart>
          </ResponsiveContainer>
        </div>

        <div className="flex flex-col min-w-0 lg:border-l lg:border-separator lg:pl-6">
          <h3 className="text-xs font-medium text-muted mb-1 px-2">Every payment · {sorted.length}</h3>
          <ul className={`flex flex-col text-sm ${showAll ? "" : "max-lg:[&>li:nth-child(n+7)]:hidden"} lg:max-h-[300px] lg:overflow-y-auto overflow-x-hidden`}>
            {sorted.map((m, i) => {
              const on = point && m.date === point.date;
              return (
                <li key={i} className={`flex items-center justify-between gap-3 py-1.5 px-2 rounded-lg transition-colors ${on ? "bg-[color-mix(in_oklab,var(--accent)_14%,transparent)]" : ""}`}>
                  <span className="min-w-0 truncate"><span className="text-xs text-muted tabular-nums mr-2">{dateLabel(m.date)}</span>{m.label}</span>
                  <span className={`tabular-nums whitespace-nowrap shrink-0 ${m.amount > 0 ? "text-success" : ""}`}>{m.amount > 0 ? "+" : "−"}{money(Math.abs(m.amount))}</span>
                </li>
              );
            })}
          </ul>
          {sorted.length > 6 && (
            <button type="button" className="lg:hidden text-xs text-muted hover:text-foreground self-start mt-1" onClick={() => setShowAll(!showAll)}>
              {showAll ? "Show fewer" : `Show all ${sorted.length} payments`}
            </button>
          )}
        </div>
      </div>
    </Section>
  );
}

function JointPanel({ monthKey: key }) {
  const { db, setting, setSetting, people, ownerColor } = useData();
  const plan = jointPlan(db, setting, key);
  const g = plan.groups.find((x) => x.name === DEFAULT_PAID_FROM) ?? plan.groups[0];
  if (!g) {
    return (
      <Section title="Joint account">
        <p className="text-sm text-muted">Nothing joint yet. Add joint bills on the Bills page, or set a line to Joint.</p>
      </Section>
    );
  }
  const setMode = (mode) => setSetting("joint-split", {
    ...(typeof plan.splitSetting === "string" ? {} : plan.splitSetting), [g.name]: mode,
  });
  const toggle = (k) => setSetting(`joint-${key}`, { ...plan.movedAll, [g.name]: { ...g.moved, [k]: !g.moved[k] } });
  return (
    <Section title="Joint account"
      action={!g.funded && (
        <FilterTabs label="How to split the joint account" value={g.mode} onChange={setMode} options={SPLIT_MODES} />
      )}>
      <p className="figure"><Amount>{money(g.funded ? g.total : g.costs)}</Amount>
        <span className="text-sm text-muted font-normal ml-2">a month</span></p>
      <ul className="flex flex-col">
        {["a", "b"].map((k) => (
          <li key={k} className="flex items-center justify-between gap-3 py-2.5 border-b border-separator last:border-0">
            <span className="flex items-center gap-2 text-sm">
              <Dot color={ownerColor(k)} />{people[k]}
              <span className="font-medium tabular-nums">{money(g[k])}</span>
            </span>
            <button role="checkbox" aria-checked={!!g.moved[k]} aria-label={`${people[k]} has paid into the joint account`}
              onClick={() => toggle(k)}
              className="flex items-center gap-2 text-sm text-muted hover:text-foreground rounded-md px-2 py-1 -mr-2 hover:bg-default transition-colors focus-visible:outline-2 focus-visible:outline-focus">
              <Tick done={!!g.moved[k]} />{g.moved[k] ? "Paid in" : "Not yet"}
            </button>
          </li>
        ))}
      </ul>
      {g.mode === "income" && plan.incomeA + plan.incomeB === 0 && (
        <p className="text-xs text-muted">Add both salaries under Income to split by income.</p>
      )}
    </Section>
  );
}

// Phones: every line in the plan is this row. A small icon, the name over its details, the amount over its status, then the ⋯ menu.
// The icon and menu columns are always there, so names and amounts line up all the way down.
function PhoneRow({ lead, name, sub, amount, note, tone = "", end, className = "", ...button }) {
  return (
    <div className={`sm:hidden flex items-center border-b border-separator ${className}`}>
      {lead}
      <button type="button" className="press flex-1 min-w-0 min-h-14 flex items-center gap-3 py-2 text-left disabled:cursor-default" {...button}>
        <span className="flex-1 min-w-0">
          <span className="block text-[15px] truncate">{name}</span>
          <span className="flex items-center gap-1.5 text-xs text-muted min-w-0">{sub}</span>
        </span>
        <span className="text-right whitespace-nowrap tabular-nums">
          <span className={`block text-[15px] ${tone}`}>{amount}</span>
          {note && <span className="block text-xs text-muted">{note}</span>}
        </span>
      </button>
      <span className="w-9 shrink-0 flex justify-end">{end}</span>
    </div>
  );
}
const LEAD = "w-7 shrink-0 flex items-center text-muted"; // PhoneRow's icon column

function BillsLine({ bills, monthKey: key, title = "Bills & subscriptions", onEditBill }) {
  const [open, setOpen] = useState(false);
  const { ownerName } = useData();
  const diff = (planned, actual) => (Math.abs(planned - actual) < 0.005 ? <span className="text-muted">—</span>
    : <span className={actual > planned ? "text-danger" : "text-success"}>{actual < planned ? "+" : "−"}{money(Math.abs(planned - actual))}</span>);
  const row = "grid grid-cols-[1fr_auto] COLS gap-2 items-center".replace("COLS", "sm:grid-cols-[minmax(0,1fr)_8rem_7.5rem_7.5rem_6rem_4rem]");
  return (
    <>
    <PhoneRow lead={<span className={LEAD} aria-hidden>{bills.items.length > 0 && <ChevronRight className={`size-4 transition-transform ${open ? "rotate-90" : ""}`} />}</span>}
      name={title} sub={`${bills.items.length} due${bills.confirmed > 0 ? `, ${bills.confirmed} confirmed` : ""}`} amount={money(bills.total)}
      onClick={() => setOpen(!open)} aria-expanded={open} disabled={!bills.items.length} />
    <Reveal open={open} className="sm:hidden">{bills.items.map(({ bill, date, payment }) => {
      const actual = paidAmount(bill, payment), missed = payment?.status === "missed";
      return (
        <PhoneRow key={bill.id + date} className="pl-7" lead={<span className={LEAD}><Tick done={payment?.status === "paid"} className="size-4" /></span>}
          name={bill.name} sub={<>{shortDay(date)}<span aria-hidden>·</span><OwnerChip owner={bill.owner} /></>}
          amount={money(payment && !missed ? actual : bill.amount)} tone={missed ? "text-muted line-through" : ""}
          note={missed ? "Didn't come out" : payment && Math.abs(actual - bill.amount) > 0.005 ? `of ${money(bill.amount)}` : null}
          onClick={() => onEditBill?.(bill)} aria-label={`Edit ${bill.name}`} />
      );
    })}</Reveal>
    <div className="hidden sm:block py-2 border-b border-separator">
      <div className={row}>
        <div className="min-w-0 px-3">
          <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} disabled={!bills.items.length}
            className="flex items-center gap-1.5 text-sm text-left rounded hover:text-foreground disabled:cursor-default focus-visible:outline-2 focus-visible:outline-focus">
            {bills.items.length > 0 && <ChevronRight className={`size-3.5 text-muted transition-transform ${open ? "rotate-90" : ""}`} aria-hidden />}
            {title}
            <span className="text-xs text-muted">· {bills.items.length} due{bills.confirmed > 0 && `, ${bills.confirmed} confirmed`}</span>
          </button>
        </div>
        <span className="hidden sm:block text-xs text-muted px-3">From Bills</span>
        <span className="text-sm tabular-nums px-3">{money(bills.total)}</span>
        <span className="hidden sm:block text-sm tabular-nums text-muted px-3">{money(bills.actual)}</span>
        <span className="hidden sm:block text-right text-sm tabular-nums">{diff(bills.total, bills.actual)}</span>
        <span className="hidden sm:flex justify-end">
          <Link to="/bills" className="text-xs text-muted hover:text-foreground underline underline-offset-2 px-2">Manage</Link>
        </span>
      </div>
      <Reveal open={open}>
        <ul className="mt-1 ml-3 border-l border-separator">
          {bills.items.map(({ bill, date, payment }) => {
            const actual = paidAmount(bill, payment);
            return (
              <li key={bill.id + date} className={`${row} py-1.5 text-sm`}>
                <span className="min-w-0 flex items-center gap-2 pl-3">
                  <Tick done={payment?.status === "paid"} className="size-3.5" />
                  <span className="truncate">{bill.name}</span>
                  <span className="text-muted tabular-nums text-xs shrink-0">{dateLabel(date)}</span>
                </span>
                <span className="hidden sm:block text-xs text-muted px-3">{ownerName(bill.owner)}</span>
                <span className="tabular-nums px-3">{money(bill.amount)}</span>
                <span className="hidden sm:block tabular-nums text-muted px-3">
                  {payment?.status === "missed" ? "Didn't come out" : payment ? money(actual) : "—"}
                </span>
                <span className="hidden sm:block text-right tabular-nums">{payment ? diff(Number(bill.amount), actual) : <span className="text-muted">—</span>}</span>
                <span className="flex justify-end">
                  {onEditBill && <LineActions name={bill.name} items={[{ id: "edit", label: "Edit bill", icon: Pencil, run: () => onEditBill(bill) }]} />}
                </span>
              </li>
            );
          })}
        </ul>
      </Reveal>
    </div>
    </>
  );
}

// Lines for a brand-new month: copy the latest earlier month's plan, or a starter template.
export function startMonthLines(db, key) {
  const earlier = db.budget_months.map((m) => m.id).filter((id) => id < key).sort().at(-1);
  if (earlier) {
    return db.budget_lines.filter((l) => l.month === earlier).sort(byOrder)
      .map(({ grp, name, owner, planned, weekly, sort, paid_from, pot_id }) => ({ month: key, grp, name, owner, planned, weekly, sort, paid_from, pot_id }));
  }
  const pots = sum(db.pots, "monthly");
  return [
    { grp: "income", name: "Salary", owner: "a", planned: 0 }, // template order = creation order (sort 0, then created_at)
    { grp: "income", name: "Salary", owner: "b", planned: 0 },
    { grp: "needs", name: "Rent / mortgage", owner: "joint", planned: 0 },
    { grp: "needs", name: "Groceries", owner: "joint", planned: 0 },
    { grp: "wants", name: "General spending", owner: "joint", planned: 0, weekly: true },
    { grp: "wants", name: "Eating out", owner: "joint", planned: 0 },
    { grp: "savings", name: "Savings pots", owner: "joint", planned: Math.round(pots) },
  ].map((l) => ({ ...l, month: key }));
}

export function useStartMonth() {
  const { db, create } = useData();
  return async (key) => {
    const lines = startMonthLines(db, key);
    await create("budget_months", { id: key });
    for (const l of lines) await create("budget_lines", l);
  };
}

// Free-text notes for a month ("Car MOT this month", "Alex paid extra for the vet"). Saves when you click away.
function MonthNotes({ monthKey: key }) {
  const { db, update } = useData();
  const saved = db.budget_months.find((m) => m.id === key)?.notes || "";
  const [text, setText] = useState(saved);
  const [lastKey, setLastKey] = useState(key);
  if (lastKey !== key) { setLastKey(key); setText(saved); } // switching month
  const save = async () => {
    if (text.trim() === saved.trim()) return;
    await update("budget_months", key, { notes: text.trim() });
    toast.success("Notes saved");
  };
  return (
    <Section title="Notes">
      <textarea value={text} onChange={(e) => setText(e.target.value)} onBlur={save} rows={3}
        aria-label={`Notes for ${monthLabel(key)}`} placeholder="Anything worth remembering about this month"
        className="w-full rounded-md border border-border bg-field text-field-foreground px-3 py-2 text-sm placeholder:text-muted focus:outline-2 focus:outline-focus" />
    </Section>
  );
}

// The ⋯ menu in the Actions column. items: [{ id, label, icon, run, danger }], falsy entries skipped.
export function LineActions({ name, items }) {
  const list = items.filter(Boolean);
  return (
    <Dropdown>
      <Button isIconOnly size="sm" variant="ghost" aria-label={`Actions for ${name}`} className="text-muted">
        <Ellipsis className="size-4" />
      </Button>
      <Dropdown.Popover placement="bottom end">
        <Dropdown.Menu aria-label={`Actions for ${name}`} onAction={(key) => list.find((i) => i.id === key)?.run()}>
          {list.map(({ id, label, icon: Icon, danger }) => (
            <Dropdown.Item key={id} id={id} textValue={label} variant={danger ? "danger" : undefined}>
              <Icon className={`size-4 shrink-0 ${danger ? "" : "text-muted"}`} />
              <Label>{label}</Label>
            </Dropdown.Item>
          ))}
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  );
}

// Lines in a group, reorderable by dragging the grip (mouse or touch) or with arrow keys on it.
// While dragging, rows reflow live; the new order is saved when you let go.
const byOrder = (a, b) => a.sort - b.sort || a.created_at.localeCompare(b.created_at);

function SortableLines({ rows, share, onMakeBill }) {
  const { update } = useData();
  const [drag, setDrag] = useState(null); // { id, order: [ids] }
  const box = useRef(null);
  const sorted = [...rows].sort(byOrder);
  const shown = drag ? drag.order.map((id) => sorted.find((r) => r.id === id)).filter(Boolean) : sorted;

  const save = (ids) => ids.forEach((id, i) => {
    const row = sorted.find((r) => r.id === id);
    if (row && row.sort !== i) update("budget_lines", id, { sort: i });
  });

  const move = (id, y) => {
    const others = [...box.current.querySelectorAll("[data-line-id]")].filter((el) => el.dataset.lineId !== id);
    const index = others.filter((el) => { const r = el.getBoundingClientRect(); return r.top + r.height / 2 < y; }).length;
    const ids = others.map((el) => el.dataset.lineId);
    ids.splice(index, 0, id);
    setDrag((d) => (d && d.order.join() !== ids.join() ? { ...d, order: ids } : d));
  };

  const handleProps = (row) => ({
    onPointerDown: (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      setDrag({ id: row.id, order: sorted.map((r) => r.id) });
    },
    onPointerMove: (e) => drag?.id === row.id && move(row.id, e.clientY),
    onPointerUp: () => { if (drag?.id === row.id) { save(drag.order); setDrag(null); } },
    onPointerCancel: () => setDrag(null),
    onKeyDown: (e) => {
      const step = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
      if (!step) return;
      e.preventDefault();
      const ids = sorted.map((r) => r.id);
      const i = ids.indexOf(row.id), j = i + step;
      if (j < 0 || j >= ids.length) return;
      [ids[i], ids[j]] = [ids[j], ids[i]];
      save(ids);
    },
  });

  return (
    <div ref={box}>
      {shown.map((l) => (
        <div key={l.id} data-line-id={l.id}
          className={`rounded-md transition-colors ${drag?.id === l.id ? "bg-default shadow-[0_0_0_1px_var(--border)]" : ""}`}>
          <Line line={l} handle={handleProps(l)} dragging={!!drag} share={share(l, l.month)} onMakeBill={onMakeBill} />
        </div>
      ))}
    </div>
  );
}

function Line({ line, handle, dragging, share = 1, onMakeBill }) {
  const { db, update, remove } = useData();
  const owners = useOwnerOptions();
  const isShare = line.owner === "joint" && share < 1;
  const fullActual = lineActual(db, line);
  const actual = fullActual == null ? null : fullActual * share;
  const planned = line.planned * share;
  const diff = actual == null ? null : line.grp === "income" ? actual - planned : planned - actual;
  const canWeekly = line.grp === "needs" || line.grp === "wants";
  // A Savings line can go into a pot; that pot's monthly top-up then comes from here.
  const isSaving = line.grp === "savings";
  const potOptions = [{ id: "", label: "No pot" }, ...db.pots.filter((p) => !p.locked).map((p) => ({ id: p.id, label: p.name || "Untitled pot" }))];
  const pot = db.pots.find((p) => p.id === line.pot_id);
  // Add up: the line's cost (actual once filled in, else planned). Its amounts are fields you type in,
  // so it is picked from the ⋯ menu rather than by tapping the number.
  const [picked, togglePicked] = usePick(`line:${line.id}`, actual ?? planned);
  const [editing, setEditing] = useState(false);
  const tint = `${line.weekly ? "bg-[color-mix(in_oklab,var(--accent)_7%,transparent)] rounded-2xl -mx-2 px-2 my-1.5 border-transparent" : ""} ${
    picked ? "!bg-[color-mix(in_oklab,var(--accent)_16%,transparent)] rounded-2xl -mx-2 px-2 border-transparent" : ""}`;
  const actions = (
    <LineActions name={line.name || "this line"} items={[
      { id: "pick", label: picked ? "Take out of the total" : "Add to the total", icon: Calculator, run: togglePicked },
      canWeekly && { id: "weekly", label: line.weekly ? "Stop weekly tracking" : "Track in weekly check-in", icon: Calendar,
        run: () => update("budget_lines", line.id, { weekly: !line.weekly }) },
      canWeekly && !line.weekly && onMakeBill && { id: "bill", label: "Make it a bill or subscription", icon: Receipt, run: () => onMakeBill(line) },
      { id: "delete", label: "Delete line", icon: TrashBin, danger: true, run: () => remove("budget_lines", line.id, line.name || "the line") },
    ]} />
  );
  return (
    <>
    {/* Phones: one quiet row to read; tap it to edit in a sheet */}
    <PhoneRow className={picked ? "!bg-[color-mix(in_oklab,var(--accent)_16%,transparent)]" : ""}
      lead={<button type="button" {...handle} aria-label={`Move ${line.name || "line"}`} className={`${LEAD} touch-none h-11`}><Grip className="size-4" /></button>}
      name={line.name || "Untitled"}
      sub={<><OwnerChip owner={line.owner} />{line.weekly && <><span aria-hidden>·</span>Weekly</>}
        {pot && <><span aria-hidden>·</span><span className="truncate">Into {pot.name}</span></>}</>}
      amount={money(actual ?? planned)} tone={actual != null && diff < 0 ? "text-danger" : ""}
      note={actual == null ? null : `of ${money(planned)}`}
      end={actions} onClick={() => setEditing(true)} />
    {editing && (
      <FormModal isOpen onClose={() => setEditing(false)} title={line.name || "Budget line"}
        onSubmit={(v) => update("budget_lines", line.id, {
          name: v.name, owner: v.owner, ...(isSaving ? { pot_id: v.pot_id || null } : {}),
          ...(isShare ? {} : { planned: Number(v.planned) || 0 }),
          ...(isShare || line.weekly ? {} : { actual: v.actual === "" ? null : Number(v.actual) }),
        })}>
        <Field label="Name" name="name" defaultValue={line.name} placeholder="What is it?" />
        <SelectField label="Whose" name="owner" defaultValue={line.owner} options={owners} />
        {isSaving && <SelectField label="Into pot" name="pot_id" defaultValue={line.pot_id || ""} options={potOptions} />}
        {isShare ? <p className="text-sm text-muted">This is your share of a joint line. Change the full amount on the Everyone tab</p> : (
          <div className="grid grid-cols-2 gap-3">
            <Field label={`Planned (${currencySymbol()})`} name="planned" type="number" defaultValue={line.planned} />
            {line.weekly
              ? <div className="flex flex-col gap-1"><span className="text-sm font-medium">Spent</span>
                  <Link to={`/checkin?m=${line.month}`} className="h-10 flex items-center text-sm tabular-nums underline underline-offset-4">{money(actual ?? 0)} in the check-in</Link></div>
              : <Field label={`Actual (${currencySymbol()})`} name="actual" type="number" defaultValue={line.actual} placeholder="Not yet" />}
          </div>
        )}
      </FormModal>
    )}
    <div title={line.weekly ? "Tracked in the weekly check-in" : undefined}
      className={`group hidden sm:grid sm:grid-cols-[minmax(0,1fr)_8rem_7.5rem_7.5rem_6rem_4rem] gap-2 items-center py-2 border-b border-separator last:border-0 ${tint}`}>
      <div className="flex flex-col gap-1 min-w-0">
      <div className="flex items-center gap-1 min-w-0">
        <button type="button" {...handle} aria-label={`Move ${line.name || "line"}. Drag, or use the up and down arrow keys`}
          className={`shrink-0 touch-none w-6 h-8 -ml-1 flex items-center justify-center rounded-md text-muted hover:text-foreground hover:bg-default focus-visible:outline-2 focus-visible:outline-focus ${
            dragging ? "cursor-grabbing" : "cursor-grab"}`}>
          <Grip className="size-4" />
        </button>
        <CommitInput label="Name" value={line.name} placeholder="What is it?" className="flex-1 min-w-0"
          onCommit={(name) => update("budget_lines", line.id, { name })} />
        {/* a Savings line can go into a pot, sitting beside its name like the other pickers in the row */}
        {isSaving && <Pick label={`Pot for ${line.name || "this line"}`} hideLabel className="w-40 shrink-0" value={line.pot_id || "none"}
          options={potOptions.map((o) => ({ ...o, id: o.id || "none", label: o.id ? `Into ${o.label}` : "No pot" }))}
          onChange={(k) => update("budget_lines", line.id, { pot_id: k === "none" ? null : k })} />}
        {line.weekly && (
          <span className="shrink-0 hidden lg:inline text-xs text-muted">
            Weekly<span className="sr-only"> (tracked in the weekly check-in)</span>
          </span>
        )}
      </div>
      </div>
      <div className="order-last flex justify-end">{actions}</div>
      <div className="contents">
        <Pick label="Whose" hideLabel value={line.owner} options={owners} onChange={(owner) => update("budget_lines", line.id, { owner })} />
        {isShare ? (
          <div className="h-10 flex flex-col justify-center px-3 rounded-xl border border-dashed border-border"
            title="Your share of a joint line. Change the full amount on the Everyone tab">
            <span className="text-sm tabular-nums leading-tight">{money(planned)}</span>
            <span className="text-[11px] text-muted leading-tight">of {money(line.planned)} joint</span>
          </div>
        ) : (
          <CommitInput label="Planned" type="number" prefix={currencySymbol()} value={line.planned}
            onCommit={(planned) => update("budget_lines", line.id, { planned: planned ?? 0 })} />
        )}
        {line.weekly ? (
          <Link to={`/checkin?m=${line.month}`} className="h-10 flex flex-col justify-center px-3 rounded-xl bg-[color-mix(in_oklab,var(--accent)_12%,transparent)] hover:bg-[color-mix(in_oklab,var(--accent)_20%,transparent)] transition-colors">
            <span className="text-sm tabular-nums leading-tight">{money(actual ?? 0)}</span>
            <span className="text-[11px] text-foreground/75 leading-tight">Weekly check-in</span>
          </Link>
        ) : (
          isShare ? (
            <div className="h-10 flex items-center px-3 text-sm tabular-nums text-muted">{actual == null ? "—" : money(actual)}</div>
          ) : (
            <CommitInput label="Actual" type="number" prefix={currencySymbol()} placeholder="—" value={line.actual}
              onCommit={(actual) => update("budget_lines", line.id, { actual })} />
          )
        )}
      </div>
      <div className="hidden sm:block text-right text-sm tabular-nums">
        {diff == null ? <span className="text-muted">—</span>
          : <span className={diff < 0 ? "text-danger" : "text-success"}>{diff >= 0 ? "+" : "−"}{money(Math.abs(diff))}</span>}
      </div>
    </div>
    </>
  );
}

export default function Budget() {
  const { db, create, remove, drop, visible, setting, owner, setOwner, people, ownerColor } = useData();
  const [params, setParams] = useSearchParams();
  const key = params.get("m") || monthKey();
  // tabs: Plan (the lines), Joint account (who pays, cash flow), Trends (month by month). Kept in the address.
  const view = ["plan", "joint", "trends"].includes(params.get("view")) ? params.get("view") : "plan";
  const go = (n) => setParams({ m: addMonths(key, n), ...(view !== "plan" ? { view } : {}) });
  const setView = (v) => setParams({ ...(params.get("m") ? { m: key } : {}), ...(v !== "plan" ? { view: v } : {}) }, { replace: true });
  const startMonth = useStartMonth();
  const split = setting("split", { needs: 50, wants: 30, savings: 20 });

  const exists = db.budget_months.some((m) => m.id === key);
  const lines = visible(db.budget_lines.filter((l) => l.month === key));
  const by = (g) => lines.filter((l) => l.grp === g);
  const share = useShare();
  const [billFrom, setBillFrom] = useState(null); // a budget line being turned into a bill
  const [editBill, setEditBill] = useState(null);
  const bills = monthBills(db, visible, key, share);
  const { income, plannedOut, actualOut, actualPlanned } = monthTotals(db, visible, key, share);
  const left = income - plannedOut;
  const earlier = db.budget_months.map((m) => m.id).filter((id) => id < key).sort().at(-1);

  const trend = db.budget_months.map((m) => m.id).sort().slice(-12).map((id) => {
    const t = monthTotals(db, visible, id, share);
    return { label: monthLabel(id, true), planned: t.plannedOut, actual: t.actualOut };
  });

  return (
    <>
      <PageHeader title="Monthly budget"
        description="Plan at the start of the month. Fill in what you spent at the end.">
        <div className="flex items-center justify-center gap-1 w-full sm:w-auto">
          <Button isIconOnly variant="ghost" aria-label="Previous month" onPress={() => go(-1)}><ChevronLeft className="size-4" /></Button>
          <span className="w-36 text-center font-medium leading-tight">{monthLabel(key)}
            {!isCalendarMonths() && <span className="block text-xs text-muted font-normal tabular-nums">{periodLabel(key)}</span>}</span>
          <Button isIconOnly variant="ghost" aria-label="Next month" onPress={() => go(1)}><ChevronRight className="size-4" /></Button>
        </div>
      </PageHeader>

      {!exists ? (
        <Empty title={`No budget for ${monthLabel(key)} yet`}
          action={<Button onPress={() => startMonth(key)}>Start {monthLabel(key)}</Button>}>
          {earlier
            ? `This copies your plan from ${monthLabel(earlier)} so you only need to tweak what's changed.`
            : "We'll start you off with common lines like salary, rent and groceries. Rename or remove any of them. Bills come in automatically from the Bills page."}
        </Empty>
      ) : (
        <div className="flex flex-col gap-6">
          {/* Whose budget to look at. Same setting as "Showing" in the top bar. */}
          <div className="stat-row grid grid-cols-2 lg:grid-cols-4 gap-6">
            <Stat label={left >= 0 ? "Left to plan" : "Over-planned"} value={money(Math.abs(left))} tone={left < 0 ? "bad" : undefined}
              hint={left < 0 ? "More than comes in" : undefined} />
            <Stat label="Income" value={money(income)} />
            <Stat label="Planned to spend & save" value={money(plannedOut)} />
            <Stat label="Actually spent" value={actualOut != null ? money(actualOut) : "—"}
              hint={actualOut != null ? `Planned ${money(actualPlanned)}` : "Filled in at month end"} />
          </div>

          <Tabs selectedKey={view} onSelectionChange={setView}>
            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3">
              <Tabs.ListContainer className="w-full sm:w-fit">
                <Tabs.List aria-label="Budget views" className="w-full sm:w-auto">
                  {[["plan", "Plan"], ["joint", "Joint account"], ["trends", "Trends"]].map(([id, label]) => (
                    <Tabs.Tab key={id} id={id} className="flex-1 px-2 sm:px-4 min-h-10 whitespace-nowrap">{label}<Tabs.Indicator /></Tabs.Tab>
                  ))}
                </Tabs.List>
              </Tabs.ListContainer>
              {/* the weekly check-in lives under this page in the menu, so it gets a way in from here */}
              {key === monthKey() && (checkedInThisWeek(setting)
                ? <Link to="/checkin" className="text-sm text-muted hover:text-foreground flex items-center gap-1.5 h-10"><Tick done className="size-4" />Checked in this week</Link>
                : <Link to="/checkin" className="button button--primary w-full sm:w-auto">
                    <CircleCheck className="size-4" />Do your check-in</Link>)}
            </div>
            <Tabs.Panel id="joint" className="flex flex-col gap-6 p-0 pt-6">
              <JointPanel monthKey={key} />
              <JointPayments monthKey={key} />
              <JointCashFlow monthKey={key} />
            </Tabs.Panel>
            <Tabs.Panel id="trends" className="flex flex-col gap-6 p-0 pt-6">
              <MoneyFlow monthKey={key} />
              {trend.length > 1 ? (
                <Section title="Month by month" description="Planned spending and saving vs what actually went out">
                  <TrackBars data={trend} valueKey="actual" trackKey="planned" title={`Spent and saved over ${trend.length} months`}
                    valueLabel="Actual" trackLabel="Planned" />
                </Section>
              ) : <Empty title="Not enough months yet">Once you've budgeted two months, they'll show here side by side.</Empty>}
              <Breakdowns monthKey={key} />
            </Tabs.Panel>
            <Tabs.Panel id="plan" className="flex flex-col gap-6 p-0 pt-6">
          <datalist id="paid-from-places">
            {[...new Set([DEFAULT_PAID_FROM, ...db.budget_lines.map((l) => l.paid_from).filter(Boolean)])].map((p) => <option key={p} value={p} />)}
          </datalist>

          {GROUPS.map((g) => {
            const rows = by(g.id);
            const groupBills = g.id === "needs" || g.id === "wants"
              ? monthBills(db, (list) => visible(list).filter((b) => billGroup(b) === g.id), key, share) : null;
            const planned = sum(rows.map((r) => r.planned * share(r, key))) + (groupBills?.total ?? 0);
            const pct = income > 0 ? Math.round((planned / income) * 100) : 0;
            const target = split[g.id];
            return (
              <Section key={g.id} title={`${g.label} · ${money(planned)}`} description={g.help}
                action={g.id !== "income" && income > 0 && (
                  <span className={`text-xs tabular-nums whitespace-nowrap ${pct > target && g.id !== "savings" ? "text-warning" : "text-muted"}`}>
                    {pct}% of income · aim {target}%
                  </span>
                )}>
                {(rows.length > 0 || g.id === "needs") && (
                  <div className="hidden sm:grid grid-cols-[minmax(0,1fr)_8rem_7.5rem_7.5rem_6rem_auto] gap-2 text-xs text-muted pb-1">
                    <span className="pl-6">Item</span><span>Whose</span><span>Planned</span><span>Actual</span><span className="text-right">Difference</span><span className="text-right">Actions</span>
                  </div>
                )}
                {/* on phones the bills and the lines are one list */}
                <div className="flex flex-col sm:gap-4">
                {groupBills && (groupBills.items.length > 0 || g.id === "needs") && (
                  <BillsLine bills={groupBills} monthKey={key} title={g.id === "wants" ? "Subscriptions" : "Bills"} onEditBill={setEditBill} />
                )}
                <SortableLines rows={rows} share={share} onMakeBill={setBillFrom} />
                </div>
                <Button variant="ghost" size="sm" className="self-start mt-2"
                  onPress={() => create("budget_lines", { month: key, grp: g.id, name: "", owner: "joint", planned: 0,
                    sort: rows.reduce((m, r) => Math.max(m, r.sort + 1), 0) })}>
                  <Plus className="size-4" />Add {g.id === "income" ? "income" : "line"}
                </Button>
              </Section>
            );
          })}

          <MonthNotes monthKey={key} />
          <Button variant="danger-soft" size="sm" className="self-start" onPress={async () =>
            (await confirmDelete(`Delete ${monthLabel(key)}'s budget?`, "All its lines and weekly check-in spends go too."))
            && remove("budget_months", key, `${monthLabel(key)}'s budget`)}>
            Delete this month's budget
          </Button>
            </Tabs.Panel>
          </Tabs>

          {editBill && <BillForm editing={editBill} onClose={() => setEditBill(null)} />}
          {billFrom && (
            <BillForm title={`Make ${billFrom.name || "this line"} a bill`} onClose={() => setBillFrom(null)}
              editing={{ name: billFrom.name, amount: billFrom.planned, owner: billFrom.owner, grp: billFrom.grp,
                category: billFrom.grp === "wants" ? "subscription" : "bill", frequency: "monthly", start_date: periodRange(key).start }}
              onSaved={async () => { await drop("budget_lines", billFrom.id); toast(`${billFrom.name || "The line"} is now in Bills`); }} />
          )}
        </div>
      )}
    </>
  );
}
