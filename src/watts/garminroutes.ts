// Connecting and disconnecting Garmin (src/garmin/connect.ts). Only for the owner while it's being built (the
// privacy policy says it isn't open to riders yet), and only when Garmin's secrets are set. No button for it yet: the owner opens /garmin/connect.

import { endGarminCookie, finishGarmin, garminAppReady, startGarmin } from "../garmin/connect.js";
import { disconnectGarmin, saveGarminLink } from "./garminlink.js";
import { redirect, type Visit } from "./visit.js";

export async function garminRoutes({ env, base, path, method, url, request, owner, ctx }: Visit): Promise<Response | null> {
  if (!path.startsWith("/garmin/") || !garminAppReady(env) || !ctx.isOwner || !owner?.athleteId) return null;
  const id = String(owner.athleteId), shared = ctx.sharedEnv;
  if (path === "/garmin/connect" && method === "GET") return startGarmin(env, url.origin + base + "/garmin/callback", id);
  if (path === "/garmin/callback" && method === "GET") {
    const got = await finishGarmin(env, request, id);
    const error = "error" in got ? got.error : await saveGarminLink(shared, id, got);
    return new Response(error || "Garmin is connected. New data comes in the next time your watch or bike computer syncs.", {
      status: error ? 400 : 200,
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", "set-cookie": endGarminCookie },
    });
  }
  if (path === "/garmin/disconnect" && method === "POST") {
    await disconnectGarmin(shared, id);
    return redirect(base + "/settings#garmin");
  }
  return null;
}
