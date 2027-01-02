// Strength and mobility in the plan. For each weekly strength day the rider says who plans it: their own coach (the
// default, nothing is put there) or Watts Next, which picks a library session for the phase and their equipment.
// Mobility fills easy and rest days. plan.gymAuto holds the choice; fillGym puts the sessions in plan.gym (marked
// `auto`) for the whole plan each time the plan is synced, and leaves alone what the rider put there, did or took off.
import { daysBetween } from "./days.js";
import { addDays } from "../util.js";
import { isHard, isStrengthDay, isWeeklyStrength, sessionsOn } from "./adapt.js";
import type { Kit } from "./exercises.js";
import {
  drop,
  entryOf,
  gymById,
  gymDone,
  gymItems,
  gymMinutes,
  gymOn,
  putGym,
  sessionOf,
  slotOf,
  type GymEntry,
  type GymSession,
} from "./gym.js";
import { isRunGoal } from "./methods.js";
import { skipSession, unskipSession } from "./manage.js";
import { sportOf } from "./sport.js";
import { workoutById } from "./workouts.js";
import type { Day, Plan, Week } from "../types.js";

export interface GymAuto {
  /** Strength weekdays (1 = Monday) Watts Next plans. The other ones are the rider's own coach's. */
  days: number[];
  /** Mobility: minutes a session, 0 = none. */
  mob: 0 | 10 | 30 | 60;
  /** New to lifting: the first weeks are light. */
  fresh: boolean;
  kit: Kit[];
  from: Day;
}
/** Mobility sessions a week by their length. */
export const MOB_WEEK: Record<number, number> = { 10: 3, 30: 2, 60: 1 };
const LEARN_WEEKS = 3;
const autoOf = (plan: Plan) => plan.gymAuto as GymAuto | undefined;
const dow = (d: Day) => ((new Date(d + "T12:00:00Z").getUTCDay() + 6) % 7) + 1;
const away = (plan: Plan, d: Day) => (plan.timeOff || []).some((o) => d >= o.from && d <= o.to);
const rideOn = (w: Week, d: Day) =>
  w.sessions.find((s) => s.date === d && s.status !== "skipped" && s.status !== "missed");
const learning = (g: GymAuto, w: Week) => g.fresh && daysBetween(g.from, w.start) < LEARN_WEEKS * 7 - 6;

/** The strength session for a day Watts Next plans. nth: how many strength days the week has before it. */
export function strengthFor(plan: Plan, w: Week, date: Day, nth: number): string {
  const g = autoOf(plan)!,
    run = isRunGoal(plan.goal),
    light = run ? "s-steady-hips" : "s-core";
  // Nothing that leaves sore legs for the event, or right after another strength day.
  if (plan.goal.type === "event" && daysBetween(date, plan.goal.date!) <= 7) return "s-core-10";
  if (isStrengthDay(plan, addDays(date, -1))) return light;
  if (w.phase === "taper") return nth ? "s-core-10" : run ? "s-keep-run" : "s-keep-10";
  // One session a week holds the strength in the last block and in a recovery week.
  if (w.phase === "peak" || w.recovery) return nth ? light : run ? "s-keep-run" : "s-keep";
  if (learning(g, w)) return ["s-learn", "s-learn-legs"][nth] || "s-core-10";
  if (nth === 0) return run ? "s-heavy-run" : rideOn(w, date) ? "s-heavy-30" : "s-heavy";
  return nth === 1 ? "s-glutes" : run ? "s-calves" : "s-bars";
}

/** The mobility session for a day: by its length, what was done the day before, and turns between the others. */
export function mobilityFor(plan: Plan, w: Week, date: Day, mins: number): string {
  const run = isRunGoal(plan.goal),
    turn = (list: string[]) => list[(w.n + dow(date)) % list.length];
  if (mins === 60) return w.n % 2 ? "m-full-60" : "m-hips-60";
  if (mins === 30)
    return w.sessions.some((s) => s.role === "long" && s.date === addDays(date, -1))
      ? run
        ? "m-run-30"
        : "m-ride-30"
      : turn(["m-full-30", "m-evening-30"]);
  return rideOn(w, date) ? (run ? "m-ankles" : "m-hips") : turn(["m-back", "m-evening", "m-morning"]);
}

