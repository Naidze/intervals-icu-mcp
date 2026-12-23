// "Sign in with Intervals.icu" for Watts Next. Intervals.icu sends the rider back to the connector's callback
// (<BASE_PATH>/intervals/callback), or on Watts Next's own domain to /intervals/callback there (src/index.ts). Both are
// registered as redirect URLs on the app. pages/connect.js hands sign-ins
// with purpose "watts" to finishWattsSignIn, which starts the session (its cookie is for the Watts Next path).
//
// Anyone with an Intervals.icu account can sign in: Watts Next keeps its own record of their access
// (train:rider:<athleteId>, rider.js), so they don't have to join the connector. Anyone but the owner then
// waits for the owner to approve them.

import { saveMemberToken } from "../intervals/oauth.js";
import { isOwner, userForSub } from "../users.js";
import { startSession } from "./auth.js";
import { requestRider, saveRiderRecord } from "./rider.js";
import type { Env } from "../types.js";

const back = (base: string, query: string, cookie?: string) =>
  new Response(null, { status: 303, headers: { location: base + "/" + (query ? "?" + query : ""), "cache-control": "no-store", ...(cookie ? { "set-cookie": cookie } : {}) } });

// The Watts Next paths a sign-in may return to.
const BASES = new Set(["", "/watts-next", "/intervals-mcp/watts-next"]); // "": watts-next.cc

export async function finishWattsSignIn(env: Env, done: any) {
  const base = BASES.has(done.payload?.base) ? done.payload.base : "/watts-next";
  if (done.error) return back(base, done.payload && /didn't allow/.test(done.error) ? "err=denied" : "err=failed");
  const member = await userForSub(done.athleteId, env);
  // Signing in replaces the athlete's token on Intervals.icu's side (one token per app and athlete), so a connector
  // member's stored token must follow too.
  if (member) await saveMemberToken(env, done.athleteId, done.accessToken, done.scope);
  const owner = await isOwner(member || { athleteId: done.athleteId }, env);
  if (!owner && !(await requestRider(env, done.athleteId, done.name || member?.name, new Date().toISOString().slice(0, 10)))) return back(base, "err=waiting");
  await saveRiderRecord(env, done.athleteId, done.name || member?.name, done.accessToken, done.scope);
  return back(base, "", await startSession(env, base, done.athleteId));
}
