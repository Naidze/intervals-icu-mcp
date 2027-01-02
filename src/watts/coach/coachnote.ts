// The coach's note on Today: written by the AI, checked against the plan, or a plain one from the plan.

import { addDays } from "../../util.js";
import { isStrengthDay } from "../plan/adapt.js";
import { allSessions } from "../plan/planweeks.js";
import { workoutById } from "../workouts/workouts.js";
import { replyText } from "./workersai.js";
import { loadBrain } from "./brain.js";
import type { Day, Env, Plan } from "../../types.js";
import { dayWords, liftBits, momentLine, planContext } from "./aicontext.js";
import { AIFailed, claudeOnce, liveSteps, noteFail, outOfNeurons, stepName, stepTime, workersOnce } from "./ai.js";

const NOTE_PROMPT =
  "You are a friendly, concise cycling coach. Write 2-3 short sentences for the rider about today, going by the TODAY line: what the session is for and how to ride it (when there is a NOTE MOMENT line, write what it asks for), " +
  "and if today's plan was adjusted, why. If TODAY says the ride is already done, it is a riding day, never a rest day: say how it went from the numbers and give a recovery tip. If TODAY says the strength session is already done, the note is about that session: start with warm credit for it, say how hard it was from the heart rate and load given, then a recovery tip and the next ride. If TODAY names a strength or mobility session planned by Watts Next or from the library that isn't done yet, mention it by its name with what it does for the rider's riding or running, going by the words after its name; never add exercises, sets or weights. Never comment on a physio session. If TODAY says there is no ride and no finished session (a rest or strength day), don't describe a ride: say it's a rest or strength day, give a tip for it and mention the next ride. " +
  'Sound like a warm, encouraging coach who is on the rider\'s side, not a report. With a finished ride, start with honest praise that fits the workout score (out of 10): 8 or more, a real "Well done!" or "Great job!"; 6 to 8, credit for getting it done and one thing to take from it; under 6 or no score, kind words for showing up, never a scolding. Vary the words. With a ride still to do, add a line of encouragement. In one sentence say what sessions like this do for the rider, going by "What it is good for" in the TODAY line (e.g. "Rides like this build..." or "Sessions like this help..."), without making up other benefits. ' +
  'Sessions and changes from earlier days are background only. Write dates like "Wed 2 Dec" or "tomorrow", never as YYYY-MM-DD. Use the numbers given. When you name another day, use the weekday written next to its date in the data, never work one out yourself, and only mention a session where the data shows it. No greetings ("Hi", "Good morning"), no lists, no markdown, no medical advice.';

// Today's note. Returns text or null. The AIs in order; the next one when one fails, says nothing, or calls a
// ride day a rest day.
export async function dailyNote(env: Env, plan: Plan, today: string, athlete: any, { timeoutMs = 0 }: any = {}) {
  const ctx =
    planContext(plan, today, athlete, { brain: await loadBrain(env).catch(() => null) }) + momentLine(plan, today);
  const end = timeoutMs ? Date.now() + timeoutMs : 0;
  const { steps, skipped } = await liveSteps(env, "background");
  const fails = [...skipped];
  let misread = false;
  for (let i = 0; i < steps.length; i++) {
    const more = i < steps.length - 1,
      st = steps[i],
      ai = st.ai;
    if (i > 0 && end && end - Date.now() < 1000) break;
    if (outOfNeurons(st, fails)) continue;
    const ms = stepTime(st, end, more);
    try {
      let t;
      if (ai === "claude") {
        t = await claudeOnce(
          env,
          {
            prompt: NOTE_PROMPT,
            context: "",
            messages: [{ role: "user", content: ctx }],
            maxTokens: 1200,
            timeoutMs: ms,
          },
          "daily note",
        );
      } else {
        t = replyText(
          await workersOnce(
            env,
            st,
            [
              { role: "system", content: NOTE_PROMPT },
              { role: "user", content: ctx },
            ],
            { maxTokens: 400 },
            ms,
            !end,
          ),
        );
      }
      if (t && !noteMisreads(plan, today, t)) return t.slice(0, 700);
      if (t) ((misread = true), console.log(`daily note: ${stepName(st)} misread the plan: ${t.slice(0, 200)}`));
    } catch (e: any) {
      console.log(`daily note: ${stepName(st)} failed: ${String(e?.message || e).slice(0, 200)}`);
      fails.push({ ai, model: st.model, e });
      await noteFail(env, st, e);
      if (!more) break;
    }
  }
  // An AI answered but misread the day: a plain note from the plan rather than none (or the old, wrong one).
  if (misread) return plainNote(plan, today);
  if (fails.length > skipped.length) throw new AIFailed(fails);
  return null;
}

// A note that calls today a rest day (or a day off) while today has a ride, planned or done: the AI misread the
// data (it happened with a finished ride). Such a note is not kept. Only sentences about today count: "tomorrow
// is a rest day" is fine.
const REST_WORDS = /\b(rest day|day off|no ride)\b/i;
const OTHER_DAY =
  /\b(tomorrow|yesterday|monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tue|wed|thu|fri|sat|sun)\b/i;
export function noteContradicts(plan: Plan, today: Day, text: string) {
  const ride = allSessions(plan).some((s) => s.date === today && (s.status === "planned" || s.status === "done"));
  if (!ride) return false;
  return String(text || "")
    .split(/(?<=[.!?])\s+/)
    .some((x) => /\btoday\b/i.test(x) && REST_WORDS.test(x) && !OTHER_DAY.test(x));
}

