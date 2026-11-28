// AI-built plans: the rules lay out the weeks (phases, recovery weeks, riding days and their minutes), then the
// AI coach (Gemini, or Workers AI when Gemini is busy) picks the workouts for every riding day from the library.
// The same rules go into its prompt, and every week it returns is checked against them: a week that breaks a
// rule keeps the rules' own workouts. The plan never contains a workout that isn't in the library.

import { addDays } from "../util.js";
import { isStrengthDay } from "./adapt.js";
import { PHASES, WEEKDAYS } from "./plan.js";
import { askJSON } from "./gemini.js";
import { WORKOUTS, workoutById } from "./workouts.js";

const EASY = new Set(["endurance", "recovery"]);
const hardW = (w) => !!w && !EASY.has(w.cat);
const LEVEL_SHIFT = { beginner: -2, intermediate: 0, advanced: 2 };
const weekdayOf = (day) => ((new Date(day + "T12:00:00Z").getUTCDay() + 6) % 7) + 1;
const mins = (w) => Math.round(w.duration / 60);

// Most hard rides a week may have (the same limits the rules use).
export function hardCap(week, slots, level) {
  if (week.phase === "base" || week.phase === "taper" || week.recovery) return 1;
  if (level === "advanced" && week.phase === "peak" && slots.length >= 5) return 3;
  return slots.length >= 4 ? 2 : 1;
}

// Riding days of a week from `from` on: [{ date, minutes, strength }]. One-off strength days have no ride.
export function weekSlots(plan, week, from) {
  const out = [];
  for (let d = 1; d <= 7; d++) {
    const m = plan.days?.[d];
    if (!m || m < 30) continue;
    const date = addDays(week.start, d - 1);
    if (date < from || plan.strengthDates?.[date]) continue;
    if (plan.goal.type === "event" ? date >= plan.goal.date : date > plan.goal.date) continue;
    out.push({ date, minutes: m, strength: isStrengthDay(plan, date) });
  }
  return out;
}

// Checks one week's picks ({ date: workoutId }) against the rules. `hardDates` holds the hard rides outside
// this week that come before it (so Sunday then Monday counts). Returns null when fine, or the first broken rule.
export function checkWeek(plan, week, slots, picks, hardDates, isLast) {
  const byDate = Object.fromEntries(slots.map((s) => [s.date, s]));
  const days = Object.keys(picks).sort();
  if (slots.length && !days.length) return "no rides";
  let hard = 0, hardTime = 0, time = 0;
  const hardHere = new Set();
  for (const date of days) {
    const slot = byDate[date];
    const w = workoutById(picks[date]);
    if (!slot) return `${date} is not a riding day`;
    if (!w) return `unknown workout ${picks[date]}`;
    if (w.duration > slot.minutes * 60) return `${w.id} is longer than the ${slot.minutes} min on ${date}`;
    if (w.cat === "test" && !(isLast && plan.goal.type !== "event")) return "FTP test outside the last week";
    time += w.duration;
    if (hardW(w)) {
      hard++;
      hardTime += w.duration;
      hardHere.add(date);
      if (slot.strength) return `hard ride on strength day ${date}`;
      if (isStrengthDay(plan, addDays(date, -1))) return `hard ride the day after strength (${date})`;
    } else if (slot.strength && w.duration > 60 * 60) return `ride over 60 min on strength day ${date}`;
  }
  if (hard > hardCap(week, slots, plan.level)) return `${hard} hard rides (most ${hardCap(week, slots, plan.level)})`;
  for (const d of hardHere) if (hardHere.has(addDays(d, 1)) || hardDates.has(addDays(d, -1))) return `hard rides back to back (${d})`;
  if (time && hardTime / time > 0.6) return "too much hard riding";
  return null;
}

// Roles for the AI's picks, so the pages and the daily adaptation treat them like the rules' sessions.
function roleFor(plan, w, date, picks, slots) {
  if (w.cat === "test") return "test";
  if (hardW(w)) return "quality";
  if (plan.goal.type === "event" && date === addDays(plan.goal.date, -1)) return "openers";
  const prevHard = hardW(workoutById(picks[addDays(date, -1)]));
  if (prevHard || isStrengthDay(plan, date) || w.cat === "recovery") return "easy";
  const longest = Object.keys(picks).filter((d) => !hardW(workoutById(picks[d]))).sort((a, b) => workoutById(picks[b]).duration - workoutById(picks[a]).duration)[0];
  return date === longest && slots.length > 1 ? "long" : "endurance";
}

const SYSTEM = `You are an experienced cycling coach building a structured training plan.
You get the rider, the goal, the weeks (phase, recovery week or not, riding days with the minutes available) and a workout library.
For every riding day pick one workout id from the library, or leave the day out for rest. Rules you must follow:
- Use only ids from the library. A workout must fit the minutes available that day.
- Hard rides are every category except endurance and recovery. Never more hard rides in a week than its limit, and never two hard rides on consecutive days, also across weeks (Sunday then Monday).
- Strength days (set by the rider's own strength coach): no hard ride on them or the day after, and rides on them are easy and at most 60 min.
- Keep about 80% of the riding time easy (endurance, recovery). Put the long endurance ride on the day with the most time. The day after a hard ride is easy.
- Base: aerobic endurance with one tempo or sweet spot ride. Build: sweet spot, threshold and some VO2max. Peak: goal-specific hard work, slightly less volume. Taper: short and sharp, mostly easy. Recovery weeks: one short hard ride at most, shorter rides.
- Difficulty (level 1-10) should rise through each phase and drop in recovery weeks; follow the suggested difficulty per week. Vary workouts from week to week.
- An FTP test (category test) only in the last week of a non-event plan. Before an event: easy openers the day before.
Answer with JSON only: {"summary": "two or three sentences for the rider on how the plan is built", "plan": {"YYYY-MM-DD": "workout id", ...}}`;

