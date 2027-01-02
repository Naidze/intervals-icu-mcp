// Today as data, for the phone app (api.ts). The same rules and words as the page (todaypage.tsx): the app only draws
// what it gets, so a change here reaches every phone without a new version of the app.
//
// Anything the rider can tap comes with `send`: what the app posts back to /api/v1/today as it is (api.ts).

import { dayLabel, daysBetween } from "./days.js";
import { addDays, plainDates } from "../util.js";
import { fmtPace, paceAt, thrFor, unitsOf } from "./sport.js";
import { longDur, summaryLine } from "./graph.js";
import { alsoRow, othersOn, placeChoice, workoutData } from "./workoutdata.js";
import { gymCards, tipCard } from "./gymdata.js";
import { mobilityTip } from "./gymplan.js";
import { canSwitchSport } from "./manage.js";
import { scoreClass, scoreText } from "./score.js";
import type { Offer, Paint, Send, Sign, TodayData } from "./apptypes.js";
import { rideByOn, thrOn } from "./place.js";
import { allSessions, weekOf } from "./planweeks.js";
import { goalName, PHASES, weekLoad, weekTime } from "./plan.js";
import { isRunGoal } from "./methods.js";
import { workoutById } from "./workouts.js";
import { FEELINGS, freshOffer, isStrengthDay, isWeeklyStrength } from "./adapt.js";
import { noteStale, phaseNotes, sleepMessage, waitingForSleep } from "./daily.js";
import { gymDone, gymOn } from "./gym.js";
import { fuelFor } from "./fuel.js";
import { icuStats, miniStats } from "./readypage.js";
import { nightLeftOut, readyTier } from "./cards.js";
import { GARMIN_PART, GARMIN_READY } from "./garmincredit.js";
import { asksFirst, SLEPT } from "./wear.js";
import { focusNote, roleSport } from "./roles.js";
import { barHeights, doneLine, tight, weekDays } from "./pageparts.js";
import { BUSY_DAILY } from "./planpages.js";
import {
  adaptedWhy,
  aiWhy,
  BAND,
  busyRefresh,
  dayOff,
  hourIn,
  longerToday,
  momentOf,
  timeIn,
  unrated,
} from "./todaypage.js";

const WORD = { ride: "Ride", run: "Run", strength: "Strength", mobility: "Mobility" } as const;
/** The tiny graphs' colours (readypage.tsx names their classes). */
export const STAT_PAINT: Record<string, Paint> = { bbs: "z2", hrvs: "accent", rhrs: "err", sts: "ink", lds: "z5" };
const openTo = (path: string): { send: Send; open: string } => ({ send: { do: "open" }, open: path });
/** A finished workout's score and its colour (hi, mid, lo). */
export const scoreOf = (s: any) =>
  s?.status === "done" && s.actual?.score != null
    ? { score: scoreText(s.actual.score), tone: scoreClass(s.actual.score).slice(3) }
    : {};

/** One week as seven bars. */
export function weekData(plan: any, week: any, U: any, today: string): NonNullable<TodayData["week"]> {
  const bars = weekDays(plan, week, U),
    tall = barHeights(bars);
  return {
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
      ...(x.more.length ? { more: x.more.length } : {}),
      ...(x.w ? scoreOf(x.s) : {}),
    })),
  };
}

const r3 = (x: number) => Math.round(x * 1000) / 1000;
/** The year's story, on offer in December and January. */
export const storyCard = (year: number) => ({
  line: "New",
  title: `Your ${year} is ready`,
  text: "Your year as a short story: your biggest day, your steadiest weeks, and what type of athlete you were.",
  button: "Watch it",
  open: `/year/${year}`,
  no: { do: "nostory" },
});

