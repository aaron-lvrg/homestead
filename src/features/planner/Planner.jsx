import { useState } from "react";
import { Plus } from "@gravity-ui/icons";
import { Button, Card, Label, ProgressBar } from "@heroui/react";
import { dateLabel, isoDate } from "../../../shared/dates.js";
import { currencySymbol, money } from "../../../shared/format.js";
import { goalStatus, potBalance, startWait } from "../../../shared/pots.js";
import { confirmDelete } from "../../components/ConfirmHost.jsx";
import { Field, SelectField } from "../../components/fields.jsx";
import { FormModal, useEditor } from "../../components/FormModal.jsx";
import { PageHeader } from "../../components/PageHeader.jsx";
import { Empty } from "../../components/Section.jsx";
import { useData } from "../../data.jsx";
import { usePotColor } from "../../hooks/usePotColor.js";

const GOAL_CATEGORIES = [
  { id: "home", label: "Home" }, { id: "wedding", label: "Wedding" }, { id: "family", label: "Family / baby" },
  { id: "car", label: "Car" }, { id: "travel", label: "Travel" }, { id: "education", label: "Education" },
  { id: "safety", label: "Safety net" }, { id: "other", label: "Other" },
];
const catLabel = (id) => GOAL_CATEGORIES.find((c) => c.id === id)?.label ?? id;

const STATUS = {
  done: { label: "Done", dot: "bg-success" },
  ready: { label: "Money's there", dot: "bg-success" },
  "on-track": { label: "On track", dot: "bg-success" },
  behind: { label: "Behind", dot: "bg-warning" },
  "no-date": { label: "No date set", dot: "bg-muted/50" },
  "no-target": { label: "No amount set", dot: "bg-muted/50" },
  "no-pot": { label: "Not saving yet", dot: "bg-muted/50" },
};

function goalInfo(db, goal) {
  const pot = db.pots.find((p) => p.id === goal.pot_id);
  const saved = pot ? potBalance(db.pot_entries, pot.id) : 0;
  const status = goalStatus(goal, saved, pot?.monthly ?? 0, isoDate(), pot?.rate, pot ? startWait(pot) : 0);
  // Without a pot there's nothing saving towards it, so "behind"/"on track" would be misleading.
  if (!pot && ["behind", "on-track"].includes(status.state)) return { pot, saved, ...status, state: "no-pot" };
  return { pot, saved, ...status };
}

function GoalStatusChip({ state }) {
  const s = STATUS[state];
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted whitespace-nowrap">
      <span className={`size-2 swatch ${s.dot}`} aria-hidden />{s.label}
    </span>
  );
}

function GoalCard({ goal, onEdit }) {
  const { db } = useData();
  const g = goalInfo(db, goal);
  const colorOf = usePotColor();
  return (
    <Card className={`p-5 ${goal.done ? "opacity-60" : ""}`}>
      <Card.Header className="flex-row items-start justify-between gap-2">
        <div className="min-w-0">
          <Card.Title className="text-[15px] font-medium">{goal.name}</Card.Title>
          <div className="flex flex-wrap items-center gap-2 mt-1">
            <span className="text-xs text-muted">{catLabel(goal.category)}</span><GoalStatusChip state={g.state} />
          </div>
        </div>
        <Button size="sm" variant="ghost" onPress={onEdit}>Edit</Button>
      </Card.Header>
      <Card.Content className="gap-3 text-sm">
        {goal.target > 0 && g.pot && (
          <ProgressBar aria-label="Saved so far" value={Math.min(100, (g.saved / goal.target) * 100)}>
            <Label>{money(g.saved)} of {money(goal.target)} in {g.pot.name}</Label>
            <ProgressBar.Output />
            <ProgressBar.Track><ProgressBar.Fill style={{ background: colorOf(g.pot) }} /></ProgressBar.Track>
          </ProgressBar>
        )}
        {goal.target > 0 && !g.pot && <p>Costs about <span className="font-medium tabular-nums">{money(goal.target)}</span>. Link a pot to track saving towards it.</p>}
        {g.state === "behind" && g.pot && (
          <p>To hit {dateLabel(goal.target_date)} you need about <span className="font-medium tabular-nums">{money(g.needMonthly)}/month</span>. {g.pot.name} gets {money(g.pot.monthly)}.</p>
        )}
        {g.state === "on-track" && g.pot && <p className="text-muted">{money(g.pot.monthly)}/month gets you there in time</p>}
        {goal.notes && <p className="text-muted whitespace-pre-line">{goal.notes}</p>}
      </Card.Content>
    </Card>
  );
}

