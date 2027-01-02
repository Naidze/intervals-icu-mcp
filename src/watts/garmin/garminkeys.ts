// What's left of riders' own Garmin Personal API keys. Watts Next used them until December 2026; now riders sign in at
// Garmin instead (garminlink.ts). The connector's Garmin tools still work with a member's own key, so:
//
// - a key still on a rider's record goes to the connector if they're a member there, and is then deleted here;
// - the owner's switch for members' keys (Settings, Owner) is kept here, as before (garminOff in src/bridge/links.ts).

import { isOwner, updateAccount } from "../account/account.js";
import { openSecret } from "../../util.js";
import type { Env } from "../../types.js";

const OFF_KEY = "watts:garmin-off"; // shared: { at }

/** When the owner switched the connector's Garmin keys off, or null while they're on. */
export const garminOffSince = (env: Env): Promise<string | null> =>
  env.USERS.get<any>(OFF_KEY, "json").then((x) => x?.at || null);
export const setGarminOff = (env: Env, off: boolean) =>
  off ? env.USERS.put(OFF_KEY, JSON.stringify({ at: new Date().toISOString() })) : env.USERS.delete(OFF_KEY);

/** Whether this athlete's Garmin key must not be used. Never true for the owner. */
export const garminOffFor = async (env: Env, athleteId: string) =>
  !!(await garminOffSince(env)) && !(await isOwner({ athleteId }, env));

/** The 24-hour token that was made with a key. */
export const forgetGarminToken = (env: Env, athleteId: string) => env.USERS.delete("watts_garmin_token:" + athleteId);

const withoutKey = ({ garminKey: _, garminSavedAt: __, ...rec }: any) => rec;
/** A rider's record without its key, which leaves Watts Next here. hadGarminKey: they're told so (news.tsx). */
export async function dropGarminKey(env: Env, athleteId: string, rec: any) {
  if (!rec?.garminKey) return rec;
  const out = { ...withoutKey(rec), hadGarminKey: true };
  try {
    const garminKey = String(await openSecret(env, rec.garminKey));
    await env.MCP?.keepGarminKey(athleteId, { garminKey, garminSavedAt: rec.garminSavedAt });
    await updateAccount(env, athleteId, (old) =>
      old.garminKey ? { ...withoutKey(old), hadGarminKey: true } : undefined,
    );
    await forgetGarminToken(env, athleteId);
  } catch (e: any) {
    // Not deleted before the connector has it: tried again the next time this record is read.
    console.log("Garmin key not handed over:", String(e?.message || e));
  }
  return out;
}
