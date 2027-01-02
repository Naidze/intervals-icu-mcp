// Daily suggestions: for riders who don't want a plan. Each day the app suggests one workout from the library,
// worked out from rules (no AI, so it costs nothing): readiness from Intervals.icu wellness and the check-in,
// what the last two weeks held (hard days, load, rides vs runs), and the rider's preferences (sport, share of
// runs, time per weekday, level). The rider can send it to their Intervals.icu calendar or ask for another one.
//
// KV watts:suggest { prefs, picks: { [date]: { id, seed, cat, sport, kind, why, sent } }, tipOff }, per rider like every
// watts: key. Daily mode = no plan and prefs saved; a plan, once made, wins.
// historyScan reads the last 90 days of activities to fill in the setup form (first-time setup).

import { fillApple, loadApple } from "../readiness/apple.js";
import { addDays } from "../../util.js";
import { isHardCat } from "../plan/methods.js";
import type { Place } from "../place.js";
import { goesByHr, libraryFor, workoutById } from "../workouts/workouts.js";
import { isRunActivity, isRideActivity } from "../workouts/sport.js";
import { intervals } from "../../intervals/api.js";
import { readiness } from "../plan/adapt.js";
import { HRV_DAYS, olderHrv } from "../readiness/hrv.js";
import { icuSnapshot, putIcuSnap } from "../readiness/icuready.js";
import { loadSleepTarget, sleepTrainingMinutes } from "../readiness/sleep-debt.js";
import { getCheckin } from "../readiness/checkin.js";
import { withTimeout } from "../timeout.js";
import type { Env } from "../../types.js";
import { weekday } from "../days.js";

export const SUGGEST_KEY = "watts:suggest";
export const MINUTE_CHOICES = [0, 30, 45, 60, 75, 90, 120, 150, 180];

export interface Prefs {
  sport: "ride" | "run" | "both";
  runShare: number; // 0-100, % of suggestions that are runs when sport is "both"
  minutes: Record<string, number>; // ISO weekday "1".."7" -> minutes (0 = rest day)
  level: "beginner" | "intermediate" | "advanced";
  /** Rides by heart rate: only suggest those that work without power. Kept in step with the ride targets setting. */
  hr?: boolean;
  /** Strength sessions a week (0: none, or the rider's own coach plans them) and mobility minutes a session. */
  gym?: { strength: 0 | 1 | 2; mob: 0 | 10 | 30 | 60 };
}
export interface Pick {
  id: string | null; // workout id, null on a rest day
  seed: number;
  kind: "hard" | "easy" | "long" | "recovery" | "rest";
  sport: "ride" | "run";
  cat: string | null;
  why: string;
  sent?: boolean;
  at?: string;
  /** What the rider set this ride to (place.ts), and the ride it stands in for by heart rate. */
  place?: Place;
  inside?: string;
  /** Strength instead (gym.ts session id): the workout stays underneath, for when they change their mind. */
  gym?: string;
  /** The suggestion in the other sport this one took the place of, so switching back brings the same one. */
  back?: Pick;
}
export interface SuggestState {
  prefs: Prefs | null;
  picks: Record<string, Pick>;
  /** The day the rider hid the "If you like" session. */
  tipOff?: string;
}

export async function loadSuggest(env: Env): Promise<SuggestState> {
  const s: any = await env.USERS.get(SUGGEST_KEY, "json").catch(() => null);
  return { prefs: s?.prefs || null, picks: s?.picks || {}, ...(s?.tipOff ? { tipOff: s.tipOff } : {}) };
}
// Keeps the last 28 days of picks (enough for "which hard session was last").
export const saveSuggest = (env: Env, s: SuggestState, today: string) => {
  const from = addDays(today, -28);
  const picks = Object.fromEntries(Object.entries(s.picks).filter(([d]) => d >= from));
  return env.USERS.put(
    SUGGEST_KEY,
    JSON.stringify({ prefs: s.prefs, picks, ...(s.tipOff === today ? { tipOff: today } : {}) }),
  );
};

