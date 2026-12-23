import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Button, Card, Input, ProgressBar } from "@heroui/react";
import { ArrowLeft, ArrowUpRightFromSquare, Plus, TrashBin } from "@gravity-ui/icons";
import { useData } from "../data.jsx";
import { currencySymbol, eta, money, money0, monthsTo, potBalance, sum } from "../calc.js";
import { Amount, CommitInput, Dot, Empty, Field, FilterTabs, FormModal, PageHeader, SelectField, SortHeader, Stat, Pickable, Tick, confirmDelete, sortRows, useEditor, usePotColor, useRemembered, LockButton, LockedCard, PrivateField, privateValues, useOwnerOptions } from "../ui.jsx";

const itemTotal = (i) => Number(i.price) * (i.quantity || 1);
export function listTotals(db, list) {
  const items = db.list_items.filter((i) => i.list_id === list.id);
  const total = sum(items.map(itemTotal));
  const bought = sum(items.filter((i) => i.bought).map(itemTotal));
  return { items, total, bought, left: list.budget - total };
}
const firstUrl = (text) => text?.match(/https?:\/\/\S+/)?.[0];

// Add/edit form shared by the index ("New list") and a list's own page ("Edit").
function ListForm({ editing, onClose, onSaved }) {
  const { db, create, update, remove } = useData();
  const navigate = useNavigate();
  const owners = useOwnerOptions();
  const potOptions = [{ id: "", label: "Not linked" }, ...db.pots.filter((p) => !p.locked).map((p) => ({ id: p.id, label: p.name }))];
  const save = async (v) => {
    const data = privateValues({ ...v, pot_id: v.pot_id || null, archived: v.archived === "yes" });
    if (editing.id) await update("lists", editing.id, data);
    else { const row = await create("lists", data); if (row) onSaved?.(row); }
  };
  return (
    <FormModal isOpen onClose={onClose} title={editing.id ? "Edit list" : "New list"} numbers={["budget"]} onSubmit={save}
      onDelete={editing.id && (async () => {
        if (!(await confirmDelete(`Delete ${editing.name}?`, "All of its items go too. To keep it, mark it Finished instead."))) return false;
        await remove("lists", editing.id);
        navigate("/lists");
        return true;
      })}>
      <Field label="Name" name="name" required defaultValue={editing.name} placeholder="e.g. Christmas 2026" />
      <Field label={`Budget (${currencySymbol()})`} name="budget" type="number" min="0" required defaultValue={editing.budget} />
      <SelectField label="Paid for from pot" name="pot_id" defaultValue={editing.pot_id || ""} options={potOptions} />
      <SelectField label="Whose" name="owner" defaultValue={editing.owner || "joint"} options={owners} />
      <PrivateField editing={editing} />
      {editing.id && <SelectField label="Status" name="archived" defaultValue={editing.archived ? "yes" : "no"}
        options={[{ id: "no", label: "In progress" }, { id: "yes", label: "Finished" }]} />}
    </FormModal>
  );
}

