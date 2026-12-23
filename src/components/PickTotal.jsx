import { useEffect, useSyncExternalStore } from "react";
import { Xmark } from "@gravity-ui/icons";
import { money } from "../../shared/format.js";
import { Rolling } from "./Stat.jsx";

// Add up: tap amounts anywhere (bills, budget lines, joint payments, list items) and the pill bottom right totals them.
// One shared pick list for the page, cleared when you change page. id -> amount.
let picked = new Map();
const pickSubs = new Set();
const setPicked = (next) => { picked = next; pickSubs.forEach((f) => f()); };
const togglePick = (id, amount) => { const m = new Map(picked); m.has(id) ? m.delete(id) : m.set(id, amount); setPicked(m); };
export const clearPicks = () => { if (picked.size) setPicked(new Map()); };
const usePicks = () => useSyncExternalStore((f) => (pickSubs.add(f), () => pickSubs.delete(f)), () => picked);
export function usePick(id, amount) {
  const on = usePicks().has(id);
  // keep a picked amount current if it's edited while picked
  useEffect(() => { if (on && picked.get(id) !== amount) setPicked(new Map(picked).set(id, amount)); }, [on, id, amount]);
  return [on, () => togglePick(id, amount)];
}

// A tappable amount: tangerine when it's in the total. Stops the tap opening the row it sits in.
export function Pickable({ id, amount, children, className = "" }) {
  const [on, toggle] = usePick(id, amount);
  const stop = (e) => e.stopPropagation();
  return (
    <button type="button" aria-pressed={on} title={on ? "Take out of the total" : "Add to the total"}
      onPointerDown={stop} onKeyDown={stop} onClick={(e) => { stop(e); toggle(); }}
      className={`rounded-lg px-1.5 -mx-1.5 py-0.5 tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-focus ${
        on ? "bg-accent text-accent-foreground" : "hover:bg-default"} ${className}`}>
      {children}
    </button>
  );
}

export function PickTotal() {
  const picks = usePicks();
  if (!picks.size) return null;
  let total = 0; for (const v of picks.values()) total += Number(v) || 0;
  return (
    <div role="status" className="moment-in fixed z-40 right-[calc(1rem+var(--panel,0px))] bottom-[calc(1rem+env(safe-area-inset-bottom))] sm:right-[calc(1.5rem+var(--panel,0px))] sm:bottom-6 flex items-center gap-3 rounded-full bg-foreground text-background pl-5 pr-1.5 py-1.5 shadow-[var(--overlay-shadow)]">
      <span className="text-sm opacity-70">{picks.size} item{picks.size === 1 ? "" : "s"}</span>
      <span className="text-lg font-medium tabular-nums"><Rolling>{money(total)}</Rolling></span>
      <button type="button" onClick={clearPicks} aria-label="Clear the total"
        className="size-8 grid place-items-center rounded-full hover:bg-background/15 transition-colors"><Xmark className="size-4" /></button>
    </div>
  );
}
