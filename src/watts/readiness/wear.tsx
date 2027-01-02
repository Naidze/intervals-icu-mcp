// Riders who don't wear a watch or ring: no sleep, HRV or resting heart rate comes in for them, so their morning check-in
// (how they slept and feel) and their training stand in for it.
//
// Two things say so. The rider's own answer (watts:wear, owner.ts), asked on the first setup form and changed in
// Settings: it decides what the app still asks for (a watch, a Garmin key, last night's data). And what actually came in
// (readiness().noBody, adapt.ts): it decides what the pages show, so a watch bought later simply starts to count. Then Today asks once whether the
// answer still holds (sleepNews, news.tsx).

import { usesGarmin } from "../account/account.js";
import type { Env } from "../../types.js";
import { addDays } from "../../util.js";
import { intervals } from "../../intervals/api.js";
import { withTimeout } from "../timeout.js";
import { FEELINGS } from "../plan/adapt.js";
import { setWears, wearsOf, type Wears } from "../account/owner.js";
import { ActRow } from "../ui/layout.js";

export const CHOICES: [Wears, string, string][] = [
  ["night", "Yes, day and night", "Your sleep and resting heart rate count every morning."],
  ["train", "Only when I train", "Your workouts come in, but no sleep."],
  ["no", "No", "That's fine. A quick check-in each morning does the job."],
];
export const WEAR_WORD: Record<Wears, string> = { night: "Worn at night", train: "Only when training", no: "None" };

export const bodyData = (days: any[]) =>
  (
    [
      ["sleep", "sleepSecs"],
      ["HRV", "hrv"],
      ["resting heart rate", "restingHR"],
    ] as const
  )
    .filter(([, k]) => days.some((d) => Number(d?.[k]) > 0))
    .map(([n]) => n);
/** No night data to wait for or ask about, by the rider's own answer. */
export const noNights = (athlete: any) => athlete?.wears === "train" || athlete?.wears === "no";
/** Neither power nor a heart rate to go by: rides say how they should feel, too. */
export const noNumbers = (athlete: any) => athlete?.wears === "no" && athlete?.hasMeter === false;
/** Whether Intervals.icu's numbers for the day (icuready.ts) hold any sleep, HRV or resting HR; false when there are none at all. */
export const bodyIn = (icu: any) => !!(icu?.sleep || icu?.hrv || icu?.rhr);

/** Whether last night's sleep, or the night before's, came in (icu: icuready.ts). Older nights may be from a watch they no longer wear. */
export const sleepIn = (icu: any) => !!icu?.sleep && icu.sleep.d >= addDays(icu.date, -1);

/** The question, for a form of any page. js: an onchange handler. */
export const WearFields = ({ now, js }: { now: Wears | null; js?: string }) => (
  <div class="opts three">
    {CHOICES.map(([v, title, sub]) => (
      <label class="opt">
        <input type="radio" name="wear" value={v} checked={now === v} required onchange={js} />
        <span>
          <b>{title}</b>
          <small>{sub}</small>
        </span>
      </label>
    ))}
  </div>
);
/** The same as a card of a setup form; nothing when there's nothing to ask (wearQuestion). */
export const WearCard = ({ ask }: { ask: { now: Wears | null } | null }) =>
  ask ? (
    <div class="card">
      <h2 class="first">Do you wear a watch or ring?</h2>
      <p class="note mt-0">
        A sports watch, smart ring or band that tracks your sleep and heart rate. You don't need one.
      </p>
      <WearFields now={ask.now} />
    </div>
  ) : null;

