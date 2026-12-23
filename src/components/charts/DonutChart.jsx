import { useState } from "react";
import { Cell, Pie, PieChart } from "recharts";
import { money0 } from "../../../shared/format.js";
import { useResolvedColors } from "./parts.jsx";

// data: [{ label, value, color }]
export function DonutChart({ data, title = "Total", size = 200 }) {
  const colors = useResolvedColors(data.map((d) => d.color));
  const [surface] = useResolvedColors(["var(--color-surface)"]);
  const [hover, setHover] = useState(null);
  const total = data.reduce((t, d) => t + d.value, 0);
  const shown = hover != null ? data[hover] : null;
  return (
    <div className="@container">
    <div className="flex flex-col @lg:flex-row items-center gap-6">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <PieChart width={size} height={size}>
          <Pie data={data} dataKey="value" nameKey="label" innerRadius={size * 0.34} outerRadius={size * 0.48} paddingAngle={2.5}
            cornerRadius={6} stroke={surface} strokeWidth={2} isAnimationActive animationDuration={500}
            onMouseEnter={(_, i) => setHover(i)} onMouseLeave={() => setHover(null)}>
            {data.map((d, i) => <Cell key={d.label} fill={colors[i]} fillOpacity={hover == null || hover === i ? 1 : 0.3} />)}
          </Pie>
        </PieChart>
        <div className="absolute inset-0 grid place-items-center pointer-events-none text-center">
          <div key={hover ?? "all"} className="chart-figure flex flex-col">
            <span className="text-xs text-muted">{shown ? shown.label : title}</span>
            <span className="text-xl font-medium tabular-nums">{money0(shown ? shown.value : total)}</span>
            {shown && total > 0 && <span className="text-xs text-muted tabular-nums">{Math.round((shown.value / total) * 100)}%</span>}
          </div>
        </div>
      </div>
      <ul className="flex flex-col gap-1 w-full min-w-0">
        {data.map((d, i) => (
          <li key={d.label} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}
            className={`flex items-center gap-2 rounded-xl px-2 py-1.5 text-sm transition-opacity ${hover != null && hover !== i ? "opacity-40" : ""}`}>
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
