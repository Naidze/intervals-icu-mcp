// AI-driven daily adjustments (when plan.aiDaily is on): each morning, after rides are marked done and runs are
// counted, the AI coach looks at readiness, the check-in and the next 7 days and proposes changes (swap, move, skip,
// or restore what was planned). Each change goes through the same checked functions as the buttons, and one that
// breaks a training rule (hard rides back to back, a hard ride on or after a strength day, a ride longer than the
// day's time) is undone. When readiness says rest, today is a day off. If the AI can't answer, the rules adapt.

import { addDays } from "../../util.js";
import { FEELINGS, isHard, isStrengthDay, restToday } from "../plan/adapt.js";
import { allSessions, minutesOn, weekOf } from "../plan/planweeks.js";
import { andList, askJSON, failGroups, isWorkersQuota, readJSON, stepName } from "./ai.js";
import { momentLine, planContext, withWeekdays } from "./aicontext.js";
import { moveSession, sessionAt, setWorkout, skipSession } from "../plan/manage.js";
import { libraryFor, workoutById } from "../workouts/workouts.js";
import { LIMITS, profileFor } from "../plan/methods.js";
import { loadBrain, type Brain } from "./brain.js";
import type { Day, Plan, Session } from "../../types.js";

const DAYS = 7; // today and the next 6 days
const active = (s: Session) => s.status === "planned" || s.status === "done";

// Rule problems in a date range, as a set of strings (compared before and after a change).
export function windowProblems(plan: Plan, from: Day, to: Day) {
  const out = new Set();
  const ss = allSessions(plan).filter((s) => active(s) && s.date >= addDays(from, -1) && s.date <= to);
  const hardOn = (d: string) => ss.some((s) => s.date === d && isHard(s));
  for (const s of ss) {
    if (s.date < from || s.status !== "planned") continue;
    const w = workoutById(s.workoutId);
    if (isHard(s)) {
      if (hardOn(addDays(s.date, -1)) || hardOn(addDays(s.date, 1))) out.add("back to back " + s.date);
      if (isStrengthDay(plan, s.date)) out.add("strength day " + s.date);
      if (isStrengthDay(plan, addDays(s.date, -1))) out.add("after strength " + s.date);
    } else if (isStrengthDay(plan, s.date) && w.duration > LIMITS.strengthRideMax * 60)
      out.add("long on strength day " + s.date);
    const mins = minutesOn(plan, s.date);
    if (w.duration > Math.max(mins, 30) * 60) out.add("too long " + s.date);
    if (ss.filter((x) => x.date === s.date && x.status === "planned").length > 1) out.add("two rides " + s.date);
  }
  return out;
}