const clampShare = (n: any) => Math.max(0, Math.min(100, Math.round(Number(n) / 10) * 10 || 0));
export function prefsFromForm(form: any): Prefs | { error: string } {
  const sport = ["ride", "run", "both"].includes(String(form.get("sport")))
    ? (String(form.get("sport")) as Prefs["sport"])
    : null;
  if (!sport) return { error: "Pick cycling, running or both." };
  const minutes: Record<string, number> = {};
  for (let d = 1; d <= 7; d++) {
    const m = Number(form.get("day" + d) || 0);
    minutes[d] = MINUTE_CHOICES.includes(m) ? m : 0;
  }
  if (!Object.values(minutes).some((m) => m > 0)) return { error: "Pick at least one day with time to train." };
  const level = ["beginner", "intermediate", "advanced"].includes(String(form.get("level")))
    ? (String(form.get("level")) as Prefs["level"])
    : "intermediate";
  const runShare = sport === "both" ? clampShare(form.get("share") ?? 50) : sport === "run" ? 100 : 0;
  const strength = Number(form.get("strength")),
    mob = Number(form.get("mob"));
  const gym = {
    strength: strength === 1 || strength === 2 ? strength : 0,
    mob: mob === 10 || mob === 30 || mob === 60 ? mob : 0,
  } as const;
  return { sport, runShare, minutes, level, ...(gym.strength || gym.mob ? { gym } : {}) };
}

// ---------- what the last weeks held ----------
const typeOf = (a: any): "ride" | "run" | null => (isRunActivity(a) ? "run" : isRideActivity(a) ? "ride" : null);
const dayOf = (a: any) => String(a.start_date_local || "").slice(0, 10);
// A hard session: intensity (IF) 85%+ for 20 min or more, or a load over 100 in one go.
export const isHardActivity = (a: any) => {
  const ifp = Number(a.icu_intensity) || 0; // Intervals.icu gives it in % (e.g. 87.5)
  const mins = (Number(a.moving_time) || 0) / 60;
  const load = Number(a.icu_training_load) || 0;
  // Without an intensity: load per hour of 75+ is about the same (IF 0.87).
  const perHour = !ifp && mins >= 20 ? load / (mins / 60) : 0;
  return (ifp >= 85 && mins >= 20) || perHour >= 75 || load >= 100;
};

export interface Recent {
  hardDays: string[]; // dates with a hard session
  rides: number;
  runs: number;
  lastSport: "ride" | "run" | null;
  doneToday: any[]; // today's ride/run activities
  liftDays?: string[]; // dates with a strength session, today too
  otherToday?: boolean; // something else today that can be mobility (yoga, or the plain "Workout" Garmin sends)
}
export function recentFrom(acts: any[], today: string): Recent {
  const list = (acts || []).filter((a) => typeOf(a) && dayOf(a) >= addDays(today, -14) && dayOf(a) <= today);
  const before = list.filter((a) => dayOf(a) < today).sort((a, b) => (dayOf(a) < dayOf(b) ? -1 : 1));
  return {
    hardDays: [...new Set(before.filter(isHardActivity).map(dayOf))],
    rides: before.filter((a) => typeOf(a) === "ride").length,
    runs: before.filter((a) => typeOf(a) === "run").length,
    lastSport: before.length ? typeOf(before.at(-1)) : null,
    doneToday: list.filter((a) => dayOf(a) === today),
    liftDays: [
      ...new Set(
        (acts || [])
          .filter((a) => /WeightTraining/.test(a?.type || "") && dayOf(a) >= addDays(today, -14) && dayOf(a) <= today)
          .map(dayOf),
      ),
    ].sort(),
    otherToday: (acts || []).some((a) => /^(Workout|Yoga|Pilates)$/.test(a?.type || "") && dayOf(a) === today),
  };
}

// ---------- the day's suggestion ----------
const HARD_CATS = {
  ride: ["sweetspot", "threshold", "vo2max", "tempo"],
  run: ["threshold", "vo2max", "hills", "steady"],
};
const LEVEL_CAP = { beginner: 5, intermediate: 8, advanced: 10 };
const LEVEL_AIM = { beginner: 3, intermediate: 5, advanced: 7 };
const HARD_PER_WEEK = { beginner: 1, intermediate: 2, advanced: 3 };
const WD_NAME = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const hash = (s: string) => {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
};

