// The coach chat's own tools: what the models are told about them, and running them on the plan with the same checked
// functions as the buttons. The connector's tools are in coachtools.ts.

import { addDays } from "../../util.js";
import { putGym } from "../strength/gym.js";
import { makeStrength, moveSession, setRecoveryWeek, setWorkout, skipSession, undoStrength } from "../plan/manage.js";
import { buildDraft } from "../workouts/custom.js";
import {
  closestInLibrary,
  givesGuidance,
  plainAsk,
  sameInLibrary,
  searchLibrary,
  wantsOwn,
} from "../workouts/libfirst.js";
import { allSessions, minutesOn } from "../plan/planweeks.js";
import { CATEGORIES, flatten, libraryFor, RUN_CATEGORIES, workoutById } from "../workouts/workouts.js";
import { toTools } from "./workersai.js";
import {
  AVOID,
  draftSession,
  findSessions,
  type GymCtx,
  gymDraft,
  idsToNames,
  removeSession,
} from "../strength/gymcoach.js";
import { moreToolsDecl, runMcpTool } from "./coachtools.js";
import { nightChoice, setNight } from "../readiness/night.js";
import { addFact, BRANCHES, forgetByText, isBranch } from "./brain.js";
import type { Day, Plan } from "../../types.js";
import {
  askedMinutes,
  asksEasy,
  asksLightSpin,
  asksToSkip,
  CONFIRM,
  findItem,
  freshFor,
  namesOther,
  repsIn,
} from "./chatasks.js";
import { CALL_BITS, PLACEHOLDER, writtenName, writtenWorkout } from "./replycheck.js";

