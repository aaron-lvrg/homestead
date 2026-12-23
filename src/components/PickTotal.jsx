import { useEffect, useRef, useSyncExternalStore } from "react";
import { Calculator, Copy, Xmark } from "@gravity-ui/icons";
import { Button, toast } from "@heroui/react";
import { money, sum } from "../../shared/format.js";
import { Rolling } from "./Stat.jsx";

// Add up: click prices anywhere and the bar at the bottom totals them. `on` is the mode where every price is clickable, even ones
// that are normally fields. Clicking a price or the button in the top bar starts it. One shared list, cleared when you change page.
let state = { on: false, picks: new Map() }; // picks: id -> { name, amount }
const subs = new Set();
const tell = () => subs.forEach((f) => f());
const subscribe = (f) => (subs.add(f), () => subs.delete(f));
const set = (next) => { state = { ...state, ...next }; tell(); };
const useAddUp = () => useSyncExternalStore(subscribe, () => state);
export const stopAdding = () => { if (state.on) set({ on: false, picks: new Map() }); };
const unpick = (id) => { const picks = new Map(state.picks); picks.delete(id); set({ picks }); };

let prices = 0; // how many are on the page, so the button only shows where there's something to add up
const count = (n) => { const had = prices > 0; prices += n; if (had !== prices > 0) tell(); };

const signed = (n) => (n < 0 ? `−${money(-n)}` : money(n));

// [is it in the total, put it in or take it out, is adding up on]
export function usePick(id, amount, name) {
  const { on, picks } = useAddUp();
  const pick = picks.get(id);
  useEffect(() => { count(1); return () => count(-1); }, []);
  // keep a picked amount current if it's edited while picked
  useEffect(() => { if (pick && (pick.amount !== amount || pick.name !== name)) set({ picks: new Map(state.picks).set(id, { name, amount }) }); }, [pick, id, amount, name]);
  return [Boolean(pick), () => (pick ? unpick(id) : set({ on: true, picks: new Map(state.picks).set(id, { name, amount }) })), on];
}

export const pickLook = (picked, on) => (picked ? "bg-accent text-accent-foreground" : on ? "bg-default hover:bg-[color-mix(in_oklab,var(--accent)_28%,var(--default))]" : "");

// A price you can click. Stops the click opening the row it sits in.
export function Pickable({ id, name, amount, children, className = "" }) {
  const [picked, toggle, on] = usePick(id, amount, name);
  const stop = (e) => e.stopPropagation();
  return (
    <button type="button" aria-pressed={picked} title={picked ? "Take out of the total" : "Add to the total"}
      onPointerDown={stop} onKeyDown={stop} onClick={(e) => { stop(e); toggle(); }}
      className={`pickable rounded-lg px-1.5 -mx-1.5 py-0.5 -my-0.5 tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-focus ${
        pickLook(picked, on) || "hover:bg-default"} ${className}`}>
      {children}
    </button>
  );
}

export function AddUpButton({ named = false }) {
  const { on } = useAddUp();
  const any = useSyncExternalStore(subscribe, () => prices > 0);
  if (!any && !on) return null;
  return (
    <Button size="sm" isIconOnly={!named} variant={on ? "secondary" : "ghost"} className={named ? "" : "text-muted"} aria-pressed={on} aria-label="Add up prices"
      onPress={() => (on ? stopAdding() : set({ on: true }))}>
      <Calculator className="size-4" />{named && "Add up"}
    </Button>
  );
}

// Sits at the end of the page and sticks to the bottom of the screen, so it's centred on the page and never covers the last row.
export function PickTotal() {
  const { on, picks } = useAddUp();
  const chips = useRef(null);
  useEffect(() => {
    if (!on) return;
    const esc = (e) => { if (e.key === "Escape" && !e.defaultPrevented && !document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]')) stopAdding(); };
    document.documentElement.dataset.adding = "";
    window.addEventListener("keydown", esc);
    return () => { delete document.documentElement.dataset.adding; window.removeEventListener("keydown", esc); };
  }, [on]);
  useEffect(() => { chips.current?.scrollTo({ left: chips.current.scrollWidth, behavior: "smooth" }); }, [picks.size]);
  if (!on) return null;
  const items = [...picks];
  const total = signed(sum(items.map(([, p]) => p.amount)));
  const copy = async () => {
    try { await navigator.clipboard.writeText(total); toast.success(`Copied ${total}`); }
    catch { toast.danger("Couldn't copy. Your browser only allows it on a secure (https) address"); }
  };
  return (
    <div className="sticky z-30 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] sm:bottom-6 mt-auto px-3 sm:px-6 pointer-events-none">
      <section aria-label="Add up" className="add-up moment-in pointer-events-auto mx-auto w-full max-w-2xl rounded-3xl bg-overlay p-3 pl-4 sm:p-4 sm:pl-5 flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <div role="status" className="flex-1 min-w-0">
            {items.length
              ? <><p className="figure"><Rolling>{total}</Rolling></p><p className="text-xs text-muted mt-1">{items.length} price{items.length === 1 ? "" : "s"} added up</p></>
              : <><p className="text-[15px] font-medium">Add up prices</p><p className="text-sm text-muted">Pick any highlighted price to start a total</p></>}
          </div>
          {items.length > 0 && <>
            <Button size="sm" variant="secondary" onPress={copy} aria-label="Copy the total"><Copy className="size-4" /><span className="max-sm:hidden">Copy</span></Button>
            <Button size="sm" variant="ghost" onPress={() => set({ picks: new Map() })}>Clear</Button>
          </>}
          <Button size="sm" isIconOnly variant="ghost" className="text-muted" aria-label="Stop adding up" onPress={stopAdding}><Xmark className="size-4" /></Button>
        </div>
        {items.length > 0 && (
          <ul ref={chips} aria-label="In the total" className="flex gap-2 overflow-x-auto [scrollbar-width:none]">
            {items.map(([id, p]) => (
              <li key={id} className="shrink-0">
                <button type="button" onClick={() => unpick(id)} aria-label={`Take out ${p.name}, ${signed(p.amount)}`}
                  className="flex items-center gap-2 rounded-2xl bg-default px-2.5 min-h-8 pointer-coarse:min-h-10 text-xs hover:text-danger transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus">
                  <span className="max-w-40 truncate">{p.name}</span><span className="tabular-nums text-muted">{signed(p.amount)}</span><Xmark className="size-3" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
