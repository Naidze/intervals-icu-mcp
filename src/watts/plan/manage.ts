// Changes you make yourself: move a ride to another day, swap it, make it shorter or easier, skip it,
// or put any library workout on a day. Pure functions on the plan; the calendar catches up on the next sync.

import { addDays } from "../../util.js";
import { ease, isHard, isStrengthSkipped, isWeeklyStrength, moveLater } from "./adapt.js";
import { allSessions, carryEvents, daysOfWeek, weekOf } from "./planweeks.js";
import { rebuildWeek, weekLoad, weekTime } from "./plan.js";
import { isRunGoal } from "./methods.js";
import { sportOf } from "../workouts/sport.js";
import { pickWorkout, type Prefs } from "../today/suggest.js";
import { isCheck } from "../workouts/starttest.js";
import { libraryFor, workoutById } from "../workouts/workouts.js";
import type { Day, Plan, Session, Week } from "../../types.js";
import { weekday } from "../days.js";

export const sessionAt = (plan: Plan, date: Day) => allSessions(plan).find((s) => s.date === date) || null;

// The calendar workout on a day that no longer has a ride gets deleted on the next sync.
function vacate(plan: Plan, s: Session) {
  if (s.eventId != null) (plan.pendingDeletes = plan.pendingDeletes || []).push(s.eventId);
  delete s.eventId;
  delete s.synced;
}

function place(plan: Plan, s: Session) {
  const wk = weekOf(plan, s.date);
  if (!wk) return false;
  wk.sessions.push(s);
  wk.sessions.sort((a, b) => a.date.localeCompare(b.date));
  return true;
}

function unplace(plan: Plan, s: Session) {
  for (const w of plan.weeks) {
    const i = w.sessions.indexOf(s);
    if (i >= 0) w.sessions.splice(i, 1);
  }
}

// Move a planned ride. If the other day has a planned ride, the two swap days.
export function moveSession(plan: Plan, from: string, to: Day, today: Day) {
  const s = sessionAt(plan, from);
  if (!s || s.status !== "planned" || to < today || to === from || !weekOf(plan, to))
    return { error: `That ${isRunGoal(plan.goal) ? "run" : "ride"} can't be moved there.` };
  const other = sessionAt(plan, to);
  if (other && other.status !== "planned")
    return { error: `There's already a finished ${isRunGoal(plan.goal) ? "run" : "ride"} on that day.` };
  unplace(plan, s);
  if (other) {
    unplace(plan, other);
    other.date = from;
    delete other.synced;
    place(plan, other);
  } else vacate(plan, s);
  s.date = to;
  delete s.synced;
  place(plan, s);
  const name = workoutById(s.workoutId).name;
  return {
    text: other
      ? `Swapped ${name} and ${workoutById(other.workoutId).name} (${from} ↔ ${to}).`
      : `Moved ${name} from ${from} to ${to}.`,
  };
}

// A missed key session from the last days can take the place of an easy ride later this week (moveLater picks the day,
// with its rules about hard days in a row and strength days). Easy rides aren't made up: the plan just carries on.
const canMakeUp = (s: Session | null, today: Day) =>
  !!s && s.status === "missed" && !s.madeUp && s.date >= addDays(today, -3) && isHard(s);
export function makeUpDay(plan: Plan, date: Day, today: Day): { date: Day; instead: string } | null {
  if (!canMakeUp(sessionAt(plan, date), today)) return null;
  const trial = structuredClone(plan),
    s = sessionAt(trial, date)!,
    changes: any[] = [];
  moveLater(trial, s, today, changes, workoutById(s.workoutId));
  return changes.length
    ? { date: changes[0].date, instead: workoutById(sessionAt(plan, changes[0].date)!.workoutId).name }
    : null;
}
export function makeUp(plan: Plan, date: Day, today: Day) {
  const s = sessionAt(plan, date),
    changes: any[] = [];
  if (canMakeUp(s, today)) moveLater(plan, s!, today, changes, workoutById(s!.workoutId));
  if (!changes.length) return { error: "There's no good day left for it this week." };
  s!.madeUp = true;
  return { text: changes[0].text as string, to: changes[0].date as Day };
}

// How the rider was doing when they picked a ride: on a later day Today compares it with that morning (freshOffer).
const pickedNow = (plan: Plan, today: Day): Session["picked"] => {
  const r = plan.readiness?.date === today ? plan.readiness : null;
  return {
    on: today,
    ...(r ? { score: r.score, band: r.band, ...(r.checkin?.feel ? { feel: Number(r.checkin.feel) } : {}) } : {}),
  };
};

