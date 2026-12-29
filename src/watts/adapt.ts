// Adapting the plan to the rider: readiness from recovery data, completed and missed rides, and how hard rides felt.
// Pure functions (no I/O). Each one mutates the plan and returns a list of human-readable changes.

import { addDays } from "../util.js";
import { hrvOf, hrvVerdict } from "./hrv.js";
import { allSessions, minutesOn } from "./planweeks.js";
import { pickWorkout } from "./plan.js";
import { activityIs, sportOf } from "./sport.js";
import { libraryFor, workoutById } from "./workouts.js";
import { LIMITS } from "./methods.js";
import { zonesOf } from "./zones.js";
import type { Day, Plan, Session } from "../types.js";

const num = (v: number) => (typeof v === "number" && isFinite(v) ? v : null);
const avg = (xs: any) => (xs.length ? xs.reduce((a: any, b: any) => a + b, 0) / xs.length : null);
export const isHard = (s: Session) => {
  const w = workoutById(s.workoutId);
  return !!w && !["endurance", "recovery", "easy", "long", "walkrun", "openers"].includes(w.cat);
};
const hm = (secs: number) => `${Math.floor(secs / 3600)} h ${String(Math.round((secs % 3600) / 60)).padStart(2, "0")}`;

// A sleep score under this counts as a weak signal (Garmin itself calls 60-79 "fair" and under 60 "poor").
export const SLEEP_LOW = 70;

export const FEELINGS: Record<string, string> = {
  5: "Great",
  4: "Good",
  3: "OK",
  2: "Tired",
  1: "Wrecked",
};

// Readiness 0-100 from:
// - wellness: Intervals.icu daily records, oldest first, today last (hrv, restingHR, sleepSecs, sleepScore, ctl, atl, soreness, fatigue)
// - garmin: { bodyBattery, sleepScore } for today, if available
// - checkin: { feel: 1-5, slept: 1-3, sick: bool } from the rider, if given
// - older: HRV of the nights before those days, for its usual range (hrv.ts)
// noBody: no sleep, HRV or resting HR in all those days (a rider without a watch). Then the check-in is all there is to say
// how they are, so it counts for more, and so does how they say they slept.
// Starts at 75 and moves with each signal; every signal that counts adds a reason.
export function readiness(wellness: any, garmin: any = null, checkin: any = null, { strength = null, run = null, older = [] }: any = {}) {
  const days = Array.isArray(wellness) ? wellness : [];
  const today = days[days.length - 1] || {};
  const prior = days.slice(-29, -1);
  const noBody = !garmin && !days.some((d) => ["hrv", "restingHR", "sleepSecs", "sleepScore"].some((k) => num(d?.[k])! > 0));
  let score = 75;
  const reasons: any = [];
  const add = (delta: number, text: string) => {
    score += delta;
    reasons.push({ delta, text });
  };

  // Last night and the 7-day average against the rider's usual range, whichever is worse, as in garminReadiness().
  const hrv = num(today.hrv);
  const h = hrv! > 0 ? hrvOf([...prior, today].filter((d) => num(d.hrv)! > 0).map((d) => [d.id, d.hrv]), older) : null;
  if (h && hrvVerdict(h)?.tone === "bad") add(h.last < h.far! ? -20 : -12, `HRV ${h.last} ms, ${hrvVerdict(h)!.text}`);
  const rhr = num(today.restingHR);
  const rhrBase = avg(prior.map((d) => num(d.restingHR)).filter((v) => v != null));
  if (rhr != null && rhrBase) {
    const diff = rhr - rhrBase;
    if (diff >= 7) add(-20, `resting HR ${rhr}, ${Math.round(diff)} above your norm`);
    else if (diff >= 4) add(-10, `resting HR ${rhr}, ${Math.round(diff)} above your norm`);
  }
  const sleep = num(today.sleepSecs);
  if (sleep != null && sleep > 0) {
    if (sleep < 5.5 * 3600) add(-15, `only ${hm(sleep)} of sleep`);
    else if (sleep < 6.5 * 3600) add(-7, `${hm(sleep)} of sleep`);
  }
  const sleepScore = num(garmin?.sleepScore) ?? num(today.sleepScore);
  if (sleepScore != null && sleepScore < SLEEP_LOW) add(sleepScore < 60 ? -8 : -4, `sleep score ${sleepScore}`);
  const bb = num(garmin?.bodyBattery);
  if (bb != null) {
    if (bb < 40) add(-15, `Body Battery peaked at ${bb}`);
    else if (bb < 60) add(-6, `Body Battery peaked at ${bb}`);
    else if (bb >= 85) add(4, `Body Battery ${bb}`);
  }
  // Intervals.icu subjective scales: 1 = best, 4 = worst.
  if (num(today.soreness)! >= 3) add(-8, "sore legs");
  if (num(today.fatigue)! >= 3) add(-8, "feeling fatigued");

  const ctl = num(today.ctl), atl = num(today.atl);
  const form = ctl != null && atl != null ? ctl - atl : null;
  if (form != null) {
    if (form < -30) add(-20, `form ${Math.round(form)}: very loaded`);
    else if (form < -20) add(-8, `form ${Math.round(form)}`);
    else if (form > 5) add(3, `form +${Math.round(form)}: fresh`);
  }

  // Strength session (from the activities): yesterday's still in the legs.
  if (strength === "yesterday") add(-8, "strength session yesterday");
  else if (strength === "today") add(-5, "strength session today");
  // A run yesterday (from the activities): { time, load }.
  if (run && (num(run.load)! >= 40 || num(run.time)! >= 60 * 60)) add(num(run.load)! >= 80 ? -10 : -5, `run yesterday (${Math.round(run.time / 60)} min${run.load ? `, load ${run.load}` : ""})`);

  if (checkin) {
    const f = Number(checkin.feel);
    const d = { 5: 10, 4: 3, 3: 0, 2: -15, 1: noBody ? -40 : -30 }[f];
    if (d) add(d, `you feel ${FEELINGS[f].toLowerCase()}`);
    if (noBody && checkin.slept === 1) add(-12, "you slept badly");
    if (noBody && checkin.slept === 3) add(3, "you slept well");
    if (checkin.sick) add(-60, "you're sick or injured");
  }

  score = Math.max(0, Math.min(100, Math.round(score)));
  const band = checkin?.sick ? "rest" : score >= 65 ? "go" : score >= 45 ? "ease" : "rest";
  return { score, band, reasons, form, noBody, hasData: reasons.length > 0 || hrv != null || sleep != null || (noBody && !!checkin?.feel) };
}

