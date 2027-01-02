// Workout score: 0.0 to 10.0 for how closely a ride followed its planned workout.
//
// Three parts:
//  - Execution (70%): each planned step is compared with the power you rode in it. Hard steps (80% FTP and up)
//    are looked for near where the plan put them, allowing for a late start or a stop on the way (outdoor rides
//    drift), and count three times as much as easy ones. Steps of 2 minutes and longer use a normalised power
//    (30 s rolling, 4th-power mean), so coasting outdoors isn't held against an endurance ride; shorter ones use
//    the plain average. On target is within ±5% (sprints: at least 85%), and the score falls to 0 at ±25%. Easy
//    steps only lose points for riding well above (or far below) them. A hard step that was cut short (say 10
//    minutes of a planned 15 at the right power) is found as the effort itself: its power is judged on the part
//    ridden, and the step's score is scaled by how much of it was done, rather than averaging the power over the
//    full planned window with easy riding in it.
//    A steady ride (every step under 80% FTP: endurance, recovery) is judged by its time in zones instead, when
//    the ride has them: see zoneExec.
//  - Duration (15%): moving time against the planned time; short rides lose points, long ones only from +30%.
//  - Load (15%): training load against the planned load.
// Without a power stream the score rests on duration and load.

import { hrZoneNo, unitsFor, zoneIn, zonesFor } from "./sport.js";
import { flatten, joinSteps, metrics } from "./workouts.js";
import type { Step, Workout } from "../../types.js";

const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const segTarget = (seg: any) => (seg.p != null ? seg.p : (seg.from + seg.to) / 2);

// Power per second from a stream (with an optional time stream; gaps count as 0 W).
export function perSecond(watts: any, time: any) {
  if (!Array.isArray(watts) || !watts.length) return null;
  if (!Array.isArray(time) || time.length !== watts.length) return watts.map((w) => (Number.isFinite(w) ? w : 0));
  const t0 = time[0] || 0;
  const out = new Array(Math.max(1, Math.round(time[time.length - 1] - t0) + 1)).fill(0);
  for (let i = 0; i < watts.length; i++) {
    const k = Math.round(time[i] - t0);
    if (k >= 0 && k < out.length) out[k] = Number.isFinite(watts[i]) ? watts[i] : 0;
  }
  return out;
}

// Power of the window [a, a+len): plain mean for short windows, normalised for 2 min and longer.
function windowPower(cum: any, cum4: any, roll: any, a: number, len: number) {
  if (len < 120) return (cum[a + len] - cum[a]) / len;
  const from = a + 29,
    to = a + len; // rolling 30 s values that lie inside the window
  if (to <= from) return (cum[a + len] - cum[a]) / len;
  return Math.pow((cum4[to] - cum4[from]) / (to - from), 0.25);
}

function prep(p: any) {
  const n = p.length;
  const cum = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) cum[i + 1] = cum[i] + p[i];
  const roll = new Float64Array(n);
  for (let i = 0; i < n; i++) roll[i] = i >= 29 ? (cum[i + 1] - cum[i - 29]) / 30 : (cum[i + 1] - cum[0]) / (i + 1);
  const cum4 = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) cum4[i + 1] = cum4[i] + roll[i] ** 4;
  return { cum, cum4, roll, n };
}

// The longest effort at or near the target power in [lo, hi): seconds where the 30 s average (centred) is at
// least thr, with dips of up to 20 s bridged (a gear change, a drink). The effort must start by `latest`; its
// length is capped at maxLen. Returns { a, len } or null.
function effortRun(
  P: any,
  lo: number,
  hi: number,
  latest: number,
  thr: number,
  maxLen: number,
): { a: number; len: number } | null {
  const c = (t: number) => {
    const a = Math.max(0, t - 15),
      b = Math.min(P.n, t + 15);
    return (P.cum[b] - P.cum[a]) / (b - a);
  };
  let best = null as { a: number; len: number } | null;
  let start = -1,
    last = -1;
  const close = () => {
    if (start < 0 || start > latest) return;
    const len = Math.min(maxLen, last - start + 1);
    if (!best || len > best.len) best = { a: start, len };
  };
  for (let t = lo; t < hi; t++) {
    if (c(t) >= thr) {
      if (start < 0 || t - last > 20) {
        close();
        start = t;
      }
      last = t;
    }
  }
  close();
  return best;
}