const SYSTEM = `You are the rider's cycling coach. Each morning you decide whether the next days of the plan should change.
You get the plan data (readiness with its reasons, the check-in, recent rides and RPE, runs, strength days, the sessions around today) and a workout library.
Decide like a good coach: keep the plan when the rider is fine; ease or swap today's ride when readiness is low or the rider is sore, ill or tired; move a key session to a better day this week rather than drop it; put back a ride that was eased if the rider has recovered. A "Great" check-in (5/5) already put today's eased ride back: keep today as it is unless readiness says rest.
Rules you must follow:
- Only change days from today to 6 days ahead. Use only workout ids from the library, and a workout must fit the time the rider has that weekday.
- Hard rides are every category except endurance and recovery. Never two hard rides on consecutive days, never a hard ride on a strength day or the day after one; rides on strength days are easy and at most ${LIMITS.strengthRideMax} min.
- When readiness is "rest" or the rider is sick or injured, today is a day off: skip today's ride (a key session can move to a later easy day this week).
- Keep at least one full day off (no ride, no strength) every week; don't add rides on rest days.
- Keep about 80% of riding easy. Don't change more than needed: 0 to 3 changes.
- Every date in the data has its weekday next to it (e.g. "Wed 2026-12-02"). In the note, name days only with those weekdays, and describe the plan as it is after your changes.
- For how long ago strength was, use the "Strength sessions" line. Each "why" is shown on the day it is about, so write it without "yesterday", "today" or "tomorrow": name days by their date (YYYY-MM-DD).
Answer with JSON only:
{"note": "2-3 short sentences for the rider about today as the TODAY line (and your changes) leave it, following the NOTE MOMENT line when there is one: how to ride it and why anything changed; with a strength session already done today (TODAY says so), credit for it and how hard it was from its heart rate and load, never naming exercises; with no ride and nothing done today, a rest or strength-day tip and the next ride. Warm and encouraging like a coach on the rider's side: a done ride starts with honest praise fitting its score (8+ \"Well done!\", 6-8 credit for getting it done, lower kind words, never scolding); add one sentence on what sessions like this do for the rider, from \"What it is good for\" in the TODAY line (no greetings, no markdown, no medical advice)",
 "changes": [{"action": "swap", "date": "YYYY-MM-DD", "workout_id": "id", "why": "short reason"}, {"action": "move", "from": "YYYY-MM-DD", "to": "YYYY-MM-DD", "why": "..."}, {"action": "skip", "date": "YYYY-MM-DD", "why": "..."}, {"action": "restore", "date": "YYYY-MM-DD", "why": "..."}]}`;

