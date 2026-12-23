// The only place where the connector and Watts Next touch each other's records (a test checks it). Apart from this
// file and the router (src/index.ts), neither side imports the other or knows its keys.
//
// 1. Sign-ins (tokenRenewed): both use the same Intervals.icu app, and Intervals.icu keeps one token per app and
//    athlete, so a sign-in on one side ends the token the other side holds. Goes away once each has its own app.
// 2. What was shared before they were separated, copied over once per person: the owner's access and Garmin key from
//    the connector to Watts Next (memberCopy), a rider's Garmin key from Watts Next to the connector (withWattsGarmin).
//    After that a Garmin key saved, replaced or removed on one side changes nothing on the other.
// 3. The connector's members, to pick the owner's account from in Settings when OWNER_ATHLETE_ID isn't set.

import { sealRecord } from "./credentials.js";
import { accountKey, saveAccountToken } from "./train/account.js";
import { findMember, saveMemberToken } from "./users.js";
import type { Env } from "./types.js";

// Someone signed in with Intervals.icu: the new token goes on every record that athlete has. Returns true when they're
// a connector member.
export async function tokenRenewed(env: Env, athleteId: any, accessToken: any, scope = "") {
  await saveAccountToken(env, athleteId, accessToken, scope);
  return saveMemberToken(env, athleteId, accessToken, scope);
}

// What a member's record holds that Watts Next used to read from there, or null.
export async function memberCopy(env: Env, athleteId: any) {
  const m = await findMember(env, athleteId);
  if (!m) return null;
  const { name, accessToken, apiKey, scope, tokenSavedAt, garminKey, garminSavedAt } = await sealRecord(env, m.rec);
  return { name, accessToken, apiKey, scope, tokenSavedAt, garminKey, garminSavedAt };
}

// A member with the Garmin key they saved in Watts Next, when it's the newer one: looked up by their own athlete id,
// kept on their member record, and never looked up again (garminOwn).
export async function withWattsGarmin(env: Env, user: any) {
  if (!user?.athleteId || user.garminOwn) return user;
  const id = String(user.athleteId);
  try {
    const [acc, m] = await Promise.all([env.USERS.get<any>(accountKey(id), "json"), findMember(env, id)]);
    if (!m) return user;
    const mine = acc?.garminKey && String(acc.athleteId || id) === id;
    const newer = mine && (!m.rec.garminKey || String(acc.garminSavedAt || "") > String(m.rec.garminSavedAt || ""));
    const garmin = newer ? { garminKey: acc.garminKey, garminSavedAt: acc.garminSavedAt } : {};
    await env.USERS.put(m.key, JSON.stringify(await sealRecord(env, { ...m.rec, ...garmin, garminOwn: true })));
    return { ...user, ...garmin, garminOwn: true };
  } catch (e: any) {
    console.log("Garmin key not copied:", String(e?.message || e));
    return user; // tried again on the next request
  }
}

export async function listMembers(env: Env): Promise<{ id: string; name: string }[]> {
  const out = [];
  let cursor: string | undefined;
  do {
    const page: any = await env.USERS.list({ prefix: "athlete:", cursor });
    for (const k of page.keys) {
      const id = k.name.slice("athlete:".length);
      const m = await findMember(env, id);
      if (m) out.push({ id, name: m.rec.name });
    }
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  return out;
}
