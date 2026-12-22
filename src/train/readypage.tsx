// Readiness from Garmin: the compact stats on Today (ReadyMini), the training status on Progress and the Readiness page (/readiness):
// Body Battery as the big graph, then a row per metric that opens its chart. Drawn from the day's Garmin snapshot (garminready.js).

import { addDays } from "../util.js";
import { Hover } from "./graph.js";
import { ActRow, trainPage } from "./layout.js";
import { FOCUS_TARGET, hrvStatus } from "./garminready.js";
import { thresholdOffer } from "./garminthr.js";
import { NightRow, OfferCard, ReadyRing } from "./cards.js";
import { Fold, Hero, HeroStats } from "./todaypage.js";
import type { Child } from "./jsx.js";

const r1 = (n: number) => Math.round(n * 10) / 10;
const hm = (m: number) => `${Math.floor(m / 60)}h ${String(Math.round(m % 60)).padStart(2, "0")}m`;
const dShort = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const clockAt = (ms: number) => new Date(ms).toISOString().slice(11, 16);
const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : "");

export const BAND_WORD: Record<string, string> = { go: "Ready to train", ease: "Take it easier", rest: "Rest today" };
export const loadWord = (l: any) => (!l ? "" : l.acute > l.hi ? "High" : l.acute < l.lo ? "Low" : "Optimal");
export const stressWord = (v: number | null | undefined) => (v == null ? "" : v <= 25 ? "Low" : v <= 50 ? "Medium" : "High");
const hrvWord = (h: any) => cap(hrvStatus(h)) || (h?.lo && h.last < h.lo ? "Below baseline" : "");
// Days from a to b (YYYY-MM-DD).
const dayGap = (a: string, b: string) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 864e5);
// One value per day for the n days up to `to`, null where there's no row: [[date, value, ...]] by date, so missing
// days stay empty in the small graphs instead of the nights either side sitting next to each other.
const byDay = (rows: any[], to: string, n = 14, k = 1) => {
  const m = new Map(rows.map((r) => [r[0], r[k]]));
  return Array.from({ length: n }, (_, i) => m.get(addDays(to, i - n + 1)) ?? null);
};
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
function Spark({ vals, cls = "" }: { vals: (number | null)[]; cls?: string }) {
  const v = vals.filter((x) => x != null);
  if (v.length < 2) return null;
  const lo = Math.min(...v), hi = Math.max(...v), w = 120, h = 34;
  // Index i stands for day i, so a run of 2+ empty days breaks the line (one missing night is bridged).
  const pts = vals.flatMap((x, i): [number, number, string][] => (x == null ? [] : [[(i / (vals.length - 1)) * w, 3 + (1 - (x - lo) / (hi - lo || 1)) * (h - 6), addDays("2000-01-01", i)]]));
  return (
    <svg viewBox={`0 0 ${w} ${h}`} class="spark" preserveAspectRatio="none" aria-hidden="true">
      {segs(pts).map((p) => <polyline points={p} class={`sparkline ${cls}`} />)}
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
function SleepWeek({ nights, to }: { nights: any[]; to: string }) {
  // Always the last 7 nights up to `to`, one fixed slot each (oldest left); a night with no data is an empty slot.
  // Bar height = time in bed by stage, on an hours axis (left); the number on top is the sleep score, not the height.
  const n = 7, slots = Array.from({ length: n }, (_, i) => addDays(to, i - n + 1));
  const byD = new Map(nights.map((x) => [x.d, x]));
  const ax = 24, cw = W - ax, h = 150, base = h - 18;
  const bw = Math.min(30, (cw / n) * 0.6), gap = (cw - bw * n) / (n - 1);
  const have = slots.map((d) => byD.get(d)).filter(Boolean);
  const most = Math.max(480, ...have.map((x: any) => x.deep + x.light + x.rem + x.awake));
  const max = most * 1.2 + 20;
  const y = (m: number) => (m / max) * (base - 4);
  const ticks = Array.from({ length: Math.floor(most / 120) + 1 }, (_, i) => i * 120);
  const left = (i: number) => ax + i * (bw + gap);
  const cx = (i: number) => left(i) + bw / 2;
  const hov = slots.flatMap((d, i) => {
    const x = byD.get(d);
    return x ? [{ x: cx(i) / W, t: dShort(d), r: [["Score", x.score == null ? "–" : String(x.score), "z3"], ["Asleep", hm(x.deep + x.light + x.rem), "z1"], ["Deep", hm(x.deep), "s-deep"], ["Light", hm(x.light), "s-light"], ["REM", hm(x.rem), "s-rem"], ["Awake", hm(x.awake), "s-awake"]] }] : [];
  });
  return (
    <Hover pts={hov}>
      <svg viewBox={`0 0 ${W} ${h}`} class="ch" role="img" aria-label="Sleep stages in hours, last 7 nights, with each night's sleep score">
        {ticks.map((m) => (
          <>
            {m ? <line x1={ax} x2={W} y1={r1(base - y(m))} y2={r1(base - y(m))} class="gl" /> : <line x1={ax} x2={W} y1={base} y2={base} class="gl0" />}
            <text x="0" y={r1(base - y(m) + 3.5)} class="ax">{m / 60}h</text>
          </>
        ))}
        {slots.map((d, i) => {
          const x = byD.get(d);
          let top = base;
          const bars: Child[] = [];
          if (x)
            for (const k of STAGES) {
              const hh = y(x[k]);
              if (!hh) continue;
              top -= hh;
              bars.push(<rect x={r1(left(i))} y={r1(top)} width={r1(bw)} height={r1(hh)} class={`f-${k}`} />);
            }
          return (
            <>
              {bars}
              <text x={r1(cx(i))} y={h - 4} class="ax" text-anchor="middle">{dShort(d).slice(0, 2)}</text>
              {x?.score != null ? <text x={r1(cx(i))} y={r1(top - 5)} class="sscore" text-anchor="middle">{x.score}</text> : null}
            </>
          );
        })}
      </svg>
    </Hover>
  );
}
interface LineOpts { h?: number; band?: number[] | null; bandLabel?: string; cls?: string; avgCls?: string; label?: string; unit?: string; name?: string; avgName?: string; to?: string; days?: number }
function LineChart({ rows, h = 140, band = null, bandLabel = "", cls = "", avgCls = "", label = "", unit = "", name = "", avgName = "", to = "", days = 28 }: { rows: any[] } & LineOpts) {
  // rows: [[date, value, avg?]], placed on a date axis (the `days` days up to `to`, or first to last row), so
  // missing days show as gaps and the lines break across them.
  const vals = rows.flatMap((r) => [r[1], r[2]]).concat(band || []).filter((v) => v != null);
  const lo0 = Math.min(...vals), hi0 = Math.max(...vals), pad = (hi0 - lo0 || 10) * 0.15;
  const lo = lo0 - pad, hi = hi0 + pad, n = rows.length;
  const end = to && to > rows[n - 1][0] ? to : rows[n - 1][0];
  const start = to ? [rows[0][0], addDays(end, 1 - days)].sort()[0] : rows[0][0];
  const span = Math.max(1, dayGap(start, end));
  const x = (d: string) => 8 + (n > 1 || to ? dayGap(start, d) / span : 0.5) * (W - 16), y = (v: number) => 6 + (1 - (v - lo) / (hi - lo)) * (h - 28);
  const line = (k: number) => segs(rows.filter((r) => r[k] != null).map((r): [number, number, string] => [x(r[0]), y(r[k]), r[0]]));
  const hov = rows.map((r) => ({ x: x(r[0]) / W, t: dShort(r[0]), r: [[name, r[1] == null ? "–" : `${Math.round(r[1])}${unit}`, "z3"], ...(avgName && r[2] != null ? [[avgName, `${Math.round(r[2])}${unit}`, "z1"]] : [])] }));
  return (
    <Hover pts={hov}>
      <svg viewBox={`0 0 ${W} ${h}`} class="ch" role="img" aria-label={label}>
        {band ? (
          <>
            <rect x="0" y={r1(y(band[1]))} width={W} height={r1(y(band[0]) - y(band[1]))} class="okband" />
            <text x={W - 4} y={r1(y(band[1]) + 12)} class="ax" text-anchor="end">{bandLabel}</text>
          </>
        ) : null}
        {line(2).map((p) => <polyline points={p} class={avgCls || "avgline"} />)}
        {cls === "dots" ? (
          rows.map((r, i) => (r[1] == null ? null : <circle cx={r1(x(r[0]))} cy={r1(y(r[1]))} r={i === n - 1 ? 5 : 3} class={`dot${i === n - 1 ? " now" : ""}`} />))
        ) : (
          <>
            {line(1).map((p) => <polyline points={p} class={cls} />)}
            <circle cx={r1(x(rows[n - 1][0]))} cy={r1(y(rows[n - 1][1]))} r="5" class="dot now" />
          </>
        )}
        <text x="8" y={h - 4} class="ax">{dShort(start)}</text>
        <text x={W - 8} y={h - 4} class="ax" text-anchor="end">{dShort(end)}</text>
      </svg>
    </Hover>
  );
}
function StressChart({ days, to = "" }: { days: any[]; to?: string }) {
  // One slot per calendar day (first day to `to`), so days without stress data stay empty.
  const h = 120, end = to && to > days[days.length - 1][0] ? to : days[days.length - 1][0], n = dayGap(days[0][0], end) + 1;
  const bw = Math.min(18, (W / n) * 0.6), gap = n > 1 ? (W - bw * n) / (n - 1) : 0;
  const max = Math.max(60, ...days.map((d) => d[1])), y = (v: number) => (v / max) * (h - 24);
  const col = (v: number) => (v <= 25 ? "var(--z2)" : v <= 50 ? "var(--z4)" : "var(--z5)");
  const slot = (d: string) => dayGap(days[0][0], d);
  const cx = (d: string) => slot(d) * (bw + gap) + bw / 2;
  const hov = days.map((d) => ({ x: cx(d[0]) / W, t: dShort(d[0]), r: [["Day average", String(d[1]), "z2"], ["3-day average", String(Math.round(d[2])), "z1"]] }));
  return (
    <Hover pts={hov}>
      <svg viewBox={`0 0 ${W} ${h}`} class="ch" role="img" aria-label="Average stress per day">
        {days.map((d) => (
          <rect x={r1(slot(d[0]) * (bw + gap))} y={r1(h - 20 - y(d[1]))} width={r1(bw)} height={r1(y(d[1]))} rx="3" fill={col(d[1])} opacity=".45" />
        ))}
        {segs(days.map((d): [number, number, string] => [cx(d[0]), h - 20 - y(d[2]), d[0]])).map((p) => <polyline points={p} class="rollline" />)}
        <text x="0" y={h - 4} class="ax">{dShort(days[0][0])}</text>
        <text x={W} y={h - 4} class="ax" text-anchor="end">{dShort(end)}</text>
      </svg>
    </Hover>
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

// One metric: its name and what it means today, a dot (as on Today), the value and a tiny graph. Opens its full chart;
// with nothing to open (recovery, or no data) it's a plain row.
function Metric({ id, name, sub, v, u = "", tone = "", spark, children }: { id: string; name: string; sub: Child; v: string; u?: string; tone?: string; spark?: Child; children?: Child }) {
  const row = (
    <>
      <span>
        <b>{name}</b>
        {sub ? <small>{sub}</small> : null}
      </span>
      <strong class={tone}>
        <i></i>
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
// Today links to a metric (/readiness#hrv): its row opens.
const OPEN_JS = `(function(){function o(){var e=location.hash&&document.getElementById(location.hash.slice(1));if(e&&e.tagName==="DETAILS"){e.open=true;e.scrollIntoView()}}addEventListener("hashchange",o);o()})()`;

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
          <p class="note sm">Dots = each night's average, dashed = 7-day average, green band = your baseline.{hrvWord(hrv) ? "" : " Garmin gives no status until it has enough recent nights."}</p>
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
          <LineChart rows={load.days.map((d: any) => [d[0], d[1]])} h={130} band={load.hi ? [load.lo, load.hi] : null} bandLabel={`Optimal ${load.lo}–${load.hi}`} cls="loadline" label="Acute load, 4 weeks" name="Acute load" />
          <h4>Load focus · 4 weeks</h4>
          <FocusBars f={load.focus} />
        </Metric>
      ) : (
        <Metric {...val("load")} name="Acute load" sub="No data yet" />
      )}
    </div>
  );
}

// Training status (Garmin-style status, VO2max, LTHR, Garmin's FTP when it differs), shown on Progress.
export function TrainingStatus({ snap, athlete }: { snap: any; athlete: any }) {
  if (!snap || !(snap.status || snap.vo2 || snap.hr?.lthr)) return null;
  const cells: Child[] = [];
  // Bike on the left (VO2max, FTP), run on the right (VO2max, LTHR); each pinned to its column so a missing one leaves its spot empty.
  const ftp = snap.ftp?.w || athlete?.ftp;
  if (snap.vo2?.bike != null) cells.push(<div class="gcl"><span>VO2max (bike)</span><b>{Math.round(snap.vo2.bike)}</b><Spark vals={(snap.vo2.trend || []).map((p: any) => p[1])} /></div>);
  if (snap.vo2?.run != null) cells.push(<div class="gcr"><span>VO2max (run)</span><b>{Math.round(snap.vo2.run)}</b></div>);
  if (ftp) cells.push(<div class="gcl"><span>FTP</span><b>{ftp} W</b><em>{!snap.ftp?.w ? "Intervals.icu" : athlete?.ftp && athlete.ftp !== snap.ftp.w ? `Garmin · Intervals.icu has ${athlete.ftp} W` : "Garmin"}</em></div>);
  if (snap.hr?.lthr) cells.push(<div class="gcr"><span>LTHR</span><b>{snap.hr.lthr} bpm</b><em>Garmin</em></div>);
  return (
    <>
      <h2 id="status" class="ts-h">Training status</h2>
      <div class="card">
        <p class="note mt-0 mb-2.5">
          <b class="gpos">{snap.status?.label || "No status yet"}.</b> {snap.status?.text || ""}
        </p>
        {cells.length ? <div class="gstats">{cells}</div> : null}
        <p class="note sm mb-0">Estimated by Watts Next from your Garmin data; Garmin doesn't share its own status.</p>
      </div>
    </>
  );
}

// One line under the title: the night, and when you're recovered.
function readyLead(snap: any, r: any, tz: string) {
  const night: string[] = [], out: string[] = [];
  if (snap && !r?.night?.ignored) {
    const sc = snap.sleep?.lastNight ? snap.sleep.score : null;
    if (sc != null) night.push(sc >= 80 ? "slept well" : sc >= 60 ? "slept okay" : "slept badly");
    const st = snap.hrv && snap.hrv.d >= addDays(snap.date, -1) ? hrvStatus(snap.hrv) : "";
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
// Reasons a row below already shows; the ones that lowered the score are always named.
const IN_ROWS = /sleep|HRV|resting HR|Body Battery|recovery|stress/;

// The Readiness page.
export function readinessPage({ base, athlete, url }: { base: string; athlete: any; url?: URL }, plan: any, snap: any, today: string, { fetched = false }: any = {}) {
  const r = plan?.readiness?.date === today ? plan.readiness : null;
  const bb = snap?.bb, q = url?.searchParams, tz = athlete?.timezone || "UTC";
  const when = snap?.at ? new Date(snap.at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: tz }) : null;
  const day = new Date(today + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  const lead = readyLead(snap, r, tz);
  const reasons = (r?.reasons || []).filter((x: any) => x.delta < 0 || !snap || !IN_ROWS.test(x.text));
  const offer = thresholdOffer(snap, athlete), done = q?.get("thr"), err = q?.get("threrr");
  return trainPage(
    base,
    "Readiness",
    <div class="tday">
      <Hero eyebrow={`${day}${when ? ` · ${when}` : ""}`} title={r ? BAND_WORD[r.band] : "Readiness"} side={r ? <ReadyRing score={r.score} /> : null}>
        {lead ? <p class="lead">{lead}</p> : null}
      </Hero>
      {reasons.length ? (
        <ul class="why">
          {reasons.map((x: any) => (
            <li class={x.delta < 0 ? "neg" : "pos"}>{x.text}</li>
          ))}
        </ul>
      ) : null}
      {r ? <NightRow r={r} base={base} back="readiness" /> : null}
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
      ) : (
        <p class="note">
          {fetched ? "Garmin didn't answer just now. Try again in a minute." : "No Garmin data yet today."} Add your Garmin key in <a href={`${base}/settings#garmin`}>Settings</a> if you haven't.
        </p>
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
  const s: { id: string; kl: string; v: string; u: string; t: string; g?: Child }[] = [];
  if (!snap) return s;
  // A stat with no data, or only an old night's, keeps its cell with a dash, so the grid never has a hole.
  const none = (id: string, kl: string) => s.push({ id, kl, v: "–", u: "no data", t: "" });
  // In the rider's order: sleep score, HRV, resting HR, recovery time, stress, acute load.
  if (snap.sleep?.score != null && snap.sleep.lastNight) { const v = snap.sleep.score; s.push({ id: "sleep", kl: "Sleep score", v: String(v), u: "", t: v >= 80 ? "good" : v < 60 ? "bad" : "", g: <StageRing n={snap.sleep} /> }); } else none("sleep", "Sleep score");
  if (snap.hrv && snap.hrv.d >= addDays(snap.date, -1)) { const st = hrvStatus(snap.hrv); s.push({ id: "hrv", kl: "HRV", v: String(snap.hrv.last), u: "ms", t: st === "balanced" ? "good" : st ? "bad" : "", g: <Spark vals={byDay(snap.hrv.nights, snap.date)} cls="hrvs" /> }); } else none("hrv", "HRV");
  if (snap.rhr && snap.rhr.d === snap.date) { const d = snap.rhr.norm == null ? 0 : snap.rhr.now - snap.rhr.norm; s.push({ id: "rhr", kl: "Resting HR", v: String(snap.rhr.now), u: "bpm", t: d >= 4 ? "bad" : snap.rhr.norm != null ? "good" : "", g: <Spark vals={byDay(snap.rhr.days, snap.date)} cls="rhrs" /> }); } else none("rhr", "Resting HR");
  if (snap.recovery?.hours != null) { const h = snap.recovery.hours; s.push({ id: "recovery", kl: "Recovery", v: h > 0 ? String(h) : "Done", u: h > 0 ? "h left" : "", t: h <= 12 ? "good" : h >= 24 ? "bad" : "" }); } else none("recovery", "Recovery");
  if (snap.stress) { const w = stressWord(snap.stress.roll); s.push({ id: "stress", kl: "Stress", v: String(Math.round(snap.stress.roll)), u: "", t: w === "Low" ? "good" : w === "High" ? "bad" : "", g: <Spark vals={byDay(snap.stress.days, snap.date, 14, 2)} cls="sts" /> }); } else none("stress", "Stress");
  if (snap.load) { const w = loadWord(snap.load); s.push({ id: "load", kl: "Acute load", v: String(snap.load.acute), u: "", t: w === "Optimal" ? "good" : w === "High" ? "bad" : "", g: <Spark vals={snap.load.days.slice(-14).map((d: any) => d[1])} cls="lds" /> }); } else none("load", "Acute load");
  // Nothing at all: no grid.
  return s.every((x) => x.v === "–") ? [] : s;
}
// The compact stats on Today (under the readiness ring): a 3 x 2 grid (6 across on wide screens), each cell a
// label, a dot (green good, orange worth a look, grey no verdict), the value and a tiny 2-week graph beside it.
// Each opens its part of the Readiness page. Recovery has no graph.
export function ReadyMini({ snap, base }: { snap: any; base: string }) {
  const s = miniStats(snap);
  if (!s.length) return null;
  return (
    <div class="rmini">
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