// ---------- index: one summary card per list ----------
export default function Lists() {
  const { db } = useData();
  const ed = useEditor();
  const navigate = useNavigate();
  const colorOf = usePotColor();
  const [showDone, setShowDone] = useState(false);
  const lists = db.lists.filter((l) => l.archived === showDone);

  return (
    <>
      <PageHeader title="Budget lists"
        description="Plan a one-off spend, like Christmas presents or a holiday, item by item against a budget. Link it to a pot to see when you can afford it.">
        <Button variant="ghost" onPress={() => setShowDone(!showDone)}>{showDone ? "Show current lists" : "Show finished lists"}</Button>
        <Button onPress={() => ed.open()}><Plus className="size-4" />New list</Button>
      </PageHeader>

      {lists.length === 0 ? (
        <Empty title={showDone ? "No finished lists" : "No lists yet"} action={!showDone && <Button variant="secondary" onPress={() => ed.open()}>Create a list</Button>}>
          {!showDone && `For example: "Christmas 2026" with a ${money0(300)} budget, paid from your Christmas pot.`}
        </Empty>
      ) : (
        <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
          {lists.map((l) => {
            if (l.locked) return <LockedCard key={l.id} item={l} kind="list" />;
            const t = listTotals(db, l);
            const pot = db.pots.find((p) => p.id === l.pot_id);
            return (
              <Link key={l.id} to={`/lists/${l.id}`}
                className="rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
                <Card className="p-5 gap-4 h-full hover:bg-surface-hover transition-colors">
                  <div className="flex flex-col gap-1 min-w-0">
                    <p className="text-[15px] font-medium truncate">{l.name}</p>
                    <p className="text-xs text-muted flex items-center gap-1.5">
                      {t.items.length} item{t.items.length === 1 ? "" : "s"}
                      {pot && <><span aria-hidden>·</span><Dot color={colorOf(pot)} className="size-1.5" />{pot.name}</>}
                    </p>
                  </div>
                  <div className="flex items-end justify-between gap-3">
                    <p className={`figure ${t.left < 0 ? "text-danger" : ""}`}><Amount>{money(Math.abs(t.left))}</Amount></p>
                    <p className="text-xs text-muted">{t.left < 0 ? "over" : "left"} of {money(l.budget)}</p>
                  </div>
                  {l.budget > 0 && (
                    <ProgressBar aria-label="Budget used" size="sm" value={Math.min(100, (t.total / l.budget) * 100)} color={t.left < 0 ? "danger" : "accent"}>
                      <ProgressBar.Track><ProgressBar.Fill /></ProgressBar.Track>
                    </ProgressBar>
                  )}
                </Card>
              </Link>
            );
          })}
        </div>
      )}

      {ed.isOpen && <ListForm editing={ed.editing} onClose={ed.close} onSaved={(row) => navigate(`/lists/${row.id}`)} />}
    </>
  );
}

// ---------- one list as a table ----------
const COLS = "sm:grid-cols-[2rem_minmax(0,2fr)_4.5rem_7rem_6.5rem_minmax(0,1.5fr)_2rem]";

function ItemRow({ item }) {
  const { update, remove } = useData();
  const url = firstUrl(item.notes);
  return (
    <div className={`group grid grid-cols-[2rem_minmax(0,1fr)_2rem] ${COLS} gap-x-2 gap-y-2 items-center py-2 border-b border-separator`}>
      <button role="checkbox" aria-checked={item.bought} aria-label={`Bought ${item.name}`}
        onClick={() => update("list_items", item.id, { bought: !item.bought })}
        className="rounded-md p-1 -m-1 justify-self-start hover:bg-default transition-colors focus-visible:outline-2 focus-visible:outline-focus">
        <Tick done={item.bought} />
      </button>
      <CommitInput label="Item" value={item.name} className={item.bought ? "text-muted" : ""}
        onCommit={(name) => update("list_items", item.id, { name })} />
      <Button isIconOnly size="sm" variant="ghost" aria-label={`Remove ${item.name}`}
        className="sm:order-last text-muted sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 focus-visible:opacity-100 transition-opacity"
        onPress={() => remove("list_items", item.id)}><TrashBin className="size-4" /></Button>
      <div className="col-start-2 col-span-2 sm:col-span-1 sm:col-start-auto grid grid-cols-[4.5rem_7rem_1fr] sm:contents gap-2 items-center">
        <CommitInput label="Quantity" type="number" value={item.quantity}
          onCommit={(q) => update("list_items", item.id, { quantity: Math.max(1, Math.round(q || 1)) })} />
        <CommitInput label="Price each" type="number" prefix={currencySymbol()} value={item.price}
          onCommit={(price) => update("list_items", item.id, { price: price ?? 0 })} />
        <span className="text-sm text-right pr-2"><Pickable id={`item:${item.id}`} amount={itemTotal(item)}>{money(itemTotal(item))}</Pickable></span>
      </div>
      <div className="col-start-2 col-span-2 sm:col-span-1 sm:col-start-auto flex items-center gap-1 min-w-0">
        <CommitInput label="Notes or link" value={item.notes} placeholder="Notes or link" className="flex-1 min-w-0"
          onCommit={(notes) => update("list_items", item.id, { notes })} />
        {url && (
          <a href={url} target="_blank" rel="noopener noreferrer" aria-label={`Open link for ${item.name}`}
            className="shrink-0 p-2 rounded-md text-muted hover:text-foreground hover:bg-default transition-colors">
            <ArrowUpRightFromSquare className="size-4" />
          </a>
        )}
      </div>
    </div>
  );
}

