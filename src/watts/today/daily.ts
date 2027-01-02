// The daily adaptation run: read recovery data and recent rides, adjust the plan, and roll the sync window on.
// Runs when last night's data comes in (the webhook, or the hourly check), when the Today page opens on a new day, after
// a check-in, and on the scheduled morning check.

import { loadSleepTarget } from "../readiness/sleep-debt.js";
import { intervals } from "../../intervals/api.js";
import { rideHighlights } from "../workouts/debriefcard.js";
import { usesGarmin } from "../account/account.js";
import { calendarFailed, report } from "../messages/alerts.js";
import { fillApple, loadApple } from "../readiness/apple.js";
import {
  fillActivities,
  fillWellness,
  garminActivities,
  garminDays,
  garminOnly,
  isStub,
  wellnessBlanked,
} from "../garmin/garminfill.js";
import { dropOldSent } from "../garmin/garminplan.js";
import { garminSnapshot, putSnapshot } from "../garmin/garminready.js";
import { HRV_DAYS, olderHrv } from "../readiness/hrv.js";
import { icuSnapshot, putIcuSnap } from "../readiness/icuready.js";
import { addDays, plainDates } from "../../util.js";
import { activityIs, sportOf } from "../workouts/sport.js";
import { dropNight, nightChoice, nightIgnored } from "../readiness/night.js";
import {
  adaptToday,
  applyLifts,
  applyRpe,
  applyRuns,
  greatRestore,
  isCommute,
  logChanges,
  markCompletion,
  readiness,
  sessionsOn,
  strainOf,
} from "../plan/adapt.js";
import { AIFailed, hasCoachAI } from "../coach/ai.js";
import { notePhase, type Phase } from "../coach/aicontext.js";
import { beforeNote, dailyNote, noteMisreads, plainNote } from "../coach/coachnote.js";
import { withTimeout } from "../timeout.js";
import { aiAdapt, windowProblems } from "../coach/aidaily.js";
import { loadPlan, savePlan, syncPlan } from "../plan/sync.js";
import { gymOn } from "../strength/gym.js";
import { sendSets } from "../strength/gymlog.js";
import { fillGym } from "../strength/gymplan.js";
import { rideByOn } from "../place.js";
import { allSessions } from "../plan/planweeks.js";
import { perSecond, scoreRide } from "../workouts/score.js";
import { debriefLine, debriefOf } from "../workouts/debrief.js";
import { FIRST_HR_TEST, FIRST_RUN_TEST, RAMP_FTP, RAMP_TEST, workoutById } from "../workouts/workouts.js";
import { applyZones, backfillZones, zonesOf } from "../workouts/zones.js";
import type { Day, Env, Plan, Session } from "../../types.js";
import { loadWears } from "../account/owner.js";
import { noNights } from "../readiness/wear.js";
import { getCheckin } from "../readiness/checkin.js";

// Intervals.icu's record for today already counts today's planned workouts as if they were ridden (it projects
// fitness and fatigue ahead), so in the morning its form looks a whole ride more tired than the rider is (a 2 h
// ride took form from -3 to -13; a stray second workout on the calendar to -17). Today's fitness and fatigue are
// worked out instead from yesterday's, with only what was actually done today (Intervals.icu's own formula:
// 42- and 7-day exponential averages). Mutates the last record. Without yesterday's numbers it stays as it is.
export function morningForm(days: any, acts: any, today: Day) {
  const t = days[days.length - 1],
    y = days[days.length - 2];
  if (!t || t.id !== today || !y || y.id !== addDays(today, -1) || y.ctl == null || y.atl == null) return;
  const load = acts
    .filter((a: any) => String(a.start_date_local || "").startsWith(today))
    .reduce((n: number, a: any) => n + (Number(a.icu_training_load) || 0), 0);
  const step = (v: number, n: number) => v + (load - v) * (1 - Math.exp(-1 / n));
  t.ctl = step(Number(y.ctl), 42);
  t.atl = step(Number(y.atl), 7);
}

// force: run even if it already ran today (after a check-in). fresh: also write today's note again (Refresh on
// Today, e.g. after the watch synced sleep and HRV later). budgetMs: a time limit for the whole run while the
// rider waits (the AI calls share what's left after the data; slow ones fall back to the rules and keep the
// note); without it (the cron job) everything waits as long as it needs. Returns the plan (or null without one).
export const RUN_BUDGET_MS = 25000;
// The same when the loading screen keeps the request open and shows the rider what's going on (live.ts): time for
// each backup AI to answer. A run after the answer (waitUntil) can't have this, Cloudflare stops it after 30 s.
const LIVE_BUDGET_MS = 60000;
export const waitBudget = (env: Env) => (env.say ? LIVE_BUDGET_MS : RUN_BUDGET_MS);
// v2: notes written with the TODAY line (earlier ones could describe yesterday's ride on a strength day).
const NOTE_V = 5; // 5: warmer notes (praise for a done ride, what the session is good for); 3: notes that called a done ride's day a rest day are written again; 4: notes that got tomorrow's ride wrong

const hasSleep = (d: any) => d?.sleepSecs > 0 || d?.sleepScore > 0;
export const waitingForSleep = (plan: Plan, today: Day) => plan.readiness?.waitingOn === today;
export const sleepMessage = "Waiting for last night’s sleep to sync. Your workout stays as planned until then.";

