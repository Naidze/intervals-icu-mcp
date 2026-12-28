// Garmin-style readiness, for a rider who added their own Garmin Personal API key.
//
// Garmin's Personal API doesn't hand out Garmin's own Training Readiness, training status, recovery time, acute load
// or load focus (those paths answer 404). It does give the inputs Garmin builds them from: sleep, overnight HRV with
// its baseline, Body Battery, daily stress, VO2max, and each activity's training effect and load. Watts Next reads
// those (one call each) and works out the same kind of figures, marked as estimates. Each rider's key only ever
// reads their own data.
//
// garminSnapshot() reads and condenses; it's saved per day (KV watts:garmin:<date>) by the daily run and shown on
// Today (tiles) and the Readiness page. garminReadiness() turns a snapshot (+ check-in) into the readiness score.

import { garminGet } from "../garmin/api.js";
import { garminZones } from "./hrmodels.js";
import { garminFor } from "./account.js";
import { addDays } from "../util.js";
import { FEELINGS, SLEEP_LOW } from "./adapt.js";
import { sentSnapshot } from "./garminsent.js";
import { nightGap } from "./night.js";
import { getQuiet, putQuiet, steady } from "./kvquiet.js";
import type { Day, Env } from "../types.js";

const num = (v: any) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const round = (v: any, d = 0) => (v == null ? null : Math.round(v * 10 ** d) / 10 ** d);
const avg = (xs: any) => (xs.length ? xs.reduce((a: any, b: any) => a + b, 0) / xs.length : null);
const listOf = (x: any, ...keys: any) => {
  if (Array.isArray(x)) return x;
  for (const k of keys) if (Array.isArray(x?.[k])) return x[k];
  return x && typeof x === "object" && (x.calendarDate || x.date) ? [x] : [];
};
const dayOf = (r: any) => String(r?.calendarDate || r?.date || "").slice(0, 10);
// Garmin's GMT timestamps come as "2026-12-03T22:00:00.0" or "2026-12-03 16:55:12" (no zone).
const gmtMs = (s: any) => (s ? Date.parse(String(s).replace(" ", "T").replace(/\.\d+$/, "") + "Z") : NaN);

const snapKey = (day: Day) => "watts:garmin:" + day;
// Written only when Garmin's numbers changed: a fetch that brings the same data only moves `at` (kept in memory,
// kvquiet.ts), so opening Today or Readiness every few minutes costs no KV writes.
const SNAP_VOLATILE = ["at"];
export const getSnapshot = (env: Env, day: Day) => getQuiet(env, snapKey(day), SNAP_VOLATILE).catch(() => null);
/** Whether two snapshots say the same, whenever they were read. */
export const sameSnapshot = (a: any, b: any) => steady(a, SNAP_VOLATILE) === steady(b, SNAP_VOLATILE);
export const putSnapshot = (env: Env, day: Day, s: any) => putQuiet(env, snapKey(day), s, SNAP_VOLATILE, { expirationTtl: 14 * 86400 });