export function todayData(
  {
    thr,
    ftp,
    athlete,
    trace = null,
    liftTrace = null,
    debrief = null,
    kit = null,
    story = 0,
    updating = 0,
    check = false,
    gsnap = null,
    icu = null,
  }: any,
  plan: any,
  today: string,
): TodayData {
  const U = unitsOf(thrOn(thr ?? ftp, plan, today));
  const todays = allSessions(plan).filter((s) => s.date === today);
  const s: any = todays.find((x) => x.status !== "skipped"),
    w: any = s ? workoutById(s.workoutId) : null;
  const run = w ? w.sport === "run" : isRunGoal(plan.goal),
    noun = run ? "run" : "ride";
  const waiting = waitingForSleep(plan, today);
  const r = !waiting && plan.readiness?.date === today ? plan.readiness : null;
  const snap = gsnap?.date === today ? gsnap : null;
  const ask = asksFirst(r),
    c = r?.checkin,
    noBody = !!plan.readiness?.noBody;
  const week = weekOf(plan, today);
  const done = s?.status === "done";
  const nameOf = (id: string) => workoutById(id)?.name || "";

  const ready: TodayData["ready"] = {
    title: r && !ask ? BAND[r.band][0] : "How are you today?",
    text: ask
      ? `Say how you slept and feel, and ${s ? `today's ${noun} follows` : "the coming days follow"}.`
      : !r
        ? ""
        : (w || r.band !== "go"
            ? BAND[r.band][1]
            : r.reasons.some((x: any) => x.delta < 0)
              ? "Good enough to train, but not everything is at its best."
              : "Nothing is holding you back today.") + (r.form != null && !snap ? ` Form ${Math.round(r.form)}.` : ""),
    ...(snap ? { credit: GARMIN_PART } : {}),
    score: r && !ask ? r.score : null,
    tier: r ? readyTier(r.score) : 0,
    stats: r
      ? (snap ? miniStats(snap) : icuStats(icu)).map((x) => ({
          id: x.id,
          name: x.kl,
          value: x.v,
          unit: x.u,
          tone: x.t,
          ...(x.line?.length ? { line: x.line.map((l) => l.map(([a, b]): [number, number] => [r3(a), r3(b)])) } : {}),
          ...(x.cls && STAT_PAINT[x.cls] ? { paint: STAT_PAINT[x.cls] } : {}),
          ...(x.stages ? { stages: x.stages } : {}),
          open: `/readiness#${x.id === "slept" ? "sleep" : x.id}`,
        }))
      : [],
    notes: [nightLeftOut(r), r?.by === "rules-fallback" ? aiWhy(r) : ""].filter(Boolean),
    reasons: (r?.reasons || []).map((x: any) => ({ text: x.text, good: !(x.delta < 0) })),
    updated: r?.at ? timeIn(r.at, athlete?.timezone) : "",
    checkin: {
      feel: Number(c?.feel) || null,
      slept: Number(c?.slept) || null,
      sick: !!c?.sick,
      feelings: Object.values(FEELINGS),
      sleeps: noBody ? Object.values(SLEPT) : null,
      ...(plan.aiDaily ? { wait: BUSY_DAILY.join("\n") } : {}),
    },
    wait: busyRefresh(noBody).join("\n"),
  };

  const day = { date: today },
    offers: Offer[] = [];
  const fresh = s && freshOffer(plan, s, today),
    eased = adaptedWhy(plan, todays, today),
    longer = longerToday(plan, todays, today);
  if (fresh)
    offers.push({
      text: `${fresh.why} Bring back ${fresh.workout.name} (${longDur(fresh.workout.duration)})?`,
      button: "Bring back",
      send: { do: "set", ...day, workout: fresh.workout.id },
    });
  else if (eased && s?.status === "planned")
    offers.push({
      text: `Adjusted from ${eased.was}.${eased.why ? " " + eased.why : ""}`,
      button: "Bring back",
      send: { do: "set", ...day, workout: eased.s.original },
    });
  if (longer)
    offers.push({
      text: `Feeling great? Go longer: ${longer.alt.name} (+${longer.more} min).`,
      button: "Go longer",
      send: { do: "set", ...day, workout: longer.alt.id, why: "great" },
    });

  let workout: TodayData["workout"] = null,
    off: TodayData["off"] = null;
  if (w) {
    const u = unitsOf(thrFor(thrOn(thr ?? ftp, plan, today), s, trace))(w),
      fuel = fuelFor(w),
      a = s.actual;
    const changed = s.adapted && s.original && s.original !== s.workoutId;
    const verdict =
      !r || done || ask
        ? ""
        : r.band === "go"
          ? changed
            ? ""
            : "You're ready for it."
          : changed
            ? "Eased to suit your day."
            : r.band === "ease"
              ? "Take it a bit easier."
              : "Your body asks for rest today.";
    const mine = (week?.sessions || [])
      .filter((x: any) => x.status !== "skipped")
      .sort((x: any, y: any) => x.date.localeCompare(y.date));
    workout = {
      ...workoutData(
        { athlete, thr, trace, debrief },
        plan,
        s,
        w,
        u,
        a?.ride?.name && a.ride.name !== w.name ? `Done · ${a.ride.name}` : "Done today",
        eased ? `Adjusted from ${eased.was}.${eased.why ? " " + eased.why : ""}` : "",
      ),
      line: roleSport(plan, s, w) || "",
      ...(snap && r && !ask ? { credit: GARMIN_READY } : {}),
      text: `${summaryLine(w, u)}. ${verdict}`.trim(),
      stats: [
        ...(r && !ask
          ? [{ value: String(r.score), name: "Ready", tone: r.band }]
          : [{ value: longDur(w.duration), name: "Time" }]),
        ...(fuel?.per ? [{ value: fuel.per, name: "Carbs" }] : []),
        ...(w.tss ? [{ value: String(Math.round(w.tss)), name: "TSS" }] : []),
        ...(mine.length
          ? [{ value: `${mine.indexOf(s) + 1} of ${mine.length}`, name: `${run ? "Runs" : "Rides"} this week` }]
          : []),
      ],
    };
  } else {
    const o = dayOff(plan, today);
    off = { sign: o.sign, title: o.title, text: o.lead };
    const picked = plan.strengthDates?.[today],
      lifted = o.lifted || gymDone(plan, today);
    if (o.off && o.off.adapted !== "rest-day" && !o.mob?.e.done)
      offers.push({
        text: `Changed your mind?${o.mobility ? ` ${o.offName} comes back.` : ""}`,
        button: o.mobility ? "Undo" : "Bring it back",
        send: { do: "unskip", ...day },
      });
    if (!o.off && !lifted && isWeeklyStrength(plan, today))
      offers.push({ text: "No strength today?", button: "Skip", send: { do: "skipstrength", ...day } });
    if (picked && !lifted)
      offers.push({
        text: `Changed your mind?${picked.ride ? ` ${nameOf(picked.ride.workoutId)} comes back.` : ""}`,
        button: "Undo",
        send: { do: "unstrength", ...day },
      });
  }

  // Mobility in the workout's place, or strength, without a session to follow; a test that needn't be done.
  if (off) {
    const o = dayOff(plan, today),
      lifted = o.lifted || gymDone(plan, today);
    if (o.mobility && !o.mob?.e.done)
      offers.push({
        text: o.mob ? "Not this one? Pick another mobility session." : "Pick a mobility session to follow.",
        button: "Browse",
        ...openTo(`/workouts?s=mobility&for=${today}`),
      });
    if (o.strength && !lifted && !gymOn(plan, today).some((x) => x.s.kind === "strength"))
      offers.push({
        text: "Want a session to follow? Your own coach's needs nothing here.",
        button: "Browse",
        ...openTo(`/workouts?s=strength&for=${today}`),
      });
  }
  if (s?.start && !done)
    offers.unshift({
      text: "Already know your numbers, or not up for it? What was planned here comes back.",
      button: "Skip the test",
      send: { do: "skiptest" },
    });

  const open = s?.status === "planned",
    byHr = open && !run && rideByOn(plan, today) === "hr",
    swaps: ("ride" | "run" | "strength" | "mobility")[] = open
      ? [
          ...(canSwitchSport(s) ? ([run ? "ride" : "run"] as const) : []),
          ...(isStrengthDay(plan, today) ? [] : (["strength"] as const)),
          "mobility",
        ]
      : [];
  const tip = updating ? null : mobilityTip(plan, today, kit);

  const toGo = daysBetween(today, plan.goal.date);
  const threshold = isRunGoal(plan.goal)
    ? athlete?.runPace || athlete?.myPace
      ? `Threshold ${fmtPace(paceAt(100, athlete.runPace || athlete.myPace))}/km`
      : ""
    : athlete?.rideBy === "hr"
      ? athlete.rideLthr
        ? `Threshold ${athlete.rideLthr} bpm`
        : ""
      : athlete?.ftp
        ? `FTP ${athlete.ftp} W`
        : "";
  return {
    state: "plan",
    date: today,
    day: dayLabel(today, { weekday: "long", day: "numeric", month: "long" }),
    updating,
    check,
    ...(workout && !waiting && plan.note?.date === today
      ? { notesByMoment: phaseNotes(plan, today, done ? focusNote(plan, s) : "") }
      : {}),
    moment: s ? momentOf(plan, s, today, hourIn(athlete?.timezone)) : null,
    ready,
    workout,
    off,
    offers,
    rate: [...unrated(plan, today), ...unrated(plan, today, true)].map((x) => ({
      text: `How hard was ${nameOf(x.workoutId)}?`,
      day: x.date === today ? "Today" : x.date === addDays(today, -1) ? "Yesterday" : dayLabel(x.date),
      send: { do: "rpe", date: x.date },
    })),
    note: waiting
      ? { text: sleepMessage, stale: false, waiting: true }
      : noteStale(plan, today)
        ? { text: "Coach is reviewing your updated plan…", stale: true }
        : plan.note?.date === today
          ? {
              text: [plainDates(plan.note.text, today), done && focusNote(plan, s)].filter(Boolean).join(" "),
              stale: false,
            }
          : null,
    others: othersOn({ thr, traces: liftTrace }, plan, today),
    // A ride that could count for the open workout is shown, and so is the session of a day without one; the rest stays folded.
    also: alsoRow(plan, today, (x) => (s ? !done && x.kind === "ride" && !x.commute : !x.commute)),
    gym: gymCards(plan, today, today),
    tip: tip && tipCard(tip, kit),
    thresholds: null, // the app shows an offer when there is one; there was with a Garmin key
    choices: open && !run && plan.rideIn ? [placeChoice(plan, s)] : [],
    after: [
      ...(done && s.actual
        ? [
            {
              text: "Post it to your story, on a photo or as a sticker.",
              button: "Share",
              ...openTo(`/share/${today}?back=today`),
            },
          ]
        : []),
      ...(done && s.actual?.ids?.length
        ? [
            {
              text: `Not this workout? Keep it as an extra ${noun}.`,
              button: "Remove from plan",
              send: { do: "unmatch", ...day },
            },
          ]
        : []),
    ],
    change: open
      ? run || plan.rideIn || athlete?.hasMeter === false
        ? "Move it to another day, swap it or make it shorter."
        : `Move it, swap it, make it shorter or ride it by ${byHr ? "watts" : "heart rate"}.`
      : "",
    instead: open
      ? {
          text: `Rather not ${noun} today? Do this instead.`,
          options: swaps.map((x) => ({ sign: x, name: WORD[x], send: { do: x, ...day } })),
        }
      : null,
    story: story ? storyCard(story) : null,
    week: week ? weekData(plan, week, U, today) : null,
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
