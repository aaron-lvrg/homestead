import { useState } from "react";
import { Button, Input, Modal } from "@heroui/react";
import { Calculator, Percent, Plus } from "@gravity-ui/icons";
import { useSearchParams } from "react-router-dom";
import { AllowancesModal } from "./Allowances.jsx";
import { BalanceField, BalanceHistory, Popup, saveBalance } from "../balances.jsx";
import { Bar, Cell, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useData } from "../data.jsx";
import { ACCOUNT_TYPES, currencySymbol, region, countsInNetWorth, inNetWorthView, isFixedWorth, monthLabel, potBalance, dateLabel, debtPaydown, inPeriod, money, money0, isDebt, isoDate, latestBalance, monthKey, monthlyNetWorth, netWorthSeries, projectNetWorth, sum } from "../calc.js";
import { DataTable, Empty, Field, FilterTabs, FormModal, GlowDot, Headline, Meta, OwnerChip, PageHeader, Point, Section, SelectField, Stat, confirmDelete, useResolvedColors, sortRows, useEditor, useOwnerOptions, useRemembered } from "../ui.jsx";

const typeLabel = (id) => ACCOUNT_TYPES.find((t) => t.id === id)?.label ?? id;
const isThing = (type) => type === "property" || type === "vehicle"; // worth something, but not money in an account

