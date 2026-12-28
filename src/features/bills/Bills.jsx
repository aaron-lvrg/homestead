import { useState } from "react";
import { Plus } from "@gravity-ui/icons";
import { Button } from "@heroui/react";
import { isDebt } from "../../../shared/accounts.js";
import { billMonthly, FREQ_LABEL, FREQUENCIES, nextDue } from "../../../shared/bills.js";
import { billGroup } from "../../../shared/budget.js";
import { dateLabel, daysBetween, isoDate } from "../../../shared/dates.js";
import { debtProblem } from "../../../shared/debts.js";
import { currencySymbol, money, sum } from "../../../shared/format.js";
import { monthKey } from "../../../shared/paydays.js";
import { amountText, matches } from "../../../shared/search.js";
import { confirmDelete } from "../../components/ConfirmHost.jsx";
import { DataTable, sortRows } from "../../components/DataTable.jsx";
import { Field, SelectField } from "../../components/fields.jsx";
import { FilterTabs } from "../../components/FilterTabs.jsx";
import { FormModal, useEditor } from "../../components/FormModal.jsx";
import { PageHeader } from "../../components/PageHeader.jsx";
import { OwnerChip, useOwnerOptions } from "../../components/people.jsx";
import { Pickable } from "../../components/PickTotal.jsx";
import { SearchBox } from "../../components/SearchBox.jsx";
import { Empty, Meta, Section } from "../../components/Section.jsx";
import { Stat } from "../../components/Stat.jsx";
import { useData } from "../../data.jsx";
import { useRemembered } from "../../hooks/useRemembered.js";
import { usePotName } from "../../hooks/usePotColor.js";
import { PaidFromField, useNewPot } from "../pots/PaidFrom.jsx";
import { useShare } from "../budget/useShare.js";

const CATEGORIES = [
  { id: "bill", label: "Bill" }, { id: "subscription", label: "Subscription" },
  { id: "insurance", label: "Insurance" }, { id: "debt", label: "Loan / credit" }, { id: "other", label: "Other" },
];
const catLabel = (id) => CATEGORIES.find((c) => c.id === id)?.label ?? id;

export function dueText(due, today = isoDate()) {
  const d = daysBetween(today, due);
  return d === 0 ? "Today" : d === 1 ? "Tomorrow" : d < 7 ? `In ${d} days` : dateLabel(due);
}

