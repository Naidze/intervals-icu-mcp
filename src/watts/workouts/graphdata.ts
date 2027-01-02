// A workout's graph as numbers, for the phone app to draw: the same blocks, colours and lines as the big graph on Today
// (graph.tsx PowerGraph, hero). x and y run from 0 to 1, y from the bottom.

import { alignTrace, movingRide, paceScale } from "./graph.js";
import { fmtPace } from "./sport.js";
import { flatten, joinSteps } from "./workouts.js";
import type { GraphData, PulseData, Tone } from "../phone/apptypes.js";
import type { Step } from "../../types.js";

const r3 = (n: number) => Math.round(n * 1000) / 1000;

/** pins: the debrief's moments (debriefPins). They count the steps as planned, so with them none are joined. */
export function graphData(
  steps: Step[],
  u: any,
  trace: any = null,
  pins: { seg: number; at?: number; n: number; tone: string }[] = [],
): GraphData {
  const list = pins.length ? steps : joinSteps(steps, u);
  const ride: any = movingRide(trace),
    step = ride?.step || 30;
  const segs: any[] = flatten(list).filter((s: any) => s.d > 0);
  const tall = (s: any, p: number) => (u.zoneTop && s.p != null ? u.zoneTop(p, s.d) : p);
  const at = (s: any, f: number) => tall(s, s.p != null ? s.p : s.from + (s.to - s.from) * f);
  const power: number[] | null =
    !u.zoneTop && ride?.w?.length && ride.ftp ? ride.w.map((v: number) => (v / ride.ftp) * 100) : null;
  const speed: number[] | null = !power && u.sport === "run" && ride?.v?.some((v: number) => v > 0) ? ride.v : null;
  const threshold: number | null = speed ? u.meters?.(1, 100) || null : null;
  const hr: number[] = ride?.h || [];

  // With power, each step is drawn where it was ridden (score.ts alignRide), as on the website.
  const pieces: { s: any; i: number; f0: number; f1: number; a: number | null; g0: number; g1: number }[] = [];
  let total = 0;
  const add = (i: number, f0: number, f1: number, a: number | null, len: number) => {
    pieces.push({ s: segs[i], i, f0, f1, a, g0: total, g1: total + len });
    total += len;
  };
  const aligned = !!power && u.sport !== "run";
  if (aligned) {
    // Both count the steps the same way: the joined ones.
    for (const p of alignTrace(list, ride))
      "skip" in p ? add(p.seg, p.f0, p.f1, null, p.skip) : add(p.seg, p.f0, p.f1, p.a, p.b - p.a);
  } else {
    segs.forEach((s, i) => add(i, 0, 1, total, s.d));
    total = Math.max(total, (power || speed || hr).length * step);
  }
  total ||= 1;
  const over = (list: number[]) => (list.length ? Math.min(160, Math.max(...list)) : 0);
  const max = Math.max(
    100,
    ...segs.flatMap((s) => [at(s, 0), at(s, 1)]),
    over(power || []),
    over(threshold ? speed!.map((v) => (v / threshold) * 100) : []),
  );
  const top = Math.ceil((max + 12) / 10) * 10;
  const y = (p: number) => r3(Math.min(p, top) / top),
    x = (g: number) => r3(g / total);

  const drawn = pieces.filter((p) => p.s);
  const blocks = drawn.map((p) => {
    const mid = p.s.p != null ? p.s.p : (p.s.from + p.s.to) / 2;
    return {
      x0: x(p.g0),
      x1: x(p.g1),
      y0: y(at(p.s, p.f0)),
      y1: y(at(p.s, p.f1)),
      zone: u.zoneOf(mid) as number,
      ...(p.a == null ? { skip: true as const } : {}),
    };
  });

  // Each hard target once, where it first comes up; an easy workout names its longest steady step.
  const steady = drawn.filter((p) => p.s.p != null && p.a != null);
  let tags: GraphData["tags"] = [];
  const name = (p: (typeof drawn)[number]) => {
    const text = u.tag(p.s.p, p.s.d);
    if (text && !tags.some((t) => t.text === text)) tags.push({ x: x(p.g0), y: y(at(p.s, 0)), text });
  };
  steady.filter((p) => p.s.p > u.work).forEach(name);
  if (tags.length > 4) tags = [tags[0], tags[tags.length - 1]];
  if (!tags.length && steady.length) name(steady.reduce((a, b) => (b.g1 - b.g0 > a.g1 - a.g0 ? b : a)));

  const pinned = pins.flatMap((pin) => {
    const on = drawn.filter((p) => p.i === pin.seg && p.a != null);
    return on.length
      ? [{ x: x(on[0].g0 + (on[on.length - 1].g1 - on[0].g0) * (pin.at ?? 0.5)), n: pin.n, tone: pin.tone as Tone }]
      : [];
  });

  // Seconds of the ride to their place on the graph; null where the ride isn't on it.
  const place = (t: number) => {
    if (!aligned) return t;
    const p = pieces.find((q) => q.a != null && t >= q.a && t < q.a + q.g1 - q.g0);
    return p ? p.g0 + t - p.a! : null;
  };
  // Readings of 0 (paused, no signal) are stepped over; the line breaks where the graph has a gap.
  const line = (vals: number[], height: (v: number) => number, zero = false) => {
    const out: [number, number][][] = [];
    let last: { g: number; i: number } | null = null;
    vals.forEach((v, i) => {
      if (!Number.isFinite(v) || (!zero && !(v > 0))) return;
      const g = place((i + 0.5) * step);
      if (g == null) return void (last = null);
      if (!last || g - last.g > (i - last.i) * step + step / 2) out.push([]);
      out[out.length - 1].push([x(g), r3(height(v))]);
      last = { g, i };
    });
    return out.filter((l) => l.length > 1);
  };
  const own = speed && !threshold ? paceScale(speed) : null;
  const lines = power
    ? line(power, y, true)
    : speed && threshold
      ? line(speed, (v) => y((v / threshold) * 100))
      : own
        ? line(speed!, (v) => (Math.max(v, own.lo) - own.lo) / (own.hi - own.lo))
        : [];
  const beats = hr.filter((v) => v > 0);
  const lo = Math.max(30, Math.floor((Math.min(...beats) - 10) / 10) * 10),
    hi = Math.ceil((Math.max(...beats) + 5) / 10) * 10;
  const pulse = beats.length > 1 ? line(hr, u.hrP ? (v) => y(u.hrP(v)) : (v) => (v - lo) / (hi - lo)) : [];
  return {
    blocks,
    tags,
    ref: y(100),
    minutes: Math.round(total / 60),
    ...(lines.length ? { ride: lines } : {}),
    ...(pulse.length ? { hr: pulse } : {}),
    ...(pinned.length ? { pins: pinned } : {}),
  };
}

