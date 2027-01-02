// One day of the plan as data, for the phone app (api.ts): what it holds and everything that can be done with it. The same
// rules and words as the day page (daypages.tsx). Every `send` goes back to /api/v1/day/<date> as it is and ends up in
// that page's dayAction.

import type { Action, DayData, Send } from "./apptypes.js";
import { isStrengthDay, isStrengthSkipped, isWeeklyStrength } from "./adapt.js";
import { rideTotal, scoreVerdict } from "./cards.js";
import { dayLabel, daysBetween } from "./days.js";
import { STATUS } from "./daypages.js";
import { fuelFor } from "./fuel.js";
import { longDur, summaryLine } from "./graph.js";
import { graphData } from "./graphdata.js";
import { askHref } from "./debriefcard.js";
import { gymOn } from "./gym.js";
import { gymCards } from "./gymdata.js";
import { alternatives, canSwitchSport, makeUpDay, moveTargets, sessionAt } from "./manage.js";
import { isRunGoal } from "./methods.js";
import { placeOn, rideByOn, thrOn } from "./place.js";
import { focusNote, roleSport } from "./roles.js";
import { weekOf } from "./planweeks.js";
import { sportOf, thrFor, unitsOf } from "./sport.js";
import { aboutFor, workoutById } from "./workouts.js";
import { alsoRow, othersOn, placeChoice, workoutData } from "./workoutdata.js";

