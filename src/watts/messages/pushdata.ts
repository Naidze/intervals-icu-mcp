// What the coach sends to phones and computers: the switches, for Settings (pushcard.tsx) and for the phone app's
// Notifications screen (api.ts), and what the app does there.

import { apnsReady, isToken } from "./apns.js";
import type { PushData } from "../phone/apptypes.js";
import { fcmReady, isFcmToken } from "./fcm.js";
import { rows } from "./notify.js";
import {
  FIRST_KINDS,
  type Kind,
  type Message,
  MORE_KINDS,
  type Phone,
  type PushRecord,
  REMIND_AT,
  REMIND_HOURS,
  addApp,
  dropDevices,
  isOn,
  loadPush,
  sendAll,
  updatePush,
} from "./push.js";
import type { Env } from "../../types.js";

export const GROUPS: [string, [Kind, string, string][]][] = [
  [
    "Your workouts",
    [
      ["change", "Changed workout", "Your night or a new activity changed today's workout."],
      ["tonight", "Workout reminder", "Today's workout, if it's still open."],
      [
        "done",
        "Workout done",
        "Rides, runs, strength, mobility and other sessions after upload, with a score when available.",
      ],
      ["big", "Big day tomorrow", "The evening before a long or hard workout: what to eat and pack."],
      ["missed", "Missed workout", "The next morning: where it still fits, or let it go."],
    ],
  ],
  [
    "Your body",
    [
      [
        "ready",
        "Morning readiness",
        "Your score, the main reason and today's plan. Without a watch: a nudge to check in.",
      ],
      ["warn", "Take it easy", "Resting heart rate or HRV has been off for three days."],
      ["mob", "Mobility", "About 10 minutes on a rest day or after a hard workout, at most every third day."],
    ],
  ],
  [
    "Goals and progress",
    [
      ["week", "Your week", "Sunday at 7 pm: how it went, what comes next, and a check on next week's availability."],
      ["best", "New best", "A ride with your best power in two months or more."],
      ["mile", "Milestones", "Every 100 hours in a year, 10 workouts in a row, highest fitness."],
      ["event", "Event countdown", "4 weeks, a week and a day before."],
      ["phase", "New training phase", "The day before it starts, and what changes."],
    ],
  ],
];
export const HOURS = Array.from({ length: REMIND_HOURS[1] - REMIND_HOURS[0] + 1 }, (_, i) => REMIND_HOURS[0] + i);
const KINDS = GROUPS.flatMap(([, list]) => list);
export const LIMIT =
  "At most two reminders a day. A finished or changed workout, a new best and Your week can come on top.";

/** What the Settings row says on a device that's on. */
export const kindsOn = (rec: PushRecord) => {
  const n = KINDS.filter(([k]) => isOn(rec, k)).length;
  return n === KINDS.length ? "On" : n ? `${n} of ${KINDS.length} on` : "All off";
};
export const TEST: Message = {
  title: "It works",
  body: rows(
    ["Title", "the news, in a few words"],
    ["Lines", "one fact each, like today's workout"],
    "Tap a message to open its page",
  ),
  path: "/",
  tag: "test",
};

/** Which kinds are on, and the hour of the reminder. */
export const saveKinds = (env: Env, picked: (k: Kind) => boolean, hour: number) =>
  updatePush(env, (r) => {
    const off = FIRST_KINDS.filter((k) => !picked(k)),
      on = MORE_KINDS.filter(picked);
    if (off.length) r.off = off;
    else delete r.off;
    if (on.length) r.on = on;
    else delete r.on;
    if (Number.isInteger(hour) && hour >= REMIND_HOURS[0] && hour <= REMIND_HOURS[1]) r.hour = hour;
  });

// ---------- the phone app ----------

/** This phone: where the app with this sign-in gets its messages. */
const phone = (rec: PushRecord, sid: string | null) => (sid ? rec.subs.find((s) => s.app && s.sid === sid) : undefined);
export const phoneValue = (rec: PushRecord, sid: string | null) => (phone(rec, sid) ? kindsOn(rec) : "Off");

const ready = (env: Env, app: Phone) => (app === "android" ? fcmReady(env) : apnsReady(env));

export async function pushData(env: Env, sid: string | null, app: Phone, message = ""): Promise<PushData> {
  const rec = await loadPush(env);
  return {
    state: "plan",
    on: !!phone(rec, sid),
    ready: ready(env, app),
    message,
    groups: GROUPS.map(([title, list]) => ({
      title,
      rows: list.map(([id, name, text]) => ({
        id,
        name,
        text,
        on: isOn(rec, id),
        ...(id === "tonight" ? { timed: true as const } : {}),
      })),
    })),
    hour: rec.hour ?? REMIND_AT,
    hours: HOURS,
    limit: LIMIT,
    // The website saved to the home screen is another app to the phone.
    twice: rec.subs.some((s) => !s.app && /(^|\.)push\.apple\.com$/.test(new URL(s.endpoint).hostname))
      ? "The website on an Apple device of yours also gets these messages. If that's this phone, turn them off there, or each one comes twice."
      : "",
  };
}

/** A tap on that screen. Null: this server doesn't know it; a text: why it didn't work. */
export async function pushTap(
  env: Env,
  sid: string | null,
  app: Phone,
  o: Record<string, unknown>,
): Promise<PushData | string | null> {
  if (o.do === "on") {
    if (o.platform !== app || !(app === "android" ? isFcmToken : isToken)(o.token) || !sid)
      return "This phone can't get notifications yet.";
    if (!ready(env, app)) return "Notifications in the app aren't set up yet. Try again later.";
    await addApp(env, app, o.token as string, sid);
    return pushData(env, sid, app);
  }
  if (o.do === "off") {
    await dropDevices(env, (s) => !!s.app && s.sid === sid);
    return pushData(env, sid, app);
  }
  if (o.do === "kinds") {
    if (typeof o.on !== "string") return null;
    const on: string[] = o.on.split(",");
    await saveKinds(env, (k) => on.includes(k), Number(o.hour));
    return pushData(env, sid, app);
  }
  if (o.do === "test") {
    const sub = phone(await loadPush(env), sid);
    const [out] = sub ? await sendAll(env, [sub], TEST, { ttl: 300, urgent: true }) : ["gone"];
    if (sub && out === "gone") await dropDevices(env, (s) => s.endpoint === sub.endpoint);
    if (out === "gone") return "This phone had stopped listening. Turn notifications on again.";
    return out === "ok"
      ? pushData(env, sid, app, "Sent. It comes in a few seconds.")
      : "The message didn't get through. Try again in a minute.";
  }
  return null;
}
