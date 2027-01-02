// Today as data, for the phone app (api.ts). The rules and words are the page's own (todayrules.ts): the app only draws
// what it gets, so a change here reaches every phone without a new version of the app.
//
// Anything the rider can tap comes with `send`: what the app posts back to /api/v1/today as it is (api.ts).

import { dayLabel } from "../days.js";
import { addDays, plainDates } from "../../util.js";
import { longDur } from "../workouts/graph.js";
import { alsoRow, othersOn, placeChoice, workoutData } from "../workouts/workoutdata.js";
import { gymCards, tipCard } from "../strength/gymdata.js";
import { mobilityTip } from "../strength/gymplan.js";
import { scoreClass, scoreText } from "../workouts/score.js";
import type { Offer, Paint, Send, Sign, TodayData } from "../phone/apptypes.js";
import { PHASES, weekLoad, weekTime } from "../plan/plan.js";
import { workoutById } from "../workouts/workouts.js";
import { FEELINGS } from "../plan/adapt.js";
import { noteStale, phaseNotes, sleepMessage } from "./daily.js";
import { icuStats, miniStats } from "../readiness/readypage.js";
import { nightLeftOut, readyTier } from "../ui/cards.js";
import { GARMIN_PART, GARMIN_READY } from "../garmin/garmincredit.js";
import { SLEPT } from "../readiness/wear.js";
import { barHeights, doneLine, tight, weekDays } from "../ui/pageparts.js";
import { BUSY_DAILY } from "../plan/planpages.js";
import { aiWhy, busyRefresh, hourIn, momentOf, timeIn, todayRules, type TodayOffer, unrated } from "./todayrules.js";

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
  const t = todayRules({ thr, ftp, athlete, gsnap, trace }, plan, today),
    { s, w, run, done, waiting, r, snap, ask, week, noBody } = t,
    c = r?.checkin;

  const ready: TodayData["ready"] = {
    ...t.ready,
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

  const words = t.workout,
    eased = words?.offers.eased;
  // The website shows these in several places; the app has them in one list.
  const offers = (
    words
      ? [words.offers.skipTest, words.offers.fresh || (s.status === "planned" ? eased : null), words.offers.longer]
      : Object.values(t.off!.offers)
  )
    .filter((x) => !!x)
    .map(({ bold: _, ...offer }: TodayOffer): Offer => offer);
  const workout: TodayData["workout"] = words && {
    ...workoutData({ athlete, thr, trace, debrief }, plan, s, w, t.u, words.doneLine, eased?.text || ""),
    line: words.role,
    ...(snap && r && !ask ? { credit: GARMIN_READY } : {}),
    text: words.text,
    stats: [...(r && !ask ? [] : [{ value: longDur(w.duration), name: "Time" }]), ...words.stats],
  };

  const open = s?.status === "planned",
    tip = updating ? null : mobilityTip(plan, today, kit);

  return {
    state: "plan",
    date: today,
    day: t.date,
    updating,
    check,
    ...(workout && !waiting && plan.note?.date === today
      ? { notesByMoment: phaseNotes(plan, today, t.completion) }
      : {}),
    moment: s ? momentOf(plan, s, today, hourIn(athlete?.timezone)) : null,
    ready,
    workout,
    off: t.off && { sign: t.off.sign, title: t.off.title, text: t.off.lead },
    offers,
    rate: [...unrated(plan, today), ...unrated(plan, today, true)].map((x) => ({
      text: `How hard was ${workoutById(x.workoutId)?.name}?`,
      day: x.date === today ? "Today" : x.date === addDays(today, -1) ? "Yesterday" : dayLabel(x.date),
      send: { do: "rpe", date: x.date },
    })),
    note: waiting
      ? { text: sleepMessage, stale: false, waiting: true }
      : noteStale(plan, today)
        ? { text: "Coach is reviewing your updated plan…", stale: true }
        : plan.note?.date === today
          ? {
              text: [plainDates(plan.note.text, today), t.completion].filter(Boolean).join(" "),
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
              text: `Not this workout? Keep it as an extra ${t.noun}.`,
              button: "Remove from plan",
              send: { do: "unmatch", date: today },
            },
          ]
        : []),
    ],
    change: open ? words!.change : "",
    instead: open
      ? {
          text: words!.instead.text,
          options: words!.instead.signs.map((x) => ({ sign: x, name: WORD[x], send: { do: x, date: today } })),
        }
      : null,
    story: story ? storyCard(story) : null,
    week: week ? weekData(plan, week, t.U, today) : null,
    goal: t.goal,
  };
}
