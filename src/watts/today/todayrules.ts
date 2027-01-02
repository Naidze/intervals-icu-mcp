// What Today says and offers, and when: the one place for it. The website draws it (todaypage.tsx) and the phone app
// gets it as data (todaydata.ts).

import { addDays, plainDates } from "../../util.js";
import { freshOffer, isStrengthDay, isWeeklyStrength, longerOption, sessionsOn } from "../plan/adapt.js";
import type { Moment, Offer, Send } from "../phone/apptypes.js";
import { rideTotal } from "../ui/cards.js";
import { AI_TRIES, waitingForSleep } from "./daily.js";
import { dayLabel, daysBetween } from "../days.js";
import { fuelFor } from "../workouts/fuel.js";
import { longDur, summaryLine } from "../workouts/graph.js";
import { gymDone, gymOn } from "../strength/gym.js";
import { canSwitchSport } from "../plan/manage.js";
import { isRunGoal } from "../plan/methods.js";
import { rideByOn, thrOn } from "../place.js";
import { goalName } from "../plan/plan.js";
import { allSessions, weekOf } from "../plan/planweeks.js";
import { focusNote, roleSport } from "../plan/roles.js";
import { fmtPace, paceAt, thrFor, unitsOf } from "../workouts/sport.js";
import { asksFirst } from "../readiness/wear.js";
import { workoutById } from "../workouts/workouts.js";

const BAND: Record<string, string[]> = {
  go: ["Ready to train", "Go ahead with today's plan."],
  ease: ["Take it a bit easier", "Today's key session is eased."],
  rest: ["Recover today", "Today is a day off. Hard work moves later in the week if there's room."],
};

/** noBody: without a watch there is only training to fetch. */
export const busyRefresh = (noBody: boolean) =>
  noBody ? BUSY_REFRESH.map((x) => x.replace("sleep, HRV and rides", "training")) : BUSY_REFRESH;
const BUSY_REFRESH = [
  "Refreshing today",
  "Fetching your latest sleep, HRV and rides…",
  "Working out your readiness…",
  "Checking today's ride…",
  "Writing today's note…",
];
// "Updated 9:41" in the rider's time zone.
export const timeIn = (iso: string | number | Date, tz: any) => {
  try {
    return new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: tz || "UTC" });
  } catch {
    return "";
  }
};

// The AI coach couldn't review today: why, for the warning sign by the title.
export const aiWhy = (r: any) =>
  `The AI coach couldn't answer${r.aiError ? ` (${r.aiError})` : ""}, so the training rules adjusted today.${(r.aiTries || 0) < AI_TRIES ? " It will try again in a few minutes." : ""}`;
// "Adjusted from X." plus the reason from the change log, in plain words: sentences that only repeat the swap
// ("Changed 2026-12-01 from A to B.") are dropped and dates read as "today" / "Wed 2 Dec". Only a log line that
// led to the ride on the day now gives the reason (an older change may be about a ride that was replaced again),
// and a ride by the same name as the one planned isn't called adjusted.
// A ride still to do gets a button to put the planned workout back (it stays put: a manual change isn't eased again).
function adaptedWhy(plan: any, todays: any[], today: string) {
  const s = todays.find((x) => x.adapted && x.original && x.status !== "skipped");
  if (!s) return null;
  const now = workoutById(s.workoutId)?.name || "",
    was = workoutById(s.original)?.name || "";
  if (!now || now === was) return null;
  const text = (plan.log || []).find((l: any) => l.date === s.date && String(l.text || "").includes(now))?.text || "";
  const why = plainDates(
    text
      .split(/(?<=[.!?])\s+/)
      .filter((x: string) => x && !/^(Changed \d{4}-\d{2}-\d{2} from .+ to .+|Back to .+ \(was .+\))\.$/.test(x))
      .join(" "),
    today,
  );
  return { s, was, why };
}
// A Great check-in with today's ride as planned (nothing eased, or put back): offer a longer take on the ride (same kind, about 15 min more) as a
// footer-style row. Taking it is a manual change, so Today's "Adjusted from" note then offers Bring back.
function longerToday(plan: any, todays: any[], today: string) {
  const c = plan.readiness?.date === today ? plan.readiness.checkin : null;
  if (!c || Number(c.feel) !== 5 || c.sick) return null;
  const s = todays.find((x) => x.status === "planned");
  // Only while the ride is the planned one: never set (or put back with Bring back), or put back by Great.
  if (!s || (s.original && s.original !== s.workoutId) || ["ease", "rest", "rpe-easier", "run"].includes(s.adapted))
    return null;
  const w = workoutById(s.workoutId),
    alt = longerOption(plan, s);
  return w && alt ? { s, alt, more: Math.round((alt.duration - w.duration) / 60) } : null;
}
// "How hard was it?" for finished rides without a rating: today's (After), or the last three days' (`earlier`, Morning).
export const unrated = (plan: any, today: string, earlier = false) =>
  allSessions(plan).filter(
    (s) =>
      s.status === "done" &&
      s.rpe == null &&
      (earlier ? s.date >= addDays(today, -3) && s.date < today : s.date === today),
  );