// Garmin's training effect for each activity, kept per day (KV watts:te:<date>) so day pages show it long after.
// Only today's and yesterday's are written on each run (older days were written while they were recent).
const teKey = (day: Day) => "watts:te:" + day;
export const getTE = (env: Env, day: Day) => env.USERS.get<any>(teKey(day), "json").catch(() => null);
export async function putTE(env: Env, snap: any) {
  if (!snap?.acts) return;
  for (const day of [addDays(snap.date, -1), snap.date]) {
    const list = snap.acts.filter((a: any) => a.day === day && (a.te != null || a.load != null)).map(({ id, name, type, startLocal, load, te, ate, label, teMsg, ateMsg }: any) => ({ id, name, type, startLocal, load, te, ate, label, teMsg, ateMsg }));
    if (!list.length) continue;
    const old = await getTE(env, day);
    if (JSON.stringify(old) !== JSON.stringify(list)) await env.USERS.put(teKey(day), JSON.stringify(list), { expirationTtl: 400 * 86400 }).catch(() => null);
  }
}
// The Garmin activity behind an Intervals.icu one: started within 15 minutes, else the same name that day, else
// (for a ride or run with no start time saved) that day's biggest load of the same sport.
const startMsLocal = (x: any) => Date.parse(String(x || "").slice(0, 19) + "Z");
export function teFor(list: any, { start = null, name = null, sport = null }: any = {}) {
  if (!Array.isArray(list) || !list.length) return null;
  if (start) {
    const t = startMsLocal(start);
    const near = list.filter((a) => Math.abs(startMsLocal(a.startLocal) - t) <= 15 * 60e3).sort((a, b) => Math.abs(startMsLocal(a.startLocal) - t) - Math.abs(startMsLocal(b.startLocal) - t));
    if (near.length) return near[0];
    return null;
  }
  const byName = name && list.find((a) => a.name && a.name === name);
  if (byName) return byName;
  if (sport) {
    const re = sport === "run" ? /run/ : /cycl|bik|ride/;
    return list.filter((a) => re.test(a.type || "")).sort((a, b) => (b.load || 0) - (a.load || 0))[0] || null;
  }
  return null;
}
// Which part of each activity's load counts as low aerobic, high aerobic or anaerobic (Garmin's load focus).
// The anaerobic share follows the anaerobic training effect; the aerobic rest goes by Garmin's label.
const HIGH_AEROBIC = new Set(["TEMPO", "LACTATE_THRESHOLD", "VO2MAX"]);
const ANAEROBIC = new Set(["ANAEROBIC_CAPACITY", "SPRINT"]);
export function focusSplit(a: any) {
  const load = num(a.load) || 0;
  if (!load) return { low: 0, high: 0, anaer: 0 };
  const ae = num(a.te) || 0, an = num(a.ate) || 0;
  let anShare = ae + an > 0 ? an / (ae + an) : 0;
  if (ANAEROBIC.has(a.label)) anShare = Math.max(anShare, 0.6);
  const aer = load * (1 - anShare);
  return HIGH_AEROBIC.has(a.label) || ANAEROBIC.has(a.label) ? { low: 0, high: aer, anaer: load * anShare } : { low: aer, high: 0, anaer: load * anShare };
}
// Rough Garmin-style targets for the 4-week split (share of the total).
export const FOCUS_TARGET: Record<string, number[]> = { low: [0.3, 0.55], high: [0.25, 0.45], anaer: [0.08, 0.2] };

// Acute load: Garmin's is a 7-day weighted sum of activity loads. Each day's loads fade with a 7-day time constant,
// scaled so a steady week sums to about the same as the plain 7-day total.
const ACUTE_TAU = 7;
export function acuteOn(day: Day, acts: any) {
  let s = 0;
  for (const a of acts) {
    const age = (Date.parse(day + "T12:00:00Z") - Date.parse(a.day + "T12:00:00Z")) / 864e5;
    if (age < 0 || age > 27) continue;
    s += (a.load || 0) * Math.exp(-age / ACUTE_TAU);
  }
  return s * (1 - Math.exp(-1 / ACUTE_TAU)) * ACUTE_TAU;
}
// Chronic load (4-week weekly average) → the optimal acute range, like Garmin's 0.8-1.5 of the long-term load.
export function chronicOn(day: Day, acts: any) {
  const from = addDays(day, -27);
  const total = acts.filter((a: any) => a.day >= from && a.day <= day).reduce((t: any, a: any) => t + (a.load || 0), 0);
  return total / 4;
}

// Hours of recovery still left, from the hard sessions in the last 4 days: each training effect sets a recovery
// time (TE 2 ≈ 14 h, 3 ≈ 31 h, 4 ≈ 56 h, 5 = 87 h), counting down from the activity's end.
export function recoveryLeft(acts: any, nowMs: number) {
  let best = 0, after = null;
  for (const a of acts) {
    const end = num(a.end);
    if (end == null || nowMs - end > 4 * 864e5 || end > nowMs) continue;
    const te = Math.max(num(a.te) || 0, num(a.ate) || 0);
    const need = Math.min(96, 3.5 * te * te);
    const left = need - (nowMs - end) / 36e5;
    if (left > best) {
      best = left;
      after = a.name || null;
    }
  }
  return { hours: Math.round(best), after: best > 0 ? after : null };
}

