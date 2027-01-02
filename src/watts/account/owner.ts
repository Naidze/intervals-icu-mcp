// Whose Intervals.icu account the owner's Watts Next works with: the OWNER_ATHLETE_ID account when that variable is
// set; otherwise the account picked in settings (KV watts:owner = athlete id, or "owner" for the original single-user
// setup). With nothing picked, the original setup's key is used if it exists.

import { loadSleepTarget } from "../readiness/sleep-debt.js";
import { intervals } from "../../intervals/api.js";
import { legacyOwner } from "../../credentials.js";
import { isOwner, readAccount } from "./account.js";
import { listRiders, riderRecord } from "./rider.js";
import { ownTops, ownZones, savedZones } from "../workouts/hrmodels.js";
import { getQuiet, putChanged, steady } from "../kvquiet.js";
import { linksOf } from "./devices.js";
import type { Env } from "../../types.js";

export async function getOwner(env: Env) {
  const fixed = env.OWNER_ATHLETE_ID ? String(env.OWNER_ATHLETE_ID) : "";
  if (fixed) {
    const rec = await riderRecord(env, fixed);
    if (rec) return rec;
  }
  const picked = env.USERS ? await env.USERS.get("watts:owner") : null;
  return picked && picked !== "owner" ? riderRecord(env, picked) : legacyOwner(env);
}

export async function setOwner(env: Env, sub: string) {
  const known =
    sub === "owner" ? legacyOwner(env) : sub && ((await readAccount(env, sub)) || (await env.MCP?.member(sub)));
  if (!known) return false;
  await env.USERS.put("watts:owner", sub);
  await env.USERS.delete("watts:athlete");
  return true;
}

// Accounts to choose from in settings.
export async function ownerChoices(env: Env) {
  const own = legacyOwner(env) ? [{ sub: "owner", name: "Original setup (your own key)" }] : [];
  return [
    ...own,
    ...((await env.MCP?.members().catch(() => [])) || []).map((m) => ({ sub: m.id, name: `${m.name} (${m.id})` })),
  ];
}

// FTP (outdoor ride FTP, else indoor), threshold pace and LTHR for running, name and time zone, refreshed hourly.
// runPace is the threshold pace (m/s) set in Intervals.icu; the rider can also give one in Watts Next settings
// (watts:runpace, see thresholds), for when it isn't set there.
// Kept for a month and read again from Intervals.icu once it's an hour old: with `exec` (a page visit) the page
// uses the cached copy and the new one is fetched after the answer (waitUntil), so a visit never waits for it.
export async function athleteInfo(env: Env, owner: any, exec: any = null) {
  const cached = await getQuiet(env, "watts:athlete", INFO_VOLATILE);
  // v: the shape of the cached info; an older one (cached before running, without LTHR) is read again.
  if (cached?.v === INFO_V) {
    const stale = cached.at && Date.now() - cached.at > INFO_FRESH_MS;
    if (stale && exec?.waitUntil) exec.waitUntil(fetchAthlete(env, owner).catch(() => null));
    if (!stale || exec?.waitUntil) return withMyPace(env, cached);
  }
  // Intervals.icu didn't answer: an hour-old copy is better than none.
  return withMyPace(
    env,
    await fetchAthlete(env, owner).catch((e) => {
      if (cached?.v === INFO_V) return cached;
      throw e;
    }),
  );
}

async function fetchAthlete(env: Env, owner: any) {
  const [a, sports] = await Promise.all([
    intervals(owner.cred, "/athlete/0"),
    intervals(owner.cred, "/athlete/0/sport-settings").catch(() => null),
  ]);
  const ride =
    (Array.isArray(sports) ? sports : a?.sportSettings || []).find((s: any) => (s.types || []).includes("Ride")) || {};
  const list = Array.isArray(sports) ? sports : a?.sportSettings || [];
  const run = list.find((s: any) => (s.types || []).includes("Run")) || {};
  // LTHR from the run settings, else any sport's (Intervals.icu often has one threshold heart rate for all).
  const lthr = run.lthr || ride.lthr || list.find((s: any) => s.lthr > 0)?.lthr || a?.lthr || null;
  const info = {
    id: a?.id || null,
    name: a?.name || owner.name,
    timezone: a?.timezone || "UTC",
    sex: a?.sex || null,
    ftp: ride.ftp || ride.indoor_ftp || null,
    runPace: run.threshold_pace > 0 ? run.threshold_pace : null,
    runLthr: lthr,
    rideLthr: ride.lthr || null,
    runHr: hrZonesOf(run, ride, list),
    rideHr: hrZonesOf(ride, run, list),
    sendsTo: sendsTo(a),
    links: linksOf(a),
    runMax: maxHr(run) || maxHr(list.find(maxHr)),
    rideMax: maxHr(ride) || maxHr(list.find(maxHr)),
    v: INFO_V,
    at: Date.now(),
  };
  // Written only when something in it changed (FTP, zones, ...): the hourly re-read alone only moves `at` (kvquiet.ts).
  // The copy kept a month is written again once a week anyway, so it doesn't expire while nothing changes.
  const old = await env.USERS.get<any>("watts:athlete", "json").catch(() => null);
  const weekOld = !old?.at || Date.now() - old.at > 7 * 86400e3;
  await putChanged(env, "watts:athlete", info, INFO_VOLATILE, old && !weekOld ? steady(old, INFO_VOLATILE) : null, {
    expirationTtl: 30 * 86400,
  });
  return info;
}

