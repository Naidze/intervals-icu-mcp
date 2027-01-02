// Ride debrief: what happened inside a finished ride, worked out with rules from its power and heart rate (no AI).
//
//  - A workout with efforts: each rep of the main set (power against target, heart rate), then up to three moments
//    that mattered: how it opened, where heart rate started to climb at the same power, how the last rep went.
//  - A steady ride: how much of it was in the right range, time spent above FTP, and aerobic drift (how much more
//    heart rate the same power cost in the second half).
//
// It's worked out once from the second-by-second streams when the ride is scored (daily.ts scoreDone) and kept in the
// ride's own record (KV watts:ride:<date>, field `d`), so it costs no extra KV write. A short line for the coach goes
// in the plan (s.actual.debrief). Rides scored before this existed are worked out from their 30 s trace when opened.

import { matchSteps } from "./score.js";
import { flatten, workoutById } from "./workouts.js";
import { allSessions } from "../plan/planweeks.js";
import type { Day, Plan, Session, Step } from "../../types.js";

export type Tone = "good" | "ok" | "watch";
/** A moment on the ride: seg = index of the planned step it happened in (flatten order), for the pin on the graph. */
export interface Moment {
  seg: number;
  /** Where in the step (0-1), when it isn't the middle. */
  at?: number;
  tone: Tone;
  title: string;
  text: string;
}
/** One rep of the main set. done: seconds ridden when it was cut short. hr: average over its second half. */
export interface Rep {
  seg: number;
  d: number;
  target: number;
  power: number;
  hr: number | null;
  done?: number;
}
export interface Debrief {
  kind: "reps" | "steady";
  /** Main set (reps) or the ride's main part (steady): seconds of one rep, its % FTP, planned count. */
  d: number;
  pct: number;
  n: number;
  power: number;
  hr: number | null;
  /** reps: % the last rep was under the first ones (negative: stronger). steady: aerobic drift in %. */
  fade?: number | null;
  drift?: number | null;
  /** steady: share of the riding in the planned range, 0-1. */
  steady?: number;
  reps: Rep[];
  moments: Moment[];
  tip: string;
}

const mean = (a: number[]) => (a.length ? a.reduce((t, v) => t + v, 0) / a.length : 0);
const hrMean = (hr: number[] | null, a: number, b: number) => {
  const v = (hr || []).slice(Math.round(a), Math.round(b)).filter((x) => x > 0);
  return v.length > (b - a) * 0.5 ? Math.round(mean(v)) : null;
};
const peak = (hr: number[] | null, a: number, b: number) =>
  Math.round(Math.max(0, ...(hr || []).slice(Math.round(a), Math.round(b)))) || null;
const mins = (s: number) => `${Math.round(s / 60)} min`;
const repWord = (n: number, of: number) => (of === 1 ? "The effort" : n === of ? "The last rep" : `Rep ${n}`);

// The reps the workout is about: among the hard steps, the group of equal ones (same length and target) with the
// most time in it, weighted by how hard it is so a tempo warm-up block doesn't beat the VO2max set.
function mainSet(steps: ReturnType<typeof matchSteps>) {
  const groups = new Map<string, number[]>();
  steps.forEach((s, i) => {
    if (!s.work) return;
    const k = `${s.d}/${Math.round(s.pct)}`;
    groups.set(k, [...(groups.get(k) || []), i]);
  });
  let best: number[] = [],
    top = 0;
  for (const idx of groups.values()) {
    const v = idx.reduce((t, i) => t + steps[i].d * (steps[i].pct / 100) ** 2, 0);
    if (v > top) [best, top] = [idx, v];
  }
  return best;
}

/** power, hr: one value per second (res 1), or each 30 s average repeated 30 times (res 30). Null when there's nothing to say. */
export function debriefOf(
  planned: Step[] | undefined,
  power: number[] | null,
  hr: number[] | null,
  ftp: number | null | undefined,
  res = 1,
): Debrief | null {
  if (!planned?.length || !power?.length || !ftp) return null;
  const segs = flatten(planned).filter((s: any) => s.d > 0);
  const m = matchSteps(planned, power, ftp, res);
  const set = mainSet(m);
  // On the 30 s trace, reps under 2 minutes are smeared into the easy riding around them: nothing true to say.
  if (set.length && res > 1 && m[set[0]].d < 4 * res) return null;
  const hardPlanned = segs.some((s: any) => (s.p != null ? s.p : (s.from + s.to) / 2) >= 80);
  if (set.length) return repsDebrief(m, set, segs, hr, ftp);
  return hardPlanned ? null : steadyDebrief(segs, power, hr, ftp);
}

