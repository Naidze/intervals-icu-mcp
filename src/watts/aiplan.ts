// AI-built plans: the rules lay out the weeks (phases, recovery weeks, riding days and their minutes), then the
// AI coach (ai-config.ts, background chain) picks the workouts for every riding day from the library.
// The same rules go into its prompt, and every week it returns is checked against them: a week that breaks a
// rule keeps the rules' own workouts. The plan never contains a workout that isn't in the library.

import { addDays } from "../util.js";
import { isStrengthDay } from "./adapt.js";
import { PHASES, applyFocus, WEEKDAYS, restDays } from "./plan.js";
import { daysOfWeek } from "./planweeks.js";
import { askJSON } from "./ai.js";
import { WORKOUTS, libraryFor, workoutById } from "./workouts.js";
import {
  LIMITS,
  goalLabel,
  hardCapFor,
  isHardCat,
  profileFor,
  rulesPrompt,
  targetLevel,
  testWeeks,
} from "./methods.js";
import type { Day, Plan, Session, Week } from "../types.js";

const hardW = (w: any) => !!w && isHardCat(w.cat);
const weekdayOf = (day: Day) => ((new Date(day + "T12:00:00Z").getUTCDay() + 6) % 7) + 1;
const mins = (w: any) => Math.round(w.duration / 60);

// Most hard rides a week may have: the goal profile's limit, the same one the rules use (methods.js).
export const hardCap = (week: Week, slots: any, level: string, plan: Plan) =>
  hardCapFor(week, slots.length, level, plan?.goal, plan ? daysOfWeek(plan, week) : undefined);

const isKeyWeek = (week: Week) => (week.phase === "build" || week.phase === "peak") && !week.recovery;
// Hard rides a Build or Peak week should have: its limit, or fewer when the days don't allow more (a hard ride
// can't go on a strength day, the day after one, next to another hard ride, or on the long ride's day).
export function keyTarget(plan: Plan, week: Week, slots: any, hardDates: any) {
  if (!isKeyWeek(week)) return 0;
  const cap = hardCap(week, slots, plan.level, plan);
  const fitsHard = (m: number) =>
    WORKOUTS.some((w: any) => isHardCat(w.cat) && w.cat !== "test" && w.duration <= m * 60);
  const longest = slots.reduce(
    (a: any, b: any) => (!a || b.minutes > a.minutes || (b.minutes === a.minutes && b.date > a.date) ? b : a),
    null,
  );
  const ok = slots.filter(
    (s: any) =>
      !s.strength &&
      !isStrengthDay(plan, addDays(s.date, -1)) &&
      !hardDates.has(addDays(s.date, -1)) &&
      fitsHard(s.minutes) &&
      (s !== longest || slots.length <= cap),
  );
  let n = 0,
    last = null;
  for (const s of ok) {
    if (last && s.date <= addDays(last, 1)) continue;
    n++;
    last = s.date;
  }
  return Math.min(cap, n);
}

// Riding days of a week from `from` on: [{ date, minutes, strength }]. One-off strength days have no ride.
export function weekSlots(plan: Plan, week: Week, from: Day) {
  const out = [];
  const days = daysOfWeek(plan, week);
  const off = restDays(days, plan.strength || [], week.recovery);
  for (let d = 1; d <= 7; d++) {
    const m = Number(days[d] || 0);
    if (!m || m < 30 || off.includes(d)) continue;
    const date = addDays(week.start, d - 1);
    if (date < from || plan.strengthDates?.[date]) continue;
    if (plan.goal.type === "event" ? date >= plan.goal.date! : date > plan.goal.date!) continue;
    out.push({ date, minutes: m, strength: isStrengthDay(plan, date) });
  }
  return out;
}

