import { addDays } from "../../util.js";
import type { Env } from "../../types.js";

export const SLEEP_KEY = "watts:sleep-target";
export const SLEEP_NOTE = "Automatic starts at 8 hours and learns from your restful nights.";
export const SLEEP_ERROR = "Pick 6 to 12 hours, or Automatic.";
export const clockDuration = (m: number) => Math.floor(m / 60) + ":" + String(m % 60).padStart(2, "0");
export function parseTarget(value: string) {
  const match = /^(\d{1,2}):([0-5]\d)$/.exec(value.trim());
  const minutes = match ? Number(match[1]) * 60 + Number(match[2]) : 0;
  return minutes >= 360 && minutes <= 720 ? minutes : null;
}
/** What Settings offers: Automatic, then every quarter of an hour, and the rider's own time when it's between two. */
export function targetOptions(now?: number | null) {
  const all = Array.from({ length: 25 }, (_, i) => 360 + i * 15);
  if (now && !all.includes(now)) all.push(now);
  return [
    { value: "auto", name: "Automatic", on: !now },
    ...all
      .sort((a, b) => a - b)
      .map((m) => ({
        value: clockDuration(m),
        name: `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`,
        on: m === now,
      })),
  ];
}
export const loadSleepTarget = (env: Env) =>
  env.USERS.get(SLEEP_KEY).then(
    (v) => parseTarget(v ?? ""),
    () => null,
  );

export type Night = { d: string; secs?: number | null; score?: number | null; napSecs?: number };
type Hrv = [string, number, number, number | null, number | null];

// Keep the current week out of baseline learning. Use a robust midpoint from
// high-scoring nights with HRV in range. This is a heuristic, not a medical need.
export function learnedTarget(nights: Night[], rows: Hrv[], today: string) {
  const from = addDays(today, -27),
    end = addDays(today, -7);
  const values = nights
    .flatMap((n) => {
      if (n.d < from || n.d > end || !n.secs || n.secs < 21600 || n.secs > 43200 || (n.score ?? 0) < 80) return [];
      const h = rows.find((row) => row[0] === n.d);
      return h && h[3] && h[4] && h[1] >= h[3] && h[1] <= h[4] ? [n.secs / 60] : [];
    })
    .sort((a, b) => a - b);
  if (values.length < 7) return null;
  const i = Math.floor(values.length / 2);
  const median = (values[i] + values[Math.floor((values.length - 1) / 2)]) / 2;
  return Math.max(420, Math.min(540, Math.round(median / 5) * 5));
}

// Garmin's total and list describe the same naps. A repeated summary replaces
// the previous one. Only the duration needs to survive ingestion.
export function napSeconds(total: unknown, naps: unknown) {
  if (typeof total === "number" && Number.isInteger(total) && total >= 0 && total <= 86400) return total;
  if (!Array.isArray(naps)) return undefined;
  const byStart = new Map<number, number>();
  for (const n of naps) {
    const start = n?.napStartTimeInSeconds,
      secs = n?.napDurationInSeconds;
    if (Number.isInteger(start) && start > 0 && Number.isInteger(secs) && secs > 0 && secs <= 86400)
      byStart.set(start, secs);
  }
  if (naps.length && !byStart.size) return undefined;
  return Math.min(
    86400,
    [...byStart.values()].reduce((a, b) => a + b, 0),
  );
}

export const DEBT_NIGHTS = 14;
/** Hours missed over the last 14 nights, less what longer nights and naps gave back. A night counts fully the next
 *  morning, a fourteenth less every day after that and not at all after two weeks, so none drops out at once. */
export function sleepDebt(nights: Night[], today: string, omitLast = false, baseline = 480) {
  const counted = new Map<string, number>();
  for (let age = omitLast ? 1 : 0; age < DEBT_NIGHTS; age++)
    counted.set(addDays(today, -age), (DEBT_NIGHTS - age) / DEBT_NIGHTS);
  const short = new Map<string, number>(); // by day, as a night can come twice
  for (const { d, secs, napSecs } of nights) {
    const share = counted.get(d);
    if (share && secs != null && secs > 0 && secs <= 86400)
      short.set(d, share * (baseline - (secs + (napSeconds(napSecs, null) ?? 0)) / 60));
  }
  if (short.size < 2) return null;
  return { count: short.size, minutes: Math.max(0, Math.round([...short.values()].reduce((a, b) => a + b, 0))) };
}

export type DebtTrend = {
  days: { d: string; debt: number; slept: number | null }[];
  status: string;
  tone: string;
  why: string;
};
const TREND_DAYS = 21,
  TREND_NIGHTS = 10,
  TREND_STEP = 30;
