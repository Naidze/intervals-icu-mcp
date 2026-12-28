// Readiness from Garmin: the compact stats on Today (ReadyMini) and the Readiness page (/readiness):
// Body Battery as the big graph, then a row per metric that opens its chart. Drawn from the day's Garmin snapshot
// (garminready.js), or without one from what Intervals.icu has (icuready.js): sleep, HRV, resting HR and form.

import { usesGarmin } from "./account.js";
import { GARMIN_OFF } from "./garminoff.js";
import { addDays } from "../util.js";
import { Hover } from "./graph.js";
import { ActRow, OPEN_JS, wattsPage } from "./layout.js";
import { SLEEP_LOW } from "./adapt.js";
import { FOCUS_TARGET, STRESS_HIGH, hrvVerdict } from "./garminready.js";
import { thresholdOffer } from "./garminthr.js";
import { NightRow, OfferCard, ReadyRing } from "./cards.js";
import { GARMIN_PART, GarminBy } from "./garmincredit.js";
import { Fold, Hero, HeroStats } from "./pageparts.js";
import { Raw, type Child } from "./jsx.js";
import { garminSkeleton } from "./skeleton.js";
import { NoBody, asksFirst, bodyIn, noNights } from "./wear.js";

const r1 = (n: number) => Math.round(n * 10) / 10;
const hm = (m: number) => `${Math.floor(m / 60)}h ${String(Math.round(m % 60)).padStart(2, "0")}m`;
const dShort = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const clockAt = (ms: number) => new Date(ms).toISOString().slice(11, 16);
const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : "");

export const BAND_WORD: Record<string, string> = { go: "Ready to train", ease: "Take it easier", rest: "Rest today" };
export const loadWord = (l: any) => (!l ? "" : l.acute > l.hi ? "High" : l.acute < l.lo ? "Low" : "Optimal");
export const stressWord = (v: number | null | undefined) => (v == null ? "" : v <= 25 ? "Low" : v <= 50 ? "Medium" : "High");
const hrvWord = (h: any) => cap(hrvVerdict(h)?.text || "");
// Days from a to b (YYYY-MM-DD).
const dayGap = (a: string, b: string) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 864e5);
// One value per day for the n days up to `to`, null where there's no row: [[date, value, ...]] by date, so missing
// days stay empty in the small graphs instead of the nights either side sitting next to each other.
const byDay = (rows: any[], to: string, n = 14, k = 1) => {
  const m = new Map(rows.map((r) => [r[0], r[k]]));
  return Array.from({ length: n }, (_, i) => m.get(addDays(to, i - n + 1)) ?? null);
};
/** A small graph's lines: [x, y] from 0 to 1, up is more. Index i stands for day i, so a run of 2+ empty days breaks the
 *  line (one missing night is bridged). Fewer than two values: no lines. */
