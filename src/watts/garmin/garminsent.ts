// What Garmin sent for a rider who signed in at Garmin (garminpush.ts), in the shapes the rest works with: garminDays and
// garminActivities (garminfill.ts) and garminSnapshot (garminready.ts).
//
// Garmin sends only what's new, so nights and resting heart rates from before the connection come
// from Intervals.icu. HRV comes without Garmin's baseline or status: the usual range is worked out here (hrv.ts).
// There's no training load, training effect, recovery time, FTP or heart rate zones; form (fitness minus fatigue) comes
// from Intervals.icu.

import { intervals } from "../../intervals/api.js";
import { addDays } from "../../util.js";
import { HRV_DAYS, hrvOf, olderHrv } from "../readiness/hrv.js";
import { debtFrom, learnedTarget } from "../readiness/sleep-debt.js";
import { formOf } from "../readiness/icuready.js";
import { nightGap } from "../readiness/night.js";
import { typeOf } from "../workouts/activitytype.js";
import type { Day, Env } from "../../types.js";

export const dayKey = (d: Day) => "watts:gday:" + d;
const WAKE_SLACK = 45 * 60; // the last reading can sit a little before the wake-up, in seconds
const NORM_MIN = 3;
const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const r1 = (v: number) => Math.round(v * 10) / 10;
const mins = (s: any) => Math.round((s || 0) / 60);

/** The days Garmin sent something for, oldest first: [date, record]. One database query. */
async function sentRecords(env: Env, oldest: Day, newest: Day): Promise<[Day, any][]> {
  const days: Day[] = [];
  for (let d = oldest; d <= newest; d = addDays(d, 1)) days.push(d);
  const recs = await Promise.all(days.map((d) => env.USERS.get<any>(dayKey(d), "json")));
  return days.map((d, i): [Day, any] => [d, recs[i]]).filter((x) => x[1]);
}

// Garmin works the resting heart rate out from the lowest stretch of the day so far. The watch can sync in the middle of
// the night, and the value from then is often too high: it counts once the day's summary reaches the wake-up (06:00
// when no sleep is in).
const MORNING = 6 * 3600;
export function earlyRestingHR(r: any): boolean {
  const d = r?.daily,
    upTo = d?.worn?.at(-1)?.[1] ?? d?.secs;
  if (!d?.restingHR || d.start == null || upTo == null) return false;
  const s = r.sleep,
    wake = s?.start && s.secs ? s.start + s.secs + (s.awake || 0) - WAKE_SLACK : d.start + MORNING;
  return d.start + upTo < wake;
}

/** As garminDays, HRV included. */
export async function sentDays(env: Env, oldest: Day, newest: Day) {
  const out: Record<string, any> = {};
  for (const [d, r] of await sentRecords(env, oldest, newest)) {
    const early = earlyRestingHR(r);
    const x = {
      bodyBattery: r.stress?.bbHigh,
      sleepScore: r.sleep?.score,
      sleepSecs: r.sleep?.secs,
      restingHR: early ? undefined : r.daily?.restingHR,
      hrv: r.hrv?.avg,
      earlyHR: early || undefined,
    };
    const has = Object.entries(x).filter(([, v]) => v != null);
    if (has.length) out[d] = Object.fromEntries(has);
  }
  return Object.keys(out).length ? out : null;
}

const actsOf = (recs: [Day, any][]): any[] => recs.flatMap(([, r]) => Object.values(r.acts || {}));

/** As garminActivities: in the shape of Intervals.icu's. */
export async function sentActivities(env: Env, oldest: Day, newest: Day) {
  return actsOf(await sentRecords(env, oldest, newest)).map((a) => {
    const type = typeOf(String(a.type || "").toLowerCase());
    return {
      id: "garmin-" + a.id,
      garmin: true,
      sent: true, // kept with what's worked out from it (garminplan.ts)
      device: a.device || undefined, // shown with it (garmincredit.tsx)
      name: a.name || null,
      type,
      trainer: type === "VirtualRide" || undefined,
      start_date_local: a.startLocal,
      moving_time: a.secs || null,
      elapsed_time: a.secs || null,
      distance: a.distance ?? null,
      icu_training_load: null,
      average_heartrate: a.avgHR || null,
      max_heartrate: a.maxHR || null,
    };
  });
}

