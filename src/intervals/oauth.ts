// "Connect Intervals.icu": members sign in on intervals.icu and allow this app, instead of pasting an API key.
//
// Standard OAuth 2 authorization code flow with PKCE against Intervals.icu's app (the same app as Watts Next's
// webhook: INTERVALS_CLIENT_ID / INTERVALS_CLIENT_SECRET). Intervals.icu answers with a Bearer token that doesn't
// expire and has no refresh token, plus the athlete's id and name. Storing it is up to the caller (tokenRenewed in
// src/users.ts and src/train/account.ts).
//
// The redirect URI to register on the app (Settings → Manage App): <origin><base>/intervals/callback,
// https://watts-next.cc/mcp/intervals/callback for the connector, and for its earlier address
// https://naidzinavicius.dev/intervals-mcp/intervals/callback, which INTERVALS_REDIRECT_URI overrides.

import { MCP_BASE } from "../config.js";
import { cookieOf, randomToken, sha256, timingSafeEqual } from "../util.js";
import { intervals } from "./api.js";
import type { Env } from "../types.js";

export const AUTHORIZE_URL = "https://intervals.icu/oauth/authorize";
export const TOKEN_URL = "https://intervals.icu/api/oauth/token";
// Everything the MCP tools and Watts Next do: read and edit activities (feel, RPE, comments), read and log wellness,
// read settings (FTP, zones) and update FTP / LTHR from Garmin (Watts Next), create, change and delete planned
// workouts and calendar entries, and read and add to the workout library. WRITE includes READ.
// Tokens granted before a scope was added keep their old scope until the member signs in again.
export const SCOPES = "ACTIVITY:WRITE,WELLNESS:WRITE,CALENDAR:WRITE,SETTINGS:WRITE,LIBRARY:WRITE";
const STATE_TTL = 900;

// The browser that starts a sign-in gets a cookie, and only that browser can finish it: a link to a sign-in someone else
// started leads nowhere. One cookie per sign-in, so two tabs don't get in each other's way. __Host-: no other site can set it.
const browserCookie = (stateHash: string) => "__Host-icu_" + stateHash.slice(0, 16);

export const intervalsOAuthReady = (env: Partial<Env>) => !!(env.INTERVALS_CLIENT_ID && env.INTERVALS_CLIENT_SECRET);
export const callbackUri = (request: Request, base: string, env: Env) => (base !== MCP_BASE && env.INTERVALS_REDIRECT_URI) || new URL(request.url).origin + base + "/intervals/callback";

const b64url = (buf: any) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

// Send the browser to Intervals.icu. `payload` (what to do once back) is kept server-side under the state.
export async function startIntervalsSignIn(env: Env, redirectUri: string, payload: any) {
  const state = randomToken();
  const verifier = randomToken() + randomToken();
  const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  const hash = await sha256(state), browser = randomToken();
  await env.USERS.put("ioauth:" + hash, JSON.stringify({ payload, verifier, redirectUri, browser: await sha256(browser) }), { expirationTtl: STATE_TTL });
  const q = new URLSearchParams({
    client_id: env.INTERVALS_CLIENT_ID!,
    redirect_uri: redirectUri,
    scope: SCOPES,
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
  });
  const cookie = `${browserCookie(hash)}=${browser}; Path=/; Max-Age=${STATE_TTL}; HttpOnly; Secure; SameSite=Lax`;
  return new Response(null, { status: 302, headers: { location: `${AUTHORIZE_URL}?${q}`, "cache-control": "no-store", "set-cookie": cookie } });
}

// Back from Intervals.icu at <base>/intervals/callback. Returns { error } or
// { payload, accessToken, scope, athleteId, name, email }. The state works once. email: the account's address if
// Intervals.icu has it confirmed, else null.
export async function finishIntervalsSignIn(env: Env, request: Request) {
  const url = new URL(request.url);
  const state = url.searchParams.get("state") || "";
  const hash = await sha256(state), key = "ioauth:" + hash;
  const saved = state ? await env.USERS.get<any>(key, "json") : null;
  if (saved) await env.USERS.delete(key);
  if (!saved) return { error: "That sign-in link expired or was already used. Start again." };
  if (!saved.browser || !timingSafeEqual(await sha256(cookieOf(request, browserCookie(hash))), saved.browser)) {
    return { error: "That sign-in was started in another browser. Start again here.", payload: saved.payload };
  }
  if (url.searchParams.get("error")) return { error: "You didn't allow access on Intervals.icu, so nothing was connected.", payload: saved.payload };
  let res: Response, data;
  try {
    res = await fetch(TOKEN_URL, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
      body: new URLSearchParams({
        client_id: env.INTERVALS_CLIENT_ID!,
        client_secret: env.INTERVALS_CLIENT_SECRET!,
        code: url.searchParams.get("code") || "",
        code_verifier: saved.verifier,
        redirect_uri: saved.redirectUri,
      }),
      signal: AbortSignal.timeout(20000),
    });
    data = await res.json<any>().catch(() => null);
  } catch {
    return { error: "Couldn't reach Intervals.icu. Try again in a minute.", payload: saved.payload };
  }
  const accessToken = data?.access_token;
  if (!res.ok || !accessToken) return { error: `Intervals.icu didn't complete the sign-in (${res.status}). Try again.`, payload: saved.payload };
  // The athlete as the API names it ("i12345"), the same id an API-key member gets, so both ways find one member.
  const me = await intervals({ token: accessToken }, "/athlete/0").catch(() => null);
  const athleteId = athleteKey(me?.id ?? data.athlete?.id ?? data.athlete_id);
  if (!athleteId) return { error: "Intervals.icu didn't say which athlete signed in. Try again.", payload: saved.payload };
  const name = me?.name || me?.firstname || data.athlete?.name || athleteId;
  return { payload: saved.payload, accessToken, scope: data.scope || "", athleteId, name, email: (me?.icu_email_verified && me.email) || null };
}

// Athlete ids: the API says "i12345", the token response may say "12345".
export const athleteKey = (id: any) => (id == null || id === "" ? null : /^\d+$/.test(String(id)) ? "i" + id : String(id));
