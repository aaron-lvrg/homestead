// Dragging budget lines by their grip, up and down and between sections. A lifted copy of the row follows the pointer, a gap opens
// where it would land, and the rest slide out of the way. The real row stays in the page, hidden, until you let go: taking it out
// half way would end the drag on a phone.
//
// The page marks each section with data-group={id} and each line's row with data-line-id={id}, all inside `box`.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { canMoveTo } from "./lineOrder.js";

const EASE = "cubic-bezier(0.32, 0.72, 0, 1)";
const EDGE = 72; // this close to the top or bottom of the screen, the page scrolls
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const slid = (el) => new DOMMatrix(getComputedStyle(el).transform).m42; // how far a slide still has to go

export function useLineDrag(onDrop) {
  const box = useRef(null);
  const [drag, setDrag] = useState(null); // { id, over: section, index, height }
  const before = useRef(null), live = useRef(null), drop = useRef(onDrop);
  drop.current = onDrop;

  const sections = () => [...(box.current?.querySelectorAll("[data-group]") ?? [])];
  const linesIn = (section) => [...section.querySelectorAll("[data-line-id]")].filter((el) => el.dataset.lineId !== live.current?.id);
  const places = () => {
    const at = new Map(), home = box.current.getBoundingClientRect().top;
    for (const s of sections()) {
      const top = s.getBoundingClientRect().top;
      at.set(s, top - home);
      for (const el of linesIn(s)) at.set(el.dataset.lineId, el.getBoundingClientRect().top - top);
    }
    return at;
  };
  // Call just before changing the order: whatever moves then slides from where it is now
  const remember = () => { if (box.current) before.current = places(); };
  useLayoutEffect(() => {
    const was = before.current;
    before.current = null;
    if (!was || !box.current) return;
    const moving = sections().flatMap((s) => [[s, s], ...linesIn(s).map((el) => [el.dataset.lineId, el])]);
    for (const [, el] of moving) el.getAnimations().filter((a) => a.id === "slide").forEach((a) => a.cancel());
    if (calm()) return;
    const now = places();
    for (const [key, el] of moving) {
      const by = was.get(key) - now.get(key); // not a number for a line that's new to this section
      if (Math.abs(by) > 1) el.animate([{ transform: `translateY(${by}px)` }, { transform: "none" }], { id: "slide", duration: 220, easing: EASE });
    }
  });

  const start = (line) => (e) => {
    if (e.button !== 0 || live.current) return;
    e.preventDefault();
    const row = e.currentTarget.closest("[data-line-id]"), rect = row.getBoundingClientRect(), y0 = e.clientY;
    const allowed = canMoveTo(line.grp);
    let y = y0, copy = null, spot = null, frame = 0;
    e.currentTarget.setPointerCapture?.(e.pointerId);

    const lift = () => {
      copy = row.cloneNode(true);
      copy.setAttribute("aria-hidden", "true");
      copy.inert = true;
      copy.removeAttribute("data-line-id");
      copy.className = "line-lifted @container"; // the row picks its layout from the width of its container
      Object.assign(copy.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px` });
      document.body.append(copy);
      document.documentElement.classList.add("dragging-line");
      const index = linesIn(row.closest("[data-group]")).filter((el) => el.getBoundingClientRect().top < rect.top).length;
      spot = { id: line.id, over: line.grp, index, height: rect.height };
      setDrag(spot);
    };
    const aim = () => {
      copy.style.transform = `translateY(${y - y0}px)`;
      const targets = sections().filter((s) => allowed.includes(s.dataset.group))
        .map((s) => { const r = s.getBoundingClientRect(), off = slid(s); return { s, off, top: r.top - off, bottom: r.bottom - off }; });
      const away = (t) => Math.max(t.top - y, y - t.bottom, 0);
      const near = targets.reduce((a, b) => (away(b) < away(a) ? b : a));
      const middle = rect.top + rect.height / 2 + y - y0;
      const index = linesIn(near.s).filter((el) => { const r = el.getBoundingClientRect(); return r.top - near.off - slid(el) + r.height / 2 < middle; }).length;
      const over = near.s.dataset.group;
      if (over === spot.over && index === spot.index) return;
      remember();
      spot = { ...spot, over, index };
      setDrag(spot);
    };
    const tick = () => { // near an edge, keep scrolling even if the pointer is still
      const by = y < EDGE ? y - EDGE : y > innerHeight - EDGE ? y - innerHeight + EDGE : 0;
      if (by) { const from = scrollY; window.scrollBy(0, by / 6); if (scrollY !== from) aim(); }
      frame = requestAnimationFrame(tick);
    };
    const move = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      y = ev.clientY;
      if (!copy) {
        if (Math.abs(y - y0) < 4) return;
        lift();
        frame = requestAnimationFrame(tick);
      }
      aim();
    };
    const stop = () => {
      cancelAnimationFrame(frame);
      for (const [type, fn] of listeners) window.removeEventListener(type, fn, true);
    };
    const clear = () => { copy?.remove(); document.documentElement.classList.remove("dragging-line"); live.current = null; };
    const finish = async (keep) => {
      stop();
      if (!copy) return clear();
      // settle into the gap (or back where it came from), then swap the copy for the real row
      const to = keep ? box.current?.querySelector("[data-line-gap]") : null;
      const top = to ? to.getBoundingClientRect().top - slid(to.closest("[data-group]")) : row.parentElement.getBoundingClientRect().top + row.offsetTop;
      if (!calm()) await copy.animate([{ transform: `translateY(${top - rect.top}px)` }], { duration: 180, easing: EASE, fill: "forwards" }).finished.catch(() => {});
      if (!live.current) return; // left the page meanwhile
      if (!keep) remember();
      clear();
      setDrag(null);
      if (keep) drop.current(spot.id, spot.over, spot.index);
    };
    const up = (ev) => ev.pointerId === e.pointerId && finish(ev.type === "pointerup");
    const key = (ev) => { if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); finish(false); } };
    const listeners = [["pointermove", move], ["pointerup", up], ["pointercancel", up], ["keydown", key]];
    for (const [type, fn] of listeners) window.addEventListener(type, fn, true);
    live.current = { id: line.id, end: () => { stop(); clear(); } };
  };
  useEffect(() => () => live.current?.end(), []);

  return { box, drag, start, remember };
}
