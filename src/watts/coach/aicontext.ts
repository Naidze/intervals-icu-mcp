// What the AI is told about the plan and the rider, as short plain lines: today, yesterday, tomorrow, the days around
// them, strength, zones. Worked out here, so a model never has to count days or guess.

import { addDays } from "../../util.js";
import { isStrengthDay, sessionsOn } from "../plan/adapt.js";
import { gymDone, gymOn, mobilityLine, strengthWhose } from "../strength/gym.js";
import { autoDays } from "../strength/gymplan.js";
import { modelById, ownZones } from "../workouts/hrmodels.js";
import { ABILITY } from "../progress/profile.js";
import { isNew, startSession } from "../workouts/starttest.js";
import { rideByOn } from "../place.js";
import { allSessions, weekOf } from "../plan/planweeks.js";
import { PHASES, weekLoad } from "../plan/plan.js";
import { isRunGoal } from "../plan/methods.js";
import { rideHrZones } from "../account/owner.js";
import { CATEGORIES, exportBy, RUN_CATEGORIES, toIntervalsText, workoutById } from "../workouts/workouts.js";
import { fmtPace, paceAt } from "../workouts/sport.js";
import { gymLines } from "../strength/gymcoach.js";
import { fuelFor } from "../workouts/fuel.js";
import { nightText } from "../readiness/night.js";
import { brainLine } from "./brain.js";
import type { Day, Plan, Week } from "../../types.js";

// What the AI knows about the plan: compact, plain text.
// One plain line on what today is, so the coach doesn't take yesterday's ride (listed with the past sessions) for
// today's: the ride(s) planned, a day off, or a strength day with no ride.
// The day's other finished sessions (an extra gym session, physio...), apart from the main strength one.
const otherTxt = (plan: Plan, today: Day) => {
  const rest = sessionsOn(plan, today).filter((x) => x.id !== plan.lifts?.[today]?.id);
  return rest.length
    ? ` Also done today: ${rest.map((x) => `${x.name || x.type || "a session"} (${Math.round((x.time || 0) / 60)} min${x.kind === "run" ? ", a run" : x.kind === "ride" ? (x.commute ? ", a commute ride, not the planned workout" : ", an extra ride, not the planned workout") : x.kind === "other" ? ", not strength" : ", extra gym session"})`).join(", ")}.`
    : "";
};
// What a session is good for, from its library category, so a note can say why it helps ("rides like this
// build ...") from facts rather than a guess.
export function purposeOf(w: any) {
  if (!w) return "";
  const c = (w.sport === "run" ? RUN_CATEGORIES : CATEGORIES).find((x: any) => x.id === w.cat);
  return c?.blurb ? `${c.name}: ${c.blurb.replace(/\.$/, "")}` : "";
}
const purposeTxt = (ids: string[]) => {
  const bits = [...new Set(ids.map((id) => purposeOf(workoutById(id))).filter(Boolean))];
  return bits.length ? ` What it is good for: ${bits.join("; ")}.` : "";
};

// A finished strength (gym) session in words, with the numbers the Today card shows.
export const liftBits = (l: any) =>
  [
    l.time ? `${Math.round(l.time / 60)} min` : "",
    l.hr ? `average HR ${l.hr}` : "",
    l.maxHr ? `max HR ${l.maxHr}` : "",
    l.load ? `load ${l.load}` : "",
  ]
    .filter(Boolean)
    .join(", ");
const liftTxt = (l: any) => `${l.name || "Strength training"}${liftBits(l) ? ` (${liftBits(l)})` : ""}`;
const LIFT_HOW = "Only these numbers are known, not the exercises, sets or weights, so never name exercises.";

// What today's session from the app is for, in the library's own words (a physio's or an own one has none).
const gymAbout = (plan: Plan, today: Day) =>
  gymOn(plan, today)
    .filter((x) => !x.s.own && !x.e.done)
    .map((x) => ` What "${x.s.n}" is: ${x.s.about}`)
    .join("");