// A note that gets tomorrow wrong: it talks about tomorrow's ride but names another one ("Recovery ride tomorrow"
// when tomorrow is Endurance 60), or promises a ride on a day with none. Only sentences about tomorrow count.
const RIDE_WORDS = /\b(ride|spin|session|workout|run|endurance|recovery|tempo|threshold|sweet ?spot|vo2|intervals?)\b/i;
const NO_RIDE = /\b(rest day|day off|no ride|off the bike|strength)\b/i;
export function noteWrongTomorrow(plan: Plan, today: Day, text: string) {
  const d = addDays(today, 1);
  const names = allSessions(plan)
    .filter((s) => s.date === d && s.status !== "skipped")
    .map((s) => String(workoutById(s.workoutId)?.name || "").toLowerCase())
    .filter(Boolean);
  const strength = isStrengthDay(plan, d);
  return String(text || "")
    .split(/(?<=[.!?])\s+/)
    .some((x) => {
      if (!/\btomorrow\b/i.test(x) || !RIDE_WORDS.test(x)) return false;
      // "Strength session tomorrow" on a strength day is right, whatever rides there are.
      if (strength && /\b(strength|gym)\b/i.test(x) && !/\b(ride|spin)\b/i.test(x)) return false;
      const low = x.toLowerCase();
      if (!names.length) return !NO_RIDE.test(x);
      return !names.some((n) => low.includes(n));
    });
}
export const noteMisreads = (plan: Plan, today: Day, text: string) =>
  noteContradicts(plan, today, text) || noteWrongTomorrow(plan, today, text);
// A warm opener for a finished ride, picked by the score and changed day to day so it doesn't read canned.
const PRAISE = {
  top: ["Well done!", "Great job!", "Brilliant work!"],
  mid: ["Good job!", "Nice work getting it done!", "Solid session!"],
  low: [
    "Good on you for getting out there.",
    "Every ride counts, nice one for doing it.",
    "Well done for showing up today.",
  ],
};
export function praiseFor(score: any, today: Day) {
  const v = score == null ? null : Number(score);
  const list = v != null && v >= 8 ? PRAISE.top : v != null && v >= 6 ? PRAISE.mid : PRAISE.low;
  return list[Number(today.slice(-2)) % list.length];
}
// "Sessions like this ..." by category, for the plain note when no AI wrote one.
const HELPS: Record<string, string> = {
  recovery: "Easy sessions like this help your body absorb the hard work.",
  endurance: "Steady rides like this build the aerobic base everything else sits on.",
  tempo: "Tempo work like this builds muscular endurance for long efforts.",
  sweetspot: "Sweet spot work like this gives you a lot of fitness for the fatigue it costs.",
  threshold: "Threshold work like this is what pushes your FTP up.",
  vo2max: "Hard efforts like these lift your aerobic ceiling.",
  anaerobic: "Short, hard efforts like these sharpen you for attacks and climbs.",
  sprint: "Sprints like these build top-end power.",
  openers: "Openers like this wake the legs up for race day.",
  test: "A test like this keeps your zones true.",
};
const RUN_HELPS: Record<string, string> = {
  walkrun: "Run/walk sessions like this build your running legs step by step.",
  recovery: "Easy runs like this help your body absorb the hard work.",
  easy: "Easy runs like this build your aerobic engine with little strain.",
  long: "Long runs like this build the endurance everything else sits on.",
  steady: "Steady running like this builds strength for longer, faster efforts.",
  threshold: "Threshold work like this raises the pace you can hold.",
  vo2max: "Hard reps like these lift your aerobic ceiling.",
  hills: "Hill reps like these build strength and power with less pounding.",
  race: "Race-pace work like this teaches your body the pace you're aiming for.",
  speed: "Speed work like this sharpens your form and leg speed.",
};
const helpsTxt = (w: any) => {
  const t = w && (w.sport === "run" ? RUN_HELPS : HELPS)[w.cat];
  return t ? ` ${t}` : "";
};
/** A few words about the workout still to do, from the library. */
export const beforeNote = (w: any) => {
  const run = w?.sport === "run";
  return w
    ? `Today's ${run ? "run" : "ride"} is ${w.name}.${helpsTxt(w)} ${run ? "Run" : "Ride"} it as planned and keep the easy parts easy. You've got this!`
    : "";
};
export function plainNote(plan: Plan, today: Day) {
  const ss = allSessions(plan).filter((s) => s.date === today && (s.status === "planned" || s.status === "done"));
  const next = allSessions(plan).find((s) => s.date > today && s.status === "planned");
  const nextTxt = next ? ` Next ride: ${workoutById(next.workoutId)?.name} ${dayWords(next.date, today)}.` : "";
  const done = ss.find((s) => s.status === "done");
  if (done) {
    const a = done.actual || {};
    const bits = [
      a.time ? `${Math.round(a.time / 60)} min` : "",
      a.load ? `${a.load} TSS` : "",
      a.score != null ? `workout score ${Number(a.score).toFixed(1)}` : "",
    ].filter(Boolean);
    const w = workoutById(done.workoutId);
    return `${praiseFor(a.score, today)} ${w?.name} is done${bits.length ? ` (${bits.join(", ")})` : ""}.${helpsTxt(w)} Eat and drink well to recover for the rest of the day.${nextTxt}`;
  }
  if (ss.length) return beforeNote(workoutById(ss[0].workoutId));
  // No ride today: a strength or rest day, and what comes next (a note that got tomorrow wrong lands here).
  const lift = plan.lifts?.[today];
  if (lift)
    return `Nice work getting your strength session done${liftBits(lift) ? ` (${liftBits(lift)})` : ""}! Eat well and keep the rest of the day easy so your legs recover.${nextTxt}`;
  if (isStrengthDay(plan, today)) return `Today is a strength day: keep the legs fresh around your session.${nextTxt}`;
  return `Today is a rest day.${nextTxt}`;
}
