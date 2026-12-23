import { Button, Card, Input, toast } from "@heroui/react";
import { Link } from "react-router-dom";
import { ArrowRight, ArrowUpRightFromSquare, ArrowsRotateRight, BookOpen, Copy, Pin, PinFill, Plus, Shuffle, Xmark } from "@gravity-ui/icons";
import { useData } from "../data.jsx";
import { AISLES, aisleOf, pickMeals, shoppingList } from "../calc.js";
import { Empty, Field, FormModal, InfoTip, SelectField, PageHeader, useEditor } from "../ui.jsx";
import { Check } from "./Today.jsx";

const firstUrl = (text) => text?.match(/https?:\/\/\S+/)?.[0];

// This week's plan lives in one setting:
// { ids: picked meal ids, pinned: ids kept when shuffling, got: ticked list keys, extras: one-off items,
//   counts: how many of each kind to pick }. Older plans had a single `count` for dinners.
const KINDS = [["dinner", "Dinners"], ["lunch", "Lunches"], ["breakfast", "Breakfasts"]];
const kindOf = (m) => m.kind || "dinner";
const KIND_EMOJI = { dinner: "🍽️", lunch: "🥪", breakfast: "🥣" };
const mealEmoji = (m) => m.emoji || KIND_EMOJI[kindOf(m)];
const AISLE_EMOJI = { "Fruit & veg": "🥬", "Meat & fish": "🥩", "Dairy & eggs": "🧀", Bakery: "🍞", Cupboard: "🥫", Frozen: "🧊", Household: "🧻", Other: "🛒" };
function usePlan() {
  const { db, setting, setSetting } = useData();
  const stored = setting("meal-week", {});
  const plan = { ids: [], pinned: [], got: [], extras: [], ...stored,
    counts: { dinner: stored.count ?? 7, lunch: 5, breakfast: 7, ...stored.counts } };
  const meals = db.meals.filter((m) => !m.always);
  const picked = plan.ids.map((id) => meals.find((m) => m.id === id)).filter(Boolean);
  const save = (patch) => setSetting("meal-week", { ...plan, ...patch });
  return { plan, meals, picked, staples: db.meals.filter((m) => m.always), save };
}

function MealForm({ editing, onClose }) {
  const { create, update, remove } = useData();
  const save = async (v) => {
    const data = { name: v.name.trim(), emoji: v.emoji.trim(), kind: v.kind, ingredients: v.ingredients.trim(), notes: v.notes.trim() };
    if (editing.id) await update("meals", editing.id, data);
    else await create("meals", data);
  };
  return (
    <FormModal isOpen onClose={onClose} title={editing.id ? "Edit meal" : "Add a meal"} onSubmit={save}
      onDelete={editing.id && (() => remove("meals", editing.id).then(() => true))}>
      <Field label="Name" name="name" required defaultValue={editing.name} placeholder="e.g. Spag bol" />
      <Field label="Emoji (optional)" name="emoji" defaultValue={editing.emoji} placeholder="🍝" />
      <SelectField label="For" name="kind" defaultValue={editing.kind || "dinner"}
        options={KINDS.map(([id, label]) => ({ id, label: label.slice(0, -1).replace(/e$/, "") }))} />
      <div className="flex flex-col gap-1">
        <label htmlFor="meal-ingredients" className="text-sm font-medium">Ingredients</label>
        <textarea id="meal-ingredients" name="ingredients" rows={7} defaultValue={editing.ingredients}
          placeholder={"One per line, e.g.\n500g mince\n2 onions\nSpaghetti"}
          className="rounded-2xl border border-border bg-field text-field-foreground px-3 py-2 text-sm" />
        <span className="text-xs text-muted">Start a line with a number to count it: "2 onions" in two meals makes 4 onions</span>
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="meal-notes" className="text-sm font-medium">Recipe link or notes</label>
        <textarea id="meal-notes" name="notes" rows={2} defaultValue={editing.notes}
          placeholder="e.g. https://www.bbcgoodfood.com/… or double it for leftovers"
          className="rounded-2xl border border-border bg-field text-field-foreground px-3 py-2 text-sm" />
      </div>
    </FormModal>
  );
}

