// Looking up a member: from a connector URL token, an OAuth subject, and their optional Garmin key.

import { sha256, timingSafeEqual } from "./util.js";

// Resolve a URL token to a user record { name, apiKey } or null.
export async function resolveUser(token, env) {
  if (env.PATH_TOKEN && env.INTERVALS_API_KEY && timingSafeEqual(token, env.PATH_TOKEN)) {
    return { name: "owner", athleteId: null, apiKey: env.INTERVALS_API_KEY, legacy: true };
  }
  if (!env.USERS || !/^[a-f0-9]{48}$/.test(token)) return null;
  const rec = await env.USERS.get("user:" + (await sha256(token)), "json");
  return rec && rec.apiKey ? rec : null;
}

const userKey = (user) => (user.athleteId ? String(user.athleteId) : "owner");
export const garminFor = (user) => (user.garminKey ? { apiKey: user.garminKey, athleteId: userKey(user), savedAt: user.garminSavedAt } : null);

// The member an OAuth grant belongs to: "owner" (legacy PATH_TOKEN setup) or an Intervals.icu athlete id.
export async function userForSub(sub, env) {
  if (sub === "owner") return env.PATH_TOKEN && env.INTERVALS_API_KEY ? { name: "owner", athleteId: null, apiKey: env.INTERVALS_API_KEY, legacy: true } : null;
  if (!env.USERS) return null;
  const hash = await env.USERS.get("athlete:" + sub);
  const rec = hash ? await env.USERS.get("user:" + hash, "json") : null;
  return rec && rec.apiKey ? rec : null;
}
