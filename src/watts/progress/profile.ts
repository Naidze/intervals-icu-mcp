// The athlete profile, cycling side (runprofile.ts is the running side): strengths and weak spots from the
// best power of the last half year, 5 seconds to one hour.
// Pure functions; profilepage.tsx reads the data (one Intervals.icu request per visit, nothing saved) and shows it.
//
// Everybody's 5-second power is far above their one-hour power, so watts alone don't show a weak spot. Each best is
// compared with what's typical for a rider with the same FTP, and then with the rider's own middle: a rider whose
// one-minute power sits lower than the rest of their curve has a weak spot there, whatever their level.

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
import { RUN_ABILITIES } from "./runprofile.js";
import type { Day, Goal, Plan } from "../../types.js";

const MIN_RIDES = 5;
// This far from the rider's own middle counts as strong or weak.
export const EDGE = 0.06;

// Best power as a share of FTP for an all-round amateur: approximate, close to the middle of Coggan's power profile
// tables (5 s, 1 min, 5 min, FTP), with the durations between them filled in along the curve. Women's sprint and
// one-minute power sit lower against their FTP than men's.
// `floor`: below this share of FTP it can't have been an all-out effort, so it says nothing about the rider.
export const MARKS: { secs: number; label: string; men: number; women: number; floor: number }[] = [
  { secs: 5, label: "5 s", men: 4.3, women: 3.75, floor: 2.4 },
  { secs: 15, label: "15 s", men: 3.35, women: 2.95, floor: 2 },
  { secs: 30, label: "30 s", men: 2.7, women: 2.4, floor: 1.65 },
  { secs: 60, label: "1 min", men: 2.1, women: 1.9, floor: 1.35 },
  { secs: 120, label: "2 min", men: 1.55, women: 1.47, floor: 1.18 },
  { secs: 300, label: "5 min", men: 1.2, women: 1.18, floor: 1.05 },
  { secs: 1200, label: "20 min", men: 1.05, women: 1.05, floor: 0.92 },
  { secs: 3600, label: "1 h", men: 0.96, women: 0.96, floor: 0.84 },
];
export const SECS = MARKS.map((m) => m.secs);

export type AbilityId = "sprint" | "short" | "hard" | "threshold" | "long";
export interface AbilityDef extends AbilityBase {
  id: AbilityId;
  secs: number[];
  key: number; // the duration its row shows
}
export const ABILITIES: AbilityDef[] = [
  {
    id: "sprint",
    name: "Sprint",
    span: "5 to 15 s",
    about: "your sprint",
    use: "Town signs, finish lines and jumping onto a wheel.",
    test: "Sprint all out for 15 seconds, fresh, on a flat road.",
    secs: [5, 15],
    key: 5,
    cat: "sprint",
  },
  {
    id: "short",
    name: "Short attacks",
    span: "30 s to 1 min",
    about: "power over 30 seconds to 1 minute",
    use: "Short steep hills, attacks and closing gaps.",
    test: "Ride one minute as hard as you can, up a hill if there is one.",
    secs: [30, 60],
    key: 60,
    cat: "anaerobic",
  },
  {
    id: "hard",
    name: "Hard climbs",
    span: "2 to 5 min",
    about: "power over 2 to 5 minutes",
    use: "Climbs of a few minutes and the hardest part of a group ride.",
    test: "Ride 5 minutes as hard as you can hold evenly.",
    secs: [120, 300],
    key: 300,
    cat: "vo2max",
  },
  {
    id: "threshold",
    name: "Threshold",
    span: "20 min",
    about: "power over 20 minutes",
    use: "Longer climbs and riding hard on your own.",
    test: "Do an FTP test, or go all out on a 20 minute climb.",
    secs: [1200],
    key: 1200,
    cat: "threshold",
  },
  {
    id: "long",
    name: "Long efforts",
    span: "1 h",
    about: "holding power for an hour",
    use: "Fast group rides, time trials and big climbs.",
    test: "Ride one hour at the best even pace you can hold.",
    secs: [3600],
    key: 3600,
    cat: "sweetspot",
  },
];
// Both sports' abilities by id (plan.focus.id).
export const ABILITY: Record<string, AbilityBase> = Object.fromEntries(
  [...ABILITIES, ...RUN_ABILITIES].map((a) => [a.id, a]),
);

export interface Point extends PointBase {
  secs: number;
  watts: number;
  wkg: number | null;
  recent: number | null; // best of the last six weeks
}
export interface Ability extends AbilityDef {
  point: Point | null; // the best at its key duration
  rel: number | null; // null = no all-out effort
  tone: Tone;
}
export interface Profile extends ProfileBase<Ability, Point> {
  ftp: number;
}

