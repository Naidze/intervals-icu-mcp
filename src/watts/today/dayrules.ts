// What a day of the plan holds and what can be done with it, in words: the one place for it. The website draws it
// (daypages.tsx) and the phone app gets it as data (daydata.ts). Every `send` ends up in dayAction (daypages.tsx).

import { isStrengthDay, isStrengthSkipped, isWeeklyStrength } from "../plan/adapt.js";
import type { Action, Send } from "../phone/apptypes.js";
import { rideTotal, scoreVerdict } from "../ui/cards.js";
import { dayLabel, daysBetween } from "../days.js";
import { askHref } from "../workouts/debriefcard.js";
import { fuelFor } from "../workouts/fuel.js";
import { longDur, summaryLine } from "../workouts/graph.js";
import { gymOn } from "../strength/gym.js";
import { alternatives, canSwitchSport, makeUpDay, sessionAt } from "../plan/manage.js";
import { isRunGoal } from "../plan/methods.js";
import { placeOn, rideByOn, thrOn } from "../place.js";
import { weekOf } from "../plan/planweeks.js";
import { focusNote, roleSport } from "../plan/roles.js";
import { sportOf, thrFor, unitsOf } from "../workouts/sport.js";
import { aboutFor, workoutById } from "../workouts/workouts.js";

const STATUS: Record<string, string> = { done: "Done", missed: "Missed", skipped: "Skipped" };

const act = (title: string, text: string, button: string, what: string, more: Record<string, string> = {}): Action => ({
  title,
  text,
  button,
  send: { do: what, ...more } satisfies Send,
});
const go = (title: string, text: string, button: string, open: string): Action => ({
  ...act(title, text, button, "open"),
  open,
});

/** The day's workout: its head, its numbers, and what can be done with it. */
function workoutRules(plan: any, s: any, date: string, today: string, editable: boolean, day: string, u: any) {
  const w = workoutById(s.workoutId),
    run = sportOf(w) === "run",
    noun = run ? "run" : "ride",
    a = s.actual,
    done = s.status === "done",
    open = s.status === "planned" && editable;
  const week = weekOf(plan, date),
    rides = (week?.sessions || []).filter((x) => x.status !== "skipped").sort((x, y) => x.date.localeCompare(y.date)),
    nth = rides.indexOf(s) + 1,
    toGo = daysBetween(today, date),
    per = fuelFor(w)?.per,
    again = done || editable ? null : makeUpDay(plan, date, today);
  return {
    w,
    u,
    run,
    noun,
    a,
    done,
    open,
    line: [day, s.status === "planned" ? roleSport(plan, s, w) : STATUS[s.status], s.adapted ? "adjusted" : ""]
      .filter(Boolean)
      .join(" · "),
    // The first sentence says what it is; the rest is with the steps.
    text: done
      ? (a ? rideTotal(a) : summaryLine(w, u)) + (a?.score != null ? ` · ${scoreVerdict(a.score)}` : "")
      : `${summaryLine(w, u)}. ${aboutFor(w, u).split(/(?<=[.!?])\s/)[0]}`,
    stats: [
      ...(s.status === "planned" && toGo > 0
        ? [{ value: String(toGo), name: toGo === 1 ? "Day to go" : "Days to go" }]
        : []),
      ...(per ? [{ value: per, name: "Carbs" }] : []),
      ...(w.tss ? [{ value: String(Math.round(w.tss)), name: "TSS" }] : []),
      ...(nth
        ? [
            {
              value: `${nth} of ${rides.length}`,
              name: `${run ? "Runs" : "Rides"} ${week === weekOf(plan, today) ? "this" : "that"} week`,
            },
          ]
        : []),
    ],
    /** The ride's own name, when it isn't the workout's. */
    rideName: a?.ride?.name && a.ride.name !== w.name ? (a.ride.name as string) : "",
    /** The workout that was planned, when another one took its place. */
    original: s.original && s.original !== s.workoutId ? workoutById(s.original).name : "",
    /** A key ride put here for the rider's weak spot (Athlete profile) says so. */
    reason: focusNote(plan, s),
    makeUpOn: again ? dayLabel(again.date) : "",
    rows: {
      deeper: go("Go deeper", "Your coach has these numbers.", "Ask", askHref("", date)),
      share: a ? go("Share", "Post it to your story, on a photo or as a sticker.", "Share", `/share/${date}`) : null,
      unmatch: a?.ids?.length
        ? act("Not this workout?", `Keep it as an extra ${noun}.`, "Remove from plan", "unmatch")
        : null,
      unskip: act(
        "Bring it back",
        s.instead
          ? "You chose mobility instead. It goes back on your calendar in its place."
          : "It goes back on your Intervals.icu calendar.",
        "Bring back",
        "unskip",
      ),
      makeUp: again
        ? act(
            "Still want to do it?",
            `It can take the place of ${again.instead} on ${dayLabel(again.date)}.`,
            "Move",
            "makeup",
          )
        : null,
      switchSport: canSwitchSport(s)
        ? act(
            run ? "Ride instead" : "Run instead",
            `The same kind of session, as a ${run ? "ride" : "run"}.`,
            run ? "Ride" : "Run",
            run ? "ride" : "run",
          )
        : null,
      skip: act(`Skip this ${noun}`, "It's removed from your Intervals.icu calendar.", "Skip", "skip"),
    },
  };
}

