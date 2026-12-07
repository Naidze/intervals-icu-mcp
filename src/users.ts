// Looking up a member: from a connector URL token, an OAuth subject, and their optional Garmin key.
//
// Member records (KV user:<sha256(url token)>) hold an Intervals.icu credential: `accessToken` from
// "Connect Intervals.icu" (OAuth, preferred) and/or `apiKey` (a pasted personal API key, the fallback).
// Lookups return the record plus `cred`, the credential to pass to intervals(). `cred` is never stored.

import { garminTokenKey } from "./garmin/api.js";
import { openSecret, sealSecret, sha256, timingSafeEqual } from "./util.js";
import type { Env } from "./types.js";

// The credential intervals() takes: the OAuth token when there is one, else the API key. Both may be stored
// encrypted (sealSecret, with the CREDENTIALS_KEY secret); `cred` is always the plain value, never stored.
export async function credOf(env: Env, rec: any) {
  if (rec?.accessToken) return { token: await openSecret(env, rec.accessToken) };
  return rec?.apiKey ? openSecret(env, rec.apiKey) : null;
}

// Fields holding Intervals.icu or Garmin credentials. Records saved before CREDENTIALS_KEY was set are encrypted the
// first time they're read with it set (one KV write per record).
const SECRET_FIELDS = ["accessToken", "apiKey", "garminKey"];
const isPlain = (v: string) => typeof v === "string" && v && !v.startsWith("enc:");
export async function sealRecord(env: Env, rec: any) {
  const out = { ...rec };
  for (const f of SECRET_FIELDS) if (isPlain(out[f])) out[f] = await sealSecret(env, out[f]);
  return out;
}
async function sealOld(env: Env, kvKey: any, rec: any) {
  if (!env.CREDENTIALS_KEY || !rec || !SECRET_FIELDS.some((f) => isPlain(rec[f]))) return rec;
  const sealed = await sealRecord(env, rec);
  await env.USERS.put(kvKey, JSON.stringify(sealed)).catch(() => null);
  return sealed;
}
export async function withCred(env: Env, rec: any, kvKey: any = null) {
  if (!rec) return null;
  if (kvKey) rec = await sealOld(env, kvKey, rec);
  const cred = await credOf(env, rec).catch(() => null);
  return cred ? { ...rec, cred } : null;
}
const legacyOwner = (env: Env) => ({ name: "owner", athleteId: null, apiKey: env.INTERVALS_API_KEY, cred: env.INTERVALS_API_KEY, legacy: true });

// Resolve a URL token to a user record { name, athleteId, cred, ... } or null.
export async function resolveUser(token: any, env: Env) {
  if (env.PATH_TOKEN && env.INTERVALS_API_KEY && timingSafeEqual(token, env.PATH_TOKEN)) return legacyOwner(env);
  if (!env.USERS || !/^[a-f0-9]{48}$/.test(token)) return null;
  const key = "user:" + (await sha256(token));
  return withCred(env, await env.USERS.get<any>(key, "json"), key);
}

const userKey = (user: any) => (user.athleteId ? String(user.athleteId) : "owner");
export const garminFor = (user: any) => (user.garminKey ? { apiKey: user.garminKey, athleteId: userKey(user), savedAt: user.garminSavedAt } : null);

// The member an OAuth grant belongs to: "owner" (legacy PATH_TOKEN setup) or an Intervals.icu athlete id.
export async function userForSub(sub: string, env: Env) {
  if (sub === "owner") return env.PATH_TOKEN && env.INTERVALS_API_KEY ? legacyOwner(env) : null;
  if (!env.USERS) return null;
  const hash = await env.USERS.get("athlete:" + sub);
  const rec = hash ? await env.USERS.get<any>("user:" + hash, "json") : null;
  return withCred(env, rec, "user:" + hash);
}

// Is this member the site's owner? (Watts Next settings, the account picker, webhooks.)
// The owner is the original single-user setup, OWNER_ATHLETE_ID if set, or the account picked in Watts Next settings.
export async function isOwner(user: any, env: Env) {
  if (!user) return false;
  if (user.legacy) return true;
  const id = user.athleteId ? String(user.athleteId) : "";
  if (!id) return false;
  if (env.OWNER_ATHLETE_ID) return id === String(env.OWNER_ATHLETE_ID);
  const picked = env.USERS ? await env.USERS.get("train:owner") : null;
  return !!picked && id === String(picked);
}

// The Garmin key a connector member's Garmin tools use: only ever the member's own, never anyone else's. Garmin's
// terms say a Personal API key is for its owner's own use, so each member's tools read their own Garmin data with
// their own key. It is on their member record (saved at /garmin, or by the owner in Watts Next) or on their Watts
// Next record train:rider:<athleteId> (saved by a rider in Watts Next Settings), looked up by the member's own
// athlete id. When both hold a key, the newer one wins.
export async function memberGarmin(user: any, env: Env) {
  if (!user) return null;
  const own = garminFor(user);
  const id = user.athleteId ? String(user.athleteId) : "";
  if (!id || !env.USERS) return own;
  const rider = await env.USERS.get<any>("train:rider:" + id, "json").catch(() => null);
  if (!rider?.garminKey || String(rider.athleteId || id) !== id) return own;
  const watts = garminFor({ ...rider, athleteId: id });
  return own && String(own.savedAt || "") >= String(watts!.savedAt || "") ? own : watts;
}

// Where an athlete's Garmin key is kept: their connector member record (so the connector's Garmin tools and Watts
// Next share one key), else their Watts Next record (train:rider:<id>, for an owner who never joined the connector).
async function garminHome(env: Env, athleteId: string) {
  const hash = await env.USERS.get("athlete:" + athleteId);
  if (hash && (await env.USERS.get("user:" + hash))) return "user:" + hash;
  const own = "train:rider:" + athleteId;
  return (await env.USERS.get(own)) ? own : null;
}

// Save a Garmin key (already checked with Garmin: `token` is what garminExchange returned) or, with key null, remove
// it. Returns false when the athlete has no record to keep it on.
// wattsOnly: a Watts Next rider's key, kept on their Watts Next record (the connector finds it there too, see
// memberGarmin).
export async function setGarminKey(env: Env, athleteId: any, key: any, token: any = null, { wattsOnly = false }: any = {}) {
  const id = String(athleteId || "");
  const own = "train:rider:" + id;
  const home = !id ? null : wattsOnly ? ((await env.USERS.get(own)) ? own : null) : await garminHome(env, id);
  if (!home) return false;
  const rec = await env.USERS.get<any>(home, "json");
  if (key) {
    rec.garminKey = await sealSecret(env, key);
    rec.garminSavedAt = new Date().toISOString();
  } else {
    delete rec.garminKey;
    delete rec.garminSavedAt;
  }
  await env.USERS.put(home, JSON.stringify(rec));
  if (key && token) await env.USERS.put(garminTokenKey(id), JSON.stringify({ ...token, forKey: rec.garminSavedAt }));
  else await env.USERS.delete(garminTokenKey(id));
  return true;
}