function prompt(plan: Plan, today: Day, athlete: any, checkin: any, brain: Brain | null = null) {
  const maxMin = Math.max(
    30,
    ...Object.values(plan.days || {}),
    ...(Object.values(weekOf(plan, today)?.days || {}) as number[]),
  );
  const lib = libraryFor("ride", !!plan.goal?.hr)
    .filter((w: any) => w.duration <= maxMin * 60 && w.cat !== "test")
    .map((w: any) => `${w.id}|${w.cat}|${Math.round(w.duration / 60)}|${w.level}|${w.tss}`)
    .join("\n");
  const originals = allSessions(plan)
    .filter((s) => s.date >= today && s.date < addDays(today, DAYS) && s.original && s.original !== s.workoutId)
    .map((s) => `${s.date}: originally ${s.original} (${workoutById(s.original)?.name})`);
  const c = checkin
    ? `Check-in today: ${[checkin.feel ? `feels ${checkin.feel}/5 (${FEELINGS[checkin.feel] || ""})` : "", checkin.sick ? "sick or injured" : ""].filter(Boolean).join(", ") || "given"}.`
    : "No check-in today.";
  const prof = profileFor(plan.goal);
  const goal = `What this plan is for: ${prof.focus}. Intensity spread: ${prof.intensity}. When swapping a hard session, prefer one of the goal's key categories for this phase.`;
  return [
    planContext(plan, today, athlete, { brain }) + momentLine(plan, today),
    goal,
    c,
    originals.length ? withWeekdays(`Adjusted sessions (restore puts these back):\n${originals.join("\n")}`) : "",
    `Library (id|category|minutes|level|load):\n${lib}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

const clean = (t: string, n = 160) =>
  String(t || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, n);

// A reason is shown on the day it is about, maybe days after it was written: "yesterday" / "today" / "tomorrow"
// become the dates they meant when written, and the page says them again from the day it is read (plainDates).
export const absDays = (t: any, today: Day) =>
  String(t || "")
    .replace(/\b(?:on\s+)?yesterday\b/gi, addDays(today, -1))
    .replace(/\b(?:on\s+)?tomorrow\b/gi, addDays(today, 1))
    .replace(/\btoday\b/gi, today);

// Small models still make up a strength day now and then ("Low form and strength day yesterday" on the day after
// a rest day). A clause that ties strength to a date with no strength session and no strength day is dropped,
// from a change's reason (after absDays) and from the note ("yesterday" there means today - 1).
const strengthOn = (plan: Plan, d: string) => !!plan.lifts?.[d] || isStrengthDay(plan, d);
export function dropFalseStrength(text: string, plan: Plan, today: Day) {
  const t = String(text || "");
  if (!/strength/i.test(t)) return t;
  const named = (part: string) => [
    ...new Set([
      ...(part.match(/\d{4}-\d{2}-\d{2}/g) || []),
      ...(/\byesterday\b/i.test(part) ? [addDays(today, -1)] : []),
      ...(/\btoday\b/i.test(part) ? [today] : []),
    ]),
  ];
  const wrong = (part: string) => /strength/i.test(part) && named(part).some((d) => !strengthOn(plan, d));
  return t
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => {
      if (!wrong(sentence)) return sentence;
      // "Low form and strength day 2026-12-04." → "Low form."
      const parts = sentence
        .replace(/[.!?]$/, "")
        .split(/\s*(?:,|;|\band\b|\bplus\b)\s*/i)
        .filter(Boolean);
      const kept = parts.filter((x) => !wrong(x) && !/strength/i.test(x));
      return kept.length && kept.length < parts.length
        ? kept.join(" and ").replace(/^[a-z]/, (c) => c.toUpperCase()) + "."
        : "";
    })
    .filter(Boolean)
    .join(" ")
    .trim();
}

// "Sat 2026-12-05" (the weekday the AI sees in its data) or "2026-12-05" → "2026-12-05".
const isoOf = (d: string) => (typeof d === "string" ? (d.match(/\d{4}-\d{2}-\d{2}/) || [d])[0] : d);

function apply(plan: Plan, c0: any, today: Day, great = false) {
  const c = { ...c0, date: isoOf(c0.date), from: isoOf(c0.from), to: isoOf(c0.to) };
  const end = addDays(today, DAYS - 1);
  // Rides you chose yourself (on a day page or in the coach chat) stay as you set them.
  // So does a ride put back after a Great check-in, while the check-in stays Great.
  const mine = (d: string) => {
    const a = sessionAt(plan, d)?.adapted;
    return a === "manual" || (great && a === "great");
  };
  if ([c.date, c.from, c.to].some((d) => typeof d === "string" && mine(d))) return { error: "your choice" };
  const inWin = (d: unknown) => typeof d === "string" && d >= today && d <= end;
  if (c.action === "swap" && inWin(c.date)) {
    const s = sessionAt(plan, c.date);
    if (s && s.status === "done") return { error: "done" };
    const r = setWorkout(plan, c.date, String(c.workout_id || ""), today);
    if (!r.error) sessionAt(plan, c.date)!.adapted = "ai";
    return r;
  }
  if (c.action === "move" && inWin(c.from) && inWin(c.to)) return moveSession(plan, c.from, c.to, today);
  if (c.action === "skip" && inWin(c.date)) {
    const r = skipSession(plan, c.date, today);
    if (!r.error) sessionAt(plan, c.date)!.adapted = "rest-day"; // the coach's rest day, not one you chose
    return r;
  }
  if (c.action === "restore" && inWin(c.date)) {
    const s = sessionAt(plan, c.date);
    if (!s || s.status !== "planned" || !s.original || s.original === s.workoutId)
      return { error: "nothing to restore" };
    const was = workoutById(s.workoutId);
    s.workoutId = s.original;
    delete s.original;
    delete s.adapted;
    delete s.synced;
    return { text: `Back to ${workoutById(s.workoutId).name} on ${c.date} (was ${was.name}).` };
  }
  return { error: "not allowed" };
}

// Why the AI couldn't answer, in a few plain words for the Today page (and the Worker log).
export function failReason(e: any) {
  const groups = e?.fails?.length ? failGroups(e.fails) : [];
  const past = (t: string) =>
    t
      .replace(/ is used up \(it resets at midnight UTC\)/, " was used up")
      .replace(/ is used up$/, " was used up")
      .replace(/ are busy$/, " were busy");
  if ((groups.length > 1 || groups[0]?.names.length > 1) && !e.fails.every((f: any) => f.e?.timeout))
    return groups.map((g: any) => past(g.tpl.replace("\u0001", g.names.join(" and ")))).join(", and ");
  // All too slow: named, so it's clear the backups were asked too.
  const names = [...new Set<string>(groups.flatMap((g: any) => g.names))];
  if (names.length > 1 && e.fails.every((f: any) => f.e?.timeout)) return `${andList(names)} took too long`;
  if (groups.length) e = groups[0].f.e;
  if (e?.timeout) return "it took too long";
  if (isWorkersQuota(e)) return "Workers AI's free daily allowance was used up";
  if (e?.busy) return "the AI servers were busy";
  if (e?.status) return `the AI service answered with error ${e.status}`;
  return "the AI service failed";
}

// Returns { changes, note, via, rejected } or null when the AI couldn't answer (then the rules adapt instead);
// onFail(reason) hears why.
export async function aiAdapt(
  env: any,
  plan: any,
  today: string,
  ready: any,
  athlete: any,
  checkin: any,
  { timeoutMs = 0, onFail = null }: any = {},
) {
  const fail = (why: string, detail = "") => {
    console.log(`AI daily review failed: ${why}${detail ? ` (${detail})` : ""}`);
    onFail?.(why);
    return null;
  };
  let reply;
  try {
    reply = await askJSON(
      env,
      SYSTEM,
      prompt(plan, today, athlete, checkin, await loadBrain(env).catch(() => null)),
      3000,
      { timeoutMs },
    );
  } catch (e: any) {
    return fail(failReason(e), String(e?.message || e).slice(0, 200));
  }
  const out = readJSON(reply.text);
  if (!out)
    return fail(
      `${stepName({ ai: reply.via, model: reply.model })}'s answer couldn't be read`,
      `${reply.via}: ${String(reply.text || "").slice(0, 300)}`,
    );
  const end = addDays(today, DAYS);
  const changes = [];
  let rejected = 0;
  for (const c of (Array.isArray(out.changes) ? out.changes : []).slice(0, 4)) {
    if (!c || typeof c !== "object") continue;
    const before = windowProblems(plan, today, end);
    const snap = JSON.stringify({ weeks: plan.weeks, pendingDeletes: plan.pendingDeletes });
    const r = apply(plan, c, today, !!ready?.great);
    const now = r.error ? null : windowProblems(plan, today, end);
    if (r.error || [...now!].some((p) => !before.has(p))) {
      // Not allowed, or it broke a rule: undo it.
      const back = JSON.parse(snap);
      plan.weeks = back.weeks;
      if (back.pendingDeletes) plan.pendingDeletes = back.pendingDeletes;
      else delete plan.pendingDeletes;
      rejected++;
      continue;
    }
    const why = clean(dropFalseStrength(absDays(c.why, today), plan, today));
    changes.push({
      date: isoOf(c.date) || isoOf(c.to) || today,
      kind: "ai",
      text: `${r.text}${why ? ` ${why.replace(/^[a-z]/, (x) => x.toUpperCase())}${/[.!?]$/.test(why) ? "" : "."}` : ""}`,
    });
  }
  // Readiness says rest: today is a day off, whatever the AI said.
  const s = allSessions(plan).find((x) => x.date === today && x.status === "planned");
  if (ready?.band === "rest" && s && s.adapted !== "manual")
    restToday(plan, s, today, changes, "because readiness says rest");
  // The AI wrote its note for all its changes. When one was undone, the note may describe a plan that isn't
  // there ("moved to Friday"), so it's dropped and the daily note is written afresh from the real plan.
  const note = rejected ? "" : clean(dropFalseStrength(out.note, plan, today), 700);
  if (rejected) console.log(`AI daily review: ${rejected} change(s) undone, note rewritten from the plan`);
  return { changes, note: note || null, via: reply.via, rejected };
}
