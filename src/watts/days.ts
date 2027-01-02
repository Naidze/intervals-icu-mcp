// Days in words, and the days between them.

import type { Day } from "../types.js";

export const dayLabel = (
  day: string,
  opts: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" },
) => new Date(day + "T12:00:00Z").toLocaleDateString("en-GB", { ...opts, timeZone: "UTC" });
export const daysBetween = (a: Day, b: Day) =>
  Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 864e5);
/** "3 Dec" */
export const shortDay = (day: Day) => dayLabel(day, { day: "numeric", month: "short" });
/** "December" */
export const monthName = (day: Day) => dayLabel(day, { month: "long" });
/** 1 = Monday ... 7 = Sunday. */
export const weekday = (day: Day) => ((new Date(day + "T12:00:00Z").getUTCDay() + 6) % 7) + 1;
