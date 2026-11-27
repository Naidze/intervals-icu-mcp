// Owner-only access to /train: sign in once with ADMIN_TOKEN, then a session cookie keeps you signed in.
// Sessions are random tokens; KV keeps only their SHA-256 (train:sid:<hash>) and they expire on their own.

import { randomToken, sha256, timingSafeEqual } from "../util.js";

export const SESSION_DAYS = 90;
const COOKIE = "train_sid";

function cookieValue(request) {
  const raw = request.headers.get("cookie") || "";
  for (const part of raw.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === COOKIE) return v.join("=");
  }
  return "";
}

export async function isSignedIn(request, env) {
  const sid = cookieValue(request);
  if (!/^[a-f0-9]{48}$/.test(sid) || !env.USERS) return false;
  return (await env.USERS.get("train:sid:" + (await sha256(sid)))) != null;
}

export const checkToken = (token, env) => !!env.ADMIN_TOKEN && timingSafeEqual(String(token || ""), env.ADMIN_TOKEN);

// Returns the Set-Cookie header for a new session.
export async function startSession(env, base) {
  const sid = randomToken();
  await env.USERS.put("train:sid:" + (await sha256(sid)), JSON.stringify({ created: new Date().toISOString() }), {
    expirationTtl: SESSION_DAYS * 86400,
  });
  return `${COOKIE}=${sid}; Path=${base}; Max-Age=${SESSION_DAYS * 86400}; HttpOnly; Secure; SameSite=Lax`;
}

export async function endSession(request, env, base) {
  const sid = cookieValue(request);
  if (/^[a-f0-9]{48}$/.test(sid)) await env.USERS.delete("train:sid:" + (await sha256(sid)));
  return `${COOKIE}=; Path=${base}; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;
}

// Form posts must come from this site (the SameSite cookie already blocks most cross-site posts).
export function sameOrigin(request) {
  const origin = request.headers.get("origin");
  return !origin || origin === new URL(request.url).origin;
}