/** Mobility instead of the day's ride or run: a session that fits, unless the day has one. The workout stays on the day as
 *  skipped, so it can come back (undoMobility). */
export function mobilityInstead(
  plan: Plan,
  date: Day,
  today: Day,
  kit: Kit[] | null,
): { error?: string; text?: string } {
  const w = plan.weeks.find((x) => date >= x.start && date <= addDays(x.start, 6)),
    s = w && rideOn(w, date);
  if (!s) return { error: "There's no workout to change on that day." };
  const has = gymOn(plan, date).find((x) => x.s.kind === "mobility" && !x.s.physio),
    id = has ? null : mobilityFor(plan, w, date, autoOf(plan)?.mob || 30);
  const off = skipSession(plan, date, today);
  if (off.error) return off;
  const g = id ? gymById(id)! : null;
  if (g) putGym(plan, g, gymItems(g, kit || []), date, today);
  s.instead = { kind: "mobility", ...(g ? { added: g.id } : {}) };
  return { text: `${(g || has!.s).n} instead of ${workoutById(s.workoutId)!.name} on ${date}.` };
}
/** The workout comes back, and the mobility session that took its place goes, unless it was done. */
export function undoMobility(plan: Plan, date: Day, today: Day) {
  const added = plan.weeks.flatMap((w) => w.sessions).find((s) => s.date === date)?.instead?.added;
  const res = unskipSession(plan, date, today);
  if (!res.error && added && !gymOn(plan, date).some((x) => x.s.id === added && x.e.done))
    drop(plan, date, (o) => o.id === added);
  return res;
}

const LONG_RIDE = 2 * 3600,
  REAL_RIDE = 20 * 60; // seconds; a shorter extra ride asks for no stretches
/** Short stretches (or rolling, with a roller) that fit what was just done, or a rest day: Today's "If you like" card and the evening
 *  notification. None while the day's workout is still open, when the day has its own mobility or physio or the rider
 *  took that off, when sick, in time off, or once the rider hid it for the day. */
export function mobilityTip(plan: Plan, date: Day, kit: Kit[] | null): { s: GymSession; why: string } | null {
  const check = plan.readiness?.date === date ? plan.readiness.checkin : null;
  if (
    plan.tipOff === date ||
    away(plan, date) ||
    check?.sick ||
    plan.gymSkip?.[date]?.includes("mobility") ||
    gymOn(plan, date).some((x) => x.s.kind === "mobility")
  )
    return null;
  const day = plan.weeks.flatMap((w) => w.sessions).filter((s) => s.date === date);
  if (day.some((s) => s.status === "planned")) return null;
  const pick = (id: string, why: string) => ({ s: gymById(id)!, why });
  const after = (sport: "ride" | "run", secs: number, hard: boolean) =>
    hard && kit?.includes("roller")
      ? pick(sport === "run" ? "m-roll-run" : "m-roll-ride", "Slow rolling for the legs that just worked hard.")
      : sport === "run"
        ? pick("m-ankles", "Easy holds for the calves and legs that did the running.")
        : secs >= LONG_RIDE
          ? pick("m-back", "For the back and shoulders that held you up on a long ride.")
          : pick("m-hips", "Easy holds for the hips and legs you just rode with.");
  const done = day.find((s) => s.status === "done"),
    w = done && workoutById(done.workoutId);
  if (w) return after(sportOf(w), done!.actual?.time || w.duration, isHard(done!));
  const extra = sessionsOn(plan, date)
    .filter((x) => (x.kind === "run" || (x.kind === "ride" && !x.commute)) && x.time >= REAL_RIDE)
    .sort((a, b) => b.time - a.time)[0];
  if (extra) return after(extra.kind, extra.time, false);
  if (plan.lifts?.[date] || gymDone(plan, date))
    return pick("m-back", "Loosens your back and shoulders after strength.");
  // A rest day (not a strength day still to do): turn about, the same one all day.
  if (
    isStrengthDay(plan, date) ||
    plan.runs?.[date] ||
    !plan.weeks.some((w) => date >= w.start && date <= addDays(w.start, 6))
  )
    return null;
  const list = kit?.includes("roller") ? ["m-back", "m-evening", "m-roll-legs"] : ["m-back", "m-evening"];
  return pick(list[Math.floor(Date.parse(date) / 864e5) % list.length], "Good on a rest day: no training load.");
}
const mobMins = (id: string) => {
  const s = gymById(id);
  return !s ? 0 : ((m) => (m > 42 ? 60 : m > 15 ? 30 : 10))(gymMinutes(s, gymItems(s, [])));
};

