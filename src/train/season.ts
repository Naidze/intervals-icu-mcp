// Season simulator: "what if I take 10 days off?" worked out on a copy of the plan, and the same change made to the
// real one when the rider applies it. Rules only (no AI), so what the page shows is exactly what Apply does.
// Pure functions (no I/O); the page and its form handlers are in seasonpage.tsx.

import { addDays } from "../util.js";
import { ease, isHard, strengthNear } from "./adapt.js";
import { allSessions, daysOfWeek, isRunGoal, mondayOf, rebuildWeek, weekLoad, weekOf, weekTime } from "./plan.js";
import { workoutById } from "./workouts.js";
import type { Day, Plan, Session, Week } from "../types.js";

export const daysBetween = (a: Day, b: Day) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 864e5);
const isoDow = (day: Day) => ((new Date(day + "T12:00:00Z").getUTCDay() + 6) % 7) + 1;
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));

// ---- fitness to race day ----

/** Fitness (ctl) and fatigue (atl) at the start of a day; form is the difference. */
export interface FitPoint {
  d: Day;
  ctl: number;
  atl: number;
}

// Fitness and fatigue each morning from today to the goal date if the plan is ridden as it stands (planned load from
// today on, 42- and 7-day averages as on Intervals.icu). Null until today's fitness has been read. Only the plan's
// own sessions count: strength, commutes and other extras aren't known ahead.
export function projectFitness(plan: Plan, today: Day): FitPoint[] | null {
  const end = plan.goal?.date;
  let ctl = Number(plan.readiness?.ctl), atl = Number(plan.readiness?.atl);
  if (!end || today > end || !plan.readiness?.date || !Number.isFinite(ctl) || !Number.isFinite(atl)) return null;
  const load: Record<Day, number> = {};
  for (const s of allSessions(plan)) {
    if (s.date < today || s.date >= end) continue;
    const t = s.status === "done" ? Number(s.actual?.load) || 0 : s.status === "planned" ? Number(workoutById(s.workoutId)?.tss) || 0 : 0;
    load[s.date] = (load[s.date] || 0) + t;
  }
  const out: FitPoint[] = [{ d: today, ctl, atl }];
  for (let d = today; d < end; d = addDays(d, 1)) {
    ctl += ((load[d] || 0) - ctl) / 42;
    atl += ((load[d] || 0) - atl) / 7;
    out.push({ d: addDays(d, 1), ctl, atl });
  }
  return out;
}

// ---- the change to try ----

export type WhatIf =
  | { kind: "off"; from: Day; to: Day; skip?: boolean } // no riding on these days
  | { kind: "add"; dow: number; mins: number } // one more riding day every week
  | { kind: "hours"; hours: number; weeks: number }; // hours a week; weeks 0 = to the end of the plan

export const OFF_DAYS = [3, 5, 7, 10, 14, 21];
export const ADD_MINS = [45, 60, 75, 90, 120];
export const HOURS = [2, 3, 4, 5, 6, 7, 8, 10, 12, 15];
export const HOUR_WEEKS = [2, 3, 4, 6, 0];

export const offDays = (wi: { from: Day; to: Day }) => daysBetween(wi.from, wi.to) + 1;
const usualMinutes = (days: Record<string, number>) => Object.values(days || {}).reduce((a, m) => a + (m >= 30 ? Number(m) : 0), 0);
export const usualHours = (plan: Plan) => usualMinutes(plan.days) / 60;
/** Weekdays without a ride in the usual week. */
export const freeDows = (plan: Plan) => [1, 2, 3, 4, 5, 6, 7].filter((d) => !(plan.days[d] >= 30));
// Changes to the usual week start on a Monday: the week under way stays as it is.
const nextWeekStart = (today: Day) => (isoDow(today) === 1 ? today : addDays(mondayOf(today), 7));