function AddRow({ listId }) {
  const { create } = useData();
  const blank = { name: "", quantity: "1", price: "", notes: "" };
  const [v, setV] = useState(blank);
  const set = (k) => (e) => setV({ ...v, [k]: e.target.value });
  const add = (e) => {
    e.preventDefault();
    if (!v.name.trim()) return;
    create("list_items", { list_id: listId, name: v.name.trim(), quantity: Math.max(1, Math.round(Number(v.quantity) || 1)),
      price: Number(v.price) || 0, notes: v.notes.trim() });
    setV(blank);
    e.currentTarget.querySelector("input")?.focus();
  };
  return (
    <form onSubmit={add} className={`grid grid-cols-[2rem_minmax(0,1fr)_2rem] ${COLS} gap-2 items-center pt-3`}>
      <Plus className="size-4 text-muted justify-self-center" aria-hidden />
      <Input aria-label="New item" placeholder="Add an item" value={v.name} onChange={set("name")} />
      <Button type="submit" isIconOnly size="sm" variant="secondary" aria-label="Add item" className="sm:order-last"><Plus className="size-4" /></Button>
      <div className="col-start-2 col-span-2 sm:col-span-1 sm:col-start-auto grid grid-cols-[4.5rem_7rem_1fr] sm:contents gap-2">
        <Input aria-label="Quantity" type="number" min="1" step="1" value={v.quantity} onChange={set("quantity")} className="tabular-nums" />
        <Input aria-label="Price each" type="number" min="0" step="0.01" inputMode="decimal" placeholder={`${currencySymbol()} each`} value={v.price} onChange={set("price")} className="tabular-nums" />
        <span className="hidden sm:block" />
      </div>
      <Input aria-label="Notes or link" placeholder="Notes or link" value={v.notes} onChange={set("notes")}
        className="col-start-2 col-span-2 sm:col-span-1 sm:col-start-auto" />
    </form>
  );
}

