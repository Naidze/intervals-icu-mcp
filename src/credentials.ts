// Stored credentials, for both sides (connector members in src/connector/users.ts, Watts Next accounts in src/watts/account/account.ts).
//
// A record holds an Intervals.icu credential: `accessToken` from "Connect Intervals.icu" (OAuth) and/or `apiKey` (a
// pasted API key, only on members who joined before OAuth-only; signing in with Intervals.icu adds a token, which then
// wins). withCred returns the record plus `cred`, the credential to pass to intervals(). `cred` is never stored.

import { openSecret, sealSecret } from "./util.js";
import type { Env } from "./types.js";

// The credential intervals() takes: the OAuth token when there is one, else the API key. Both may be stored
// encrypted (sealSecret, with the CREDENTIALS_KEY secret); `cred` is always the plain value, never stored.
export async function credOf(env: Env, rec: any) {
  if (rec?.accessToken) return { token: await openSecret(env, rec.accessToken) };
  return rec?.apiKey ? openSecret(env, rec.apiKey) : null;
}

// Fields holding Intervals.icu or Garmin credentials. Records saved before CREDENTIALS_KEY was set are encrypted the
// first time they're read with it set (one KV write per record).
export const SECRET_FIELDS = ["accessToken", "apiKey", "garminKey", "anthropicKey"];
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

// The original single-user setup (PATH_TOKEN + INTERVALS_API_KEY secrets), or null.
export const legacyOwner = (env: Env) =>
  env.PATH_TOKEN && env.INTERVALS_API_KEY
    ? { name: "owner", athleteId: null, apiKey: env.INTERVALS_API_KEY, cred: env.INTERVALS_API_KEY, legacy: true }
    : null;

// A record with its Garmin key set (sealed) or, with key null, removed.
export async function withGarminKey(env: Env, rec: any, key: string | null) {
  const { garminKey, garminSavedAt, ...rest } = rec;
  return key ? { ...rest, garminKey: await sealSecret(env, key), garminSavedAt: new Date().toISOString() } : rest;
}
