import { addDays } from "../util.js";
import { sleepTrainingMinutes, sleepDebt, type Night } from "./sleep-debt.js";
import { recoveryDemand } from "./recovery.js";

export const weights = { sleep: 20, history: 10, hrv: 20, battery: 15, recovery: 15, load: 10, stress: 10 };
type Factor = keyof typeof weights;
const factors = Object.keys(weights) as Factor[];
const clamp = (x: number) => Math.min(100, Math.max(0, x));
const mean = (xs: number[]) => xs.reduce((sum, x) => sum + x, 0) / xs.length;
const limits = { lowBattery: 40, highStress: 35, longRecovery: 24, caution: 59, rest: 44 };

// Floor protects riders with little load history from a near-zero denominator.
export function loadScore(ctl: number, atl: number) {
  return clamp(80 - 60 * (atl - ctl) / Math.max(15, ctl));
}

type HrvNight = [string, number, number, number | null, number | null];
type Snapshot = {
  recoveryNights?: { day: string; wake: number | null; recharge: number | null; stress: number | null }[];
  date: string;
  sleep?: { lastNight: boolean; score?: number; learned?: number | null; nights: Night[] };
  hrv?: { d: string; last: number; week?: number; lo?: number; hi?: number; nights?: HrvNight[]; days?: HrvNight[] };
  bb?: { high?: number; overnight?: number; wake?: number; start?: number; sleep?: number[] };
  stress?: { days: [string, number, number][] };
};

// Calculated alongside V1. Only selectReadiness can activate it for the owner.
export function readinessV2(snap: Snapshot, form: { ctl?: number; atl?: number },
  activities: Parameters<typeof recoveryDemand>[0], checkin?: { feel?: number; sick?: boolean } | null, manual?: number | null) {
  const { date, sleep, hrv, bb } = snap;
  const prior = addDays(date, -3);
  const parts: Partial<Record<Factor, number>> = {};
  const put = (key: Factor, score: number) => {
    if (Number.isFinite(score)) parts[key] = Math.round(clamp(score) * 10) / 10;
  };
  const recent = (sleep?.nights ?? []).filter(n => n.d >= prior && n.d < date);
  const history = recent.flatMap(n => n.score != null ? [n.score] : []);
  const training = sleepTrainingMinutes(activities, date, form.ctl);
  const baseline = manual ?? sleep?.learned ?? 480;
  const shortfall = (secs: number) => Math.max(0, baseline / 60 - secs / 3600);
  const last = sleep?.nights?.find(n => n.d === date);
  const short = last?.secs && last.secs > 0 ? shortfall(last.secs) : null;
  // Last night is scored separately, so only the preceding six nights affect history.
  const balance = sleepDebt(sleep?.nights ?? [], date, true, baseline);
  const debt = balance ? balance.minutes / 60 : null;
  if (sleep?.lastNight && sleep.score != null) put("sleep", sleep.score - Math.min(15, (short ?? 0) * 5));
  else if (sleep?.lastNight && short != null) put("sleep", 80 - 12 * short);
  if (history.length >= 2) put("history", mean(history) - Math.min(25, (debt ?? 0) * 4));
  else if (debt != null) put("history", 80 - Math.min(50, debt * 6));
  let lowNights = 0;
  if (hrv?.d === date && hrv.last > 0 && hrv.lo && hrv.hi && hrv.hi > hrv.lo) {
    const v = Math.min(hrv.last, hrv.week ?? hrv.last);
    const rows = hrv.nights ?? hrv.days ?? [];
    if (hrv.last < hrv.lo) {
      lowNights = 1;
      for (const n of [1, 2]) {
        const row = rows.find(r => r[0] === addDays(date, -n));
        if (!row?.[3] || row[1] >= row[3]) break;
        lowNights++;
      }
    }
    const base = v < hrv.lo ? 60 - 200 * (hrv.lo - v) / hrv.lo :
      v > hrv.hi ? 70 : 70 + 40 * (v - hrv.lo) / (hrv.hi - hrv.lo);
    put("hrv", base - Math.max(0, lowNights - 1) * 5);
  }
  const nights = snap.recoveryNights ?? [];
  const night = nights.find(n => n.day === date);
  const wakeLevel = night ? night.wake : bb?.wake ?? bb?.high;
  const recharge = night ? night.recharge : bb?.overnight;
  const charges = [2, 1, 0].map(n => nights.find(x => x.day === addDays(date, -n))?.recharge);
  const falling = charges[0] != null && charges[1] != null && charges[2] != null &&
    charges[0] > charges[1] && charges[1] > charges[2] && charges[0] - charges[2] >= 10;
  if (sleep?.lastNight && wakeLevel != null) {
    const penalty = recharge == null ? 0 : Math.min(12, Math.max(0, 40 - recharge) * 0.4);
    put("battery", wakeLevel - penalty - (falling ? 5 : 0));
  }
  if (parts.sleep == null && parts.hrv == null && parts.battery == null) return null;
  const stress = (snap.stress?.days ?? []).flatMap(([d, v]) => d >= prior && d < date && Number.isFinite(v) ? [v] : []);
  const overnight = night?.stress;
  if (stress.length >= 2) {
    const daily = clamp(140 - 2 * mean(stress));
    put("stress", overnight == null ? daily : 0.65 * daily + 0.35 * clamp(130 - 2 * overnight));
  } else if (overnight != null) put("stress", 130 - 2 * overnight);
  if (form.ctl != null && form.atl != null) put("load", loadScore(form.ctl, form.atl));

  // Fix the comparison at wake-up (08:00 local if unknown) for reproducible morning replays.
  const wake = bb?.start && bb.sleep ? bb.start + bb.sleep[1] * 60000 : Date.parse(date + "T08:00:00Z");
  const hours = recoveryDemand(activities, wake);
  if (hours != null) put("recovery", 100 - 2.5 * hours);

  const missing = factors.filter(k => parts[k] == null);
  const weight = factors.reduce((sum, k) => sum + (parts[k] == null ? 0 : weights[k]), 0);
  const raw = factors.reduce((sum, k) => sum + weights[k] * (parts[k] ?? 0), 0) / weight;
  const adjustment = [0, -30, -15, 0, 3, 8][checkin?.feel ?? 3] ?? 0;
  const caps: Record<string, number> = {};
  if (parts.hrv != null && parts.hrv < 60) {
    if (wakeLevel != null && wakeLevel < limits.lowBattery && stress.length >= 2 && mean(stress) > limits.highStress)
      caps.combined = limits.caution;
    if (hours != null && hours >= limits.longRecovery) caps.recovery = limits.caution;
    if (parts.hrv < 40 && parts.sleep != null && parts.sleep < 60 && recharge != null && recharge < 25)
      caps.poorNight = limits.rest;
  }
  if (checkin?.sick) caps.sick = limits.rest;
  const score = Math.round(clamp(Math.min(raw + adjustment, ...Object.values(caps))));
  const confidence = weight < 60 || parts.recovery == null || sleep?.score == null || parts.sleep == null || parts.hrv == null ? "low" :
    missing.length || stress.length < 3 || (night ? night.wake : bb?.wake) == null || overnight == null || recharge == null ? "medium" : "high";
  return { version: 2, revision: 3, score, parts, missing, confidence, caps, adjustment,
    signals: { baseline, training, lowNights, short, debt, debtNights: balance?.count, recharge, falling, overnight, wakeLevel },
    recoveryHours: hours == null ? null : Math.round(hours) };
}