export const hourIn = (tz?: string) => {
  try {
    return Number(
      new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: tz || "UTC" }).format(new Date()),
    );
  } catch {
    return new Date().getUTCHours();
  }
};
/** Which view Today opens on: After once the workout is done; Morning until noon or the check-in, and after an
 *  action that lives there (Refresh, the Garmin threshold offer); else Before. */
export function momentOf(plan: any, s: any, today: string, hour: number, back = false): Moment {
  if (s.status === "done") return "after";
  const c = plan.readiness?.date === today ? plan.readiness.checkin : null;
  return back || (!c?.feel && !c?.sick && hour < 12) ? "morning" : "before";
}
/** A day without a workout: what it is, and the sentence under it. */
function dayOff(plan: any, today: string) {
  const all = allSessions(plan);
  const off: any = all.find((s) => s.date === today);
  const next = all.find((s) => s.date > today && s.status === "planned");
  const lifted = plan.lifts?.[today];
  const strength = isStrengthDay(plan, today) || !!lifted;
  // Mobility in the workout's place ("Do this instead").
  const mob = off?.instead && !strength ? gymOn(plan, today).find((x) => x.s.kind === "mobility" && !x.s.physio) : null;
  const mobility = !!off?.instead && !strength;
  const title = mobility
    ? mob?.e.done
      ? "Mobility done"
      : "Mobility day"
    : strength
      ? lifted || gymDone(plan, today)
        ? "Strength done"
        : "Strength day"
      : sessionsOn(plan, today).some((x) => !x.commute) && !off
        ? "No workout planned"
        : "Rest day";
  const offName: string = off ? workoutById(off.workoutId).name : "";
  const why =
    off?.adapted === "rest-day"
      ? `${offName} is off today so you can recover. If you feel better later today, check in again and it comes back.`
      : mobility
        ? `${mob ? `${mob.s.n}, ${mob.e.min} min,` : "Mobility"} instead of ${offName}.`
        : off
          ? `You're taking today off: ${offName} is skipped and off your Intervals.icu calendar.`
          : strength && !lifted && !gymDone(plan, today)
            ? `${gymOn(plan, today).find((x) => x.s.kind === "strength")?.s.n || "Strength session"} today, no ${isRunGoal(plan.goal) ? "run" : "ride"}.`
            : plan.gymRest === today
              ? "Strength is off today so you can recover."
              : "";
  const then = next
    ? `Next: ${workoutById(next.workoutId).name} on ${dayLabel(next.date)}.`
    : off || strength
      ? ""
      : "Nothing else planned.";
  const sign: "mobility" | "strength" | "rest" | null = mobility
    ? "mobility"
    : strength
      ? "strength"
      : title === "Rest day"
        ? "rest"
        : null;
  return { off, lifted, strength, mob, mobility, title, offName, sign, lead: [why, then].filter(Boolean).join(" ") };
}

/** An offer, and the workout in its text that the website writes in bold. */
export type TodayOffer = Offer & { bold?: string };
const openTo = (path: string): { send: Send; open: string } => ({ send: { do: "open" }, open: path });

