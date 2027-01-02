// Body weight on the Progress page: each weigh-in as a dot on a real date axis, a smoothed trend line through
// them, and the numbers that matter for riding (latest weight, how the trend moved, W/kg at FTP).
// Weight comes from Intervals.icu wellness (a Garmin scale, or typed in by hand); body fat shows when the scale sends it.

import { addDays } from "../util.js";
import { Hover } from "./graph.js";
import { Metric } from "./readypage.js";

const r1 = (n: number) => Math.round(n * 10) / 10;
const dayGap = (a: string, b: string) =>
  Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 864e5);
export const dShort = (d: string) =>
  new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const dLong = (d: string) =>
  new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });

// The trend follows the weigh-ins with a 10-day time constant, so a heavy morning after a big dinner barely moves it.
const TREND_DAYS = 10;
// After this long without a weigh-in the trend starts over at the next one, and the line breaks.
const BREAK_DAYS = 21;

export interface WeighIn {
  d: string;
  kg: number;
  fat: number | null;
  trend: number;
  restart: boolean; // first weigh-in after a long gap: the trend line breaks before it
}

// Weigh-ins from wellness rows, oldest first. A day with the very same weight as the day before (no body fat
// reading) is the last weight carried over, not a new weigh-in, so it is left out.
export function weighIns(wellness: any[]): WeighIn[] {
  const rows = (Array.isArray(wellness) ? wellness : [])
    .filter((w) => w && w.id && Number(w.weight) > 0)
    .sort((a, b) => String(a.id).localeCompare(String(b.id)));
  const out: WeighIn[] = [];
  let prev: any = null;
  for (const w of rows) {
    const kg = Number(w.weight),
      fat = Number(w.bodyFat) > 0 ? Number(w.bodyFat) : null;
    const carried = prev && fat == null && prev.weight === w.weight && dayGap(prev.id, w.id) === 1;
    prev = w;
    if (carried) continue;
    const last = out[out.length - 1];
    const gap = last ? dayGap(last.d, w.id) : Infinity;
    const restart = gap > BREAK_DAYS;
    const trend = restart ? kg : last.trend + (kg - last.trend) * (1 - Math.exp(-gap / TREND_DAYS));
    out.push({ d: w.id, kg, fat, trend, restart });
  }
  return out;
}