/** The nights the graph needs, from this day on: two weeks before its first morning. */
export const debtFrom = (today: string) => addDays(today, 2 - TREND_DAYS - DEBT_NIGHTS);
/** The balance as it stood on each of the last three weeks' mornings, and where it's heading: today's against three days
 *  ago. Mornings with too few nights behind them are left out. Null with too little to draw. */
export function debtTrend(nights: Night[], today: string, omitLast = false, baseline = 480): DebtTrend | null {
  const byD = new Map(
    nights
      .filter((n) => n.secs && !(omitLast && n.d === today))
      .map((n) => [n.d, Math.round((n.secs! + (n.napSecs ?? 0)) / 60)]),
  );
  const days = Array.from({ length: TREND_DAYS }, (_, i) => addDays(today, i - TREND_DAYS + 1)).flatMap((d) => {
    const owed = sleepDebt(nights, d, omitLast && d === today, baseline);
    return owed && owed.count >= TREND_NIGHTS ? [{ d, debt: owed.minutes, slept: byD.get(d) ?? null }] : [];
  });
  const now = days.at(-1),
    was = days.find((x) => x.d === addDays(today, -3));
  if (!now || now.d !== today || days.length < 4) return null;
  const say = (status: string, tone: string, why: string) => ({ days, status, tone, why });
  if (now.debt < TREND_STEP) return say("Caught up", "good", "You've had about as much sleep as you need lately.");
  if (!was) return say("", "", "");
  const change = now.debt - was.debt;
  // Because of the last nights, or only because older ones count less by now?
  const last = [0, -1, -2].flatMap((n) => byD.get(addDays(today, n)) ?? []),
    enough = last.length > 0 && last.reduce((a, b) => a + b, 0) / last.length >= baseline;
  if (change >= TREND_STEP)
    return enough
      ? say("Building up", "", "Older long nights count less each day. Your last nights were long enough.")
      : say("Building up", "bad", "You owe more sleep than three days ago.");
  if (change > -TREND_STEP) return say("Holding steady", "", "About the same as three days ago.");
  return enough
    ? say("Catching up", "good", "Your last nights were longer than you need, which pays sleep back.")
    : say("Easing", "", "Older short nights count less each day. Your last nights were still short.");
}

export type SleepContext = {
  date: string;
  /** month: the nights behind the sleep debt and its graph, more than are shown by stage. */
  sleep?: { nights: Night[]; month?: Night[]; learned?: number | null };
  hrv?: { nights?: Hrv[]; days?: Hrv[] };
};

// Only recorded sessions. Yesterday contributes half as much as today.
type Session = { start_date_local?: string; type?: string; moving_time?: number; icu_training_load?: number };
export function sleepTrainingMinutes(activities: Session[] | null, date: string, ctl?: number) {
  const yesterday = addDays(date, -1);
  let load = 0;
  for (const a of activities ?? []) {
    const day = a?.start_date_local?.slice(0, 10);
    if (day !== date && day !== yesterday) continue;
    const demand = a.icu_training_load || (a.type === "WeightTraining" ? (a.moving_time || 0) / 80 : 0);
    if (Number.isFinite(demand)) load += (day === date ? 1 : 0.5) * Math.max(0, demand);
  }
  return Math.min(20, Math.round(load / Math.max(25, ctl ?? 0)) * 5);
}

// Extra minutes are provisional allowances for tonight only. Nap time already
// offsets the balance and must not also be deducted from the recommendation.
export function sleepAdvice(snap: SleepContext, manual?: number | null, ignored = false, training = 0) {
  const { date, sleep, hrv } = snap;
  const baseline = manual ?? sleep?.learned ?? 480;
  const source = manual ? "Your setting" : sleep?.learned ? "Learned" : "Default";
  const nights = sleep?.month ?? sleep?.nights ?? [],
    debt = sleepDebt(nights, date, ignored, baseline);
  const rows = hrv?.nights ?? hrv?.days ?? [];
  const suppressed =
    !ignored &&
    [0, 1].every((i) => {
      const row = rows.find((r) => r[0] === addDays(date, -i));
      return row?.[3] != null && row[1] < row[3];
    });
  const catchUp = Math.min(30, Math.round((debt?.minutes ?? 0) / 30) * 5);
  const hrvExtra = suppressed ? 10 : 0;
  const tonight = Math.min(720, baseline + Math.min(60, catchUp + training + hrvExtra));
  const trend = debtTrend(nights, date, ignored, baseline);
  return { trend, baseline, source, debt, catchUp, training, hrvExtra, tonight };
}
