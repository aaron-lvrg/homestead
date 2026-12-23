import { Fragment } from "react";
import { Line } from "./BudgetLine.jsx";
import { byOrder } from "./lineOrder.js";

// Lines in a group, moved by dragging the grip (mouse or touch) or with the arrow keys on it. See useLineDrag.
export function SortableLines({ grp, rows, share, lift, place, onMakeBill }) {
  const { drag, start } = lift;
  const sorted = [...rows].sort(byOrder);
  const gapAt = drag?.over === grp ? drag.index : -1;
  const gap = <div data-line-gap className="rounded-2xl bg-default/40" style={{ height: drag?.height }} />;
  const handle = (row, i) => ({
    onPointerDown: start(row),
    onKeyDown: (e) => {
      const to = i + (e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0);
      if (to === i) return;
      e.preventDefault();
      if (to >= 0 && to < sorted.length) place(row.id, grp, to);
    },
  });
  let n = 0; // counts the lines that aren't being dragged
  return (
    <div className="relative">
      {sorted.map((l, i) => {
        const held = drag?.id === l.id, before = !held && n++ === gapAt;
        return (
          <Fragment key={l.id}>
            {before && gap}
            <div data-line-id={l.id} className={held ? "absolute inset-x-0 opacity-0 pointer-events-none" : ""}>
              <Line line={l} handle={handle(l, i)} share={share(l, l.month)} onMakeBill={onMakeBill} onMove={(to) => place(l.id, to, Infinity)} />
            </div>
          </Fragment>
        );
      })}
      {gapAt >= n && gap}
    </div>
  );
}