// Garmin-style training status from VO2max trend and acute vs chronic load.
export function trainingStatus(acute: number, chronic: number, vo2: any) {
  if (!chronic && !acute) return null;
  const ratio = chronic ? acute / chronic : 2;
  const pts = (vo2 || []).filter((p: any) => p[1] != null);
  const trend = pts.length >= 2 ? pts[pts.length - 1][1] - pts[0][1] : 0;
  if (ratio > 1.5) return { key: "overreaching", label: "Overreaching", text: "Load well above your usual: plan some easier days." };
  if (ratio < 0.8) return trend < 0 ? { key: "detraining", label: "Detraining", text: "Load is low and fitness is slipping." } : { key: "recovery", label: "Recovery", text: "Lighter load lets you recover." };
  if (trend > 0) return { key: "productive", label: "Productive", text: "Fitness is rising with your load." };
  if (trend < 0) return { key: "unproductive", label: "Unproductive", text: "Load is normal but fitness is dropping: check recovery." };
  return { key: "maintaining", label: "Maintaining", text: "Load keeps your fitness where it is." };
}

// The report's last reading can sit a little before the wake-up; further off, the night isn't all there yet.
const WAKE_SLACK = 45 * 60e3;
// Body Battery from Garmin's daily reports (yesterday's and today's), see garminSnapshot. Exported for previews.
// wake: when last night's sleep ended (ms), from the sleep record. While the watch is still syncing, sleep can be in
// before Body Battery, whose report then holds little more than midnight's level. That isn't the morning's peak, so
// `high` stays null until a reading from about the wake-up is in.
export function bbWindow(bbRep: any, today: Day, wake: number | null = null) {
  const reps = listOf(bbRep).filter((r) => Array.isArray(r?.bodyBatteryValuesArray));
  const pts = reps.flatMap((r) => r.bodyBatteryValuesArray).filter((p) => Array.isArray(p) && num(p[0]) != null && num(p[1]) != null).sort((a, b) => a[0] - b[0]);
  const todayRep = reps.find((r) => dayOf(r) === today);
  const offMs = (() => {
    const r = todayRep || reps[0];
    const d = gmtMs(r?.startTimestampLocal) - gmtMs(r?.startTimestampGMT);
    return Number.isFinite(d) ? d : 0;
  })();
  if (!pts.length) return { offMs, bb: null };
  const end = pts[pts.length - 1][0], start = end - 24 * 36e5;
  const keep: number[][] = [];
  const before = pts.filter((p) => p[0] < start).pop(), after = pts.find((p) => p[0] >= start);
  if (before && after && after[0] > start) keep.push([0, Math.round(before[1] + ((after[1] - before[1]) * (start - before[0])) / (after[0] - before[0]))]);
  let lastT = -Infinity;
  for (const p of pts) if (p[0] >= start && (p[0] - lastT >= 3 * 60e3 || p === pts[pts.length - 1])) keep.push([Math.round((p[0] - start) / 60e3), p[1]]), (lastT = p[0]);
  const sleepEv = (todayRep?.bodyBatteryActivityEvent || []).find((e: any) => e.eventType === "SLEEP");
  const sl0 = gmtMs(sleepEv?.eventStartTimeGmt), sl1 = sl0 + (num(sleepEv?.durationInMilliseconds) || 0);
  const todays = pts.filter((p) => p[0] + offMs >= Date.parse(today + "T00:00:00Z"));
  const woke = wake ?? (sl1 > sl0 ? sl1 : null);
  const whole = todays.length > 0 && (woke == null || pts[pts.length - 1][0] >= woke - WAKE_SLACK);
  const seen = new Set();
  const ev = reps
    .flatMap((r) => (Array.isArray(r.bodyBatteryActivityEvent) ? r.bodyBatteryActivityEvent : []))
    .map((e: any) => {
      const s0 = gmtMs(e?.eventStartTimeGmt), s1 = s0 + (num(e?.durationInMilliseconds) || 0);
      return [String(e?.eventType || "").toLowerCase(), Math.round((s0 - start) / 60e3), Math.round((s1 - start) / 60e3), num(e?.bodyBatteryImpact)];
    })
    .filter((e: any[]) => e[0] && Number.isFinite(e[1]) && e[2] > Math.max(0, e[1]) && e[1] < 1440 && !seen.has(e[0] + e[1]) && seen.add(e[0] + e[1]))
    .sort((a: any[], b: any[]) => a[1] - b[1]);
  const bb = {
    start: start + offMs, // local time of the first point, as ms "in UTC" (for hour labels)
    points: keep,
    now: pts[pts.length - 1][1],
    high: whole ? Math.max(...todays.map((p) => p[1])) : null,
    low: Math.min(...keep.map((p) => p[1])),
    overnight: num(sleepEv?.bodyBatteryImpact),
    sleep: Number.isFinite(sl0) && sl1 > sl0 ? [Math.round((sl0 - start) / 60e3), Math.round((sl1 - start) / 60e3)] : null,
    ev,
    edge: keep.length > 0 && keep[0][0] === 0 && !!before && !!after && after[0] > start, // first point is worked out at the window's edge
  };
  return { offMs, bb };
}

