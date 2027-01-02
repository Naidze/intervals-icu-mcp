// The coach's reminders: ten more kinds of message, each off until the rider turns it on in Settings (MORE_KINDS).
//
//   Morning (when last night's data comes in, looked for from 7 on; at 10 without it; one message for all that apply):
//     ready    readiness and today's plan, once last night's data is in; a changed workout is told in it too
//     warn     resting heart rate or HRV off for three days
//     missed   yesterday's workout didn't happen, and where it still fits
//     event    4 weeks, a week and a day before the event
//     phase    the day before a new training phase
//   After an activity came in (the webhook, one message):
//     done     score and what stood out; a new best, a milestone and a big day tomorrow go in it
//     mile     hours in the year, workouts in a row, highest fitness
//   Later in the day:
//     tonight  today's workout is still open, at the hour the rider picked
//     big      19:00, a long or hard workout tomorrow
//     mob      20:00, short mobility on a rest day or after a hard workout, at most every third day
//
// At most PER_DAY of these a day, not counting "done": every finished session gets its message. Like the first
// three kinds (notify.ts) they're written by rules, not by an AI. Riders without a plan only get milestones.

import { intervals } from "../../intervals/api.js";
import { addDays } from "../../util.js";
import { isHard, isStrengthDay, notDue, sessionsOn } from "../plan/adapt.js";
import { READY_STEPS, readyTier } from "../ui/cards.js";
import { checkRides, getRideTrace, nightIn, runDaily, waitingForSleep } from "../today/daily.js";
import type { Moment } from "../workouts/debrief.js";
import type { Kit } from "../strength/exercises.js";
import { fuelFor } from "../workouts/fuel.js";
import { gymItems, gymMinutes, gymOn, loadKit } from "../strength/gym.js";
import { loadWears } from "../account/owner.js";
import { noNights } from "../readiness/wear.js";
import { mobilityTip } from "../strength/gymplan.js";
import { makeUpDay, sessionAt } from "../plan/manage.js";
import {
  cap,
  changeMessage,
  dayName,
  daysApart,
  deliver,
  findBest,
  localHour,
  mins,
  named,
  rows,
  runAndTell,
  tellBest,
  tellChange,
  todayState,
} from "./notify.js";
import { PHASES, phaseAbout } from "../plan/plan.js";
import { allSessions, weekOf } from "../plan/planweeks.js";
import { isRunGoal } from "../plan/methods.js";
import { type Kind, type Message, type PushRecord, REMIND_AT, loadPush, wants } from "./push.js";
import { scoreText } from "../workouts/score.js";
import { isTimeOff } from "../plan/season.js";
import { sportOf } from "../workouts/sport.js";
import { loadPlan, savePlan } from "../plan/sync.js";
import { workoutById } from "../workouts/workouts.js";
import type { Day, Env, Plan, Session } from "../../types.js";

// What one kind has to say: a message of its own, or a line inside another one.
export interface Part {
  kind: Kind;
  key: string;
  title: string;
  body: string;
  line: string;
  path: string;
}

const MAX = 230; // about what a phone shows of an opened notification
// The body with as many of the lines, in order, as fit, each on its own line.
const fit = (body: string, lines: (string | null | undefined | false)[]) =>
  lines.reduce<string>((t, l) => (l && t.length + l.length < MAX ? rows(t, l) : t), body);

// ---------- the morning ----------

const MORNING: Kind[] = ["ready", "warn", "missed", "event", "phase"];
export const MORNING_HOURS = [7, 10]; // first and last
const WOKE_HOURS = [6, 12]; // the same when last night's data just came in: the rider is up
const NIGHT_FROM = 4; // sleep that comes in earlier isn't the whole night
const WARN_GAP = 5; // days before the same warning again

const pretty = (text: string) => cap(text.replace(/^([^,]+), (.+)$/, "$1 ($2)"));

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