// Rides or a run today: the sport that brings the last two weeks closest to the share the rider asked for.
export function pickSport(prefs: Prefs, recent: Recent, today: string): { sport: "ride" | "run"; why: string } {
  if (prefs.sport !== "both") return { sport: prefs.sport, why: "" };
  const runs = recent.runs,
    rides = recent.rides,
    total = runs + rides;
  const want = prefs.runShare / 100;
  if (want <= 0) return { sport: "ride", why: "" };
  if (want >= 1) return { sport: "run", why: "" };
  const share = total ? runs / total : null;
  const ifRun = (runs + 1) / (total + 1),
    ifRide = runs / (total + 1);
  let sport: "ride" | "run" =
    Math.abs(ifRun - want) < Math.abs(ifRide - want)
      ? "run"
      : Math.abs(ifRun - want) > Math.abs(ifRide - want)
        ? "ride"
        : recent.lastSport === "run"
          ? "ride"
          : "run";
  // No history at all: take turns by day, run on the days the share says.
  if (!total) sport = (hash(today) % 100) / 100 < want ? "run" : "ride";
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  const why =
    share == null
      ? ""
      : `Runs were ${pct(share)} of your last two weeks and you asked for ${pct(want)}, so a ${sport} today.`;
  return { sport, why };
}

// The kind of session today, and why. ready: { score, band, form } from adapt.readiness.
export function pickKind(
  prefs: Prefs,
  recent: Recent,
  ready: any,
  checkin: any,
  today: string,
): { kind: Pick["kind"]; why: string } {
  const dow = weekday(today);
  const minutes = prefs.minutes[dow] || 0;
  const y = addDays(today, -1),
    y2 = addDays(today, -2);
  const hard7 = recent.hardDays.filter((d) => d >= addDays(today, -7)).length;
  const form = ready?.form;
  if (checkin?.sick)
    return { kind: "rest", why: "You said you're sick or injured, so today is a day off. Get well first." };
  if (!minutes) return { kind: "rest", why: `${WD_NAME[dow - 1]} is a rest day in your week.` };
  if (ready?.band === "rest")
    return { kind: "rest", why: `Readiness is ${ready.score}, so today is better spent resting.` };
  if (Number(checkin?.feel) && Number(checkin.feel) <= 2)
    return { kind: "recovery", why: "You're not feeling great, so just an easy spin to loosen up." };
  if (form != null && form < -25)
    return {
      kind: "recovery",
      why: `Your form is ${Math.round(form)}, which is a lot of fatigue: an easy recovery session today.`,
    };
  if (prefs.gym?.strength && recent.liftDays?.includes(y))
    return { kind: "easy", why: "You did strength yesterday, so today stays easy for your legs." };
  if (recent.hardDays.includes(y))
    return { kind: "easy", why: "You went hard yesterday, so today stays easy to let it sink in." };
  const longDay = Number(
    Object.entries(prefs.minutes).sort((a, b) => b[1] - a[1] || Number(b[0]) - Number(a[0]))[0][0],
  );
  if (dow === longDay && minutes >= 90)
    return { kind: "long", why: `${WD_NAME[dow - 1]} is your longest day: a long steady session to build endurance.` };
  if (ready?.band === "ease")
    return { kind: "easy", why: `Readiness is ${ready.score}, a bit low for a hard day: easy today.` };
  if (minutes < 45) return { kind: "easy", why: "A short slot today: easy and steady." };
  if (recent.hardDays.includes(y2) && hard7 >= 1)
    return { kind: "easy", why: "You had a hard day two days ago: one more easy day before the next one." };
  if (hard7 >= HARD_PER_WEEK[prefs.level])
    return {
      kind: "easy",
      why: `That's ${hard7} hard ${hard7 === 1 ? "session" : "sessions"} this week already: keep the rest easy.`,
    };
  const rested = recent.hardDays.length
    ? `Your last hard day was ${Math.round((Date.parse(today) - Date.parse(recent.hardDays.at(-1)!)) / 864e5)} days ago`
    : "No hard sessions lately";
  return {
    kind: "hard",
    why: `${rested}${ready?.score != null ? ` and readiness is ${ready.score}` : ""}: a good day for some intensity.`,
  };
}