function repsDebrief(
  m: ReturnType<typeof matchSteps>,
  set: number[],
  segs: any[],
  hr: number[] | null,
  ftp: number,
): Debrief | null {
  const first = m[set[0]];
  const pct = Math.round(first.pct),
    target = first.target;
  const planned = segs.filter(
    (s: any) => Math.round(s.d) === first.d && Math.round(s.p != null ? s.p : (s.from + s.to) / 2) === pct,
  ).length;
  // A rep that never got near its target wasn't ridden.
  const reps: Rep[] = set
    .filter((i) => m[i].power >= 0.75 * target)
    .map((i) => {
      const s = m[i],
        len = s.done || s.d;
      // Heart rate lags the effort: its second half says what it cost. Under 90 s it never settles, so
      // the highest reading up to 20 s after the rep stands for it.
      return {
        seg: i,
        d: s.d,
        target,
        power: s.power,
        hr: len >= 90 ? hrMean(hr, s.start + len / 2, s.start + len) : peak(hr, s.start, s.start + len + 20),
        ...(s.done && s.done < 0.9 * s.d ? { done: s.done } : {}),
      };
    });
  if (!reps.length) return null;
  const n = reps.length,
    last = reps[n - 1],
    open = reps[0];
  const sprint = pct >= 150; // sprints: more is better, no "started too hard"
  const off = (r: Rep) => r.power / target - 1;
  const w = (v: number) => `${v} W`;
  const moments: Moment[] = [];

  // 1. The opening
  const o = off(open);
  if (open.power >= target * 1.05 && !sprint)
    moments.push({
      seg: open.seg,
      tone: "ok",
      title: "A strong start",
      text: `${w(open.power)}, ${open.power - target} W over the target of ${w(target)}.`,
    });
  else if (o >= -0.03)
    moments.push({
      seg: open.seg,
      tone: "good",
      title: sprint ? "Sharp from the start" : "Right on target from the start",
      text: `${w(open.power)} with a target of ${w(target)}.`,
    });
  else
    moments.push({
      seg: open.seg,
      tone: "ok",
      title: "A gentle start",
      text: `${w(open.power)}, ${target - open.power} W under the target of ${w(target)}.`,
    });

  // 2. Where heart rate climbed for the same power (6 beats or more, power no higher than 2% above the first rep)
  const climbed = open.hr
    ? reps.find((r, i) => i > 0 && r.hr && r.hr - open.hr! >= 6 && r.power <= open.power * 1.02)
    : undefined;
  if (climbed)
    moments.push({
      seg: climbed.seg,
      tone: "ok",
      title: "Heart rate started to climb",
      text: `${climbed.power < open.power * 0.98 ? "Slightly less" : "The same"} power as the first rep, ${climbed.hr! - open.hr!} beats higher.`,
    });

  // 3. The end: cut short, slipped or held
  const before = n > 2 ? mean(reps.slice(0, -1).map((r) => r.power)) : open.power;
  const fade = n > 1 ? Math.round((1 - last.power / before) * 1000) / 10 : null;
  const cut = [...reps].reverse().find((r) => r.done);
  if (cut)
    moments.push({
      seg: cut.seg,
      tone: "watch",
      title: `${repWord(reps.indexOf(cut) + 1, planned)} was cut short`,
      text: `${mins(cut.done!)} of ${mins(cut.d)}, at ${w(cut.power)}.`,
    });
  else if (n > 1 && fade! >= 4)
    moments.push({
      seg: last.seg,
      tone: "watch",
      title: `The last rep slipped to ${w(last.power)}`,
      text: `${Math.round(fade!)}% under the ones before it.`,
    });
  else if (n > 1 && fade! <= -3)
    moments.push({
      seg: last.seg,
      tone: "good",
      title: "You finished stronger",
      text: `${w(last.power)} in the last rep, your ${last.power >= Math.max(...reps.map((r) => r.power)) ? "best" : "closing effort"} of the set.`,
    });
  else if (n > 1)
    moments.push({
      seg: last.seg,
      tone: "good",
      title: "You held it to the end",
      text: `${w(last.power)} in the last rep, level with the ones before it.`,
    });

  const avg = Math.round(mean(reps.map((r) => r.power)));
  const missing = planned - n;
  const tip =
    missing > 0
      ? `You did ${n} of ${planned} reps. Next time drop the target by about 5 W if that's what it takes to finish the set: all the reps count for more than a few perfect ones.`
      : cut
        ? "If the efforts get too long, a short breather and then finishing the time still counts. Don't chase lost minutes."
        : fade != null && fade >= 4 && o >= 0.03 && !sprint
          ? `The first rep was the hardest one. Next time open at ${target} W and save the extra for the end.`
          : fade != null && fade >= 4
            ? "The set was right at your limit, which is fine for a hard day. Next time make sure you have eaten well in the hours before, and keep the first two reps calm."
            : avg < target * 0.95
              ? "The power was a little under target throughout. If that happens again on fresh legs, tell the coach and we look at your FTP."
              : climbed
                ? "Power held while heart rate rose, a normal sign of the work piling up. Drink between the efforts and keep the easy parts truly easy."
                : "Even power from first to last. That is how this workout should look.";
  return {
    kind: "reps",
    d: first.d,
    pct,
    n: planned,
    power: avg,
    hr: reps.every((r) => r.hr) ? Math.round(mean(reps.map((r) => r.hr!))) : null,
    fade,
    reps,
    moments: inOrder(moments),
    tip,
  };
}

