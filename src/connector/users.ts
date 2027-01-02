// Connector members: looking one up from an OAuth subject, their Intervals.icu access and their optional Garmin key.
// Member records are KV user:<hash>, found via athlete:<id>. Watts Next keeps its own (src/watts/account/account.ts); what
// the two still have to tell each other is in src/bridge/links.ts.

import { SECRET_FIELDS, legacyOwner, sealRecord, withCred, withGarminKey } from "../credentials.js";
import { garminTokenKey } from "../garmin/api.js";
import { openSecret, randomToken, sealSecret, sha256 } from "../util.js";
import type { Env } from "../types.js";

// A member's record as stored, and the KV key it's under; null when the athlete isn't a member.
export async function findMember(env: Env, athleteId: any): Promise<{ key: string; rec: any } | null> {
  const hash = athleteId && env.USERS ? await env.USERS.get("athlete:" + athleteId) : null;
  const rec = hash ? await env.USERS.get<any>("user:" + hash, "json") : null;
  return rec ? { key: "user:" + hash, rec: await handover(env, "user:" + hash, rec) } : null;
}

// In its own Worker the connector has its own CREDENTIALS_KEY. A record it can't open was saved with the key both sides
// had before: Watts Next opens it, and it's saved with the connector's key, once per record.
async function handover(env: Env, key: string, rec: any) {
  if (!env.WATTS || !env.CREDENTIALS_KEY || env.MCP_LIVE !== "1") return rec;
  const fields = SECRET_FIELDS.filter((f) => typeof rec[f] === "string" && rec[f].startsWith("enc:"));
  const opened = await Promise.all(
    fields.map((f) =>
      openSecret(env, rec[f]).then(
        () => true,
        () => false,
      ),
    ),
  );
  const shut = fields.filter((_, i) => !opened[i]);
  if (!shut.length) return rec;
  try {
    const plain = await env.WATTS.open(shut.map((f) => rec[f]));
    const out = { ...rec };
    for (const [i, f] of shut.entries()) if (plain[i]) out[f] = await sealSecret(env, plain[i]);
    if (plain.some(Boolean)) await env.USERS.put(key, JSON.stringify(out));
    return out;
  } catch (e: any) {
    console.log("stored sign-in not handed over:", String(e?.message || e));
    return rec; // tried again next time
  }
}

// The member an OAuth grant belongs to: "owner" (legacy PATH_TOKEN setup) or an Intervals.icu athlete id.
export async function userForSub(sub: string, env: Env) {
  if (sub === "owner") return legacyOwner(env);
  const m = await findMember(env, sub);
  return m && withCred(env, m.rec, m.key);
}

// Save a fresh token on a member's record. Returns false when the athlete isn't a member. Sign-ins go through
// tokenRenewed below, or come from Watts Next (src/bridge/mcp.ts).
export async function saveMemberToken(env: Env, athleteId: any, accessToken: any, scope = "") {
  const m = await findMember(env, athleteId);
  if (!m) return false;
  await env.USERS.put(
    m.key,
    JSON.stringify({
      ...(await sealRecord(env, m.rec)),
      accessToken: await sealSecret(env, accessToken),
      scope,
      tokenSavedAt: new Date().toISOString(),
    }),
  );
  return true;
}

// Someone signed in with Intervals.icu here: the new token is for Watts Next too, if they use it. Returns true when
// they're a member.
export async function tokenRenewed(env: Env, athleteId: any, accessToken: any, scope = "") {
  const [member] = await Promise.all([
    saveMemberToken(env, athleteId, accessToken, scope),
    env.WATTS?.signedIn(String(athleteId), accessToken, scope).catch((e: any) =>
      console.log("Watts Next didn't get the new token:", String(e?.message || e)),
    ),
  ]);
  return member;
}

// Someone new, let in with the invite code. One record per Intervals.icu athlete, under user:<random hash> (from when
// each member had a URL token). garmin: a key they gave along, already checked. Returns the record.
export async function newMember(
  env: Env,
  { athleteId, name, accessToken, scope = "", via }: any,
  garmin: { key: any; token: any } | null = null,
) {
  const key = await sha256(randomToken()),
    now = new Date().toISOString();
  const rec: any = {
    name,
    athleteId,
    accessToken: await sealSecret(env, accessToken),
    scope,
    tokenSavedAt: now,
    created: now,
    via,
    garminOwn: true,
  };
  if (garmin) await saveWithGarminKey(env, "user:" + key, rec, athleteId, garmin.key, garmin.token);
  else await env.USERS.put("user:" + key, JSON.stringify(rec));
  await env.USERS.put("athlete:" + athleteId, key);
  return rec;
}

