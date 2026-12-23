import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Button, Card, Input, ProgressBar, toast } from "@heroui/react";
import { Check, ChevronDown, ChevronLeft, ChevronRight, CircleCheckFill, Plus, TrashBin, Xmark } from "@gravity-ui/icons";
import { useData } from "../data.jsx";
import { isDebt, latestBalance, potPace, currencySymbol, parseBankCsv, region, addMonths, inPeriod, isCalendarMonths, periodKeyFor, periodLabel, periodRange, dateLabel, daysBetween, dueDatesInMonth, money, isoDate, checkinDayName, checkinWeekStart, monthKey, monthLabel, sum, weeksLeft } from "../calc.js";
import { Amount, Empty, OwnerChip, PageHeader, Section, Tick, useRemembered, Reveal } from "../ui.jsx";
import { LineActions, paymentFor, useStartMonth } from "./Budget.jsx";
import { LeftoverSection } from "./Payday.jsx";
import { pendingTopups } from "./Pots.jsx";
import { balanceCheck } from "../money.js";

// Weekly routine (on the check-in day, Friday by default): go through the week's transactions together and log them against the flexible lines.
export const CHECKIN_KEY = "checkin-last";
export const checkedInThisWeek = (setting, today = isoDate()) => (setting(CHECKIN_KEY, "") || "") >= checkinWeekStart(today);

// Bills due in the last five weeks that haven't been confirmed yet (carried over until you do),
// plus the ones confirmed during this check-in week so you can see and undo them.
// ponytail: 35-day lookback keeps old unticked bills from piling up forever; widen it if you skip check-ins for months
export function billsToConfirm(db, visible, today = isoDate()) {
  const since = checkinWeekStart(today);
  const key = periodKeyFor(today);
  return visible(db.bills).filter((b) => b.active)
    .flatMap((b) => [...dueDatesInMonth(b, addMonths(key, -1)), ...dueDatesInMonth(b, key)]
      .filter((d) => d <= today && daysBetween(d, today) <= 35)
      .map((date) => ({ bill: b, date, payment: paymentFor(db, b.id, date) })))
    .filter((i) => !i.payment || i.payment.created_at.slice(0, 10) >= since)
    .sort((a, b) => a.date.localeCompare(b.date));
}

