// The start of a plan: how well the rider knows their numbers (asked on the goal page), the test that finds them, and
// what that test says.
//
// plan.intro = { how, at, off? }
//   how "new":  never heard of FTP or zones. The first workouts are easy and go by feel, then a short test that builds up
//               step by step; lessons come up on Today (learn.tsx) and workouts say how they should feel.
//   how "test": knows them. A full test in the first week.
//   how "skip": no test (then there is no plan.intro).
//   off: the rider took the test off again.
//   check: the day a new rider's test result was used. A zone check follows it, in place of the next hard session.
// The session that is the test has s.start = { from, role }: what was planned there. Hard sessions made easy round it have
// s.eased = { from, role }. Skipping the test puts both back.

import { addDays } from "../util.js";
import type { Day, Plan, Session } from "../types.js";
import { isHardCat, isRunGoal } from "./methods.js";
import { rideByOn } from "./place.js";
import { allSessions, enduranceFor, minutesOn } from "./planweeks.js";
import {
  FIRST_HR_TEST,
  FIRST_RUN_TEST,
  HR_TEST,
  RAMP_TEST,
  RUN_ZONE_CHECK,
  ZONE_CHECK,
  workoutById,
} from "./workouts.js";

export type How = "new" | "test" | "skip";
export const howOf = (form: any): How => (["new", "test"].includes(form?.get?.("known")) ? form.get("known") : "skip");
export const isNew = (plan: any) => plan?.intro?.how === "new";

const FIRST_EASY = 2; // workouts a new rider does before the test
const WINDOW = 14; // days from the start the test has to fit in
const isRunId = (id: string) => workoutById(id)?.sport === "run";
const weekday = (d: Day) => ((new Date(d + "T12:00:00Z").getUTCDay() + 6) % 7) + 1;

// The tests for that day, the best one first; the first that fits the day's time is used.
function testsFor(plan: Plan, date: Day): string[] {
  const fresh = isNew(plan);
  if (isRunGoal(plan.goal)) return fresh ? [FIRST_RUN_TEST] : ["run-test-30", "run-test-20", FIRST_RUN_TEST];
  if (rideByOn(plan, date) === "hr") return fresh ? [FIRST_HR_TEST] : [HR_TEST, FIRST_HR_TEST];
  // Without an FTP the 20-minute test has no watts to aim for; the ramp needs none.
  return fresh || !plan.ftpStart ? [RAMP_TEST] : ["test-20", RAMP_TEST];
}
const fitting = (plan: Plan, date: Day) =>
  testsFor(plan, date).find((id) => workoutById(id).duration <= minutesOn(plan, date) * 60) || null;

/** The planned or finished test at the start of the plan. */
export const startSession = (plan: Plan | null): Session | null =>
  (plan?.intro && allSessions(plan).find((s) => s.start && ["planned", "done"].includes(s.status))) || null;

/** Puts the test in, when the plan starts with one and there is none yet. Safe to run again: the weeks may have been rebuilt since. */
export function placeStart(plan: Plan, today: Day): Session | null {
  const i = plan.intro;
  if (!i || i.off || today >= addDays(i.at, WINDOW)) return null;
  const has = startSession(plan);
  if (has && (has.status === "done" || has.date >= today)) return null;
  const run = isRunGoal(plan.goal),
    strength = plan.strength || [];
  const list = allSessions(plan)
    .filter(
      (s) =>
        s.date >= i.at &&
        s.date < addDays(i.at, WINDOW) &&
        isRunId(s.workoutId) === run &&
        (s.status === "planned" || s.status === "done"),
    )
    .sort((a, b) => a.date.localeCompare(b.date));
  const open = list
    .map((s, n) => ({ s, n }))
    // Not today: the first test is something to be ready for.
    .filter(
      ({ s, n }) =>
        s.status === "planned" &&
        s.date > today &&
        !s.adapted &&
        (!isNew(plan) || n >= FIRST_EASY) &&
        fitting(plan, s.date),
    );
  // As early as possible, on a day that was hard anyway, and not on tired legs or in place of the long one.
  const cost = ({ s, n }: { s: Session; n: number }) =>
    n * 2 +
    (s.role === "quality" ? -2 : 0) +
    (s.role === "long" ? 3 : 0) +
    (strength.includes(weekday(s.date)) || strength.includes(weekday(addDays(s.date, -1))) ? 5 : 0);
  const pick = open.sort((a, b) => cost(a) - cost(b))[0]?.s;
  if (!pick) return null;
  const wasHard = hard(pick);
  pick.start = { from: pick.workoutId, ...(pick.role ? { role: pick.role } : {}) };
  pick.workoutId = fitting(plan, pick.date)!;
  pick.role = "test";
  delete pick.focus;
  // Nothing hard the day before or after, nor anything hard before a new rider's test. A test on an easy day takes the
  // place of that week's next hard session, so the week has no more hard days than it had.
  const later = wasHard
    ? null
    : list.find((s) => s.date > pick.date && s.date <= addDays(pick.date, 7 - weekday(pick.date)) && hard(s));
  for (const s of list) {
    if (s === pick || s.status !== "planned" || s.date < today || s.adapted) continue;
    const near = s.date === addDays(pick.date, 1) || s.date === addDays(pick.date, -1);
    const before = isNew(plan) && s.date < pick.date;
    if (((near || s === later) && hard(s)) || (before && !plain(s))) makeEasy(plan, s);
  }
  return pick;
}