export function dayData(
  { ftp, thr = ftp, trace = null, athlete = null, liftTrace = null, debrief = null, te = null }: any,
  plan: any,
  date: string,
  today: string,
  message = "",
): DayData {
  thr = thrOn(thr, plan, date);
  const planRuns = isRunGoal(plan.goal),
    planNoun = planRuns ? "run" : "ride",
    planDay = planRuns ? "running" : "riding";
  const U = unitsOf(thr),
    s: any = sessionAt(plan, date),
    day = dayLabel(date, { weekday: "long", day: "numeric", month: "long" });
  const editable = date >= today && !!weekOf(plan, date),
    oneOff = plan.strengthDates?.[date],
    weekly = isWeeklyStrength(plan, date),
    skippedLift = isStrengthSkipped(plan, date);
  const gym = gymOn(plan, date),
    lift = gym.find((x) => x.s.kind === "strength"),
    mobility = gym.some((x) => x.s.kind === "mobility" && !x.s.physio);
  const send = (what: string, more: Record<string, string> = {}): Send => ({ do: what, ...more });
  const out: DayData = {
    state: "plan",
    date,
    message,
    head: { sign: null, line: day, title: "", text: "" },
    workout: null,
    notes: [],
    offers: [],
    others: othersOn({ thr, traces: liftTrace, te }, plan, date),
    also: alsoRow(plan, date, (x) => !x.commute),
    gym: gymCards(plan, date, today),
    choices: [],
    swap: [],
    move: [],
    actions: [],
  };
  const add = (title: string, text: string, button: string, act: Send, sure?: string) =>
    out.actions.push({ title, text, button, send: act, ...(sure ? { sure } : {}) } satisfies Action);
  // What only the website has so far.
  const go = (title: string, text: string, button: string, open: string) =>
    out.actions.push({ title, text, button, send: send("open"), open });

  const r = plan.runs?.[date];
  if (r && !out.others.some((x) => x.sign === "run"))
    out.notes.push(
      `Run: ${longDur(r.time)}${r.load ? `, load ${r.load}` : ""}. Runs count toward your fatigue, and a hard or long one eases the next day's key ride.`,
    );

  const strengthRow = () =>
    weekly
      ? add(
          "Skip strength this time",
          "Only this day becomes a normal day. Your weekly strength days stay.",
          "Skip",
          send("skipstrength"),
        )
      : skippedLift
        ? add("Make it a strength day again", `No hard ${planNoun} the next day.`, "Undo", send("unskipstrength"))
        : add(
            "Make this a strength day",
            `${s ? `The ${sportOf(workoutById(s.workoutId))} comes off your calendar. ` : ""}No hard ${planNoun} the next day.`,
            "Change",
            send("strength"),
          );
  const gymRows = () => {
    gym.forEach(({ s: g }) =>
      add(
        `Take ${g.n} off`,
        g.kind === "strength" ? "The day stays a strength day." : "Nothing else changes.",
        "Remove",
        send("ungym", { id: g.id }),
      ),
    );
    if (!lift && isStrengthDay(plan, date))
      go(
        "Want a session to follow?",
        "Pick one from the strength library. Your own coach's session needs nothing here.",
        "Browse",
        `/workouts?s=strength&for=${date}`,
      );
    if (!mobility)
      go(
        "Add mobility",
        `10 minutes to an hour. No load, your ${planNoun}s stay.`,
        "Browse",
        `/workouts?s=mobility&for=${date}`,
      );
  };

  if (oneOff) {
    const was = oneOff.ride && workoutById(oneOff.ride.workoutId);
    out.head = {
      sign: "strength",
      line: day,
      title: "Strength day",
      text: `${lift ? `${lift.s.n}, ${lift.e.min} min` : "Your strength session"}${was ? ` instead of ${was.name}` : ""}. No hard ${planNoun} that day or the next.`,
    };
    if (editable) {
      gymRows();
      add(
        `Make it a ${planDay} day again`,
        was ? `${was.name} comes back.` : "It stops being a strength day.",
        "Undo",
        send("unstrength"),
      );
    }
    return out;
  }
  if (!s) {
    const ran = !!r;
    out.head = {
      sign: weekly ? "strength" : ran ? null : "rest",
      line: day,
      title: weekly ? "Strength day" : ran ? (planRuns ? "No run planned" : "No ride planned") : "Rest day",
      text: weekly
        ? `One of your weekly strength days${lift ? `: ${lift.s.n}, ${lift.e.min} min` : ""}.`
        : skippedLift
          ? "You skipped strength this time."
          : "",
    };
    if (editable) {
      gymRows();
      go(
        `Want to ${planNoun}${weekly ? " anyway" : ""}?`,
        "Pick any workout in the library and use “Put on my plan”.",
        "Pick a workout",
        `/workouts?${planRuns ? "s=run&" : ""}for=${date}`,
      );
      strengthRow();
    }
    return out;
  }

  const w = workoutById(s.workoutId),
    u = unitsOf(thrFor(thr, s, trace))(w),
    run = sportOf(w) === "run",
    noun = run ? "run" : "ride",
    done = s.status === "done",
    a = s.actual;
  const open = s.status === "planned" && editable,
    hasOriginal = s.original && s.original !== s.workoutId,
    original = hasOriginal ? workoutById(s.original).name : "";
  const line = [
    day,
    s.status === "planned" ? roleSport(plan, s, w) : STATUS[s.status as keyof typeof STATUS],
    s.adapted ? "adjusted" : "",
  ]
    .filter(Boolean)
    .join(" · ");
  const week = weekOf(plan, date),
    rides = (week?.sessions || [])
      .filter((x: any) => x.status !== "skipped")
      .sort((x: any, y: any) => x.date.localeCompare(y.date));
  const nth = rides.indexOf(s) + 1,
    toGo = daysBetween(today, date),
    per = fuelFor(w)?.per;
  // The first sentence says what it is; the rest is with the steps.
  const text = done
    ? (a ? rideTotal(a) : summaryLine(w, u)) + (a?.score != null ? ` · ${scoreVerdict(a.score)}` : "")
    : `${summaryLine(w, u)}. ${aboutFor(w, u).split(/(?<=[.!?])\s/)[0]}`;
  out.head = { sign: sportOf(w), line, title: w.name, text };
  out.workout = {
    ...workoutData(
      { athlete, thr, trace, debrief, te },
      plan,
      s,
      w,
      u,
      line,
      a?.ride?.name && a.ride.name !== w.name ? a.ride.name : "",
    ),
    line,
    text,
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
  };
  const reason = focusNote(plan, s);
  if (reason) out.notes.push(reason);
  if (hasOriginal && !open) out.notes.push(`Originally ${original}.`);
  if (done) {
    if (debrief) go("Go deeper", "Your coach has these numbers.", "Ask", askHref("", date));
    if (a) go("Share", "Post it to your story, on a photo or as a sticker.", "Share", `/share/${date}`);
    if (a?.ids?.length) add("Not this workout?", `Keep it as an extra ${noun}.`, "Remove from plan", send("unmatch"));
    return out;
  }
  if (s.status === "skipped" && editable) {
    add(
      "Bring it back",
      s.instead
        ? "You chose mobility instead. It goes back on your calendar in its place."
        : "It goes back on your Intervals.icu calendar.",
      "Bring back",
      send("unskip"),
    );
    return out;
  }
  if (!open) {
    const again = editable ? null : makeUpDay(plan, date, today);
    if (again)
      add(
        "Still want to do it?",
        `It can take the place of ${again.instead} on ${dayLabel(again.date)}.`,
        "Move",
        send("makeup"),
      );
    return out;
  }

  if (hasOriginal)
    out.offers.push({
      text: `Originally ${original}.`,
      button: "Bring back",
      send: send("set", { workout: s.original }),
    });
  if (s.start)
    out.offers.push({
      text: "Skip the test? What was planned here comes back.",
      button: "Skip the test",
      send: send("skiptest"),
    });
  if (!run && (plan.rideIn || athlete?.hasMeter !== false)) out.choices.push(placeChoice(plan, s));
  const alt = alternatives(s, placeOn(plan, date) ? rideByOn(plan, date) === "hr" : !!plan.goal?.hr);
  out.swap = (
    [
      ["Similar", alt.similar],
      ["Shorter", alt.shorter],
      ["Easier", alt.easier],
      ["Harder", alt.harder],
      [`Easy ${noun} instead`, alt.easy],
    ] as [string, any[]][]
  )
    .filter(([, list]) => list.length)
    .map(([title, list]) => ({
      title,
      list: list.map((x) => ({
        id: x.id,
        name: x.name,
        text: `${longDur(x.duration)} · ${x.tss} TSS · level ${x.level}`,
        graph: graphData(x.steps, U(x)),
        send: send("set", { workout: x.id }),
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
    send: send("move", { to: t.date }),
  }));
  if (canSwitchSport(s))
    add(
      run ? "Ride instead" : "Run instead",
      `The same kind of session, as a ${run ? "ride" : "run"}.`,
      run ? "Ride" : "Run",
      send(run ? "ride" : "run"),
    );
  strengthRow();
  gymRows();
  add(`Skip this ${noun}`, "It's removed from your Intervals.icu calendar.", "Skip", send("skip"));
  return out;
}