// One line per bill: tap the circle once it's in the bank (tap again to undo), type over the amount if it was different,
// or say it didn't come out from the ⋯ menu.
const untickToasts = new Map(); // "bill/date" -> its open "unticked" message, closed if the bill is ticked again
function BillRow({ item, since }) {
  const { db, create, update, drop } = useData();
  const { bill, date, payment } = item;
  const [amount, setAmount] = useState(Number(bill.amount).toFixed(2));
  const key = `${bill.id}/${date}`;
  const confirm = (status) => {
    if (untickToasts.has(key)) toast.close(untickToasts.get(key));
    untickToasts.delete(key);
    const data = { bill_id: bill.id, due_date: date, status, amount: status === "paid" ? Number(amount) || Number(bill.amount) : null };
    return payment ? update("bill_payments", payment.id, data) : create("bill_payments", data);
  };
  // Off the server straight away, so ticking it again never clashes. Undo puts back the amount too.
  const untick = async () => {
    const { bill_id, due_date, status, amount } = payment;
    await drop("bill_payments", payment.id);
    const id = toast(`${bill.name} unticked`, { timeout: 6000, actionProps: { children: "Undo", variant: "secondary",
      onPress: () => { create("bill_payments", { bill_id, due_date, status, amount }); untickToasts.delete(key); toast.close(id); } } });
    untickToasts.set(key, id);
  };
  const debt = bill.debt_id && db.accounts.find((a) => a.id === bill.debt_id);
  const changed = payment?.status === "paid" && Number(payment.amount) !== Number(bill.amount);
  return (
    <li className="flex items-center gap-3 py-2.5 border-b border-separator last:border-0">
      <button type="button" onClick={() => (payment ? untick() : confirm("paid"))}
        aria-label={payment ? `Undo ${bill.name}` : `${bill.name} came out`}
        className="shrink-0 -m-2 p-2 rounded-xl hover:bg-default focus-visible:outline-2 focus-visible:outline-focus">
        <Tick done={payment?.status === "paid"} />
      </button>
      <div className="min-w-0 flex-1">
        <p className={`text-sm font-medium truncate ${payment ? "text-muted" : ""}`}>{bill.name}</p>
        <p className="text-xs text-muted flex items-center gap-x-1.5 whitespace-nowrap overflow-hidden">
          <span className="tabular-nums">{dateLabel(date)}</span>
          {!payment && date < since && <span className="text-warning">· earlier</span>}
          <span aria-hidden>·</span><OwnerChip owner={bill.owner} />
        </p>
        {debt && <p className="text-xs text-muted truncate"><span className="tabular-nums">{money(latestBalance(db.account_balances, debt.id)?.balance ?? 0)}</span> left on {debt.name}</p>}
      </div>
      {payment ? (
        <span className="text-right text-sm tabular-nums text-muted">
          {payment.status === "missed" ? "Didn't come out" : money(payment.amount ?? bill.amount)}
          {changed && <span className="block text-[11px]">expected {money(bill.amount)}</span>}
        </span>
      ) : (
        <>
          <input aria-label={`Amount for ${bill.name}`} type="number" step="0.01" min="0" inputMode="decimal"
            value={amount} onChange={(e) => setAmount(e.target.value)} onKeyDown={(e) => e.key === "Enter" && confirm("paid")}
            className="w-20 h-9 -my-1 px-2 rounded-lg bg-transparent hover:bg-default focus:bg-default text-right text-sm font-medium tabular-nums outline-none focus-visible:outline-2 focus-visible:outline-focus" />
          <LineActions name={bill.name} items={[
            { id: "paid", label: "Came out", icon: Check, run: () => confirm("paid") },
            { id: "missed", label: "Didn't come out", icon: Xmark, run: () => confirm("missed") },
          ]} />
        </>
      )}
    </li>
  );
}