// Which of Today's three notes is being written: the morning's, the one before the workout (after the check-in), or the recap.
export type Phase = "morning" | "before" | "after";
export function notePhase(plan: Plan, today: Day): Phase {
  const session = allSessions(plan).find((s) => s.date === today && s.status !== "skipped");
  if (session?.status === "done") return "after";
  const c = plan.readiness?.date === today && plan.readiness.checkin;
  return c?.feel || c?.sick ? "before" : "morning";
}
// Without it the AI wrote the same words for the morning and for the ride.
export function momentLine(plan: Plan, today: Day) {
  const s = allSessions(plan).find((x) => x.date === today && x.status === "planned"),
    w = s && workoutById(s.workoutId);
  if (!w) return "";
  if (notePhase(plan, today) === "morning")
    return "\nNOTE MOMENT: early in the day. The note is about how today looks: how ready the rider is, and why this session fits today or was changed. How to do it, and what to eat and drink, comes in a later note.";
  const old = plan.note?.date === today ? plan.note.phases?.morning : "",
    fuel = fuelFor(w);
  return `\nNOTE MOMENT: after the check-in, getting ready for the session. If it was just changed, say why first. Then how to do it: pacing and what to focus on${fuel ? `, and a few words on fuelling that agree with this (for the session planned now): "${[fuel.before, fuel.text].filter(Boolean).join(" ")}"` : ""}.${old ? ` The rider has already read this morning's note, so say something new: "${old}"` : ""}`;
}
export function todayLine(plan: Plan, today: Day) {
  return todayText(plan, today) + gymAbout(plan, today);
}
function todayText(plan: Plan, today: Day) {
  const rides = allSessions(plan).filter((s) => s.date === today);
  const live = rides.filter((s) => s.status !== "skipped");
  const next = allSessions(plan).find((s) => s.date > today && s.status === "planned");
  const nextTxt = next ? ` Next ride: ${workoutById(next.workoutId)?.name} on ${next.date}.` : "";
  const strength = isStrengthDay(plan, today);
  if (live.length) {
    const what = live
      .map((s) => `${workoutById(s.workoutId)?.name} (${s.status}${s.adapted ? ", adjusted" : ""})`)
      .join(" and ");
    const lift = plan.lifts?.[today];
    const also = lift
      ? ` The rider has also done their strength session today: ${liftTxt(lift)}; give it a word of credit too.`
      : strength
        ? ` It is also a strength day ${strengthWhose(plan, today)}.`
        : "";
    const done = live.filter((s) => s.status === "done");
    // A finished ride is spelled out: with "(done)" alone, models took the day for a rest day and only
    // talked about the next ride.
    if (done.length) {
      const how = done
        .map((s) => {
          const a = s.actual || {};
          const bits = [
            a.time ? `${Math.round(a.time / 60)} min` : "",
            a.load ? `${a.load} TSS` : "",
            a.score != null ? `workout score ${Number(a.score).toFixed(1)}/10` : "",
            a.debrief || "",
          ].filter(Boolean);
          return `${workoutById(s.workoutId)?.name}${bits.length ? ` (${bits.join(", ")})` : ""}`;
        })
        .join(" and ");
      const left = live.filter((s) => s.status !== "done").map((s) => workoutById(s.workoutId)?.name);
      return `TODAY (${today}): a riding day, NOT a rest day. The rider has already done today's ride: ${how}.${purposeTxt(done.map((s) => s.workoutId))}${left.length ? ` Still to ride today: ${left.join(" and ")}.` : ""}${also} So today's note is about the finished ride (how it went, recovery and fuelling for the rest of the day), not a ride still to do.${left.length ? "" : nextTxt}`;
    }
    // The steps of what's still to do, so "a similar run" or "the same but shorter" can be built from them.
    const steps = live
      .filter((s) => s.status === "planned")
      .map((s) => {
        const w = workoutById(s.workoutId);
        return w?.steps
          ? ` ${w.name} steps (${w.sport === "run" ? "% of threshold pace" : rideByOn(plan, s.date) === "hr" ? "heart rate zones" : "% of FTP"}): ${toIntervalsText(
              w.steps,
              w.sport === "run"
                ? { sport: "run" }
                : exportBy("ride", { rideBy: rideByOn(plan, s.date), rideHr: (plan as any).rideHr }),
            )
              .split("\n")
              .map((x: string) => x.replace(/^[-\s]+/, "").trim())
              .filter(Boolean)
              .join("; ")}.`
          : "";
      })
      .join("");
    return `TODAY (${today}): ${what}.${steps}${purposeTxt(live.map((s) => s.workoutId))}${also}${otherTxt(plan, today)}`;
  }
  const skipped = rides.length ? ` (${workoutById(rides[0].workoutId)?.name} was taken off)` : "";
  const lift = plan.lifts?.[today];
  // A finished strength session is spelled out like a finished ride: with "is done (66 min)" alone, models
  // wrote the same "focus on recovery" note as before the session and never said how it went.
  if (lift)
    return `TODAY (${today}): no ride${skipped}, a strength day. The rider has ALREADY DONE today's strength session ${strengthWhose(plan, today)}: ${liftTxt(lift)}.${otherTxt(plan, today)} So today's note is about the finished session: credit for getting it done, how hard it was going by the heart rate and load, then recovery and fuelling for the rest of the day. ${LIFT_HOW}${nextTxt}`;
  return `TODAY (${today}): no ride${skipped}.${otherTxt(plan, today)} ${strength ? (gymOn(plan, today).some((x) => x.s.kind === "strength") ? `It is a strength day ${strengthWhose(plan, today)}${gymDone(plan, today) ? "" : ", not recorded yet"}, so today's note is about that session (recovery, fuelling, keeping the legs fresh), not a ride.` : "It is a strength day: the rider does their own strength session, planned outside Watts Next, and it isn't recorded yet, so today's note is about that day (recovery, fuelling, keeping the legs fresh), not a ride.") : "It is a rest day."}${mobilityLine(plan, today)}${nextTxt}`;
}

