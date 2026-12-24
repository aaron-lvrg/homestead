import { Fragment } from "react";

// Rows moved by dragging a grip (mouse or touch) or with the arrow keys on it. Goes inside a [data-group={grp}], see useLineDrag.
// start(row, event) begins the drag, place(id, grp, index) saves it, and children(row, handle) draws a row: put `handle` on its grip.
export function SortableRows({ grp, rows, drag, start, place, children }) {
  const gapAt = drag?.over === grp ? drag.index : -1;
  const gap = <div data-line-gap className="rounded-2xl bg-default/40" style={{ height: drag?.height }} />;
  const handle = (row, i) => ({
    onPointerDown: (e) => start(row, e),
    onKeyDown: (e) => {
      const to = i + (e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0);
      if (to === i) return;
      e.preventDefault();
      if (to >= 0 && to < rows.length) place(row.id, grp, to);
    },
  });
  let n = 0; // counts the rows that aren't being dragged
  return (
    <div className="relative">
      {rows.map((r, i) => {
        const held = drag?.id === r.id, before = !held && n++ === gapAt;
        return (
          <Fragment key={r.id}>
            {before && gap}
            <div data-line-id={r.id} className={held ? "absolute inset-x-0 opacity-0 pointer-events-none" : ""}>{children(r, handle(r, i))}</div>
          </Fragment>
        );
      })}
      {gapAt >= n && gap}
    </div>
  );
}
