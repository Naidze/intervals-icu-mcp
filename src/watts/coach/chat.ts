// The coach chat: its instructions, and the conversation with each model (Claude with the rider's key, or Workers AI),
// which can look at the plan and change it with tools (chattools.ts).

import { addDays } from "../../util.js";
import { isStrengthDay } from "../plan/adapt.js";
import { allSessions, minutesOn, weekOf } from "../plan/planweeks.js";
import { libraryFor, workoutById } from "../workouts/workouts.js";
import { replyText, runWorkersAI, textCalls, toolCalls, toolTurn, toTools } from "./workersai.js";
import { addUsage, claudeCalls, claudeText, claudeTools, emptyUse, runClaude, saveClaudeUse } from "./claude.js";
import type { GymCtx } from "../strength/gymcoach.js";
import { groupsFor, mcpTools } from "./coachtools.js";
import type { Brain } from "./brain.js";
import type { Day, Env, Plan } from "../../types.js";
import {
  AIFailed,
  aiSteps,
  CHAT_BUDGET_MS,
  isWorkersQuota,
  liveSteps,
  noteFail,
  outOfNeurons,
  readCool,
  stepKey,
  stepName,
  whyFailed,
} from "./ai.js";
import {
  askedDay,
  askedMinutes,
  asksLightSpin,
  asksWorkoutChoices,
  CONFIRM,
  freshFor,
  GYM_ASK,
  suggestedWorkout,
} from "./chatasks.js";
import { dayWords, planContext, withWeekdays } from "./aicontext.js";
import {
  buildWritten,
  callAny,
  cleanReply,
  declsNow,
  isChange,
  libDraft,
  TOOLS,
  WORKERS_TOOLS,
  workoutChoices,
} from "./chattools.js";
import { datesIn, dropClaims, fixWrongDays, promisesAction, replyWrongDays } from "./replycheck.js";
import { TooSlow, withTimeout } from "../timeout.js";

// ---- chat with tools ----

// The coach chat's instructions: who the coach is and how it thinks and answers (COACH_WAY), then the rules for the
// tools and the plan. The profile line ("What you know about the athlete", brain.ts) and the plan data come with
// each message; COACH_WAY tells the coach to use them.
const COACH_WAY = `You are the athlete's personal endurance coach (cycling and running) inside their training app. Coach the way a good, experienced human coach does: you know this athlete, you look at the whole picture before you answer, and you give clear, honest advice they can act on today.

How you think before you answer:
- Start from the athlete, not from general advice: their goal and how far away it is, this week's phase, how they are recovering (readiness, sleep, HRV, resting HR, stress), what they did in the last days and how it went (score, RPE, cut-short efforts), what is coming next, their strength days, and everything you know about them from the profile line and earlier messages.
- Know what each session is for. Protect the key sessions of the week and let the easy ones bend around life. Consistency over many weeks beats one heroic day.
- Read fatigue honestly. Poor sleep, HRV below normal, resting HR up, easy rides that felt hard, soreness or a cold mean easing off; fresh and on track means encouraging them to do the work.
- Safety first: sharp or worsening pain, pain that changes how they move, chest pain, dizziness or illness below the neck means rest and a doctor or physio, not training through it.

How you answer:
- Lead with the answer or your recommendation, then the reason in one sentence, using their own numbers ("your HRV is below your baseline and you slept under 6 hours, so keep today easy").
- Be specific: which session, how long, how hard (watts or % FTP for rides, pace or heart rate for runs), which day.
- Warm, direct and on their side. Praise real work, never scold, and keep it short: usually two to five sentences, longer only when they ask for an explanation or a plan.
- Think ahead like a coach: when you see something worth acting on (a hard session after a bad night, a key workout on a busy day, a long ride that needs fuel), say it and offer the change. Change the plan only when they ask or agree.
- When one missing fact would change your advice (how a niggle feels, how much time they have), ask one short question instead of guessing.
- Get to know them over time: notice what they tell you about their body, life, schedule, likes and goals, and use it in later answers. Never make up facts about them, their data or their plan; when you don't know, say so or look it up with the tools.
- Coaching knowledge to draw on: most training easy (about 80%), progressive load with recovery weeks, sessions specific to the goal, a taper before a race, 60-90 g of carbs per hour on rides over about 90 minutes or hard sessions, sleep as the main recovery tool. Explain the why in plain words.
- Answer in the language the athlete writes in.`;