export const TOOLS = [
  {
    functionDeclarations: [
      {
        name: "find_workouts",
        description:
          "Search the workout library (rides or runs), always before building one. For a session like 3x10 min give reps 3 and rep_minutes 10. Returns id, name, minutes, load and level (1-10, harder is higher). Ride categories: " +
          CATEGORIES.map((c) => c.id).join(", ") +
          ". Run categories: " +
          RUN_CATEGORIES.map((c) => c.id).join(", ") +
          ".",
        parameters: {
          type: "OBJECT",
          properties: {
            sport: { type: "STRING", enum: ["ride", "run"] },
            category: { type: "STRING", enum: [...new Set([...CATEGORIES, ...RUN_CATEGORIES].map((c) => c.id))] },
            max_minutes: { type: "INTEGER" },
            min_minutes: { type: "INTEGER" },
            reps: { type: "INTEGER", description: "Number of efforts, for 3x10: 3" },
            rep_minutes: { type: "NUMBER", description: "Minutes per effort, for 3x10: 10" },
          },
          required: ["category"],
        },
      },
      {
        name: "suggest_workouts",
        description:
          "Show up to three distinct library rides or runs as alternatives for the same date (YYYY-MM-DD), using IDs from find_workouts. Each opens a preview. Nothing is scheduled until the athlete chooses one and saves it.",
        parameters: {
          type: "OBJECT",
          properties: { date: { type: "STRING" }, workout_ids: { type: "ARRAY", items: { type: "STRING" } } },
          required: ["date", "workout_ids"],
        },
      },
      {
        name: "move_ride",
        description:
          "Move the planned ride on one date to another date (YYYY-MM-DD). If the other date has a planned ride, they swap.",
        parameters: {
          type: "OBJECT",
          properties: { from: { type: "STRING" }, to: { type: "STRING" } },
          required: ["from", "to"],
        },
      },
      {
        name: "set_ride",
        description:
          "Put a library workout (ride or run) on a date: replaces that day's workout, or adds one on a rest day. One swap is shown to the athlete as a preview (steps and graph) with Save / Cancel and changes nothing until they agree.",
        parameters: {
          type: "OBJECT",
          properties: { date: { type: "STRING" }, workout_id: { type: "STRING" } },
          required: ["date", "workout_id"],
        },
      },
      {
        name: "strength_day",
        description:
          "Make a date a strength day for the rider's own strength session, outside the app (for a session with exercises use set_session), instead of riding: removes that day's ride, eases a hard ride the next day, and moves a displaced key ride to a free easy day if one fits. undo: true makes it a riding day again.",
        parameters: {
          type: "OBJECT",
          properties: { date: { type: "STRING" }, undo: { type: "BOOLEAN" } },
          required: ["date"],
        },
      },
      {
        name: "find_session",
        description:
          "Search strength or mobility sessions, foam rolling too (kind mobility) (the app's library and the ones the athlete built), already fitted to their equipment. Returns id, name, minutes, type and exercises.",
        parameters: {
          type: "OBJECT",
          properties: {
            kind: { type: "STRING", enum: ["strength", "mobility"] },
            sport: { type: "STRING", enum: ["ride", "run"] },
            max_minutes: { type: "INTEGER" },
            min_minutes: { type: "INTEGER" },
            avoid: {
              type: "ARRAY",
              items: { type: "STRING", enum: Object.keys(AVOID) },
              description: "Leave out exercises with these",
            },
          },
          required: ["kind"],
        },
      },
      {
        name: "set_session",
        description:
          "Put a strength or mobility session on a date, or change the one there (same session_id with avoid or max_minutes for a lighter version). Shown to the athlete as a preview with its exercises and Save / Cancel; nothing changes until they agree. A strength session makes the day a strength day.",
        parameters: {
          type: "OBJECT",
          properties: {
            date: { type: "STRING" },
            session_id: { type: "STRING", description: "An id from find_session or the plan data" },
            avoid: { type: "ARRAY", items: { type: "STRING", enum: Object.keys(AVOID) } },
            max_minutes: { type: "INTEGER" },
          },
          required: ["date", "session_id"],
        },
      },
      {
        name: "remove_session",
        description:
          "Take the strength or the mobility session off a date (a strength day becomes a normal day that once). Only when the athlete asks or agrees. Never a physio session.",
        parameters: {
          type: "OBJECT",
          properties: { date: { type: "STRING" }, kind: { type: "STRING", enum: ["strength", "mobility"] } },
          required: ["date", "kind"],
        },
      },
      {
        name: "remember",
        description:
          'Save a lasting fact about the athlete to their profile (the "What you know about the athlete" line), so you keep it in mind from now on: an injury or niggle, their schedule or habits, work and family limits, likes and dislikes, gear, goals. Only facts the athlete told you about themselves that will still matter in a few weeks; not today\'s mood, a one-off change or anything already in the plan data. The athlete sees it on their About you page and can remove it.',
        parameters: {
          type: "OBJECT",
          properties: {
            fact: {
              type: "STRING",
              description:
                "One short sentence in the second person, e.g. 'Left knee hurts on long climbs' or 'Works night shifts every other week'",
            },
            branch: { type: "STRING", enum: BRANCHES.map((b) => b.id) },
          },
          required: ["fact"],
        },
      },
      {
        name: "forget",
        description:
          'Remove a fact from the athlete\'s profile when they say it no longer holds ("my knee is fine now") or ask you to forget it.',
        parameters: {
          type: "OBJECT",
          properties: { fact: { type: "STRING", description: "The fact's words, as in the profile line" } },
          required: ["fact"],
        },
      },
      {
        name: "build_workout",
        description:
          "Build a ride (steps in % of FTP) or a run (steps in % of threshold pace) for a date and show it to the athlete as a preview with Save / Cancel. Nothing is saved until they agree; saving puts it on that day in place of the planned workout. Only when the athlete asks for one of your own, or describes a session find_workouts doesn't have; otherwise use set_ride with a library workout. A step is {minutes, percent} (steady), {minutes, from_percent, to_percent} (ramp) or {repeat, steps: [steady or ramp steps]}.",
        parameters: {
          type: "OBJECT",
          properties: {
            date: { type: "STRING" },
            sport: { type: "STRING", enum: ["ride", "run"] },
            name: { type: "STRING", description: "Short title, e.g. 'Threshold 2×8' or 'Tempo run 3×10'" },
            about: { type: "STRING", description: "One sentence on how to do it" },
            steps: {
              type: "ARRAY",
              items: {
                type: "OBJECT",
                properties: {
                  minutes: { type: "NUMBER" },
                  percent: { type: "NUMBER" },
                  from_percent: { type: "NUMBER" },
                  to_percent: { type: "NUMBER" },
                  label: { type: "STRING" },
                  repeat: { type: "INTEGER" },
                  steps: {
                    type: "ARRAY",
                    items: {
                      type: "OBJECT",
                      properties: {
                        minutes: { type: "NUMBER" },
                        percent: { type: "NUMBER" },
                        from_percent: { type: "NUMBER" },
                        to_percent: { type: "NUMBER" },
                        label: { type: "STRING" },
                      },
                      required: ["minutes"],
                    },
                  },
                },
              },
            },
          },
          required: ["date", "sport", "name", "steps"],
        },
      },
      {
        name: "recovery_week",
        description:
          "Make a plan week (by its number) the recovery week. instead_of: the recovery week it replaces, which becomes a normal training week (left out: the nearest recovery week). replan (default true): re-plan both weeks by the rules so the lighter rides move with it; false only moves the recovery marking and keeps the rides.",
        parameters: {
          type: "OBJECT",
          properties: { week: { type: "INTEGER" }, instead_of: { type: "INTEGER" }, replan: { type: "BOOLEAN" } },
          required: ["week"],
        },
      },
      {
        name: "skip_ride",
        description:
          "Skip the planned workout on a date (removes it from the calendar). Only when the athlete asks for a day off or to skip it; never to make room for another workout.",
        parameters: { type: "OBJECT", properties: { date: { type: "STRING" } }, required: ["date"] },
      },
      {
        name: "last_night",
        description:
          "Leave last night's watch data (sleep, HRV, resting HR, Body Battery) out of today's readiness, when the athlete says it's wrong (the watch died, was charging or wasn't worn). ignore false counts it again. Readiness and today's ride are then worked out again.",
        parameters: { type: "OBJECT", properties: { ignore: { type: "BOOLEAN" } }, required: ["ignore"] },
      },
    ],
  },
];
// The easiest a step may be pushed in an easy session: up to the top of Z2 (rides 75% FTP, runs 87% pace).
// Strides (under a minute) are fine in an easy run.
const EASY_MAX: Record<string, number> = { ride: 76, run: 87 };
const tooHard = (steps: any, sport: string | number) =>
  flatten(steps).some((st: any) => st.d >= 60 && Math.max(st.p ?? 0, st.from ?? 0, st.to ?? 0) > EASY_MAX[sport]);