/** The workouts that could take the day's place, in groups. */
export function swapsFor(plan: any, s: any, date: string): { title: string; list: any[] }[] {
  const alt = alternatives(s, placeOn(plan, date) ? rideByOn(plan, date) === "hr" : !!plan.goal?.hr),
    noun = sportOf(workoutById(s.workoutId)) === "run" ? "run" : "ride";
  return [
    { title: "Similar", list: alt.similar },
    { title: "Shorter", list: alt.shorter },
    { title: "Easier", list: alt.easier },
    { title: "Harder", list: alt.harder },
    { title: `Easy ${noun} instead`, list: alt.easy },
  ].filter((x) => x.list.length);
}

/** trace: the ride that was done, whose FTP its numbers keep. */
export function dayRules({ thr, trace = null }: { thr: any; trace?: any }, plan: any, date: string, today: string) {
  thr = thrOn(thr, plan, date);
  // What the plan is made of: a day with no workout, or a strength day, has no sport of its own.
  const planRuns = isRunGoal(plan.goal),
    planNoun = planRuns ? "run" : "ride";
  const U = unitsOf(thr),
    s: any = sessionAt(plan, date),
    day = dayLabel(date, { weekday: "long", day: "numeric", month: "long" }),
    editable = date >= today && !!weekOf(plan, date);
  const oneOff = plan.strengthDates?.[date],
    was = oneOff?.ride ? workoutById(oneOff.ride.workoutId) : null,
    weekly = isWeeklyStrength(plan, date),
    skippedLift = isStrengthSkipped(plan, date);
  const gym = gymOn(plan, date),
    lift = gym.find((x) => x.s.kind === "strength"),
    mobility = gym.some((x) => x.s.kind === "mobility" && !x.s.physio),
    liftText = lift ? `${lift.s.n}, ${lift.e.min} min` : "";
  const r = plan.runs?.[date];
  return {
    thr,
    U,
    s,
    day,
    editable,
    oneOff,
    weekly,
    skippedLift,
    mobility,
    /** A run on the day (runs aren't planned; they come from your activities), for days kept without a card for it. */
    runLine: r
      ? `Run: ${longDur(r.time)}${r.load ? `, load ${r.load}` : ""}. Runs count toward your fatigue, and a hard or long one eases the next day's key ride.`
      : "",
    /** The head of a day without a workout. */
    empty: oneOff
      ? {
          sign: "strength" as const,
          title: "Strength day",
          text: `${liftText || "Your strength session"}${was ? ` instead of ${was.name}` : ""}. No hard ${planNoun} ${date === today ? "today or tomorrow" : "that day or the next"}.`,
        }
      : {
          sign: weekly ? ("strength" as const) : r ? null : ("rest" as const),
          title: weekly ? "Strength day" : r ? `No ${planNoun} planned` : "Rest day",
          text: weekly
            ? `One of your weekly strength days${liftText ? `: ${liftText}` : ""}.`
            : skippedLift
              ? "You skipped strength this time."
              : "",
        },
    rows: {
      // Strength and mobility from the library: taking it off, and picking one.
      gym: gym.map(({ s: g }) =>
        act(
          `Take ${g.n} off`,
          g.kind === "strength" ? "The day stays a strength day." : "Nothing else changes.",
          "Remove",
          "ungym",
          { id: g.id },
        ),
      ),
      pickStrength:
        !lift && isStrengthDay(plan, date)
          ? go(
              "Want a session to follow?",
              "Pick one from the strength library. Your own coach's session needs nothing here.",
              "Browse",
              `/workouts?s=strength&for=${date}`,
            )
          : null,
      addMobility: mobility
        ? null
        : go(
            "Add mobility",
            `10 minutes to an hour. No load, your ${planNoun}s stay.`,
            "Browse",
            `/workouts?s=mobility&for=${date}`,
          ),
      // A weekly strength day can be skipped this once (and put back); any other day can become a strength day.
      strength: weekly
        ? act(
            "Skip strength this time",
            "Only this day becomes a normal day. Your weekly strength days stay.",
            "Skip",
            "skipstrength",
          )
        : skippedLift
          ? act("Make it a strength day again", `No hard ${planNoun} the next day.`, "Undo", "unskipstrength")
          : act(
              "Make this a strength day",
              `${s ? `The ${sportOf(workoutById(s.workoutId))} comes off your calendar. ` : ""}No hard ${planNoun} the next day.`,
              "Change",
              "strength",
            ),
      unstrength: act(
        `Make it a ${planRuns ? "running" : "riding"} day again`,
        was ? `${was.name} comes back.` : "It stops being a strength day.",
        "Undo",
        "unstrength",
      ),
      pickWorkout: go(
        `Want to ${planNoun}${weekly ? " anyway" : ""}?`,
        "Pick any workout in the library and use “Put on my plan”.",
        "Pick a workout",
        `/workouts?${planRuns ? "s=run&" : ""}for=${date}`,
      ),
    },
    workout:
      s && !oneOff
        ? workoutRules(plan, s, date, today, editable, day, unitsOf(thrFor(thr, s, trace))(workoutById(s.workoutId)))
        : null,
  };
}