function stepScore(r: number, pct: number) {
  if (pct >= 150) return clamp((r - 0.6) / 0.25); // sprints: 85% of the target or more is a full sprint
  if (pct >= 80) {
    const off = Math.abs(r - 1);
    return off <= 0.05 ? 1 : clamp(1 - (off - 0.05) / 0.2);
  }
  // easy: fine from 70% to 115% of the target; 0 at 140% or at 40%
  if (r > 1.15) return clamp(1 - (r - 1.15) / 0.25);
  if (r < 0.7) return clamp((r - 0.4) / 0.3);
  return 1;
}

// The power a window must reach to count as the effort for a step (target w): 97% of it on a per-second stream.
// The ride graph only keeps 30 s averages (res 30), and there a short effort is smeared over two half minutes with
// the easy riding around it: a 30 s rep split down the middle shows as half effort, half easy. So for steps under
// 4 half minutes on such a trace, anything well clear of easy riding (50% FTP) towards the target counts.
// Without this the 3rd opener of a 10×30s ride was missed and the next harder rep taken for it (2026-12-19).
const hitPower = (target: number, len: number, ftp: number, res: number) =>
  res > 1 && len < 4 * res ? 0.5 * ftp + Math.max(0, target - 0.5 * ftp) * 0.45 : 0.97 * target;

const STAY = 0.12;
// Hard steps with no easy riding between them (over-unders, surges in a tempo block) are placed together: the lower
// ones alone look like any other part of the block, so the shape of the whole decides. How badly the ride fits the
// block when it starts at second a (0 = every step on its target). Riding all of it a bit under or over counts less
// than a wrong shape, or a low ride would fit best a surge too late.
function blockMiss(P: any, steps: { len: number; target: number }[], a: number) {
  const got = steps.map((s) => {
    const w = a + s.len <= P.n ? (P.cum[a + s.len] - P.cum[a]) / s.len : 0;
    a += s.len;
    return w;
  });
  const sum = (v: (i: number) => number) => steps.reduce((t, s, i) => t + s.len * v(i), 0);
  const level = sum((i) => got[i]) / sum((i) => steps[i].target);
  if (!level) return 1;
  const shape = sum((i) => Math.min(1, Math.abs(got[i] / (level * steps[i].target) - 1))) / sum(() => 1);
  return Math.min(1, shape + 0.5 * Math.abs(level - 1));
}
/** Where the block fits best in [lo, hi]; among places as good, the one nearest to the plan's timing. */
function placeBlock(P: any, steps: { len: number; target: number }[], lo: number, hi: number, exp: number) {
  const cost = (a: number) => blockMiss(P, steps, a) + 0.0003 * Math.abs(a - exp);
  const best = (from: number, to: number, by: number) => {
    let m = from,
      c = Infinity;
    for (let a = from; a <= to; a += by) {
      const v = cost(a);
      if (v < c) [m, c] = [a, v];
    }
    return m;
  };
  const near = best(lo, hi, 5);
  return best(Math.max(lo, near - 4), Math.min(hi, near + 4), 1);
}