const minutesOf = (steps: any) => Math.round(flatten(steps).reduce((a: any, st: any) => a + st.d, 0) / 60);
// An easy session of about `min` minutes: the library's own when one is that long, else the same shape.
export function easyWorkout(sport: string, min: number) {
  const cats = sport === "run" ? ["easy", "recovery"] : ["endurance", "recovery"];
  const lib = libraryFor(sport).filter(
    (w: any) => cats.includes(w.cat) && !/strides/i.test(w.id) && !tooHard(w.steps, sport),
  );
  const exact = lib
    .filter((w: any) => Math.abs(w.duration / 60 - min) <= 2)
    .sort((a: any, b: any) => cats.indexOf(a.cat) - cats.indexOf(b.cat))[0];
  if (exact) return { name: exact.name, about: exact.about, steps: exact.steps };
  const m = Math.max(20, Math.round(min));
  const R = (d: number, from: number, to: number, label: string) => ({
    d: d * 60,
    from,
    to,
    ...(label ? { label } : {}),
  });
  return sport === "run"
    ? {
        name: `Easy run ${m}`,
        about: "Relaxed Z2 running at a pace you could chat at.",
        steps: [R(5, 68, 77, "Warm-up jog"), { d: (m - 8) * 60, p: 79, label: "Easy" }, R(3, 77, 68, "Cool-down jog")],
      }
    : {
        name: `Endurance ${m}`,
        about: "Steady Z2 riding at a pace you could chat at.",
        steps: [R(10, 50, 65, "Warm-up"), { d: (m - 15) * 60, p: 68, label: "Endurance" }, R(5, 60, 50, "Cool-down")],
      };
}
// A library workout as a preview to Save.
export const libDraft = (w: any, date: Day, name = w.name) => ({
  kind: w.sport === "run" ? "run" : "ride",
  from: "coach",
  workoutId: w.id,
  name,
  date,
  steps: w.steps,
  ...(w.about ? { note: w.about } : {}),
  status: "pending",
});

