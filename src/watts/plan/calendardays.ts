// What the calendar's days hold (calendarpage.tsx): the plan's sessions, what the rider really did and the workouts outside
// the plan, each once, and the weeks' hours and TSS. An activity that did a planned session isn't shown beside it.

import type { Day, Plan } from "../../types.js";
import { addDays, hm, num } from "../../util.js";
import type { Send } from "../phone/apptypes.js";
import { weekday } from "../days.js";
import { gymOn } from "../strength/gym.js";
import { signOf, type SportSign } from "../workouts/sporticon.js";
import { workoutById } from "../workouts/workouts.js";
import { isLift } from "./adapt.js";
import { weekRows } from "./planrows.js";
import { weekOf } from "./planweeks.js";

export const ACTIVITY_FIELDS = "id,type,name,start_date_local,moving_time,elapsed_time,icu_training_load";

export const dayOf = (e: any): Day => String(e.start_date_local || "").slice(0, 10);
export const nameOf = (e: any) => String(e.name || "Workout");
export const mondayOf = (d: Day) => addDays(d, 1 - weekday(d));
export const signFor = (e: any): SportSign | null => {
  const t = String(e.type || "");
  return /run/i.test(t)
    ? "run"
    : /ride|cycling/i.test(t)
      ? "ride"
      : t === "WeightTraining"
        ? "strength"
        : signOf({ type: t, name: e.name });
};

export interface CalItem {
  date: Day;
  sign: SportSign | null;
  name: string;
  /** Nothing: it's ahead, or nobody can tell (strength without an activity). */
  mark?: "done" | "missed";
  /** Not the plan's. */
  own?: boolean;
  /** Not the plan's, and still to change or delete: its id there. */
  id?: string;
  /** Its day's page, when the plan has one. */
  open?: string;
  /** The plan's ride or run: its id in the library. */
  workout?: string;
  /** What a strength or mobility session is for. */
  about?: string;
  /** What to send to move it, with the new `date`. */
  move?: Send;
  /** "1h05", "1h05 · 60 TSS". */
  time: string;
  sub: string;
  secs: number;
  tss: number;
}

const secsOf = (a: any) => num(a.moving_time) || num(a.elapsed_time) || 0;
const tssOf = (a: any) => num(a.icu_training_load) || 0;
/** An activity's sign: signFor, with everything that counts as strength (Garmin sends it as a plain "Workout"). */
const signDone = (a: any): SportSign | null => signFor(a) || (isLift({} as Plan, a) ? "strength" : null);