/** Puts the planned sessions on the days from today on. The same plan gives the same sessions: nothing changes then. */
export function fillGym(plan: Plan, today: Day) {
  const g = autoOf(plan);
  delete plan.gymRest;
  const list = (d: Day) => (plan.gym?.[d] || []) as GymEntry[];
  const at = (d: Day, slot: string) =>
    list(d).find((e) => {
      const s = sessionOf(e);
      return s && slotOf(s) === slot;
    });
  const isAuto = (e?: GymEntry) => !!e?.auto && !e.done;
  const clear = (d: Day, slot: string) => {
    const e = at(d, slot);
    if (isAuto(e)) drop(plan, d, (s) => s.id === e!.id);
  };
  const put = (d: Day, slot: string, id: string) => {
    const old = at(d, slot),
      s = gymById(id)!,
      e = { ...entryOf(s, gymItems(s, g!.kit || [])), auto: true as const };
    if (old && (!isAuto(old) || (old.id === e.id && old.x.join() === e.x.join()))) return;
    clear(d, slot);
    plan.gym = { ...(plan.gym || {}), [d]: [...list(d), e] };
  };
  const skipped = (d: Day, slot: string) => !!plan.gymSkip?.[d]?.includes(slot);
  const inPlan = new Set<Day>();
  if (g) {
    if (plan.gymSkip)
      plan.gymSkip = Object.fromEntries(Object.entries(plan.gymSkip).filter(([d]) => d >= addDays(today, -7)));
    if (plan.gymSkip && !Object.keys(plan.gymSkip).length) delete plan.gymSkip;
    const band = plan.readiness?.date === today ? plan.readiness.band : "go";
    for (const w of plan.weeks) {
      const days = [0, 1, 2, 3, 4, 5, 6]
        .map((i) => addDays(w.start, i))
        .filter((d) => d >= plan.start && d <= plan.goal.date!);
      if (!days.length || days[days.length - 1] < today) continue;
      let nth = 0;
      for (const d of days) {
        if (!isStrengthDay(plan, d)) continue;
        const n = nth++;
        if (d < today || !isWeeklyStrength(plan, d) || !g.days.includes(dow(d)) || away(plan, d)) continue;
        inPlan.add(d + "strength");
        const now = at(d, "strength");
        if (skipped(d, "strength")) continue;
        // Today, by readiness: a light session on a tired day, none when you should rest. Not once it's done.
        const lifted = d === today && !!plan.lifts?.[d];
        if (lifted) continue;
        if (d === today && band === "rest" && (!now || isAuto(now))) {
          clear(d, "strength");
          plan.gymRest = d;
          continue;
        }
        put(d, "strength", d === today && band === "ease" ? "s-core-10" : strengthFor(plan, w, d, n));
      }
      if (!g.mob) continue;
      // Mobility: what the week already has stays where it still fits, then the best free days.
      const want = MOB_WEEK[g.mob],
        long = g.mob > 10;
      const fits = (d: Day) => {
        const r = rideOn(w, d);
        if (r && isHard(r) && r.status === "planned") return false;
        return (
          !away(plan, d) &&
          !(long && isStrengthDay(plan, d)) &&
          !(plan.goal.type === "event" && daysBetween(d, plan.goal.date!) < (long ? 3 : 1))
        );
      };
      const have: Day[] = [];
      for (const d of days) {
        const e = at(d, "mobility");
        const ok = skipped(d, "mobility") || (e && (!isAuto(e) || d < today || (mobMins(e.id) === g.mob && fits(d))));
        if (ok) (have.push(d), inPlan.add(d + "mobility"));
      }
      const free = days.filter((d) => d >= today && !have.includes(d) && fits(d));
      // A part of a week gets its part of the sessions: the days still left, and the days since this was switched on.
      // What those days already have counts, or each sync would add one more.
      const room = (from: Day) =>
        Math.ceil((want * days.filter((d) => d >= from).length) / 7) - have.filter((d) => d >= from).length;
      for (let need = Math.min(want - have.length, room(today), room(g.from)); need > 0 && free.length; need--) {
        // Rest days before easy ones, and as far from the week's others as it goes.
        const score = (d: Day) =>
          Math.min(3, ...have.map((h) => Math.abs(daysBetween(h, d)))) * 2 +
          (rideOn(w, d) || isStrengthDay(plan, d) ? 0 : 3);
        const d = free.reduce((a, b) => (score(b) > score(a) ? b : a));
        free.splice(free.indexOf(d), 1);
        have.push(d);
        inPlan.add(d + "mobility");
        put(d, "mobility", mobilityFor(plan, w, d, g.mob));
      }
      // The equipment changed: the same session with other exercises.
      for (const d of have) if (d >= today && isAuto(at(d, "mobility"))) put(d, "mobility", at(d, "mobility")!.id);
    }
  }
  for (const d of Object.keys(plan.gym || {}))
    if (d >= today) for (const slot of ["strength", "mobility"]) if (!inPlan.has(d + slot)) clear(d, slot);
}

