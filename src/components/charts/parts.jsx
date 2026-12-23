import { useEffect, useState } from "react";
import { money0 } from "../../../shared/format.js";
import { Rolling } from "../Stat.jsx";

export const axis = { fontSize: 12, fill: "var(--color-muted)" };
export const tooltipStyle = {
  contentStyle: { background: "var(--color-overlay)", border: "1px solid var(--color-border)", borderRadius: 12, fontSize: 13 },
  labelStyle: { color: "var(--color-muted)" },
};

// SVG presentation attributes can't read CSS variables, so resolve "var(--x)" to real colours,
// re-resolving when the theme class on <html> changes.
export function useResolvedColors(colors) {
  const read = () => colors.map((c) => {
    const m = /^var\((--[\w-]+)\)$/.exec(c);
    return m ? getComputedStyle(document.documentElement).getPropertyValue(m[1]).trim() || c : c;
  });
  const [out, setOut] = useState(read);
  const key = colors.join();
  useEffect(() => {
    setOut(read());
    const o = new MutationObserver(() => setOut(read()));
    o.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-theme"] });
    return () => o.disconnect();
  }, [key]);
  return out;
}

export const hoverIndex = (set) => (st) => {
  const i = Number(st?.activeTooltipIndex);
  set(st?.isTooltipActive && Number.isFinite(i) ? i : null);
};
export const cursorLine = { stroke: "var(--color-border)", strokeWidth: 1, strokeDasharray: "4 4" };

export const Point = ({ cx, cy, fill, ring }) => (cx == null || cy == null ? null
  : <rect x={cx - 3.5} y={cy - 3.5} width={7} height={7} rx={2} fill={fill} stroke={ring} strokeWidth={1.5} />);

export function GlowDot({ cx, cy, fill, ring, pulse = false }) {
  if (cx == null || cy == null) return null;
  return (
    <g>
      <rect x={cx - 7.5} y={cy - 7.5} width={15} height={15} rx={4.2} fill={fill} opacity={0.22} className={pulse ? "chart-pulse" : undefined} />
      <rect x={cx - 4.5} y={cy - 4.5} width={9} height={9} rx={2.5} fill={fill} stroke={ring} strokeWidth={2} />
    </g>
  );
}

// Legend that doubles as the readout: each series' value for the hovered point (or the total).
export function ChartKey({ series, colors, values }) {
  return (
    <dl className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
      {series.map((s, i) => (
        <div key={s.key} className="flex items-center gap-1.5">
          {s.dashed
            ? <span aria-hidden className="w-3 border-t-2 border-dashed" style={{ borderColor: colors[i] }} />
            : <span aria-hidden className="size-2 swatch" style={{ background: colors[i] }} />}
          <dt>{s.label}</dt>
          {values && values[i] != null && <dd className="text-foreground font-medium tabular-nums">{money0(values[i])}</dd>}
        </div>
      ))}
    </dl>
  );
}

// Big figure + change chip. Re-keyed on hover so the number fades in each time it changes.
export function Headline({ label, value, change, changeLabel, hoverKey, format = money0, changeFormat, lowerIsBetter = false }) {
  const fmtChange = changeFormat ?? format;
  return (
    <div className="flex flex-col gap-0.5 min-w-0">
      <span className="text-sm text-muted truncate">{label}</span>
      <div className="flex items-center gap-2 flex-wrap">
        <span key={hoverKey} className="chart-figure figure">{value == null ? "—" : <Rolling>{format(value)}</Rolling>}</span>
        {change != null && Math.round(change) !== 0 && (
          <span className={`rounded-full px-2 py-0.5 text-xs font-medium tabular-nums ${(change > 0) !== lowerIsBetter
            ? "text-success bg-[color-mix(in_oklab,var(--success)_14%,transparent)]" : "text-danger bg-[color-mix(in_oklab,var(--danger)_14%,transparent)]"}`}>
            {change > 0 ? "+" : "−"}{fmtChange(Math.abs(change))}
          </span>
        )}
      </div>
      {changeLabel && <span className="text-xs text-muted">{changeLabel}</span>}
    </div>
  );
}