function steadyDebrief(segs: any[], power: number[], hr: number[] | null, ftp: number): Debrief | null {
  // Moving seconds only (a stop has neither power nor heart rate); smoothed a little for the range check.
  const p: number[] = [],
    h: number[] = [];
  power.forEach((v, i) => {
    const b = hr?.[i] || 0;
    if (v > 0 || b > 0 || !hr) (p.push(v), h.push(b));
  });
  if (p.length < 1200) return null;
  // The main step: the longest one that isn't a ramp.
  let main = -1;
  segs.forEach((s: any, i: number) => {
    if (s.p != null && (main < 0 || s.d > segs[main].d)) main = i;
  });
  if (main < 0) return null;
  const pct = segs[main].p;
  // Leave out the first 10 minutes (warming up) and the last 5.
  const a = Math.min(600, Math.round(p.length * 0.15)),
    b = p.length - Math.min(300, Math.round(p.length * 0.08));
  const core = p.slice(a, b),
    hcore = h.slice(a, b);
  const roll: number[] = [];
  for (let i = 0, t = 0; i < core.length; i++) {
    t += core[i] - (i >= 30 ? core[i - 30] : 0);
    roll.push(t / Math.min(30, i + 1));
  }
  const hot = roll.filter((v) => v > ftp).length;
  const steady =
    roll.filter((v) => v >= ftp * (pct / 100) * 0.75 && v <= Math.max(0.8 * ftp, ftp * (pct / 100) * 1.15)).length /
    roll.length;
  const avg = Math.round(mean(core)),
    avgHr = hrMean(hcore, 0, hcore.length);
  // Aerobic drift: power per heartbeat in the first half against the second. Only from 40 minutes, with heart rate
  // on most of it and halves ridden about as hard as each other (otherwise it says more about the route).
  let drift: number | null = null;
  const half = Math.floor(core.length / 2);
  const h1 = hrMean(hcore, 0, half),
    h2 = hrMean(hcore, half, hcore.length);
  const p1 = mean(core.slice(0, half)),
    p2 = mean(core.slice(half));
  if (core.length >= 2400 && h1 && h2 && p1 > 0 && p2 > 0 && Math.abs(p2 / p1 - 1) <= 0.12)
    drift = Math.round((1 - p2 / h2 / (p1 / h1)) * 1000) / 10;

  const moments: Moment[] = [];
  const share = Math.round(steady * 100);
  if (share >= 80)
    moments.push({
      seg: main,
      at: 0.2,
      tone: "good",
      title: "Steady, just as planned",
      text: `${share}% of the ride in the right range, ${avg} W on average.`,
    });
  else
    moments.push({
      seg: main,
      at: 0.2,
      tone: "ok",
      title: "Power moved around",
      text: `${share}% of the ride in the right range. Hills, wind and traffic do that.`,
    });
  if (hot >= 120)
    moments.push({
      seg: main,
      tone: "watch",
      title: `${mins(hot)} above your FTP`,
      text: "More than an easy ride needs. It adds fatigue without adding much.",
    });
  if (drift != null) {
    if (drift < 5)
      moments.push({
        seg: main,
        at: 0.8,
        tone: "good",
        title: "Heart rate stayed with you",
        text:
          drift <= 0.5
            ? "No drift at all in the second half."
            : `Only ${drift.toFixed(1)}% drift in the second half. Under 5% is a strong aerobic base.`,
      });
    else
      moments.push({
        seg: main,
        at: 0.8,
        tone: drift < 8 ? "ok" : "watch",
        title: "Heart rate crept up",
        text: `The same power cost ${drift.toFixed(1)}% more heartbeats in the second half.`,
      });
  }
  const tip =
    hot >= 120
      ? "On the next easy ride, let the short climbs slow you down instead of pushing over them."
      : drift != null && drift >= 5
        ? "Heat, too little to drink and tired legs all do this. Drink early next time, and if it keeps happening, a slightly easier pace builds more."
        : drift != null
          ? "This pace is comfortable for you now. Longer rides at the same effort are the next step."
          : "Easy riding like this is what your hard days stand on.";
  return {
    kind: "steady",
    d: segs[main].d,
    pct: Math.round(pct),
    n: 1,
    power: avg,
    hr: avgHr,
    drift,
    steady: Math.round(steady * 100) / 100,
    reps: [],
    moments,
    tip,
  };
}

