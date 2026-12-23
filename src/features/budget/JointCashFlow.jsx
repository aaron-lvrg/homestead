import { useState } from "react";
import { Area, AreaChart, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { monthBills, OUT } from "../../../shared/budget.js";
import { addDays, addMonths, dateLabel } from "../../../shared/dates.js";
import { currencySymbol, money, region, sum } from "../../../shared/format.js";
import { paydayFor, periodRange } from "../../../shared/paydays.js";
import { DEFAULT_PAID_FROM, jointCashFlow, jointPlan } from "../../../shared/split.js";
import { GlowDot, useResolvedColors } from "../../components/charts/parts.jsx";
import { CommitInput } from "../../components/fields.jsx";
import { Section } from "../../components/Section.jsx";
import { useData } from "../../data.jsx";

// Joint account through the month: what's in it day by day as each of you gets paid and transfers in,
// and bills and shared costs go out. Shows the lowest point so a bill before the second payday doesn't surprise you.
// Costs without a date (budget lines) are counted on day one; weekly lines from the account go out once a week.
export function JointCashFlow({ monthKey: key }) {
  const { db, setting, setSetting, people } = useData();
  const [showAll, setShowAll] = useState(false);
  const [hover, setHover] = useState(null);
  const [lineC, lowC, okC, surface, sep] = useResolvedColors(["var(--accent-chart)", "var(--color-danger)", "var(--color-success)", "var(--color-surface)", "var(--color-border)"]);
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
