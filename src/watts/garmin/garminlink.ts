// A rider's connection to Garmin (src/garmin/connect.ts): kept on their account record as
//   garminLink: { user, access, refresh, exp, permissions, at, paused?, history? }   (both tokens encrypted)
// and, to find the rider when Garmin sends data for its own user id, watts:garmin-user:<Garmin user id> = <athleteId>.
//
// What Garmin sent is kept apart from the rest, so that disconnecting can delete all of it:
//   watts:gday:<date>     one day: { daily, sleep, hrv, stress, vo2, acts: { <activity id>: activity } }
// It's left out of the backups (src/db/backup.ts), or a copy would outlive the connection.

import { askHistory, endGarminAccess, HISTORY_TYPES, refreshGarmin, type GarminTokens } from "../../garmin/connect.js";
import { addDays, openSecret, sealSecret } from "../../util.js";
import { isOwner, readAccount, riderPrefix, updateAccount } from "../account/account.js";
import { report } from "../messages/alerts.js";
import { withoutSent } from "./garminplan.js";
import { updateRecord } from "../record.js";
import type { Env } from "../../types.js";

export const GARMIN_KINDS = ["gday", "comparison"];
const userKey = (user: string) => "watts:garmin-user:" + user;

/** Whose Garmin account this is, or null. */
export const riderOfGarmin = (env: Env, user: string) => env.USERS.get(userKey(user));

/** Where one rider's records are, for an env that isn't theirs yet: riderEnv's rider id ("" for the owner). */
export const spaceOf = async (env: Env, athleteId: string) => ((await isOwner({ athleteId }, env)) ? "" : athleteId);

const sealed = async (env: Env, t: GarminTokens) => ({
  access: await sealSecret(env, t.access),
  refresh: await sealSecret(env, t.refresh),
  exp: t.exp,
});

/** Keep a new connection. Returns what's wrong, or null. */
export async function saveGarminLink(
  env: Env,
  athleteId: string,
  got: { user: string; tokens: GarminTokens; permissions: string[] },
): Promise<string | null> {
  const [taken, rec] = await Promise.all([riderOfGarmin(env, got.user), readAccount(env, athleteId)]);
  if (!rec) return "Sign in again, then connect Garmin.";
  if (taken && taken !== athleteId) return "That Garmin account is already connected to another rider.";
  // Another Garmin account than before: the old one's data goes first.
  if (rec.garminLink && rec.garminLink.user !== got.user) await disconnectGarmin(env, athleteId);
  const link = {
    user: got.user,
    ...(await sealed(env, got.tokens)),
    permissions: got.permissions,
    at: new Date().toISOString(),
  };
  if (!(await updateAccount(env, athleteId, (old) => ({ ...old, garminLink: link }))))
    return "Sign in again, then connect Garmin.";
  await env.USERS.put(userKey(got.user), athleteId);
  return null;
}

export const setGarminPermissions = (env: Env, athleteId: string, permissions: string[]) =>
  updateAccount(env, athleteId, (rec) =>
    rec.garminLink ? { ...rec, garminLink: { ...rec.garminLink, permissions } } : undefined,
  );

/** Paused: what Garmin sends is dropped unread, and what's here stays for as long as it would have (60 days). Garmin has
 *  no pause of its own; it isn't told, so that going on needs no new sign-in. */
export const pauseGarmin = (env: Env, athleteId: string, paused: boolean) =>
  updateAccount(env, athleteId, (rec) => {
    if (!rec.garminLink || !!rec.garminLink.paused === paused) return undefined;
    const { paused: _, ...link } = rec.garminLink;
    return { ...rec, garminLink: paused ? { ...link, paused: new Date().toISOString() } : link };
  });

/** A token for this rider's requests to Garmin, renewed when it has run out. Null without a connection. */
export async function garminAccess(env: Env, athleteId: string): Promise<string | null> {
  const link = (await readAccount(env, athleteId))?.garminLink;
  if (!link) return null;
  if (link.exp > Date.now()) return String(await openSecret(env, link.access));
  const fresh = await refreshGarmin(env, String(await openSecret(env, link.refresh))),
    kept = await sealed(env, fresh);
  await updateAccount(env, athleteId, (rec) =>
    rec.garminLink?.user === link.user ? { ...rec, garminLink: { ...rec.garminLink, ...kept } } : undefined,
  );
  return fresh.access;
}

