// What the athlete's own words ask for in the coach chat: a day, a length, something easy, a day off, a workout by name.

import { addDays } from "../../util.js";
import { allSessions, weekOf } from "../plan/planweeks.js";
import { libraryFor, workoutById } from "../workouts/workouts.js";
import type { Day, Plan } from "../../types.js";
import { datesIn } from "./replycheck.js";

// "Rest my legs for tomorrow's strength", "easy before Saturday's race": the athlete wants to be fresh for a session
// on a later day, so only rides BEFORE it may change. Returns that session's date, or null. The coach once took
// "maybe rest legs for tomorrow's strength" on Sun 13 Dec as "ease tomorrow's ride" and picked Tue 15 (2026-12-13).
const WEEKDAY_RE = "monday|tuesday|wednesday|thursday|friday|saturday|sunday";
export function freshFor(text: any, today: Day): Day | null {
  const t = String(text || "")
    .toLowerCase()
    .replace(/[’`]/g, "'");
  if (!/\b(rest|fresh|recover\w*|ease|easy|easier|light\w*|save (my )?legs|spare|tired legs)\b/.test(t)) return null;
  // "for tomorrow's strength", "before tomorrow", "Saturday's race". Not "an easy ride for tomorrow" (that one is
  // tomorrow's) and not "ease tomorrow's ride" (that is the day itself).
  const day = `(tomorrow|${WEEKDAY_RE})`,
    own = "(?:'s|s)",
    what = "(?:strength|gym|lift\\w*|weights|leg day|race|event|game|match|session|workout|ride|run)";
  const m =
    new RegExp(`\\b(?:for|ahead of)\\s+(?:my\\s+|the\\s+)?${day}${own}\\s+${what}\\b`).exec(t) ||
    new RegExp(`\\bbefore\\s+(?:my\\s+|the\\s+)?${day}(?:${own})?\\b`).exec(t) ||
    new RegExp(`\\b${day}${own}\\s+(?:strength|gym|lift\\w*|weights|leg day|race|event|game|match)\\b`).exec(t);
  if (!m) return null;
  if (m[1] === "tomorrow") return addDays(today, 1);
  const want = WEEKDAY_RE.split("|").indexOf(m[1]); // 0 = Monday
  for (let n = 1; n <= 7; n++) {
    const d = addDays(today, n);
    if ((new Date(d + "T12:00:00Z").getUTCDay() + 6) % 7 === want) return d;
  }
  return null;
}

// The athlete's own words ask for a day off: a skip needs that, so the coach never drops a workout by itself
// (it once skipped today's ride when asked to "create" a run in its place).
export const asksToSkip = (text: any) =>
  /\b(skip|rest|day off|off (today|tomorrow)|take (it|today|tomorrow|the day|\w+day) off|cancel|remove|drop|delete|no (ride|run|training|workout)|can'?t (ride|run|train|make it)|won'?t (ride|run|train|be able)|sick|ill\b|injur|travel|away)|praleis|poils|atšauk|nebus|negal/i.test(
    String(text || ""),
  );

// "8×1", "8 x 1", "2x20": how riders name interval sessions. Compared without spaces, × as x.
const plainName = (t: any) =>
  String(t || "")
    .toLowerCase()
    .replace(/×/g, "x")
    .replace(/(\d)\s*x\s*(\d)/g, "$1x$2");
export const repsIn = (t: any): string[] => plainName(t).match(/\b\d+x\d+\b/g) || [];
// The athlete's message names a workout other than `planName` (the plan's workout that day): one of the other
// calendar items, or "8x1" when the plan's workout isn't an 8x1. Returns what they named, or null.
export function namesOther(text: any, planName: string, items: any[] = []) {
  const t = plainName(text),
    p = plainName(planName);
  if (p && t.includes(p)) return null;
  for (const e of items) {
    const n = plainName(e.name);
    if ((n.length > 3 && t.includes(n)) || repsIn(n).some((r) => repsIn(t).includes(r))) return e.name;
  }
  const reps = repsIn(t).filter((r) => !repsIn(p).includes(r));
  return reps.length ? reps[0] : null;
}
// The calendar item the coach meant: by date, then the closest name (the only one that day when no name is given; never another one).
export function findItem(items: any[], date: string, name: any) {
  const day = items.filter((e) => e.date === date);
  if (!day.length) return null;
  const n = plainName(name);
  return (
    day.find((e) => plainName(e.name) === n) ||
    day.find((e) => n && (plainName(e.name).includes(n) || n.includes(plainName(e.name)))) ||
    day.find((e) => repsIn(e.name).some((r) => repsIn(n).includes(r))) ||
    (!n && day.length === 1 ? day[0] : null)
  );
}

// ---- keeping built workouts to what the athlete asked for ----

// The length the athlete asked for, in minutes: "50min", "50 minutes", "1h", "1h30", "1.5 hours", "valandą".
export function askedMinutes(text: any) {
  const t = String(text || "");
  const hm = /\b(\d)\s*h(?:ours?|rs?)?\s*(\d{1,2})\s*(?:m(?:in(?:ute)?s?)?)?\b/i.exec(t);
  if (hm) return Number(hm[1]) * 60 + Number(hm[2]);
  const h = /\b(\d+(?:[.,]\d+)?)\s*(?:h|hrs?|hours?|val\w*)\b/i.exec(t);
  if (h) return Math.round(Number(h[1].replace(",", ".")) * 60);
  const m = /\b(\d{2,3})\s*(?:-|\s)?(?:m|mins?|minutes?|min\.|minučių|min)\b/i.exec(t);
  return m && Number(m[1]) >= 15 && Number(m[1]) <= 360 ? Number(m[1]) : null;
}
// The athlete asked for an easy session (base, easy, recovery, Z2), not a structured one.
export const asksEasy = (text: any) => {
  const t = String(text || "");
  return (
    /\b(base|easy|light|recovery|z2|zone ?2|aerobic|conversational|chill|relaxed|lengv\w*|ramus\w*|atsigavim\w*)\b/i.test(
      t,
    ) &&
    !/\b(tempo|threshold|interval\w*|steady|vo2\w*|hill\w*|fartlek|sweet ?spot|progress\w*|race|marathon pace|\d+\s*[x×]\s*\d+)\b/i.test(
      t,
    )
  );
};

// A library workout the coach's last answer suggested ("I suggest run-easy-50", "How about Easy run 50?"), for
// the athlete's "create" or "yes": that workout, not a new one.
export function suggestedWorkout(text: any) {
  const t = String(text || "");
  for (const id of t.match(/\b[a-z0-9]+(?:-[a-z0-9]+)+\b/gi) || []) {
    const w = workoutById(id.toLowerCase());
    if (w && !String(w.id).startsWith("my-")) return w;
  }
  const lower = t.toLowerCase();
  let best = null;
  for (const sport of ["run", "ride"])
    for (const w of libraryFor(sport)) {
      const n = w.name.toLowerCase();
      if (lower.includes(n) && (!best || n.length > best.name.length)) best = w;
    }
  return best;
}
export const CONFIRM =
  /^\s*((yes|ok|okay|sure),?\s*(please\s*)?)?(y|yes|yep|yeah|yup|ok|okay|sure|save( it)?|create( it)?|add( it)?|schedule( it)?|book it|put it (in|on)|looks good|perfect|great|do it|go ahead|let'?s do it|sounds good|that one|taip|gerai|tinka|sukurk|išsaugok)\b[\s.!👍]*(please)?[\s.!]*$/i;

// Returns { reply, changes, via (the AI), model, first (the model asked first, when another one answered) }.
// opts.calendar: other items on the athlete's calendar (sync.ts otherEvents).
// opts.mcp: { cred, env } for the MCP's tools (coachtools.ts); left out, the coach has only its own.
// "Plan a ride for Dec 22" on a day with no ride, and no model put one there: the app picks an easy one that fits
// the day and shows it as a preview (Save / Cancel). 15 Dec: Gemma 4 timed out, and Llama 4 Scout answered
// "I'll keep it. No changes." and then nothing at all, so the rider never got a workout for the day they asked.
const ASKS_FOR = /\b(plan|add|put|give|suggest|schedule|pick|find|need|want|create|make|build|get)\b/i;
const A_SESSION = /\b(ride|workout|session|spin|training|run)\b/i;
// A strength or mobility session is no ride.
export const GYM_ASK = /\b(strength|gym|weights|lift\w*|core|mobility|stretch\w*|foam\W?roll\w*|yoga|physio\w*)\b/i;
export const asksWorkoutChoices = (t: string) =>
  /\b(suggest|recommend|options|alternatives|choices)\b/i.test(t) &&
  /\b(rides?|workouts?|sessions?|spin|training|runs?|cycling)\b/i.test(t) &&
  !/\b(one (?:ride|workout|session|option|run)|save|schedule|replace|move|skip|remove|delete|custom)\b/i.test(t) &&
  !GYM_ASK.test(t);
export const asksLightSpin = (t: string) =>
  asksEasy(t) && /\bspin\b/i.test(t) && !/\b(run|jog|endurance|z2|zone ?2)\b/i.test(t);
export function askedDay(plan: Plan, today: Day, ask: string): Day | null {
  const t = String(ask || "");
  if (
    !ASKS_FOR.test(t) ||
    !A_SESSION.test(t) ||
    /\b(skip|remove|delete|cancel|move|swap|no ride|day off|rest)\b/i.test(t) ||
    GYM_ASK.test(t)
  )
    return null;
  const ds = datesIn(t, today);
  if (ds.length !== 1) return null;
  const d = ds[0];
  if (d < today || !weekOf(plan, d)) return null;
  return allSessions(plan).some((s) => s.date === d && s.status !== "skipped") ? null : d;
}