// One plain line on what yesterday was, so the coach doesn't guess it from the weekly strength days or the
// sessions list (it once called a rest day after Thursday's strength session "strength day yesterday").
export function yesterdayLine(plan: Plan, today: Day) {
  const y = addDays(today, -1);
  const rides = allSessions(plan).filter((s) => s.date === y);
  const done = rides
    .filter((s) => s.status === "done")
    .map((s) => workoutById(s.workoutId)?.name)
    .filter(Boolean);
  const lift = plan.lifts?.[y];
  const run = plan.runs?.[y];
  const bits = [
    done.length ? `rode ${done.join(" and ")}` : "",
    lift
      ? `did a strength session (${Math.round((lift.time || 0) / 60)} min)`
      : isStrengthDay(plan, y)
        ? "had a strength day planned (no session recorded)"
        : "",
    run ? `ran ${Math.round((run.time || 0) / 60)} min` : "",
  ].filter(Boolean);
  return `YESTERDAY (${y}): ${bits.length ? `the rider ${bits.join(", ")}.` : "a rest day: no ride, no strength session, no run."}${lift || isStrengthDay(plan, y) ? "" : " It was NOT a strength day."}`;
}

// One plain line on what tomorrow holds, by its workout name and kind, so a note or answer about tomorrow never
// guesses it (on Mon 14 Dec a note called Tuesday's Endurance 60 a "recovery ride", while an old chat message
// said Endurance 30).
const KIND: Record<string, string> = {
  quality: "a key session",
  long: "the long ride",
  easy: "an easy ride",
  endurance: "an endurance ride",
  openers: "openers",
  test: "a test",
};
export function tomorrowLine(plan: Plan, today: Day) {
  const d = addDays(today, 1);
  const live = allSessions(plan).filter((s) => s.date === d && s.status !== "skipped");
  const strength =
    (isStrengthDay(plan, d) ? ` It is a strength day ${strengthWhose(plan, d)}.` : "") + mobilityLine(plan, d);
  if (!live.length) return `TOMORROW (${d}): no ride.${strength}`;
  const what = live
    .map((s) => {
      const w = workoutById(s.workoutId);
      const kind = w?.sport === "run" ? "a run" : KIND[s.role!] || "a ride";
      return `${w?.name} (${Math.round((w?.duration || 0) / 60)} min, ${w?.tss} TSS, ${kind}${s.status === "done" ? ", already done" : ""})`;
    })
    .join(" and ");
  return `TOMORROW (${d}): ${what}. Call it by this name; it is not a recovery ride unless its name says so.${strength}`;
}