// Replace the workout on a day (or add one on a rest day).
export function setWorkout(plan: Plan, date: Day, workoutId: string, today: Day) {
  let w = workoutById(workoutId);
  // Another rider's coach-built workout isn't this plan's (the registry of them is shared, workouts.js useCustom).
  if (w?.custom && !plan.custom?.[w.id]) w = null;
  if (!w || date < today || !weekOf(plan, date)) return { error: "That workout can't go on that day." };
  let s = sessionAt(plan, date);
  if (s && s.status !== "planned" && s.status !== "skipped")
    return { error: `There's already a finished ${isRunGoal(plan.goal) ? "run" : "ride"} on that day.` };
  if (!s) {
    s = {
      date,
      workoutId: w.id,
      role: ["endurance", "recovery", "easy", "long", "walkrun", "openers"].includes(w.cat) ? "endurance" : "quality",
      status: "planned",
      adapted: "manual",
    };
    place(plan, s);
    return { text: `Added ${w.name} on ${date}.` };
  }
  const was = workoutById(s.workoutId);
  if (!s.original) s.original = s.workoutId;
  s.workoutId = w.id;
  s.status = "planned";
  delete s.instead;
  s.adapted = "manual";
  s.picked = pickedNow(plan, today);
  // The label follows the new workout: a hard one is a key session, an easy one isn't.
  const hard = !["endurance", "recovery", "easy", "long", "walkrun", "openers"].includes(w.cat);
  if (w.cat === "test") s.role = "test";
  else if (hard) s.role = "quality";
  else if (s.role === "quality" || s.role === "test") s.role = "endurance";
  delete s.synced;
  return { text: `Changed ${date} from ${was.name} to ${w.name}.` };
}

/** "Run" or "Ride" instead: the same kind of session in the other sport, about as hard on the day. The planned workout
 *  comes back as it was when it is of that sport. Tests stay what they are: they measure one sport. */
export function sportInstead(
  plan: Plan,
  date: Day,
  sport: "ride" | "run",
  today: Day,
): { error?: string; text?: string } {
  const s = sessionAt(plan, date),
    w = s && workoutById(s.workoutId);
  if (!s || !w || !canSwitchSport(s) || date < today) return { error: "That day can't be changed." };
  if (sportOf(w) === sport) return { error: `It's already a ${sport}.` };
  if (s.original && sportOf(workoutById(s.original)) === sport) return setWorkout(plan, date, s.original, today);
  const kind = w.cat === "recovery" ? "recovery" : isHard(s) ? "hard" : s.role === "long" ? "long" : "easy";
  // pickWorkout takes the day's riding time and makes a run three quarters of it; the other way round, it's longer.
  const mins = Math.round((w.duration / 60) * (sport === "ride" ? 4 / 3 : 1));
  const prefs = {
    sport,
    runShare: 0,
    minutes: { [weekday(date)]: mins },
    level: (["beginner", "intermediate", "advanced"].includes(plan.level)
      ? plan.level
      : "intermediate") as Prefs["level"],
    hr: !!plan.goal.hr,
  };
  const to = pickWorkout(prefs, sport, kind, {}, date) || pickWorkout(prefs, sport, "easy", {}, date);
  return to ? setWorkout(plan, date, to.id, today) : { error: `There's no ${sport} that fits that day.` };
}
export const canSwitchSport = (s: Session) =>
  s.status === "planned" &&
  !s.start &&
  s.role !== "test" &&
  workoutById(s.workoutId)?.cat !== "test" &&
  !isCheck(s.workoutId);

export function skipSession(plan: Plan, date: Day, today: Day) {
  const s = sessionAt(plan, date);
  if (!s || s.status !== "planned" || date < today)
    return { error: `That ${isRunGoal(plan.goal) ? "run" : "ride"} can't be skipped.` };
  s.status = "skipped";
  if (s.adapted === "rest-day") delete s.adapted; // your own skip: Progress counts it as missed
  vacate(plan, s);
  return { text: `Skipped ${workoutById(s.workoutId).name} on ${date}.` };
}

export function unskipSession(plan: Plan, date: Day, today: Day) {
  const s = sessionAt(plan, date);
  if (!s || s.status !== "skipped" || date < today) return { error: "Nothing to bring back." };
  s.status = "planned";
  delete s.instead;
  return { text: `Brought back ${workoutById(s.workoutId).name} on ${date}.` };
}

