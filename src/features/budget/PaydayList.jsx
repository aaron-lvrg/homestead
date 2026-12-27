import { Button, Modal } from "@heroui/react";
import { isoDate, monthLabel } from "../../../shared/dates.js";
import { money } from "../../../shared/format.js";
import { inPeriod } from "../../../shared/paydays.js";
import { TOPUP_NOTE } from "../../../shared/pots.js";
import { Dot } from "../../components/Mark.jsx";
import { MovedButton } from "../../components/MovedButton.jsx";
import { Tick } from "../../components/Tick.jsx";
import { useData } from "../../data.jsx";
import { Bullets } from "./Breakdown.jsx";

function Row({ row, name, onMove }) {
  const done = row.left <= 0, some = !done && row.left < row.amount;
  // what it's for, unless that only repeats the pot's name
  const items = row.items.length > 1 || (row.items.length === 1 && row.items[0].name !== row.place) ? row.items : [];
  const stuck = row.filled || (row.kind === "pot" && !row.undo); // nothing here to undo
  return (
    <li className="flex flex-col gap-1 py-2 border-b border-separator last:border-0">
      <div className="flex items-center justify-between gap-3 min-h-8">
        <span className={`text-sm min-w-0 ${done ? "text-muted" : "text-foreground"}`}>
          <span className="font-medium tabular-nums">{money(done ? row.amount : row.left)}</span> into {row.place}
          {some && <span className="block text-xs text-muted">{money(row.amount - row.left)} of {money(row.amount)} already in</span>}
          {row.pot?.locked && !done && <span className="block text-xs text-muted">Unlock it on Savings pots first</span>}
        </span>
        {!done ? !row.pot?.locked && <MovedButton what={`${name} into ${row.place}`} onPress={() => onMove(row, true)} /> : (
          <button type="button" role="checkbox" aria-checked disabled={stuck} aria-label={`${name}: moved into ${row.place}`} title={stuck ? undefined : "Press to undo"} onClick={() => onMove(row, false)}
            className="shrink-0 flex items-center gap-2 min-h-8 text-sm text-muted rounded-md px-2 enabled:hover:text-foreground enabled:hover:bg-default transition-colors focus-visible:outline-2 focus-visible:outline-focus">
            <Tick done />Moved
          </button>
        )}
      </div>
      {!done && <Bullets items={items} />}
    </li>
  );
}

// Payday: what to move and where, with one button for each place. lists: from paydayList, one for each person shown.
function PaydayList({ monthKey: key, lists }) {
  const { db, people, ownerColor, create, drop, setSetting } = useData();
  // the top-up the button added, so it can be taken off again
  const topup = (row, who) => db.pot_entries.findLast((e) => e.pot_id === row.pot.id && e.note === TOPUP_NOTE && e.paid_by === who && inPeriod(e.date, key));
  const move = (list, who) => async (row, on) => {
    if (row.kind !== "pot") await setSetting(`joint-${key}`, { ...list.plan.movedAll, [row.id]: { ...list.plan.movedAll[row.id], [who]: on && isoDate() } });
    else if (on) await create("pot_entries", { pot_id: row.pot.id, amount: row.left, note: TOPUP_NOTE, date: isoDate(), paid_by: who });
    else await drop("pot_entries", row.undo.id);
  };
  const undoable = (rows, whos) => rows.map((r) => (r.kind === "pot" ? { ...r, undo: whos.map((w) => topup(r, w)).find(Boolean) } : r));
  const one = lists.length === 1, shared = lists[0].joint;
  return (
    <div className="flex flex-col gap-4">
      {lists.filter((l) => l.rows.length).map((l) => (
        <section key={l.who} aria-label={`${people[l.who]}'s transfers`}>
          {!one && <p className="text-sm font-medium text-foreground flex items-center gap-2"><Dot color={ownerColor(l.who)} />{people[l.who]}</p>}
          <ul className={`flex flex-col ${one ? "" : "pl-4"}`}>{undoable(l.rows, [l.who]).map((r) => <Row key={r.id} row={r} name={people[l.who]} onMove={move(l, l.who)} />)}</ul>
        </section>
      ))}
      {shared.length > 0 && (
        <section aria-label="Joint pots">
          <p className="text-sm font-medium text-foreground flex items-center gap-2"><Dot color="var(--color-muted)" />Out of the joint account</p>
          <ul className="flex flex-col pl-4">{undoable(shared, ["a", "b", null]).map((r) => <Row key={r.id} row={r} name="Joint" onMove={move(lists[0], one ? lists[0].who : null)} />)}</ul>
        </section>
      )}
    </div>
  );
}

// In its own window, so a long list doesn't stretch Today
export function PaydayModal({ title, monthKey: key, lists, onClose }) {
  return (
    <Modal>
      <Modal.Backdrop isOpen onOpenChange={(o) => !o && onClose()}>
        <Modal.Container>
          <Modal.Dialog className="sm:max-w-lg max-h-[90dvh]">
            <Modal.CloseTrigger />
            <Modal.Header>
              <Modal.Heading>{title}</Modal.Heading>
              <p className="text-sm text-muted">{monthLabel(key)}</p>
            </Modal.Header>
            <Modal.Body className="overflow-y-auto sm:pr-3"><PaydayList monthKey={key} lists={lists} /></Modal.Body>
            <Modal.Footer><Button onPress={onClose}>Done</Button></Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  );
}
