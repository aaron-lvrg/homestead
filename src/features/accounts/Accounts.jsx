import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Percent, Plus } from "@gravity-ui/icons";
import { Button, Input } from "@heroui/react";
import {
  ACCOUNT_TYPES, countsInNetWorth, inNetWorthView, isDebt, latestBalance, netWorthSeries,
  ownPotsTotal,
} from "../../../shared/accounts.js";
import { dateLabel, isoDate } from "../../../shared/dates.js";
import { currencySymbol, money, money0, region, sum } from "../../../shared/format.js";
import { confirmDelete } from "../../components/ConfirmHost.jsx";
import { sortRows } from "../../components/DataTable.jsx";
import { Field, SelectField } from "../../components/fields.jsx";
import { FilterTabs } from "../../components/FilterTabs.jsx";
import { FormModal, useEditor } from "../../components/FormModal.jsx";
import { PageHeader } from "../../components/PageHeader.jsx";
import { useOwnerOptions } from "../../components/people.jsx";
import { Empty, Section } from "../../components/Section.jsx";
import { Stat } from "../../components/Stat.jsx";
import { useData } from "../../data.jsx";
import { useRemembered } from "../../hooks/useRemembered.js";
import { AccountList } from "./AccountList.jsx";
import { AllowancesModal } from "./Allowances.jsx";
import { BalanceField, BalanceHistory, Popup, saveBalance } from "./balances.jsx";
import { NetWorthBreakdown, NetWorthChart, SavingPanel } from "./NetWorthChart.jsx";
import { isThing } from "./types.js";

export default function Accounts() {
  const { db, create, update, remove, visible } = useData();
  const ed = useEditor();
  const [{ view }, setView] = useRemembered("net-worth-view", { view: "savings" });
  const full = view === "everything";
  const [pickedType, setPickedType] = useState(null); // the type chosen in the open form, for the fields that go with it
  const type = pickedType ?? ed.editing?.type ?? "current";
  const openForm = (a) => { setPickedType(null); ed.open(a); };
  const [updating, setUpdating] = useState(false);
  const [history, setHistory] = useState(null);
  // the allowances pop-up is in the address (?allowances=1) so the old Allowances link still lands on it
  const [params, setParams] = useSearchParams();
  const owners = useOwnerOptions();
  const all = visible(db.accounts);
  const pots = visible(db.pots);
  const series = netWorthSeries(all, db.account_balances, pots, db.pot_entries, view);
  const bal = (a) => latestBalance(db.account_balances, a.id);
  // Your own order once someone has moved one. Until then the biggest comes first and what you owe is at the bottom.
  const arranged = db.accounts.some((a) => a.sort > 0);
  const ordered = arranged ? db.accounts : sortRows(db.accounts, { column: "balance", direction: "descending" }, { balance: (a) => (isDebt(a.type) ? -1 : 1) * (bal(a)?.balance ?? 0) });
  const accounts = visible(ordered).filter((a) => !a.archived);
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
    const acc = await create("accounts", { ...data, sort: arranged ? Math.max(...db.accounts.map((a) => a.sort)) + 1 : 0 });
    await create("account_balances", { account_id: acc.id, balance: opening, date: isoDate() }).catch(() => {}); // the account is in: trying the form again would add it twice
    if (inNetWorthView(acc, "everything") && !inNetWorthView(acc, "savings")) setView({ view: "everything" }); // so you see what you just added
  };

  const saveBalances = async ({ date, ...v }) => {
    for (const a of accounts) {
      const raw = v[a.id], last = bal(a);
      if (last?.date === date && last.paid == null && Number(last.balance) === Number(raw)) continue; // went in on an earlier try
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
          {series.length > 0 && (
            <Section title="Over time">
              <NetWorthChart view={view} />
            </Section>
          )}
          <AccountList all={ordered} accounts={full ? accounts : accounts.filter((a) => !onlyFull.includes(a))} onOpen={openForm}
            more={full ? 0 : onlyFull.length} onMore={() => setView({ view: "everything" })} />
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
