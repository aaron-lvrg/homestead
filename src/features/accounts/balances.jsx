import { useState } from "react";
import { ChevronDown } from "@gravity-ui/icons";
import { Button, Input, Modal } from "@heroui/react";
import { isDebt, latestBalance } from "../../../shared/accounts.js";
import { addMonths, dateLabel, isoDate } from "../../../shared/dates.js";
import { currencySymbol, money } from "../../../shared/format.js";
import { monthKey } from "../../../shared/paydays.js";
import { TrendChart } from "../../components/charts/TrendChart.jsx";
import { Field } from "../../components/fields.jsx";
import { FilterTabs } from "../../components/FilterTabs.jsx";
import { FormModal } from "../../components/FormModal.jsx";
import { Reveal } from "../../components/Reveal.jsx";
import { useData } from "../../data.jsx";

export const Popup = ({ title, onClose, wide, children }) => (
  <Modal>
    <Modal.Backdrop isOpen onOpenChange={(o) => !o && onClose()}>
      <Modal.Container>
        <Modal.Dialog className={`${wide ? "sm:max-w-2xl" : "sm:max-w-lg"} max-h-[90dvh]`}>
          <Modal.CloseTrigger />
          <Modal.Header><Modal.Heading>{title}</Modal.Heading></Modal.Header>
          <Modal.Body className="flex flex-col gap-6 overflow-y-auto">{children}</Modal.Body>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  </Modal>
);

// Today's balance inside a form. Change it and it asks whether the old figure was wrong, or the balance really moved.
// A balance that came from ticking a bill can't be corrected here: its figure is worked out from the one before.
export function BalanceField({ label, last, debt }) {
  const was = last ? String(Number(last.balance)) : "";
  const [value, setValue] = useState(was);
  const [how, setHow] = useState("fix");
  const canFix = last && last.paid == null;
  const changed = value !== "" && Number(value) !== Number(last?.balance ?? NaN);
  const fixing = canFix && how === "fix";
  return (
    <div className="flex flex-col">
      <label className="flex flex-col gap-1 text-sm"><span className="font-medium">{label} ({currencySymbol()})</span>
        <Input name="balance" type="number" step="0.01" min={debt ? "0" : undefined} inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} className="tabular-nums" />
      </label>
      <input type="hidden" name="how" value={fixing ? "fix" : "today"} />
      <Reveal open={changed && !!last}>
        <div className="flex flex-col gap-2 pt-3">
          {canFix && <FilterTabs label="Why it's different" value={how} onChange={setHow} options={[["fix", "It was wrong"], ["today", "It changed"]]} />}
          <span className="text-xs text-muted">{fixing ? `Replaces the ${money(last?.balance ?? 0)} from ${last ? dateLabel(last.date) : ""}`
            : `Adds a new balance from today and keeps the ${money(last?.balance ?? 0)} in the history`}{!canFix && ". If it was wrong from the start, correct the first one in the history instead"}</span>
        </div>
      </Reveal>
    </div>
  );
}

// Saves what BalanceField collected. Does nothing if the figure is the same.
export async function saveBalance({ create, update }, accountId, last, { balance, how }) {
  if (balance == null || balance === "" || Number(balance) === Number(last?.balance ?? NaN)) return;
  if (how === "fix" && last) return update("account_balances", last.id, { balance: Number(balance) });
  const today = isoDate(); // a bill ticked early is dated ahead, and this has to come after it
  return create("account_balances", { account_id: accountId, balance: Number(balance), date: last?.date > today ? last.date : today });
}

export function EditBalance({ account, onClose }) {
  const api = useData();
  const last = latestBalance(api.db.account_balances, account.id);
  const debt = isDebt(account.type);
  return (
    <FormModal isOpen onClose={onClose} title={account.name} onSubmit={(v) => saveBalance(api, account.id, last, v)}>
      <BalanceField label={debt ? "What you owe now" : "Balance now"} last={last} debt={debt} />
    </FormModal>
  );
}

