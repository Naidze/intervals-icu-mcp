// Graph of a workout as inline SVG (power for rides, pace for runs), plus the step list under it.
// The functions take `u`: the units from sport.js unitsFor(sport, thresholds), or a plain FTP number for a ride.
// Blocks are coloured by zone through CSS classes z1..z7 (colours live in the page CSS, so dark mode works).

import { render, type Child } from "../../jsx.js";
import { asUnits, fmtPace, sportOf, unitsFor } from "./sport.js";
import { cadenceOf, flatten, joinSteps } from "./workouts.js";
import { alignRide, type Piece } from "./score.js";
import type { StepLine } from "../phone/apptypes.js";
import type { Step, Workout } from "../../types.js";

export const watts = (p: number, ftp: number | null | undefined): number | null =>
  ftp ? Math.round((p * ftp) / 100) : null;

// 9' for whole minutes, 30" for seconds, 1'30" for mixed.
export function shortDur(s: number): string {
  const m = Math.floor(s / 60),
    r = s % 60;
  return m && r ? `${m}'${r}"` : m ? `${m}'` : `${r}"`;
}
// "54 min", "1 h 30", "2 h"
export function longDur(s: number): string {
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min`;
  return m % 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}` : `${m / 60} h`;
}
// "12:30" (minutes:seconds into the workout), "1:05:00" past an hour.
const clock = (s: number) => {
  s = Math.round(s);
  const h = Math.floor(s / 3600),
    m = Math.floor((s % 3600) / 60),
    r = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${r}` : `${m}:${r}`;
};
const stepDur = (s: any) => (s < 60 ? `${s} s` : s % 60 ? `${shortDur(s)}` : `${s / 60} min`);

const segZone = (s: any, u: any) => u.zoneOf(s.p != null ? s.p : (s.from + s.to) / 2);

// Header summary, e.g. "54 min · 27 min at 200 W", "50 min · 30 min at 4:25/km" or "62 min · 15 min of work".
export function summaryLine(w: Partial<Workout>, thr: any) {
  const u = thr && typeof thr === "object" && thr.zoneOf ? thr : unitsFor(sportOf(w), thr);
  const work = flatten(joinSteps(w.steps!, u)).filter((s: any) => s.p != null && s.p > u.work);
  const workSecs = work.reduce((a: any, s: any) => a + s.d, 0);
  if (!workSecs) return longDur(w.duration!);
  const ps = new Set(work.map((s: any) => s.p));
  const at = ps.size === 1 ? ` at ${u.at(work[0].p, work[0].d) || `${work[0].p}%`}` : " of work";
  return `${longDur(w.duration!)} · ${longDur(workSecs)}${at}`;
}

// Hover (or tap) on a chart: a guide line and a tooltip with the values at that point.
// pts: [{ x: 0-1 across the chart, t: title, r: [[name, value, swatch class]] }]
export const Hover = ({ pts, children }: { pts: unknown[]; children?: Child }) => (
  <div class="hov" data-pts={JSON.stringify(pts)}>
    <div class="hov-line" hidden></div>
    <div class="hov-tip" hidden></div>
    {children}
  </div>
);

export const HOVER_JS = `
window.wnHover = function () {
  document.querySelectorAll(".hov").forEach(function (w) {
    if (w.dataset.on) return;
    w.dataset.on = "1";
    var pts = JSON.parse(w.dataset.pts || "[]"),
      line = w.querySelector(".hov-line"),
      tip = w.querySelector(".hov-tip"),
      svg = w.querySelector("svg,.plot");
    if (!pts.length || !svg) return;
    function show(e) {
      var b = svg.getBoundingClientRect(),
        f = (e.clientX - b.left) / b.width,
        best = 0;
      if (pts[0].until != null) {
        while (best + 1 < pts.length && f >= pts[best].until) best++;
      } else for (var i = 1; i < pts.length; i++) if (Math.abs(pts[i].x - f) < Math.abs(pts[best].x - f)) best = i;
      var p = pts[best],
        px = p.x * b.width,
        wb = w.getBoundingClientRect();
      line.hidden = false;
      line.style.left = b.left - wb.left + px + "px";
      tip.innerHTML = "";
      var h = document.createElement("b");
      h.textContent = p.t;
      tip.appendChild(h);
      p.r.forEach(function (r) {
        var d = document.createElement("div"),
          s = document.createElement("i");
        s.className = "sw " + r[2];
        d.appendChild(s);
        d.appendChild(document.createTextNode(r[0] + ": "));
        var v = document.createElement("b");
        v.textContent = r[1];
        d.appendChild(v);
        tip.appendChild(d);
      });
      tip.hidden = false;
      var tw = tip.offsetWidth,
        l = b.left - wb.left + px + 12;
      if (l + tw > wb.width) l = b.left - wb.left + px - tw - 12;
      tip.style.left = Math.max(0, l) + "px";
    }
    function hide() {
      line.hidden = true;
      tip.hidden = true;
    }
    w.addEventListener("pointermove", show);
    w.addEventListener("pointerdown", show);
    w.addEventListener("pointerleave", function (e) {
      if (e.pointerType === "mouse") hide();
    });
    document.addEventListener("pointerdown", function (e) {
      if (!w.contains(e.target)) hide();
    });
  });
};
window.wnHover();
`;

type RideTrace = { step: number; ftp?: number; w?: number[]; h?: number[]; v?: number[] };
// The ride without its pauses: a half-minute with no power and no heart rate was stopped (auto-pause at lights,
// a café): the trace runs on the clock, so a pause is a row of empty half-minutes. Leaving them out lines the
// riding up with the workout's steps, and what's left of the plan shows as not ridden. Without heart rate a
// pause can't be told from coasting, so the trace is kept as it is.
// The tail is trimmed too: the last couple of minutes of a ride where you'd stopped pedalling (under a quarter of
// FTP) but hadn't pressed stop yet would otherwise draw the line diving to 0 at the end of the cool-down.
const TAIL_MAX = 4; // half-minutes
function trimTail<T extends RideTrace>(ride: T): T {
  const w = ride.w!,
    low = 0.25 * (ride.ftp || 0);
  if (!low) return ride;
  let n = w.length;
  while (n > 0 && w.length - n < TAIL_MAX && w[n - 1] < low) n--;
  if (n === w.length || !w.slice(0, n).some((v) => v >= low)) return ride;
  return { ...ride, w: w.slice(0, n), ...(ride.h?.length === w.length ? { h: ride.h.slice(0, n) } : {}) };
}
export function movingRide<T extends RideTrace | null | undefined>(ride: T): T {
  if (ride?.w?.length) ride = trimTail(ride) as T;
  // A run has its speed instead of power.
  if (!ride?.w?.length && ride?.v?.length && ride.h?.length === ride.v.length) {
    const { v, h } = ride;
    const keep = v.map((x, i) => x > 0 || h[i] > 0);
    return keep.every(Boolean) ? ride : { ...ride, v: v.filter((_, i) => keep[i]), h: h.filter((_, i) => keep[i]) };
  }
  const w = ride?.w,
    h = ride?.h;
  if (!w?.length || h?.length !== w.length) return ride;
  const keep = w.map((v, i) => v > 0 || h[i] > 0);
  if (keep.every(Boolean)) return ride;
  return { ...ride!, w: w.filter((_, i) => keep[i]), h: h.filter((_, i) => keep[i]) };
}

// The plan lined up with a ride's 30 s power trace (score.ts alignRide), [] without power. Pauses left out.
export function alignTrace(steps: Step[] | undefined, trace: RideTrace | null | undefined) {
  const ride = movingRide(trace);
  if (!steps?.length || !ride?.w?.length || !ride.ftp) return [];
  const sec: number[] = [];
  for (const v of ride.w) for (let k = 0; k < ride.step; k++) sec.push(Number.isFinite(v) ? v : 0);
  return alignRide(steps, sec, ride.ftp, ride.step);
}

// Speeds (m/s, 0 = stopped or no signal) drawn on a scale of their own, faster is higher: from the slowest to the
// fastest half-minute with a little room. A stop or a few steps' walk doesn't squash the rest: the scale never goes
// below half the usual speed. Null with fewer than two readings.
export function paceScale(speeds: number[] | null | undefined) {
  const vals = (speeds || []).filter((v) => v > 0).sort((a, b) => a - b);
  if (vals.length < 2) return null;
  const slow = Math.max(vals[0], vals[Math.floor(vals.length / 2)] / 2),
    fast = vals[vals.length - 1];
  const room = Math.max(0.1, (fast - slow) * 0.12);
  return { lo: slow - room, hi: fast + room };
}
const paceText = (speed: number) => fmtPace(1000 / speed);

interface GraphOpts {
  compact?: boolean;
  hero?: string;
  ride?: RideTrace | null;
  sport?: string;
  /** Numbered markers above the steps where something happened (the ride debrief): seg = index of the flattened step, at = where in it (0-1, default the middle). */
  pins?: { seg: number; at?: number; n: number; tone: string }[];
}

// compact: small sparkline for cards (no axes or labels).
// hero: the big full-width graph on Today, no axes, blocks that fade out towards the bottom. The CSS sets its height, so
// the drawing stretches and its labels are HTML on top. The value is a prefix for the gradient ids, unique on the page.
// ride: optional { step, ftp, w: [watts every `step` s], h: [bpm every `step` s] }: power drawn as a line over the
// plan (in % of the ride's FTP), heart rate as a second line on its own scale. A run has v: [m/s] instead of w: its pace
// is drawn over the plan in % of threshold pace, or on its own scale when the rider has no threshold pace.
export function PowerGraph({
  steps,
  units,
  compact = false,
  hero,
  ride = null,
  sport = "ride",
  pins = [],
}: { steps: Step[]; units: any } & GraphOpts) {
  ride = movingRide(ride);
  const u = asUnits(units, sport);
  // By heart rate a block is as tall as the top of its zone: a line that stays just under it is on target.
  // Pins count the steps as planned, so a graph with pins keeps them all.
  const segs = flatten(pins.length ? steps : joinSteps(steps, u))
    .filter((s: any) => s.d > 0)
    .map((s: any) => (u.zoneTop && s.p != null ? { ...s, p: u.zoneTop(s.p, s.d) } : s));
  const rp = !u.zoneTop && ride?.w?.length && ride.ftp ? ride.w.map((v) => (v / ride.ftp!) * 100) : null;
  const rv = !rp && u.sport === "run" && ride?.v?.some((v) => v > 0) ? ride.v : null;
  const thrSpeed: number | null = rv ? u.meters?.(1, 100) || null : null;
  const rstep = ride?.step || 30;
  // With a power trace, the plan is lined up with the ride: each step drawn where it was ridden, the parts nobody
  // rode dimmed in place (score.ts alignRide). The x axis then runs through the plan as ridden, not the clock.
  const pieces: (Piece & { g0: number; g1: number })[] = [];
  let total = 0;
  const aligned = !!(rp && !compact && u.sport !== "run" && segs.length);
  if (aligned) {
    for (const p of alignTrace(steps, ride)) {
      const len = "skip" in p ? p.skip : p.b - p.a;
      pieces.push({ ...p, g0: total, g1: total + len });
      total += len;
    }
  } else {
    segs.forEach((s: any, i: number) => {
      pieces.push({ seg: i, f0: 0, f1: 1, a: total, b: total + s.d, g0: total, g1: total + s.d });
      total += s.d;
    });
    total = Math.max(
      total,
      rp ? rp.length * rstep : 0,
      rv ? rv.length * rstep : 0,
      ride?.h?.length ? ride.h.length * rstep : 0,
    );
  }
  total = total || 1;
  // ride second -> graph time (null where the ride isn't on the graph)
  const toG = (t: number): number | null => {
    if (!aligned) return t;
    for (const p of pieces) if (!("skip" in p) && t >= p.a && t < p.b) return p.g0 + (t - p.a);
    return null;
  };
  const maxP = Math.max(
    100,
    ...segs.map((s: any) => (s.p != null ? s.p : Math.max(s.from, s.to))),
    ...(rp ? [Math.min(160, Math.max(...rp))] : []),
    ...(rv && thrSpeed ? [Math.min(160, (Math.max(...rv) / thrSpeed) * 100)] : []),
  );
  const yMax = compact ? Math.max(115, maxP) : Math.ceil((maxP + 12) / 10) * 10;
  // Pins sit in a row of their own above the graph, so they never cover a step's watts (in HTML on the hero graph).
  const pinRow = pins.length && !compact && !hero ? 34 : 0;
  const W = compact ? 300 : hero ? 1000 : 640,
    H = compact ? 64 : hero ? 300 : 230 + pinRow;
  const run = u.sport === "run";
  const bare = compact || !!hero;
  const L = bare ? 0 : 48,
    Rm = bare ? 0 : 10,
    T = compact ? 2 : hero ? 34 : (run && u.ref ? 44 : 28) + pinRow,
    B = bare ? 0 : 40;
  const pw = W - L - Rm,
    ph = H - T - B;
  const x = (t: number) => L + (t / total) * pw;
  const y = (p: number) => T + ph - (p / yMax) * ph;
  const f = (v: number) => Math.round(v * 10) / 10;

  const shapes: Child[] = [],
    labels: Child[] = [];
  const tags: Child[] = [],
    used = new Set<number>();
  const tagged = new Set<string>();
  const pctAt = (s: any, fr: number) => (s.p != null ? s.p : s.from + (s.to - s.from) * fr);
  for (const pc of pieces) {
    const s: any = segs[pc.seg];
    if (!s) continue; // riding outside the plan: no block
    const x0 = x(pc.g0),
      x1 = x(pc.g1),
      z = segZone(s, u);
    const skip = "skip" in pc;
    const cls = `z${z}${skip ? " gskip" : ""}`;
    const fill = hero ? `fill:url(#${hero}${z})` : undefined;
    if (hero) {
      used.add(z);
      // Each target once, where it first comes up: the reps after it are the same.
      const tag = s.p != null && !skip && s.p > u.work ? u.tag(s.p, s.d) : null;
      if (tag && !tagged.has(tag))
        (tags.push(<span style={`left:${f(Math.min(88, (x0 / W) * 100))}%;top:${f((y(s.p) / H) * 100)}%`}>{tag}</span>),
          tagged.add(tag));
    }
    if (s.p != null) {
      shapes.push(
        <rect
          class={cls}
          style={fill}
          x={f(x0)}
          y={f(y(s.p))}
          width={f(Math.max(x1 - x0 - (compact ? 0 : 0.6), 0.6))}
          height={f(y(0) - y(s.p))}
        />,
      );
      if (!bare && !skip && s.p > u.work && x1 - x0 >= 26) {
        const cx = f((x0 + x1) / 2);
        const rode = pc.g1 - pc.g0;
        const part = aligned && rode < s.d - 30;
        if (u.tag(s.p, s.d))
          labels.push(
            <text class="gw" x={cx} y={f(y(s.p) - 6)}>
              {u.tag(s.p, s.d)}
            </text>,
          );
        if (y(0) - y(s.p) > 30)
          labels.push(
            <text class="gd" x={cx} y={f((y(s.p) + y(0)) / 2 + 4)}>
              {part
                ? `${s.d >= 120 ? Math.round(rode / 60) : shortDur(rode).replace(/["']$/, "")}/${shortDur(s.d)}`
                : shortDur(s.d)}
            </text>,
          );
      }
    } else {
      const p0 = pctAt(s, pc.f0),
        p1 = pctAt(s, pc.f1);
      shapes.push(
        <polygon
          class={cls}
          style={fill}
          points={`${f(x0)},${f(y(0))} ${f(x0)},${f(y(p0))} ${f(x1)},${f(y(p1))} ${f(x1)},${f(y(0))}`}
        />,
      );
    }
  }

  // A ramp has a new target every minute: only the first and the last are named.
  if (tags.length > 4) tags.splice(1, tags.length - 2);

  // An easy workout has no hard step to name: its longest steady one gets the label.
  if (hero && !tags.length) {
    const main = pieces
      .filter((p) => !("skip" in p) && segs[p.seg]?.p != null)
      .sort((a, b) => b.g1 - b.g0 - (a.g1 - a.g0))[0];
    const s: any = main && segs[main.seg];
    const tag = s && u.tag(s.p, s.d);
    if (tag)
      tags.push(
        <span style={`left:${f(Math.min(88, (x(main.g0) / W) * 100))}%;top:${f((y(s.p) / H) * 100)}%`}>{tag}</span>,
      );
  }

  // Where each pin's moment is on the graph; pins of parts that aren't drawn are left out.
  const pinned = compact
    ? []
    : pins.flatMap((pin) => {
        const pc = pieces.filter((p) => p.seg === pin.seg && !("skip" in p));
        const s: any = segs[pin.seg];
        return pc.length && s
          ? [{ ...pin, s, x: x(pc[0].g0 + (pc[pc.length - 1].g1 - pc[0].g0) * (pin.at ?? 0.5)) }]
          : [];
      });
  // Pins on neighbouring or shared steps stand side by side, at least `gap` apart and never past the right edge.
  const spread = (gap: number, edge: number) => {
    const at = pinned.map((p) => p.x);
    for (let i = 0; i < at.length; i++) at[i] = Math.max(edge, at[i], i ? at[i - 1] + gap : 0);
    for (let i = at.length - 1; i >= 0; i--)
      at[i] = Math.min(at[i], i < at.length - 1 ? at[i + 1] - gap : W - Rm - edge);
    return at.map(f);
  };
  if (pinRow) {
    const at = spread(32, L + 14);
    pinned.forEach(({ s, n, tone, x: px }, i) => {
      const top = y(s.p != null ? s.p : Math.max(s.from, s.to)) - (s.p > u.work ? 24 : 4);
      if (top > 34) labels.push(<line class="gpinl" x1={at[i]} y1={30} x2={f(px)} y2={f(top)} />);
      labels.push(<circle class={`gpin ${tone}`} cx={at[i]} cy={16} r={14} />);
      labels.push(
        <text class="gpint" x={at[i]} y={16} dy="0.35em">
          {n}
        </text>,
      );
    });
  }

  // A trace drawn through toG: the line breaks where the ride leaves the graph or a skipped part sits between.
  // bridge: readings that fail ok() (heart rate 0 = paused or no signal) are stepped over, the line joined across them.
  const line = (vals: number[], yv: (v: number) => number, ok: (v: number) => boolean, cls: string, bridge = false) => {
    const runs: string[][] = [[]];
    let last: number | null = null,
      lastI = 0;
    vals.forEach((v, i) => {
      const g = toG((i + 0.5) * rstep);
      if (bridge && g != null && !ok(v)) return;
      if (g == null || !ok(v) || (last != null && g - last > (i - lastI) * rstep + rstep * 0.5)) {
        if (runs[runs.length - 1].length) runs.push([]);
        if (g == null || !ok(v)) {
          last = null;
          return;
        }
      }
      runs[runs.length - 1].push(`${f(x(g))},${f(yv(v))}`);
      last = g;
      lastI = i;
    });
    for (const r of runs) if (r.length > 1) shapes.push(<polyline class={cls} points={r.join(" ")} />);
  };
  if (rp) {
    if (aligned)
      line(
        rp,
        (p) => y(Math.min(p, yMax)),
        (p) => Number.isFinite(p),
        "gride",
      );
    else
      shapes.push(
        <polyline
          class="gride"
          points={rp.map((p, i) => `${f(x((i + 0.5) * rstep))},${f(y(Math.min(p, yMax)))}`).join(" ")}
        />,
      );
  }
  if (rv) {
    const own = thrSpeed ? null : paceScale(rv);
    const yv = thrSpeed
      ? (v: number) => y(Math.min((v / thrSpeed) * 100, yMax))
      : own
        ? (v: number) => T + ph - ((Math.max(v, own.lo) - own.lo) / (own.hi - own.lo)) * ph
        : null;
    if (yv) line(rv, yv, (v) => v > 0, "gride", true);
  }
  // Heart rate on its own scale (bpm, labelled on the right): from a little under the lowest to a little over
  // the highest reading, so the line uses the graph's height. Gaps (0: paused, no signal) are joined over.
  const hrs = ride?.h?.length ? ride.h : null;
  const hrAxis: Child[] = [];
  if (hrs) {
    const vals = hrs.filter((v) => v > 0);
    if (vals.length > 1 && u.hrP)
      line(
        hrs,
        (v) => y(Math.min(u.hrP(v), yMax)),
        (v) => v > 0,
        "ghr",
        true,
      );
    else if (vals.length > 1) {
      const lo = Math.max(30, Math.floor((Math.min(...vals) - 10) / 10) * 10),
        hi = Math.ceil((Math.max(...vals) + 5) / 10) * 10;
      const yh = (v: number) => T + ph - ((v - lo) / (hi - lo)) * ph;
      line(hrs, yh, (v) => v > 0, "ghr", true);
      if (!bare)
        for (const v of [lo, hi])
          hrAxis.push(
            <text class="ghrl" x={W - Rm} y={f(yh(v) + (v === lo ? -4 : 12))}>
              {v} bpm
            </text>,
          );
    }
  }
  const label = u.sport === "run" ? "Pace" : u.zoneTop ? "Heart rate" : "Power";
  if (compact) {
    return (
      <svg
        class="graph compact"
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={`${label} profile`}
      >
        {shapes}
      </svg>
    );
  }

  const axes: Child[] = [];
  if (u.zoneMarks)
    for (const m of u.zoneMarks)
      m.p < yMax - 3 &&
        axes.push(
          <text class="gy" x={L - 6} y={f(y(m.p) + 4)}>
            {m.name}
          </text>,
        );
  else
    for (const p of [0, 50, 100])
      axes.push(
        <text class="gy" x={L - 6} y={f(y(p) + 4)}>
          {p}%
        </text>,
      );
  axes.push(<line class="gftp" x1={L} x2={W - Rm} y1={f(y(100))} y2={f(y(100))} />);
  // A run's work blocks sit right at the line with their paces above it, so its label goes in the top margin.
  if (u.ref)
    axes.push(
      <text class="gftpl" x={W - Rm} y={run ? 16 : f(y(100) - 5)}>
        {u.ref}
      </text>,
    );
  const mins = total / 60;
  const tick = [5, 10, 15, 20, 30, 60].find((s) => mins / s <= 8) || 60;
  for (let m = 0; m <= mins + 0.01; m += tick)
    axes.push(
      <text class="gx" x={f(x(m * 60))} y={H - B + 22}>
        {m}
      </text>,
    );
  axes.push(
    <text class="gx" x={W - Rm} y={H - 2} text-anchor="end">
      min
    </text>,
  );
  axes.push(<line class="gbase" x1={L} x2={W - Rm} y1={f(y(0))} y2={f(y(0))} />);

  // Hover points: every 30 s of a ride (its trace step), or every minute of a planned workout; a skipped part
  // says so, with the plan's target.
  const step = rp || rv || hrs ? rstep : total > 5400 ? 60 : 30;
  const pts = [];
  const name = (s: any) => s.label || u.zones[segZone(s, u) - 1].name;
  const planRow = (s: any, fr: number) => {
    const pct = Math.round(pctAt(s, fr));
    if (u.pct)
      return [
        "Plan",
        u.at(pct, s.d) === "By feel" ? "Hard, by feel" : `${u.pct(pct, s.d)} · ${u.at(pct, s.d)}`,
        `z${u.zoneOf(pct)}`,
      ];
    return ["Plan", u.at(pct) ? `${u.at(pct)} (${pct}%)` : `${pct}%`, `z${u.zoneOf(pct)}`];
  };
  for (const pc of pieces) {
    const s: any = segs[pc.seg];
    const len = pc.g1 - pc.g0;
    const by = "skip" in pc ? 60 : step;
    for (let k = 0; k < len; k += by) {
      const mid = Math.min(len, k + by / 2);
      const fr = pc.f0 + ((pc.f1 - pc.f0) * mid) / (len || 1);
      const r: any[] = [];
      if (s) r.push(planRow(s, fr));
      let t: string;
      if ("skip" in pc) {
        r.push(["Skipped", "not ridden", "skip"]);
        t = `Skipped${s ? ` · ${name(s)}` : ""}`;
      } else {
        const i = Math.floor((aligned ? pc.a + k : pc.g0 + k) / rstep);
        if (rp && ride!.w![i] != null) r.push(["Your power", `${Math.round(ride!.w![i])} W`, "ride"]);
        if (rv && rv[i] > 0) r.push(["Your pace", `${paceText(rv[i])}/km`, "ride"]);
        if (hrs && hrs[i] > 0) r.push(["Heart rate", `${Math.round(hrs[i])} bpm`, "hr"]);
        t = `${clock(aligned ? pc.a + k : pc.g0 + k)}${s ? ` · ${name(s)}` : ""}`;
      }
      if (r.length) pts.push({ x: f(x(pc.g0 + mid)) / W, t, r });
    }
  }
  // Past the plan (a ride longer than its workout, not lined up): the ride on its own.
  if (!aligned && (rp || rv || hrs)) {
    const planEnd = pieces.length ? pieces[pieces.length - 1].g1 : 0;
    for (let at = planEnd; at < total; at += step) {
      const i = Math.floor(at / step),
        r: any[] = [];
      if (rp && ride!.w![i] != null) r.push(["Your power", `${Math.round(ride!.w![i])} W`, "ride"]);
      if (rv && rv[i] > 0) r.push(["Your pace", `${paceText(rv[i])}/km`, "ride"]);
      if (hrs && hrs[i] > 0) r.push(["Heart rate", `${Math.round(hrs[i])} bpm`, "hr"]);
      if (r.length) pts.push({ x: f(x(at + step / 2)) / W, t: clock(at), r });
    }
  }

  if (hero) {
    const at = spread(80, 40);
    return (
      <div class="herograph">
        {pinned.length ? (
          <div class="hpins" aria-hidden="true">
            {pinned.map((p, i) => (
              <i class={p.tone} style={`left:${f((at[i] / W) * 100)}%`}>
                {p.n}
              </i>
            ))}
          </div>
        ) : null}
        <Hover pts={pts}>
          <svg
            class="graph"
            viewBox={`0 0 ${W} ${H}`}
            preserveAspectRatio="none"
            role="img"
            aria-label={`${label} graph`}
          >
            <defs>
              {[...used].map((z) => (
                <linearGradient id={`${hero}${z}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" style={`stop-color:var(--z${z})`} />
                  <stop offset="1" style={`stop-color:var(--z${z});stop-opacity:.12`} />
                </linearGradient>
              ))}
            </defs>
            {shapes}
          </svg>
          {tags}
        </Hover>
      </div>
    );
  }
  return (
    <Hover pts={pts}>
      <svg class="graph" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${label} graph`}>
        {axes}
        {shapes}
        {labels}
        {hrAxis}
      </svg>
    </Hover>
  );
}
export const powerGraph = (steps: Step[], units: any, opts: GraphOpts = {}) =>
  render(<PowerGraph steps={steps} units={units} {...opts} />);

export function ZoneLegend({ steps, units = null, sport = "ride" }: { steps: Step[]; units?: any; sport?: string }) {
  const u = asUnits(units, sport);
  const Z = u.zones;
  const used = new Set(flatten(joinSteps(steps, u)).map((s: any) => segZone(s, u)));
  const range = (z: any) =>
    u.rangeOf
      ? u.rangeOf(z.id)
      : z.id === 1
        ? `<${z.max + 1}%`
        : z.id === Z.length
          ? `>${Z[z.id - 2].max}%`
          : `${Z[z.id - 2].max + 1}-${z.max}%`;
  return (
    <ul class="legend">
      {Z.filter((z: any) => used.has(z.id)).map((z: any) => (
        <li>
          <i class={`sw z${z.id}`}></i>Z{z.id} {z.name.toLowerCase()} {range(z)}
        </li>
      ))}
    </ul>
  );
}
export const zoneLegend = (steps: Step[], units: any = null, sport = "ride") =>
  render(<ZoneLegend steps={steps} units={units} sport={sport} />);

// One row per step. A repeat is a block: its count ("13×") on the left, spanning one row per step inside it (work,
// then rest), each with its own duration, % FTP and watts (or % and pace for a run), the way Garmin Connect shows
// repeats. A repeat inside a repeat (sets of reps) is a block inside the block. A run's steady steps also show about
// how far they come to at that pace ("≈ 800 m").
export function stepLines(steps: Step[], units: any = null, sport = "ride"): StepLine[] {
  const u = asUnits(units, sport);
  steps = joinSteps(steps, u);
  const pw = (s: Step) =>
    u.pct
      ? s.p != null
        ? { pct: u.pct(s.p, s.d), w: u.at(s.p, s.d) }
        : { pct: `${u.pct(s.from)} → ${u.pct(s.to)}`.replace(/^(Z\d) → \1$/, "$1"), w: u.ramp(s.from, s.to) }
      : s.p != null
        ? { pct: `${s.p}%`, w: u.at(s.p, s.d) || "" }
        : { pct: `${s.from} → ${s.to}%`, w: u.ramp(s.from, s.to) || "" };
  const zones = (s: Step) =>
    s.p != null ? [segZone(s, u)] : [u.zoneOf(Math.max(s.from!, s.to!)), u.zoneOf(Math.min(s.from!, s.to!))];
  const nameOf = (s: Step) => s.label || u.zones[segZone(s, u) - 1].name;
  const far = (s: Step) => {
    const m = u.sport === "run" && s.p != null ? u.meters?.(s.d, s.p) : null;
    return m
      ? ` · ≈ ${m >= 1000 ? `${(Math.round(m / 100) / 10).toString()} km` : `${Math.round(m / 50) * 50} m`}`
      : "";
  };
  // A ride step's cadence target, the one sent to Intervals.icu ("60-65rpm" → " · 60-65 rpm").
  const rpm = (s: Step) => {
    const c = u.sport === "run" ? null : cadenceOf(s.label);
    return c ? ` · ${c.replace("rpm", " rpm")}` : "";
  };
  const total = (s: Step): number => (s.reps ? s.reps * s.steps!.reduce((a, x) => a + total(x), 0) : s.d!);
  const line = (s: Step): StepLine => {
    if (s.reps)
      return { reps: s.reps, text: `Repeat ${s.reps} times · ${longDur(total(s))}`, steps: s.steps!.map(line) };
    const { pct, w } = pw(s);
    return { name: nameOf(s), text: `${stepDur(s.d)} · ${pct}${far(s)}${rpm(s)}`, target: w || "", zones: zones(s) };
  };
  const named = steps.map((s, i) =>
    s.label || s.p != null || s.reps
      ? s
      : i === 0 && s.to! > s.from!
        ? { ...s, label: "Warm-up" }
        : i === steps.length - 1 && s.to! < s.from!
          ? { ...s, label: "Cool-down" }
          : s,
  );
  return named.map(line);
}
export function StepRows({ steps, units = null, sport = "ride" }: { steps: Step[]; units?: any; sport?: string }) {
  const List = ({ of }: { of: StepLine[] }) => (
    <ul class="steps">
      {of.map((x) =>
        "reps" in x ? (
          <li class="rep">
            <div class="repn">
              <b>{x.reps}×</b>
              <span>{x.text}</span>
            </div>
            <List of={x.steps} />
          </li>
        ) : (
          <li>
            <i
              class="bar"
              style={
                x.zones.length > 1
                  ? `background:linear-gradient(var(--z${x.zones[0]}),var(--z${x.zones[1]}))`
                  : `background:var(--z${x.zones[0]})`
              }
            ></i>
            <div>
              <b>{x.name}</b>
              <span>{x.text}</span>
            </div>
            <em>{x.target}</em>
          </li>
        ),
      )}
    </ul>
  );
  return <List of={stepLines(steps, units, sport)} />;
}
export const stepRows = (steps: Step[], units: any = null, sport = "ride") =>
  render(<StepRows steps={steps} units={units} sport={sport} />);

// Heart rate on its own: for a strength session or an extra ride/run, with no planned workout behind it.
// trace: { step, h: [bpm], v: [m/s] }, 0 = no reading. moving: leave the empty half-minutes out (a ride's auto-pauses at
// lights), so the x axis is time on the move like the card's minutes; else the line is joined across them.
// A run's speed (v) is a second line, its pace, with its own scale on the right and a legend for the two.
export function HrGraph({
  trace,
  moving = false,
}: {
  trace: { step: number; h?: number[]; v?: number[] } | null;
  moving?: boolean;
}) {
  const h = trace?.h || [],
    v = trace?.v || [];
  const at = Array.from({ length: Math.max(h.length, v.length) }, (_, i) => i).filter(
    (i) => !moving || h[i] > 0 || v[i] > 0,
  );
  const hrs = at.map((i) => h[i] || 0),
    speeds = at.map((i) => v[i] || 0);
  const vals = hrs.filter((x) => x > 0);
  const hasHr = vals.length > 1,
    pace = paceScale(speeds);
  if (!hasHr && !pace) return null;
  const W = 640,
    H = 200,
    L = hasHr ? 48 : 10,
    Rm = pace ? 56 : 10,
    T = 32,
    B = 40,
    pw = W - L - Rm,
    ph = H - T - B;
  const step = trace!.step,
    total = at.length * step;
  const f = (n: number) => Math.round(n * 10) / 10;
  const x = (t: number) => L + (t / total) * pw;
  const scale = (lo: number, hi: number) => (n: number) => T + ph - ((Math.max(n, lo) - lo) / (hi - lo)) * ph;
  const points = (list: number[], y: (n: number) => number) =>
    list.flatMap((n, i) => (n > 0 ? [`${f(x((i + 0.5) * step))},${f(y(n))}`] : [])).join(" ");
  const axes: Child[] = [],
    lines: Child[] = [];
  if (pace) {
    const y = scale(pace.lo, pace.hi);
    for (const n of [pace.lo, (pace.lo + pace.hi) / 2, pace.hi])
      axes.push(
        <text class="gpace" x={W} y={f(y(n) + 4)}>
          {paceText(n)}
        </text>,
      );
    axes.push(
      <text class="gpace" x={W} y={14}>
        min/km
      </text>,
    );
    lines.push(<polyline class="gride" points={points(speeds, y)} />);
  }
  if (hasHr) {
    const lo = Math.max(30, Math.floor((Math.min(...vals) - 10) / 10) * 10),
      hi = Math.ceil((Math.max(...vals) + 5) / 10) * 10;
    const y = scale(lo, hi);
    for (const n of [lo, Math.round((lo + hi) / 20) * 10, hi])
      axes.push(
        <text class="gy" x={L - 6} y={f(y(n) + 4)}>
          {n}
        </text>,
      );
    axes.push(
      <text class="gy" x={L - 6} y={14}>
        bpm
      </text>,
    );
    lines.push(<polyline class="ghr" points={points(hrs, y)} />);
  }
  axes.push(<line class="gbase" x1={L} x2={W - Rm} y1={T + ph} y2={T + ph} />);
  const mins = total / 60;
  const tick = [5, 10, 15, 20, 30, 60].find((m) => mins / m <= 8) || 60;
  for (let m = 0; m <= mins + 0.01; m += tick)
    axes.push(
      <text class="gx" x={f(x(m * 60))} y={H - B + 22}>
        {m}
      </text>,
    );
  axes.push(
    <text class="gx" x={W - Rm} y={H - 2} text-anchor="end">
      min
    </text>,
  );
  const pts = at.flatMap((_, i) => {
    const r: string[][] = [];
    if (pace && speeds[i] > 0) r.push(["Pace", `${paceText(speeds[i])}/km`, "ride"]);
    if (hasHr && hrs[i] > 0) r.push(["Heart rate", `${Math.round(hrs[i])} bpm`, "hr"]);
    return r.length ? [{ x: f(x((i + 0.5) * step)) / W, t: clock(i * step), r }] : [];
  });
  return (
    <>
      <Hover pts={pts}>
        <svg
          class="graph"
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={pace ? (hasHr ? "Pace and heart rate graph" : "Pace graph") : "Heart rate graph"}
        >
          {axes}
          {lines}
        </svg>
      </Hover>
      {pace ? (
        <ul class="legend">
          <li>
            <i class="sw ride"></i>Pace (30 s average{hasHr ? ", right" : ""})
          </li>
          {hasHr ? (
            <li>
              <i class="sw hr"></i>Heart rate (left)
            </li>
          ) : null}
        </ul>
      ) : null}
    </>
  );
}
export const hrGraph = (trace: any, moving = false) => render(<HrGraph trace={trace} moving={moving} />);
