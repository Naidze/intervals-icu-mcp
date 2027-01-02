// The plan as data, for the phone app (api.ts): the same facts and words as the Plan page (planpages.tsx).

import { hasCoachAI } from "../coach/ai.js";
import type { PlanData, PlanLine, PlanWeek, Sign } from "../phone/apptypes.js";
import { dayLabel, daysBetween } from "../days.js";
import { longDur } from "../workouts/graph.js";
import { addDays } from "../../util.js";
import { LEVELS, PHASES, goalName, phaseAbout, weekLoad, weekTime } from "./plan.js";
import { BUSY_DAILY, changeText, dailyText, END_SURE, formWord, planMenu, raceOutlook } from "./planpages.js";
import { type PlanRow, weekRows } from "./planrows.js";
import { weekOf } from "./planweeks.js";
import { isRunGoal } from "./methods.js";
import { UNDO_DAYS, canUndo } from "./season.js";
import { scoreOf, weekData } from "../today/todaydata.js";
import { unitsOf } from "../workouts/sport.js";

const short = { day: "numeric", month: "short" } as const,
  plural = (n: number) => `${n} ${n === 1 ? "week" : "weeks"}`;

const lineOf = (x: PlanRow, today: string): PlanLine => ({
  date: x.date,
  day: x.kind === "mobility" ? "" : dayLabel(x.date),
  kind: x.kind,
  sign: x.sign as Sign,
  name: x.name,
  text: [x.role, x.time, x.load != null ? `${x.load} TSS` : ""].filter(Boolean).join(" · "),
  mark: x.done ? "done" : x.s?.status === "missed" ? "missed" : x.kind === "ride" && x.s?.adapted ? "changed" : "",
  score: "",
  ...scoreOf(x.s),
  total: [x.time, x.time && x.load != null ? `${x.load} TSS` : ""].filter(Boolean).join(" · "),
  today: x.date === today,
  past: x.date < today,
});

export function planData(
  { env = null, thr = null, check = false }: { env?: any; thr?: any; check?: boolean },
  plan: any,
  today: string,
): PlanData {
  const goal = plan.goal,
    run = isRunGoal(goal),
    cur = weekOf(plan, today),
    toGo = daysBetween(today, goal.date),
    o = raceOutlook(plan, today);
  const loads: number[] = plan.weeks.map(weekLoad),
    most = Math.max(...loads, 1),
    peak = plan.weeks[loads.indexOf(Math.max(...loads))];
  const at = cur ? plan.weeks.indexOf(cur) : today < plan.start ? -1 : plan.weeks.length,
    ahead = plan.weeks.length - at - 1;
  return {
    state: "plan",
    date: today,
    check,
    goal: {
      line:
        dayLabel(goal.date, { weekday: "short", day: "numeric", month: "long", year: "numeric" }) +
        (toGo > 0 ? ` · ${toGo} ${toGo === 1 ? "day" : "days"} to go` : toGo === 0 ? " · Today" : " · Finished"),
      name: goalName(goal),
      text:
        (cur
          ? `Week ${cur.n} of ${plan.weeks.length}, ${cur.recovery ? "a recovery week in " : "in "}${PHASES[cur.phase].name.toLowerCase()}.`
          : today < plan.start
            ? `Starts ${dayLabel(plan.start)}, ${plural(plan.weeks.length)}.`
            : `${plural(plan.weeks.length)}.`) +
        (o?.fit ? ` ${run ? "Run" : "Ride"} it as it stands and you arrive ${formWord(o.fit.form)}.` : ""),
    },
    stats: [
      ...(o?.fit
        ? [
            { value: `${Math.round(o.fit.ctlNow)} → ${Math.round(o.fit.ctl)}`, name: "Fitness by race day" },
            { value: `${o.fit.form >= 0 ? "+" : ""}${Math.round(o.fit.form)}`, name: "Race-day form" },
          ]
        : []),
      ...(o?.taper ? [{ value: dayLabel(o.taper, short), name: "Taper starts" }] : []),
      ...(o?.fit ? [] : [{ value: String(weekLoad(peak)), name: `TSS in week ${peak.n}, the biggest` }]),
      ...(o?.fit || o?.taper ? [] : [{ value: String(ahead), name: "Weeks after this" }]),
    ],
    weeks: plan.weeks.map((w: any, i: number): PlanWeek => {
      const last = addDays(w.start, 6),
        away = (plan.timeOff || []).some((x: any) => x.from <= last && x.to >= w.start);
      return {
        n: w.n,
        title: `Week ${w.n}`,
        text: [
          dayLabel(w.start, short),
          w.recovery ? "Recovery" : PHASES[w.phase].name,
          away ? "time off" : w.days ? (w === cur ? "this week only" : "own hours") : "",
        ]
          .filter(Boolean)
          .join(" · "),
        total: `${longDur(weekTime(w))} · ${loads[i]} TSS`,
        phase: w.phase,
        height: Math.max(3, Math.round((loads[i] / most) * 100)),
        current: i === at,
        past: i < at,
        lines: weekRows(plan, w).map((x) => lineOf(x, today)),
      };
    }),
    race: goal.type === "event",
    phases: ([...new Set(plan.weeks.map((w: any) => w.phase))] as string[]).map((p) => ({
      id: p,
      name: PHASES[p].name,
      text: phaseAbout(p, goal),
    })),
    about: {
      hint: plan.builder === "ai" ? "Built by the AI coach" : LEVELS[plan.level][0],
      text: [
        ...(plan.builder === "ai" && plan.aiSummary ? [String(plan.aiSummary)] : []),
        `${dayLabel(plan.start)} to ${dayLabel(goal.date)}, ${plural(plan.weeks.length)}, ${LEVELS[plan.level][0].toLowerCase()}. Shorter bars between the others are recovery weeks, so your body can absorb the work.`,
      ],
    },
    changes: (plan.log || [])
      .filter((l: any) => (l.at || l.date || "") >= addDays(today, -14))
      .slice(0, 8)
      .map((l: any) => ({ day: dayLabel(l.date || l.at), text: changeText(l) })),
    offers: [
      ...(canUndo(plan, today)
        ? [
            {
              text: `Plan updated: ${plan.simUndo.name || "your change is in"}. You can undo it for ${UNDO_DAYS} days.`,
              button: "Undo",
              send: { do: "undo" },
            },
          ]
        : []),
      {
        text: `Intervals.icu calendar: ${plan.syncedThrough ? `synced up to ${dayLabel(plan.syncedThrough)}` : "not on it yet"}.`,
        button: "Sync now",
        send: { do: "sync" },
      },
    ],
    now: cur ? weekData(plan, cur, unitsOf(thr), today) : null,
    daily:
      env && hasCoachAI(env) && !run
        ? {
            hint: plan.aiDaily ? "AI coach" : "Training rules",
            text: dailyText(plan),
            button: plan.aiDaily ? "Use the training rules" : "Let the AI coach decide",
            send: { do: "daily", ai: plan.aiDaily ? 0 : 1, ...(plan.aiDaily ? {} : { wait: BUSY_DAILY.join("\n") }) },
          }
        : null,
    actions: [
      {
        title: "Intervals.icu calendar",
        text: plan.syncedThrough ? `Synced up to ${dayLabel(plan.syncedThrough)}.` : "Not on your calendar yet.",
        button: "Sync now",
        send: { do: "sync" },
      },
      {
        title: "End this plan",
        text: `Completed ${run ? "runs" : "rides"} stay.`,
        button: "End",
        send: { do: "end" },
        sure: END_SURE,
      },
    ],
    menu: planMenu(!!cur, run),
  };
}