// "Skip this week": from today (tomorrow once today's ride is done) to Sunday; next week when nothing is left in this one.
export function skipRange(plan: Plan, today: Day): { from: Day; to: Day; next: boolean } {
  const wk = weekOf(plan, today);
  const left = wk?.sessions.some((s) => s.date >= today && s.status === "planned");
  if (!left) {
    const from = addDays(mondayOf(today), 7);
    return { from, to: addDays(from, 6), next: true };
  }
  const done = wk!.sessions.some((s) => s.date === today && s.status === "done");
  return { from: done ? addDays(today, 1) : today, to: addDays(mondayOf(today), 6), next: false };
}

// The change from the page's fields (query string or form), with anything missing or out of range put right. Time off
// ends before the event itself.
export function parseWhatIf(q: { get(k: string): any }, plan: Plan, today: Day): WhatIf {
  const kind = String(q.get("do") || "off");
  const last = addDays(plan.goal.date!, plan.goal.type === "event" ? -1 : 0);
  const pick = (v: any, list: number[], d: number) => (v != null && v !== "" && list.includes(Number(v)) ? Number(v) : d);
  const cap = (d: Day) => (d > last ? last : d);
  if (kind === "skip") {
    const r = skipRange(plan, today);
    return { kind: "off", from: cap(r.from), to: cap(r.to), skip: true };
  }
  if (kind === "add") {
    const free = freeDows(plan);
    const strength = plan.strength || [];
    const best = free.find((d) => !strength.includes(d)) ?? free[0] ?? 0;
    return { kind: "add", dow: pick(q.get("dow"), free, best), mins: pick(q.get("mins"), ADD_MINS, 60) };
  }
  if (kind === "hours") {
    const now = usualHours(plan);
    const less = HOURS.filter((h) => h <= now * 0.7).pop() ?? HOURS[0];
    return { kind: "hours", hours: pick(q.get("hours"), HOURS, less), weeks: pick(q.get("weeks"), HOUR_WEEKS, 4) };
  }
  const asked = String(q.get("from") || "");
  let from = /^\d{4}-\d{2}-\d{2}$/.test(asked) && !Number.isNaN(Date.parse(asked)) ? asked : addDays(mondayOf(today), 7);
  if (from < today) from = today;
  from = cap(from);
  return { kind: "off", from, to: cap(addDays(from, pick(q.get("days"), OFF_DAYS, 10) - 1)) };
}

// The usual week's time per day stretched or shrunk to `hours` a week, in quarter hours. With little time it's fewer
// rides rather than very short ones: the days with the least time go first (at least 2 stay).
export function scaleDays(days: Record<string, number>, hours: number): Record<string, number> {
  const target = Math.round((hours * 60) / 15) * 15;
  let list = Object.entries(days).filter(([, m]) => m >= 30).map(([d, m]) => ({ d, m: Number(m) })).sort((a, b) => b.m - a.m || Number(b.d) - Number(a.d));
  while (list.length > 2 && target / list.length < 45) list = list.slice(0, -1);
  const total = list.reduce((a, x) => a + x.m, 0) || 1;
  const out = list.map((x) => ({ d: x.d, m: Math.max(30, Math.min(300, Math.round((x.m * target) / total / 15) * 15)) }));
  // Rounding leftovers go on (or come off) the longest days.
  for (let left = target - out.reduce((a, x) => a + x.m, 0), i = 0; left && i < 60; i++) {
    const x = out[i % out.length], step = left > 0 ? 15 : -15;
    if (x.m + step >= 30 && x.m + step <= 300) (x.m += step), (left -= step);
  }
  return Object.fromEntries(out.map((x) => [x.d, x.m]));
}

// ---- time off on the plan ----

// plan.timeOff: [{ from, to }], the days the rider is away. The weeks themselves carry it in week.days (no time on
// those days), so the daily adjustments and the coach leave them alone; the list is for showing it, for rebuilding
// the plan around it (keepTimeOff) and for cancelling it.
const inOff = (plan: Plan, d: Day) => (plan.timeOff || []).some((o) => d >= o.from && d <= o.to);
export const isTimeOff = (plan: Plan, d: Day) => inOff(plan, d) && !allSessions(plan).some((s) => s.date === d && s.status !== "skipped");
const overlaps = (w: Week, o: { from: Day; to: Day }) => w.start <= o.to && addDays(w.start, 6) >= o.from;
const minusOff = (plan: Plan, w: Week, days: Record<string, number>) => Object.fromEntries(Object.entries(days).filter(([d]) => !inOff(plan, addDays(w.start, Number(d) - 1))));

