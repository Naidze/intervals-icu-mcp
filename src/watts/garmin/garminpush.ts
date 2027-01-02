// What Garmin sends about connected riders: POST <base>/garmin/push/<GARMIN_PUSH_SECRET>, the one address to enter for
// every type of data in Garmin's endpoint settings (apis.garmin.com/tools/endpoints), delivery "push".
//
// Garmin doesn't sign what it sends, so the secret in the address is the check. A body has one or more lists:
//   { "dailies": [{ "userId": "...", ... }], "sleeps": [...] }
// It wants a 200 within 30 seconds and sends everything again after any other answer, so data is saved first and
// answered for afterwards, and saving the same thing twice changes nothing.
//
// Read by garminsent.ts. Field names: https://apis.garmin.com/tools/apiDocs/wellness-api
// (checked 2026-12-28). Locations are never kept.

import { permissionList } from "../../garmin/connect.js";
import { DATE_RE, timingSafeEqual } from "../../util.js";
import { report } from "../messages/alerts.js";
import { dropGarminData, forgetGarmin, riderOfGarmin, setGarminPermissions, spaceOf } from "./garminlink.js";
import { KEEP_DAYS } from "./garminplan.js";
import { napSeconds } from "../readiness/sleep-debt.js";
import { dayKey } from "./garminsent.js";
import { updateRecord } from "../record.js";
import { readAccount, riderPrefix } from "../account/account.js";
import type { Day, Env } from "../../types.js";

const TTL = { expirationTtl: KEEP_DAYS * 86400 };
// The free plan allows 50 database queries per request, and a change takes two. What's left over comes again: Garmin gets
// an error for it, and by then the first ones are saved and cost nothing.
const MAX_CHANGES = 18;

const num = (v: any) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
/** Garmin says "no data" with a negative number. */
const pos = (v: any) => ((num(v) ?? -1) >= 0 ? v : undefined);
const text = (v: any) => (typeof v === "string" && v ? v.slice(0, 120) : undefined);

type Merge = (old: any) => any;
interface Item {
  day: Day;
  merge: Merge;
}
const day = (x: any, merge: Merge): Item | null =>
  DATE_RE.test(x.calendarDate) && isRecent(Date.parse(x.calendarDate)) ? { day: x.calendarDate, merge } : null;
const isRecent = (ms: number) => Math.abs(Date.now() - ms) < KEEP_DAYS * 86400e3;

// When the watch was recording, from the times it had a heart rate: [[from, to]] in seconds of the day. The heart rate
// itself isn't kept. A watch that stopped in the night shows here (night.ts).
const WORN_GAP = 1800;
function worn(samples: any): [number, number][] | undefined {
  const at = Object.entries(samples || {})
    .filter(([s, v]) => /^\d{1,6}$/.test(s) && (pos(v) || 0) > 0)
    .map(([s]) => Number(s))
    .sort((a, b) => a - b);
  const out: [number, number][] = [];
  for (const s of at) {
    const last = out.at(-1);
    if (last && s - last[1] <= WORN_GAP) last[1] = s;
    else out.push([s, s]);
  }
  return out.length ? out : undefined;
}

// A day's summary is sent again with each sync, longer every time; one that comes late doesn't replace a newer one.
const daily = (x: any) => {
  const now = {
    secs: pos(x.durationInSeconds),
    steps: pos(x.steps),
    restingHR: pos(x.restingHeartRateInBeatsPerMinute) || undefined,
    stressAvg: pos(x.averageStressLevel),
    stressMax: pos(x.maxStressLevel),
    bbCharged: pos(x.bodyBatteryChargedValue),
    bbDrained: pos(x.bodyBatteryDrainedValue),
    start: num(x.startTimeInSeconds),
    off: num(x.startTimeOffsetInSeconds),
    worn: worn(x.timeOffsetHeartRateSamples),
  };
  return day(x, (old) => ((old?.daily?.secs || 0) > (now.secs || 0) ? old : { ...old, daily: now }));
};
// The main sleep of the day: a corrected version of the same one, or a longer one (not a nap).
const sleep = (x: any) => {
  const now = {
    start: num(x.startTimeInSeconds),
    secs: pos(x.durationInSeconds),
    deep: pos(x.deepSleepDurationInSeconds),
    light: pos(x.lightSleepDurationInSeconds),
    rem: pos(x.remSleepInSeconds),
    awake: pos(x.awakeDurationInSeconds),
    score: pos(x.overallSleepScore?.value),
  };
  const nap = napSeconds(x.totalNapDurationInSeconds, x.naps);
  return day(x, (old) => {
    const main =
      old?.sleep && (!now.secs || (old.sleep.start !== now.start && old.sleep.secs > now.secs)) ? old.sleep : now;
    return { ...old, sleep: { ...main, napSecs: nap ?? old?.sleep?.napSecs } };
  });
};
const hrv = (x: any) =>
  day(x, (old) => ({
    ...old,
    hrv: { avg: pos(x.lastNightAvg) || undefined, high: pos(x.lastNight5MinHigh) || undefined },
  }));