// Net worth history plus the planned path and a 12-month projection, with the assumptions behind it.
// view: "savings" or "everything" (see inNetWorthView in calc.js).
export function useNetWorthChart(view) {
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
function SavingPanel({ view }) {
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
  const [up, down, line, surface] = useResolvedColors(["var(--color-success)", "var(--color-danger)", "var(--color-accent)", "var(--color-surface)"]);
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

// "How it's worked out": today's figure line by line, then what the projection adds each month. Opens as a sheet.
function NetWorthBreakdown({ view }) {
  const { db, visible } = useData();
  const { perMonth, paydown, interest, growth } = useNetWorthChart(view);
  const [open, setOpen] = useState(false);
  const accounts = activeAccounts(db, visible);
  const pots = visible(db.pots);
  const bal = (a) => latestBalance(db.account_balances, a.id)?.balance ?? 0;
  const counted = accounts.filter((a) => inNetWorthView(a, view));
  const own = counted.filter((a) => !isDebt(a.type) && !isThing(a.type)), things = counted.filter((a) => isThing(a.type)), debts = counted.filter((a) => isDebt(a.type));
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

export { activeAccounts, netWorthNow, ownPotsTotal } from "../money.js";
import { fixedWorth, netWorthParts, savingsInterest } from "../money.js";
import { activeAccounts, netWorthNow, ownPotsTotal } from "../money.js";

// Everything view: the savings figure plus each kind of thing owned or owed, adding up to the total.
function PartsPanel({ parts, total }) {
  const amount = (v) => <span className={`tabular-nums whitespace-nowrap ${v < 0 ? "text-danger" : ""}`}>{money(v)}</span>;
  return (
    <Section title="What makes it up" description="Savings is the same figure as the Savings view. A car or house isn't linked to the loan that paid for it: each counts on its own">
      <ul className="flex flex-col">
        {parts.map((p) => (
          <li key={p.id} className="flex flex-col gap-1 py-2 border-b border-separator text-sm">
            <span className="flex items-center justify-between gap-3"><span>{p.label}</span>{amount(p.value)}</span>
            {p.accounts.map((a) => (
              <span key={a.id} className="flex items-center justify-between gap-3 pl-4 text-xs text-muted">
                <span className="flex items-center gap-2 min-w-0"><span className="truncate">{a.name || "Untitled"}</span><OwnerChip owner={a.owner} /></span>
                <span className="tabular-nums whitespace-nowrap">{money(a.value)}</span>
              </span>
            ))}
          </li>
        ))}
        <li className="flex items-center justify-between gap-3 pt-3 text-sm font-medium"><span>Net worth</span>{amount(total)}</li>
      </ul>
      {parts.length === 1 && <p className="text-sm text-muted">Add a pension, property, vehicle, mortgage or loan with <span className="text-foreground">Add account</span> and it shows up here.</p>}
    </Section>
  );
}

export default function Accounts() {
  const { db, create, update, remove, visible } = useData();
  const ed = useEditor();
  const [{ view }, setView] = useRemembered("net-worth-view", { view: "savings" });
  const full = view === "everything";
  const [pickedType, setPickedType] = useState(null); // the type chosen in the open form, for the fields that go with it
  const type = pickedType ?? ed.editing?.type ?? "current";
  const openForm = (a) => { setPickedType(null); ed.open(a); };
  const [updating, setUpdating] = useState(false);
  const [history, setHistory] = useState(null); // the account whose past balances are open
  // the allowances pop-up is in the address (?allowances=1) so the old Allowances link still lands on it
  const [params, setParams] = useSearchParams();
  const owners = useOwnerOptions();
  const accounts = activeAccounts(db, visible);
  const all = visible(db.accounts);
  const pots = visible(db.pots);
  const series = netWorthSeries(all, db.account_balances, pots, db.pot_entries, view);
  const bal = (a) => latestBalance(db.account_balances, a.id);
  const counted = accounts.filter((a) => inNetWorthView(a, view));
  const inOwnPots = ownPotsTotal(db, pots);
  const assets = sum(counted.filter((a) => !isDebt(a.type)).map((a) => bal(a)?.balance ?? 0)) + inOwnPots;
  const debts = sum(counted.filter((a) => isDebt(a.type)).map((a) => bal(a)?.balance ?? 0));
  const leftOut = accounts.filter((a) => !countsInNetWorth(a));
  const onlyFull = accounts.filter((a) => inNetWorthView(a, "everything") && !inNetWorthView(a, "savings"));
  const prev = series.at(-2);
  const change = prev ? assets - debts - prev.value : null;

  const saveAccount = async ({ opening, balance, how, ...v }) => {
    const data = { ...v, archived: v.archived === "yes", in_net_worth: { yes: true, no: false }[v.in_net_worth] ?? null };
    for (const k of ["apr", "payment"]) if (k in v) data[k] = v[k] === "" ? null : Number(v[k]); // only asked for some types
    if (ed.editing.id) {
      await update("accounts", ed.editing.id, data);
      return saveBalance({ create, update }, ed.editing.id, bal(ed.editing), { balance, how });
    }
    const acc = await create("accounts", data);
    if (acc) await create("account_balances", { account_id: acc.id, balance: opening, date: isoDate() });
  };

  const [sort, setSort] = useRemembered("accounts", { column: "balance", direction: "descending" });
  // money in pots that physically sits inside this account
  const heldIn = (a) => sum(db.pots.filter((p) => p.held_in === a.id).map((p) => potBalance(db.pot_entries, p.id)));
  const rows = sortRows(accounts, sort, {
    name: (a) => a.name.toLowerCase(),
    type: (a) => ACCOUNT_TYPES.findIndex((t) => t.id === a.type),
    updated: (a) => bal(a)?.date ?? "",
    balance: (a) => (isDebt(a.type) ? -1 : 1) * (bal(a)?.balance ?? 0),
  });

  const saveBalances = async ({ date, ...v }) => {
    for (const a of accounts) {
      const raw = v[a.id];
      if (raw !== "" && raw != null) await create("account_balances", { account_id: a.id, balance: Number(raw), date });
    }
  };

  return (
    <>
      <PageHeader title="Net worth"
        description="Savings is your savings, ISAs and investments minus credit cards. Everything adds pensions, property and vehicles, minus loans and mortgages. Current accounts are left out, because that's this month's money. Update balances once a month, ideally the day before payday.">
        {accounts.length > 0 && <Button onPress={() => setUpdating(true)}>Update balances</Button>}
        {region().uk && db.accounts.some((a) => ["isa", "lisa", "pension"].includes(a.type) && !a.archived) && (
          <Button variant="secondary" onPress={() => setParams({ allowances: "1" })}><Percent className="size-4" />Allowances</Button>
        )}
        <Button variant="secondary" onPress={() => openForm()}><Plus className="size-4" />Add account</Button>
      </PageHeader>

      {accounts.length === 0 ? (
        <Empty title="No accounts yet" action={<Button onPress={() => openForm()}>Add an account</Button>}>
          Add current accounts, savings, ISAs and pensions, plus any property, vehicles, credit cards, loans or mortgage. Debts count against your net worth.
        </Empty>
      ) : (
        <div className="flex flex-col gap-6">
          <FilterTabs label="Net worth shows" value={view} onChange={(v) => setView({ view: v })} options={[["savings", "Savings"], ["everything", "Everything"]]} />
          <div className="stat-row grid grid-cols-2 lg:grid-cols-4 gap-6">
            <Stat label={full ? "Net worth, everything" : "Net worth, savings"} value={money(assets - debts)}
              hint={<>{assets < debts && <span className="block text-danger mb-1">You owe more than you own</span>}<NetWorthBreakdown view={view} /></>} />
            <Stat label="Since previous update" value={change == null ? "—" : `${change >= 0 ? "+" : "−"}${money(Math.abs(change))}`}
              tone={change == null ? undefined : change >= 0 ? "good" : "bad"} hint={prev && `vs ${dateLabel(prev.date)}`} />
            <Stat label={full ? "What you own" : "Savings & investments"} value={money(assets)}
              hint={[inOwnPots > 0 && `Includes ${money0(inOwnPots)} in bank-app pots`,
                leftOut.length && `not ${leftOut.length} current account${leftOut.length === 1 ? "" : "s"}`].filter(Boolean).join(", ") || undefined} />
            <Stat label="What you owe" value={money(debts)} hint={!full && onlyFull.some((a) => isDebt(a.type)) ? "Loans and mortgages are in Everything" : undefined} />
          </div>
          {full && <PartsPanel parts={netWorthParts(db, accounts, pots)} total={netWorthNow(db, accounts, pots, view)} />}
          {series.length > 0 && (
            <Section title="Over time">
              <NetWorthChart view={view} />
            </Section>
          )}
          <Section title="Accounts" description="Click an account to change its balance, edit, close or delete it. Click a column heading to sort">
            <DataTable label="Accounts" rows={rows} sort={sort} onSort={setSort} onRowAction={openForm}
              columns={[
                { id: "name", label: "Account" },
                { id: "type", label: "Type", hideOnMobile: true },
                { id: "updated", label: "Updated", hideOnMobile: true },
                { id: "balance", label: "Balance", align: "right" },
              ]}
              renderCell={(a, col) => {
                const b = bal(a);
                return ({
                  name: (
                    <span className="flex flex-col gap-1 min-w-0">
                      <span className="text-sm font-medium truncate">{a.name}</span>
                      <Meta><span className="sm:hidden">{typeLabel(a.type)}</span><OwnerChip owner={a.owner} />{!countsInNetWorth(a) ? "Not in net worth" : !inNetWorthView(a, view) && "Only in Everything"}
                        {heldIn(a) > 0 && <span className={heldIn(a) > (b?.balance ?? 0) ? "text-warning" : ""}>
                          {money0(heldIn(a))} set aside in pots{heldIn(a) > (b?.balance ?? 0) ? ", more than it holds" : ""}</span>}</Meta>
                    </span>
                  ),
                  type: <span className="text-sm text-muted">{typeLabel(a.type)}</span>,
                  updated: <span className={`text-xs tabular-nums ${b && inPeriod(b.date, monthKey()) ? "text-muted" : "text-warning"}`}>{b ? dateLabel(b.date) : "Never"}</span>,
                  balance: <span className="text-sm font-medium tabular-nums whitespace-nowrap">{isDebt(a.type) && "−"}{money(b?.balance ?? 0)}</span>,
                })[col];
              }} />
          </Section>
          {/* what feeds the projection. Debts and Allowances have their own pages under Net worth */}
          <SavingPanel view={view} />
        </div>
      )}

      {ed.isOpen && (
        <FormModal isOpen onClose={ed.close} title={ed.editing.id ? "Edit account" : "Add account"} numbers={["opening"]}
          onSubmit={saveAccount}
          onDelete={ed.editing.id && (async () => (await confirmDelete(`Delete ${ed.editing.name}?`,
            "This removes the account and all its balance history. To keep the history, set its status to Closed instead."))
            && remove("accounts", ed.editing.id).then(() => true))}>
          <Field label="Name" name="name" required defaultValue={ed.editing.name} placeholder="e.g. Monzo joint" />
          <div className="grid grid-cols-2 gap-3">
            <SelectField label="Type" name="type" defaultValue={ed.editing.type || "current"} onChange={setPickedType} options={ACCOUNT_TYPES.filter((t) => region().uk || !["isa", "lisa"].includes(t.id) || t.id === ed.editing.type)} />
            <SelectField label="Whose" name="owner" defaultValue={ed.editing.owner || "joint"} options={owners} />
          </div>
          {ed.editing.id && (
            <div className="flex flex-col gap-2">
              <BalanceField label={isThing(type) ? "What it's worth now" : isDebt(type) ? "What you owe now" : "Balance now"} last={bal(ed.editing)} debt={isDebt(type)} />
              <button type="button" onClick={() => { setHistory(ed.editing); ed.close(); }} className="self-start text-xs font-medium text-accent-ink hover:underline underline-offset-4">Past balances</button>
            </div>
          )}
          {!isThing(type) && <Field label="Interest rate (% a year)" name="apr" type="number" min="0" step="0.01" defaultValue={ed.editing.apr ?? ""}
            hint={isDebt(type) ? "The APR. Put 0 if it's interest-free" : "The AER, used in the net worth projection"} />}
          {isDebt(type) && <Field label={`Monthly payment (${currencySymbol()})`} name="payment" type="number" min="0" defaultValue={ed.editing.payment ?? ""}
            hint="What you pay off each month, for the projection and the Debts page. It doesn't lower the balance by itself" />}
          {!ed.editing.id && <Field label={`${isThing(type) ? "What it's worth now" : isDebt(type) ? "What you owe now" : "Current balance"} (${currencySymbol()})`} name="opening" type="number" required
            hint={isDebt(type) ? "Enter it as a positive number." : isThing(type) ? "The full value. Add any loan or mortgage on it as its own account." : undefined} />}
          <SelectField label="Count in net worth" name="in_net_worth"
            defaultValue={ed.editing.in_net_worth == null ? "auto" : ed.editing.in_net_worth ? "yes" : "no"}
            options={[{ id: "auto", label: `Automatic (${type === "current" ? "left out" : inNetWorthView({ type }, "savings") ? "in Savings and Everything" : "only in Everything"})` }, { id: "yes", label: "Yes, in Savings and Everything" }, { id: "no", label: "No, leave it out" }]} />
          {ed.editing.id && <SelectField label="Status" name="archived" defaultValue={ed.editing.archived ? "yes" : "no"}
            options={[{ id: "no", label: "Open" }, { id: "yes", label: "Closed (hide, keep history)" }]} />}
        </FormModal>
      )}

      {params.get("allowances") && region().uk && <AllowancesModal onClose={() => setParams({}, { replace: true })} />}
      {history && <Popup title={`${history.name}: past balances`} wide onClose={() => setHistory(null)}><BalanceHistory account={history} /></Popup>}
      {updating && (
        <FormModal isOpen onClose={() => setUpdating(false)} title="Update balances" submitLabel="Save balances" onSubmit={saveBalances}>
          <p className="text-sm text-muted">
            Each account starts at its last balance, so only change the ones that moved and save. Clear a box to skip that account.
          </p>
          <Field label="Date" name="date" type="date" required defaultValue={isoDate()} />
          <div className="flex flex-col gap-3">
            {accounts.map((a) => <BalanceRow key={a.id} account={a} last={bal(a)} />)}
          </div>
        </FormModal>
      )}
    </>
  );
}

// One account in "Update balances": prefilled with the last balance, with a one-click way back to it.
function BalanceRow({ account, last }) {
  const lastValue = last ? String(last.balance) : "";
  const [value, setValue] = useState(lastValue);
  const changed = value !== lastValue;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_8rem] gap-x-3 gap-y-1 items-center">
      <label htmlFor={`bal-${account.id}`} className="text-sm min-w-0">
        <span className="block truncate font-medium">{account.name}{isDebt(account.type) ? " (owed)" : ""}</span>
        <span className="block text-xs text-muted">
          {!last ? "No balance yet"
            : changed
              ? <>Was {money(last.balance)} · <button type="button" className="underline underline-offset-2 hover:text-foreground" onClick={() => setValue(lastValue)}>No change</button></>
              : <>No change since {dateLabel(last.date)}</>}
        </span>
      </label>
      <Input id={`bal-${account.id}`} name={account.id} type="number" step="0.01" inputMode="decimal" placeholder={`${currencySymbol()} skip`}
        value={value} onChange={(e) => setValue(e.target.value)} className={`tabular-nums ${changed ? "" : "text-muted"}`} />
    </div>
  );
}