// Read and condense everything for `today` (the rider's local date). Each call fails on its own; a snapshot with
// nothing in it is null.
export async function garminSnapshot(env: Env, rider: any, today: Day, timed = (p: any, f: any) => p.catch(() => f)) {
  const g = garminFor(rider);
  if (!g) return rider?.garminLink ? sentSnapshot(env, rider, today, timed) : null;
  const get = (path: string) => timed(garminGet(env, g, path), null);
  const [bbRep, sleeps, hrvRes, stressRes, actList, maxmet, zones, hrDay, sums] = await Promise.all([
    get(`/wellness-service/wellness/bodyBattery/reports/daily?startDate=${addDays(today, -1)}&endDate=${today}`),
    get(`/sleep-service/sleep/dailySleepSummariesByDate?startDate=${addDays(today, -6)}&endDate=${today}`),
    get(`/hrv-service/hrv/daily/${addDays(today, -27)}/${today}`),
    get(`/usersummary-service/stats/stress/daily/${addDays(today, -13)}/${today}`),
    get(`/activitylist-service/activities/search/activities?start=0&limit=100&startDate=${addDays(today, -55)}&endDate=${today}`),
    get(`/metrics-service/metrics/maxmet/daily/${addDays(today, -59)}/${today}`),
    get(`/biometric-service/heartRateZones/v2`),
    get(`/wellness-service/wellness/dailyHeartRate?date=${today}`),
    get(`/usersummary-service/v2/dailysummaries?startDate=${addDays(today, -27)}&endDate=${today}`),
  ]);
  const now = Date.now();
  const out: any = { date: today, at: new Date(now).toISOString() };

  // Body Battery: the last 24 h as [minutes from start, level], the night's charge and the day's figures. Garmin's
  // Personal API gives only its key points (about 6 a day: midnight, wake, peaks, turns, latest; the dense curve
  // in Garmin's app isn't shared), so every point of yesterday's and today's reports inside the window is kept, and
  // the line starts at the window's edge from yesterday's points either side of it. Garmin's events (sleep, workouts,
  // stress, rest) with their charge or drain explain each rise and drop: ev = [kind, start, end, impact].
  const sleepRec = listOf(sleeps, "data", "dailySleepSummaries", "sleepSummaries").find((s) => dayOf(s) === today);
  const wake = num(sleepRec?.sleepEndTimestampGMT) ?? gmtMs(sleepRec?.sleepEndTimestampGMT);
  const { offMs, bb: bbOut } = bbWindow(bbRep, today, Number.isFinite(wake) ? wake : null);
  if (bbOut) out.bb = bbOut;

  // Sleep: last night's stages and score, and the last 7 nights.
  const nights = listOf(sleeps, "data", "dailySleepSummaries", "sleepSummaries")
    .map((s) => ({
      d: dayOf(s),
      score: num(s.sleepScores?.overall?.value) ?? num(s.sleepScore),
      quality: s.sleepScores?.overall?.qualifierKey || null,
      deep: Math.round((num(s.deepSleepSeconds) || 0) / 60),
      light: Math.round((num(s.lightSleepSeconds) || 0) / 60),
      rem: Math.round((num(s.remSleepSeconds) || 0) / 60),
      awake: Math.round((num(s.awakeSleepSeconds) || 0) / 60),
      secs: num(s.sleepTimeSeconds),
      need: num(s.sleepNeed?.actual),
    }))
    .filter((n) => n.d && n.secs! > 0)
    .sort((a, b) => a.d.localeCompare(b.d));
  if (nights.length) {
    const last = nights[nights.length - 1];
    out.sleep = { ...last, lastNight: last.d === today, nights };
  }

  // HRV: last night's average against Garmin's baseline, and 4 weeks of nights.
  const hs = listOf(hrvRes, "hrvSummaries").filter((h) => num(h.lastNightAvg)! > 0).sort((a, b) => dayOf(a).localeCompare(dayOf(b)));
  if (hs.length) {
    const h = hs[hs.length - 1];
    out.hrv = {
      d: dayOf(h),
      last: num(h.lastNightAvg),
      week: num(h.weeklyAvg),
      lo: num(h.baseline?.balancedLow),
      hi: num(h.baseline?.balancedUpper),
      status: hrvStatus(h) ? h.status : null,
      nights: hs.map((x) => [dayOf(x), num(x.lastNightAvg), num(x.weeklyAvg)]),
    };
  }

  // Stress: each day's average and a 3-day rolling average.
  const st = listOf(stressRes)
    .map((s): [string, number] => [dayOf(s), (num(s.values?.overallStressLevel) ?? num(s.overallStressLevel))!])
    .filter((x) => x[0] && x[1] != null && x[1] >= 0)
    .sort((a, b) => a[0].localeCompare(b[0]));
  if (st.length) {
    const days = st.map((x, i) => {
      const w = st.slice(Math.max(0, i - 2), i + 1).map((y) => y[1]);
      return [x[0], x[1], round(avg(w), 1)];
    });
    out.stress = { days, roll: days[days.length - 1][2] };
  }

  // Activities: Garmin's load and training effect each (the last 8 weeks).
  const acts = (Array.isArray(actList) ? actList : [])
    .map((a) => {
      const st = gmtMs(a.startTimeGMT);
      return {
        id: a.activityId,
        name: a.activityName || null,
        type: a.activityType?.typeKey || null,
        day: String(a.startTimeLocal || "").slice(0, 10),
        startLocal: String(a.startTimeLocal || "").replace(" ", "T").slice(0, 19),
        end: Number.isFinite(st) ? st + (num(a.duration) || 0) * 1000 : null,
        load: num(a.activityTrainingLoad),
        te: num(a.aerobicTrainingEffect),
        ate: num(a.anaerobicTrainingEffect),
        label: a.trainingEffectLabel || null,
        teMsg: a.aerobicTrainingEffectMessage || null,
        ateMsg: a.anaerobicTrainingEffectMessage || null,
      };
    })
    .filter((a) => /^\d{4}-\d{2}-\d{2}$/.test(a.day));
  if (acts.length) {
    const days = Array.from({ length: 28 }, (_, i) => addDays(today, i - 27));
    const series = days.map((d) => [d, Math.round(acuteOn(d, acts))]);
    const chronic = chronicOn(today, acts);
    const acute = series[series.length - 1][1];
    const from = addDays(today, -27);
    const f = acts.filter((a) => a.day >= from).map(focusSplit).reduce((t, x) => ({ low: t.low + x.low, high: t.high + x.high, anaer: t.anaer + x.anaer }), { low: 0, high: 0, anaer: 0 });
    out.load = {
      acute,
      lo: Math.round(chronic * 0.8),
      hi: Math.round(chronic * 1.5),
      days: series,
      focus: { low: Math.round(f.low), high: Math.round(f.high), anaer: Math.round(f.anaer) },
    };
    out.recovery = recoveryLeft(acts, now);
    // Activities inside the Body Battery window, as [start, end] minutes.
    if (out.bb) {
      const t0 = out.bb.start - offMs;
      out.bb.acts = acts
        .filter((a) => a.end && a.end > t0)
        .map((a) => {
          const st = gmtMs(actList.find((x: any) => x.activityId === a.id)?.startTimeGMT);
          return [Math.round((st - t0) / 60e3), Math.round((a.end! - t0) / 60e3)];
        })
        .filter((m) => Number.isFinite(m[0]) && m[1] > 0);
    }
    // The last week's activities, for training effect on the day pages.
    out.acts = acts.filter((a) => a.day >= addDays(today, -7)).map(({ end, ...a }) => a);
  }

  // VO2max (bike, else running) over the last 2 months.
  const vo2 = listOf(maxmet)
    .map((m) => {
      const c = m?.cycling || null, r = m?.generic || m?.running || null;
      return { d: String(c?.calendarDate || r?.calendarDate || "").slice(0, 10), bike: num(c?.vo2MaxPreciseValue) ?? num(c?.vo2MaxValue), run: num(r?.vo2MaxPreciseValue) ?? num(r?.vo2MaxValue) };
    })
    .filter((v) => v.d && (v.bike != null || v.run != null))
    .sort((a, b) => a.d.localeCompare(b.d));
  if (vo2.length) {
    const bike = vo2.filter((v) => v.bike != null).map((v) => [v.d, v.bike]);
    const run = vo2.filter((v) => v.run != null).map((v) => [v.d, v.run]);
    out.vo2 = { bike: bike.length ? bike[bike.length - 1][1] : null, run: run.length ? run[run.length - 1][1] : null, trend: (bike.length ? bike : run).slice(-12) };
  }
  if (out.load) {
    const trend = (out.vo2?.trend || []).filter((p: any[]) => p[0] >= addDays(today, -27));
    out.status = trainingStatus(out.load.acute, Math.max(1, (out.load.lo + out.load.hi) / 2.3), trend);
  }

  // Heart-rate zones and LTHR (Garmin's cycling zones, else the default ones).
  const z = Array.isArray(zones) ? zones.find((x) => x.sport === "CYCLING") || zones.find((x) => x.sport === "DEFAULT") || zones[0] : null;
  if (z && num(z.lactateThresholdHeartRateUsed)) {
    out.hr = { lthr: num(z.lactateThresholdHeartRateUsed), max: num(z.maxHeartRateUsed), rest: num(z.restingHeartRateUsed), zones: garminZones(zones), floors: [1, 2, 3, 4, 5].map((i) => num(z[`zone${i}Floor`])) };
  }

  // FTP: Garmin keeps it on each ride recorded on a Garmin device with power (the activity's summary, not the list),
  // so it's read from the latest such ride, once per ride (KV watts:gftp). Rides from apps (Zwift, TrainingPeaks
  // Virtual) don't carry it.
  const ftp = await garminFtp(env, listOf(actList, "activityList"), (id: any) => get(`/activity-service/activity/${id}`)).catch(() => null);
  if (ftp) out.ftp = ftp;

  // Resting HR: each day's (Garmin's daily summary), its 7-day rolling average and the norm (the 4 weeks before).
  const rh = listOf(sums, "data")
    .map((x): [string, number] => [dayOf(x), num(x?.heartRate?.restingValue)!])
    .filter((x) => x[0] && x[1] > 0)
    .sort((a, b) => a[0].localeCompare(b[0]));
  if (rh.length) {
    const last = rh[rh.length - 1];
    const prior = rh.filter((x) => x[0] < last[0]).map((x) => x[1]);
    out.rhr = {
      d: last[0],
      now: last[1],
      norm: prior.length >= 3 ? Math.round(avg(prior)!) : null,
      days: rh.map((x, i) => [x[0], x[1], round(avg(rh.slice(Math.max(0, i - 6), i + 1).map((y) => y[1])), 1)]),
    };
  }

  // Last night's heart-rate record: a watch that stopped recording (night.ts). Not kept when the night is whole.
  if (hrDay?.startTimestampGMT) {
    const ends = [wake, out.bb?.sleep ? out.bb.start - offMs + out.bb.sleep[1] * 60e3 : NaN].filter((t) => Number.isFinite(t) && t > 0);
    const night = nightGap(hrDay, now, ends.length ? Math.max(...ends) : null);
    if (night) out.night = night;
  }

  const has = ["bb", "sleep", "hrv", "rhr", "stress", "load", "vo2", "night"].some((k) => out[k]);
  return has ? out : null;
}

