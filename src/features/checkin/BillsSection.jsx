import { useState } from "react";
import { Check, ChevronDown, Xmark } from "@gravity-ui/icons";
import { Card, toast } from "@heroui/react";
import { latestBalance } from "../../../shared/accounts.js";
import { checkinDayName, checkinWeekStart, dateLabel } from "../../../shared/dates.js";
import { money, sum } from "../../../shared/format.js";
import { OwnerChip } from "../../components/people.jsx";
import { Pickable, usePick } from "../../components/PickTotal.jsx";
import { Reveal } from "../../components/Reveal.jsx";
import { Tick } from "../../components/Tick.jsx";
import { useData } from "../../data.jsx";
import { billFromPot } from "../../../shared/frompot.js";
import { usePotName } from "../../hooks/usePotColor.js";
import { useRemembered } from "../../hooks/useRemembered.js";
import { LineActions } from "../budget/BudgetLine.jsx";
import { billsToConfirm } from "./status.js";

// One line per bill: tap the circle once it's in the bank (tap again to undo), type over the amount if it was different,
// or say it didn't come out from the ⋯ menu.
const untickToasts = new Map(); // "bill/date" -> its open "unticked" message, closed if the bill is ticked again
function BillRow({ item, since }) {
  const { db, create, update, drop } = useData();
  const { bill, date, payment } = item;
  const potName = usePotName();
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
  const pick = { id: `bill:${key}`, name: bill.name, amount: payment ? Number(payment.amount ?? bill.amount) : Number(amount) || 0 };
  const [, , adding] = usePick(pick.id, pick.amount, pick.name);
  const changed = payment?.status === "paid" && Number(payment.amount) !== Number(bill.amount);
  return (
    <li className="flex items-center gap-3 py-2.5 border-b border-separator last:border-0">
      <button type="button" onClick={() => (payment ? untick() : confirm("paid"))}
        aria-label={payment ? `Undo ${bill.name}` : `${bill.name} came out`}
        className="shrink-0 -m-2 p-2 rounded-xl hover:bg-default focus-visible:outline-2 focus-visible:outline-focus">
        <Tick done={payment?.status === "paid"} className={`size-5 ${payment ? "opacity-60" : ""}`} />
      </button>
      <div className="min-w-0 flex-1">
        <p className={`text-sm truncate ${payment ? "text-muted" : "font-medium"}`}>{bill.name}</p>
        <p className="text-xs text-muted flex items-center gap-x-1.5 whitespace-nowrap overflow-hidden">
          <span className="tabular-nums">{dateLabel(date)}</span>
          {!payment && date < since && <span className="text-warning">· earlier</span>}
          <span aria-hidden>·</span><OwnerChip owner={bill.owner} />
          {billFromPot(db, bill, date) && <><span aria-hidden>·</span><span className="truncate">From {potName(bill.pot_id)}</span></>}
        </p>
        {debt && <p className="text-xs text-muted truncate"><span className="tabular-nums">{money(latestBalance(db.account_balances, debt.id)?.balance ?? 0)}</span> left on {debt.name}</p>}
      </div>
      {payment ? (
        <span className="pr-14 md:pr-13 text-right text-sm tabular-nums text-muted">
          {payment.status === "missed" ? "Didn't come out" : <Pickable {...pick}>{money(pick.amount)}</Pickable>}
          {changed && <span className="block text-[11px]">expected {money(bill.amount)}</span>}
        </span>
      ) : (
        <>
          {adding ? <span className="px-2 text-sm font-medium"><Pickable {...pick}>{money(pick.amount)}</Pickable></span> : <input aria-label={`Amount for ${bill.name}`} type="number" step="0.01" min="0" inputMode="decimal"
            value={amount} onChange={(e) => setAmount(e.target.value)} onKeyDown={(e) => e.key === "Enter" && confirm("paid")}
            className="no-spinner w-20 h-9 -my-1 px-2 rounded-lg bg-transparent hover:bg-default focus:bg-default text-right text-sm font-medium tabular-nums outline-none focus-visible:outline-2 focus-visible:outline-focus" />}
          <LineActions name={bill.name} items={[
            { id: "paid", label: "Came out", icon: Check, run: () => confirm("paid") },
            { id: "missed", label: "Didn't come out", icon: Xmark, run: () => confirm("missed") },
          ]} />
        </>
      )}
    </li>
  );
}

export function BillsSection() {
  const { db, visible } = useData();
  const items = billsToConfirm(db, visible);
  const since = checkinWeekStart();
  const todo = items.filter((i) => !i.payment);
  const done = items.filter((i) => i.payment);
  const [view, setView] = useRemembered("checkin-bills", { open: true });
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
          <ul className="flex flex-col">{items.map((i) => <BillRow key={i.bill.id + i.date} item={i} since={since} />)}</ul>
          {done.length > 0 && (
            <p className="text-xs text-muted pt-1">{done.length} checked · <span className="tabular-nums">{money(sum(done.map((i) => (i.payment.status === "paid" ? Number(i.payment.amount ?? i.bill.amount) : 0))))}</span></p>
          )}
        </div>
      </Reveal>
    </Card>
  );
}
