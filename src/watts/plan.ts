// Plan generator: turns a goal and weekly availability into a periodised plan of library workouts.
// Pure functions (no I/O), so the whole plan logic is testable.
//
// Shape of a plan (stored in KV as watts:plan):
// { id, created, goal: { type, date, name, focus }, level, days: { "1": minutes, ... "7": minutes } (ISO weekday),
//   start, weeks: [{ n, start, phase, recovery, sessions: [{ date, workoutId, role, status }] }] }

import { addDays } from "../util.js";
import type { Day, Goal, Plan, Session, Week } from "../types.js";
import { fitsPlan } from "./profile.js";
import { placeOn } from "./place.js";
import { isNew, placeCheck, placeStart } from "./starttest.js";
import { FIRST_HR_TEST, HR_TEST, goesByHr, libraryFor, workoutById } from "./workouts.js";
import { FOCUS, GOAL_HINTS, GOAL_TYPES, LIMITS, RUN_FOCUS, RUN_GOAL_HINTS, RUN_GOAL_TYPES, hardCapFor, isRunGoal, profileFor, targetLevel, testWeeks } from "./methods.js";

// Goal types and event kinds live in methods.js (the goal profiles); re-exported for the pages.
export { FOCUS, GOAL_HINTS, GOAL_TYPES, RUN_FOCUS, RUN_GOAL_HINTS, RUN_GOAL_TYPES };
// [label, hint]
export const LEVELS: Record<string, string[]> = {
  beginner: ["New to structured training", "Few or no interval sessions so far. Hard days stay shorter."],
  intermediate: ["Some structured training", "You've done intervals before and train most weeks."],
  advanced: ["Experienced", "Years of structured training. Harder sessions and more of them."],
};
export const PHASES: Record<string, { name: string; about: string; }> = {
  base: { name: "Base", about: "Aerobic foundation: mostly endurance with one tempo or sweet spot day." },
  build: { name: "Build", about: "More intensity: sweet spot, threshold and some VO2max." },
  peak: { name: "Peak", about: "Race-specific hard sessions while volume eases a little." },
  taper: { name: "Taper", about: "Shorter, sharper rides so you arrive fresh." },
};
// The same phases for a running plan.
export const RUN_PHASE_ABOUT: Record<string, string> = {
  base: "Easy running with strides, a long run that grows, and one hill or steady session.",
  build: "Threshold and VO2max sessions on top of the easy running.",
  peak: "Race-pace sessions while the long run holds steady.",
  taper: "Less running, a little sharp work so you arrive fresh.",
};
export const phaseAbout = (phase: string, goal: any) => (isRunGoal(goal) ? RUN_PHASE_ABOUT[phase] : PHASES[phase].about);
export const goalName = (goal: any) => (goal.type === "event" ? goal.name : (isRunGoal(goal) ? RUN_GOAL_TYPES : GOAL_TYPES)[goal.type]);
export { isRunGoal };
export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const MIN_WEEKS = 4, DEFAULT_WEEKS = LIMITS.defaultWeeks;
export const MAX_WEEKS = 24;

