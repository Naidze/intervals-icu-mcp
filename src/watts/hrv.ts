// HRV against the rider's own usual range, whichever watch, ring or app it comes from (garminsent.ts, icuready.ts,
// adapt.ts). Garmin has such a baseline too but doesn't send it to a connected app.

import { addDays } from "../util.js";
import type { Day } from "../types.js";

/** The days the range rests on. */
export const HRV_DAYS = 60;
const HRV_MIN = 21; // nights needed for one, as Garmin asks for about three weeks
const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const r1 = (v: number) => Math.round(v * 10) / 10;

/** The usual range from the nights before the last, or null with too few. It's as wide as the rider's own nights vary,
 *  and reaches further up than down, as Garmin's does: held against Garmin's baseline for one rider on 33 days (August
 *  to December 2026), it was 1 ms off on average and never more than about 3. At least 7% either way, for a rider whose
 *  nights are all alike. far: a night twice as far below the average as the range goes. */
export function hrvRange(nights: number[]): { lo: number; hi: number; far: number } | null {
  if (nights.length < HRV_MIN) return null;
  const m = avg(nights), sd = Math.sqrt(nights.reduce((t, v) => t + (v - m) ** 2, 0) / (nights.length - 1));
  const lo = Math.round(Math.min(m * 0.93, m - 0.7 * sd));
  return { lo, hi: Math.round(Math.max(m * 1.07, m + 1.95 * sd)), far: 2 * lo - m };
}

/** The nights, oldest first, with the last one, its 7-day average and the range. older: HRV of the nights before those,
 *  measured the same way, for the range only. The 7-day average is a geometric mean, as Garmin's is. */
export function hrvOf(rows: [Day, number][], older: number[] = []) {
  if (!rows.length) return null;
  const days = rows.map(([d, v], i): [Day, number, number] => {
    const week = rows.slice(0, i + 1).filter((y) => y[0] > addDays(d, -7)).map((y) => Math.log(y[1]));
    return [d, r1(v), r1(Math.exp(avg(week)))];
  });
  const [d, last, week] = days.at(-1)!, range = hrvRange([...older, ...rows.slice(0, -1).map((x) => x[1])]);
  return { d, last: Math.round(last), week: Math.round(week), lo: range?.lo ?? null, hi: range?.hi ?? null, far: range?.far ?? null, days };
}

/** HRV of Intervals.icu's records before `from`, for the range. */
export const olderHrv = (days: any[], from: Day): number[] => days.filter((x) => x?.id < from && x.hrv > 0).map((x) => x.hrv);

// Garmin's HRV status in lower case ("balanced", "unbalanced", "low", "poor"), or "" when it has none. Garmin sends
// "NONE" when it has too few recent nights for a status (after days without the watch), which is no status at all.
export const hrvStatus = (h: any) => {
  const s = String(h?.status || "").toLowerCase().replace(/_/g, " ");
  return s === "none" || s === "no status" ? "" : s;
};

// How last night's HRV reads today: { text, tone }, or null when there's nothing to judge it by. Garmin's status
// describes the 7-day average, so it stays "balanced" through one very low night. The night itself comes first here:
// outside the baseline it says so, and only a night inside it takes Garmin's status (a low week still counts then).
// What Garmin sends to a connected app has no status: then the 7-day average is held against the baseline here.
export const hrvVerdict = (h: any): { text: string; tone: "good" | "bad" | "" } | null => {
  if (h?.last == null) return null;
  if (h.lo && h.last < h.lo) return { text: "below your baseline", tone: "bad" };
  const st = hrvStatus(h);
  if (st && st !== "balanced") return { text: `7-day average ${st}`, tone: "bad" };
  if (!st && h.lo && h.week && h.week < h.lo) return { text: "7-day average below your baseline", tone: "bad" };
  if (h.hi && h.last > h.hi) return { text: "above your baseline", tone: "" };
  return st || h.lo ? { text: st || "normal", tone: "good" } : null;
};