// Every date in text the AI reads gets its weekday ("Sat 2026-12-05"): models are poor at working out weekdays
// from dates, and a note that says "moved to Friday" about a Saturday ride misleads the rider.
const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const withWeekdays = (text: string) =>
  String(text).replace(/(?<![\w-])(\d{4}-\d{2}-\d{2})(?![\w-])/g, (d) => {
    const t = Date.parse(d + "T12:00:00Z");
    return Number.isNaN(t) ? d : `${WD[new Date(t).getUTCDay()]} ${d}`;
  });

// When the last strength session was and when the next one is, counted here so the AI never works it out
// itself (it said "strength yesterday" on a Wednesday after a Monday session).
export function strengthLine(plan: Plan, today: Day) {
  const ago = (n: number) => (n === 0 ? "today" : n === 1 ? "yesterday, 1 day before today" : `${n} days before today`);
  const ahead = (n: number) => (n === 0 ? "today" : n === 1 ? "tomorrow" : `in ${n} days`);
  let last = null,
    next = null;
  for (let n = 0; n <= 14 && last == null; n++) {
    const d = addDays(today, -n);
    if (plan.lifts?.[d] || (n > 0 && isStrengthDay(plan, d))) last = n;
  }
  for (let n = 0; n <= 14 && next == null; n++)
    if (isStrengthDay(plan, addDays(today, n)) && !(n === 0 && plan.lifts?.[today])) next = n;
  if (last == null && next == null) return "";
  return `Strength sessions: ${last == null ? "none in the last 2 weeks" : `last on ${addDays(today, -last)} (${ago(last)})`}; ${next == null ? "none planned in the next 2 weeks" : `next on ${addDays(today, next)} (${ahead(next)})`}. Use these, never work out how long ago strength was yourself.`;
}

// One line per day, the empty ones too: with only the days that had sessions, Llama 4 Scout filled the gaps
// itself (15 Dec: it said Mon 21 and Tue 22 Dec had Endurance 60, while the Plan showed a strength day and a rest
// day there).
export function dayLines(plan: Plan, from: Day, to: Day) {
  const out: string[] = [];
  const ss = allSessions(plan);
  for (
    let d = from < plan.start ? plan.start : from;
    d <= to && (!plan.goal?.date || d <= plan.goal.date);
    d = addDays(d, 1)
  ) {
    const strength = isStrengthDay(plan, d) ? `, strength day ${strengthWhose(plan, d)}` : "";
    const mine = ss.filter((s) => s.date === d);
    for (const s of mine) {
      const w = workoutById(s.workoutId);
      out.push(
        `${d}: ${w.id}, ${w.name}${w.sport === "run" ? " (run)" : ""}, ${Math.round(w.duration / 60)}, ${w.tss}, ${s.status}${s.adapted ? " (adjusted)" : ""}, ${s.role}${s.rpe ? `, RPE ${s.rpe}` : ""}${s.status === "done" && s.actual?.debrief ? ` (${s.actual.debrief})` : ""}${strength}`,
      );
    }
    if (!mine.length) out.push(`${d}: no ride${strength || ", rest day"}`);
    else if (mine.every((s) => s.status === "skipped"))
      out.push(
        `${d}: no ride now (the planned one was skipped${mine.some((s) => s.instead) ? ", they chose mobility instead" : ""})${strength}`,
      );
  }
  return out;
}