// Make one day a strength day (your own strength session instead of a ride). The ride there comes off the
// plan and the calendar, a hard ride the next day is eased, and a displaced key ride moves to a free easy day
// this week when one fits. Undo brings the ride back. Returns { text, changes } or { error }.
export function makeStrength(plan: Plan, date: Day, today: Day) {
  if (date < today || !weekOf(plan, date)) return { error: "That day can't be changed." };
  if (plan.strengthDates?.[date] || isWeeklyStrength(plan, date)) return { error: "That's already a strength day." };
  const s = sessionAt(plan, date);
  if (s && s.status !== "planned" && s.status !== "skipped")
    return { error: `There's already a finished ${isRunGoal(plan.goal) ? "run" : "ride"} on that day.` };
  const changes = [];
  let ride = null;
  if (s) {
    unplace(plan, s);
    vacate(plan, s);
    ride = { ...s };
    delete ride.synced;
  }
  plan.strengthDates = { ...(plan.strengthDates || {}), [date]: { ride } };
  const name = ride && workoutById(ride.workoutId).name;
  const next = sessionAt(plan, addDays(date, 1));
  if (next && next.status === "planned" && next.date >= today && isHard(next) && !next.adapted) {
    const easy = ease(next, "ease");
    if (easy)
      changes.push({ date: next.date, kind: "eased", text: `Eased ${next.date} after the strength day: ${easy}.` });
  }
  if (ride && ride.status === "planned" && isHard(ride))
    moveLater(plan, ride, today, changes, workoutById(ride.workoutId));
  return { text: `Made ${date} a strength day${name ? ` (took ${name} off the plan)` : ""}.`, changes };
}

export function undoStrength(plan: Plan, date: Day, today: Day) {
  const entry = plan.strengthDates?.[date];
  if (!entry || date < today) return { error: "Nothing to undo there." };
  delete plan.strengthDates[date];
  let back = null;
  if (entry.ride && !sessionAt(plan, date) && weekOf(plan, date)) {
    back = { ...entry.ride, date };
    place(plan, back);
  }
  return {
    text: `${date} is a ${isRunGoal(plan.goal) ? "running" : "riding"} day again${back ? `: ${workoutById(back.workoutId).name} is back` : ""}.`,
    changes: [],
  };
}

// Skip one of the weekly strength days this once (the rider's coach moved or dropped it): that date becomes a
// normal day, so the next day's ride is no longer held back. The weekly strength days stay as they are.
export function skipStrength(plan: Plan, date: Day, today: Day) {
  if (date < today) return { error: "That day can't be changed." };
  if (!isWeeklyStrength(plan, date)) return { error: "That isn't one of your weekly strength days." };
  plan.strengthOff = { ...(plan.strengthOff || {}), [date]: true };
  return { text: `Skipped strength on ${date}.`, changes: [] };
}

export function unskipStrength(plan: Plan, date: Day, today: Day) {
  if (date < today || !isStrengthSkipped(plan, date)) return { error: "Nothing to undo there." };
  delete plan.strengthOff![date];
  return { text: `${date} is a strength day again.`, changes: [] };
}

// Re-plan a week from today on by the rules (its recovery flag may have changed). Done rides and rides you
// skipped stay; days that lose their ride lose the calendar workout too, the rest is replaced on the next sync.
function refillWeek(plan: Plan, week: Week, today: Day) {
  const before = week.sessions.filter((s) => s.date >= today && s.status === "planned" && s.eventId != null);
  rebuildWeek(plan, week, daysOfWeek(plan, week), today, { keepSkipped: true });
  carryEvents(before, plan);
}

const span = (w: any) => `${w.start} to ${addDays(w.start, 6)}`;
const sizeOf = (w: Week) => `${Math.round(weekTime(w) / 360) / 10} h, ${weekLoad(w)} TSS`;

