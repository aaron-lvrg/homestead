import { useLayoutEffect, useRef } from "react";

// Cards that change place glide there instead of jumping. Put data-glide={id} on each; `skip` is the one being dragged.
export function useGlide(skip) {
  const box = useRef(null);
  const last = useRef({ width: 0, at: new Map() });
  useLayoutEffect(() => {
    if (!box.current) return;
    const home = box.current.getBoundingClientRect();
    const at = new Map();
    const { width, at: before } = last.current;
    const still = width !== home.width || matchMedia("(prefers-reduced-motion: reduce)").matches;
    for (const el of box.current.querySelectorAll("[data-glide]")) {
      const r = el.getBoundingClientRect(), id = el.dataset.glide;
      const now = { x: r.left - home.left, y: r.top - home.top };
      at.set(id, now);
      const old = before.get(id);
      if (still || id === skip || !before.size) continue;
      const ease = { duration: 320, easing: "cubic-bezier(0.32, 0.72, 0, 1)" };
      if (!old) el.animate([{ opacity: 0, transform: "scale(0.97)" }, {}], ease);
      else if (Math.hypot(old.x - now.x, old.y - now.y) > 2) el.animate([{ transform: `translate(${old.x - now.x}px, ${old.y - now.y}px)` }, {}], ease);
    }
    last.current = { width: home.width, at };
  });
  return box;
}
