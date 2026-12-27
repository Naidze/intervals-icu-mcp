// Garmin as a backup for Intervals.icu, for a rider (or the owner) who added a Garmin Personal API key.
//
// Intervals.icu may stop passing on data that came from Garmin (it already does this for Strava): activities then
// come back as stubs without time or load, and wellness days without HRV, sleep or resting HR. Watts Next fills
// those gaps from the rider's own Garmin key; whatever Intervals.icu does return is never overwritten.
// Each rider's key only ever reads their own data.

import { garminGet } from "../garmin/api.js";
import { garminFor } from "./account.js";
import type { Env } from "../types.js";

const num = (v: any) => (typeof v === "number" && Number.isFinite(v) ? v : null);
// Garmin answers with a bare list, or a list inside an object, or one object for a single day.
const listOf = (x: any, ...keys: string[]) => {
  if (Array.isArray(x)) return x;
  for (const k of keys) if (Array.isArray(x?.[k])) return x[k];
  return x && typeof x === "object" && x.calendarDate ? [x] : [];
};
const dayOf = (r: any) => String(r?.calendarDate || "").slice(0, 10);

// Garmin's daily figures for a date range: { "<date>": { bodyBattery, sleepScore, sleepSecs, restingHR, hrv } }.
// Overnight HRV is a separate request (garminHrv), asked for only when Intervals.icu doesn't have it.
export async function garminDays(env: Env, rider: any, oldest: string, newest: string) {
  const g = garminFor(rider);
  if (!g) return null;
  const soft = (path: string) => garminGet(env, g, path).catch(() => null);
  const [sum, sleep] = await Promise.all([
    soft(`/usersummary-service/v2/dailysummaries?startDate=${oldest}&endDate=${newest}`),
    soft(`/sleep-service/sleep/dailySleepSummariesByDate?startDate=${oldest}&endDate=${newest}`),
  ]);
  const out: Record<string, any> = {};
  const at = (d: string) => (out[d] = out[d] || {});
  for (const s of listOf(sum, "data", "summaries", "dailySummaries")) {
    const d = dayOf(s);
    if (!d) continue;
    const bb = num(s.bodyBatteryHighestValue) ?? num(s.bodyBattery?.highestValue) ?? num(s.bodyBattery?.maxValue);
    const rhr = num(s.restingHeartRate) ?? num(s.heartRate?.restingValue);
    if (bb != null) at(d).bodyBattery = bb;
    if (rhr != null && rhr > 0) at(d).restingHR = rhr;
  }
  for (const s of listOf(sleep, "data", "dailySleepSummaries", "sleepSummaries")) {
    const d = dayOf(s);
    if (!d) continue;
    const score = num(s.sleepScore) ?? num(s.sleepScores?.overall?.value) ?? num(s.overallSleepScore?.value);
    const secs = num(s.sleepTimeSeconds) ?? num(s.sleepTimeInSeconds) ?? num(s.durationInSeconds);
    if (score != null) at(d).sleepScore = score;
    if (secs != null && secs > 0) at(d).sleepSecs = secs;
  }
  return Object.keys(out).length ? out : null;
}

// Garmin's overnight HRV (last night's average) for a date range, added to `days` (garminDays' result, or {}).
export async function garminHrv(env: Env, rider: any, oldest: string, newest: string, days = {}) {
  const g = garminFor(rider);
  if (!g) return days;
  const res = await garminGet(env, g, `/hrv-service/hrv/daily/${oldest}/${newest}`).catch(() => null);
  const out: Record<string, any> = { ...(days || {}) };
  for (const s of listOf(res, "hrvSummaries", "data")) {
    const d = dayOf(s);
    const v = num(s.lastNightAvg) ?? num(s.lastNightAverage) ?? num(s.hrvValue);
    if (d && v != null && v > 0) out[d] = { ...out[d], hrv: v };
  }
  return out;
}

const WELLNESS_FIELDS = ["hrv", "restingHR", "sleepSecs", "sleepScore"];

// Fill missing HRV, resting HR and sleep in Intervals.icu's wellness days (oldest first) from Garmin's.
// Days Intervals.icu has no record for are added. Returns how many values came from Garmin.
export function fillWellness(days: any, garmin: any) {
  if (!garmin) return 0;
  let n = 0;
  for (const [d, g] of Object.entries<any>(garmin)) {
    let day = days.find((x: any) => x.id === d);
    if (!day) days.push((day = { id: d }));
    for (const f of WELLNESS_FIELDS) {
      if (g[f] != null && (day[f] == null || day[f] === 0)) {
        day[f] = g[f];
        n++;
      }
    }
  }
  days.sort((a: any, b: any) => String(a.id).localeCompare(String(b.id)));
  return n;
}