// The workout for the kind: a library workout of that sport that fits the day's time, near the rider's level.
// seed > 0 (Another) picks the next one down the list.
export function pickWorkout(
  prefs: Prefs,
  sport: "ride" | "run",
  kind: Pick["kind"],
  picks: Record<string, Pick>,
  today: string,
  seed = 0,
) {
  if (kind === "rest") return null;
  const dayMin = prefs.minutes[weekday(today)] || 45;
  // A run of the same purpose is shorter than a ride.
  const mins = sport === "run" ? Math.min(kind === "long" ? 120 : 70, Math.round(dayMin * 0.75)) : dayMin;
  let cats: string[];
  if (kind === "recovery") cats = ["recovery"];
  else if (kind === "easy") cats = sport === "run" ? ["easy"] : ["endurance"];
  else if (kind === "long") cats = sport === "run" ? ["long"] : ["endurance"];
  else {
    // The hard category done longest ago (from earlier picks), so the week has some variety.
    const order = HARD_CATS[sport];
    const last = (c: string) =>
      Object.entries(picks)
        .filter(([d, p]) => d < today && p.cat === c)
        .map(([d]) => d)
        .sort()
        .at(-1) || "";
    cats = [...order].sort((a, b) =>
      last(a) < last(b) ? -1 : last(a) > last(b) ? 1 : order.indexOf(a) - order.indexOf(b),
    );
  }
  const lib = libraryFor(sport, !!prefs.hr);
  for (let ci = 0; ci < cats.length; ci++) {
    const pool = lib.filter(
      (w: any) =>
        w.cat === cats[ci] &&
        w.duration <= (mins + 5) * 60 &&
        w.duration >= Math.min(mins, 30) * 0.6 * 60 &&
        (!isHardCat(w.cat) || w.level <= LEVEL_CAP[prefs.level]),
    );
    if (!pool.length) continue;
    const aim = LEVEL_AIM[prefs.level];
    const ranked = pool
      .map((w: any) => ({
        w,
        s:
          Math.abs(w.duration / 60 - mins) / 10 +
          (isHardCat(w.cat) ? Math.abs(w.level - aim) / 2 : 0) +
          (hash(today + w.id) % 100) / 100,
      }))
      .sort((a: any, b: any) => a.s - b.s)
      .map((x: any) => x.w);
    // Another: the next workout, then the next hard category once this one runs out.
    const all =
      kind === "hard"
        ? cats
            .slice(ci)
            .flatMap((c) =>
              c === cats[ci]
                ? ranked
                : lib.filter(
                    (w: any) => w.cat === c && w.duration <= (mins + 5) * 60 && w.level <= LEVEL_CAP[prefs.level],
                  ),
            )
        : ranked;
    return all[seed % all.length] || null;
  }
  return null;
}

// Today's pick: the saved one, or a new one. Returns the pick (saved into state; the caller saves state).
export function suggestToday(
  state: SuggestState,
  recent: Recent,
  ready: any,
  checkin: any,
  today: string,
  { another = false, easy = false } = {},
): Pick | null {
  const prefs = state.prefs;
  if (!prefs) return null;
  const old = state.picks[today];
  if (old && !another && !easy) return old;
  const s = pickSport(prefs, recent, today);
  let k = pickKind(prefs, recent, ready, checkin, today);
  // "Easy instead" on a rest day (or a hard one): an easy session.
  if (easy)
    k = { kind: k.kind === "rest" ? "recovery" : "easy", why: "An easy session, as you asked. Keep it relaxed." };
  const seed = another && old ? old.seed + 1 : 0;
  const kind = another && old ? old.kind : k.kind;
  // Asked for: the sport stays what it is now (they may have switched to a run, sportInstead).
  const sport = old?.id ? old.sport : s.sport;
  const w = pickWorkout(prefs, sport, kind, state.picks, today, seed);
  const why = another && old ? old.why : [k.why, kind !== "rest" ? s.why : ""].filter(Boolean).join(" ");
  const pick: Pick = {
    id: w?.id || null,
    seed,
    kind: w || kind === "rest" ? kind : "rest",
    sport,
    cat: w?.cat || null,
    why,
    at: new Date().toISOString(),
    ...(old?.back ? { back: old.back } : {}),
  };
  state.picks[today] = pick;
  return pick;
}