function BalanceLine({ row, change, debt, only, open, onToggle }) {
  const { update, remove } = useData();
  const typed = row.paid == null;
  const good = debt ? change < 0 : change > 0;
  const save = async (e) => {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(e.currentTarget));
    onToggle();
    if (Number(v.balance) !== Number(row.balance) || v.date !== row.date) await update("account_balances", row.id, { balance: Number(v.balance), date: v.date });
  };
  const line = (<>
    <span className="text-xs text-muted tabular-nums w-24 shrink-0">{dateLabel(row.date)}</span>
    <span className="flex-1 tabular-nums">{money(row.balance)}{!typed && <span className="text-xs text-muted"> · {money(row.paid)} bill paid</span>}</span>
    {change != null && Math.abs(change) > 0.004 && (
      <span className={`tabular-nums whitespace-nowrap ${good ? "text-success" : "text-danger"}`}>{change < 0 ? "−" : "+"}{money(Math.abs(change))}</span>
    )}
  </>);
  return (
    <li className="border-b border-separator last:border-0">
      {typed
        ? <button type="button" onClick={onToggle} aria-expanded={open} className="press w-full flex items-center gap-3 py-2.5 text-left hover:text-accent-ink">
            {line}<ChevronDown aria-hidden className={`size-3.5 shrink-0 text-muted transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
          </button>
        : <div className="flex items-center gap-3 py-2.5 pr-[26px]">{line}</div>}
      {typed && (
        <Reveal open={open}>
          <form key={`${row.balance}|${row.date}`} onSubmit={save} className="flex flex-col gap-3 pb-4 pt-1">
            <div className="grid grid-cols-2 gap-3">
              <Field label={`Amount (${currencySymbol()})`} name="balance" type="number" min={debt ? "0" : undefined} required defaultValue={Number(row.balance)} />
              <Field label="Date" name="date" type="date" required defaultValue={row.date} />
            </div>
            <div className="flex gap-2">
              <Button type="submit" size="sm">Save</Button>
              {!only && <Button size="sm" variant="ghost" className="text-danger" onPress={() => remove("account_balances", row.id, `the balance from ${dateLabel(row.date)}`)}>Delete</Button>}
            </div>
          </form>
        </Reveal>
      )}
    </li>
  );
}

// Every balance an account has had, on a chart and as a list you can correct. schedule: a debt's payoff, dashed ahead of it.
export function BalanceHistory({ account, schedule = [] }) {
  const { db } = useData();
  const [open, setOpen] = useState(null);
  const debt = isDebt(account.type);
  const rows = db.account_balances.filter((b) => b.account_id === account.id)
    .sort((a, b) => (a.date + a.created_at).localeCompare(b.date + b.created_at));
  const data = rows.map((b) => ({ date: b.date, value: Number(b.balance) }));
  if (data.length && schedule.length) data.at(-1).ahead = data.at(-1).value;
  schedule.slice(0, 120).forEach((v, i) => data.push({ date: `${addMonths(monthKey(), i + 1)}-28`, ahead: v }));
  const list = rows.map((b, i) => ({ row: b, change: i ? Number(b.balance) - Number(rows[i - 1].balance) : null })).reverse();
  const only = rows.filter((b) => b.paid == null).length < 2; // bills paid need one typed balance to count from
  const color = debt ? "var(--color-danger)" : "var(--accent-chart)";
  return (
    <>
      {data.length > 1
        ? <TrendChart data={data} height={200} headline={debt ? "Owed now" : "Balance now"} markLast lowerIsBetter={debt} series={[
            { key: "value", label: debt ? "Owed" : "Balance", color },
            ...(schedule.length ? [{ key: "ahead", label: "At current payments", color, dashed: true }] : []),
          ]} />
        : <p className="text-sm text-muted">The chart builds up as you update this balance each month.</p>}
      <section className="flex flex-col">
        <h3 className="text-xs font-medium text-muted">Past balances · {list.length}</h3>
        <p className="text-xs text-muted mb-1">Tap one to correct it{rows.some((b) => b.paid != null) ? ". Bills paid after it are worked out again" : ""}</p>
        <ul className="flex flex-col text-sm">
          {list.map(({ row, change }) => (
            <BalanceLine key={row.id} row={row} change={change} debt={debt} only={only} open={open === row.id} onToggle={() => setOpen(open === row.id ? null : row.id)} />
          ))}
        </ul>
      </section>
    </>
  );
}
