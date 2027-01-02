import { readinessLevel } from "./readiness-model.js";
import { DEBT_NIGHTS, sleepAdvice, type DebtTrend } from "./sleep-debt.js";
// Readiness from Garmin: the compact stats on Today (ReadyMini) and the Readiness page (/readiness):
// Body Battery as the big graph, then a row per metric that opens its chart. Drawn from the day's Garmin snapshot
// (garminready.js), or without one from what Intervals.icu has (icuready.js): sleep, HRV, resting HR and form.

import { usesGarmin } from "./account.js";
import { garminOffered } from "./garmincard.js";
import type { Env } from "../types.js";
import { addDays } from "../util.js";
import { Hover } from "./graph.js";
import { ActRow, OPEN_JS, wattsPage } from "./layout.js";
import { SLEEP_LOW } from "./adapt.js";
import { STRESS_HIGH } from "./garminready.js";
import { hrvVerdict } from "./hrv.js";
import { NightRow, ReadyRing } from "./cards.js";
import { GARMIN_PART, GarminBy } from "./garmincredit.js";
import { Fold, Hero, HeroStats } from "./pageparts.js";
import { type Child } from "../jsx.js";
import { GarminSkeleton } from "./skeleton.js";
import { appleWords } from "./apple.js";
import { NoBody, asksFirst, bodyIn, noNights } from "./wear.js";

const r1 = (n: number) => Math.round(n * 10) / 10;
export const hm = (m: number) => `${Math.floor(m / 60)}h ${String(Math.round(m % 60)).padStart(2, "0")}m`;
/** "55m", "2h 30m". */
const hmShort = (m: number) => (m < 60 ? `${Math.round(m)}m` : hm(m));
export const dShort = (d: string) =>
  new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
const clockAt = (ms: number) => new Date(ms).toISOString().slice(11, 16);
const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : "");

export const BAND_WORD: Record<string, string> = { go: "Ready to train", ease: "Take it easier", rest: "Rest today" };
export const stressWord = (v: number | null | undefined) =>
  v == null ? "" : v <= 25 ? "Low" : v <= 50 ? "Medium" : "High";
const hrvSub = (h: any) =>
  `${cap(hrvVerdict(h)?.text || "") || "Too few nights to compare"}${h.week ? `, average ${h.week}` : ""}`;
// Days from a to b (YYYY-MM-DD).
const dayGap = (a: string, b: string) =>
  Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 864e5);
// One value per day for the n days up to `to`, null where there's no row: [[date, value, ...]] by date, so missing
// days stay empty in the small graphs instead of the nights either side sitting next to each other.
export const byDay = (rows: any[], to: string, n = 14, k = 1) => {
  const m = new Map(rows.map((r) => [r[0], r[k]]));
  return Array.from({ length: n }, (_, i) => m.get(addDays(to, i - n + 1)) ?? null);
};
/** A small graph's lines: [x, y] from 0 to 1, up is more. Index i stands for day i, so a run of 2+ empty days breaks the
 *  line (one missing night is bridged). Fewer than two values: no lines. */
export function sparkLines(vals: (number | null)[]) {
  const v = vals.filter((x) => x != null),
    lo = Math.min(...v),
    hi = Math.max(...v),
    out: [number, number][][] = [];
  if (v.length < 2) return out;
  let was = -9;
  vals.forEach((x, i) => {
    if (x == null) return;
    if (i - was > 2) out.push([]);
    out[out.length - 1].push([i / (vals.length - 1), (x - lo) / (hi - lo || 1)]);
    was = i;
  });
  return out;
}
/** Points with their date, in pieces: split where more than one day is missing in between. */
export const linePieces = <P extends { d: string }>(pts: P[]) => {
  const out: P[][] = [];
  pts.forEach((p, i) => {
    if (!i || dayGap(pts[i - 1].d, p.d) > 2) out.push([]);
    out[out.length - 1].push(p);
  });
  return out;
};
export const STAGES = ["deep", "light", "rem", "awake"] as const;

// ---------- small graphs for the tiles ----------
export function Spark({ vals, cls = "" }: { vals: (number | null)[]; cls?: string }) {
  const lines = sparkLines(vals),
    w = 120,
    h = 34;
  if (!lines.length) return null;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} class="spark" preserveAspectRatio="none" aria-hidden="true">
      {lines.map((l) => (
        <polyline
          points={l.map(([x, y]) => `${r1(x * w)},${r1(3 + (1 - y) * (h - 6))}`).join(" ")}
          class={`sparkline ${cls}`}
        />
      ))}
    </svg>
  );
}
const StageBar = ({ n, cls = "" }: { n: any; cls?: string }) => (
  <div class={`stagebar ${cls}`}>
    {STAGES.map((k) => (n[k] ? <i class={`s-${k}`} style={`flex:${n[k]}`}></i> : null))}
  </div>
);

// "Normal, average 47", "+11 on your 47": today's resting HR against the 4 weeks before (readiness counts +4 and more).
const rhrWord = (r: any) => {
  if (r.norm == null) return "";
  const d = r.now - r.norm;
  return d >= 4 ? `+${d} on your ${r.norm}` : d <= -4 ? `${d} on your ${r.norm}` : `Normal, average ${r.norm}`;
};
// ---------- full graphs ----------
const W = 360;
// Garmin's Body Battery events: band class, name and hover swatch.
const BB_EV: Record<string, [string, string, string]> = {
  sleep: ["sleepband", "Sleep", "z2"],
  nap: ["sleepband", "Nap", "z2"],
  activity: ["actband", "Activity", "z3"],
  stress: ["stressband", "Stress", "z5"],
  recovery: ["restband", "Rest", "z1"],
};
/**
 * Body Battery's levels as a smooth curve. Garmin's levels are whole numbers, so a slow
 * drain comes as little stairs: each level is first evened out with its neighbours (as many on each side, within 45
 * minutes, so the first and last stay as sent). The curve between them never goes above or below the two it joins.
 */
function smooth(points: number[][], x: (m: number) => number, y: (v: number) => number) {
  const n = points.length,
    near = (i: number, j: number) => Math.abs(points[j][0] - points[i][0]) <= 45;
  const p = points.map(([m], i) => {
    let sum = 0,
      all = 0,
      k = 0;
    while (k < 3 && i - k > 0 && i + k + 1 < n && near(i, i - k - 1) && near(i, i + k + 1)) k++;
    for (let j = i - k; j <= i + k; j++) {
      const w = Math.exp(-(((points[j][0] - m) / 30) ** 2));
      sum += w * points[j][1];
      all += w;
    }
    return [x(m), y(sum / all)];
  });
  // The slope at each point: flat at a peak or a dip, else between its two sides' (harmonic mean, so it can't overshoot).
  const d = p.slice(1).map((b, i) => (b[1] - p[i][1]) / (b[0] - p[i][0] || 1));
  const slope = p.map((_, i) =>
    i === 0
      ? (d[0] ?? 0)
      : i === n - 1
        ? d[i - 1]
        : d[i - 1] * d[i] <= 0
          ? 0
          : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]),
  );
  return {
    from: p[0],
    curves: p.slice(1).map((b, i) => {
      const a = p[i],
        h = (b[0] - a[0]) / 3;
      return [[a[0] + h, a[1] + slope[i] * h], [b[0] - h, b[1] - slope[i + 1] * h], b];
    }),
  };
}
/** The curve as a path: "x,y C…", to follow an M or L. */
export function smoothCurve(points: number[][], x: (m: number) => number, y: (v: number) => number) {
  const { from, curves } = smooth(points, x, y),
    at = (q: number[]) => q.map((v) => +v.toFixed(2)).join(",");
  return curves.reduce((out, c) => `${out} C${c.map(at).join(" ")}`, at(from));
}
/** The curve as short straight lines, `steps` for each piece, for the app. */
export function smoothPoints(
  points: number[][],
  x: (m: number) => number,
  y: (v: number) => number,
  steps = 3,
): [number, number][] {
  const { from, curves } = smooth(points, x, y),
    out: [number, number][] = [[from[0], from[1]]];
  curves.forEach(([c1, c2, b], i) => {
    const a = i ? curves[i - 1][2] : from;
    for (let k = 1; k <= steps; k++) {
      const t = k / steps,
        u = 1 - t,
        on = (n: number) => u ** 3 * a[n] + 3 * u * u * t * c1[n] + 3 * u * t * t * c2[n] + t ** 3 * b[n];
      out.push([on(0), on(1)]);
    }
  });
  return out;
}
export const signed = (v: number) => (v > 0 ? `+${v}` : v < 0 ? `−${-v}` : "0");
/** The minutes across the graph. */
export const BB_SPAN = 24 * 60;
// Allow one Garmin sampling interval at each end, and never extrapolate a partial workout.
function activityChange(points: number[][], from: number, to: number) {
  let start: number[] | undefined;
  for (const point of points) {
    if (point[0] <= from) start = point;
    if (point[0] < to) continue;
    if (!start || from - start[0] > 15 || point[0] - to > 15) return "";
    return signed(point[1] - start[1]);
  }
  return "";
}

