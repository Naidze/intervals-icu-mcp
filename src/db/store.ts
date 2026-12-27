// Watts Next's data in D1 behind the same get / put / delete the code uses for Workers KV: src/index.ts puts this in
// place of env.USERS when the WATTS_DB binding is there. Keys that have a table (placeOf, schema.ts) go to the
// database; everything else (connector sign-ins, short-lived copies) goes to KV as before.
//
// Moving over (copy.ts copies the old records in the background): until that's done, a key with no row yet is read
// from KV, so nothing looks missing. A row in the database always wins, and a delete leaves an empty row so the old
// record can't come back.
//
// KV_BACKUP: every change is also saved to KV, so going back to KV (removing the binding) loses nothing. A failed
// backup write never fails the change itself. Turn it off once the database has proven itself: it's what still uses
// KV's 1,000 free writes a day.

import type { D1Database } from "@cloudflare/workers-types";
import { EXPIRING, TABLES, TABLE_NAMES, placeOf, withTables, type Place, type Table } from "./schema.js";

export const KV_BACKUP = true;

// Times in the database: UTC text that sorts by time ("2026-12-23 14:05:00").
export const stamp = (seconds = Date.now() / 1000) => new Date(seconds * 1000).toISOString().slice(0, 19).replace("T", " ");

// One statement reads any number of keys from any tables (D1's free plan allows 50 queries per request). ?1 is a JSON
// list of [table, ...key columns]; every lookup uses the table's primary key.
const READ = `SELECT j.key AS i, CASE j.value->>0 ${TABLE_NAMES.map(
  (t) => `WHEN '${t}' THEN (SELECT CASE WHEN data IS NULL THEN 'x' ELSE ifnull(expires_at, '') || '|' || data END FROM ${t} WHERE ${TABLES[t].map((c, n) => `${c} = j.value->>${n + 1}`).join(" AND ")})`,
).join(" ")} END AS v FROM json_each(?1) AS j`;

const upsert = (t: Table) => {
  const cols = [...TABLES[t], "data", "updated_at", "expires_at"];
  return `INSERT INTO ${t} (${cols.join(", ")}) VALUES (${cols.map((_, i) => "?" + (i + 1)).join(", ")}) ON CONFLICT DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at, expires_at = excluded.expires_at`;
};
// Many rows at once, from a JSON list of [...key columns, data, expires_at]. Rows already there are left alone.
const insertMany = (t: Table) => {
  const n = TABLES[t].length;
  return `INSERT INTO ${t} (${TABLES[t].join(", ")}, data, updated_at, expires_at) SELECT ${TABLES[t].map((_, i) => `value->>${i}`).join(", ")}, value->>${n}, ?2, value->>${n + 1} FROM json_each(?1) WHERE true ON CONFLICT DO NOTHING`;
};

export const COPY_STATE: Place = { table: "app_state", id: ["kv-copy"] };
export interface CopyState {
  started: number; // seconds
  cursor?: string | null;
  copied: number;
  done?: number;
}
// Whether the copy from KV is finished, per database, as far as this Worker instance knows. It never goes back.
const copied = new WeakSet<object>();
export const copyDone = (db: D1Database) => copied.has(db);
export const noteCopy = (db: D1Database, s: CopyState | null) => void (s?.done && copied.add(db));

export async function putRow(db: D1Database, p: Place, data: string | null, expires: string | null = null) {
  await withTables(db, () => db.prepare(upsert(p.table)).bind(...p.id, data, stamp(), expires).run());
}

