// The numbers behind "Your 2026" (year.tsx), worked out from the year's activities in Intervals.icu. Nothing is saved.

import { addDays } from "../../util.js";
import { isCommute, isRun } from "../plan/adapt.js";

/** What the year's activities are asked for with. The year before needs less. */
export const FIELDS =
  "id,type,name,start_date_local,moving_time,distance,total_elevation_gain,icu_training_load,icu_ftp,icu_ctl,commute,trainer,device_watts,icu_weighted_avg_watts,average_heartrate,icu_zone_times,icu_hr_zone_times";
export const BEFORE_FIELDS = "type,start_date_local,moving_time,distance,total_elevation_gain";

export const isRide = (a: any) => /Ride$|^Cyclocross$|^Velomobile$/.test(a.type || "");
export const isLift = (a: any) =>
  /^(WeightTraining|Workout|Crossfit|HighIntensityIntervalTraining)$/.test(a.type || "");
const mondayOf = (d: string) => addDays(d, -((new Date(d + "T12:00:00Z").getUTCDay() + 6) % 7));
const daysFrom = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
export const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** The year on offer: this one in December, last one through January, else null. */
export const recapYear = (today: string): number | null => {
  const y = Number(today.slice(0, 4)),
    m = Number(today.slice(5, 7));
  return m === 12 ? y : m === 1 ? y - 1 : null;
};

/** A year has a story, and is linked to and compared with, from this many sessions. */
export const MIN_SESSIONS = 5;
/** With this few, one card on when you train would say too much about too little. */
const MIN_TIMED = 10;

/** A year's totals, for putting two side by side. */
export interface Totals {
  sessions: number;
  hours: number;
  km: number;
  climb: number;
  days: number;
}

export interface BestDay {
  id: string;
  date: string;
  kind: "ride" | "run" | "other";
  time: number;
  km: number;
  climb: number;
  load: number;
  /** Watts only when a power meter measured them. */
  np: number | null;
  ftp: number | null;
  hr: number | null;
}

export interface YearStats extends Totals {
  year: number;
  /** The year isn't over yet. */
  soFar: boolean;
  rides: number;
  runs: number;
  rideKm: number;
  runKm: number;
  /** Weeks in a row with at least one session. */
  streak: number;
  /** The longest run of weeks with at least `days` days of training in each. */
  steady: { weeks: number; days: number; start: string; end: string } | null;
  commutes: number;
  sports: [string, number][];
  /** Per week (from its Monday): hours split in rides, runs and the rest, and days with training. */
  weeks: { start: string; ride: number; run: number; other: number; days: number }[];
  /** Hours on each day of the year, from 1 January. */
  dayHours: number[];
  topDay: string;
  /** Sessions begun in each hour of the day, and the hour most of them began in. */
  clock: { hours: number[]; top: number } | null;
  bigWeek: { start: string; hours: number };
  longRide: { date: string; km: number } | null;
  longRun: { date: string; km: number } | null;
  best: BestDay | null;
  ftp: { first: number; best: number; last: number } | null;
  /** Fitness (CTL) at the end of each week that had a session. */
  fit: { start: string; ctl: number }[];
  /** The same stretch of the year before, when there's enough of it. */
  before: Totals | null;
}

const SPORT_NAMES: [RegExp, string][] = [
  [/Ride$|^Cyclocross$|^Velomobile$/, "Cycling"],
  [/Run$/, "Running"],
  [/^WeightTraining$|^Workout$|^Crossfit$|^HighIntensityIntervalTraining$/, "Strength"],
  [/Swim$/, "Swimming"],
  [/^Walk$/, "Walking"],
  [/^Hike$/, "Hiking"],
  [/Ski$/, "Skiing"],
  [/Row(ing)?$/, "Rowing"],
];
const sportName = (t: string) =>
  SPORT_NAMES.find(([re]) => re.test(t))?.[1] ||
  String(t || "Other").replace(/([a-z])([A-Z])/g, (_, a, b) => `${a} ${b.toLowerCase()}`);

const sum = (l: any[], k: (a: any) => number) => l.reduce((t, a) => t + (k(a) || 0), 0);
const max = (l: any[], k: (a: any) => number) => l.reduce((m: any, a) => ((k(a) || 0) > (m ? k(m) : 0) ? a : m), null);

