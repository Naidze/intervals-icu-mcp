// The owner's switch for riders' Garmin keys (Settings, Owner). Off: nobody's key but the owner's is used, here or by the
// connector's Garmin tools (garminOff in src/bridge/links.ts), and no new ones are taken. Saved keys stay where they are,
// so switching back on needs nothing from the riders; each can still remove theirs.
//
// riderRecord (rider.ts) leaves the key out of a rider's record while it's off, so garminFor() finds none anywhere and
// everything falls back to Intervals.icu. In its place: garminOff (when it was switched off) and garminKept (they have one).

import { isOwner } from "./account.js";
import type { Child } from "./jsx.js";
import type { Env } from "../types.js";

const OFF_KEY = "watts:garmin-off"; // shared: { at }
const SEEN_KEY = "watts:garmin-seen"; // a rider's own: the `at` they've been told about

/** When the owner switched riders' Garmin keys off, or null while they're on. */
export const garminOffSince = (env: Env): Promise<string | null> => env.USERS.get<any>(OFF_KEY, "json").then((x) => x?.at || null);
export const setGarminOff = (env: Env, off: boolean) => (off ? env.USERS.put(OFF_KEY, JSON.stringify({ at: new Date().toISOString() })) : env.USERS.delete(OFF_KEY));

/** Whether this athlete's Garmin key must not be used. Never true for the owner. */
export const garminOffFor = async (env: Env, athleteId: string) => !!(await garminOffSince(env)) && !(await isOwner({ athleteId }, env));

/** A rider's record without its key while the switch is off. */
export async function withoutGarmin(env: Env, rec: any, off: string | null) {
  if (!rec || !off || (await isOwner(rec, env))) return rec;
  const { garminKey, garminSavedAt, ...rest } = rec;
  return { ...rest, garminOff: off, garminKept: !!garminKey };
}

export const GARMIN_OFF = "Garmin data is turned off in Watts Next for now.";

/** On Today, once, for a rider whose key stopped being used. */
export async function garminOffNews({ env, base, owner }: { env: Env; base: string; owner: any }): Promise<Child> {
  if (!owner?.garminOff || !owner.garminKept || (await env.USERS.get(SEEN_KEY).catch(() => owner.garminOff)) === owner.garminOff) return null;
  return (
    <section class="fsteps news" aria-labelledby="news-h">
      <p class="eyebrow">Garmin</p>
      <h2 id="news-h">Garmin data is turned off</h2>
      <p>Watts Next doesn't use riders' Garmin keys for now. Your readiness comes from Intervals.icu instead, without Body Battery, stress and recovery time. Your plan carries on as before.</p>
      <form method="post" action={`${base}/news`}>
        <button class="small" type="submit" name="garmin" value="ok">
          Got it
        </button>
        <a class="btn ghost small" href={`${base}/settings#garmin`}>
          Your key
        </a>
      </form>
    </section>
  );
}
export const sawGarminOff = async (env: Env, owner: any) => void (owner?.garminOff && (await env.USERS.put(SEEN_KEY, owner.garminOff)));