// Things bought every week, typed straight into the box. Saved when you click away; merged into the shopping list.
function Staples({ staples }) {
  const { create, update } = useData();
  const [first] = staples; // ponytail: one staples row; older extra ones still count on the list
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
  const extras = { ingredients: plan.extras.join("\n") };
  const extraKeys = new Set(shoppingList([extras]).map((i) => i.key));
  const items = shoppingList([...picked, ...staples, extras])
    .map((i) => ({ ...i, aisle: aisleOf(i.name) }))
    .sort((a, b) => AISLES.indexOf(a.aisle) - AISLES.indexOf(b.aisle));
  const aisles = AISLES.map((a) => [a, items.filter((i) => i.aisle === a)]).filter(([, xs]) => xs.length);
  const got = new Set(plan.got);
  const left = items.filter((i) => !got.has(i.key));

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
    save({ ...pickWeek(), got: [], extras: [] });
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
  const removeExtra = (key) => save({ extras: plan.extras.filter((x) => shoppingList([{ ingredients: x }])[0]?.key !== key) });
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
              {left.length > 0 && <Button size="sm" variant="secondary" onPress={copy}><Copy className="size-4" />Copy</Button>}
            </div>
            {items.length > 0 && (
              <div className="flex flex-col gap-2">
                <span className="text-sm text-muted tabular-nums">{left.length ? `${items.length - left.length} of ${items.length} in the basket` : "All got. Press Next week when you're ready to plan again"}</span>
                <div className="h-2 rounded-full bg-default overflow-hidden" role="progressbar" aria-label="Shopping list done"
                  aria-valuenow={Math.round(pct * 100)} aria-valuemin={0} aria-valuemax={100}>
                  <div className="h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${pct * 100}%` }} />
                </div>
              </div>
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
                      {extraKeys.has(i.key) && (
                        <Button isIconOnly size="sm" variant="ghost" className="text-muted mr-1" aria-label={`Remove ${i.name}`} onPress={() => removeExtra(i.key)}>
                          <Xmark className="size-3.5" />
                        </Button>
                      )}
                    </div>
                  );
                })}
              </section>
            )) : <p className="text-sm text-muted">Pick this week's meals to build the list.</p>}
          </Card>
        </div>
      )}
      {ed.isOpen && <MealForm editing={ed.editing} onClose={ed.close} />}
    </>
  );
}

// Sub-page: every saved meal as a card. Tap one to edit its ingredients or recipe.
export function MealLibrary() {
  const { db } = useData();
  const ed = useEditor();
  const meals = db.meals.filter((m) => !m.always).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <>
      <PageHeader title="Your meals" description="The meals the Food shop picks from. Tap one to change its ingredients or recipe.">
        <Button onPress={() => ed.open()}><Plus className="size-4" />Add meal</Button>
      </PageHeader>
      {!meals.length ? (
        <Empty title="No meals yet" action={<Button variant="secondary" onPress={() => ed.open()}><Plus className="size-4" />Add your first meal</Button>}>
          Add the meals you cook most weeks with their ingredients.
        </Empty>
      ) : (
        <div className="flex flex-col gap-8">
        {KINDS.map(([kind, title]) => [title, meals.filter((m) => kindOf(m) === kind)]).filter(([, xs]) => xs.length).map(([title, xs]) => (
        <section key={title} className="flex flex-col gap-3">
        <h2 className="text-lg font-medium">{title} <span className="text-muted font-normal text-sm">· {xs.length}</span></h2>
        <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
          {xs.map((m) => {
            const lines = m.ingredients.split("\n").map((l) => l.trim()).filter(Boolean);
            const url = firstUrl(m.notes);
            const note = m.notes?.replace(url, "").trim();
            return (
              <Card key={m.id} className="p-5 gap-3 cursor-pointer transition-transform hover:-translate-y-0.5" role="button" tabIndex={0}
                onClick={() => ed.open(m)} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), ed.open(m))}>
                <div className="flex items-center gap-3">
                  <span aria-hidden className="size-11 shrink-0 rounded-2xl grid place-items-center text-2xl bg-default">{mealEmoji(m)}</span>
                  <span className="flex-1 min-w-0 font-medium flex items-center gap-1.5">
                    {m.name}
                    {url && <a href={url} target="_blank" rel="noreferrer" aria-label={`${m.name} recipe`} onClick={(e) => e.stopPropagation()}
                      className="text-muted hover:text-accent"><ArrowUpRightFromSquare className="size-3.5" /></a>}
                  </span>
                  <span className="text-xs text-muted tabular-nums shrink-0">{lines.length} items</span>
                </div>
                <p className="text-sm text-muted line-clamp-2">{lines.join(", ") || "No ingredients yet"}</p>
                {note && <p className="text-xs text-muted truncate">{note}</p>}
              </Card>
            );
          })}
        </div>
        </section>
        ))}
        </div>
      )}
      {ed.isOpen && <MealForm editing={ed.editing} onClose={ed.close} />}
    </>
  );
}
