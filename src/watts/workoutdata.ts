// A workout of the plan as data for the phone app: on Today (todaydata.ts) and on any other day (daydata.ts).

import type { Sign, TodayData, WorkoutData } from "./apptypes.js";
import { isStrengthDay, sessionsOn } from "./adapt.js";
import { rideNumbers } from "./cards.js";
import { fuelFor } from "./fuel.js";
import { longDur, stepLines, summaryLine } from "./graph.js";
import { graphData } from "./graphdata.js";
import { gymOn, kindText } from "./gym.js";
import { scoreText } from "./score.js";
import { signOf } from "./sporticon.js";
import { feelLine, isNew } from "./starttest.js";
import { noNumbers } from "./wear.js";
import { aboutFor } from "./workouts.js";
import { zonesData } from "./zonescard.js";

const done = (s: any) => s.status === "done";

/** u: the units its watts, bpm or pace are said in. line, note: what stands over and under a finished one. */
export function workoutData({ athlete, thr, trace }: any, plan: any, s: any, w: any, u: any, line: string, note: string): Omit<WorkoutData, "line" | "text" | "stats"> {
  const a = s.actual, fuel = fuelFor(w), sport = w.sport === "run" ? "run" : "ride";
  return {
    sport,
    name: w.name,
    summary: summaryLine(w, u),
    graph: graphData(w.steps, u, done(s) ? trace : null),
    steps: stepLines(w.steps, u, w.sport),
    feel: isNew(plan) || noNumbers(athlete) ? feelLine(w) : "",
    about: w.about ? aboutFor(w, u) : "",
    fuel: fuel ? [fuel.before, fuel.text].filter((x): x is string => !!x) : [],
    done: done(s)
      ? {
          line,
          text: a ? `${longDur(a.time || 0)} · ${a.load} TSS` : summaryLine(w, u),
          score: scoreText(a?.score),
          note,
          numbers: a ? rideNumbers(a).map(([name, value]) => ({ name, value })) : [],
          zones: zonesData(a?.zones, thr?.hrTops?.[sport], trace),
        }
      : null,
  };
}

/** What else the day holds: strength and mobility, commutes, runs, physio. */
export const othersOn = (plan: any, date: string): (TodayData["others"][number] & { id?: string; kind?: string })[] => [
  ...gymOn(plan, date).map(({ s: g, e }) => ({ sign: g.kind as Sign, name: g.n, text: e.done ? `Done · ${e.done.min} min` : `${kindText(g)} · ${e.min} min`, done: !!e.done })),
  ...sessionsOn(plan, date).map((x: any) => ({
    id: x.id,
    kind: x.kind,
    sign: (signOf(x) || (isStrengthDay(plan, date) && plan.lifts?.[date]?.id === x.id ? "strength" : null)) as Sign,
    name: String(x.name || "").trim() || (x.kind === "gym" ? "Strength" : x.kind === "run" ? "Run" : x.commute ? "Commute" : x.kind === "ride" ? "Ride" : "Session"),
    text: [longDur(x.time || 0), x.hr ? `HR ${x.hr}` : "", x.load ? `load ${x.load}` : ""].filter(Boolean).join(" · "),
    done: true,
  })),
];
