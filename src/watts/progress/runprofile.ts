// The running side of the athlete profile (profile.ts is the cycling side): best times from 400 m to the half marathon
// over the last half year, what they say about speed and endurance, and the race times they point to.
// Pure functions; profilepage.tsx reads the data (one Intervals.icu request per visit, nothing saved).
//
// Everybody is slower over longer distances, so each best is compared with what a runner of the same level typically
// runs over that distance (Daniels and Gilbert's running formula, 1979), and then with the runner's own middle.
//
// Most runs are easy, so most bests are no races. A best counts as tested only when it's close to the runner's level,
// and when it isn't just a part of a run whose longer stretch was the better effort: the first 5 km of a half marathon
// race say nothing about 5 km.

import { addDays } from "../../util.js";
import {
  MIN_TESTED,
  PROFILE_DAYS,
  RECENT_DAYS,
  mean,
  median,
  pick,
  type AbilityBase,
  type PointBase,
  type ProfileBase,
  type Tone,
} from "./profilebase.js";
import type { Day } from "../../types.js";

const MIN_RUNS = 5;
// Runners differ far less in pace than riders do in power: 3% is 45 seconds over 5 km for a 25 minute runner.
const EDGE = 0.03;
// A best this far below another stretch of the same run was only a part of that longer or harder effort.
const PART = 0.02;
// Faster than typical by more than this is a GPS jump, not a runner.
const JUMP = 1.3;

// `floor`: slower than this share of the typical pace, it can't have been an all-out effort. Stricter up to
// 3 km, where the quick parts of an interval session come close.
export const DISTANCES: { m: number; label: string; name: string; floor: number }[] = [
  { m: 400, label: "400 m", name: "400 m", floor: 0.9 },
  { m: 800, label: "800 m", name: "800 m", floor: 0.95 },
  { m: 1500, label: "1.5 km", name: "1.5 km", floor: 0.95 },
  { m: 3000, label: "3 km", name: "3 km", floor: 0.94 },
  { m: 5000, label: "5 km", name: "5 km", floor: 0.92 },
  { m: 10000, label: "10 km", name: "10 km", floor: 0.92 },
  { m: 15000, label: "15 km", name: "15 km", floor: 0.92 },
  { m: 21097.5, label: "Half", name: "half marathon", floor: 0.92 },
];
const LEVEL_FROM = 1500; // shorter bests are mostly speed, and don't set the level or a race time
export const RACE_DISTANCES = [5000, 10000, 21097.5];

export type RunAbilityId = "run-speed" | "run-short" | "run-threshold" | "run-long";
export interface RunAbilityDef extends AbilityBase {
  id: RunAbilityId;
  dist: number[]; // the last one tested is the one its row shows
}
export const RUN_ABILITIES: RunAbilityDef[] = [
  {
    id: "run-speed",
    sport: "run",
    name: "Speed",
    span: "400 to 800 m",
    about: "your speed over 400 to 800 m",
    use: "Finishing kicks, and it makes every slower pace feel easier.",
    test: "Warm up well, then run 400 m all out on a track.",
    dist: [400, 800],
    cat: "speed",
  },
  {
    id: "run-short",
    sport: "run",
    name: "Short and hard",
    span: "1.5 to 3 km",
    about: "pace over 1.5 to 3 km",
    use: "Parkruns, 5 km races and hills of a few minutes.",
    test: "Run 3 km as fast as you can hold evenly.",
    dist: [1500, 3000],
    cat: "vo2max",
  },
  {
    id: "run-threshold",
    sport: "run",
    name: "Threshold",
    span: "5 to 10 km",
    about: "pace over 5 to 10 km",
    use: "10 km races, and the base for a fast half marathon.",
    test: "Run a 5 or 10 km race, or go all out over 5 km on your own.",
    dist: [5000, 10000],
    cat: "threshold",
  },
  {
    id: "run-long",
    sport: "run",
    name: "Endurance",
    span: "15 to 21 km",
    about: "your pace past an hour",
    use: "Half marathons, marathons and the end of any long race.",
    test: "Race a half marathon, or run 15 km at the best even pace you can hold.",
    dist: [15000, 21097.5],
    cat: "steady",
  },
];

// ---- the runner's level ----
// Daniels and Gilbert: what running at a speed costs, over the share of your maximum you can hold for that long.
const cost = (v: number) => -4.6 + 0.182258 * v + 0.000104 * v * v; // v in m/min
const share = (min: number) => 0.8 + 0.1894393 * Math.exp(-0.012778 * min) + 0.2989558 * Math.exp(-0.1932605 * min);
export const levelOf = (meters: number, secs: number) => cost((meters * 60) / secs) / share(secs / 60);

// The formula starts at races of about 4 minutes. For 400 and 800 m: as much faster than 1500 m as the world records are.
const SHORT: Record<number, number> = { 400: 1.277, 800: 1.089 };

/** Typical seconds over a distance for a runner of this level. */
export function typicalTime(meters: number, level: number): number {
  if (SHORT[meters]) return (typicalTime(1500, level) * (meters / 1500)) / SHORT[meters];
  let fast = meters / 8,
    slow = meters / 0.8;
  for (let i = 0; i < 40; i++) {
    const t = (fast + slow) / 2;
    if (levelOf(meters, t) > level) fast = t;
    else slow = t;
  }
  return (fast + slow) / 2;
}
const TOP_LEVEL = 86; // about the world records

export interface RunPoint extends PointBase {
  m: number;
  secs: number;
  recent: number | null; // best of the last six weeks, seconds
}
export interface RunAbility extends RunAbilityDef {
  point: RunPoint | null;
  rel: number | null;
  tone: Tone;
}
export interface RaceTime {
  m: number;
  name: string;
  secs: number;
  from: { name: string; day: Day; own: boolean } | null; // the best it comes from; null: from the threshold pace
}
export interface RunProfile extends ProfileBase<RunAbility, RunPoint> {
  races: RaceTime[];
}

