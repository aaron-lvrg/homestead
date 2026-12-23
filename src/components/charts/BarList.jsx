import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "@gravity-ui/icons";
import { Button } from "@heroui/react";
import { money0 } from "../../../shared/format.js";
import { Dot } from "../Mark.jsx";
import { Pickable } from "../PickTotal.jsx";

// Ranked rows with a share bar behind each label (BoardUI's bar list). items: [{ id, label, value, color?, note? }]
// paged: show a page at a time with ‹ ›. On wide screens the page holds as many rows as fit the space the card
// is given (so it lines up with the cards beside it); on narrow screens it's 8 rows.
const BAR_ROW = 42; // one row (36px) plus the gap
export function BarList({ items, limit = 8, paged = false }) {
  const [all, setAll] = useState(false);
  const [page, setPage] = useState(0);
  const [fit, setFit] = useState(null); // rows that fit, wide screens only
  const [box, setBox] = useState(null);
  useEffect(() => {
    if (!paged || !box) return;
    const wide = window.matchMedia("(min-width: 1024px)");
    const measure = () => setFit(wide.matches ? Math.max(4, Math.floor((box.clientHeight + 6) / BAR_ROW)) : null);
    const ro = new ResizeObserver(measure);
    ro.observe(box);
    wide.addEventListener("change", measure);
    measure();
    return () => { ro.disconnect(); wide.removeEventListener("change", measure); };
  }, [paged, box]);
  const max = Math.max(...items.map((i) => i.value), 0);
  const per = paged ? fit ?? 8 : items.length;
  const pages = Math.max(1, Math.ceil(items.length / per));
  const p = Math.min(page, pages - 1);
  const shown = paged ? items.slice(p * per, (p + 1) * per) : all ? items : items.slice(0, limit);
  const rows = shown.map((it) => (
    <div key={it.id} className="relative flex items-center justify-between gap-3 px-3 py-2 text-sm shrink-0">
      <span aria-hidden className="absolute inset-y-0 left-0 rounded-xl bg-default transition-[width] duration-500"
        style={{ width: `${max ? Math.max(4, (it.value / max) * 100) : 0}%` }} />
      <span className="relative truncate flex items-center gap-2">{it.color && <Dot color={it.color} />}{it.label}{it.note && <span className="text-xs text-muted"> · {it.note}</span>}</span>
      <Pickable id={`cost:${it.id}`} name={it.label} amount={it.value} className="font-medium">{money0(it.value)}</Pickable>
    </div>
  ));
  if (paged) return (
    <div className="flex flex-col gap-3 flex-1 min-h-0">
      <div ref={setBox} className={fit ? "relative flex-1 min-h-[220px]" : ""}>
        <div className={`flex flex-col gap-1.5 ${fit ? "absolute inset-0 overflow-hidden" : ""}`}>{rows}</div>
      </div>
      {items.length > per && (
        <div className="flex items-center justify-between text-xs text-muted">
          <span className="tabular-nums">{p * per + 1}–{Math.min(items.length, (p + 1) * per)} of {items.length}</span>
          <span className="flex gap-1">
            <Button isIconOnly size="sm" variant="ghost" aria-label="Previous page" isDisabled={p === 0} onPress={() => setPage(p - 1)}>
              <ChevronLeft className="size-4" />
            </Button>
            <Button isIconOnly size="sm" variant="ghost" aria-label="Next page" isDisabled={p >= pages - 1} onPress={() => setPage(p + 1)}>
              <ChevronRight className="size-4" />
            </Button>
          </span>
        </div>
      )}
    </div>
  );
  return (
    <div className="flex flex-col gap-1.5">
      {rows}
      {items.length > limit && (
        <button type="button" onClick={() => setAll(!all)}
          className="self-center mt-1 rounded-full px-3 py-1 text-xs text-muted bg-default/60 hover:text-foreground">
          {all ? "Show fewer" : `Show all ${items.length}`}
        </button>
      )}
    </div>
  );
}