// Rebuild one week from `from` on with this riding time. One-off strength days stay without a ride.
function refit(plan: Plan, w: Week, days: Record<string, number>, from: Day) {
  rebuildWeek(plan, w, days, from);
  if (plan.strengthDates) w.sessions = w.sessions.filter((s) => s.date < from || s.status !== "planned" || !plan.strengthDates[s.date]);
}

// After a week was rebuilt, no hard ride may sit next to one in the week before or after it. With fewer days to
// choose from, a key ride can also land on a strength day or the day after: it's made easy, unless the plan already
// had to put key rides there (`tight`).
const nearStrength = (plan: Plan, s: Session) => isHard(s) && strengthNear(plan, s.date);
const isTight = (plan: Plan, today: Day) => allSessions(plan).some((s) => s.date >= today && s.status === "planned" && nearStrength(plan, s));
function fixSeams(plan: Plan, touched: Week[], from: Day, tight: boolean) {
  const hardOn = (d: Day) => allSessions(plan).some((s) => s.date === d && (s.status === "planned" || s.status === "done") && isHard(s));
  for (const w of touched)
    for (const s of w.sessions) {
      if (s.date < from || s.status !== "planned" || !isHard(s)) continue;
      if (!hardOn(addDays(s.date, -1)) && !hardOn(addDays(s.date, 1)) && (tight || !nearStrength(plan, s))) continue;
      if (ease(s, "seam")) {
        s.role = "easy";
        delete s.original;
        delete s.adapted;
      }
    }
}

// A week or more off: no hard rides on the first 3 days back.
export const EASY_BACK_AFTER = 7, EASY_BACK_DAYS = 3;
function easeBack(plan: Plan, o: { from: Day; to: Day }) {
  if (offDays(o) < EASY_BACK_AFTER) return;
  for (const s of allSessions(plan)) {
    if (s.date <= o.to || s.date > addDays(o.to, EASY_BACK_DAYS) || s.status !== "planned" || !isHard(s)) continue;
    if (ease(s, "timeoff")) s.role = "easy";
  }
}

// Take the rides off those days and fit the rest of those weeks around them.
function takeOff(plan: Plan, o: { from: Day; to: Day }, today: Day) {
  // Today's ride stays as it is (it may be adjusted already) unless today is one of the days off.
  const from = o.from <= today && o.to >= today ? today : addDays(today, 1);
  const tight = isTight(plan, today);
  const touched = plan.weeks.filter((w) => overlaps(w, o));
  for (const w of touched) refit(plan, w, minusOff(plan, w, daysOfWeek(plan, w)), from);
  fixSeams(plan, touched, from, tight);
  easeBack(plan, o);
}

// The plan was rebuilt for a new usual week: time off still to come comes off it again.
export function keepTimeOff(plan: Plan, today: Day) {
  for (const o of (plan.timeOff || []).filter((x) => x.to >= today)) takeOff(plan, o, today);
}

// Not going away after all: those weeks go back to the usual riding time, from today on.
export function cancelTimeOff(plan: Plan, from: Day, today: Day) {
  const o = (plan.timeOff || []).find((x) => x.from === from && x.to >= today);
  if (!o) return null;
  const before = clone(allSessions(plan).filter((s) => s.date >= today));
  plan.timeOff = plan.timeOff!.filter((x) => x !== o);
  // Days already missed stay missed: only what's left of it opens up.
  if (o.from < today) plan.timeOff.push({ from: o.from, to: addDays(today, -1) });
  const start = o.from <= today ? today : addDays(today, 1);
  const tight = isTight(plan, today);
  const touched = plan.weeks.filter((w) => overlaps(w, o) && addDays(w.start, 6) >= today);
  for (const w of touched) refit(plan, w, minusOff(plan, w, plan.days), start);
  // Rides eased for the first days back are themselves again.
  for (const s of allSessions(plan)) {
    if (s.adapted !== "timeoff" || s.status !== "planned" || !s.original || s.date <= o.to || s.date > addDays(o.to, EASY_BACK_DAYS)) continue;
    s.workoutId = s.original;
    s.role = "quality";
    delete s.original;
    delete s.adapted;
    delete s.synced;
  }
  fixSeams(plan, touched, start, tight);
  if (!plan.timeOff.length) delete plan.timeOff;
  carryEvents(before, plan);
  delete plan.simUndo;
  return o;
}