// Did Intervals.icu leave out Garmin's recovery data? Its latest day has none of HRV, resting HR or sleep while
// Garmin has some for that day.
export function wellnessBlanked(days: any, garmin: any) {
  if (!garmin) return false;
  const last = [...days].reverse().find((d) => garmin[d.id]);
  if (!last) return false;
  const has = (o: any) => WELLNESS_FIELDS.some((f) => o[f] != null && o[f] !== 0);
  return !has(last) && has(garmin[last.id]);
}

// An activity Intervals.icu returned without its data (like its Strava stubs): no time and no load.
export const isStub = (a: any) => !!a && (!!a._note || (a.moving_time == null && a.elapsed_time == null && a.icu_training_load == null));

// Garmin's activity list for a date range, in the shape Watts Next reads from Intervals.icu.
export async function garminActivities(env: Env, rider: any, oldest: string, newest: string, ftp: any = null) {
  const g = garminFor(rider);
  if (!g) return null;
  const list = await garminGet(env, g, `/activitylist-service/activities/search/activities?start=0&limit=50&startDate=${oldest}&endDate=${newest}`).catch(() => null);
  return Array.isArray(list) ? list.map((a) => fromGarmin(a, ftp)).filter(Boolean) : null;
}

function typeOf(key: any) {
  const k = String(key || "");
  if (/virtual|indoor_cycling/.test(k)) return "VirtualRide";
  if (/cycling|biking|ride|bmx|gravel/.test(k)) return "Ride";
  if (/run/.test(k)) return "Run";
  if (/strength/.test(k)) return "WeightTraining";
  if (/swim/.test(k)) return "Swim";
  if (/walk/.test(k)) return "Walk";
  if (/hik/.test(k)) return "Hike";
  return "Workout";
}

export function fromGarmin(a: any, ftp: any = null) {
  const start = String(a?.startTimeLocal || "").replace(" ", "T");
  if (!/^\d{4}-\d{2}-\d{2}T/.test(start)) return null;
  const time = Math.round(num(a.movingDuration) ?? num(a.duration) ?? 0);
  const np = num(a.normPower);
  // Load: Garmin's TSS when it has one, else worked out from normalised power and FTP; none without power.
  const tss = num(a.trainingStressScore) ?? (np && ftp && time ? (time * np * np) / (ftp * ftp * 3600) * 100 : null);
  const type = typeOf(a.activityType?.typeKey);
  return {
    id: "garmin-" + a.activityId,
    garmin: true,
    name: a.activityName || null,
    type,
    trainer: type === "VirtualRide" || undefined,
    start_date_local: start,
    moving_time: time || null,
    elapsed_time: Math.round(num(a.duration) ?? time) || null,
    distance: num(a.distance),
    icu_training_load: tss != null ? Math.round(tss) : null,
    average_watts: num(a.averagePower),
    weighted_average_watts: np,
    average_heartrate: num(a.averageHR),
    max_heartrate: num(a.maxHR),
  };
}

const startMs = (a: any) => Date.parse(String(a.start_date_local || "").slice(0, 19) + "Z");
const near = (a: any, b: any) => Math.abs(startMs(a) - startMs(b)) <= 15 * 60e3;

// Intervals.icu's activities with Garmin's filled in: a stub takes the figures of the Garmin activity that started
// within 15 minutes of it (keeping its Intervals.icu id), and Garmin activities Intervals.icu doesn't list at all
// are added. Activities Intervals.icu returned in full are left as they are. Returns a new list.
export function fillActivities(acts: any, garmin: any) {
  const list = Array.isArray(acts) ? acts.map((a) => ({ ...a })) : [];
  if (!Array.isArray(garmin) || !garmin.length) return list;
  const used = new Set();
  for (const a of list) {
    const g = garmin.find((x) => !used.has(x) && near(a, x));
    if (!g) continue;
    used.add(g);
    if (!isStub(a)) continue;
    for (const [k, v] of Object.entries(g)) if (k !== "id" && v != null && (a[k] == null || k === "type")) a[k] = v;
    a.garmin = true;
  }
  for (const g of garmin) if (!used.has(g)) list.push({ ...g });
  return list.sort((a, b) => String(a.start_date_local).localeCompare(String(b.start_date_local)));
}

// Activity ids that only exist on Garmin (no Intervals.icu streams to read).
export const garminOnly = (id: any) => String(id || "").startsWith("garmin-");
