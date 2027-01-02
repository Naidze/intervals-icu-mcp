// Keeping the plan and the Intervals.icu calendar in step.
// Each plan day is one planned workout with external_id watts-plan-<date>, so syncing again replaces it.
// Only the next SYNC_DAYS are pushed: the plan keeps changing further out, and the daily job (later) rolls the window on.

import { intervals } from "../../intervals/api.js";
import { addDays } from "../../util.js";
import { sendNewGym } from "../strength/gym.js";
import { fillGym } from "../strength/gymplan.js";
import { rideByOn } from "../place.js";
import { allSessions } from "./planweeks.js";
import { hrRidesOnly, planExternalId } from "./plan.js";
import { SPORTS, sportOf } from "../workouts/sport.js";
import { savedZones } from "../workouts/hrmodels.js";
import { rideHrZones, runHrZones } from "../account/owner.js";
import { byFeelOnly, feelLine, isNew, isCheck } from "../workouts/starttest.js";
import {
  HR_TEST,
  RAMP_FTP,
  RAMP_TEST,
  cadenceOf,
  aboutFor,
  exportBy,
  flatten,
  joinsSteps,
  toIntervalsText,
  useCustom,
  workoutById,
} from "../workouts/workouts.js";
import { mergePlans } from "./merge.js";
import { swap } from "../record.js";
import { forget, note, overlay, steady } from "../kvquiet.js";
import type { Day, Env, Plan, Session } from "../../types.js";

export const SYNC_DAYS = 14;
const PLAN_KEY = "watts:plan";

// The plan also carries (not saved) the threshold pace runs are sent with: Intervals.icu's (from the cached athlete
// info), else the one given in Watts Next settings. See runPace.
// Times that move on every check (rides looked for, readiness checked, a note rewrite under way): changing only
// these doesn't write the plan (kvquiet.ts), so browsing costs no KV writes.
export const PLAN_VOLATILE = ["ridesCheckedAt", "readiness.checkedAt", "note.renewAt"];
// Each plan object as loaded or last saved: its steady JSON, so savePlan can tell whether anything changed, and the exact
// text stored, so it can tell whether someone else changed it meanwhile.
const stored = new WeakMap<object, { steady: string; raw: string }>();
const parsed = (env: Env, raw: string | null) =>
  raw == null ? null : (overlay(env, PLAN_KEY, JSON.parse(raw), PLAN_VOLATILE) as Plan | null);