const readyKey = (today: Day) => today + ":night";
export function readyPart(plan: Plan, today: Day): Part | null {
  const r = plan.readiness;
  if (r?.date !== today || !r.slept || !Number.isFinite(r.score)) return null;
  const s = sessionAt(plan, today),
    w = s && (s.status === "planned" || s.status === "done") ? workoutById(s.workoutId) : null;
  const lift = isStrengthDay(plan, today) || gymOn(plan, today).some((x) => x.s.kind === "strength");
  const what = w ? `${named(w)}${lift ? ", and strength" : ""}` : lift ? "strength" : "a rest day";
  // The strongest reason on the side the score is on.
  const good = r.score >= 65;
  const why = [...(r.reasons || [])]
    .filter((x: any) => (good ? x.delta > 0 : x.delta < 0))
    .sort((a: any, b: any) => Math.abs(b.delta) - Math.abs(a.delta))[0]?.text;
  const word = READY_STEPS[readyTier(r.score) - 1];
  return {
    kind: "ready",
    key: readyKey(today),
    title: `Readiness ${r.score}: ${word[3].toLowerCase()}`,
    body: rows(["Today", what], ["Why", why && pretty(why)]),
    line: rows(["Today", what], ["Readiness", String(r.score)]),
    path: "/",
  };
}

/** In its place for a rider without a watch (wear.tsx): nothing from the night comes in, so ask. Not once they've checked in. */
export function askPart(plan: Plan, today: Day): Part | null {
  const r = plan.readiness;
  if (r?.date !== today || !r.noBody || r.checkin?.feel || r.checkin?.sick) return null;
  const w = open(plan, today);
  return {
    kind: "ready",
    key: readyKey(today),
    title: "How do you feel today?",
    body: rows(
      ["Today", w ? named(w) : isStrengthDay(plan, today) ? "strength" : "a rest day"],
      w ? "Check in, and your workout follows" : "Check in, and the coming days follow",
    ),
    line: "Check in to say how you feel",
    path: "/",
  };
}

export function warnPart(plan: Plan, today: Day, lastSent?: string): Part | null {
  const r = plan.readiness,
    x = r?.date === today ? r.strain : null;
  if (!x || (lastSent && daysApart(lastSent, today) < WARN_GAP)) return null;
  const title = x.rhr ? `Resting HR up ${x.rhr} bpm for three days` : `HRV down ${x.hrv}% for three days`;
  return {
    kind: "warn",
    key: today,
    title,
    body: rows(["Today", "take it easy"], x.rhr && x.hrv && ["HRV", `down ${x.hrv}% too`], [
      "May mean",
      "you're getting sick or need more rest",
    ]),
    line: "",
    path: "/readiness",
  };
}

export function missedPart(plan: Plan, today: Day): Part | null {
  const day = addDays(today, -1),
    s = sessionAt(plan, day);
  if (s?.status !== "missed") return null;
  const name = workoutById(s.workoutId)?.name;
  if (!name) return null;
  const to = makeUpDay(plan, day, today);
  const body = to
    ? rows(["Still fits", dayName(to.date)], "No problem, you can also just let it go")
    : rows("No problem, one workout changes little", ["Next", "the plan carries on from here"]);
  return {
    kind: "missed",
    key: day,
    title: `Yesterday's ${name} didn't happen`,
    body,
    line: to ? rows(["Missed", `${name}, still fits on ${dayName(to.date)}`]) : "",
    path: `/day/${day}`,
  };
}

export function eventPart(plan: Plan, today: Day): Part | null {
  if (plan.goal.type !== "event" || !plan.goal.date) return null;
  const left = daysApart(today, plan.goal.date),
    name = plan.goal.name || "your event",
    run = isRunGoal(plan.goal);
  const part = (title: string, body: string): Part => ({
    kind: "event",
    key: `${plan.goal.date}:${left}`,
    title,
    body,
    line: rows(["Event", title]),
    path: "/plan",
  });
  if (left === 28)
    return part(
      `4 weeks to ${name}`,
      rows(
        ["Training", "the hard work now counts most"],
        [`Long ${run ? "runs" : "rides"}`, "try the food and kit you'll use on the day"],
      ),
    );
  if (left === 7)
    return part(
      `One week to ${name}`,
      rows(
        ["Training", "shorter sessions now, don't add extra ones"],
        ["Rest", "sleep well"],
        "The training is in your legs",
      ),
    );
  if (left === 1)
    return part(
      `${cap(name)} is tomorrow`,
      rows(
        ["Eat", "plenty of carbs today"],
        ["Get ready", run ? "your kit" : "your bike and kit"],
        ["Sleep", "an early night"],
        "You're ready for this!",
      ),
    );
  return null;
}

