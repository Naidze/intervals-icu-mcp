// Garmin as a backup for Intervals.icu, for a rider (or the owner) who signed in at Garmin (garminsent.ts).
//
// Intervals.icu may stop passing on data that came from Garmin (it already does this for Strava): activities then
// come back as stubs without time or load, and wellness days without HRV, sleep or resting HR. Watts Next fills
// those gaps from what Garmin sent; whatever Intervals.icu does return is never overwritten.

import { sentActivities, sentDays } from "./garminsent.js";
import type { Env } from "../../types.js";

// Garmin's daily figures for a date range: { "<date>": { bodyBattery, sleepScore, sleepSecs, restingHR, hrv } }.
// earlyHR: today's resting HR is still from the middle of the night, so it's left out (garminsent.ts).
export const garminDays = async (env: Env, rider: any, oldest: string, newest: string) =>
  rider?.garminLink ? sentDays(env, oldest, newest) : null;

const WELLNESS_FIELDS = ["hrv", "restingHR", "sleepSecs", "sleepScore"];

// Fill missing HRV, resting HR and sleep in Intervals.icu's wellness days (oldest first) from Garmin's.
// Days Intervals.icu has no record for are added. Returns how many values came from Garmin.
export function fillWellness(days: any, garmin: any) {
  if (!garmin) return 0;
  let n = 0;
  for (const [d, g] of Object.entries<any>(garmin)) {
    let day = days.find((x: any) => x.id === d);
    if (!day) days.push((day = { id: d }));
    for (const f of WELLNESS_FIELDS) {
      if (g[f] != null && (day[f] == null || day[f] === 0)) {
        day[f] = g[f];
        n++;
      }
    }
  }
  days.sort((a: any, b: any) => String(a.id).localeCompare(String(b.id)));
  return n;
}

// Did Intervals.icu leave out Garmin's recovery data? Its latest day has none of HRV, resting HR or sleep while
// Garmin has some for that day.
export function wellnessBlanked(days: any, garmin: any) {
  if (!garmin) return false;
  const last = [...days].reverse().find((d) => garmin[d.id]);
  if (!last) return false;
  const has = (o: any) => WELLNESS_FIELDS.some((f) => o[f] != null && o[f] !== 0);
  return !has(last) && has(garmin[last.id]);
}

// An activity Intervals.icu returned without its data (like its Strava stubs): no time and no load.
export const isStub = (a: any) =>
  !!a && (!!a._note || (a.moving_time == null && a.elapsed_time == null && a.icu_training_load == null));

// Garmin's activities for a date range, in the shape Watts Next reads from Intervals.icu.
export const garminActivities = async (env: Env, rider: any, oldest: string, newest: string) =>
  rider?.garminLink ? sentActivities(env, oldest, newest) : null;

const startMs = (a: any) => Date.parse(String(a.start_date_local || "").slice(0, 19) + "Z");
const near = (a: any, b: any) => Math.abs(startMs(a) - startMs(b)) <= 15 * 60e3;

// Intervals.icu's activities with Garmin's filled in: a stub takes the figures of the Garmin activity that started
// within 15 minutes of it (keeping its Intervals.icu id), and Garmin activities Intervals.icu doesn't list at all
// are added. Activities Intervals.icu returned in full are left as they are. Returns a new list.
export function fillActivities(acts: any, garmin: any) {
  const list = Array.isArray(acts) ? acts.map((a) => ({ ...a })) : [];
  if (!Array.isArray(garmin) || !garmin.length) return list;
  const used = new Set();
  for (const a of list) {
    const g = garmin.find((x) => !used.has(x) && near(a, x));
    if (!g) continue;
    used.add(g);
    if (!isStub(a)) continue;
    for (const [k, v] of Object.entries(g)) if (k !== "id" && v != null && (a[k] == null || k === "type")) a[k] = v;
    a.garmin = true;
  }
  for (const g of garmin) if (!used.has(g)) list.push({ ...g });
  return list.sort((a, b) => String(a.start_date_local).localeCompare(String(b.start_date_local)));
}

// Activity ids that only exist on Garmin (no Intervals.icu streams to read).
export const garminOnly = (id: any) => String(id || "").startsWith("garmin-");
