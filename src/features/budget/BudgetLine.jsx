import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRightArrowLeft, Calculator, Calendar, Ellipsis, Grip, Receipt, TrashBin } from "@gravity-ui/icons";
import { Button, Dropdown, Label } from "@heroui/react";
import { lineActual } from "../../../shared/budget.js";
import { currencySymbol, money } from "../../../shared/format.js";
import { CommitInput, Field, Pick, SelectField } from "../../components/fields.jsx";
import { FormModal } from "../../components/FormModal.jsx";
import { OwnerChip, useOwnerOptions } from "../../components/people.jsx";
import { usePick } from "../../components/PickTotal.jsx";
import { useData } from "../../data.jsx";
import { LEAD, PhoneRow } from "./PhoneRow.jsx";

// The ⋯ menu in the Actions column. items: [{ id, label, icon, run, danger }], falsy entries skipped.
export function LineActions({ name, items }) {
  const list = items.filter(Boolean);
  return (
    <Dropdown>
      <Button isIconOnly size="sm" variant="ghost" aria-label={`Actions for ${name}`} className="text-muted">
        <Ellipsis className="size-4" />
      </Button>
      <Dropdown.Popover placement="bottom end">
        <Dropdown.Menu aria-label={`Actions for ${name}`} onAction={(key) => list.find((i) => i.id === key)?.run()}>
          {list.map(({ id, label, icon: Icon, danger }) => (
            <Dropdown.Item key={id} id={id} textValue={label} variant={danger ? "danger" : undefined}>
              <Icon className={`size-4 shrink-0 ${danger ? "" : "text-muted"}`} />
              <Label>{label}</Label>
            </Dropdown.Item>
          ))}
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  );
}

