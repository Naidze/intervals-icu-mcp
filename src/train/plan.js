// Plan generator: turns a goal and weekly availability into a periodised plan of library workouts.
// Pure functions (no I/O), so the whole plan logic is testable.
//
// Shape of a plan (stored in KV as train:plan):
// { id, created, goal: { type, date, name, focus }, level, days: { "1": minutes, ... "7": minutes } (ISO weekday),
//   start, weeks: [{ n, start, phase, recovery, sessions: [{ date, workoutId, role, status }] }] }

import { addDays } from "../util.js";
import { WORKOUTS, workoutById } from "./workouts.js";

export const GOAL_TYPES = {
  event: "Get ready for an event",
  ftp: "Raise my FTP",
  fitness: "Get fitter and ride more",
};
// What kind of event: changes which hard sessions the peak phase uses.
export const FOCUS = {
  endurance: "Long ride or gran fondo",
  race: "Road race or criterium",
  climb: "Time trial or long climbs",
};
// [label, hint]
export const LEVELS = {
  beginner: ["New to structured training", "Few or no interval sessions so far. Hard days stay shorter."],
  intermediate: ["Some structured training", "You've done intervals before and ride most weeks."],
  advanced: ["Experienced", "Years of structured training. Harder sessions and more of them."],
};
export const PHASES = {
  base: { name: "Base", about: "Aerobic foundation: mostly endurance with one tempo or sweet spot day." },
  build: { name: "Build", about: "More intensity: sweet spot, threshold and some VO2max." },
  peak: { name: "Peak", about: "Race-specific hard sessions while volume eases a little." },
  taper: { name: "Taper", about: "Shorter, sharper rides so you arrive fresh." },
};
export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const MIN_WEEKS = 4, MAX_WEEKS = 24, DEFAULT_WEEKS = 12;

const weekday = (day) => ((new Date(day + "T12:00:00Z").getUTCDay() + 6) % 7) + 1; // 1 = Monday
export const mondayOf = (day) => addDays(day, 1 - weekday(day));
const daysBetween = (a, b) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 864e5);

// Phases for n weeks. Event plans end in a 1-week taper (2 for long plans).
export function phaseLayout(n, withTaper) {
  const taper = withTaper ? (n >= 12 ? 2 : 1) : 0;
  const rest = n - taper;
  const peak = Math.max(1, Math.round(rest * 0.2));
  const build = Math.max(1, Math.round(rest * 0.35));
  const base = Math.max(1, rest - peak - build);
  return [...Array(base).fill("base"), ...Array(build).fill("build"), ...Array(peak).fill("peak"), ...Array(taper).fill("taper")].slice(0, n);
}

// Every 4th week is a recovery week (never the last two weeks of an event plan, never the taper).
function recoveryWeeks(phases, isEvent) {
  return phases.map((p, i) => p !== "taper" && (i + 1) % 4 === 0 && !(isEvent && i >= phases.length - 2));
}

// Hard session categories per phase and goal, in order of priority (the first one goes on the best day).
function qualityFor(phase, goal) {
  const focus = goal.type === "event" ? goal.focus : goal.type === "ftp" ? "climb" : "endurance";
  if (phase === "base") return ["sweetspot", "tempo"];
  if (phase === "build") return focus === "race" ? ["threshold", "vo2max", "sweetspot"] : ["sweetspot", "threshold", "vo2max"];
  if (phase === "peak") {
    if (focus === "race") return ["vo2max", "anaerobic", "threshold"];
    if (focus === "climb") return ["threshold", "vo2max", "sweetspot"];
    return ["threshold", "sweetspot", "vo2max"];
  }
  return ["vo2max"]; // taper: one short sharp session
}

const LEVEL_SHIFT = { beginner: -2, intermediate: 0, advanced: 2 };

// Pick the workout of a category that fits `minutes` and is closest to the target level.
// `recent` workouts (the last few weeks') are allowed but count as 2 levels further away, so weeks don't repeat.
export function pickWorkout(cat, minutes, level, avoid = [], recent = []) {
  const fits = WORKOUTS.filter((w) => w.cat === cat && w.duration <= minutes * 60 && !avoid.includes(w.id));
  const pool = fits.length ? fits : WORKOUTS.filter((w) => w.cat === cat && w.duration <= minutes * 60);
  if (!pool.length) return null;
  return pool.reduce((best, w) => {
    const score = (x) => Math.abs(x.level - level) + (recent.includes(x.id) ? 2 : 0) - x.duration / 1e6; // tie: the longer one
    const d = score(w), bd = score(best);
    return d < bd ? w : best;
  });
}

// Longest endurance (or recovery) ride that fits, capped at `capMin`.
function enduranceFor(minutes, capMin) {
  const limit = Math.min(minutes, capMin) * 60;
  const end = WORKOUTS.filter((w) => w.cat === "endurance" && !w.id.includes("-bursts") && !w.id.includes("-tempo") && w.duration <= limit);
  if (end.length) return end.reduce((a, b) => (b.duration > a.duration ? b : a));
  const rec = WORKOUTS.filter((w) => w.cat === "recovery" && w.duration <= limit);
  return rec.length ? rec.reduce((a, b) => (b.duration > a.duration ? b : a)) : null;
}

