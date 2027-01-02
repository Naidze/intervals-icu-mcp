// Each rider's own Watts Next data: plan, coach chat, check-ins, ride and strength traces, cached athlete info.
//
// The code everywhere uses fixed keys (watts:plan, watts:checkin:<date>, ...). riderEnv gives a request an env
// whose USERS rewrites those keys into the rider's own space, so the rest of the code doesn't need to know
// whose data it is:
//   the owner          watts:plan              (unchanged: the original single-user keys, nothing to migrate)
//   any other rider    watts:u:<athleteId>:plan
// Keys shared by everyone (sessions, the owner pick, webhook link) are left as they are.

import { RIDERS_KEY, addRider, allRiders, approve, dropRider, seen } from "../../db/riders.js";
import { dropBackups } from "../../db/backup.js";
import { report } from "../messages/alerts.js";
import { endAllSessions } from "./auth.js";
import { sealRecord, withCred } from "../../credentials.js";
import { accountKey, isOwner, readAccount, riderPrefix, updateAccount } from "./account.js";
import { updateRecord } from "../record.js";
import { disconnectGarmin } from "../garmin/garminlink.js";
import { dropGarminKey, forgetGarminToken } from "../garmin/garminkeys.js";
import { openSecret, sealSecret } from "../../util.js";
import { ownerClaudeKey } from "../coach/claude.js";
import type { Day, Env } from "../../types.js";

const SHARED = [
  "watts:sid:",
  "watts:owner",
  "watts:webhook:",
  "watts:ai-out",
  "watts:u:",
  "watts:riders",
  "watts:rider:",
  "watts:vapid",
  "watts:garmin-off",
  "watts:garmin-user:",
];

const isRiderKey = (key: string) =>
  typeof key === "string" && key.startsWith("watts:") && !SHARED.some((p) => key.startsWith(p));

export function scopedKV(kv: any, riderId: any) {
  const prefix = riderPrefix(riderId);
  if (!prefix || !kv) return kv;
  const k = (key: string) => (isRiderKey(key) ? prefix + key.slice("watts:".length) : key);
  return {
    // Whose space this is (kvquiet.ts keeps its notes per rider).
    scope: prefix,
    ...(kv.used ? { used: () => kv.used() } : {}),
    get: (key: any, ...rest: any) => kv.get(k(key), ...rest),
    getWithMetadata: (key: any, ...rest: any) => kv.getWithMetadata(k(key), ...rest),
    put: (key: any, ...rest: any) => kv.put(k(key), ...rest),
    ...(kv.swap ? { swap: (key: any, ...rest: any) => kv.swap(k(key), ...rest) } : {}),
    delete: (key: any) => kv.delete(k(key)),
    list: (opts: any = {}) => (opts.prefix && isRiderKey(opts.prefix) ? listScoped(kv, prefix, opts) : kv.list(opts)),
  };
}

// Listing inside a rider's space gives back names as the code knows them (watts:...).
async function listScoped(kv: any, prefix: any, opts: any) {
  const page = await kv.list({ ...opts, prefix: prefix + opts.prefix.slice("watts:".length) });
  return { ...page, keys: page.keys.map((x: any) => ({ ...x, name: "watts:" + x.name.slice(prefix.length) })) };
}

// The env for one rider: same bindings and secrets, USERS scoped to their data. Never the owner's Anthropic key
// (the owner pays for it): a rider's coach chat uses Claude only with their own key (riderClaudeKey), set on the
// request's env in index.ts.
export const riderEnv = (env: Env, riderId: string) =>
  riderPrefix(riderId) ? { ...env, USERS: scopedKV(env.USERS, riderId), ANTHROPIC_API_KEY: undefined } : env;

// Every key a rider has, for "Delete my data" (never the owner's: their keys aren't under watts:u:).
export async function deleteRiderData(env: Env, riderId: string) {
  const prefix = riderPrefix(riderId);
  if (!prefix) return 0;
  let cursor: string | undefined;
  const keys: string[] = [];
  do {
    const page = await env.USERS.list({ prefix, cursor });
    keys.push(...page.keys.map((x: any) => x.name));
    cursor = page.list_complete ? null : (page as any).cursor;
  } while (cursor);
  // With the database (src/db/store.ts): their rows there, then what KV has (short-lived copies).
  const store: any = env.USERS;
  if (store.wipe) await store.wipe(riderId, keys);
  else await Promise.all(keys.map((k) => env.USERS.delete(k)));
  return keys.length;
}

// A rider's Intervals.icu access and keys (account.ts), with `cred` for intervals(). Riders don't need to be connector
// members: signing in to Watts Next saves their record.
export async function riderRecord(env: Env, athleteId: any) {
  if (!athleteId) return null;
  const id = String(athleteId),
    rec = await dropGarminKey(env, id, await fromConnector(env, id, await readAccount(env, id)));
  return hasAccess(rec) ? withCred(env, rec, accountKey(id)) : null;
}
const hasAccess = (rec: any) => !!(rec?.accessToken || rec?.apiKey);

