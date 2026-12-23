import { useId, useState } from "react";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { money0 } from "../../../shared/format.js";
import { Amount } from "../Stat.jsx";
import { axis, hoverIndex, useResolvedColors } from "./parts.jsx";

// One month's bar. Only the part past the track is red, never thinner than 4px so a small overspend still shows.
function Fill({ x, y, width, height, value, limit, fill, over, opacity }) {
  const id = useId();
  if (!(height > 0)) return null;
  const past = value > limit ? Math.min(height, Math.max(4, (height * (value - limit)) / value)) : 0;
  const bar = <rect x={x} y={y} width={width} height={height} rx={Math.min(width, height) / 2} />;
  return (
    <g fillOpacity={opacity}>
      <clipPath id={id}>{bar}</clipPath>
      <g clipPath={`url(#${id})`}>
        <rect x={x} y={y + past} width={width} height={height - past} fill={fill} />
        {past > 0 && <rect className="over" x={x} y={y} width={width} height={past} fill={over} />}
      </g>
    </g>
  );
}

// Bars that fill a pale track, like BoardUI's "Earned so far" card. The track is the budget for the month
// (planned, or income) and the bar is what actually went, so each month reads as "how full it got".
// What went over the track is red. Hovering a month swaps the headline to it and dims the rest.
export function TrackBars({ data, valueKey, trackKey, title, valueLabel, trackLabel, height = 240, xKey = "label" }) {
  const [fill, track, over] = useResolvedColors(["var(--accent-chart)", "var(--color-default)", "var(--color-danger)"]);
  const [hover, setHover] = useState(null);
  const point = hover != null ? data[hover] : null;
  const total = (k) => data.reduce((t, d) => t + (Number(d[k]) || 0), 0);
  const value = point ? point[valueKey] : total(valueKey);
  const of = point ? point[trackKey] : total(trackKey);
  const share = of > 0 ? value / of : null;
  const isOver = (d) => Number(d[valueKey]) > Number(d[trackKey]);
  // the bar sits exactly on its track: same fixed width, and a gap of minus that width
  const size = typeof window !== "undefined" && window.matchMedia("(max-width: 639px)").matches ? 12 : data.length > 8 ? 26 : 34;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-0.5 min-w-0">
          <span className="text-sm text-muted">{point ? point[xKey] : title}</span>
          <div className="flex items-center gap-2 flex-wrap">
            <span key={hover ?? "all"} className="chart-figure figure"><Amount>{money0(value)}</Amount></span>
            {share != null && (
              <span className={`rounded-full px-2 py-0.5 text-xs font-medium tabular-nums ${share > 1
                ? "text-danger bg-[color-mix(in_oklab,var(--danger)_14%,transparent)]" : "text-success bg-[color-mix(in_oklab,var(--success)_14%,transparent)]"}`}>
                {share > 1 ? `${money0(value - of)} over` : `${Math.round(share * 100)}% of ${trackLabel.toLowerCase()}`}
              </span>
            )}
          </div>
          <span className="text-xs text-muted tabular-nums">{money0(of)} {trackLabel.toLowerCase()}</span>
        </div>
        <dl className="flex items-center gap-4 text-xs text-muted">
          <div className="flex items-center gap-1.5"><span aria-hidden className="size-2 swatch" style={{ background: fill }} /><dt>{valueLabel}</dt></div>
          <div className="flex items-center gap-1.5"><span aria-hidden className="size-2 swatch" style={{ background: track }} /><dt>{trackLabel}</dt></div>
          {data.some(isOver) && <div className="flex items-center gap-1.5"><span aria-hidden className="size-2 swatch" style={{ background: over }} /><dt>Over</dt></div>}
        </dl>
      </div>
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={data} margin={{ top: 4, right: 4, left: 0, bottom: 0 }} barGap={-size} barSize={size}
          onMouseMove={hoverIndex(setHover)} onMouseLeave={() => setHover(null)}>
          <XAxis dataKey={xKey} tick={axis} tickLine={false} axisLine={false} tickMargin={10} />
          <YAxis tick={axis} tickFormatter={money0} tickLine={false} axisLine={false} width={64} tickCount={4} />
          <Tooltip content={() => null} cursor={false} />
          <Bar dataKey={trackKey} fill={track} radius={size / 2} isAnimationActive={false} />
          <Bar dataKey={valueKey} isAnimationActive animationDuration={500}
            shape={({ x, y, width, height, index }) => <Fill {...{ x, y, width, height, fill, over }} value={Number(data[index][valueKey])} limit={Number(data[index][trackKey])}
              opacity={hover == null || hover === index ? 1 : 0.3} />} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