// Use only observations near both sleep boundaries. Never infer a recharge from a long gap.
export function nightSignals(recs: [Day, any][], day: Day) {
  const sleep = recs.find(([d]) => d === day)?.[1].sleep;
  if (!sleep?.start || !(sleep.secs > 0)) return null;
  const start = sleep.start,
    end = start + sleep.secs + (sleep.awake || 0);
  const span = recs.filter(([d]) => d >= addDays(day, -1) && d <= day);
  const pts: [number, number][] = span.flatMap(([, r]) => r.stress?.pts ?? []);
  const nearby = (t: number) => {
    const p = pts.reduce<[number, number] | null>(
      (best, x) => (!best || Math.abs(x[0] - t) < Math.abs(best[0] - t) ? x : best),
      null,
    );
    return p && Math.abs(p[0] - t) <= WAKE_SLACK ? p[1] : null;
  };
  const bed = nearby(start),
    wake = nearby(end);
  const readings: [number, number][] = span.flatMap(([, r]) => r.stress?.readings ?? []);
  const values = readings.filter(([t]) => t >= start && t <= end).map(([, v]) => v);
  // Require at least half the expected quarter-hour samples.
  const stress = values.length >= Math.max(4, (end - start) / 1800) ? r1(avg(values)) : null;
  return { day, wake, recharge: bed != null && wake != null ? wake - bed : null, stress };
}

// Body Battery over the last 24 hours, as [minutes from start, level]; start and the hours are the rider's local time.
function battery(recs: [Day, any][], today: Day, sleep: any) {
  const last2 = recs.filter(([d, r]) => d >= addDays(today, -1) && r.stress?.pts?.length),
    pts: [number, number][] = last2.flatMap(([, r]) => r.stress.pts);
  if (!pts.length) return null;
  const off = last2.at(-1)![1].stress.off || 0,
    end = pts.at(-1)![0],
    start = end - 86400,
    inside = pts.filter((p) => p[0] >= start);
  const at = (t: number) => Math.round((t - start) / 60);
  const todays = recs.find(([d]) => d === today)?.[1].stress;
  const night = sleep?.start ? [sleep.start, sleep.start + (sleep.secs || 0) + (sleep.awake || 0)] : null;
  const whole = !!todays && (!night || end >= night[1] - WAKE_SLACK);
  const level = (t: number) => inside.reduce((best, p) => (Math.abs(p[0] - t) < Math.abs(best[0] - t) ? p : best))[1];
  return {
    start: (start + off) * 1000,
    points: inside.map((p) => [at(p[0]), p[1]]),
    now: pts.at(-1)![1],
    high: whole ? todays.bbHigh : null,
    wake: whole && night && night[1] >= start ? level(night[1]) : null,
    low: Math.min(...inside.map((p) => p[1])),
    overnight: whole && night && night[0] >= start ? level(night[1]) - level(night[0]) : null,
    sleep: night && night[1] > start ? [at(night[0]), at(night[1])] : null,
    ev: [],
    acts: actsOf(recs)
      .filter((a) => a.start + (a.secs || 0) > start && a.start < end)
      .map((a) => [at(a.start), at(a.start + (a.secs || 0)), a.type, a.name]),
  };
}

// Each day's value with its 7-day average, and the norm from the days before the last.
function series(rows: [Day, number][]) {
  if (!rows.length) return null;
  const last = rows.at(-1)!,
    prior = rows.slice(0, -1).map((x) => x[1]);
  return {
    d: last[0],
    now: Math.round(last[1]),
    norm: prior.length >= NORM_MIN ? avg(prior) : null,
    days: rows.map((x, i): [Day, number, number] => [
      x[0],
      x[1],
      r1(
        avg(
          rows
            .slice(0, i + 1)
            .filter((y) => y[0] > addDays(x[0], -7))
            .map((y) => y[1]),
        ),
      ),
    ]),
  };
}

// The stretches with a heart rate (garminpush.ts), as readings for nightGap: one at each end, and every half hour between.
const wornDay = (d: any) => ({
  start: d.start * 1000,
  off: (d.off || 0) * 1000,
  times: d.worn.flatMap(([a, b]: number[]) =>
    [...Array.from({ length: Math.ceil((b - a) / 1800) }, (_, i) => a + i * 1800), b].map((s) => (d.start + s) * 1000),
  ),
});

