import { useId, useState } from "react";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { money0 } from "../../../shared/format.js";
import { useLook } from "../../hooks/useLook.js";
import { Amount } from "../Stat.jsx";
import { axis, hoverIndex, useResolvedColors } from "./parts.jsx";

// One month's bar, in parts from the bottom up. The red tip is never thinner than 4px, so a small overspend still shows.
function Fill({ x, y, width, height, parts, past, over, opacity }) {
  const id = useId();
  if (!(height > 0)) return null;
  const all = past + parts.reduce((t, p) => t + p.value, 0);
  const tip = past > 0 ? Math.min(height, Math.max(4, (height * past) / all)) : 0;
  let floor = y + height;
  return (
    <g fillOpacity={opacity}>
      <clipPath id={id}><rect x={x} y={y} width={width} height={height} rx={Math.min(width, height) / 2} /></clipPath>
      <g clipPath={`url(#${id})`}>
        {parts.filter((p) => p.value > 0).map((p) => {
          const h = ((height - tip) * p.value) / (all - past);
          floor -= h;
          return <rect key={p.fill} x={x} y={floor} width={width} height={h} fill={p.fill} />;
        })}
        {tip > 0 && <rect className="over" x={x} y={y} width={width} height={tip} fill={over} />}
      </g>
    </g>
  );
}

// Bars that fill a pale track, like BoardUI's "Earned so far" card. The track is the budget for the month
// (planned, or income) and the bar is what actually went, so each month reads as "how full it got".
// What went over the track is red. Hovering a month swaps the headline to it and dims the rest.
// savedKey: savings, in green on top of the spending. Red is then spending and saving past the track,
// or with limitKey (how much of the track is for spending) only spending past that, however much was saved.
export function TrackBars({ data, valueKey, trackKey, title, valueLabel, trackLabel, height = 240, xKey = "label", savedKey, limitKey }) {
  const saved = (d) => (savedKey ? Math.max(0, Number(d[savedKey]) || 0) : 0);
  const pair = data.some((d) => saved(d) > 0);
  const greenish = ["green", "teal"].includes(useLook().base); // too close to the green bar to tell apart
  const [fill, track, over, green] = useResolvedColors([pair && greenish ? "var(--color-muted)" : "var(--accent-chart)", "var(--color-default)", "var(--color-danger)", "var(--color-success)"]);
  const [hover, setHover] = useState(null);
  const point = hover != null ? data[hover] : null;
  const total = (k) => data.reduce((t, d) => t + (Number(d[k]) || 0), 0);
  const value = point ? point[valueKey] : total(valueKey);
  const ofKey = limitKey ?? trackKey;
  const of = point ? point[ofKey] : total(ofKey);
  const share = of > 0 ? value / of : null;
  const spent = (d) => Math.max(0, Number(d[valueKey]) || 0);
  const past = (d) => Math.min(spent(d), Math.max(0, spent(d) - (limitKey ? Number(d[limitKey]) : Number(d[trackKey]) - saved(d))));
  // the bar sits exactly on its track: same fixed width, and a gap of minus that width
  const size = typeof window !== "undefined" && window.matchMedia("(max-width: 639px)").matches ? 12 : data.length > 8 ? 26 : 34;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-wrap gap-x-8 gap-y-3 min-w-0">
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
        {pair && (
          <div className="flex flex-col gap-0.5">
            <span className="text-sm text-muted">Saved</span>
            <span key={hover ?? "all"} className="chart-figure figure text-success"><Amount>{money0(point ? saved(point) : data.reduce((t, d) => t + saved(d), 0))}</Amount></span>
          </div>
        )}
        </div>
        <dl className="flex items-center gap-4 text-xs text-muted">
          <div className="flex items-center gap-1.5"><span aria-hidden className="size-2 swatch" style={{ background: fill }} /><dt>{valueLabel}</dt></div>
          <div className="flex items-center gap-1.5"><span aria-hidden className="size-2 swatch" style={{ background: track }} /><dt>{trackLabel}</dt></div>
          {pair && <div className="flex items-center gap-1.5"><span aria-hidden className="size-2 swatch" style={{ background: green }} /><dt>Saved</dt></div>}
          {data.some((d) => past(d) > 0) && <div className="flex items-center gap-1.5"><span aria-hidden className="size-2 swatch" style={{ background: over }} /><dt>Over</dt></div>}
        </dl>
      </div>
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={data} margin={{ top: 4, right: 4, left: 0, bottom: 0 }} barGap={-size} barSize={size}
          onMouseMove={hoverIndex(setHover)} onMouseLeave={() => setHover(null)}>
          <XAxis dataKey={xKey} tick={axis} tickLine={false} axisLine={false} tickMargin={10} />
          <YAxis tick={axis} tickFormatter={money0} tickLine={false} axisLine={false} width={64} tickCount={4} />
          <Tooltip content={() => null} cursor={false} />
          <Bar dataKey={trackKey} fill={track} radius={size / 2} isAnimationActive={false} />
          <Bar dataKey={(d) => spent(d) + saved(d)} isAnimationActive animationDuration={500}
            shape={({ x, y, width, height, index }) => {
              const d = data[index];
              return <Fill {...{ x, y, width, height, over }} past={past(d)} parts={[{ value: spent(d) - past(d), fill }, { value: saved(d), fill: green }]}
                opacity={hover == null || hover === index ? 1 : 0.3} />;
            }} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