/** Make the change on the plan (mutates it). */
export function applyWhatIf(plan: Plan, wi: WhatIf, today: Day) {
  if (wi.kind === "off") {
    const o = { from: wi.from, to: wi.to };
    plan.timeOff = [...(plan.timeOff || []).filter((x) => x.to >= addDays(today, -60) && !(x.from >= o.from && x.to <= o.to)), o].sort((a, b) => a.from.localeCompare(b.from));
    takeOff(plan, o, today);
    return plan;
  }
  if (wi.kind === "add" && !wi.dow) return plan; // no free day
  const usual = plan.days;
  const next = wi.kind === "add" ? { ...usual, [wi.dow]: wi.mins } : scaleDays(usual, wi.hours);
  const start = nextWeekStart(today);
  let weeks = plan.weeks.filter((w) => w.start >= start);
  if (wi.kind === "hours" && wi.weeks) weeks = weeks.slice(0, wi.weeks);
  else {
    // The new usual week. The week under way keeps the old one.
    const cur = weekOf(plan, today);
    if (cur && cur.start < start && !cur.days) cur.days = { ...usual };
    plan.days = next;
  }
  const tight = isTight(plan, today);
  const touched: Week[] = [];
  for (const w of weeks) {
    const away = (plan.timeOff || []).some((o) => overlaps(w, o));
    if (w.days && !away) continue; // a week with time set just for it keeps that
    refit(plan, w, minusOff(plan, w, next), start);
    touched.push(w);
  }
  fixSeams(plan, touched, start, tight);
  for (const o of (plan.timeOff || []).filter((x) => x.to >= today)) easeBack(plan, o);
  return plan;
}

// ---- what it does to race day ----

export interface WeekChange {
  w: Week;
  before: { rides: number; time: number; tss: number };
  after: { rides: number; time: number; tss: number };
}
export interface Simulation {
  wi: WhatIf;
  plan: Plan; // the changed copy
  base: FitPoint[];
  next: FitPoint[];
  keys: [number, number]; // key sessions still to come, before and after
  weeks: WeekChange[]; // the weeks that change
}

const upcoming = (plan: Plan, today: Day) => allSessions(plan).filter((s) => s.date >= today && s.status === "planned" && s.date !== (plan.goal.type === "event" ? plan.goal.date : ""));
const sum = (w: Week) => ({ rides: w.sessions.filter((s) => s.status !== "skipped").length, time: weekTime(w), tss: weekLoad(w) });
const sig = (w: Week) => w.sessions.map((s: Session) => `${s.date}:${s.workoutId}:${s.status}`).join("|");

export function simulate(plan: Plan, wi: WhatIf, today: Day): Simulation | null {
  const base = projectFitness(plan, today);
  if (!base) return null;
  const changed = applyWhatIf(clone(plan), wi, today);
  const keys = (p: Plan) => upcoming(p, today).filter(isHard).length;
  return {
    wi,
    plan: changed,
    base,
    next: projectFitness(changed, today)!,
    keys: [keys(plan), keys(changed)],
    weeks: plan.weeks.map((w, i) => ({ w, a: changed.weeks[i] })).filter(({ w, a }) => sig(w) !== sig(a)).map(({ w, a }) => ({ w, before: sum(w), after: sum(a) })),
  };
}