const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : "±"}${Math.abs(r1(n)).toFixed(1)}`;

/** The words of the Weight row and power to weight. Null without a weigh-in. */
export function weightParts({
  wellness,
  from,
  today,
  ftp,
}: {
  wellness: any[];
  from: string;
  today: string;
  ftp?: number | null;
}) {
  const pts = weighIns(wellness).filter((p) => p.d >= from && p.d <= today);
  if (!pts.length) return null;
  const last = pts[pts.length - 1],
    first = pts[0],
    more = pts.length > 1;
  return {
    pts,
    more,
    value: last.kg.toFixed(1),
    sub: [
      more
        ? `${signed(last.trend - first.trend)} kg since ${dShort(first.d)}`
        : "Weigh in a few more times to see your trend",
      last.d < addDays(today, -7) ? `last on ${dShort(last.d)}` : "",
    ]
      .filter(Boolean)
      .join(", "),
    note: `${last.fat != null ? `Body fat ${last.fat.toFixed(1)}%. ` : ""}Dots are your weigh-ins, the line is the trend: day-to-day swings of a kilo are mostly water, so watch the line.`,
    perKg: ftp ? { sub: `At FTP ${ftp} W`, value: (ftp / last.kg).toFixed(2) } : null,
  };
}
/** The trend, in pieces: a long gap breaks the line. */
export const trendPieces = (pts: WeighIn[]) => {
  const out: WeighIn[][] = [];
  for (const p of pts) {
    if (!out.length || p.restart) out.push([]);
    out[out.length - 1].push(p);
  }
  return out;
};

// The Weight row (it opens the graph) and power to weight, on Progress.
export function WeightRows(of: Parameters<typeof weightParts>[0]) {
  const w = weightParts(of);
  if (!w) return null;
  const { pts, more, perKg } = w,
    last = pts[pts.length - 1],
    first = pts[0];
  // The trend on a date axis (one slot per day), so a long gap breaks the tiny line like the big one.
  const n = dayGap(first.d, last.d) + 1;
  const lo = Math.min(...pts.map((p) => p.trend)),
    hi = Math.max(...pts.map((p) => p.trend));
  const tiny = trendPieces(pts).map((l) =>
    l.map((p) => [
      r1((dayGap(first.d, p.d) / Math.max(1, n - 1)) * 120),
      r1(3 + (1 - (p.trend - lo) / (hi - lo || 1)) * 28),
    ]),
  );
  const spark = more ? (
    <svg viewBox="0 0 120 34" class="spark" preserveAspectRatio="none" aria-hidden="true">
      {tiny.map((l) =>
        l.length > 1 ? <polyline points={l.map((p) => p.join(",")).join(" ")} class="sparkline" /> : null,
      )}
    </svg>
  ) : undefined;
  return (
    <>
      <Metric id="weight" name="Weight" sub={w.sub} v={w.value} u="kg" spark={spark}>
        {more ? (
          <>
            <WeightChart pts={pts} from={of.from} today={of.today} />
            <p class="note sm">{w.note}</p>
          </>
        ) : null}
      </Metric>
      {perKg ? <Metric id="wkg" name="Power to weight" sub={perKg.sub} v={perKg.value} u="W/kg" /> : null}
    </>
  );
}

/** The graph's axes: whole kilos, at least 3 kg tall so a flat month doesn't look like a roller coaster, and its dates. */
export function weightAxes(pts: WeighIn[], from: string, today: string) {
  const vals = pts.flatMap((p) => [p.kg, p.trend]);
  let lo = Math.floor(Math.min(...vals) - 0.3),
    hi = Math.ceil(Math.max(...vals) + 0.3);
  while (hi - lo < 3) (hi - lo) % 2 ? hi++ : lo--;
  const step = hi - lo <= 6 ? 1 : hi - lo <= 12 ? 2 : 5;
  lo = Math.floor(lo / step) * step;
  hi = Math.ceil(hi / step) * step;
  const start = pts[0].d < from ? pts[0].d : from,
    span = Math.max(1, dayGap(start, today)),
    grid: number[] = [];
  for (let v = lo; v <= hi; v += step) grid.push(v);
  // Places from 0 to 1, up is more.
  return {
    grid,
    start,
    mid: addDays(start, Math.round(span / 2)),
    x: (d: string) => dayGap(start, d) / span,
    y: (v: number) => (v - lo) / (hi - lo),
  };
}
/** What a weigh-in says when it's pointed at. */
export const weighHover = (p: WeighIn) => ({
  t: dLong(p.d),
  r: [
    ["Weight", `${p.kg.toFixed(1)} kg`, "l-wkg"],
    ["Trend", `${p.trend.toFixed(1)} kg`, "l-wtr"],
    ...(p.fat != null ? [["Body fat", `${p.fat.toFixed(1)}%`, "l-wfat"]] : []),
  ],
});

function WeightChart({ pts, from, today }: { pts: WeighIn[]; from: string; today: string }) {
  const W = 640,
    H = 230,
    L = 38,
    R = 10,
    T = 12,
    B = 30;
  const { grid, start, mid, ...at } = weightAxes(pts, from, today);
  const x = (d: string) => L + at.x(d) * (W - L - R),
    y = (v: number) => T + (1 - at.y(v)) * (H - T - B);
  const lines = trendPieces(pts).map((l) => l.map((p) => `${r1(x(p.d))},${r1(y(p.trend))}`));
  const hov = pts.map((p) => ({ x: x(p.d) / W, ...weighHover(p) }));
  return (
    <>
      <Hover pts={hov}>
        <svg class="graph wgraph" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Body weight">
          {grid.map((v) => (
            <>
              <line class="gbase" x1={L} x2={W - R} y1={r1(y(v))} y2={r1(y(v))} />
              <text class="gy" x={L - 6} y={r1(y(v) + 4)}>
                {v}
              </text>
            </>
          ))}
          {pts.map((p) => (
            <circle class="wdot" cx={r1(x(p.d))} cy={r1(y(p.kg))} r="4.5" />
          ))}
          {lines.map((l) => (l.length > 1 ? <polyline class="ln l-wtr" points={l.join(" ")} /> : null))}
          <circle class="wnow" cx={r1(x(pts[pts.length - 1].d))} cy={r1(y(pts[pts.length - 1].trend))} r="6" />
          <text class="gx" text-anchor="start" x={L} y={H - 6}>
            {dShort(start)}
          </text>
          <text class="gx" x={r1(x(mid))} y={H - 6}>
            {dShort(mid)}
          </text>
          <text class="gx" text-anchor="end" x={W - R} y={H - 6}>
            {dShort(today)}
          </text>
        </svg>
      </Hover>
      <ul class="legend">
        <li>
          <i class="sw l-wkg"></i>Weigh-in (kg)
        </li>
        <li>
          <i class="sw l-wtr"></i>Trend
        </li>
      </ul>
    </>
  );
}
