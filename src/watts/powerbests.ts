// Power comparisons shared by ride debriefs and notifications.
import type { Day } from "../types.js";
import { addDays, daysApart } from "../util.js";
import { intervals } from "../intervals/api.js";

const monthName = (d: Day) =>
  new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" });
const BESTS: [secs: number, name: string, inText: string][] = [
  [1200, "20 minutes", "20 min"],
  [300, "5 minutes", "5 min"],
  [60, "minute", "1 min"],
  [3600, "hour", "1 h"],
  [15, "15-second sprint", "15 s"],
];
const BEST_DAYS = 56; // nothing better for at least this long
const BEST_RIDES = 10; // and enough rides to compare with

// curves: Intervals.icu's best power per ride ({ id, start_date_local, watts: [one per `secs`] }), for BESTS' durations.
export function powerBests(data: any, today: Day, rideId?: string) {
  const secs: number[] = data?.secs || [];
  const rides = (data?.curves || [])
    .map((c: any) => ({ id: String(c.id), day: String(c.start_date_local || "").slice(0, 10), w: c.watts || [] }))
    .filter((c: any) => c.day);
  const fresh = rides
    .filter((c: any) => c.day >= addDays(today, -1) && c.day <= today)
    .sort((a: any, b: any) => b.day.localeCompare(a.day));
  for (const ride of fresh) {
    if (rideId && (ride.id !== rideId || ride.day !== today)) continue;
    const found = BESTS.flatMap(([s, name, inText], order) => {
      const i = secs.indexOf(s);
      const watts = Number(ride.w[i]) || 0;
      const older = rides.filter((c: any) => c.id !== ride.id && c.day <= ride.day && Number(c.w[i]) > 0);
      if (i < 0 || !watts || older.length < BEST_RIDES) return [];
      const better =
        older
          .filter((c: any) => Number(c.w[i]) >= watts)
          .map((c: any) => c.day)
          .sort()
          .pop() || null;
      const first = older.map((c: any) => c.day).sort()[0];
      const span = daysApart(better || first, ride.day);
      if (span < BEST_DAYS) return [];
      const since =
        span >= 330 ? "in a year" : better ? `since ${monthName(better)}` : `in ${Math.floor(span / 30)} months`;
      return [{ watts, name, inText, since, span, order }];
    }).sort((a, b) => b.span - a.span || a.order - b.order);
    if (!found.length) continue;
    return {
      ride,
      found,
      highlights: found.slice(0, 2).map((b) => `Best ${b.name} ${b.since} · ${Math.round(b.watts)} W`),
    };
  }
  return null;
}

export async function powerCurves(owner: any, today: Day) {
  const secs = BESTS.map(([s]) => s)
    .sort((a, b) => a - b)
    .join(",");
  return intervals(
    owner.cred,
    `/athlete/0/activity-power-curves?oldest=${addDays(today, -400)}&newest=${today}&type=Ride&secs=${secs}`,
  );
}
