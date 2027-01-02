// Workouts the coach builds from your own words when the library has nothing like it ("2x8 threshold", "a
// running version of today's tempo"): the AI gives the steps in % of FTP (rides) or % of threshold pace (runs),
// they're checked and shown as a preview in the chat (photo.js draftCard), and only when you save it the workout
// is kept on the plan (plan.custom) and goes on the day like any library workout (same checks, same sync).

import { describe, flatten, useCustom } from "./workouts.js";
import { setWorkout } from "../plan/manage.js";
import type { Day, Plan } from "../../types.js";

const num = (x: string) => (typeof x === "string" ? Number(x.replace(/[^\d.]/g, "")) : Number(x));
const clampPct = (p: any) => Number.isFinite(p) && p >= 30 && p <= 200;

// One step from the AI: { minutes, percent } steady, { minutes, from_percent, to_percent } ramp, or
// { repeat, steps: [...] } (one level). Returns our step, or null when it doesn't make sense.
function step(x: any, depth = 0) {
  if (!x || typeof x !== "object") return null;
  const label = typeof x.label === "string" ? x.label.trim().slice(0, 40) : "";
  const L = label ? { label } : {};
  if (x.repeat != null || Array.isArray(x.steps)) {
    const reps = Math.round(num(x.repeat));
    if (depth > 0 || !(reps >= 1 && reps <= 30) || !Array.isArray(x.steps) || !x.steps.length) return null;
    const inner = x.steps.map((y: any) => step(y, 1));
    return inner.every(Boolean) ? { reps, steps: inner, ...L } : null;
  }
  const d = Math.round(num(x.minutes) * 60);
  if (!(d >= 5 && d <= 4 * 3600)) return null;
  if (x.from_percent != null || x.to_percent != null) {
    const from = Math.round(num(x.from_percent)),
      to = Math.round(num(x.to_percent));
    return clampPct(from) && clampPct(to) ? { d, from, to, ...L } : null;
  }
  const p = Math.round(num(x.percent));
  return clampPct(p) ? { d, p, ...L } : null;
}

// Category from what the workout does: the hardest zone it spends real time in.
export function categoryOf(steps: any, sport = "ride") {
  const segs = flatten(steps).filter((s: any) => s.p != null);
  const work = (lo: number, hi: number) =>
    segs.filter((s: any) => s.p >= lo && s.p < hi).reduce((a: any, s: any) => a + s.d, 0);
  if (sport === "run") {
    // Run zones (sport.js): threshold 95-101 % of threshold pace, VO2max to 112, faster is speed.
    const total = flatten(steps).reduce((a: any, s: any) => a + s.d, 0);
    if (work(113, 999) >= 120) return "speed";
    if (work(102, 113) >= 120) return "vo2max";
    if (work(95, 102) >= 300) return "threshold";
    if (work(88, 95) >= 600) return "steady";
    if (total >= 75 * 60) return "long";
    return total <= 40 * 60 && !segs.some((s: any) => s.p > 76) ? "recovery" : "easy";
  }
  if (work(150, 999) >= 30) return "sprint";
  if (work(121, 150) >= 60) return "anaerobic";
  if (work(106, 121) >= 120) return "vo2max";
  if (work(94, 106) >= 300) return "threshold";
  if (work(86, 94) >= 300) return "sweetspot";
  if (work(76, 86) >= 600) return "tempo";
  const total = flatten(steps).reduce((a: any, s: any) => a + s.d, 0);
  return total <= 50 * 60 && !segs.some((s: any) => s.p > 60) ? "recovery" : "endurance";
}

// AI steps to our steps, or null when any of them doesn't make sense.
export function parseSteps(list: any) {
  const steps = (Array.isArray(list) ? list : []).map((x) => step(x));
  return steps.length && steps.every(Boolean) ? steps : null;
}

// A workout the coach built, checked, as a draft for the chat's preview card (nothing is saved yet).
// Returns { draft } or { error }.
export function buildDraft(args: any, today: Day) {
  const sport = args?.sport === "run" ? "run" : "ride";
  const steps = parseSteps(args?.steps);
  if (!steps)
    return {
      error: `Steps need minutes and a % of ${sport === "run" ? "threshold pace" : "FTP"} (30-200), or a repeat with steps.`,
    };
  const total = flatten(steps).reduce((a: any, s: any) => a + s.d, 0);
  if (total < 15 * 60 || total > 6 * 3600)
    return { error: `A ${sport === "run" ? "run" : "ride"} should be between 15 minutes and 6 hours.` };
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(args?.date || "")) && args.date >= today ? String(args.date) : today;
  const name =
    String(args?.name || "")
      .trim()
      .slice(0, 60) || (sport === "run" ? "Custom run" : "Custom ride");
  const about = String(args?.about || "")
    .trim()
    .slice(0, 240);
  return {
    draft: { kind: sport, from: "coach", name, date, steps, ...(about ? { note: about } : {}), status: "pending" },
  };
}

// Keeps a workout made of our own steps on the plan (plan.custom) and puts it on `date`, in place of that day's
// workout. Returns { text, workout } or { error }. Mutates the plan.
export function placeCustom(
  plan: Plan,
  { name, about, steps, sport = "ride" }: any,
  date: string,
  today: string,
  aboutDefault = "",
): { error?: string; text?: string; workout?: any } {
  const id = "my-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  const run = sport === "run";
  const def = {
    id,
    cat: categoryOf(steps, sport),
    name:
      String(name || "")
        .trim()
        .slice(0, 60) || (run ? "Custom run" : "Custom ride"),
    about:
      String(about || "")
        .trim()
        .slice(0, 240) || aboutDefault,
    steps,
    ...(run ? { sport: "run" } : {}),
  };
  plan.custom = { ...(plan.custom || {}), [id]: def };
  useCustom(plan.custom);
  const res = setWorkout(plan, date, id, today);
  if (res.error) {
    delete plan.custom![id];
    useCustom(plan.custom);
    return res;
  }
  return { text: res.text, workout: describe(def) };
}
