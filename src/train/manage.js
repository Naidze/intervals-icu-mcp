// Changes you make yourself: move a ride to another day, swap it, make it shorter or easier, skip it,
// or put any library workout on a day. Pure functions on the plan; the calendar catches up on the next sync.

import { addDays } from "../util.js";
import { ease, isHard, isWeeklyStrength, moveLater } from "./adapt.js";
import { allSessions, weekOf } from "./plan.js";
import { WORKOUTS, workoutById } from "./workouts.js";

export const sessionAt = (plan, date) => allSessions(plan).find((s) => s.date === date) || null;

// The calendar workout on a day that no longer has a ride gets deleted on the next sync.
function vacate(plan, s) {
  if (s.eventId != null) (plan.pendingDeletes = plan.pendingDeletes || []).push(s.eventId);
  delete s.eventId;
  delete s.synced;
}

function place(plan, s) {
  const wk = weekOf(plan, s.date);
  if (!wk) return false;
  wk.sessions.push(s);
  wk.sessions.sort((a, b) => a.date.localeCompare(b.date));
  return true;
}

function unplace(plan, s) {
  for (const w of plan.weeks) {
    const i = w.sessions.indexOf(s);
    if (i >= 0) w.sessions.splice(i, 1);
  }
}

// Move a planned ride. If the other day has a planned ride, the two swap days.
export function moveSession(plan, from, to, today) {
  const s = sessionAt(plan, from);
  if (!s || s.status !== "planned" || to < today || to === from || !weekOf(plan, to)) return { error: "That ride can't be moved there." };
  const other = sessionAt(plan, to);
  if (other && other.status !== "planned") return { error: "There's already a finished ride on that day." };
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
  return { text: other ? `Swapped ${name} and ${workoutById(other.workoutId).name} (${from} ↔ ${to}).` : `Moved ${name} from ${from} to ${to}.` };
}

// Replace the workout on a day (or add one on a rest day).
export function setWorkout(plan, date, workoutId, today) {
  const w = workoutById(workoutId);
  if (!w || date < today || !weekOf(plan, date)) return { error: "That workout can't go on that day." };
  let s = sessionAt(plan, date);
  if (s && s.status !== "planned" && s.status !== "skipped") return { error: "There's already a finished ride on that day." };
  if (!s) {
    s = { date, workoutId: w.id, role: w.cat === "endurance" || w.cat === "recovery" ? "endurance" : "quality", status: "planned", adapted: "manual" };
    place(plan, s);
    return { text: `Added ${w.name} on ${date}.` };
  }
  const was = workoutById(s.workoutId);
  if (!s.original) s.original = s.workoutId;
  s.workoutId = w.id;
  s.status = "planned";
  s.adapted = "manual";
  // The label follows the new workout: a hard one is a key session, an easy one isn't.
  const hard = !["endurance", "recovery"].includes(w.cat);
  if (w.cat === "test") s.role = "test";
  else if (hard) s.role = "quality";
  else if (s.role === "quality" || s.role === "test") s.role = "endurance";
  delete s.synced;
  return { text: `Changed ${date} from ${was.name} to ${w.name}.` };
}

export function skipSession(plan, date, today) {
  const s = sessionAt(plan, date);
  if (!s || s.status !== "planned" || date < today) return { error: "That ride can't be skipped." };
  s.status = "skipped";
  if (s.adapted === "rest-day") delete s.adapted; // your own skip: Progress counts it as missed
  vacate(plan, s);
  return { text: `Skipped ${workoutById(s.workoutId).name} on ${date}.` };
}

export function unskipSession(plan, date, today) {
  const s = sessionAt(plan, date);
  if (!s || s.status !== "skipped" || date < today) return { error: "Nothing to bring back." };
  s.status = "planned";
  return { text: `Brought back ${workoutById(s.workoutId).name} on ${date}.` };
}

// Make one day a strength day (your strength coach's session instead of a ride). The ride there comes off the
// plan and the calendar, a hard ride the next day is eased, and a displaced key ride moves to a free easy day
// this week when one fits. Undo brings the ride back. Returns { text, changes } or { error }.
export function makeStrength(plan, date, today) {
  if (date < today || !weekOf(plan, date)) return { error: "That day can't be changed." };
  if (plan.strengthDates?.[date] || isWeeklyStrength(plan, date)) return { error: "That's already a strength day." };
  const s = sessionAt(plan, date);
  if (s && s.status !== "planned" && s.status !== "skipped") return { error: "There's already a finished ride on that day." };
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
    if (easy) changes.push({ date: next.date, kind: "eased", text: `Eased ${next.date} after the strength day: ${easy}.` });
  }
  if (ride && ride.status === "planned" && isHard(ride)) moveLater(plan, ride, today, changes, workoutById(ride.workoutId));
  return { text: `Made ${date} a strength day${name ? ` (took ${name} off the plan)` : ""}.`, changes };
}

export function undoStrength(plan, date, today) {
  const entry = plan.strengthDates?.[date];
  if (!entry || date < today) return { error: "Nothing to undo there." };
  delete plan.strengthDates[date];
  let back = null;
  if (entry.ride && !sessionAt(plan, date) && weekOf(plan, date)) {
    back = { ...entry.ride, date };
    place(plan, back);
  }
  return { text: `${date} is a riding day again${back ? `: ${workoutById(back.workoutId).name} is back` : ""}.`, changes: [] };
}

// Alternatives for a session: similar (same type, about the same length), shorter, easier and harder.
export function alternatives(s) {
  const w = workoutById(s.workoutId);
  const same = WORKOUTS.filter((x) => x.cat === w.cat && x.id !== w.id);
  const byLevel = (a, b) => Math.abs(a.level - w.level) - Math.abs(b.level - w.level) || Math.abs(a.duration - w.duration) - Math.abs(b.duration - w.duration);
  const similar = same.filter((x) => Math.abs(x.duration - w.duration) <= Math.max(900, w.duration * 0.2)).sort(byLevel).slice(0, 6);
  const seen = new Set(similar.map((x) => x.id));
  const fresh = (x) => !seen.has(x.id) && (seen.add(x.id), true);
  const shorter = same.filter((x) => x.duration <= w.duration - 600 && !seen.has(x.id)).sort((a, b) => b.duration - a.duration || byLevel(a, b)).slice(0, 3).filter(fresh);
  const easier = same.filter((x) => x.level < w.level && x.duration <= w.duration + 600 && !seen.has(x.id)).sort((a, b) => b.level - a.level).slice(0, 3).filter(fresh);
  const harder = same.filter((x) => x.level > w.level && x.duration <= w.duration + 600 && !seen.has(x.id)).sort((a, b) => a.level - b.level).slice(0, 3).filter(fresh);
  // A different kind of day: an easy ride of about the same length or shorter.
  const easy = WORKOUTS.filter((x) => (/^end-\d+$/.test(x.id) || x.cat === "recovery") && x.duration <= w.duration + 300 && x.id !== w.id && !seen.has(x.id))
    .sort((a, b) => b.duration - a.duration)
    .slice(0, 2);
  return { similar, shorter, easier, harder, easy };
}

// Days a ride can move to: from today to the end of next week, within the plan.
export function moveTargets(plan, from, today) {
  const wk = weekOf(plan, today) || plan.weeks[0];
  const end = addDays(wk.start, 13);
  const out = [];
  for (let d = today; d <= end; d = addDays(d, 1)) if (d !== from && weekOf(plan, d)) out.push({ date: d, other: sessionAt(plan, d) });
  return out.filter((t) => !t.other || t.other.status === "planned");
}