/** What can be done on a day without a workout. */
function dayOffOffers(plan: any, today: string, o: ReturnType<typeof dayOff>) {
  const day = { date: today },
    picked = plan.strengthDates?.[today],
    lifted = o.lifted || gymDone(plan, today),
    offer = (when: unknown, x: TodayOffer) => (when ? x : null);
  return {
    unskip: offer(o.off && o.off.adapted !== "rest-day" && !o.mob?.e.done, {
      text: `Changed your mind?${o.mobility ? ` ${o.offName} comes back.` : ""}`,
      button: o.mobility ? "Undo" : "Bring it back",
      send: { do: "unskip", ...day },
    }),
    // Not lifting today after all: one tap makes it a normal day (just today; the weekly days stay).
    skipStrength: offer(!o.off && !lifted && isWeeklyStrength(plan, today), {
      text: "No strength today?",
      button: "Skip",
      send: { do: "skipstrength", ...day },
    }),
    // Strength picked for today ("Do this instead"): one tap brings the workout back.
    unstrength: offer(picked && !lifted, {
      text: `Changed your mind?${picked?.ride ? ` ${workoutById(picked.ride.workoutId)?.name} comes back.` : ""}`,
      button: "Undo",
      send: { do: "unstrength", ...day },
    }),
    // Mobility in the workout's place, or strength, without a session to follow.
    pickMobility: offer(o.mobility && !o.mob?.e.done, {
      text: o.mob ? "Not this one? Pick another mobility session." : "Pick a mobility session to follow.",
      button: "Browse",
      ...openTo(`/workouts?s=mobility&for=${today}`),
    }),
    pickStrength: offer(o.strength && !lifted && !gymOn(plan, today).some((x) => x.s.kind === "strength"), {
      text: "Want a session to follow? Your own coach's needs nothing here.",
      button: "Browse",
      ...openTo(`/workouts?s=strength&for=${today}`),
    }),
  };
}

/** "Adjusted from ...", with the way back. */
export function easedOffer(plan: any, todays: any[], today: string): TodayOffer | null {
  const it = adaptedWhy(plan, todays, today);
  return (
    it && {
      text: `Adjusted from ${it.was}.${it.why ? " " + it.why : ""}`,
      bold: it.was,
      button: "Bring back",
      send: { do: "set", date: today, workout: it.s.original },
    }
  );
}

/** What can be done with the day's workout. */
function workoutOffers(plan: any, todays: any[], s: any, today: string) {
  const day = { date: today },
    fresh = freshOffer(plan, s, today),
    longer = longerToday(plan, todays, today);
  return {
    // An easier ride picked while tired, and the rider woke up fresher: the planned one is offered back, in place of
    // the "Adjusted from" note. Nothing changes unless they tap.
    fresh: fresh && {
      text: `${fresh.why} Bring back ${fresh.workout.name} (${longDur(fresh.workout.duration)})?`,
      bold: fresh.workout.name,
      button: "Bring back",
      send: { do: "set", ...day, workout: fresh.workout.id },
    },
    eased: easedOffer(plan, todays, today),
    longer: longer && {
      text: `Feeling great? Go longer: ${longer.alt.name} (+${longer.more} min).`,
      bold: longer.alt.name,
      button: "Go longer",
      send: { do: "set", ...day, workout: longer.alt.id, why: "great" },
    },
    skipTest:
      s.start && s.status !== "done"
        ? {
            text: "Already know your numbers, or not up for it? What was planned here comes back.",
            button: "Skip the test",
            send: { do: "skiptest" },
          }
        : null,
  } satisfies Record<string, TodayOffer | null>;
}

/** The day's workout in words: before it, and once it's done. */
function workoutWords(plan: any, s: any, w: any, u: any, r: any, ask: boolean, athlete: any, today: string) {
  const done = s.status === "done",
    a = s.actual,
    run = w.sport === "run",
    noun = run ? "run" : "ride",
    eased = s.adapted && s.original && s.original !== s.workoutId,
    per = fuelFor(w)?.per;
  const verdict =
    !r || done || ask
      ? ""
      : r.band === "go"
        ? eased
          ? ""
          : "You're ready for it."
        : eased
          ? "Eased to suit your day."
          : r.band === "ease"
            ? "Take it a bit easier."
            : "Your body asks for rest today.";
  const mine = (weekOf(plan, today)?.sessions || [])
    .filter((x) => x.status !== "skipped")
    .sort((x, y) => x.date.localeCompare(y.date));
  return {
    role: roleSport(plan, s, w) || "",
    text: `${summaryLine(w, u)}. ${verdict}`.trim(),
    stats: [
      ...(r && !ask ? [{ value: String(r.score), name: "Ready", tone: r.band as string }] : []),
      ...(per ? [{ value: per, name: "Carbs" }] : []),
      ...(w.tss ? [{ value: String(Math.round(w.tss)), name: "TSS" }] : []),
      ...(mine.length
        ? [{ value: `${mine.indexOf(s) + 1} of ${mine.length}`, name: `${run ? "Runs" : "Rides"} this week` }]
        : []),
    ] as { value: string; name: string; tone?: string }[],
    doneLine: a?.ride?.name && a.ride.name !== w.name ? `Done · ${a.ride.name}` : "Done today",
    doneText: a ? rideTotal(a) : summaryLine(w, u),
    change:
      run || plan.rideIn || athlete?.hasMeter === false
        ? "Move it to another day, swap it or make it shorter."
        : `Move it, swap it, make it shorter or ride it by ${rideByOn(plan, today) === "hr" ? "watts" : "heart rate"}.`,
    instead: {
      text: `Rather not ${noun} today? Do this instead.`,
      signs: [
        ...(canSwitchSport(s) ? ([run ? "ride" : "run"] as const) : []),
        ...(isStrengthDay(plan, today) ? [] : (["strength"] as const)),
        "mobility" as const,
      ],
    },
  };
}