export function phasePart(plan: Plan, today: Day): Part | null {
  const start = addDays(today, 1),
    next = plan.weeks.find((w) => w.start === start),
    now = weekOf(plan, today);
  if (!next || !now || next.phase === now.phase) return null;
  const n = plan.weeks.filter((w) => w.start >= start && w.phase === next.phase).length,
    name = PHASES[next.phase].name;
  return {
    kind: "phase",
    key: `${start}:${next.phase}`,
    title: `${name} starts tomorrow`,
    body: rows(phaseAbout(next.phase, plan.goal).replace(/\.$/, ""), ["Lasts", n === 1 ? "a week" : `${n} weeks`]),
    line: rows(["Tomorrow", `${name} phase starts`]),
    path: "/plan",
  };
}

/** One message from all that applies this morning: the first part leads, the others add a line. */
export function joinParts(parts: Part[], tag: string): Message | null {
  const [top, ...rest] = parts;
  return top
    ? {
        title: top.title,
        body: fit(
          top.body,
          rest.map((p) => p.line),
        ),
        path: top.path,
        tag,
      }
    : null;
}

// Whether the morning message is still to do, from the push record alone. One that went without readiness (no data from
// the night yet) is followed by one with it, in its place on the phone.
const morningDone = (rec: PushRecord, today: Day) =>
  rec.day?.date === today && !!rec.day.morning && !(wants(rec, "ready") && rec.sent?.ready !== readyKey(today));
export const morningDue = (rec: PushRecord, today: Day, hour: number, [from, to] = MORNING_HOURS) =>
  hour >= from && hour <= to && !morningDone(rec, today) && MORNING.some((k) => wants(rec, k));

// opts: for the daily run ({ athlete }). The daily run (with the AI coach) happens here only when today's hasn't yet,
// or when last night's data came in after it. Without that data the rider may still be asleep, so nothing is sent and
// nothing is worked out before 10. woke: the data just came in (tellNight), so run now.
export async function tellMorning(
  env: Env,
  owner: any,
  today: Day,
  tz: string,
  { woke = false, ...opts }: any = {},
  hour = localHour(tz),
) {
  let rec = await loadPush(env);
  if (!morningDue(rec, today, hour, woke ? WOKE_HOURS : MORNING_HOURS)) return false;
  let plan = await loadPlan(env);
  if (!plan || isTimeOff(plan, today)) return false;
  const before = todayState(plan, today);
  const slept = () => plan?.readiness?.date === today && !!plan.readiness.slept;
  // Nothing comes in from the night, and the rider said so: no need to wait for it, or to look again.
  const alone = !!plan.readiness?.noBody && noNights({ wears: await loadWears(env) });
  const night = woke || slept() || alone || (await nightIn(env, owner, today, plan));
  if (!night && (hour < MORNING_HOURS[1] || (rec.day?.date === today && rec.day.morning))) return false;
  if (woke || plan.adaptedOn !== today || (night && !alone && !slept())) {
    plan = await runDaily(env, owner, today, { ...opts, force: true });
    if (!plan || plan.readiness?.waitingOn === today) return false;
    // A changed workout goes in the message below when that has readiness in it, else by itself.
    if (!(wants(rec, "ready") && readyPart(plan, today)) && wants(rec, "change"))
      await tellChange(env, plan, before, today, tz, hour);
  }

  rec = await loadPush(env);
  const ready = wants(rec, "ready") ? readyPart(plan, today) : null;
  // Today's workout changed: held back for this message (notify.ts), or just now.
  const state = todayState(plan, today),
    key = `${today}:${state?.id || "rest"}`;
  const held =
    rec.pending?.date === today && rec.pending.workoutId === (state?.id || null) && !state?.done
      ? rec.pending.msg
      : null;
  const change =
    ready && wants(rec, "change") && rec.sent?.change !== key ? held || changeMessage(plan, before, today) : null;
  const ask = alone && !ready && wants(rec, "ready") ? askPart(plan, today) : null;
  const parts: Part[] = change
    ? [
        {
          kind: "change",
          key,
          title: change.title,
          body: rows(change.body, ["Readiness", String(plan.readiness.score)]),
          line: "",
          path: change.path,
        },
      ]
    : [];
  const add = (kind: Kind, p: Part | null) => p && wants(rec, kind) && rec.sent?.[kind] !== p.key && parts.push(p);
  add("warn", warnPart(plan, today, rec.sent?.warn));
  add("event", eventPart(plan, today));
  add("missed", missedPart(plan, today));
  add("phase", phasePart(plan, today));
  if (ready && !change) parts.push(ready);
  if (ask) parts.push(ask);
  const msg = joinParts(parts, "morning");
  if (!msg) return false;
  const [top, ...rest] = parts;
  const also = Object.fromEntries(
    [...rest, ...(ready ? [ready] : [])].filter((p) => p.kind !== top.kind).map((p) => [p.kind, p.key]),
  );
  return deliver(env, top.kind, top.key, msg, {
    also,
    day: today,
    instead: rec.day?.date === today && rec.day.morning,
    morning: true,
    urgent: true,
  });
}