const FTP_KEY = "watts:gftp";
const isGarminPowerRide = (a: any) =>
  (a?.activityType?.parentTypeId === 2 || /bik|cycl|ride/i.test(a?.activityType?.typeKey || "")) && String(a?.manufacturer || "").toUpperCase() === "GARMIN" && num(a?.normPower) != null;
// { w, d, id }: the FTP Garmin had on the rider's latest Garmin-recorded power ride (d = its date), or the one kept
// from an earlier ride when none is in the list.
export async function garminFtp(env: Env, acts: any, detail: any) {
  const saved = await env.USERS.get<any>(FTP_KEY, "json").catch(() => null);
  const ride = acts.filter(isGarminPowerRide).sort((a: any, b: any) => String(b.startTimeLocal || "").localeCompare(String(a.startTimeLocal || "")))[0];
  if (!ride || String(ride.activityId) === String(saved?.id)) return saved?.w ? saved : null;
  const w = num((await detail(ride.activityId))?.summaryDTO?.functionalThresholdPower);
  if (!w || w < 50 || w > 600) return saved?.w ? saved : null;
  const out = { w: Math.round(w), d: String(ride.startTimeLocal || "").slice(0, 10), id: String(ride.activityId) };
  await env.USERS.put(FTP_KEY, JSON.stringify(out), { expirationTtl: 400 * 86400 }).catch(() => null);
  return out;
}

