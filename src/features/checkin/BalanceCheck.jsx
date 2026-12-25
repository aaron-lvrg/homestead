import { useState } from "react";
import { ChevronDown } from "@gravity-ui/icons";
import { Button, Card } from "@heroui/react";
import { balanceCheck, isDebt } from "../../../shared/accounts.js";
import { dateLabel, isoDate, monthLabel } from "../../../shared/dates.js";
import { monthKey } from "../../../shared/paydays.js";
import { pendingTopups } from "../../../shared/pots.js";
import { OwnerChip } from "../../components/people.jsx";
import { Reveal } from "../../components/Reveal.jsx";
import { useData } from "../../data.jsx";
import { useRemembered } from "../../hooks/useRemembered.js";
import { billsToConfirm } from "./status.js";

// Once a pay period: is every account and pot what the bank says? Shown here and as a job on Today.
const BALANCE_CHECK_KEY = "balance-check";
export function useBalanceCheck() {
  const { db, visible, setting, owner } = useData();
  return balanceCheck(db, visible, setting(BALANCE_CHECK_KEY, null), monthKey(), owner);
}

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

export function BalanceCheckSection() {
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
    : i.kind === "pot" && pendingTopups(db.pot_entries, db.pots.filter((p) => p.id === i.id)).length ? "This month's top-up isn't all in yet. If it's in this figure, tick it on Today first" : null);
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
