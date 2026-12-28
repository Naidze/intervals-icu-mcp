// Today as data, for the phone app (api.ts). The same rules and words as the page (todaypage.tsx): the app only draws
// what it gets, so a change here reaches every phone without a new version of the app.
//
// Anything the rider can tap comes with `send`: what the app posts back to /api/v1/today as it is (api.ts).

import { dayLabel, daysBetween } from "./days.js";
import { addDays, plainDates } from "../util.js";
import { fmtPace, paceAt, unitsOf } from "./sport.js";
import { longDur, stepLines, summaryLine } from "./graph.js";
import { graphData, type GraphData } from "./graphdata.js";
import type { StepLine } from "./graph.js";
import { thrOn } from "./place.js";
import { allSessions, weekOf } from "./planweeks.js";
import { goalName, PHASES, weekLoad, weekTime } from "./plan.js";
import { isRunGoal } from "./methods.js";
import { aboutFor, workoutById } from "./workouts.js";
import { FEELINGS, freshOffer, isWeeklyStrength, sessionsOn } from "./adapt.js";
import { noteStale } from "./daily.js";
import { gymDone, gymOn, kindText } from "./gym.js";
import { fuelFor } from "./fuel.js";
import { icuStats, miniStats } from "./readypage.js";
import { readyTier } from "./cards.js";
import { asksFirst, SLEPT } from "./wear.js";
import { scoreText } from "./score.js";
import { roleSport } from "./planpages.js";
import { barHeights, doneLine, tight, weekDays } from "./pageparts.js";
import { adaptedWhy, BAND, dayOff, hourIn, longerToday, momentOf, timeIn, unrated, type Moment } from "./todaypage.js";

/** What a tap posts back. */
export type Send = { do: string } & Record<string, string | number>;
/** A line with one button. */
export interface Offer { text: string; button: string; send: Send }
type Sign = "ride" | "run" | "strength" | "mobility" | "rest" | null;

export interface TodayData {
  state: "plan";
  date: string;
  day: string;
  /** The day's first update is still running: ask /api/v1/status until it's done. */
  updating: number;
  /** New rides or sleep may have come in: ask /api/v1/check once. */
  check: boolean;
  moment: Moment | null;
  ready: {
    title: string;
    text: string;
    score: number | null;
    /** The ring's colour, 1 (worn out) to 5 (fresh). */
    tier: number;
    stats: { id: string; name: string; value: string; unit: string; tone: string }[];
    reasons: { text: string; good: boolean }[];
    updated: string;
    checkin: { feel: number | null; slept: number | null; sick: boolean; feelings: string[]; sleeps: string[] | null };
  };
  /** The day's workout, or null on a day without one (see off). */
  workout: {
    sport: Sign;
    line: string;
    name: string;
    text: string;
    summary: string;
    stats: { value: string; name: string }[];
    graph: GraphData;
    steps: StepLine[];
    about: string;
    fuel: string[];
    done: { line: string; text: string; score: string; note: string } | null;
  } | null;
  off: { sign: Sign; title: string; text: string } | null;
  offers: Offer[];
  /** Finished workouts without a rating. */
  rate: { text: string; day: string; send: Send }[];
  note: { text: string; stale: boolean } | null;
  /** Strength, commutes and everything else today. */
  others: { sign: Sign; name: string; text: string; done: boolean }[];
  week: { title: string; text: string; days: { date: string; day: string; number: number; name: string; text: string; sign: Sign; height: number; zone: number; done: boolean; missed: boolean; today: boolean; past: boolean }[] } | null;
  goal: { name: string; text: string; left: string };
}