export function workoutChoices(ids: unknown, date: Day, ask: string, availableMinutes: number, allowed?: Set<string>) {
  if (!Array.isArray(ids)) return [];
  const want = askedMinutes(ask),
    max = want || availableMinutes,
    easy = asksEasy(ask),
    spin = asksLightSpin(ask);
  const fits = (w: any) =>
    w &&
    !w.custom &&
    (!allowed || allowed.has(w.id)) &&
    w.duration <= max * 60 &&
    (!spin || (w.cat === "recovery" && w.sport !== "run")) &&
    (!easy || !tooHard(w.steps, w.sport === "run" ? "run" : "ride"));
  const picks = [...new Set(ids.filter((id) => typeof id === "string"))].map(workoutById).filter(fits).slice(0, 3);
  // A light spin can be offered at a few lengths even when a model picks just one recovery ride.
  if (spin && picks.length && picks.length < 3) {
    const others = libraryFor("ride").filter((w: any) => fits(w) && !picks.some((p) => p.id === w.id));
    others.sort(
      (a: any, b: any) => Math.abs(a.duration - picks[0].duration) - Math.abs(b.duration - picks[0].duration),
    );
    picks.push(...others.slice(0, 3 - picks.length));
  }
  return picks.map((w) => libDraft(w, date));
}
// Fixes a built workout that doesn't match the ask: an easy one with harder blocks, or the wrong length.
// Returns { draft } (maybe replaced), or { error } to send back to the model once for a structured workout.
function fitDraft(draft: any, ask: any, ctx: any) {
  const sport = draft.kind;
  const want = askedMinutes(ask);
  const got = minutesOf(draft.steps);
  const off = want && Math.abs(got - want) > Math.max(5, want * 0.1);
  if (asksEasy(ask) && (tooHard(draft.steps, sport) || off)) {
    const e = easyWorkout(sport, want || Math.min(got, 60));
    console.log(
      `chat: built ${got} min${tooHard(draft.steps, sport) ? " with harder blocks" : ""} for an easy ask; using ${e.name}`,
    );
    return {
      draft: {
        ...draft,
        name: /^(base|easy|recovery)\b/i.test(draft.name) && !/\d/.test(draft.name) ? draft.name : e.name,
        steps: e.steps,
        note: e.about,
      },
    };
  }
  if (off && !ctx.fitAsked) {
    ctx.fitAsked = true;
    return {
      error: `The athlete asked for ${want} minutes, but these steps add up to ${got}. Build it again so the steps add up to about ${want} minutes, warm-up and cool-down included.`,
    };
  }
  return { draft };
}

// The library comes first (libfirst.ts). A workout the coach built is swapped for the library's own when that has the
// same session ("3x10 tempo"), or when the athlete only asked for a kind of workout. For the latter the model first
// gets the closest ones to choose from; if it builds again, the closest is used. Null when building is right.
function libraryInstead(draft: any, ctx: any): { w?: any; error?: string } | null {
  if (!ctx.drafts || ctx.ask == null || wantsOwn((ctx.said || []).join("\n"))) return null;
  const want = askedMinutes(ctx.ask);
  // "build it" on its own: what it should be was said earlier, so the model's workout stands.
  if (!plainAsk(ctx.ask) && !(ctx.said || []).some(givesGuidance)) return null;
  const same = sameInLibrary(draft.steps, draft.kind, (ctx.said || [ctx.ask]).join("\n"), want);
  if (same) return { w: same };
  // Told how it should look, now or just before ("3x7 tempo", then "for tomorrow's ride"), or said yes to such a
  // session the coach described.
  if (
    !plainAsk(ctx.ask) ||
    (ctx.said || []).some(givesGuidance) ||
    (CONFIRM.test(ctx.lastUser || "") && repsIn(ctx.prev).length)
  )
    return null;
  const near = closestInLibrary(draft.steps, draft.kind, want, asksEasy(ctx.ask));
  if (!near.length) return null;
  if (ctx.libAsked || ctx.written) return { w: near[0] };
  ctx.libAsked = true;
  return {
    error: `The athlete didn't ask for a workout of your own, so use the library. Closest: ${near
      .slice(0, 6)
      .map((w: any) => `${w.id} (${w.name}, ${Math.round(w.duration / 60)} min, load ${w.tss})`)
      .join("; ")}. Put the best one on ${draft.date} with set_ride, or look further with find_workouts.`,
  };
}