// Watts Next used to read some records from the connector: the owner's, and those of riders who
// signed in before Watts Next kept its own. They're copied here once; fromConnector: when that was done.
async function fromConnector(env: Env, id: string, rec: any) {
  const owner = !rec?.fromConnector && (await isOwner({ athleteId: id }, env));
  if (!owner && (hasAccess(rec) || !(await listRiders(env))[id])) return rec;
  // Undefined: the connector didn't answer. Asked again next time.
  const m = await env.MCP?.member(id).catch(
    (e: any) => void console.log("the connector didn't answer:", String(e?.message || e)),
  );
  if (m === undefined || (!m && !rec)) return rec || null;
  const newer = (a: any, b: any) => String(a || "") > String(b || "");
  const out = { ...(rec || { name: m!.name, athleteId: id }), fromConnector: new Date().toISOString() };
  if (m && hasAccess(m) && (!hasAccess(rec) || newer(m.tokenSavedAt, rec.savedAt)))
    Object.assign(out, { accessToken: m.accessToken, apiKey: m.apiKey, scope: m.scope, savedAt: m.tokenSavedAt });
  const sealed = await sealRecord(env, out);
  await env.USERS.put(accountKey(id), JSON.stringify(sealed)).catch((e: any) =>
    console.log("account not copied:", String(e?.message || e)),
  );
  return sealed;
}

// email: where to send a new rider's "You're in" email. Signing in again keeps the rider's consent, their Garmin connection and Anthropic key, and the address for the "You're in" email (mail.tsx).
export async function saveRiderRecord(
  env: Env,
  athleteId: string,
  name: any,
  accessToken: any,
  scope = "",
  email: string | null = null,
) {
  const token = await sealSecret(env, accessToken),
    mail = email ? await sealSecret(env, email) : null;
  await updateRecord(env, accountKey(athleteId), (prev) => ({
    name: String(name || athleteId).slice(0, 80),
    athleteId,
    accessToken: token,
    scope,
    savedAt: new Date().toISOString(),
    ...(prev?.fromConnector ? { fromConnector: prev.fromConnector } : {}),
    ...(prev?.garminLink ? { garminLink: prev.garminLink } : {}),
    // A key from before (garminkeys.ts) that still has to go to the connector.
    ...(prev?.garminKey ? { garminKey: prev.garminKey, garminSavedAt: prev.garminSavedAt } : {}),
    ...(prev?.hadGarminKey ? { hadGarminKey: true } : {}),
    ...(prev?.garminPast ? { garminPast: prev.garminPast } : {}),
    ...(prev?.garminMail ? { garminMail: prev.garminMail } : {}),
    ...(mail
      ? { approvalEmail: mail, approvalEmailAt: new Date().toISOString() }
      : prev?.approvalEmail
        ? { approvalEmail: prev.approvalEmail, approvalEmailAt: prev.approvalEmailAt }
        : {}),
    ...(prev?.consent ? { consent: prev.consent } : {}),
    ...(prev?.anthropicKey ? { anthropicKey: prev.anthropicKey, anthropicSavedAt: prev.anthropicSavedAt } : {}),
  }));
}

// Riders other than the owner: rows in the database (src/db/riders.ts), or without it one KV record: { <athleteId>: { name, joined, seen, approved } }.
// Signing in with Intervals.icu asks to join (approved: false); the owner approves riders in Settings.
// "seen" is the last day they opened Watts Next (written at most once a day: KV's free plan allows 1,000 writes a
// day), so the morning run can look after the most recently active riders first.
export const DEFAULT_MAX_RIDERS = 10;
const MAX_WAITING = 20;
export const maxRiders = (env: Env) => Math.max(0, Number(env.WATTS_MAX_RIDERS) || DEFAULT_MAX_RIDERS);

export const listRiders = async (env: Env): Promise<Record<string, any>> =>
  env.WATTS_DB ? allRiders(env.WATTS_DB) : (await env.USERS.get<any>(RIDERS_KEY, "json")) || {};
const saveRiders = (env: Env, all: any) => env.USERS.put(RIDERS_KEY, JSON.stringify(all));
export const approvedCount = (all: Record<string, any>) => Object.values(all).filter((r) => r.approved).length;

// Ask to join. Returns the rider's entry (isNew: they hadn't asked before), or null when too many are already waiting.
export async function requestRider(env: Env, athleteId: string | number, name: any, today: Day) {
  const all = await listRiders(env);
  if (all[athleteId]) return all[athleteId];
  if (Object.values(all).filter((r) => !r.approved).length >= MAX_WAITING) return null;
  all[athleteId] = { name: String(name || athleteId).slice(0, 80), joined: today, seen: today, approved: false };
  if (env.WATTS_DB) {
    const isNew = await addRider(env.WATTS_DB, String(athleteId), all[athleteId].name, today);
    return { ...all[athleteId], isNew };
  }
  await saveRiders(env, all);
  return { ...all[athleteId], isNew: true };
}