// Recovery data and recent rides for today, and the readiness from them. `timed` wraps each call in a timeout.
async function readToday(env: Env, owner: any, today: Day, timed: Timed = (p) => p, plan: any = null) {
  // Garmin (when the rider connected it): Body Battery and sleep score for readiness, and a backup for whatever
  // Intervals.icu leaves out (garminfill.js). HRV and activities are asked for only when they're missing.
  // The Garmin snapshot (garminready.js) feeds the Readiness page and readiness calculation.
  const [wellness, acts0, gdays, checkin, snap, apple, sleepTarget] = await Promise.all([
    timed(
      intervals(owner.cred, `/athlete/0/wellness?oldest=${addDays(today, -HRV_DAYS)}&newest=${today}`).catch(
        () => null,
      ),
      null,
    ),
    timed(
      intervals(owner.cred, `/athlete/0/activities?oldest=${addDays(today, -7)}&newest=${today}`).catch(() => null),
      null,
    ),
    timed(
      garminDays(env, owner, addDays(today, -28), today).catch(() => null),
      null,
    ),
    getCheckin(env, today),
    garminSnapshot(env, owner, today, (p, f) =>
      timed(
        p.catch(() => f),
        f,
      ),
    ).catch(() => null),
    loadApple(env),
    loadSleepTarget(env),
  ]);
  if (snap) await putSnapshot(env, today, snap).catch(() => null);
  const from = addDays(today, -28),
    all = (Array.isArray(wellness) ? wellness : [])
      .filter((d) => d && d.id <= today)
      .sort((a, b) => String(a.id).localeCompare(String(b.id)));
  const days = all.filter((d) => d.id >= from); // the ones before are only for the HRV range
  let acts = acts0;
  let fill = false;
  if (gdays) {
    const blanked = wellnessBlanked(days, gdays);
    const stubs = Array.isArray(acts0) && acts0.some(isStub);
    fill = blanked || stubs;
    const gacts = fill
      ? await timed(
          garminActivities(env, owner, addDays(today, -7), today).catch(() => null),
          null,
        )
      : null;
    fillWellness(days, gdays);
    if (gacts) acts = fillActivities(acts0, gacts);
  }
  if (plan) plan.garminFill = fill || undefined;
  const used = fillApple(days, apple, today),
    older = used.includes("h") ? [] : olderHrv(all, from); // Apple's HRV can't be compared with the rest
  // Last night left out (the watch died or wasn't worn, night.ts): by the rider's or coach's choice, else when the
  // watch stopped recording. Its sleep, HRV, resting HR and Body Battery then don't count, good or bad.
  // Until the watch has synced the night, the hour or so before it doesn't count either, and that's all: nothing is
  // shown as left out, and the morning message waits.
  const seen = snap?.date === today ? snap.night || null : null,
    inAlready = days.some((d) => d.id === today && hasSleep(d));
  const autoNight = seen?.kind === "waiting" ? null : seen;
  const choice = nightChoice(plan, today);
  const leftOut = nightIgnored(choice, autoNight),
    waiting = choice == null && seen?.kind === "waiting" && !inAlready;
  const skipNight = leftOut || waiting;
  const g = skipNight ? null : gdays?.[today];
  const garmin =
    g && (g.bodyBattery != null || g.sleepScore != null)
      ? {
          bodyBattery: snap?.bb && snap.bb.high == null ? null : (g.bodyBattery ?? null),
          sleepScore: g.sleepScore ?? null,
        }
      : null;
  // (A Body Battery whose report hasn't reached the wake-up yet says nothing about the night, see garminsent.ts.)
  // Today's record may not exist yet early in the morning: then readiness rests on the check-in and form only.
  if (!days.length || days[days.length - 1].id !== today)
    days.push({
      id: today,
      ...(days.length ? { ctl: days[days.length - 1].ctl, atl: days[days.length - 1].atl } : {}),
    });
  if (skipNight) dropNight(days[days.length - 1]);
  else if (gdays?.[today]?.earlyHR) delete days[days.length - 1].restingHR; // from a sync in the middle of the night
  morningForm(days, Array.isArray(acts) ? acts : [], today);
  // Without Garmin's numbers the Readiness page shows these.
  const icu = snap ? null : icuSnapshot(days, today, null, used, older, all);
  if (icu) await putIcuSnap(env, today, icu);
  // night: what the card shows (left out or not, why, and whether it was the rider's choice or auto-detect).
  const night = leftOut || autoNight || choice === false ? { ignored: leftOut, auto: autoNight, choice } : undefined;
  // slept: last night's sleep has come in (or was left out), so the morning message can go (reminders.ts).
  const last = days[days.length - 1],
    slept = leftOut || hasSleep(last) || (snap?.sleep?.lastNight && snap.sleep.score != null) || undefined;
  const wears = !slept && !checkin ? await loadWears(env) : null;
  // HRV alone says sleep is on its way only when there are no earlier nights to judge by: some apps send HRV and never sleep.
  const onlyHrv = days.slice(0, -1).some((d) => d.hrv > 0);
  const expectsSleep =
    wears === "night" ||
    usesGarmin(owner) ||
    (plan && waitingForSleep(plan, today)) ||
    days.some(hasSleep) ||
    (last.hrv > 0 && !onlyHrv) ||
    (!Array.isArray(wellness) && plan?.sleptRun);
  const waitForSleep = !slept && !checkin && !noNights({ wears }) && !!expectsSleep;
  const source = !skipNight && snap?.date === today && plan?.readinessSource !== "watts" ? snap : null;
  const ready = readiness(days, garmin, checkin, {
    date: today,
    older,
    snapshot: source ?? icu,
    activities: Array.isArray(acts) ? acts : null,
    manual: sleepTarget,
  });
  const record = {
    model: ready.model,
    shadow: ready.detail,
    date: today,
    waiting: waitForSleep || undefined,
    slept,
    strain: strainOf(days),
    at: new Date().toISOString(),
    score: ready.score,
    band: ready.band,
    reasons: ready.reasons,
    form: ready.form,
    ctl: num1(days[days.length - 1]?.ctl),
    atl: num1(days[days.length - 1]?.atl),
    garmin: !!garmin,
    source: source ? "garmin" : undefined,
    sent: (owner.garminLink && !!(snap || gdays)) || undefined,
    checkin: checkin || null,
    night,
    ...(ready.noBody ? { noBody: true } : {}),
  };
  return { ready, record, acts, checkin, snap };
}