export default function Bills() {
  const { db, create, update, remove, visible, ownerName } = useData();
  const ed = useEditor();
  const potName = usePotName();
  const owners = useOwnerOptions();
  const today = isoDate();
  const bills = visible(db.bills).map((b) => ({ ...b, due: nextDue(b, today) }));
  const [view, setView] = useRemembered("bills", { sort: { column: "due", direction: "ascending" }, filter: "all" });
  const [query, setQuery] = useState("");
  const found = bills.filter((b) => matches(query, [b.name, catLabel(b.category), ownerName(b.owner), FREQ_LABEL[b.frequency], !b.active && "Paused", b.pot_id && potName(b.pot_id), amountText(b.amount)]));
  const shown = sortRows(found.filter((b) => view.filter === "all" || b.category === view.filter), view.sort, {
    name: (b) => b.name.toLowerCase(),
    due: (b) => (b.active ? b.due : "9999"), // paused bills sink to the end
    amount: (b) => Number(b.amount),
    frequency: (b) => FREQUENCIES.indexOf(b.frequency),
    monthly: (b) => billMonthly(b),
  });
  // on a person's tab, a joint bill counts at that person's share of the joint account (1 on Everyone)
  const share = useShare();
  const w = (b) => share(b, monthKey());
  const active = bills.filter((b) => b.active);
  const monthly = sum(active.map((b) => billMonthly(b) * w(b)));
  const soon = active.filter((b) => daysBetween(today, b.due) <= 30);

  return (
    <>
      <PageHeader title="Bills & subscriptions"
        description="Everything that comes out regularly. Add it once with the date of a payment and how often it repeats, and the next due date works itself out.">
        <Button onPress={() => ed.open()}><Plus className="size-4" />Add bill</Button>
      </PageHeader>

      {bills.length === 0 ? (
        <Empty title="No bills yet" action={<Button variant="secondary" onPress={() => ed.open()}>Add your first bill</Button>}>
          Start with the big ones (rent, council tax, energy), then subscriptions like Netflix or the gym.
        </Empty>
      ) : (
        <div className="flex flex-col gap-6">
          <div className="stat-row grid grid-cols-2 lg:grid-cols-3 gap-6">
            <Stat label="Per month (average)" value={money(monthly)} hint="Bills that aren't monthly are spread evenly" />
            <Stat label="Per year" value={money(monthly * 12)} />
            <Stat label="Due in next 30 days" value={money(sum(soon.map((b) => b.amount * w(b))))} hint={`${soon.length} payment${soon.length === 1 ? "" : "s"}`} />
          </div>
          <Section title="All bills" description="Click a bill to edit or pause it. Click a column heading to sort">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 [&>*]:min-w-0">
              <FilterTabs label="Show" value={view.filter} onChange={(filter) => setView({ ...view, filter })}
                options={[["all", "All", found.length], ...CATEGORIES.filter((c) => bills.some((b) => b.category === c.id))
                  .map((c) => [c.id, c.label, found.filter((b) => b.category === c.id).length])]} />
              {bills.length > 7 && <SearchBox label="Search bills" value={query} onChange={setQuery} />}
            </div>
            <DataTable label="Bills" rows={shown} sort={view.sort} onSort={(sort) => setView({ ...view, sort })}
              phoneSort={[["due", "Next payment"], ["amount", "Amount", "descending"], ["monthly", "Per month", "descending"], ["name", "Name"]]}
              empty={query.trim() ? `No bills match “${query.trim()}”` : "Nothing here"}
              onRowAction={(b) => ed.open(b)} rowClassName={(b) => (b.active ? "" : "opacity-50")}
              columns={[
                { id: "name", label: "Bill" },
                { id: "due", label: "Next payment", hideOnMobile: true },
                { id: "amount", label: "Amount", align: "right" },
                { id: "frequency", label: "How often", hideOnMobile: true },
                { id: "monthly", label: "Per month", align: "right", hideOnMobile: true },
              ]}
              renderCell={(b, col) => ({
                name: (
                  <span className="flex flex-col gap-1 min-w-0">
                    <span className="text-sm font-medium truncate">{b.name || "Untitled"}</span>
                    <Meta>
                      {/* phones have no date column, so the date takes the category's place */}
                      <span><span className="sm:hidden">{b.active ? dueText(b.due, today) : catLabel(b.category)}</span><span className="hidden sm:inline">{catLabel(b.category)}</span></span>
                      <OwnerChip owner={b.owner} />{b.pot_id && `From ${potName(b.pot_id)}`}{!b.active && "Paused"}</Meta>
                  </span>
                ),
                due: <span className="text-sm text-muted tabular-nums whitespace-nowrap">{b.active ? dueText(b.due, today) : "Paused"}</span>,
                amount: w(b) < 1
                  ? <span className="flex flex-col items-end"><Pickable id={`bill:${b.id}`} name={b.name || "Untitled"} amount={b.amount * w(b)} className="text-sm font-medium">{money(b.amount * w(b))}</Pickable>
                      <span className="text-[11px] text-muted tabular-nums">of {money(b.amount)} joint</span></span>
                  : <Pickable id={`bill:${b.id}`} name={b.name || "Untitled"} amount={Number(b.amount)} className="text-sm font-medium">{money(b.amount)}</Pickable>,
                frequency: <span className="text-sm text-muted">{FREQ_LABEL[b.frequency]}</span>,
                monthly: <Pickable id={`bill:${b.id}:month`} name={`${b.name || "Untitled"}, a month`} amount={billMonthly(b) * w(b)} className="text-sm text-muted">{money(billMonthly(b) * w(b))}</Pickable>,
              })[col]} />
          </Section>
        </div>
      )}

      {ed.isOpen && <BillForm editing={ed.editing} onClose={ed.close} />}
    </>
  );
}

