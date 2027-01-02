// Garmin's Connect Developer Program (Starter): a rider allows Watts Next on Garmin's own page, and Garmin then sends
// their new data here (src/watts/garminpush.ts). Not to be confused with api.ts, which reads with a rider's own
// Personal API key.
//
// OAuth 2 with PKCE, as in Garmin's "OAuth2.0 PKCE Specification". An access token lasts a day; the refresh token about
// three months, and each use of it gives a new one that replaces it. What the app may do is set in Garmin's portal, and
// the rider can switch parts of it off on the consent page.
//
// Secrets: GARMIN_CLIENT_ID and GARMIN_CLIENT_SECRET, from the app in Garmin's portal, and GARMIN_PUSH_SECRET, a long
// random text of our own. The redirect URL to register there: https://watts-next.cc/garmin/callback

import { cookieOf, isSealed, openSecret, randomToken, sealSecret, sha256, timingSafeEqual } from "../util.js";
import type { Env } from "../types.js";

export const GARMIN_AUTHORIZE = "https://connect.garmin.com/oauth2Confirm";
export const GARMIN_TOKEN = "https://diauth.garmin.com/di-oauth2-service/oauth/token";
const REST = "https://apis.garmin.com/wellness-api/rest",
  API = REST + "/user";
const WAIT_MS = 15000;
const STATE_TTL = 900;
const COOKIE = "__Host-garmin"; // the connection this browser started, encrypted: only that browser can finish it

export const garminAppReady = (env: Env) =>
  !!(env.GARMIN_CLIENT_ID && env.GARMIN_CLIENT_SECRET && env.GARMIN_PUSH_SECRET && env.CREDENTIALS_KEY);

export interface GarminTokens {
  access: string;
  refresh: string;
  exp: number; // when the access token runs out, ms
}