/** Is last night's sleep in (or left out by the rider)? A quick look, before a whole daily run is worth it. */
export async function nightIn(env: Env, owner: any, today: Day, plan: Plan | null) {
  if (nightChoice(plan, today)) return true;
  const days = await withTimeout(
    intervals(owner.cred, `/athlete/0/wellness?oldest=${today}&newest=${today}`),
    6000,
    "data",
  ).catch(() => null);
  if (Array.isArray(days) && days.some((d) => d?.id === today && hasSleep(d))) return true;
  const apple = (await loadApple(env))?.nights[today];
  if (apple?.s) return true;
  return hasSleep((await withTimeout(garminDays(env, owner, today, today), 6000, "data").catch(() => null))?.[today]);
}
const num1 = (v: any) => (v == null || !Number.isFinite(Number(v)) ? undefined : Math.round(Number(v) * 10) / 10);
type Timed = <T>(p: Promise<T>, fallback?: T) => Promise<T>;
const timer =
  (ms: number): Timed =>
  (p, fallback) =>
    withTimeout(p, ms, "data").catch(() => fallback);

// On page open (no AI): today's readiness worked out again from the latest Garmin / Intervals.icu data, at most
// every READY_CHECK_MS. Only the readiness record changes (score, reasons, the night); the ride adjustments and the
// coach's note stay until the next daily run or Refresh, so no AI is asked. Returns whether readiness changed.
export const READY_CHECK_MS = 5 * 60 * 1000;
export const readyCheckDue = (plan: Plan | null, today: Day, owner: any = null, now = Date.now()) =>
  !!plan?.readiness &&
  plan.readiness.date === today &&
  !plan.readiness.pending &&
  (garminLeft(plan, owner) ||
    !(now - Date.parse(plan.readiness.checkedAt || plan.readiness.at || "") < READY_CHECK_MS));
// Today's readiness still goes by Garmin, which isn't there any more: worked out again at once.
const garminLeft = (plan: Plan, owner: any) =>
  !!owner && !usesGarmin(owner) && !!(plan.readiness.garmin || plan.readiness.source === "garmin");
const readySig = (r: any) =>
  JSON.stringify([
    r?.model,
    r?.score,
    r?.band,
    (r?.reasons || []).map((x: any) => x.text),
    r?.night || null,
    !!r?.noBody,
    !!r?.slept,
    r?.strain || null,
  ]);
// Returns whether readiness changed, and the Garmin snapshot it read (null when it wasn't time to check again).
export async function checkReadiness(env: Env, owner: any, today: Day): Promise<{ changed: boolean; snap: any }> {
  const plan = await loadPlan(env);
  if (!plan || !owner || !readyCheckDue(plan, today, owner)) return { changed: false, snap: null };
  const { record, snap } = await readToday(env, owner, today, timer(6000), plan);
  if (record.waiting) return { changed: false, snap };
  const changed = readySig(record) !== readySig(plan.readiness) || garminLeft(plan, owner);
  const keep = { by: plan.readiness.by, aiError: plan.readiness.aiError, aiTries: plan.readiness.aiTries };
  plan.readiness = changed
    ? { ...record, ...keep, checkedAt: record.at }
    : { ...plan.readiness, shadow: record.shadow, checkedAt: new Date().toISOString() };
  await savePlan(env, plan, { background: true });
  return { changed, snap };
}

// Refresh, first part (the rider waits for it): today's readiness from the latest data, saved straight away and
// marked pending; runDaily then finishes in the background (adjustments and the coach's note).
export async function refreshReadiness(env: Env, owner: any, today: Day, pending = true) {
  const plan = await loadPlan(env);
  if (!plan || !owner) return plan;
  const { record } = await readToday(env, owner, today, timer(8000), plan);
  plan.readiness = record.waiting
    ? { waitingOn: today, at: record.at, pending }
    : { ...record, by: plan.readiness?.date === today ? plan.readiness.by : undefined, pending };
  await savePlan(env, plan, { background: true });
  return plan;
}

// Score rides marked done (0-10 against the planned workout) from their power streams: a few per run, each
// stream call time-limited; a ride whose stream can't be read is tried again on later runs, then scored
// from duration and load only.
// v2 also keeps the ride's own numbers (s.actual.ride) and its power trace (KV watts:ride:<date>); v3 adds heart rate; v4 scores only the matched ride (not commutes); v5 judges cut-short efforts on the part ridden; v6 adds the ride debrief; v7 scores steady rides by time in zones.
// v8 re-matches short intervals that fell just below the old search threshold.
// v9 places hard steps with no rest between them (over-unders, surges) as one block.
const SCORE_V = 9;
// A run scored before its pace was kept (s.actual.paced) is read once more, for the pace line on its graph.
const needsScore = (s: Session, today: Day) =>
  s.status === "done" &&
  s.actual &&
  (s.actual.score == null || s.actual.v !== SCORE_V || (s.actual.ride?.run && !s.actual.paced)) &&
  !s.actual.noscore &&
  s.date >= addDays(today, -3) &&
  s.date <= today;
