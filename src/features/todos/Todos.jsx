import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, ArrowRight, Grip, Plus } from "@gravity-ui/icons";
import { Button, Input } from "@heroui/react";
import { dateLabel, daysBetween, isoDate } from "../../../shared/dates.js";
import { Field, SelectField } from "../../components/fields.jsx";
import { FormModal, useEditor } from "../../components/FormModal.jsx";
import { PageHeader } from "../../components/PageHeader.jsx";
import { OwnerChip, useOwnerOptions } from "../../components/people.jsx";
import { CaughtUp, Empty } from "../../components/Section.jsx";
import { Tick } from "../../components/Tick.jsx";
import { useData } from "../../data.jsx";
import { useGlide } from "../../hooks/useGlide.js";

// To-dos: one shared board, To do → Doing → Done. A card has an owner and maybe a due date.
const STATUSES = [["todo", "To do"], ["doing", "Doing"], ["done", "Done"]];
const DONE_SHOWN = 8; // older done cards fold away

const byDue = (a, b) => (a.due || "9999").localeCompare(b.due || "9999") || a.created_at.localeCompare(b.created_at);
const setStatus = (update, t, status) => update("todos", t.id, { status, done_at: status === "done" ? new Date().toISOString() : null });

function DueLabel({ due, done }) {
  if (!due) return null;
  const days = daysBetween(isoDate(), due);
  const text = days === 0 ? "Due today" : days === 1 ? "Due tomorrow" : days < 0 ? `Overdue · ${dateLabel(due)}` : `Due ${dateLabel(due)}`;
  return <span className={!done && days < 0 ? "text-danger" : ""}>{text}</span>;
}

// Drag a card to another column. Mouse: grab anywhere on it. Touch: grab the grip, so the page still scrolls.
// The card follows the pointer; the column under it lights up; letting go there moves it. The arrows do the same from the keyboard.
function useCardDrag(onDrop) {
  const [drag, setDrag] = useState(null); // { id, dx, dy, over }
  const moved = useRef(false);
  const start = (todo) => (e) => {
    if (e.button !== 0 || (e.pointerType !== "mouse" && !e.target.closest("[data-grip]")) || e.target.closest("[data-nodrag]")) return;
    const x0 = e.clientX, y0 = e.clientY;
    moved.current = false;
    const move = (ev) => {
      const dx = ev.clientX - x0, dy = ev.clientY - y0;
      if (!moved.current && Math.hypot(dx, dy) < 6) return;
      moved.current = true;
      const over = document.elementFromPoint(ev.clientX, ev.clientY)?.closest("[data-status]")?.dataset.status;
      setDrag({ id: todo.id, dx, dy, over });
    };
    const up = (ev) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      const over = moved.current && ev.type === "pointerup" && document.elementFromPoint(ev.clientX, ev.clientY)?.closest("[data-status]")?.dataset.status;
      setDrag(null);
      if (over && over !== todo.status) onDrop(todo, over);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };
  // a drag ends with a click on the card: swallow it so the edit sheet doesn't open
  const wasDrag = () => { const m = moved.current; moved.current = false; return m; };
  return { drag, start, wasDrag };
}

function TodoCard({ todo, onEdit, drag, onDragStart }) {
  const { update } = useData();
  const lifted = drag?.id === todo.id;
  const i = STATUSES.findIndex(([s]) => s === todo.status);
  const [prev, next] = [STATUSES[i - 1], STATUSES[i + 1]];
  const done = todo.status === "done";
  return (
    <li data-glide={todo.id} onPointerDown={onDragStart}
      style={lifted ? { transform: `translate(${drag.dx}px, ${drag.dy}px) rotate(1.5deg)`, pointerEvents: "none", zIndex: 40 } : undefined}
      className={`relative rounded-2xl border border-border bg-surface p-3 flex items-start gap-2 select-none ${lifted ? "shadow-[var(--overlay-shadow)]" : "lg:cursor-grab"}`}>
      <span data-grip aria-hidden className="lg:hidden shrink-0 touch-none -ml-1 -my-1 w-6 self-stretch flex items-center justify-center text-muted"><Grip className="size-4" /></span>
      <button type="button" onClick={onEdit} className="flex-1 min-w-0 text-left flex flex-col gap-1">
        <span className={`text-sm font-medium break-words ${done ? "line-through text-muted" : ""}`}>{todo.title || "Untitled"}</span>
        {todo.notes && <span className="text-xs text-muted line-clamp-2">{todo.notes}</span>}
        <span className="flex items-center gap-1.5 text-xs text-muted"><OwnerChip owner={todo.owner} /><DueLabel due={todo.due} done={done} /></span>
      </button>
      <span data-nodrag className="flex shrink-0">
        {prev && <Button isIconOnly size="sm" variant="ghost" aria-label={`Move ${todo.title} to ${prev[1]}`} onPress={() => setStatus(update, todo, prev[0])}><ArrowLeft className="size-4" /></Button>}
        {next && <Button isIconOnly size="sm" variant="ghost" aria-label={`Move ${todo.title} to ${next[1]}`} onPress={() => setStatus(update, todo, next[0])}><ArrowRight className="size-4" /></Button>}
      </span>
    </li>
  );
}