// Body Battery comes with the stress readings, sometimes a part of the day at a time. A level every quarter of an hour
// is kept for the graph.
const SLOT = 900;
const stress = (x: any) => {
  const start = num(x.startTimeInSeconds);
  if (start == null) return null;
  type Point = [number, number];
  const samples = (data: unknown): Point[] =>
    Object.entries(data || {}).flatMap(([s, value]): Point[] => {
      const v = pos(value),
        offset = Number(s);
      return v != null && v <= 100 && offset >= 0 && offset <= 86400 ? [[start + offset, v]] : [];
    });
  const points = samples(x.timeOffsetBodyBatteryValues),
    readings = samples(x.timeOffsetStressLevelValues);
  if (!points.length && !readings.length) return null;
  // Retain one reading per quarter hour, even on overlapping and out-of-order pushes.
  const merge = (previous: Point[] = [], incoming: Point[]) => {
    const slots = new Map<number, Point>();
    for (const p of [...previous, ...incoming]) {
      const key = Math.floor(p[0] / SLOT);
      if ((slots.get(key)?.[0] ?? -Infinity) <= p[0]) slots.set(key, p);
    }
    return [...slots.values()].sort((a, b) => a[0] - b[0]);
  };
  return day(x, (old) => {
    const o = old?.stress;
    const next = { ...o };
    if (points.length) {
      const levels = points.map((p) => p[1]);
      next.bbHigh = Math.max(...levels, o?.bbHigh ?? -1);
      next.bbLow = Math.min(...levels, o?.bbLow ?? 999);
      next.off = num(x.startTimeOffsetInSeconds) ?? o?.off ?? 0;
      next.pts = merge(o?.pts, points);
    }
    if (readings.length) next.readings = merge(o?.readings, readings);
    return { ...old, stress: next };
  });
};
const metrics = (x: any) =>
  day(x, (old) => ({ ...old, vo2: { run: pos(x.vo2Max) || undefined, bike: pos(x.vo2MaxCycling) || undefined } }));
const activity = (x: any): Item | null => {
  const id = String(x.activityId ?? ""),
    start = num(x.startTimeInSeconds);
  if (!/^\d{1,20}$/.test(id) || start == null || !isRecent(start * 1000)) return null;
  const now = {
    id,
    name: text(x.activityName),
    type: text(x.activityType),
    startLocal: new Date((start + (num(x.startTimeOffsetInSeconds) || 0)) * 1000).toISOString().slice(0, 19),
    start,
    secs: pos(x.durationInSeconds),
    distance: pos(x.distanceInMeters),
    avgHR: pos(x.averageHeartRateInBeatsPerMinute),
    maxHR: pos(x.maxHeartRateInBeatsPerMinute),
    calories: pos(x.activeKilocalories),
    device: text(x.deviceName),
    manual: x.manual === true || undefined, // the device's name is shown with the data (Garmin's brand rules)
  };
  return { day: now.startLocal.slice(0, 10), merge: (old) => ({ ...old, acts: { ...old?.acts, [id]: now } }) };
};

const READ: Record<string, (x: any) => Item | null> = {
  dailies: daily,
  sleeps: sleep,
  hrv,
  stressDetails: stress,
  userMetrics: metrics,
  activities: activity,
  manuallyUpdatedActivities: activity,
};