const n1 = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;
const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n)}`;
export { signed };

/** The change in a few words, for the change log and the undo row. */
export function whatIfName(wi: WhatIf, plan: Plan, day: (d: Day) => string) {
  if (wi.kind === "off") return `${n1(offDays(wi), "day")} off from ${day(wi.from)}`;
  if (wi.kind === "add") return `One more ${isRunGoal(plan.goal) ? "run" : "ride"} a week`;
  return `${wi.hours} hours a week${wi.weeks ? ` for ${n1(wi.weeks, "week")}` : " from now on"}`;
}

// What the change means, in plain words. Works from the rounded numbers the page shows, so the two always agree.
export function verdict(sim: Simulation, today: Day): string {
  const { wi, plan, base, next } = sim;
  const run = isRunGoal(plan.goal), event = plan.goal.type === "event";
  const ride = run ? "run" : "ride", end = event ? "race day" : "the end of your plan";
  const last = (p: FitPoint[]) => p[p.length - 1];
  const fit = (p: FitPoint) => Math.round(p.ctl), form = (p: FitPoint) => Math.round(p.ctl - p.atl);
  const lost = fit(last(base)) - fit(last(next));
  const points = (n: number) => `${n} fitness ${n === 1 ? "point" : "points"}`;
  const dKeys = sim.keys[1] - sim.keys[0];
  const key = `key ${ride}`;
  const keyLine = dKeys < 0 ? (wi.kind === "off" ? `You miss ${n1(-dKeys, key)}.` : `The plan has ${n1(-dKeys, `fewer ${key}`)}.`) : dKeys > 0 ? `You get ${n1(dKeys, `more ${key}`)}.` : "";
  if (!sim.weeks.length) {
    if (wi.kind === "off") return `There are no ${ride}s on those days, so nothing changes.`;
    if (wi.kind === "add") return `Your week is already full. One day a week stays free of ${run ? "running" : "riding"} and strength, so there's no room for another ${ride}.`;
    return "That's about what you do now, so the plan stays the same.";
  }
  if (wi.kind === "off") {
    const n = offDays(wi), left = daysBetween(wi.to, plan.goal.date!) - 1, weeksLeft = Math.floor(left / 7);
    const drop = next.find((p) => p.d === addDays(wi.to, 1)) || last(next), before = next.find((p) => p.d === wi.from) || next[0];
    const away = fit(before) - fit(drop);
    const out: string[] = [];
    const rebuild = weeksLeft >= 1 ? `, with ${n1(weeksLeft, "week")} left to build it back` : "";
    if (lost <= 0) out.push(`Take it. ${n1(n, "day")} off costs you no fitness by ${end}${rebuild}.`);
    else if (lost <= 2) out.push(`Take it. You lose only ${points(lost)} by ${end}${rebuild}.`);
    else if (lost <= 5) out.push(`You can take it, but you'll notice it: ${points(lost)} less by ${end}${rebuild}.`);
    else out.push(`This one is costly: ${points(lost)} less by ${end}${rebuild}. A shorter or earlier break keeps more.`);
    if (away >= 1 && weeksLeft >= 1) out.push(`Fitness dips from ${fit(before)} to ${fit(drop)} while you're away.`);
    if (event && left < 14) out.push(n > 4 ? "This close to the race, a long break also takes the edge off your legs, so keep it short." : "This close to the race it works like extra taper.");
    if (keyLine) out.push(keyLine);
    if (n >= EASY_BACK_AFTER && left > EASY_BACK_DAYS) out.push(`Your first ${EASY_BACK_DAYS} days back are easy.`);
    return out.join(" ");
  }
  const rides = (k: "before" | "after") => sim.weeks.reduce((a, w) => a + w[k].rides, 0);
  if (wi.kind === "add" && rides("after") <= rides("before"))
    return `Your week is already full. One day a week stays free of ${run ? "running" : "riding"} and strength, so this ${ride} would only push out another one.`;
  const tss = (k: "before" | "after") => sim.weeks.reduce((a, w) => a + w[k].tss, 0);
  const more = tss("before") ? Math.round((tss("after") / tss("before") - 1) * 100) : 0;
  const out: string[] = [];
  if (lost < 0) out.push(`You reach ${end} with ${points(-lost)} more.`);
  else if (lost === 0) out.push(`Fitness on ${end} stays about the same.`);
  else if (lost <= 3) out.push(`That keeps most of your fitness: ${points(lost)} less by ${end}.`);
  else out.push(`You lose ${points(lost)} by ${end}.`);
  if (wi.kind === "hours" && lost > 0 && wi.weeks) out.push("The rest of the plan stays as it is and builds you back up.");
  if (keyLine) out.push(keyLine);
  if (more >= 15) out.push(`It's ${more}% more training in those weeks, so watch your sleep and ease off if you feel worn down.`);
  const f = form(last(next));
  if (event && f < 5 && form(last(base)) >= 5) out.push(`You'd arrive less fresh, with form at ${signed(f)}.`);
  return out.join(" ");
}