// Choose which available days get hard sessions: spread out, never two in a row, long day kept for endurance.
// Strength days (set by the rider's own coach): no key ride on them or the day after, when the week allows.
function chooseQualityDays(avail, days, count, longDay, strength = []) {
  const cand = avail.filter((d) => d !== longDay || avail.length <= count);
  let best = null;
  const pick = (start, chosen) => {
    if (chosen.length === count) {
      if (!chosen.every((d, i) => i === 0 || d - chosen[i - 1] > 1)) return;
      // Prefer a rest day before a hard one, and avoid Sunday then Monday (hard days back to back across weeks).
      // Also prefer days with more time, and not the day after the long ride.
      const prev = (d) => (d === 1 ? 7 : d - 1);
      const score =
        chosen.reduce((s, d) => s + Math.min(days[d], 120) / 15 + (avail.includes(prev(d)) ? 0 : 5) - (prev(d) === longDay ? 8 : 0), 0) -
        (chosen.includes(1) && chosen.includes(7) ? 10 : 0) -
        chosen.reduce((s, d) => s + (strength.includes(d) ? 40 : 0) + (strength.includes(prev(d)) ? 25 : 0), 0);
      if (!best || score > best.score) best = { chosen: [...chosen], score };
      return;
    }
    for (let i = start; i < cand.length; i++) pick(i + 1, [...chosen, cand[i]]);
  };
  pick(0, []);
  return best ? best.chosen : cand.filter((_, i) => i % 2 === 0).slice(0, count);
}

// Build one week's sessions.
export function buildWeek({ weekStart, phase, recovery, weekInPhase, goal, level, days, isLast, recent = [], strength = [] }) {
  const avail = Object.keys(days).map(Number).filter((d) => days[d] >= 30).sort((a, b) => a - b);
  if (!avail.length) return [];
  const longDay = avail.reduce((a, b) => (days[b] > days[a] || (days[b] === days[a] && b > a) ? b : a));
  // Rotate the hard-session types week to week, so e.g. base alternates sweet spot and tempo.
  const all = qualityFor(phase, goal);
  const cats = all.map((_, i) => all[(i + weekInPhase) % all.length]);
  let nQuality = phase === "base" || phase === "taper" || recovery ? 1 : avail.length >= 4 ? 2 : 1;
  if (level === "advanced" && phase === "peak" && !recovery && avail.length >= 5) nQuality = 3;
  nQuality = Math.min(nQuality, Math.max(1, avail.length - 1), cats.length);
  const qDays = avail.length === 1 ? [] : chooseQualityDays(avail, days, nQuality, longDay, strength);

  // Level progresses through each phase and drops in recovery weeks and the taper.
  const target = Math.max(1, Math.min(10, 3 + weekInPhase * 2 + (LEVEL_SHIFT[level] || 0) - (recovery ? 3 : 0) - (phase === "taper" ? 3 : 0)));
  // The long ride grows through the base phase.
  let longCap = recovery ? 90 : phase === "taper" ? 75 : level === "beginner" ? 120 : 180;
  if (phase === "base" && !recovery) longCap = Math.min(longCap, 90 + 30 * weekInPhase);
  const easyCap = recovery || phase === "taper" ? 60 : 90;

  const sessions = [];
  const used = [];
  avail.forEach((d) => {
    const date = addDays(weekStart, d - 1);
    const mins = days[d];
    let w = null, role = "endurance";
    const qi = qDays.indexOf(d);
    if (qi >= 0) {
      // If nothing of that type fits the time, try the other hard types, then fall back to endurance.
      const fit = Math.min(mins, phase === "taper" ? 70 : mins);
      for (const cat of [cats[qi], ...all]) if (!w) w = pickWorkout(cat, fit, target, used, recent);
      // Non-event plans end with an FTP test to show the progress.
      if (isLast && goal.type !== "event" && qi === 0) w = pickWorkout("test", mins, 1) || w;
      role = w ? (w.cat === "test" ? "test" : "quality") : "endurance";
      if (!w) w = enduranceFor(mins, easyCap);
    } else if (d === longDay && avail.length > 1) {
      w = enduranceFor(mins, longCap);
      role = "long";
    } else {
      // The day after a hard session stays easy; otherwise a normal endurance ride.
      const afterHard = qDays.includes(d - 1) || strength.includes(d);
      w = afterHard || recovery ? enduranceFor(mins, Math.min(easyCap, 60)) : enduranceFor(mins, easyCap);
      if (strength.includes(d) && mins > 45) w = enduranceFor(mins, 60);
      if (afterHard && mins <= 45) w = pickWorkout("recovery", mins, 5);
      role = afterHard ? "easy" : "endurance";
    }
    // Last day before an event: short openers ride.
    if (isLast && goal.type === "event" && date === addDays(goal.date, -1)) {
      w = pickWorkout("recovery", Math.min(mins, 45), 10);
      role = "openers";
    }
    if (!w || (goal.type === "event" && date >= goal.date)) return;
    used.push(w.id);
    sessions.push({ date, workoutId: w.id, role, status: "planned" });
  });
  return sessions;
}

