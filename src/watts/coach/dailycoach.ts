// The coach chat for riders on daily suggestions (no plan). No plan tools: the AI answers in JSON with its reply,
// optionally a library workout for today (it replaces today's suggestion, and the calendar entry when it was sent)
// and facts to remember or forget (brain.ts). Same chat chain as the plan coach (askChatJSON).

import { addDays } from "../../util.js";
import { HR_LINE, placeLine, withWeekdays, noBodyLine } from "./aicontext.js";
import { askChatJSON, readJSON } from "./ai.js";
import { addFact, brainLine, forgetByText, type Brain } from "./brain.js";
import { isHardCat } from "../plan/methods.js";
import { thrAt } from "../place.js";
import { libraryFor, workoutById } from "../workouts/workouts.js";
import { isHardActivity, type Pick, type Recent, type SuggestState } from "../today/suggest.js";
import { findSessions, gymDraft, idsToNames, kitWords, type GymCtx } from "../strength/gymcoach.js";
import { gymById } from "../strength/gym.js";
import { fmtPace, paceAt } from "../workouts/sport.js";
import { asksWorkoutChoices } from "./chatasks.js";
import { workoutChoices } from "./chattools.js";
import type { Env } from "../../types.js";
import { weekday } from "../days.js";

const WD = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export const DAILY_PROMPT = `You are the athlete's cycling and running coach inside their training app. They don't follow a plan: each day the app suggests one workout from its library, from their readiness, their last two weeks and their preferences. Answer briefly and concretely, from the data given, like a coach on their side.
Answer with JSON only: {"reply": "your answer, plain text, no markdown", "workout_id": null or a library id, "workout_options": [], "session": null or {"id": "", "date": "YYYY-MM-DD", "avoid": [], "max_minutes": null}, "remember": [], "forget": []}
- workout_options: for an open workout suggestion ("suggest me some light spin workout for today"), give up to three distinct library IDs from "Library for today" that fit the request. Light spins are recovery rides. Set workout_id to null. The app shows choices the athlete can open and save. If they agree without naming an option, ask them to pick one from the card.
- workout_id: only when the athlete asks for a different workout today, a shorter or longer one, another sport, or easier/harder. Pick from the "Library for today" list only; it replaces today's suggestion. Otherwise null. Say in the reply what you picked and why, in one sentence.
- session: a strength or mobility session, only when the athlete asks for one or agrees to one you offered. An id from "Strength and mobility sessions" only; the date is today unless they name another. avoid: any of deep_knee_bends, jumps, bending_forward, weight_on_hands, arms_overhead, weights; max_minutes for a shorter one. The app shows it as a preview to save, so don't say it is saved. Never name exercises, sets or weights of your own, and nothing heavy the day before a hard or long day.
- Pain or an injury: session null. Don't suggest strength, stretches or physio exercises for it; offer an easier day and say to see a doctor or physio. Sessions from the athlete's physio are never yours to change or judge. Ordinary sore or tired muscles are not an injury.
- Keep about 80% easy: never a hard session the day after a hard one, not when readiness is low or they feel ill; a rest-day suggestion stays rest unless they ask to train.
- remember: lasting facts the athlete told you about themselves (injury, routine, work or family limits, gear, likes, goals), one short sentence each in the second person. forget: facts from the profile that no longer hold, in the profile's words. Not moods or one-off plans.
- Follow the "What you know about the athlete" line. Never invent sessions they did; the recent activities list is all there is.
- Write dates like "Wed 2 Dec", "today" or "tomorrow", never YYYY-MM-DD.`;

