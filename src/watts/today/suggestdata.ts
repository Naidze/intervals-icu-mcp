// Today without a plan as data, for the phone app (api.ts): the day's suggestion and what can be done with it, in the
// words of its page (suggestpage.tsx dailyHome). Every `send` ends up in suggestAction (suggestsend.ts).

import { busyRefresh } from "./todayrules.js";
import type { DailyData, Offer, Send, Sign } from "../phone/apptypes.js";
import { FEELINGS } from "../plan/adapt.js";
import { readyTier } from "../ui/cards.js";
import { dayLabel } from "../days.js";
import type { Kit } from "../strength/exercises.js";
import { fuelFor } from "../workouts/fuel.js";
import { gymById } from "../strength/gym.js";
import { tipCard } from "../strength/gymdata.js";
import { longDur, stepLines, summaryLine } from "../workouts/graph.js";
import { graphData } from "../workouts/graphdata.js";
import { thrAt } from "../place.js";
import { unitsOf } from "../workouts/sport.js";
import { feelLine } from "../workouts/starttest.js";
import type { Pick, Recent, SuggestState } from "./suggest.js";
import { BAND_WORD, doneWords, isDone, KIND_WORD, shareWords } from "./suggestpage.js";
import { storyCard } from "./todaydata.js";
import { asksFirst, noNumbers, SLEPT } from "../readiness/wear.js";
import { aboutFor, stepCount, workoutById } from "../workouts/workouts.js";

const ON_CALENDAR = "On your Intervals.icu calendar for today.";
const tap = (what: string, more: Record<string, string> = {}): Send => ({ do: "suggest", what, ...more });
const to = (text: string, button: string, open: string): Offer => ({ text, button, send: { do: "open" }, open });
const NAME = { ride: "Ride", run: "Run", strength: "Strength", mobility: "Mobility" } as const;

