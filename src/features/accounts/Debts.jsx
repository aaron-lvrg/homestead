import { useState } from "react";
import { Link } from "react-router-dom";
import { ChartLine, Pencil } from "@gravity-ui/icons";
import { Button, Card } from "@heroui/react";
import { isDebt, latestBalance } from "../../../shared/accounts.js";
import { addMonths, dateLabel, monthLabel } from "../../../shared/dates.js";
import { accountPaydown, debtSchedule, payoff } from "../../../shared/debts.js";
import { currencySymbol, money, money0, sum } from "../../../shared/format.js";
import { monthKey } from "../../../shared/paydays.js";
import { TrendChart } from "../../components/charts/TrendChart.jsx";
import { CommitInput } from "../../components/fields.jsx";
import { PageHeader } from "../../components/PageHeader.jsx";
import { OwnerChip } from "../../components/people.jsx";
import { Pickable } from "../../components/PickTotal.jsx";
import { Empty, Section } from "../../components/Section.jsx";
import { Amount, Stat } from "../../components/Stat.jsx";
import { useData } from "../../data.jsx";
import { BalanceHistory, EditBalance, Popup } from "./balances.jsx";

const when = (months) => (months === 0 ? "Paid off" : `${monthLabel(addMonths(monthKey(), months), true)} (${months} month${months === 1 ? "" : "s"})`);