// Validates and normalises the goal form. Returns { error } or { goal, level, days }.
export function parseDaysForm(form) {
  const days = {};
  for (let d = 1; d <= 7; d++) {
    const m = Number(form.get("day" + d) || 0);
    if (m >= 30 && m <= 360) days[d] = Math.round(m);
  }
  if (Object.keys(days).length < 2) return { error: "Pick at least 2 days you can ride." };
  const strength = [...new Set(form.getAll("strength").map(Number).filter((d) => d >= 1 && d <= 7))].sort();
  return { days, strength };
}

export function parseGoalForm(form, today) {
  const type = String(form.get("type") || "");
  if (!GOAL_TYPES[type]) return { error: "Pick a goal." };
  const goal = { type };
  if (type === "event") {
    const date = String(form.get("date") || "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { error: "Pick the event date." };
    const weeks = daysBetween(mondayOf(today), date) / 7;
    if (weeks < MIN_WEEKS - 1) return { error: `The event needs to be at least ${MIN_WEEKS - 1} weeks away.` };
    if (weeks > 52) return { error: "Pick an event within the next year." };
    goal.date = date;
    goal.name = String(form.get("name") || "").trim().slice(0, 80) || "My event";
    goal.focus = FOCUS[form.get("focus")] ? String(form.get("focus")) : "endurance";
  }
  const level = LEVELS[form.get("level")] ? String(form.get("level")) : "intermediate";
  const wk = parseDaysForm(form);
  if (wk.error) return wk;
  return { goal, level, ...wk };
}

// Generate the whole plan. The first week starts on the Monday of `today` (or `start`, when re-planning
// an existing plan); days before today are left out.
export function generatePlan({ goal, level, days, strength = [] }, today, start = mondayOf(today)) {
  const isEvent = goal.type === "event";
  const n = isEvent ? Math.max(MIN_WEEKS, Math.min(MAX_WEEKS, Math.ceil((daysBetween(start, goal.date) + 1) / 7))) : DEFAULT_WEEKS;
  const phases = phaseLayout(n, isEvent);
  const rec = recoveryWeeks(phases, isEvent);
  const weeks = [];
  const seen = {};
  let recent = [];
  phases.forEach((phase, i) => {
    seen[phase] = (seen[phase] || 0) + (rec[i] ? 0 : 1);
    const weekStart = addDays(start, i * 7);
    const built = buildWeek({ weekStart, phase, recovery: rec[i], weekInPhase: Math.max(0, seen[phase] - 1), goal, level, days, isLast: i === n - 1, recent, strength });
    recent = [...built.map((s) => s.workoutId), ...recent].slice(0, 15); // about the last 3 weeks
    const sessions = built.filter((s) => s.date >= today);
    weeks.push({ n: i + 1, start: weekStart, phase, recovery: rec[i], sessions });
  });
  if (!isEvent) goal.date = addDays(start, n * 7 - 1);
  return { id: Date.now().toString(36), created: today, goal, level, days, strength, start, weeks };
}

// ---- reading a plan ----

export const allSessions = (plan) => plan.weeks.flatMap((w) => w.sessions);
export const sessionOn = (plan, date) => allSessions(plan).filter((s) => s.date === date);
export const weekOf = (plan, date) => plan.weeks.find((w) => date >= w.start && date <= addDays(w.start, 6)) || null;
export const weekLoad = (week) => week.sessions.reduce((a, s) => a + (workoutById(s.workoutId)?.tss || 0), 0);
export const weekTime = (week) => week.sessions.reduce((a, s) => a + (workoutById(s.workoutId)?.duration || 0), 0);

// External id for the plan's workout on a date: one plan workout per day, so re-syncing replaces it.
export const planExternalId = (date) => `train-plan-${date}`;

// New riding or strength days mid-plan: rebuild from today on with the same goal and phases;
// sessions before today (done, missed or skipped) stay as they were.
export function replanFuture(plan, { days, strength }, today) {
  const fresh = generatePlan({ goal: { ...plan.goal }, level: plan.level, days, strength }, today, plan.start);
  plan.days = days;
  plan.strength = strength;
  plan.weeks = plan.weeks.map((w, i) => {
    const nw = fresh.weeks[i];
    const keep = w.sessions.filter((s) => s.date < today);
    return { ...w, sessions: [...keep, ...(nw ? nw.sessions.filter((s) => s.date >= today) : [])] };
  });
  return plan;
}