type SleepSaved = (space: string, day: Day) => void;
export async function handleGarminPush(
  request: Request,
  env: Env,
  secret: string,
  onSleep?: SleepSaved,
): Promise<Response> {
  if (!env.GARMIN_PUSH_SECRET) return new Response("Not found", { status: 404 });
  const client = request.headers.get("garmin-client-id");
  if (!timingSafeEqual(secret, env.GARMIN_PUSH_SECRET) || (client && client !== env.GARMIN_CLIENT_ID))
    return new Response("Forbidden", { status: 403 });
  const body = await request.json<any>().catch(() => null);
  if (!body || typeof body !== "object") return new Response("Bad request", { status: 400 });
  try {
    return (await take(env, body, onSleep))
      ? Response.json({ ok: true })
      : new Response("Send the rest again", { status: 503 });
  } catch (e) {
    await report(env, "Saving what Garmin sent", e);
    return new Response("Not saved", { status: 500 });
  }
}

/** Save all of it; false when some is left for next time. */
async function take(env: Env, body: any, onSleep?: SleepSaved): Promise<boolean> {
  const list = (name: string): any[] =>
    Array.isArray(body[name]) ? body[name].filter((x: any) => x && typeof x.userId === "string") : [];
  const kinds = Object.keys(READ).map((name) => [name, list(name)] as const);
  const gone = list("deregistrations"),
    changed = list("userPermissionsChange");
  const users = [...new Set([...kinds.flatMap(([, l]) => l), ...gone, ...changed].map((x) => x.userId as string))];
  // Data for someone who isn't connected (any more) is dropped.
  const riders = new Map(
    (await Promise.all(users.map(async (u) => [u, await riderOfGarmin(env, u)] as const))).filter(
      (x): x is readonly [string, string] => !!x[1],
    ),
  );
  // They ended it on Garmin's side: what it sent goes, and so does anything else in this message.
  for (const user of new Set(gone.map((x) => x.userId))) {
    const id = riders.get(user);
    if (id) await forgetGarmin(env, id);
    riders.delete(user);
  }
  for (const x of changed)
    if (riders.has(x.userId)) await setGarminPermissions(env, riders.get(x.userId)!, permissionList(x));

  // Paused: nothing of theirs is read or kept (ending the connection and permissions, above, still count).
  const accounts = await Promise.all(
    [...riders].map(async ([user, id]) => [user, await readAccount(env, id)] as const),
  );
  for (const [user, rec] of accounts) if (rec?.garminLink?.paused) riders.delete(user);

  const sleeps = new Map<string, { space: string; day: Day }>();
  const todo = new Map<string, Merge[]>(); // key -> what to do with it, in order
  for (const [name, items] of kinds) {
    for (const x of items) {
      const id = riders.get(x.userId),
        item = id ? READ[name](x) : null;
      if (!id || !item) continue;
      const space = await spaceOf(env, id),
        key = riderPrefix(space) ? riderPrefix(space) + dayKey(item.day).slice("watts:".length) : dayKey(item.day);
      if (name === "sleeps") sleeps.set(key, { space, day: item.day });
      todo.set(key, [...(todo.get(key) || []), item.merge]);
    }
  }
  const apply = (merges: Merge[]) => (old: any) => merges.reduce((rec, m) => m(rec), old);
  // Read together (one query), and only what's different is saved.
  const now = await Promise.all([...todo.keys()].map((k) => env.USERS.get(k)));
  const news = [...todo].filter(
    ([, merges], i) => JSON.stringify(apply(merges)(now[i] ? JSON.parse(now[i]!) : null)) !== now[i],
  );
  for (const [key, merges] of news.slice(0, MAX_CHANGES)) await updateRecord(env, key, apply(merges), TTL);
  // Someone who disconnected while this was being saved: it goes too.
  if (news.length) {
    for (const [user, id] of riders)
      if ((await riderOfGarmin(env, user)) !== id) await dropGarminData(env, await spaceOf(env, id));
  }
  if (onSleep)
    for (const [key] of news.slice(0, MAX_CHANGES)) {
      const sleep = sleeps.get(key);
      if (sleep) onSleep(sleep.space, sleep.day);
    }
  return news.length <= MAX_CHANGES;
}