/** What the Body Battery graph shows over its 24 hours; places across are from 0 to 1. */
export function bbFrame(bb: any) {
  const span = BB_SPAN,
    at = (m: number) => Math.min(span, Math.max(0, m)) / span;
  // Events: Garmin's own (sleep, activities, stress, rest), each with its charge or drain. Older snapshots have
  // only the sleep window and the activity list's rides.
  const list: any[] = (bb.ev || []).filter((e: any[]) => BB_EV[e[0]] && e[2] > 0 && e[1] < span);
  if (!list.some((e) => e[0] === "sleep") && bb.sleep && bb.sleep[1] > 0)
    list.push(["sleep", bb.sleep[0], bb.sleep[1], bb.overnight]);
  // Keep the activity details even when Garmin supplied a separate charge/drain event.
  const activities = new Map<any[], string[]>();
  for (const [from, to, type, title] of bb.acts || []) {
    if (to <= 0 || from >= span || to <= from) continue;
    let event = list.find((e) => e[0] === "activity" && e[1] < to && e[2] > from);
    if (!event) {
      event = ["activity", from, to, null];
      list.push(event);
    }
    const sport = type
      ?.trim()
      .toLowerCase()
      .replaceAll("_", " ")
      .replace(/^./, (c: string) => c.toUpperCase());
    if (!activities.has(event)) activities.set(event, [sport, title?.trim()]);
  }
  list.sort((a, b) => a[1] - b[1]);
  // Labels over each band ("Sleep +65", "−13") in % of the width, pushed apart so close ones don't overlap.
  let lastEnd = -Infinity;
  const events = list.map((event) => {
    const [kind, from, to, change] = event;
    const [sport, title] = activities.get(event) || [];
    const [band, fallback, swatch] = BB_EV[kind],
      x0 = at(from),
      x1 = at(to);
    const name = sport || title || fallback;
    const duration = to - from < 60 ? `${to - from}m` : hm(to - from);
    const time = `${clockAt(bb.start + from * 60e3)}–${clockAt(bb.start + to * 60e3)}`;
    const detail = [title && title.toLowerCase() !== name.toLowerCase() ? title : "", time, duration]
      .filter(Boolean)
      .join(" · ");
    const value = change != null ? signed(change) : kind === "activity" ? activityChange(bb.points, from, to) : "";
    const txt = kind === "sleep" || kind === "nap" ? [name, value].filter(Boolean).join(" ") : value;
    const w = txt.length * 2;
    let l = Math.min(99 - w, Math.max(1, ((x0 + x1) / 2) * 100 - w / 2));
    if (l < lastEnd + 1) l = lastEnd + 1;
    const fits = !!txt && l + w <= 100;
    if (fits) lastEnd = l + w;
    return {
      kind: kind as string,
      band,
      name,
      swatch,
      x0,
      x1,
      label: fits ? { text: txt, left: r1(l) } : null,
      time,
      detail,
      duration,
      change: value,
    };
  });
  // Hour labels every 6 h at whole local hours; one too close to an edge is left out.
  const hours: { x: number; text: string }[] = [];
  const firstH = Math.ceil(((bb.start / 60e3) % 1440) / 360) * 360 - ((bb.start / 60e3) % 1440);
  for (let m = firstH; m <= span; m += 360)
    if (m > 70 && m < span - 70) hours.push({ x: m / span, text: clockAt(bb.start + m * 60e3).slice(0, 2) + ":00" });
  const points = (bb.points as number[][]).map(([m, v]) => ({ x: m / span, v, time: clockAt(bb.start + m * 60e3) }));
  // Split the nearest-reading regions at every band edge. Even a short event between
  // two readings gets its full width, without assigning a made-up level to it.
  const cuts = new Set([0, 1, ...events.flatMap((e) => [e.x0, e.x1])]);
  for (let i = 1; i < points.length; i++) cuts.add((points[i - 1].x + points[i].x) / 2);
  const edges = [...cuts].sort((a, b) => a - b);
  let nearest = 0;
  const hover = edges.slice(1).flatMap((until, i) => {
    const left = edges[i],
      mid = (left + until) / 2;
    while (nearest + 1 < points.length && (points[nearest].x + points[nearest + 1].x) / 2 < mid) nearest++;
    const p = points[nearest],
      active = events.filter((e) => e.x0 <= mid && mid < e.x1);
    const r = active.map((e) => [e.name, e.change || e.duration, e.swatch]);
    if (p && active.every((e) => e.x0 <= p.x && p.x < e.x1)) {
      r.unshift(["Body Battery", String(p.v), "z2"]);
      return [{ x: Math.max(left, Math.min(until, p.x)), until, t: p.time, r }];
    }
    return active.length ? [{ x: mid, until, t: active[0].time, r }] : [];
  });
  return { events, hours, hover };
}
export const BB_LABEL = "Body Battery, last 24 hours";
// The big graph at the top: Body Battery over the last 24 hours, edge to edge on a phone. The drawing stretches to the
// width; its labels (events above, hours below) are HTML, so they keep their size.
function BbGraph({ bb }: { bb: any }) {
  const { events, hours, hover } = bbFrame(bb),
    x = (m: number) => r1((m / BB_SPAN) * W);
  const curve = smoothCurve(bb.points, x, (v) => 100 - v * 0.84);
  const area = `M${x(bb.points[0][0])},100 L${curve} L${x(bb.points[bb.points.length - 1][0])},100 Z`;
  return (
    <>
      <div class="bbgraph" id="bb">
        <p class="note">{BB_LABEL}</p>
        <Hover pts={hover}>
          <svg
            viewBox={`0 0 ${W} 100`}
            preserveAspectRatio="none"
            role="img"
            aria-label="Body Battery over the last 24 hours"
          >
            <defs>
              <linearGradient id="bbg" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" class="bbg0" />
                <stop offset="1" class="bbg1" />
              </linearGradient>
            </defs>
            {events.map((e) => (
              <rect
                x={r1(e.x0 * W)}
                y="0"
                width={Math.max(2, r1(r1(e.x1 * W) - r1(e.x0 * W)))}
                height="100"
                class={e.band}
              />
            ))}
            <path d={area} fill="url(#bbg)" />
            <path d={`M${curve}`} class="bbline" />
          </svg>
          {events.map((e) =>
            e.label ? (
              <b class={`ev-${e.kind}`} style={`left:${e.label.left}%`}>
                {e.label.text}
              </b>
            ) : null,
          )}
        </Hover>
        <div class="bbx" aria-hidden="true">
          {hours.map((h) => (
            <span style={`left:${r1(h.x * 100)}%`}>{h.text}</span>
          ))}
        </div>
      </div>
      <HeroStats items={bbStats(bb).map(([v, k, up]) => [v, k, up ? "gpos" : ""])} />
      {events.length ? (
        <ul class="bbevents" aria-label="Body Battery events">
          {events.map((e) => (
            <li>
              <i class={`ev-${e.kind}`} />
              <div>
                <strong>{e.name}</strong>
                <small>{e.detail}</small>
              </div>
              {e.change && <strong>{e.change}</strong>}
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}
/** The kinds of band the chart shows, for the note's key. */
export function bbKinds(bb: any) {
  const has = new Set((bb.ev || []).map((e: any[]) => (e[0] === "nap" ? "sleep" : e[0])));
  if (bb.sleep) has.add("sleep");
  if ((bb.acts || []).length) has.add("activity");
  return (
    [
      ["sleep", "sleepk", "sleep"],
      ["activity", "actk", "activity"],
      ["stress", "stressk", "stress"],
      ["recovery", "restk", "rest"],
    ] as const
  ).filter((x) => has.has(x[0]));
}
export const BB_NOTE =
  "The Body Battery graph is drawn from Garmin's readings, one every quarter of an hour, smoothed a little. Point at it to see each reading. When Garmin doesn't give an activity change, we compare the last reading at or before the start with the first at or after the finish. Each must be within 15 minutes, so the change can include time outside the activity.";
export const bbKeyEnd = (kinds: number) =>
  kinds > 1 ? ", with what each charged or drained." : ", with what it charged or drained.";
function BbKey({ bb }: { bb: any }) {
  const k = bbKinds(bb);
  if (!k.length) return null;
  return (
    <>
      {"Shaded: "}
      {k.map((x, i) => (
        <>
          {i ? (i === k.length - 1 ? " and " : ", ") : ""}
          <span class={`evk ${x[1]}`}>{x[2]}</span>
        </>
      ))}
      {bbKeyEnd(k.length)}
    </>
  );
}
export const STAGE_NAMES = [
  ["deep", "Deep"],
  ["light", "Light"],
  ["rem", "REM"],
  ["awake", "Awake"],
] as const;
function SleepStages({ n }: { n: any }) {
  const tot = n.deep + n.light + n.rem + n.awake || 1;
  return (
    <>
      <StageBar n={n} />
      <div class="stagekey">
        {STAGE_NAMES.map(([k, l]) => (
          <span>
            <i class={`s-${k}`}></i>
            {l} <b>{hm(n[k])}</b> <em>{Math.round((n[k] / tot) * 100)}%</em>
          </span>
        ))}
      </div>
    </>
  );
}
// The charts inside the rows, drawn like the big graph: the drawing stretches to the row's full width at a set height
// (.chart), with the labels in HTML around it, so text, dots and lines keep their size on a phone and on a desktop.
const Chart = ({
  pts,
  label,
  cls = "",
  x,
  head,
  y,
  children,
}: {
  pts: unknown[];
  label: string;
  cls?: string;
  x: Child;
  head?: Child;
  y?: Child;
  children?: Child;
}) => (
  <div class={`chart${y ? " hasy" : ""}${cls && ` ${cls}`}`}>
    {head ? <p class="chhead">{head}</p> : null}
    <Hover pts={pts}>
      <svg viewBox={`0 0 ${W} 100`} preserveAspectRatio="none" role="img" aria-label={label}>
        {children}
      </svg>
      {y}
    </Hover>
    {x}
  </div>
);
const Ends = ({ from, to }: { from: string; to: string }) => (
  <div class="chx" aria-hidden="true">
    <span>{dShort(from)}</span>
    <span>{dShort(to)}</span>
  </div>
);
// A zero-length line with round ends: a dot that stays round when the drawing stretches.
const Dot = ({ x, y, cls }: { x: number; y: number; cls: string }) => <path d={`M${r1(x)},${r1(y)}h0`} class={cls} />;
const NowDot = ({ x, y }: { x: number; y: number }) => (
  <>
    <Dot x={x} y={y} cls="cdot ring" />
    <Dot x={x} y={y} cls="cdot now" />
  </>
);
// Garmin gives each night's stages; Intervals.icu only how long it was.
const staged = (x: any) => x.deep != null;
const inBed = (x: any) => (staged(x) ? x.deep + x.light + x.rem + x.awake : (x.secs || 0) / 60);
/** Always the last 7 nights up to `to`, one fixed slot each (oldest left); a night with no data is an empty slot.
 *  Places from 0 to 1. The bars are the time in bed by stage, on an hours axis. The sleep scores are a line of their own
 *  above them, on a scale of their own, so a long night with a low score doesn't look like a good one. */
export function sleepWeek(nights: any[], to: string) {
  const n = 7,
    byD = new Map(nights.map((x) => [x.d, x])),
    width = 0.56 / n;
  const slots = Array.from({ length: n }, (_, i) => ({ d: addDays(to, i - n + 1), mid: (i + 0.5) / n }));
  const have = slots.map((s) => byD.get(s.d)).filter(Boolean),
    most = Math.max(480, ...have.map(inBed));
  const scores = slots.flatMap((s, i) => {
    const v = byD.get(s.d)?.score;
    return v == null ? [] : [{ i, d: s.d, x: s.mid, v: v as number }];
  });
  // With scores the bars stay in the lower part. The scores' scale is always 60 to 100 (lower only for a lower score),
  // so the same score stands equally high every week; there's room above it for its number.
  const h = (m: number) => (m / most) * (scores.length ? 0.55 : 0.96),
    low = Math.min(60, ...scores.map((s) => s.v));
  const at = (v: number) => 0.61 + ((v - low) / (100 - low)) * 0.31;
  return {
    width,
    label: `${have.some(staged) ? "Sleep stages in hours" : "Hours of sleep"}, last 7 nights${scores.length ? ", with each night's sleep score as a line above" : ""}`,
    scores: scores.map((s) => ({
      x: s.x,
      y: at(s.v),
      text: String(s.v),
      zone: s.v >= 80 ? 3 : s.v >= SLEEP_LOW ? 4 : 5,
    })),
    // In minutes, as smooth() wants them: a day apart, so no score is evened out with the next.
    curves: linePieces(scores).map((l) => l.map((s) => [(s.i + 0.5) * 1440, at(s.v)])),
    hours: Array.from({ length: Math.floor(most / 120) + 1 }, (_, i) => ({ y: h(i * 120), text: `${i * 2}h` })),
    nights: slots.map(({ d, mid }) => {
      const x = byD.get(d);
      let up = 0;
      return {
        d,
        mid,
        day: dShort(d).slice(0, 2),
        parts: !x
          ? []
          : !staged(x)
            ? [{ of: "light", from: 0, to: h(inBed(x)) }]
            : STAGES.filter((k) => x[k]).map((k) => ({ of: k as string, from: h(up), to: h((up += x[k])) })),
        hover: x
          ? {
              x: mid,
              t: dShort(d),
              r: [
                ["Score", x.score == null ? "–" : String(x.score), "z3"],
                ["Asleep", hm(staged(x) ? x.deep + x.light + x.rem : inBed(x)), "z1"],
                ...(staged(x) ? STAGE_NAMES.map(([k, l]) => [l, hm(x[k]), `s-${k}`]) : []),
              ],
            }
          : null,
      };
    }),
  };
}
export const SCORE_HEAD = "Sleep score";
/** Where a score's place in the week is, from the minutes of its curve. */
export const weekX = (m: number) => m / (7 * 1440);
const scoreNote = `Line = each night's sleep score: green from 80, orange under ${SLEEP_LOW}.`;
function SleepWeek({ nights, to }: { nights: any[]; to: string }) {
  const f = sleepWeek(nights, to),
    y = (h: number) => 100 - h * 100;
  return (
    <Chart
      pts={f.nights.flatMap((x) => x.hover || [])}
      label={f.label}
      cls={f.scores.length ? "scored" : ""}
      head={f.scores.length ? SCORE_HEAD : null}
      y={
        <div class="chlabels">
          {f.hours.map((t) => (
            <span class="chy" style={`top:${r1(y(t.y))}%`}>
              {t.text}
            </span>
          ))}
          {f.scores.map((s) => (
            <b style={`left:${r1(s.x * 100)}%;top:${r1(y(s.y))}%`}>{s.text}</b>
          ))}
        </div>
      }
      x={
        <div class="chx days" aria-hidden="true">
          {f.nights.map((x) => (
            <span>{x.day}</span>
          ))}
        </div>
      }
    >
      {f.hours.map((t) => (
        <line x1="0" x2={W} y1={r1(y(t.y))} y2={r1(y(t.y))} class={t.y ? "gl" : "gl0"} />
      ))}
      {f.nights.map((x) =>
        x.parts.map((p) => (
          <rect
            x={r1((x.mid - f.width / 2) * W)}
            y={r1(y(p.to))}
            width={r1(f.width * W)}
            height={r1(y(p.from) - y(p.to))}
            class={`f-${p.of}`}
          />
        )),
      )}
      {f.curves.map((c) => (
        <path d={`M${smoothCurve(c, (m) => weekX(m) * W, y)}`} class="scoreline" />
      ))}
      {f.scores.map((s) => (
        <Dot x={s.x * W} y={y(s.y)} cls={`cdot sc${s.zone}`} />
      ))}
    </Chart>
  );
}
export interface LineOpts {
  band?: number[] | null;
  bandLabel?: string;
  cls?: string;
  label?: string;
  unit?: string;
  name?: string;
  avgName?: string;
  to?: string;
  days?: number;
}
/** rows: [[date, value, avg?, low?, high?]] (low and high: the usual range that day; without them `band` is drawn flat), placed on a date axis (the `days` days up to `to`, or first to last row), so missing days
 *  show as gaps and the lines break across them. Places are from 0 to 1, up is more. */
export function lineFrame(
  rows: any[],
  { band = null, unit = "", name = "", avgName = "", to = "", days = 28 }: LineOpts,
) {
  const ranged = band ? rows.filter((r) => r[3] != null && r[4] != null) : [];
  const vals = rows
    .flatMap((r) => [r[1], r[2]])
    .concat(ranged.length ? ranged.flatMap((r) => [r[3], r[4]]) : band || [])
    .filter((v) => v != null);
  // Every value the same: a flat line in the middle.
  const flat = Math.min(...vals) === Math.max(...vals) ? 1 : 0;
  const lo = Math.min(...vals) - flat,
    hi = Math.max(...vals) + flat,
    n = rows.length;
  const end = to && to > rows[n - 1][0] ? to : rows[n - 1][0];
  const start = to ? [rows[0][0], addDays(end, 1 - days)].sort()[0] : rows[0][0];
  const span = Math.max(1, dayGap(start, end));
  // A little room on every side, so the outer dots aren't cut off.
  const x = (d: string) => (5 + (n > 1 || to ? dayGap(start, d) / span : 0.5) * (W - 10)) / W,
    y = (v: number) => (6 + ((v - lo) / (hi - lo)) * 88) / 100;
  // The range from half a day before its first night to half a day after its last. A week without a night breaks it.
  const half = (0.5 * (W - 10)) / W / span,
    runs: any[][] = [];
  ranged.forEach((r, i) => {
    if (!i || dayGap(ranged[i - 1][0], r[0]) > 7) runs.push([]);
    runs[runs.length - 1].push(r);
  });
  const bands = !band
    ? []
    : !ranged.length
      ? [
          [
            { x: 0, lo: y(band[0]), hi: y(band[1]) },
            { x: 1, lo: y(band[0]), hi: y(band[1]) },
          ],
        ]
      : runs.map((run) => {
          const at = run.map((r) => ({ x: x(r[0]), lo: y(r[3]), hi: y(r[4]) })),
            a = at[0],
            b = at[at.length - 1];
          return [{ ...a, x: Math.max(0, a.x - half) }, ...at, { ...b, x: Math.min(1, b.x + half) }];
        });
  return {
    start,
    end,
    y,
    bands,
    values: rows.filter((r) => r[1] != null).map((r) => ({ d: r[0] as string, x: x(r[0]), y: y(r[1]) })),
    average: linePieces(rows.filter((r) => r[2] != null).map((r) => ({ d: r[0] as string, x: x(r[0]), y: y(r[2]) }))),
    now: rows[n - 1][1] == null ? null : { x: x(rows[n - 1][0]), y: y(rows[n - 1][1]) },
    hover: rows.map((r) => ({
      x: x(r[0]),
      t: dShort(r[0]),
      r: [
        [name, r[1] == null ? "–" : `${Math.round(r[1])}${unit}`, "z3"],
        ...(avgName && r[2] != null ? [[avgName, `${Math.round(r[2])}${unit}`, "z1"]] : []),
        ...(band && r[3] != null ? [["Baseline", `${r[3]}–${r[4]}${unit}`, "pf-none"]] : []),
      ],
    })),
  };
}
function LineChart({ rows, cls = "", ...o }: { rows: any[] } & LineOpts) {
  const f = lineFrame(rows, o),
    { band, bandLabel, label = "" } = o,
    y = (v: number) => 100 - v * 100;
  const line = (of: { x: number; y: number }[]) => of.map((p) => `${r1(p.x * W)},${r1(y(p.y))}`).join(" ");
  return (
    <Chart
      pts={f.hover}
      label={label}
      head={
        band ? (
          <>
            <i class="okkey"></i>
            {bandLabel}
          </>
        ) : null
      }
      x={<Ends from={f.start} to={f.end} />}
    >
      {f.bands.map((b) => (
        <polygon
          points={`${line(b.map((p) => ({ x: p.x, y: p.hi })))} ${line(b.map((p) => ({ x: p.x, y: p.lo })).reverse())}`}
          class="okband"
        />
      ))}
      {f.average.map((p) => (
        <polyline points={line(p)} class="avgline" />
      ))}
      {cls === "dots"
        ? f.values.filter((v) => v.d !== rows[rows.length - 1][0]).map((v) => <Dot x={v.x * W} y={y(v.y)} cls="cdot" />)
        : linePieces(f.values).map((p) => <polyline points={line(p)} class={cls} />)}
      {f.now ? <NowDot x={f.now.x * W} y={y(f.now.y)} /> : null}
    </Chart>
  );
}
/** One slot per calendar day (first day to `to`), so days without stress data stay empty. Places from 0 to 1. */
export function stressFrame(days: any[], to = "") {
  const end = to && to > days[days.length - 1][0] ? to : days[days.length - 1][0],
    n = dayGap(days[0][0], end) + 1;
  const max = Math.max(40, ...days.flatMap((d) => [d[1], d[2]])),
    y = (v: number) => ((v / max) * 96) / 100;
  // The first bar starts at the left edge and the last one ends at the right edge.
  const width = Math.min(18, (W / n) * 0.6) / W,
    gap = n > 1 ? (1 - width * n) / (n - 1) : 0;
  const left = (d: string) => dayGap(days[0][0], d) * (width + gap),
    mid = (d: string) => left(d) + width / 2;
  return {
    width,
    from: days[0][0] as string,
    end: end as string,
    bars: days.map((d) => ({ x: left(d[0]), y: y(d[1]), zone: d[1] <= 25 ? 2 : d[1] <= 50 ? 4 : 5 })),
    line: linePieces(days.map((d) => ({ d: d[0] as string, x: mid(d[0]), y: y(d[2]) }))),
    hover: days.map((d) => ({
      x: mid(d[0]),
      t: dShort(d[0]),
      r: [
        ["Day average", String(d[1]), "z2"],
        ["3-day average", String(Math.round(d[2])), "z1"],
      ],
    })),
  };
}
export const STRESS_LABEL = "Average stress per day";
function StressChart({ days, to = "" }: { days: any[]; to?: string }) {
  const f = stressFrame(days, to),
    y = (v: number) => 100 - v * 100;
  return (
    <Chart pts={f.hover} label={STRESS_LABEL} x={<Ends from={f.from} to={f.end} />}>
      {f.bars.map((b) => (
        <rect
          x={r1(b.x * W)}
          y={r1(y(b.y))}
          width={r1(f.width * W)}
          height={r1(b.y * 100)}
          fill={`var(--z${b.zone})`}
          opacity=".45"
        />
      ))}
      {f.line.map((l) => (
        <polyline points={l.map((p) => `${r1(p.x * W)},${r1(y(p.y))}`).join(" ")} class="rollline" />
      ))}
    </Chart>
  );
}
export const SRC =
  "Watts Next estimates readiness from your recovery data, recent training and check-in. Garmin doesn’t share its own Training Readiness through this connection.";

// One metric (Progress uses the same rows): its name and what it means today, a dot when there's a verdict (as on Today), the value and a tiny graph. Opens its full chart;
// with nothing to open (no data) it's a plain row.
export function Metric({
  id,
  name,
  sub,
  v,
  u = "",
  tone,
  spark,
  children,
}: {
  id: string;
  name: string;
  sub: Child;
  v: string;
  u?: string;
  tone?: string;
  spark?: Child;
  children?: Child;
}) {
  const row = (
    <>
      <span>
        <b>{name}</b>
        {sub ? <small>{sub}</small> : null}
      </span>
      <strong class={tone}>
        {tone != null ? <i></i> : null}
        {v}
        {u ? <small> {u}</small> : null}
      </strong>
      <div class="mg">{spark}</div>
    </>
  );
  return children ? (
    <details class="mrow" id={id}>
      <summary>{row}</summary>
      <div class="mrow-in">{children}</div>
    </details>
  ) : (
    <div class="mrow" id={id}>
      {row}
    </div>
  );
}

// ---------- the rows ----------
/** What a row opens to: charts and what they show. */
type Part =
  | { stages: any }
  | { title: string }
  | { week: any[] }
  | { line: any[]; opts: LineOpts }
  | { stress: any[] }
  | { debt: DebtTrend; baseline: number }
  | { note: string };
/** One metric, for the page (Rows below) and the app (numbersdata.ts). Without parts there's nothing to open. */
export interface ReadyRow extends Pick<Stat, "id" | "v" | "u" | "t" | "g" | "line" | "cls"> {
  name: string;
  sub: string;
  parts: Part[];
  stages?: any;
}

const lastOn = (d: string) => `Last on ${dShort(d)}`;
/** Value, unit and dot as in Today's grid; an old night's number isn't today's, so the row says when it was. */
const rowsFrom = (stats: Stat[]) => {
  const cell = Object.fromEntries(stats.map((x) => [x.id, x]));
  return (id: string, name: string, sub: string, parts: Part[] = []): ReadyRow => {
    const c = cell[id];
    return {
      id,
      name,
      sub,
      parts,
      v: c?.v ?? "–",
      u: !c || c.v === "–" ? "" : c.u,
      t: c?.t ?? "",
      g: c?.g,
      line: c?.line,
      cls: c?.cls,
    };
  };
};
const formTone = (form: any) => (form.now < -20 ? "bad" : "good");
const formRow = (form: any, date: string): ReadyRow[] =>
  form
    ? [
        {
          id: "form",
          name: "Form",
          sub: `Fitness ${form.ctl}, fatigue ${form.atl}`,
          v: signed(form.now),
          u: "",
          t: formTone(form),
          ...trend(byDay(form.days, date), "lds"),
          parts: [
            { line: form.days, opts: { cls: "loadline", to: date, label: "Form, last 4 weeks", name: "Form" } },
            {
              note: "Fitness minus fatigue, from your training load. The further below zero, the more it lowers readiness; above +5 you're fresh.",
            },
          ],
        },
      ]
    : [];
const band = (h: any): LineOpts => ({
  band: h.lo && h.hi ? [h.lo, h.hi] : null,
  bandLabel: `Your baseline ${h.lo}–${h.hi} ms`,
});

/** Sleep debt on each morning, hours up from zero, so a falling line is good news. Places from 0 to 1. */
export function debtFrame({ days, status }: DebtTrend, baseline: number) {
  const from = days[0].d,
    to = days[days.length - 1].d,
    span = dayGap(from, to) * 1440;
  const most = Math.max(120, ...days.map((x) => x.debt)),
    step = most > 480 ? 4 : most > 240 ? 2 : 1,
    top = Math.ceil(most / 60 / step) * step;
  // In minutes, as smooth() wants them. A little room at both ends and above, so today's dot isn't cut off.
  const at = (d: string) => dayGap(from, d) * 1440,
    x = (m: number) => 0.017 + (m / span) * 0.966,
    y = (m: number) => (m / 60 / top) * 0.95;
  const last = days[days.length - 1];
  return {
    from,
    to,
    x,
    y,
    label: `Sleep debt, last 3 weeks${status ? `: ${status.toLowerCase()}` : ""}`,
    hours: Array.from({ length: top / step + 1 }, (_, i) => ({ y: y(i * step * 60), text: `${i * step}h` })),
    curves: linePieces(days).map((l) => l.map((p) => [at(p.d), p.debt])),
    now: { x: x(at(last.d)), y: y(last.debt) },
    hover: days.map((p) => ({
      x: x(at(p.d)),
      t: dShort(p.d),
      r: [
        ["Sleep debt", hmShort(p.debt), "z2"],
        ...(p.slept == null
          ? []
          : [
              ["Slept", hm(p.slept), "pf-none"],
              [
                "Against your need",
                `${p.slept < baseline ? "−" : "+"}${hmShort(Math.abs(p.slept - baseline))}`,
                "pf-none",
              ],
            ]),
      ],
    })),
  };
}
function DebtChart({ debt, baseline }: { debt: DebtTrend; baseline: number }) {
  const f = debtFrame(debt, baseline),
    x = (m: number) => f.x(m) * W,
    y = (v: number) => 100 - v * 100,
    zero = r1(y(f.hours[0].y));
  const lines = f.curves.map((c) => ({
    path: smoothCurve(c, x, (m) => y(f.y(m))),
    a: r1(x(c[0][0])),
    b: r1(x(c[c.length - 1][0])),
  }));
  return (
    <Chart
      pts={f.hover}
      label={f.label}
      y={
        <div class="chlabels">
          {f.hours.map((t) => (
            <span class="chy" style={`top:${r1(y(t.y))}%`}>
              {t.text}
            </span>
          ))}
        </div>
      }
      x={<Ends from={f.from} to={f.to} />}
    >
      {f.hours.map((t, i) => (
        <line x1="0" x2={W} y1={r1(y(t.y))} y2={r1(y(t.y))} class={i ? "gl" : "gl0"} />
      ))}
      {lines.map((l) => (
        <path d={`M${l.a},${zero} L${l.path} L${l.b},${zero}Z`} class="debtfill" />
      ))}
      {lines.map((l) => (
        <path d={`M${l.path}`} class="debtline" />
      ))}
      <NowDot x={f.now.x * W} y={y(f.now.y)} />
    </Chart>
  );
}

const DEBT_NOTE =
  "Each night counts a little less every day: an hour missing adds 60m the next morning, about 30m a week later and nothing after two weeks. Extra sleep pays debt back and fades the same way.";
function debtRow(snap: any, ignored: boolean, manual?: number | null, training = 0): ReadyRow[] {
  const { trend: way, baseline, debt, catchUp, hrvExtra, tonight } = sleepAdvice(snap, manual, ignored, training);
  if (!debt) return [];
  const extras = [
    catchUp && `${catchUp}m for sleep debt`,
    training && `${training}m for training`,
    hrvExtra && `${hrvExtra}m for low HRV`,
  ].filter(Boolean);
  return [
    {
      id: "sleep-debt",
      name: "Sleep debt",
      v: hmShort(debt.minutes),
      u: "",
      t: way?.tone ?? "",
      sub: way?.status || `${debt.count} of ${DEBT_NIGHTS} nights`,
      ...(way
        ? trend(
            byDay(
              way.days.map((x) => [x.d, x.debt]),
              snap.date,
            ),
            "debts",
          )
        : {}),
      parts: [
        ...(way ? [...(way.why ? [{ note: way.why }] : []), { debt: way, baseline }] : []),
        { note: DEBT_NOTE },
        { title: `Tonight · ${hm(tonight)}` },
        {
          note: `${[`${hm(baseline)} you need`, ...extras].join(" + ")}.${debt.count < DEBT_NIGHTS ? ` ${debt.count} of the last ${DEBT_NIGHTS} nights recorded.` : ""}`,
        },
      ],
    },
  ];
}

/** The rows from Garmin's snapshot. */
export function snapRows(snap: any, ignored = false, manual?: number | null, training = 0): ReadyRow[] {
  const { sleep, hrv, rhr, stress, form, date: to } = snap,
    row = rowsFrom(miniStats(snap));
  const night =
    sleep &&
    row(
      "sleep",
      "Sleep",
      sleep.lastNight ? `${hm(sleep.secs / 60)}${sleep.need ? `, you need ${hm(sleep.need)}` : ""}` : lastOn(sleep.d),
      [
        ...(staged(sleep) ? [{ stages: sleep }] : []),
        ...(sleep.nights.length ? [{ title: "Last 7 nights" }, { week: sleep.nights }] : []),
        {
          note: `${sleep.nights.some((n: any) => n.score != null) ? `${scoreNote} ` : ""}Bars = hours in bed by stage. Garmin shares each night's stage totals.`,
        },
      ],
    );
  return [
    // Last night's stages stand in the place of the tiny graph.
    night
      ? { ...night, g: undefined, line: undefined, ...(sleep.lastNight && staged(sleep) ? { stages: sleep } : {}) }
      : row("sleep", "Sleep", "No data yet"),
    ...debtRow(snap, ignored, manual, training),
    hrv
      ? row("hrv", "HRV", hrv.d >= addDays(to, -1) ? hrvSub(hrv) : lastOn(hrv.d), [
          {
            line: hrv.nights,
            opts: {
              ...band(hrv),
              cls: "dots",
              to,
              label: "Overnight HRV, last 4 weeks",
              unit: " ms",
              name: "Last night",
              avgName: "7-day avg",
            },
          },
          {
            note: "Dots = each night's average, dashed = 7-day average, green band = your baseline, worked out each day from the 60 days before. Garmin doesn't share its own, so it can differ by a few ms. A night below the band lowers today's readiness, even when the 7-day average is fine.",
          },
        ])
      : row("hrv", "HRV", "No data yet"),
    rhr
      ? row("rhr", "Resting HR", rhr.d === to ? rhrWord(rhr) : lastOn(rhr.d), [
          {
            line: rhr.days,
            opts: {
              cls: "dots",
              to,
              label: "Resting heart rate, last 4 weeks",
              unit: " bpm",
              name: "Resting HR",
              avgName: "7-day avg",
            },
          },
          {
            note: "Dots = each day's resting HR from Garmin, dashed = 7-day average. 4 bpm or more above your norm lowers Watts Next readiness.",
          },
        ])
      : row("rhr", "Resting HR", "No data yet"),
    stress
      ? row("stress", "Stress", `${stressWord(stress.roll)}, 3-day average`, [
          { stress: stress.days },
          {
            note: "Bars = average stress each day, line = 3-day rolling average. It only lowers readiness when it stays high.",
          },
        ])
      : row("stress", "Stress", "No data yet"),
    ...formRow(form, to),
  ];
}

function Rows({ rows, to }: { rows: ReadyRow[]; to: string }) {
  const part = (p: Part) =>
    "stages" in p ? (
      <SleepStages n={p.stages} />
    ) : "title" in p ? (
      <h4>{p.title}</h4>
    ) : "week" in p ? (
      <SleepWeek nights={p.week} to={to} />
    ) : "line" in p ? (
      <LineChart rows={p.line} {...p.opts} />
    ) : "debt" in p ? (
      <DebtChart {...p} />
    ) : "stress" in p ? (
      <StressChart days={p.stress} to={to} />
    ) : (
      <p class="note sm">{p.note}</p>
    );
  return (
    <div class="mrows">
      {rows.map((r) => (
        <Metric
          id={r.id}
          name={r.name}
          sub={r.sub}
          v={r.v}
          u={r.u}
          tone={r.t}
          spark={r.stages ? <StageBar n={r.stages} cls="mini" /> : r.g}
        >
          {r.parts.length ? <>{r.parts.map(part)}</> : null}
        </Metric>
      ))}
    </div>
  );
}

// ---------- without Garmin: what Intervals.icu has ----------
// The verdicts follow readiness() (adapt.ts): what lowers the score there gets the orange dot here.
// (Numbers saved before 2026-12-29 have only `now`.)
const icuHrv = (h: any) => ({ ...h, last: h.last ?? h.now });
const SHORT_NIGHT = 6.5 * 3600;
const shortNight = (s: any) => (s.score != null && s.score < SLEEP_LOW) || (s.secs != null && s.secs < SHORT_NIGHT);
type Stat = {
  id: string;
  kl: string;
  v: string;
  u: string;
  t: string;
  g?: Child;
  cls?: string;
  line?: [number, number][][];
  stages?: number[];
};
// A stat's two weeks: drawn for the page, and as numbers for the app (todaydata.ts).
const trend = (vals: (number | null)[], cls: string) => ({
  g: <Spark vals={vals} cls={cls} />,
  cls,
  line: sparkLines(vals),
});
/** The compact stats on Today without Garmin's. None when Intervals.icu has no recovery data at all. */
export function icuStats(icu: any): Stat[] {
  if (!icu || !(icu.sleep || icu.hrv || icu.rhr)) return [];
  const { sleep: s, hrv, rhr, date } = icu;
  const none = (id: string, kl: string): Stat => ({ id, kl, v: "–", u: "no data", t: "" });
  const scored = s?.score != null;
  return [
    s?.lastNight
      ? {
          id: "sleep",
          kl: scored ? "Sleep score" : "Sleep",
          v: scored ? String(s.score) : hm(s.secs / 60),
          u: "",
          t: shortNight(s) ? "bad" : "good",
          ...trend(
            byDay(
              s.nights.map((n: any) => [n.d, scored ? n.score : n.secs]),
              date,
            ),
            "bbs",
          ),
        }
      : none("sleep", "Sleep"),
    hrv?.d === date
      ? {
          id: "hrv",
          kl: "HRV",
          v: String(icuHrv(hrv).last),
          u: "ms",
          t: hrvVerdict(icuHrv(hrv))?.tone || "",
          ...trend(byDay(hrv.days, date), "hrvs"),
        }
      : none("hrv", "HRV"),
    rhr?.d === date
      ? {
          id: "rhr",
          kl: "Resting HR",
          v: String(rhr.now),
          u: "bpm",
          t: rhr.norm == null ? "" : rhr.now - rhr.norm >= 4 ? "bad" : "good",
          ...trend(byDay(rhr.days, date), "rhrs"),
        }
      : none("rhr", "Resting HR"),
  ];
}
/** The rows from Intervals.icu's numbers. */
export function icuRows(icu: any, ignored = false, manual?: number | null, training = 0): ReadyRow[] {
  const { sleep, hrv, rhr, form, date: to } = icu,
    row = rowsFrom(icuStats(icu));
  const missing = (id: string, name: string) => (bodyIn(icu) ? [row(id, name, "No data yet")] : []); // no watch at all: no row of dashes for each
  const week = sleep?.nights.filter((n: any) => n.secs && n.d > addDays(to, -7)) || [];
  return [
    ...(sleep
      ? [
          row(
            "sleep",
            "Sleep",
            !sleep.lastNight ? lastOn(sleep.d) : sleep.score != null && sleep.secs ? hm(sleep.secs / 60) : "Last night",
            week.length
              ? [
                  { title: "Last 7 nights" },
                  { week },
                  {
                    note: `${week.some((n: any) => n.score != null) ? `${scoreNote} ` : ""}Bars = hours of sleep. Less than your sleep baseline lowers readiness.`,
                  },
                ]
              : [],
          ),
        ]
      : missing("sleep", "Sleep")),
    ...debtRow(icu, ignored, manual, training),
    ...(hrv
      ? [
          row("hrv", "HRV", hrv.d === to ? hrvSub(icuHrv(hrv)) : lastOn(hrv.d), [
            {
              line: hrv.days,
              opts: {
                ...band(hrv),
                cls: "dots",
                to,
                label: "HRV, last 4 weeks",
                unit: " ms",
                name: "HRV",
                avgName: "7-day avg",
              },
            },
            {
              note: `Dots = each day, dashed = 7-day average${hrv.lo ? ", green band = your baseline, worked out each day from the 60 days before. A night below the band lowers readiness, even when the 7-day average is fine" : ""}.`,
            },
          ]),
        ]
      : missing("hrv", "HRV")),
    ...(rhr
      ? [
          row("rhr", "Resting HR", rhr.d === to ? rhrWord(rhr) : lastOn(rhr.d), [
            {
              line: rhr.days,
              opts: {
                cls: "dots",
                to,
                label: "Resting heart rate, last 4 weeks",
                unit: " bpm",
                name: "Resting HR",
                avgName: "7-day avg",
              },
            },
            { note: "Dots = each day, dashed = 7-day average. 4 bpm or more above your norm lowers readiness." },
          ]),
        ]
      : missing("rhr", "Resting HR")),
    ...formRow(form, to),
  ];
}

// One line under the title: the night.
function readyLead(snap: any, r: any) {
  const night: string[] = [];
  if (snap && !r?.night?.ignored) {
    const sc = snap.sleep?.lastNight ? snap.sleep.score : null;
    if (sc != null) night.push(sc >= 80 ? "slept well" : sc >= SLEEP_LOW ? "slept okay" : "slept badly");
    const st = snap.hrv && snap.hrv.d >= addDays(snap.date, -1) ? hrvVerdict(snap.hrv)?.text : "";
    if (st) night.push(st === "balanced" ? "HRV in balance" : `HRV ${st}`);
  }
  return night.length ? cap(night[0].slice(0, 1)) + night.join(", ").slice(1) + "." : "";
}
const icuLead = (icu: any) => {
  const { sleep: s, hrv, date } = icu,
    out: string[] = [];
  if (s?.lastNight)
    out.push(
      s.score != null
        ? s.score >= 80
          ? "slept well"
          : s.score >= SLEEP_LOW
            ? "slept okay"
            : "slept badly"
        : `slept ${hm(s.secs / 60)}`,
    );
  const v = hrv?.d === date && hrvVerdict(icuHrv(hrv));
  if (v) out.push(`HRV ${v.text}`);
  return out.length ? out[0].charAt(0).toUpperCase() + out.join(", ").slice(1) + "." : "";
};
// Reasons a row below already shows; the ones that lowered the score are always named.
const IN_ROWS = /sleep|HRV|resting HR|Body Battery|stress/;

/** The top of the page, and what the rest needs of it. asks: the check-in comes first, so there's no score yet. */
export function readyTop({ athlete }: any, plan: any, snap: any, today: string, icu: any) {
  // Without a plan the score is the one Today's suggestion goes by, kept with Intervals.icu's numbers.
  const r = plan ? (plan.readiness?.date === today ? plan.readiness : null) : icu?.ready || null,
    shown = snap || icu;
  const when = shown?.at
    ? new Date(shown.at).toLocaleTimeString("en-GB", {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: athlete?.timezone || "UTC",
      })
    : null;
  const day = new Date(today + "T12:00:00Z").toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
  const asks = asksFirst(r);
  return {
    r,
    asks,
    bb: snap?.bb,
    line: `${day}${when ? ` · ${when}` : ""}${r?.model === "v2" && !asks ? " · " + readinessLevel(r.score) : ""}`,
    title: asks ? "How are you today?" : r ? BAND_WORD[r.band] : "Readiness",
    lead: asks
      ? "Say how you slept and feel, and your readiness follows."
      : snap || !icu || r?.night?.ignored
        ? readyLead(snap, r)
        : icuLead(icu),
    reasons: (r?.reasons || []).filter((x: any) => x.delta < 0 || !shown || !IN_ROWS.test(x.text)),
  };
}
/** Body Battery's figures under its graph: [value, name, better than nothing]. */
export const bbStats = (bb: any): [string, string, boolean][] => [
  [String(bb.now), "Now", false],
  ...(bb.high != null ? [[String(bb.high), "High", false] as [string, string, boolean]] : []),
  [String(bb.low), "Low", false],
  ...(bb.overnight != null ? [[signed(bb.overnight), "Overnight", bb.overnight > 0] as [string, string, boolean]] : []),
];
export const BB_LATE =
  "Your watch hasn't sent all of last night's Body Battery yet, so it doesn't count in readiness for now.";
export const icuAbout = (icu: any, key: boolean) =>
  (icu?.apple
    ? `${appleWords(icu.apple)} Your form${icu.apple.length < 3 ? " and the rest" : ""} comes from Intervals.icu. Your resting HR norm is the average of the 4 weeks before.`
    : bodyIn(icu)
      ? "They come from Intervals.icu: whatever your watch, ring or app sends there. Your resting HR norm is the average of the 4 weeks before."
      : "The score starts from your check-in. Your form, from Intervals.icu, and hard or strength days before it count too.") +
  (key ? " Garmin itself has nothing for today yet." : "");
/** Offered to riders whose numbers come from Intervals.icu alone. */
export const USE_GARMIN = {
  title: "Use a Garmin?",
  sub: "Connect it to add Body Battery, sleep stages and stress.",
  button: "Connect",
};
export const offersGarmin = (env: Env, owner: any, athlete: any) =>
  !usesGarmin(owner) && garminOffered(env, owner) && !noNights(athlete);
export const waitWords = (key: boolean) => ({
  text: `Getting today's data from ${key ? "Garmin" : "Intervals.icu"}…`,
  none: `${key ? "Garmin and Intervals.icu have" : "Intervals.icu has"} no data for today yet, or didn't answer. Try again in a minute.`,
});

// The Readiness page.
export function readinessPage(
  { base, athlete, env, owner }: { base: string; athlete: any; env: Env; owner?: any },
  plan: any,
  snap: any,
  today: string,
  { icu = null, loading = false }: any = {},
) {
  const key = usesGarmin(owner),
    { r, line, title, asks, lead, reasons, bb } = readyTop({ athlete }, plan, snap, today, icu);
  return wattsPage(
    base,
    "Readiness",
    <div class="tday">
      <Hero eyebrow={line} title={title} side={r && !asks ? <ReadyRing score={r.score} /> : null}>
        {snap ? <GarminBy text={GARMIN_PART} /> : null}
        {lead ? <p class="lead">{lead}</p> : null}
      </Hero>
      {reasons.length ? (
        <ul class="why">
          {reasons.map((x: any) => (
            <li class={x.delta < 0 ? "neg" : "pos"}>{x.text}</li>
          ))}
        </ul>
      ) : null}
      {r && plan ? <NightRow r={r} base={base} back="readiness" /> : null}
      {bb ? (
        <>
          <BbGraph bb={bb} />
          {bb.high == null ? <p class="note">{BB_LATE}</p> : null}
        </>
      ) : null}
      {snap ? (
        <>
          <h2>What it's made of</h2>
          <Rows
            rows={snapRows(
              snap,
              r?.night?.ignored,
              athlete?.sleepTarget,
              r?.shadow?.signals?.training ?? icu?.sleepTraining,
            )}
            to={snap.date}
          />
          <Fold name="About these numbers" hint="Estimates">
            {bb ? (
              <p class="note sm">
                {BB_NOTE} <BbKey bb={bb} />
              </p>
            ) : null}
            <p class="note sm">{SRC}</p>
          </Fold>
        </>
      ) : icu ? (
        <>
          <h2>What it's made of</h2>
          <Rows
            rows={icuRows(
              icu,
              r?.night?.ignored,
              athlete?.sleepTarget,
              r?.shadow?.signals?.training ?? icu?.sleepTraining,
            )}
            to={icu.date}
          />
          {bodyIn(icu) ? null : <NoBody base={base} athlete={athlete} r={r} hasKey={key} />}
          <Fold name="About these numbers" hint="Intervals.icu">
            <p class="note sm">{icuAbout(icu, key)}</p>
          </Fold>
          {offersGarmin(env, owner, athlete) ? (
            <ActRow {...USE_GARMIN} href={`${base}/setup#garmin`} label="Connect Garmin" />
          ) : null}
        </>
      ) : loading ? (
        <div id="snap-wait" role="status" data-none={waitWords(key).none}>
          <p class="note">{waitWords(key).text}</p>
          <GarminSkeleton />
        </div>
      ) : (
        <NoBody base={base} athlete={athlete} r={r} hasKey={key} />
      )}
      <script dangerouslySetInnerHTML={{ __html: OPEN_JS }} />
    </div>,
    { active: "/readiness" },
  );
}

// ---------- compact stats on Today ----------
// Last night's sleep stages as a small ring (deep, light, REM, awake, like the stage bar), notched between stages.
const STAGE_COL: Record<string, string> = { deep: "#2f4fb5", light: "#6d9cf0", rem: "#b07be6", awake: "#e88aa8" };
function StageRing({ n }: { n: any }) {
  const tot = STAGES.reduce((a, k) => a + (n[k] || 0), 0);
  if (!tot) return null;
  let at = 0;
  const stops: string[] = [];
  for (const k of STAGES) {
    if (!n[k]) continue;
    const from = r1((at / tot) * 100),
      to = r1(((at += n[k]) / tot) * 100);
    stops.push(`var(--card) ${from}% ${from + 1.5}%`, `${STAGE_COL[k]} 0 ${to}%`);
  }
  return <span class="sring" style={`background:conic-gradient(${stops.join(",")})`} aria-hidden="true"></span>;
}
export function miniStats(snap: any) {
  const s: Stat[] = [];
  if (!snap) return s;
  // A stat with no data, or only an old night's, keeps its cell with a dash, so the grid never has a hole.
  const none = (id: string, kl: string) => s.push({ id, kl, v: "–", u: "no data", t: "" });
  // In the rider's order: sleep score, HRV, resting HR, stress, then how long they slept and form (Intervals.icu).
  if (snap.sleep?.score != null && snap.sleep.lastNight) {
    const v = snap.sleep.score;
    s.push({
      id: "sleep",
      kl: "Sleep score",
      v: String(v),
      u: "",
      t: v >= 80 ? "good" : v < SLEEP_LOW ? "bad" : "",
      g: <StageRing n={snap.sleep} />,
      stages: STAGES.map((k) => snap.sleep[k] || 0),
    });
  } else none("sleep", "Sleep score");
  if (snap.hrv && snap.hrv.d >= addDays(snap.date, -1)) {
    s.push({
      id: "hrv",
      kl: "HRV",
      v: String(snap.hrv.last),
      u: "ms",
      t: hrvVerdict(snap.hrv)?.tone || "",
      ...trend(byDay(snap.hrv.nights, snap.date), "hrvs"),
    });
  } else none("hrv", "HRV");
  if (snap.rhr && snap.rhr.d === snap.date) {
    const d = snap.rhr.norm == null ? 0 : snap.rhr.now - snap.rhr.norm;
    s.push({
      id: "rhr",
      kl: "Resting HR",
      v: String(snap.rhr.now),
      u: "bpm",
      t: d >= 4 ? "bad" : snap.rhr.norm != null ? "good" : "",
      ...trend(byDay(snap.rhr.days, snap.date), "rhrs"),
    });
  } else none("rhr", "Resting HR");
  if (snap.stress) {
    const v = snap.stress.roll;
    s.push({
      id: "stress",
      kl: "Stress",
      v: String(Math.round(v)),
      u: "",
      t: v > STRESS_HIGH ? "bad" : stressWord(v) === "Low" ? "good" : "",
      ...trend(byDay(snap.stress.days, snap.date, 14, 2), "sts"),
    });
  } else none("stress", "Stress");
  // Nothing at all: no grid.
  if (s.every((x) => x.v === "–")) return [];
  if (snap.sleep?.lastNight && snap.sleep.secs)
    s.push({
      id: "slept",
      kl: "Slept",
      v: hm(snap.sleep.secs / 60),
      u: "",
      t: snap.sleep.secs < SHORT_NIGHT ? "bad" : "good",
      ...trend(
        byDay(
          snap.sleep.nights.map((n: any) => [n.d, n.secs]),
          snap.date,
        ),
        "bbs",
      ),
    });
  else none("slept", "Slept");
  if (snap.form)
    s.push({
      id: "form",
      kl: "Form",
      v: signed(snap.form.now),
      u: "",
      t: formTone(snap.form),
      ...trend(byDay(snap.form.days, snap.date), "lds"),
    });
  else none("form", "Form");
  return s;
}
// The compact stats on Today (under the readiness ring): a 3 x 2 grid (6 across on wide screens), each cell a
// label, a dot (green good, orange worth a look, grey no verdict), the value and a tiny 2-week graph beside it.
// Each opens its part of the Readiness page.
export function ReadyMini({ stats: s, base }: { stats: Stat[]; base: string }) {
  return (
    <div class={`rmini${s.length === 3 ? " three" : ""}`}>
      {s.map((x) => (
        <a href={`${base}/readiness#${x.id === "slept" ? "sleep" : x.id}`} class={x.t}>
          <span>{x.kl}</span>
          <div>
            <b>
              <i></i>
              {x.v}
              {x.u ? <small> {x.u}</small> : null}
            </b>
            {x.g}
          </div>
        </a>
      ))}
    </div>
  );
}
