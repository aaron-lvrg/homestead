import { useEffect, useState } from "react";
import { addDays, isoDate, weekStart } from "../../../shared/dates.js";
import { region } from "../../../shared/format.js";
import { dayScore } from "../../../shared/routine.js";
import { pct } from "./months.js";

// Phones get half a year of squares, bigger screens a whole year.
function useNarrow() {
  const q = "(max-width: 639px)";
  const [narrow, setNarrow] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const on = () => setNarrow(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return narrow;
}

const shade = (s) => (s == null ? undefined : s === 0 ? "var(--color-default)"
  : `color-mix(in oklab, var(--accent) ${25 + s * 75}%, var(--surface))`);

// GitHub-style grid: one column per week (Mon at the top), one square per day, darker = more of the baseline done.
export function Heatmap({ daily, set, began, ym, onPick, label }) {
  const narrow = useNarrow();
  const today = isoDate();
  const weeks = narrow ? 26 : 53;
  const start = addDays(weekStart(today), -7 * (weeks - 1));
  const cols = Array.from({ length: weeks }, (_, w) => Array.from({ length: 7 }, (_, d) => addDays(start, w * 7 + d)));
  const monthName = (d) => new Date(`${d}T12:00:00`).toLocaleDateString(region().locale, { month: "short" });
  return (
    <div className="flex flex-col gap-1.5">
      <div className="grid gap-[3px] text-[11px] text-muted" style={{ gridTemplateColumns: `repeat(${weeks}, minmax(0, 1fr))` }} aria-hidden>
        {cols.map((c, w) => {
          const first = c.find((d) => d.endsWith("-01") || (w === 0 && d === c[0]));
          return <span key={w} className="whitespace-nowrap overflow-visible">{first && (w === 0 || first.endsWith("-01")) && w < weeks - 2 ? monthName(first) : ""}</span>;
        })}
      </div>
      <div className="grid gap-[3px]" role="img" aria-label={label}
        style={{ gridTemplateColumns: `repeat(${weeks}, minmax(0, 1fr))` }}>
        {cols.map((c, w) => (
          <div key={w} className="grid grid-rows-7 gap-[3px]">
            {c.map((d) => {
              const s = d <= today && d >= began ? dayScore(daily, set, d) ?? 0 : null;
              const picked = d.slice(0, 7) === ym;
              return (
                <button key={d} type="button" tabIndex={-1} disabled={d > today} onClick={() => onPick(d.slice(0, 7))}
                  title={s == null ? d : `${new Date(`${d}T12:00:00`).toLocaleDateString(region().locale, { weekday: "short", day: "numeric", month: "short" })}: ${pct(s)}`}
                  className={`aspect-square swatch ${s == null ? (d > today ? "opacity-0" : "bg-default/40") : ""} ${picked ? "ring-1 ring-foreground/40" : ""}`}
                  style={{ background: shade(s) }} />
              );
            })}
          </div>
        ))}
      </div>
      <div className="flex items-center justify-end gap-1 text-[11px] text-muted mt-1" aria-hidden>
        Less{[0, 0.25, 0.5, 0.75, 1].map((s) => <span key={s} className="size-2.5 swatch" style={{ background: shade(s) }} />)}More
      </div>
    </div>
  );
}