export function dailyContext(
  state: SuggestState,
  pick: Pick | null,
  recent: Recent,
  acts: any[],
  ready: any,
  athlete: any,
  brain: Brain | null,
  today: string,
  gym: GymCtx | null = null,
  also: string | null = null,
  checkin: any = null,
) {
  const p = state.prefs!;
  const w = pick?.id ? workoutById(pick.id) : null;
  const pace = athlete?.runPace || athlete?.myPace;
  const lines = [
    `Today is ${today}. ${athlete?.meterIn ? placeLine(thrAt({ rideIn: true, rideBy: athlete.rideBy }, pick?.place).rideBy) + ` FTP ${athlete?.ftp || "unknown"} W.` : athlete?.rideBy === "hr" ? HR_LINE : `FTP ${athlete?.ftp || "unknown"} W.`} Threshold running pace ${pace ? fmtPace(paceAt(100, pace)) + "/km" : "unknown"}.`,
    `Preferences: ${p.sport === "both" ? `rides and runs, ${p.runShare}% of suggestions runs` : p.sport === "run" ? "runs only" : "rides only"}; level ${p.level}; time per weekday: ${WD.map((d, i) => `${d} ${p.minutes[i + 1] ? p.minutes[i + 1] + " min" : "rest"}`).join(", ")}.`,
    brainLine(brain),
    ready
      ? `Readiness today ${ready.score}/100 (${ready.band}). Reasons: ${ready.reasons.map((r: any) => r.text).join("; ") || "none"}. Form ${ready.form == null ? "unknown" : Math.round(ready.form)}.${noBodyLine(ready, checkin)}`
      : "No readiness data today.",
    pick?.gym
      ? `For today they chose a ${gymById(pick.gym)?.kind || "strength"} session, ${gymById(pick.gym)?.n} (${pick.gym}), instead of the suggestion ${w?.name}.`
      : pick
        ? w
          ? `Today's suggestion: ${w.name} (id ${w.id}, ${w.sport === "run" ? "run" : "ride"}, ${w.cat}, ${Math.round(w.duration / 60)} min, load ${w.tss}), a ${pick.kind} day. Why: ${pick.why}${pick.sent ? " It is on their Intervals.icu calendar." : ""}`
          : `Today is a rest day. Why: ${pick.why}`
        : "No suggestion yet today.",
    recent.doneToday.length
      ? `Done today: ${recent.doneToday.map((a: any) => `${a.name || a.type} ${Math.round((a.moving_time || 0) / 60)} min`).join("; ")}.`
      : "Nothing done yet today.",
    "Activities in the last 14 days (date: type, minutes, load, hard?): " +
      ((acts || [])
        .filter((a) => String(a.start_date_local || "").slice(0, 10) >= addDays(today, -14))
        .map(
          (a) =>
            `${String(a.start_date_local).slice(0, 10)}: ${a.type}${a.commute ? " (commute)" : ""}, ${Math.round((a.moving_time || 0) / 60)} min, load ${Math.round(a.icu_training_load || 0)}${isHardActivity(a) ? ", hard" : ""}`,
        )
        .join("; ") || "none"),
    p.gym?.strength
      ? `Strength ${p.gym.strength} times a week from the app's library, on easy and rest days.`
      : "The app plans no strength for them (they may have their own coach for it).",
    also ? `The app also offers today: ${gymById(also)?.n} (${also}).` : "",
    gym
      ? `Strength equipment: ${kitWords(gym.kit)}. Strength and mobility sessions (id|kind|name|minutes|for):\n${(["strength", "mobility"] as const).flatMap((kind) => findSessions({ kind }, gym, 60).sessions.map((s) => `${s.id}|${kind}|${s.name}|${s.minutes}|${s.for}`)).join("\n")}`
      : "",
    `Library for today (id|sport|category|minutes|level), up to ${p.minutes[weekday(today)] || 60} min:\n${libraryLines(p.minutes[weekday(today)] || 60, p.sport, athlete?.rideBy === "hr")}`,
  ];
  return withWeekdays(lines.filter(Boolean).join("\n"));
}