/** data: Intervals.icu's activity-power-curves ({ secs, curves: [{ start_date_local, weight, watts }] }) for SECS. */
export function riderProfile(
  data: any,
  ftp: number | null | undefined,
  today: Day,
  sex: string | null = null,
): Profile | null {
  const secs: number[] = data?.secs || [];
  const from = addDays(today, -PROFILE_DAYS),
    late = addDays(today, -RECENT_DAYS);
  const rides = (Array.isArray(data?.curves) ? data.curves : [])
    .map((c: any) => ({
      day: String(c?.start_date_local || "").slice(0, 10),
      kg: Number(c?.weight) || null,
      w: c?.watts || [],
    }))
    .filter((c: any) => c.day >= from && c.day <= today && c.w.some((x: any) => Number(x) > 0));
  const best = MARKS.map((m) => {
    const i = secs.indexOf(m.secs);
    let top: any = null,
      recent: number | null = null;
    if (i >= 0)
      for (const r of rides) {
        const w = Number(r.w[i]) || 0;
        // More than 2500 W is a power meter's spike, not a rider.
        if (w <= 0 || w > 2500) continue;
        if (!top || w > top.w) top = { w, r };
        if (r.day >= late && w > (recent || 0)) recent = w;
      }
    return { m, top, recent };
  });
  const twenty = best.find((b) => b.m.secs === 1200)?.top?.w;
  const base = Number(ftp) > 0 ? Number(ftp) : twenty ? Math.round(twenty * 0.95) : 0;
  if (!base) return null;
  const typical = (m: (typeof MARKS)[number]) => (sex === "F" ? m.women : m.men);
  const raw = best
    .filter((b) => b.top)
    .map(({ m, top, recent }) => ({
      m,
      top,
      recent,
      ratio: top.w / base / typical(m),
      tested: top.w / base >= m.floor,
    }));
  const score = (a: AbilityDef) => {
    const mine = raw.filter((r) => r.tested && a.secs.includes(r.m.secs));
    return mine.length ? mean(mine.map((r) => r.ratio)) : null;
  };
  const scores = ABILITIES.map(score);
  const known = scores.filter((x): x is number => x != null);
  const middle = known.length ? median(known) : 1;
  const points: Point[] = raw.map((r) => ({
    secs: r.m.secs,
    label: r.m.label,
    watts: Math.round(r.top.w),
    wkg: r.top.r.kg ? r.top.w / r.top.r.kg : null,
    day: r.top.r.day,
    recent: r.recent && Math.round(r.recent),
    tested: r.tested,
    rel: r.ratio / middle,
  }));
  const ready = rides.length >= MIN_RIDES && known.length >= MIN_TESTED;
  const abilities: Ability[] = ABILITIES.map((a, i) => {
    const rel = scores[i] == null ? null : scores[i]! / middle;
    const tone =
      rel == null ? "untested" : !ready ? "even" : rel >= 1 + EDGE ? "strong" : rel <= 1 - EDGE ? "weak" : "even";
    return { ...a, point: points.find((p) => p.secs === a.key) || null, rel, tone };
  });
  return {
    ftp: base,
    edge: EDGE,
    count: rides.length,
    points,
    abilities,
    ready,
    weak: pick(abilities, "weak"),
    strong: pick(abilities, "strong"),
  };
}

// ---- what the plan does with it ----

// A weak spot the goal needs is trained every other week of load; one it hardly needs (a sprint, for a gran fondo)
// every third, and only when the rider asks for it.
const NEEDS: Record<string, string[]> = {
  sprint: ["sprint", "short", "hard"],
  "event:race": ["sprint", "short", "hard", "threshold"],
  "event:crit": ["sprint", "short", "hard", "threshold"],
  fitness: ["sprint", "short", "hard", "threshold", "long"],
  "run:event:5k": ["run-speed", "run-short", "run-threshold"],
  "run:event:10k": ["run-short", "run-threshold", "run-long"],
  "run:event:half": ["run-threshold", "run-long"],
  "run:event:marathon": ["run-threshold", "run-long"],
  "run:base": ["run-speed", "run-long"],
};
const isRun = (goal: Goal) => goal.sport === "run";
const needsOf = (goal: Goal) =>
  NEEDS[(isRun(goal) ? "run:" : "") + (goal.type === "event" ? "event:" + goal.focus : goal.type)] ||
  (isRun(goal) ? RUN_ABILITIES.map((a) => a.id) : ["hard", "threshold", "long"]);
export const goalNeeds = (goal: Goal, id: string) => needsOf(goal).includes(id);
/** A plan trains one sport, so only that sport's weak spots fit in it. */
export const fitsPlan = (goal: Goal, id: string) => !!ABILITY[id] && (ABILITY[id].sport === "run") === isRun(goal);

/** plan.focus for this ability, counted from the week `today` is in. */
export function focusFor(plan: Plan, id: string, today: Day): NonNullable<Plan["focus"]> {
  // Starts in the first week that still has a key ride to change.
  const open = plan.weeks.filter((w) => addDays(w.start, 6) > today && !w.recovery && w.phase !== "taper");
  const week =
    open.find((w) =>
      w.sessions.some((s) => s.date > today && s.role === "quality" && s.status === "planned" && !s.adapted),
    ) ||
    open[0] ||
    plan.weeks[0];
  return { id, cat: ABILITY[id].cat, every: goalNeeds(plan.goal, id) ? 2 : 3, week: week.n, at: today };
}