/** The strength weekdays Watts Next plans, of the ones the plan has. */
export const autoDays = (plan: Plan) => (autoOf(plan)?.days || []).filter((d) => (plan.strength || []).includes(d));

/** A new plan keeps the choice, for the strength days it still has. */
export function carryAuto(plan: Plan, old: Plan | null) {
  const g = old && autoOf(old);
  if (g) plan.gymAuto = { ...g, days: g.days.filter((d) => (plan.strength || []).includes(d)) };
}

/** How the strength goes through the plan, in one line per stretch: ["First weeks", "Weeks 1 to 3"]. */
export function gymStages(plan: Plan, today: Day): [string, string, string][] {
  const g = autoOf(plan);
  if (!g) return [];
  const kind = (w: Week) =>
    w.phase === "taper" ? "taper" : w.phase === "peak" ? "keep" : learning(g, w) ? "learn" : "heavy";
  const TEXT: Record<string, [string, string]> = {
    learn: ["Learn the moves", "Light weights, more reps"],
    heavy: ["Get strong", "Heavy, few reps, lighter in recovery weeks"],
    keep: ["Hold it", `One short session a week, core on other days`],
    taper: ["Fresh legs", "Short and light before the event"],
  };
  const out: { k: string; a: number; b: number }[] = [];
  for (const w of plan.weeks) {
    if (addDays(w.start, 6) < today) continue;
    const k = kind(w),
      last = out[out.length - 1];
    if (last?.k === k) last.b = w.n;
    else out.push({ k, a: w.n, b: w.n });
  }
  return out.map(({ k, a, b }) => [TEXT[k][0], TEXT[k][1], a === b ? `Week ${a}` : `Weeks ${a} to ${b}`]);
}
