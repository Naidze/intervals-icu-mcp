// Reading a plan: its weeks, days and sessions, and the easy workout that fits a day.

import { addDays } from "../../util.js";
import type { Day, Plan, Session, Week } from "../../types.js";
import { libraryFor } from "../workouts/workouts.js";
import { weekday } from "../days.js";

// Longest endurance (or recovery) ride that fits, capped at `capMin`. With a `flavour` (an id fragment such as
// "tempo" or "lowcad"), the longest endurance ride of that kind that fits, if there is one.
// Runs: the longest easy run (or, with `long`, long run) that fits; flavours "strides", "prog", "mp".
export function enduranceFor(minutes: number, capMin: number, flavour = "", sport = "ride", long = false, hr = false) {
  const limit = Math.min(minutes, capMin) * 60;
  const lib = libraryFor(sport, hr);
  const cat = sport === "run" ? (long ? "long" : "easy") : "endurance";
  const plain = sport === "run" ? (long ? /^run-long-\d+$/ : /^run-easy-\d+$/) : /^end-\d+$/;
  const longest = (list: any) =>
    list.length ? list.reduce((a: any, b: any) => (b.duration > a.duration ? b : a)) : null;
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

// ---- reading a plan ----

export const allSessions = (plan: Pick<Plan, "weeks">): Session[] => plan.weeks.flatMap((w) => w.sessions);
export const sessionOn = (plan: Plan, date: Day) => allSessions(plan).filter((s) => s.date === date);
export const weekOf = (plan: Plan, date: Day) =>
  plan.weeks.find((w) => date >= w.start && date <= addDays(w.start, 6)) || null;
// Riding time for a week: its own days when you changed them for that week only, else your usual week.
export const daysOfWeek = (plan: Plan, week: Week) => week?.days || plan.days || {};
export const minutesOn = (plan: Plan, date: Day) => Number(daysOfWeek(plan, weekOf(plan, date)!)[weekday(date)] || 0);
export const nextMonday = (today: Day) => addDays(today, 8 - weekday(today));

export function availabilityDue(plan: Plan, today: Day) {
  const start = nextMonday(today);
  return weekday(today) === 7 && plan.availabilityChecked !== start && !!weekOf(plan, start);
}

// Calendar workouts of planned days that lost their session leave the calendar on the next sync; a day that still has
// one keeps its event, which the sync then
// updates, or deletes when Intervals.icu made a new one instead. before: the sessions as they were.
export function carryEvents(before: Session[], plan: Plan) {
  const now = new Map(
    allSessions(plan)
      .filter((s) => s.status === "planned")
      .map((s) => [s.date, s]),
  );
  for (const s of before) {
    if (s.eventId == null || s.status !== "planned") continue;
    const same = now.get(s.date);
    if (!same) (plan.pendingDeletes ||= []).push(s.eventId);
    else if (same.eventId == null) same.eventId = s.eventId;
  }
}
/** In time off the rider planned (season.ts). */
export const isAway = (plan: Plan, d: Day) => (plan.timeOff || []).some((o) => d >= o.from && d <= o.to);