const b64url = (buf: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(buf)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
const cookie = (value: string, age: number) =>
  `${COOKIE}=${value}; Path=/; Max-Age=${age}; HttpOnly; Secure; SameSite=Lax`;
export const endGarminCookie = cookie("", 0);

/** Send the rider to Garmin's consent page. who: their athlete id and the page to come back to (setup or settings), or the
 *  phone app's challenge (appcode.ts): the app says who it is at the end, in finishGarminApp. */
export async function startGarmin(
  env: Env,
  redirectUri: string,
  who: { athleteId: string; back: "setup" | "settings" } | { app: string },
): Promise<Response> {
  const state = randomToken(),
    verifier = randomToken() + randomToken();
  const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  const started = await sealSecret(
    env,
    JSON.stringify({ state, verifier, redirectUri, ...who, exp: Date.now() + STATE_TTL * 1000 }),
  );
  const q = new URLSearchParams({
    response_type: "code",
    client_id: env.GARMIN_CLIENT_ID!,
    code_challenge: challenge,
    code_challenge_method: "S256",
    redirect_uri: redirectUri,
    state,
  });
  return new Response(null, {
    status: 302,
    headers: {
      location: `${GARMIN_AUTHORIZE}?${q}`,
      "cache-control": "no-store",
      "set-cookie": cookie(started!, STATE_TTL),
    },
  });
}

/** What this browser started, when its cookie and the state Garmin sent back agree. */
async function startedHere(env: Env, request: Request) {
  const sealed = cookieOf(request, COOKIE),
    state = new URL(request.url).searchParams.get("state");
  const saved = isSealed(sealed)
    ? await openSecret(env, sealed)
        .then((t) => JSON.parse(String(t)))
        .catch(() => null)
    : null;
  return { saved, ok: !!saved && saved.exp > Date.now() && timingSafeEqual(state, saved.state) };
}

/** Back from Garmin: the rider's Garmin user id, tokens and what they allowed, or what went wrong. */
export async function finishGarmin(
  env: Env,
  request: Request,
  athleteId: string,
): Promise<{ back: "settings" | "setup" } & Grant> {
  const { saved, ok } = await startedHere(env, request);
  const back = saved?.back === "setup" ? ("setup" as const) : ("settings" as const);
  if (!ok || saved.athleteId !== athleteId)
    return { back, error: "That connection expired or was started in another browser. Start again." };
  const code = new URL(request.url).searchParams.get("code");
  if (!code) return { back, error: "You didn't allow access on Garmin, so nothing was connected." };
  return { back, ...(await grant(env, code, saved)) };
}

type Grant = { error: string } | { user: string; tokens: GarminTokens; permissions: string[] };
async function grant(env: Env, code: string, saved: { verifier: string; redirectUri: string }): Promise<Grant> {
  try {
    const tokens = await tokenRequest(env, {
      grant_type: "authorization_code",
      code,
      code_verifier: saved.verifier,
      redirect_uri: saved.redirectUri,
    });
    const [me, permissions] = await Promise.all([
      ask(tokens.access, "/id"),
      ask(tokens.access, "/permissions").catch(() => null),
    ]);
    if (!me?.userId) return { error: "Garmin didn't say whose account it is. Try again." };
    return { user: String(me.userId), tokens, permissions: permissionList(permissions) };
  } catch (e: any) {
    console.log("Garmin connection not finished:", String(e?.message || e));
    return { error: "Garmin didn't complete the connection. Try again in a minute." };
  }
}

// From the phone app. Its browser isn't signed in here, so nothing is connected when Garmin sends it back: the app gets
// Garmin's code, encrypted with the challenge it started with, and hands it in with its session and its secret. So a link
// someone else made can't put your Garmin on their account, nor can another app that claims wattsnext:// use the code.
export const APP_GARMIN = "wattsnext://garmin";
const APP_TTL_MS = 2 * 60 * 1000;
/** Back from Garmin to the app; null when it wasn't the app that started it. */
export async function backToApp(env: Env, request: Request): Promise<string | null> {
  const { saved, ok } = await startedHere(env, request);
  if (!saved?.app) return null;
  const code = new URL(request.url).searchParams.get("code");
  if (!ok || !code) return `${APP_GARMIN}?err=${ok ? "denied" : "failed"}`;
  const sealed = await sealSecret(
    env,
    JSON.stringify({
      garmin: code,
      verifier: saved.verifier,
      redirectUri: saved.redirectUri,
      challenge: saved.app,
      exp: Date.now() + APP_TTL_MS,
    }),
  );
  return `${APP_GARMIN}?code=${encodeURIComponent(sealed!)}`;
}
export async function finishGarminApp(env: Env, code: unknown, secret: unknown): Promise<Grant> {
  const o = isSealed(code)
    ? await openSecret(env, code)
        .then((t) => JSON.parse(String(t)))
        .catch(() => null)
    : null;
  if (
    typeof o?.garmin !== "string" ||
    !(o.exp > Date.now()) ||
    typeof secret !== "string" ||
    !timingSafeEqual(await sha256(secret), String(o.challenge))
  )
    return { error: "That connection expired. Start again." };
  return grant(env, o.garmin, o);
}

/** New tokens for old ones. The old refresh token no longer works afterwards, so save what comes back. */
export const refreshGarmin = (env: Env, refresh: string) =>
  tokenRequest(env, { grant_type: "refresh_token", refresh_token: refresh });

/** Tell Garmin the rider disconnected: it stops sending their data. Asked twice, because the token is deleted afterwards. */
export async function endGarminAccess(access: string) {
  const ask = () =>
    fetch(API + "/registration", {
      method: "DELETE",
      headers: { authorization: "Bearer " + access },
      signal: AbortSignal.timeout(WAIT_MS),
    });
  const first = await ask().catch(() => null),
    res = first?.ok ? first : await ask();
  if (!res.ok) throw new Error(`Garmin didn't end the connection (${res.status}).`);
}

/** What can be asked for from before the connection (Garmin's "backfill"), by the names it's pushed under. */
export const HISTORY_TYPES = ["sleeps", "hrv", "dailies", "stressDetails", "userMetrics", "activities"];
/** Ask Garmin to send one type for a stretch of time: 202, and it's pushed like new data. "had": asked for before, which
 *  Garmin does once. "later": too much at once. "denied": the rider left "Historical Data" off on Garmin's page. */
export async function askHistory(
  access: string,
  type: string,
  from: number,
  to: number,
): Promise<{ got: "ok" | "had" | "later" | "denied" | "failed"; why?: string }> {
  const q = new URLSearchParams({ summaryStartTimeInSeconds: String(from), summaryEndTimeInSeconds: String(to) });
  const res = await fetch(`${REST}/backfill/${type}?${q}`, {
    headers: { authorization: "Bearer " + access },
    signal: AbortSignal.timeout(WAIT_MS),
  }).catch(() => null);
  if (res?.ok) return { got: "ok" };
  if (res?.status === 409) return { got: "had" };
  if (!res || res.status === 429 || res.status >= 500) return { got: "later" };
  const said = await res.text().catch(() => "");
  // The rider left "Historical Data" off on Garmin's page: Settings tells them, and it's no fault to report.
  if (res.status === 412 && said.includes("HISTORICAL_DATA_EXPORT")) return { got: "denied" };
  const why = `${type}: ${res.status} ${said.slice(0, 200)}`;
  return { got: res.status === 403 || res.status === 412 ? "denied" : "failed", why };
}

/** Garmin's list of what was allowed (HEALTH_EXPORT, ACTIVITY_EXPORT, WORKOUT_IMPORT...), bare or inside an object. */
export const permissionList = (x: any): string[] =>
  (Array.isArray(x) ? x : Array.isArray(x?.permissions) ? x.permissions : [])
    .filter((p: any) => typeof p === "string")
    .slice(0, 20);

async function ask(access: string, path: string) {
  const res = await fetch(API + path, {
    headers: { authorization: "Bearer " + access },
    signal: AbortSignal.timeout(WAIT_MS),
  });
  if (!res.ok) throw new Error(`Garmin answered ${res.status} for ${path}.`);
  return res.json<any>();
}

async function tokenRequest(env: Env, fields: Record<string, string>): Promise<GarminTokens> {
  const res = await fetch(GARMIN_TOKEN, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams({
      client_id: env.GARMIN_CLIENT_ID!,
      client_secret: env.GARMIN_CLIENT_SECRET!,
      ...fields,
    }),
    signal: AbortSignal.timeout(WAIT_MS),
  });
  const x = await res.json<any>().catch(() => null);
  if (!res.ok || !x?.access_token || !x.refresh_token) throw new Error(`Garmin didn't give a token (${res.status}).`);
  // Garmin's advice: renew ten minutes early.
  return {
    access: x.access_token,
    refresh: x.refresh_token,
    exp: Date.now() + ((Number(x.expires_in) || 86400) - 600) * 1000,
  };
}