const rideKey = (date: Day) => "watts:ride:" + date;
export const getRideTrace = (env: Env, date: Day) => env.USERS.get(rideKey(date), "json").catch(() => null);
// Power every 30 s (average of each half minute) for drawing over the planned graph.
const TRACE_STEP = 30;
// Heart rate (skipZeros): gaps and dropouts are left out of each average, and a half minute with none is 0 (a gap).
export function traceOf(values: any, skipZeros = false) {
  const out = [];
  for (let i = 0; i < values.length; i += TRACE_STEP) {
    const part = values.slice(i, i + TRACE_STEP).filter((v: number) => !skipZeros || v > 0);
    out.push(part.length ? Math.round(part.reduce((t: any, w: any) => t + w, 0) / part.length) : 0);
  }
  return out;
}
// A run's speed (m/s, two decimals) every 30 s, standing still left out; 0 = stopped the whole half minute.
export function speedTrace(values: number[]) {
  const out: number[] = [];
  for (let i = 0; i < values.length; i += TRACE_STEP) {
    const part = values.slice(i, i + TRACE_STEP).filter((v) => v > 0);
    out.push(part.length ? Math.round((part.reduce((t, v) => t + v, 0) / part.length) * 100) / 100 : 0);
  }
  return out;
}
export async function scoreDone(env: Env, owner: any, plan: Plan, acts: any, today: Day, ftp: any, timeoutMs = 8000) {
  const due = allSessions(plan)
    .filter((s) => needsScore(s, today))
    .slice(0, 2);
  for (const s of due) {
    const w = workoutById(s.workoutId);
    if (!w) {
      s.actual!.noscore = true;
      continue;
    }
    // A planned run is scored from the day's runs (from time and load for now: no power to follow the steps by).
    const run = sportOf(w) === "run";
    const day = (Array.isArray(acts) ? acts : []).filter(
      (a) => activityIs(run ? "run" : "ride")(a) && String(a.start_date_local || "").startsWith(s.date),
    );
    // The ride matched to the session (markCompletion), else the biggest non-commute ride of the day.
    const main =
      day.find((a) => a.id && a.id === s.actual!.ids?.[0]) ||
      day
        .filter((a) => !isCommute(a))
        .reduce((m, a) => (!m || (a.icu_training_load || 0) > (m.icu_training_load || 0) ? a : m), null);
    let watts = null,
      hr = null,
      speed = null,
      failed = false;
    if (main?.id && !garminOnly(main.id) && !isStub(main)) {
      const streams = await withTimeout(
        intervals(
          owner.cred,
          `/activity/${main.id}/streams?types=${run ? "velocity_smooth," : "watts,"}heartrate,time`,
        ),
        timeoutMs,
        "data",
      ).catch(() => ((failed = true), null));
      const get = (t: string) => (Array.isArray(streams) ? streams.find((x) => x?.type === t)?.data : null);
      watts = run ? null : perSecond(get("watts"), get("time"));
      speed = run ? perSecond(get("velocity_smooth"), get("time")) : null;
      hr = perSecond(get("heartrate"), get("time"));
    }
    if (failed && (s.actual!.tries = (s.actual!.tries || 0) + 1) < 3) continue;
    if (main) {
      // Only the matched ride's time and load (older entries added up every ride of the day).
      s.actual!.time = main.moving_time || s.actual!.time;
      s.actual!.load = Math.round(main.icu_training_load ?? s.actual!.load);
    }
    const rideFtp = run ? null : main?.icu_ftp || ftp;
    const indoor = main?.type === "VirtualRide" || main?.type === "VirtualRun" || !!main?.trainer;
    // A plan set by heart rate: its rides are judged by heart rate too, also when there is power (maybe only estimated).
    // With power only indoors, where the ride really was decides, and the day keeps it.
    if (plan.rideIn && !run && main) plan.rideAt = { ...plan.rideAt, [s.date]: indoor ? "in" : "out" };
    const byHr = plan.rideIn
      ? rideByOn(plan, s.date) === "hr" || !watts?.length
      : plan.rideAt?.[s.date]
        ? rideByOn(plan, s.date) === "hr"
        : !!plan.goal?.hr;
    const r = scoreRide(w, {
      time: s.actual!.time,
      load: s.actual!.load,
      watts,
      ftp: rideFtp,
      zones: run ? null : zonesOf(main)?.p,
      indoor,
      ...(byHr && !run ? { hr, hrTops: main?.icu_hr_zones, watts: null, zones: null } : {}),
    });
    s.actual!.score = r.score;
    s.actual!.scored = {
      exec: r.exec,
      dur: r.dur,
      load: r.load,
      power: r.power,
      ...(r.by ? { by: r.by } : {}),
      ...(r.worst ? { worst: r.worst } : {}),
    };
    s.actual!.v = SCORE_V;
    // The first tests go by feel, or until you can't go on: there's nothing to score them against.
    if ([RAMP_TEST, FIRST_HR_TEST, FIRST_RUN_TEST].includes(w.id)) {
      s.actual!.score = null;
      s.actual!.noscore = true;
      delete s.actual!.scored;
    }
    if (run) s.actual!.paced = true;
    delete s.actual!.tries;
    if (main) {
      const n = (x: any) => (Number.isFinite(x) && x > 0 ? Math.round(x) : null);
      s.actual!.ride = {
        id: main.id || null,
        name: main.name || null,
        start: main.start_date_local || null,
        indoor,
        ...(run
          ? {
              run: true,
              pace:
                Number.isFinite(main.distance) && main.distance > 0 && main.moving_time > 0
                  ? Math.round(main.moving_time / (main.distance / 1000))
                  : null,
            }
          : {}),
        dist: Number.isFinite(main.distance) && main.distance > 0 ? Math.round(main.distance / 100) / 10 : null,
        avg: n(main.icu_average_watts ?? main.average_watts),
        np: n(main.icu_weighted_avg_watts ?? main.weighted_average_watts),
        hr: n(main.average_heartrate),
        maxHr: n(main.max_heartrate),
        ftp: n(rideFtp),
      };
    }
    // What happened inside the ride (debrief.ts), kept in the same record as its trace; a line of it for the coach.
    const debrief = run || byHr ? null : debriefOf(w.steps, watts, hr, rideFtp);
    if (debrief) s.actual!.debrief = debriefLine(debrief);
    else delete s.actual!.debrief;
    // A ramp test ridden without an FTP keeps its watts too: that's what the FTP is read from.
    const lineFtp = rideFtp || (w.id === RAMP_TEST ? RAMP_FTP : null);
    if ((watts?.length && lineFtp) || hr?.length || speed?.some((v) => v > 0))
      await env.USERS.put(
        rideKey(s.date),
        JSON.stringify({
          step: TRACE_STEP,
          ftp: lineFtp,
          w: watts?.length && lineFtp ? traceOf(watts) : [],
          h: hr?.length ? traceOf(hr, true) : [],
          ...(speed?.some((v) => v > 0) ? { v: speedTrace(speed) } : {}),
          ...(debrief ? { d: debrief } : {}),
        }),
        { expirationTtl: 400 * 86400 },
      ).catch(() => null);
  }
  return due.length;
}