// Follow the plan through the ride. Returns per-step results { label, pct, target, power, score, work }.
// res: seconds per reading the power was averaged over (1 for a per-second stream; the graph's trace is 30).
export function matchSteps(steps: Step[], power: any, ftp: number, res = 1) {
  const segs = flatten(steps).filter((s: any) => s.d > 0);
  const P = prep(power);
  const out = [];
  let planT = 0,
    drift = 0,
    cursor = 0,
    workEnd = 0;
  const isWork = (s: any) => !!s && segTarget(s) >= 80;
  for (const [i, seg] of segs.entries()) {
    const len = Math.round(seg.d);
    const pct = segTarget(seg);
    const work = pct >= 80;
    const expected = planT + drift;
    planT += len;
    if (P.n < len) break;
    let start = clamp(Math.round(expected), 0, P.n - len);
    if (work) {
      // Look for the effort near where it should be: from a little before to a few minutes after.
      // Short efforts can peak a few seconds early. Allow recovery jitter without reusing work.
      // Find nearby peaks even slightly below target so a stronger later rep cannot steal this slot.
      const short = res === 1 && len <= 60;
      const lo = Math.max(short ? Math.max(workEnd, cursor - 3) : cursor, Math.round(expected) - 90);
      const hi = Math.min(P.n - len, Math.round(expected) + Math.max(300, Math.round(planT * 0.25)));
      if (lo <= hi && (isWork(segs[i - 1]) || isWork(segs[i + 1]))) {
        // Part of a block: right after the step before it, unless the ride stopped following the plan there.
        const end = segs.findIndex((s: any, j: number) => j > i && !isWork(s));
        const rest = segs
          .slice(i, end < 0 ? undefined : end)
          .map((s: any) => ({ len: Math.round(s.d), target: (segTarget(s) / 100) * ftp }));
        const next = Math.min(cursor, P.n - len);
        start =
          isWork(segs[i - 1]) && blockMiss(P, rest, next) <= STAY
            ? next
            : placeBlock(P, rest, lo, hi, Math.round(expected));
      } else if (lo <= hi) {
        // The window closest to the plan's timing among those that hit the target, so one rep doesn't slide
        // into the next.
        const stepBy = len >= 600 ? 5 : 1;
        const vals = [];
        for (let a = lo; a <= hi; a += stepBy) vals.push([a, windowPower(P.cum, P.cum4, P.roll, a, len)]);
        const exp = Math.round(expected);
        const need = short ? 0.9 * (pct / 100) * ftp : hitPower((pct / 100) * ftp, len, ftp, res);
        const hit = vals.filter(([, w]) => w >= need);
        const near = (v: number[]) => v[1] * (1 - 0.0003 * Math.abs(v[0] - exp)); // otherwise: strong and near the plan's timing
        // On a coarse trace every effort shows as a short run of hits, its edges only just over the bar: take the
        // strongest window of each run, so the step sits on the effort, not half beside it.
        const peaks =
          res > 1 || short
            ? hit.filter(
                (v, i) =>
                  (i === 0 || hit[i - 1][0] !== v[0] - stepBy || hit[i - 1][1] < v[1]) &&
                  (i === hit.length - 1 || hit[i + 1][0] !== v[0] + stepBy || hit[i + 1][1] <= v[1]),
              )
            : hit;
        start = peaks.length
          ? peaks.reduce((m, v) => (Math.abs(v[0] - exp) < Math.abs(m[0] - exp) ? v : m))[0]
          : vals.reduce((m, v) => (near(v) > near(m) ? v : m))[0];
      }
      drift = start - (planT - len);
    } else start = Math.max(start, Math.min(cursor, P.n - len));
    cursor = start + len;
    const target = (pct / 100) * ftp;
    let got = windowPower(P.cum, P.cum4, P.roll, start, len);
    let score = stepScore(target ? got / target : 0, pct);
    let done = 0;
    if (work && pct < 150 && len >= 180 && score < 0.95 && target) {
      // Cut short? Find the effort itself near where the plan put it and judge the part that was ridden.
      const lo = Math.max(workEnd, start - 300),
        latest = start + 300;
      const run = effortRun(P, lo, Math.min(P.n, latest + len), latest, 0.88 * target, len);
      if (run && run.len >= Math.max(60, len * 0.25) && run.len < len) {
        const pw = windowPower(P.cum, P.cum4, P.roll, run.a, run.len);
        const part = stepScore(pw / target, pct) * clamp(run.len / (0.95 * len));
        if (part >= score - 0.02) {
          score = part;
          got = pw;
          done = run.len;
          start = run.a;
          drift = start - (planT - len);
          cursor = start + done;
        }
      }
    }
    if (work) workEnd = cursor;
    out.push({
      label: seg.label || "",
      pct,
      d: len,
      target: Math.round(target),
      power: Math.round(got),
      score,
      work,
      start,
      ...(done ? { done } : {}),
    });
  }
  return out;
}