/** Everything for `today`, condensed. Null until Garmin has sent something for today or yesterday. */
export async function sentSnapshot(env: Env, rider: any, today: Day, timed = (p: any, f: any) => p.catch(() => f)) {
  const from = addDays(today, -27),
    hrvFrom = addDays(today, 1 - HRV_DAYS);
  const [recs, wellness] = await Promise.all([
    sentRecords(env, from, today),
    timed(intervals(rider.cred, `/athlete/0/wellness?oldest=${hrvFrom}&newest=${today}`), null),
  ]);
  if (!recs.some(([d]) => d >= addDays(today, -1))) return null;
  const garmin = new Map(recs),
    all = (Array.isArray(wellness) ? wellness : []).filter((x) => x?.id && x.id <= today),
    icu = new Map<Day, any>(all.filter((x) => x.id >= from).map((x): [Day, any] => [x.id, x]));
  const days = [...new Set([...icu.keys(), ...garmin.keys()])].sort();
  const values = (of: (g: any) => any, field: string) =>
    days.map((d): [Day, number] => [d, of(garmin.get(d)) || icu.get(d)?.[field]]).filter((x) => x[1] > 0);
  const out: any = { date: today, at: new Date().toISOString() };

  const history = days
    .map((d) => {
      const s = garmin.get(d)?.sleep,
        w = icu.get(d);
      if (s?.secs)
        return {
          d,
          napSecs: s?.napSecs,
          score: s.score ?? w?.sleepScore ?? null,
          quality: null,
          deep: mins(s.deep),
          light: mins(s.light),
          rem: mins(s.rem),
          awake: mins(s.awake),
          secs: s.secs,
          need: null,
        };
      return {
        d,
        napSecs: s?.napSecs,
        score: w?.sleepScore ?? null,
        quality: null,
        secs: w?.sleepSecs || 0,
        need: null,
      }; // no stages: how long it was is all there is
    })
    .filter((n) => n.secs > 0);
  const nights = history.filter((n) => n.d >= addDays(today, -6));
  if (nights.length)
    out.sleep = {
      ...nights.at(-1)!,
      lastNight: nights.at(-1)!.d === today,
      nights,
      month: [
        ...all
          .filter((x) => x.id >= debtFrom(today) && x.id < from && x.sleepSecs > 0)
          .map((x) => ({ d: x.id, secs: x.sleepSecs })),
        ...history.map(({ d, secs, napSecs }) => ({ d, secs, napSecs })),
      ],
    };

  out.recoveryNights = [3, 2, 1, 0].map((n) => nightSignals(recs, addDays(today, -n))).filter(Boolean);
  const bb = battery(recs, today, garmin.get(today)?.sleep);
  if (bb) out.bb = bb;

  // The ranges need more nights than the four weeks shown: the older ones are Intervals.icu's.
  const hrv = hrvOf(
    values((g) => g?.hrv?.avg, "hrv"),
    olderHrv(all, from),
  );
  if (out.sleep && hrv) out.sleep.learned = learnedTarget(history, hrv.days, today);
  if (hrv)
    out.hrv = { d: hrv.d, last: hrv.last, week: hrv.week, lo: hrv.lo, hi: hrv.hi, status: null, nights: hrv.days };

  const early = earlyRestingHR(garmin.get(today)); // Intervals.icu has the same early value then
  const rhr = series(values((g) => g?.daily?.restingHR, "restingHR").filter(([d]) => d !== today || !early));
  if (rhr) out.rhr = { d: rhr.d, now: rhr.now, norm: rhr.norm && Math.round(rhr.norm), days: rhr.days };

  const st = recs
    .filter(([d, r]) => d >= addDays(today, -13) && r.daily?.stressAvg != null)
    .map(([d, r]): [Day, number] => [d, r.daily.stressAvg]);
  if (st.length) {
    const rolled = st.map((x, i) => [x[0], x[1], r1(avg(st.slice(Math.max(0, i - 2), i + 1).map((y) => y[1])))]);
    out.stress = { days: rolled, roll: rolled.at(-1)![2] };
  }

  const vo2 = (sport: string) =>
      recs.filter(([, r]) => r.vo2?.[sport]).map(([d, r]): [Day, number] => [d, r.vo2[sport]]),
    bike = vo2("bike"),
    run = vo2("run");
  if (bike.length || run.length)
    out.vo2 = {
      bike: bike.at(-1)?.[1] ?? null,
      run: run.at(-1)?.[1] ?? null,
      trend: (bike.length ? bike : run).slice(-12),
    };

  const form = formOf([...icu.values()].sort((a, b) => a.id.localeCompare(b.id)));
  if (form) out.form = form;
  const day = garmin.get(today),
    night =
      day?.daily?.worn &&
      nightGap(
        wornDay(day.daily),
        Date.now(),
        day.sleep?.start ? (day.sleep.start + (day.sleep.secs || 0) + (day.sleep.awake || 0)) * 1000 : null,
      );
  if (night) out.night = night;
  return out;
}