// Heart rate of each finished strength or other session, for its graph (KV watts:lift:<date>:<id>, every 30 s; older
// ones under watts:lift:<date>): two per run. A run's speed is kept with it (traced: "pace"); runs from before that
// are read once more, as far back as the plan keeps them.
const liftKey = (date: Day, id?: string) => "watts:lift:" + date + (id ? ":" + id : "");
/** By activity id. owner: also what each extra ride was a best for, as `bests`. */
export async function getLiftTraces(env: Env, plan: Plan, date: Day, owner?: any) {
  const list = sessionsOn(plan, date);
  const out: Record<string, any> = {};
  await Promise.all(
    list.map(async (l) => {
      let t = l.id ? await env.USERS.get(liftKey(date, l.id), "json").catch(() => null) : null;
      if (!t && plan.lifts?.[date]?.id === l.id) t = await env.USERS.get(liftKey(date), "json").catch(() => null);
      if (t) out[l.id || ""] = t;
    }),
  );
  const rides = owner ? list.filter((l) => l.id && l.kind === "ride" && !l.commute) : [];
  if (rides.length)
    out.bests = Object.fromEntries(
      await Promise.all(
        rides.map(async (l) => [l.id, await rideHighlights(env, owner, date, String(l.id)).catch(() => [])]),
      ),
    );
  return out;
}
const needsLiftTrace = (d: Day, l: any, today: Day) =>
  l?.id && (l.tries || 0) < 3 && (l.traced ? l.kind === "run" && l.traced !== "pace" : d >= addDays(today, -3));
export async function traceLifts(env: Env, owner: any, plan: Plan, today: Day, timeoutMs = 8000) {
  const due = Object.entries(plan.extras || {})
    .flatMap(([d, list]: [string, any[]]) => list.map((l) => [d, l]))
    .filter(([d, l]) => needsLiftTrace(d, l, today) && !garminOnly(l.id))
    .slice(0, 2);
  for (const [d, l] of due) {
    const streams = await withTimeout(
      intervals(
        owner.cred,
        `/activity/${l.id}/streams?types=heartrate,${l.kind === "run" ? "velocity_smooth," : ""}time`,
      ),
      timeoutMs,
      "data",
    ).catch(() => null);
    if (!Array.isArray(streams)) {
      l.tries = (l.tries || 0) + 1;
      continue;
    }
    const get = (t: string) => streams.find((x) => x?.type === t)?.data;
    const hr = perSecond(get("heartrate"), get("time"));
    const speed = l.kind === "run" ? perSecond(get("velocity_smooth"), get("time")) : null;
    const moved = speed?.some((v) => v > 0);
    if (hr?.some((v) => v > 0) || moved)
      await env.USERS.put(
        liftKey(d, l.id),
        JSON.stringify({
          step: TRACE_STEP,
          h: hr ? traceOf(hr, true) : [],
          ...(moved ? { v: speedTrace(speed!) } : {}),
        }),
        { expirationTtl: 400 * 86400 },
      ).catch(() => null);
    l.traced = l.kind === "run" ? "pace" : true;
    delete l.tries;
  }
}

// Rides and strength sessions finished after the morning run: when the plan already adapted today, a page visit
// still looks for new activities (at most every few minutes), marks sessions done and keeps strength sessions.
const RIDE_CHECK_MS = 3 * 60 * 1000;
export const ridesCheckDue = (plan: Plan, now = Date.now()) =>
  !!plan && !(plan.ridesCheckedAt && now - Date.parse(plan.ridesCheckedAt) < RIDE_CHECK_MS);
// What a ride check can change on the pages: each ride's status, workout and score, runs and strength sessions.
export const ridesSig = (plan: Plan) =>
  JSON.stringify([
    allSessions(plan || { weeks: [] }).map((s) => [
      s.date,
      s.status,
      s.workoutId,
      s.actual?.score ?? null,
      !!s.actual?.zones,
    ]),
    Object.keys(plan?.lifts || {}),
    Object.values(plan?.extras || {}).map((l: any[]) => l.map((x) => [x.id, !!x.zones])),
    plan?.liftMain || null,
    plan?.runs || null,
  ]);