function prompt(plan, todo, athlete, today) {
  const g = plan.goal;
  const lib = WORKOUTS.map((w) => `${w.id}|${w.cat}|${mins(w)}|${w.level}|${w.tss}`).join("\n");
  const seen = {};
  const weeks = plan.weeks.map((w) => {
    seen[w.phase] = (seen[w.phase] || 0) + (w.recovery ? 0 : 1);
    const inPhase = Math.max(0, seen[w.phase] - 1);
    const t = todo.get(w.n);
    if (!t) return "";
    const target = Math.max(1, Math.min(10, 3 + inPhase * 2 + (LEVEL_SHIFT[plan.level] || 0) - (w.recovery ? 3 : 0) - (w.phase === "taper" ? 3 : 0)));
    const days = t.slots.map((s) => `${WEEKDAYS[weekdayOf(s.date) - 1]} ${s.date} ${s.minutes} min${s.strength ? " (strength day)" : ""}`).join("; ");
    return `Week ${w.n}: ${PHASES[w.phase].name}${w.recovery ? ", recovery week" : ""}. Most hard rides: ${t.cap}. Suggested difficulty ${target}/10. Days: ${days}`;
  });
  return [
    `Today is ${today}. Rider level: ${plan.level}. FTP ${athlete?.ftp || "unknown"} W.`,
    `Goal: ${g.type === "event" ? `${g.name} on ${g.date} (${g.focus})` : g.type === "ftp" ? "raise FTP" : "get fitter and ride more"}. Plan ends ${g.date}.`,
    `Weeks:\n${weeks.filter(Boolean).join("\n")}`,
    `Library (id|category|minutes|level|load):\n${lib}`,
  ].join("\n\n");
}

// The JSON object in a reply (models sometimes wrap it in a code fence or add a sentence).
export function parseReply(text) {
  const s = String(text || "");
  const a = s.indexOf("{"), b = s.lastIndexOf("}");
  if (a < 0 || b < a) return null;
  try {
    const o = JSON.parse(s.slice(a, b + 1));
    return o && typeof o.plan === "object" && o.plan ? o : null;
  } catch {
    return null;
  }
}

// Fills the plan's weeks from `from` on with the AI's picks. The plan comes from the rules (generatePlan or
// replanFuture), so every week that fails the checks just keeps its rules workouts. Mutates the plan.
// Returns { weeks: AI weeks used, total, via, error? }.
export async function aiFillPlan(env, plan, from, athlete) {
  plan.builder = "ai";
  const todo = new Map();
  plan.weeks.forEach((w, i) => {
    if (addDays(w.start, 6) < from) return;
    const slots = weekSlots(plan, w, from);
    if (slots.length) todo.set(w.n, { slots, cap: hardCap(w, slots, plan.level), isLast: i === plan.weeks.length - 1 });
  });
  if (!todo.size) return { weeks: 0, total: 0 };
  let reply;
  try {
    reply = await askJSON(env, SYSTEM, prompt(plan, todo, athlete, from), 8000);
  } catch (e) {
    return { weeks: 0, total: todo.size, error: String(e?.message || e) };
  }
  const out = parseReply(reply.text);
  if (!out) return { weeks: 0, total: todo.size, via: reply.via, error: "unreadable answer" };
  const all = Object.fromEntries(Object.entries(out.plan).filter(([d, id]) => /^\d{4}-\d{2}-\d{2}$/.test(d) && typeof id === "string"));

  let used = 0;
  const problems = [];
  for (const w of plan.weeks) {
    const t = todo.get(w.n);
    if (!t) continue;
    const hardDates = new Set(
      plan.weeks.flatMap((x) => x.sessions).filter((s) => s.date < w.start || (s.date < from && s.date <= addDays(w.start, 6))).filter((s) => hardW(workoutById(s.workoutId))).map((s) => s.date)
    );
    const end = addDays(w.start, 6);
    const picks = Object.fromEntries(Object.entries(all).filter(([d]) => d >= w.start && d <= end && d >= from));
    const bad = checkWeek(plan, w, t.slots, picks, hardDates, t.isLast);
    w.ai = !bad;
    if (bad) {
      problems.push(`week ${w.n}: ${bad}`);
      continue;
    }
    const keep = w.sessions.filter((s) => s.date < from);
    const fresh = Object.keys(picks)
      .sort()
      .map((date) => {
        const wk = workoutById(picks[date]);
        return { date, workoutId: wk.id, role: roleFor(plan, wk, date, picks, t.slots), status: "planned" };
      });
    w.sessions = [...keep, ...fresh];
    used++;
  }
  if (typeof out.summary === "string" && out.summary.trim()) plan.aiSummary = out.summary.trim().slice(0, 600);
  plan.aiVia = reply.via;
  return { weeks: used, total: todo.size, via: reply.via, problems };
}
