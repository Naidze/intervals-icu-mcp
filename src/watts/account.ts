// Watts Next's own record of a rider's access, the owner's included: watts:rider:<athleteId> = { name, athleteId,
// accessToken (or apiKey), scope, savedAt, garminKey, garminSavedAt, anthropicKey, ... }, credentials encrypted.
// Separate from the connector's member records (src/users.ts): a Garmin key saved here is used only by Watts Next.

import { sealRecord, withGarminKey } from "../credentials.js";
import { sealSecret } from "../util.js";
import { updateRecord } from "./record.js";
import type { Env } from "../types.js";

export const accountKey = (athleteId: any) => "watts:rider:" + athleteId;
// Where a rider's own records live; "" for the owner (the original keys).
export const riderPrefix = (riderId: any) => (riderId == null || riderId === "" ? "" : `watts:u:${riderId}:`);
export const readAccount = (env: Env, athleteId: any) => env.USERS.get<any>(accountKey(athleteId), "json");

/** Change a rider's record (record.ts). Undefined when they have none, or `change` returned that. */
export const updateAccount = (env: Env, athleteId: any, change: (rec: any) => any) => updateRecord<any>(env, accountKey(athleteId), (rec) => (rec ? change(rec) : undefined));

// Is this rider Watts Next's owner? The owner is the original single-user setup, OWNER_ATHLETE_ID if set, or the
// account picked in Settings.
export async function isOwner(user: any, env: Env) {
  if (!user) return false;
  if (user.legacy) return true;
  const id = user.athleteId ? String(user.athleteId) : "";
  if (!id) return false;
  if (env.OWNER_ATHLETE_ID) return id === String(env.OWNER_ATHLETE_ID);
  const picked = env.USERS ? await env.USERS.get("watts:owner") : null;
  return !!picked && id === String(picked);
}

// Save a fresh Intervals.icu token on a rider's record, if they have one. Sign-ins go through tokenRenewed
// below, or come from the connector (src/bridge/watts.ts).
export async function saveAccountToken(env: Env, athleteId: any, accessToken: any, scope = "") {
  if (!athleteId) return;
  const token = await sealSecret(env, accessToken);
  await updateAccount(env, athleteId, async (rec) => ({ ...(await sealRecord(env, rec)), accessToken: token, scope, savedAt: new Date().toISOString() }));
}

// Someone signed in with Intervals.icu here: the new token is for the connector too, if they're a member there.
export async function tokenRenewed(env: Env, athleteId: any, accessToken: any, scope = "") {
  await Promise.all([
    saveAccountToken(env, athleteId, accessToken, scope),
    env.MCP?.signedIn(String(athleteId), accessToken, scope).catch((e: any) => console.log("the connector didn't get the new token:", String(e?.message || e))),
  ]);
}

// The rider's Garmin key, for garminGet. Its 24-hour token is cached apart from the connector's, so different keys on
// the two sides don't push each other's token out.
const tokenKey = (athleteId: any) => "watts_garmin_token:" + athleteId;
export const forgetGarminToken = (env: Env, athleteId: any) => env.USERS.delete(tokenKey(athleteId));
export function garminFor(rider: any) {
  if (!rider?.garminKey) return null;
  const athleteId = rider.athleteId ? String(rider.athleteId) : "owner";
  return { apiKey: rider.garminKey, athleteId, savedAt: rider.garminSavedAt, tokenKey: tokenKey(athleteId) };
}

/** Whether Garmin's numbers can be there: a key, or signed in at Garmin (garminlink.ts). */
export const usesGarmin = (rider: any) => !!(rider?.garminKey || rider?.garminLink);

// Save a rider's Garmin key (already checked with Garmin: `token` is what garminExchange returned) or, with key null,
// remove it. Returns false when the rider has no record to keep it on.
export async function setGarminKey(env: Env, athleteId: any, key: any, token: any = null) {
  const rec = athleteId ? await updateAccount(env, athleteId, (old) => withGarminKey(env, old, key)) : undefined;
  if (!rec) return false;
  if (key && token) await env.USERS.put(tokenKey(athleteId), JSON.stringify({ ...token, forKey: rec.garminSavedAt }));
  else await forgetGarminToken(env, athleteId);
  return true;
}