interface Asked {
  plan: Plan | null;
  /** The calendar's workouts that aren't the plan's. */
  events: any[];
  /** null: not known. */
  activities: any[] | null;
  /** Those of `events` that can still be changed. */
  ahead: any[];
  from: Day;
  to: Day;
  today: Day;
}
type Bare = Omit<CalItem, "time" | "sub">;
const worded = (x: Bare): CalItem => {
  const time = (x.secs && hm(x.secs)) || "";
  return {
    ...x,
    time,
    sub: x.mark === "missed" ? "Missed" : [time, x.tss ? `${Math.round(x.tss)} TSS` : ""].filter(Boolean).join(" · "),
  };
};
export function calendarItems({ plan, events, activities, ahead, from, to, today }: Asked): CalItem[] {
  const within = (d: Day) => d >= from && d <= to,
    // Walks are often logged all day long: not training, as everywhere in the app.
    acts = (activities || []).filter((a: any) => within(dayOf(a)) && !/Walk/.test(a.type || "") && (a.type || a.name)),
    used = new Set<any>();
  const openOn = (d: Day) => (plan && weekOf(plan, d) ? { open: `/day/${d}` } : {});
  /** The activities that did a planned session: by their ids, or else the day's first one that looks like it. */
  const didIt = (date: Day, ids: unknown[], sign?: SportSign) => {
    const free = acts.filter((a) => dayOf(a) === date && !used.has(a)),
      known = free.filter((a) => ids.includes(a.id)),
      mine = known.length || !sign ? known : free.filter((a) => signDone(a) === sign).slice(0, 1);
    for (const a of mine) used.add(a);
    return mine.length
      ? { secs: mine.reduce((t, a) => t + secsOf(a), 0), tss: mine.reduce((t, a) => t + tssOf(a), 0) }
      : null;
  };

  const planned = (plan?.weeks || [])
    .filter((w) => w.start <= to && addDays(w.start, 6) >= from)
    .flatMap((w) => weekRows(plan, w))
    .filter((r) => within(r.date) && ["ride", "strength", "mobility"].includes(r.kind))
    .map((r): Bare => {
      const item = { date: r.date, sign: r.sign, name: r.name, ...openOn(r.date) };
      if (r.kind === "ride") {
        const w = workoutById(r.s.workoutId),
          real = r.s.actual,
          ride = { ...item, workout: w.id };
        if (r.done) {
          const did = didIt(r.date, real?.ids || []);
          return { ...ride, mark: "done", secs: did?.secs || real?.time || 0, tss: did?.tss || real?.load || 0 };
        }
        if (r.s.status === "missed") return { ...ride, mark: "missed", secs: 0, tss: 0 };
        return {
          ...ride,
          secs: w.duration,
          tss: w.tss,
          ...(r.date >= today ? { move: { do: "move", what: r.date } } : {}),
        };
      }
      const lift = r.kind === "strength" ? plan!.lifts?.[r.date] : null,
        gym = gymOn(plan, r.date).find(
          (x) => (x.s.kind === "strength") === (r.kind === "strength") && x.s.n === r.name,
        ),
        entry = gym?.e,
        session = { ...item, ...(gym?.s.about ? { about: gym.s.about } : {}) },
        did = r.date <= today ? didIt(r.date, lift ? [lift.id] : [], r.sign!) : null;
      if (did || lift || r.done || entry?.done)
        return {
          ...session,
          mark: "done",
          secs: did?.secs || lift?.time || (entry?.done?.min || 0) * 60,
          tss: did?.tss || lift?.load || 0,
        };
      return { ...session, secs: (entry?.min || 0) * 60, tss: 0 };
    });

  const others = events.filter((e) => within(dayOf(e))),
    canChange = new Set(ahead);
  // An activity Intervals.icu paired with one of these goes by the workout's name.
  const named = new Map(
    others.filter((e) => e.paired_activity_id).map((e) => [String(e.paired_activity_id), nameOf(e)]),
  );
  const extra = acts
    .filter((a) => !used.has(a))
    .map((a): Bare => ({
      date: dayOf(a),
      sign: signDone(a),
      name: named.get(String(a.id)) || String(a.name || a.type),
      mark: "done",
      own: true,
      ...openOn(dayOf(a)),
      secs: secsOf(a),
      tss: tssOf(a),
    }));
  const scheduled = others.flatMap((e): Bare[] => {
    const date = dayOf(e),
      item = { date, sign: signFor(e), name: nameOf(e), own: true };
    if (canChange.has(e))
      return [
        {
          ...item,
          id: String(e.id),
          secs: num(e.moving_time) || 0,
          tss: tssOf(e),
          ...(e.athlete_cannot_edit ? {} : { move: { do: "move", what: String(e.id) } }),
        },
      ];
    if (e.paired_activity_id || !activities) return []; // its activity shows
    // Another app's copy of a ride that was done isn't a missed one.
    return acts.some((a) => dayOf(a) === date && signDone(a) === item.sign)
      ? []
      : [{ ...item, mark: "missed", secs: 0, tss: 0 }];
  });
  return [...planned, ...extra, ...scheduled].map(worded);
}

/** A week's hours and TSS by its Monday: what was done, what is planned, and in the week under way "done of both". */
export function weekTotals(items: CalItem[], today: Day): Record<Day, string[]> {
  const sums: Record<Day, { done: [number, number]; all: [number, number] }> = {};
  for (const x of items) {
    if (!x.mark && x.date < today) continue; // nobody knows whether it was done
    const s = (sums[mondayOf(x.date)] ||= { done: [0, 0], all: [0, 0] });
    for (const to of x.mark === "done" ? [s.done, s.all] : [s.all]) {
      to[0] += x.secs;
      to[1] += x.tss;
    }
  }
  const of = (done: number, all: number, say: (n: number) => string) =>
    done && done < all ? `${say(done)} of ${say(all)}` : say(all);
  return Object.fromEntries(
    Object.entries(sums)
      .filter(([, s]) => s.all[0] || s.all[1])
      .map(([d, { done, all }]) => [
        d,
        [
          all[0] ? of(done[0], all[0], (n) => hm(n)!) : "",
          all[1] ? `${of(Math.round(done[1]), Math.round(all[1]), String)} TSS` : "",
        ].filter(Boolean),
      ]),
  );
}
