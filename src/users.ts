// Connector members: looking one up from an OAuth subject, their Intervals.icu access and their optional Garmin key.
// Member records are KV user:<hash>, found via athlete:<id>. Watts Next keeps its own (src/train/account.ts); what
// the two still have to tell each other is in src/bridge.ts.

import { legacyOwner, sealRecord, withCred, withGarminKey } from "./credentials.js";
import { garminTokenKey } from "./garmin/api.js";
import { sealSecret } from "./util.js";
import type { Env } from "./types.js";

// A member's record as stored, and the KV key it's under; null when the athlete isn't a member.
export async function findMember(env: Env, athleteId: any): Promise<{ key: string; rec: any } | null> {
  const hash = athleteId && env.USERS ? await env.USERS.get("athlete:" + athleteId) : null;
  const rec = hash ? await env.USERS.get<any>("user:" + hash, "json") : null;
  return rec ? { key: "user:" + hash, rec } : null;
}

// The member an OAuth grant belongs to: "owner" (legacy PATH_TOKEN setup) or an Intervals.icu athlete id.
export async function userForSub(sub: string, env: Env) {
  if (sub === "owner") return legacyOwner(env);
  const m = await findMember(env, sub);
  return m && withCred(env, m.rec, m.key);
}

// Save a fresh token on a member's record. Returns false when the athlete isn't a member. Sign-ins go through
// tokenRenewed (src/bridge.ts), which calls this.
export async function saveMemberToken(env: Env, athleteId: any, accessToken: any, scope = "") {
  const m = await findMember(env, athleteId);
  if (!m) return false;
  await env.USERS.put(m.key, JSON.stringify({ ...(await sealRecord(env, m.rec)), accessToken: await sealSecret(env, accessToken), scope, tokenSavedAt: new Date().toISOString() }));
  return true;
}

// The Garmin key a member's Garmin tools use: only ever the member's own, never anyone else's (Garmin's terms say a
// Personal API key is for its owner's own use).
export const garminFor = (user: any) => (user?.garminKey ? { apiKey: user.garminKey, athleteId: user.athleteId ? String(user.athleteId) : "owner", savedAt: user.garminSavedAt } : null);

// Save a member's Garmin key (already checked with Garmin: `token` is what garminExchange returned) or, with key null,
// remove it. Returns false when the athlete isn't a member.
export async function setGarminKey(env: Env, athleteId: any, key: any, token: any = null) {
  const m = await findMember(env, athleteId);
  if (!m) return false;
  await saveWithGarminKey(env, m.key, m.rec, athleteId, key, token);
  return true;
}

// The same for a record the caller has at hand (a new member's, which a read right after may not find yet).
export async function saveWithGarminKey(env: Env, at: string, member: any, athleteId: any, key: any, token: any = null) {
  const rec = { ...(await withGarminKey(env, member, key)), garminOwn: true };
  await env.USERS.put(at, JSON.stringify(rec));
  const cache = garminTokenKey(String(athleteId));
  if (key && token) await env.USERS.put(cache, JSON.stringify({ ...token, forKey: rec.garminSavedAt }));
  else await env.USERS.delete(cache);
}
