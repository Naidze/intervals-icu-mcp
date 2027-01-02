// Apple Health, from the iPhone app: how long the rider slept, HRV and resting heart rate for each of the last 28 days
// (app/lib/health.ts reads them and works out the nights). Off until the rider connects it in the app's Settings.
//
// A number comes from one place at a time: Garmin or Intervals.icu as long as either has had it in the last week, else
// Apple Health, and then for all 28 days. Its HRV is measured another way (SDNN, not RMSSD), and its resting heart rate over
// the whole day, so a norm made of both would mean nothing.

import { addDays } from "../util.js";
import type { HealthData } from "./apptypes.js";
import { garminDays } from "./garminfill.js";
import { intervals } from "../intervals/api.js";
import { withTimeout } from "./timeout.js";
import type { Day, Env } from "../types.js";

const KEY = "watts:apple",
  DAYS = 28,
  WEEK = 7;
/** s: seconds asleep, h: HRV in ms, r: resting heart rate. */
export interface Night {
  s?: number;
  h?: number;
  r?: number;
}
export interface Apple {
  at: string;
  nights: Record<Day, Night>;
}
// Its field in Intervals.icu's wellness days, its name, and what can be true.
const SIGNALS = [
  ["s", "sleepSecs", "Sleep", 1800, 57600],
  ["h", "hrv", "HRV", 1, 300],
  ["r", "restingHR", "Resting heart rate", 25, 150],
] as const;
export type Signal = (typeof SIGNALS)[number][0];

/** Null when it isn't connected. */
export const loadApple = (env: Env) => env.USERS.get<Apple>(KEY, "json").catch(() => null);
/** Also the daily numbers made with it (icuready.ts). */
export const forgetApple = (env: Env, today: Day) =>
  Promise.all([
    env.USERS.delete(KEY),
    ...Array.from({ length: 15 }, (_, i) => env.USERS.delete("watts:icu:" + addDays(today, -i))),
  ]);

/** What the app sent, without days or numbers that can't be; null when it isn't a list of nights at all. */
function clean(sent: unknown, today: Day): Record<Day, Night> | null {
  if (!sent || typeof sent !== "object" || Array.isArray(sent)) return null;
  const out: Record<Day, Night> = {};
  for (const [d, n] of Object.entries(sent as Record<string, any>).slice(0, 60)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || d < addDays(today, -DAYS) || d > addDays(today, 1)) continue;
    const night: Night = {};
    for (const [k, , , least, most] of SIGNALS)
      if (typeof n?.[k] === "number" && n[k] >= least && n[k] <= most) night[k] = Math.round(n[k] * 10) / 10;
    if (Object.keys(night).length) out[d] = night;
  }
  return out;
}
/** Keeps the nights the app read: all it has, so what the rider deleted in Apple Health goes here too. Null: not a list. */
export async function saveNights(env: Env, sent: unknown, today: Day): Promise<{ apple: Apple; news: boolean } | null> {
  const nights = clean(sent, today);
  if (!nights) return null;
  const was = await loadApple(env),
    sort = (x: Apple["nights"] | undefined) =>
      JSON.stringify(
        Object.entries(x || {})
          .sort(([a], [b]) => (a < b ? -1 : 1))
          .map(([d, n]) => [d, n.s, n.h, n.r]),
      );
  if (was && sort(was.nights) === sort(nights)) return { apple: was, news: false };
  const apple = { at: new Date().toISOString(), nights };
  await env.USERS.put(KEY, JSON.stringify(apple));
  return { apple, news: !!(nights[today]?.s || nights[today]?.h) && !(was?.nights[today]?.s || was?.nights[today]?.h) };
}

const some = (days: any[], field: string, today: Day) =>
  days.some((x) => x?.id > addDays(today, -WEEK) && x.id <= today && x[field] > 0);
/** Which numbers Apple Health gives: those neither Garmin nor Intervals.icu (days, Garmin's filled in) had this week. */
export const fromApple = (days: any[], apple: Apple | null, today: Day): Signal[] =>
  apple
    ? SIGNALS.filter(
        ([k, field]) =>
          !some(days, field, today) &&
          Object.entries(apple.nights).some(([d, n]) => d > addDays(today, -WEEK) && d <= today && n[k]),
      ).map(([k]) => k)
    : [];

