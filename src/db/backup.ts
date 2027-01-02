// Daily backups of what riders can't get back by signing in again: plan, coach chat, check-ins, finished sessions and
// settings (src/index.ts, WATCH_CRON). One encrypted file per rider and day in Workers KV, apart from the database:
//
//   backup:<rider>:<YYYY-MM-DD>          kept 7 days, Sunday's 28 days (KV deletes them by itself)
//   backup:<rider>:<YYYY-MM-DDTHH:MM:SS> what was there just before a restore, kept 7 days
//
// Encrypted with a key made from CREDENTIALS_KEY, and tied to its name: a file can't be read, changed or passed off as
// another rider's or day's without anyone noticing. Never in a backup: sign-ins, access to Intervals.icu, Garmin and
// Anthropic keys, and the devices that get notifications. Riders get those back by signing in and adding them again.
//
// Deleting a rider deletes their backups (dropBackups), also from the list of last backups. Something they delete themselves, like a chat message, is gone
// from the last backup after 28 days (KEEP_WEEKLY); the privacy policy says so.

import type { D1Database } from "@cloudflare/workers-types";
import type { Env } from "../types.js";
import { allRiders } from "./riders.js";
import { TABLES, withTables, type Place, type Table } from "./schema.js";
import { readRows, stamp } from "./store.js";
import { withoutSent } from "../watts/garmin/garminplan.js";

const KEEP_DAILY = 7,
  KEEP_WEEKLY = 28; // days
const PER_RUN = 3; // riders per hourly run: a free plan run has little computing time and 50 database queries
const OWNER = "owner";

// What goes in, and rows that stay out of it (and that a restore leaves alone).
const PARTS: { table: Table; except?: string }[] = [
  { table: "plans" },
  { table: "chats" },
  { table: "checkins" },
  // Not what Garmin sent: a rider who disconnects Garmin has that deleted, copies included.
  { table: "activity_data", except: "kind IN ('gday', 'comparison')" },
  { table: "rider_settings", except: "name = 'claude-key'" },
];
const where = (p: { except?: string }) => `rider_id = ?1${p.except ? ` AND NOT (${p.except})` : ""}`;

/** Rows as [...key columns after rider_id, data, updated_at, expires_at]. */
type Rows = (string | null)[][];
interface Copy {
  v: 1;
  rider: string;
  at: string;
  who: Record<string, any> | null; // their row in `riders`; null for the owner
  rows: Partial<Record<Table, Rows>>;
}

// ---- encryption ----

async function aes(env: Env) {
  if (!env.CREDENTIALS_KEY) throw new Error("Backups need the CREDENTIALS_KEY secret in Cloudflare.");
  const raw = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode("watts-next backups\n" + env.CREDENTIALS_KEY),
  );
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}
const named = (key: string, iv: Uint8Array) =>
  ({ name: "AES-GCM", iv, additionalData: new TextEncoder().encode(key) }) as any;

async function seal(env: Env, key: string, text: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(
    await crypto.subtle.encrypt(named(key, iv), await aes(env), new TextEncoder().encode(text)),
  );
  const out = new Uint8Array(12 + ct.length);
  out.set(iv);
  out.set(ct, 12);
  return out;
}
async function open(env: Env, key: string): Promise<string> {
  const file = await env.USERS.get(key, "arrayBuffer");
  if (!file) throw new Error("That backup isn't there any more.");
  const all = new Uint8Array(file),
    k = await aes(env);
  try {
    return new TextDecoder().decode(await crypto.subtle.decrypt(named(key, all.slice(0, 12)), k, all.slice(12)));
  } catch {
    throw new Error("The backup can't be read: it's damaged, or CREDENTIALS_KEY changed since it was made.");
  }
}

// ---- one rider ----