/** "Run" or "Ride" on Today: the same kind of session in the other sport, or the workout again after "Strength". */
export function sportInstead(state: SuggestState, pick: Pick, sport: "ride" | "run", today: string): Pick {
  const { gym: _, back, ...now } = pick;
  if (now.sport === sport) return (state.picks[today] = { ...now, ...(back ? { back } : {}) });
  if (back?.sport === sport) return (state.picks[today] = { ...back, back: now });
  const w =
    pickWorkout(state.prefs!, sport, now.kind, state.picks, today) ||
    pickWorkout(state.prefs!, sport, "easy", state.picks, today);
  if (!w) return pick;
  return (state.picks[today] = {
    id: w.id,
    seed: 0,
    kind: now.kind,
    sport,
    cat: w.cat,
    why: `A ${sport} instead, as you asked: the same kind of session.`,
    at: new Date().toISOString(),
    back: now,
  });
}
/** "Strength" or "Mobility" on Today: a session that fits, in place of the workout. */
export function gymInstead(
  state: SuggestState,
  pick: Pick,
  kind: "strength" | "mobility",
  recent: Recent,
  ready: any,
  checkin: any,
  today: string,
): Pick {
  const prefs = state.prefs!,
    tired = isTired(ready, checkin);
  // Half an hour, unless they asked for another length in their setup; the gentle one on a tired day.
  const mobility = () =>
    tired && prefs.gym?.mob !== 10 ? "m-evening-30" : mobilityPick(prefs.gym?.mob || 30, pick, recent, today);
  return (state.picks[today] = {
    ...pick,
    gym: kind === "strength" ? strengthPick(prefs, pick, recent, tired, today) : mobility(),
  });
}

/** Today's pick by watts (place "in") or by heart rate ("out"). One that needs power is changed for one of the same kind
 *  by heart rate, and comes back with watts. */
export function pickAt(state: SuggestState, pick: Pick, place: Place, today: string): Pick {
  const out: Pick = { ...pick, place };
  if (pick.sport !== "ride" || !pick.id) return (state.picks[today] = out);
  const w = workoutById(pick.id);
  if (place === "in" && pick.inside) {
    out.id = pick.inside;
    out.cat = workoutById(pick.inside)?.cat || pick.cat;
    delete out.inside;
  } else if (place === "out" && w && !goesByHr(w)) {
    const to = pickWorkout({ ...state.prefs!, hr: true }, "ride", pick.kind, state.picks, today, pick.seed);
    if (to) Object.assign(out, { id: to.id, cat: to.cat, inside: w.id });
  }
  return (state.picks[today] = out);
}

// Strength or mobility beside today's suggestion, when the rider asked for it: strength on easy and rest days with at
// least two days between, mobility on the other easy days. Never on a hard or long day, or when they should rest.
const isTired = (ready: any, checkin: any) =>
  ready?.band === "ease" || ready?.band === "rest" || (Number(checkin?.feel) > 0 && Number(checkin.feel) <= 2);