export function Line({ line, handle, share = 1, onMakeBill, onMove }) {
  const { db, update, remove } = useData();
  const owners = useOwnerOptions();
  const isShare = line.owner === "joint" && share < 1;
  const fullActual = lineActual(db, line);
  const actual = fullActual == null ? null : fullActual * share;
  const planned = line.planned * share;
  const diff = actual == null ? null : line.grp === "income" ? actual - planned : planned - actual;
  const canWeekly = line.grp === "needs" || line.grp === "wants";
  // A Savings line can go into a pot; that pot's monthly top-up then comes from here.
  const isSaving = line.grp === "savings";
  const potOptions = [{ id: "", label: "No pot" }, ...db.pots.filter((p) => !p.locked).map((p) => ({ id: p.id, label: p.name || "Untitled pot" }))];
  const pot = db.pots.find((p) => p.id === line.pot_id);
  // Add up: the line's cost (actual once filled in, else planned). Its amounts are fields you type in,
  // so it is picked from the ⋯ menu rather than by tapping the number.
  const [picked, togglePicked] = usePick(`line:${line.id}`, actual ?? planned);
  const [editing, setEditing] = useState(false);
  const tint = `${line.weekly ? "bg-[color-mix(in_oklab,var(--accent)_7%,transparent)] rounded-2xl -mx-2 px-2 my-1.5 border-transparent" : ""} ${
    picked ? "!bg-[color-mix(in_oklab,var(--accent)_16%,transparent)] rounded-2xl -mx-2 px-2 border-transparent" : ""}`;
  const actions = (
    <LineActions name={line.name || "this line"} items={[
      { id: "pick", label: picked ? "Take out of the total" : "Add to the total", icon: Calculator, run: togglePicked },
      canWeekly && { id: "weekly", label: line.weekly ? "Stop weekly tracking" : "Track in weekly check-in", icon: Calendar,
        run: () => update("budget_lines", line.id, { weekly: !line.weekly }) },
      canWeekly && { id: "move", label: line.grp === "needs" ? "Move to Wants" : "Move to Needs", icon: ArrowRightArrowLeft, run: () => onMove(line.grp === "needs" ? "wants" : "needs") },
      canWeekly && !line.weekly && onMakeBill && { id: "bill", label: "Make it a bill or subscription", icon: Receipt, run: () => onMakeBill(line) },
      { id: "delete", label: "Delete line", icon: TrashBin, danger: true, run: () => remove("budget_lines", line.id, line.name || "the line") },
    ]} />
  );
  return (
    <>
    {/* Phones: one quiet row to read; tap it to edit in a sheet */}
    <PhoneRow className={picked ? "!bg-[color-mix(in_oklab,var(--accent)_16%,transparent)]" : ""}
      lead={<button type="button" {...handle} aria-label={`Move ${line.name || "line"}`} className={`${LEAD} touch-none h-11`}><Grip className="size-4" /></button>}
      name={line.name || "Untitled"}
      sub={<><OwnerChip owner={line.owner} />{line.weekly && <><span aria-hidden>·</span>Weekly</>}
        {pot && <><span aria-hidden>·</span><span className="truncate">Into {pot.name}</span></>}</>}
      amount={money(actual ?? planned)} tone={actual != null && diff < 0 ? "text-danger" : ""}
      note={actual == null ? null : `of ${money(planned)}`}
      end={actions} onClick={() => setEditing(true)} />
    {editing && (
      <FormModal isOpen onClose={() => setEditing(false)} title={line.name || "Budget line"}
        onSubmit={(v) => update("budget_lines", line.id, {
          name: v.name, owner: v.owner, ...(isSaving ? { pot_id: v.pot_id || null } : {}),
          ...(isShare ? {} : { planned: Number(v.planned) || 0 }),
          ...(isShare || line.weekly ? {} : { actual: v.actual === "" ? null : Number(v.actual) }),
        })}>
        <Field label="Name" name="name" defaultValue={line.name} placeholder="What is it?" />
        <SelectField label="Whose" name="owner" defaultValue={line.owner} options={owners} />
        {isSaving && <SelectField label="Into pot" name="pot_id" defaultValue={line.pot_id || ""} options={potOptions} />}
        {isShare ? <p className="text-sm text-muted">This is your share of a joint line. Change the full amount on the Everyone tab</p> : (
          <div className="grid grid-cols-2 gap-3">
            <Field label={`Planned (${currencySymbol()})`} name="planned" type="number" defaultValue={line.planned} />
            {line.weekly
              ? <div className="flex flex-col gap-1"><span className="text-sm font-medium">Spent</span>
                  <Link to={`/checkin?m=${line.month}`} className="h-10 flex items-center text-sm tabular-nums underline underline-offset-4">{money(actual ?? 0)} in the check-in</Link></div>
              : <Field label={`Actual (${currencySymbol()})`} name="actual" type="number" defaultValue={line.actual} placeholder="Not yet" />}
          </div>
        )}
      </FormModal>
    )}
    <div title={line.weekly ? "Tracked in the weekly check-in" : undefined}
      className={`group hidden sm:grid sm:grid-cols-[minmax(0,1fr)_8rem_7.5rem_7.5rem_6rem_4rem] gap-2 items-center py-2 border-b border-separator last:border-0 ${tint}`}>
      <div className="flex flex-col gap-1 min-w-0">
      <div className="flex items-center gap-1 min-w-0">
        <button type="button" {...handle} aria-label={`Move ${line.name || "line"}. Drag, or use the up and down arrow keys`}
          className="shrink-0 touch-none w-6 h-8 -ml-1 flex items-center justify-center rounded-md text-muted hover:text-foreground hover:bg-default focus-visible:outline-2 focus-visible:outline-focus cursor-grab">
          <Grip className="size-4" />
        </button>
        <CommitInput label="Name" value={line.name} placeholder="What is it?" className="flex-1 min-w-0"
          onCommit={(name) => update("budget_lines", line.id, { name })} />
        {isSaving && <Pick label={`Pot for ${line.name || "this line"}`} hideLabel className="w-40 shrink-0" value={line.pot_id || "none"}
          options={potOptions.map((o) => ({ ...o, id: o.id || "none", label: o.id ? `Into ${o.label}` : "No pot" }))}
          onChange={(k) => update("budget_lines", line.id, { pot_id: k === "none" ? null : k })} />}
        {line.weekly && (
          <span className="shrink-0 hidden lg:inline text-xs text-muted">
            Weekly<span className="sr-only"> (tracked in the weekly check-in)</span>
          </span>
        )}
      </div>
      </div>
      <div className="order-last flex justify-end">{actions}</div>
      <div className="contents">
        <Pick label="Whose" hideLabel value={line.owner} options={owners} onChange={(owner) => update("budget_lines", line.id, { owner })} />
        {isShare ? (
          <div className="h-10 flex flex-col justify-center px-3 rounded-xl border border-dashed border-border"
            title="Your share of a joint line. Change the full amount on the Everyone tab">
            <span className="text-sm tabular-nums leading-tight">{money(planned)}</span>
            <span className="text-[11px] text-muted leading-tight">of {money(line.planned)} joint</span>
          </div>
        ) : (
          <CommitInput label="Planned" type="number" prefix={currencySymbol()} value={line.planned}
            onCommit={(planned) => update("budget_lines", line.id, { planned: planned ?? 0 })} />
        )}
        {line.weekly ? (
          <Link to={`/checkin?m=${line.month}`} className="h-10 flex flex-col justify-center px-3 rounded-xl bg-[color-mix(in_oklab,var(--accent)_12%,transparent)] hover:bg-[color-mix(in_oklab,var(--accent)_20%,transparent)] transition-colors">
            <span className="text-sm tabular-nums leading-tight">{money(actual ?? 0)}</span>
            <span className="text-[11px] text-foreground/75 leading-tight">Weekly check-in</span>
          </Link>
        ) : (
          isShare ? (
            <div className="h-10 flex items-center px-3 text-sm tabular-nums text-muted">{actual == null ? "—" : money(actual)}</div>
          ) : (
            <CommitInput label="Actual" type="number" prefix={currencySymbol()} placeholder="—" value={line.actual}
              onCommit={(actual) => update("budget_lines", line.id, { actual })} />
          )
        )}
      </div>
      <div className="hidden sm:block text-right text-sm tabular-nums">
        {diff == null ? <span className="text-muted">—</span>
          : <span className={diff < 0 ? "text-danger" : "text-success"}>{diff >= 0 ? "+" : "−"}{money(Math.abs(diff))}</span>}
      </div>
    </div>
    </>
  );
}