async function read(db: D1Database, rider: string): Promise<Copy> {
  // One batch: everything as it was at the same moment.
  const res = await withTables(db, () =>
    db.batch<any>([
      db.prepare("SELECT * FROM riders WHERE rider_id = ?1").bind(rider),
      ...PARTS.map((p) =>
        db
          .prepare(
            `SELECT * FROM ${p.table} WHERE ${where(p)} AND data IS NOT NULL AND (expires_at IS NULL OR expires_at > ?2)`,
          )
          .bind(rider, stamp()),
      ),
    ]),
  );
  const cols = (t: Table) => [...TABLES[t].slice(1), "data", "updated_at", "expires_at"];
  // A plan without what was worked out from Garmin's data, for the same reason as `except` above.
  for (const r of res[1 + PARTS.findIndex((p) => p.table === "plans")].results) {
    const plan = r.data.includes('"sent":true') && withoutSent(JSON.parse(r.data));
    if (plan) r.data = JSON.stringify(plan);
  }
  return {
    v: 1,
    rider,
    at: stamp(),
    who: res[0].results[0] || null,
    rows: Object.fromEntries(
      PARTS.map((p, i) => [p.table, res[i + 1].results.map((r) => cols(p.table).map((c) => r[c] ?? null))]),
    ),
  };
}

const isRider = async (db: D1Database, id: string) =>
  (await withTables(db, () => db.prepare("SELECT 1 AS x FROM riders WHERE rider_id = ?1").bind(id).all())).results
    .length > 0;

/** Save a copy of one rider's data. Null when they have none, or left meanwhile. */
async function save(env: Env, rider: string, name: string, days: number) {
  const db = env.WATTS_DB!,
    copy = await read(db, rider);
  if (rider !== OWNER && !copy.who) return null;
  if (!PARTS.some((p) => copy.rows[p.table]!.length)) return null;
  const key = `backup:${rider}:${name}`,
    file = await seal(env, key, JSON.stringify(copy));
  await env.USERS.put(key, file, { expirationTtl: days * 86400 });
  // Deleted their data while this was being written: this copy goes too.
  if (rider !== OWNER && !(await isRider(db, rider))) {
    await env.USERS.delete(key);
    return null;
  }
  return { key, bytes: file.length };
}

/** Put a rider's data back as it was in a copy, all of it or nothing. What's there now is saved first. */
export async function restore(env: Env, key: string) {
  const db = env.WATTS_DB!,
    copy: Copy = JSON.parse(await open(env, key));
  if (copy.v !== 1 || !key.startsWith(`backup:${copy.rider}:`))
    throw new Error("That isn't a backup this version can read.");
  await save(env, copy.rider, new Date().toISOString().slice(0, 19), KEEP_DAILY);
  const now = stamp(),
    list: any[] = [];
  let rows = 0;
  if (copy.who) {
    const { rider_id, name, joined, seen, approved } = copy.who;
    list.push(
      db
        .prepare(
          "INSERT INTO riders (rider_id, name, joined, seen, approved) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT DO NOTHING",
        )
        .bind(rider_id, name, joined, seen, approved),
    );
  }
  for (const p of PARTS) {
    const keys = TABLES[p.table].slice(1),
      n = keys.length;
    list.push(db.prepare(`DELETE FROM ${p.table} WHERE ${where(p)}`).bind(copy.rider));
    const sql = `INSERT INTO ${p.table} (${["rider_id", ...keys, "data", "updated_at", "expires_at"].join(", ")}) SELECT ?1, ${[...keys, "data", "updated_at", "expires_at"].map((_, i) => `value->>${i}`).join(", ")} FROM json_each(?2)`;
    const live = (copy.rows[p.table] || []).filter((r) => !r[n + 2] || r[n + 2]! > now).map((r) => JSON.stringify(r));
    rows += live.length;
    for (const part of parts(live)) list.push(db.prepare(sql).bind(copy.rider, `[${part.join(",")}]`));
  }
  await withTables(db, () => db.batch(list));
  return { rider: copy.rider, rows };
}
// In pieces of about a million characters (one value in D1 holds 2 MB).
function parts(rows: string[]) {
  const out: string[][] = [];
  let size = Infinity;
  for (const r of rows) {
    if (size + r.length > 1_000_000) (out.push([]), (size = 0));
    out[out.length - 1].push(r);
    size += r.length;
  }
  return out;
}