function strengthPick(prefs: Prefs, pick: Pick, recent: Recent, tired: boolean, today: string): string {
  if (tired) return "s-core-10";
  const lifts = recent.liftDays || [],
    run = pick.sport === "run";
  const week = lifts.filter((d) => Date.parse(today) - Date.parse(d) < 7 * 864e5).length;
  // Turn about: legs one time, hips and calves the next. Starters first for a beginner, or after a long break.
  const turn = Math.floor(Date.parse(today) / 864e5 / 7 + week) % 2;
  if (prefs.level === "beginner" || lifts.length < 2) return turn ? "s-learn-legs" : "s-learn";
  return run ? (turn ? "s-calves" : "s-heavy-run") : turn ? "s-glutes" : "s-heavy-30";
}
export function gymToday(
  prefs: Prefs,
  pick: Pick | null,
  recent: Recent,
  ready: any,
  checkin: any,
  today: string,
): { id: string; why: string } | null {
  const g = prefs.gym;
  if (
    !g ||
    !pick ||
    pick.gym ||
    checkin?.sick ||
    ready?.band === "rest" ||
    pick.kind === "hard" ||
    pick.kind === "long"
  )
    return null;
  const lifts = recent.liftDays || [],
    ago = (d: string) => Math.round((Date.parse(today) - Date.parse(d)) / 864e5);
  if (lifts.includes(today)) return null;
  const last = lifts.at(-1),
    week = lifts.filter((d) => ago(d) < 7).length;
  const tired = isTired(ready, checkin);
  if (g.strength && week < g.strength && (!last || ago(last) >= (g.strength === 1 ? 5 : 3))) {
    const why = last ? `Your last strength session was ${ago(last)} days ago.` : "No strength in the last two weeks.";
    return {
      id: strengthPick(prefs, pick, recent, tired, today),
      why: tired ? "Short and light today, going by your readiness." : why,
    };
  }
  if (!g.mob) return null;
  const n = Math.floor(Date.parse(today) / 864e5),
    rest = pick.kind === "rest";
  if (n % (g.mob === 10 ? 2 : g.mob === 30 ? 3 : 7)) return null;
  const why = rest ? "Good on a rest day: no training load." : "Goes well with an easy day: no training load.";
  return { id: mobilityPick(g.mob, pick, recent, today), why };
}
function mobilityPick(mins: number, pick: Pick, recent: Recent, today: string): string {
  const run = pick.sport === "run";
  if (mins === 60) return Math.floor(Date.parse(today) / 864e5 / 7) % 2 ? "m-full-60" : "m-hips-60";
  if (mins === 30) return recent.hardDays.includes(addDays(today, -1)) ? (run ? "m-run-30" : "m-ride-30") : "m-full-30";
  return pick.kind === "rest" ? "m-morning" : run ? "m-ankles" : "m-hips";
}

// ---------- first-time setup: the last 90 days ----------
export interface History {
  weeks: number;
  hoursPerWeek: number;
  sessionsPerWeek: number;
  runShare: number; // 0-100
  minutes: Record<string, number>; // suggested time per weekday
  level: Prefs["level"];
  hardPerWeek: number;
  sport: Prefs["sport"];
  longest: number; // minutes
  strength: number[]; // ISO weekdays with a strength session in at least a third of the weeks
}
const nearestChoice = (m: number) =>
  MINUTE_CHOICES.filter((c) => c > 0).reduce((a, b) => (Math.abs(b - m) < Math.abs(a - m) ? b : a));
export function historyScan(acts: any[], today: string): History | null {
  const from = addDays(today, -90);
  const list = (acts || []).filter(
    (a) => typeOf(a) && dayOf(a) >= from && dayOf(a) < today && (Number(a.moving_time) || 0) >= 600,
  );
  if (list.length < 4) return null;
  // Weeks since the first activity in the window (an account newer than 90 days isn't averaged over 13 weeks).
  const first = list.map(dayOf).sort()[0];
  const weeks = Math.max(2, Math.min(90, (Date.parse(today) - Date.parse(first)) / 864e5) / 7);
  const secs = list.reduce((s, a) => s + (Number(a.moving_time) || 0), 0);
  const runs = list.filter((a) => typeOf(a) === "run").length;
  const runShare = Math.round((runs / list.length) * 10) * 10;
  // Per weekday: the usual time on the days trained, kept when that weekday was trained in at least a third of the weeks.
  const byDow: Record<number, number[]> = {};
  const perDay = new Map<string, number>();
  for (const a of list) perDay.set(dayOf(a), (perDay.get(dayOf(a)) || 0) + (Number(a.moving_time) || 0) / 60);
  for (const [d, m] of perDay) (byDow[weekday(d)] ||= []).push(m);
  const minutes: Record<string, number> = {};
  for (let d = 1; d <= 7; d++) {
    const ms = (byDow[d] || []).sort((a, b) => a - b);
    minutes[d] = ms.length >= weeks / 3 ? nearestChoice(ms[Math.floor(ms.length / 2)]) : 0;
  }
  if (!Object.values(minutes).some((m) => m > 0)) {
    // Trained, but on no regular day: the busiest weekdays get the usual time.
    const usual = nearestChoice(secs / 60 / list.length);
    Object.entries(byDow)
      .sort((a, b) => b[1].length - a[1].length)
      .slice(0, 3)
      .forEach(([d]) => (minutes[d] = usual));
  }
  const hardPerWeek = list.filter(isHardActivity).length / weeks;
  const hoursPerWeek = secs / 3600 / weeks;
  const level: Prefs["level"] =
    hoursPerWeek >= 7 && hardPerWeek >= 1.5
      ? "advanced"
      : hoursPerWeek >= 3 || hardPerWeek >= 0.7
        ? "intermediate"
        : "beginner";
  const sport: Prefs["sport"] = runShare >= 90 ? "run" : runShare <= 10 ? "ride" : "both";
  const lifts = (acts || []).filter(
    (a) => /WeightTraining/.test(a?.type || "") && dayOf(a) >= from && dayOf(a) < today,
  );
  const liftDays: Record<number, Set<string>> = {};
  for (const a of lifts) (liftDays[weekday(dayOf(a))] ||= new Set()).add(dayOf(a));
  const strength = Object.entries(liftDays)
    .filter(([, ds]) => ds.size >= weeks / 3)
    .map(([d]) => Number(d))
    .sort();
  const longest = Math.round(Math.max(...list.map((a) => (Number(a.moving_time) || 0) / 60)));
  return {
    weeks: Math.round(weeks),
    hoursPerWeek: Math.round(hoursPerWeek * 10) / 10,
    sessionsPerWeek: Math.round((list.length / weeks) * 10) / 10,
    runShare,
    minutes,
    level,
    hardPerWeek: Math.round(hardPerWeek * 10) / 10,
    sport,
    longest,
    strength,
  };
}

