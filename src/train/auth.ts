// Signing in to Watts Next: the owner with ADMIN_TOKEN, or any rider with "Sign in with Intervals.icu"
// (members only, see signInWithIntervals in index.js). A session cookie then keeps them signed in.
// Sessions are random tokens; KV keeps only their SHA-256 (train:sid:<hash>) and they expire on their own.
// A session record is { created, athleteId } for a rider who signed in with Intervals.icu, or { created } for
// the admin token (the owner).

import { randomToken, sha256, timingSafeEqual } from "../util.js";
import type { Env } from "../types.js";

export const SESSION_DAYS = 90;
const COOKIE = "train_sid";

function cookieValue(request: Request) {
  const raw = request.headers.get("cookie") || "";
  for (const part of raw.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === COOKIE) return v.join("=");
  }
  return "";
}

// The hash this session is kept under, or null (a device's notifications remember it, see push.ts).
export async function sessionHash(request: Request) {
  const sid = cookieValue(request);
  return /^[a-f0-9]{48}$/.test(sid) ? sha256(sid) : null;
}

// Whether the request carries a session cookie at all (it may have expired).
export const hasSession = (request: Request) => /^[a-f0-9]{48}$/.test(cookieValue(request));

// The session record, or null when not signed in.
export async function getSession(request: Request, env: Env) {
  const sid = cookieValue(request);
  if (!/^[a-f0-9]{48}$/.test(sid) || !env.USERS) return null;
  const raw = await env.USERS.get("train:sid:" + (await sha256(sid)));
  if (raw == null) return null;
  try {
    return JSON.parse(raw) || {};
  } catch {
    return {};
  }
}

export const checkToken = (token: any, env: Env) => !!env.ADMIN_TOKEN && timingSafeEqual(String(token || ""), env.ADMIN_TOKEN);

// Returns the Set-Cookie header for a new session.
// `athleteId`: the rider who signed in with Intervals.icu; leave it out for the admin token.
export async function startSession(env: Env, base: any, athleteId: any = null) {
  const sid = randomToken();
  const rec = { created: new Date().toISOString(), ...(athleteId ? { athleteId: String(athleteId) } : {}) };
  await env.USERS.put("train:sid:" + (await sha256(sid)), JSON.stringify(rec), {
    expirationTtl: SESSION_DAYS * 86400,
  });
  return `${COOKIE}=${sid}; Path=${base || "/"}; Max-Age=${SESSION_DAYS * 86400}; HttpOnly; Secure; SameSite=Lax`;
}

export async function endSession(request: Request, env: Env, base: any) {
  const sid = cookieValue(request);
  if (/^[a-f0-9]{48}$/.test(sid)) await env.USERS.delete("train:sid:" + (await sha256(sid)));
  return `${COOKIE}=; Path=${base || "/"}; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;
}

// Form posts must come from this site (the SameSite cookie already blocks most cross-site posts).
export function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  return !origin || origin === new URL(request.url).origin;
}