/** Read again from Intervals.icu now, for a rider who has just changed something there. */
export const refreshAthlete = async (env: Env, owner: any) => withMyPace(env, await fetchAthlete(env, owner));

// The devices and apps Intervals.icu passes planned workouts on to; null when it doesn't say.
const UPLOADS: Record<string, string> = {
  icu_garmin: "Garmin",
  wahoo: "Wahoo",
  zwift: "Zwift",
  coros: "COROS",
  suunto: "Suunto",
  zepp: "Zepp",
  huawei: "Huawei",
};
function sendsTo(a: any) {
  const known = Object.entries(UPLOADS).filter(([k]) => a && k + "_upload_workouts" in a);
  return known.length ? known.filter(([k]) => a[k + "_upload_workouts"] === true).map(([, n]) => n) : null;
}

const INFO_FRESH_MS = 3600 * 1000;
const INFO_VOLATILE = ["at"];
const INFO_V = 8;
const maxHr = (s: any) => (s?.max_hr > 100 && s.max_hr < 240 ? Math.round(s.max_hr) : null);

// The rider's heart rate zones for a sport: its own settings' zones, else the other's, else any sport's. Intervals.icu
// keeps them as the top bpm of each zone ([157, 166, 175, 185, 190, 196, 205]) with names. Zones made in Garmin
// Connect aren't in the API: Intervals.icu works its zones out from the LTHR and max heart rate set there.
function hrZonesOf(first: any, second: any, list: any) {
  const ok = (s: any) =>
    Array.isArray(s?.hr_zones) &&
    s.hr_zones.length >= 3 &&
    s.hr_zones.every((x: number, i: number, a: number[]) => x > 60 && x < 240 && (!i || x > a[i - 1]));
  const src = [first, second, ...list].find(ok);
  if (!src) return null;
  const x = src,
    types = x.types || [],
    from = types.includes("Run") ? "run" : types.includes("Ride") ? "ride" : "other";
  return {
    max: x.hr_zones.map(Math.round),
    names: Array.isArray(x.hr_zone_names) ? x.hr_zone_names.map((n: any) => String(n || "").slice(0, 30)) : [],
    from,
  };
}

// The threshold pace the rider gave in Watts Next (m/s), kept beside what comes from Intervals.icu.
const MY_PACE = "watts:runpace";
// runBy: "hr" when the rider wants runs set by heart rate (% of LTHR) instead of pace (watts:runby).
const RUN_BY = "watts:runby";
// What rides are set by, and whether the rider has a power meter: { meter, by: "power" | "hr" }. Without a meter it's
// always heart rate. in: only indoors (place.ts), and by says where they mostly ride (power: indoors, hr: outdoors).
// Nothing saved: never asked, so power.
const RIDE_BY = "watts:rideby";
// Heart rate zones the rider picked or set in Watts Next (watts:hrzones, see hrmodels.ts), also written to
// Intervals.icu (hrsync.ts).
const MY_HR = "watts:hrzones";
// Whether the rider wears a watch or ring: "night" (sleep comes in too), "train" (only for workouts) or "no" (wear.tsx).
// Nothing saved: never asked. With SEEN behind it ("no:seen"): said while sleep data came in, so the app doesn't ask
// about that data (sleepNews, news.tsx).
const SEEN = ":seen";
export const WEAR_KEY = "watts:wear";
export type Wears = "night" | "train" | "no";
export const wearsOf = (v: unknown): Wears | null => (v === "night" || v === "train" || v === "no" ? v : null);
const readWears = (env: Env) =>
  env.USERS.get(WEAR_KEY).then(
    (v) => ({ wears: wearsOf(v?.replace(SEEN, "")), wearsSeen: !!v?.endsWith(SEEN) }),
    () => ({ wears: null, wearsSeen: false }),
  );
