// The season simulator as data, for the phone app (api.ts): the same changes, sums and words as its page (seasonpage.tsx).

import type { SeasonData } from "./apptypes.js";
import { hasCoachAI } from "./ai.js";
import { dayLabel } from "./days.js";
import { isRunGoal } from "./methods.js";
import {
  applyNote,
  asFields,
  bandOf,
  BUSY_SEASON,
  changesToTry,
  countsNote,
  fieldsNote,
  fieldsOf,
  pickedChange,
  range,
  ridesChange,
  sayOf,
  statsOf,
  timeChange,
} from "./seasonpage.js";
import { goalName } from "./plan.js";
import { type FitPoint, canUndo, parseWhatIf, simulate, worthApplying } from "./season.js";
import type { Day, Plan } from "../types.js";
import { addDays } from "../util.js";

const short = (d: Day) => dayLabel(d, { day: "numeric", month: "short" });
const strings = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, String(v)]));

export function seasonData(env: any, plan: Plan, asked: { get(k: string): any }, today: Day, message = ""): SeasonData {
  const event = plan.goal.type === "event",
    wi = parseWhatIf(asked, plan, today),
    sim = simulate(plan, wi, today),
    on = pickedChange(wi),
    picked = strings(asFields(wi));
  const undo = canUndo(plan, today) ? plan.simUndo : null,
    last = addDays(plan.goal.date!, -1);
  const out: SeasonData = {
    state: "plan",
    date: today,
    message,
    title: "Your season ahead",
    text: sim
      ? `Try a change and see ${event ? "race day" : "your fitness"} move. Nothing is saved until you apply it.`
      : "This starts from your fitness today, which hasn't come in from Intervals.icu yet. Open Today first, then come back.",
    sim: null,
    now: [
      ...(plan.timeOff || [])
        .filter((o) => o.to >= today)
        .map((o) => ({ title: "Time off", text: range(o), button: "Cancel", send: { do: "cancel", from: o.from } })),
      ...(undo
        ? [
            {
              title: `Last change: ${undo.name}`,
              text: `Undo puts the coming days back as they were on ${short(undo.at)}, before it.`,
              button: "Undo",
              send: { do: "undo" },
            },
          ]
        : []),
    ],
    counts: sim ? countsNote(plan) : "",
  };
  if (!sim) return out;
  const days: Day[] = [];
  if (wi.kind === "off" && !wi.skip) for (let d = today; d <= last; d = addDays(d, 1)) days.push(d);
  const round = (ps: FitPoint[]) => ps.map((p) => Math.round(p.ctl * 10) / 10);
  const base = round(sim.base),
    next = round(sim.next),
    all = [...base, ...next],
    band = bandOf(sim),
    end = (l: number[]) => Math.round(l[l.length - 1]);
  out.sim = {
    changes: changesToTry(plan, today).map(([id, name]) => ({ name, on: id === on, ask: { do: id } })),
    fields: [
      ...(days.length && wi.kind === "off"
        ? [
            {
              name: "First day off",
              options: days.map((d) => ({ name: dayLabel(d), on: d === wi.from, ask: { ...picked, from: d } })),
            },
          ]
        : []),
      ...fieldsOf(wi, plan).map(([id, name, value, options]) => ({
        name,
        options: options.map(([v, text]) => ({ name: text, on: v === value, ask: { ...picked, [id]: String(v) } })),
      })),
    ],
    note: fieldsNote(wi, plan),
    chart: {
      title: `Fitness to ${event ? "race day" : "the end of the plan"}`,
      goal: goalName(plan.goal),
      from: "Today",
      to: short(plan.goal.date!),
      plan: base,
      change: next,
      low: Math.floor(Math.min(...all) / 5) * 5,
      high: Math.ceil(Math.max(...all) / 5) * 5,
      band: band && { from: band.a, to: band.b, label: band.label },
      label: `Fitness from today to ${short(plan.goal.date!)}: ${end(base)} with the plan as it is, ${end(next)} with your change`,
    },
    at: event ? "On race day" : "At the end of the plan",
    stats: statsOf(sim),
    say: sayOf(sim, plan, today),
    weeks: sim.weeks.map(({ w, before, after }) => ({
      name: `Week ${w.n}`,
      day: short(w.start),
      rides: ridesChange(before.rides, after.rides, isRunGoal(plan.goal)),
      time: timeChange(before.time, after.time),
    })),
    apply: worthApplying(sim)
      ? {
          title: "Use this version",
          text: applyNote(plan, hasCoachAI(env)),
          button: "Apply",
          send: { ...picked, do: on, wait: BUSY_SEASON.join("\n") },
        }
      : null,
  };
  return out;
}
