import { useState } from "react";
import { Link } from "react-router-dom";
import { ChevronRight, Pencil } from "@gravity-ui/icons";
import { paidAmount } from "../../../shared/budget.js";
import { dateLabel, shortDay } from "../../../shared/dates.js";
import { money } from "../../../shared/format.js";
import { OwnerChip } from "../../components/people.jsx";
import { Pickable } from "../../components/PickTotal.jsx";
import { Reveal } from "../../components/Reveal.jsx";
import { Tick } from "../../components/Tick.jsx";
import { useData } from "../../data.jsx";
import { usePotName } from "../../hooks/usePotColor.js";
import { LineActions } from "./BudgetLine.jsx";
import { LEAD, PhoneRow, PickRow } from "./PhoneRow.jsx";

export function BillsLine({ bills, monthKey: key, title = "Bills & subscriptions", onEditBill }) {
  const [open, setOpen] = useState(false);
  const { ownerName } = useData();
  const potName = usePotName();
  const diff = (planned, actual) => (Math.abs(planned - actual) < 0.005 ? <span className="text-muted">—</span>
    : <span className={actual > planned ? "text-danger" : "text-success"}>{actual < planned ? "+" : "−"}{money(Math.abs(planned - actual))}</span>);
  // the expected amount and what really came out, as they show in the two columns
  const pickOf = ({ bill, date }, came) => ({ id: `bill:${bill.id}:${date}:${came == null ? "due" : "paid"}`, name: came == null ? bill.name : `${bill.name}, paid`, amount: Number(came ?? bill.amount) });
  const row = "grid grid-cols-[1fr_auto] COLS gap-2 items-center".replace("COLS", "@3xl:grid-cols-[minmax(0,1fr)_8rem_7.5rem_7.5rem_6rem_4rem]");
  return (
    <>
    <PhoneRow lead={<span className={LEAD} aria-hidden>{bills.items.length > 0 && <ChevronRight className={`size-4 transition-transform ${open ? "rotate-90" : ""}`} />}</span>}
      name={title} sub={`${bills.items.length} due${bills.confirmed > 0 ? `, ${bills.confirmed} confirmed` : ""}`} amount={money(bills.total)}
      onClick={() => setOpen(!open)} aria-expanded={open} disabled={!bills.items.length} />
    <Reveal open={open} className="@3xl:hidden">{bills.items.map((item) => {
      const { bill, date, payment } = item;
      const actual = paidAmount(bill, payment), missed = payment?.status === "missed";
      return (
        <PickRow key={bill.id + date} pick={pickOf(item, payment && !missed ? actual : null)} className="pl-7" lead={<span className={LEAD}><Tick done={payment?.status === "paid"} className="size-4" /></span>}
          name={bill.name} sub={<>{item.of ? `Put aside for ${shortDay(item.due)}` : shortDay(date)}<span aria-hidden>·</span><OwnerChip owner={bill.owner} />
            {bill.pot_id && !item.of && <><span aria-hidden>·</span><span className="truncate">From {potName(bill.pot_id)}</span></>}</>}
          amount={money(payment && !missed ? actual : bill.amount)} tone={missed ? "text-muted line-through" : ""}
          note={missed ? "Didn't come out" : payment && Math.abs(actual - bill.amount) > 0.005 ? `of ${money(bill.amount)}` : null}
          onClick={() => onEditBill?.(item.of ?? bill)} aria-label={`Edit ${bill.name}`} />
      );
    })}</Reveal>
    <div className="hidden @3xl:block py-2 border-b border-separator">
      <div className={row}>
        <div className="min-w-0 pl-4 pr-3">
          <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} disabled={!bills.items.length}
            className="flex items-center gap-1.5 text-sm text-left rounded hover:text-foreground disabled:cursor-default focus-visible:outline-2 focus-visible:outline-focus">
            {bills.items.length > 0 && <ChevronRight className={`size-3.5 text-muted transition-transform ${open ? "rotate-90" : ""}`} aria-hidden />}
            {title}
            <span className="text-xs text-muted">· {bills.items.length} due{bills.confirmed > 0 && `, ${bills.confirmed} confirmed`}</span>
          </button>
        </div>
        <span className="hidden @3xl:block text-xs text-muted px-3">From Bills</span>
        <span className="text-right text-sm tabular-nums px-3"><Pickable id={`bills:${key}:${title}`} name={title} amount={bills.total}>{money(bills.total)}</Pickable></span>
        <span className="hidden @3xl:block text-right text-sm tabular-nums text-muted px-3">{money(bills.actual)}</span>
        <span className="hidden @3xl:block text-right text-sm tabular-nums">{diff(bills.total, bills.actual)}</span>
        <span className="hidden @3xl:flex justify-end">
          <Link to="/bills" className="text-xs text-muted hover:text-foreground underline underline-offset-2 px-2">Manage</Link>
        </span>
      </div>
      <Reveal open={open}>
        <ul className="mt-1 ml-3 border-l border-separator">
          {bills.items.map((item) => {
            const { bill, date, payment } = item;
            const actual = paidAmount(bill, payment);
            return (
              <li key={bill.id + date} className={`${row} py-1.5 text-sm`}>
                <span className="min-w-0 flex items-center gap-2 pl-3">
                  <Tick done={payment?.status === "paid"} className="size-3.5" />
                  <span className="truncate">{bill.name}</span>
                  <span className="text-muted tabular-nums text-xs truncate">{item.of ? `Put aside for ${dateLabel(item.due)}` : dateLabel(date)}{bill.pot_id && ` · From ${potName(bill.pot_id)}`}</span>
                </span>
                <span className="hidden @3xl:block text-xs text-muted px-3">{ownerName(bill.owner)}</span>
                <span className="text-right tabular-nums px-3"><Pickable {...pickOf(item)}>{money(bill.amount)}</Pickable></span>
                <span className="hidden @3xl:block text-right tabular-nums text-muted px-3">
                  {payment?.status === "missed" ? "Didn't come out" : payment ? <Pickable {...pickOf(item, actual)}>{money(actual)}</Pickable> : "—"}
                </span>
                <span className="hidden @3xl:block text-right tabular-nums">{payment ? diff(Number(bill.amount), actual) : <span className="text-muted">—</span>}</span>
                <span className="flex justify-end">
                  {onEditBill && <LineActions name={bill.name} items={[{ id: "edit", label: "Edit bill", icon: Pencil, run: () => onEditBill(item.of ?? bill) }]} />}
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