// ---------- the zone check after a new rider's test ----------

export const isCheck = (id: string) => id === ZONE_CHECK || id === RUN_ZONE_CHECK;
const CHECK_DAYS = 10;

/** Puts the zone check in place of the first hard session after the test (or an easy one when the days are too short or
 *  there is none). Safe to run again, like placeStart. */
export function placeCheck(plan: Plan, today: Day): Session | null {
  const at: Day | undefined = plan.intro?.check;
  if (!at || today >= addDays(at, CHECK_DAYS)) return null;
  const run = isRunGoal(plan.goal),
    w = workoutById(run ? RUN_ZONE_CHECK : ZONE_CHECK);
  const all = allSessions(plan).sort((a, b) => a.date.localeCompare(b.date));
  if (all.some((s) => s.check || (isCheck(s.workoutId) && s.date >= at))) return null;
  const open = all.filter(
    (s) =>
      s.status === "planned" &&
      s.date > addDays(at, 1) &&
      s.date > today &&
      s.date < addDays(at, CHECK_DAYS) &&
      isRunId(s.workoutId) === run &&
      !s.adapted &&
      !s.start &&
      s.role !== "long" &&
      w.duration <= minutesOn(plan, s.date) * 60,
  );
  // An easy day only when nothing hard is next to it.
  const calm = (s: Session) =>
    !all.some((x) => x !== s && Math.abs(Date.parse(x.date) - Date.parse(s.date)) <= 864e5 && hard(x));
  const s = open.find(hard) || open.find(calm);
  if (!s) return null;
  s.check = true;
  s.workoutId = w.id;
  s.role = "quality";
  delete s.focus;
  return s;
}

/** The latest finished zone check (up to a week back) the rider hasn't said anything about. */
export function openCheck(plan: Plan | null, today: Day): Session | null {
  if (!plan) return null;
  return (
    allSessions(plan)
      .filter(
        (s) =>
          s.status === "done" && isCheck(s.workoutId) && !s.checked && s.date <= today && s.date >= addDays(today, -6),
      )
      .sort((a, b) => b.date.localeCompare(a.date))[0] || null
  );
}

const hard = (s: Session) => isHardCat(workoutById(s.workoutId)?.cat || "endurance");
const plain = (s: Session) => /^(end|rec|run-easy|run-long|run-rec)-\d+$/.test(s.workoutId);
function makeEasy(plan: Plan, s: Session) {
  const w = workoutById(s.workoutId),
    run = isRunId(s.workoutId),
    mins = Math.round((w?.duration || 3600) / 60);
  const to = enduranceFor(mins, mins, "", run ? "run" : "ride", false, !run && rideByOn(plan, s.date) === "hr");
  if (!to || to.id === s.workoutId) return;
  s.eased = { from: s.workoutId, ...(s.role ? { role: s.role } : {}) };
  s.workoutId = to.id;
  if (s.role !== "long") s.role = "endurance";
  delete s.focus;
}

/** The rider doesn't want the test: what was planned there comes back. */
export function skipStart(plan: Plan, today: Day): Session | null {
  const s = startSession(plan);
  if (!plan.intro || !s || s.status !== "planned") return null;
  plan.intro.off = true;
  for (const x of allSessions(plan)) {
    const was = x.start || x.eased;
    if (!was || x.status !== "planned" || x.date < today) continue;
    if (!x.adapted) {
      x.workoutId = was.from;
      if (was.role) x.role = was.role;
      else delete x.role;
    }
    delete x.start;
    delete x.eased;
  }
  return s;
}

// ---------- numbers not known yet ----------

/** A new rider without the number this workout is set by: it goes by feel until the test. */
export function byFeelOnly(plan: any, s: Session): boolean {
  if ([FIRST_HR_TEST, FIRST_RUN_TEST].includes(s.workoutId)) return true;
  if (!isNew(plan) || s.workoutId === RAMP_TEST) return false;
  if (isRunId(s.workoutId)) return plan.runBy === "hr" ? !plan.runHr : !plan.runPace;
  return rideByOn(plan, s.date) === "hr" ? !plan.rideHr : !plan.rideFtp;
}