/** How many reps each set of the workout has (3×8: [8, 8, 8]), a new set after a clearly longer break; [] for one set. */
export function setSizes(planned: Step[] | undefined, reps: Rep[]): number[] {
  const segs = flatten(planned || []).filter((s: any) => s.d > 0);
  const breaks = reps.slice(1).map((r, i) => Math.max(0, ...segs.slice(reps[i].seg + 1, r.seg).map((s: any) => s.d)));
  const usual = Math.min(...breaks);
  const sets = [1];
  for (const b of breaks) b > usual * 1.5 ? sets.push(1) : sets[sets.length - 1]++;
  return sets.length > 1 ? sets : [];
}

// Pins are numbered from left to right on the graph.
const inOrder = (m: Moment[]) =>
  m
    .map((x, i) => [x, i] as const)
    .sort((a, b) => a[0].seg - b[0].seg || a[1] - b[1])
    .map(([x]) => x);

/** From the saved 30 s trace, for rides scored before debriefs were kept. */
export function debriefFromTrace(planned: Step[] | undefined, trace: any): Debrief | null {
  if (!trace?.w?.length || !trace.ftp) return null;
  const sec = (a: number[] | undefined) => (a?.length ? a.flatMap((v) => new Array(trace.step).fill(v || 0)) : null);
  return debriefOf(planned, sec(trace.w), sec(trace.h), trace.ftp, trace.step);
}
export const rideDebrief = (s: Session, trace: any): Debrief | null =>
  s.status !== "done" ? null : trace?.d || debriefFromTrace(workoutById(s.workoutId)?.steps, trace);

/** One line for the coach (today's note and the chat), kept with the session in the plan. */
export function debriefLine(d: Debrief): string {
  const repLen = d.d % 60 ? `${d.d} s` : `${d.d / 60} min`;
  if (d.kind === "reps") {
    const list = d.reps.length <= 8 ? d.reps.map((r) => r.power).join(", ") + " W" : `average ${d.power} W`;
    return `${d.reps.length} of ${d.n} × ${repLen} at a target of ${d.reps[0].target} W: ${list}${d.hr && d.reps.length > 1 ? `, heart rate ${d.reps[0].hr} → ${d.reps[d.reps.length - 1].hr} bpm` : ""}`;
  }
  return `steady ride, ${Math.round((d.steady || 0) * 100)}% in the planned range at ${d.power} W${d.drift != null ? `, heart rate drift ${d.drift.toFixed(1)}%` : ""}`;
}

// ---- the last ride like it ----

