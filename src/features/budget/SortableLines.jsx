import { byOrder } from "../../../shared/order.js";
import { SortableRows } from "../../components/SortableRows.jsx";
import { Line } from "./BudgetLine.jsx";
import { canMoveTo } from "./lineOrder.js";

export function SortableLines({ grp, rows, share, lift, place, onMakeBill }) {
  return (
    <SortableRows grp={grp} rows={[...rows].sort(byOrder)} drag={lift.drag} place={place}
      start={(line, e) => lift.start({ id: line.id, grp, allowed: canMoveTo(line.grp) }, e)}>
      {(l, handle) => <Line line={l} handle={handle} share={share(l, l.month)} onMakeBill={onMakeBill} onMove={(to) => place(l.id, to, Infinity)} />}
    </SortableRows>
  );
}