/** The sessions from one day to another, oldest first, with day, hours (h) and km (dist) worked out. */
export const sessionsIn = (list: any, from: string, to: string): any[] =>
  (Array.isArray(list) ? list : [])
    .map((a: any) => ({
      ...a,
      day: String(a?.start_date_local || "").slice(0, 10),
      h: (Number(a?.moving_time) || 0) / 3600,
      dist: (Number(a?.distance) || 0) / 1000,
    }))
    .filter((a) => a.day >= from && a.day <= to && a.h > 0)
    .sort((a, b) => String(a.start_date_local).localeCompare(String(b.start_date_local)));

/** The hour a session began, or null when only its day is known (added by hand: midnight on the dot). */
export const startHour = (a: any): number | null => {
  const t = String(a.start_date_local || "").slice(11, 19);
  return /^\d\d:\d\d/.test(t) && t !== "00:00:00" ? Number(t.slice(0, 2)) : null;
};

function totals(acts: any[]): Totals {
  // Distance on foot and by bike only: a golf round or kayak trip would muddle it.
  const moving = acts.filter((a) => isRide(a) || isRun(a));
  return {
    sessions: acts.length,
    hours: sum(acts, (a) => a.h),
    km: sum(moving, (a) => a.dist),
    climb: sum(moving, (a) => Number(a.total_elevation_gain)),
    days: new Set(acts.map((a) => a.day)).size,
  };
}

// The longest run of weeks with 3 days of training or more; for someone who trains less often, 2 or 1.
function steadyOf(weeks: YearStats["weeks"], to: string): YearStats["steady"] {
  for (const days of [3, 2, 1]) {
    let n = 0,
      best = { n: 0, end: 0 };
    weeks.forEach((w, i) => {
      n = w.days >= days ? n + 1 : 0;
      if (n > best.n) best = { n, end: i };
    });
    const last = addDays(weeks[best.end].start, 6);
    if (best.n >= 3)
      return { weeks: best.n, days, start: weeks[best.end - best.n + 1].start, end: last < to ? last : to };
  }
  return null;
}