/** How alike two workouts are (0: not comparable): the same workout, or the same kind of set. */
export function likeness(aId: string, bId: string): number {
  const a = workoutById(aId),
    b = workoutById(bId);
  if (!a || !b || (a.sport || "ride") !== (b.sport || "ride")) return 0;
  if (a.id === b.id) return 3;
  const [x, y] = [shape(a.steps), shape(b.steps)];
  if (!x || !y || x.hard !== y.hard) return 0;
  const near = (p: number, q: number, by: number) => Math.min(p, q) / Math.max(p, q) >= by;
  // Reps: about the same length and target. Steady: about the same ride length.
  if (x.hard) return Math.abs(x.pct - y.pct) <= 3 && near(x.d, y.d, 0.65) ? (x.d === y.d ? 2 : 1) : 0;
  return Math.abs(x.pct - y.pct) <= 8 && near(a.duration, b.duration, 0.6) ? 1 : 0;
}
function shape(steps: Step[]) {
  const segs = flatten(steps)
    .filter((s: any) => s.d > 0)
    .map((s: any) => ({ d: Math.round(s.d), pct: s.p != null ? s.p : (s.from + s.to) / 2 }));
  const hard = segs.filter((s) => s.pct >= 80);
  if (!hard.length) {
    const main = segs.reduce((m, s) => (!m || s.d > m.d ? s : m), null as any);
    return main ? { hard: false, d: main.d, pct: main.pct } : null;
  }
  const by = new Map<string, { d: number; pct: number; v: number }>();
  for (const s of hard) {
    const k = `${s.d}/${Math.round(s.pct)}`,
      g = by.get(k) || { ...s, v: 0 };
    g.v += s.d * (s.pct / 100) ** 2;
    by.set(k, g);
  }
  const g = [...by.values()].reduce((m, x) => (x.v > m.v ? x : m));
  return { hard: true, d: g.d, pct: g.pct };
}

/** The done rides a new plan takes along from the old one, newest last: only their day and workout. */
export function pastRides(old: Plan, today: Day): { date: Day; workoutId: string }[] {
  const mine = allSessions(old)
    .filter(
      (s) =>
        s.date <= today && s.status === "done" && s.actual?.scored?.power && !String(s.workoutId).startsWith("custom"),
    )
    .map((s) => ({ date: s.date, workoutId: s.workoutId }));
  return [...(old.past || []).filter((p: any) => !mine.some((m) => m.date === p.date)), ...mine].slice(-60);
}

/** Earlier rides in the plan to compare with, best first: the same workout, then the same kind; newest first. */
export function earlierLike(plan: Plan, s: Session): { date: Day; workoutId: string }[] {
  const mine = allSessions(plan).filter((x) => x.status === "done" && x.actual?.scored?.power !== false);
  return [...(plan.past || []).filter((p: any) => !mine.some((m) => m.date === p.date)), ...mine]
    .filter((x) => x.date < s.date)
    .map((x) => [x, likeness(s.workoutId, x.workoutId)] as const)
    .filter(([, l]) => l > 0)
    .sort((a, b) => b[1] - a[1] || b[0].date.localeCompare(a[0].date))
    .map(([x]) => x);
}

export interface Compare {
  date: Day;
  name: string;
  same: boolean;
  /** label, value, whether it's better (null: neither) */
  rows: [string, string, boolean | null][];
}
export function compareRides(
  now: Debrief,
  was: Debrief,
  before: { date: Day; workoutId: string },
  same: boolean,
): Compare | null {
  if (now.kind !== was.kind) return null;
  const sign = (v: number, unit: string) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v)}${unit}`;
  const rows: Compare["rows"] = [];
  const dw = now.power - was.power;
  rows.push([
    now.kind === "reps" ? "Average rep" : "Average power",
    sign(dw, " W"),
    now.kind === "reps" && Math.abs(dw) >= 2 ? dw > 0 : null,
  ]);
  // Short reps are judged on their peak heart rate, longer ones on the average: never one against the other.
  if (now.hr && was.hr && (now.kind === "steady" || now.d < 90 === was.d < 90)) {
    const dh = now.hr - was.hr;
    // Lower heart rate is only good news at the same power or more; higher only bad at the same power or less.
    rows.push(["Heart rate", sign(dh, " bpm"), dh <= -2 && dw >= -2 ? true : dh >= 2 && dw <= 2 ? false : null]);
  }
  if (now.kind === "reps" && now.fade != null && was.fade != null) {
    const f = (v: number) => `${Math.max(0, Math.round(v))}%`;
    const d = Math.round(Math.max(0, now.fade)) - Math.round(Math.max(0, was.fade));
    rows.push([`Fade, was ${f(was.fade)}`, f(now.fade), d ? d < 0 : null]);
  }
  if (now.kind === "steady" && now.drift != null && was.drift != null) {
    const f = (v: number) => `${Math.max(0, v).toFixed(1)}%`;
    const d = now.drift - was.drift;
    rows.push([`Drift, was ${f(was.drift)}`, f(now.drift), Math.abs(d) >= 1 ? d < 0 : null]);
  }
  return { date: before.date, name: workoutById(before.workoutId)?.name || "", same, rows };
}
