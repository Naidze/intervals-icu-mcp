// <base>/intervals/callback: where Intervals.icu sends members back after "Connect Intervals.icu"
// (from /join), "Sign in with Intervals.icu" (from the OAuth sign-in page an app opens, or /garmin) or Watts Next's sign-in,
// which goes on to Watts Next.

import { finishIntervalsSignIn } from "../intervals/oauth.js";
import { finishAuthorize } from "../oauth/authorize.js";
import { finishGarminSignIn } from "./garmin.js";
import { HELP } from "../texts.js";
import { connectorPage, joinForm } from "./join.js";
import { findMember, garminOff, newMember, tokenRenewed } from "../users.js";
import type { Env } from "../types.js";

export async function handleIntervalsCallback(request: Request, env: Env, base: string) {
  if (request.method !== "GET") return new Response("Method not allowed", { status: 405 });
  if (!env.USERS) return new Response("Not configured", { status: 503 });
  const done = await finishIntervalsSignIn(env, request);
  if (done.payload?.purpose === "authorize") return finishAuthorize(request, env, base, done);
  if (done.payload?.purpose === "watts") return env.WATTS ? env.WATTS.finishSignIn(done) : new Response("Watts Next isn't here", { status: 404 });
  if (done.payload?.purpose === "garmin") return finishGarminSignIn(request, env, base, done);
  const help = HELP;
  if (done.error) return joinForm(help, base, done.error, env);
  // Joining again keeps their record, with the new token.
  const again = await tokenRenewed(env, done.athleteId, done.accessToken, done.scope);
  const rec = (again && (await findMember(env, done.athleteId))?.rec) || (await newMember(env, { ...done, via: "intervals" }));
  return connectorPage(request, base, help, { name: done.name, garmin: !!rec.garminKey, garminOff: await garminOff(env, done.athleteId) });
}