// Last night's watch data, for the coach: left out of readiness or not, and why (night.ts).
const nightLine = (n: any) =>
  !n
    ? ""
    : n.ignored
      ? ` Last night's watch data (sleep, HRV, resting HR, Body Battery) is left out of readiness${n.choice ? " at the athlete's request" : ` because the watch stopped recording${n.auto?.from ? ` at ${n.auto.from}` : ""}`}; don't treat it as a bad night.`
      : n.auto
        ? ` ${nightText(n.auto)} Last night still counts; the athlete can ask to leave it out.`
        : "";

/** For a rider without sleep, HRV or resting HR (wear.tsx): r is the day's readiness, c the check-in. */
export const noBodyLine = (r: any, c: any) =>
  r?.noBody
    ? ` The athlete has NO watch or ring data: no sleep, HRV, resting HR or Body Battery. Never mention or guess such numbers and don't tell them to get a watch. ${c?.feel || c?.sick ? `Readiness rests on their training and today's check-in${c.slept ? ` (slept ${["", "badly", "OK", "well"][c.slept]})` : ""}.` : "They haven't checked in today, so the score says little about how they are: don't quote it, go by how they say they feel and slept, and ask when it matters."}`
    : "";

// The heart rate zones picked in Settings: the training data tools only know Intervals.icu's.
/** For a rider whose rides go by heart rate (no power meter, or their choice). */
export const HR_LINE =
  "The athlete's rides go by HEART RATE, not power: talk about heart rate zones, bpm and how it should feel, never watts, FTP or %. Sprints and efforts under 2 minutes go by feel. (The % in workout steps are only for building workouts.)";
/** For a rider with power only indoors (place.ts). today: what today's ride goes by. */
export const placeLine = (today: "power" | "hr") =>
  `The athlete has a power meter ONLY INDOORS: indoor rides go by power (watts), outdoor rides by heart rate (zones and bpm, never watts or %). Today's ride counts as ${today === "hr" ? "OUTDOORS" : "INDOORS"}. They change a ride with the Indoors / Outdoors buttons on Today or on its day; you can't change it for them.`;
function hrZonesLine(athlete: any, today: "power" | "hr"): string[] {
  const usesHr = athlete?.rideBy === "hr" || athlete?.meterIn,
    z = usesHr ? rideHrZones(athlete) : null;
  const by = usesHr
    ? [
        (athlete.meterIn ? placeLine(today) : HR_LINE) +
          (z ? ` Ride zones, bpm: ${z.max.map((t: number, i: number) => `Z${i + 1} to ${t}`).join(", ")}.` : ""),
      ]
    : [];
  // One ride set to the other (place.ts).
  if (athlete && !athlete.meterIn && today !== (athlete.rideBy || "power"))
    by.push(
      today === "hr"
        ? "By the athlete's choice TODAY'S ride goes by HEART RATE: talk about its zones and bpm, not watts."
        : "By the athlete's choice TODAY'S ride goes by POWER (watts).",
    );
  const tops = (sport: "ride" | "run") =>
    ownZones(athlete, sport)
      ?.max.map((t, i) => `Z${i + 1} to ${t}`)
      .join(", ");
  const ride = tops("ride"),
    run = tops("run");
  if (!ride && !run) return by;
  const m = modelById(athlete?.myHr?.model);
  return [
    ...by,
    `The athlete's own heart rate zones${m ? ` (${m.label})` : ""}, bpm; use these, not the ones in Intervals.icu:${ride ? ` rides ${ride}.` : ""}${run ? ` runs ${run}.` : ""}`,
  ];
}

