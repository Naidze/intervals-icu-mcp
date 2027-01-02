// "Sign in with Intervals.icu" for Watts Next. Intervals.icu sends the rider back to the connector's callback
// (<BASE_PATH>/intervals/callback), or on Watts Next's own domain to /intervals/callback there (src/index.ts). Both are
// registered as redirect URLs on the app. pages/connect.js hands sign-ins
// with purpose "watts" to finishWattsSignIn, which starts the session (its cookie is for the Watts Next path).
//
// Anyone with an Intervals.icu account can sign in: Watts Next keeps its own record of their access
// (watts:rider:<athleteId>, rider.js), so they don't have to join the connector. Anyone but the owner then
// waits for the owner to approve them.

import { isOwner, tokenRenewed } from "./account.js";
import { APP_SIGNIN, appCode } from "../phone/appcode.js";
import { startSession } from "./auth.js";
import { cleanEmail, riderMailReady, tellOwner } from "../messages/mail.js";
import { requestRider, saveRiderRecord } from "./rider.js";
import type { Env } from "../../types.js";

const back = (base: string, query: string, cookie?: string) =>
  new Response(null, {
    status: 303,
    headers: {
      location: base + "/" + (query ? "?" + query : ""),
      "cache-control": "no-store",
      ...(cookie ? { "set-cookie": cookie } : {}),
    },
  });

// The Watts Next paths a sign-in may return to.
const BASES = new Set(["", "/watts-next", "/intervals-mcp/watts-next"]); // "": watts-next.cc

// exec: the request's context, so the owner's email goes out after the answer.
export async function finishWattsSignIn(env: Env, done: any, exec: any = null) {
  const base = BASES.has(done.payload?.base) ? done.payload.base : "/watts-next";
  // Started in the phone app (appcode.ts): back to it, with a code instead of a cookie.
  const app: string | undefined = done.payload?.app;
  const go = (query: string, cookie?: string) =>
    app
      ? new Response(null, {
          status: 303,
          headers: { location: `${APP_SIGNIN}?${query}`, "cache-control": "no-store" },
        })
      : back(base, query, cookie);
  if (done.error) return go(done.payload && /didn't allow/.test(done.error) ? "err=denied" : "err=failed");
  await tokenRenewed(env, done.athleteId, done.accessToken, done.scope);
  const owner = await isOwner({ athleteId: done.athleteId }, env);
  const entry = owner
    ? null
    : await requestRider(env, done.athleteId, done.name, new Date().toISOString().slice(0, 10));
  if (!owner && !entry) return go("err=waiting");
  // A new rider's address on Intervals.icu, for the "You're in" email. Only the first time: one they removed on the
  // waiting page doesn't come back when they sign in again.
  const email = entry?.isNew && riderMailReady(env) ? cleanEmail(done.email) : null;
  await saveRiderRecord(env, done.athleteId, done.name, done.accessToken, done.scope, email);
  if (entry?.isNew) {
    const mail = tellOwner(env, entry.name);
    if (exec?.waitUntil) exec.waitUntil(mail);
    else await mail;
  }
  if (app) return go("code=" + encodeURIComponent((await appCode(env, String(done.athleteId), app))!));
  return back(base, "", await startSession(env, base, done.athleteId));
}