const FEEL: Record<string, string> = {
  easy: "Easy all the way: you could chat in full sentences. If you can't, slow down.",
  steady: "Comfortably hard: short sentences still work.",
  hard: "Hard but even: a few words at a time.",
  max: "Very hard in the efforts, so no talking, and really easy in between.",
};
/** One plain line on how a workout should feel, for riders new to zones. */
export function feelLine(w: any): string {
  if (!w || w.cat === "test") return "";
  const k = !isHardCat(w.cat)
    ? "easy"
    : ["tempo", "steady"].includes(w.cat)
      ? "steady"
      : ["sweetspot", "threshold", "race", "hills"].includes(w.cat)
        ? "hard"
        : "max";
  return FEEL[k];
}

// ---------- what the test says ----------

export interface TestResult {
  key: "ftp" | "lthr" | "pace";
  value: number; // W, bpm, or m/s
  lthr?: number; // a run's threshold heart rate beside its pace
  top?: number; // the highest heart rate of the test
  how: string; // where it comes from, in a sentence
}
const mean = (a: number[]) => a.reduce((t, x) => t + x, 0) / a.length;
// The stretch of n values with the highest average, or null. gaps: how much of it may be missing (0).
function best(list: number[] | undefined, n: number, gaps = 0.1): { at: number; avg: number } | null {
  let top: { at: number; avg: number } | null = null;
  for (let i = 0; list && i + n <= list.length; i++) {
    const part = list.slice(i, i + n),
      live = part.filter((x) => x > 0);
    if (live.length < n * (1 - gaps)) continue;
    const avg = mean(live);
    if (!top || avg > top.avg) top = { at: i, avg };
  }
  return top;
}
const TEST_IDS = new Set([RAMP_TEST, "test-20", HR_TEST, FIRST_HR_TEST, FIRST_RUN_TEST, "run-test-30", "run-test-20"]);
export const readsTest = (id: string) => TEST_IDS.has(id);

/** Reads a test from the ride's or run's trace (daily.ts: watts w, heart rate h and speed v, one value per 30 s). Null when
 *  the recording lacks what the test needs. */
export function testResult(id: string, trace: any): TestResult | null {
  if (!trace || !readsTest(id)) return null;
  const min = 60 / (trace.step || 30),
    { w, h, v } = trace;
  const top = Math.round(best(h, 1, 0)?.avg || 0);
  const ok = (key: TestResult["key"], value: number, lo: number, hi: number, how: string, more = {}) =>
    value >= lo && value <= hi
      ? {
          key,
          value: key === "pace" ? Math.round(value * 1000) / 1000 : Math.round(value),
          how,
          ...(top ? { top } : {}),
          ...more,
        }
      : null;
  // The last 20 minutes of the hardest 30.
  const last20 = (list: number[] | undefined) => {
    const b = best(list, 30 * min);
    return b && mean(list!.slice(b.at + 10 * min, b.at + 30 * min).filter((x) => x > 0));
  };
  if (id === RAMP_TEST) {
    const b = best(w, min, 0);
    return b && ok("ftp", b.avg * 0.75, 50, 600, `75% of your best minute, ${Math.round(b.avg)} W.`);
  }
  if (id === "test-20") {
    const b = best(w, 20 * min);
    return b && ok("ftp", b.avg * 0.95, 50, 600, `95% of your best 20 minutes, ${Math.round(b.avg)} W.`);
  }
  if (id === HR_TEST) {
    const x = last20(h);
    return x ? ok("lthr", x, 100, 230, "Your average over the last 20 minutes of the test.") : null;
  }
  if (id === FIRST_HR_TEST || id === FIRST_RUN_TEST) {
    // A minute, so one odd reading doesn't count.
    const b = best(h, min, 0);
    return (
      b &&
      ok(
        "lthr",
        b.avg * 0.9,
        100,
        230,
        `About 90% of the highest you reached, ${Math.round(b.avg)} bpm. It's a first estimate and gets better with your next test.`,
      )
    );
  }
  const x = id === "run-test-30" ? last20(v) : (best(v, 20 * min)?.avg || 0) * 0.97,
    hr = last20(h);
  return x
    ? ok(
        "pace",
        x,
        1.5,
        7,
        id === "run-test-30"
          ? "Your average over the last 20 minutes of the test."
          : "3% slower than your best 20 minutes.",
        hr && hr >= 100 && hr <= 230 ? { lthr: Math.round(hr) } : {},
      )
    : null;
}

/** The latest finished test (up to a week back) whose result still waits for the rider's answer. */
export function openTest(plan: Plan | null, today: Day): Session | null {
  if (!plan) return null;
  return (
    allSessions(plan)
      .filter(
        (s) =>
          s.status === "done" &&
          s.date <= today &&
          s.date >= addDays(today, -6) &&
          readsTest(s.workoutId) &&
          s.actual?.v &&
          !s.tested,
      )
      .sort((a, b) => b.date.localeCompare(a.date))[0] || null
  );
}
