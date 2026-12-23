import { useState } from "react";
import { ChevronLeft, ChevronRight, Plus } from "@gravity-ui/icons";
import { Button, toast } from "@heroui/react";
import { isoDate } from "../../../shared/dates.js";
import { region } from "../../../shared/format.js";
import { Field, SelectField } from "../../components/fields.jsx";
import { FormModal, useEditor } from "../../components/FormModal.jsx";
import { PageHeader } from "../../components/PageHeader.jsx";
import { Section } from "../../components/Section.jsx";
import { useData } from "../../data.jsx";
import { shiftMonth } from "./months.js";
import { PersonMonth } from "./PersonMonth.jsx";

function ItemForm({ editing, onClose }) {
  const { db, create, update } = useData();
  const save = async (v) => {
    const data = { name: v.name.trim(), emoji: v.emoji.trim(), per: v.per, target: v.per === "week" ? Math.max(1, Math.min(7, v.target || 1)) : 1 };
    if (editing.id) await update("routine_items", editing.id, data);
    else await create("routine_items", { ...data, sort: Math.max(0, ...db.routine_items.map((i) => i.sort)) + 1 });
  };
  return (
    <FormModal isOpen onClose={onClose} title={editing.id ? "Edit routine item" : "Add to your routine"} numbers={["target"]} onSubmit={save}
      onDelete={editing.id && (async () => {
        await update("routine_items", editing.id, { active: false });
        const id = toast(`Removed ${editing.name}`, { description: "Past ticks stay in your history", timeout: 6000,
          actionProps: { children: "Undo", variant: "secondary", onPress: () => { update("routine_items", editing.id, { active: true }); toast.close(id); } } });
        return true;
      })}>
      <Field label="What" name="name" required defaultValue={editing.name} placeholder="e.g. Read for 10 minutes" />
      <Field label="Emoji (optional)" name="emoji" defaultValue={editing.emoji} placeholder="📚" />
      <SelectField label="How often" name="per" defaultValue={editing.per || "day"}
        options={[{ id: "day", label: "Baseline: every day" }, { id: "week", label: "Desirable: a few times a week" }]} />
      <Field label="Times a week (desirables only)" name="target" type="number" min="1" step="1" defaultValue={editing.target ?? 3} />
    </FormModal>
  );
}

export default function Routine() {
  const { db, owner } = useData();
  const ed = useEditor();
  const [ym, setYm] = useState(isoDate().slice(0, 7));
  const who = owner === "all" ? ["a", "b"] : [owner];
  const items = db.routine_items.filter((i) => i.active).sort((a, b) => a.sort - b.sort);
  const label = new Date(`${ym}-15T12:00:00`).toLocaleDateString(region().locale, { month: "long", year: "numeric" });
  return (
    <>
      <PageHeader title="Routine" description="Your year at a glance: the darker the square, the more of your baseline you did. Tap a square to see that month.">
        <div className="flex items-center justify-center gap-1 w-full sm:w-auto">
          <Button isIconOnly variant="ghost" aria-label="Previous month" onPress={() => setYm(shiftMonth(ym, -1))}><ChevronLeft className="size-4" /></Button>
          <span className="text-sm font-medium w-32 text-center">{label}</span>
          <Button isIconOnly variant="ghost" aria-label="Next month" isDisabled={ym >= isoDate().slice(0, 7)} onPress={() => setYm(shiftMonth(ym, 1))}><ChevronRight className="size-4" /></Button>
        </div>
      </PageHeader>
      <div className="flex flex-col gap-6">
        <div className="grid gap-6">
          {who.map((o) => <PersonMonth key={o} owner={o} ym={ym} setYm={setYm} />)}
        </div>
        <Section title="Your routine" description="Shared by both of you; you each tick your own"
          action={<Button size="sm" variant="secondary" onPress={() => ed.open()}><Plus className="size-4" />Add</Button>}>
          <ul className="grid gap-x-6 sm:grid-cols-2">
            {items.map((i) => (
              <li key={i.id}>
                <button type="button" onClick={() => ed.open(i)} className="w-full flex items-center gap-3 py-2.5 text-left text-sm border-b border-separator hover:text-accent">
                  <span aria-hidden className="w-5 text-center">{i.emoji}</span>
                  <span className="flex-1">{i.name}</span>
                  <span className="text-xs text-muted">{i.per === "day" ? "Every day" : `${i.target}× a week`}</span>
                </button>
              </li>
            ))}
          </ul>
        </Section>
      </div>
      {ed.isOpen && <ItemForm editing={ed.editing} onClose={ed.close} />}
    </>
  );
}