// back / ahead: days of sessions before and after today; log: how many recent changes. The chat sends less (see
// CHAT_CONTEXT): smaller prompts answer faster and use fewer neurons.
export function planContext(
  plan: any,
  today: string,
  athlete: any,
  { back = 7, ahead = 14, log = 5, calendar = null, brain = null, gym = null, garmin = null }: any = {},
) {
  const wk = weekOf(plan, today);
  const r = plan.readiness && plan.readiness.date === today ? plan.readiness : null;
  const lines = [
    `Today is ${today}. ${athlete?.rideBy === "hr" && !athlete.meterIn ? "" : `Rider FTP ${athlete?.ftp || "unknown"} W. `}Threshold running pace ${athlete?.runPace || athlete?.myPace ? fmtPace(paceAt(100, athlete.runPace || athlete.myPace)) + "/km" : "unknown"}.`,
    ...hrZonesLine(athlete, rideByOn(plan, today)),
    plan.goal?.sport === "run"
      ? "This is a RUNNING plan: the sessions are runs (steps in % of threshold pace). Rides are cross-training unless the athlete asks for one."
      : "This is a CYCLING plan: the sessions are rides (steps in % of FTP). The athlete can ask for a run on any day.",
    brainLine(brain),
    isNew(plan)
      ? "The athlete is NEW to structured training and doesn't know terms like FTP, zones, threshold or TSS. Use plain words, say how an effort should feel, and explain a term in a few words the first time you need it."
      : "",
    startSession(plan)?.status === "planned"
      ? `The session on ${startSession(plan)!.date} is their first test: it finds the numbers their workouts are set from. Until then new athletes go by feel.`
      : "",
    `Goal: ${plan.goal.type === "event" ? `${plan.goal.name} on ${plan.goal.date} (${plan.goal.focus})` : plan.goal.type}. Plan ${plan.start} to ${plan.goal.date}, level ${plan.level}.`,
    wk
      ? `This is week ${wk.n} of ${plan.weeks.length}, ${PHASES[wk.phase].name} phase${wk.recovery ? " (recovery week)" : ""}.`
      : "",
    // Week numbers with their dates, so "make week 5 the recovery week" means the right days.
    "Weeks (number: Monday to Sunday, phase, load): " +
      plan.weeks
        .filter((w: any) => addDays(w.start, 6) >= addDays(today, -7))
        .slice(0, 8)
        .map(
          (w: Week) =>
            `week ${w.n}: ${w.start} to ${addDays(w.start, 6)}, ${PHASES[w.phase].name}${w.recovery ? ", RECOVERY WEEK" : ""}, ${weekLoad(w)} TSS`,
        )
        .join("; "),
    `Strength training days (${
      autoDays(plan).length
        ? `${autoDays(plan)
            .map((d) => ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][d - 1])
            .join(", ")} planned by Watts Next, any other set by the rider's own coach`
        : "set by the rider's own coach"
    }; never plan hard rides on them or the day after): ${(plan.strength || []).map((d: number) => ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][d - 1]).join(", ") || "none"}.${Object.keys(plan.strengthDates || {}).length ? ` One-off strength days: ${Object.keys(plan.strengthDates).sort().join(", ")}.` : ""}${Object.keys(plan.strengthOff || {}).length ? ` Skipped this once (normal days, no strength): ${Object.keys(plan.strengthOff).sort().join(", ")}.` : ""}`,
    strengthLine(plan, today),
    `Riding time per weekday (min): ${JSON.stringify(plan.days)}.`,
    plan.focus && ABILITY[plan.focus.id]
      ? `Weak spot from the rider's ${isRunGoal(plan.goal) ? "pace" : "power"} profile: ${ABILITY[plan.focus.id].about}. On purpose, a key ${isRunGoal(plan.goal) ? "run" : "ride"} trains it ${plan.focus.every === 2 ? "every two or three weeks" : "about once a month"}.`
      : "",
    wk?.days ? `This week only (changed by the rider; days not listed have no ride): ${JSON.stringify(wk.days)}.` : "",
    (plan.timeOff || []).some((o: any) => o.to >= today)
      ? `Time off (the rider is away, no rides; don't plan any there unless asked): ${plan.timeOff
          .filter((o: any) => o.to >= today)
          .map((o: any) => `${o.from} to ${o.to}`)
          .join("; ")}.`
      : "",
    yesterdayLine(plan, today),
    todayLine(plan, today),
    tomorrowLine(plan, today),
    r
      ? `Readiness today ${r.score}/100 (${r.band}). Reasons: ${r.reasons.map((x: any) => x.text).join("; ") || "none"}. Form ${r.form == null ? "unknown" : Math.round(r.form)}.${nightLine(r.night)}${noBodyLine(r, r.checkin)}`
      : "No readiness data yet today.",
    `Every day from ${back} days ago to ${ahead} days ahead (date: workout id, name, minutes, load, status, role). A day with no ride says so: never say a day has a ride or workout that isn't on its line here.`,
    ...dayLines(plan, addDays(today, -back), addDays(today, ahead)),
    gym ? gymLines(plan, gym, today, ahead) : "",
    garminLine(garmin, today),
    calendar ? calendarLine(calendar) : "",
    `Runs (not planned, the rider runs occasionally; they add fatigue): ${
      Object.entries(plan.runs || {})
        .filter(([d]) => d >= addDays(today, -14))
        .map(([d, r]: [string, any]) => `${d} ${Math.round(r.time / 60)} min load ${r.load}`)
        .join("; ") || "none in the last 2 weeks"
    }.`,
    // Dated, because a log line written yesterday says "today's ride" about yesterday.
    'Recent changes (date: text; "today" in a line means that line\'s date): ' +
      ((plan.log || [])
        .slice(0, log)
        .map((l: any) => `${l.date || l.at}: ${l.text}`)
        .join(" | ") || "none"),
  ];
  return withWeekdays(lines.filter(Boolean).join("\n"));
}

