// Rides the coach builds from your own words when the library has nothing like it ("2x8 threshold"): the AI
// gives the steps in % of FTP, they're checked and kept on the plan (plan.custom), and the ride goes on the day
// like any library workout (same checks, same Intervals.icu sync).

import { describe, flatten, useCustom } from "./workouts.js";
import { setWorkout } from "./manage.js";

const num = (x) => (typeof x === "string" ? Number(x.replace(/[^\d.]/g, "")) : Number(x));
const clampPct = (p) => Number.isFinite(p) && p >= 30 && p <= 200;

// One step from the AI: { minutes, percent } steady, { minutes, from_percent, to_percent } ramp, or
// { repeat, steps: [...] } (one level). Returns our step, or null when it doesn't make sense.
function step(x, depth = 0) {
  if (!x || typeof x !== "object") return null;
  const label = typeof x.label === "string" ? x.label.trim().slice(0, 40) : "";
  const L = label ? { label } : {};
  if (x.repeat != null || Array.isArray(x.steps)) {
    const reps = Math.round(num(x.repeat));
    if (depth > 0 || !(reps >= 1 && reps <= 30) || !Array.isArray(x.steps) || !x.steps.length) return null;
    const inner = x.steps.map((y) => step(y, 1));
    return inner.every(Boolean) ? { reps, steps: inner, ...L } : null;
  }
  const d = Math.round(num(x.minutes) * 60);
  if (!(d >= 5 && d <= 4 * 3600)) return null;
  if (x.from_percent != null || x.to_percent != null) {
    const from = Math.round(num(x.from_percent)), to = Math.round(num(x.to_percent));
    return clampPct(from) && clampPct(to) ? { d, from, to, ...L } : null;
  }
  const p = Math.round(num(x.percent));
  return clampPct(p) ? { d, p, ...L } : null;
}

// Category from what the ride does: the hardest zone it spends real time in.
function categoryOf(steps) {
  const segs = flatten(steps).filter((s) => s.p != null);
  const work = (lo, hi) => segs.filter((s) => s.p >= lo && s.p < hi).reduce((a, s) => a + s.d, 0);
  if (work(150, 999) >= 30) return "sprint";
  if (work(121, 150) >= 60) return "anaerobic";
  if (work(106, 121) >= 120) return "vo2max";
  if (work(94, 106) >= 300) return "threshold";
  if (work(86, 94) >= 300) return "sweetspot";
  if (work(76, 86) >= 600) return "tempo";
  const total = flatten(steps).reduce((a, s) => a + s.d, 0);
  return total <= 50 * 60 && !segs.some((s) => s.p > 60) ? "recovery" : "endurance";
}

// Builds the ride and puts it on `date`. Returns { text } or { error }. Mutates the plan.
export function customRide(plan, args, today) {
  const steps = (Array.isArray(args?.steps) ? args.steps : []).map((x) => step(x));
  if (!steps.length || !steps.every(Boolean)) return { error: "Steps need minutes and a % of FTP (30-200), or a repeat with steps." };
  const total = flatten(steps).reduce((a, s) => a + s.d, 0);
  if (total < 15 * 60 || total > 6 * 3600) return { error: "A ride should be between 15 minutes and 6 hours." };
  const name = String(args?.name || "").trim().slice(0, 60) || "Custom ride";
  const id = "my-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  const def = { id, cat: categoryOf(steps), name, about: String(args?.about || "").trim().slice(0, 240) || "Built by your coach from what you asked for.", steps };
  plan.custom = { ...(plan.custom || {}), [id]: def };
  useCustom(plan.custom);
  const res = setWorkout(plan, String(args?.date || ""), id, today);
  if (res.error) {
    delete plan.custom[id];
    useCustom(plan.custom);
    return res;
  }
  const w = describe(def);
  return { text: `${res.text} (${Math.round(w.duration / 60)} min, built for you)` };
}
