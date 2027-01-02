// Connecting and disconnecting Garmin (src/garmin/connect.ts), when Garmin's secrets are set. The buttons are in Settings and
// the setup guide (garmincard.tsx).

import {
  backToApp,
  endGarminCookie,
  finishGarmin,
  finishGarminApp,
  garminAppReady,
  startGarmin,
} from "../../garmin/connect.js";
import { challengeOf } from "../phone/appcode.js";
import { garminOffered } from "./garmincard.js";
import { disconnectGarmin, getGarminHistory, pauseGarmin, saveGarminLink } from "./garminlink.js";
import { type Visit } from "../today/visit.js";
import type { Env } from "../../types.js";
import { redirect } from "../../util.js";

/** Keeps the connection and asks for the month before it. Returns what went wrong, if anything. */
async function link(
  shared: Env,
  id: string,
  got: Awaited<ReturnType<typeof finishGarminApp>>,
): Promise<string | null | undefined> {
  const error = "error" in got ? got.error : await saveGarminLink(shared, id, got);
  if (!error) await getGarminHistory(shared, id).catch(() => null); // the button in Settings asks again
  return error;
}

/** Connecting from the phone app, where the browser isn't signed in: to Garmin, and back to the app. Null: something else. */
export async function garminFromApp(
  env: Env,
  request: Request,
  url: URL,
  base: string,
  path: string,
): Promise<Response | null> {
  if (!path.startsWith("/garmin/") || request.method !== "GET" || !garminAppReady(env)) return null;
  const app = path === "/garmin/app" ? challengeOf(url) : null;
  if (app) return startGarmin(env, url.origin + base + "/garmin/callback", { app });
  const to = path === "/garmin/callback" ? await backToApp(env, request) : null;
  return to
    ? new Response(null, {
        status: 303,
        headers: { location: to, "cache-control": "no-store", "set-cookie": endGarminCookie },
      })
    : null;
}
/** The app hands in what it came back with. Returns what went wrong, if anything. */
export const linkFromApp = async ({ env, ctx, owner }: Visit, code: unknown, secret: unknown) =>
  garminOffered(env, owner)
    ? link(ctx.sharedEnv, String(owner.athleteId), await finishGarminApp(env, code, secret))
    : "Garmin can't be connected at the moment.";

export async function garminRoutes({
  env,
  base,
  path,
  method,
  url,
  request,
  owner,
  ctx,
}: Visit): Promise<Response | null> {
  if (!path.startsWith("/garmin/") || !garminOffered(env, owner)) return null;
  const id = String(owner.athleteId),
    shared = ctx.sharedEnv;
  if (path === "/garmin/connect" && method === "GET")
    return startGarmin(env, url.origin + base + "/garmin/callback", {
      athleteId: id,
      back: url.searchParams.get("back") === "setup" ? "setup" : "settings",
    });
  if (path === "/garmin/callback" && method === "GET") {
    const got = await finishGarmin(env, request, id);
    const error = await link(shared, id, got);
    return redirect(`${base}/${got.back}?${error ? "glinkerr=" + encodeURIComponent(error) : "glink=on"}#garmin`, {
      "set-cookie": endGarminCookie,
    });
  }
  if ((path === "/garmin/pause" || path === "/garmin/resume") && method === "POST") {
    await pauseGarmin(shared, id, path === "/garmin/pause");
    return redirect(`${base}/settings?glink=${path === "/garmin/pause" ? "paused" : "resumed"}#garmin`);
  }
  if (path === "/garmin/history" && method === "POST") {
    await getGarminHistory(shared, id);
    return redirect(base + "/settings#garmin");
  }
  if (path === "/garmin/disconnect" && method === "POST") {
    await disconnectGarmin(shared, id);
    return redirect(base + "/settings?glink=off#garmin");
  }
  return null;
}
