// Heart rate zones picked in Settings (hrmodels.ts), written to the rider's Intervals.icu Ride and Run settings too,
// so its load, charts and zone targets go by the same zones.
//
// Kept in KV: watts:hrzones (the pick, with `sent`: the zones last written) and watts:hrbefore (the zones each sport
// had before, to put back). Zones the rider has changed in Intervals.icu since are theirs: they become the new
// "before", and going back leaves them alone. Activities already there keep the zones they were analysed with.

import { intervals } from "../../intervals/api.js";
import { ownZones, savedZones } from "./hrmodels.js";
import type { Env } from "../../types.js";

const KEY = "watts:hrzones",
  BEFORE = "watts:hrbefore";
type Zones = { max: number[]; names: string[] };
type BySport = { ride?: Zones | null; run?: Zones | null };
const SPORTS = [
  ["ride", "Ride"],
  ["run", "Run"],
] as const;
const same = (a: any, b: any) => JSON.stringify(a || null) === JSON.stringify(b || null);

export const zonesBefore = (env: Env) => env.USERS.get<BySport>(BEFORE, "json").catch(() => null);

async function put(cred: string, id: any, z: Zones) {
  // recalcHrZones=false: take these numbers as they are. The last one is also the sport's max heart rate there.
  const body = { hr_zones: z.max, ...(z.names.length === z.max.length ? { hr_zone_names: z.names } : {}) };
  const res = await intervals(cred, `/athlete/0/sport-settings/${id}?recalcHrZones=false`, {
    method: "PUT",
    body: JSON.stringify(body),
  }).catch((e) => {
    if (/Intervals\.icu 40[13]/.test(String(e?.message)) || /no longer accepts/.test(String(e?.message)))
      throw Object.assign(new Error("scope"), { scope: true });
    throw e;
  });
  if (Array.isArray(res?.hr_zones) && !same(res.hr_zones.map(Math.round), z.max))
    throw new Error("Intervals.icu kept other zones: " + res.hr_zones.join());
}

async function settings(cred: string) {
  const list = await intervals(cred, "/athlete/0/sport-settings");
  return SPORTS.flatMap(([sport, type]) => {
    const s = (Array.isArray(list) ? list : []).find((x: any) => (x.types || []).includes(type));
    const now: Zones | null =
      Array.isArray(s?.hr_zones) && s.hr_zones.length
        ? { max: s.hr_zones.map(Math.round), names: s.hr_zone_names || [] }
        : null;
    return s ? [{ sport, id: s.id, now }] : [];
  });
}

// All or nothing: when a sport fails, the ones already written get their zones back.
async function writeAll(cred: string, jobs: { id: any; now: Zones | null; to: Zones }[]) {
  const done: typeof jobs = [];
  try {
    for (const j of jobs) {
      done.push(j);
      await put(cred, j.id, j.to);
    }
  } catch (e) {
    for (const j of done)
      if (j.now) await put(cred, j.id, j.now).catch((x) => console.log("zones not put back:", String(x?.message || x)));
    throw e;
  }
}

/** Zones need a max heart rate, and a new Intervals.icu account may have none: then the highest a test reached (max), or
 *  what usually goes with the threshold. It becomes the end of the top zone, which Intervals.icu takes as the max. */
export const withMax = (athlete: any, lthr: number, max: number | null = null) => {
  const guess = Math.min(230, Math.max(max || 0, Math.round(lthr / 0.9)));
  return {
    ...athlete,
    rideMax: athlete?.rideMax || athlete?.runMax || guess,
    runMax: athlete?.runMax || athlete?.rideMax || guess,
  };
};

/** Saves a pick ({ model } or { model, max, ride }) here and in Intervals.icu. Throws ({ scope: true } when the sign-in
 *  doesn't allow changing settings) with nothing changed. */
export async function pushZones(env: Env, cred: string, athlete: any, rec: any) {
  const [list, old, before] = await Promise.all([
    settings(cred),
    env.USERS.get<any>(KEY, "json"),
    env.USERS.get<BySport>(BEFORE, "json"),
  ]);
  const to = { ...athlete, myHr: savedZones(rec) };
  const keep: BySport = { ...before },
    sent: Record<string, number[]> = { ...old?.sent };
  const jobs = [];
  for (const s of list) {
    const own = ownZones(to, s.sport);
    if (!own) continue;
    // Hand-set numbers without a model keep the names the zones have there.
    const names = own.names.length ? own.names : s.now?.max.length === own.max.length ? s.now.names : [];
    if (!same(s.now?.max, old?.sent?.[s.sport])) keep[s.sport] = s.now;
    sent[s.sport] = own.max;
    if (!same(s.now?.max, own.max) || !same(s.now?.names, names))
      jobs.push({ id: s.id, now: s.now, to: { max: own.max, names } });
  }
  if (!Object.keys(sent).length) throw new Error("No Ride or Run settings in Intervals.icu");
  // The old zones are safe before anything is overwritten.
  if (!same(keep, before)) await env.USERS.put(BEFORE, JSON.stringify(keep));
  await writeAll(cred, jobs);
  await env.USERS.put(KEY, JSON.stringify({ ...rec, sent }));
  await env.USERS.delete("watts:athlete").catch(() => null);
}

/** Back to the rider's Intervals.icu zones: puts back the ones there before, unless they were changed there since. */
export async function restoreZones(env: Env, cred: string) {
  const [old, before] = await Promise.all([env.USERS.get<any>(KEY, "json"), env.USERS.get<BySport>(BEFORE, "json")]);
  if (old?.sent && before) {
    const jobs = (await settings(cred)).flatMap((s) => {
      const to = before[s.sport];
      return to && same(s.now?.max, old.sent[s.sport]) ? [{ id: s.id, now: s.now, to }] : [];
    });
    await writeAll(cred, jobs);
  }
  await env.USERS.delete(KEY);
  if (before) await env.USERS.delete(BEFORE);
  await env.USERS.delete("watts:athlete").catch(() => null);
}
