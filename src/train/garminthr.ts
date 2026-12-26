// Offer to copy Garmin's FTP and LTHR into Intervals.icu when they differ, for a rider with their own Garmin key.
//
// Garmin's FTP comes from the rider's latest Garmin-recorded power ride (snap.ftp, see garminFtp), the LTHR from
// Garmin's heart-rate zones (snap.hr.lthr). Intervals.icu's are the Ride settings' (athleteInfo). Updating writes
// the Ride settings' FTP, and the LTHR of every sport that had the ride's old LTHR (Intervals.icu often keeps one
// for all); heart-rate zones stay as they are. "Not now" hides the offer on Today until Garmin's value changes
// again (KV train:thrskip); the Readiness page always shows it while the numbers differ.

import { intervals } from "../intervals/api.js";
import type { Env } from "../types.js";

const SKIP_KEY = "train:thrskip";
export const getThrSkip = (env: Env) => env.USERS.get<any>(SKIP_KEY, "json").catch(() => null);

// [{ key: "ftp"|"lthr", garmin, icu, unit, from }] for each value that differs, leaving out what the rider
// dismissed (when `skip` is given).
export function thresholdOffer(snap: any, athlete: any, skip: any = null) {
  if (!snap || !athlete) return [];
  const out = [];
  const gFtp = snap.ftp?.w, iFtp = athlete.ftp;
  if (gFtp && athlete.hasMeter !== false && gFtp !== iFtp && skip?.ftp !== gFtp) out.push({ key: "ftp", garmin: gFtp, icu: iFtp || null, unit: "W", from: snap.ftp.d || null });
  const gL = snap.hr?.lthr, iL = athlete.rideLthr || athlete.runLthr;
  if (gL && gL !== iL && skip?.lthr !== gL) out.push({ key: "lthr", garmin: gL, icu: iL || null, unit: "bpm", from: null });
  return out;
}

// Write the values to Intervals.icu. Returns "ftp" | "lthr" | "both"; throws { scope: true } when the
// sign-in doesn't allow changing settings.
export async function applyThresholds(cred: string, { ftp = null, lthr = null }: any) {
  const list = await intervals(cred, "/athlete/0/sport-settings");
  const all = Array.isArray(list) ? list : [];
  const ride = all.find((s) => (s.types || []).includes("Ride"));
  if (!ride) throw new Error("No Ride settings in Intervals.icu");
  const put = (s: any, body: any) =>
    intervals(cred, `/athlete/0/sport-settings/${s.id}`, { method: "PUT", body: JSON.stringify(body) }).catch((e) => {
      if (/Intervals\.icu 40[13]/.test(String(e?.message)) || /no longer accepts/.test(String(e?.message))) throw Object.assign(new Error("scope"), { scope: true });
      throw e;
    });
  if (ftp) await put(ride, { ftp });
  if (lthr) {
    const old = ride.lthr;
    const same = all.filter((s) => s.id === ride.id || (old && s.lthr === old));
    for (const s of same) await put(s, { lthr });
  }
  return ftp && lthr ? "both" : ftp ? "ftp" : "lthr";
}

export async function skipThresholds(env: Env, { ftp = null, lthr = null }: any) {
  const prev = (await getThrSkip(env)) || {};
  await env.USERS.put(SKIP_KEY, JSON.stringify({ ...prev, ...(ftp ? { ftp } : {}), ...(lthr ? { lthr } : {}) }), { expirationTtl: 400 * 86400 });
}

