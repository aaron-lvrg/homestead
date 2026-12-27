import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ArrowsRotateRight, ArrowUpRightFromSquare, BookOpen, ChevronRight, Copy, Pin, PinFill, Plus, Shuffle, TrashBin } from "@gravity-ui/icons";
import { Button, Card, Input, toast } from "@heroui/react";
import { dateLabel } from "../../../shared/dates.js";
import { aisleOf, AISLES, listItem, newlyGot, pickMeals, readShop, shoppingList, weekList } from "../../../shared/food.js";
import { money } from "../../../shared/format.js";
import { useEditor } from "../../components/FormModal.jsx";
import { InfoTip } from "../../components/InfoTip.jsx";
import { PageHeader } from "../../components/PageHeader.jsx";
import { Empty } from "../../components/Section.jsx";
import { useData } from "../../data.jsx";
import { PasteList } from "./PasteList.jsx";
import { ShopForm } from "./ShopForm.jsx";
import { useShops } from "./Shops.jsx";
import { Check } from "../routine/Check.jsx";
import { firstUrl, kindOf, KINDS, mealEmoji, MealForm } from "./parts.jsx";

const AISLE_EMOJI = { "Fruit & veg": "🥬", "Meat & fish": "🥩", "Dairy & eggs": "🧀", Bakery: "🍞", Cupboard: "🥫", Frozen: "🧊", Household: "🧻", Other: "🛒" };
function usePlan() {
  const { db, setting, setSetting } = useData();
  const stored = setting("meal-week", {});
  const plan = { ids: [], pinned: [], got: [], extras: [], removed: [], shops: [], ...stored,
    counts: { dinner: stored.count ?? 7, lunch: 5, breakfast: 7, ...stored.counts } };
  const meals = db.meals.filter((m) => !m.always);
  const picked = plan.ids.map((id) => meals.find((m) => m.id === id)).filter(Boolean);
  const save = (patch) => setSetting("meal-week", { ...plan, ...patch });
  return { plan, meals, picked, staples: db.meals.filter((m) => m.always), save };
}

// Things bought every week, typed straight into the box. Saved when you click away; merged into the shopping list.
function Staples({ staples }) {
  const { create, update } = useData();
  const [first] = staples; // one staples row; older extra ones still count on the list
  const save = (e) => {
    const ingredients = e.target.value.trim();
    if (ingredients === (first?.ingredients ?? "")) return;
    if (first) update("meals", first.id, { ingredients });
    else create("meals", { name: "Every week", ingredients, always: true });
  };
  return (
    <Card className="section p-4 sm:p-6 gap-3">
      <div className="flex flex-col gap-0.5">
        <h2 className="text-lg font-medium flex items-center gap-1">Every week
          <InfoTip label="About Every week">Things you buy every week, like milk, eggs and bread. One per line; they're added to the shopping list every week.</InfoTip>
        </h2>
      </div>
      <textarea key={first?.id ?? "new"} aria-label="Things you buy every week" rows={8} defaultValue={first?.ingredients} onBlur={save}
        placeholder={"Milk\nEggs\nBread"}
        className="[field-sizing:content] min-h-40 rounded-2xl border border-border bg-field text-field-foreground px-4 py-3 text-sm leading-6" />
    </Card>
  );
}