// The goal form reads the form it was sent (prev.get / prev.getAll): the history in that shape fills it in.
export function historyPrev(h: History) {
  const v: Record<string, string> = { sport: h.sport === "run" ? "run" : "ride", level: h.level };
  for (let d = 1; d <= 7; d++) v["day" + d] = String(h.minutes[d] || 0);
  return { get: (k: string) => v[k] ?? null, getAll: (k: string) => (k === "strength" ? h.strength.map(String) : []) };
}
// One line on what the last 90 days held, for the forms.
export function historyLine(h: History) {
  const share = h.runShare > 0 && h.runShare < 100 ? `, ${h.runShare}% of them runs` : "";
  const n = Math.round(h.sessionsPerWeek),
    hard = Math.round(h.hardPerWeek);
  const days = h.weeks >= 12 ? "last 90 days" : `last ${h.weeks} weeks`;
  return `Your ${days} on Intervals.icu: about ${h.hoursPerWeek} h a week in ${n} ${n === 1 ? "session" : "sessions"}${share}, ${hard ? `${hard} hard a week` : "few hard ones"}, longest ${Math.floor(h.longest / 60)} h ${String(h.longest % 60).padStart(2, "0")}.`;
}

// What today's suggestion is worked out from: the last two weeks of activities, readiness from wellness and the check-in.
export async function suggestInputs(env: Env, owner: any, today: string) {
  const [acts, body, checkin, apple] = await Promise.all([
    withTimeout(
      intervals(owner.cred, `/athlete/0/activities?oldest=${addDays(today, -14)}&newest=${today}`),
      6000,
      "activities",
    ).catch(() => null),
    withTimeout(
      intervals(owner.cred, `/athlete/0/wellness?oldest=${addDays(today, -HRV_DAYS)}&newest=${today}`),
      6000,
      "wellness",
    ).catch(() => []),
    getCheckin(env, today).catch(() => null),
    loadApple(env),
  ]);
  const from = addDays(today, -28),
    all = Array.isArray(body) ? body : [],
    wellness = all.filter((d) => d?.id >= from);
  const used = fillApple(wellness, apple, today),
    older = used.includes("h") ? [] : olderHrv(all, from); // Apple's HRV can't be compared with the rest
  const list = Array.isArray(acts) ? acts : [];
  const recent = recentFrom(list, today);
  const ready =
    wellness.length || checkin
      ? readiness(wellness, null, checkin, {
          date: today,
          older,
          activities: Array.isArray(acts) ? list : null,
          manual: await loadSleepTarget(env),
        })
      : null;
  const icu = icuSnapshot(wellness, today, ready && { ...ready, checkin }, used, older, all);
  if (icu) {
    if (icu.ready && ready) Object.assign(icu.ready, { shadow: ready.detail, model: ready.model });
    icu.sleepTraining = sleepTrainingMinutes(list, today, icu.form?.ctl);
    await putIcuSnap(env, today, icu);
  }
  return { recent, ready, checkin, acts: list };
}