function BillsSection() {
  const { db, visible } = useData();
  const items = billsToConfirm(db, visible);
  const since = checkinWeekStart();
  const todo = items.filter((i) => !i.payment);
  const done = items.filter((i) => i.payment);
  const [view, setView] = useRemembered("checkin-bills", { open: true });
  const [showDone, setShowDone] = useState(false);
  const open = view.open && items.length > 0;
  return (
    <Card className="section p-4 sm:p-6 gap-3">
      <button type="button" onClick={() => setView({ open: !view.open })} aria-expanded={open} disabled={!items.length}
        className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-left rounded-md -m-1 p-1 hover:bg-default/50 transition-colors disabled:hover:bg-transparent disabled:cursor-default focus-visible:outline-2 focus-visible:outline-focus">
        <span className="section-title flex items-center gap-2 text-[15px] font-medium">
          {items.length > 0 && <ChevronDown className={`size-4 text-muted transition-transform ${open ? "" : "-rotate-90"}`} aria-hidden />}
          Bills since last {checkinDayName()}
        </span>
        <span className={`text-xs ${todo.length ? "text-warning" : "text-muted"}`}>
          {items.length === 0 ? "None due" : todo.length ? `${todo.length} to check` : "All checked"}
        </span>
      </button>
      <Reveal open={open} className="-mt-3">
        <div className="flex flex-col gap-1 pt-3">
          {todo.length > 0 && <p className="text-xs text-muted">Tick each one once you've seen it in the bank. Change the amount if it was different</p>}
          <ul className="flex flex-col">{todo.map((i) => <BillRow key={i.bill.id + i.date} item={i} since={since} />)}</ul>
          {done.length > 0 && (
            <>
              <button type="button" onClick={() => setShowDone(!showDone)} aria-expanded={showDone}
                className="self-start flex items-center gap-1.5 py-2 text-xs text-muted hover:text-foreground">
                <ChevronDown className={`size-3.5 transition-transform ${showDone ? "" : "-rotate-90"}`} aria-hidden />
                {done.length} checked · <span className="tabular-nums">{money(sum(done.map((i) => (i.payment.status === "paid" ? Number(i.payment.amount ?? i.bill.amount) : 0))))}</span>
              </button>
              <Reveal open={showDone} className="-mt-1"><ul className="flex flex-col">{done.map((i) => <BillRow key={i.bill.id + i.date} item={i} since={since} />)}</ul></Reveal>
            </>
          )}
        </div>
      </Reveal>
    </Card>
  );
}

// Once a pay period: is every account and pot what the bank says? Shown here and as a job on Today.
export const BALANCE_CHECK_KEY = "balance-check";
export function useBalanceCheck() {
  const { db, visible, setting, owner } = useData();
  return balanceCheck(db, visible, setting(BALANCE_CHECK_KEY, null), monthKey(), owner);
}

// One account or pot: type what the bank shows, or say it's the same.
function BalanceCheckRow({ item, waiting, onSave }) {
  const was = item.value == null ? "" : item.value.toFixed(2);
  const [value, setValue] = useState(was);
  const [busy, setBusy] = useState(false);
  const same = value !== "" && was !== "" && Number(value) === Number(was);
  const save = async (e) => {
    e.preventDefault();
    if (value === "" || busy) return;
    setBusy(true);
    try { await onSave(item, Number(value)); } finally { setBusy(false); }
  };
  return (
    <li className="py-2.5 border-b border-separator last:border-0">
      <form onSubmit={save} className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium truncate">{item.name || "Untitled"}{isDebt(item.type) ? " (owed)" : ""}</p>
          <p className="text-xs text-muted flex items-center gap-x-1.5 whitespace-nowrap overflow-hidden">
            <span className="tabular-nums">{item.updated ? dateLabel(item.updated) : "No balance yet"}</span><span aria-hidden>·</span><OwnerChip owner={item.owner} />
          </p>
        </div>
        <input aria-label={`${item.name} balance now`} type="number" step="0.01" min={isDebt(item.type) ? "0" : undefined} inputMode="decimal" required
          value={value} onChange={(e) => setValue(e.target.value)}
          className="w-28 h-9 px-2 rounded-lg bg-default text-right text-sm font-medium tabular-nums outline-none focus-visible:outline-2 focus-visible:outline-focus" />
        <Button type="submit" size="sm" variant="secondary" className="w-16 shrink-0" isDisabled={busy || value === ""}
          aria-label={same ? `${item.name} is the same` : `Save ${item.name}`}>{same ? "Same" : "Save"}</Button>
      </form>
      {waiting && <p className="text-xs text-warning mt-1">{waiting}</p>}
    </li>
  );
}

function BalanceCheckSection() {
  const { db, visible, owner, create, setSetting } = useData();
  const check = useBalanceCheck();
  const [view, setView] = useRemembered("checkin-balances", { open: true });
  const [busy, setBusy] = useState(false);
  if (!check.items.length) return null;
  const month = monthLabel(check.state.period);
  const saveState = (patch) => setSetting(BALANCE_CHECK_KEY, { ...check.state, ...patch });
  if (check.dismissed) return check.pending > 0 && (
    <p className="text-xs text-muted">Balance check skipped for {month} · <button type="button" className="underline underline-offset-2 hover:text-foreground"
      onClick={() => saveState({ dismissed: check.state.dismissed.filter((o) => o !== "all" && o !== owner) })}>Show it</button></p>
  );
  const unticked = billsToConfirm(db, (rows) => rows).filter((i) => !i.payment && i.bill.debt_id);
  // a balance typed today already includes earlier payments, so ticking the bill afterwards wouldn't take it off
  const billFor = (i) => (i.kind === "account" ? unticked.find((u) => u.bill.debt_id === i.id)?.bill : null);
  const waiting = (i) => (billFor(i) ? `Tick ${billFor(i).name} under bills first, or type the figure with that payment taken off`
    : i.kind === "pot" && pendingTopups(db, db.pots.filter((p) => p.id === i.id)).length ? "This month's top-up isn't ticked yet. If it's in this figure, tick it on Today first" : null);
  // Saves one figure. An account gets a balance dated today; a pot gets an entry for the difference. Returns whether it worked.
  const put = async (i, value) => {
    if (i.kind === "account") return !!(await create("account_balances", { account_id: i.id, balance: value, date: isoDate() }));
    const diff = Math.round((value - i.value) * 100) / 100;
    return !diff || !!(await create("pot_entries", { pot_id: i.id, amount: diff, date: isoDate(), note: diff > 0 ? "Balance went up" : "Balance went down" }));
  };
  const save = async (i, value) => { if (await put(i, value) && i.kind === "pot") await saveState({ pots: [...check.state.pots, i.id] }); };
  const todo = check.items.filter((i) => !i.done), done = check.items.filter((i) => i.done);
  const rest = todo.filter((i) => i.value != null && !billFor(i));
  const saveRest = async () => {
    setBusy(true);
    try {
      for (const i of rest.filter((x) => x.kind === "account")) await put(i, i.value);
      const pots = rest.filter((i) => i.kind === "pot").map((i) => i.id);
      if (pots.length) await saveState({ pots: [...check.state.pots, ...pots] });
    } finally { setBusy(false); }
  };
  const locked = visible(db.pots).filter((p) => p.locked).length;
  return (
    <Card className="section p-4 sm:p-6 gap-3">
      <button type="button" onClick={() => setView({ open: !view.open })} aria-expanded={view.open}
        className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-left rounded-md -m-1 p-1 hover:bg-default/50 transition-colors focus-visible:outline-2 focus-visible:outline-focus">
        <span className="section-title flex items-center gap-2 text-[15px] font-medium">
          <ChevronDown className={`size-4 text-muted transition-transform ${view.open ? "" : "-rotate-90"}`} aria-hidden />
          Balance check for {month}
        </span>
        <span className={`text-xs ${todo.length ? "text-warning" : "text-muted"}`}>{todo.length ? `${todo.length} to check` : "All checked"}</span>
      </button>
      <Reveal open={view.open} className="-mt-3">
        <div className="flex flex-col gap-1 pt-3">
          {todo.length > 0 && <p className="text-xs text-muted">Once a month, check each figure against the bank. Change the ones that moved</p>}
          <ul className="flex flex-col">{todo.map((i) => <BalanceCheckRow key={`${i.id}/${i.value}`} item={i} waiting={waiting(i)} onSave={save} />)}</ul>
          {done.length > 0 && <p className="text-xs text-muted py-1">Checked: {done.map((i) => i.name || "Untitled").join(", ")}</p>}
          {locked > 0 && <p className="text-xs text-muted py-1">{locked} private pot{locked === 1 ? " is" : "s are"} locked. Unlock on Savings pots to check {locked === 1 ? "it" : "them"} too</p>}
          {todo.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-2">
              {rest.length > 1 && <Button size="sm" variant="secondary" isDisabled={busy} onPress={saveRest}>The rest are the same</Button>}
              <Button size="sm" variant="ghost" onPress={() => saveState({ dismissed: [...check.state.dismissed, owner] })}>Skip this month</Button>
            </div>
          )}
        </div>
      </Reveal>
    </Card>
  );
}