// Intervals.icu got new wellness data (the webhook; also for steps and weight, all day long): when it's last night's
// sleep, the plan is updated with it and the morning message goes. Once a day.
const AGAIN_MS = 2 * 60e3; // sleep and HRV can come as two events
export async function tellNight(env: Env, owner: any, today: Day, tz: string, opts: any = {}, hour = localHour(tz)) {
  if (hour < NIGHT_FROM) return false;
  const plan = await loadPlan(env);
  // A late sync can finish a waiting review even after the morning notification window.
  if (hour > WOKE_HOURS[1] && (!plan || !waitingForSleep(plan, today))) return false;
  if (!plan || plan.sleptRun === today || Date.now() - (Date.parse(plan.nightAt || "") || 0) < AGAIN_MS) return false;
  if (!(await nightIn(env, owner, today, plan))) return false;
  plan.nightAt = new Date().toISOString();
  await savePlan(env, plan, { background: true });
  if (!isTimeOff(plan, today) && morningDue(await loadPush(env), today, hour, WOKE_HOURS))
    await tellMorning(env, owner, today, tz, { ...opts, woke: true }, hour);
  else await runAndTell(env, owner, today, tz, { ...opts, force: true });
  return true;
}

// ---------- today's workout, tomorrow's ----------

const open = (plan: Plan, day: Day) => {
  const s = sessionAt(plan, day);
  return s?.status === "planned" ? workoutById(s.workoutId) || null : null;
};
const SNACK = rows(["Snack", "a banana or so, 30-60 min before"]);
const kindOf = (w: any) => (sportOf(w) === "run" ? "Run" : "Ride");

export function tonightMessage(plan: Plan, today: Day, hour: number): Message | null {
  if (isTimeOff(plan, today)) return null;
  const when = hour >= 16 ? "tonight" : "today",
    w = open(plan, today);
  // Strength the rider follows in the app; their own coach's days have nothing to open here.
  const gym = plan.lifts?.[today] ? null : gymOn(plan, today).find((x) => x.s.kind === "strength" && !x.e.done);
  if (w)
    return {
      title: `${w.name} ${when}`,
      body: fit(rows([kindOf(w), `${mins(w.duration)}, ${w.tss} TSS`]), [
        gym && rows(["Strength", `${gym.s.n}, ${gym.e.min} min`]),
        fuelFor(w)?.before && SNACK,
      ]),
      path: `/day/${today}`,
      tag: "today",
    };
  return gym
    ? {
        title: `Strength ${when}`,
        body: rows(["Session", `${gym.s.n}, ${gym.e.min} min`], "Tap to follow it on your phone"),
        path: `/workouts/session/${gym.s.id}`,
        tag: "today",
      }
    : null;
}

// Long (2.5 h on the bike, 1 h 40 on foot) or hard and big (100 TSS).
const isBig = (s: Session, w: any) =>
  w.duration >= (sportOf(w) === "run" ? 100 : 150) * 60 || (isHard(s) && w.tss >= 100);