export default function Todos() {
  const { db, create, update, remove, visible, owner } = useData();
  const ed = useEditor();
  const owners = useOwnerOptions();
  const [title, setTitle] = useState("");
  const [allDone, setAllDone] = useState(false);
  const todos = visible(db.todos);
  const { drag, start, wasDrag } = useCardDrag((t, status) => setStatus(update, t, status));
  const board = useGlide(drag?.id);

  const add = async (e) => {
    e.preventDefault();
    const t = title.trim();
    if (!t) return;
    setTitle("");
    await create("todos", { title: t, owner: owner === "a" || owner === "b" ? owner : "joint" }).catch(() => setTitle(t));
  };
  const save = async (v) => {
    const data = { title: v.title, notes: v.notes, owner: v.owner, due: v.due || null };
    if (v.status !== ed.editing.status) Object.assign(data, { status: v.status, done_at: v.status === "done" ? new Date().toISOString() : null });
    await update("todos", ed.editing.id, data);
  };

  return (
    <>
      <PageHeader title="To-dos" description="Jobs for the house and for each other. Move a card along as it gets going and gets done." />
      <form onSubmit={add} className="flex gap-2 mb-6">
        <Input aria-label="New to-do" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Add a to-do, e.g. Book the boiler service" className="flex-1" />
        <Button type="submit" isDisabled={!title.trim()}><Plus className="size-4" />Add</Button>
      </form>

      {todos.length === 0 ? (
        <Empty title="Nothing to do">Add anything you keep meaning to get round to. Give it a date and it shows on Today when it's due.</Empty>
      ) : (
        <div ref={board} className="grid gap-4 md:gap-6 md:grid-cols-3 items-start">
          {STATUSES.map(([status, label]) => {
            const cards = todos.filter((t) => t.status === status)
              .sort(status === "done" ? (a, b) => (b.done_at || "").localeCompare(a.done_at || "") : byDue);
            const shown = status === "done" && !allDone ? cards.slice(0, DONE_SHOWN) : cards;
            return (
              <section key={status} aria-label={label} data-status={status}
                className={`rounded-3xl p-3 flex flex-col gap-2 min-h-32 transition-colors ${drag?.over === status ? "bg-[color-mix(in_oklab,var(--accent)_14%,transparent)] ring-1 ring-[var(--accent)]" : "bg-default/40"}`}>
                <h2 className="px-1 text-sm font-medium flex justify-between">{label}<span className="text-muted tabular-nums">{cards.length}</span></h2>
                {cards.length === 0 ? <p className="px-1 py-3 text-xs text-muted">Nothing here</p> : (
                  <ul className="flex flex-col gap-2">{shown.map((t) => <TodoCard key={t.id} todo={t} drag={drag} onDragStart={start(t)} onEdit={() => !wasDrag() && ed.open(t)} />)}</ul>
                )}
                {shown.length < cards.length && <Button size="sm" variant="ghost" onPress={() => setAllDone(true)}>Show all {cards.length}</Button>}
              </section>
            );
          })}
        </div>
      )}

      {ed.isOpen && (
        <FormModal isOpen onClose={ed.close} title="Edit to-do" onSubmit={save}
          onDelete={() => remove("todos", ed.editing.id, ed.editing.title).then(() => true)}>
          <Field label="To-do" name="title" required defaultValue={ed.editing.title} />
          <Field label="Notes (optional)" name="notes" defaultValue={ed.editing.notes} />
          <div className="grid grid-cols-2 gap-3">
            <SelectField label="Whose" name="owner" defaultValue={ed.editing.owner || "joint"} options={owners} />
            <Field label="Due (optional)" name="due" type="date" defaultValue={ed.editing.due} />
          </div>
          <SelectField label="Where" name="status" defaultValue={ed.editing.status} options={STATUSES.map(([id, label]) => ({ id, label }))} />
        </FormModal>
      )}
    </>
  );
}

export function useTodosDue() {
  const { db, visible } = useData();
  const today = isoDate();
  const open = visible(db.todos).filter((t) => t.status !== "done");
  const due = open.filter((t) => t.status === "doing" || (t.due && daysBetween(today, t.due) <= 7)).sort(byDue);
  return { open, due, overdue: due.filter((t) => t.due && t.due < today).length };
}

export function TodosDue({ tabs, className = "" }) {
  const { update } = useData();
  const { open, due } = useTodosDue();
  const later = open.length - due.length;
  return (
    <div className={`flex flex-col gap-1 border-t border-separator pt-5 mt-1 ${className}`}>
      <h3 className={`text-sm text-muted flex justify-between ${tabs && !due.length ? "xl:hidden" : ""}`}>
        <span><span className={tabs ? "xl:hidden" : ""}>Your to-dos</span>{tabs && <span className="hidden xl:inline">Due soon</span>}{due.length > 0 && later > 0 ? ` · ${later} more later` : ""}</span>
        {due.length > 0 && <Link to="/todos" className="hover:text-foreground">All to-dos</Link>}
      </h3>
      {due.length === 0 ? (
        <CaughtUp title={later ? "Nothing due this week" : "Nothing to do"} action={<Link to="/todos" className="button button--secondary">Go to To-dos</Link>}>
          {later ? `${later} more for later` : "Give a to-do a date and it shows here when it's due."}
        </CaughtUp>
      ) : (
        <ul className="flex flex-col">
          {due.map((t) => (
            <li key={t.id} className="flex items-center gap-3 py-3 border-b border-separator last:border-0 last:pb-0">
              <button type="button" aria-label={`Mark ${t.title} done`} onClick={() => setStatus(update, t, "done")}><Tick /></button>
              <span className="flex-1 min-w-0">
                <span className="block text-sm truncate">{t.title}</span>
                <span className="flex items-center gap-1.5 text-xs text-muted"><OwnerChip owner={t.owner} />{t.status === "doing" && <span>Doing</span>}<DueLabel due={t.due} /></span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
