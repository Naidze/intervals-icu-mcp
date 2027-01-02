// The Readiness page's numbers for a rider without Garmin (or on a day Garmin has nothing): sleep, HRV, resting
// HR and form as Intervals.icu has them, from whatever watch, ring or app the rider connected there.
//
// icuSnapshot() condenses the wellness records readiness() is worked out from, in the same shape as the Garmin snapshot
// (garminready.ts) where they overlap. Saved per day (KV watts:icu:<date>) whenever readiness is, so the page opens at
// once. ready: the score for a rider without a plan (with one, it's on the plan).

import { addDays } from "../../util.js";
import { debtFrom, learnedTarget } from "./sleep-debt.js";
import { hrvOf } from "./hrv.js";
import { getQuiet, putQuiet, steady } from "../kvquiet.js";
import type { Signal } from "./apple.js";
import type { Day, Env } from "../../types.js";

const num = (v: any) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const pos = (v: any) => (num(v)! > 0 ? (v as number) : null);
const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const r1 = (v: number) => Math.round(v * 10) / 10;

const VOLATILE = ["at"];
const key = (day: Day) => "watts:icu:" + day;
export const getIcuSnap = (env: Env, day: Day) => getQuiet(env, key(day), VOLATILE).catch(() => null);
export const putIcuSnap = (env: Env, day: Day, s: any) =>
  putQuiet(env, key(day), s, VOLATILE, { expirationTtl: 14 * 86400 }).catch(() => false);
export const sameIcuSnap = (a: any, b: any) => steady(a, VOLATILE) === steady(b, VOLATILE);

const NORM_MIN = 3; // days before today needed for a norm

// One value a day: the last one, the norm (the days before it) and every day as [date, value, 7-day average].
function series(days: any[], field: string) {
  const rows = days.filter((x) => pos(x[field]) != null).map((x): [string, number] => [x.id, x[field]]);
  if (!rows.length) return null;
  const last = rows[rows.length - 1],
    prior = rows.slice(0, -1).map((x) => x[1]);
  return {
    d: last[0],
    now: Math.round(last[1]),
    norm: prior.length >= NORM_MIN ? avg(prior) : null,
    days: rows.map((x, i) => [
      x[0],
      r1(x[1]),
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

/** Fitness minus fatigue, from the same records. Null when there's none. */
export function formOf(list: any[]) {
  const fit = list.filter((x) => num(x.ctl) != null && num(x.atl) != null),
    last = fit.at(-1);
  return last
    ? {
        now: Math.round(last.ctl - last.atl),
        ctl: Math.round(last.ctl),
        atl: Math.round(last.atl),
        days: fit.map((x) => [x.id, r1(x.ctl - x.atl)]),
      }
    : null;
}

// days: Intervals.icu's wellness records up to today, oldest first. Null when there is nothing to show.
// apple: which of them are Apple Health's (apple.ts).
// all: the records before those 28 days too, for the sleep debt graph (sleep-debt.ts).
// older: HRV of the nights before those 28 days, for its ranges (hrv.ts).
export function icuSnapshot(
  days: any,
  today: Day,
  ready: any = null,
  apple: Signal[] = [],
  older: [Day, number][] = [],
  all: any[] = [],
) {
  const list = (Array.isArray(days) ? days : []).filter((x) => x?.id && x.id <= today && x.id >= addDays(today, -28));
  const out: any = { date: today, at: new Date().toISOString() };

  const nights = list
    .filter((x) => pos(x.sleepSecs) != null || pos(x.sleepScore) != null)
    .map((x) => ({
      d: x.id,
      secs: pos(x.sleepSecs),
      score: pos(x.sleepScore) == null ? null : Math.round(x.sleepScore),
    }));
  if (nights.length) {
    const last = nights[nights.length - 1];
    const before = all
      .filter((x) => x?.id >= debtFrom(today) && x.id < addDays(today, -28) && pos(x.sleepSecs) != null)
      .map((x) => ({ d: x.id, secs: x.sleepSecs }));
    out.sleep = {
      ...last,
      lastNight: last.d === today,
      nights,
      month: [...before, ...nights.map(({ d, secs }) => ({ d, secs }))],
    };
  }
  const hrv = hrvOf(
    list.filter((x) => pos(x.hrv) != null).map((x) => [x.id, x.hrv]),
    older,
  );
  if (out.sleep && hrv) out.sleep.learned = learnedTarget(nights, hrv.days, today);
  if (hrv) out.hrv = { d: hrv.d, last: hrv.last, week: hrv.week, lo: hrv.lo, hi: hrv.hi, days: hrv.days };
  const rhr = series(list, "restingHR");
  if (rhr) out.rhr = { ...rhr, norm: rhr.norm && Math.round(rhr.norm) };

  const form = formOf(list);
  if (form) out.form = form;
  if (!["sleep", "hrv", "rhr", "form"].some((k) => out[k])) return null;
  if (apple.length) out.apple = apple;
  if (ready?.hasData)
    out.ready = {
      score: ready.score,
      band: ready.band,
      reasons: ready.reasons,
      ...(ready.noBody ? { noBody: true, checkin: ready.checkin || null } : {}),
    };
  return out;
}
