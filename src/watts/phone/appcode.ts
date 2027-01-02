// Signing in to the phone app. The app opens /login/intervals?app=<challenge> in the phone's browser; once the rider is
// back from Intervals.icu, the browser is sent to wattsnext://signin?code=... , which opens the app, and the app trades
// the code for a session (api.ts). Any app may claim a wattsnext:// address, so the code alone is worth nothing: it only
// works with the secret whose SHA-256 the app sent at the start (PKCE). It is the rider's id and that challenge,
// encrypted, and good for two minutes, so there is nothing to store.

import { isSealed, openSecret, sealSecret, sha256, timingSafeEqual } from "../../util.js";
import type { Env } from "../../types.js";

export const APP_SIGNIN = "wattsnext://signin";
const TTL = 2 * 60 * 1000;

/** The app's challenge from the address, or null. */
export const challengeOf = (url: URL) =>
  /^[a-f0-9]{64}$/.test(url.searchParams.get("app") || "") ? url.searchParams.get("app") : null;

export const appCode = (env: Env, athleteId: string, challenge: string) =>
  sealSecret(env, JSON.stringify({ app: athleteId, challenge, exp: Date.now() + TTL }));

/** Whose code it is; null when it's no good. */
export async function openAppCode(env: Env, code: unknown, verifier: unknown): Promise<string | null> {
  if (!env.CREDENTIALS_KEY || !isSealed(code) || typeof verifier !== "string" || verifier.length < 43) return null;
  const o = await openSecret(env, code)
    .then((t) => JSON.parse(String(t)))
    .catch(() => null);
  if (
    typeof o?.app !== "string" ||
    !(o.exp > Date.now()) ||
    !timingSafeEqual(await sha256(verifier), String(o.challenge))
  )
    return null;
  return o.app;
}