export function dailyData(
  { athlete, thr, ftp, story }: any,
  {
    st,
    pick,
    recent,
    ready,
    gym,
    kit,
    checkin,
  }: {
    st: SuggestState;
    pick: Pick | null;
    recent: Recent;
    ready: any;
    gym: { id: string; why: string } | null;
    kit: Kit[] | null;
    checkin: any;
  },
  today: string,
  message?: DailyData["message"],
): DailyData {
  const ask = asksFirst({ ...ready, checkin }),
    done = isDone(pick, recent, today),
    w = pick?.id && !done ? workoutById(pick.id) : null,
    lift = pick?.gym && !done ? gymById(pick.gym) : null;
  const word = pick?.sport === "run" ? "run" : "ride",
    day = dayLabel(today, { weekday: "long", day: "numeric", month: "long" }),
    tip = gym && gymById(gym.id),
    other = word === "run" ? "ride" : "run";
  const instead = (text: string, signs: ("ride" | "run" | "strength" | "mobility")[]): DailyData["instead"] => ({
    text,
    options: signs.map((sign) => ({ sign: sign as Sign, name: NAME[sign], send: tap(sign) })),
  });
  const onIt = (text: string): Offer[] => (pick?.sent ? [] : [{ text, button: "Send", send: tap("send") }]);
  const sent = pick?.sent ? { sent: ON_CALENDAR } : {};
  const out: DailyData = {
    state: "daily",
    text: "Your daily suggestion needs a newer version of the app.",
    date: today,
    ...(message ? { message } : {}),
    ...(story ? { story: storyCard(story) } : {}),
    head: { sign: "rest", line: day, title: "Rest day", text: pick?.why || "Nothing fits today." },
    workout: null,
    session: null,
    choices: [],
    offers: [{ text: "Feel like moving anyway?", button: "Easy session", send: tap("easy") }],
    instead: null,
    tip:
      tip && st.tipOff !== today
        ? {
            title: w && !lift ? "Also today, if you like" : "If you like",
            card: tipCard({ s: tip, why: gym!.why }, kit),
          }
        : null,
    done: recent.doneToday.map(doneWords),
    ready:
      ready?.hasData || ready?.noBody
        ? {
            title: ask ? "How are you today?" : BAND_WORD[ready.band],
            text: ask
              ? "Say how you slept and feel, and today's suggestion follows."
              : ready.reasons.map((r: any) => r.text).join(" · ") || "Nothing stands out today.",
            score: ask ? null : ready.score,
            tier: readyTier(ready.score),
            stats: [],
            notes: [],
            reasons: [],
            updated: "",
            checkin: {
              feel: Number(checkin?.feel) || null,
              slept: Number(checkin?.slept) || null,
              sick: !!checkin?.sick,
              feelings: Object.values(FEELINGS),
              sleeps: Object.values(SLEPT),
            },
            wait: busyRefresh(true).join("\n"),
          }
        : null,
    ask: ask && !done && !pick?.sent,
    checkin: !!ready?.noBody,
    last: [
      { bold: "Your mix:", ...to(shareWords(st.prefs!), "Change", "/suggest/setup") },
      to("Training for something? A plan builds up to your goal date.", "Set a goal", "/plan/new"),
    ],
  };
  if (done)
    return {
      ...out,
      head: {
        sign: null,
        line: day,
        title: "Done for today",
        text: "Nice work: that's today's session done. Tomorrow's suggestion takes it into account.",
      },
      offers: [],
    };
  if (pick && lift) {
    const was = w ? ` ${w.name} is still here.` : "";
    return {
      ...out,
      ...sent,
      head: {
        sign: lift.kind,
        line: `${lift.kind === "strength" ? "Strength" : "Mobility"} · Instead of your ${word}`,
        title: lift.n,
        text: lift.about || "",
        open: "/workouts/session/" + lift.id,
      },
      session: tipCard(
        { s: lift, why: lift.kind === "strength" ? "Follow it set by set." : "Follow it move by move." },
        kit,
      ),
      offers: [
        ...onIt("Put it on your Intervals.icu calendar for today."),
        to(`Not this one? Pick another ${lift.kind} session.`, "Browse", "/workouts?s=" + lift.kind),
      ],
      instead: instead(`Changed your mind?${was}`, [word, other, lift.kind === "strength" ? "mobility" : "strength"]),
    };
  }
  if (!pick || !w) return out;
  const u = unitsOf(thrAt(thr, pick.place) || ftp)(w),
    fuel = fuelFor(w),
    kind = KIND_WORD[pick.kind],
    at = pick.place || (thr?.rideBy === "hr" ? "out" : "in");
  const [on, off] = thr?.rideIn ? ["Indoors", "Outdoors"] : ["Watts", "Heart rate"],
    swapped = pick.inside && workoutById(pick.inside)?.name;
  return {
    ...out,
    ...sent,
    head: {
      sign: word,
      line: `Suggested ${word} · ${kind}`,
      title: w.name!,
      text: summaryLine(w, u),
      open: "/workouts/" + w.id,
    },
    workout: {
      sport: word,
      summary: summaryLine(w, u),
      graph: graphData(w.steps, u),
      steps: stepLines(w.steps, u, w.sport),
      about: w.about ? aboutFor(w, u) : "",
      fuel: fuel ? [fuel.before, fuel.text].filter((x): x is string => !!x) : [],
      hints: { steps: `${stepCount(w.steps, u)} steps`, fuel: fuel?.per ? `${fuel.per} carbs` : "Drink" },
      stats: [
        ...(ready?.hasData && !ask ? [{ value: String(ready.score), name: "Ready", tone: ready.band }] : []),
        ...(fuel?.per ? [{ value: fuel.per, name: "Carbs" }] : []),
        { value: String(w.tss), name: "TSS" },
        { value: longDur(w.duration!), name: "Time" },
      ],
      feel: noNumbers(athlete) ? feelLine(w) : "",
      why: pick.why,
    },
    choices:
      athlete?.hasMeter !== false && word === "ride"
        ? [
            {
              title: "Watts or heart rate",
              text: `${thr?.rideIn ? (at === "in" ? "On the trainer: steps in watts." : "Outside: steps in bpm.") : "For this ride only."}${swapped ? ` ${swapped} needs power, so this ride takes its place. ${on} brings it back.` : ""}`,
              options: [
                { name: on, on: at === "in", send: tap("place", { at: "in" }) },
                { name: off, on: at === "out", send: tap("place", { at: "out" }) },
              ],
            },
          ]
        : [],
    offers: [
      ...onIt("Put it on your Intervals.icu calendar, so it reaches your watch or trainer app."),
      ...(pick.kind === "hard"
        ? [
            { text: "Not feeling it? An easy session instead.", button: "Easy", send: tap("easy") },
            { text: "Or another hard one.", button: "Another", send: tap("another") },
          ]
        : [{ text: `Not this one? Another ${kind.toLowerCase()} ${word}.`, button: "Another", send: tap("another") }]),
    ],
    instead: instead(`Rather not ${word} today? Do this instead.`, [other, "strength", "mobility"]),
  };
}
/** What the website says about the calendar after a tap. */
export const calendarSaid = (q: URLSearchParams): DailyData["message"] =>
  q.has("err")
    ? { text: "Intervals.icu didn't take it just now. Try again in a minute.", bad: true }
    : q.has("sent")
      ? { text: ON_CALENDAR, bad: false }
      : undefined;