export function bigPart(plan: Plan, today: Day): Part | null {
  const day = addDays(today, 1),
    w = open(plan, day);
  if (!w || !isBig(sessionAt(plan, day)!, w)) return null;
  const per = fuelFor(w)?.per?.replace(" g/h", " g");
  const what = named(w);
  return {
    kind: "big",
    key: day,
    title: "Big day tomorrow",
    path: `/day/${day}`,
    body: rows(
      [kindOf(w), what],
      ["Tonight", "eat plenty of carbs"],
      per && ["Pack", `${per} of carbs for every hour`],
    ),
    line: rows(["Tomorrow", `${what}, so eat plenty of carbs tonight`]),
  };
}

const MOB_GAP = 3;
export function mobilityMessage(plan: Plan, today: Day, kit: Kit[] | null = null): Message | null {
  if (isTimeOff(plan, today) || gymOn(plan, today).some((x) => x.s.kind === "mobility" && x.e.done)) return null;
  const s = sessionAt(plan, today),
    done = s?.status === "done",
    hard = done && isHard(s!);
  const rest = (!s || s.status === "skipped") && !isStrengthDay(plan, today) && !plan.runs?.[today];
  if (!hard && !rest) return null;
  // The one the plan has today, else the short one Today offers.
  const planned = gymOn(plan, today).find((x) => x.s.kind === "mobility" && !x.s.physio);
  const m = planned?.s || mobilityTip(plan, today, kit)?.s;
  if (!m) return null;
  const min = planned?.e.min || gymMinutes(m, gymItems(m, kit || []));
  return {
    title: `${min} minutes of mobility tonight?`,
    body: rows(
      ["Session", m.n],
      ["Why", hard ? "your legs worked hard today" : "a good fit for a rest day"],
      "Tap to follow it",
    ),
    path: `/workouts/session/${m.id}`,
    tag: "mob",
  };
}

// ---------- a workout done ----------

const praise = (score: number | null | undefined, name: string) =>
  score == null
    ? `Well done! ${name} is in`
    : score >= 8
      ? `Well done! ${scoreText(score)} for ${name}`
      : score >= 6
        ? `Good work: ${scoreText(score)} for ${name}`
        : `${name} is done: ${scoreText(score)}`;
// What stood out: the last good moment of the ride, else (when it went to plan otherwise) the last one.
const standout = (moments: Moment[] = [], score?: number | null) => {
  const m = [...moments].reverse(),
    x = m.find((v) => v.tone === "good") || ((score ?? 0) >= 6 ? m.find((v) => v.tone === "ok") : null);
  return x ? rows(["Stood out", `${lower(x.title)}. ${x.text}`]) : "";
};
export function doneMessage(
  s: Session,
  today: Day,
  moments: Moment[] = [],
  extra: (string | null | undefined | false)[] = [],
): Message | null {
  const w = workoutById(s.workoutId),
    a = s.actual;
  if (s.status !== "done" || !w || !a) return null;
  const rpe = s.rpe || a.rpe ? "" : "How hard did it feel? Tap to say";
  return {
    title: praise(a.score, w.name),
    body: fit(rows([kindOf(w), [a.time && mins(a.time), a.load && `${a.load} TSS`].filter(Boolean).join(", ")]), [
      ...extra,
      standout(moments, a.score),
      rpe,
    ]),
    path: `/day/${s.date === today ? today : s.date}`,
    tag: "today",
  };
}

const YEAR_H = 100,
  ROW = 10,
  PEAK_DAYS = 28;