// Add/edit a bill. Used on the Bills page and by "Make it a bill" on a budget line (which passes a prefilled
// `editing` and an onSaved that removes the line, so nothing is counted twice).
export function BillForm({ editing, onClose, onSaved, title }) {
  const { db, create, update, remove } = useData();
  const owners = useOwnerOptions();
  const { potFrom } = useNewPot();
  const [whose, setWhose] = useState(editing.owner || "joint");
  const today = isoDate();
  const debts = db.accounts.filter((a) => isDebt(a.type) && (!a.archived || a.id === editing.debt_id));
  const save = async (v) => {
    if (editing.id) await update("bills", editing.id, v);
    else { const bill = await create("bills", v); await onSaved?.(bill)?.catch(() => {}); } // the bill is in: trying the form again would add it twice
  };
  return (
    <FormModal isOpen onClose={onClose} title={title || (editing.id ? "Edit bill" : "Add bill")} numbers={["amount"]}
            onSubmit={async ({ new_pot, ...v }) => save({ ...v, pot_id: await potFrom({ ...v, new_pot }, v.owner), active: v.active === "yes", ...("debt_id" in v && { debt_id: v.debt_id || null }) })}
            onDelete={editing.id && (async () => (await confirmDelete(`Delete ${editing.name}?`,
              "It'll stop showing in your budgets and weekly check-ins. To stop it for now, pause it instead."))
              && remove("bills", editing.id).then(() => true))}>
            <Field label="Name" name="name" required defaultValue={editing.name} placeholder="e.g. Council tax" />
            <div className="grid grid-cols-2 gap-3">
              <Field label={`Amount (${currencySymbol()})`} name="amount" type="number" required min="0" defaultValue={editing.amount} />
              <SelectField label="How often" name="frequency" defaultValue={editing.frequency || "monthly"}
                options={FREQUENCIES.map((f) => ({ id: f, label: FREQ_LABEL[f] }))} />
            </div>
            <Field label="A payment date" name="start_date" type="date" required defaultValue={editing.start_date || today}
              hint="Any date it came out or will come out. It repeats from there." />
            <SelectField label="In the budget it's a" name="grp" defaultValue={editing.grp || (editing.id ? billGroup(editing) : "needs")}
              options={[{ id: "needs", label: "Need (must pay)" }, { id: "wants", label: "Want (nice to have)" }]} />
            <div className="grid grid-cols-2 gap-3">
              <SelectField label="Type" name="category" defaultValue={editing.category || "bill"} options={CATEGORIES} />
              <SelectField label="Whose" name="owner" defaultValue={whose} onChange={setWhose} options={owners} />
            </div>
            <PaidFromField owner={whose} value={editing.pot_id} hint="On payday you'll be asked to move its money into the pot. A yearly bill is saved up for month by month, and ticking the bill takes the money out" />
            {debts.length > 0 && <SelectField label="Pays off" name="debt_id" defaultValue={editing.debt_id || ""}
              hint="Each time you tick this bill as paid, what you owe there goes down by the amount, after any interest."
              options={[{ id: "", label: "Nothing" }, ...debts.map((a) => ({ id: a.id, disabled: !!debtProblem(a),
                label: debtProblem(a) ? `${a.name} (set its interest rate first)` : a.name }))]} />}
            <SelectField label="Status" name="active" defaultValue={editing.active === false ? "no" : "yes"}
              options={[{ id: "yes", label: "Active" }, { id: "no", label: "Paused / cancelled" }]} />
          </FormModal>
  );
}
