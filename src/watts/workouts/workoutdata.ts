// A workout of the plan as data for the phone app: on Today (todaydata.ts) and on any other day (daydata.ts).

import type { Choices, Extra, Offer, Sign, WorkoutData } from "../phone/apptypes.js";
import { sessionsOn } from "../plan/adapt.js";
import { alsoText, effectData, rideNumbers, rideTotal, scoreFacts, sessionFacts } from "../ui/cards.js";
import { type DebriefData, debriefLines, debriefPins } from "./debriefcard.js";
import { fuelFor } from "./fuel.js";
import { teFor } from "../garmin/garminready.js";
import { longDur, stepLines, summaryLine } from "./graph.js";
import { graphData, pulseData } from "./graphdata.js";
import { garminName } from "../garmin/garmincredit.js";
import { gymOn, kindText } from "../strength/gym.js";
import { rideByOn } from "../place.js";
import { allSessions } from "../plan/planweeks.js";
import { scoreText } from "./score.js";
import { fmtPace, sportOf } from "./sport.js";
import { feelLine, isNew } from "./starttest.js";
import { noNumbers } from "../readiness/wear.js";
import { aboutFor, stepCount, workoutById } from "./workouts.js";
import { zonesData } from "./zonescard.js";

const done = (s: any) => s.status === "done";

/** The four figures of a ride or run on its day page. */
export const figuresOf = (r: any): { value: string; name: string }[] => [
  ...(r.avg ? [{ value: `${r.avg} W`, name: "Average" }] : []),
  ...(r.np ? [{ value: `${r.np} W`, name: "NP" }] : []),
  ...(r.pace ? [{ value: fmtPace(r.pace), name: "Pace /km" }] : []),
  ...(r.hr ? [{ value: `${r.hr} bpm`, name: r.maxHr ? `HR, max ${r.maxHr}` : "Heart rate" }] : []),
  ...(r.dist ? [{ value: `${r.dist} km`, name: "Distance" }] : []),
];

/** The score, Garmin's training effect and the rider's rating, in a row that opens. */
export function resultOf(s: any, w: any, te: any): NonNullable<WorkoutData["done"]>["result"] {
  const r = s.actual?.ride || {},
    score = scoreFacts(s, w);
  const effect = effectData(teFor(te, r.start ? { start: r.start } : { name: r.name, sport: r.run ? "run" : "ride" }));
  const title =
    [score ? "Score" : "", effect ? "training effect" : ""].filter(Boolean).join(" and ") ||
    (s.rpe ? "Your rating" : "");
  return title
    ? {
        title: title[0].toUpperCase() + title.slice(1),
        hint: [score ? scoreText(s.actual.score) : "", s.rpe ? `RPE ${s.rpe}` : ""].filter(Boolean).join(" · "),
        score,
        effect,
        rated: s.rpe ? `You rated it RPE ${s.rpe}.` : "",
      }
    : null;
}

/** u: the units its watts, bpm or pace are said in. line, note: what stands over and under a finished one. */
export function workoutData(
  {
    athlete,
    thr,
    trace,
    debrief = null,
    te = null,
  }: { athlete?: any; thr?: any; trace?: any; debrief?: DebriefData; te?: any },
  plan: any,
  s: any,
  w: any,
  u: any,
  line: string,
  note: string,
): Omit<WorkoutData, "line" | "text" | "stats"> {
  const a = s.actual,
    fuel = fuelFor(w),
    sport = w.sport === "run" ? "run" : "ride",
    n = stepCount(w.steps, u);
  return {
    sport,
    name: w.name,
    summary: summaryLine(w, u),
    graph: graphData(w.steps, u, done(s) ? trace : null, done(s) ? debriefPins(debrief) : []),
    steps: stepLines(w.steps, u, w.sport),
    feel: isNew(plan) || noNumbers(athlete) ? feelLine(w) : "",
    about: w.about ? aboutFor(w, u) : "",
    fuel: fuel ? [fuel.before, fuel.text].filter((x): x is string => !!x) : [],
    hints: { steps: `${n} steps`, fuel: fuel?.per ? `${fuel.per} carbs` : "Drink" },
    done: done(s)
      ? {
          line,
          ...(a?.sent ? { credit: garminName(a.device) } : {}),
          text: a ? rideTotal(a) : summaryLine(w, u),
          score: scoreText(a?.score),
          note,
          numbers: a ? rideNumbers(a).map(([name, value]) => ({ name, value })) : [],
          zones: zonesData(a?.zones, thr?.hrTops?.[sport], trace),
          figures: figuresOf(a?.ride || {}),
          debrief: debrief && debriefLines(debrief, s.date),
          result: resultOf(s, w, te),
          also: alsoText(
            s,
            sessionsOn(plan, s.date).some((x) => x.kind === "ride"),
          ),
        }
      : null,
  };
}

