import { useState } from "react";
import { Calculator } from "@gravity-ui/icons";
import { Modal } from "@heroui/react";
import { Bar, Cell, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
  activeAccounts, countsInNetWorth, fixedWorth, inNetWorthView, isDebt, isFixedWorth, latestBalance, monthlyNetWorth, netWorthNow,
  netWorthSeries, projectNetWorth, savingsInterest,
} from "../../../shared/accounts.js";
import { monthLabel } from "../../../shared/dates.js";
import { debtPaydown } from "../../../shared/debts.js";
import { money, money0, region, sum } from "../../../shared/format.js";
import { monthKey } from "../../../shared/paydays.js";
import { potBalance } from "../../../shared/pots.js";
import { GlowDot, Headline, Point, useResolvedColors } from "../../components/charts/parts.jsx";
import { OwnerChip } from "../../components/people.jsx";
import { Section } from "../../components/Section.jsx";
import { useData } from "../../data.jsx";
import { isThing, typeLabel } from "./types.js";

// Net worth history plus the planned path and a 12-month projection, with the assumptions behind it.
// view: "savings" or "everything" (see inNetWorthView in shared/accounts.js).
function useNetWorthChart(view) {
  const { db, visible, setting } = useData();
  const accounts = visible(db.accounts);
  const pots = visible(db.pots);
  const series = netWorthSeries(accounts, db.account_balances, pots, db.pot_entries, view);
  const months = db.budget_months.map((m) => m.id).sort();
  const savingsFor = (key) => {
    const id = months.filter((m) => m <= key).at(-1) ?? months[0];
    return id ? sum(visible(db.budget_lines.filter((l) => l.month === id && l.grp === "savings")), "planned") : 0;
  };
  const counted = accounts.filter((a) => inNetWorthView(a, view));
  const cards = counted.filter((a) => !isFixedWorth(a.type)), loans = counted.filter((a) => isFixedWorth(a.type));
  const paydown = debtPaydown(counted, db.account_balances);
  const growth = Number(setting("growth", 0)) || 0;
  const open = accounts.filter((a) => !a.archived);
  const interest = savingsInterest(db, open, pots, view);
  const rows = projectNetWorth(series, { planFor: savingsFor, growth, interest,
    paydown: (i) => debtPaydown(cards, db.account_balances, i),
    fixed: fixedWorth(db, open, view),
    fixedPaydown: (i) => debtPaydown(loans, db.account_balances, i) });
  const perMonth = savingsFor(monthKey());
  return { series, rows, perMonth, paydown, growth, interest, hasPlan: perMonth > 0 || paydown !== 0 || interest > 0 };
}

// What goes into net worth each month: the budget's Savings lines plus debts coming down.
// Same figures the projection uses, so the panel and the dashed line always agree.
export function SavingPanel({ view }) {
  const { db, visible } = useData();
  const { paydown } = useNetWorthChart(view);
  const months = db.budget_months.map((m) => m.id).sort();
  const id = months.filter((m) => m <= monthKey()).at(-1) ?? months[0];
  const lines = id ? visible(db.budget_lines.filter((l) => l.month === id && l.grp === "savings" && l.planned > 0)) : [];
  const total = sum(lines, "planned") + paydown;
  if (!lines.length && !paydown) return null;
  return (
    <Section title="Saving each month" meta={id && `From the ${monthLabel(id)} budget`}>
      <ul className="flex flex-col">
        {lines.map((l) => (
          <li key={l.id} className="flex items-center justify-between gap-3 py-2 border-b border-separator text-sm">
            <span className="flex items-center gap-2 min-w-0"><span className="truncate">{l.name || "Savings"}</span><OwnerChip owner={l.owner} /></span>
            <span className="tabular-nums">{money(l.planned)}</span>
          </li>
        ))}
        {paydown !== 0 && (
          <li className="flex items-center justify-between gap-3 py-2 border-b border-separator text-sm">
            <span>{paydown > 0 ? "Debts going down" : "Debts going up (payments don't cover the interest)"}</span><span className="tabular-nums">{money(paydown)}</span>
          </li>
        )}
        <li className="flex items-center justify-between gap-3 pt-3 text-sm font-medium">
          <span>Net worth grows by about</span>
          <span className={`tabular-nums ${total < 0 ? "text-danger" : "text-success"}`}>{money(total)} a month</span>
        </li>
      </ul>
    </Section>
  );
}

