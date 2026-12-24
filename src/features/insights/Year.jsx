import { useState } from "react";
import { ChevronLeft, ChevronRight } from "@gravity-ui/icons";
import { Button } from "@heroui/react";
import { netWorthSeries } from "../../../shared/accounts.js";
import { taxYear } from "../../../shared/allowances.js";
import { lineActual, monthBills, monthTotals } from "../../../shared/budget.js";
import { monthLabel } from "../../../shared/dates.js";
import { money, money0, region, sum } from "../../../shared/format.js";
import { TrackBars } from "../../components/charts/TrackBars.jsx";
import { FilterTabs } from "../../components/FilterTabs.jsx";
import { Dot } from "../../components/Mark.jsx";
import { PageHeader } from "../../components/PageHeader.jsx";
import { Empty, Section } from "../../components/Section.jsx";
import { Stat } from "../../components/Stat.jsx";
import { useData } from "../../data.jsx";
import { usePotColor } from "../../hooks/usePotColor.js";
import { useRemembered } from "../../hooks/useRemembered.js";
import { useShare } from "../budget/useShare.js";

// A year is a list of budget month keys plus a date range, either Jan-Dec or the April tax year.
function yearRange(kind, year) {
  if (kind === "tax") {
    const ty = taxYear(`${year}-06-01`);
    return { label: `Tax year ${ty.label}`, start: ty.start, end: ty.end,
      months: Array.from({ length: 12 }, (_, i) => { const d = new Date(year, 3 + i, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; }) };
  }
  return { label: String(year), start: `${year}-01-01`, end: `${year}-12-31`,
    months: Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`) };
}

export function Year({ tabs }) {
  const { db, visible } = useData();
  const colorOf = usePotColor();
  const share = useShare();
  const [stored, setKind] = useRemembered("review-kind", { value: "calendar" });
  const kind = region().uk ? stored : { value: "calendar" }; // tax years are UK-only
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(kind.value === "tax" ? taxYear().start.slice(0, 4) * 1 : thisYear);
  const yr = yearRange(kind.value, year);
  const months = yr.months.filter((m) => db.budget_months.some((b) => b.id === m));
  const notes = db.budget_months.filter((b) => yr.months.includes(b.id) && b.notes?.trim()).sort((a, b) => a.id.localeCompare(b.id));

  // money in, out and saved, from the monthly budgets (actuals where filled in, plan otherwise)
  const per = months.map((m) => {
    const t = monthTotals(db, visible, m, share);
    const lines = visible(db.budget_lines.filter((l) => l.month === m));
    const val = (l) => (lineActual(db, l) ?? Number(l.planned)) * share(l, m);
    const saved = sum(lines.filter((l) => l.grp === "savings").map(val));
    const spent = sum(lines.filter((l) => l.grp === "needs" || l.grp === "wants").map(val))
      + monthBills(db, visible, m, share).actual;
    return { m, label: monthLabel(m, true), income: t.income, spent, saved };
  });
  const income = sum(per, "income"), spent = sum(per, "spent"), saved = sum(per, "saved");

  const nw = netWorthSeries(visible(db.accounts), db.account_balances, visible(db.pots), db.pot_entries);
  const before = nw.filter((p) => p.date < yr.start).at(-1) ?? nw.find((p) => p.date >= yr.start && p.date <= yr.end);
  const after = nw.filter((p) => p.date <= yr.end).at(-1);
  const nwChange = before && after && after !== before ? after.value - before.value : null;

  const byName = {};
  for (const m of months) for (const l of visible(db.budget_lines.filter((x) => x.month === m && (x.grp === "needs" || x.grp === "wants")))) {
    byName[l.name || "Untitled"] = (byName[l.name || "Untitled"] || 0) + (lineActual(db, l) ?? Number(l.planned)) * share(l, m);
  }
  byName["Bills & subscriptions"] = sum(months.map((m) => monthBills(db, visible, m, share).actual));
  const top = Object.entries(byName).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const topMax = top[0]?.[1] || 1;

  const pricier = db.bill_payments
    .filter((p) => p.status === "paid" && p.due_date >= yr.start && p.due_date <= yr.end)
    .map((p) => ({ p, bill: db.bills.find((b) => b.id === p.bill_id) }))
    .filter(({ p, bill }) => bill && Number(p.amount) > Number(bill.amount) + 0.005)
    .sort((a, b) => (b.p.amount - b.bill.amount) - (a.p.amount - a.bill.amount)).slice(0, 5);

  const pots = visible(db.pots).map((p) => ({ p, added: sum(db.pot_entries.filter((e) => e.pot_id === p.id && e.date >= yr.start && e.date <= yr.end && e.amount > 0), "amount") }))
    .filter((x) => x.added > 0).sort((a, b) => b.added - a.added);
  const goalsDone = db.goals.filter((g) => g.done).length;

  return (
    <>
      <PageHeader title="Insights" description="How the year went, from your monthly budgets, balances and pots">
        {region().uk && <FilterTabs label="Year type" value={kind.value} onChange={(value) => {
          setKind({ value });
          setYear(value === "tax" ? taxYear().start.slice(0, 4) * 1 : thisYear);
        }} options={[["calendar", "Calendar year"], ["tax", "Tax year"]]} />}
        <div className="flex items-center justify-center gap-1 w-full sm:w-auto">
          <Button isIconOnly variant="ghost" aria-label="Previous year" onPress={() => setYear(year - 1)}><ChevronLeft className="size-4" /></Button>
          <span className="w-36 text-center font-medium">{yr.label}</span>
          <Button isIconOnly variant="ghost" aria-label="Next year" onPress={() => setYear(year + 1)}><ChevronRight className="size-4" /></Button>
        </div>
      </PageHeader>
      <div className="mb-6 flex">{tabs}</div>

      {months.length === 0 && !nwChange ? (
        <Empty title={`Nothing recorded for ${yr.label} yet`}>Once you've a few monthly budgets in this year, the review fills in here.</Empty>
      ) : (
        <div className="flex flex-col gap-6">
          <div className="stat-row grid grid-cols-2 lg:grid-cols-4 gap-6">
            <Stat label="Net worth change" value={nwChange == null ? "—" : `${nwChange >= 0 ? "+" : "−"}${money0(Math.abs(nwChange))}`}
              tone={nwChange == null ? undefined : nwChange >= 0 ? "good" : "bad"}
              hint={before && after ? `${money0(before.value)} to ${money0(after.value)}` : "Update balances to see this"} />
            <Stat label="Income" value={money0(income)} hint={`${months.length} month${months.length === 1 ? "" : "s"} budgeted`} />
            <Stat label="Spent" value={money0(spent)} hint="Needs, wants and bills" />
            <Stat label="Saved" value={money0(saved)} hint={income > 0 ? `${Math.round((saved / income) * 100)}% of income saved` : undefined} />
          </div>

          {per.length > 1 && (
            <Section title="Month by month" description="How much of each month's income went on spending, and what you saved on top. Red is where the two come to more than the income. Actuals where you filled them in, otherwise the plan">
              <TrackBars data={per} height={280} valueKey="spent" trackKey="income" title={`Spent in ${per.length} months`}
                valueLabel="Spent" trackLabel="Income" savedKey="saved" />
            </Section>
          )}

          <div className="grid gap-6 lg:grid-cols-2">
            <Section title="Where the money went" className="h-full">
              {top.length === 0 ? <p className="text-sm text-muted">Nothing spent yet</p> : (
                <ul className="flex flex-col gap-3">
                  {top.map(([name, v]) => (
                    <li key={name} className="flex flex-col gap-1.5">
                      <div className="flex justify-between gap-3 text-sm"><span className="truncate">{name}</span><span className="tabular-nums">{money0(v)}</span></div>
                      <div className="h-1.5 rounded-full bg-default overflow-hidden">
                        <div className="h-full rounded-full bg-accent" style={{ width: `${(v / topMax) * 100}%` }} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
            <Section title="Savings pots" meta={goalsDone ? `${goalsDone} goal${goalsDone === 1 ? "" : "s"} marked done` : undefined} className="h-full">
              {pots.length === 0 ? <p className="text-sm text-muted">Nothing added to pots in this year</p> : (
                <ul className="flex flex-col">
                  {pots.map(({ p, added }) => (
                    <li key={p.id} className="flex justify-between gap-3 py-2 border-b border-separator last:border-0 text-sm">
                      <span className="flex items-center gap-2"><Dot color={colorOf(p)} />{p.name}</span>
                      <span className="tabular-nums">+{money0(added)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
          </div>

          {notes.length > 0 && (
            <Section title="Notes">
              <ul className="flex flex-col">
                {notes.map((n) => (
                  <li key={n.id} className="grid grid-cols-[7rem_1fr] gap-3 py-2 border-b border-separator last:border-0 text-sm">
                    <span className="text-muted">{monthLabel(n.id)}</span>
                    <span className="whitespace-pre-line">{n.notes}</span>
                  </li>
                ))}
              </ul>
            </Section>
          )}

          {pricier.length > 0 && (
            <Section title="Bills that cost more than expected" description="From the amounts you ticked off in the weekly check-in">
              <ul className="flex flex-col">
                {pricier.map(({ p, bill }) => (
                  <li key={p.id} className="flex justify-between gap-3 py-2 border-b border-separator last:border-0 text-sm">
                    <span>{bill.name}</span>
                    <span className="tabular-nums">{money(p.amount)} <span className="text-danger text-xs">+{money(p.amount - bill.amount)}</span></span>
                  </li>
                ))}
              </ul>
            </Section>
          )}
        </div>
      )}
    </>
  );
}