// Logs a spend, or (in "add" mode) money put into the pot outside the plan, e.g. last month's leftover.
// Added money is stored as a negative spend, so the month's planned budget stays as planned.
function AddSpend({ lineId, monthKey: key }) {
  const { create } = useData();
  const [adding, setAdding] = useState(false);
  const today = isoDate();
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [date, setDate] = useState(inPeriod(today, key) ? today : periodRange(key).start);
  const submit = (e) => {
    e.preventDefault();
    const n = Number(amount);
    if (!(n > 0)) return;
    create("spends", { line_id: lineId, amount: adding ? -n : n, note: note.trim() || (adding ? "Money added" : ""), date });
    setAmount(""); setNote(""); setAdding(false);
    e.currentTarget.querySelector("input")?.focus(); // ready for the next transaction
  };
  return (
    // sized by the card, not the window: in a narrow one (two side by side, the Ask panel open) the note gets a row to itself
    <div className="@container flex flex-col gap-1.5">
    <form onSubmit={submit} className="grid grid-cols-[5.5rem_minmax(0,1fr)_auto] @md:grid-cols-[6.5rem_minmax(0,1fr)_9.5rem_auto] gap-2 [&_input]:min-w-0 [&_input]:w-full">
      <Input aria-label="Amount" type="number" step="0.01" min="0.01" inputMode="decimal" placeholder={currencySymbol()} required
        value={amount} onChange={(e) => setAmount(e.target.value)} className="tabular-nums" />
      <Input aria-label={adding ? "Where's it from" : "What was it"} placeholder={adding ? "Where's it from? e.g. Left over from October" : "What was it?"}
        value={note} onChange={(e) => setNote(e.target.value)} className="sm:@max-md:order-last sm:@max-md:col-span-full" />
      <Input aria-label="Date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className="hidden sm:block @md:block" />
      <Button type="submit" isIconOnly variant={adding ? "primary" : "secondary"} aria-label={adding ? "Add money to pot" : "Add spend"}><Plus className="size-4" /></Button>
    </form>
    <button type="button" onClick={() => setAdding(!adding)} className="self-start text-xs text-muted hover:text-foreground py-2 -my-2">
      {adding ? "Log a spend instead" : "Add money to this pot"}
    </button>
    </div>
  );
}