// The same, only when the row still holds `before` (null: no row, an empty one or one past its time).
export async function swapRow(db: D1Database, p: Place, data: string, before: string | null, expires: string | null = null): Promise<boolean> {
  const cols = [...TABLES[p.table], "data", "updated_at", "expires_at"], n = cols.length + 1;
  const is = TABLES[p.table].map((c, i) => `${c} = ?${i + 1}`).join(" AND "), set = [n - 3, n - 2, n - 1];
  // Once everything is in the database, a missing row was deleted: a change to it doesn't bring it back. Before that, it
  // may still be in KV only.
  const change = before != null && copyDone(db)
    ? `UPDATE ${p.table} SET data = ?${set[0]}, updated_at = ?${set[1]}, expires_at = ?${set[2]} WHERE ${is} AND data = ?${n}`
    : `INSERT INTO ${p.table} (${cols.join(", ")}) VALUES (${cols.map((_, i) => "?" + (i + 1)).join(", ")}) ON CONFLICT DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at, expires_at = excluded.expires_at
       WHERE ${p.table}.data IS ?${n}${before == null ? ` OR ${p.table}.expires_at <= ?${set[1]}` : ""}`;
  const values = [...p.id, data, stamp(), expires, before];
  let tries = 0;
  const { meta } = await withTables(db, () => (tries++, db.prepare(change).bind(...values).run()));
  if (meta.changes) return true;
  // Sent twice after a lost connection: the first one may have been saved.
  return tries > 1 && (await readRows(db, [p]))[0] === data;
}

export interface Row extends Place {
  data: string | null;
  expires?: string | null;
}
const MAX_PARAM = 1_000_000; // characters in one statement's JSON (D1 takes 2 MB)
export async function insertRows(db: D1Database, rows: Row[]) {
  const lists: { table: Table; json: string[]; size: number }[] = [];
  for (const r of rows) {
    const json = JSON.stringify([...r.id, r.data, r.expires ?? null]);
    let list = lists.find((l) => l.table === r.table && l.size + json.length < MAX_PARAM);
    if (!list) lists.push((list = { table: r.table, json: [], size: 0 }));
    list.json.push(json);
    list.size += json.length;
  }
  for (const l of lists) await withTables(db, () => db.prepare(insertMany(l.table)).bind(`[${l.json.join(",")}]`, stamp()).run());
}

// Read rows: for each place its data, null when it's deleted or expired, undefined when there is no row.
export async function readRows(db: D1Database, places: Place[]): Promise<(string | null | undefined)[]> {
  const arg = JSON.stringify(places.map((p) => [p.table, ...p.id]));
  const { results } = await withTables(db, () => db.prepare(READ).bind(arg).all<{ i: number; v: string | null }>());
  const out: (string | null | undefined)[] = places.map(() => undefined);
  for (const { i, v } of results) {
    if (v == null) continue;
    const bar = v.indexOf("|"), exp = v.slice(0, bar);
    out[i] = v === "x" || (exp && exp <= stamp()) ? null : v.slice(bar + 1);
  }
  return out;
}