function DebtPlan({ account }) {
  const { db, update } = useData();
  const [extra, setExtra] = useState(0);
  const owed = Number(latestBalance(db.account_balances, account.id)?.balance ?? 0);
  const trend = accountPaydown(db.account_balances, account.id);
  const payment = account.payment != null ? Number(account.payment) : trend;
  const now = payoff(owed, payment, account.apr);
  const faster = extra > 0 ? payoff(owed, payment + extra, account.apr) : null;

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted"><span className="text-foreground font-medium tabular-nums">{money(owed)}</span> owed</p>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <label className="flex flex-col gap-1 text-xs text-muted">
          Paying each month
          <CommitInput label={`${account.name} monthly payment`} type="number" prefix={currencySymbol()} value={account.payment}
            placeholder={trend ? String(Math.round(trend)) : ""} onCommit={(v) => update("accounts", account.id, { payment: v })} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted">
          Interest (APR %)
          <CommitInput label={`${account.name} APR`} type="number" value={account.apr} placeholder="0"
            onCommit={(v) => update("accounts", account.id, { apr: v })} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted">
          What if we paid extra
          <CommitInput label={`Extra payment for ${account.name}`} type="number" prefix={currencySymbol()} value={extra || null} placeholder="0"
            onCommit={(v) => setExtra(Math.max(0, v || 0))} />
        </label>
      </div>
      <p className="text-sm">
        {owed <= 0 ? "Paid off" : !now
          ? <span className="text-danger">At {money(payment)} a month this never clears{account.apr ? ", because the payment doesn't cover the interest" : ""}. Set the monthly payment above.</span>
          : <>Clear by <span className="font-medium">{when(now.months)}</span>
              {now.interest > 0 && <span className="text-muted">, paying about {money0(now.interest)} interest</span>}
              {account.payment == null && trend > 0 && <span className="text-muted"> (based on how fast it's been falling)</span>}.</>}
      </p>
      {faster && now && (
        <p className="text-sm rounded-2xl bg-default px-3 py-2">
          With {money0(extra)} extra a month: clear by <span className="font-medium">{when(faster.months)}</span>,{" "}
          <span className="text-success">{now.months - faster.months} month{now.months - faster.months === 1 ? "" : "s"} sooner</span>
          {now.interest - faster.interest > 0.5 && <> and <span className="text-success">{money0(now.interest - faster.interest)} less interest</span></>}.
        </p>
      )}
    </div>
  );
}

function DebtCard({ debt }) {
  const { db } = useData();
  const [open, setOpen] = useState(null); // "history" | "plan" | "balance"
  const { account: a, owed, payment, plan } = debt;
  const first = db.account_balances.filter((b) => b.account_id === a.id).sort((x, y) => x.date.localeCompare(y.date))[0];
  const start = Math.max(owed, Number(first?.balance ?? owed));
  const paid = start > 0 ? (start - owed) / start : 0;
  const bills = db.bills.filter((b) => b.debt_id === a.id && b.active);
  return (
    <Card className="p-5 gap-4">
      <Card.Header className="flex-row items-start justify-between gap-2">
        <div className="min-w-0">
          <Card.Title className="truncate text-[15px] font-medium">{a.name}</Card.Title>
          <div className="mt-1"><OwnerChip owner={a.owner} /></div>
        </div>
        <span className="flex gap-1">
          <Button size="sm" variant="ghost" onPress={() => setOpen("history")}><ChartLine className="size-4" />History</Button>
          <Button size="sm" variant="ghost" onPress={() => setOpen("plan")}>Plan</Button>
        </span>
      </Card.Header>
      <Card.Content className="gap-4">
        <div className="flex items-center gap-1">
          <p className="figure"><Pickable id={`debt:${a.id}`} name={a.name} amount={owed}><Amount>{money(owed)}</Amount></Pickable> <span className="text-sm text-muted font-normal">owed</span></p>
          <Button isIconOnly size="sm" variant="ghost" className="text-muted" aria-label={`Change what you owe on ${a.name}`} onPress={() => setOpen("balance")}><Pencil className="size-3.5" /></Button>
        </div>
        {start > 0 && (
          <div className="flex flex-col gap-1.5">
            <div className="flex justify-between text-xs text-muted">
              <span>Paid off since {first ? dateLabel(first.date) : "the start"}</span>
              <span className="tabular-nums">{Math.round(paid * 100)}% of {money0(start)}</span>
            </div>
            <div className="h-2 rounded-full bg-default overflow-hidden" role="progressbar" aria-label={`${a.name} paid off`}
              aria-valuenow={Math.round(paid * 100)} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-full rounded-full bg-success transition-[width] duration-500" style={{ width: `${paid * 100}%` }} />
            </div>
          </div>
        )}
        <p className="text-sm">
          {owed <= 0 ? <span className="text-success font-medium">Paid off</span> : !plan
            ? <span className="text-danger">Won't clear at {money(payment)} a month. Open Plan to set the payment</span>
            : <>Clear by <span className="font-medium">{when(plan.months)}</span>
                <span className="text-muted"> · {money0(payment)} a month{plan.interest > 0 ? ` · ${money0(plan.interest)} interest to go` : ""}</span></>}
        </p>
        {bills.length > 0 && <p className="text-xs text-muted">Goes down when you tick {bills.map((b) => `${b.name} (${money(b.amount)})`).join(" and ")}</p>}
      </Card.Content>
      {open === "history" && <Popup title={`${a.name} history`} wide onClose={() => setOpen(null)}><BalanceHistory account={a} schedule={debt.schedule} /></Popup>}
      {open === "balance" && <EditBalance account={a} onClose={() => setOpen(null)} />}
      {open === "plan" && <Popup title={`${a.name}: paying it off`} onClose={() => setOpen(null)}><DebtPlan account={a} /></Popup>}
    </Card>
  );
}

// Each debt's balance, monthly payment (set, or how fast it's been falling) and payoff.
function useDebts() {
  const { db, visible } = useData();
  return visible(db.accounts).filter((a) => isDebt(a.type) && !a.archived).map((a) => {
    const owed = Number(latestBalance(db.account_balances, a.id)?.balance ?? 0);
    const payment = a.payment != null ? Number(a.payment) : accountPaydown(db.account_balances, a.id);
    return { account: a, owed, payment, plan: payoff(owed, payment, a.apr), schedule: debtSchedule(owed, payment, a.apr) };
  });
}

// Total owed over time: what it's been (from balance updates) and, dashed, how it comes down at today's payments.
function OwedChart({ debts }) {
  const { db } = useData();
  const ids = new Set(debts.map((d) => d.account.id));
  const latest = {};
  const history = [];
  for (const b of db.account_balances.filter((b) => ids.has(b.account_id)).sort((x, y) => (x.date + x.created_at).localeCompare(y.date + y.created_at))) {
    latest[b.account_id] = Number(b.balance);
    const value = sum(Object.values(latest));
    if (history.at(-1)?.date === b.date) history.at(-1).value = value; else history.push({ date: b.date, value });
  }
  const months = Math.max(0, ...debts.map((d) => d.schedule.length));
  const start = monthKey();
  const ahead = Array.from({ length: Math.min(months, 120) }, (_, i) => ({
    date: `${addMonths(start, i + 1)}-28`,
    ahead: sum(debts.map((d) => d.schedule[i] ?? (d.schedule.length ? 0 : d.owed))),
  }));
  if (history.length) history.at(-1).ahead = history.at(-1).value;
  const data = [...history, ...ahead];
  if (data.length < 2) return null;
  return (
    <Section title="Owed over time" description="What you've owed, and how it comes down at your current payments">
      <TrendChart data={data} height={240} headline="Owed now" markLast lowerIsBetter series={[
        { key: "value", label: "Owed", color: "var(--color-danger)" },
        { key: "ahead", label: "At current payments", color: "var(--color-danger)", dashed: true },
      ]} />
    </Section>
  );
}

export default function Debts() {
  const debts = useDebts();
  if (debts.length === 0) return (
    <>
      <PageHeader title="Debts" description="Loans, credit cards and mortgages, and when each one clears" />
      <Empty title="No debts to pay off">Add a credit card, loan or mortgage on the <Link to="/accounts" className="underline underline-offset-2">Net worth</Link> page and it shows up here.</Empty>
    </>
  );
  const owed = sum(debts, "owed");
  const paying = sum(debts.filter((d) => d.owed > 0), "payment");
  const never = debts.some((d) => d.owed > 0 && !d.plan);
  const last = Math.max(0, ...debts.map((d) => d.plan?.months ?? 0));
  const interest = sum(debts.map((d) => d.plan?.interest ?? 0));
  return (
    <>
      <PageHeader title="Debts" description="When each debt clears at your current payments, and what paying a bit extra would save" />
      <div className="flex flex-col gap-6">
        <div className="stat-row grid grid-cols-2 lg:grid-cols-4 gap-6">
          <Stat label="Owed" value={money0(owed)} hint={`${debts.length} debt${debts.length === 1 ? "" : "s"}`} />
          <Stat label="Paying each month" value={money0(paying)} />
          <Stat label="Debt-free" value={never ? "Not yet" : last ? monthLabel(addMonths(monthKey(), last), true) : "Now"}
            hint={never ? "One won't clear at its payment" : last ? `${last} month${last === 1 ? "" : "s"} away` : undefined} tone={never ? "bad" : undefined} />
          <Stat label="Interest still to pay" value={money0(interest)} hint="At current payments and rates" />
        </div>
        <OwedChart debts={debts} />
        <div className="grid gap-6 md:grid-cols-2">
          {debts.map((d) => <DebtCard key={d.account.id} debt={d} />)}
        </div>
      </div>
    </>
  );
}