// Garmin's HRV status in lower case ("balanced", "unbalanced", "low", "poor"), or "" when it has none. Garmin sends
// "NONE" when it has too few recent nights for a status (after days without the watch), which is no status at all.
export const hrvStatus = (h: any) => {
  const s = String(h?.status || "").toLowerCase().replace(/_/g, " ");
  return s === "none" || s === "no status" ? "" : s;
};

// How last night's HRV reads today: { text, tone }, or null when there's nothing to judge it by. Garmin's status
// describes the 7-day average, so it stays "balanced" through one very low night. The night itself comes first here:
// outside the baseline it says so, and only a night inside it takes Garmin's status (a low week still counts then).
export const hrvVerdict = (h: any): { text: string; tone: "good" | "bad" | "" } | null => {
  if (h?.last == null) return null;
  if (h.lo && h.last < h.lo) return { text: "below your baseline", tone: "bad" };
  const st = hrvStatus(h);
  if (st && st !== "balanced") return { text: `7-day average ${st}`, tone: "bad" };
  if (h.hi && h.last > h.hi) return { text: "above your baseline", tone: "" };
  return st ? { text: st, tone: "good" } : null;
};

/** A 3-day stress average above this counts against readiness, and its dot says so. */
export const STRESS_HIGH = 35;