// The owner lets a rider in. Returns false when Watts Next is full (maxRiders approved riders).
export async function approveRider(env: Env, athleteId: string) {
  const all = await listRiders(env);
  if (!all[athleteId]) return false;
  if (all[athleteId].approved) return true;
  if (env.WATTS_DB) {
    const ok = await approve(env.WATTS_DB, athleteId, maxRiders(env));
    if (ok) await startGuide(env, athleteId);
    return ok;
  }
  if (approvedCount(all) >= maxRiders(env)) return false;
  all[athleteId].approved = true;
  await saveRiders(env, all);
  await startGuide(env, athleteId);
  return true;
}
// A rider just let in gets the first steps on Today (firststeps.tsx), unless they already train here. They're let in
// either way.
async function startGuide(env: Env, athleteId: string) {
  const space = riderEnv(env, athleteId).USERS;
  try {
    if ((await space.get("watts:plan")) || (await space.get("watts:suggest"))) return;
    await space.put("watts:start", JSON.stringify({ at: new Date().toISOString(), done: [] }));
  } catch (e: any) {
    console.log("first steps not saved:", String(e?.message || e));
  }
}

export async function touchRider(env: Env, athleteId: string, today: Day) {
  const all = await listRiders(env);
  if (!all[athleteId] || all[athleteId].seen === today) return;
  if (env.WATTS_DB) return void (await seen(env.WATTS_DB, athleteId, today));
  all[athleteId].seen = today;
  await saveRiders(env, all);
}

export async function removeRider(env: Env, athleteId: string) {
  // First, so letting them in again later doesn't bring old sign-ins back.
  await endAllSessions(env, String(athleteId));
  await disconnectGarmin(env, String(athleteId)).catch((e) => report(env, "Disconnecting a rider's Garmin", e));
  await env.USERS.delete(accountKey(athleteId));
  await forgetGarminToken(env, athleteId);
  if (env.WATTS_DB) await dropRider(env.WATTS_DB, athleteId);
  // After their row: a backup being made at this moment looks for it and then deletes itself.
  await dropBackups(env, String(athleteId)).catch((e) => report(env, "Deleting a rider's backups", e));
  if (env.WATTS_DB) return;
  const all = await listRiders(env);
  if (!all[athleteId]) return;
  delete all[athleteId];
  await saveRiders(env, all);
}

// Daily AI allowance for riders other than the owner, so a few riders can't use up the free Workers AI
// quotas everyone shares. Counted in the rider's own space (watts:aiuse:<date>), kept two days.
// The morning review and coach note aren't counted: they run at most a few times a day anyway.
export const AI_LIMITS: Record<string, number> = { chat: 15, plan: 3 };

// Count one use; false when today's allowance of this kind is used up. `env` is the rider's (riderEnv).
export async function takeAI(env: Env, kind: string | number, today: Day) {
  const key = "watts:aiuse:" + today;
  const used = await updateRecord(
    env,
    key,
    (u) => ((u?.[kind] || 0) >= AI_LIMITS[kind] ? undefined : { ...u, [kind]: (u?.[kind] || 0) + 1 }),
    { expirationTtl: 2 * 86400 },
  );
  return !!used;
}

// A rider's own Anthropic API key (Settings → Coach AI): kept encrypted (CREDENTIALS_KEY) on their record
// watts:rider:<id>, used only for their own coach chat and sent only to Anthropic. rec: that record (rider.owner),
// or read here. Returns the plain key or null.
export async function riderClaudeKey(env: Env, rec: any) {
  if (!rec?.anthropicKey) return null;
  return (await openSecret(env, rec.anthropicKey).catch(() => null)) || null;
}
// A rider space's env with its Anthropic key: a rider's own saved key, or for the owner ("") the key saved in
// Settings, else the ANTHROPIC_API_KEY secret. renv is riderEnv(sharedEnv, riderId), which already drops the
// owner's secret for riders. Returns { env, source } (source "saved" | "secret" | null).
export async function withClaudeKey(
  sharedEnv: Env,
  renv: Env,
  riderId: string,
  rec: any,
): Promise<{ env: Env; source: string | null }> {
  if (riderPrefix(riderId)) {
    const key = await riderClaudeKey(sharedEnv, rec);
    return key ? { env: { ...renv, ANTHROPIC_API_KEY: String(key) }, source: "saved" } : { env: renv, source: null };
  }
  const saved = await ownerClaudeKey(renv).catch(() => null);
  if (saved) return { env: { ...renv, ANTHROPIC_API_KEY: String(saved.key) }, source: "saved" };
  return { env: renv, source: renv.ANTHROPIC_API_KEY ? "secret" : null };
}
// Save (key) or remove (null) a rider's Anthropic key. False when they have no record to keep it on.
export async function setRiderClaudeKey(env: Env, athleteId: string, key: string | null) {
  if (!athleteId) return false;
  const sealed = key ? await sealSecret(env, key) : null;
  return !!(await updateAccount(env, athleteId, ({ anthropicKey: _, anthropicSavedAt: __, ...rec }) =>
    sealed ? { ...rec, anthropicKey: sealed, anthropicSavedAt: new Date().toISOString() } : rec,
  ));
}