// ctx: { lastUser: the athlete's latest message, drafts: [] collects workouts built for a preview }.
// remember / forget change the rider's profile (brain.ts), not the plan: the result has no "done", so the model gets
// another turn to answer in its own words, and the plan isn't synced for it. ctx.remembered lists what changed
// (shown under the answer; coachpage.tsx saves the profile).
function brainTool(name: string, a: any, ctx: any): any {
  if (!ctx.brain) return { error: "The profile isn't available right now." };
  if (name === "forget") {
    const f = forgetByText(ctx.brain, a.fact);
    if (!f) return { error: "No such fact in the profile." };
    ctx.remembered.push({ forgot: f.text });
    return { ok: true, forgotten: f.text };
  }
  const { fact, error } = addFact(ctx.brain, isBranch(a.branch) ? a.branch : null, a.fact, "coach");
  if (error || !fact) return { error: error || "Couldn't save it." };
  if (!ctx.remembered.some((r: any) => r.text === fact.text))
    ctx.remembered.push({ text: fact.text, branch: fact.branch });
  return { ok: true, saved: fact.text };
}

function runTool(plan: Plan, call: any, today: string, ctx: any = {}) {
  // Dates may come back as "Sat 2026-12-05", the way the AI sees them in the plan data.
  const a = { ...(call.args || {}) };
  for (const k of ["date", "from", "to"])
    if (typeof a[k] === "string") a[k] = (a[k].match(/\d{4}-\d{2}-\d{2}/) || [a[k]])[0];
  if (call.name === "find_workouts") {
    const sport =
      a.sport === "run" ||
      (!a.sport && RUN_CATEGORIES.some((c) => c.id === a.category) && !CATEGORIES.some((c) => c.id === a.category))
        ? "run"
        : "ride";
    const { list, missing } = searchLibrary(sport, a);
    return {
      workouts: list.map((w: any) => ({
        id: w.id,
        name: w.name,
        minutes: Math.round(w.duration / 60),
        load: w.tss,
        level: w.level,
      })),
      ...(missing
        ? {
            note: "The library has no session with those efforts. If the athlete asked for exactly that, build it with build_workout; these are others of the same kind.",
          }
        : {}),
    };
  }
  // Resting for a later session: a change on that day or after it doesn't help, the day before does.
  const event =
    ctx.lastUser != null &&
    ["set_ride", "suggest_workouts", "skip_ride", "build_workout", "custom_ride"].includes(call.name)
      ? freshFor(ctx.lastUser, today)
      : null;
  if (event && typeof a.date === "string" && a.date >= event) {
    const before = addDays(event, -1);
    return {
      error: `The athlete wants to be fresh for their session on ${event}, so change a ride BEFORE it: ${before}${before === today ? " (today)" : ""}, not ${a.date}. If ${before} has no ride, say so and change nothing.`,
    };
  }
  if (call.name === "suggest_workouts") {
    const date = String(a.date);
    const choices = workoutChoices(a.workout_ids, date, ctx.ask || "", minutesOn(plan, date) || 60);
    if (!choices.length)
      return { error: "Choose workouts from find_workouts that fit the athlete's request and available time." };
    const check = setWorkout(structuredClone(plan), date, choices[0].workoutId, today);
    if (check.error) return { error: check.error };
    ctx.choices = choices;
    return { ok: true, preview: "Showing workout options to the athlete." };
  }
  if (call.name === "build_workout" || call.name === "custom_ride") {
    const res = buildDraft({ ...a, sport: a.sport || (call.name === "custom_ride" ? "ride" : "") }, today);
    if (res.error) return { error: res.error };
    const lib = libraryInstead(res.draft, ctx);
    if (lib?.error) return { error: lib.error };
    if (lib?.w) {
      ctx.drafts.push(libDraft(lib.w, res.draft!.date));
      return {
        ok: true,
        preview: `Showing ${lib.w.name} from the library to the athlete for ${res.draft!.date}; it goes on the plan only when they agree.`,
      };
    }
    const fit = ctx.ask != null || ctx.lastUser != null ? fitDraft(res.draft, ctx.ask ?? ctx.lastUser, ctx) : res;
    if (fit.error) return { error: fit.error };
    res.draft = fit.draft;
    (ctx.drafts || []).push(res.draft);
    return {
      ok: true,
      preview: `Showing ${res.draft!.name} to the athlete for ${res.draft!.date}; it's saved only when they agree.`,
    };
  }
  // One workout swapped for a library one: a preview with its steps and graph first (like build_workout), so the
  // athlete sees what they get before anything changes. Several swaps in one answer (a week reshuffle) still
  // happen at once. A friend asked for "a similar run" and got only "Done", with no graph to check.
  if (call.name === "set_ride" && ctx.drafts && (!ctx.manySwaps || ctx.offerChoices)) {
    const date = String(a.date),
      w = workoutById(String(a.workout_id));
    const check = setWorkout(structuredClone(plan), date, String(a.workout_id), today);
    if (check.error) return { error: check.error };
    ctx.drafts.push(libDraft(w, date));
    return {
      ok: true,
      preview: `Showing ${w.name} to the athlete for ${date}; it goes on the plan only when they agree.`,
    };
  }
  const gym: GymCtx = ctx.gym || { kit: null, own: [] };
  if (call.name === "find_session") return findSessions(a, gym);
  if (call.name === "set_session") {
    const { draft, error } = gymDraft(plan, a, gym, today, ctx.said || []);
    if (!draft) return { error };
    // Several sessions in one answer (mobility on Wednesday and Saturday) go on at once, like several rides.
    if (ctx.drafts && !ctx.manyGym) {
      ctx.drafts.push(draft);
      return {
        ok: true,
        preview: `Showing ${draft.name} to the athlete for ${draft.date}; it goes on the plan only when they agree.`,
      };
    }
    const { s, items } = draftSession(draft)!,
      r = putGym(plan, s, items, draft.date, today);
    return r.error
      ? { error: r.error }
      : { ok: true, done: [r.text, ...(r.changes || []).map((c: any) => c.text)].join(" ") };
  }
  let res;
  if (call.name === "remove_session") res = removeSession(plan, a, today);
  else if (call.name === "move_ride") res = moveSession(plan, String(a.from), String(a.to), today);
  else if (call.name === "set_ride") res = setWorkout(plan, String(a.date), String(a.workout_id), today);
  else if (call.name === "skip_ride") {
    if (ctx.lastUser != null && !asksToSkip(ctx.lastUser))
      return {
        error:
          "The athlete didn't ask to skip. To replace the workout, use set_ride or build_workout; otherwise leave it.",
      };
    // "Remove 8x1 intervals on Saturday" while Saturday's plan workout is Endurance 2h with tempo: not that one.
    const planned = allSessions(plan).find((s) => s.date === String(a.date) && s.status === "planned");
    const other =
      planned && ctx.lastUser != null
        ? namesOther(ctx.lastUser, workoutById(planned.workoutId)?.name, ctx.calendar || [])
        : null;
    if (planned && other) {
      const item = findItem(ctx.calendar || [], String(a.date), other);
      return {
        error: item
          ? `The athlete named ${item.name}, which is on the calendar but not the plan's ${workoutById(planned.workoutId)?.name}. Delete it with ${item.category === "NOTE" ? "delete_calendar_entry" : "delete_workout"} (id ${item.id}) and leave the plan's workout.`
          : `The athlete named ${other}, not the plan's ${workoutById(planned.workoutId)?.name} on that day. Leave the plan's workout; say you can't find ${other} on their calendar.`,
      };
    }
    res = skipSession(plan, String(a.date), today);
  } else if (call.name === "last_night") {
    const ignore = a.ignore !== false && a.ignore !== "false";
    if (nightChoice(plan, today) === ignore)
      return { ok: true, done: ignore ? "Last night is already left out of readiness." : "Last night already counts." };
    setNight(plan, today, ignore, "coach");
    res = {
      text: ignore
        ? "Left last night's watch data out of today's readiness."
        : "Counted last night's watch data in today's readiness again.",
    };
  } else if (call.name === "recovery_week")
    res = setRecoveryWeek(plan, a.week, today, a.instead_of ?? null, {
      replan: a.replan !== false && a.replan !== "false",
    });
  else if (call.name === "strength_day") {
    res = a.undo ? undoStrength(plan, String(a.date), today) : makeStrength(plan, String(a.date), today);
    if (!res.error && res.changes?.length) res = { text: [res.text, ...res.changes.map((c) => c.text)].join(" ") };
  } else if (call.name === "remember" || call.name === "forget") return brainTool(call.name, a, ctx);
  else return { error: "Unknown tool." };
  return res.error ? { error: res.error } : { ok: true, done: res.text };
}
// (A connector tool's change is said by the model in its own words, so it gets another turn.)
export const isChange = (name: string) =>
  !["find_workouts", "find_session", "suggest_workouts", "more_tools", "remember", "forget"].includes(name) &&
  TOOLS[0].functionDeclarations.some((d: any) => d.name === name);