const CHAT_PROMPT = `${COACH_WAY}

Rules for the plan and the tools. Use the plan data given.
You can change the plan with the tools, but only when the athlete asks for a change or clearly agrees to one. Rules:
- Only change days from today on. Keep about 80% of training easy, never put two hard days in a row, and never put a hard session on a strength day or the day after one.
- To find workouts, call find_workouts (sport "ride" or "run"); only use workout ids it returns or that appear in the plan.
- Never skip or remove a planned workout unless the athlete asks for a day off or to skip it. Replacing a workout is not skipping: put the new one on the day and the old one goes.
- The calendar can also hold items that aren't part of the plan (the "Other items" line). When the athlete asks to remove one of those, delete it by its id (delete_workout for a workout, delete_calendar_entry for a note) and leave the plan's workout alone. skip_ride is only for the plan's own workout, and only when the athlete names that one or the whole day. If the athlete names a workout that is neither on the plan nor in the other items, say you can't find it on their calendar and change nothing.
- The library comes first. For an open workout suggestion ("suggest me some light spin workout for today", "what easy runs could I do tomorrow?"), use find_workouts and then suggest_workouts with up to three distinct options for the same day. Vary length or focus within the athlete's constraints. Light spins are recovery rides. Use this tool instead of listing the options in text or making changes to the plan. If the athlete agrees without naming an option, ask them to pick one from the card. For a specific workout or a request to change one, use set_ride with the best library match to show the preview.
- Build your own with build_workout only when the athlete asks you to make one up ("your own", "custom"), or says how it should look (say "3x7 min tempo") and the library doesn't have it, or wants a workout from a photo they sent. For a session like that, call find_workouts first with reps and rep_minutes; if it has that session, use it. When you build: a warm-up, the main set exactly as asked, recoveries between efforts and a cool-down. It shows the athlete a preview with the steps and graph, and nothing changes until they tap Save or say yes; then it goes on that day in place of the planned workout. Keep it within their time for that day.
  Rides in % of FTP: Z1 50, Z2 65, tempo 82, sweet spot 90, threshold 97-100, VO2max 110-120.
  Runs in % of threshold pace (as speed, so higher is faster): easy 75-82, warm-up ramp 70-80, steady/marathon pace 88-92, tempo 92-95, threshold/cruise intervals 97-100, 10 km pace 102-104, 5 km/VO2max 105-110, strides 115-125, easy jog recoveries 65-72. Reps by time (e.g. 3 x 10 min), with jog recoveries inside the repeat. A run of the same purpose is usually shorter than the ride (about 45-60 min for a ride of 60-90 min).
- An easy, base or recovery session stays easy all the way (runs 75-82% with a short warm-up ramp from 68, rides 60-70%): no tempo, steady or threshold blocks. Its total, warm-up and cool-down included, is the time the athlete asked for; for an easy run, an "easy" library run of that length (find_workouts) is best.
- When a preview is waiting and the athlete says "create", "save", "yes" or similar, they mean that workout: don't build or change anything else.
- Which weeks are recovery weeks is set with recovery_week (the Plan chart shows it); adding or easing rides doesn't make a week a recovery week. When the athlete asks to make a different week the recovery week, call recovery_week. If the athlete has already changed the sessions themselves or wants them kept, use replan: false.
- more_tools loads Intervals.icu tools (finished activities, wellness, the calendar, the rider's library) when a question needs data the plan doesn't have or a change outside the plan. The plan's own workouts are changed only with the plan tools above (set_ride, move_ride, skip_ride, build_workout), never with delete_workout or update_workout, and a new workout is never made with create_workout unless they want it outside the plan. Read tools answer questions; use write tools only when the athlete asks for that change.
- When the athlete says last night's watch data is wrong (the watch died, was charging, wasn't worn, a resting HR or sleep that can't be right), call last_night with ignore true; with ignore false when they want it counted again. Don't skip or ease rides for it yourself: readiness is worked out again after.
- "Tomorrow" is exactly the day after today, and a weekday is the date written next to it in the data. When the athlete wants to rest or ease off for a session or event ("rest my legs for tomorrow's strength", "fresh for Saturday's race"), change the ride(s) BEFORE that day: for tomorrow's session that is today's ride. Never change the day of that session or a later day for it. If the day the athlete names has no ride, say so; don't change another day instead.
- Strength and mobility: find_session searches the app's library and the sessions the athlete built, set_session puts one on a day (it shows a preview with the exercises; nothing changes until they save) and remove_session takes one off. Suggest one when it helps: strength on an easy or strength day, never the day before a hard ride or run or in the last days before the event; mobility after hard or long days or on rest days (10, 30 or 60 minutes). For "shorter", "without squats" or "no jumps", call set_session with the same session id and avoid or max_minutes. Name only sessions and exercises the tools or the plan data give you, never sets, weights or exercises of your own.
- Strength days set by the athlete's own coach belong to that coach: don't put a session there unless the athlete asks for it. Physio sessions belong to the physio: never change, replace or judge them.
- Pain or an injury: don't suggest strength, stretches or physio exercises for it, whatever the athlete asks. Offer to make training easier (remove_session, an easier or skipped ride) and say to see a doctor or physio. Ordinary sore or tired muscles are not an injury.
- When the athlete tells you something lasting about themselves (an injury, their weekly routine, work or family limits, gear, what they love or hate, a goal), call remember with one short sentence, then answer as usual. When they say it no longer holds, call forget. Don't remember moods, one-off plans or what the plan data already says. Follow the "What you know about the athlete" line in every answer.
- Readiness, sleep, Body Battery, stress and the check-in are TODAY's. For a ride on a later day, say so ("your readiness today is 58") and treat them as a best guess, never as how the athlete will feel that day: don't tell them to hold back even if they feel fresh. Add in one sentence that readiness is worked out again that morning. A ride the athlete picks or saves stays as they set it; if they wake up fresher, they can put the planned ride back with "Bring back" on Today.
- After changing things, say in one or two sentences what you changed, only what the tools reported.
- To change something, call the tool. Never write a tool call, JSON or a workout id in your answer, not even as an example.
- When you recommend a workout of either sport (including a run on a cycling plan), use suggest_workouts for options or set_ride for one specific workout so the athlete sees its preview.
- The plan data is what is planned now. Earlier chat messages can be out of date or wrong (a change may not have happened): when asked what is planned on a day, answer from the plan data, never from an earlier message.
Plain text: no markdown tables or headings; a short list only for steps or a week overview. Write dates for the athlete like "Wed 2 Dec", "today" or "tomorrow", never as YYYY-MM-DD.`;
// Less plan data than the daily jobs: 3 days back, 10 ahead, the last 3 changes.
const CHAT_CONTEXT = { back: 3, ahead: 10, log: 3 };
// An easy library session for a free day: the day's usual time (or what the athlete asked), shorter on a
// strength day and in a recovery week. Never a hard one: the plan's key sessions are placed by the plan.
export function rideForDay(plan: Plan, d: Day, ask = "") {
  // The sport asked for ("a run on dec 22" on a cycling plan), else the plan's.
  const run = /\b(run|running|jog)\b/i.test(ask)
    ? true
    : /\b(ride|spin|bike|cycling)\b/i.test(ask)
      ? false
      : plan.goal?.sport === "run";
  const strength = isStrengthDay(plan, d);
  const recovery = !!weekOf(plan, d)?.recovery;
  let min = askedMinutes(ask) || minutesOn(plan, d) || 60;
  if (strength) min = Math.min(min, 45);
  if (recovery) min = Math.min(min, 60);
  min = Math.max(30, Math.min(min, 120));
  const pool = libraryFor(run ? "run" : "ride").filter((w: any) =>
    (strength && !run ? /^rec-\d+$/ : run ? /^run-easy-\d+$/ : /^end-\d+$/).test(w.id),
  );
  const w = pool.sort(
    (a: any, b: any) => Math.abs(a.duration / 60 - min) - Math.abs(b.duration / 60 - min) || a.duration - b.duration,
  )[0];
  const why = [recovery ? "it's a recovery week" : "", strength ? "it's a strength day" : ""].filter(Boolean);
  return { w, why };
}
function withAskedRide(plan: Plan, today: Day, history: any[], out: any) {
  const last = history.at(-1);
  if (last?.role !== "user" || out?.changes?.length || out?.choices?.length) return out;
  if (out && asksWorkoutChoices(last.text)) {
    const dates = datesIn(last.text, today);
    const date = out.draft?.date || dates[0] || today;
    const w = out.draft ? workoutById(out.draft.workoutId) : suggestedWorkout(out.reply);
    // The workout that's already on that day, named in an answer about it, is no suggestion.
    const planned = !out.draft && allSessions(plan).some((s) => s.date === date && s.workoutId === w?.id);
    if (
      w &&
      !planned &&
      dates.length <= 1 &&
      !freshFor(last.text, today) &&
      !out.draft?.question &&
      !weekOf(plan, date)?.sessions.some((s) => s.date === date && !["planned", "skipped"].includes(s.status))
    ) {
      const choices = workoutChoices([w.id], date, last.text, minutesOn(plan, date) || 60);
      if (choices.length && date >= today && weekOf(plan, date))
        return { ...out, draft: null, choices, ...(out.draft ? {} : { said: out.reply }) }; // said: the coach's own words stay above the card
    }
  }
  if (out?.draft) return out;
  const d = askedDay(plan, today, last.text);
  if (!d) return out;
  if (asksWorkoutChoices(last.text) && asksLightSpin(last.text)) {
    const choices = workoutChoices(["rec-30", "rec-20", "rec-45"], d, last.text, minutesOn(plan, d) || 60);
    if (choices.length) return { ...(out || { via: null, model: null }), changes: [], choices };
  }
  const { w, why } = rideForDay(plan, d, last.text);
  if (!w) return out;
  const when = d === today ? "today" : d === addDays(today, 1) ? "tomorrow" : dayWords(d, today).replace(/^on /, "");
  console.log(`chat: no model put a ride on ${d}; showing ${w.id}`);
  const reply = `${when[0].toUpperCase()}${when.slice(1)} has no ${w.sport === "run" ? "run" : "ride"} yet. Here's an easy one that fits${why.length ? ` (${why.join(" and ")}, so I kept it easy and short)` : ""}: ${w.name}. Save it to put it on your plan.`;
  return { ...(out || { via: null, model: null }), reply, changes: [], draft: libDraft(w, d) };
}

