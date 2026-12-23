import { useEffect, useLayoutEffect, useRef } from "react";

// The one switcher: filters, whose money, 50/50 or by income, appearance choices. options: [id, text, count, name, tooltip]
export function FilterTabs({ label, value, onChange, options, className = "" }) {
  // the highlight is one block that slides to the picked button (.segments::before), placed from the button's own size
  const box = useRef(null);
  useLayoutEffect(() => {
    const el = box.current;
    const place = () => {
      const b = el.querySelector('[aria-checked="true"]');
      el.style.setProperty("--thumb", b ? `${b.offsetLeft}px ${b.offsetTop}px` : "0px 0px");
      el.style.setProperty("--thumb-w", `${b?.offsetWidth ?? 0}px`);
      el.style.setProperty("--thumb-h", `${b?.offsetHeight ?? 0}px`);
    };
    place();
    const ready = requestAnimationFrame(() => { el.dataset.ready = ""; }); // no sliding in from the corner on first show
    const watch = new ResizeObserver(place);
    watch.observe(el);
    return () => { cancelAnimationFrame(ready); watch.disconnect(); };
  });
  // when it's too wide for the screen, bring the picked one into view (only sideways, the page stays put)
  useEffect(() => {
    const el = box.current, b = el.querySelector('[aria-checked="true"]');
    if (b && el.scrollWidth > el.clientWidth) el.scrollTo({ left: b.offsetLeft - (el.clientWidth - b.offsetWidth) / 2, behavior: el.dataset.ready === "" ? "smooth" : "auto" });
  }, [value]);
  return (
    <div ref={box} className={`segments ${className}`} role="radiogroup" aria-label={label}>
      {options.map(([id, text, count, name, title]) => (
        <button key={id} type="button" role="radio" aria-checked={value === id} onClick={() => onChange(id)} aria-label={name} title={title}>
          {text}{count != null && <span className="ml-1.5 tabular-nums text-muted">{count}</span>}
        </button>
      ))}
    </div>
  );
}
