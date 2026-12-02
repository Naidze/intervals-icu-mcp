// Looking up a member: from a connector URL token, an OAuth subject, and their optional Garmin key.
//
// Member records (KV user:<sha256(url token)>) hold an Intervals.icu credential: `accessToken` from
// "Connect Intervals.icu" (OAuth, preferred) and/or `apiKey` (a pasted personal API key, the fallback).
// Lookups return the record plus `cred`, the credential to pass to intervals(). `cred` is never stored.

import { garminTokenKey } from "./garmin/api.js";
import { sealSecret, sha256, timingSafeEqual } from "./util.js";

// The credential intervals() takes: the OAuth token when there is one, else the API key.
export const credOf = (rec) => (rec?.accessToken ? { token: rec.accessToken } : rec?.apiKey || null);
const withCred = (rec) => {
  const cred = credOf(rec);
  return cred ? { ...rec, cred } : null;
};
const legacyOwner = (env) => ({ name: "owner", athleteId: null, apiKey: env.INTERVALS_API_KEY, cred: env.INTERVALS_API_KEY, legacy: true });

// Resolve a URL token to a user record { name, athleteId, cred, ... } or null.
export async function resolveUser(token, env) {
  if (env.PATH_TOKEN && env.INTERVALS_API_KEY && timingSafeEqual(token, env.PATH_TOKEN)) return legacyOwner(env);
  if (!env.USERS || !/^[a-f0-9]{48}$/.test(token)) return null;
  const rec = await env.USERS.get("user:" + (await sha256(token)), "json");
  return withCred(rec);
}

const userKey = (user) => (user.athleteId ? String(user.athleteId) : "owner");
export const garminFor = (user) => (user.garminKey ? { apiKey: user.garminKey, athleteId: userKey(user), savedAt: user.garminSavedAt } : null);

// The member an OAuth grant belongs to: "owner" (legacy PATH_TOKEN setup) or an Intervals.icu athlete id.
export async function userForSub(sub, env) {
  if (sub === "owner") return env.PATH_TOKEN && env.INTERVALS_API_KEY ? legacyOwner(env) : null;
  if (!env.USERS) return null;
  const hash = await env.USERS.get("athlete:" + sub);
  const rec = hash ? await env.USERS.get("user:" + hash, "json") : null;
  return withCred(rec);
}

// Is this member the site's owner? Garmin's Personal API is for the owner only (its terms: a key is for its
// owner's own use); other members get Garmin data through Intervals.icu's own Garmin sync.
// The owner is the original single-user setup, OWNER_ATHLETE_ID if set, or the account picked in Watts Next settings.
export async function isOwner(user, env) {
  if (!user) return false;
  if (user.legacy) return true;
  const id = user.athleteId ? String(user.athleteId) : "";
  if (!id) return false;
  if (env.OWNER_ATHLETE_ID) return id === String(env.OWNER_ATHLETE_ID);
  const picked = env.USERS ? await env.USERS.get("train:owner") : null;
  return !!picked && id === String(picked);
}

// Where an athlete's Garmin key is kept: their connector member record (so the connector's Garmin tools and Watts
// Next share one key), else their Watts Next record (train:rider:<id>, for an owner who never joined the connector).
async function garminHome(env, athleteId) {
  const hash = await env.USERS.get("athlete:" + athleteId);
  if (hash && (await env.USERS.get("user:" + hash))) return "user:" + hash;
  const own = "train:rider:" + athleteId;
  return (await env.USERS.get(own)) ? own : null;
}

// Save a Garmin key (already checked with Garmin: `token` is what garminExchange returned) or, with key null, remove
// it. Returns false when the athlete has no record to keep it on.
// wattsOnly: a Watts Next rider's key, kept on their Watts Next record only (the connector's Garmin tools stay the
// owner's).
export async function setGarminKey(env, athleteId, key, token = null, { wattsOnly = false } = {}) {
  const id = String(athleteId || "");
  const own = "train:rider:" + id;
  const home = !id ? null : wattsOnly ? ((await env.USERS.get(own)) ? own : null) : await garminHome(env, id);
  if (!home) return false;
  const rec = await env.USERS.get(home, "json");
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