export function ListDetail() {
  const { id } = useParams();
  const { db } = useData();
  const ed = useEditor();
  const colorOf = usePotColor();
  // ponytail: one remembered view for all lists; per-list memory if you find you want different views
  const [view, setView] = useRemembered("list-items", { sort: { column: "status", direction: "ascending" }, filter: "all" });
  const list = db.lists.find((l) => l.id === id);
  if (!list) {
    return <Empty title="This list doesn't exist any more" action={<Link to="/lists" className="underline">Back to lists</Link>} />;
  }
  if (list.locked) return <LockedCard item={list} kind="list" className="max-w-md" />;
  const t = listTotals(db, list);
  const pot = db.pots.find((p) => p.id === list.pot_id);
  const potBal = pot ? potBalance(db.pot_entries, pot.id) : 0;
  const need = Math.max(list.budget, t.total);
  const toBuy = t.items.filter((i) => !i.bought).length;
  const filtered = t.items.filter((i) => view.filter === "all" || (view.filter === "bought") === i.bought);
  const items = sortRows(filtered, view.sort, {
    status: (i) => `${i.bought ? 1 : 0}${i.created_at}`, // to buy first, then in the order added
    name: (i) => i.name.toLowerCase(),
    quantity: (i) => i.quantity,
    price: (i) => Number(i.price),
    total: (i) => itemTotal(i),
  });
  const onSort = (sort) => setView({ ...view, sort });

  return (
    <>
      <Link to="/lists" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-foreground mb-4">
        <ArrowLeft className="size-3.5" />Budget lists
      </Link>
      <PageHeader title={list.name} meta={pot ? `Paid for from ${pot.name}` : "Not linked to a pot"}>
        {list.private && <LockButton itemKey={`lists:${list.id}`} />}
        <Button variant="secondary" onPress={() => ed.open(list)}>Edit list</Button>
      </PageHeader>

      <div className="flex flex-col gap-6">
        <div className="stat-row grid grid-cols-2 lg:grid-cols-4 gap-6">
          <Stat label={t.left < 0 ? "Over budget" : "Left to spend"} value={money(Math.abs(t.left))} tone={t.left < 0 ? "bad" : undefined}
            hint={t.left < 0 ? "Trim something or raise the budget" : undefined} />
          <Stat label="Budget" value={money(list.budget)} />
          <Stat label="Planned" value={money(t.total)} hint={`${t.items.length} item${t.items.length === 1 ? "" : "s"}`} />
          <Stat label="Bought so far" value={money(t.bought)} hint={`${money(t.total - t.bought)} still to buy`} />
        </div>

        {pot && (
          <p className="text-sm rounded-md bg-default px-4 py-3 flex items-center gap-2">
            <Dot color={colorOf(pot)} />
            <span>
              {pot.name} has <span className="font-medium tabular-nums">{money(potBal)}</span>.{" "}
              {potBal >= need ? "That covers this list."
                : `You're ${money(need - potBal)} short. At ${money(pot.monthly)}/month you can afford it by ${eta(monthsTo(potBal, need, pot.monthly, pot.rate))}.`}
            </span>
          </p>
        )}

        <Card className="section p-4 sm:p-6 gap-4">
          <FilterTabs label="Show" value={view.filter} onChange={(filter) => setView({ ...view, filter })}
            options={[["all", "All", t.items.length], ["tobuy", "To buy", toBuy], ["bought", "Bought", t.items.length - toBuy]]} />
          <div>
            <div role="row" className={`hidden sm:grid ${COLS} gap-2 text-xs text-muted pb-2 border-b border-separator`}>
              <SortHeader sort={view.sort} column="status" onSort={onSort}><span className="sr-only">Bought</span><Tick done className="size-3.5" /></SortHeader>
              <SortHeader sort={view.sort} column="name" onSort={onSort}>Item</SortHeader>
              <SortHeader sort={view.sort} column="quantity" onSort={onSort} firstDirection="descending">Qty</SortHeader>
              <SortHeader sort={view.sort} column="price" onSort={onSort} firstDirection="descending">Price each</SortHeader>
              <span className="pr-2 flex justify-end"><SortHeader sort={view.sort} column="total" onSort={onSort} align="right" firstDirection="descending">Total</SortHeader></span>
              <span role="columnheader">Notes or link</span><span />
            </div>
            <div className="sm:hidden flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted pb-2 border-b border-separator">
              Sort by
              {[["status", "To buy first"], ["name", "Name"], ["total", "Total"]].map(([c, label]) => (
                <SortHeader key={c} sort={view.sort} column={c} onSort={onSort} firstDirection={c === "total" ? "descending" : "ascending"}>{label}</SortHeader>
              ))}
            </div>
          {items.length === 0 && (
            <p className="text-sm text-muted py-4">
              {t.items.length === 0 ? "No items yet. Add the first one below." : view.filter === "bought" ? "Nothing bought yet." : "Everything's bought."}
            </p>
          )}
          {items.map((i) => <ItemRow key={i.id} item={i} />)}
          <AddRow listId={list.id} />
          </div>
        </Card>
      </div>

      {ed.isOpen && <ListForm editing={ed.editing} onClose={ed.close} />}
    </>
  );
}