export function todayData({ thr, ftp, athlete, trace = null, updating = 0, check = false, gsnap = null, icu = null }: any, plan: any, today: string): TodayData {
  const U = unitsOf(thrOn(thr ?? ftp, plan, today));
  const todays = allSessions(plan).filter((s) => s.date === today);
  const s: any = todays.find((x) => x.status !== "skipped"), w: any = s ? workoutById(s.workoutId) : null;
  const run = w ? w.sport === "run" : isRunGoal(plan.goal), noun = run ? "run" : "ride";
  const r = plan.readiness?.date === today ? plan.readiness : null;
  const snap = gsnap?.date === today ? gsnap : null;
  const ask = asksFirst(r), c = r?.checkin, noBody = !!plan.readiness?.noBody;
  const week = weekOf(plan, today);
  const done = s?.status === "done";
  const nameOf = (id: string) => workoutById(id)?.name || "";

  const ready: TodayData["ready"] = {
    title: r && !ask ? BAND[r.band][0] : "How are you today?",
    text: ask
      ? `Say how you slept and feel, and ${s ? `today's ${noun} follows` : "the coming days follow"}.`
      : !r
        ? ""
        : (w || r.band !== "go" ? BAND[r.band][1] : r.reasons.some((x: any) => x.delta < 0) ? "Good enough to train, but not everything is at its best." : "Nothing is holding you back today.") + (r.form != null && !snap ? ` Form ${Math.round(r.form)}.` : ""),
    score: r && !ask ? r.score : null,
    tier: r ? readyTier(r.score) : 0,
    stats: r ? (snap ? miniStats(snap) : icuStats(icu)).map((x) => ({ id: x.id, name: x.kl, value: x.v, unit: x.u, tone: x.t })) : [],
    reasons: (r?.reasons || []).map((x: any) => ({ text: x.text, good: !(x.delta < 0) })),
    updated: r?.at ? timeIn(r.at, athlete?.timezone) : "",
    checkin: { feel: Number(c?.feel) || null, slept: Number(c?.slept) || null, sick: !!c?.sick, feelings: Object.values(FEELINGS), sleeps: noBody ? Object.values(SLEPT) : null },
  };

  const day = { date: today }, offers: Offer[] = [];
  const fresh = s && freshOffer(plan, s, today), eased = adaptedWhy(plan, todays, today), longer = longerToday(plan, todays, today);
  if (fresh) offers.push({ text: `${fresh.why} Bring back ${fresh.workout.name} (${longDur(fresh.workout.duration)})?`, button: "Bring back", send: { do: "set", ...day, workout: fresh.workout.id } });
  else if (eased && s?.status === "planned") offers.push({ text: `Adjusted from ${eased.was}.${eased.why ? " " + eased.why : ""}`, button: "Bring back", send: { do: "set", ...day, workout: eased.s.original } });
  if (longer) offers.push({ text: `Feeling great? Go longer: ${longer.alt.name} (+${longer.more} min).`, button: "Go longer", send: { do: "set", ...day, workout: longer.alt.id, why: "great" } });

  let workout: TodayData["workout"] = null, off: TodayData["off"] = null;
  if (w) {
    const u = U(w), fuel = fuelFor(w), a = s.actual;
    const changed = s.adapted && s.original && s.original !== s.workoutId;
    const verdict = !r || done || ask ? "" : r.band === "go" ? (changed ? "" : "You're ready for it.") : changed ? "Eased to suit your day." : r.band === "ease" ? "Take it a bit easier." : "Your body asks for rest today.";
    const mine = (week?.sessions || []).filter((x: any) => x.status !== "skipped").sort((x: any, y: any) => x.date.localeCompare(y.date));
    workout = {
      sport: noun,
      line: roleSport(plan, s, w) || "",
      name: w.name,
      summary: summaryLine(w, u),
      text: `${summaryLine(w, u)}. ${verdict}`.trim(),
      stats: [
        { value: longDur(w.duration), name: "Time" },
        ...(w.tss ? [{ value: String(Math.round(w.tss)), name: "TSS" }] : []),
        ...(fuel?.per ? [{ value: fuel.per, name: "Carbs" }] : []),
        ...(mine.length ? [{ value: `${mine.indexOf(s) + 1} of ${mine.length}`, name: `${run ? "Runs" : "Rides"} this week` }] : []),
      ],
      graph: graphData(w.steps, u, done ? trace : null),
      steps: stepLines(w.steps, u, w.sport),
      about: w.about ? aboutFor(w, u) : "",
      fuel: fuel ? [fuel.before, fuel.text].filter((x): x is string => !!x) : [],
      done: done
        ? {
            line: a?.ride?.name && a.ride.name !== w.name ? `Done · ${a.ride.name}` : "Done today",
            text: a ? `${longDur(a.time || 0)} · ${a.load} TSS` : summaryLine(w, u),
            score: scoreText(a?.score),
            note: eased ? `Adjusted from ${eased.was}.${eased.why ? " " + eased.why : ""}` : "",
          }
        : null,
    };
  } else {
    const o = dayOff(plan, today);
    off = { sign: o.sign, title: o.title, text: o.lead };
    const picked = plan.strengthDates?.[today], lifted = o.lifted || gymDone(plan, today);
    if (o.off && o.off.adapted !== "rest-day" && !o.mob?.e.done) offers.push({ text: `Changed your mind?${o.mobility ? ` ${o.offName} comes back.` : ""}`, button: o.mobility ? "Undo" : "Bring it back", send: { do: "unskip", ...day } });
    if (!o.off && !lifted && isWeeklyStrength(plan, today)) offers.push({ text: "No strength today?", button: "Skip", send: { do: "skipstrength", ...day } });
    if (picked && !lifted) offers.push({ text: `Changed your mind?${picked.ride ? ` ${nameOf(picked.ride.workoutId)} comes back.` : ""}`, button: "Undo", send: { do: "unstrength", ...day } });
  }

  const others: TodayData["others"] = [
    ...gymOn(plan, today).map(({ s: g, e }) => ({ sign: g.kind as Sign, name: g.n, text: e.done ? `Done · ${e.done.min} min` : `${kindText(g)} · ${e.min} min`, done: !!e.done })),
    ...sessionsOn(plan, today).map((x: any) => ({
      sign: (x.kind === "ride" ? "ride" : x.kind === "run" ? "run" : x.kind === "gym" ? "strength" : null) as Sign,
      name: String(x.name || "").trim() || (x.kind === "gym" ? "Strength" : x.kind === "run" ? "Run" : x.commute ? "Commute" : x.kind === "ride" ? "Ride" : "Session"),
      text: [longDur(x.time || 0), x.hr ? `HR ${x.hr}` : "", x.load ? `load ${x.load}` : ""].filter(Boolean).join(" · "),
      done: true,
    })),
  ];

  const toGo = daysBetween(today, plan.goal.date);
  const bars = week ? weekDays(plan, week, U) : [], tall = barHeights(bars);
  const threshold = isRunGoal(plan.goal)
    ? athlete?.runPace || athlete?.myPace ? `Threshold ${fmtPace(paceAt(100, athlete.runPace || athlete.myPace))}/km` : ""
    : athlete?.rideBy === "hr" ? (athlete.rideLthr ? `Threshold ${athlete.rideLthr} bpm` : "") : athlete?.ftp ? `FTP ${athlete.ftp} W` : "";
  return {
    state: "plan",
    date: today,
    day: dayLabel(today, { weekday: "long", day: "numeric", month: "long" }),
    updating,
    check,
    moment: s ? momentOf(plan, s, today, hourIn(athlete?.timezone)) : null,
    ready,
    workout,
    off,
    offers,
    rate: [...unrated(plan, today), ...unrated(plan, today, true)].map((x) => ({ text: `How hard was ${nameOf(x.workoutId)}?`, day: x.date === today ? "Today" : x.date === addDays(today, -1) ? "Yesterday" : dayLabel(x.date), send: { do: "rpe", date: x.date } })),
    note: plan.note?.date === today ? { text: plainDates(plan.note.text, today), stale: noteStale(plan, today) } : null,
    others,
    week: week && {
      title: PHASES[week.phase].name + (week.recovery ? " (recovery week)" : ""),
      text: `${longDur(weekTime(week))} · ${weekLoad(week)} TSS${doneLine(week)}`,
      days: bars.map((x, i) => ({
        date: x.d,
        day: dayLabel(x.d, { weekday: "short" }),
        number: Number(x.d.slice(8)),
        name: x.main + (x.more.length ? ` +${x.more.length}` : ""),
        text: x.rest ? "Rest" : x.secs ? tight(x.secs) : "Gym",
        sign: (x.sign || null) as Sign,
        height: x.rest ? 0 : tall[i],
        zone: x.z,
        done: x.done,
        missed: x.missed,
        today: x.d === today,
        past: x.d < today,
      })),
    },
    goal: {
      name: goalName(plan.goal),
      text: [week ? `Week ${week.n} of ${plan.weeks.length}` : today < plan.start ? "Starts soon" : "Plan finished", threshold].filter(Boolean).join(" · "),
      left: toGo > 0 ? `${toGo} ${toGo === 1 ? "day" : "days"} to go` : toGo === 0 ? "Today's the day" : "Done",
    },
  };
}