export const weekday = (day: Day) => ((new Date(day + "T12:00:00Z").getUTCDay() + 6) % 7) + 1; // 1 = Monday
export const mondayOf = (day: Day) => addDays(day, 1 - weekday(day));
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 864e5);
const longDay = (day: Day) => new Date(day + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

// An event plan always runs to the event, so the event has to fall within the longest plan: from the first
// Monday that is allowed to the Sunday of the last week.
export const firstEventDay = (today: Day) => addDays(mondayOf(today), (MIN_WEEKS - 1) * 7);
export const lastEventDay = (today: Day) => addDays(mondayOf(today), MAX_WEEKS * 7 - 1);
// The first day the event plan for `date` can be made.
const planOpens = (date: Day) => addDays(mondayOf(date), -(MAX_WEEKS - 1) * 7);
export const maxPlanNote = (today: Day) => `A plan can be up to ${MAX_WEEKS} weeks long, so the latest date you can pick now is ${longDay(lastEventDay(today))}.`;
// GOAL_JS on the goal form says the same as soon as a date is picked: it fills in {opens}.
export const TOO_FAR = `That date is too far away: a plan can be up to ${MAX_WEEKS} weeks long. You can make the plan for it from {opens}. Until then, pick another goal, like building your base.`;

// Phases for n weeks, split by the goal's profile (base / build / peak shares). Event plans end in a
// 1-week taper (2 for long plans).
export function phaseLayout(n: any, withTaper: boolean, split = [0.45, 0.35, 0.2]) {
  const taper = withTaper ? (n >= 12 ? 2 : 1) : 0;
  const rest = n - taper;
  const peak = split[2] ? Math.max(1, Math.round(rest * split[2])) : 0;
  const build = Math.max(1, Math.round(rest * split[1]));
  const base = Math.max(1, rest - peak - build);
  return [...Array(base).fill("base"), ...Array(build).fill("build"), ...Array(peak).fill("peak"), ...Array(taper).fill("taper")].slice(0, n);
}

// Every 4th week is a recovery week (never the last two weeks of an event plan, never the taper).
function recoveryWeeks(phases: any, isEvent: boolean) {
  return phases.map((p: string, i: number) => p !== "taper" && (i + 1) % LIMITS.recoveryEvery === 0 && !(isEvent && i >= phases.length - 2));
}

// Hard session categories per phase and goal, in order of priority (the first one goes on the best day).
const qualityFor = (phase: string|number, goal: Goal) => profileFor(goal).quality[phase] || ["vo2max"];

// By heart rate, a goal built on sprints and short efforts has none left: its hard days train these instead.
const HR_HARD = ["vo2max", "threshold", "sweetspot", "tempo"];

/** Rides on a plan set by heart rate (goal.hr) that need power, from `from` on: each becomes one of the same kind and
 *  about the same length that doesn't, or the nearest hard kind. Rides you picked or built yourself stay. With power only
 *  indoors it goes by where each ride is: one swapped for a day outdoors comes back indoors (s.inside). Returns how many. */
export function hrRidesOnly(plan: Plan, from: Day): number {
  let n = 0;
  for (const s of allSessions(plan)) {
    if (s.status !== "planned" || s.date < from) continue;
    const at = placeOn(plan, s.date);
    if (s.inside && s.inside.to !== s.workoutId) delete s.inside; // changed since
    if (at ? at === "in" : !plan.goal?.hr) {
      if (s.inside && workoutById(s.inside.id)) {
        s.workoutId = s.inside.id;
        if (s.inside.role) s.role = s.inside.role;
        n++;
      }
      delete s.inside;
      continue;
    }
    const w = s.adapted !== "manual" ? workoutById(s.workoutId) : null;
    if (!w || w.custom || goesByHr(w)) continue;
    const mins = Math.round(w.duration / 60);
    let to = w.cat === "endurance" ? enduranceFor(mins, mins, "", "ride", false, true) : null;
    if (s.start && isNew(plan)) to = workoutById(FIRST_HR_TEST);
    else if (w.cat === "test" && workoutById(HR_TEST).duration <= Math.max(mins, minutesOn(plan, s.date)) * 60) to = workoutById(HR_TEST);
    for (const cat of [w.cat, ...HR_HARD]) to ||= pickWorkout(cat, mins, w.level, [], [], [], "ride", true);
    if (!to) continue;
    if (at) s.inside = { id: w.id, to: to.id, ...(s.role ? { role: s.role } : {}) };
    else delete s.focus;
    if (s.role === "test" && to.cat !== "test") s.role = "quality";
    s.workoutId = to.id;
    n++;
  }
  return n;
}

// Pick the workout of a category that fits `minutes` and is closest to the target level.
// `recent` workouts (the last few weeks') are allowed but count as 2 levels further away, so weeks don't repeat.
// Workouts whose id holds one of `prefer` (the goal's signature sessions) count as 1.5 levels closer.
// `sport` picks from the running library instead of the rides; `hr` only rides that work by heart rate.
export function pickWorkout(cat: string, minutes: number, level: number, avoid: any[] = [], recent: any[] = [], prefer: any[] = [], sport = "ride", hr = false) {
  const lib = libraryFor(sport, hr).filter((w: any) => !w.first); // first tests only start a plan (starttest.ts)
  const fits = lib.filter((w: any) => w.cat === cat && w.duration <= minutes * 60 && !avoid.includes(w.id));
  const pool = fits.length ? fits : lib.filter((w: any) => w.cat === cat && w.duration <= minutes * 60);
  if (!pool.length) return null;
  return pool.reduce((best: any, w: any) => {
    const score = (x: any) => Math.abs(x.level - level) + (recent.includes(x.id) ? 2 : 0) - (prefer.some((f) => x.id.includes(f)) ? 1.5 : 0) - x.duration / 1e6; // tie: the longer one
    const d = score(w), bd = score(best);
    return d < bd ? w : best;
  });
}

// Longest endurance (or recovery) ride that fits, capped at `capMin`. With a `flavour` (an id fragment such as
// "tempo" or "lowcad"), the longest endurance ride of that kind that fits, if there is one.
// Runs: the longest easy run (or, with `long`, long run) that fits; flavours "strides", "prog", "mp".
export function enduranceFor(minutes: number, capMin: number, flavour = "", sport = "ride", long = false, hr = false) {
  const limit = Math.min(minutes, capMin) * 60;
  const lib = libraryFor(sport, hr);
  const cat = sport === "run" ? (long ? "long" : "easy") : "endurance";
  const plain = sport === "run" ? (long ? /^run-long-\d+$/ : /^run-easy-\d+$/) : /^end-\d+$/;
  const longest = (list: any) => (list.length ? list.reduce((a: any, b: any) => (b.duration > a.duration ? b : a)) : null);
  if (flavour) {
    const best = longest(lib.filter((w: any) => w.cat === cat && w.id.includes(flavour) && w.duration <= limit));
    // Only when it isn't much shorter than the plain one would be.
    if (best && best.duration >= limit * 0.75) return best;
  }
  const end = longest(lib.filter((w: any) => w.cat === cat && plain.test(w.id) && w.duration <= limit));
  if (end) return end;
  // A long run that doesn't fit falls back to the longest easy run.
  if (sport === "run" && long) return enduranceFor(minutes, capMin, "", sport);
  return longest(lib.filter((w: any) => w.cat === "recovery" && !/shakeout/.test(w.id) && w.duration <= limit));
}

// Choose which available days get hard sessions: spread out, never two in a row, long day kept for endurance.
// Strength days (set by the rider's own coach): no key ride on them or the day after, when the week allows.
function chooseQualityDays(avail: number[], days: any, count: number, longDay: number, strength: any[] = []) {
  const cand = avail.filter((d: any) => d !== longDay || avail.length <= count);
  let best: any = null;
  const pick = (start: number, chosen: any) => {
    if (chosen.length === count) {
      if (!chosen.every((d: number, i: number) => i === 0 || d - chosen[i - 1] > 1)) return;
      // Prefer a rest day before a hard one, and avoid Sunday then Monday (hard days back to back across weeks).
      // Also prefer days with more time, and not the day after the long ride.
      const prev = (d: number) => (d === 1 ? 7 : d - 1);
      const score =
        chosen.reduce((s: number, d: number) => s + Math.min(days[d], 120) / 15 + (avail.includes(prev(d)) ? 0 : 5) - (prev(d) === longDay ? 8 : 0), 0) -
        (chosen.includes(1) && chosen.includes(7) ? 10 : 0) -
        chosen.reduce((s: number, d: any) => s + (strength.includes(d) ? 40 : 0) + (strength.includes(prev(d)) ? 25 : 0), 0);
      if (!best || score > best.score) best = { chosen: [...chosen], score };
      return;
    }
    for (let i = start; i < cand.length; i++) pick(i + 1, [...chosen, cand[i]]);
  };
  pick(0, []);
  return best ? best.chosen : cand.filter((_: any, i: number) => i % 2 === 0).slice(0, count);
}

// Build one week's sessions.
// Days off: every week keeps at least one day with no ride and no strength session (two in a recovery week).
// When the riding and strength days leave fewer, the riding days with the least time come off (never the
// longest ride's day, nor a ride on a strength day, which wouldn't free the day), preferring the day after a
// strength day or the long ride. At least 2 riding days stay. Returns the ISO weekdays to leave without a ride.
export function restDays(days: number[], strength: any[] = [], recovery = false) {
  const ride = Object.keys(days).map(Number).filter((d) => days[d] >= 30);
  const busy = new Set([...ride, ...strength]);
  let need = (recovery ? 2 : 1) - (7 - busy.size);
  if (need <= 0 || !ride.length) return [];
  const longDay = ride.reduce((a, b) => (days[b] > days[a] || (days[b] === days[a] && b > a) ? b : a));
  const prev = (d: number) => (d === 1 ? 7 : d - 1);
  const cand = ride
    .filter((d) => d !== longDay && !strength.includes(d))
    .map((d) => ({ d, score: days[d] - (strength.includes(prev(d)) ? 25 : 0) - (prev(d) === longDay ? 20 : 0) }))
    .sort((a, b) => a.score - b.score || b.d - a.d);
  const out = [];
  for (const c of cand) {
    if (need <= 0 || ride.length - out.length <= 2) break;
    out.push(c.d);
    need--;
  }
  return out;
}

export function buildWeek({ weekStart, phase, recovery, weekInPhase, goal, level, days, isLast, isTest = isLast && goal.type !== "event", recent = [], strength = [], loadWeek = weekInPhase }: any) {
  const off = restDays(days, strength, recovery);
  const avail = Object.keys(days).map(Number).filter((d) => days[d] >= 30 && !off.includes(d)).sort((a, b) => a - b);
  if (!avail.length) return [];
  const longDay = avail.reduce((a, b) => (days[b] > days[a] || (days[b] === days[a] && b > a) ? b : a));
  // Rotate the hard-session types week to week, so e.g. base alternates sweet spot and tempo.
  const all = qualityFor(phase, goal);
  const cats = all.map((_: any, i: any) => all[(i + weekInPhase) % all.length]);
  const prof = profileFor(goal);
  const sport = isRunGoal(goal) ? "run" : "ride";
  const run = sport === "run";
  const nQuality = Math.min(hardCapFor({ phase, recovery } as Week, avail.length, level, goal, days), cats.length);
  const qDays = avail.length === 1 ? [] : chooseQualityDays(avail, days, nQuality, longDay, strength);

  // Level progresses through each phase and drops in recovery weeks and the taper.
  const target = targetLevel(phase, weekInPhase, recovery, level);
  // The long ride grows through the base phase, up to the goal's longest ride for this level.
  // Runs start shorter and grow more slowly (about 10-15 minutes a week; bones and tendons adapt slower than lungs).
  const longMax = prof.longMax[level] || 180;
  // `loadWeek` counts the plan's weeks of load so far (recovery weeks don't count), so the long run keeps growing
  // from the base into the build instead of jumping to the longest one.
  let longCap = recovery ? 90 : phase === "taper" ? 75 : longMax;
  if (phase === "base" && !recovery) longCap = Math.min(longCap, 90 + 30 * weekInPhase);
  if (run) longCap = recovery ? Math.min(longMax, 60) : phase === "taper" ? Math.max(60, Math.round(longMax * 0.6)) : Math.min(longMax, 60 + 15 * loadWeek);
  // Long runs with race-pace blocks (or a fast finish) every other week, plain long runs in between.
  const longFlavour = recovery || (run && loadWeek % 2 === 1) ? "" : prof.long[phase];
  // Other easy days: runs by the goal's longest easy run (shorter in recovery weeks and the taper).
  const easyMax = run ? prof.easyMax[level] || 50 : 90;
  const easyCap = recovery || phase === "taper" ? Math.min(easyMax, run ? 40 : 60) : easyMax;
  const afterHardCap = run ? 40 : 60;
  // Rides set by heart rate: only those that work without power.
  const hr = !run && !!goal?.hr;
  const strengthMax = run ? 40 : LIMITS.strengthRideMax;

  const sessions: any = [];
  const used: any = [];
  let easyFlavoured = false;
  avail.forEach((d) => {
    const date = addDays(weekStart, d - 1);
    const mins = days[d];
    let w = null, role = "endurance";
    const qi = qDays.indexOf(d);
    if (qi >= 0) {
      // If nothing of that type fits the time, try the other hard types, then fall back to endurance.
      const fit = Math.min(mins, phase === "taper" ? 70 : mins);
      for (const cat of [cats[qi], ...all, ...(hr ? HR_HARD : [])]) if (!w) w = pickWorkout(cat, fit, target, used, recent, prof.prefer, sport, hr);
      // Tests: non-event plans end with one to show the progress (FTP plans also test at the start of the build).
      if (isTest && qi === 0) {
        const test = workoutById(hr ? HR_TEST : prof.test);
        w = (test?.duration <= mins * 60 ? test : null) || pickWorkout("test", mins, 1, [], [], [], sport, hr) || w;
      }
      role = w ? (w.cat === "test" ? "test" : "quality") : "endurance";
      if (!w) w = enduranceFor(mins, easyCap, "", sport);
    } else if (d === longDay && avail.length > 1) {
      w = enduranceFor(mins, longCap, longFlavour, sport, true, hr);
      role = "long";
    } else {
      // The day after a hard session stays easy; otherwise a normal endurance ride.
      const afterHard = qDays.includes(d - 1) || strength.includes(d);
      const flav = !afterHard && !recovery && !easyFlavoured && prof.easy[phase];
      w = afterHard || recovery ? enduranceFor(mins, Math.min(easyCap, afterHardCap), "", sport) : enduranceFor(mins, easyCap, flav || "", sport, false, hr);
      if (flav && w?.id.includes(flav)) easyFlavoured = true;
      if (strength.includes(d) && mins > 45) w = enduranceFor(mins, strengthMax, "", sport);
      if (afterHard && mins <= 45 && !run) w = pickWorkout("recovery", mins, 5);
      role = afterHard ? "easy" : "endurance";
    }
    // Last day before an event: short openers ride.
    if (isLast && goal.type === "event" && date === addDays(goal.date, -1)) {
      w = run ? workoutById("run-shakeout-20") : pickWorkout("recovery", Math.min(mins, 45), 10);
      role = "openers";
    }
    if (!w || (goal.type === "event" && date >= goal.date)) return;
    used.push(w.id);
    sessions.push({ date, workoutId: w.id, role, status: "planned" });
  });
  return sessions;
}

// Validates and normalises the goal form. Returns { error } or { goal, level, days }.
export function parseDaysForm(form: any) {
  const days: Record<string, any> = {};
  for (let d = 1; d <= 7; d++) {
    const m = Number(form.get("day" + d) || 0);
    if (m >= 30 && m <= 360) days[d] = Math.round(m);
  }
  if (Object.keys(days).length < 2) return { error: `Pick at least 2 days you can ${form.get("sport") === "run" ? "run" : "ride"}.` };
  const strength = [...new Set(form.getAll("strength").map(Number).filter((d: number) => d >= 1 && d <= 7))].sort();
  return { days, strength };
}

// Running goals use their own fields (rtype, rfocus), so both sets can sit on one form.
export function parseGoalForm(form: any, today: Day) {
  const run = form.get("sport") === "run";
  const type = String(form.get(run ? "rtype" : "type") || "");
  if (!(run ? RUN_GOAL_TYPES : GOAL_TYPES)[type]) return { error: "Pick a goal." };
  const goal: Goal = run ? { sport: "run", type } : { type };
  if (type === "event") {
    const date = String(form.get("date") || "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { error: "Pick the event date." };
    if (date < firstEventDay(today)) return { error: `The event needs to be at least ${MIN_WEEKS - 1} weeks away.` };
    if (date > lastEventDay(today)) return { error: TOO_FAR.replace("{opens}", longDay(planOpens(date))) };
    goal.date = date;
    goal.name = String(form.get("name") || "").trim().slice(0, 80) || (run ? "My race" : "My event");
    if (run) goal.focus = RUN_FOCUS[form.get("rfocus")] ? String(form.get("rfocus")) : "10k";
    else goal.focus = FOCUS[form.get("focus")] ? String(form.get("focus")) : "endurance";
  }
  const level = LEVELS[form.get("level")] ? String(form.get("level")) : "intermediate";
  const wk = parseDaysForm(form);
  if (wk.error) return wk;
  return { goal, level, ...wk };
}

// Generate the whole plan. The first week starts on the Monday of `today` (or `start`, when re-planning
// an existing plan); days before today are left out.
export function generatePlan({ goal, level, days, strength = [] }: any, today: Day, start = mondayOf(today)) {
  const isEvent = goal.type === "event";
  const n = isEvent ? Math.max(MIN_WEEKS, Math.min(MAX_WEEKS, Math.ceil((daysBetween(start, goal.date) + 1) / 7))) : DEFAULT_WEEKS;
  const phases = phaseLayout(n, isEvent, profileFor(goal).split);
  const tests = testWeeks({ goal, weeks: phases.map((phase, i) => ({ n: i + 1, phase })) });
  const rec = recoveryWeeks(phases, isEvent);
  const weeks: any = [];
  const seen: Record<string, any> = {};
  let recent: any = [];
  let loadWeek = 0;
  phases.forEach((phase, i) => {
    seen[phase] = (seen[phase] || 0) + (rec[i] ? 0 : 1);
    const weekStart = addDays(start, i * 7);
    const built = buildWeek({ weekStart, phase, recovery: rec[i], weekInPhase: Math.max(0, seen[phase] - 1), goal, level, days, isLast: i === n - 1, isTest: tests.has(i + 1), recent, strength, loadWeek });
    if (!rec[i]) loadWeek++;
    recent = [...built.map((s: any) => s.workoutId), ...recent].slice(0, 15); // about the last 3 weeks
    const sessions = built.filter((s: any) => s.date >= today);
    weeks.push({ n: i + 1, start: weekStart, phase, recovery: rec[i], sessions });
  });
  if (!isEvent) goal.date = addDays(start, n * 7 - 1);
  return { id: Date.now().toString(36), created: today, goal, level, days, strength, start, weeks };
}

// ---- reading a plan ----

export const allSessions = (plan: Pick<Plan, "weeks">): Session[] => plan.weeks.flatMap((w) => w.sessions);
export const sessionOn = (plan: Plan, date: Day) => allSessions(plan).filter((s) => s.date === date);
export const weekOf = (plan: Plan, date: Day) => plan.weeks.find((w) => date >= w.start && date <= addDays(w.start, 6)) || null;
// Riding time for a week: its own days when you changed them for that week only, else your usual week.
export const daysOfWeek = (plan: Plan, week: Week) => week?.days || plan.days || {};
export const minutesOn = (plan: Plan, date: Day) => Number(daysOfWeek(plan, weekOf(plan, date)!)[weekday(date)] || 0);
// Skipped rides (a rest day instead) don't count toward the week.
const counted = (week: Week) => week.sessions.filter((s) => s.status !== "skipped");
export const weekLoad = (week: Week) => counted(week).reduce((a, s) => a + (workoutById(s.workoutId)?.tss || 0), 0);
export const weekTime = (week: Week) => counted(week).reduce((a, s) => a + (workoutById(s.workoutId)?.duration || 0), 0);

// External id for the plan's workout on a date: one plan workout per day, so re-syncing replaces it.
export const planExternalId = (date: Day) => `watts-plan-${date}`;

// New riding or strength days mid-plan: rebuild from today on with the same goal and phases;
// sessions before today (done, missed or skipped) stay as they were.
export function replanFuture(plan: Plan, { days, strength }: any, today: Day) {
  const fresh = generatePlan({ goal: { ...plan.goal }, level: plan.level, days, strength }, today, plan.start);
  plan.days = days;
  plan.strength = strength;
  plan.weeks = plan.weeks.map((w: any, i: string|number) => {
    const nw = fresh.weeks[i];
    const keep = w.sessions.filter((s: any) => s.date < today);
    const { days: _oneOff, ...rest } = w; // a new usual week replaces any change made for one week only
    return { ...rest, sessions: [...keep, ...(nw ? nw.sessions.filter((s: any) => s.date >= today) : [])] };
  });
  applyFocus(plan, today);
  placeStart(plan, today);
  placeCheck(plan, today);
  return plan;
}

// ---- the rider's weak spot (profile.ts) ----
// plan.focus = { id: the ability, cat, every: once in so many weeks of load (recovery weeks and the taper don't count), week: the first week it counts from }. In those
// weeks one key ride (or run, on a running plan) trains the weak spot instead of what the goal had there. A hard ride takes the place of a hard
// ride of about the same length, so the week keeps its number of hard rides and its distance from strength days.
// The swapped session remembers it: s.focus = { from: the workout before, to: the one put in }.

export const isFocused = (s: Session) => !!s.focus && s.focus.to === s.workoutId;

/** Puts the weak spot's rides into the coming weeks (from `from` on). Safe to run again: a week that already trains it is left alone. */
export function applyFocus(plan: Plan, from: Day, only: Week | null = null) {
  const f = plan.focus, out: { date: Day; from: string; to: string }[] = [];
  if (!f || !fitsPlan(plan.goal, f.id)) return out;
  const sport = isRunGoal(plan.goal) ? "run" : "ride";
  const cat = (id: string) => workoutById(id)?.cat;
  const start = plan.weeks.find((w) => w.n === f.week)?.n ?? 1;
  const inPhase: Record<string, number> = {};
  let turn = 0;
  for (const w of plan.weeks) {
    if (w.recovery || w.phase === "taper") continue;
    const nth = (inPhase[w.phase] = (inPhase[w.phase] ?? -1) + 1);
    if (w.n < start) continue;
    if (turn++ % f.every || (only && w !== only) || addDays(w.start, 6) < from) continue;
    const live = w.sessions.filter((s) => s.status !== "skipped" && s.status !== "missed");
    if (live.some((s) => cat(s.workoutId) === f.cat)) continue;
    // Not a ride you or the coach changed; of the rest, the one that matters least for the goal.
    const order = qualityFor(w.phase, plan.goal);
    const rank = (s: Session) => (order.indexOf(cat(s.workoutId)!) + 1 || 99);
    const open = live
      .filter((s) => s.status === "planned" && s.date >= from && s.role === "quality" && !s.adapted && !s.original && (workoutById(s.workoutId)?.sport === "run" ? "run" : "ride") === sport)
      .sort((a, b) => rank(b) - rank(a) || a.date.localeCompare(b.date));
    const s = open[0], was = s && workoutById(s.workoutId);
    if (!was) continue;
    const mins = Math.round(was.duration / 60);
    const near = plan.weeks.filter((x) => x.n < w.n && x.n >= w.n - 4).flatMap((x) => x.sessions.map((y) => y.workoutId));
    const short = libraryFor(sport).filter((x: any) => x.cat === f.cat && x.duration < was.duration * 0.7).map((x: any) => x.id);
    const to = pickWorkout(f.cat, mins + 5 <= minutesOn(plan, s.date) ? mins + 5 : mins, targetLevel(w.phase, nth, false, plan.level), short, near, [], sport, !!plan.goal?.hr);
    if (!to || short.includes(to.id)) continue;
    out.push({ date: s.date, from: was.id, to: to.id });
    s.focus = { from: was.id, to: to.id };
    s.workoutId = to.id;
    delete s.synced;
  }
  return out;
}

/** Takes the weak spot's rides back out from `from` on. Rides you changed since then stay as you left them. */
export function dropFocus(plan: Plan, from: Day) {
  let n = 0;
  for (const s of allSessions(plan)) {
    if (!s.focus || s.status !== "planned" || s.date < from) continue;
    if (isFocused(s) && !s.adapted) {
      s.workoutId = s.focus.from;
      delete s.synced;
      n++;
    }
    delete s.focus;
  }
  delete plan.focus;
  return n;
}

const sameDays = (a: any, b: any) => {
  const norm = (d: any) => JSON.stringify(Object.keys(d || {}).filter((k) => d[k] >= 30).sort().map((k) => [k, Number(d[k])]));
  return norm(a) === norm(b);
};

// This week only: new riding time per day for one week (`days`, ISO weekday: minutes, 0 or missing = no ride).
// The week's sessions from today on are rebuilt by the rules with that time; done rides, earlier days and
// today's skipped ride stay (with keepSkipped, every ride you skipped stays skipped). Your usual week (plan.days)
// and strength days don't change. Mutates the plan.
export function rebuildWeek(plan: Plan, week: Week, days: any, today: Day, { keepSkipped = false }: any = {}) {
  const i = plan.weeks.indexOf(week);
  if (i < 0) return plan;
  const clean: Record<string, any> = {};
  for (let d = 1; d <= 7; d++) if (Number(days[d]) >= 30) clean[d] = Math.min(360, Math.round(Number(days[d])));
  if (sameDays(clean, plan.days)) delete week.days;
  else week.days = clean;
  let inPhase = 0;
  for (const w of plan.weeks.slice(0, i + 1)) if (w.phase === week.phase && !w.recovery) inPhase++;
  const loadWeek = plan.weeks.slice(0, i).filter((w: any) => !w.recovery).length;
  const recent = plan.weeks.slice(Math.max(0, i - 3), i).flatMap((w: any) => w.sessions.map((s: any) => s.workoutId));
  const built = buildWeek({
    weekStart: week.start, phase: week.phase, recovery: week.recovery, weekInPhase: Math.max(0, inPhase - 1), goal: plan.goal, level: plan.level,
    days: clean, isLast: i === plan.weeks.length - 1, isTest: testWeeks(plan).has(week.n), recent, strength: plan.strength || [], loadWeek,
  });
  const keep = week.sessions.filter((s: any) => s.date < today || s.status === "done" || (s.date === today && s.status !== "planned") || (keepSkipped && s.status === "skipped"));
  const taken = new Set(keep.map((s: any) => s.date));
  week.sessions = [...keep, ...built.filter((s: any) => s.date >= today && s.date >= plan.start && !taken.has(s.date))].sort((a, b) => a.date.localeCompare(b.date));
  delete week.ai;
  delete week.aiIssue;
  delete week.aiFixed;
  applyFocus(plan, today, week);
  placeStart(plan, today);
  placeCheck(plan, today);
  return plan;
}
