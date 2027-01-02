// Signing in to Watts Next: the owner with ADMIN_TOKEN, or any rider with "Sign in with Intervals.icu"
// (members only, see signInWithIntervals in index.js). A session cookie then keeps them signed in.
// Sessions are random tokens; KV keeps only their SHA-256 (watts:sid:<hash>) and they expire on their own.
// A session record is { created, athleteId } for a rider who signed in with Intervals.icu, or { created } for
// the admin token (the owner).

import { cookieOf, randomToken, sha256, timingSafeEqual } from "../../util.js";
import type { Env } from "../../types.js";

export const SESSION_DAYS = 90;
const COOKIE = "watts_sid";
// Its name until 27 December 2026. Sessions last 90 days, so this can go in April 2027.
const OLD_COOKIE = "train_sid";
const SID = /^[a-f0-9]{48}$/;
// The phone app sends its session as "Authorization: Bearer" to /api/ (api.ts). Only there, and there only that: a page
// never opens with a token, and another website can't use a browser's cookie to ask the API.
const bearer = (request: Request) => (request.headers.get("authorization") || "").replace(/^Bearer /, "");
const forApi = (request: Request) => /^(\/[a-z0-9-]+)*\/api\/v\d+\//.test(new URL(request.url).pathname);
const sidOf = (request: Request) =>
  forApi(request) ? [bearer(request)].find((sid) => SID.test(sid)) || "" : cookieSid(request);
const cookieSid = (request: Request) =>
  [COOKIE, OLD_COOKIE].map((name) => cookieOf(request, name)).find((sid) => SID.test(sid)) || "";

// The hash this session is kept under, or null (a device's notifications remember it, see push.ts).
export async function sessionHash(request: Request) {
  const sid = sidOf(request);
  return sid ? sha256(sid) : null;
}

// Whether the request carries a session cookie at all (it may have expired).
export const hasSession = (request: Request) => !!sidOf(request);

// The session record, or null when not signed in.
export async function getSession(request: Request, env: Env) {
  const sid = sidOf(request);
  if (!sid || !env.USERS) return null;
  const raw = await env.USERS.get("watts:sid:" + (await sha256(sid)));
  if (raw == null) return null;
  try {
    return JSON.parse(raw) || {};
  } catch {
    return {};
  }
}

export const checkToken = (token: any, env: Env) =>
  !!env.ADMIN_TOKEN && timingSafeEqual(String(token || ""), env.ADMIN_TOKEN);

// `athleteId`: the rider who signed in with Intervals.icu; leave it out for the admin token.
export async function newSession(env: Env, athleteId: any = null) {
  const sid = randomToken();
  const rec = { created: new Date().toISOString(), ...(athleteId ? { athleteId: String(athleteId) } : {}) };
  await env.USERS.put("watts:sid:" + (await sha256(sid)), JSON.stringify(rec), {
    expirationTtl: SESSION_DAYS * 86400,
  });
  return sid;
}
// Returns the Set-Cookie header for a new session.
export async function startSession(env: Env, base: any, athleteId: any = null) {
  const sid = await newSession(env, athleteId);
  return `${COOKIE}=${sid}; Path=${base || "/"}; Max-Age=${SESSION_DAYS * 86400}; HttpOnly; Secure; SameSite=Lax`;
}

// Every sign-in of one person (null: the owner's with the admin token), when they're removed, or all but `keep` (a
// session's hash). With only KV there's no way to look them up by person: there a removed rider's sign-ins lead nowhere
// until they run out, and "Sign out on other devices" isn't offered.
export async function endAllSessions(env: Env, athleteId: string | null, keep: string | null = null) {
  await (env.USERS as any).endSessions?.(athleteId, keep);
}
export const canEndSessions = (env: Env) => !!(env.USERS as any).endSessions;

export async function endSession(request: Request, env: Env, base: any) {
  for (const sid of forApi(request) ? [bearer(request)] : [COOKIE, OLD_COOKIE].map((name) => cookieOf(request, name))) {
    if (SID.test(sid)) await env.USERS.delete("watts:sid:" + (await sha256(sid)));
  }
  return `${COOKIE}=; Path=${base || "/"}; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;
}