// Checks one week's picks ({ date: workoutId }) against the rules. `hardDates` holds the hard rides outside
// this week that come before it (so Sunday then Monday counts). Returns null when fine, or the first broken rule
// as { code, date, msg }; checkWeek returns just the message.
export function weekProblem(plan: Plan, week: Week, slots: any, picks: any, hardDates: any, isLast: any) {
  const byDate = Object.fromEntries(slots.map((s: any) => [s.date, s]));
  const days = Object.keys(picks).sort();
  const P = (code: string, date: any, msg: string) => ({ code, date, msg });
  if (slots.length && !days.length) return P("none", null, "no rides");
  let hard = 0,
    hardTime = 0,
    time = 0;
  const hardHere = [];
  for (const date of days) {
    const slot = byDate[date];
    const w = workoutById(picks[date]);
    if (!slot) return P("notday", date, `${date} is not a riding day`);
    if (!w) return P("unknown", date, `unknown workout ${picks[date]}`);
    if (w.duration > slot.minutes * 60)
      return P("long", date, `${w.id} is longer than the ${slot.minutes} min on ${date}`);
    if (w.cat === "test" && !(testWeeks(plan).has(week.n) || (isLast && plan.goal.type !== "event")))
      return P("test", date, "FTP test outside the test weeks");
    time += w.duration;
    if (hardW(w)) {
      hard++;
      hardTime += w.duration;
      hardHere.push(date);
      if (slot.strength) return P("easyday", date, `hard ride on strength day ${date}`);
      if (isStrengthDay(plan, addDays(date, -1)))
        return P("easyday", date, `hard ride the day after strength (${date})`);
    } else if (slot.strength && w.duration > LIMITS.strengthRideMax * 60)
      return P("long", date, `ride over ${LIMITS.strengthRideMax} min on strength day ${date}`);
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
export const checkWeek = (...a: Parameters<typeof weekProblem>) => weekProblem(...a)?.msg ?? null;

// The time an easy day should use: endurance close to the day's minutes (up to 90, or 60 the day after a hard
// ride or on a strength day). Recovery and taper weeks, and the day before an event, may stay short.
function easyMinutes(plan: Plan, week: Week, slot: any, picks: any, hardDates: any) {
  if (week.recovery || week.phase === "taper") return 0;
  if (plan.goal.type === "event" && slot.date === addDays(plan.goal.date!, -1)) return 0;
  const prev = addDays(slot.date, -1);
  const afterHard = hardDates.has(prev) || hardW(workoutById(picks[prev]));
  const room = slot.strength ? Math.min(slot.minutes, LIMITS.strengthRideMax) : slot.minutes;
  return Math.min(room, afterHard || slot.strength || isStrengthDay(plan, prev) ? 60 : 90);
}

// What makes a week weaker without breaking a rule: too few key sessions in Build or Peak, an easy day that
// leaves most of its time unused, the same workout on the same weekday three weeks running. `prev` maps
// "weeks back" (1, 2) to { weekday: workout id }. Returns { code, date, msg } or null. These go to the retry;
// what's left is polished afterwards (polishWeek), and a week is never dropped for them.
export function softProblem(
  plan: Plan,
  week: Week,
  slots: any,
  picks: any,
  hardDates: any,
  prev: Record<number, any> = {},
) {
  const P = (code: string, date: any, msg: string) => ({ code, date, msg });
  const byDate = Object.fromEntries(slots.map((s: any) => [s.date, s]));
  const days = Object.keys(picks)
    .filter((d) => byDate[d] && workoutById(picks[d]))
    .sort();
  const hard = days.filter((d) => hardW(workoutById(picks[d]))).length;
  const need = keyTarget(plan, week, slots, hardDates);
  if (hard < need)
    return P(
      "few",
      null,
      `only ${hard} key session${hard === 1 ? "" : "s"} in a ${PHASES[week.phase].name} week (use ${need})`,
    );
  for (const d of days) {
    const w = workoutById(picks[d]);
    if (hardW(w)) continue;
    const want = easyMinutes(plan, week, byDate[d], picks, hardDates);
    if (want >= 45 && w.duration < want * 60 * 0.7)
      return P(
        "short",
        d,
        `${w.id} leaves most of the ${byDate[d].minutes} min on ${d} unused (easy days use their time)`,
      );
  }
  for (const d of days) {
    const wd = weekdayOf(d);
    if (prev[1]?.[wd] === picks[d] && prev[2]?.[wd] === picks[d])
      return P("repeat", d, `${picks[d]} on ${WEEKDAYS[wd - 1]} three weeks running (vary it)`);
  }
  return null;
}

// An easy ride for `minutes` of room: endurance close to that time (no tempo), the goal's easy variation for
// the phase when the week doesn't have one yet, and not `avoid` (last week's ride that weekday) when there's
// another choice.
function easyPick(plan: any, week: any, minutes: number, picks: any, avoid: any[] = []) {
  const limit = minutes * 60;
  const pool = WORKOUTS.filter(
    (w: any) => w.cat === "endurance" && !/tempo|ssfinish/.test(w.id) && w.duration <= limit,
  );
  if (!pool.length) return easyFor(minutes);
  const top = Math.max(...pool.map((w: any) => w.duration));
  const near = pool.filter((w: any) => w.duration >= top * 0.75);
  const flav = !week.recovery && profileFor(plan.goal).easy?.[week.phase];
  const hasFlav = flav && (Object.values(picks) as string[]).some((id) => id.includes(flav));
  const score = (w: any) =>
    (avoid.includes(w.id) ? 100 : 0) -
    (flav && !hasFlav && w.id.includes(flav) ? 10 : 0) -
    (/^end-\d+$/.test(w.id) ? 1 : 0) -
    w.duration / top;
  return near.reduce((a: any, b: any) => (score(b) < score(a) ? b : a));
}

// Safe touch-ups after the checks: short easy rides get the day's time, and a workout repeated on the same
// weekday three weeks running is swapped for a different one of the same kind. A change is kept only when the
// week still passes every rule. Returns the number of changes.
export function polishWeek(
  plan: Plan,
  week: Week,
  slots: any,
  picks: any,
  hardDates: any,
  isLast: any,
  prev: Record<number, any> = {},
) {
  const byDate = Object.fromEntries(slots.map((s: any) => [s.date, s]));
  let n = 0;
  const tryPick = (d: string, id: any) => {
    if (!id || id === picks[d]) return false;
    const was = picks[d];
    picks[d] = id;
    if (weekProblem(plan, week, slots, picks, hardDates, isLast)) {
      picks[d] = was;
      return false;
    }
    n++;
    return true;
  };
  for (const d of Object.keys(picks).sort()) {
    const slot = byDate[d];
    const w = workoutById(picks[d]);
    if (!slot || !w) continue;
    const wd = weekdayOf(d);
    const avoid = [prev[1]?.[wd]].filter(Boolean);
    if (!hardW(w)) {
      const want = easyMinutes(plan, week, slot, picks, hardDates);
      if (want >= 45 && w.duration < want * 60 * 0.7) tryPick(d, easyPick(plan, week, want, picks, avoid)?.id);
    }
    const id = picks[d];
    if (prev[1]?.[wd] === id && prev[2]?.[wd] === id) {
      const cur = workoutById(id);
      const room = (slot.strength ? Math.min(slot.minutes, LIMITS.strengthRideMax) : slot.minutes) * 60;
      const alt = WORKOUTS.filter(
        (x: any) =>
          x.cat === cur.cat &&
          x.id !== id &&
          x.duration <= room &&
          (cur.cat !== "endurance" || !/tempo|ssfinish/.test(x.id) || /tempo|ssfinish/.test(id)),
      ).sort(
        (a: any, b: any) =>
          Math.abs(a.duration - cur.duration) / 600 +
          Math.abs(a.level - cur.level) -
          (Math.abs(b.duration - cur.duration) / 600 + Math.abs(b.level - cur.level)),
      )[0];
      if (alt) tryPick(d, alt.id);
    }
  }
  return n;
}

// An easy ride that fits: the longest plain endurance ride, else recovery.
function easyFor(minutes: number) {
  const end = WORKOUTS.filter(
    (w: any) => w.cat === "endurance" && /^end-\d+$/.test(w.id) && w.duration <= minutes * 60,
  );
  const pool = end.length ? end : WORKOUTS.filter((w: any) => w.cat === "recovery" && w.duration <= minutes * 60);
  return pool.length ? pool.reduce((a: any, b: any) => (b.duration > a.duration ? b : a)) : null;
}
// The same kind of workout, shorter: closest in level among those that fit.
function shorterOf(w: any, minutes: number) {
  const fit = WORKOUTS.filter((x: any) => x.cat === w.cat && x.duration <= minutes * 60);
  return fit.length
    ? fit.reduce((a: any, b: any) => (Math.abs(b.level - w.level) < Math.abs(a.level - w.level) ? b : a))
    : null;
}

// Small slips the AI makes (a workout a bit too long, a hard ride on a day that must be easy, one hard ride too
// many) are fixed in place: the ride becomes a shorter one of the same kind or an easy one. Returns the fixed
// picks and what was changed, or null when the week can't be fixed this way.
export function repairWeek(plan: Plan, week: Week, slots: any, picks: any, hardDates: any, isLast: any) {
  const p = { ...picks };
  const fixes = [];
  const byDate = Object.fromEntries(slots.map((s: any) => [s.date, s]));
  for (let i = 0; i < 8; i++) {
    const bad = weekProblem(plan, week, slots, p, hardDates, isLast);
    if (!bad) return { picks: p, fixes };
    const slot = byDate[bad.date];
    const cap = slot ? (slot.strength ? Math.min(slot.minutes, LIMITS.strengthRideMax) : slot.minutes) : 0;
    if (bad.code === "notday") delete p[bad.date];
    else if (bad.code === "long" && workoutById(p[bad.date]) && !hardW(workoutById(p[bad.date])) && easyFor(cap))
      p[bad.date] = easyFor(cap).id;
    else if (bad.code === "long" && workoutById(p[bad.date]) && shorterOf(workoutById(p[bad.date]), cap))
      p[bad.date] = shorterOf(workoutById(p[bad.date]), cap).id;
    else if (["unknown", "long", "test", "easyday", "cap", "share"].includes(bad.code) && slot && easyFor(cap))
      p[bad.date] = easyFor(cap).id;
    else return null;
    fixes.push(bad.msg);
  }
  return null;
}

// Roles for the AI's picks, so the pages and the daily adaptation treat them like the rules' sessions.
function roleFor(plan: Plan, w: any, date: Day, picks: any, slots: any) {
  if (w.cat === "test") return "test";
  if (hardW(w)) return "quality";
  if (plan.goal.type === "event" && date === addDays(plan.goal.date!, -1)) return "openers";
  const prevHard = hardW(workoutById(picks[addDays(date, -1)]));
  if (prevHard || isStrengthDay(plan, date) || w.cat === "recovery") return "easy";
  const longest = Object.keys(picks)
    .filter((d) => !hardW(workoutById(picks[d])))
    .sort((a, b) => workoutById(picks[b]).duration - workoutById(picks[a]).duration)[0];
  return date === longest && slots.length > 1 ? "long" : "endurance";
}

// General instructions, then the goal's own rules from methods.js (the same ones the rule builder uses).
const easyFlavours = (plan: Plan) => {
  const p = profileFor(plan.goal);
  const fl = [...new Set([...Object.values(p.easy || {}), ...Object.values(p.long || {})].filter(Boolean))];
  return fl.length
    ? ` (for this goal: ids with ${fl.map((f) => `"${f}"`).join(", ")}, besides the plain end- rides)`
    : "";
};
const systemFor = (plan: Plan) => `You are an experienced cycling coach building a structured training plan.
You get the rider, the goal, the weeks (phase, recovery week or not, riding days with the minutes available) and a workout library.
For every riding day pick one workout id from the library, or leave the day out for rest. Days not listed are rest days (at least one full day off every week, two in recovery weeks): never put a ride on them. Use only ids from the library, and a workout's minutes must not exceed the minutes given for that day. Days marked "easy only" get endurance or recovery, never a hard ride.
In Build and Peak weeks (not recovery weeks) use the number of key sessions given for the week: they are what moves fitness on.
An easy day still uses its time: pick an endurance ride close to the minutes given (up to about 90, or 60 the day after a hard ride or strength). Short recovery spins belong in recovery and taper weeks.
Vary the weeks: don't repeat the same workout on the same weekday week after week. Rotate easy rides through the endurance variations in the library${easyFlavours(plan)}, and rotate the key sessions as the phase allows.
Before answering, check each week: hard rides within its limit, no two hard rides on consecutive days (also Sunday then Monday), no hard ride on an "easy only" day, every workout fits its day.
Rules you must follow, from well-known training plans:
${rulesPrompt(plan)}
Answer with JSON only: {"summary": "two or three sentences for the rider on how the plan is built", "plan": {"YYYY-MM-DD": "workout id", ...}}`;

function prompt(plan: Plan, todo: any, athlete: any, today: Day, retry = "") {
  const g = plan.goal;
  const lib = libraryFor("ride", !!g.hr)
    .map((w: any) => `${w.id}|${w.cat}|${mins(w)}|${w.level}|${w.tss}`)
    .join("\n");
  const seen: Record<string, any> = {};
  const weeks = plan.weeks.map((w) => {
    seen[w.phase] = (seen[w.phase] || 0) + (w.recovery ? 0 : 1);
    const inPhase = Math.max(0, seen[w.phase] - 1);
    const t = todo.get(w.n);
    if (!t) return "";
    const target = targetLevel(w.phase, inPhase, w.recovery, plan.level);
    const days = t.slots
      .map((s: any) => {
        const why = s.strength
          ? `strength day: easy only, at most ${Math.min(s.minutes, LIMITS.strengthRideMax)} min`
          : isStrengthDay(plan, addDays(s.date, -1))
            ? "day after strength: easy only"
            : "";
        return `${WEEKDAYS[weekdayOf(s.date) - 1]} ${s.date} up to ${s.strength ? Math.min(s.minutes, LIMITS.strengthRideMax) : s.minutes} min${why ? ` (${why})` : ""}`;
      })
      .join("; ");
    const rest = restDays(daysOfWeek(plan, w), plan.strength || [], w.recovery).map((d) => WEEKDAYS[d - 1]);
    return `Week ${w.n}: ${PHASES[w.phase].name}${w.recovery ? ", recovery week" : ""}. ${t.need ? `Key sessions: ${t.need}${t.cap > t.need ? ` (most ${t.cap})` : ""}` : `Most hard rides: ${t.cap}`}. Suggested difficulty ${target}/10. Days: ${days}${rest.length ? `. Rest days (no ride): ${rest.join(", ")}` : ""}`;
  });
  return [
    `Today is ${today}. Rider level: ${plan.level}. ${g.hr ? "Rides go by heart rate, without power." : `FTP ${athlete?.ftp || "unknown"} W.`}`,
    `Goal: ${goalLabel(g)}. Plan ends ${g.date}.`,
    `Weeks:\n${weeks.filter(Boolean).join("\n")}`,
    `Library (id|category|minutes|level|load):\n${lib}`,
    retry
      ? `Your previous answer for these weeks broke rules:\n${retry}\nAnswer again for these weeks only, keeping every rule.`
      : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

// The JSON object in a reply (models sometimes wrap it in a code fence or add a sentence).
export function parseReply(text: any) {
  const s = String(text || "");
  const a = s.indexOf("{"),
    b = s.lastIndexOf("}");
  if (a < 0 || b < a) return null;
  try {
    const o = JSON.parse(s.slice(a, b + 1));
    return o && typeof o.plan === "object" && o.plan ? o : null;
  } catch {
    return null;
  }
}

// Fills the plan's weeks from `from` on with the AI's picks (only week `only` when given, for a change to this
// week). The plan comes from the rules (generatePlan, replanFuture or rebuildWeek), so every week that fails the
// checks just keeps its rules workouts. Mutates the plan. Returns { weeks: AI weeks used, total, via, error? }.
export async function aiFillPlan(env: any, plan: Plan, from: Day, athlete: any, { only = null }: any = {}) {
  plan.builder = "ai";
  const todo = new Map();
  const hardBefore = (w: any) =>
    new Set(
      plan.weeks
        .flatMap((x: any) => x.sessions)
        .filter((s: any) => s.date < w.start || (s.date < from && s.date <= addDays(w.start, 6)))
        .filter((s: any) => hardW(workoutById(s.workoutId)))
        .map((s: any) => s.date),
    );
  plan.weeks.forEach((w: Week, i: number) => {
    if (addDays(w.start, 6) < from || (only != null && w.n !== only)) return;
    const slots = weekSlots(plan, w, from);
    if (slots.length)
      todo.set(w.n, {
        slots,
        cap: hardCap(w, slots, plan.level, plan),
        need: keyTarget(plan, w, slots, hardBefore(w)),
        isLast: i === plan.weeks.length - 1,
      });
  });
  if (!todo.size) return { weeks: 0, total: 0 };
  let reply;
  try {
    reply = await askJSON(env, systemFor(plan), prompt(plan, todo, athlete, from), 8000);
  } catch (e: any) {
    return { weeks: 0, total: todo.size, error: String(e?.message || e) };
  }
  const out = parseReply(reply.text);
  if (!out) return { weeks: 0, total: todo.size, via: reply.via, error: "unreadable answer" };
  const all = Object.fromEntries(
    Object.entries(out.plan).filter(([d, id]) => /^\d{4}-\d{2}-\d{2}$/.test(d) && typeof id === "string"),
  );

  const picksFor = (src: any, w: any) =>
    Object.fromEntries(Object.entries(src).filter(([d]) => d >= w.start && d <= addDays(w.start, 6) && d >= from));
  // The workouts by weekday 1 and 2 weeks before week w: the plan's sessions, with `over` (date: id) on top.
  const prevOf = (w: any, over = {}) => {
    const out: Record<string, any> = {};
    for (const back of [1, 2]) {
      const pw = plan.weeks.find((x: any) => x.n === w.n - back);
      if (!pw) continue;
      const ids = Object.fromEntries(
        pw.sessions.filter((s: any) => s.status !== "skipped").map((s: any) => [s.date, s.workoutId]),
      );
      if (todo.has(pw.n)) Object.assign(ids, picksFor(over, pw));
      out[back] = Object.fromEntries(Object.entries(ids).map(([d, id]) => [weekdayOf(d), id]));
    }
    return out;
  };

  // Weeks that broke a rule, or are weaker than they should be (too few key sessions, short easy days, the same
  // workout three weeks running), get one more try with the problem named. The hard rides before each week
  // are those of the rules plan here; the final check below uses the weeks as they end up.
  const failed = new Map();
  for (const w of plan.weeks) {
    const t = todo.get(w.n);
    if (!t) continue;
    const picks = picksFor(all, w),
      hb = hardBefore(w);
    const bad =
      weekProblem(plan, w, t.slots, picks, hb, t.isLast) || softProblem(plan, w, t.slots, picks, hb, prevOf(w, all));
    if (bad) failed.set(w.n, bad.msg);
  }
  let retried = 0;
  if (failed.size) {
    const sub = new Map([...todo].filter(([n]) => failed.has(n)));
    try {
      const r2 = await askJSON(
        env,
        systemFor(plan),
        prompt(plan, sub, athlete, from, [...failed].map(([n, m]) => `Week ${n}: ${m}`).join("\n")),
        6000,
      );
      const o2 = parseReply(r2.text);
      if (o2) {
        retried = failed.size;
        for (const w of plan.weeks) {
          if (!failed.has(w.n)) continue;
          const before = picksFor(all, w),
            fresh = picksFor(o2.plan, w);
          const fixedHard = !weekProblem(plan, w, todo.get(w.n).slots, before, hardBefore(w), todo.get(w.n).isLast);
          // A week that only had a soft problem keeps its first answer when the second one breaks a rule.
          if (fixedHard && weekProblem(plan, w, todo.get(w.n).slots, fresh, hardBefore(w), todo.get(w.n).isLast))
            continue;
          for (const d of Object.keys(before)) if (!(d in o2.plan)) delete all[d];
          for (const [d, id] of Object.entries(fresh)) if (typeof id === "string") all[d] = id;
        }
      }
    } catch {
      // no second answer: the repair step and the rules handle those weeks
    }
  }

  let used = 0,
    fixedWeeks = 0,
    polished = 0;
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
    // Earlier weeks are final by now, so the repeat check sees what the plan really has.
    polished += polishWeek(plan, w, t.slots, picks, hardDates, t.isLast, prevOf(w, {}));
    w.ai = true;
    const keep = w.sessions.filter((s: any) => s.date < from || (s.date === from && s.status !== "planned"));
    const taken = new Set(keep.map((s: any) => s.date));
    const fresh = Object.keys(picks)
      .sort()
      .filter((date) => !taken.has(date))
      .map((date) => {
        const wk = workoutById(picks[date]);
        return { date, workoutId: wk.id, role: roleFor(plan, wk, date, picks, t.slots), status: "planned" } as Session;
      });
    w.sessions = [...keep, ...fresh].sort((a, b) => a.date.localeCompare(b.date));
    used++;
  }
  if (only == null && typeof out.summary === "string" && out.summary.trim())
    plan.aiSummary = out.summary.trim().slice(0, 600);
  plan.aiVia = reply.via;
  applyFocus(plan, from, only == null ? null : plan.weeks.find((w: Week) => w.n === only) || null); // the AI's weeks replaced the ones with the weak spot's rides (profile.ts)
  return { weeks: used, total: todo.size, via: reply.via, problems, retried, fixed: fixedWeeks, polished };
}