// acts: the activities of the last year (type, date, moving_time, icu_ctl). Only what today's activity reached, so
// turning it on later doesn't bring up old ones.
export function milestone(plan: Plan | null, acts: any[], today: Day): Part | null {
  const part = (key: string, title: string, body: string, path = "/progress"): Part => ({
    kind: "mile",
    key,
    title,
    body,
    line: rows(["Milestone", lower(title)]),
    path,
  });
  const list = (acts || [])
    .map((a) => ({
      day: String(a?.start_date_local || "").slice(0, 10),
      h: (Number(a?.moving_time) || 0) / 3600,
      ctl: Number(a?.icu_ctl) || 0,
    }))
    .filter((a) => a.day && a.day <= today);
  const now = list.filter((a) => a.day === today),
    old = list.filter((a) => a.day < today);
  if (!now.length) return null;

  // Every 100 hours of the year, counted as in Your 2026 (year.tsx: everything recorded).
  const year = today.slice(0, 4),
    sum = (l: typeof list) => l.filter((a) => a.day.startsWith(year)).reduce((t, a) => t + a.h, 0);
  const was = sum(old),
    is = was + sum(now),
    hundred = Math.floor(is / YEAR_H) * YEAR_H;
  if (hundred > was)
    return part(
      `h${hundred}:${year}`,
      `${hundred} hours this year`,
      "That's how fitness is built: one session at a time. Well done!",
    );

  // Planned workouts done in a row; rest days the coach gave don't break it.
  if (plan) {
    const back = allSessions(plan)
      .filter((s) => s.date <= today && !(s.date === today && s.status === "planned") && !notDue(s))
      .sort((a, b) => b.date.localeCompare(a.date));
    const end = back.findIndex((s) => s.status !== "done"),
      n = end < 0 ? back.length : end;
    if (n >= ROW && n % ROW === 0 && back[0].date === today)
      return part(
        `row${n}:${today}`,
        `${n} workouts in a row`,
        rows(["Counted", "every planned one since the last miss"], "This is what makes a plan work!"),
      );
  }

  // Fitness past the peak of the last year, the first time after at least four weeks below it.
  const ctl = Math.max(...now.map((a) => a.ctl)),
    since = addDays(today, -PEAK_DAYS),
    top = (l: typeof list) => Math.max(0, ...l.map((a) => a.ctl));
  const first = old.map((a) => a.day).sort()[0],
    peak = top(old.filter((a) => a.day <= since));
  if (peak > 0 && old.length >= 30 && ctl > peak && top(old.filter((a) => a.day > since)) <= peak) {
    const days = daysApart(first, today);
    if (days >= 180)
      return part(
        `fit:${today}`,
        `Your highest fitness in ${days >= 350 ? "a year" : `${Math.floor(days / 30)} months`}`,
        rows(["Fitness", `${Math.round(ctl)}, your old peak was ${Math.round(peak)}`], "The training is working!"),
      );
  }
  return null;
}