/** Puts them in the wellness days (oldest first), and answers which. */
export function fillApple(days: any[], apple: Apple | null, today: Day): Signal[] {
  const used = fromApple(days, apple, today);
  for (const [k, field] of SIGNALS) {
    if (!used.includes(k)) continue;
    for (const x of days) {
      delete x[field];
      if (k === "s") delete x.sleepScore;
    }
    for (const [d, n] of Object.entries(apple!.nights)) {
      if (!n[k] || d > today) continue;
      let day = days.find((x) => x.id === d);
      if (!day) days.push((day = { id: d }));
      day[field] = n[k];
    }
  }
  days.sort((a, b) => String(a.id).localeCompare(String(b.id)));
  return used;
}

const and = (l: string[]) => (l.length > 1 ? `${l.slice(0, -1).join(", ")} and ${l.at(-1)}` : l[0] || "");
/** "Your sleep and HRV come from Apple Health." for the Readiness page. */
export const appleWords = (used: Signal[] | undefined) => {
  if (!used?.length) return "";
  const names = SIGNALS.filter(([k]) => used.includes(k)).map(([k, , name]) => (k === "h" ? name : name.toLowerCase()));
  return `Your ${and(names)} ${names.length > 1 ? "come" : "comes"} from Apple Health.${used.includes("h") ? " Its HRV is measured another way, so it can't be compared with a Garmin's." : ""}`;
};

// ---------- the app's screen ----------
export const appleValue = (apple: Apple | null) =>
  apple ? { value: "Connected", tone: "good" as const } : { value: "Not connected" };
const TEXT: Record<Signal, string> = {
  s: "How long you slept each night.",
  h: "From your sleep only.",
  r: "One number a day.",
};
const hm = (s: number) => `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`;
const value = (k: Signal, n: number) =>
  k === "s" ? hm(n) : k === "h" ? `${Math.round(n)} ms` : `${Math.round(n)} bpm`;

export async function healthData({ env, owner }: any, today: Day, message = ""): Promise<HealthData> {
  const apple = await loadApple(env),
    from = addDays(today, -WEEK + 1);
  let days: any[] | null = null;
  if (apple && owner) {
    const [icu, garmin] = await Promise.all([
      withTimeout(intervals(owner.cred, `/athlete/0/wellness?oldest=${from}&newest=${today}`), 6000, "wellness").catch(
        () => null,
      ),
      withTimeout(garminDays(env, owner, from, today), 6000, "data").catch(() => null),
    ]);
    if (Array.isArray(icu)) days = [...icu, ...Object.entries<any>(garmin || {}).map(([id, g]) => ({ id, ...g }))];
  }
  const used = days ? fromApple(days, apple, today) : [],
    nights = Object.entries(apple?.nights || {}).sort(([a], [b]) => (a < b ? 1 : -1));
  return {
    state: "plan",
    on: !!apple,
    message,
    title: "Apple Health",
    text: "Your sleep, HRV and resting heart rate, from an Apple Watch or anything else that saves them in Apple Health.",
    rows: SIGNALS.map(([k, field, name]) => {
      const last = nights.find(([, n]) => n[k]);
      const state = !apple
        ? TEXT[k]
        : used.includes(k)
          ? "Counts in your readiness."
          : days && some(days, field, today)
            ? "Garmin or Intervals.icu has it, so that one counts."
            : last
              ? "Nothing new this week."
              : "Nothing in Apple Health yet.";
      return { name, text: state, ...(last ? { value: value(k, last[1][k]!) } : {}) };
    }),
    // What the rider agrees to by pressing Connect.
    agree:
      "Watts Next reads only these three, and never writes to Apple Health. They're kept for 28 days to work out your readiness and adjust your plan. The coach's AI sees them too: it runs at Cloudflare, or at Anthropic if you added your own key. They're never sold or used for ads.",
    ...(apple && !nights.length
      ? {
          empty:
            "Nothing came in. If you turned these off for Watts Next, turn them on in the Health app: your picture, Apps, Watts Next.",
        }
      : {}),
    when: "Read when you open the app, so open it in the morning before your workout.",
    off: "Turning it off deletes what came from Apple Health here.",
  };
}