/** Whether Apply would do what the rider asked (a full week has no room for another ride). */
export function worthApplying(sim: Simulation) {
  if (!sim.weeks.length) return false;
  return sim.wi.kind !== "add" || sim.weeks.reduce((a, w) => a + w.after.rides - w.before.rides, 0) > 0;
}

// ---- apply and undo ----

export const UNDO_DAYS = 7;

// Calendar workouts of planned days that lost their session leave the calendar on the next sync; a day that still has
// one keeps its event, which the sync then updates.
function carryEvents(before: Session[], plan: Plan) {
  const now = new Map(allSessions(plan).filter((s) => s.status === "planned").map((s) => [s.date, s]));
  for (const s of before) {
    if (s.eventId == null || s.status !== "planned") continue;
    const same = now.get(s.date);
    if (!same) (plan.pendingDeletes ||= []).push(s.eventId);
    else if (same.eventId == null) same.eventId = s.eventId;
  }
}

/** Apply the change to the real plan, keeping what it replaced for Undo (plan.simUndo). */
export function commitWhatIf(plan: Plan, wi: WhatIf, today: Day, name: string) {
  const before = clone(allSessions(plan).filter((s) => s.date >= today));
  const undo = {
    at: today,
    name,
    days: { ...plan.days },
    timeOff: clone(plan.timeOff || []),
    weeks: plan.weeks.filter((w) => addDays(w.start, 6) >= today).map((w) => ({ n: w.n, days: w.days ? { ...w.days } : null, sessions: clone(w.sessions.filter((s) => s.date >= today && s.status === "planned")) })),
    custom: clone(plan.custom || {}),
  };
  applyWhatIf(plan, wi, today);
  carryEvents(before, plan);
  plan.simUndo = undo;
}

export const canUndo = (plan: Plan, today: Day) => !!plan.simUndo && daysBetween(plan.simUndo.at, today) <= UNDO_DAYS;

/** Put the coming days back as they were before the last applied change. Days gone by, and anything done, stay. */
export function undoWhatIf(plan: Plan, today: Day): string | null {
  const u = plan.simUndo;
  if (!u || !canUndo(plan, today)) return null;
  const before = clone(allSessions(plan).filter((s) => s.date >= today));
  plan.days = u.days;
  if (u.timeOff.length) plan.timeOff = u.timeOff;
  else delete plan.timeOff;
  if (Object.keys(u.custom).length) plan.custom = { ...u.custom, ...(plan.custom || {}) };
  for (const old of u.weeks) {
    const w = plan.weeks.find((x) => x.n === old.n);
    if (!w) continue;
    if (old.days) w.days = old.days;
    else delete w.days;
    const keep = w.sessions.filter((s) => s.date < today || s.status !== "planned");
    const taken = new Set(keep.map((s) => s.date));
    // Sent again by the next sync: the calendar has the other version by now.
    const back = old.sessions.filter((s: Session) => s.date >= today && !taken.has(s.date)).map(({ eventId, synced, ...s }: Session) => s as Session);
    w.sessions = [...keep, ...back].sort((a, b) => a.date.localeCompare(b.date));
  }
  carryEvents(before, plan);
  delete plan.simUndo;
  return u.name;
}
