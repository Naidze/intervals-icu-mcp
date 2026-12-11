// Readiness from Garmin: the tiles on Today and the Readiness page (/readiness) with Body Battery, sleep, HRV,
// stress, training load and training status. Drawn from the day's Garmin snapshot (garminready.js).

import { addDays } from "../util.js";
import { Hover } from "./graph.js";
import { trainPage } from "./layout.js";
import { FOCUS_TARGET } from "./garminready.js";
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
const hrvWord = (h: any) => cap(String(h?.status || "").replace(/_/g, " ")) || (h?.lo && h.last < h.lo ? "Below baseline" : "");
const STAGES = ["deep", "light", "rem", "awake"] as const;

// ---------- small graphs for the tiles ----------
function Spark({ vals, cls = "" }: { vals: (number | null)[]; cls?: string }) {
  const v = vals.filter((x) => x != null);
  if (v.length < 2) return null;
  const lo = Math.min(...v), hi = Math.max(...v), w = 120, h = 34;
  const pts = vals.map((x, i) => (x == null ? null : `${r1((i / (vals.length - 1)) * w)},${r1(3 + (1 - (x - lo) / (hi - lo || 1)) * (h - 6))}`)).filter(Boolean);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} class="spark" preserveAspectRatio="none" aria-hidden="true">
      <polyline points={pts.join(" ")} class={`sparkline ${cls}`} />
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
  const link = (id: string) => (here ? `#${id}` : `${base}/readiness#${id}`);
  const t: [string, string, unknown, string, Child][] = [];
  if (snap.bb) t.push(["bb", "Body Battery", snap.bb.high ?? snap.bb.now, [`low ${snap.bb.low}`, snap.bb.overnight != null ? `+${snap.bb.overnight} night` : null].filter(Boolean).join(" · "), <Spark vals={snap.bb.points.map((p: any) => p[1])} cls="bbs" />]);
  if (snap.sleep) t.push(["sleep", "Sleep", snap.sleep.score ?? "–", snap.sleep.lastNight ? hm(snap.sleep.secs / 60) : `last ${dShort(snap.sleep.d)}`, <StageBar n={snap.sleep} cls="mini" />]);
  if (snap.hrv) t.push(["hrv", "HRV", `${snap.hrv.last} ms`, snap.hrv.d >= addDays(snap.date, -1) ? hrvWord(snap.hrv) || "Last night" : `last ${dShort(snap.hrv.d)}`, <Spark vals={snap.hrv.nights.slice(-14).map((n: any) => n[1])} cls="hrvs" />]);
  if (snap.rhr) t.push(["rhr", "Resting HR", `${snap.rhr.now} bpm`, snap.rhr.d !== snap.date ? `last ${dShort(snap.rhr.d)}` : rhrWord(snap.rhr), <Spark vals={snap.rhr.days.slice(-14).map((d: any) => d[1])} cls="rhrs" />]);
  if (snap.load) t.push(["load", "Acute load", snap.load.acute, loadWord(snap.load), <Spark vals={snap.load.days.slice(-14).map((d: any) => d[1])} cls="lds" />]);
  if (snap.stress) t.push(["stress", "Stress", Math.round(snap.stress.roll), `${stressWord(snap.stress.roll)} · 3-day avg`, <Spark vals={snap.stress.days.map((d: any) => d[2])} cls="sts" />]);
  if (snap.status || snap.vo2) {
    const bits = [snap.vo2?.bike != null ? `VO2max ${Math.round(snap.vo2.bike)}` : snap.vo2?.run != null ? `VO2max ${Math.round(snap.vo2.run)}` : null, snap.recovery?.hours ? `rec. ${snap.recovery.hours} h` : null].filter(Boolean).join(" · ");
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
function BbChart({ bb }: { bb: any }) {
  const h = 150, span = 24 * 60;
  const x = (m: number) => (m / span) * W, y = (v: number) => h - 22 - (v / 100) * (h - 34);
  const pts = bb.points.map((p: number[]) => `${r1(x(p[0]))},${r1(y(p[1]))}`);
  const area = `M${r1(x(bb.points[0][0]))},${y(0)} L${pts.join(" L")} L${r1(x(bb.points[bb.points.length - 1][0]))},${y(0)} Z`;
  const sl = bb.sleep && bb.sleep[1] > 0 ? [Math.max(0, bb.sleep[0]), Math.min(span, bb.sleep[1])] : null;
  const acts = (bb.acts || []).filter((a: number[]) => a[1] > 0 && a[0] < span);
  // Hour labels every 6 h at whole local hours.
  const ticks: number[] = [];
  const firstH = Math.ceil(((bb.start / 60e3) % 1440) / 360) * 360 - ((bb.start / 60e3) % 1440);
  for (let m = firstH; m <= span; m += 360) ticks.push(m);
  const hov = bb.points.filter((_: any, i: number) => i % 2 === 0 || i === bb.points.length - 1).map((p: any) => ({ x: p[0] / span, t: clockAt(bb.start + p[0] * 60e3), r: [["Body Battery", String(p[1]), "z2"]] }));
  return (
    <Hover pts={hov}>
      <svg viewBox={`0 0 ${W} ${h}`} class="ch" role="img" aria-label="Body Battery over the last 24 hours">
        {sl ? (
          <>
            <rect x={r1(x(sl[0]))} y="4" width={r1(x(sl[1]) - x(sl[0]))} height={h - 26} class="sleepband" />
            <text x={r1(x(sl[0]) + 4)} y="16" class="ax">Sleep</text>
          </>
        ) : null}
        {acts.map((a: number[]) => (
          <rect x={r1(x(Math.max(0, a[0])))} y="4" width={r1(Math.max(2, x(Math.min(span, a[1])) - x(Math.max(0, a[0]))))} height={h - 26} class="actband" />
        ))}
        {[25, 50, 75].map((v) => <line x1="0" x2={W} y1={r1(y(v))} y2={r1(y(v))} class="gl" />)}
        <path d={area} class="bbarea" />
        <polyline points={pts.join(" ")} class="bbline" />
        {ticks.map((m) => (
          <text x={r1(Math.min(W - 8, Math.max(8, x(m))))} y={h - 4} class="ax" text-anchor="middle">{clockAt(bb.start + m * 60e3).slice(0, 2)}:00</text>
        ))}
      </svg>
    </Hover>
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
function SleepWeek({ nights }: { nights: any[] }) {
  const h = 130, n = nights.length, bw = Math.min(30, (W / n) * 0.6), gap = n > 1 ? (W - bw * n) / (n - 1) : 0;
  const max = Math.max(480, ...nights.map((x) => x.deep + x.light + x.rem + x.awake)) * 1.12;
  const y = (m: number) => (m / max) * (h - 22);
  const hov = nights.map((x, i) => ({ x: n > 1 ? (i * (bw + gap) + bw / 2) / W : 0.5, t: dShort(x.d), r: [["Score", x.score == null ? "–" : String(x.score), "z3"], ["Deep", hm(x.deep), "s-deep"], ["Light", hm(x.light), "s-light"], ["REM", hm(x.rem), "s-rem"], ["Awake", hm(x.awake), "s-awake"]] }));
  return (
    <Hover pts={hov}>
      <svg viewBox={`0 0 ${W} ${h}`} class="ch" role="img" aria-label="Sleep stages, last nights">
        {nights.map((x, i) => {
          let top = h - 18;
          const bars: Child[] = [];
          for (const k of STAGES) {
            const hh = y(x[k]);
            if (!hh) continue;
            top -= hh;
            bars.push(<rect x={r1(i * (bw + gap))} y={r1(top)} width={r1(bw)} height={r1(hh)} class={`f-${k}`} />);
          }
          const cx = r1(i * (bw + gap) + bw / 2);
          return (
            <>
              {bars}
              <text x={cx} y={h - 4} class="ax" text-anchor="middle">{dShort(x.d).slice(0, 2)}</text>
              {x.score != null ? <text x={cx} y={r1(top - 4)} class="ax" text-anchor="middle">{x.score}</text> : null}
            </>
          );
        })}
      </svg>
    </Hover>
  );
}
interface LineOpts { h?: number; band?: number[] | null; bandLabel?: string; cls?: string; avgCls?: string; label?: string; unit?: string; name?: string; avgName?: string }
function LineChart({ rows, h = 140, band = null, bandLabel = "", cls = "", avgCls = "", label = "", unit = "", name = "", avgName = "" }: { rows: any[] } & LineOpts) {
  // rows: [[date, value, avg?]]
  const vals = rows.flatMap((r) => [r[1], r[2]]).concat(band || []).filter((v) => v != null);
  const lo0 = Math.min(...vals), hi0 = Math.max(...vals), pad = (hi0 - lo0 || 10) * 0.15;
  const lo = lo0 - pad, hi = hi0 + pad, n = rows.length;
  const x = (i: number) => 8 + (n > 1 ? i / (n - 1) : 0.5) * (W - 16), y = (v: number) => 6 + (1 - (v - lo) / (hi - lo)) * (h - 28);
  const line = (k: number) => rows.map((r, i) => (r[k] == null ? null : `${r1(x(i))},${r1(y(r[k]))}`)).filter(Boolean).join(" ");
  const hov = rows.map((r, i) => ({ x: x(i) / W, t: dShort(r[0]), r: [[name, r[1] == null ? "–" : `${Math.round(r[1])}${unit}`, "z3"], ...(avgName && r[2] != null ? [[avgName, `${Math.round(r[2])}${unit}`, "z1"]] : [])] }));
  return (
    <Hover pts={hov}>
      <svg viewBox={`0 0 ${W} ${h}`} class="ch" role="img" aria-label={label}>
        {band ? (
          <>
            <rect x="0" y={r1(y(band[1]))} width={W} height={r1(y(band[0]) - y(band[1]))} class="okband" />
            <text x={W - 4} y={r1(y(band[1]) + 12)} class="ax" text-anchor="end">{bandLabel}</text>
          </>
        ) : null}
        {rows.some((r) => r[2] != null) ? <polyline points={line(2)} class={avgCls || "avgline"} /> : null}
        {cls === "dots" ? (
          rows.map((r, i) => (r[1] == null ? null : <circle cx={r1(x(i))} cy={r1(y(r[1]))} r={i === n - 1 ? 5 : 3} class={`dot${i === n - 1 ? " now" : ""}`} />))
        ) : (
          <>
            <polyline points={line(1)} class={cls} />
            <circle cx={r1(x(n - 1))} cy={r1(y(rows[n - 1][1]))} r="5" class="dot now" />
          </>
        )}
        <text x="8" y={h - 4} class="ax">{dShort(rows[0][0])}</text>
        <text x={W - 8} y={h - 4} class="ax" text-anchor="end">{dShort(rows[n - 1][0])}</text>
      </svg>
    </Hover>
  );
}
function StressChart({ days }: { days: any[] }) {
  const h = 120, n = days.length, bw = Math.min(18, (W / n) * 0.6), gap = n > 1 ? (W - bw * n) / (n - 1) : 0;
  const max = Math.max(60, ...days.map((d) => d[1])), y = (v: number) => (v / max) * (h - 24);
  const col = (v: number) => (v <= 25 ? "var(--z2)" : v <= 50 ? "var(--z4)" : "var(--z5)");
  const cx = (i: number) => i * (bw + gap) + bw / 2;
  const hov = days.map((d, i) => ({ x: cx(i) / W, t: dShort(d[0]), r: [["Day average", String(d[1]), "z2"], ["3-day average", String(Math.round(d[2])), "z1"]] }));
  return (
    <Hover pts={hov}>
      <svg viewBox={`0 0 ${W} ${h}`} class="ch" role="img" aria-label="Average stress per day">
        {days.map((d, i) => (
          <rect x={r1(i * (bw + gap))} y={r1(h - 20 - y(d[1]))} width={r1(bw)} height={r1(y(d[1]))} rx="3" fill={col(d[1])} opacity=".45" />
        ))}
        <polyline points={days.map((d, i) => `${r1(cx(i))},${r1(h - 20 - y(d[2]))}`).join(" ")} class="rollline" />
        <text x="0" y={h - 4} class="ax">{dShort(days[0][0])}</text>
        <text x={W} y={h - 4} class="ax" text-anchor="end">{dShort(days[n - 1][0])}</text>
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
  const cells: Child[] = [];
  if (snap.vo2?.bike != null) cells.push(<div><span>VO2max (bike)</span><b>{Math.round(snap.vo2.bike)}</b><Spark vals={(snap.vo2.trend || []).map((p: any) => p[1])} /></div>);
  if (snap.vo2?.run != null) cells.push(<div><span>VO2max (run)</span><b>{Math.round(snap.vo2.run)}</b></div>);
  if (snap.recovery) cells.push(<div><span>Recovery</span><b>{snap.recovery.hours ? `${snap.recovery.hours} h` : "Done"}</b>{snap.recovery.after ? <em>after {snap.recovery.after}</em> : null}</div>);
  if (snap.ftp?.w || athlete?.ftp) cells.push(<div><span>FTP</span><b>{snap.ftp?.w || athlete.ftp} W</b><em>{snap.ftp?.w ? "Garmin" : "Intervals.icu"}</em></div>);
  if (snap.hr?.lthr) cells.push(<div><span>LTHR</span><b>{snap.hr.lthr} bpm</b><em>Garmin</em></div>);
  return (
    <>
      {bb ? (
        <Sec id="bb" title="Body Battery" kv={<><b>{bb.now}</b> now · high {bb.high ?? "–"} · low {bb.low}{bb.overnight != null ? <> · <span class="gpos">+{bb.overnight}</span> overnight</> : null}</>}>
          <BbChart bb={bb} />
          <p class="note sm">The last 24 hours. Blue band = sleep{(bb.acts || []).length ? ", orange = activities" : ""}.</p>
        </Sec>
      ) : null}
      {sleep ? (
        <Sec id="sleep" title="Sleep" kv={<><b>{sleep.score ?? "–"}</b> {cap(sleep.quality || "")} · {hm(sleep.secs / 60)}{sleep.lastNight ? "" : ` · ${dShort(sleep.d)}`}{sleep.need ? ` · need ${hm(sleep.need)}` : ""}</>}>
          <SleepStages n={sleep} />
          {sleep.nights.length > 1 ? <><h4>Last {sleep.nights.length} nights</h4><SleepWeek nights={sleep.nights} /></> : null}
          <p class="note sm">Garmin shares each night's stage totals but not the stage-by-stage timeline.</p>
        </Sec>
      ) : null}
      {hrv ? (
        <Sec id="hrv" title="HRV status" kv={<><b>{hrvWord(hrv) || "–"}</b> · {hrv.d >= addDays(snap.date, -1) ? "last night" : dShort(hrv.d)} {hrv.last} ms{hrv.week ? ` · 7-day avg ${hrv.week} ms` : ""}</>}>
          <LineChart rows={hrv.nights} band={hrv.lo && hrv.hi ? [hrv.lo, hrv.hi] : null} bandLabel={`Baseline ${hrv.lo}–${hrv.hi} ms`} cls="dots" label="Overnight HRV, last 4 weeks" unit=" ms" name="Last night" avgName="7-day avg" />
          <p class="note sm">Dots = each night's average, dashed = 7-day average, green band = your baseline.</p>
        </Sec>
      ) : null}
      {snap.rhr ? (
        <Sec id="rhr" title="Resting HR" kv={<><b>{snap.rhr.now} bpm</b> · {snap.rhr.d !== snap.date ? dShort(snap.rhr.d) : rhrWord(snap.rhr)}</>}>
          <LineChart rows={snap.rhr.days} band={null} cls="dots" label="Resting heart rate, last 4 weeks" unit=" bpm" name="Resting HR" avgName="7-day avg" />
          <p class="note sm">Dots = each day's resting HR from Garmin, dashed = 7-day average. 4 bpm or more above your norm lowers Watts Next readiness.</p>
        </Sec>
      ) : null}
      {stress ? (
        <Sec id="stress" title="Stress" kv={<><b>{stressWord(stress.roll)}</b> · 3-day avg {Math.round(stress.roll)}</>}>
          <StressChart days={stress.days} />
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
      {snap.status || snap.vo2 || snap.hr || snap.recovery ? (
        <Sec id="status" title="Training status" kv={<b class="gpos">{snap.status?.label || "–"}</b>}>
          {snap.status ? <p class="note sm mt-0 mb-2">{snap.status.text}</p> : null}
          <div class="gstats">{cells}</div>
        </Sec>
      ) : null}
    </>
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
            {snap?.recovery?.hours ? ` · recovery done in ${snap.recovery.hours} h` : ""}
          </p>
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
      <ReadyTiles snap={snap} base={base} here />
    </div>
  ) : null;
  const q = url?.searchParams;
  const when = snap?.at ? new Date(snap.at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: athlete?.timezone || "UTC" }) : null;
  return trainPage(
    base,
    "Readiness",
    <>
      <p class="note mt-0 mb-1.5">
        <a href={`${base}/`}>‹ Today</a>
      </p>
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
    { active: "" }
  );
}

// ---------- PROTOTYPE: compact readiness stats on Today (variant picked by globalThis.__READY_MINI) ----------
// Each stat: id (Readiness page section), short + long label, value, unit, tone (good / bad / "" neutral).
export function miniStats(snap: any) {
  const s: { id: string; k: string; kl: string; v: string; u: string; t: string; g?: Child }[] = [];
  if (!snap) return s;
  if (snap.bb) { const v = snap.bb.high ?? snap.bb.now; s.push({ id: "bb", k: "Battery", kl: "Body Battery", v: String(v), u: "", t: v >= 60 ? "good" : v < 30 ? "bad" : "", g: <Spark vals={snap.bb.points.map((p: any) => p[1])} cls="bbs" /> }); }
  if (snap.hrv) { const st = String(snap.hrv.status || "").toLowerCase(); s.push({ id: "hrv", k: "HRV", kl: "HRV", v: String(snap.hrv.last), u: "ms", t: st === "balanced" ? "good" : st && st !== "balanced" ? "bad" : "", g: <Spark vals={snap.hrv.nights.slice(-14).map((n: any) => n[1])} cls="hrvs" /> }); }
  if (snap.rhr) { const d = snap.rhr.norm == null ? 0 : snap.rhr.now - snap.rhr.norm; s.push({ id: "rhr", k: "RHR", kl: "Resting HR", v: String(snap.rhr.now), u: "bpm", t: d >= 4 ? "bad" : snap.rhr.norm != null ? "good" : "", g: <Spark vals={snap.rhr.days.slice(-14).map((d: any) => d[1])} cls="rhrs" /> }); }
  if (snap.load) { const w = loadWord(snap.load); s.push({ id: "load", k: "Load", kl: "Acute load", v: String(snap.load.acute), u: "", t: w === "Optimal" ? "good" : w === "High" ? "bad" : "", g: <Spark vals={snap.load.days.slice(-14).map((d: any) => d[1])} cls="lds" /> }); }
  if (snap.stress) { const w = stressWord(snap.stress.roll); s.push({ id: "stress", k: "Stress", kl: "Stress", v: String(Math.round(snap.stress.roll)), u: "", t: w === "Low" ? "good" : w === "High" ? "bad" : "", g: <Spark vals={snap.stress.days.map((d: any) => d[2])} cls="sts" /> }); }
  if (snap.status?.label) { const k = snap.status.key; s.push({ id: "status", k: "", kl: "Status", v: snap.status.label, u: "", t: k === "productive" || k === "maintaining" ? "good" : k === "overreaching" || k === "unproductive" || k === "detraining" ? "bad" : "", g: <Spark vals={(snap.vo2?.trend || []).map((p: any) => p[1])} /> }); }
  return s;
}
export function ReadyMini({ snap, base, v }: { snap: any; base: string; v: string }) {
  const s = miniStats(snap);
  if (!s.length) return null;
  const link = (id: string) => `${base}/readiness#${id}`;
  // A: one line of six numbers, a small label with a coloured dot under each.
  if (v === "a")
    return (
      <div class="rmini-a">
        {s.map((x) => (
          <a href={link(x.id)} class={x.t}>
            <b>{x.v}</b>
            <span>
              <i></i>
              {x.k || x.kl}
            </span>
          </a>
        ))}
      </div>
    );
  // D: the grid with a tiny graph to the right of each value. E: the grid with a tiny graph under each value.
  if (v === "d" || v === "e")
    return (
      <div class={`rmini-b rmini-${v}`}>
        {s.map((x) => (
          <a href={link(x.id)} class={x.t}>
            <span>{x.kl}</span>
            <div class="rmv">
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
  // B: tiny 3 x 2 grid: label over value, no graphs.
  if (v === "b")
    return (
      <div class="rmini-b">
        {s.map((x) => (
          <a href={link(x.id)} class={x.t}>
            <span>{x.kl}</span>
            <b>
              <i></i>
              {x.v}
              {x.u ? <small> {x.u}</small> : null}
            </b>
          </a>
        ))}
      </div>
    );
  // C: a footer-style row: three short lines of stats (two each) on the left, Details on the right.
  const rows = [0, 2, 4].map((i) => s.slice(i, i + 2)).filter((r) => r.length);
  const line = (xs: typeof s) => (
    <span>
      {xs.map((x, i) => (
        <>
          {i ? <em> · </em> : null}
          <i class={x.t}></i>
          {x.k ? x.k + " " : ""}<b>{x.v}</b>
          {x.u ? " " + x.u : ""}
        </>
      ))}
    </span>
  );
  return (
    <div class="rmini-c">
      <div>
        {rows.map(line)}
      </div>
      <a class="btn ghost small" href={`${base}/readiness`}>
        Details
      </a>
    </div>
  );
}