// What Garmin sent for today (garminsent.ts): what Intervals.icu doesn't have, or has later.
function garminLine(snap: any, today: string) {
  if (snap?.date !== today) return "";
  const { sleep: s, bb, stress, hrv, rhr } = snap,
    night = s?.lastNight ? s : null,
    hm = (m: number) => `${Math.floor(m / 60)} h ${m % 60} min`;
  const facts = [
    night
      ? `slept ${hm(Math.round(night.secs / 60))}${night.score != null ? `, sleep score ${night.score}` : ""}${night.deep ? ` (deep ${hm(night.deep)}, REM ${hm(night.rem)}, awake ${hm(night.awake)})` : ""}`
      : "",
    hrv && hrv.d === today ? `overnight HRV ${hrv.last} ms` : "",
    rhr && rhr.d === today ? `resting heart rate ${rhr.now} bpm` : "",
    bb ? `Body Battery ${bb.now} at the last sync${bb.high != null ? `, highest ${bb.high}` : ""}` : "",
    stress ? `stress ${Math.round(stress.roll)} on average over 3 days` : "",
  ].filter(Boolean);
  return facts.length ? `From the athlete's Garmin today: ${facts.join("; ")}.` : "";
}

// Workouts and notes on the athlete's Intervals.icu calendar that aren't the plan's (sync.ts otherEvents).
const calendarLine = (items: any[]) =>
  "Other items on the athlete's Intervals.icu calendar, NOT part of the plan (added by hand or by another app; delete_workout or delete_calendar_entry removes one by its id): " +
  (items.length
    ? items
        .map(
          (e) =>
            `${e.date}: ${e.name}${e.category === "NOTE" ? " (note)" : e.minutes ? `, ${e.minutes} min` : ""} (id ${e.id})`,
        )
        .join("; ")
    : "none") +
  ".";

// When no AI wrote a note that fits, a plain one from the plan, so a wrong note never stays up.
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const dayWords = (d: Day, today: Day) => {
  if (d === addDays(today, 1)) return "tomorrow";
  const t = new Date(d + "T12:00:00Z");
  return `on ${WD[t.getUTCDay()]} ${t.getUTCDate()} ${MONTHS[t.getUTCMonth()]}`;
};