// After an activity came in (the webhook): one message about the workout with everything it brought, or
// about the best or the milestone alone when that's all there is (an extra ride, or "done" is off).
export async function tellAfter(
  env: Env,
  owner: any,
  today: Day,
  plan: Plan | null,
  tz: string,
  hour = localHour(tz),
  activityIds?: Set<string>,
) {
  const rec = await loadPush(env);
  if (!rec.subs.length) return false;
  const s = plan && sessionAt(plan, today),
    key = s ? `${today}:${s.actual?.ids?.[0] || s.workoutId}` : "";
  const tell = !!s && s.status === "done" && wants(rec, "done") && rec.sent?.done !== key && hour >= 6 && hour < 23;
  const mile = wants(rec, "mile")
    ? await intervals(
        owner.cred,
        `/athlete/0/activities?oldest=${addDays(today, -365)}&newest=${today}&fields=id,start_date_local,moving_time,icu_ctl`,
      )
        .then((acts: any) => milestone(plan, Array.isArray(acts) ? acts : [], today))
        .catch(() => null)
    : null;
  const newMile = mile && rec.sent?.mile !== mile.key ? mile : null;
  // These sessions have their own activity IDs, even on a day with a scored workout.
  let sentSession = false;
  if (plan && wants(rec, "done") && hour >= 6 && hour < 23) {
    const sessions = sessionsOn(plan, today);
    // Without an event ID, only consider the latest activity to avoid replaying earlier sessions.
    const candidates = activityIds?.size ? sessions.filter((x) => activityIds.has(String(x.id))) : sessions.slice(-1);
    for (const x of candidates) {
      if (!x.id || (x.kind !== "gym" && x.kind !== "other")) continue;
      const name = x.name || (x.kind === "gym" ? "Strength" : x.type || "Session");
      const body = rows(
        ["Session", [x.time && mins(x.time), x.load && `${x.load} TSS`].filter(Boolean).join(", ")],
        ["Average heart rate", x.hr && `${x.hr} bpm`],
      );
      const msg = {
        title: `${name} is done`,
        body: body || "View your session",
        path: `/day/${today}`,
        tag: "session-" + x.id,
      };
      if (await deliver(env, "done", today + ":" + x.id, msg, { day: today, sessionId: String(x.id), ttl: 6 * 3600 }))
        sentSession = true;
    }
  }
  if (tell) {
    const [trace, best] = await Promise.all([
      getRideTrace(env, today) as Promise<any>,
      wants(rec, "best") ? findBest(owner, today, plan).catch(() => null) : null,
    ]);
    const mine = best && rec.sent?.best !== best.id && s.actual?.ids?.includes(best.id) ? best : null;
    const big = wants(rec, "big") ? bigPart(plan!, today) : null,
      newBig = big && rec.sent?.big !== big.key ? big : null;
    const msg = doneMessage(s, today, trace?.d?.moments, [mine?.line, newMile?.line, newBig?.line]);
    const also = {
      ...(mine ? { best: mine.id } : {}),
      ...(newMile ? { mile: newMile.key } : {}),
      ...(newBig && msg?.body.includes(newBig.line) ? { big: newBig.key } : {}),
    };
    // It takes the place of today's reminder on the phone.
    if (msg && (await deliver(env, "done", key, msg, { also, day: today, ttl: 6 * 3600 }))) return true;
  }
  const best = await tellBest(env, owner, today, plan).catch(() => false);
  const more = newMile
    ? await deliver(
        env,
        "mile",
        newMile.key,
        { title: newMile.title, body: newMile.body, path: newMile.path, tag: "mile" },
        { day: today, ttl: 12 * 3600 },
      )
    : false;
  return sentSession || best || more;
}

// ---------- the hourly run ----------

const BIG_AT = 19,
  MOB_AT = 20;
// Which of the later reminders is due this hour, from the push record alone.
export function laterDue(rec: PushRecord, today: Day, hour: number): Kind | null {
  const at = rec.hour ?? REMIND_AT,
    tomorrow = addDays(today, 1);
  if (wants(rec, "tonight") && hour === at && rec.sent?.tonight !== today) return "tonight";
  if (wants(rec, "big") && hour === BIG_AT && rec.sent?.big !== tomorrow) return "big";
  if (wants(rec, "mob") && hour === MOB_AT && !(rec.sent?.mob && daysApart(rec.sent.mob, today) < MOB_GAP))
    return "mob";
  return null;
}
export async function tellLater(env: Env, owner: any, today: Day, athlete: any, hour: number) {
  const rec = await loadPush(env);
  let kind = laterDue(rec, today, hour);
  if (!kind) return false;
  let plan = await loadPlan(env);
  if (!plan) return false;
  // Today's ride may just be in.
  if (kind !== "big") plan = await checkRides(env, owner, today, plan, athlete?.ftp).catch(() => plan);
  const big = wants(rec, "big") && rec.sent?.big !== addDays(today, 1) ? bigPart(plan!, today) : null;
  if (kind === "tonight") {
    const msg = tonightMessage(plan!, today, hour);
    if (msg) {
      const body = fit(msg.body, [hour >= 15 && big?.line]);
      return deliver(
        env,
        "tonight",
        today,
        { ...msg, body },
        { day: today, ttl: 4 * 3600, urgent: true, also: big && body.includes(big.line) ? { big: big.key } : {} },
      );
    }
    // Nothing open today: another one may be due at the same hour.
    kind = laterDue({ ...rec, on: rec.on?.filter((k) => k !== "tonight") }, today, hour);
  }
  if (kind === "mob") {
    const msg = mobilityMessage(plan!, today, await loadKit(env).catch(() => null));
    return msg ? deliver(env, "mob", today, msg, { day: today, ttl: 3 * 3600 }) : false;
  }
  return big
    ? deliver(
        env,
        "big",
        big.key,
        { title: big.title, body: big.body, path: big.path, tag: "big" },
        { day: today, ttl: 4 * 3600 },
      )
    : false;
}
