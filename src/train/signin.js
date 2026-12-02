// "Sign in with Intervals.icu" for Watts Next. Intervals.icu sends the rider back to the connector's callback
// (<BASE_PATH>/intervals/callback, the one redirect URL registered on the app); pages/connect.js hands sign-ins
// with purpose "watts" to finishWattsSignIn, which starts the session (its cookie is for the Watts Next path).
//
// Riders must be connector members already (their record holds the Intervals.icu credential). Anyone but the
// owner then waits for the owner to approve them (rider.js).

import { saveMemberToken } from "../intervals/oauth.js";
import { isOwner, userForSub } from "../users.js";
import { startSession } from "./auth.js";
import { requestRider } from "./rider.js";

const back = (base, query, cookie) =>
  new Response(null, { status: 303, headers: { location: base + "/" + (query ? "?" + query : ""), "cache-control": "no-store", ...(cookie ? { "set-cookie": cookie } : {}) } });

// The Watts Next paths a sign-in may return to.
const BASES = new Set(["/watts-next", "/intervals-mcp/watts-next"]);

export async function finishWattsSignIn(env, done) {
  const base = BASES.has(done.payload?.base) ? done.payload.base : "/watts-next";
  if (done.error) return back(base, done.payload && /didn't allow/.test(done.error) ? "err=denied" : "err=failed");
  const rec = await userForSub(done.athleteId, env);
  if (!rec) return back(base, "err=member");
  // Signing in again replaces the athlete's token on Intervals.icu's side, so the stored one must follow.
  await saveMemberToken(env, done.athleteId, done.accessToken, done.scope);
  if (!(await isOwner(rec, env)) && !(await requestRider(env, done.athleteId, done.name || rec.name, new Date().toISOString().slice(0, 10)))) return back(base, "err=waiting");
  return back(base, "", await startSession(env, base, done.athleteId));
}
