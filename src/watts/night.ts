// Last night's watch data, when it can't be trusted (the watch died, was charging or wasn't worn).
//
// Auto-detect never looks at how long the rider slept: a real short night must still lower readiness. It looks
// for holes in Garmin's heart-rate record instead (a sample about every 2 minutes while the watch is on, awake or
// asleep). A watch that died at 01:03 leaves heart rate from midnight to 01:03 and then nothing, and Garmin's
// resting HR for the day comes from that one hour (2026-12-11: 68 against a norm of 57). A short night with the
// watch on has no hole: heart rate while up, then the sleep, then the morning.
//
// - "stopped": nothing from some time in the night until 06:00, heart rate again later, and no sleep that had already ended
//   before it: last night is left out of readiness by itself (the rider can put it back).
// - "waiting": the same, but no heart rate from later on either: most mornings the watch just hasn't synced yet (the
//   rider is still asleep), so what little there is doesn't count and the morning message keeps waiting. Nothing
//   by noon counts as "stopped".
// - "gap": a hole in the middle of the night (the watch came back on): unclear, so nothing is left out; the
//   readiness card asks the rider instead.
// Riders without a Garmin key have no samples to check: they can still leave a night out by hand or ask the coach.

import type { Day, Plan } from "../types.js";

export const NIGHT_GAP_MS = 2 * 36e5; // a hole this long or longer counts
export const NIGHT_END_H = 6; // the night looked at: local midnight to 06:00 (or now, when earlier)
const SYNCED_BY_H = 12; // a watch that sent nothing since the night by now won't
const SLEEP_DONE_MS = 30 * 60e3; // sleep that ended this long before the hole: the night was over, the rider was up

const num = (v: any) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const gmtMs = (s: any) => (s ? Date.parse(String(s).replace(" ", "T").replace(/\.\d+$/, "") + "Z") : NaN);

export type NightCheck = { kind: "stopped" | "waiting" | "gap"; from: string | null; to: string | null };

// rec: Garmin's /wellness-service/wellness/dailyHeartRate?date=<today> (startTimestampGMT/Local, heartRateValues
// [[ms, bpm]]). sleepEndMs: when last night's sleep ended (ms, GMT), if Garmin has it. Returns null when the night
// looks whole (or it's too early to tell), else what's missing, in the rider's local time ("01:03").
export function nightGap(rec: any, nowMs: number, sleepEndMs: number | null = null): NightCheck | null {
  const s0 = gmtMs(rec?.startTimestampGMT);
  if (!Number.isFinite(s0)) return null;
  const l0 = gmtMs(rec?.startTimestampLocal);
  const off = Number.isFinite(l0) ? l0 - s0 : 0;
  const end = Math.min(nowMs, s0 + NIGHT_END_H * 36e5);
  if (end - s0 < NIGHT_GAP_MS) return null;
  const all: number[] = (Array.isArray(rec?.heartRateValues) ? rec.heartRateValues : [])
    .filter((p: any) => Array.isArray(p) && num(p[0]) != null && num(p[1])! > 0)
    .map((p: any) => p[0] as number);
  const ts = all
    .filter((t: number) => t >= s0 && t <= end)
    .sort((a: number, b: number) => a - b);
  let prev = s0, hole: [number, number] | null = null;
  for (const t of [...ts, end]) {
    if (t - prev >= NIGHT_GAP_MS && (!hole || t - prev > hole[1] - hole[0])) hole = [prev, t];
    prev = Math.max(prev, t);
  }
  if (!hole) return null;
  const hhmm = (t: number) => new Date(t + off).toISOString().slice(11, 16);
  const toEnd = hole[1] >= end;
  // The rider slept and got up, then took the watch off (an early start): the night itself is whole.
  if (toEnd && sleepEndMs != null && Number.isFinite(sleepEndMs) && sleepEndMs <= hole[0] - SLEEP_DONE_MS) return null;
  const synced = all.some((t) => t > end) || nowMs >= s0 + SYNCED_BY_H * 36e5;
  return { kind: !toEnd ? "gap" : synced ? "stopped" : "waiting", from: ts.length && hole[0] > s0 ? hhmm(hole[0]) : null, to: toEnd ? null : hhmm(hole[1]) };
}

// What the card and the coach say about it.
export function nightText(n: NightCheck | null) {
  if (!n) return "";
  if (n.kind === "gap") return n.from ? `Your watch recorded nothing from ${n.from} to ${n.to}.` : `Your watch recorded nothing until ${n.to}.`;
  return n.from ? `No heart rate from your watch after ${n.from}.` : "No heart rate from your watch last night.";
}

// The rider's (or the coach's) choice for today: true = leave last night out, false = use it, null = not set.
export const nightChoice = (plan: Plan | null | undefined, today: Day): boolean | null =>
  plan?.night?.date === today && typeof plan.night.ignore === "boolean" ? plan.night.ignore : null;

export function setNight(plan: Plan, today: Day, ignore: boolean, by: "rider" | "coach" = "rider") {
  plan.night = { date: today, ignore, by, at: new Date().toISOString() };
}

// Left out of readiness: the rider's choice when they made one, else a watch that stopped recording.
export const nightIgnored = (choice: boolean | null, auto: NightCheck | null) => choice ?? auto?.kind === "stopped";

// The wellness values that come from the night, dropped from today's record when the night is left out.
export const NIGHT_FIELDS = ["restingHR", "hrv", "hrvSDNN", "sleepSecs", "sleepScore", "sleepQuality", "avgSleepingHR", "spO2", "respiration", "readiness", "bodyBattery"];
export function dropNight(day: any) {
  for (const k of NIGHT_FIELDS) delete day[k];
  return day;
}
