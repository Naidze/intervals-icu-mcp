// Whose Intervals.icu account /train works with: the member picked in /train/settings
// (KV train:owner = athlete id, or "owner" for the original single-user setup).
// With nothing picked, the original setup's key is used if it exists.

import { intervals } from "../intervals/api.js";
import { userForSub } from "../users.js";

export async function getOwner(env) {
  const picked = env.USERS ? await env.USERS.get("train:owner") : null;
  if (picked) return userForSub(picked, env);
  return userForSub("owner", env);
}

export async function setOwner(env, sub) {
  if (!(await userForSub(sub, env))) return false;
  await env.USERS.put("train:owner", sub);
  await env.USERS.delete("train:athlete");
  return true;
}

// Members to choose from in settings.
export async function ownerChoices(env) {
  const out = [];
  if (env.PATH_TOKEN && env.INTERVALS_API_KEY) out.push({ sub: "owner", name: "Original setup (your own key)" });
  let cursor;
  do {
    const page = await env.USERS.list({ prefix: "athlete:", cursor });
    for (const k of page.keys) {
      const id = k.name.slice("athlete:".length);
      const rec = await userForSub(id, env);
      if (rec) out.push({ sub: id, name: `${rec.name} (${id})` });
    }
    cursor = page.list_complete ? null : page.cursor;
  } while (cursor);
  return out;
}

// FTP (outdoor ride FTP, else indoor), name and time zone, cached for an hour.
export async function athleteInfo(env, owner) {
  const cached = await env.USERS.get("train:athlete", "json");
  if (cached) return cached;
  const [a, sports] = await Promise.all([
    intervals(owner.apiKey, "/athlete/0"),
    intervals(owner.apiKey, "/athlete/0/sport-settings").catch(() => null),
  ]);
  const ride = (Array.isArray(sports) ? sports : a?.sportSettings || []).find((s) => (s.types || []).includes("Ride")) || {};
  const info = { id: a?.id || null, name: a?.name || owner.name, timezone: a?.timezone || "UTC", ftp: ride.ftp || ride.indoor_ftp || null };
  await env.USERS.put("train:athlete", JSON.stringify(info), { expirationTtl: 3600 });
  return info;
}