// force: an activity just came in (the webhook), so look now even when a page visit looked a minute ago.
export async function checkRides(env: Env, owner: any, today: Day, plan: Plan, ftp: any = null, force = false) {
  if (!plan || !owner) return plan;
  if (!force && !ridesCheckDue(plan)) return plan;
  let acts = await withTimeout(
    intervals(owner.cred, `/athlete/0/activities?oldest=${addDays(today, -7)}&newest=${today}`),
    6000,
    "data",
  ).catch(() => null);
  if (!Array.isArray(acts)) return plan;
  // Fill from Garmin when Intervals.icu returned stubs, or the morning run found it leaving Garmin data out.
  if (usesGarmin(owner) && (plan.garminFill || acts.some(isStub))) {
    const gacts = await withTimeout(garminActivities(env, owner, addDays(today, -7), today), 6000, "data").catch(
      () => null,
    );
    if (gacts) acts = fillActivities(acts, gacts);
  }
  const before = JSON.stringify(allSessions(plan).map((s) => [s.status, s.workoutId]));
  const changes = [...markCompletion(plan, acts, today), ...applyRuns(plan, acts, today)];
  applyLifts(plan, acts, today);
  await withTimeout(sendSets(owner.cred, plan, acts, today), 5000, "sets").catch(() => null);
  await traceLifts(env, owner, plan, today, 5000);
  plan.ridesCheckedAt = new Date().toISOString();
  logChanges(plan, changes, today);
  await scoreDone(env, owner, plan, acts, today, ftp, 5000);
  applyZones(plan, acts);
  await backfillZones(owner, plan, today);
  if (changes.length || before !== JSON.stringify(allSessions(plan).map((s) => [s.status, s.workoutId]))) {
    await syncPlan(owner.cred, plan, today, { ms: 6000 }).catch((e) => calendarFailed(env, e));
  }
  await savePlan(env, plan, { background: true });
  return plan;
}

// After a failed AI review, a visit to Today tries again in the background: at most 3 tries a day, 10 min apart.
export const AI_TRIES = 3;
const AI_RETRY_MS = 10 * 60 * 1000;
export function aiRetryDue(plan: Plan, today: Day, now = Date.now()) {
  const r = plan?.readiness;
  return !!(
    plan?.aiDaily &&
    r &&
    r.date === today &&
    r.by === "rules-fallback" &&
    !r.pending &&
    (r.aiTries || 0) < AI_TRIES &&
    now - (Date.parse(r.at) || 0) >= AI_RETRY_MS
  );
}

// The plan the coach's note was written for: today and the next 6 days (rides, status, strength days, today's
// finished strength session). When it
// changes later (a ride moved in the coach chat or on a day page, a new week), the note is out of date.
export function noteSig(plan: Plan, today: Day) {
  const end = addDays(today, 7);
  const rides = allSessions(plan)
    .filter((s) => s.date >= today && s.date < end)
    .map((s) => `${s.date}:${s.workoutId}:${s.status}`);
  const lifts = Object.keys(plan.strengthDates || {}).filter((d) => d >= today && d < end);
  // Today's strength session once it's recorded, so a note written before the session is written again after it.
  const lifted = plan.lifts?.[today] ? [`L${today}:${plan.lifts[today].id || ""}`] : [];
  // Strength Watts Next planned for today.
  const auto = gymOn(plan, today)
    .filter((x) => x.s.kind === "strength" && x.e.auto)
    .map((x) => "G" + x.s.id);
  return [...rides, ...lifts.map((d) => "S" + d), ...lifted, ...auto, ...(plan.gymRest === today ? ["R"] : [])].join(
    "|",
  );
}
export const noteStale = (plan: Plan, today: Day) =>
  !!(plan?.note && plan.note.date === today && plan.note.sig != null && plan.note.sig !== noteSig(plan, today));
// plain: written from the plan because no AI answered; the AI is asked again on a later visit (PLAIN_RETRY_MS).
// Store only the text for each phase, never a chain of previous notes.
export function noteFor(plan: Plan, today: Day, text: string, plain = false) {
  const phase = notePhase(plan, today);
  const old = plan.note;
  const previous = old?.date === today ? (old.phases ?? { [legacyPhase(plan, today)]: old.text }) : undefined;
  const phases = { ...previous, [phase]: text };
  if (phase !== "after") delete phases.after;
  return {
    date: today,
    text,
    phases,
    phase,
    v: NOTE_V,
    sig: noteSig(plan, today),
    at: new Date().toISOString(),
    ...(plain ? { plain: true } : {}),
  };
}

// Older notes have only the plan signature. A planned session in that
// signature keeps an earlier note out of After while the recap is pending.
function legacyPhase(plan: Plan, today: Day): Phase {
  const planned = plan.note.sig
    ?.split("|")
    .some((part: string) => part.startsWith(today + ":") && part.endsWith(":planned"));
  return planned && notePhase(plan, today) === "after" ? "before" : notePhase(plan, today);
}