// A piece of the ride graph: part of planned step `seg` (index into the flattened steps), either ridden (from
// second a to b of the ride) or skipped (d seconds of the plan nobody rode). f0..f1 is the fraction of the step
// it covers, for drawing ramps. seg -1: riding outside any planned step.
export type Piece = { seg: number; f0: number; f1: number } & ({ a: number; b: number } | { skip: number });

// Line the plan up with the ride: hard steps sit where they were found (matchSteps, only those ridden at 75% of
// the target or more), the easy steps fill the time between them, and whatever wasn't ridden becomes a skipped
// piece right after the part that was: the cut from a shortened effort, the end of a block that was cut short.
// A closing cool-down (a falling ramp) is put at the end of the ride, so a ride that stops early after its efforts
// still shows it. A ride where no effort was found (an endurance ride, all easy steps) just runs through the steps
// in order: cut short, it stays in one piece and the rest of the plan, cool-down too, is not ridden.
export function alignRide(steps: Step[], power: number[], ftp: number, res = 1): Piece[] {
  const segs = flatten(steps).filter((s: any) => s.d > 0);
  const n = power.length;
  if (!segs.length || !n || !ftp) return [];
  const m = matchSteps(steps, power, ftp, res);
  // anchors: hard steps ridden, in order and not overlapping
  const at: ({ a: number; b: number } | null)[] = segs.map(() => null);
  let end = 0;
  segs.forEach((s: any, i: number) => {
    const r: any = m[i];
    if (!r || !r.work || r.power < Math.min(0.75 * r.target, hitPower(r.target, r.d, ftp, res))) return;
    const len = r.done || r.d;
    if (r.start < end || r.start + len > n) return;
    at[i] = { a: r.start, b: r.start + len };
    end = r.start + len;
  });
  const out: Piece[] = [];
  const easy = (s: any) => segTarget(s) < 80;
  const put = (i: number, a: number, b: number) => {
    const d = segs[i].d,
      rode = b - a;
    if (rode > 0) out.push({ seg: i, f0: 0, f1: Math.min(1, rode / d), a, b });
    if (rode < d) out.push({ seg: i, f0: rode / d, f1: 1, skip: d - rode });
  };
  // Fill [g0, g1) of the ride with steps lo..hi-1 (none anchored).
  const fill = (lo: number, hi: number, g0: number, g1: number, last: boolean) => {
    const idx = [];
    for (let i = lo; i < hi; i++) idx.push(i);
    const ridable = idx.filter((i) => easy(segs[i]));
    let tailCd = -1,
      cdLen = 0;
    const lastI = idx[idx.length - 1];
    if (last && lastI != null && easy(segs[lastI]) && segs[lastI].p == null && segs[lastI].from > segs[lastI].to) {
      tailCd = lastI;
      cdLen = Math.min(segs[lastI].d, g1 - g0);
    }
    const stop = g1 - cdLen;
    const pool = ridable.filter((i) => i !== tailCd);
    let t = g0;
    for (const i of idx) {
      if (i === tailCd) break;
      if (!easy(segs[i])) {
        put(i, t, t); // a hard step not ridden: all skipped
        continue;
      }
      const isLast = i === pool[pool.length - 1];
      const take = isLast ? stop - t : Math.min(segs[i].d, stop - t);
      put(i, t, t + Math.max(0, take));
      t += Math.max(0, take);
    }
    if (t < stop && !pool.length) out.push({ seg: -1, f0: 0, f1: 1, a: t, b: stop });
    if (tailCd >= 0) put(tailCd, stop, g1);
  };
  let prev = -1,
    g = 0;
  segs.forEach((_: any, i: number) => {
    const an = at[i];
    if (!an) return;
    fill(prev + 1, i, g, an.a, false);
    put(i, an.a, an.b);
    prev = i;
    g = an.b;
  });
  fill(prev + 1, segs.length, g, n, prev >= 0);
  return out;
}