// One card per pot: lines going into the same pot (person a's Food + person b's Food -> "Food pot") add up.
// Spending so far against an even spread of the budget: are we on pace for the month? Shown as one pill.
function PacePill({ budget, spends, monthKey: key }) {
  const { start, end } = periodRange(key);
  const today = isoDate();
  if (budget <= 0 || today < start) return null;
  const { diff } = potPace({ budget, spends, start, end, today });
  const near = Math.abs(diff) < Math.max(5, budget * 0.03);
  const over = !near && diff < 0;
  const tone = near ? "bg-default text-foreground" : over ? "bg-danger/12 text-danger" : "bg-success/12 text-success";
  const text = near ? "On track" : over ? `${money(-diff)} ahead of pace` : `${money(diff)} under pace`;
  return (
    <span className={`self-start inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium tabular-nums ${tone}`}>
      {today > end ? (over ? "Went over pace" : "Stayed on track") : text}
    </span>
  );
}

function PotCard({ lines, monthKey: key }) {
  const { db, remove, people, ownerColor } = useData();
  const line = lines[0]; // new spends are logged against the first line; the pot shares them out
  const ids = new Set(lines.map((l) => l.id));
  const planned = sum(lines, "planned");
  const mine = db.spends.filter((x) => ids.has(x.line_id));
  const added = -sum(mine.filter((x) => x.amount < 0), "amount"); // money put in on top of the plan
  const spent = sum(mine.filter((x) => x.amount > 0), "amount");
  const budget = planned + added;
  const left = budget - spent;
  const weeks = weeksLeft(key);
  const title = line.paid_from?.trim() || line.name || "Untitled";
  const entries = db.spends.filter((x) => ids.has(x.line_id))
    .sort((a, b) => (b.date + b.created_at).localeCompare(a.date + a.created_at));
  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? entries : entries.slice(0, 5);

  return (
    <Card className="p-4 sm:p-6 gap-4 min-w-0">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex flex-col gap-1">
          <p className="text-[15px] font-medium truncate">{title}</p>
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
            {lines.map((l) => (
              <span key={l.id} className="inline-flex items-center gap-1.5">
                <span aria-hidden className="size-2 swatch" style={{ background: ownerColor(l.owner) }} />
                {l.owner === "joint" ? "Joint" : people[l.owner]} {lines.length > 1 && <span className="tabular-nums">{money(l.planned)}</span>}
              </span>
            ))}
          </span>
        </div>
        <div className="text-right">
          <p className={`figure whitespace-nowrap ${left < 0 ? "text-danger" : ""}`}><Amount>{money(Math.abs(left))}</Amount></p>
          <p className="text-xs text-muted mt-1">{left < 0 ? "over" : "left"} of {money(budget)}</p>
          {added > 0 && <p className="text-xs text-muted">{money(planned)} + {money(added)} added</p>}
        </div>
      </div>

      <ProgressBar aria-label={`${title} spent`} value={budget > 0 ? Math.min(100, (spent / budget) * 100) : 0}
        color={left < 0 ? "danger" : "accent"} size="sm">
        <ProgressBar.Track><ProgressBar.Fill /></ProgressBar.Track>
      </ProgressBar>

      <PacePill budget={budget} spends={mine} monthKey={key} />

      {left > 0 && weeks > 0 && (
        <p className="text-sm">
          About <span className="font-medium tabular-nums">{money(left / weeks)}</span> a week for the {weeks === 1 ? "last week" : `${weeks} weeks left`}
        </p>
      )}
      {left < 0 && <p className="text-sm text-danger">{money(-left)} over. Maybe take it from Wants or a pot</p>}

      <AddSpend lineId={line.id} monthKey={key} />

      {entries.length > 0 && (
        <ul className="flex flex-col text-sm">
          {shown.map((e) => (
            <li key={e.id} className="group flex items-center justify-between gap-3 py-1.5 border-b border-separator last:border-0">
              <span className="min-w-0 truncate">
                <span className="tabular-nums text-xs text-muted mr-2">{dateLabel(e.date)}</span>{e.note || "Spend"}
              </span>
              <span className="flex items-center gap-1">
                <span className={`tabular-nums ${e.amount < 0 ? "text-success" : ""}`}>{e.amount < 0 ? `+${money(-e.amount)}` : money(e.amount)}</span>
                <Button isIconOnly size="sm" variant="ghost" aria-label={`Remove ${e.note || "spend"} ${money(e.amount)}`}
                  className="text-muted sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100 transition-opacity"
                  onPress={() => remove("spends", e.id, `${e.note || "spend"}, ${money(Math.abs(e.amount))}`)}><TrashBin className="size-4" /></Button>
              </span>
            </li>
          ))}
          {entries.length > 5 && (
            <li><button className="text-xs text-muted hover:text-foreground mt-2" onClick={() => setShowAll(!showAll)}>
              {showAll ? "Show fewer" : `Show all ${entries.length}`}
            </button></li>
          )}
        </ul>
      )}
    </Card>
  );
}