// Resting heart rate or HRV off the rider's norm three days in a row (today included): often the first sign of an
// illness or too much load. days: as for readiness. The norm is the average of the days before those three.
const STRAIN_DAYS = 3;
export function strainOf(days: any[]): { rhr?: number; hrv?: number } | undefined {
  const last = days.slice(-STRAIN_DAYS), prior = days.slice(0, -STRAIN_DAYS);
  if (last.length < STRAIN_DAYS || addDays(last[0].id, STRAIN_DAYS - 1) !== last[STRAIN_DAYS - 1].id) return undefined;
  const off = (field: string) => {
    const base = prior.map((d) => num(d[field])).filter((v) => v), now = last.map((d) => num(d[field])).filter((v) => v);
    return base.length >= 10 && now.length === STRAIN_DAYS ? { base: avg(base)!, now: now as number[] } : null;
  };
  const r = off("restingHR"), h = off("hrv");
  const rhr = r && r.now.every((v) => v >= r.base + 4) ? Math.round(avg(r.now)! - r.base) : 0;
  const hrv = h && h.now.every((v) => v <= h.base * 0.88) ? Math.round((1 - avg(h.now)! / h.base) * 100) : 0;
  return rhr || hrv ? { ...(rhr ? { rhr } : {}), ...(hrv ? { hrv } : {}) } : undefined;
}

// Commutes: flagged as such in Intervals.icu, or named like one. They count for load and fatigue, but never stand
// in for a planned workout.
export const isCommute = (a: any) => !!a?.commute || /commut|to work|from work|į darbą|iš darbo/i.test(a?.name || "");

// The ride that best matches a planned workout: not a commute, closest in time and load.
export function matchRide(w: any, rides: any) {
  const fit = (a: any) => Math.abs((num(a.moving_time) || 0) - w.duration) / (w.duration || 1) + (w.tss ? Math.abs((num(a.icu_training_load) || 0) - w.tss) / w.tss : 0);
  return rides.filter((a: any) => !isCommute(a)).reduce((m: any, a: any) => (!m || fit(a) < fit(m) ? a : m), null);
}