// Combo chart (after BoardUI's combo chart card): bars are how much net worth moved each month on the left axis,
// the line is net worth itself on the right axis. Future months are the projection: faded bars, dashed line.
function NetWorthCombo({ rows, height }) {
  const [hover, setHover] = useState(null);
  const data = monthlyNetWorth(rows).map((m, i, all) => ({
    ...m,
    label: new Date(`${m.month}-15T12:00:00`).toLocaleDateString(region().locale, { month: "short" }),
    real: m.future ? null : m.worth,
    // the dashed line starts at the last real month so the two lines join up
    ahead: m.future || all[i + 1]?.future ? m.worth : null,
  }));
  const [up, down, line, surface] = useResolvedColors(["var(--color-success)", "var(--color-danger)", "var(--accent-chart)", "var(--color-surface)"]);
  if (!data.length) return null;
  const real = data.filter((m) => !m.future);
  const now = real.at(-1);
  const point = hover != null ? data[hover] : null;
  const added = sum(real.slice(1).map((m) => m.change));
  const inYear = data.at(-1)?.future ? data.at(-1).worth : null;
  const monthName = (m) => new Date(`${m.month}-15T12:00:00`).toLocaleDateString(region().locale, { month: "long", year: "numeric" });
  const tick = { fontSize: 12, fill: "var(--color-muted)" };
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <Headline hoverKey={hover ?? "now"}
          label={point ? `${monthName(point)}${point.future ? " · projected" : ""}` : "Net worth now"}
          value={point ? point.worth : now?.worth}
          change={point ? point.change : real.length > 1 ? now.worth - real[0].worth : null}
          changeLabel={point ? (point.change != null ? "that month" : undefined) : real.length > 1 ? `since ${monthName(real[0])}` : undefined} />
        <dl className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
          <div className="flex items-center gap-1.5"><span aria-hidden className="size-2 swatch" style={{ background: up }} /><dt>Change that month</dt></div>
          <div className="flex items-center gap-1.5"><span aria-hidden className="w-3 border-t-2" style={{ borderColor: line }} /><dt>Net worth</dt></div>
          <div className="flex items-center gap-1.5"><span aria-hidden className="w-3 border-t-2 border-dashed" style={{ borderColor: line }} /><dt>Projected</dt></div>
        </dl>
      </div>
      <ResponsiveContainer width="100%" height={height}>
        <ComposedChart data={data} margin={{ top: 10, right: 0, left: 0, bottom: 0 }} barCategoryGap="22%"
          onMouseMove={(st) => { const i = Number(st?.activeTooltipIndex); setHover(st?.isTooltipActive && Number.isFinite(i) ? i : null); }}
          onMouseLeave={() => setHover(null)}>
          <XAxis dataKey="label" tick={tick} tickLine={false} axisLine={false} tickMargin={10} interval="preserveStartEnd" minTickGap={8} />
          <YAxis yAxisId="change" tick={tick} tickFormatter={money0} tickLine={false} axisLine={false} width={76} tickCount={4} />
          <YAxis yAxisId="worth" orientation="right" tick={tick} tickFormatter={money0} tickLine={false} axisLine={false} width={76} tickCount={4}
            domain={[(min) => (min < 0 ? Math.floor(min * 1.1) : Math.floor(min * 0.9)), (max) => (max < 0 ? 0 : max)]} />
          <Tooltip content={() => null} cursor={false} />
          <Bar yAxisId="change" dataKey="change" radius={[6, 6, 6, 6]} maxBarSize={26} isAnimationActive animationDuration={450}>
            {data.map((m, i) => (
              <Cell key={m.month} fill={(m.change ?? 0) < 0 ? down : up}
                fillOpacity={hover == null ? (m.future ? 0.35 : 0.9) : hover === i ? 1 : 0.2} />
            ))}
          </Bar>
          <Line yAxisId="worth" type="monotone" dataKey="real" stroke={line} strokeWidth={2.5} connectNulls
            dot={({ cx, cy, index }) => <Point key={index} cx={cx} cy={cy} fill={line} ring={surface} />} activeDot={<GlowDot fill={line} ring={surface} pulse />}
            isAnimationActive animationDuration={450} />
          <Line yAxisId="worth" type="monotone" dataKey="ahead" stroke={line} strokeWidth={2} strokeDasharray="5 5" connectNulls
            dot={false} activeDot={<GlowDot fill={line} ring={surface} pulse />} isAnimationActive animationDuration={450} />
        </ComposedChart>
      </ResponsiveContainer>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {[
          ["Added · last 12 months", real.length > 1 ? added : null, true],
          ["Net worth · now", now?.worth],
          ["In 12 months · projected", inYear],
        ].map(([label, v, signed]) => (
          <div key={label} className="flex flex-col gap-0.5">
            <span className="text-xs text-muted">{label}</span>
            <span className={`text-lg font-medium tabular-nums ${signed && v < 0 ? "text-danger" : ""}`}>
              {v == null ? "—" : `${signed && v > 0 ? "+" : signed && v < 0 ? "−" : ""}${money0(signed ? Math.abs(v) : v)}`}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function NetWorthBreakdown({ view }) {
  const { db, visible } = useData();
  const { perMonth, paydown, interest, growth } = useNetWorthChart(view);
  const [open, setOpen] = useState(false);
  const accounts = activeAccounts(db, visible);
  const pots = visible(db.pots);
  const bal = (a) => latestBalance(db.account_balances, a.id)?.balance ?? 0;
  const counted = accounts.filter((a) => inNetWorthView(a, view));
  const pensions = counted.filter((a) => a.type === "pension"), own = counted.filter((a) => !isDebt(a.type) && !isThing(a.type) && a.type !== "pension"), things = counted.filter((a) => isThing(a.type)), debts = counted.filter((a) => isDebt(a.type));
  const potsOwn = pots.filter((p) => !p.held_in && !p.locked), potsIn = pots.filter((p) => p.held_in && !p.locked);
  const leftOut = accounts.filter((a) => !inNetWorthView(a, view));
  const row = (label, value, key, muted) => (
    <li key={key ?? label} className="flex items-center gap-3 py-2 border-b border-separator last:border-0">
      <span className={`flex-1 min-w-0 truncate ${muted ? "text-muted" : ""}`}>{label}</span><span className="tabular-nums whitespace-nowrap">{value}</span>
    </li>);
  const group = (title, items, value, sign = 1) => items.length > 0 && (
    <section className="flex flex-col">
      <h3 className="text-xs font-medium text-muted mb-1 flex justify-between"><span>{title}</span>
        <span className="tabular-nums">{sign < 0 ? "−" : ""}{money(Math.abs(sum(items.map(value))))}</span></h3>
      <ul className="flex flex-col text-sm">{items.map((x) => row(x.name || "Untitled", `${sign < 0 ? "−" : ""}${money(value(x))}`, x.id))}</ul>
    </section>
  );
  const total = (label, value) => (
    <p className="flex justify-between items-center rounded-2xl bg-default px-4 py-3 text-sm font-medium"><span>{label}</span><span className="tabular-nums text-base">{value}</span></p>);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 text-xs font-medium text-accent-ink hover:underline underline-offset-4"><Calculator className="size-3.5" />How it's worked out</button>
      {open && (
        <Modal>
          <Modal.Backdrop isOpen onOpenChange={(o) => !o && setOpen(false)}>
            <Modal.Container>
              <Modal.Dialog className="sm:max-w-lg max-h-[90dvh]">
                <Modal.CloseTrigger />
                <Modal.Header><Modal.Heading>How net worth is worked out</Modal.Heading></Modal.Header>
                <Modal.Body className="flex flex-col gap-6 overflow-y-auto">
                  {group("Accounts", own, bal)}
                  {group("Pots on their own in a bank app", potsOwn, (p) => potBalance(db.pot_entries, p.id))}
                  {group("Pensions", pensions, bal)}
                  {group("Property and vehicles", things, bal)}
                  {group("Debts", debts, bal, -1)}
                  {total("Net worth", money(netWorthNow(db, accounts, pots, view)))}
                  {(leftOut.length > 0 || potsIn.length > 0) && (
                    <section className="flex flex-col">
                      <h3 className="text-xs font-medium text-muted mb-1">Not counted</h3>
                      <ul className="flex flex-col text-sm">
                        {leftOut.map((a) => row(a.name, typeLabel(a.type), a.id, true))}
                        {potsIn.map((p) => row(p.name, `In ${db.accounts.find((a) => a.id === p.held_in)?.name ?? "an account"}`, p.id, true))}
                      </ul>
                      <p className="text-xs text-muted mt-2">
                        {leftOut.some((a) => countsInNetWorth(a)) && "Pensions, property, vehicles, loans and mortgages are only in Everything. "}
                        {leftOut.some((a) => a.type === "current") && "Current accounts are left out unless you switch them on, since their money comes and goes. "}
                        {potsIn.length > 0 && "A pot inside an account is already in that account's balance."}
                      </p>
                    </section>
                  )}
                  <section className="flex flex-col">
                    <h3 className="text-xs font-medium text-muted mb-1">Each month the projection adds</h3>
                    <ul className="flex flex-col text-sm">
                      {row("Savings lines in this month's budget", money(perMonth))}
                      {row("Debts paid off (your monthly payments, or their average fall so far)", money(paydown))}
                      {row("Interest at your savings rates", money(interest))}
                    </ul>
                  </section>
                  {total("A month", `${perMonth + paydown + interest < 0 ? "−" : "+"}${money(Math.abs(perMonth + paydown + interest))}`)}
                  <p className="text-xs text-muted -mt-3">{growth ? `On top, savings, investments and pensions grow by ${growth}% a year (set in Settings).` : "No investment growth is assumed. You can set one in Settings."}</p>
                </Modal.Body>
              </Modal.Dialog>
            </Modal.Container>
          </Modal.Backdrop>
        </Modal>
      )}
    </>
  );
}

export function NetWorthChart({ view, height = 300 }) {
  const { rows, series, perMonth, paydown, growth, interest, hasPlan } = useNetWorthChart(view);
  const yearOn = rows.at(-1)?.projected;
  return (
    <div className="flex flex-col gap-3">
      <NetWorthCombo rows={rows} height={height} />
      <p className="text-xs text-muted">
        {series.length === 1 && <>The line starts today and builds up as you update balances each month. </>}
        {hasPlan ? <>
          Projection adds <span className="text-foreground tabular-nums">{money0(perMonth)}</span> a month of planned savings
          {paydown > 0 && <> and <span className="text-foreground tabular-nums">{money0(paydown)}</span> a month off debts</>}
          {interest > 0 && <>, plus about <span className="text-foreground tabular-nums">{money0(interest)}</span> a month of interest from your savings rates</>}
          {paydown < 0 && <>, less <span className="text-foreground tabular-nums">{money0(-paydown)}</span> a month as debts grow</>}
          {growth ? `, with ${growth}% a year growth` : ", with no investment growth"}.
          {yearOn != null && <> That's about <span className="text-foreground tabular-nums">{money0(yearOn)}</span> in 12 months.</>}
          {view === "everything" && " Property and vehicles stay at the value you last entered."}
          {" "}Set an assumed growth rate in Settings.
        </> : "Add a Savings line to your monthly budget to see a projection."}
      </p>
    </div>
  );
}