// Bank CSV -> spends. Each transaction in this budget month goes to a pot or is skipped; ones already logged start skipped.
function ImportCsv({ monthKey: key, groups }) {
  const { db, create } = useData();
  const [rows, setRows] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const lineIds = new Set(groups.flat().map((l) => l.id));
  const title = (g) => g[0].paid_from?.trim() || g[0].name || "Untitled";
  const read = async (file) => {
    setMsg(null); setRows(null);
    if (!file) return;
    try {
      const monthFirst = new Intl.DateTimeFormat(region().locale).formatToParts(new Date(2026, 0, 31))[0].type === "month";
      const all = parseBankCsv(await file.text(), monthFirst);
      const inMonth = all.filter((r) => inPeriod(r.date, key));
      const logged = new Set(db.spends.filter((x) => lineIds.has(x.line_id)).map((x) => `${x.date}|${Number(x.amount)}|${x.note}`));
      const first = groups.length === 1 ? groups[0][0].id : "";
      setRows(inMonth.map((r) => { const dupe = logged.has(`${r.date}|${r.amount}|${r.note}`); return { ...r, dupe, to: dupe ? "" : first }; }));
      if (!inMonth.length) setMsg(`Nothing spent between ${periodLabel(key)} in that file (it has ${all.length} spend${all.length === 1 ? "" : "s"} on other dates)`);
    } catch (e) { setMsg(e.message); }
  };
  const save = async () => {
    setBusy(true);
    let n = 0;
    for (const r of rows) if (r.to) { await create("spends", { line_id: r.to, date: r.date, amount: r.amount, note: r.note }); n++; }
    setBusy(false); setRows(null);
    setMsg(`Added ${n} spend${n === 1 ? "" : "s"}`);
  };
  const picked = rows?.filter((r) => r.to) ?? [];
  return (
    <details className="rounded-3xl bg-default/60 p-4 sm:p-5 text-sm">
      <summary className="cursor-pointer font-medium">Import spends from a bank CSV</summary>
      <div className="flex flex-col gap-3 mt-3">
        <p className="text-xs text-muted">Download your transactions as CSV from your bank's website or app. Only money going out
          between {periodLabel(key)} is shown. Pick a pot for each, or leave it on Skip.</p>
        <input type="file" accept=".csv,text/csv" aria-label="Bank CSV file" onChange={(e) => read(e.target.files?.[0])}
          className="text-sm file:mr-3 file:rounded-md file:border-0 file:bg-default file:px-3 file:py-2 file:text-sm" />
        {rows?.length > 0 && (<>
          <ul className="flex flex-col max-h-[28rem] overflow-y-auto">
            {rows.map((r, i) => (
              <li key={i} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2 border-b border-separator last:border-0">
                <span className="min-w-0 flex-1 truncate">
                  <span className="tabular-nums text-xs text-muted mr-2">{dateLabel(r.date)}</span>{r.note || "Spend"}
                  {r.dupe && <span className="text-xs text-muted"> · already logged</span>}
                </span>
                <span className="tabular-nums">{money(r.amount)}</span>
                <select aria-label={`Pot for ${r.note || "spend"} ${money(r.amount)}`} value={r.to}
                  onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, to: e.target.value } : x)))}
                  className="h-9 rounded-[var(--field-radius)] border border-border bg-field px-2 text-sm">
                  <option value="">Skip</option>
                  {groups.map((g) => <option key={g[0].id} value={g[0].id}>{title(g)}</option>)}
                </select>
              </li>
            ))}
          </ul>
          <div className="flex items-center gap-3">
            <Button isDisabled={!picked.length} isPending={busy} onPress={save}>Add {picked.length} spend{picked.length === 1 ? "" : "s"}</Button>
            <span className="text-xs text-muted">{money(sum(picked, "amount"))}</span>
          </div>
        </>)}
        {msg && <p className="text-sm text-muted" role="status">{msg}</p>}
      </div>
    </details>
  );
}