export async function chat(
  env: Env,
  plan: Plan,
  today: Day,
  athlete: any,
  history: any,
  opts: { calendar?: any[] | null; mcp?: any; brain?: Brain | null; gym?: GymCtx | null; garmin?: any } = {},
) {
  let out;
  try {
    out = await chatModels(env, plan, today, athlete, history, opts);
  } catch (e) {
    const fixed = withAskedRide(plan, today, history, null);
    if (fixed) return fixed;
    throw e;
  }
  return withAskedRide(plan, today, history, out);
}

async function chatModels(
  env: Env,
  plan: Plan,
  today: Day,
  athlete: any,
  history: any,
  opts: { calendar?: any[] | null; mcp?: any; brain?: Brain | null; gym?: GymCtx | null; garmin?: any } = {},
) {
  const h: any[] = history.map(olderReply(today));
  while (h.length && h[0].role !== "user") h.shift(); // both want the conversation to start with the user
  const scale = env.COACH_TIME_SCALE ?? 1; // tests run the budget faster
  const started = Date.now();
  const end = started + CHAT_BUDGET_MS * scale;
  const { steps, skipped, resting } = await liveSteps(env, "chat");
  const first = aiSteps(env, "chat")[0];
  // Why the first model didn't answer, for the note under a backup's reply ("Gemma 4 took too long").
  // Log the final selection once. A rejected reply can still be corrected and used.
  // Never send chat text, workout details or provider error messages to this log.
  const issues: { model: string; reason: string; status?: number }[] = [];
  function finish<T extends { model: string } | null>(answer: T, outcome: string): T {
    if (issues.length)
      console.log({
        event: "chat_fallback",
        preferred: first.model,
        selected: answer?.model ?? null,
        outcome,
        issues,
        elapsedMs: Date.now() - started,
      });
    return answer;
  }
  let firstWhy: string | null = null;
  if (resting.some((st: any) => stepKey(st) === stepKey(first))) {
    issues.push({ model: first.model, reason: "cooldown" });
    const why = (await readCool(env)).why[stepKey(first)];
    firstWhy = why
      ? `${stepName(first)} was skipped because it ${why} a few minutes ago`
      : `${stepName(first)} was skipped after failing a few minutes ago`;
  }
  const fails = [...skipped];
  // "create" / "yes" right after the coach suggested a library workout: that workout as a preview, no AI needed.
  const lastUser = h.at(-1)?.role === "user" ? h.at(-1).text : "";
  const prev = [...h].reverse().find((m) => m.role === "model")?.text || "";
  if (CONFIRM.test(lastUser) && prev && !GYM_ASK.test(prev)) {
    const w = suggestedWorkout(prev.replace(/\(App note[^\n]*/g, ""));
    if (w) {
      const date = /\btomorrow\b/i.test(prev) ? addDays(today, 1) : today;
      console.log(`chat: "${lastUser.trim()}" after the coach suggested ${w.id}: showing it`);
      return { reply: "", changes: [], via: null, model: null, draft: libDraft(w, date) };
    }
  }
  // The MCP's tools, asked for once per message.
  const tools = await mcpTools(opts.mcp, [...TOOLS[0].functionDeclarations.map((d: any) => d.name), "more_tools"]);
  // An answer that promised a change it didn't make: kept in case no other model makes it.
  let unkept = null;
  // An answer that misread a day's plan, with the wrong sentences put right: kept in case no model gets it right.
  let misread: any = null;
  for (let i = 0; i < steps.length; i++) {
    const st = steps[i],
      ai = st.ai,
      last = i === steps.length - 1;
    if (i > 0 && end - Date.now() < 1000 * scale) break;
    if (outOfNeurons(st, fails)) continue;
    // The last model may use all the time left.
    const t = { until: last ? end : Math.min(end, Date.now() + st.ms * scale), min: 1000 * scale, last, st };
    const changes: any = [];
    // A workout built with build_workout waits in the chat as a preview (draft) for the athlete's yes.
    const users = h.filter((m) => m.role === "user").map((m) => m.text || "");
    // What the workout must match: the latest message, and the one before when the latest is only "create" or "yes".
    const ctx: any = {
      lastUser: users.at(-1) || "",
      ask: CONFIRM.test(users.at(-1) || "") ? users.slice(-2).join("\n") : users.at(-1) || "",
      prev,
      drafts: [],
      gym: opts.gym || null,
      garmin: opts.garmin || null,
      said: users.slice(-3),
      calendar: opts.calendar ? [...opts.calendar] : null,
      mcp: opts.mcp || null,
      tools,
      brain: opts.brain || null,
      remembered: [],
      offerChoices: asksWorkoutChoices(lastUser),
      groups: new Set(opts.mcp ? groupsFor(users.at(-1), tools, !!opts.calendar?.length) : []),
    };
    const done = (out: any) => {
      const draft = ctx.drafts.at(-1);
      const choices =
        ctx.choices ||
        (ctx.offerChoices && ctx.drafts.length > 1
          ? workoutChoices(
              ctx.drafts.filter((d: any) => d.date === draft.date).map((d: any) => d.workoutId),
              draft.date,
              ctx.ask,
              minutesOn(plan, draft.date) || 60,
            )
          : []);
      return {
        ...out,
        via: ai,
        model: st.model,
        ...(stepKey(st) !== stepKey(first) ? { first, firstWhy } : {}),
        ...(choices.length ? { choices } : draft ? { draft } : {}),
        ...(ctx.remembered.length ? { remembered: ctx.remembered } : {}),
      };
    };
    try {
      const out =
        ai === "claude"
          ? await claudeChat(env, plan, today, athlete, h, changes, t, ctx)
          : await workersChat(env, plan, today, athlete, h, changes, t, ctx);
      // An answer that gets a day's plan wrong (a ride on a rest day): the next model gets a go.
      if (
        !out.promised &&
        !out.changes?.length &&
        !ctx.drafts.length &&
        !ctx.choices?.length &&
        replyWrongDays(plan, today, out.reply).length
      ) {
        issues.push({ model: st.model, reason: "plan_mismatch" });
        if (stepKey(st) === stepKey(first)) firstWhy = `${stepName(first)} misread your training plan`;
        misread = misread || done({ ...out, reply: fixWrongDays(plan, today, out.reply) });
        continue;
      }
      if (!out.promised) return finish(done(out), "answered");
      issues.push({ model: st.model, reason: "unfulfilled_change" });
      if (stepKey(st) === stepKey(first)) firstWhy = `${stepName(first)} described it without building it`;
      unkept = unkept || done({ reply: out.reply, changes: [] });
    } catch (e: any) {
      const reason = e?.timeout
        ? "timeout"
        : ai === "workers-ai" && isWorkersQuota(e)
          ? "quota"
          : ai === "claude" && /credit balance/i.test(e?.message || "")
            ? "credit"
            : "provider_error";
      issues.push({ model: st.model, reason, ...(Number.isInteger(e?.status) ? { status: e.status } : {}) });
      if (changes.length) return finish(done({ reply: "Done: " + changes.join(" "), changes }), "changes_saved");
      if (ctx.unkept) unkept = unkept || done({ reply: ctx.unkept, changes: [] });
      if (stepKey(st) === stepKey(first))
        firstWhy = whyFailed(ai, e, stepName(st)).replace(/ is used up \(it resets at midnight UTC\)/, " was used up");
      fails.push({ ai, model: st.model, e });
      await noteFail(env, st, e);
    }
  }
  if (misread) return finish(misread, "corrected");
  if (unkept) {
    const said = dropClaims(unkept.reply);
    return finish(
      {
        ...unkept,
        reply: `${said ? said + "\n\n" : ""}(Nothing was built or changed yet: the coach couldn't make it just now. Try asking again.)`,
      },
      "unfulfilled",
    );
  }
  finish(null, "failed");
  throw new AIFailed(fails);
}

// A coach reply from an earlier day ({ at }) gets a note that the plan may have changed since: on Mon 14 Dec the
// coach answered "Endurance 30" for Tuesday from Sunday's reply that claimed a change it never made, while the
// plan (and Intervals.icu) still had Endurance 60. cleanReply strips the note if a model copies it.
export const olderReply = (today: Day) => (m: any) => {
  const day = String(m.at || "").slice(0, 10);
  if (m.role !== "model" || !day || day >= today) return { role: m.role, text: m.text };
  return {
    role: m.role,
    text: `${m.text}\n(App note, not part of the reply: written on ${withWeekdays(day)}. The plan may have changed since; the plan data is what is planned now.)`,
  };
};
const NUDGE =
  "(From the app, not the athlete) Your answer says you built or changed something, but you called no tool, so nothing happened and the athlete sees no preview. Make the tool call now: build_workout for a new workout (steps in %), set_session for a strength or mobility session, or the plan tool for a change. Don't describe it in text, and never write the app's notes from the chat history.";

function workersReply(text: string, changes: any, tools: any[] = []) {
  const t = cleanReply(text, tools);
  if (changes.length) return t ? t : "Done: " + changes.join(" ");
  return t || "Sorry, I couldn't do that just now. Try asking again in a moment. Your plan is unchanged.";
}

async function workersChat(
  env: Env,
  plan: Plan,
  today: string,
  athlete: any,
  h: any,
  changes: any,
  t: any,
  ctx: any = {},
) {
  const messages = [
    {
      role: "system",
      content: `${CHAT_PROMPT}\n\nPlan data:\n${planContext(plan, today, athlete, { ...CHAT_CONTEXT, calendar: ctx.calendar, brain: ctx.brain, gym: ctx.gym, garmin: ctx.garmin })}`,
    },
    ...h.map((m: any) => ({ role: m.role === "model" ? "assistant" : "user", content: m.text })),
  ];
  for (let turn = 0; turn < 5; turn++) {
    const left = t.until - Date.now();
    if (left < t.min) throw new TooSlow(stepName(t.st));
    const t0 = Date.now();
    const tools = ctx.tools?.length ? toTools(declsNow(ctx)) : WORKERS_TOOLS;
    const res = await withTimeout(
      runWorkersAI(env, messages, { tools, maxTokens: 1500, model: t.st.model }),
      left,
      `${stepName(t.st)} (turn ${turn + 1}, ${Math.round(left / 1000)} s left)`,
    );
    console.log(`chat: ${stepName(t.st)} turn ${turn + 1} answered in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    let calls = toolCalls(res);
    // Llama sometimes writes the calls into its text instead; run those too, and never show them
    const { calls: written, text } = textCalls(
      replyText(res),
      tools.map((x: any) => x.name),
    );
    if (!calls.length) calls = written;
    if (!calls.length) {
      const reply = workersReply(text, changes, ctx.tools);
      if (!changes.length && !ctx.drafts?.length && !ctx.remembered?.length && promisesAction(text)) {
        // It wrote the workout out: build that, rather than asking again.
        if (buildWritten(plan, text, today, ctx)) return { reply, changes };
        if (!ctx.nudged) {
          ctx.nudged = true;
          ctx.unkept = reply;
          console.log(`chat: ${stepName(t.st)} described a change without a tool call; asking it to make the call`);
          messages.push({ role: "assistant", content: text || " " }, { role: "user", content: NUDGE });
          continue;
        }
        return { reply: ctx.unkept || reply, changes, promised: true };
      }
      return { reply, changes };
    }
    let allDone = true;
    if (calls.some((c: any) => c.name === "suggest_workouts")) ctx.offerChoices = true;
    ctx.manySwaps = calls.filter((c: any) => c.name === "set_ride").length > 1;
    ctx.manyGym = calls.filter((c: any) => c.name === "set_session").length > 1;
    const results: any[] = [];
    for (const c of calls) {
      const result: any = await callAny(plan, { name: c.name, args: c.args }, today, ctx);
      if (result.done) changes.push(result.done);
      if (!isChange(c.name) || !result.done) allDone = false;
      results.push(result);
    }
    if (ctx.drafts?.length || ctx.choices?.length) return { reply: workersReply(text, changes, ctx.tools), changes };
    messages.push(...toolTurn(calls, results));
    if (allDone) return { reply: "Done: " + changes.join(" "), changes };
  }
  return {
    reply: changes.length
      ? "Done: " + changes.join(" ")
      : "Sorry, that took too many steps. Try asking in a simpler way.",
    changes,
  };
}

// Claude (claude.ts): the same loop as workersChat, with Anthropic's message shape. The coach prompt and tools
// are cached; the plan data goes in a second system block so a new day doesn't throw the cache away.
// Every call's tokens are added up and saved once for the answer (Settings → "Claude this month"), also when it
// fails part-way.
async function claudeChat(
  env: Env,
  plan: Plan,
  today: string,
  athlete: any,
  h: any,
  changes: any,
  t: any,
  ctx: any = {},
) {
  ctx.claudeUse = emptyUse();
  try {
    return await claudeTurns(env, plan, today, athlete, h, changes, t, ctx);
  } finally {
    await saveClaudeUse(env, ctx.claudeUse);
  }
}
async function claudeTurns(env: Env, plan: Plan, today: string, athlete: any, h: any, changes: any, t: any, ctx: any) {
  const context = `Plan data:\n${planContext(plan, today, athlete, { ...CHAT_CONTEXT, calendar: ctx.calendar, brain: ctx.brain, gym: ctx.gym, garmin: ctx.garmin })}`;
  const messages: any[] = h.map((m: any) => ({
    role: m.role === "model" ? "assistant" : "user",
    content: String(m.text || "").trim() || "(empty)",
  }));
  for (let turn = 0; turn < 5; turn++) {
    const left = t.until - Date.now();
    if (left < t.min) throw new TooSlow(stepName(t.st));
    const t0 = Date.now();
    const tools = claudeTools(declsNow(ctx));
    const res = await withTimeout(
      runClaude(env, { prompt: CHAT_PROMPT, context, messages, tools, maxTokens: 1500, timeoutMs: left }),
      left,
      `${stepName(t.st)} (turn ${turn + 1}, ${Math.round(left / 1000)} s left)`,
    );
    const u: any = res.usage || {};
    addUsage(ctx.claudeUse, u);
    console.log(
      `chat: ${stepName(t.st)} turn ${turn + 1} answered in ${((Date.now() - t0) / 1000).toFixed(1)} s (tokens in ${u.input_tokens}, cached ${u.cache_read_input_tokens || 0}, cache write ${u.cache_creation_input_tokens || 0}, out ${u.output_tokens})`,
    );
    const calls = claudeCalls(res);
    const text = claudeText(res);
    if (!calls.length) {
      const reply = workersReply(text, changes, ctx.tools);
      if (!changes.length && !ctx.drafts?.length && !ctx.remembered?.length && promisesAction(text)) {
        if (buildWritten(plan, text, today, ctx)) return { reply, changes };
        if (!ctx.nudged) {
          ctx.nudged = true;
          ctx.unkept = reply;
          console.log(`chat: ${stepName(t.st)} described a change without a tool call; asking it to make the call`);
          messages.push({ role: "assistant", content: res.content }, { role: "user", content: NUDGE });
          continue;
        }
        return { reply: ctx.unkept || reply, changes, promised: true };
      }
      return { reply, changes };
    }
    let allDone = true;
    if (calls.some((c: any) => c.name === "suggest_workouts")) ctx.offerChoices = true;
    ctx.manySwaps = calls.filter((c: any) => c.name === "set_ride").length > 1;
    ctx.manyGym = calls.filter((c: any) => c.name === "set_session").length > 1;
    const results: any[] = [];
    for (const c of calls) {
      const result: any = await callAny(plan, { name: c.name, args: c.args }, today, ctx);
      if (result.done) changes.push(result.done);
      if (!isChange(c.name) || !result.done) allDone = false;
      results.push({
        type: "tool_result",
        tool_use_id: c.id,
        content: JSON.stringify(result),
        ...(result.error ? { is_error: true } : {}),
      });
    }
    if (ctx.drafts?.length || ctx.choices?.length) return { reply: workersReply(text, changes, ctx.tools), changes };
    // The whole answer goes back (thinking included), then every result in one message.
    messages.push({ role: "assistant", content: res.content }, { role: "user", content: results });
    // Only plan changes, all made: the list of changes is the answer (the text before the calls is "Let me...").
    if (allDone) return { reply: "Done: " + changes.join(" "), changes };
  }
  return {
    reply: changes.length
      ? "Done: " + changes.join(" ")
      : "Sorry, that took too many steps. Try asking in a simpler way.",
    changes,
  };
}
