// Checking a chat answer against the plan: days it gets wrong, things it says it did but didn't, tool calls left in the
// text, and a workout written out as text instead of built.

import { addDays } from "../../util.js";
import { isStrengthDay } from "../plan/adapt.js";
import { allSessions } from "../plan/planweeks.js";
import { RUN_WORKOUTS, workoutById, WORKOUTS } from "../workouts/workouts.js";
import type { Day, Plan } from "../../types.js";
import { dayWords } from "./aicontext.js";

// ---- chat answers that get a day's plan wrong ----
// 15 Dec: asked about Tue 22 Dec, Llama 4 Scout answered "On Mon 21 Dec you have Endurance 60. On Tue 22 Dec you
// have Endurance 60." while the plan had a strength day and a rest day there. A sentence that states what is on
// one date ("you have", "is", "planned") and names a workout that isn't on that date, or strength on a day that
// isn't a strength day, is a misread. Suggestions ("I could put Endurance 60 on Tue 22 Dec") don't count.
const MONTH_RE = "(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?";
const MONTH_IX: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};
const STATES = /\b(you have|you've got|you got|there'?s|there is|is|are|planned|scheduled|on the plan|on your plan)\b/i;
const PROPOSES =
  /\b(could|can|suggest|how about|what about|i'?ll|i will|let'?s|let me|would|should|instead|maybe|try|want|swap|move|replace|change|put|add|build|if)\b|\?/i;
// The dates a sentence names, as YYYY-MM-DD (the year that puts them nearest today).
export function datesIn(text: string, today: Day): Day[] {
  const out = new Set<Day>();
  const near = (m: number, d: number) => {
    const y = Number(today.slice(0, 4));
    const pick = [y - 1, y, y + 1]
      .map((yy) => `${yy}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`)
      .sort((a, b) => Math.abs(Date.parse(a) - Date.parse(today)) - Math.abs(Date.parse(b) - Date.parse(today)))[0];
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) out.add(pick);
  };
  for (const m of text.matchAll(/(?<![\w-])(\d{4}-\d{2}-\d{2})(?![\w-])/g)) out.add(m[1]);
  for (const m of text.matchAll(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH_RE}(?![a-z])`, "gi")))
    near(MONTH_IX[m[2].toLowerCase().slice(0, 3)], Number(m[1]));
  for (const m of text.matchAll(new RegExp(`\\b${MONTH_RE}\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?![:\\d])`, "gi")))
    near(MONTH_IX[m[1].toLowerCase().slice(0, 3)], Number(m[2]));
  if (/\btomorrow\b/i.test(text)) out.add(addDays(today, 1));
  if (/\btoday\b/i.test(text)) out.add(today);
  return [...out];
}
let NAMES: string[] | null = null;
const workoutNames = () =>
  (NAMES ||= [
    ...new Set(
      [...WORKOUTS, ...RUN_WORKOUTS].map((w: any) => String(w.name || "").toLowerCase()).filter((n) => n.length > 4),
    ),
  ].sort((a, b) => b.length - a.length));
// The workout names a sentence holds (longest first, so "endurance 2h with tempo" isn't also "endurance 2h").
function namesIn(low: string) {
  const found: string[] = [];
  let rest = low;
  for (const n of workoutNames()) {
    const re = new RegExp(`(?<![\\w])${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w])`, "i");
    if (re.test(rest)) (found.push(n), (rest = rest.replace(re, " ")));
  }
  return found;
}
// The dates a chat answer gets wrong (each with the sentence), or [] when it fits the plan.
export function replyWrongDays(plan: Plan, today: Day, text: string) {
  const wrong: { date: Day; sentence: string }[] = [];
  for (const line of String(text || "").split("\n"))
    for (const x of line.split(/(?<=[.!?])\s+/)) {
      if (!STATES.test(x) || PROPOSES.test(x)) continue;
      const ds = datesIn(x, today);
      if (ds.length !== 1) continue;
      const d = ds[0];
      if (d < plan.start || (plan.goal?.date && d > plan.goal.date)) continue;
      const low = x.toLowerCase();
      const live = allSessions(plan)
        .filter((s) => s.date === d && s.status !== "skipped")
        .map((s) => String(workoutById(s.workoutId)?.name || "").toLowerCase());
      const skipped = /\b(skip|skipped|cancel|cancelled|removed|off)\b/i.test(x)
        ? allSessions(plan)
            .filter((s) => s.date === d)
            .map((s) => String(workoutById(s.workoutId)?.name || "").toLowerCase())
        : [];
      const named = namesIn(low);
      const badName = named.some((n) => !live.includes(n) && !skipped.includes(n));
      const badStrength =
        /\bstrength\b/i.test(x) &&
        !named.length &&
        !/\b(no|not|isn'?t|without)\b/i.test(x) &&
        !isStrengthDay(plan, d) &&
        !plan.lifts?.[d];
      if (badName || badStrength) wrong.push({ date: d, sentence: x });
    }
  return wrong;
}
// What the plan has on a day, in one sentence for the athlete.
export function dayFact(plan: Plan, d: Day, today: Day) {
  const live = allSessions(plan).filter((s) => s.date === d && s.status !== "skipped");
  const when = d === today ? "Today" : d === addDays(today, 1) ? "Tomorrow" : dayWords(d, today).replace(/^on /, "On ");
  const strength = isStrengthDay(plan, d);
  if (live.length)
    return `${when} you have ${live.map((s) => workoutById(s.workoutId)?.name).join(" and ")}${strength ? ", and it's a strength day" : ""}.`;
  return `${when} there's no ride planned${strength ? ": it's a strength day" : ""}.`;
}
// A misread answer when no model got it right: the wrong sentences go, and what the plan really has is said.
export function fixWrongDays(plan: Plan, today: Day, text: string) {
  const wrong = replyWrongDays(plan, today, text);
  if (!wrong.length) return text;
  const bad = new Set(wrong.map((w) => w.sentence));
  const kept = String(text)
    .split("\n")
    .map((line) =>
      line
        .split(/(?<=[.!?])\s+/)
        .filter((x) => !bad.has(x))
        .join(" "),
    )
    .filter((l) => l.trim())
    .join("\n")
    .trim();
  const facts = [...new Set(wrong.map((w) => w.date))]
    .sort()
    .map((d) => dayFact(plan, d, today))
    .join(" ");
  return `${facts}${kept ? "\n\n" + kept : ""}`;
}