export function phaseNotes(plan: Plan, today: Day, completion = "") {
  const notes: Partial<Record<Phase, { text: string; stale: boolean }>> = {};
  const n = plan.note;
  if (n?.date !== today) return notes;
  const phase = n.phase ?? legacyPhase(plan, today);
  for (const key of ["morning", "before", "after"] as const) {
    const text = n.phases?.[key] ?? (key === phase ? n.text : undefined);
    if (text)
      notes[key] = {
        text: [plainDates(text, today), key === "after" && completion].filter(Boolean).join(" "),
        stale: false,
      };
  }
  const stale = { text: "Coach is reviewing your updated plan…", stale: true },
    now = notePhase(plan, today);
  if (noteStale(plan, today)) {
    notes[now] = stale;
    if (now === "morning") notes.before = stale; // Today opens on Before from noon, checked in or not
  }
  // Until Before has a note of its own, it says what the workout does and how to do it, not the morning's words again.
  if (!notes.before && notes.morning) {
    const text = beforeNote(
      workoutById(allSessions(plan).find((s) => s.date === today && s.status !== "skipped")?.workoutId || ""),
    );
    notes.before = text ? { text, stale: false } : notes.morning;
  }
  return notes;
}
// 20 min after the plain note, then 40, 80 and 160 min after each try that got no answer, then not again that day
// (each try writes the plan, and an AI that's down for the day shouldn't use up KV writes every 20 min).
const PLAIN_RETRY_MS = 20 * 60 * 1000;
const PLAIN_TRIES = 4;
const plainRetryDue = (plan: Plan, today: Day, now = Date.now()) => {
  const n = plan?.note;
  return !!(
    n?.plain &&
    n.date === today &&
    (n.tries || 0) < PLAIN_TRIES &&
    now - (Date.parse(n.at) || 0) >= PLAIN_RETRY_MS * 2 ** (n.tries || 0)
  );
};
// No note because no AI could write one (busy, out of its free use) is told on Today and tried again; anything else is a fault.
const noteFailed = async (env: Env, e: any) => (
  e instanceof AIFailed ? void console.log("no note today:", e.message) : await report(env, "Writing today's note", e),
  null
);
// Checked in, and the note before the workout isn't written yet.
const noteMissing = (plan: Plan, today: Day) =>
  plan?.note?.date === today &&
  notePhase(plan, today) === "before" &&
  !(plan.note.phases ? plan.note.phases.before : plan.note.text) &&
  allSessions(plan).some((s) => s.date === today && s.status === "planned");
// Today's note should be written again: the plan changed since, or it's a plain note and the AI may answer now.
const rewriteDue = (plan: Plan, today: Day) => noteStale(plan, today) || plainRetryDue(plan, today);
export const noteDue = (plan: Plan, today: Day) => rewriteDue(plan, today) || noteMissing(plan, today);

// The plan changed after today's note was written: write it again from the plan as it is now (in the
// background, after a change in the coach chat, on a day page, or on a Today visit that finds it out of date).
const RENEW_MS = 2 * 60 * 1000;
export async function renewNote(env: Env, today: Day, athlete: any) {
  const plan = await loadPlan(env);
  if (!plan || waitingForSleep(plan, today) || !noteDue(plan, today)) return;
  if (!hasCoachAI(env)) {
    if (noteStale(plan, today) || noteMissing(plan, today)) {
      plan.note = noteFor(plan, today, plainNote(plan, today), true);
      await savePlan(env, plan, { background: true });
    }
    return;
  }
  if (plan.note.renewAt && Date.now() - Date.parse(plan.note.renewAt) < RENEW_MS) return;
  const stale = noteStale(plan, today) || noteMissing(plan, today);
  plan.note.renewAt = new Date().toISOString();
  await savePlan(env, plan, { background: true });
  const text = await dailyNote(env, plan, today, athlete, { timeoutMs: 20000 }).catch((e) => noteFailed(env, e));
  const now = await loadPlan(env);
  if (!now) return;
  // The AI's note fits the plan as it is now (the plan can change while the AI writes: then it's asked again
  // on the next visit). With no AI answer, a note that no longer fits the plan becomes a plain note from the
  // plan, which is right, rather than staying wrong under "The coach is updating it…" all day (21 Dec: the
  // strength session was done in the morning and the note still said "focus on recovery" at 2 pm).
  if (text && noteSig(now, today) === noteSig(plan, today)) now.note = noteFor(now, today, text);
  else if (!text && stale) now.note = noteFor(now, today, plainNote(now, today), true);
  else if (now.note) {
    delete now.note.renewAt;
    if (now.note.plain) {
      now.note.at = new Date().toISOString();
      now.note.tries = (now.note.tries || 0) + 1;
    }
  }
  await savePlan(env, now, { background: true });
}

// The day's first run is still to do (a new day, or a note from before NOTE_V).
export const dailyDue = (plan: Plan, today: Day, env: Env) =>
  !!plan &&
  (waitingForSleep(plan, today)
    ? Date.now() - Date.parse(plan.readiness.at) >= READY_CHECK_MS
    : !(plan.adaptedOn === today && (plan.note?.v === NOTE_V || !hasCoachAI(env))));

