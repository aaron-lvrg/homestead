import { useLayoutEffect, useRef, useState } from "react";
import { Card } from "@heroui/react";

// Rolls the number inside a formatted figure ("£5,190.00", "+£3,570", "7 days") from its last value to the new one.
// Only when the text around the number stays the same, so "Feb 2029" -> "Mar 2029" just swaps.
// reads "1,234.56" style numbers; other locales' separators just snap at the end, add Intl parsing if that matters.
const FIGURE = /\d[\d,]*(?:\.\d+)?/;
const parseFigure = (t) => {
  const m = typeof t === "string" && t.match(FIGURE);
  return m && { pre: t.slice(0, m.index), post: t.slice(m.index + m[0].length), n: Number(m[0].replace(/,/g, "")),
    dp: (m[0].split(".")[1] || "").length, group: m[0].includes(",") };
};
export function Rolling({ children, ms = 450 }) {
  const [frame, setFrame] = useState(null);
  const last = useRef(children);
  useLayoutEffect(() => {
    const a = parseFigure(last.current), b = parseFigure(children);
    last.current = children;
    if (!a || !b || a.pre !== b.pre || a.post !== b.post || a.n === b.n || matchMedia("(prefers-reduced-motion: reduce)").matches) return setFrame(null);
    const fmt = (v) => b.pre + v.toLocaleString("en-US", { minimumFractionDigits: b.dp, maximumFractionDigits: b.dp, useGrouping: a.group || b.group }) + b.post;
    const t0 = performance.now();
    let raf;
    const step = (t) => {
      const k = Math.min(1, (t - t0) / ms);
      if (k === 1) return setFrame(null);
      setFrame(fmt(a.n + (b.n - a.n) * (1 - (1 - k) ** 3)));
      raf = requestAnimationFrame(step);
    };
    setFrame(fmt(a.n));
    raf = requestAnimationFrame(step);
    const end = setTimeout(() => { cancelAnimationFrame(raf); setFrame(null); }, ms + 100); // never left mid-roll if frames stall (hidden tab)
    return () => { cancelAnimationFrame(raf); clearTimeout(end); };
  }, [children, ms]);
  return <Amount>{frame ?? children}</Amount>;
}

// Money set like a bank app: the pounds big, the £ and the pence smaller ("£62.91"). Anything that isn't a money string
// (no currency sign in front, e.g. "3 days" or "1.234,56 €") is left as it is.
// `row`: in a list, where a small £ would be too tiny, only the pence shrink.
export function Amount({ children, row = false }) {
  const m = typeof children === "string" && children.match(/^([+−-]?)([^\d\s+−-]+)([\d,]+)(\.\d+)?$/);
  if (!m) return children ?? null;
  return <>{m[1]}{row ? m[2] : <span className="text-[0.62em]">{m[2]}</span>}{m[3]}{m[4] && <span className={row ? "text-[0.75em]" : "text-[0.62em]"}>{m[4]}</span>}</>;
}

export function Stat({ label, value, hint, tone }) {
  const toneClass = { good: "text-success", bad: "text-danger" }[tone] || "";
  return (
    <Card className="stat p-4 sm:p-5">
      <Card.Content className="gap-1 flex-1">
        <span className="figure"><Rolling>{value}</Rolling></span>
        <span className="text-sm text-muted">{label}</span>
        {hint && <span className={`stat-hint text-xs mt-auto pt-3 ${toneClass || "text-muted"}`}>{hint}</span>}
      </Card.Content>
    </Card>
  );
}