// The final text, with any leftover call syntax gone; falls back to the list of changes.
// An answer that says something was built or changed ("Here's a preview", "I'll build a Tempo run") while no
// tool was called: nothing happened, and the athlete sees no preview. The model is told so once and asked to make
// the call; if it still doesn't, the next model in the chain gets a go (its plain answer is kept in case none does).
// "ease", "shorten" too: the coach once answered "I'll ease tomorrow's ride. Changed Tue 15 Dec from Endurance 60 to
// Endurance 30." with no tool call, so nothing changed while the athlete read that it had (2026-12-13).
const FUTURE =
  "build|create|add|put|move|swap|skip|set|change|replace|make|update|save|schedule|find|search|look for|show you|ease|shorten|lighten|reduce|lower|cut|trim|remove|cancel";
const PAST =
  "built|created|added|put|moved|swapped|switched|skipped|set|changed|replaced|made|updated|saved|scheduled|eased|shortened|lightened|reduced|lowered|trimmed|removed|cancelled";
// Without "have": the words that can't be read another way ("I set off at 7" isn't a claim).
const PAST_BARE =
  "built|created|added|moved|swapped|switched|skipped|changed|replaced|updated|saved|scheduled|eased|shortened|lightened|reduced|lowered|trimmed|removed|cancelled";
