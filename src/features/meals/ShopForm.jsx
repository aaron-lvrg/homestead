import { useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "@heroui/react";
import { sameShop } from "../../../shared/bankCsv.js";
import { dateLabel, isoDate } from "../../../shared/dates.js";
import { readShop, shopSummary } from "../../../shared/food.js";
import { money } from "../../../shared/format.js";
import { periodKeyFor, periodLabel } from "../../../shared/paydays.js";
import { Field, SelectField } from "../../components/fields.jsx";
import { FormModal } from "../../components/FormModal.jsx";
import { useData } from "../../data.jsx";
import { KINDS } from "./parts.jsx";

// Finishes a shop, or edits a past one (`spend` has an id). It's saved as a weekly spend, so the total only lives in one place.
// `shop` is what to remember about it; onSaved gets the spend's id.
export function ShopForm({ spend = {}, shop, onSaved, onClose }) {
  const { db, create, update, drop, remove, people } = useData();
  const [amount, setAmount] = useState(Number(spend.amount) || 0);
  const [date, setDate] = useState(spend.date ?? isoDate());
  const contents = readShop({ shop });
  const [topUp, setTopUp] = useState(contents.topUp);
  const kept = { ...shop, topUp, ...(topUp && !spend.id && { meals: {} }) }; // a new top-up leaves the meals for the main shop
  const month = periodKeyFor(date || isoDate());
  const lines = db.budget_lines.filter((l) => l.month === month && l.weekly && (l.grp === "needs" || l.grp === "wants"));
  const shops = db.spends.filter((s) => s.shop).sort((a, b) => b.date.localeCompare(a.date));
  const usual = db.budget_lines.find((l) => l.id === shops[0]?.line_id);
  const line = lines.find((l) => l.id === spend.line_id) ?? lines.find((l) => usual && l.name === usual.name && l.owner === usual.owner)
    ?? lines.find((l) => /grocer|food|supermarket/i.test(l.name)) ?? lines[0];
  const stores = [...new Set(shops.map((s) => readShop(s).store).filter(Boolean))];
  // typed in at the check-in or brought in from the bank already: add the shop to that spend instead of counting it twice
  const logged = !spend.id && amount > 0 && date && db.spends.find((s) => !s.shop && lines.some((l) => l.id === s.line_id) && sameShop(s, { amount, date }));

  const save = async (v) => {
    const store = v.store.trim();
    const row = { line_id: v.line, date: v.date, amount: v.amount, note: store || "Food shop", shop: { ...kept, store } };
    if (spend.id) return update("spends", spend.id, row);
    if (logged) {
      const { note } = logged;
      await update("spends", logged.id, { shop: row.shop, note: store || note });
      onSaved(logged.id);
      return done(() => update("spends", logged.id, { shop: null, note }));
    }
    const saved = await create("spends", row);
    if (!saved) throw new Error("not saved"); // keeps the form open; the error is already on screen
    onSaved(saved.id);
    done(() => drop("spends", saved.id));
  };
  const done = (undo) => {
    const id = toast(`${money(amount)} shop saved`, { description: `Counted in ${line.name || "your weekly spending"}`, timeout: 8000,
      actionProps: { children: "Undo", variant: "secondary", onPress: () => { undo(); toast.close(id); } } });
  };

  return (
    <FormModal isOpen onClose={onClose} title={spend.id ? "Edit shop" : "Finish shop"} submitLabel={spend.id ? "Save" : "Finish shop"}
      onSubmit={save} numbers={["amount"]} canSubmit={lines.length > 0}
      onDelete={spend.id && (async () => { remove("spends", spend.id, `${contents.store || "shop"}, ${money(spend.amount)}`); return true; })}>
      <Field label="What did it cost?" name="amount" type="number" min="0.01" required defaultValue={spend.amount} placeholder="0.00"
        onChange={(e) => setAmount(Number(e.target.value))} />
      <Field label="Date" name="date" type="date" required defaultValue={date} onChange={(e) => setDate(e.target.value)} />
      <Field label="Where? (optional)" name="store" defaultValue={contents.store} placeholder="e.g. Aldi" list="shop-stores" autoComplete="off" />
      <datalist id="shop-stores">{stores.map((s) => <option key={s} value={s} />)}</datalist>
      {lines.length > 1 && <SelectField key={month} label="Comes out of" name="line" defaultValue={line.id}
        options={lines.map((l) => ({ id: l.id, label: `${l.name || "Untitled"}${l.owner === "joint" ? "" : `, ${people[l.owner]}`}` }))} />}
      {lines.length === 1 && <><input type="hidden" name="line" value={line.id} /><p className="text-sm text-muted">Comes out of {line.name || "your weekly spending"}</p></>}
      {!lines.length && <p className="text-sm text-warning">Nothing in the budget for {periodLabel(month)} is tracked weekly. In <Link to="/budget" className="underline">Monthly budget</Link>,
        open the ⋯ menu on your groceries line and choose Track in weekly check-in.</p>}
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={topUp} onChange={(e) => setTopUp(e.target.checked)} className="size-4 accent-[var(--accent)]" />
        Just a top-up, not the main weekly shop
      </label>
      {logged && <p className="text-sm text-muted">You already have {money(logged.amount)} on {dateLabel(logged.date)}{logged.note && ` (${logged.note})`}. This shop will be added to it, not counted twice.</p>}
      {spend.id ? <Contents {...contents} /> : (
        <p className="text-sm text-muted">{shopSummary({ shop: kept }) ? `Remembers ${shopSummary({ shop: kept })}` : "Nothing new is ticked on the list, so only the total is saved"}</p>
      )}
    </FormModal>
  );
}

function Contents({ meals, items }) {
  const groups = [...KINDS.map(([kind, title]) => [title, meals[kind]]), ["Bought", items]].filter(([, xs]) => xs.length);
  return groups.map(([title, xs]) => (
    <section key={title} className="flex flex-col gap-1">
      <h3 className="text-sm font-medium">{title} <span className="text-muted font-normal">· {xs.length}</span></h3>
      <p className="text-sm text-muted">{xs.join(", ")}</p>
    </section>
  ));
}