export default function Meals() {
  const { db } = useData();
  const ed = useEditor();
  const { plan, meals, picked, staples, save } = usePlan();
  const needed = shoppingList([...picked, ...staples]);
  const removed = needed.filter((i) => plan.removed.includes(i.key));
  const items = weekList(plan, [...picked, ...staples])
    .map((i) => ({ ...i, aisle: aisleOf(i.name) }))
    .sort((a, b) => AISLES.indexOf(a.aisle) - AISLES.indexOf(b.aisle));
  const aisles = AISLES.map((a) => [a, items.filter((i) => i.aisle === a)]).filter(([, xs]) => xs.length);
  const got = new Set(plan.got);
  const left = items.filter((i) => !got.has(i.key));
  const [finishing, setFinishing] = useState(false);
  const [pasting, setPasting] = useState(false);
  const [last] = useShops();
  const weekShops = db.spends.filter((s) => s.shop && plan.shops.includes(s.id));
  const bought = newlyGot(items, got, weekShops);
  const mainDone = weekShops.some((s) => !readShop(s).topUp);
  const thisShop = { items: bought.map(listItem), topUp: mainDone, // the week's meals go with its main shop
    meals: mainDone ? {} : Object.fromEntries(KINDS.map(([kind]) => [kind, picked.filter((m) => kindOf(m) === kind).map((m) => `${mealEmoji(m)} ${m.name}`)])) };

  // Each kind is picked on its own. Pinned meals stay; the rest are re-picked, avoiding this week's.
  // Shuffling only changes the meals: what's in the basket and the one-offs stay.
  const pickWeek = () => {
    const keep = plan.pinned.filter((id) => plan.ids.includes(id) && meals.some((m) => m.id === id));
    const ids = KINDS.flatMap(([kind]) => {
      const kept = keep.filter((id) => kindOf(meals.find((m) => m.id === id)) === kind);
      const pool = meals.filter((m) => kindOf(m) === kind && !keep.includes(m.id));
      return [...kept, ...pickMeals(pool, Math.max(0, plan.counts[kind] - kept.length), plan.ids).map((m) => m.id)];
    });
    return { ids, pinned: keep };
  };
  const shuffle = () => save(pickWeek());
  // A fresh week: new meals, nothing ticked, no one-offs. Pinned meals and the every-week things carry over.
  const nextWeek = () => {
    save({ ...pickWeek(), got: [], extras: [], removed: [], shops: [] });
    const id = toast("New week started", { description: "Fresh meals, and the list is unticked", timeout: 8000,
      actionProps: { children: "Undo", variant: "secondary", onPress: () => { save(plan); toast.close(id); } } });
  };
  const pin = (id) => save({ pinned: plan.pinned.includes(id) ? plan.pinned.filter((x) => x !== id) : [...plan.pinned, id] });
  const addExtra = (e) => {
    e.preventDefault();
    const text = new FormData(e.currentTarget).get("extra").trim();
    if (!text) return;
    save({ extras: [...plan.extras, text] });
    e.currentTarget.reset();
  };
  const removeItem = (key) => save({ extras: plan.extras.filter((x) => shoppingList([{ ingredients: x }])[0]?.key !== key), got: plan.got.filter((k) => k !== key),
    removed: needed.some((i) => i.key === key) ? [...new Set([...plan.removed, key])] : plan.removed });
  const putBack = (key) => save({ removed: plan.removed.filter((k) => k !== key) });
  const tickPasted = (keys, extras) => {
    save({ extras: [...plan.extras, ...extras], got: [...new Set([...plan.got, ...keys, ...shoppingList([{ ingredients: extras.join("\n") }]).map((i) => i.key)])] });
    const id = toast(`${keys.length + extras.length} ticked off`, { timeout: 8000,
      actionProps: { children: "Undo", variant: "secondary", onPress: () => { save({ extras: plan.extras, got: plan.got }); toast.close(id); } } });
  };
  const reroll = (id) => {
    const kind = kindOf(meals.find((m) => m.id === id));
    const [next] = pickMeals(meals.filter((m) => kindOf(m) === kind && !plan.ids.includes(m.id)), 1);
    if (!next) return toast("No other meals to swap in. Add a few more");
    save({ ids: plan.ids.map((x) => (x === id ? next.id : x)), pinned: plan.pinned.filter((x) => x !== id) });
  };
  const toggle = (key) => save({ got: got.has(key) ? plan.got.filter((k) => k !== key) : [...plan.got, key] });
  const label = (i) => { const n = i.name[0].toUpperCase() + i.name.slice(1); return i.qty > 1 ? `${n} ×${i.qty}` : n; };
  const copy = async () => {
    try { await navigator.clipboard.writeText(aisles.map(([a, xs]) => [a, ...xs.filter((i) => !got.has(i.key)).map(label)]).filter((g) => g.length > 1).map((g) => g.join("\n")).join("\n\n")); toast.success("Shopping list copied"); }
    catch { toast.danger("Couldn't copy. Your browser blocked it"); }
  };

  const pct = items.length ? (items.length - left.length) / items.length : 0;
  const kinds = KINDS.filter(([kind]) => meals.some((m) => kindOf(m) === kind));

  return (
    <>
      <PageHeader title="Food shop" description="Shuffle a week of meals and the shopping list writes itself. Next week picks new meals and starts the list again; pinned meals and the every-week things stay.">
        {picked.length > 0 && <Button variant="secondary" onPress={nextWeek}>Next week<ArrowRight className="size-4" /></Button>}
        {meals.length > 0 && <Link to="/meals/saved" className="button button--secondary"><BookOpen className="size-4" />Your meals ({meals.length})</Link>}
      </PageHeader>

      {!db.meals.length ? (
        <Empty title="No meals yet" action={<Button onPress={() => ed.open()}><Plus className="size-4" />Add your first meal</Button>}>
          Add the meals you cook most weeks with their ingredients. Things you buy every week, like milk and bread, go in their own box once you've added a meal.
        </Empty>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="flex flex-col gap-6 [&>*:last-child]:flex-1">
            <Card className="section p-4 sm:p-6 gap-5">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-lg font-medium">This week</h2>
                <Button onPress={shuffle} isDisabled={!meals.length}><Shuffle className="size-4" />{picked.length ? "Shuffle" : "Pick this week"}</Button>
              </div>
              {kinds.map(([kind, title]) => {
                const saved = meals.filter((m) => kindOf(m) === kind).length;
                const these = picked.filter((m) => kindOf(m) === kind);
                return (
                  <section key={kind} className="flex flex-col gap-1">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <h3 className="text-xs font-medium text-muted">{title}</h3>
                      <label className="flex items-center gap-2 text-xs text-muted">
                        {saved < plan.counts[kind] && <span>only {saved} saved</span>}
                        <select value={plan.counts[kind]} aria-label={`${title} to pick`}
                          onChange={(e) => save({ counts: { ...plan.counts, [kind]: Number(e.target.value) } })}
                          className="picker tabular-nums">
                          {Array.from({ length: 15 }, (_, n) => <option key={n} value={n}>{n}</option>)}
                        </select>
                      </label>
                    </div>
                    {these.length ? these.map((m) => {
                      const pinned = plan.pinned.includes(m.id);
                      const url = firstUrl(m.notes);
                      const note = m.notes?.replace(url, "").trim();
                      return (
                        <div key={m.id} className={`flex items-center gap-3 rounded-2xl px-3 py-2.5 ${pinned ? "bg-accent-soft" : "bg-default/60"}`}>
                          <span aria-hidden className="text-xl w-7 text-center">{mealEmoji(m)}</span>
                          <div className="min-w-0 flex-1 flex flex-col">
                            <span className="text-[15px] flex items-center gap-1.5">
                              {m.name}
                              {url && <a href={url} target="_blank" rel="noreferrer" aria-label={`${m.name} recipe`} className="text-muted hover:text-accent"><ArrowUpRightFromSquare className="size-3.5" /></a>}
                            </span>
                            {note && <span className={`text-xs truncate ${pinned ? "text-foreground/75" : "text-muted"}`}>{note}</span>}
                          </div>
                          <Button isIconOnly size="sm" variant="ghost" aria-label={pinned ? `Unpin ${m.name}` : `Keep ${m.name} when shuffling`}
                            aria-pressed={pinned} className={pinned ? "text-accent-ink" : "text-muted"} onPress={() => pin(m.id)}>
                            {pinned ? <PinFill className="size-4" /> : <Pin className="size-4" />}
                          </Button>
                          <Button isIconOnly size="sm" variant="ghost" className="text-muted" aria-label={`Swap ${m.name} for another meal`} onPress={() => reroll(m.id)}>
                            <ArrowsRotateRight className="size-4" />
                          </Button>
                        </div>
                      );
                    }) : <p className="text-sm text-muted px-1 py-2">{plan.counts[kind] ? "None picked yet. Press Pick this week" : "Not picking any this week"}</p>}
                  </section>
                );
              })}
            </Card>
            <Staples staples={staples} />
          </div>

          <Card className="section p-4 sm:p-6 gap-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-lg font-medium">Shopping list</h2>
              {items.length > 0 && <Button size="sm" variant={bought.length ? "primary" : "secondary"} onPress={() => setFinishing(true)}>Finish shop</Button>}
            </div>
            {items.length > 0 && (
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm text-muted tabular-nums">{left.length ? `${items.length - left.length} of ${items.length} in the basket` : bought.length ? "All got. Press Finish shop to log what it cost" : "All got. Press Next week when you're ready to plan again"}</span>
                  {left.length > 0 && (
                    <div className="flex gap-2 shrink-0">
                      <Button size="sm" variant="secondary" onPress={copy}><Copy className="size-4" />Copy</Button>
                      <Button size="sm" variant="secondary" onPress={() => setPasting(true)}>Paste</Button>
                    </div>
                  )}
                </div>
                <div className="h-2 rounded-full bg-default overflow-hidden" role="progressbar" aria-label="Shopping list done"
                  aria-valuenow={Math.round(pct * 100)} aria-valuemin={0} aria-valuemax={100}>
                  <div className="h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${pct * 100}%` }} />
                </div>
              </div>
            )}
            {last && (
              <Link to="/meals/shops" className="-mt-2 self-start inline-flex items-center gap-0.5 text-sm text-muted hover:text-foreground">
                Last shop {money(last.amount)}, {dateLabel(last.date)}<ChevronRight className="size-3.5" aria-hidden />
              </Link>
            )}
            <form onSubmit={addExtra} className="flex gap-2">
              <Input name="extra" aria-label="Add a one-off item" placeholder="Add something just for this week" className="flex-1" />
              <Button type="submit" variant="secondary" isIconOnly aria-label="Add to list"><Plus className="size-4" /></Button>
            </form>
            {items.length ? aisles.map(([aisle, xs]) => (
              <section key={aisle} className="flex flex-col gap-0.5">
                <h3 className="text-xs font-medium text-muted mb-1 flex items-center gap-1.5"><span aria-hidden>{AISLE_EMOJI[aisle]}</span>{aisle}</h3>
                {xs.map((i) => {
                  const on = got.has(i.key);
                  return (
                    <div key={i.key} className="press flex items-center rounded-2xl hover:bg-default">
                      <button type="button" onClick={() => toggle(i.key)} aria-pressed={on}
                        className="flex-1 flex items-center gap-3 px-3 py-2 text-left text-[15px]">
                        <Check done={on} /><span className={on ? "text-muted line-through" : ""}>{label(i)}</span>
                      </button>
                      <Button isIconOnly size="sm" variant="ghost" className="text-muted mr-1" aria-label={`Remove ${i.name}`} onPress={() => removeItem(i.key)}>
                        <TrashBin className="size-4" />
                      </Button>
                    </div>
                  );
                })}
              </section>
            )) : <p className="text-sm text-muted">{removed.length ? "Nothing left on the list." : "Pick this week's meals to build the list."}</p>}
            {removed.length > 0 && (
              <details className="text-sm text-muted">
                <summary className="cursor-pointer">{removed.length} removed this week</summary>
                <ul className="mt-2 flex flex-col">
                  {removed.map((i) => (
                    <li key={i.key} className="flex items-center justify-between gap-3 px-3 py-1">
                      <span>{label(i)}</span>
                      <Button size="sm" variant="ghost" aria-label={`Put back ${i.name}`} onPress={() => putBack(i.key)}>Put back</Button>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </Card>
        </div>
      )}
      {finishing && <ShopForm shop={thisShop} onSaved={(id) => save({ shops: [...plan.shops, id] })} onClose={() => setFinishing(false)} />}
      {pasting && <PasteList items={items} got={got} onSave={tickPasted} onClose={() => setPasting(false)} />}
      {ed.isOpen && <MealForm editing={ed.editing} onClose={ed.close} />}
    </>
  );
}