// An answer that opens with "Done!" or "Swapped it" but called no tool: the coach answered a friend's "change it
// to a similar run" with only "Done", and nothing changed. Only at the start: "once you're done" or "today's ride
// was changed this morning" (the app's own change) don't count.
const SAID_DONE = `^\\W*(done|all set|all done|sorted)\\b(?! with\\b)|^\\W*(${PAST_BARE})\\b(?! to\\b)`;
const PROMISE = new RegExp(
  `(${SAID_DONE}|\\[workout (the coach built|read from)|\\bapp note\\b|\\bhere'?s (a|the) preview|\\bpreview of (the|this|your|what)|\\bi'?ll show you a preview` +
    `|\\b(i'?ll|i will|i'?m going to|i am going to|let me) (now |first |quickly )?(${FUTURE})\\b` +
    `|\\bi( have|'ve) (just |now )?(${PAST})\\b(?! to\\b)|\\bi (just |now )?(${PAST_BARE})\\b(?! to\\b)|\\b(it|this|the (workout|run|ride)) (is|has been) (now )?(saved|added|scheduled|created|updated)\\b)`,
  "i",
);
// A line that stands in for a tool's result: "[List of workouts that are base runs]", "[ Preview of 50 minutes ]".
// A model writes these when it pretends to use a tool; nothing real is behind them.
export const PLACEHOLDER = /^\s*[-*]?\s*\[\s*(?!workout the coach|workout read)[A-Za-z][^\]\n]{3,}\]\s*$/im;
// Weaker: "Here's a 3-block tempo run:", "Let's see what it looks like", "I can build" count only when the answer
// also spells out a workout (warm-up and cool-down), i.e. it wrote the workout instead of building it.
const OFFER =
  /(\blet'?s see (what|how) it looks|\bhere'?s (a|an|the|your|another)\b[^.\n]{0,40}\b(run|ride|workout|session)\b|\bi can build\b)/i;
