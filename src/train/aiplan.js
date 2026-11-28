// AI-built plans: the rules lay out the weeks (phases, recovery weeks, riding days and their minutes), then the
// AI coach (Gemini, or Workers AI when Gemini is busy) picks the workouts for every riding day from the library.
// The same rules go into its prompt, and every week it returns is checked against them: a week that breaks a
// rule keeps the rules' own workouts. The plan never contains a workout that isn't in the library.

import { addDays } from "../util.js";
import { isStrengthDay } from "./adapt.js";
import { PHASES, WEEKDAYS, restDays } from "./plan.js";
import { askJSON } from "./gemini.js";
import { WORKOUTS, workoutById } from "./workouts.js";
import { LIMITS, goalLabel, hardCapFor, isHardCat, profileFor, rulesPrompt, targetLevel, testWeeks } from "./methods.js";

const hardW = (w) => !!w && isHardCat(w.cat);
const weekdayOf = (day) => ((new Date(day + "T12:00:00Z").getUTCDay() + 6) % 7) + 1;
const mins = (w) => Math.round(w.duration / 60);

// Most hard rides a week may have: the goal profile's limit, the same one the rules use (methods.js).
export const hardCap = (week, slots, level, plan) => hardCapFor(week, slots.length, level, plan?.goal, plan?.days);

// Riding days of a week from `from` on: [{ date, minutes, strength }]. One-off strength days have no ride.
export function weekSlots(plan, week, from) {
  const out = [];
  const off = restDays(plan.days || {}, plan.strength || [], week.recovery);
  for (let d = 1; d <= 7; d++) {
    const m = plan.days?.[d];
    if (!m || m < 30 || off.includes(d)) continue;
    const date = addDays(week.start, d - 1);
    if (date < from || plan.strengthDates?.[date]) continue;
    if (plan.goal.type === "event" ? date >= plan.goal.date : date > plan.goal.date) continue;
    out.push({ date, minutes: m, strength: isStrengthDay(plan, date) });
  }
  return out;
}

// Checks one week's picks ({ date: workoutId }) against the rules. `hardDates` holds the hard rides outside
// this week that come before it (so Sunday then Monday counts). Returns null when fine, or the first broken rule
// as { code, date, msg }; checkWeek returns just the message.
export function weekProblem(plan, week, slots, picks, hardDates, isLast) {
  const byDate = Object.fromEntries(slots.map((s) => [s.date, s]));
  const days = Object.keys(picks).sort();
  const P = (code, date, msg) => ({ code, date, msg });
  if (slots.length && !days.length) return P("none", null, "no rides");
  let hard = 0, hardTime = 0, time = 0;
  const hardHere = [];
  for (const date of days) {
    const slot = byDate[date];
    const w = workoutById(picks[date]);
    if (!slot) return P("notday", date, `${date} is not a riding day`);
    if (!w) return P("unknown", date, `unknown workout ${picks[date]}`);
    if (w.duration > slot.minutes * 60) return P("long", date, `${w.id} is longer than the ${slot.minutes} min on ${date}`);
    if (w.cat === "test" && !(testWeeks(plan).has(week.n) || (isLast && plan.goal.type !== "event"))) return P("test", date, "FTP test outside the test weeks");
    time += w.duration;
    if (hardW(w)) {
      hard++;
      hardTime += w.duration;
      hardHere.push(date);
      if (slot.strength) return P("easyday", date, `hard ride on strength day ${date}`);
      if (isStrengthDay(plan, addDays(date, -1))) return P("easyday", date, `hard ride the day after strength (${date})`);
    } else if (slot.strength && w.duration > LIMITS.strengthRideMax * 60) return P("long", date, `ride over ${LIMITS.strengthRideMax} min on strength day ${date}`);
  }
  const cap = hardCap(week, slots, plan.level, plan);
  if (hard > cap) return P("cap", hardHere[hardHere.length - 1], `${hard} hard rides (most ${cap})`);
  for (const d of hardHere) {
    if (hardHere.includes(addDays(d, 1))) return P("easyday", addDays(d, 1), `hard rides back to back (${d})`);
    if (hardDates.has(addDays(d, -1))) return P("easyday", d, `hard rides back to back (${d})`);
  }
  if (time && hardTime / time > profileFor(plan.goal).hardShare) {
    const longest = hardHere.sort((a, b) => workoutById(picks[b]).duration - workoutById(picks[a]).duration)[0];
    return P("share", longest, "too much hard riding");
  }
  return null;
}
export const checkWeek = (...a) => weekProblem(...a)?.msg ?? null;