// A member with the Garmin key they saved in Watts Next, when it's the newer one: asked for by their own athlete id,
// kept on their member record, and never asked for again (garminOwn).
export async function withWattsGarmin(env: Env, user: any) {
  if (!user?.athleteId || user.garminOwn || !env.WATTS) return user;
  const id = String(user.athleteId);
  try {
    const garmin = await takeGarminKey(env, id, await env.WATTS.garminKey(id));
    return garmin ? { ...user, ...garmin, garminOwn: true } : user;
  } catch (e: any) {
    console.log("Garmin key not copied:", String(e?.message || e));
    return user; // tried again on the next request
  }
}

/** Keep the key a member saved in Watts Next, when it's newer than theirs here, and note that this was done. Returns the
 *  key's fields (none when it's older), or null for someone who isn't a member. */
export async function takeGarminKey(
  env: Env,
  id: string,
  theirs: { garminKey: string; garminSavedAt?: string } | null,
) {
  const m = await findMember(env, id);
  if (!m) return null;
  if (m.rec.garminOwn) return {};
  const newer = theirs && (!m.rec.garminKey || String(theirs.garminSavedAt || "") > String(m.rec.garminSavedAt || ""));
  const garmin = newer
    ? { garminKey: await sealSecret(env, theirs.garminKey), garminSavedAt: theirs.garminSavedAt }
    : {};
  await env.USERS.put(m.key, JSON.stringify(await sealRecord(env, { ...m.rec, ...garmin, garminOwn: true })));
  return garmin;
}

// The Garmin key a member's Garmin tools use: only ever the member's own, never anyone else's (Garmin's terms say a
// Personal API key is for its owner's own use).
export const garminFor = (user: any) =>
  user?.garminKey
    ? {
        apiKey: user.garminKey,
        athleteId: user.athleteId ? String(user.athleteId) : "owner",
        savedAt: user.garminSavedAt,
      }
    : null;

// Whether the owner has switched members' Garmin keys off (in Watts Next's Settings) and this isn't the owner. athleteId
// "": for people we don't know yet. When Watts Next doesn't answer, nobody's key is used.
export async function garminOff(env: Env, athleteId: any) {
  if (!env.WATTS) return false;
  return env.WATTS.garminOff(String(athleteId || "")).catch((e: any) => {
    console.log("Garmin switch not read:", String(e?.message || e));
    return true;
  });
}
export const GARMIN_OFF =
  "Garmin keys are turned off here for now. Your rides, sleep and HRV still come through Intervals.icu.";

// The key a request may use: the member's own, and none while the switch is off.
export async function garminNow(env: Env, user: any) {
  if (user?.athleteId && (user.garminKey || !user.garminOwn) && (await garminOff(env, user.athleteId)))
    return { garmin: null, off: true };
  return { garmin: garminFor(await withWattsGarmin(env, user)), off: false };
}

// Save a member's Garmin key (already checked with Garmin: `token` is what garminExchange returned) or, with key null,
// remove it. Returns false when the athlete isn't a member.
export async function setGarminKey(env: Env, athleteId: any, key: any, token: any = null) {
  const m = await findMember(env, athleteId);
  if (!m) return false;
  await saveWithGarminKey(env, m.key, m.rec, athleteId, key, token);
  return true;
}

// The same for a record the caller has at hand (a new member's, which a read right after may not find yet).
async function saveWithGarminKey(env: Env, at: string, member: any, athleteId: any, key: any, token: any = null) {
  const rec = { ...(await withGarminKey(env, member, key)), garminOwn: true };
  await env.USERS.put(at, JSON.stringify(rec));
  const cache = garminTokenKey(String(athleteId));
  if (key && token) await env.USERS.put(cache, JSON.stringify({ ...token, forKey: rec.garminSavedAt }));
  else await env.USERS.delete(cache);
}