const durScore = (actual: number, planned: number) => {
  if (!planned) return 1;
  const r = actual / planned;
  return r < 1 ? clamp((r - 0.5) / 0.45) : r <= 1.3 ? 1 : clamp(1 - (r - 1.3) / 0.7, 0.5, 1);
};
const loadScore = (actual: any, planned: number) => {
  if (!planned || actual == null) return 1;
  const r = actual / planned;
  return r < 0.85 ? clamp((r - 0.4) / 0.45) : r <= 1.25 ? 1 : clamp(1 - (r - 1.25) / 0.75);
};

// How well a steady ride stayed in its zones, 0 to 1. What an endurance ride asks for is staying in Z2, not a power
// for each minute, and hills and traffic lights are no mistake. z: seconds ridden in Z1 to Z7, the same numbers as
// the ride's time in zones bars (zones.ts). Null when the workout has efforts to hit (those go by steps: zones only
// see totals, so scattered minutes would count like proper intervals) or the ride's times aren't in our zones (some riders have only Z1 to Z6).
//  - Too hard: time above the planned zone beyond what the plan has, the zone right above it at half weight. Free up to 5% of the ride
//    (10% outdoors, for hills and starts), nothing left at 40 points more.
//  - Too easy: time below the planned zone beyond what the plan has (warm-up, cool-down). Free up to 10 points
//    (35 outdoors: every second of coasting and soft pedalling counts as Z1 there), nothing left at 50 more.
export function zoneExec(
  steps: Step[],
  z: number[] | null | undefined,
  indoor = false,
): { exec: number; worst?: string } | null {
  if (!Array.isArray(z) || z.length < 6 || z.length > zonesFor("ride").length) return null;
  const segs = flatten(steps).filter((s: any) => s.d > 0);
  if (!segs.length || segs.some((s: any) => segTarget(s) >= 80)) return null;
  const sum = (l: number[]) => l.reduce((t, v) => t + v, 0);
  const plan = metrics(steps).zoneSecs,
    planned = sum(plan),
    total = sum(z);
  if (!total) return null;
  // The planned zone: the one with the most time. (Not the highest: low-cadence blocks at 76% sit on the edge of
  // Z3, and a trainer holding 75% there is no mistake.) Steady Z3 rides keep going by their steps.
  const top = plan.indexOf(Math.max(...plan));
  if (top > 1) return null;
  const above = sum(z.slice(top + 1)),
    below = sum(z.slice(0, top));
  const over = (l: number[], all: number) => (sum(l.slice(top + 1)) - l[top + 1] / 2) / all;
  const hard = clamp((over(z, total) - over(plan, planned) - (indoor ? 0.05 : 0.1)) / 0.4);
  const easy = clamp((below / total - sum(plan.slice(0, top)) / planned - (indoor ? 0.1 : 0.35)) / 0.5);
  const exec = clamp(1 - hard - easy);
  if (exec >= 0.9) return { exec };
  const min = (sec: number) => Math.round(sec / 60);
  return {
    exec,
    worst:
      hard >= easy
        ? `${min(above)} of ${min(total)} min above Z${top + 1}`
        : `${min(below)} of ${min(total)} min below Z${top + 1}`,
  };
}