export function sparkLines(vals: (number | null)[]) {
  const v = vals.filter((x) => x != null), lo = Math.min(...v), hi = Math.max(...v), out: [number, number][][] = [];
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
// Polyline point strings for [x, y, date] points, split where more than one day is missing in between.
const segs = (pts: [number, number, string][]) => {
  const out: string[][] = [];
  pts.forEach((p, i) => {
    if (!i || dayGap(pts[i - 1][2], p[2]) > 2) out.push([]);
    out[out.length - 1].push(`${r1(p[0])},${r1(p[1])}`);
  });
  return out.map((s) => s.join(" "));
};
const STAGES = ["deep", "light", "rem", "awake"] as const;

// ---------- small graphs for the tiles ----------
export function Spark({ vals, cls = "" }: { vals: (number | null)[]; cls?: string }) {
  const lines = sparkLines(vals), w = 120, h = 34;
  if (!lines.length) return null;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} class="spark" preserveAspectRatio="none" aria-hidden="true">
      {lines.map((l) => <polyline points={l.map(([x, y]) => `${r1(x * w)},${r1(3 + (1 - y) * (h - 6))}`).join(" ")} class={`sparkline ${cls}`} />)}
    </svg>
  );
}
const StageBar = ({ n, cls = "" }: { n: any; cls?: string }) => (
  <div class={`stagebar ${cls}`}>{STAGES.map((k) => (n[k] ? <i class={`s-${k}`} style={`flex:${n[k]}`}></i> : null))}</div>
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
const signed = (v: number) => (v > 0 ? `+${v}` : v < 0 ? `−${-v}` : "0");
// The big graph at the top: Body Battery over the last 24 hours, edge to edge on a phone. The drawing stretches to the
// width; its labels (events above, hours below) are HTML, so they keep their size.
function BbGraph({ bb }: { bb: any }) {
  const span = 24 * 60, x = (m: number) => r1((m / span) * W), y = (v: number) => r1(100 - v * 0.84);
  const clip = (e: number[]) => [Math.max(0, e[0]), Math.min(span, e[1])];
  const pts = bb.points.map((p: number[]) => `${x(p[0])},${y(p[1])}`);
  const area = `M${x(bb.points[0][0])},100 L${pts.join(" L")} L${x(bb.points[bb.points.length - 1][0])},100 Z`;
  // Events: Garmin's own (sleep, activities, stress, rest), each with its charge or drain. Older snapshots have
  // only the sleep window and the activity list's rides.
  const ev: any[] = (bb.ev || []).filter((e: any[]) => BB_EV[e[0]] && e[2] > 0 && e[1] < span);
  if (!ev.some((e) => e[0] === "sleep") && bb.sleep && bb.sleep[1] > 0) ev.push(["sleep", bb.sleep[0], bb.sleep[1], bb.overnight]);
  for (const a of bb.acts || []) if (a[1] > 0 && a[0] < span && !ev.some((e) => e[0] === "activity" && e[1] < a[1] && e[2] > a[0])) ev.push(["activity", a[0], a[1], null]);
  ev.sort((a, b) => a[1] - b[1]);
  // Labels over each band ("Sleep +65", "−13") in % of the width, pushed apart so close ones don't overlap.
  let lastEnd = -Infinity;
  const labels = ev.map((e) => {
    const [s0, s1] = clip([e[1], e[2]]);
    const txt = e[0] === "sleep" || e[0] === "nap" ? `${BB_EV[e[0]][1]}${e[3] != null ? " " + signed(e[3]) : ""}` : e[3] ? signed(e[3]) : "";
    const w = txt.length * 2;
    let l = Math.min(99 - w, Math.max(1, ((s0 + s1) / 2 / span) * 100 - w / 2));
    if (l < lastEnd + 1) l = lastEnd + 1;
    if (!txt || l + w > 100) return null;
    lastEnd = l + w;
    return <b class={`ev-${e[0]}`} style={`left:${r1(l)}%`}>{txt}</b>;
  });
  // Hour labels every 6 h at whole local hours; one too close to an edge is left out.
  const ticks: number[] = [];
  const firstH = Math.ceil(((bb.start / 60e3) % 1440) / 360) * 360 - ((bb.start / 60e3) % 1440);
  for (let m = firstH; m <= span; m += 360) if (m > 70 && m < span - 70) ticks.push(m);
  // Hover: each of Garmin's points, and each event with its time and charge or drain.
  const hov = [
    ...bb.points.map((p: any) => ({ x: p[0] / span, t: clockAt(bb.start + p[0] * 60e3), r: [["Body Battery", String(p[1]), "z2"]] })),
    ...ev.map((e) => {
      const [s0, s1] = clip([e[1], e[2]]);
      return { x: (s0 + s1) / 2 / span, t: `${clockAt(bb.start + e[1] * 60e3)}–${clockAt(bb.start + e[2] * 60e3)}`, r: [[BB_EV[e[0]][1], e[3] != null ? signed(e[3]) : "–", BB_EV[e[0]][2]]] };
    }),
  ].sort((a, b) => a.x - b.x);
  return (
    <div class="bbgraph" id="bb">
      <p class="note">Body Battery, last 24 hours</p>
      <Hover pts={hov}>
        <svg viewBox={`0 0 ${W} 100`} preserveAspectRatio="none" role="img" aria-label="Body Battery over the last 24 hours">
          <defs>
            <linearGradient id="bbg" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" class="bbg0" />
              <stop offset="1" class="bbg1" />
            </linearGradient>
          </defs>
          {ev.map((e) => {
            const [s0, s1] = clip([e[1], e[2]]);
            return <rect x={x(s0)} y="0" width={Math.max(2, r1(x(s1) - x(s0)))} height="100" class={BB_EV[e[0]][0]} />;
          })}
          <path d={area} fill="url(#bbg)" />
          <polyline points={pts.join(" ")} class="bbline" />
          {/* A zero-length line with round ends: a dot that stays round when the drawing stretches. */}
          {bb.points.map((p: number[], i: number) => (i === 0 && bb.edge ? null : <path d={`M${x(p[0])},${y(p[1])}h0`} class="bbdot" />))}
        </svg>
        {labels}
      </Hover>
      <div class="bbx" aria-hidden="true">
        {ticks.map((m) => (
          <span style={`left:${r1((m / span) * 100)}%`}>{clockAt(bb.start + m * 60e3).slice(0, 2)}:00</span>
        ))}
      </div>
    </div>
  );
}
// The note's key: only the kinds of band the chart shows.
function BbKey({ bb }: { bb: any }) {
  const has = new Set((bb.ev || []).map((e: any[]) => (e[0] === "nap" ? "sleep" : e[0])));
  if (bb.sleep) has.add("sleep");
  if ((bb.acts || []).length) has.add("activity");
  const k = ([["sleep", "sleepk", "sleep"], ["activity", "actk", "activity"], ["stress", "stressk", "stress"], ["recovery", "restk", "rest"]] as const).filter((x) => has.has(x[0]));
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
      {k.length > 1 ? ", with what each charged or drained." : ", with what it charged or drained."}
    </>
  );
}
function SleepStages({ n }: { n: any }) {
  const tot = n.deep + n.light + n.rem + n.awake || 1;
  const seg = [["deep", "Deep"], ["light", "Light"], ["rem", "REM"], ["awake", "Awake"]];
  return (
    <>
      <StageBar n={n} />
      <div class="stagekey">
        {seg.map(([k, l]) => (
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
const Chart = ({ pts, label, x, head, y, children }: { pts: unknown[]; label: string; x: Child; head?: Child; y?: Child; children?: Child }) => (
  <div class={`chart${y ? " hasy" : ""}`}>
    {head ? <p class="chhead">{head}</p> : null}
    <Hover pts={pts}>
      <svg viewBox={`0 0 ${W} 100`} preserveAspectRatio="none" role="img" aria-label={label}>{children}</svg>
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
function SleepWeek({ nights, to }: { nights: any[]; to: string }) {
  // Always the last 7 nights up to `to`, one fixed slot each (oldest left); a night with no data is an empty slot.
  // Bar height = time in bed by stage, on an hours axis (left); the number on top is the sleep score, not the height.
  const n = 7, slots = Array.from({ length: n }, (_, i) => addDays(to, i - n + 1));
  const byD = new Map(nights.map((x) => [x.d, x]));
  const have = slots.map((d) => byD.get(d)).filter(Boolean);
  const inBed = (x: any) => (staged(x) ? x.deep + x.light + x.rem + x.awake : (x.secs || 0) / 60);
  const most = Math.max(480, ...have.map(inBed));
  // Room above the tallest bar for its score.
  const y = (m: number) => 100 - (m / (most * 1.16)) * 100;
  const ticks = Array.from({ length: Math.floor(most / 120) + 1 }, (_, i) => i * 120);
  const bw = (W / n) * 0.56, mid = (i: number) => (i + 0.5) / n;
  const hov = slots.flatMap((d, i) => {
    const x = byD.get(d);
    return x ? [{ x: mid(i), t: dShort(d), r: [["Score", x.score == null ? "–" : String(x.score), "z3"], ["Asleep", hm(staged(x) ? x.deep + x.light + x.rem : inBed(x)), "z1"], ...(staged(x) ? [["Deep", hm(x.deep), "s-deep"], ["Light", hm(x.light), "s-light"], ["REM", hm(x.rem), "s-rem"], ["Awake", hm(x.awake), "s-awake"]] : [])] }] : [];
  });
  return (
    <Chart
      pts={hov}
      label={have.some(staged) ? "Sleep stages in hours, last 7 nights, with each night's sleep score" : "Hours of sleep, last 7 nights"}
      y={
        <div class="chlabels">
          {ticks.map((m) => <span class="chy" style={`top:${r1(y(m))}%`}>{m / 60}h</span>)}
          {slots.map((d, i) => {
            const x = byD.get(d);
            return x?.score != null ? <b style={`left:${r1(mid(i) * 100)}%;top:${r1(y(inBed(x)))}%`}>{x.score}</b> : null;
          })}
        </div>
      }
      x={
        <div class="chx days" aria-hidden="true">
          {slots.map((d) => <span>{dShort(d).slice(0, 2)}</span>)}
        </div>
      }
    >
      {ticks.map((m) => <line x1="0" x2={W} y1={r1(y(m))} y2={r1(y(m))} class={m ? "gl" : "gl0"} />)}
      {slots.map((d, i) => {
        const x = byD.get(d);
        let at = 0;
        if (x && !staged(x)) return <rect x={r1(mid(i) * W - bw / 2)} y={r1(y(inBed(x)))} width={r1(bw)} height={r1(100 - y(inBed(x)))} class="f-light" />;
        return x
          ? STAGES.map((k) => {
              if (!x[k]) return null;
              at += x[k];
              return <rect x={r1(mid(i) * W - bw / 2)} y={r1(y(at))} width={r1(bw)} height={r1(y(at - x[k]) - y(at))} class={`f-${k}`} />;
            })
          : null;
      })}
    </Chart>
  );
}
interface LineOpts { band?: number[] | null; bandLabel?: string; cls?: string; label?: string; unit?: string; name?: string; avgName?: string; to?: string; days?: number }
function LineChart({ rows, band = null, bandLabel = "", cls = "", label = "", unit = "", name = "", avgName = "", to = "", days = 28 }: { rows: any[] } & LineOpts) {
  // rows: [[date, value, avg?]], placed on a date axis (the `days` days up to `to`, or first to last row), so
  // missing days show as gaps and the lines break across them.
  const vals = rows.flatMap((r) => [r[1], r[2]]).concat(band || []).filter((v) => v != null);
  // Every value the same: a flat line in the middle.
  const flat = Math.min(...vals) === Math.max(...vals) ? 1 : 0;
  const lo = Math.min(...vals) - flat, hi = Math.max(...vals) + flat, n = rows.length;
  const end = to && to > rows[n - 1][0] ? to : rows[n - 1][0];
  const start = to ? [rows[0][0], addDays(end, 1 - days)].sort()[0] : rows[0][0];
  const span = Math.max(1, dayGap(start, end));
  // A little room on every side, so the outer dots aren't cut off.
  const x = (d: string) => 5 + (n > 1 || to ? dayGap(start, d) / span : 0.5) * (W - 10), y = (v: number) => 6 + (1 - (v - lo) / (hi - lo)) * 88;
  const line = (k: number) => segs(rows.filter((r) => r[k] != null).map((r): [number, number, string] => [x(r[0]), y(r[k]), r[0]]));
  const hov = rows.map((r) => ({ x: x(r[0]) / W, t: dShort(r[0]), r: [[name, r[1] == null ? "–" : `${Math.round(r[1])}${unit}`, "z3"], ...(avgName && r[2] != null ? [[avgName, `${Math.round(r[2])}${unit}`, "z1"]] : [])] }));
  const last = rows[n - 1];
  return (
    <Chart pts={hov} label={label} head={band ? <><i class="okkey"></i>{bandLabel}</> : null} x={<Ends from={start} to={end} />}>
      {band ? <rect x="0" y={r1(y(band[1]))} width={W} height={r1(y(band[0]) - y(band[1]))} class="okband" /> : null}
      {line(2).map((p) => <polyline points={p} class="avgline" />)}
      {cls === "dots" ? rows.slice(0, -1).map((r) => (r[1] == null ? null : <Dot x={x(r[0])} y={y(r[1])} cls="cdot" />)) : line(1).map((p) => <polyline points={p} class={cls} />)}
      {last[1] == null ? null : <NowDot x={x(last[0])} y={y(last[1])} />}
    </Chart>
  );
}
function StressChart({ days, to = "" }: { days: any[]; to?: string }) {
  // One slot per calendar day (first day to `to`), so days without stress data stay empty.
  const end = to && to > days[days.length - 1][0] ? to : days[days.length - 1][0], n = dayGap(days[0][0], end) + 1;
  const max = Math.max(40, ...days.flatMap((d) => [d[1], d[2]])), y = (v: number) => 100 - (v / max) * 96;
  const col = (v: number) => (v <= 25 ? "var(--z2)" : v <= 50 ? "var(--z4)" : "var(--z5)");
  // The first bar starts at the left edge and the last one ends at the right edge.
  const bw = Math.min(18, (W / n) * 0.6), gap = n > 1 ? (W - bw * n) / (n - 1) : 0;
  const left = (d: string) => dayGap(days[0][0], d) * (bw + gap);
  const cx = (d: string) => left(d) + bw / 2;
  const hov = days.map((d) => ({ x: cx(d[0]) / W, t: dShort(d[0]), r: [["Day average", String(d[1]), "z2"], ["3-day average", String(Math.round(d[2])), "z1"]] }));
  return (
    <Chart pts={hov} label="Average stress per day" x={<Ends from={days[0][0]} to={end} />}>
      {days.map((d) => <rect x={r1(left(d[0]))} y={r1(y(d[1]))} width={r1(bw)} height={r1(100 - y(d[1]))} fill={col(d[1])} opacity=".45" />)}
      {segs(days.map((d): [number, number, string] => [cx(d[0]), y(d[2]), d[0]])).map((p) => <polyline points={p} class="rollline" />)}
    </Chart>
  );
}
function FocusBars({ f }: { f: any }) {
  const total = f.low + f.high + f.anaer;
  if (!total) return <p class="note">No training load in the last 4 weeks.</p>;
  const rows = [["low", "Low aerobic", "var(--z2)"], ["high", "High aerobic", "var(--z5)"], ["anaer", "Anaerobic", "var(--z6)"]];
  const short = rows.filter(([k]) => f[k] / total < FOCUS_TARGET[k][0]).map((r) => r[1].toLowerCase());
  const over = rows.filter(([k]) => f[k] / total > FOCUS_TARGET[k][1]).map((r) => r[1].toLowerCase());
  const msg = short.length ? `Short on ${short.join(" and ")}.` : over.length ? `A lot of ${over.join(" and ")}.` : "Balanced.";
  return (
    <div class="focus">
      {rows.map(([k, l, c]) => {
        const [a, b] = FOCUS_TARGET[k];
        return (
          <div class="frow">
            <span>{l}</span>
            <div class="ftrack">
              <i class="fopt" style={`left:${a * 100}%;width:${(b - a) * 100}%`}></i>
              <i class="fval" style={`width:${Math.min(100, (f[k] / total) * 100)}%;background:${c}`}></i>
            </div>
            <b>{f[k]}</b>
          </div>
        );
      })}
      <p class="note sm">
        <b>{msg}</b> Bars show each kind's share of your load over 4 weeks; the shaded part is a good range.
      </p>
    </div>
  );
}

const SRC = `Worked out by Watts Next the way Garmin does it, from your Garmin sleep, HRV, Body Battery, stress and activity load. Garmin doesn't share its own Training Readiness, status or load figures outside its app, so these are estimates and can differ a little from your watch.`;

// One metric (Progress uses the same rows): its name and what it means today, a dot when there's a verdict (as on Today), the value and a tiny graph. Opens its full chart;
// with nothing to open (recovery, or no data) it's a plain row.
export function Metric({ id, name, sub, v, u = "", tone, spark, children }: { id: string; name: string; sub: Child; v: string; u?: string; tone?: string; spark?: Child; children?: Child }) {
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
    <div class="mrow" id={id}>{row}</div>
  );
}

function Metrics({ snap }: { snap: any }) {
  const { sleep, hrv, rhr, stress, load, recovery: rc } = snap;
  // Value, unit and dot as in Today's grid; an old night's number isn't today's, so the row says when it was.
  const cell = Object.fromEntries(miniStats(snap).map((x) => [x.id, x]));
  const val = (id: string) => {
    const c = cell[id];
    return { id, v: c?.v ?? "–", u: !c || c.v === "–" ? "" : c.u, tone: c?.t, spark: c?.g };
  };
  const last = (d: string) => `Last on ${dShort(d)}`;
  return (
    <div class="mrows">
      {sleep ? (
        <Metric {...val("sleep")} name="Sleep" sub={sleep.lastNight ? `${hm(sleep.secs / 60)}${sleep.need ? `, you need ${hm(sleep.need)}` : ""}` : last(sleep.d)} spark={sleep.lastNight ? <StageBar n={sleep} cls="mini" /> : undefined}>
          <SleepStages n={sleep} />
          {sleep.nights.length ? <><h4>Last 7 nights</h4><SleepWeek nights={sleep.nights} to={snap.date} /></> : null}
          <p class="note sm">Bar height = hours in bed by stage, number on top = that night's sleep score (a long night can still score lower). Garmin shares each night's stage totals but not the stage-by-stage timeline.</p>
        </Metric>
      ) : (
        <Metric {...val("sleep")} name="Sleep" sub="No data yet" />
      )}
      {hrv ? (
        <Metric {...val("hrv")} name="HRV" sub={hrv.d >= addDays(snap.date, -1) ? `${hrvWord(hrv) || "No status"}${hrv.week ? `, average ${hrv.week}` : ""}` : last(hrv.d)}>
          <LineChart rows={hrv.nights} band={hrv.lo && hrv.hi ? [hrv.lo, hrv.hi] : null} bandLabel={`Baseline ${hrv.lo}–${hrv.hi} ms`} cls="dots" to={snap.date} label="Overnight HRV, last 4 weeks" unit=" ms" name="Last night" avgName="7-day avg" />
          <p class="note sm">Dots = each night's average, dashed = 7-day average, green band = your baseline. A night below it lowers today's readiness, even when the average is fine.{hrvWord(hrv) ? "" : " Garmin gives no status until it has enough recent nights."}</p>
        </Metric>
      ) : (
        <Metric {...val("hrv")} name="HRV" sub="No data yet" />
      )}
      {rhr ? (
        <Metric {...val("rhr")} name="Resting HR" sub={rhr.d === snap.date ? rhrWord(rhr) : last(rhr.d)}>
          <LineChart rows={rhr.days} band={null} cls="dots" to={snap.date} label="Resting heart rate, last 4 weeks" unit=" bpm" name="Resting HR" avgName="7-day avg" />
          <p class="note sm">Dots = each day's resting HR from Garmin, dashed = 7-day average. 4 bpm or more above your norm lowers Watts Next readiness.</p>
        </Metric>
      ) : (
        <Metric {...val("rhr")} name="Resting HR" sub="No data yet" />
      )}
      <Metric {...val("recovery")} name="Recovery" sub={rc?.hours == null ? "No data yet" : rc.after ? `After ${rc.after}` : ""} />
      {stress ? (
        <Metric {...val("stress")} name="Stress" sub={`${stressWord(stress.roll)}, 3-day average`}>
          <StressChart days={stress.days} to={snap.date} />
          <p class="note sm">Bars = average stress each day, line = 3-day rolling average. It only lowers readiness when it stays high.</p>
        </Metric>
      ) : (
        <Metric {...val("stress")} name="Stress" sub="No data yet" />
      )}
      {load ? (
        <Metric {...val("load")} name="Acute load" sub={load.hi ? `${loadWord(load)}, best at ${load.lo}–${load.hi}` : loadWord(load)}>
          <LineChart rows={load.days.map((d: any) => [d[0], d[1]])} band={load.hi ? [load.lo, load.hi] : null} bandLabel={`Optimal ${load.lo}–${load.hi}`} cls="loadline" label="Acute load, 4 weeks" name="Acute load" />
          <h4>Load focus · 4 weeks</h4>
          <FocusBars f={load.focus} />
        </Metric>
      ) : (
        <Metric {...val("load")} name="Acute load" sub="No data yet" />
      )}
    </div>
  );
}

// ---------- without Garmin: what Intervals.icu has ----------
const signedPct = (p: number) => `${p > 0 ? "+" : p < 0 ? "−" : ""}${Math.abs(p)}%`;
// The verdicts follow readiness() (adapt.ts): what lowers the score there gets the orange dot here.
const icuHrvWord = (h: any) => (h.norm == null ? "No norm yet" : h.off < 0 ? `${signedPct(h.pct)} on your ${h.norm}` : h.off > 0 ? `${signedPct(h.pct)}, above your ${h.norm}` : `Normal, average ${h.norm}`);
const shortNight = (s: any) => (s.score != null && s.score < SLEEP_LOW) || (s.secs != null && s.secs < 6.5 * 3600);
type Stat = { id: string; kl: string; v: string; u: string; t: string; g?: Child; line?: [number, number][][]; stages?: number[] };
// A stat's two weeks: drawn for the page, and as numbers for the app (todaydata.ts).
const trend = (vals: (number | null)[], cls: string) => ({ g: <Spark vals={vals} cls={cls} />, line: sparkLines(vals) });
/** The compact stats on Today without Garmin's. None when Intervals.icu has no recovery data at all. */
export function icuStats(icu: any): Stat[] {
  if (!icu || !(icu.sleep || icu.hrv || icu.rhr)) return [];
  const { sleep: s, hrv, rhr, date } = icu;
  const none = (id: string, kl: string): Stat => ({ id, kl, v: "–", u: "no data", t: "" });
  const scored = s?.score != null;
  return [
    s?.lastNight
      ? { id: "sleep", kl: scored ? "Sleep score" : "Sleep", v: scored ? String(s.score) : hm(s.secs / 60), u: "", t: shortNight(s) ? "bad" : "good", ...trend(byDay(s.nights.map((n: any) => [n.d, scored ? n.score : n.secs]), date), "bbs") }
      : none("sleep", "Sleep"),
    hrv?.d === date ? { id: "hrv", kl: "HRV", v: String(hrv.now), u: "ms", t: hrv.norm == null ? "" : hrv.off < 0 ? "bad" : "good", ...trend(byDay(hrv.days, date), "hrvs") } : none("hrv", "HRV"),
    rhr?.d === date ? { id: "rhr", kl: "Resting HR", v: String(rhr.now), u: "bpm", t: rhr.norm == null ? "" : rhr.now - rhr.norm >= 4 ? "bad" : "good", ...trend(byDay(rhr.days, date), "rhrs") } : none("rhr", "Resting HR"),
  ];
}
function IcuMetrics({ icu }: { icu: any }) {
  const { sleep, hrv, rhr, form, date } = icu;
  const none = !bodyIn(icu); // no watch at all: no row of dashes for each
  const cell = Object.fromEntries(icuStats(icu).map((x) => [x.id, x]));
  const val = (id: string) => {
    const c = cell[id];
    return { id, v: c?.v ?? "–", u: !c || c.v === "–" ? "" : c.u, tone: c?.t ?? "", spark: c?.g };
  };
  const last = (d: string) => `Last on ${dShort(d)}`;
  const week = sleep?.nights.filter((n: any) => n.secs && n.d > addDays(date, -7)) || [];
  return (
    <div class="mrows">
      {sleep ? (
        <Metric {...val("sleep")} name="Sleep" sub={!sleep.lastNight ? last(sleep.d) : sleep.score != null && sleep.secs ? hm(sleep.secs / 60) : "Last night"}>
          {week.length ? (
            <>
              <h4>Last 7 nights</h4>
              <SleepWeek nights={week} to={date} />
              <p class="note sm">Bar height = hours of sleep{week.some((n: any) => n.score != null) ? ", number on top = that night's sleep score" : ""}. Under 6 h 30 lowers readiness.</p>
            </>
          ) : null}
        </Metric>
      ) : none ? null : (
        <Metric {...val("sleep")} name="Sleep" sub="No data yet" />
      )}
      {hrv ? (
        <Metric {...val("hrv")} name="HRV" sub={hrv.d === date ? icuHrvWord(hrv) : last(hrv.d)}>
          <LineChart rows={hrv.days} band={hrv.lo ? [hrv.lo, hrv.hi] : null} bandLabel={`Your normal ${hrv.lo}–${hrv.hi} ms`} cls="dots" to={date} label="HRV, last 4 weeks" unit=" ms" name="HRV" avgName="7-day avg" />
          <p class="note sm">Dots = each day, dashed = 7-day average{hrv.lo ? ", green band = within 7% of your 4-week average. Below it lowers readiness" : ""}.</p>
        </Metric>
      ) : none ? null : (
        <Metric {...val("hrv")} name="HRV" sub="No data yet" />
      )}
      {rhr ? (
        <Metric {...val("rhr")} name="Resting HR" sub={rhr.d === date ? rhrWord(rhr) : last(rhr.d)}>
          <LineChart rows={rhr.days} band={null} cls="dots" to={date} label="Resting heart rate, last 4 weeks" unit=" bpm" name="Resting HR" avgName="7-day avg" />
          <p class="note sm">Dots = each day, dashed = 7-day average. 4 bpm or more above your norm lowers readiness.</p>
        </Metric>
      ) : none ? null : (
        <Metric {...val("rhr")} name="Resting HR" sub="No data yet" />
      )}
      {form ? (
        <Metric id="form" name="Form" sub={`Fitness ${form.ctl}, fatigue ${form.atl}`} v={signed(form.now)} tone={form.now < -20 ? "bad" : "good"} spark={<Spark vals={byDay(form.days, date)} cls="lds" />}>
          <LineChart rows={form.days} cls="loadline" to={date} label="Form, last 4 weeks" name="Form" />
          <p class="note sm">Fitness minus fatigue, from your training load. Below −20 lowers readiness; above +5 you're fresh.</p>
        </Metric>
      ) : null}
    </div>
  );
}

// One line under the title: the night, and when you're recovered.
function readyLead(snap: any, r: any, tz: string) {
  const night: string[] = [], out: string[] = [];
  if (snap && !r?.night?.ignored) {
    const sc = snap.sleep?.lastNight ? snap.sleep.score : null;
    if (sc != null) night.push(sc >= 80 ? "slept well" : sc >= SLEEP_LOW ? "slept okay" : "slept badly");
    const st = snap.hrv && snap.hrv.d >= addDays(snap.date, -1) ? hrvVerdict(snap.hrv)?.text : "";
    if (st) night.push(st === "balanced" ? "HRV in balance" : `HRV ${st}`);
  }
  if (night.length) out.push(cap(night[0].slice(0, 1)) + night.join(", ").slice(1) + ".");
  const h = snap?.recovery?.hours;
  if (h === 0) out.push("Fully recovered.");
  else if (h != null && h < 24) {
    // Rounded up to the hour: recovery time is itself an estimate.
    const at = new Date(Math.ceil((Date.parse(snap.at) + h * 36e5) / 36e5) * 36e5);
    if (!Number.isNaN(+at)) out.push(`Recovered by about ${at.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: tz })}.`);
  } else if (h != null) out.push(`About ${h} h of recovery left.`);
  return out.join(" ");
}
const icuLead = (icu: any) => {
  const { sleep: s, hrv, date } = icu, out: string[] = [];
  if (s?.lastNight) out.push(s.score != null ? (s.score >= 80 ? "slept well" : s.score >= SLEEP_LOW ? "slept okay" : "slept badly") : `slept ${hm(s.secs / 60)}`);
  if (hrv?.d === date && hrv.norm != null) out.push(hrv.off < 0 ? "HRV below your norm" : hrv.off > 0 ? "HRV above your norm" : "HRV normal");
  return out.length ? out[0].charAt(0).toUpperCase() + out.join(", ").slice(1) + "." : "";
};
// Reasons a row below already shows; the ones that lowered the score are always named.
const IN_ROWS = /sleep|HRV|resting HR|Body Battery|recovery|stress/;

// The Readiness page.
export function readinessPage({ base, athlete, url, owner }: { base: string; athlete: any; url?: URL; owner?: any }, plan: any, snap: any, today: string, { icu = null, loading = false }: any = {}) {
  // Without a plan the score is the one Today's suggestion goes by, kept with Intervals.icu's numbers.
  const r = plan ? (plan.readiness?.date === today ? plan.readiness : null) : icu?.ready || null;
  const key = usesGarmin(owner), shown = snap || icu;
  const bb = snap?.bb, q = url?.searchParams, tz = athlete?.timezone || "UTC";
  const when = shown?.at ? new Date(shown.at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: tz }) : null;
  const day = new Date(today + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  const ask = asksFirst(r);
  const lead = ask ? "Say how you slept and feel, and your readiness follows." : snap || !icu || r?.night?.ignored ? readyLead(snap, r, tz) : icuLead(icu);
  const reasons = (r?.reasons || []).filter((x: any) => x.delta < 0 || !shown || !IN_ROWS.test(x.text));
  const offer = thresholdOffer(snap, athlete), done = q?.get("thr"), err = q?.get("threrr");
  return wattsPage(
    base,
    "Readiness",
    <div class="tday">
      <Hero eyebrow={`${day}${when ? ` · ${when}` : ""}`} title={ask ? "How are you today?" : r ? BAND_WORD[r.band] : "Readiness"} side={r && !ask ? <ReadyRing score={r.score} /> : null}>
        {snap ? <GarminBy text={GARMIN_PART} /> : null}
        {lead ? <p class="lead">{lead}</p> : null}
      </Hero>
      {owner?.garminKept ? <p class="note">{GARMIN_OFF} Readiness goes by Intervals.icu instead. <a href={`${base}/settings#garmin`}>Your key</a></p> : null}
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
          <HeroStats
            items={[
              [bb.now, "Now"],
              bb.high != null ? [bb.high, "High"] : null,
              [bb.low, "Low"],
              bb.overnight != null ? [signed(bb.overnight), "Overnight", bb.overnight > 0 ? "gpos" : ""] : null,
            ]}
          />
          {bb.high == null ? <p class="note">Your watch hasn't sent all of last night's Body Battery yet, so it doesn't count in readiness for now.</p> : null}
        </>
      ) : null}
      {offer.length && !done ? (
        <>
          <ActRow
            title={`Garmin has a different ${offer.map((x: any) => x.key.toUpperCase()).join(" and ")}`}
            sub={`${offer.map((x: any) => `${x.garmin} ${x.unit}${x.icu ? `, was ${x.icu}` : ""}`).join(" · ")}. Updates Intervals.icu.`}
            button="Update"
            action={`${base}/thresholds`}
            fields={{ back: "readiness", do: "update", ...Object.fromEntries(offer.map((x: any) => [x.key, String(x.garmin)])) }}
          />
          {err ? <OfferCard base={base} items={[]} err={err} /> : null}
        </>
      ) : (
        <OfferCard base={base} items={[]} done={done} err={err} />
      )}
      {snap ? (
        <>
          <h2>What it's made of</h2>
          <Metrics snap={snap} />
          <Fold name="About these numbers" hint="Estimates">
            {bb ? (
              <p class="note sm">
                The Body Battery graph's dots are Garmin's readings: it shares only these key points, not the minute-by-minute curve from its app. <BbKey bb={bb} />
              </p>
            ) : null}
            <p class="note sm">{SRC}</p>
          </Fold>
        </>
      ) : icu ? (
        <>
          <h2>What it's made of</h2>
          <IcuMetrics icu={icu} />
          {bodyIn(icu) ? null : <NoBody base={base} athlete={athlete} r={r} hasKey={key || !!owner?.garminKept} />}
          <Fold name="About these numbers" hint="Intervals.icu">
            <p class="note sm">
              {bodyIn(icu) ? "They come from Intervals.icu: whatever your watch, ring or app sends there. Your norm is the average of the 4 weeks before." : "The score starts from your check-in. Your form, from Intervals.icu, and hard or strength days before it count too."}
              {key ? " Garmin itself has nothing for today yet." : ""}
            </p>
          </Fold>
          {key || owner?.garminOff || noNights(athlete) ? null : <ActRow title="Use a Garmin?" sub="Your own key adds Body Battery, stress and recovery time." button="Add key" href={`${base}/setup#garmin`} label="Add your Garmin key" />}
        </>
      ) : loading ? (
        <div id="snap-wait" role="status" data-none={`${key ? "Garmin and Intervals.icu have" : "Intervals.icu has"} no data for today yet, or didn't answer. Try again in a minute.`}>
          <p class="note">Getting today's data from {key ? "Garmin" : "Intervals.icu"}…</p>
          <Raw html={garminSkeleton} />
        </div>
      ) : (
        <NoBody base={base} athlete={athlete} r={r} hasKey={key || !!owner?.garminKept} />
      )}
      <script dangerouslySetInnerHTML={{ __html: OPEN_JS }} />
    </div>,
    { active: "/readiness" }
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
    const from = r1((at / tot) * 100), to = r1(((at += n[k]) / tot) * 100);
    stops.push(`var(--card) ${from}% ${from + 1.5}%`, `${STAGE_COL[k]} 0 ${to}%`);
  }
  return <span class="sring" style={`background:conic-gradient(${stops.join(",")})`} aria-hidden="true"></span>;
}
export function miniStats(snap: any) {
  const s: Stat[] = [];
  if (!snap) return s;
  // A stat with no data, or only an old night's, keeps its cell with a dash, so the grid never has a hole.
  const none = (id: string, kl: string) => s.push({ id, kl, v: "–", u: "no data", t: "" });
  // In the rider's order: sleep score, HRV, resting HR, recovery time, stress, acute load.
  if (snap.sleep?.score != null && snap.sleep.lastNight) { const v = snap.sleep.score; s.push({ id: "sleep", kl: "Sleep score", v: String(v), u: "", t: v >= 80 ? "good" : v < SLEEP_LOW ? "bad" : "", g: <StageRing n={snap.sleep} />, stages: STAGES.map((k) => snap.sleep[k] || 0) }); } else none("sleep", "Sleep score");
  if (snap.hrv && snap.hrv.d >= addDays(snap.date, -1)) { s.push({ id: "hrv", kl: "HRV", v: String(snap.hrv.last), u: "ms", t: hrvVerdict(snap.hrv)?.tone || "", ...trend(byDay(snap.hrv.nights, snap.date), "hrvs") }); } else none("hrv", "HRV");
  if (snap.rhr && snap.rhr.d === snap.date) { const d = snap.rhr.norm == null ? 0 : snap.rhr.now - snap.rhr.norm; s.push({ id: "rhr", kl: "Resting HR", v: String(snap.rhr.now), u: "bpm", t: d >= 4 ? "bad" : snap.rhr.norm != null ? "good" : "", ...trend(byDay(snap.rhr.days, snap.date), "rhrs") }); } else none("rhr", "Resting HR");
  if (snap.recovery?.hours != null) { const h = snap.recovery.hours; s.push({ id: "recovery", kl: "Recovery", v: h > 0 ? String(h) : "Done", u: h > 0 ? "h left" : "", t: h <= 12 ? "good" : h >= 24 ? "bad" : "" }); } else none("recovery", "Recovery");
  if (snap.stress) { const v = snap.stress.roll; s.push({ id: "stress", kl: "Stress", v: String(Math.round(v)), u: "", t: v > STRESS_HIGH ? "bad" : stressWord(v) === "Low" ? "good" : "", ...trend(byDay(snap.stress.days, snap.date, 14, 2), "sts") }); } else none("stress", "Stress");
  if (snap.load) { const w = loadWord(snap.load); s.push({ id: "load", kl: "Acute load", v: String(snap.load.acute), u: "", t: w === "Optimal" ? "good" : w === "High" ? "bad" : "", ...trend(snap.load.days.slice(-14).map((d: any) => d[1]), "lds") }); } else none("load", "Acute load");
  // Nothing at all: no grid.
  return s.every((x) => x.v === "–") ? [] : s;
}
// The compact stats on Today (under the readiness ring): a 3 x 2 grid (6 across on wide screens), each cell a
// label, a dot (green good, orange worth a look, grey no verdict), the value and a tiny 2-week graph beside it.
// Each opens its part of the Readiness page. Recovery has no graph.
export function ReadyMini({ stats: s, base }: { stats: Stat[]; base: string }) {
  return (
    <div class={`rmini${s.length === 3 ? " three" : ""}`}>
      {s.map((x) => (
        <a href={`${base}/readiness#${x.id}`} class={x.t}>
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