/** Today for a rider with a plan. gsnap: Garmin's numbers, when it sent any. trace: the ride that was done, whose FTP its numbers keep. */
export function todayRules({ thr, ftp, athlete, gsnap = null, trace = null }: any, plan: any, today: string) {
  const own = thrOn(thr ?? ftp, plan, today),
    U = unitsOf(own),
    week = weekOf(plan, today),
    todays = allSessions(plan).filter((x) => x.date === today);
  // The day's workout, unless it was taken off. (A plan never puts two on a day; a second one gets a row.)
  const s: any = todays.find((x) => x.status !== "skipped"),
    w: any = s ? workoutById(s.workoutId) : null,
    u = w && unitsOf(thrFor(own, s, trace))(w);
  const run = w ? w.sport === "run" : isRunGoal(plan.goal),
    noun: "run" | "ride" = run ? "run" : "ride";
  const waiting = waitingForSleep(plan, today),
    r = !waiting && plan.readiness?.date === today ? plan.readiness : null,
    snap = gsnap?.date === today ? gsnap : null,
    ask = asksFirst(r),
    done = s?.status === "done";
  const toGo = daysBetween(today, plan.goal.date),
    pace = athlete?.runPace || athlete?.myPace;
  const threshold = isRunGoal(plan.goal)
    ? pace
      ? `Threshold ${fmtPace(paceAt(100, pace))}/km`
      : ""
    : athlete?.rideBy === "hr"
      ? athlete.rideLthr
        ? `Threshold ${athlete.rideLthr} bpm`
        : ""
      : athlete?.ftp
        ? `FTP ${athlete.ftp} W`
        : "";
  const o = s ? null : dayOff(plan, today);
  return {
    U,
    u,
    week,
    todays,
    s,
    w,
    run,
    noun,
    done,
    waiting,
    r,
    snap,
    ask,
    /** No sleep or heart rate data in weeks (wear.tsx): the check-in stands in for it. */
    noBody: !!plan.readiness?.noBody,
    date: dayLabel(today, { weekday: "long", day: "numeric", month: "long" }),
    ready: {
      title: r && !ask ? BAND[r.band][0] : "How are you today?",
      text: ask
        ? `Say how you slept and feel, and ${s ? `today's ${noun} follows` : "the coming days follow"}.`
        : !r
          ? ""
          : (w || r.band !== "go"
              ? BAND[r.band][1]
              : r.reasons.some((x: any) => x.delta < 0)
                ? "Good enough to train, but not everything is at its best."
                : "Nothing is holding you back today.") +
            (r.form != null && !snap ? ` Form ${Math.round(r.form)}.` : ""),
    },
    /** Said about the finished workout, after the coach's note. */
    completion: done ? focusNote(plan, s) : "",
    workout: s
      ? { ...workoutWords(plan, s, w, u, r, ask, athlete, today), offers: workoutOffers(plan, todays, s, today) }
      : null,
    off: o && { ...o, offers: dayOffOffers(plan, today, o) },
    goal: {
      name: goalName(plan.goal),
      text: [
        week ? `Week ${week.n} of ${plan.weeks.length}` : today < plan.start ? "Starts soon" : "Plan finished",
        threshold,
      ]
        .filter(Boolean)
        .join(" · "),
      left: toGo > 0 ? `${toGo} ${toGo === 1 ? "day" : "days"} to go` : toGo === 0 ? "Today's the day" : "Done",
    },
  };
}