export async function runDaily(
  env: Env,
  owner: any,
  today: string,
  { force = false, fresh = false, athlete = null, budgetMs = 0 }: any = {},
) {
  const plan = await loadPlan(env);
  if (!plan || !owner) return plan;
  if (!force && !dailyDue(plan, today, env)) return checkRides(env, owner, today, plan, athlete?.ftp);
  const end = budgetMs ? Date.now() + budgetMs : 0;
  const left = () => (end ? end - Date.now() : Infinity);
  const {
    ready: ready0,
    record,
    acts,
    checkin,
  } = await readToday(env, owner, today, end ? timer(Math.min(8000, left())) : undefined, plan);
  if (record.waiting) {
    // Don't publish a provisional score or mark the day reviewed. Keep ride imports independent.
    plan.readiness = { waitingOn: today, at: record.at };
    await savePlan(env, plan, { background: true });
    return checkRides(env, owner, today, plan, athlete?.ftp);
  }
  // Also when last night comes in after a check-in: the note went by a readiness without it.
  if (waitingForSleep(plan, today) || (record.slept && plan.sleptRun !== today)) fresh = true;
  // AI retries after a failed review today carry over (see aiRetryDue).
  const prev = plan.readiness?.date === today ? plan.readiness : null;
  plan.readiness = { ...record, ...(prev?.aiTries ? { aiTries: prev.aiTries } : {}) };
  const facts = Array.isArray(acts) ? [...markCompletion(plan, acts, today), ...applyRuns(plan, acts, today)] : [];
  if (Array.isArray(acts)) applyLifts(plan, acts, today);
  dropOldSent(plan, today);
  // A Great check-in puts back today's eased ride first, so the AI review (or the rules) and the note see it.
  const ready = { ...ready0, great: Number((checkin as any)?.feel) === 5 && !(checkin as any)?.sick };
  const great = greatRestore(plan, today, ready, (p: any) => windowProblems(p, today, addDays(today, 7)));
  // Strength Watts Next planned for today follows readiness first, so the note is about what's left of it.
  const lift = () => gymOn(plan, today).find((x) => x.s.kind === "strength" && x.e.auto && !x.e.done)?.s.n,
    liftWas = lift();
  fillGym(plan, today);
  const why =
    ready.reasons
      ?.filter((r: any) => r.delta < 0)
      .map((r: any) => r.text)
      .slice(0, 2)
      .join(", ") || "low readiness";
  const eased =
    liftWas && lift() !== liftWas && ready.band !== "go"
      ? [
          {
            date: today,
            kind: "eased",
            text: lift()
              ? `Swapped today's strength (${liftWas}) for ${lift()} because of ${why}.`
              : `Took today's strength (${liftWas}) off because of ${why}.`,
          },
        ]
      : [];
  // With AI daily adjustments on, the AI coach decides (checked against the rules); otherwise, or when it
  // can't answer, the rules adapt today's ride to readiness.
  // In a timed run the AI review comes first and gets most of what's left (scoring rides and drawing traces can
  // wait: later visits finish them), keeping a few seconds for the sync.
  const aiTime = end ? Math.min(budgetMs > RUN_BUDGET_MS ? 45000 : 18000, left() - 5000) : 0;
  let aiError = null;
  const ai =
    plan.aiDaily && hasCoachAI(env) && (!end || aiTime >= 3000)
      ? await aiAdapt(env, plan, today, ready, athlete, checkin, {
          timeoutMs: aiTime,
          onFail: (why: any) => (aiError = why),
        }).catch(async (e) => (await report(env, "The AI coach's daily review", e), null))
      : null;
  if (plan.aiDaily && !ai && !aiError) aiError = hasCoachAI(env) ? "there wasn't enough time left" : "no AI is set up";
  plan.readiness.by = plan.aiDaily ? (ai ? "ai" : "rules-fallback") : "rules";
  if (plan.readiness.by === "rules-fallback") {
    plan.readiness.aiError = aiError;
    plan.readiness.aiTries = (plan.readiness.aiTries || 0) + 1;
  }
  if (Array.isArray(acts))
    await scoreDone(
      env,
      owner,
      plan,
      acts,
      today,
      athlete?.ftp,
      end ? Math.max(1000, Math.min(5000, left() - 8000)) : 15000,
    );
  applyZones(plan, acts);
  if (Array.isArray(acts))
    await withTimeout(
      sendSets(owner.cred, plan, acts, today),
      end ? Math.max(1000, Math.min(4000, left() - 8000)) : 15000,
      "sets",
    ).catch(() => null);
  if (Array.isArray(acts))
    await traceLifts(env, owner, plan, today, end ? Math.max(1000, Math.min(4000, left() - 8000)) : 15000);
  const changes = [...facts, ...great, ...eased, ...(ai ? ai.changes : adaptToday(plan, today, ready))];
  logChanges(plan, changes, today);
  plan.adaptedOn = today;
  if (record.slept) plan.sleptRun = today;
  if (ai?.note && !noteMisreads(plan, today, ai.note)) plan.note = noteFor(plan, today, ai.note);
  // The AI's note for the day: once a day, and again when the plan changed (or the note predates NOTE_V).
  else if (
    hasCoachAI(env) &&
    (fresh || plan.note?.date !== today || plan.note?.v !== NOTE_V || changes.length || rewriteDue(plan, today))
  ) {
    const noteTime = end ? Math.min(10000, left() - 3000) : 0;
    const text =
      !end || noteTime >= 2000
        ? await dailyNote(env, plan, today, athlete, { timeoutMs: noteTime }).catch((e) => noteFailed(env, e))
        : null;
    if (text) plan.note = noteFor(plan, today, text);
    // No AI answer and the note left is wrong for today's plan: a plain one from the plan.
    else if (noteStale(plan, today)) plan.note = noteFor(plan, today, plainNote(plan, today), true);
  }
  try {
    await syncPlan(owner.cred, plan, today, end ? { ms: Math.max(3000, left()) } : {});
  } catch (e) {
    // The plan is still saved and the next run tries again.
    await calendarFailed(env, e);
  }
  await savePlan(env, plan, { background: true });
  return plan;
}

export async function recordRpe(env: Env, owner: any, date: Day, rpe: number, today: Day) {
  const plan = await loadPlan(env);
  if (!plan) return;
  const changes = applyRpe(plan, date, rpe, today);
  logChanges(plan, changes, today);
  if (changes.length && owner) await syncPlan(owner.cred, plan, today).catch((e) => calendarFailed(env, e));
  await savePlan(env, plan);
}