// A short library list for the day: per category the workouts closest to the day's time (rides, runs or both).
export function libraryLines(minutes: number, sport: string, hr = false) {
  const out: string[] = [];
  for (const sp of sport === "both" ? ["ride", "run"] : [sport]) {
    const max = (sp === "run" ? Math.max(30, Math.round(minutes * 0.85)) : minutes) + 5;
    const lib = libraryFor(sp, hr).filter((w: any) => w.duration <= max * 60 && w.cat !== "test");
    const cats = [...new Set(lib.map((w: any) => w.cat))];
    for (const c of cats)
      lib
        .filter((w: any) => w.cat === c)
        .sort((a: any, b: any) => b.duration - a.duration)
        .slice(0, 4)
        .forEach((w: any) => out.push(`${w.id}|${sp}|${w.cat}|${Math.round(w.duration / 60)}|${w.level}`));
  }
  return out.join("\n");
}

// The answer, applied: today's pick changed (state) and facts remembered (brain). The caller saves both.
export async function dailyAnswer(
  env: Env,
  state: SuggestState,
  brain: Brain,
  history: { role: string; text: string }[],
  context: string,
  today: string,
  gym: GymCtx | null = null,
) {
  const res = await askChatJSON(env, DAILY_PROMPT, context, history);
  const j: any = readJSON(res.text) || {};
  const reply = idsToNames(String(j.reply || "").trim()) || "Sorry, I don't have an answer for that.";
  const changes: string[] = [];
  const remembered: any[] = [];
  const minutes = state.prefs?.minutes[weekday(today)] || 60;
  const ask = history.filter((m) => m.role === "user").at(-1)?.text || "";
  const offering = !!j.workout_options?.length || asksWorkoutChoices(ask);
  const allowed = new Set(
    offering
      ? context
          .split("\n")
          .filter((line) => /^[\w-]+\|(ride|run)\|/.test(line))
          .map((line) => line.split("|")[0])
      : [],
  );
  const choices = workoutChoices(
    j.workout_options?.length ? j.workout_options : offering ? [j.workout_id] : [],
    today,
    ask,
    minutes,
    allowed,
  ).map((d) => ({ ...d, calendarOnly: true }));
  const w = !offering && j.workout_id ? workoutById(String(j.workout_id)) : null;
  // Only a library workout that fits the day (a little slack for runs' shorter times).
  if (w && !w.custom && w.duration <= (minutes + 10) * 60) {
    const old = state.picks[today];
    if (old?.id !== w.id) {
      state.picks[today] = {
        id: w.id,
        seed: old?.seed || 0,
        kind: isHardCat(w.cat) ? "hard" : w.cat === "recovery" ? "recovery" : "easy",
        sport: w.sport === "run" ? "run" : "ride",
        cat: w.cat,
        why: "Picked with your coach in chat.",
        sent: old?.sent,
        at: new Date().toISOString(),
      };
      changes.push(`Today's suggestion is now ${w.name}.`);
    }
  }
  let draft = null,
    refused = "";
  if (gym && j.session?.id) {
    const r = gymDraft(
      null,
      {
        ...j.session,
        session_id: j.session.id,
        date: String(j.session.date || "").match(/\d{4}-\d{2}-\d{2}/)?.[0] || today,
      },
      gym,
      today,
      history
        .filter((m) => m.role === "user")
        .slice(-3)
        .map((m) => m.text),
    );
    if (r.draft) draft = r.draft;
    // The reply may already promise it: say what the app did instead.
    else
      refused = r.pain
        ? "I won't pick exercises for pain or an injury. Take today easier, and see a doctor or physio if it stays or gets worse."
        : "I couldn't fit that session. Ask for another one, or pick it under Workouts.";
  }
  for (const f of Array.isArray(j.remember) ? j.remember.slice(0, 3) : []) {
    const { fact } = addFact(brain, null, f, "coach");
    if (fact) remembered.push({ text: fact.text, branch: fact.branch });
  }
  for (const f of Array.isArray(j.forget) ? j.forget.slice(0, 3) : []) {
    const gone = forgetByText(brain, f);
    if (gone) remembered.push({ forgot: gone.text });
  }
  return { reply: refused || reply, changes, remembered, draft, choices, via: res.via, model: res.model };
}