export async function loadPlan(env: Env) {
  const raw = await env.USERS.get(PLAN_KEY),
    plan = parsed(env, raw);
  useCustom(plan?.custom);
  if (plan) {
    stored.set(plan, { steady: steady(plan, PLAN_VOLATILE), raw: raw! });
    const [athlete, mine, by, hr, ride]: any[] = await Promise.all(
      ["watts:athlete", "watts:runpace", "watts:runby", "watts:hrzones", "watts:rideby"].map((k) =>
        (/athlete|hrzones|rideby/.test(k) ? env.USERS.get(k, "json") : env.USERS.get(k)).catch(() => null),
      ),
    );
    // Heart rate targets only with an LTHR in Intervals.icu (as in thresholds, owner.js).
    // (A setting saved by heart rate stays so while the athlete info cache refills.)
    setRunTargets(
      plan,
      athlete?.runPace || Number(mine) || null,
      by === "hr" && (athlete?.runLthr || !athlete) ? "hr" : "pace",
      runHrZones({ ...(athlete || {}), myHr: savedZones(hr) }),
    );
    setRideTargets(
      plan,
      ride?.by,
      rideHrZones({ ...(athlete || {}), myHr: savedZones(hr) }),
      !!ride?.in,
      athlete?.ftp || null,
    );
  }
  return plan;
}
// What the plan's rides are sent by: "power" or "hr", with the rider's heart rate zones. inside: power only indoors
// (place.ts). Not saved either.
export function setRideTargets(plan: Plan, by: any, zones: any, inside = false, ftp: number | null = null) {
  Object.defineProperty(plan, "rideFtp", { value: ftp, enumerable: false, configurable: true, writable: true });
  Object.defineProperty(plan, "rideBy", {
    value: by === "hr" ? "hr" : "power",
    enumerable: false,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(plan, "rideIn", { value: inside, enumerable: false, configurable: true, writable: true });
  Object.defineProperty(plan, "rideHr", {
    value: zones || null,
    enumerable: false,
    configurable: true,
    writable: true,
  });
}
// Kept off the saved plan (not enumerable, so JSON leaves it out).
export const setRunPace = (plan: Plan, speed: any) =>
  Object.defineProperty(plan, "runPace", {
    value: speed || null,
    enumerable: false,
    configurable: true,
    writable: true,
  });
export function setRunTargets(plan: Plan, pace: any, by: "pace" | "hr", zones: any) {
  setRunPace(plan, pace);
  Object.defineProperty(plan, "runBy", { value: by, enumerable: false, configurable: true, writable: true });
  Object.defineProperty(plan, "runHr", { value: zones || null, enumerable: false, configurable: true, writable: true });
}
// Workouts the coach built (plan.custom) stay only while a session uses them.
function dropUnusedCustom(plan: Plan) {
  if (!plan.custom) return;
  const used = new Set(plan.weeks.flatMap((w) => w.sessions).flatMap((s) => [s.workoutId, s.original]));
  for (const id of Object.keys(plan.custom)) if (!used.has(id)) delete plan.custom[id];
  if (!Object.keys(plan.custom).length) delete plan.custom;
}
// Make `plan` say what `to` says, the same object still (callers go on using it, with the targets loadPlan put on it).
function become(plan: Plan, to: Plan) {
  for (const k of Object.keys(plan)) if (!(k in to)) delete plan[k];
  Object.assign(plan, to);
  useCustom(plan.custom);
}
const SAVE_TRIES = 5;
// Save a plan. When it was changed elsewhere since it was loaded, both changes are kept (merge.ts), and `plan` then has
// both. Where the two changed the same thing the rider's own change wins: `background` marks a save that isn't one (the
// daily update, scoring, the coach's note). A plan made new replaces what's there.
export async function savePlan(env: Env, plan: Plan, { background = false } = {}) {
  dropUnusedCustom(plan);
  const was = stored.get(plan),
    now = steady(plan, PLAN_VOLATILE);
  if (was?.steady === now) return note(env, PLAN_KEY, plan, PLAN_VOLATILE, now);
  const keep = (raw: string) => {
    stored.set(plan, { steady: steady(plan, PLAN_VOLATILE), raw });
    forget(env, PLAN_KEY);
  };
  if (!was) {
    const text = JSON.stringify(plan);
    await env.USERS.put(PLAN_KEY, text);
    return keep(text);
  }
  let before = was.raw;
  for (let i = 0; i < SAVE_TRIES; i++) {
    const text = JSON.stringify(plan);
    if (await swap(env, PLAN_KEY, text, before)) return keep(text);
    const raw = await env.USERS.get(PLAN_KEY);
    const theirs: Plan | null = raw == null ? null : JSON.parse(raw),
      base: Plan = JSON.parse(before);
    // Ended meanwhile, or replaced by a new plan: a change to the old one has nowhere to go.
    if (!theirs) return;
    if (theirs.id !== base.id) {
      become(plan, theirs);
      return keep(raw!);
    }
    become(plan, mergePlans(base, JSON.parse(text), theirs, background ? "theirs" : "mine"));
    dropUnusedCustom(plan);
    before = raw!;
  }
  throw new Error("The plan was changed too many times at once and couldn't be saved.");
}
export const deletePlanRecord = (env: Env) => env.USERS.delete(PLAN_KEY);

const ROLE_NOTE: Record<string, string> = {
  quality: "Key session of the week.",
  long: "Long ride of the week.",
  easy: "Easy day after a hard one: keep it relaxed.",
  endurance: "Steady endurance.",
  openers: "Day before your event: short and easy with a few openers to wake the legs.",
  test: "FTP test: see how far you've come.",
};
// For runs on a running plan. A run put by hand on a cycling plan gets no role note.
const RUN_NOTE: Record<string, string> = {
  quality: "Key run of the week.",
  long: "Long run of the week: keep it relaxed and conversational unless it says otherwise.",
  easy: "Easy run after a hard day: slow and relaxed.",
  endurance: "Easy run: you should be able to talk.",
  openers: "Day before your race: a short shakeout with a few strides.",
  test: "Threshold test: see how far you've come.",
};

// The calendar workout for a session. A run goes as a Run with pace targets (see toIntervalsText).
// thr: { pace, runBy, hrZones, rideBy, rideHr }, as owner.ts thresholds.
// plan: for a plan's own session; at its start a test, and workouts by feel until the numbers are known (starttest.ts).
export function eventFor(s: Session, thr: any = null, plan: any = null) {
  const w = workoutById(s.workoutId);
  const sport = sportOf(w);
  const by = exportBy(sport, thr);
  const feel = byFeelOnly(plan, s),
    watts = !feel && s.workoutId === RAMP_TEST && plan && !plan.rideFtp ? RAMP_FTP : null;
  const note =
    (s.start
      ? "Your first test: it finds your numbers, so every workout after it fits you."
      : isCheck(w.id)
        ? "Zone check: do your zones feel right?"
        : isNew(plan) && feelLine(w)
          ? feelLine(w)
          : sport === "run"
            ? s.role
              ? RUN_NOTE[s.role]
              : ""
            : w.id === HR_TEST
              ? "Heart rate test: see where your threshold is now."
              : ROLE_NOTE[s.role!]) || "";
  return {
    category: "WORKOUT",
    start_date_local: `${s.date}T00:00:00`,
    type: SPORTS[sport].type,
    name: w.name,
    description: `${note} ${aboutFor(w, by)}\n\n${toIntervalsText(w.steps, { ...by, feel, watts })}`.trim(),
    external_id: planExternalId(s.date),
  };
}

// What a session was last sent as: its workout id, plus "+rpm" for a ride whose steps carry cadence targets, so
// rides sent before cadence went into the workout text are sent once more with it. "+hr" for a ride sent with heart
// rate targets, so switching between power and heart rate sends the coming rides again. "+join": sent with the steps
// that are the same by heart rate joined into one (joinSteps).
// "+2" for a zone check, whose steps were made easier: one already on the calendar is sent again.
export const syncKey = (s: Session, plan: any = null) => sentAs(s, plan) + (isCheck(s.workoutId) ? "+2" : "");
const sentAs = (s: Session, plan: any) => {
  const w = workoutById(s.workoutId);
  if (byFeelOnly(plan, s)) return `${s.workoutId}+feel`;
  if (s.workoutId === RAMP_TEST && plan && !plan.rideFtp) return `${s.workoutId}+w`;
  if (w && sportOf(w) !== "run" && rideByOn(plan, s.date) === "hr")
    return `${s.workoutId}+hr${joinsSteps(w, { rideBy: "hr", rideHr: plan?.rideHr }) ? "+join" : ""}`;
  if (
    w &&
    sportOf(w) === "run" &&
    plan?.runBy === "hr" &&
    joinsSteps(w, { runBy: "hr", hrZones: plan.runHr, lthr: 100 })
  )
    return `${s.workoutId}+join`;
  return w && sportOf(w) !== "run" && flatten(w.steps).some((x: any) => cadenceOf(x.label))
    ? `${s.workoutId}+rpm`
    : s.workoutId;
};

/** Calendar workouts for the next sync to delete. */
export const addDeletes = (plan: Plan, ids: any[]) => {
  if (ids.length) plan.pendingDeletes = [...new Set([...(plan.pendingDeletes || []), ...ids])];
};
// Deletes calendar workouts. Returns the ids to try again later: Intervals.icu didn't answer, or the sign-in isn't
// accepted right now. One that's already gone, or that it refuses to delete, isn't tried again.
const LATER = [401, 408, 429];
async function deleteEvents(cred: any, ids: any[], signal?: AbortSignal): Promise<any[]> {
  const left = await Promise.all(
    ids.map((id) =>
      intervals(cred, `/athlete/0/events/${id}`, { method: "DELETE", signal }).then(
        () => null,
        (e: any) => (!e?.status || e.status >= 500 || LATER.includes(e.status) ? id : null),
      ),
    ),
  );
  return left.filter((id) => id != null);
}

// Workouts of ours still on the calendar beside the one just sent for the same day ("train-": sent before 27 December
// 2026). Only looked for when everything is sent again. Other apps' workouts are never touched.
async function leftovers(cred: any, sent: Session[], signal?: AbortSignal): Promise<number[]> {
  const dates = sent.map((s) => s.date).sort();
  const list = await intervals(cred, `/athlete/0/events?oldest=${dates[0]}&newest=${dates.at(-1)}`, { signal }).catch(
    () => null,
  );
  return (Array.isArray(list) ? list : [])
    .filter((e: any) => {
      const date = String(e?.external_id || "").match(/^(?:watts|train)-plan-(.+)$/)?.[1];
      const s = date && sent.find((x) => x.date === date);
      return (
        s && s.eventId != null && String(s.eventId) !== String(e.id) && String(e.start_date_local).startsWith(s.date)
      );
    })
    .map((e: any) => e.id);
}

// Push planned sessions in [today, today + SYNC_DAYS) to Intervals.icu. Mutates the plan (eventId, synced); returns how many were sent.
// Only new or changed sessions are sent, so edits you make in Intervals.icu stay, unless `all` is set (Sync now).
// ms: how long it may take. After that it stops (and throws) rather than go on changing a plan that's saved by then.
export async function syncPlan(
  apiKey: string,
  plan: any,
  today: Day,
  { all = false, ms = 0 }: { all?: boolean; ms?: number } = {},
) {
  const signal = ms ? AbortSignal.timeout(ms) : undefined;
  hrRidesOnly(plan, today);
  fillGym(plan, today);
  // Days you moved a ride away from or skipped: delete their calendar workout.
  if (plan.pendingDeletes?.length) {
    plan.pendingDeletes = await deleteEvents(apiKey, plan.pendingDeletes, signal);
  }
  const end = addDays(today, SYNC_DAYS - 1);
  const gym = await sendNewGym(apiKey, plan, today, end, signal);
  const due = allSessions(plan).filter(
    (s) =>
      s.status === "planned" &&
      s.date >= today &&
      s.date <= end &&
      workoutById(s.workoutId) &&
      (all || s.synced !== syncKey(s, plan)),
  );
  plan.syncedThrough = end;
  if (!due.length) return gym;
  const out = await intervals(apiKey, "/athlete/0/events/bulk?upsert=true", {
    signal,
    method: "POST",
    body: JSON.stringify(
      due.map((s) =>
        eventFor(
          s,
          {
            pace: plan.runPace,
            runBy: plan.runBy,
            hrZones: plan.runHr,
            rideBy: rideByOn(plan, s.date),
            rideHr: plan.rideHr,
          },
          plan,
        ),
      ),
    ),
  });
  const list = Array.isArray(out) ? out : [];
  // Intervals.icu matches external_id only among workouts the same app made: one sent with the API key isn't
  // replaced by one sent with the rider's sign-in (or the other way round), it gets a twin. The one it replaced on
  // our side is deleted, so the calendar (and Intervals.icu's fitness projection) has one workout a day.
  const stale: number[] = [];
  due.forEach((s, i) => {
    const ev = list.find((e) => e && e.external_id === planExternalId(s.date)) || list[i];
    if (ev && ev.id != null) {
      if (s.eventId != null && String(s.eventId) !== String(ev.id)) stale.push(s.eventId);
      s.eventId = ev.id;
    }
    s.synced = syncKey(s, plan);
  });
  if (all) stale.push(...(await leftovers(apiKey, due, signal)));
  if (stale.length) addDeletes(plan, await deleteEvents(apiKey, stale, signal));
  return due.length + gym;
}

// Remove calendar workouts this plan put there on or after `from` (when a plan is replaced or ended).
// extra: more events to delete with them (its strength and mobility sessions).
// Returns the ids of those still there (Intervals.icu didn't answer): the next plan's pendingDeletes takes them.
export async function removeFutureEvents(
  apiKey: string,
  plan: Plan,
  from: Day,
  keepDates = new Set(),
  extra: any[] = [],
) {
  const gone = allSessions(plan).filter(
    (s) => s.eventId != null && s.date >= from && !keepDates.has(s.date) && s.status === "planned",
  );
  const ids = [...gone.map((s) => s.eventId), ...extra];
  return deleteEvents(apiKey, ids);
}

// What else is on the calendar from today on: workouts and notes Watts Next didn't put there (added by hand, from
// a workout page's "Only add to calendar", by the MCP connector or another app). The coach sees them so it can
// remove the one the rider names, rather than skip the plan's workout that day. (Asked to "remove 8x1 intervals
// this saturday", it once skipped Saturday's Endurance 2h with tempo, because it couldn't see the 8x1.)
export type CalendarItem = { id: number; date: Day; name: string; category: string; minutes: number | null };
export async function otherEvents(apiKey: any, plan: Plan, today: Day, days = 10): Promise<CalendarItem[]> {
  const list = await intervals(apiKey, `/athlete/0/events?oldest=${today}&newest=${addDays(today, days)}`);
  // "train-": workouts sent before 27 December 2026.
  const ours = new Set(
    allSessions(plan)
      .filter((s) => s.eventId != null)
      .map((s) => String(s.eventId)),
  );
  const planned = new Set(
    allSessions(plan)
      .filter((s) => s.status === "planned")
      .map((s) => `${s.date}|${workoutById(s.workoutId)?.name}`),
  );
  return (
    (Array.isArray(list) ? list : [])
      .filter((e: any) => e && e.id != null && ["WORKOUT", "NOTE"].includes(e.category))
      .filter(
        (e: any) =>
          !/^(watts|train)-(plan|gym|mobility|physio)-/.test(String(e.external_id || "")) && !ours.has(String(e.id)),
      )
      .map((e: any) => ({
        id: e.id,
        date: String(e.start_date_local || "").slice(0, 10),
        name: String(e.name || (e.category === "NOTE" ? "Note" : "Workout")),
        category: e.category,
        minutes: e.moving_time ? Math.round(e.moving_time / 60) : null,
      }))
      // A twin of the plan's own workout (sent by another app with the same name) is the plan's, not another item.
      .filter((e) => e.date >= today && !planned.has(`${e.date}|${e.name}`))
  );
}