/** The graph of a session without a plan (graph.tsx HrGraph): heart rate, and a run's pace. moving: pauses are left out. */
export function pulseData(trace: any, moving = false): PulseData | null {
  const h: number[] = trace?.h || [],
    v: number[] = trace?.v || [];
  const at = Array.from({ length: Math.max(h.length, v.length) }, (_, i) => i).filter(
    (i) => !moving || h[i] > 0 || v[i] > 0,
  );
  const beats = at.map((i) => h[i] || 0),
    speeds = at.map((i) => v[i] || 0),
    vals = beats.filter((x) => x > 0),
    pace = paceScale(speeds);
  if (vals.length < 2 && !pace) return null;
  const line = (list: number[], lo: number, hi: number) =>
    list.flatMap((n, i): [number, number][] =>
      n > 0 ? [[r3((i + 0.5) / at.length), r3((Math.max(n, lo) - lo) / (hi - lo))]] : [],
    );
  const out: PulseData = { hr: [], pace: [], beats: [], paces: [], minutes: [] },
    mins = (at.length * trace.step) / 60;
  if (vals.length > 1) {
    const lo = Math.max(30, Math.floor((Math.min(...vals) - 10) / 10) * 10),
      hi = Math.ceil((Math.max(...vals) + 5) / 10) * 10;
    out.hr = line(beats, lo, hi);
    out.beats = [lo, Math.round((lo + hi) / 20) * 10, hi].map((n) => ({
      y: r3((n - lo) / (hi - lo)),
      text: String(n),
    }));
  }
  if (pace) {
    out.pace = line(speeds, pace.lo, pace.hi);
    out.paces = [0, 0.5, 1].map((y) => ({ y, text: fmtPace(1000 / (pace.lo + (pace.hi - pace.lo) * y)) }));
  }
  const tick = [5, 10, 15, 20, 30, 60].find((m) => mins / m <= 5) || 60;
  for (let m = 0; m <= mins + 0.01; m += tick) out.minutes.push({ x: r3(m / mins), text: String(m) });
  return out;
}