const SPELLED = (t: string) => /warm-?\s?up/i.test(t) && /cool-?\s?down/i.test(t);
// Pieces of a tool call left in the text that couldn't be read as one ("{minutes=10, percent=70, ...}" under a
// half-written build_workout): the model meant to call the tool, so it's asked to, and the pieces never show.
export const CALL_BITS = /\{\s*['"]?(minutes|repeat|percent|from_percent|to_percent|workout_id)['"]?\s*[=:]/i;
export const promisesAction = (text: string) =>
  CALL_BITS.test(String(text || "")) ||
  PROMISE.test(String(text || "")) ||
  PLACEHOLDER.test(String(text || "")) ||
  (OFFER.test(String(text || "")) && SPELLED(String(text || "")));
// What's left of an answer whose action never happened: sentences that claim it ("I changed today's workout",
// "I'll find a base run") and placeholder lines go, so the athlete isn't told something was done.
const CLAIM = new RegExp(
  `${SAID_DONE}|\\b(i'?ll|i will|i'?m going to|i am going to|let me|i (look for|search|find|show|build|create)\\b|i( have|'ve) (just |now )?(${PAST})\\b(?! to\\b)|i (just |now )?(${PAST_BARE})\\b(?! to\\b)|(it|this|the (workout|run|ride)) (is|has been) (now )?(saved|added|scheduled|created|updated)\\b|here'?s (a|the) preview|^(find|search for|look for|looking for) (workouts?|runs?|rides?)\\b|you can save it|save it or cancel|tap save)`,
  "i",
);
export function dropClaims(text: any) {
  const lines = String(text || "")
    .split("\n")
    .map((line) => {
      if (PLACEHOLDER.test(line)) return null;
      const parts = line.split(/(?<=[.!?])\s+/);
      const kept = parts.filter((p) => !CLAIM.test(p));
      return kept.length === parts.length ? line : kept.length ? kept.join(" ") : null;
    });
  return lines
    .filter((l) => l !== null)
    .join("\n")
    .replace(/^\s*(here is|here'?s)[^\n]*:\s*$/gim, (m, _a, off, all) =>
      /\S/.test(all.slice(off + m.length, off + m.length + 80)) ? m : "",
    )
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// A workout a model wrote out as text instead of building it ("Warm-up: 10 minutes at 80%", "3 x 8 minutes at
// 94%, with 4 minutes easy jog", or the history note's "10m ramp 70-80% Pace; 3 × 8m 94% Pace, 4m jog"), as
// build_workout's steps, so the preview can be built from it. Returns { steps, sport } or null when it doesn't
// read as a workout (at least two steps, with % targets).
const MIN = "(\\d+(?:\\.\\d+)?)[\\s-]*(?:min(?:ute)?s?|m)\\b";
const PCT = "(\\d{2,3})(?:\\s*[-–]\\s*(\\d{2,3}))?\\s*%";
export function writtenWorkout(text: any, lastUser = "") {
  // A copied history note holds the whole workout: read only that when it's there.
  const all = String(text || "");
  const note = /\[Workout (?:the coach built|read from the athlete's photo):([\s\S]*?)(?:\]|$)/.exec(all);
  const t = note ? note[1] : all;
  const sport =
    /\b(run|runs|running|jog|pace|km)\b/i.test(t) || /\b(run|running|jog)\b/i.test(lastUser) ? "run" : "ride";
  const easy = sport === "run" ? 70 : 50;
  const steps = [];
  const listed: number[] = [];
  for (let line of t.split(/\n|;\s+/)) {
    // "[ Preview of 50 minutes at 80% ]" stands in for a tool's result, it isn't a step
    if (!note && PLACEHOLDER.test(line)) continue;
    const bullet = /^\s*(?:[-*•]|\d+[.)])\s+/.test(line);
    line = line.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "").trim();
    // "- 5 minutes cool down": an easy step with no % given
    const easyStep = new RegExp(`^${MIN}\\s*(?:of\\s+)?(?:easy\\s+)?(cool-?\\s?down|warm-?\\s?up|easy)\\b`, "i").exec(
      line,
    );
    if (bullet && easyStep && !/%/.test(line)) {
      listed.push(steps.length);
      steps.push({
        minutes: Number(easyStep[1]),
        percent: easy,
        label: /cool/i.test(easyStep[2]) ? "Cool-down" : /warm/i.test(easyStep[2]) ? "Warm-up" : "Easy",
      });
      continue;
    }
    if (!line || !/%/.test(line)) continue;
    if (bullet) listed.push(steps.length);
    const label = (/^([A-Za-z][\w\s-]{1,24}):/.exec(line) || [])[1]?.trim();
    const rep = new RegExp(`(\\d+)\\s*[x×]\\s*${MIN}[^%]*?${PCT}`, "i").exec(line);
    if (rep) {
      const p = rep[4] ? (Number(rep[3]) + Number(rep[4])) / 2 : Number(rep[3]);
      const inner = [
        { minutes: Number(rep[2]), percent: p, ...(label && !/block|interval|set/i.test(label) ? { label } : {}) },
      ];
      const rest = new RegExp(`${MIN}[^,.;%]*?\\b(jog|jogging|recover\\w*|rest|easy)`, "i").exec(
        line.slice(rep.index + rep[0].length),
      );
      if (rest) inner.push({ minutes: Number(rest[1]), percent: easy });
      steps.push({ repeat: Number(rep[1]), steps: inner });
      continue;
    }
    const ramp = new RegExp(
      `${MIN}[^%]*?(?:ramp[^%]*?|from\\s*)?(\\d{2,3})\\s*%?\\s*(?:[-–]|to)\\s*(\\d{2,3})\\s*%`,
      "i",
    ).exec(line);
    if (ramp && /ramp|from|warm/i.test(line)) {
      steps.push({
        minutes: Number(ramp[1]),
        from_percent: Number(ramp[2]),
        to_percent: Number(ramp[3]),
        ...(label ? { label } : {}),
      });
      continue;
    }
    const st = new RegExp(`${MIN}[^%]*?${PCT}`, "i").exec(line);
    if (st)
      steps.push({
        minutes: Number(st[1]),
        percent: st[3] ? (Number(st[2]) + Number(st[3])) / 2 : Number(st[2]),
        ...(label ? { label } : {}),
      });
  }
  // A list of steps after a summary line ("50 minutes at 80%", then "- 10 minutes at 75%" ...): only the list.
  const use = listed.length >= 2 ? steps.filter((_, i) => listed.includes(i)) : steps;
  return use.length >= 2 ? { steps: use, sport } : null;
}
// The workout's name from the answer ("I'll build a Tempo run 3x10", "Workout the coach built: Tempo run 3×8 (run)").
export function writtenName(text: any, sport: string) {
  const t = String(text || "");
  const m =
    /(?:coach built|build(?:ing)?|here'?s|create|made)\s*:?\s*(?:a|an|another|the|your)?\s*([A-Z0-9][^.:\n(]{2,40}?)(?=\s*(?:\(|for\b|:|\.|\n|with\b))/i.exec(
      t,
    );
  const name = m?.[1]?.trim().replace(/\s+/g, " ");
  return name && !/^(preview|workout|run|ride)$/i.test(name)
    ? name.charAt(0).toUpperCase() + name.slice(1)
    : sport === "run"
      ? "Run"
      : "Ride";
}