// Make week `n` the recovery week. The recovery week it replaces is `insteadOf`, or else the nearest recovery
// week up to 3 weeks away that isn't over (none: week n just becomes an extra recovery week). The Plan chart
// follows the flag. With replan, both weeks are re-planned by the usual rules from today on, so the lighter week
// really moves; without it only the marking moves (the rider already changed the rides, or wants them kept).
// Returns { text } or { error }. Mutates the plan.
export function setRecoveryWeek(plan: Plan, n: any, today: Day, insteadOf: any = null, { replan = true }: any = {}) {
  const wk = plan.weeks.find((w: any) => w.n === Number(n));
  const over = (w: any) => addDays(w.start, 6) < today;
  if (!wk) return { error: `There's no week ${n} in this plan (it has ${plan.weeks.length}).` };
  if (over(wk)) return { error: `Week ${n} is already over.` };
  if (wk.phase === "taper") return { error: `Week ${n} is the taper, which is already light.` };
  if (wk.recovery) return { error: `Week ${n} is already a recovery week.` };
  let old = null;
  if (insteadOf != null && insteadOf !== "") {
    old = plan.weeks.find((w: any) => w.n === Number(insteadOf));
    if (!old || !old.recovery) return { error: `Week ${insteadOf} isn't a recovery week.` };
    if (over(old)) return { error: `Week ${insteadOf} is already over.` };
  } else {
    old =
      plan.weeks
        .filter((w: any) => w.recovery && !over(w) && Math.abs(w.n - wk.n) <= 3)
        .sort((a: any, b: any) => Math.abs(a.n - wk.n) - Math.abs(b.n - wk.n) || a.n - b.n)[0] || null;
  }
  wk.recovery = true;
  if (old) old.recovery = false;
  // In week order: each week's variety check looks at the weeks before it.
  if (replan) for (const w of [old, wk].filter(Boolean).sort((a, b) => a.n - b.n)) refillWeek(plan, w, today);
  const how = (w: any) => (replan ? `, re-planned (${sizeOf(w)})` : ` (rides unchanged, ${sizeOf(w)})`);
  return {
    text:
      `Week ${wk.n} (${span(wk)}) is now the recovery week${how(wk)}.` +
      (old ? ` Week ${old.n} (${span(old)}) is a normal training week again${how(old)}.` : ""),
  };
}

// Alternatives for a session: similar (same type, about the same length), shorter, easier and harder.
export function alternatives(s: Session, hr = false) {
  const w = workoutById(s.workoutId);
  const lib = libraryFor(sportOf(w), hr);
  const same = lib.filter((x: any) => x.cat === w.cat && x.id !== w.id);
  const byLevel = (a: any, b: any) =>
    Math.abs(a.level - w.level) - Math.abs(b.level - w.level) ||
    Math.abs(a.duration - w.duration) - Math.abs(b.duration - w.duration);
  const similar = same
    .filter((x: any) => Math.abs(x.duration - w.duration) <= Math.max(900, w.duration * 0.2))
    .sort(byLevel)
    .slice(0, 6);
  const seen = new Set(similar.map((x: any) => x.id));
  const fresh = (x: any) => !seen.has(x.id) && (seen.add(x.id), true);
  const shorter = same
    .filter((x: any) => x.duration <= w.duration - 600 && !seen.has(x.id))
    .sort((a: any, b: any) => b.duration - a.duration || byLevel(a, b))
    .slice(0, 3)
    .filter(fresh);
  const easier = same
    .filter((x: any) => x.level < w.level && x.duration <= w.duration + 600 && !seen.has(x.id))
    .sort((a: any, b: any) => b.level - a.level)
    .slice(0, 3)
    .filter(fresh);
  const harder = same
    .filter((x: any) => x.level > w.level && x.duration <= w.duration + 600 && !seen.has(x.id))
    .sort((a: any, b: any) => a.level - b.level)
    .slice(0, 3)
    .filter(fresh);
  // A different kind of day: an easy ride (or run) of about the same length or shorter.
  const easy = lib
    .filter(
      (x: any) =>
        (/^end-\d+$/.test(x.id) || /^run-easy-\d+$/.test(x.id) || x.cat === "recovery") &&
        x.duration <= w.duration + 300 &&
        x.id !== w.id &&
        !seen.has(x.id),
    )
    .sort((a: any, b: any) => b.duration - a.duration)
    .slice(0, 2);
  return { similar, shorter, easier, harder, easy };
}

// Days a ride can move to: from today to the end of next week, within the plan.
export function moveTargets(plan: Plan, from: string, today: Day) {
  const wk = weekOf(plan, today) || plan.weeks[0];
  const end = addDays(wk.start, 13);
  const out = [];
  for (let d = today; d <= end; d = addDays(d, 1))
    if (d !== from && weekOf(plan, d)) out.push({ date: d, other: sessionAt(plan, d) });
  return out.filter((t) => !t.other || t.other.status === "planned");
}
