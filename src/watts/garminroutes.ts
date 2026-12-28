// Connecting and disconnecting Garmin (src/garmin/connect.ts), when Garmin's secrets are set. The buttons are in Settings and
// the setup guide (garmincard.tsx).

import { endGarminCookie, finishGarmin, startGarmin } from "../garmin/connect.js";
import { garminOffered } from "./garmincard.js";
import { disconnectGarmin, getGarminHistory, pauseGarmin, saveGarminLink } from "./garminlink.js";
import { redirect, type Visit } from "./visit.js";

export async function garminRoutes({ env, base, path, method, url, request, owner, ctx }: Visit): Promise<Response | null> {
  if (!path.startsWith("/garmin/") || !garminOffered(env, owner)) return null;
  const id = String(owner.athleteId), shared = ctx.sharedEnv;
  if (path === "/garmin/connect" && method === "GET") return startGarmin(env, url.origin + base + "/garmin/callback", id, url.searchParams.get("back") === "setup" ? "setup" : "settings");
  if (path === "/garmin/callback" && method === "GET") {
    const got = await finishGarmin(env, request, id);
    const error = "error" in got ? got.error : await saveGarminLink(shared, id, got);
    if (!error) await getGarminHistory(shared, id).catch(() => null); // the button in Settings asks again
    return redirect(`${base}/${got.back}?${error ? "glinkerr=" + encodeURIComponent(error) : "glink=on"}#garmin`, { "set-cookie": endGarminCookie });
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