// Mark past sessions done or missed from completed rides (or runs, for a planned run). Each session is matched to
// one activity of its sport (matchRide); it's done if that activity's load is at least half the planned load (or
// it's 30 min long when there's no load). The day's other rides (commutes, extra spins) are noted beside it in
// s.actual.also. Done sessions from the last two days are matched again, so a workout uploaded after a ride that
// stood in for it takes its place. Returns changes.
const MIN_TIME = 0.5;
export function markCompletion(plan: Plan, activities: any, today: Day) {
  const daysOf = (list: any[]): Record<string, any[]> => {
    const out: Record<string, any> = {};
    for (const a of list) (out[String(a.start_date_local || "").slice(0, 10)] ||= []).push(a);
    return out;
  };
  pruneUnmatched(plan, today);
  prunePicked(plan, today);
  const byDay = daysOf((activities || []).filter(activityIs("ride")));
  const runsByDay = daysOf((activities || []).filter(activityIs("run")));
  const changes = [];
  for (const s of allSessions(plan)) {
    const recheck = s.status === "done" && s.date >= addDays(today, -2) && s.actual;
    if (s.date > today || (s.status !== "planned" && s.status !== "missed" && !recheck)) continue;
    const w = workoutById(s.workoutId);
    const off = new Set(plan.unmatched?.[s.date] || []);
    const acts = ((sportOf(w) === "run" ? runsByDay : byDay)[s.date] || []).filter((a: any) => !(a.id && off.has(a.id)));
    // Today: done as soon as the ride is in (the webhook makes that minutes after uploading), never missed yet.
    if (s.date === today && !acts.length && !recheck) continue;
    const pick = plan.picked?.[s.date];
    const pm = pick ? acts.find((a: any) => a.id === pick) : null;
    const m = pm || (w && matchRide(w, acts));
    const load = num(m?.icu_training_load) || 0;
    const time = num(m?.moving_time) || 0;
    // A short ride (a commute, a spin to the shops) never stands in for the workout: it needs half its time too.
    // The rider can still take a ride off the workout (unmatchRide).
    // A test you ride until you can't go on ends early: ten minutes are enough.
    const fits = !!pm || (m && s.start && time >= 600) || (m && time >= w.duration * MIN_TIME && (load >= w.tss * 0.5 || (!load && time >= 1800)));
    if (fits) {
      // The same ride as before, unless it was read before Intervals.icu had worked out its load.
      if (recheck && s.actual!.ids?.[0] === m.id && m.id && (s.actual!.load || !load)) continue;
      const others = acts.filter((a) => a !== m);
      s.status = "done";
      s.actual = {
        load: Math.round(load), time, rpe: num(m.icu_rpe) ?? s.actual?.rpe ?? null, ids: [m.id].filter(Boolean), ...(acts.some((a: any) => a.sent) ? { sent: true, ...(m.sent && m.device ? { device: m.device } : {}) } : {}), // garminplan.ts
        ...(others.length ? { also: { n: others.length, commutes: others.filter(isCommute).length, time: others.reduce((t, a) => t + (num(a.moving_time) || 0), 0), load: Math.round(others.reduce((t, a) => t + (num(a.icu_training_load) || 0), 0)) } } : {}),
      };
    } else if (recheck) {
      // Its ride doesn't count any more (a short ride matched before this rule, or the ride was deleted): today's
      // session is planned again, an earlier one missed.
      const was = s.actual!.ids?.[0];
      delete s.actual;
      delete s.rpe;
      s.status = s.date < today ? "missed" : "planned";
      changes.push({ date: s.date, kind: s.status, text: `${w.name} on ${s.date} isn't done: ${was && off.has(was) ? `you took that ${sportOf(w)} off it` : was ? `that ${sportOf(w)} doesn't count as it any more` : `its ${sportOf(w)} is gone`}.` });
    } else if (s.status === "planned" && s.date < today) {
      s.status = "missed";
      changes.push({ date: s.date, kind: "missed", text: `Missed ${w.name} on ${s.date}.` });
    }
  }
  // Big unplanned rides (a rest day, or far more than planned) make the next planned day easy.
  for (const [d, acts] of Object.entries(byDay)) {
    if (d >= today || d < addDays(today, -2)) continue;
    const load = acts.filter((a) => !isCommute(a)).reduce((t, a) => t + (num(a.icu_training_load) || 0), 0); // commutes aside
    const planned = allSessions(plan).filter((s) => s.date === d && sportOf(workoutById(s.workoutId)) === "ride").reduce((t, s) => t + (workoutById(s.workoutId)?.tss || 0), 0);
    if (load >= 60 && load > planned * 1.4 + 20) {
      const next = allSessions(plan).find((s) => s.date > d && s.date >= today && s.status === "planned");
      if (next && next.date <= addDays(d, 2) && isHard(next) && !next.adapted) {
        const easy = ease(next, "rest");
        if (easy) changes.push({ date: next.date, kind: "eased", text: `Made ${next.date} easy after a big unplanned ride (load ${Math.round(load)}): ${easy}.` });
      }
    }
  }
  return changes;
}

// The rider says the ride matched to a day's workout wasn't it (a commute picked up before the evening workout):
// the workout is planned again (missed on an earlier day), the ride gets a card of its own and is never matched
// again. rematchRide undoes it; the next ride check matches as usual.
export function unmatchRide(plan: Plan, date: Day, today: Day) {
  const s = allSessions(plan).find((x) => x.date === date && x.status === "done" && x.actual?.ids?.length);
  if (!s) return { error: "No ride counts as a workout on that day." };
  const ids = s.actual!.ids!;
  if (plan.picked?.[date] && ids.includes(plan.picked[date])) delete plan.picked[date];
  if (plan.picked && !Object.keys(plan.picked).length) delete plan.picked;
  const list = new Set([...(plan.unmatched?.[date] || []), ...ids]);
  (plan.unmatched ||= {})[date] = [...list];
  delete s.actual;
  delete s.rpe;
  s.status = date < today ? "missed" : "planned";
  delete plan.ridesCheckedAt; // look again at once: another ride that day may be the workout
  const w = workoutById(s.workoutId);
  return { text: `That ${sportOf(w)} no longer counts as ${w?.name || "the workout"}.` };
}
// "Add to plan" / "Swap": any extra ride of the day (a commute, one taken off before) counts as the day's ride
// workout, whatever its length; the next ride check (at once) marks it done. If another ride already did the
// workout, that one becomes an extra ride (it can be swapped back the same way).
export function rematchRide(plan: Plan, date: Day, id: string, today: Day) {
  const list0 = allSessions(plan).filter((x) => x.date === date && x.status !== "skipped" && sportOf(workoutById(x.workoutId)) !== "run");
  const s = list0.find((x) => x.status === "done") || list0[0];
  if (!id || !s) return { error: "There's no ride planned on that day." };
  if (date < addDays(today, -7)) return { error: "That day is too long ago to change." };
  if (s.status === "done" && s.actual?.ids?.[0] === id) return { text: "That ride already counts as the workout." };
  const swapped = s.status === "done";
  if (swapped) {
    // Planned (missed) again until the ride check matches the picked ride, so this works past the 2-day recheck too.
    delete s.actual;
    delete s.rpe;
    s.status = date < today ? "missed" : "planned";
  }
  const list = (plan.unmatched?.[date] || []).filter((x) => x !== id);
  if (plan.unmatched) {
    if (list.length) plan.unmatched[date] = list;
    else delete plan.unmatched[date];
    if (!Object.keys(plan.unmatched).length) delete plan.unmatched;
  }
  (plan.picked ||= {})[date] = id;
  delete plan.ridesCheckedAt;
  return { text: `That ride now counts as ${workoutById(s.workoutId)?.name || "the workout"}${swapped ? "; the other ride is an extra ride" : ""}.` };
}
// Old entries go after 60 days.
export function pruneUnmatched(plan: Plan, today: Day) {
  if (!plan.unmatched) return;
  for (const d of Object.keys(plan.unmatched)) if (d < addDays(today, -60)) delete plan.unmatched[d];
  if (!Object.keys(plan.unmatched).length) delete plan.unmatched;
}
const prunePicked = (plan: Plan, today: Day) => {
  for (const d of Object.keys(plan.picked || {})) if (d < addDays(today, -60)) delete plan.picked![d];
  if (plan.picked && !Object.keys(plan.picked).length) delete plan.picked;
  for (const d of Object.keys(plan.strengthOff || {})) if (d < addDays(today, -60)) delete plan.strengthOff![d];
  if (plan.strengthOff && !Object.keys(plan.strengthOff).length) delete plan.strengthOff;
  // Strength and mobility sessions put on past days (gym.ts).
  for (const d of Object.keys(plan.gym || {})) if (d < addDays(today, -60)) delete plan.gym![d];
  if (plan.gym && !Object.keys(plan.gym).length) delete plan.gym;
};

// Strength sessions (see isLift) aren't planned here either, but each finished one is kept for display, and so is
// any other session that isn't a ride, run or walk (physio, yoga, swims: "other"). plan.extras: { date: [{ id, name,
// type, kind: "gym" | "other", time, load, hr, maxHr, traced }] }, the last 7 days refreshed from the activities.
// One of a day's sessions is the main one, the strength session the plan counts (plan.lifts[date], same fields):
// the rider's pick (plan.liftMain[date] = activity id) or else the day's first gym session. A day with only other
// sessions has no main one unless the rider picks it. Runs that weren't a planned session are kept here too
// (kind "run", with distance), so they get a card like strength sessions; they're never the main session. So are
// rides that aren't a planned session's ride (kind "ride": commutes, extra spins, a ride on a rest day), with
// distance and whether it's a commute; markCompletion runs first, so a ride matched later drops its card.
// What counts as a strength session: any gym-type activity (WeightTraining, Workout, Crossfit, HIIT, indoor
// cardio machines, Pilates...) on any day, or anything named like one ("Strength", "Gym", "Weights"...).
// Rides, runs, swims, walks and hikes never count. (Garmin's strength app often uploads as plain Workout.)
const GYM_TYPES = new Set(["WeightTraining", "Workout", "Crossfit", "HighIntensityIntervalTraining", "Elliptical", "StairStepper", "Pilates", "Training", "Strength", "Cardio"]);
const LIFT_NAME = /strength|gym|weight|lift|cardio|jėg|sporto sal/i;
export function isLift(plan: Plan, a: any) {
  if (!a || /Ride|Run|Swim|Walk|Hike/.test(a.type || "")) return false;
  return GYM_TYPES.has(a.type) || LIFT_NAME.test(a.name || "");
}
// Any other session worth showing: not a ride, run or walk (walks are often logged all day long) and not gym work.
export const isOtherSession = (plan: Plan, a: any) => !!a && !/Ride|Run|Walk/.test(a.type || "") && !isLift(plan, a);

// A day's sessions: kept ones, or (older plans) the main one alone.
export const sessionsOn = (plan: Plan, date: Day) => plan.extras?.[date] || (plan.lifts?.[date] ? [{ kind: "gym", ...plan.lifts[date] }] : []);
// Runs and rides on a session card: never the main (strength) session.
const isCardio = (x: any) => x?.kind === "run" || x?.kind === "ride";
const pickMain = (plan: Plan, list: any, date: Day) => {
  const pick = plan.liftMain?.[date];
  return (pick && list.find((x: any) => x.id === pick && !isCardio(x))) || list.find((x: any) => x.kind === "gym") || null;
};
const mainFields = ({ traced, tries, zones, ...rest }: any) => rest;
// Activities of one day as kept sessions (oldest first).
function daySessions(plan: Plan, activities: any, date: Day) {
  const planned = plannedRunIds(plan), matched = plannedRideIds(plan);
  const ranFree = (a: any) => isRun(a) && !(a.id && planned.has(a.id));
  const rodeFree = (a: any) => isRide(a) && !(a.id && matched.has(a.id));
  return (activities || [])
    .filter((a: any) => String(a.start_date_local || "").startsWith(date) && (isLift(plan, a) || isOtherSession(plan, a) || ranFree(a) || rodeFree(a)))
    .sort((a: any, b: any) => String(a.start_date_local).localeCompare(String(b.start_date_local)))
    .map((a: any) => ({
      id: a.id || null, name: a.name || null, type: a.type || null, kind: isRun(a) ? "run" : isRide(a) ? "ride" : isLift(plan, a) ? "gym" : "other", start: a.start_date_local || null,
      ...(isRun(a) ? { dist: num(a.distance) ? Math.round(a.distance) : null, indoor: a.type === "VirtualRun" || !!a.trainer } : {}),
      ...(isRide(a) ? { dist: num(a.distance) ? Math.round(a.distance) : null, indoor: a.type === "VirtualRide" || !!a.trainer, ...(isCommute(a) ? { commute: true } : {}) } : {}),
      time: num(a.moving_time) || num(a.elapsed_time) || 0, load: Math.round(num(a.icu_training_load) || 0),
      hr: num(a.average_heartrate) ? Math.round(a.average_heartrate) : null, maxHr: num(a.max_heartrate) ? Math.round(a.max_heartrate) : null,
      ...(zonesOf(a) ? { zones: zonesOf(a) } : {}),
      ...(a.sent ? { sent: true, ...(a.device ? { device: a.device } : {}) } : {}), // garminplan.ts
    }));
}
// Whether the day had a main (strength) session, straight from the activities (readiness reads this before
// applyLifts runs).
export const liftedOn = (plan: Plan, activities: any, date: Day) => !!pickMain(plan, daySessions(plan, activities, date), date);

export function applyLifts(plan: Plan, activities: any, today: Day) {
  const days = new Set<string>((activities || []).map((a: any) => String(a.start_date_local || "").slice(0, 10)).filter((d: Day) => d && d <= today && d >= addDays(today, -7)));
  const extras: Record<string, any[]> = {}, lifts: Record<string, any> = {};
  for (const d of days) {
    const old = sessionsOn(plan, d);
    const list = daySessions(plan, activities, d).map((x: any) => {
      const was = old.find((o) => o.id && o.id === x.id);
      return was?.traced ? { ...x, traced: was.traced } : x;
    });
    if (!list.length) continue;
    extras[d] = list;
    const main = pickMain(plan, list, d);
    if (main) lifts[d] = mainFields(main);
  }
  const keep = (obj: any) => Object.entries(obj || {}).filter(([d]) => d >= addDays(today, -60) && !(d >= addDays(today, -7)));
  const sorted = (entries: any) => Object.fromEntries(entries.sort(([a]: string[], [b]: string[]) => a.localeCompare(b)));
  plan.lifts = sorted([...keep(plan.lifts), ...Object.entries(lifts)]);
  plan.extras = sorted([...keep(plan.extras), ...Object.entries(extras)]);
  const picks = keep(plan.liftMain).concat(Object.entries(plan.liftMain || {}).filter(([d]) => d >= addDays(today, -7)));
  if (picks.length) plan.liftMain = sorted(picks);
  else delete plan.liftMain;
}

// The rider picks which of a day's sessions is the main one (id), or none of the other kind ("" = back to the
// first gym session).
export function chooseMain(plan: Plan, date: Day, id: string) {
  const list = sessionsOn(plan, date);
  if (id && !list.some((x) => x.id === id && !isCardio(x))) return { error: "That session isn't on this day." };
  if (id) (plan.liftMain ||= {})[date] = id;
  else if (plan.liftMain) delete plan.liftMain[date];
  const main = pickMain(plan, list, date);
  plan.lifts ||= {};
  if (main) plan.lifts[date] = mainFields(main);
  else delete plan.lifts[date];
  const label = (x: any) => x.name || (x.kind === "gym" ? "Strength training" : "That session");
  return { text: main ? `${label(main)} is now the main session for ${date}.` : `No strength session counts for ${date} now.` };
}

// Runs (Run, TrailRun, VirtualRun) that weren't planned still tire the legs. Each one in the last 14 days is kept
// on the plan for display (plan.runs: { date: { time, load } }), and a hard or long run yesterday or the day before
// eases the next key ride if it falls on the day after the run. A run that was a planned session (a run put on the
// plan, see markCompletion) is that session, so it isn't counted again here. Returns changes.
export const isRun = (a: any) => /Run/.test(a?.type || "");
// Activity ids of runs that were planned sessions (shown on their session's card, not as a run of their own).
const plannedRunIds = (plan: Plan) => new Set(allSessions(plan).filter((s) => s.status === "done" && sportOf(workoutById(s.workoutId)) === "run").flatMap((s) => s.actual?.ids || []));
// Activity ids of rides matched to a planned session (shown on its card); the day's other rides get their own.
const plannedRideIds = (plan: Plan) => new Set(allSessions(plan).filter((s) => s.status === "done" && sportOf(workoutById(s.workoutId)) !== "run").flatMap((s) => s.actual?.ids || []));
const isRide = activityIs("ride");
export function applyRuns(plan: Plan, activities: any, today: Day) {
  const byDay: Record<string, { time: number; load: number; sent?: true }> = {};
  const planned = plannedRunIds(plan);
  for (const a of (activities || []).filter((x: any) => isRun(x) && !(x.id && planned.has(x.id)))) {
    const d = String(a.start_date_local || "").slice(0, 10);
    if (!d || d > today) continue;
    const r = (byDay[d] = byDay[d] || { time: 0, load: 0 });
    r.time += num(a.moving_time) || 0;
    r.load += Math.round(num(a.icu_training_load) || 0);
    if (a.sent) r.sent = true; // garminplan.ts
  }
  const keep = Object.entries(plan.runs || {}).filter(([d]) => d >= addDays(today, -60) && !(d >= addDays(today, -7)));
  plan.runs = Object.fromEntries([...keep, ...Object.entries(byDay)].sort(([a], [b]) => a.localeCompare(b)));
  const changes = [];
  for (const [d, r] of Object.entries(byDay)) {
    if (d >= today || d < addDays(today, -2)) continue;
    const big = r.load >= 50 || r.time >= 75 * 60;
    if (!big) continue;
    const next = allSessions(plan).find((s) => s.date === addDays(d, 1) && s.date >= today && s.status === "planned");
    if (!next || !isHard(next) || next.adapted) continue;
    const easy = ease(next, r.load >= 90 ? "rest" : "ease");
    if (!easy) continue;
    next.adapted = "run"; // not undone by a good readiness score: the run is still in the legs
    changes.push({ date: next.date, kind: "eased", text: `Eased ${next.date} after your run (${Math.round(r.time / 60)} min, load ${r.load}): ${easy}.` });
  }
  return changes;
}

// Swap a session for an easier one. band "ease": same type, about 3 levels easier; "rest": easy endurance or recovery.
// Returns a short description, or null if nothing changed.
export function ease(s: Session, band: string) {
  const w = workoutById(s.workoutId);
  const mins = Math.round(w.duration / 60);
  let alt = null;
  const sport = sportOf(w);
  if (band === "ease" && isHard(s)) alt = pickWorkout(w.cat, mins, Math.max(1, w.level - 4), [w.id], [], [], sport);
  if (!alt || alt.level >= w.level) {
    alt = band === "rest" ? pickWorkout("recovery", Math.min(mins, 45), 10, [], [], [], sport) : pickWorkout(sport === "run" ? "easy" : "endurance", Math.min(mins, 75), 1, [], [], [], sport);
  }
  if (!alt || alt.id === w.id) return null;
  s.original = s.original || s.workoutId;
  s.workoutId = alt.id;
  s.adapted = band;
  return `${w.name} → ${alt.name}`;
}

// Eased rides a Great check-in puts back. Not "run" (the run is still in the legs), "moved" or "manual" (your own pick).
const GREAT_UNDO = ["ease", "rest", "rpe-easier", "ai"];

// A Great check-in (ready.great): today's eased ride goes back to what was planned, and a ride turned into a day off
// comes back, unless readiness still says rest. The ride is marked adapted "great" so the rules and the AI don't ease
// it again while the check-in stays Great (a later Tired check-in can). `problems(plan)` (the AI review's rule check)
// undoes a put-back that would break a rule, e.g. a hard ride next to one the AI moved in.
export function greatRestore(plan: Plan, today: Day, ready: any, problems: ((p: Plan) => Set<unknown>) | null = null) {
  const changes: any = [];
  if (!ready?.great || ready.band === "rest") return changes;
  const before = problems ? problems(plan) : null;
  const snap = JSON.stringify(plan.weeks);
  const broke = () => !!before && [...problems!(plan)].some((p) => !before.has(p));
  const off = allSessions(plan).find((x) => x.date === today && x.status === "skipped" && x.adapted === "rest-day");
  if (off) {
    off.status = "planned";
    off.adapted = "great";
    delete off.synced;
    const moved = allSessions(plan).find((x) => x.date > today && x.adapted === "moved" && x.workoutId === off.workoutId && x.status === "planned" && x.original);
    if (moved) {
      moved.workoutId = moved.original!;
      moved.role = isHard(moved) ? "quality" : "endurance";
      delete moved.original;
      delete moved.adapted;
      delete moved.synced;
    }
    if (broke()) {
      plan.weeks = JSON.parse(snap);
      return changes;
    }
    changes.push({ date: today, kind: "restored", text: `${workoutById(off.workoutId).name} is back on today: you feel great.` });
    return changes;
  }
  const s = allSessions(plan).find((x) => x.date === today && x.status === "planned");
  if (!s || !s.original || s.original === s.workoutId || !GREAT_UNDO.includes(String(s.adapted))) return changes;
  const was = workoutById(s.workoutId);
  if (!workoutById(s.original)) return changes;
  s.workoutId = s.original;
  s.role = isHard(s) ? "quality" : s.role === "quality" ? "endurance" : s.role;
  s.adapted = "great";
  delete s.original;
  delete s.synced;
  if (broke()) {
    plan.weeks = JSON.parse(snap);
    return changes;
  }
  changes.push({ date: today, kind: "restored", text: `Back to ${workoutById(s.workoutId).name} today (was eased to ${was.name}): you feel great.` });
  return changes;
}

// Feeling great with nothing eased: a longer take on today's ride to offer (same kind of workout, about 15 min more,
// no more than 2 levels harder), when it fits the day's time. Null when there's none.
export function longerOption(plan: Plan, s: Session | null | undefined) {
  if (!s || s.status !== "planned") return null;
  const w = workoutById(s.workoutId);
  if (!w || w.custom || w.cat === "test") return null;
  const mins = minutesOn(plan, s.date);
  const cap = (isStrengthDay(plan, s.date) ? Math.min(mins || LIMITS.strengthRideMax, LIMITS.strengthRideMax) : mins || Infinity) * 60;
  const family = (id: string) => id.replace(/-[^-]*$/, "");
  const lib = libraryFor(sportOf(w), !!plan.goal?.hr).filter(
    (x: any) => x.cat === w.cat && x.id !== w.id && x.duration >= w.duration + 8 * 60 && x.duration <= w.duration + 25 * 60 && x.duration <= cap && x.level >= w.level && x.level <= w.level + 2
  );
  if (!lib.length) return null;
  const score = (x: any) => Math.abs(x.duration - w.duration - 15 * 60) / 60 + (family(x.id) === family(w.id) ? 0 : 6) + (x.level - w.level) * 2;
  return lib.reduce((a: any, b: any) => (score(b) < score(a) ? b : a));
}

// An easier ride the rider picked on an earlier day while tired stays (nothing undoes their own pick), but when they
// wake up fresher Today offers the planned one back. Returns { workout, why } or null. Only when it's the harder of
// the two, and never a hard ride next to another hard day or a strength day.
export function freshOffer(plan: Plan, s: Session | null | undefined, today: Day): { workout: any; why: string } | null {
  const r = plan.readiness?.date === today ? plan.readiness : null, was = s?.picked;
  if (!s || !r || !was || s.date !== today || s.status !== "planned" || s.adapted !== "manual" || !s.original || was.on >= today) return null;
  const tiredThen = (was.band && was.band !== "go") || (was.feel && was.feel <= 2);
  const feel = Number(r.checkin?.feel) || 0;
  if (!tiredThen || r.checkin?.sick || r.band === "rest" || (feel && feel <= 2)) return null;
  const fresher = r.band === "go" && was.score != null && r.score > was.score;
  if (feel < 4 && !fresher) return null;
  const now = workoutById(s.workoutId), workout = workoutById(s.original);
  if (!now || !workout || workout.tss <= now.tss) return null;
  const hardOn = (d: Day) => allSessions(plan).some((x) => x.date === d && (x.status === "planned" || x.status === "done") && isHard(x));
  if (isHard({ ...s, workoutId: s.original }) && (hardOn(addDays(today, -1)) || hardOn(addDays(today, 1)) || strengthNear(plan, today))) return null;
  const why = feel >= 4 ? `You feel ${FEELINGS[feel].toLowerCase()} today.` : `You're fresher than ${was.on === addDays(today, -1) ? "yesterday" : "when you picked this"}.`;
  return { workout, why };
}

// Adjust today's session to readiness. A key session skipped for low readiness moves to a later
// easy day this week if one has room and isn't next to another hard day.
export function adaptToday(plan: Plan, today: Day, ready: any) {
  const changes: any = [];
  // Feeling better after all (e.g. a good check-in): bring back a ride that became a day off.
  const off = allSessions(plan).find((x) => x.date === today && x.status === "skipped" && x.adapted === "rest-day");
  if (off && ready.band === "go") {
    off.status = "planned";
    delete off.adapted;
    // Its key session was moved later: put that day back as it was.
    const moved = allSessions(plan).find((x) => x.date > today && x.adapted === "moved" && x.workoutId === off.workoutId && x.status === "planned" && x.original);
    if (moved) {
      moved.workoutId = moved.original!;
      moved.role = isHard(moved) ? "quality" : "endurance";
      delete moved.original;
      delete moved.adapted;
      delete moved.synced;
    }
    changes.push({ date: today, kind: "restored", text: `${workoutById(off.workoutId).name} is back on today: readiness is good again.` });
    return changes;
  }
  const s = allSessions(plan).find((x) => x.date === today && x.status === "planned");
  if (!s) return changes;
  // Feeling better after all (e.g. a good check-in): put back what was planned.
  if (ready.band === "go" && (s.adapted === "ease" || s.adapted === "rest") && s.original) {
    const was = workoutById(s.workoutId);
    s.workoutId = s.original;
    delete s.adapted;
    delete s.original;
    changes.push({ date: today, kind: "restored", text: `Back to ${workoutById(s.workoutId).name} today (was eased to ${was.name}): readiness is good again.` });
    return changes;
  }
  const why = ready.reasons.filter((r: any) => r.delta < 0).map((r: any) => r.text).slice(0, 3).join(", ");
  // Already eased today and still not ready: keep the ride as it is, but let the note give today's latest reasons
  // (an early-morning reading can change once the watch has synced; Refresh and check-ins run this again).
  if (s.adapted === "ease" && s.original && ready.band !== "go") {
    const entry = (plan.log || []).find((l) => l.date === today && l.kind === "eased");
    if (entry && why) entry.text = `Eased today's ${sportOf(workoutById(s.workoutId))} (${workoutById(s.original).name} → ${workoutById(s.workoutId).name}) because of ${why}.`;
    return changes;
  }
  // Put back after a Great check-in: stays while the check-in is Great.
  if (s.adapted === "great" && ready.great) return changes;
  if ((s.adapted && s.adapted !== "great") || ready.band === "go") return changes;
  const before = workoutById(s.workoutId);
  if (ready.band === "rest") {
    restToday(plan, s, today, changes, `because of ${why || "low readiness"}`);
    return changes;
  }
  const swap = ease(s, ready.band);
  if (swap) changes.unshift({ date: today, kind: "eased", text: `${ready.band === "rest" ? "Swapped" : "Eased"} today's ${sportOf(before)} (${swap}) because of ${why || "low readiness"}.` });
  return changes;
}

// Readiness says rest (or the rider is sick or injured): today becomes a day off. A key session moves to a later
// easy day this week when one fits; the ride comes off the calendar.
export function restToday(plan: Plan, s: Session, today: Day, changes: any, why: string) {
  const w = workoutById(s.workoutId);
  if (isHard(s)) moveLater(plan, s, today, changes, w);
  s.status = "skipped";
  s.adapted = "rest-day";
  if (s.eventId != null) (plan.pendingDeletes = plan.pendingDeletes || []).push(s.eventId);
  delete s.eventId;
  delete s.synced;
  changes.unshift({ date: today, kind: "rest", text: `Today is a rest day instead of ${w.name}, ${why}.` });
}

/** A workout that isn't owed any more: a rest day the coach gave, or mobility the rider did in its place. One they simply skipped counts as missed. */
export const notDue = (s: Session) => s.status === "skipped" && (s.adapted === "rest-day" || !!s.instead);

export function moveLater(plan: Plan, s: Session, today: Day, changes: any, w: any) {
  const week = plan.weeks.find((wk) => wk.sessions.includes(s)) || plan.weeks.find((wk) => s.date >= wk.start && s.date <= addDays(wk.start, 6));
  if (!week) return;
  const sessions = allSessions(plan);
  const hardOn = (d: string) => sessions.some((x) => x.date === d && x !== s && x.status !== "missed" && isHard(x));
  const target = week.sessions.find(
    (x) =>
      x.date > today &&
      x.status === "planned" &&
      !isHard(x) &&
      x.role !== "long" &&
      sportOf(workoutById(x.workoutId)) === sportOf(w) && // a ride never replaces a run you put on the plan, or back
      minutesOn(plan, x.date) * 60 >= w.duration &&
      !hardOn(addDays(x.date, -1)) &&
      !hardOn(addDays(x.date, 1)) &&
      !strengthNear(plan, x.date)
  );
  if (!target) return;
  const was = workoutById(target.workoutId);
  target.original = target.original || target.workoutId;
  target.workoutId = w.id;
  target.role = "quality";
  target.adapted = "moved";
  changes.push({ date: target.date, kind: "moved", text: `Moved ${w.name} to ${target.date} (was ${was.name}).` });
}

// After a ride, its RPE (1-10) nudges the next key sessions: much harder than expected → easier, easy → harder.
export function applyRpe(plan: Plan, date: Day, rpe: number, today: Day) {
  const s = allSessions(plan).find((x) => x.date === date);
  if (!s) return [];
  s.rpe = rpe;
  const w = workoutById(s.workoutId);
  const expected = isHard(s) ? (w.cat === "tempo" || w.cat === "sweetspot" || w.cat === "steady" ? 7 : 8) : 4;
  const delta = rpe >= expected + 2 ? -2 : rpe <= expected - 3 && isHard(s) ? 1 : 0;
  if (!delta) return [];
  const changes = [];
  const next = allSessions(plan).filter((x) => x.date > date && x.date >= today && x.status === "planned" && isHard(x) && !x.adapted).slice(0, 2);
  for (const n of next) {
    const cur = workoutById(n.workoutId);
    const alt = pickWorkout(cur.cat, Math.round(cur.duration / 60) + (delta > 0 ? 10 : 0), Math.max(1, Math.min(10, cur.level + delta * 2)), [cur.id], [], [], sportOf(cur), !!plan.goal?.hr);
    if (!alt || Math.sign(alt.level - cur.level) !== Math.sign(delta)) continue;
    n.original = n.original || n.workoutId;
    n.workoutId = alt.id;
    n.adapted = delta < 0 ? "rpe-easier" : "rpe-harder";
    changes.push({ date: n.date, kind: "rpe", text: `${w.name} felt ${delta < 0 ? "harder" : "easier"} than expected (RPE ${rpe}), so ${n.date} is now ${alt.name} (was ${cur.name}).` });
  }
  return changes;
}

// Keep the last 30 changes on the plan for the Today page.
export function logChanges(plan: Plan, changes: any, at: string) {
  if (!changes.length) return;
  plan.log = [...changes.map((c: any) => ({ ...c, at })), ...(plan.log || [])].slice(0, 30);
}

// Strength days: ISO weekdays in plan.strength (every week), plus one-off dates in plan.strengthDates
// ({ "YYYY-MM-DD": { ride } }, made from a single day; ride is what was planned there, to bring back).
// plan.strengthOff ({ "YYYY-MM-DD": true }) skips one weekly strength day: that date is a normal day.
const isoDow = (day: Day) => ((new Date(day + "T12:00:00Z").getUTCDay() + 6) % 7) + 1;
// One that Watts Next plans (plan.gymAuto) is off on a day to rest, and from two days before the event.
const isAutoOff = (plan: Plan, day: Day) => !!plan.gymAuto?.days?.includes(isoDow(day)) && (plan.gymRest === day || (plan.goal.type === "event" && day >= addDays(plan.goal.date!, -2)));
export const isWeeklyStrength = (plan: Plan, day: Day) => (plan.strength || []).includes(isoDow(day)) && !plan.strengthOff?.[day] && !isAutoOff(plan, day);
// A weekly strength weekday the rider skipped this once.
export const isStrengthSkipped = (plan: Plan, day: Day) => !!plan.strengthOff?.[day] && (plan.strength || []).includes(isoDow(day));
export const isStrengthDay = (plan: Plan, day: Day) => isWeeklyStrength(plan, day) || !!plan.strengthDates?.[day];
// A strength day, or the day after one.
export const strengthNear = (plan: Plan, day: Day) => isStrengthDay(plan, day) || isStrengthDay(plan, addDays(day, -1));
