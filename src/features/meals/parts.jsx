import { Field, SelectField } from "../../components/fields.jsx";
import { FormModal } from "../../components/FormModal.jsx";
import { useData } from "../../data.jsx";

export const firstUrl = (text) => text?.match(/https?:\/\/\S+/)?.[0];

// This week's plan lives in one setting:
// { ids: picked meal ids, pinned: ids kept when shuffling, got: ticked list keys, extras: one-off items,
//   removed: list keys not needed this week,
//   shops: this week's finished shops (spend ids),
//   counts: how many of each kind to pick }. Older plans had a single `count` for dinners.
export const KINDS = [["dinner", "Dinners"], ["lunch", "Lunches"], ["breakfast", "Breakfasts"]];
export const kindOf = (m) => m.kind || "dinner";
const KIND_EMOJI = { dinner: "🍽️", lunch: "🥪", breakfast: "🥣" };
export const mealEmoji = (m) => m.emoji || KIND_EMOJI[kindOf(m)];

export function MealForm({ editing, onClose }) {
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