/** What else the day holds: strength and mobility, commutes, runs, physio, each with what can be done with it. */
export function othersOn(
  { thr, traces = null, te = null }: { thr?: any; traces?: any; te?: any },
  plan: any,
  date: string,
): Extra[] {
  const main = plan.lifts?.[date],
    rides = allSessions(plan).filter(
      (x) => x.date === date && x.status !== "skipped" && sportOf(workoutById(x.workoutId)) !== "run",
    ),
    ride = rides.find(done) || rides[0];
  const offerFor = (x: any, isMain: boolean): Offer | null => {
    if (!x.id || x.kind === "run") return null;
    if (x.kind === "ride")
      return !ride
        ? null
        : done(ride)
          ? {
              text: `Counts for your load, not as ${workoutById(ride.workoutId)!.name}.`,
              button: "Swap",
              send: { do: "rematch", id: x.id, date },
            }
          : {
              text: "Counts for your load and fatigue, not as a planned workout.",
              button: "Add to plan",
              send: { do: "rematch", id: x.id, date },
            };
    if (!isMain)
      return {
        text: x.kind === "gym" ? "An extra session." : "Not counted as strength.",
        button: x.kind === "gym" || main ? "Make it the main one" : "Count as strength",
        send: { do: "mainlift", id: x.id, date },
      };
    return plan.liftMain?.[date] && x.kind !== "gym"
      ? { text: "Counts as your strength session.", button: "Don't count it", send: { do: "mainlift", id: "", date } }
      : null;
  };
  return [
    ...gymOn(plan, date).map(({ s: g, e }): Extra => ({
      sign: g.kind as Sign,
      name: g.n,
      text: e.done ? `Done · ${e.done.min} min` : `${kindText(g)} · ${e.min} min`,
      done: !!e.done,
      session: true,
    })),
    ...sessionsOn(plan, date).map((x: any): Extra => {
      const f = sessionFacts(plan, date, x),
        run = x.kind === "run",
        moving = run || x.kind === "ride",
        trace = traces?.[x.id || ""],
        offer = offerFor(x, f.isMain);
      return {
        sign: f.sign as Sign,
        name: f.title,
        text: [longDur(x.time || 0), x.hr ? `HR ${x.hr}` : "", x.load ? `load ${x.load}` : ""]
          .filter(Boolean)
          .join(" · "),
        done: true,
        tag: f.tag,
        ...(x.sent ? { credit: garminName(x.device) } : {}),
        line: f.line,
        ...(traces?.bests?.[x.id || ""]?.length ? { highlights: traces.bests[x.id!] } : {}),
        effect: effectData(
          teFor(te, x.start ? { start: x.start } : { name: x.name, ...(moving ? { sport: x.kind } : {}) }),
        ),
        graph: pulseData(trace, moving),
        zones: zonesData(x.zones, x.kind === "ride" ? thr?.hrTops?.ride : thr?.hrTops?.run, trace),
        ...(x.id ? { share: `/share/${date}/${encodeURIComponent(x.id)}` } : {}),
        ...(offer ? { offer } : {}),
      };
    }),
  ];
}
/** The hint of that row: which session, or how many, and their time. */
export const alsoHint = (l: any[]) =>
  `${l.length === 1 ? l[0].name || "1 session" : `${l.length} sessions`} · ${longDur(l.reduce((t, x) => t + (x.time || 0), 0))}`;
/** The row the day's own rides, runs and sessions fold into. */
export function alsoRow(plan: any, date: string, open: (x: any) => boolean) {
  const l = sessionsOn(plan, date);
  return l.length
    ? {
        hint: alsoHint(l),
        open: l.some(open),
      }
    : undefined;
}

/** One ride indoors or outdoors, for riders with power only indoors; else by watts or heart rate. */
export function placeChoice(plan: any, s: any): Choices {
  const inside = rideByOn(plan, s.date) !== "hr",
    names = plan.rideIn ? ["Indoors", "Outdoors"] : ["Watts", "Heart rate"],
    swapped = s.inside?.to === s.workoutId ? workoutById(s.inside.id)?.name : "";
  return {
    title: plan.rideIn ? "Where you ride" : "Watts or heart rate",
    text:
      (plan.rideIn ? (inside ? "On the trainer: steps in watts." : "Outside: steps in bpm.") : "For this ride only.") +
      (swapped ? ` ${swapped} needs power, so this ride takes its place. ${names[0]} brings it back.` : ""),
    options: names.map((name, i) => ({
      name,
      on: inside === !i,
      send: { do: "place", at: i ? "out" : "in", date: s.date },
    })),
  };
}