export const HISTORY_DAYS = 30;
/** Ask Garmin for the month before the connection. Kept as history: { at, left, denied? }, left being the types to ask for
 *  again. Only with Garmin's permission for older data: an app with Starter access doesn't get it, so nobody is asked for it on
 *  Garmin's page. Garmin's documents don't say how long a stretch may be; 30 days is what others use. */
export const mayAskHistory = (link: any) => !!link?.permissions?.includes("HISTORICAL_DATA_EXPORT");
export async function getGarminHistory(env: Env, athleteId: string) {
  const link = (await readAccount(env, athleteId))?.garminLink;
  if (!link || link.paused || !mayAskHistory(link)) return;
  const access = await garminAccess(env, athleteId).catch(() => null),
    to = Math.floor(Date.now() / 1000);
  const types: string[] = link.history?.left || HISTORY_TYPES;
  const got = await Promise.all(
    types.map(async (t) => ({
      t,
      ...(access
        ? await askHistory(access, t, to - HISTORY_DAYS * 86400, to)
        : { got: "later" as const, why: undefined }),
    })),
  );
  const left = got.filter((x) => x.got !== "ok" && x.got !== "had"),
    denied = left.some((x) => x.got === "denied") || undefined;
  const why = left.map((x) => x.why).filter(Boolean);
  if (why.length) await report(env, "Asking Garmin for older data", new Error(why.join("; ")));
  await updateAccount(env, athleteId, (rec) =>
    rec.garminLink?.user === link.user
      ? {
          ...rec,
          garminLink: {
            ...rec.garminLink,
            history: { at: new Date().toISOString(), left: left.map((x) => x.t), denied },
          },
        }
      : undefined,
  );
}

/** The rider disconnects, or leaves Watts Next: Garmin is told, and everything it sent is deleted. */
export async function disconnectGarmin(env: Env, athleteId: string) {
  if (!(await readAccount(env, athleteId))?.garminLink) return;
  // What's here goes even when Garmin doesn't answer; what it sends afterwards belongs to nobody and is dropped.
  try {
    const access = await garminAccess(env, athleteId);
    if (access) await endGarminAccess(access);
  } catch (e) {
    await report(env, "Telling Garmin that a rider disconnected", e);
  }
  await forgetGarmin(env, athleteId);
}

/** Delete the connection and the data it brought, without telling Garmin (it's what Garmin asks for on its side). */
export async function forgetGarmin(env: Env, athleteId: string) {
  const user = (await readAccount(env, athleteId))?.garminLink?.user;
  // First, so that data arriving right now has nowhere to go.
  if (user) await env.USERS.delete(userKey(user));
  await updateAccount(env, athleteId, ({ garminLink, ...rec }) => (garminLink ? rec : undefined));
  const space = await spaceOf(env, athleteId);
  await dropGarminData(env, space);
  // The Readiness page's copies of it (garminready.ts), which are kept 14 days. A day ahead: the rider's date may be.
  const today = new Date().toISOString().slice(0, 10),
    prefix = riderPrefix(space) || "watts:";
  await Promise.all(Array.from({ length: 17 }, (_, i) => env.USERS.delete(`${prefix}garmin:${addDays(today, 1 - i)}`)));
  // And what the plan worked out from it.
  await updateRecord(env, prefix + "plan", (plan: any) => withoutSent(plan));
}

/** Delete everything Garmin sent about one rider (spaceOf). */
export async function dropGarminData(env: Env, space: string) {
  const store = env.USERS as any;
  if (store.dropKinds) return store.dropKinds(space || "owner", GARMIN_KINDS);
  // Previews: everything is in KV.
  for (const kind of GARMIN_KINDS) {
    const prefix = `watts:${space ? `u:${space}:` : ""}${kind}:`;
    let cursor: string | undefined;
    do {
      const page: any = await env.USERS.list({ prefix, cursor });
      await Promise.all(page.keys.map((k: any) => env.USERS.delete(k.name)));
      cursor = page.list_complete ? undefined : page.cursor;
    } while (cursor);
  }
}
