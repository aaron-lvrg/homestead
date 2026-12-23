import { useId, useState } from "react";
import { Area, AreaChart, ReferenceDot, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { dateLabel } from "../../../shared/dates.js";
import { money0 } from "../../../shared/format.js";
import { axis, ChartKey, cursorLine, GlowDot, Headline, hoverIndex, tooltipStyle, useResolvedColors } from "./parts.jsx";

// Line/area chart over dated points. series: [{key, label, color, dashed?}], data: [{date, [key]: number}]
// headline: a title (e.g. "Net worth") turns on the big figure; markLast rings the latest real point.
export function TrendChart({ data, series, height = 240, xFormat = dateLabel, markLast = false, headline, format = money0, changeFormat, lowerIsBetter = false }) {
  const resolved = useResolvedColors([...series.map((s) => s.color), "var(--color-surface)"]);
  const colors = resolved.slice(0, series.length);
  const surface = resolved[series.length];
  const gid = useId().replace(/:/g, "");
  const [hover, setHover] = useState(null);
  const main = series[0].key;
  const real = data.filter((d) => d[main] != null);
  const first = real[0];
  const last = real.at(-1); // latest real point, not a projection
  const point = hover != null ? data[hover] : null;
  // on a future point there's no real value, so show the first series that has one (e.g. Projected)
  const shownIdx = point ? Math.max(0, series.findIndex((s) => point[s.key] != null)) : 0;
  const shown = point ? point[series[shownIdx].key] : last?.[main];
  const change = first && shown != null && (point || real.length > 1) ? shown - first[main] : null;

  return (
    <div className="flex flex-col gap-4">
      {headline ? (
        <div className="flex flex-wrap items-start justify-between gap-3">
          <Headline hoverKey={hover ?? "now"} value={shown} change={change} format={format} changeFormat={changeFormat} lowerIsBetter={lowerIsBetter}
            label={point ? `${xFormat(point.date)}${shownIdx ? ` · ${series[shownIdx].label}` : ""}` : headline}
            changeLabel={first && change != null && Math.round(change) !== 0 ? `since ${xFormat(first.date)}` : undefined} />
          {series.length > 1 && <ChartKey series={series} colors={colors} values={point ? series.map((s) => point[s.key]) : null} />}
        </div>
      ) : series.length > 1 && <ChartKey series={series} colors={colors} />}
      <ResponsiveContainer width="100%" height={height}>
        <AreaChart data={data} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}
          onMouseMove={hoverIndex(setHover)} onMouseLeave={() => setHover(null)}>
          <defs>
            {series.map((s, i) => (
              <linearGradient key={s.key} id={`${gid}-${i}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={colors[i]} stopOpacity={headline ? 0.35 : 0.22} />
                <stop offset="100%" stopColor={colors[i]} stopOpacity={0} />
              </linearGradient>
            ))}
          </defs>
          <XAxis dataKey="date" tick={axis} tickFormatter={xFormat} tickLine={false} axisLine={false} minTickGap={32} tickMargin={10} />
          <YAxis tick={axis} tickFormatter={format} tickLine={false} axisLine={false} width={64} tickCount={4} />
          {headline
            ? <Tooltip content={() => null} cursor={cursorLine} />
            : <Tooltip {...tooltipStyle} cursor={cursorLine} labelFormatter={xFormat} formatter={(v, n) => [format(v), n]} />}
          {series.map((s, i) => (
            <Area key={s.key} type="monotone" dataKey={s.key} name={s.label} stroke={colors[i]}
              fill={s.dashed ? "none" : `url(#${gid}-${i})`} strokeDasharray={s.dashed ? "5 5" : undefined}
              fillOpacity={1} strokeWidth={s.dashed ? 2 : 2.5} connectNulls
              isAnimationActive animationDuration={450}
              dot={!s.dashed && data.length < 3 ? { r: 3, fill: colors[i], strokeWidth: 0 } : false}
              activeDot={<GlowDot fill={colors[i]} ring={surface} />} />
          ))}
          {markLast && last && hover == null && (
            <ReferenceDot x={last.date} y={last[main]} r={0} shape={<GlowDot fill={colors[0]} ring={surface} />} />
          )}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