export default function Checkin() {
  const { db, visible, setting, setSetting, create } = useData();
  const [params, setParams] = useSearchParams();
  const key = params.get("m") || monthKey();
  const go = (n) => setParams({ m: addMonths(key, n) });
  const startMonth = useStartMonth();
  const exists = db.budget_months.some((m) => m.id === key);
  // Weekly lines grouped into pots: everything going into the same pot is one card. A pot shows if any of its
  // lines is visible under the sidebar filter, always with both contributions.
  const weekly = db.budget_lines.filter((l) => l.month === key && l.weekly).sort((a, b) => a.sort - b.sort);
  const visibleIds = new Set(visible(weekly).map((l) => l.id));
  const lines = Object.values(weekly.reduce((acc, l) => { (acc[l.paid_from?.trim() || l.id] ??= []).push(l); return acc; }, {}))
    .filter((group) => group.some((l) => visibleIds.has(l.id)));
  const done = checkedInThisWeek(setting);
  const last = setting(CHECKIN_KEY, "");
  // also ticks "Weekly money check-in" on both of your routines, so the month review can count past weeks
  const markDone = async () => {
    const today = isoDate();
    await setSetting(CHECKIN_KEY, today);
    for (const item of db.routine_items.filter((i) => i.auto === "checkin" && i.active)) {
      for (const owner of ["a", "b"]) {
        if (!db.routine_ticks.some((t) => t.item_id === item.id && t.owner === owner && t.date === today)) await create("routine_ticks", { item_id: item.id, owner, date: today });
      }
    }
  };

  const addWeeklyLine = (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget));
    create("budget_lines", { month: key, grp: "wants", name: f.name, owner: "joint", planned: Number(f.planned) || 0, weekly: true });
    e.currentTarget.reset();
  };

  return (
    <>
      <PageHeader title={`${checkinDayName()} check-in`}
        description={`Once a week, go through what you've spent since last ${checkinDayName()} and log it here.`}>
        <div className="flex items-center justify-center gap-1 w-full sm:w-auto">
          <Button isIconOnly variant="ghost" aria-label="Previous month" onPress={() => go(-1)}><ChevronLeft className="size-4" /></Button>
          <span className="w-36 text-center font-medium leading-tight">{monthLabel(key)}
            {!isCalendarMonths() && <span className="block text-xs text-muted font-normal tabular-nums">{periodLabel(key)}</span>}</span>
          <Button isIconOnly variant="ghost" aria-label="Next month" onPress={() => go(1)}><ChevronRight className="size-4" /></Button>
        </div>
      </PageHeader>

      {!exists && key === monthKey() && <div className="mb-6"><BalanceCheckSection /></div>}
      {!exists ? (
        <Empty title={`No budget for ${monthLabel(key)} yet`}
          action={<Button onPress={() => startMonth(key)}>Start {monthLabel(key)}</Button>}>
          The check-in tracks lines from the month's budget, so start the budget first.
        </Empty>
      ) : (
        <div className="flex flex-col gap-6">
          {/* the goal of the page first: done for this week, or not yet */}
          {lines.length > 0 && key === monthKey() && (
            <div className="flex flex-wrap items-center gap-3">
              {done ? (
                <p className="moment-in flex items-center gap-2 text-sm font-medium"><CircleCheckFill className="size-5 text-success" aria-hidden />Checked in this week{last && <span className="text-muted font-normal text-xs">{dateLabel(last)}</span>}</p>
              ) : (
                <>
                  <Button className="w-full sm:w-auto" onPress={markDone}>Done for this week</Button>
                  <span className="text-sm text-muted">{last ? `Last check-in ${dateLabel(last)}` : "Tick this off once you've been through the week"}</span>
                </>
              )}
            </div>
          )}
          {key === monthKey() && <LeftoverSection />}
          {key === monthKey() && <BillsSection />}
          {key === monthKey() && <BalanceCheckSection />}
          {lines.length === 0 ? (
            <Empty title="Nothing tracked weekly yet">
              Add a line for your flexible spending below, or mark an existing Needs or Wants line with the calendar button on the{" "}
              <Link to={`/budget?m=${key}`} className="underline underline-offset-2">budget page</Link>.
            </Empty>
          ) : (
            <div className="grid gap-6 grid-cols-1 lg:grid-cols-2 [&>*]:min-w-0">
              {lines.map((group) => <PotCard key={group[0].id} lines={group} monthKey={key} />)}
            </div>
          )}

          {/* less-used tools, folded away side by side */}
          <div className="grid gap-6 lg:grid-cols-2">
            {lines.length > 0 && <ImportCsv monthKey={key} groups={lines} />}
            <details className="rounded-3xl bg-default/60 p-4 sm:p-5 text-sm" open={lines.length === 0}>
              <summary className="cursor-pointer font-medium">Track something new each week</summary>
              <form onSubmit={addWeeklyLine} className="flex flex-col sm:flex-row sm:items-end gap-3 mt-4">
                <label className="flex flex-col gap-1 text-sm flex-1 min-w-0">
                  <span className="text-muted">What is it</span>
                  <Input name="name" required placeholder="e.g. General spending" className="w-full" />
                </label>
                <div className="flex items-end gap-2">
                  <label className="flex flex-col gap-1 text-sm flex-1 sm:w-36">
                    <span className="text-muted">Budget for the month</span>
                    <Input name="planned" type="number" step="0.01" min="0" inputMode="decimal" placeholder={currencySymbol()} required className="w-full" />
                  </label>
                  <Button type="submit" variant="secondary"><Plus className="size-4" />Add</Button>
                </div>
              </form>
            </details>
          </div>

        </div>
      )}
    </>
  );
}