export default function Planner() {
  const { db, create, update, remove } = useData();
  const ed = useEditor();
  const [showDone, setShowDone] = useState(false);
  const goals = db.goals.filter((g) => showDone || !g.done)
    .sort((a, b) => (a.target_date || "9999").localeCompare(b.target_date || "9999"));
  const byYear = {};
  for (const g of goals) (byYear[g.target_date?.slice(0, 4) || "Someday"] ??= []).push(g);
  const potOptions = [{ id: "", label: "Not linked" }, ...db.pots.filter((p) => !p.locked).map((p) => ({ id: p.id, label: p.name }))];

  const save = async (v) => {
    const data = { ...v, pot_id: v.pot_id || null, target_date: v.target_date || null, done: v.done === "yes" };
    if (ed.editing.id) await update("goals", ed.editing.id, data);
    else await create("goals", data);
  };

  return (
    <>
      <PageHeader title="Life planner"
        description="The big things you're working towards, on a timeline. Link a goal to a savings pot and it'll tell you if you're saving enough to get there on time.">
        <Button variant="ghost" onPress={() => setShowDone(!showDone)}>{showDone ? "Hide completed" : "Show completed"}</Button>
        <Button onPress={() => ed.open()}><Plus className="size-4" />New goal</Button>
      </PageHeader>

      {goals.length === 0 ? (
        <Empty title="No goals yet" action={<Button variant="secondary" onPress={() => ed.open()}>Add a goal</Button>}>
          A house deposit, a wedding, a new car, a big trip: add a rough cost and date, even if it's years away.
        </Empty>
      ) : (
        <ol className="flex flex-col gap-8">
          {Object.entries(byYear).map(([year, gs]) => (
            <li key={year}>
              <h2 className="text-lg font-medium mb-4 flex items-center gap-4">{year}<span className="h-px flex-1 bg-separator" /></h2>
              <div className="grid gap-6 md:grid-cols-2">
                {gs.map((g) => (
                  <div key={g.id} className="flex flex-col gap-1 [&>*:last-child]:flex-1">
                    {g.target_date && <span className="text-xs text-muted tabular-nums px-1">{dateLabel(g.target_date)}</span>}
                    <GoalCard goal={g} onEdit={() => ed.open(g)} />
                  </div>
                ))}
              </div>
            </li>
          ))}
        </ol>
      )}

      {ed.isOpen && (
        <FormModal isOpen onClose={ed.close} title={ed.editing.id ? "Edit goal" : "New goal"} numbers={["target"]} onSubmit={save}
          onDelete={ed.editing.id && (async () => (await confirmDelete(`Delete ${ed.editing.name}?`,
            "To keep it on the timeline, mark it Done instead."))
            && remove("goals", ed.editing.id).then(() => true))}>
          <Field label="Goal" name="name" required defaultValue={ed.editing.name} placeholder="e.g. House deposit" />
          <div className="grid grid-cols-2 gap-3">
            <SelectField label="Category" name="category" defaultValue={ed.editing.category || "other"} options={GOAL_CATEGORIES} />
            <Field label="Target date" name="target_date" type="date" defaultValue={ed.editing.target_date} />
          </div>
          <Field label={`Rough cost (${currencySymbol()})`} name="target" type="number" min="0" defaultValue={ed.editing.target} />
          <SelectField label="Saving in pot" name="pot_id" defaultValue={ed.editing.pot_id || ""} options={potOptions} />
          <div className="flex flex-col gap-1">
            <label htmlFor="goal-notes" className="text-sm font-medium">Notes</label>
            <textarea id="goal-notes" name="notes" rows={3} defaultValue={ed.editing.notes}
              className="rounded-md border border-border bg-field text-field-foreground px-3 py-2 text-sm" />
          </div>
          {ed.editing.id && <SelectField label="Status" name="done" defaultValue={ed.editing.done ? "yes" : "no"}
            options={[{ id: "no", label: "Working on it" }, { id: "yes", label: "Done" }]} />}
        </FormModal>
      )}
    </>
  );
}