/** Every backup of a rider, when their data is deleted. */
export async function dropBackups(env: Env, rider: string) {
  if (!rider) return;
  // Forgotten too: if they come back, the backup deleted here isn't missed.
  if (env.WATTS_DB) await note(env.WATTS_DB, { [rider]: null });
  const prefix = `backup:${rider}:`;
  // Today's by name too: KV can take a minute to list a new one.
  const keys = new Set([prefix + new Date().toISOString().slice(0, 10), ...(await listKeys(env, prefix))]);
  await Promise.all([...keys].map((k) => env.USERS.delete(k)));
}

async function listKeys(env: Env, prefix: string) {
  const out: string[] = [];
  let cursor: string | undefined;
  do {
    const page: any = await env.USERS.list({ prefix, cursor });
    out.push(...page.keys.map((x: any) => x.name));
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  return out;
}
/** The copies there are, by rider ("owner" for the owner), newest first. Read from KV, so also after losing the database. */
export async function listBackups(env: Env): Promise<Record<string, string[]>> {
  const out: Record<string, string[]> = {};
  for (const key of await listKeys(env, "backup:")) {
    const [, rider, ...rest] = key.split(":");
    (out[rider] ||= []).push(rest.join(":"));
  }
  for (const list of Object.values(out)) list.sort().reverse();
  return out;
}

// ---- every day ----

const STATE: Place = { table: "app_state", id: ["backup"] };
/** The last copy of each rider. */
export type BackupState = Record<string, { day: string; key?: string; bytes?: number }>;
export async function backupState(db: D1Database): Promise<BackupState> {
  const [v] = await readRows(db, [STATE]);
  return v ? JSON.parse(v) : {};
}

/** Change only these riders' entries (null: take it out), so a rider who leaves during a run stays forgotten. */
async function note(
  db: D1Database,
  change: Record<string, { day: string; key: string | null; bytes: number | null } | null>,
) {
  const sql = `INSERT INTO app_state (name, data, updated_at) VALUES ('backup', json_patch('{}', ?1), ?2)
    ON CONFLICT DO UPDATE SET data = json_patch(coalesce(app_state.data, '{}'), ?1), updated_at = excluded.updated_at`;
  await withTables(db, () => db.prepare(sql).bind(JSON.stringify(change), stamp()).run());
}

/** Copy the riders that have no copy of today yet, a few per run. Each time the copy before is opened first, so a backup
 *  that can't be read is found out the next day and not when it's needed. fail: told about each problem. */
export async function backupStep(env: Env, fail: (what: string, e: any) => Promise<unknown>, now = new Date()) {
  const db = env.WATTS_DB;
  if (!db || !env.USERS) return;
  const today = now.toISOString().slice(0, 10),
    days = now.getUTCDay() === 0 ? KEEP_WEEKLY : KEEP_DAILY;
  const [was, riders] = await Promise.all([backupState(db), allRiders(db)]);
  const ids = [OWNER, ...Object.keys(riders).filter((id) => riders[id].approved)];
  const due = ids
    .filter((id) => was[id]?.day !== today)
    .sort((a, b) => (was[a]?.day || "").localeCompare(was[b]?.day || ""));
  if (!due.length) return;
  const left = Object.keys(was).filter((id) => !ids.includes(id));
  if (left.length) await note(db, Object.fromEntries(left.map((id) => [id, null])));
  for (const id of due.slice(0, PER_RUN)) {
    const last = was[id]?.key;
    if (last) await open(env, last).catch((e) => fail("Checking a backup", e));
    try {
      const made = await save(env, id, today, days);
      if (made || id === OWNER || (await isRider(db, id)))
        await note(db, { [id]: { day: today, key: made?.key || null, bytes: made?.bytes || null } });
    } catch (e) {
      await fail("The daily backup", e);
    }
  }
}
