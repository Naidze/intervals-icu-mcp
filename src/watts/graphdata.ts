// A workout's graph as numbers, for the phone app to draw: the same blocks, colours and lines as the big graph on Today
// (graph.tsx PowerGraph, hero). x and y run from 0 to 1, y from the bottom.

import { alignTrace, movingRide, paceScale } from "./graph.js";
import { flatten, joinSteps } from "./workouts.js";
import type { Step } from "../types.js";

export interface GraphData {
  /** One step: from x0 to x1, its height at both ends, its zone (1-7). skip: planned, not ridden. */
  blocks: { x0: number; x1: number; y0: number; y1: number; zone: number; skip?: true }[];
  tags: { x: number; y: number; text: string }[];
  /** The threshold line's height. */
  ref: number;
  minutes: number;
  /** What was ridden (power, or a run's pace) and the heart rate: pieces of a line, [x, y] each. */
  ride?: [number, number][][];
  hr?: [number, number][][];
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;

export function graphData(steps: Step[], u: any, trace: any = null): GraphData {
  const ride: any = movingRide(trace), step = ride?.step || 30;
  const segs: any[] = flatten(joinSteps(steps, u)).filter((s: any) => s.d > 0);
  const tall = (s: any, p: number) => (u.zoneTop && s.p != null ? u.zoneTop(p, s.d) : p);
  const at = (s: any, f: number) => tall(s, s.p != null ? s.p : s.from + (s.to - s.from) * f);
  const power: number[] | null = !u.zoneTop && ride?.w?.length && ride.ftp ? ride.w.map((v: number) => (v / ride.ftp) * 100) : null;
  const speed: number[] | null = !power && u.sport === "run" && ride?.v?.some((v: number) => v > 0) ? ride.v : null;
  const threshold: number | null = speed ? u.meters?.(1, 100) || null : null;
  const hr: number[] = ride?.h || [];

  // With power, each step is drawn where it was ridden (score.ts alignRide), as on the website.
  const pieces: { s: any; f0: number; f1: number; a: number | null; g0: number; g1: number }[] = [];
  let total = 0;
  const add = (s: any, f0: number, f1: number, a: number | null, len: number) => {
    pieces.push({ s, f0, f1, a, g0: total, g1: total + len });
    total += len;
  };
  const aligned = !!power && u.sport !== "run";
  if (aligned) {
    // Both count the steps the same way: the joined ones.
    for (const p of alignTrace(joinSteps(steps, u), ride)) "skip" in p ? add(segs[p.seg], p.f0, p.f1, null, p.skip) : add(segs[p.seg], p.f0, p.f1, p.a, p.b - p.a);
  } else {
    for (const s of segs) add(s, 0, 1, total, s.d);
    total = Math.max(total, (power || speed || hr).length * step);
  }
  total ||= 1;
  const over = (list: number[]) => (list.length ? Math.min(160, Math.max(...list)) : 0);
  const max = Math.max(100, ...segs.flatMap((s) => [at(s, 0), at(s, 1)]), over(power || []), over(threshold ? speed!.map((v) => (v / threshold) * 100) : []));
  const top = Math.ceil((max + 12) / 10) * 10;
  const y = (p: number) => r3(Math.min(p, top) / top), x = (g: number) => r3(g / total);

  const drawn = pieces.filter((p) => p.s);
  const blocks = drawn.map((p) => {
    const mid = p.s.p != null ? p.s.p : (p.s.from + p.s.to) / 2;
    return { x0: x(p.g0), x1: x(p.g1), y0: y(at(p.s, p.f0)), y1: y(at(p.s, p.f1)), zone: u.zoneOf(mid) as number, ...(p.a == null ? { skip: true as const } : {}) };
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
  const lines = power ? line(power, y, true) : speed && threshold ? line(speed, (v) => y((v / threshold) * 100)) : own ? line(speed!, (v) => (Math.max(v, own.lo) - own.lo) / (own.hi - own.lo)) : [];
  const beats = hr.filter((v) => v > 0);
  const lo = Math.max(30, Math.floor((Math.min(...beats) - 10) / 10) * 10), hi = Math.ceil((Math.max(...beats) + 5) / 10) * 10;
  const pulse = beats.length > 1 ? line(hr, u.hrP ? (v) => y(u.hrP(v)) : (v) => (v - lo) / (hi - lo)) : [];
  return { blocks, tags, ref: y(100), minutes: Math.round(total / 60), ...(lines.length ? { ride: lines } : {}), ...(pulse.length ? { hr: pulse } : {}) };
}
