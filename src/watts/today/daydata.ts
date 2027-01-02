// One day of the plan as data, for the phone app (api.ts): what it holds and everything that can be done with it. The
// rules and words are the day page's own (dayrules.ts). Every `send` goes back to /api/v1/day/<date> as it is and ends up in
// the page's dayAction (daypages.tsx).

import type { Action, DayData } from "../phone/apptypes.js";
import { isStrengthDay } from "../plan/adapt.js";
import { dayLabel } from "../days.js";
import { dayRules, swapsFor } from "./dayrules.js";
import { longDur } from "../workouts/graph.js";
import { graphData } from "../workouts/graphdata.js";
import { gymCards } from "../strength/gymdata.js";
import { moveTargets } from "../plan/manage.js";
import { sportOf } from "../workouts/sport.js";
import { workoutById } from "../workouts/workouts.js";
import { alsoRow, othersOn, placeChoice, workoutData } from "../workouts/workoutdata.js";

export function dayData(
  { ftp, thr = ftp, trace = null, athlete = null, liftTrace = null, debrief = null, te = null }: any,
  plan: any,
  date: string,
  today: string,
  message = "",
): DayData {
  const d = dayRules({ thr, trace }, plan, date, today),
    { U, s, day, editable, rows, workout: x } = d;
  thr = d.thr;
  const out: DayData = {
    state: "plan",
    date,
    message,
    head: { line: day, ...d.empty },
    workout: null,
    notes: [],
    offers: [],
    others: othersOn({ thr, traces: liftTrace, te }, plan, date),
    also: alsoRow(plan, date, (o) => !o.commute),
    gym: gymCards(plan, date, today),
    choices: [],
    swap: [],
    move: [],
    actions: [],
  };
  const add = (...l: (Action | null)[]) => out.actions.push(...l.filter((a) => !!a)),
    gymRows = [...rows.gym, rows.pickStrength, rows.addMobility];
  if (d.runLine && !out.others.some((o) => o.sign === "run")) out.notes.push(d.runLine);

  if (!x) {
    if (editable) add(...gymRows, ...(d.oneOff ? [rows.unstrength] : [rows.pickWorkout, rows.strength]));
    return out;
  }

  const { w, u, run, line, text, original, open } = x;
  out.head = { sign: sportOf(w), line, title: w.name, text };
  out.workout = {
    ...workoutData({ athlete, thr, trace, debrief, te }, plan, s, w, u, line, x.rideName),
    line,
    text,
    stats: x.stats,
  };
  if (x.reason) out.notes.push(x.reason);
  if (original && !open) out.notes.push(`Originally ${original}.`);
  if (x.done) add(debrief && x.rows.deeper, x.rows.share, x.rows.unmatch);
  else if (s.status === "skipped" && editable) add(x.rows.unskip);
  else if (!open) add(x.rows.makeUp);
  if (!open) return out;

  if (original)
    out.offers.push({
      text: `Originally ${original}.`,
      button: "Bring back",
      send: { do: "set", workout: s.original },
    });
  if (s.start)
    out.offers.push({
      text: "Skip the test? What was planned here comes back.",
      button: "Skip the test",
      send: { do: "skiptest" },
    });
  if (!run && (plan.rideIn || athlete?.hasMeter !== false)) out.choices.push(placeChoice(plan, s));
  out.swap = swapsFor(plan, s, date).map(({ title, list }) => ({
    title,
    list: list.map((o) => ({
      id: o.id,
      name: o.name,
      text: `${longDur(o.duration)} · ${o.tss} TSS · level ${o.level}`,
      graph: graphData(o.steps, U(o)),
      send: { do: "set", workout: o.id },
    })),
  }));
  out.library = `/workouts?${run ? "s=run&" : ""}for=${date}`;
  out.move = moveTargets(plan, date, today).map((t) => ({
    day: dayLabel(t.date),
    text: t.other
      ? `Swap with ${workoutById(t.other.workoutId).name}`
      : isStrengthDay(plan, t.date)
        ? "Strength day"
        : "Rest day",
    send: { do: "move", to: t.date },
  }));
  add(x.rows.switchSport, rows.strength, ...gymRows, x.rows.skip);
  return out;
}