// The store for one request. exec: its context, to finish a KV backup write after the answer.
export function wattsStore(kv: any, db: D1Database, exec: any = null) {
  let used = 0; // queries so far (free plan: 50 per request), for the morning run to stop in time
  // Reads asked for in the same moment (a page asks for all its records up front) go out as one query.
  let waiting: { key: string; place: Place; ok: (v: string | null) => void; no: (e: any) => void }[] = [];
  const flush = async () => {
    const batch = waiting;
    waiting = [];
    used++;
    try {
      // Until the copy from KV is known to be done, ask about it in the same query.
      const ask = !copyDone(db);
      const rows = await readRows(db, [...batch.map((b) => b.place), ...(ask ? [COPY_STATE] : [])]);
      if (ask) {
        const s = rows.pop();
        noteCopy(db, s ? JSON.parse(s) : null);
      }
      const old = !copyDone(db);
      batch.forEach((b, i) => (rows[i] === undefined && old ? Promise.resolve(kv.get(b.key)).then(b.ok, b.no) : b.ok(rows[i] ?? null)));
    } catch (e) {
      batch.forEach((b) => b.no(e));
    }
  };
  const read = (key: string, place: Place) =>
    new Promise<string | null>((ok, no) => {
      if (!waiting.length) queueMicrotask(flush);
      waiting.push({ key, place, ok, no });
    });

  // The KV copy of a change. KV refuses a second write to a key within a second: then try once more, with what the
  // database holds by that time.
  const backup = async (key: string, place: Place, write: () => Promise<any>) => {
    if (!KV_BACKUP) return;
    try {
      await write();
    } catch {
      const again = (async () => {
        await new Promise((r) => setTimeout(r, 1200));
        const v = await read(key, place);
        await (v == null ? kv.delete(key) : kv.put(key, v));
      })().catch((e) => console.log("KV backup failed:", key.split(":").slice(0, 2).join(":"), String(e?.message || e)));
      if (exec?.waitUntil) exec.waitUntil(again);
      else await again;
    }
  };

  return {
    get(key: string, type?: any) {
      const place = placeOf(key);
      if (!place) return kv.get(key, type);
      const t = typeof type === "string" ? type : type?.type;
      return read(key, place).then((v) => (v != null && t === "json" ? JSON.parse(v) : v));
    },
    used: () => used,
    getWithMetadata: (...a: any[]) => kv.getWithMetadata(...a),
    list: (...a: any[]) => kv.list(...a),
    async put(key: string, value: any, opts?: any) {
      const place = placeOf(key);
      if (!place) return kv.put(key, value, opts);
      const ttl = Number(opts?.expirationTtl) || 0;
      used++;
      await putRow(db, place, String(value), ttl ? stamp(Date.now() / 1000 + ttl) : null);
      await backup(key, place, () => kv.put(key, value, opts));
    },
    // Save only when what's stored is still `before` (null: nothing). Returns whether it did. See src/watts/record.ts.
    async swap(key: string, value: string, before: string | null, opts?: any): Promise<boolean> {
      const place = placeOf(key);
      if (!place) {
        if (((await kv.get(key)) ?? null) !== before) return false;
        await kv.put(key, value, opts);
        return true;
      }
      const ttl = Number(opts?.expirationTtl) || 0;
      used++;
      if (!(await swapRow(db, place, value, before, ttl ? stamp(Date.now() / 1000 + ttl) : null))) return false;
      await backup(key, place, () => kv.put(key, value, opts));
      return true;
    },
    async delete(key: string) {
      const place = placeOf(key);
      if (!place) return kv.delete(key);
      used++;
      if (copyDone(db)) {
        const where = TABLES[place.table].map((c, i) => `${c} = ?${i + 1}`).join(" AND ");
        await withTables(db, () => db.prepare(`DELETE FROM ${place.table} WHERE ${where}`).bind(...place.id).run());
      } else await putRow(db, place, null);
      // Always in KV too: what a rider deletes is gone from the old copy as well.
      await kv.delete(key);
    },
    // Every sign-in of one athlete (null: those without one). The KV copies go too.
    async endSessions(athleteId: string | null, keep: string | null = null) {
      used++;
      const { results } = await withTables(db, () => db.prepare("DELETE FROM sessions WHERE rider_id IS ?1 AND session_hash IS NOT ?2 RETURNING session_hash").bind(athleteId, keep).all<{ session_hash: string }>());
      await Promise.all(results.map((r) => kv.delete("watts:sid:" + r.session_hash)));
      return results.length;
    },
    // Everything a rider other than the owner has (deleteRiderData, src/watts/rider.ts). `keys`: their keys in KV,
    // which get an empty row first while the copy is still running, so it can't bring them back.
    async wipe(riderId: string, keys: string[]) {
      if (!copyDone(db)) await insertRows(db, keys.flatMap((k) => placeOf(k) || []).map((p) => ({ ...p, data: null })));
      const own = TABLE_NAMES.filter((t) => t !== "accounts" && (TABLES[t] as readonly string[]).includes("rider_id"));
      const sql = (t: Table) => (copyDone(db) ? `DELETE FROM ${t} WHERE rider_id = ?1` : `UPDATE ${t} SET data = NULL WHERE rider_id = ?1`);
      await withTables(db, () => db.batch(own.map((t) => db.prepare(sql(t)).bind(riderId))));
      await Promise.all(keys.map((k) => kv.delete(k)));
    },
  };
}

// Rows past their time, and the empty rows deletes left during the copy (every night).
export async function tidy(db: D1Database) {
  if (!copyDone(db)) return;
  await withTables(db, () =>
    db.batch([
      ...EXPIRING.map((t) => db.prepare(`DELETE FROM ${t} WHERE expires_at <= ?1 OR data IS NULL`).bind(stamp())),
      ...TABLE_NAMES.filter((t) => !EXPIRING.includes(t)).map((t) => db.prepare(`DELETE FROM ${t} WHERE data IS NULL`)),
    ]),
  );
}