/** data: Intervals.icu's activity-pace-curves ({ distances, curves: [{ start_date_local, secs }] }), secs in the order
 * of distances and only as many as the run was long. threshold: the runner's threshold pace in m/s, if known. */
export function runnerProfile(data: any, threshold: number | null | undefined, today: Day): RunProfile | null {
  const has: number[] = (data?.distances || []).map(Number);
  const col = DISTANCES.map((d) => has.findIndex((x) => Math.abs(x - d.m) <= d.m * 0.005));
  const from = addDays(today, -PROFILE_DAYS),
    late = addDays(today, -RECENT_DAYS);
  const runs = (Array.isArray(data?.curves) ? data.curves : [])
    .map((c: any) => ({
      day: String(c?.start_date_local || "").slice(0, 10) as Day,
      secs: DISTANCES.map((d, i) => {
        const s = col[i] < 0 ? 0 : Number(c?.secs?.[col[i]]) || 0;
        return s > typicalTime(d.m, TOP_LEVEL) ? s : 0; // faster than the world record: a GPS jump
      }),
    }))
    .filter((r: any) => r.day >= from && r.day <= today && r.secs.some((s: number) => s > 0)) as {
    day: Day;
    secs: number[];
  }[];
  if (!runs.length) return null;

  const levels = runs.flatMap((r) =>
    r.secs.map((s, i) => (s && DISTANCES[i].m >= LEVEL_FROM ? levelOf(DISTANCES[i].m, s) : 0)),
  );
  const set = threshold && threshold > 1.5 && threshold < 7 ? levelOf(threshold * 3600, 3600) : 0; // threshold pace: what you can hold for an hour
  const level = Math.max(set, ...levels);
  if (!(level > 0)) return null;
  const typical = DISTANCES.map((d) => typicalTime(d.m, level));

  const raw = DISTANCES.flatMap((d, i) => {
    let top: (typeof runs)[number] | null = null,
      recent: number | null = null;
    for (const r of runs) {
      const s = r.secs[i];
      if (!s || typical[i] / s > JUMP) continue;
      if (!top || s < top.secs[i]) top = r;
      if (r.day >= late && (!recent || s < recent)) recent = s;
    }
    if (!top) return [];
    const ratio = typical[i] / top.secs[i];
    const inRun = Math.max(...top.secs.map((s, k) => (s && typical[k] / s <= JUMP ? typical[k] / s : 0)));
    return [{ d, secs: top.secs[i], day: top.day, recent, ratio, tested: ratio >= d.floor && ratio >= inRun - PART }];
  });
  const scores = RUN_ABILITIES.map((a) => {
    const mine = raw.filter((r) => r.tested && a.dist.includes(r.d.m));
    return mine.length ? mean(mine.map((r) => r.ratio)) : null;
  });
  const known = scores.filter((x): x is number => x != null);
  const middle = known.length ? median(known) : 1;
  const points: RunPoint[] = raw.map((r) => ({
    m: r.d.m,
    label: r.d.label,
    secs: r.secs,
    day: r.day,
    recent: r.recent,
    tested: r.tested,
    rel: r.ratio / middle,
  }));
  const ready = runs.length >= MIN_RUNS && known.length >= MIN_TESTED;
  const abilities: RunAbility[] = RUN_ABILITIES.map((a, i) => {
    const rel = scores[i] == null ? null : scores[i]! / middle;
    const tone: Tone =
      rel == null ? "untested" : !ready ? "even" : rel >= 1 + EDGE ? "strong" : rel <= 1 - EDGE ? "weak" : "even";
    return { ...a, point: points.filter((p) => p.tested && a.dist.includes(p.m)).at(-1) || null, rel, tone };
  });
  return {
    edge: EDGE,
    count: runs.length,
    points,
    abilities,
    ready,
    weak: pick(abilities, "weak"),
    strong: pick(abilities, "strong"),
    races: raceTimes(points, set),
  };
}

/** 5 km, 10 km and half marathon: your own best where you raced it, else worked out from the tested bests around it. */
function raceTimes(points: RunPoint[], set: number): RaceTime[] {
  const known = points
    .filter((p) => p.tested && p.m >= LEVEL_FROM)
    .map((p) => ({ p, x: Math.log(p.m), level: levelOf(p.m, p.secs) }));
  if (!known.length && !set) return [];
  return RACE_DISTANCES.map((m) => {
    const d = DISTANCES.find((k) => k.m === m)!,
      best = points.find((p) => p.m === m);
    if (!known.length) {
      const secs = typicalTime(m, set);
      return best && best.secs <= secs
        ? { m, name: d.name, secs: best.secs, from: { name: d.name, day: best.day, own: true } }
        : { m, name: d.name, secs, from: null };
    }
    const x = Math.log(m);
    const below = known.filter((k) => k.x <= x + 1e-9).at(-1),
      above = known.find((k) => k.x >= x - 1e-9);
    const near = !below ? above! : !above ? below : x - below.x <= above.x - x ? below : above;
    const level =
      below && above && above !== below
        ? below.level + ((above.level - below.level) * (x - below.x)) / (above.x - below.x)
        : near.level;
    const secs = near.p.m === m ? near.p.secs : typicalTime(m, level);
    // Never slower than what you've already run.
    if (best && best.secs <= secs)
      return { m, name: d.name, secs: best.secs, from: { name: d.name, day: best.day, own: true } };
    return {
      m,
      name: d.name,
      secs,
      from: { name: DISTANCES.find((k) => k.m === near.p.m)!.name, day: near.p.day, own: false },
    };
  });
}