// Garmin-style readiness 0-100 from a snapshot: sleep score, sleep history, HRV, recovery time, acute load
// and stress history, like Garmin's own factors. Needs at least two of sleep, HRV and Body Battery from last night
// (else null and Watts Next's own readiness is used). Check-in and sick/injured work as in readiness() (adapt.js).
// skipNight: last night is left out (night.ts): its sleep, HRV and Body Battery charge don't count, and the score
// rests on the earlier nights, recovery time, load and stress.
export function garminReadiness(snap: any, checkin: any = null, { skipNight = false } = {}) {
  if (!snap) return null;
  const today = snap.date;
  const fresh = (d: Day) => d && d >= addDays(today, -1);
  const sleepOk = !skipNight && snap.sleep?.lastNight && snap.sleep.score != null;
  const hrvOk = !skipNight && snap.hrv && fresh(snap.hrv.d) && snap.hrv.last != null;
  const bbOk = !skipNight && snap.bb && snap.bb.high != null;
  if (!skipNight && [sleepOk, hrvOk, bbOk].filter(Boolean).length < 2) return null;
  if (skipNight && snap.recovery?.hours == null && !snap.load && snap.stress?.roll == null) return null;

  const parts = []; // [weight, 0-100, reason text, delta-ish sign]
  const reasons = [];
  const why = (good: boolean, text: string) => reasons.push({ delta: good ? 1 : -1, text });
  if (sleepOk) {
    const s = snap.sleep.score;
    parts.push([0.25, s]);
    if (s < SLEEP_LOW) why(false, `sleep score ${s}`);
    else if (s >= 85) why(true, `sleep score ${s}`);
  }
  const hist = (snap.sleep?.nights || []).filter((n: any) => !skipNight || n.d !== today).slice(-3).map((n: any) => n.score).filter((v: any) => v != null);
  if (hist.length >= 2) {
    const h = avg(hist);
    parts.push([0.1, h]);
    if (h! < SLEEP_LOW) why(false, `poor sleep the last ${hist.length} nights`);
  }
  if (hrvOk) {
    const { last, week, lo, hi } = snap.hrv;
    // Last night and the 7-day average against the baseline, whichever is worse: one bad night counts today, and a
    // good night doesn't hide a low week.
    const against = (v: number) => (v < lo ? Math.max(15, 60 - ((lo - v) / lo) * 200) : v > hi ? 70 : 70 + Math.min(30, ((v - lo) / Math.max(1, hi - lo)) * 40));
    parts.push([0.2, lo && hi ? Math.min(against(last), against(week ?? last)) : 75]);
    const v = hrvVerdict(snap.hrv);
    if (v?.tone) why(v.tone === "good", `HRV ${last} ms, ${v.text}`);
  }
  if (bbOk) {
    const b = snap.bb.high;
    parts.push([0.1, b]);
    if (b < 40) why(false, `Body Battery only reached ${b}`);
    else if (b >= 80) why(true, `Body Battery ${b}`);
  }
  const rec = snap.recovery?.hours;
  if (rec != null) {
    const s = Math.max(0, 100 - rec * 1.6);
    parts.push([0.15, s]);
    if (rec >= 24) why(false, `${rec} h of recovery left`);
  }
  if (snap.load && snap.load.hi > 0) {
    const { acute, lo, hi } = snap.load;
    const s = acute > hi ? Math.max(10, 70 - ((acute - hi) / hi) * 150) : acute < lo ? 85 : 80;
    parts.push([0.12, s]);
    if (acute > hi) why(false, `acute load ${acute}, above your optimal ${lo}–${hi}`);
  }
  if (snap.stress?.roll != null) {
    const r = snap.stress.roll;
    parts.push([0.08, r <= 25 ? 90 : r <= STRESS_HIGH ? 70 : r <= 50 ? 45 : 25]);
    if (r > STRESS_HIGH) why(false, `stress ${Math.round(r)} on average the last 3 days`);
  }
  const wsum = parts.reduce((t, p) => t + p[0], 0);
  let score = parts.reduce((t, p) => t + p[0] * p[1], 0) / wsum;

  if (checkin) {
    const f = Number(checkin.feel);
    const d = { 5: 8, 4: 3, 3: 0, 2: -15, 1: -30 }[f];
    if (d) {
      score += d;
      reasons.push({ delta: d, text: `you feel ${FEELINGS[f].toLowerCase()}` });
    }
    if (checkin.sick) {
      score -= 60;
      reasons.push({ delta: -60, text: "you're sick or injured" });
    }
  }
  score = Math.max(0, Math.min(100, Math.round(score)));
  const band = checkin?.sick ? "rest" : score >= 65 ? "go" : score >= 45 ? "ease" : "rest";
  return { score, band, reasons, hasData: true };
}