// An easy ride that fits: the longest plain endurance ride, else recovery.
function easyFor(minutes) {
  const end = WORKOUTS.filter((w) => w.cat === "endurance" && /^end-\d+$/.test(w.id) && w.duration <= minutes * 60);
  const pool = end.length ? end : WORKOUTS.filter((w) => w.cat === "recovery" && w.duration <= minutes * 60);
  return pool.length ? pool.reduce((a, b) => (b.duration > a.duration ? b : a)) : null;
}
// The same kind of workout, shorter: closest in level among those that fit.
function shorterOf(w, minutes) {
  const fit = WORKOUTS.filter((x) => x.cat === w.cat && x.duration <= minutes * 60);
  return fit.length ? fit.reduce((a, b) => (Math.abs(b.level - w.level) < Math.abs(a.level - w.level) ? b : a)) : null;
}

// Small slips the AI makes (a workout a bit too long, a hard ride on a day that must be easy, one hard ride too
// many) are fixed in place: the ride becomes a shorter one of the same kind or an easy one. Returns the fixed
// picks and what was changed, or null when the week can't be fixed this way.
export function repairWeek(plan, week, slots, picks, hardDates, isLast) {
  const p = { ...picks };
  const fixes = [];
  const byDate = Object.fromEntries(slots.map((s) => [s.date, s]));
  for (let i = 0; i < 8; i++) {
    const bad = weekProblem(plan, week, slots, p, hardDates, isLast);
    if (!bad) return { picks: p, fixes };
    const slot = byDate[bad.date];
    const cap = slot ? (slot.strength ? Math.min(slot.minutes, LIMITS.strengthRideMax) : slot.minutes) : 0;
    if (bad.code === "notday") delete p[bad.date];
    else if (bad.code === "long" && workoutById(p[bad.date]) && !hardW(workoutById(p[bad.date])) && easyFor(cap)) p[bad.date] = easyFor(cap).id;
    else if (bad.code === "long" && workoutById(p[bad.date]) && shorterOf(workoutById(p[bad.date]), cap)) p[bad.date] = shorterOf(workoutById(p[bad.date]), cap).id;
    else if (["unknown", "long", "test", "easyday", "cap", "share"].includes(bad.code) && slot && easyFor(cap)) p[bad.date] = easyFor(cap).id;
    else return null;
    fixes.push(bad.msg);
  }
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

// General instructions, then the goal's own rules from methods.js (the same ones the rule builder uses).
const systemFor = (plan) => `You are an experienced cycling coach building a structured training plan.
You get the rider, the goal, the weeks (phase, recovery week or not, riding days with the minutes available) and a workout library.
For every riding day pick one workout id from the library, or leave the day out for rest. Days not listed are rest days (at least one full day off every week, two in recovery weeks): never put a ride on them. Use only ids from the library, and a workout's minutes must not exceed the minutes given for that day. Days marked "easy only" get endurance or recovery, never a hard ride.
Before answering, check each week: hard rides within its limit, no two hard rides on consecutive days (also Sunday then Monday), no hard ride on an "easy only" day, every workout fits its day.
Rules you must follow, from well-known training plans:
${rulesPrompt(plan)}
Answer with JSON only: {"summary": "two or three sentences for the rider on how the plan is built", "plan": {"YYYY-MM-DD": "workout id", ...}}`;

function prompt(plan, todo, athlete, today, retry = "") {
  const g = plan.goal;
  const lib = WORKOUTS.map((w) => `${w.id}|${w.cat}|${mins(w)}|${w.level}|${w.tss}`).join("\n");
  const seen = {};
  const weeks = plan.weeks.map((w) => {
    seen[w.phase] = (seen[w.phase] || 0) + (w.recovery ? 0 : 1);
    const inPhase = Math.max(0, seen[w.phase] - 1);
    const t = todo.get(w.n);
    if (!t) return "";
    const target = targetLevel(w.phase, inPhase, w.recovery, plan.level);
    const days = t.slots
      .map((s) => {
        const why = s.strength ? `strength day: easy only, at most ${Math.min(s.minutes, LIMITS.strengthRideMax)} min` : isStrengthDay(plan, addDays(s.date, -1)) ? "day after strength: easy only" : "";
        return `${WEEKDAYS[weekdayOf(s.date) - 1]} ${s.date} up to ${s.strength ? Math.min(s.minutes, LIMITS.strengthRideMax) : s.minutes} min${why ? ` (${why})` : ""}`;
      })
      .join("; ");
    const rest = restDays(plan.days || {}, plan.strength || [], w.recovery).map((d) => WEEKDAYS[d - 1]);
    return `Week ${w.n}: ${PHASES[w.phase].name}${w.recovery ? ", recovery week" : ""}. Most hard rides: ${t.cap}. Suggested difficulty ${target}/10. Days: ${days}${rest.length ? `. Rest days (no ride): ${rest.join(", ")}` : ""}`;
  });
  return [
    `Today is ${today}. Rider level: ${plan.level}. FTP ${athlete?.ftp || "unknown"} W.`,
    `Goal: ${goalLabel(g)}. Plan ends ${g.date}.`,
    `Weeks:\n${weeks.filter(Boolean).join("\n")}`,
    `Library (id|category|minutes|level|load):\n${lib}`,
    retry ? `Your previous answer for these weeks broke rules:\n${retry}\nAnswer again for these weeks only, keeping every rule.` : "",
  ].filter(Boolean).join("\n\n");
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
    if (slots.length) todo.set(w.n, { slots, cap: hardCap(w, slots, plan.level, plan), isLast: i === plan.weeks.length - 1 });
  });
  if (!todo.size) return { weeks: 0, total: 0 };
  let reply;
  try {
    reply = await askJSON(env, systemFor(plan), prompt(plan, todo, athlete, from), 8000);
  } catch (e) {
    return { weeks: 0, total: todo.size, error: String(e?.message || e) };
  }
  const out = parseReply(reply.text);
  if (!out) return { weeks: 0, total: todo.size, via: reply.via, error: "unreadable answer" };
  const all = Object.fromEntries(Object.entries(out.plan).filter(([d, id]) => /^\d{4}-\d{2}-\d{2}$/.test(d) && typeof id === "string"));

  const hardBefore = (w) =>
    new Set(plan.weeks.flatMap((x) => x.sessions).filter((s) => s.date < w.start || (s.date < from && s.date <= addDays(w.start, 6))).filter((s) => hardW(workoutById(s.workoutId))).map((s) => s.date));
  const picksFor = (src, w) => Object.fromEntries(Object.entries(src).filter(([d]) => d >= w.start && d <= addDays(w.start, 6) && d >= from));

  // Weeks that broke a rule get one more try, with the broken rule named. The hard rides before each week
  // are those of the rules plan here; the final check below uses the weeks as they end up.
  const failed = new Map();
  for (const w of plan.weeks) {
    const t = todo.get(w.n);
    const bad = t && weekProblem(plan, w, t.slots, picksFor(all, w), hardBefore(w), t.isLast);
    if (bad) failed.set(w.n, bad.msg);
  }
  let retried = 0;
  if (failed.size) {
    const sub = new Map([...todo].filter(([n]) => failed.has(n)));
    try {
      const r2 = await askJSON(env, systemFor(plan), prompt(plan, sub, athlete, from, [...failed].map(([n, m]) => `Week ${n}: ${m}`).join("\n")), 6000);
      const o2 = parseReply(r2.text);
      if (o2) {
        retried = failed.size;
        for (const w of plan.weeks) if (failed.has(w.n)) for (const [d, id] of Object.entries(picksFor(o2.plan, w))) if (typeof id === "string") all[d] = id;
        for (const w of plan.weeks) if (failed.has(w.n)) for (const d of Object.keys(picksFor(all, w))) if (!(d in o2.plan)) delete all[d];
      }
    } catch {
      // no second answer: the repair step and the rules handle those weeks
    }
  }

  let used = 0, fixedWeeks = 0;
  const problems = [];
  for (const w of plan.weeks) {
    const t = todo.get(w.n);
    if (!t) continue;
    const hardDates = hardBefore(w);
    let picks = picksFor(all, w);
    const bad = weekProblem(plan, w, t.slots, picks, hardDates, t.isLast);
    delete w.aiIssue;
    delete w.aiFixed;
    if (bad) {
      const fixed = repairWeek(plan, w, t.slots, picks, hardDates, t.isLast);
      if (fixed && Object.keys(fixed.picks).length) {
        picks = fixed.picks;
        w.aiFixed = fixed.fixes.slice(0, 3);
        fixedWeeks++;
      } else {
        w.ai = false;
        w.aiIssue = bad.msg;
        problems.push(`week ${w.n}: ${bad.msg}`);
        continue;
      }
    }
    w.ai = true;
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
  return { weeks: used, total: todo.size, via: reply.via, problems, retried, fixed: fixedWeeks };
}