/** watts: false for a rider without a power meter, or who trains by heart rate. before: last year's activities. */
export function yearStats(
  list: any,
  year: number,
  today: string,
  { before = null, watts = true }: { before?: any; watts?: boolean } = {},
): YearStats | null {
  const from = `${year}-01-01`,
    end = `${year}-12-31`,
    to = today < end ? today : end;
  const acts = sessionsIn(list, from, to);
  if (acts.length < MIN_SESSIONS) return null;
  const rides = acts.filter(isRide),
    runs = acts.filter(isRun);

  const weeks: YearStats["weeks"] = [];
  for (let d = mondayOf(from); d <= to; d = addDays(d, 7)) weeks.push({ start: d, ride: 0, run: 0, other: 0, days: 0 });
  const at = new Map(weeks.map((w) => [w.start, w]));
  const dayHours = new Array(daysFrom(from, end) + 1).fill(0),
    byDow = new Array(7).fill(0),
    hours = new Array(24).fill(0);
  const sports = new Map<string, number>(),
    fit = new Map<string, number>();
  for (const a of acts) {
    const w = at.get(mondayOf(a.day))!,
      i = daysFrom(from, a.day),
      begun = startHour(a);
    w[isRide(a) ? "ride" : isRun(a) ? "run" : "other"] += a.h;
    if (!dayHours[i]) w.days++;
    dayHours[i] += a.h;
    byDow[(new Date(a.day + "T12:00:00Z").getUTCDay() + 6) % 7] += a.h;
    if (begun != null) hours[begun]++;
    sports.set(sportName(a.type), (sports.get(sportName(a.type)) || 0) + a.h);
    if (Number.isFinite(a.icu_ctl)) fit.set(w.start, Math.round(a.icu_ctl * 10) / 10);
  }
  const hoursOf = (w: YearStats["weeks"][number]) => w.ride + w.run + w.other;
  let streak = 0,
    run = 0;
  for (const w of weeks) streak = Math.max(streak, (run = w.days ? run + 1 : 0));
  const big = weeks.reduce((m, w) => (hoursOf(w) > hoursOf(m) ? w : m));
  const top = (l: number[]) => l.indexOf(Math.max(...l));
  const far = (l: any[]) => {
    const a = max(l, (x) => x.dist);
    return a ? { date: a.day, km: a.dist } : null;
  };
  const measured = (a: any) => watts && isRide(a) && a.device_watts !== false;
  const ftps = rides.filter((a) => measured(a) && a.icu_ftp > 0).map((a) => a.icu_ftp);
  // The best day: the most training load in one ride or run (any session, for someone who does neither).
  const moving = rides.length + runs.length ? [...rides, ...runs] : acts;
  const b = max(moving, (a) => Number(a.icu_training_load)) || max(moving, (a) => a.h);
  // The year before counts up to the same day, or a year that isn't over would always lose.
  const was = sessionsIn(before, `${year - 1}-01-01`, `${year - 1}${to.slice(4)}`);
  return {
    year,
    soFar: today < end,
    ...totals(acts),
    rides: rides.length,
    runs: runs.length,
    rideKm: sum(rides, (a) => a.dist),
    runKm: sum(runs, (a) => a.dist),
    streak,
    steady: steadyOf(weeks, to),
    commutes: rides.filter(isCommute).length,
    sports: [...sports].sort((a, b) => b[1] - a[1]),
    weeks,
    dayHours,
    topDay: DAYS[top(byDow)],
    clock: sum(hours, (n) => n) >= MIN_TIMED ? { hours, top: top(hours) } : null,
    bigWeek: { start: big.start, hours: hoursOf(big) },
    longRide: far(rides),
    longRun: far(runs),
    best: b && {
      id: String(b.id || ""),
      date: b.day,
      kind: isRide(b) ? "ride" : isRun(b) ? "run" : "other",
      time: Math.round(b.h * 3600),
      km: b.dist,
      climb: Math.round(Number(b.total_elevation_gain) || 0),
      load: Math.round(Number(b.icu_training_load) || 0),
      np: measured(b) ? Math.round(Number(b.icu_weighted_avg_watts)) || null : null,
      ftp: measured(b) ? Number(b.icu_ftp) || null : null,
      hr: Math.round(Number(b.average_heartrate)) || null,
    },
    ftp: ftps.length ? { first: ftps[0], best: Math.max(...ftps), last: ftps[ftps.length - 1] } : null,
    fit: [...fit].map(([start, ctl]) => ({ start: start < from ? from : start, ctl })),
    before: was.length >= MIN_SESSIONS ? totals(was) : null,
  };
}

/** The best day's graph: at most `n` steps, each its average, from the second-by-second streams. Power where there is
 *  some, else heart rate (a dropped signal left out). zones: 1-7 against FTP for power, else none. */
export interface DayGraph {
  kind: "power" | "hr";
  bars: number[];
  zones: number[];
}
export function dayGraph(streams: any, ftp: number | null, zone: (pct: number) => number, n = 90): DayGraph | null {
  const get = (t: string): number[] =>
    (Array.isArray(streams) ? streams.find((x: any) => x?.type === t)?.data : null) || [];
  const squeeze = (v: number[]) =>
    v.length < n
      ? []
      : Array.from({ length: n }, (_, i) => {
          const part = v.slice(Math.floor((i * v.length) / n), Math.floor(((i + 1) * v.length) / n));
          return part.reduce((a, b) => a + (Number(b) || 0), 0) / part.length;
        });
  const w = ftp ? squeeze(get("watts")) : [];
  if (w.some((v) => v > 0)) {
    const hi = Math.max(...w);
    return {
      kind: "power",
      bars: w.map((v) => Math.round((v / hi) * 1000) / 1000),
      zones: w.map((v) => zone((v / ftp!) * 100)),
    };
  }
  const h = squeeze(get("heartrate").filter((v) => v > 0));
  if (!h.length) return null;
  const hi = Math.max(...h),
    lo = Math.min(...h) * 0.85;
  return { kind: "hr", bars: h.map((v) => Math.round(((v - lo) / (hi - lo || 1)) * 1000) / 1000), zones: [] };
}