// How much of a ride without power was in its heart rate zones, 0 to 1: each step of 3 minutes or longer against its
// zone (3 bpm either side is fine), leaving out the first 2 minutes of a hard step, while the heart catches up.
// hr: bpm per second. tops: the top bpm of the rider's zones.
export function hrExec(
  steps: Step[],
  hr: number[] | null,
  tops: number[] | null | undefined,
): { exec: number; worst?: string } | null {
  if (!hr?.length || !tops || tops.length < 3) return null;
  steps = joinSteps(steps, unitsFor("ride", { rideBy: "hr", rideHr: { max: tops } })); // as the rider saw them
  // Between hard steps heart rate comes down slowly, so the easy parts of an interval ride aren't judged.
  const hard = flatten(steps).some((x: any) => x.p > 75 && x.d >= 180);
  let t = 0,
    tw = 0,
    ts = 0,
    low: any = null;
  const seen = new Map<string, number>(),
    all: string[] = [];
  for (const s of flatten(steps).filter((x: any) => x.d > 0)) {
    const from = t;
    t += s.d;
    if (s.p == null || s.d < 180 || (hard && s.p <= 75)) continue;
    const z = hrZoneNo(zoneIn(s.p), tops.length),
      work = s.p > 75;
    const part = hr.slice(from + (work ? 120 : 0), t).filter((v) => v > 0);
    // The top zone has no top to go over.
    const lo = !work || z === 1 ? 0 : tops[z - 2] - 2,
      hi = z >= Math.min(5, tops.length) ? Infinity : tops[z - 1] + 3;
    const share = part.length ? part.filter((v) => v >= lo && v <= hi).length / (s.d - (work ? 120 : 0)) : 0;
    const wt = s.d * (work ? 3 : 1),
      sc = clamp(share / 0.85);
    tw += wt;
    ts += wt * sc;
    const key = s.label || `Z${z}`,
      n = (seen.get(key) || 0) + 1;
    seen.set(key, n);
    all.push(key);
    if (sc < 0.9 && (!low || sc < low.sc))
      low = { sc, key, n, z, min: Math.round((share * part.length) / 60), of: Math.round(part.length / 60) };
  }
  if (!tw) return null;
  return {
    exec: ts / tw,
    ...(low
      ? {
          worst: `${low.key}${seen.get(low.key)! > 1 ? ` ${low.n} of ${seen.get(low.key)}` : ""}: ${low.min} of ${low.of} min in Z${low.z}`,
        }
      : {}),
  };
}

// Score a ride. w: the planned workout (steps, duration, tss). ride: { time, load, watts?, ftp, zones?, indoor? }.
// Returns { score (0-10, one decimal), exec, dur, load, power: bool, by?: "zones", worst?: text }.
export function scoreRide(w: Workout, ride: any) {
  const dur = durScore(ride.time || 0, w.duration);
  const load = loadScore(ride.load, w.tss);
  const ftp = ride.ftp;
  const byHr = ride.hrTops ? hrExec(w.steps, ride.hr, ride.hrTops) : null;
  const zoned = byHr || zoneExec(w.steps, ride.zones, ride.indoor);
  const steps = !zoned && ride.watts && ftp ? matchSteps(w.steps, ride.watts, ftp) : [];
  let exec = zoned?.exec ?? null,
    worst = zoned?.worst ?? null;
  if (steps.length) {
    let tw = 0,
      ts = 0;
    for (const s of steps) {
      const wt = s.d * (s.work ? 3 : 1);
      tw += wt;
      ts += wt * s.score;
    }
    exec = tw ? ts / tw : null;
    const work = steps.filter((s) => s.work);
    const pool = work.length ? work : steps;
    const low = pool.reduce((m, s) => (s.score < m.score ? s : m), pool[0]);
    if (low && low.score < 0.9) {
      const same = pool.filter((s) => s.label === low.label && s.pct === low.pct);
      const nth = same.length > 1 ? ` ${same.indexOf(low) + 1} of ${same.length}` : "";
      const name = `${low.label || (low.work ? "Effort" : "Easy part")}${nth}`;
      const min = (sec: number) => Math.round(sec / 60);
      worst = low.done
        ? `${name}: ${min(low.done)} of ${min(low.d)} min at ${low.power} W, target ${low.target} W`
        : `${name}: ${low.power} W against ${low.target} W`;
    }
  }
  const total = exec == null ? 0.5 * dur + 0.5 * load : 0.7 * exec + 0.15 * dur + 0.15 * load;
  const r = (x: any) => (x == null ? null : Math.round(x * 100) / 100);
  return {
    score: Math.round(total * 100) / 10,
    exec: r(exec),
    dur: r(dur),
    load: r(load),
    power: exec != null,
    ...(zoned ? { by: byHr ? "hr" : "zones" } : {}),
    ...(worst ? { worst } : {}),
  };
}

export const scoreClass = (v: number) => (v >= 8 ? "sc-hi" : v >= 6 ? "sc-mid" : "sc-lo");
export const scoreText = (v: number | null | undefined): string => (v == null ? "" : v.toFixed(1));
