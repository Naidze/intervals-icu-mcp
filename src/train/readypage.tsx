// Readiness from Garmin: the compact stats on Today (ReadyMini), the tiles and the Readiness page (/readiness) with Body Battery, sleep, HRV,
// stress, training load and training status. Drawn from the day's Garmin snapshot (garminready.js).

import { addDays } from "../util.js";
import { Hover } from "./graph.js";
import { trainPage } from "./layout.js";
import { FOCUS_TARGET, hrvStatus } from "./garminready.js";
import { thresholdOffer } from "./garminthr.js";
import { NightRow, OfferCard, ReadyRing } from "./cards.js";
import { render, type Child } from "./jsx.js";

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

// "Normal", "+11 on your norm": today's resting HR against the 4 weeks before (readiness counts +4 and more).
const rhrWord = (r: any) => {
  if (r.norm == null) return "Today";
  const d = r.now - r.norm;
  return d >= 4 ? `+${d} on your ${r.norm}` : d <= -4 ? `${d} on your ${r.norm}` : `Normal · ${r.norm} avg`;
};
// The tiles on Today; each opens its part of the Readiness page.
export function ReadyTiles({ snap, base, here = false }: { snap: any; base: string; here?: boolean }) {
  if (!snap) return null;
  // Training status lives on Progress, so its tile opens Progress from anywhere.
  const link = (id: string) => (id === "status" ? `${base}/progress#status` : here ? `#${id}` : `${base}/readiness#${id}`);
  const t: [string, string, unknown, string, Child][] = [];
  if (snap.bb) t.push(["bb", "Body Battery", snap.bb.high ?? snap.bb.now, [`low ${snap.bb.low}`, snap.bb.overnight != null ? `+${snap.bb.overnight} night` : null].filter(Boolean).join(" · "), <Spark vals={snap.bb.points.map((p: any) => p[1])} cls="bbs" />]);
  if (snap.sleep) t.push(["sleep", "Sleep", snap.sleep.score ?? "–", snap.sleep.lastNight ? hm(snap.sleep.secs / 60) : `last ${dShort(snap.sleep.d)}`, <StageBar n={snap.sleep} cls="mini" />]);
  if (snap.hrv) t.push(["hrv", "HRV", `${snap.hrv.last} ms`, snap.hrv.d >= addDays(snap.date, -1) ? hrvWord(snap.hrv) || "Last night" : `last ${dShort(snap.hrv.d)}`, <Spark vals={byDay(snap.hrv.nights, snap.date)} cls="hrvs" />]);
  if (snap.rhr) t.push(["rhr", "Resting HR", `${snap.rhr.now} bpm`, snap.rhr.d !== snap.date ? `last ${dShort(snap.rhr.d)}` : rhrWord(snap.rhr), <Spark vals={byDay(snap.rhr.days, snap.date)} cls="rhrs" />]);
  if (snap.load) t.push(["load", "Acute load", snap.load.acute, loadWord(snap.load), <Spark vals={snap.load.days.slice(-14).map((d: any) => d[1])} cls="lds" />]);
  if (snap.stress) t.push(["stress", "Stress", Math.round(snap.stress.roll), `${stressWord(snap.stress.roll)} · 3-day avg`, <Spark vals={byDay(snap.stress.days, snap.date, 14, 2)} cls="sts" />]);
  if (snap.status || snap.vo2) {
    const bits = snap.vo2?.bike != null ? `VO2max ${Math.round(snap.vo2.bike)}` : snap.vo2?.run != null ? `VO2max ${Math.round(snap.vo2.run)}` : "";
    t.push(["status", "Status", snap.status?.label || "–", bits, <Spark vals={(snap.vo2?.trend || []).map((p: any) => p[1])} />]);
  }
  if (!t.length) return null;
  return (
    <div class="tiles">
      {t.map(([id, k, v, q, g]) => (
        <a class="tile" href={link(id)}>
          <span class="tk">{k}</span>
          <b>{String(v)}</b>
          <em>{q || ""}</em>
          {g}
        </a>
      ))}
    </div>
  );
}
/** The tiles as an HTML string. */
export const readyTiles = (snap: any, base: string, here = false) => render(<ReadyTiles snap={snap} base={base} here={here} />);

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
function BbChart({ bb }: { bb: any }) {
  const h = 160, span = 24 * 60, top = 24;
  const x = (m: number) => (m / span) * W, y = (v: number) => h - 22 - (v / 100) * (h - 22 - top);
  const clip = (e: number[]) => [Math.max(0, e[0]), Math.min(span, e[1])];
  const pts = bb.points.map((p: number[]) => `${r1(x(p[0]))},${r1(y(p[1]))}`);
  const area = `M${r1(x(bb.points[0][0]))},${y(0)} L${pts.join(" L")} L${r1(x(bb.points[bb.points.length - 1][0]))},${y(0)} Z`;
  // Events: Garmin's own (sleep, activities, stress, rest), each with its charge or drain. Older snapshots have
  // only the sleep window and the activity list's rides.
  const ev: any[] = (bb.ev || []).filter((e: any[]) => BB_EV[e[0]] && e[2] > 0 && e[1] < span);
  if (!ev.some((e) => e[0] === "sleep") && bb.sleep && bb.sleep[1] > 0) ev.push(["sleep", bb.sleep[0], bb.sleep[1], bb.overnight]);
  for (const a of bb.acts || []) if (a[1] > 0 && a[0] < span && !ev.some((e) => e[0] === "activity" && e[1] < a[1] && e[2] > a[0])) ev.push(["activity", a[0], a[1], null]);
  ev.sort((a, b) => a[1] - b[1]);
  // Labels over each band ("Sleep +65", "−13"), pushed apart so close ones don't overlap.
  let lastEnd = -Infinity;
  const labels = ev.map((e) => {
    const [s0, s1] = clip([e[1], e[2]]);
    const txt = e[0] === "sleep" || e[0] === "nap" ? `${BB_EV[e[0]][1]}${e[3] != null ? " " + signed(e[3]) : ""}` : e[3] ? signed(e[3]) : "";
    const w = txt.length * 6.2;
    let lx = Math.min(W - w - 2, Math.max(2, (x(s0) + x(s1)) / 2 - w / 2));
    if (lx < lastEnd + 4) lx = lastEnd + 4;
    if (txt) lastEnd = lx + w;
    return txt && lx + w <= W + 1 ? <text x={r1(lx)} y="14" class={`ax ev-${e[0]}`}>{txt}</text> : null;
  });
  // Hour labels every 6 h at whole local hours.
  const ticks: number[] = [];
  const firstH = Math.ceil(((bb.start / 60e3) % 1440) / 360) * 360 - ((bb.start / 60e3) % 1440);
  for (let m = firstH; m <= span; m += 360) ticks.push(m);
  // Hover: each of Garmin's points, and each event with its time and charge or drain.
  const hov = [
    ...bb.points.map((p: any) => ({ x: p[0] / span, t: clockAt(bb.start + p[0] * 60e3), r: [["Body Battery", String(p[1]), "z2"]] })),
    ...ev.map((e) => {
      const [s0, s1] = clip([e[1], e[2]]);
      return { x: (s0 + s1) / 2 / span, t: `${clockAt(bb.start + e[1] * 60e3)}–${clockAt(bb.start + e[2] * 60e3)}`, r: [[BB_EV[e[0]][1], e[3] != null ? signed(e[3]) : "–", BB_EV[e[0]][2]]] };
    }),
  ].sort((a, b) => a.x - b.x);
  return (
    <Hover pts={hov}>
      <svg viewBox={`0 0 ${W} ${h}`} class="ch" role="img" aria-label="Body Battery over the last 24 hours">
        {ev.map((e) => {
          const [s0, s1] = clip([e[1], e[2]]);
          return <rect x={r1(x(s0))} y={top - 4} width={r1(Math.max(2, x(s1) - x(s0)))} height={h - 22 - top + 4} class={BB_EV[e[0]][0]} />;
        })}
        {labels}
        {[25, 50, 75].map((v) => <line x1="0" x2={W} y1={r1(y(v))} y2={r1(y(v))} class="gl" />)}
        <path d={area} class="bbarea" />
        <polyline points={pts.join(" ")} class="bbline" />
        {bb.points.map((p: number[], i: number) => (i === 0 && bb.edge ? null : <circle cx={r1(x(p[0]))} cy={r1(y(p[1]))} r="2.5" class="bbdot" />))}
        {ticks.map((m) => (
          <text x={r1(Math.min(W - 8, Math.max(8, x(m))))} y={h - 4} class="ax" text-anchor="middle">{clockAt(bb.start + m * 60e3).slice(0, 2)}:00</text>
        ))}
      </svg>
    </Hover>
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

const Sec = ({ id, title, kv, children }: { id: string; title: string; kv: Child; children?: Child }) => (
  <section class="ds card" id={id}>
    <div class="dh">
      <h3>{title}</h3>
      <span class="kv">{kv}</span>
    </div>
    {children}
  </section>
);

function Sections({ snap, athlete, base, fetched }: { snap: any; athlete: any; base: string; fetched: boolean }) {
  if (!snap)
    return (
      <div class="card">
        <p class="note m-0">
          {fetched ? "Garmin didn't answer just now. Try again in a minute." : "No Garmin data yet today."} Add your Garmin key in <a href={`${base}/settings#garmin`}>Settings</a> if you haven't.
        </p>
      </div>
    );
  const { bb, sleep, hrv, stress, load } = snap;
  return (
    <>
      {bb ? (
        <Sec id="bb" title="Body Battery" kv={<><b>{bb.now}</b> now · high {bb.high ?? "–"} · low {bb.low}{bb.overnight != null ? <> · <span class="gpos">+{bb.overnight}</span> overnight</> : null}</>}>
          <BbChart bb={bb} />
          <p class="note sm">The last 24 hours. Dots are Garmin's readings: it shares only these key points, not the minute-by-minute curve from its app. <BbKey bb={bb} /></p>
        </Sec>
      ) : null}
      {sleep ? (
        <Sec id="sleep" title="Sleep" kv={<><b>{sleep.score ?? "–"}</b> {cap(sleep.quality || "")} · {hm(sleep.secs / 60)}{sleep.lastNight ? "" : ` · ${dShort(sleep.d)}`}{sleep.need ? ` · need ${hm(sleep.need)}` : ""}</>}>
          <SleepStages n={sleep} />
          {sleep.nights.length ? <><h4>Last 7 nights</h4><SleepWeek nights={sleep.nights} to={snap.date} /></> : null}
          <p class="note sm">Bar height = hours in bed by stage, number on top = that night's sleep score (a long night can still score lower). Garmin shares each night's stage totals but not the stage-by-stage timeline.</p>
        </Sec>
      ) : null}
      {hrv ? (
        <Sec id="hrv" title="HRV status" kv={<><b>{hrvWord(hrv) || "No status"}</b> · {hrv.d >= addDays(snap.date, -1) ? "last night" : dShort(hrv.d)} {hrv.last} ms{hrv.week ? ` · 7-day avg ${hrv.week} ms` : ""}</>}>
          <LineChart rows={hrv.nights} band={hrv.lo && hrv.hi ? [hrv.lo, hrv.hi] : null} bandLabel={`Baseline ${hrv.lo}–${hrv.hi} ms`} cls="dots" to={snap.date} label="Overnight HRV, last 4 weeks" unit=" ms" name="Last night" avgName="7-day avg" />
          <p class="note sm">Dots = each night's average, dashed = 7-day average, green band = your baseline.{hrvWord(hrv) ? "" : " Garmin gives no status until it has enough recent nights."}</p>
        </Sec>
      ) : null}
      {snap.rhr ? (
        <Sec id="rhr" title="Resting HR" kv={<><b>{snap.rhr.now} bpm</b> · {snap.rhr.d !== snap.date ? dShort(snap.rhr.d) : rhrWord(snap.rhr)}</>}>
          <LineChart rows={snap.rhr.days} band={null} cls="dots" to={snap.date} label="Resting heart rate, last 4 weeks" unit=" bpm" name="Resting HR" avgName="7-day avg" />
          <p class="note sm">Dots = each day's resting HR from Garmin, dashed = 7-day average. 4 bpm or more above your norm lowers Watts Next readiness.</p>
        </Sec>
      ) : null}
      {stress ? (
        <Sec id="stress" title="Stress" kv={<><b>{stressWord(stress.roll)}</b> · 3-day avg {Math.round(stress.roll)}</>}>
          <StressChart days={stress.days} to={snap.date} />
          <p class="note sm">Bars = average stress each day, line = 3-day rolling average. It only lowers readiness when it stays high.</p>
        </Sec>
      ) : null}
      {load ? (
        <Sec id="load" title="Acute load" kv={<><b>{load.acute}</b> {loadWord(load)}</>}>
          <LineChart rows={load.days.map((d: any) => [d[0], d[1]])} h={130} band={load.hi ? [load.lo, load.hi] : null} bandLabel={`Optimal ${load.lo}–${load.hi}`} cls="loadline" label="Acute load, 4 weeks" name="Acute load" />
          <h4>Load focus · 4 weeks</h4>
          <FocusBars f={load.focus} />
        </Sec>
      ) : null}
    </>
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

// Recovery time as a small pill at the top of Readiness (Today's Recovery cell links here).
function Recovery({ snap }: { snap: any }) {
  const rc = snap?.recovery;
  if (!rc) return null;
  const h = rc.hours || 0;
  return (
    <p class={`recov ${h <= 12 ? "good" : h >= 24 ? "bad" : ""}`} id="recovery">
      <i></i>
      <span>
        Recovery <b>{h ? `${h} h left` : "done"}</b>
        {rc.after ? ` · after ${rc.after}` : ""}
      </span>
    </p>
  );
}

// The Readiness page.
export function readinessPage({ base, athlete, url }: { base: string; athlete: any; url?: URL }, plan: any, snap: any, today: string, { fetched = false }: any = {}) {
  const r = plan?.readiness?.date === today ? plan.readiness : null;
  const head = r ? (
    <div class="card ready">
      <div class="rhead">
        <ReadyRing score={r.score} />
        <div>
          <h2>{BAND_WORD[r.band]}</h2>
          <p class="note m-0">
            {r.source === "garmin" ? "Garmin-style readiness" : "Watts Next readiness"}
          </p>
          <Recovery snap={snap} />
        </div>
      </div>
      {r.reasons?.length ? (
        <ul class="why">
          {r.reasons.map((x: any) => (
            <li class={x.delta < 0 ? "neg" : "pos"}>{x.text}</li>
          ))}
        </ul>
      ) : null}
      <NightRow r={r} base={base} back="readiness" />
      <ReadyTiles snap={snap} base={base} here />
    </div>
  ) : snap ? (
    <div class="card ready">
      <Recovery snap={snap} />
      <ReadyTiles snap={snap} base={base} here />
    </div>
  ) : null;
  const q = url?.searchParams;
  const when = snap?.at ? new Date(snap.at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: athlete?.timezone || "UTC" }) : null;
  return trainPage(
    base,
    "Readiness",
    <>
      <h1>Readiness</h1>
      <p class="sub">
        {dShort(today)} · from your Garmin data{when ? ` · updated ${when}` : ""}
      </p>
      {head}
      <OfferCard base={base} items={thresholdOffer(snap, athlete)} back="readiness" done={q?.get("thr")} err={q?.get("threrr")} />
      <div class="dgrid">
        <Sections snap={snap} athlete={athlete} base={base} fetched={fetched} />
      </div>
      <p class="note sm mt-4">{SRC}</p>
    </>,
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