/** Whether a setup form asks, and the answer it starts on: "at night" when the last two weeks have such data. */
export async function wearQuestion(
  { owner, athlete }: any,
  today: string,
  starting: boolean,
): Promise<{ now: Wears | null } | null> {
  if (!owner || !athlete || athlete.wears || usesGarmin(owner)) return null;
  const days = await withTimeout(
    intervals(owner.cred, `/athlete/0/wellness?oldest=${addDays(today, -14)}&newest=${today}`),
    5000,
    "wellness",
  ).catch(() => null);
  if (Array.isArray(days) && bodyData(days).length) return starting ? { now: "night" } : null;
  return { now: null };
}
/** Saves the answer of a form that asked. seen: sleep data comes in as they say so (sleepIn). */
export async function saveWear(env: Env, form: any, seen = false) {
  const v = wearsOf(form.get("wear"));
  if (v) await setWears(env, v, seen && v !== "night");
  return v;
}

export const WEAR_NOTE =
  "Without sleep data, your morning check-in and your training decide how ready you are. If a watch or ring does send data to Intervals.icu, it counts.";
/** Settings: the question, saved as it's tapped. */
export const WearSetting = ({ base, wears, saved }: { base: string; wears: Wears | null; saved: boolean }) => (
  <form method="post" action={`${base}/settings/wear`}>
    {saved ? <p class="ok mt-0">Saved.</p> : null}
    <WearFields now={wears} js="this.form.requestSubmit()" />
    <p class="note mb-0">{WEAR_NOTE}</p>
    <noscript>
      <div class="mt-3">
        <button type="submit">Save</button>
      </div>
    </noscript>
  </form>
);

export const SLEPT: Record<number, string> = { 1: "Badly", 2: "OK", 3: "Well" };
/** "Good, slept well": a check-in in a few words. */
export const checkinWords = (c: any) =>
  c?.sick
    ? "Sick or injured"
    : [c?.feel ? FEELINGS[c.feel] : "", SLEPT[c?.slept] ? `slept ${SLEPT[c.slept].toLowerCase()}` : ""]
        .filter(Boolean)
        .join(", ");
/** Without watch data, nothing says how they are until the check-in, unless training alone already asks for less. */
export const asksFirst = (r: any) => !!r?.noBody && !r.checkin?.feel && !r.checkin?.sick && r.band === "go";

/** The Readiness page's rows for a rider without such data. path: where the button leads; connect: also say how to connect one. */
export function noBodyRows(
  athlete: any,
  r: any,
  hasKey: boolean,
): { rows: { title: string; sub: string; button: string; path: string }[]; connect: boolean } {
  const said = checkinWords(r?.checkin),
    checkin = {
      title: "Morning check-in",
      sub: said || "Not done yet today",
      button: said ? "Change" : "Check in",
      path: "/#checkin",
    };
  if (noNights(athlete))
    return {
      rows: [
        checkin,
        {
          title: "No watch or ring at night",
          sub: "Your check-in and your training set your readiness. Got one now?",
          button: "Change",
          path: "/settings#wear",
        },
      ],
      connect: false,
    };
  if (hasKey || athlete?.wears === "night")
    return {
      rows: [
        checkin,
        {
          title: "No data from your watch yet",
          sub: "Your sleep, HRV and resting heart rate show up here once it sends them to Intervals.icu.",
          button: "Connect",
          path: "/setup#connect",
        },
      ],
      connect: false,
    };
  return {
    rows: [
      checkin,
      {
        title: "Do you wear a watch or ring?",
        sub: "No sleep, HRV or resting heart rate comes in yet. You can do without: your check-in takes its place.",
        button: "Answer",
        path: "/settings#wear",
      },
    ],
    connect: true,
  };
}
export function NoBody({ base, athlete, r, hasKey }: { base: string; athlete: any; r: any; hasKey: boolean }) {
  const { rows, connect } = noBodyRows(athlete, r, hasKey);
  return (
    <>
      {rows.map(({ path, ...x }) => (
        <ActRow {...x} href={base + path} />
      ))}
      {connect ? (
        <p class="note">
          Already wearing one? <a href={`${base}/setup#connect`}>How to connect it</a>
        </p>
      ) : null}
    </>
  );
}
