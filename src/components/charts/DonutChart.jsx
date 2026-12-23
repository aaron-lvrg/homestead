import { useState } from "react";
import { Cell, Pie, PieChart } from "recharts";
import { money0 } from "../../../shared/format.js";
import { useResolvedColors } from "./parts.jsx";

// data: [{ label, value, color }]. The figures sit beside the ring when there's room, unless `stacked`.
// `half` draws a half circle, `size` wide and half as tall.
export function DonutChart({ data, title = "Total", size = 200, stacked = false, half = false }) {
  const colors = useResolvedColors(data.map((d) => d.color));
  const [surface] = useResolvedColors(["var(--color-surface)"]);
  const [hover, setHover] = useState(null);
  const total = data.reduce((t, d) => t + d.value, 0);
  const height = half ? size / 2 : size;
  const arc = half ? { startAngle: 180, endAngle: 0, cy: height - 2, innerRadius: size * 0.385, outerRadius: size * 0.49 } : { innerRadius: size * 0.34, outerRadius: size * 0.48 };
  const shown = hover != null ? data[hover] : null;
  return (
    <div className="@container">
    <div className={`flex flex-col items-center gap-6 ${stacked ? "" : "@lg:flex-row"}`}>
      <div className="relative shrink-0" style={{ width: size, height }}>
        <PieChart width={size} height={height} margin={half ? { top: 0, right: 0, bottom: 0, left: 0 } : undefined}>
          <Pie data={data} dataKey="value" nameKey="label" {...arc} paddingAngle={half ? 1.5 : 2.5}
            cornerRadius={6} stroke={surface} strokeWidth={2} isAnimationActive animationDuration={500}
            onMouseEnter={(_, i) => setHover(i)} onMouseLeave={() => setHover(null)}>
            {data.map((d, i) => <Cell key={d.label} fill={colors[i]} fillOpacity={hover == null || hover === i ? 1 : 0.3} />)}
          </Pie>
        </PieChart>
        <div className={`absolute inset-0 grid justify-items-center pointer-events-none text-center ${half ? "items-end" : "items-center"}`}>
          <div key={hover ?? "all"} className="chart-figure flex flex-col">
            <span className="text-xs text-muted">{shown ? shown.label : title}</span>
            <span className={`font-medium tabular-nums ${half ? "text-2xl" : "text-xl"}`}>{money0(shown ? shown.value : total)}</span>
            {shown && total > 0 && <span className="text-xs text-muted tabular-nums">{Math.round((shown.value / total) * 100)}%</span>}
          </div>
        </div>
      </div>
      <ul className={`flex flex-col w-full min-w-0 ${stacked ? "" : "gap-1"}`}>
        {data.map((d, i) => (
          <li key={d.label} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}
            className={`flex items-center gap-2 text-sm transition-opacity ${stacked ? "py-3.5 border-b border-separator last:border-0" : "rounded-xl px-2 py-1.5"} ${hover != null && hover !== i ? "opacity-40" : ""}`}>
            <span aria-hidden className="size-2.5 swatch shrink-0" style={{ background: colors[i] }} />
            <span className="flex-1 truncate">{d.label}</span>
            <span className={`tabular-nums ${d.warn ? "text-warning" : "text-muted"}`}>{total > 0 ? Math.round((d.value / total) * 100) : 0}%</span>
            {data.some((x) => x.note) && <span className="tabular-nums text-xs text-muted w-14">{d.note}</span>}
            <span className="tabular-nums w-20 text-right">{money0(d.value)}</span>
          </li>
        ))}
      </ul>
    </div>
    </div>
  );
}
