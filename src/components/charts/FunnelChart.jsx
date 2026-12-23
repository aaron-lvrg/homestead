import { useId } from "react";
import { money0 } from "../../../shared/format.js";
import { useResolvedColors } from "./parts.jsx";

// Flow funnel (after BoardUI's funnel chart): one column per stage, the band narrowing as money is taken out,
// curved tapers between columns, a pill on each taper with what went, and value + name under every column.
// stages: [{ label, value, drop?, dropLabel?, color? }]. Each stage keeps its own colour across its column and
// blends into the next through the curve. Values below zero draw as nothing and show in red.
const FUNNEL_COLORS = ["#3fb68b", "#5b8def", "#ec6a9c", "#f2894b", "#a77bf3", "#2bb3c0"];
export function FunnelChart({ stages }) {
  const fills = useResolvedColors(stages.map((s, i) => s.color || FUNNEL_COLORS[i % FUNNEL_COLORS.length]));
  const gid = useId().replace(/:/g, "");
  const n = stages.length;
  const max = Math.max(...stages.map((s) => s.value), 1);
  const h = stages.map((s) => Math.max(3, (Math.max(0, s.value) / max) * 92));
  const x0 = (i) => i * 100 + (i === 0 ? 0 : 28);
  const x1 = (i) => i * 100 + (i === n - 1 ? 100 : 72);
  const top = (i) => 50 - h[i] / 2, bot = (i) => 50 + h[i] / 2;
  let d = `M ${x0(0)} ${top(0)} H ${x1(0)}`;
  for (let i = 1; i < n; i++) d += ` C ${x1(i - 1) + 28} ${top(i - 1)}, ${x0(i) - 28} ${top(i)}, ${x0(i)} ${top(i)} H ${x1(i)}`;
  d += ` V ${bot(n - 1)} H ${x0(n - 1)}`;
  for (let i = n - 1; i > 0; i--) d += ` C ${x0(i) - 28} ${bot(i)}, ${x1(i - 1) + 28} ${bot(i - 1)}, ${x1(i - 1)} ${bot(i - 1)} H ${x0(i - 1)}`;
  d += " Z";
  return (
    <div className="flex flex-col gap-3">
      <div className="relative h-36 sm:h-44">
        <svg viewBox={`0 0 ${n * 100} 100`} preserveAspectRatio="none" className="absolute inset-0 w-full h-full" aria-hidden>
          <defs>
            <linearGradient id={gid} x1="0" y1="0" x2="1" y2="0">
              {stages.flatMap((_, i) => [
                <stop key={`${i}a`} offset={`${(x0(i) / (n * 100)) * 100}%`} stopColor={fills[i]} stopOpacity={0.85} />,
                <stop key={`${i}b`} offset={`${(x1(i) / (n * 100)) * 100}%`} stopColor={fills[i]} stopOpacity={0.85} />,
              ])}
            </linearGradient>
          </defs>
          {stages.slice(1).map((_, i) => (
            <line key={i} x1={(i + 1) * 100} x2={(i + 1) * 100} y1="0" y2="100" stroke="var(--color-border)" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
          ))}
          <path d={d} fill={`url(#${gid})`} className="funnel-in" />
        </svg>
        {stages.slice(1).map((s, i) => s.drop > 0.5 && (
          <span key={s.label} className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-surface px-2 py-0.5 text-[11px] font-medium tabular-nums shadow-[var(--surface-shadow)] whitespace-nowrap border"
            style={{ left: `${((i + 1) / n) * 100}%`, borderColor: `color-mix(in oklab, ${fills[i + 1]} 45%, transparent)` }} title={s.dropLabel}>
            −{money0(s.drop)}
          </span>
        ))}
      </div>
      <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
        {stages.map((s, i) => (
          <div key={s.label} className="flex flex-col min-w-0">
            <span className={`text-sm sm:text-base font-medium tabular-nums ${s.value < 0 ? "text-danger" : ""}`}>{s.value < 0 ? "−" : ""}{money0(Math.abs(s.value))}</span>
            <span className="text-xs text-muted leading-tight flex items-start gap-1.5">
              <span aria-hidden className="size-2 swatch shrink-0 mt-[3px]" style={{ background: fills[i] }} />{s.label}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
