// What a week of the plan holds, line by line: the rides, strength and mobility, and the days off. For the Plan page
// (planpages.tsx) and the phone app (plandata.ts).

import { isStrengthDay } from "./adapt.js";
import { addDays } from "../../util.js";
import { longDur } from "../workouts/graph.js";
import { gymOn } from "../strength/gym.js";
import { roleName } from "./roles.js";
import { isTimeOff } from "./season.js";
import { sportOf } from "../workouts/sport.js";
import type { SportSign } from "../workouts/sporticon.js";
import { workoutById } from "../workouts/workouts.js";
import type { Day } from "../../types.js";

export interface PlanRow {
  date: Day;
  kind: "ride" | "skipped" | "strength" | "mobility" | "rest" | "off";
  sign: SportSign | null;
  name: string;
  /** What kind of session it is, in a word or two. */
  role: string;
  time: string;
  load: number | null;
  done: boolean;
  /** The plan's session, for a ride. */
  s?: any;
}

// On a shared day strength comes first and mobility last.
const ORDER: Record<PlanRow["kind"], number> = { strength: 0, ride: 1, skipped: 1, rest: 2, off: 2, mobility: 3 };

export function weekRows(plan: any, w: any): PlanRow[] {
  const days = [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(w.start, i)),
    none = { role: "", time: "", load: null, done: false };
  const rides = w.sessions.map((s: any): PlanRow => {
    const wk = workoutById(s.workoutId);
    if (s.status === "skipped")
      return {
        ...none,
        date: s.date,
        kind: "skipped",
        sign: s.instead ? "mobility" : "rest",
        name: s.instead ? "Mobility" : "Rest day",
        role: `Skipped ${wk.name}`,
        s,
      };
    const done = s.status === "done";
    return {
      date: s.date,
      kind: "ride",
      sign: sportOf(wk),
      name: wk.name,
      role: roleName(plan, s, wk),
      time: longDur(wk.duration),
      load: done && s.actual?.load != null ? s.actual.load : wk.tss,
      done,
      s,
    };
  });
  const strength = days
    .filter((d) => d >= plan.start && (isStrengthDay(plan, d) || plan.lifts?.[d]))
    .map((d): PlanRow => {
      const x = gymOn(plan, d).find((g) => g.s.kind === "strength"),
        lift = plan.lifts?.[d];
      return {
        ...none,
        date: d,
        kind: "strength",
        sign: "strength",
        name: lift?.name || x?.s.n || "Strength training",
        role: x ? (x.e.done ? "Strength, done" : "Strength") : "Your session",
        time: x ? `${x.e.min} min` : "",
        done: !!lift,
      };
    });
  const mobility = days.flatMap((d) =>
    gymOn(plan, d)
      .filter((x) => x.s.kind === "mobility")
      .map((x): PlanRow => ({
        ...none,
        date: d,
        kind: "mobility",
        sign: "mobility",
        name: x.s.n,
        role: x.s.physio ? "Physio" : "Mobility",
        time: `${x.e.min} min`,
        done: !!x.e.done,
      })),
  );
  // Every other day of the plan is a rest day, shown in its place too.
  const taken = new Set([...strength, ...rides].map((x) => x.date));
  const rest = days
    .filter((d) => d >= plan.start && d <= plan.goal.date && !taken.has(d))
    .map((d): PlanRow =>
      isTimeOff(plan, d)
        ? { ...none, date: d, kind: "off", sign: null, name: "Time off" }
        : { ...none, date: d, kind: "rest", sign: "rest", name: "Rest day" },
    );
  return [...strength, ...rides, ...rest, ...mobility].sort(
    (a: PlanRow, b: PlanRow) => a.date.localeCompare(b.date) || ORDER[a.kind] - ORDER[b.kind],
  );
}