export const loadWears = (env: Env) => readWears(env).then((x) => x.wears);
export const setWears = (env: Env, v: Wears, seen = false) => env.USERS.put(WEAR_KEY, v + (seen ? SEEN : ""));
async function withMyPace(env: Env, info: any) {
  const [ride, mine, by, hr, worn, sleepTarget] = await Promise.all([
    env.USERS.get<any>(RIDE_BY, "json").catch(() => null),
    env.USERS.get(MY_PACE).catch(() => null),
    env.USERS.get(RUN_BY).catch(() => null),
    env.USERS.get<any>(MY_HR, "json").catch(() => null),
    readWears(env),
    loadSleepTarget(env),
  ]);
  return {
    ...info,
    ...worn,
    sleepTarget,
    myPace: Number(mine) || null,
    rideBy: ride?.by === "hr" ? "hr" : "power",
    hasMeter: ride ? ride.meter !== false : null,
    meterIn: !!ride?.in,
    runBy: by === "hr" ? "hr" : "pace",
    myHr: savedZones(hr),
  };
}
// The zones runs use: the rider's own from Watts Next (with Intervals.icu's zone names, and the LTHR to send them
// as % of LTHR, since Intervals.icu's "Z2 HR" would use its own zones), else Intervals.icu's.
export function runHrZones(athlete: any) {
  const own = ownZones(athlete, "run"),
    icu = athlete?.runHr;
  if (!own) return icu || null;
  // Intervals.icu's Run settings have the same zones: "Z2 HR" means the same there.
  if (icu?.from === "run" && JSON.stringify(icu.max) === JSON.stringify(own.max))
    return { ...icu, names: own.names.length ? own.names : icu.names };
  return {
    max: own.max,
    names: own.max.map((_: any, i: number) => own.names[i] || icu?.names?.[i] || DEFAULT_HR_NAMES[i] || ""),
    from: "watts",
    lthr: athlete?.runLthr || null,
  };
}
/** The zones rides by heart rate use, kept the same way (from "ride": Intervals.icu's Ride settings have them). */
export function rideHrZones(athlete: any) {
  const own = ownZones(athlete, "ride"),
    icu = athlete?.rideHr;
  if (!own) return icu ? { ...icu, lthr: athlete?.rideLthr || null } : null;
  if (icu?.from === "ride" && JSON.stringify(icu.max) === JSON.stringify(own.max))
    return { ...icu, lthr: athlete?.rideLthr || null };
  return { max: own.max, names: own.names, from: "watts", lthr: athlete?.rideLthr || athlete?.runLthr || null };
}
export type RideTargets = { meter: boolean; by: "power" | "hr"; in?: boolean };
export const setRideBy = (env: Env, to: RideTargets) =>
  env.USERS.put(
    RIDE_BY,
    JSON.stringify({ meter: to.meter, by: to.meter ? to.by : "hr", ...(to.meter && to.in ? { in: true } : {}) }),
  );
/** What a form with MeterFields says, or null when it wasn't on the form. */
export function rideByOf(form: any): RideTargets | null {
  const m = form.get("meter");
  if (m === "in") return { meter: true, in: true, by: form.get("rideat") === "out" ? "hr" : "power" };
  if (m !== "yes" && m !== "no") return null;
  return { meter: m === "yes", by: m === "no" || form.get("rideby") === "hr" ? "hr" : "power" };
}
export const DEFAULT_HR_NAMES = [
  "Recovery",
  "Aerobic",
  "Tempo",
  "SubThreshold",
  "SuperThreshold",
  "Aerobic Capacity",
  "Anaerobic",
];
export const setRunBy = (env: Env, by: string) =>
  by === "hr" ? env.USERS.put(RUN_BY, "hr") : env.USERS.delete(RUN_BY);
export const setMyPace = (env: Env, speed: any) =>
  speed ? env.USERS.put(MY_PACE, String(speed)) : env.USERS.delete(MY_PACE);

// The numbers workouts are shown and sent in: { ftp (W), pace (m/s) }. Intervals.icu's threshold pace wins, so a
// change made there is used; the one from Watts Next settings fills in when Intervals.icu has none.
// Heart rate targets need an LTHR in Intervals.icu (it works out the bpm), so without one runs stay on pace.
export const thresholds = (athlete: any) => ({
  ftp: athlete?.ftp || null,
  pace: athlete?.runPace || athlete?.myPace || null,
  lthr: athlete?.runLthr || null,
  runBy: athlete?.runBy === "hr" && athlete?.runLthr ? "hr" : "pace",
  hrZones: runHrZones(athlete),
  rideBy: athlete?.rideBy || "power",
  rideIn: !!athlete?.meterIn,
  rideLthr: athlete?.rideLthr || athlete?.runLthr || null,
  rideHr: rideHrZones(athlete),
  // The rider's own zones for "Time in zones" (null: Intervals.icu's).
  hrTops: ownTops(athlete),
});

// Whose Watts Next a signed-in session opens: { owner, riderId, isOwner, waiting } or null (no longer a member, or
// the owner removed them). waiting: signed in but not approved yet (rider.js).
//   owner:    the rider's record (account.ts, with their Intervals.icu credential); the name is from when there was only one rider
//   riderId:  "" for the owner (their data stays on the original keys), else the athlete id (see rider.js)
// The admin token is always the owner, training with the account picked in settings.
export async function riderFor(session: any, env: Env) {
  if (!session?.athleteId) return { owner: await getOwner(env), riderId: "", isOwner: true };
  // The owner's own sign-in: read once for both.
  const ownerP =
    env.OWNER_ATHLETE_ID && String(session.athleteId) === String(env.OWNER_ATHLETE_ID)
      ? getOwner(env).catch(() => null)
      : null;
  const rec = await riderRecord(env, session.athleteId);
  if (!rec) return null;
  if (await isOwner(rec, env)) return { owner: (await (ownerP || getOwner(env))) || rec, riderId: "", isOwner: true };
  const entry = (await listRiders(env))[String(session.athleteId)];
  if (!entry) return null;
  return { owner: rec, riderId: String(session.athleteId), isOwner: false, waiting: !entry.approved };
}