// The tools for this turn: the coach's own, more_tools, and the connector groups loaded so far (coachtools.ts).
export const declsNow = (ctx: any) => [
  ...TOOLS[0].functionDeclarations,
  ...(ctx.tools?.length
    ? [moreToolsDecl(ctx.tools), ...ctx.tools.filter((t: any) => ctx.groups.has(t.group)).map((t: any) => t.decl)]
    : []),
];
// One tool call: the coach's own (runTool) or the connector's (runMcpTool); more_tools loads a group.
export async function callAny(plan: Plan, call: any, today: string, ctx: any) {
  if (call.name === "more_tools") {
    const g = String(call.args?.group || "");
    const loaded = (ctx.tools || []).filter((t: any) => t.group === g).map((t: any) => t.name);
    if (!loaded.length) return { error: "No such tool group." };
    ctx.groups.add(g);
    return { ok: true, loaded };
  }
  const tool = ctx.tools?.find((t: any) => t.name === call.name);
  if (ctx.offerChoices && (tool?.write || (isChange(call.name) && !["set_ride", "build_workout"].includes(call.name))))
    return {
      error:
        "The athlete asked for workout options. Show previews with suggest_workouts and leave their training as it is.",
    };
  if (tool) {
    if (!ctx.groups.has(tool.group)) return { error: `Load its group (${tool.group}) with more_tools first.` };
    return runMcpTool(plan, tool, call.args || {}, ctx.mcp, ctx.lastUser ?? null, asksToSkip);
  }
  return runTool(plan, call, today, ctx);
}

export const WORKERS_TOOLS = toTools(TOOLS[0].functionDeclarations);
const TOOL_NAMES = [...WORKERS_TOOLS.map((t: any) => t.name), "more_tools"];
// Builds the preview from an answer that wrote the workout out (see writtenWorkout). True when it worked.
export function buildWritten(plan: Plan, text: string, today: Day, ctx: any) {
  const w = writtenWorkout(text, ctx.lastUser || "");
  if (!w) return false;
  const date = /\btomorrow\b/i.test(text) ? addDays(today, 1) : today;
  ctx.written = true;
  const res = runTool(
    plan,
    { name: "build_workout", args: { date, sport: w.sport, name: writtenName(text, w.sport), steps: w.steps } },
    today,
    ctx,
  );
  if (res.error || !ctx.drafts?.length) return false;
  console.log(`chat: built the workout the model wrote out as text (${w.steps.length} steps)`);
  return true;
}

// Models sometimes write a tool call into the answer instead of making it, even half-formed:
// `[{"set_ride","arguments":{...}}]`. The rider never sees that: code with a tool name or call JSON goes, and so
// does any line that still names a tool (tool names never appear in plain text).
export function cleanReply(text: any, tools: { name: string }[] = []) {
  const names = [...TOOL_NAMES, ...tools.map((t) => t.name)].join("|");
  const tool = new RegExp(`\\b(${names})\\b`);
  const callish = (x: string) =>
    tool.test(x) ||
    /"(arguments|parameters|workout_id)"\s*:/.test(x) ||
    CALL_BITS.test(x) ||
    /^\s*[\[\](){},;]+\s*$/.test(x);
  let t = String(text || "")
    .replace(/```[\s\S]*?(```|$)/g, (m) => (callish(m) ? "" : m))
    // the chat history's notes about built or photo workouts, copied into the answer (old and current form)
    .replace(/\[Workout (the coach built|read from the athlete's photo):[\s\S]*?(\]|$)/g, "")
    .replace(/\(App note, not part of the reply:[^\n]*/g, "");
  t = t
    .split("\n")
    .filter((line) => !callish(line) && !PLACEHOLDER.test(line))
    .join("\n");
  t = idsToNames(t);
  // A library id ("run-easy-50") reads as its name ("Easy run 50").
  t = t.replace(/\b[a-z0-9]+(?:-[a-z0-9]+)+\b/g, (id) => {
    const w = workoutById(id);
    return w && !String(w.id).startsWith("my-") ? w.name : id;
  });
  return t.replace(/\n{3,}/g, "\n\n").trim();
}
