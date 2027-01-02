// Watts Next's data in D1 behind the same get / put / delete the code uses for Workers KV: src/index.ts puts this in
// place of env.USERS when the WATTS_DB binding is there. Keys that have a table (placeOf, schema.ts) go to the
// database; everything else (connector sign-ins, short-lived copies) goes to KV as before.
// Without the binding (previews, tests) everything is in KV.

import type { D1Database } from "@cloudflare/workers-types";
import { EXPIRING, TABLES, TABLE_NAMES, placeOf, withTables, type Place, type Table } from "./schema.js";

// Times in the database: UTC text that sorts by time ("2026-12-23 14:05:00").
export const stamp = (seconds = Date.now() / 1000) =>
  new Date(seconds * 1000).toISOString().slice(0, 19).replace("T", " ");

// One statement reads any number of keys from any tables (D1's free plan allows 50 queries per request). ?1 is a JSON
// list of [table, ...key columns]; every lookup uses the table's primary key.
const READ = `SELECT j.key AS i, CASE j.value->>0 ${TABLE_NAMES.map(
  (t) =>
    `WHEN '${t}' THEN (SELECT CASE WHEN data IS NULL THEN 'x' ELSE ifnull(expires_at, '') || '|' || data END FROM ${t} WHERE ${TABLES[t].map((c, n) => `${c} = j.value->>${n + 1}`).join(" AND ")})`,
).join(" ")} END AS v FROM json_each(?1) AS j`;

const upsert = (t: Table) => {
  const cols = [...TABLES[t], "data", "updated_at", "expires_at"];
  return `INSERT INTO ${t} (${cols.join(", ")}) VALUES (${cols.map((_, i) => "?" + (i + 1)).join(", ")}) ON CONFLICT DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at, expires_at = excluded.expires_at`;
};
export async function putRow(db: D1Database, p: Place, data: string | null, expires: string | null = null) {
  await withTables(db, () =>
    db
      .prepare(upsert(p.table))
      .bind(...p.id, data, stamp(), expires)
      .run(),
  );
}

// The same, only when the row still holds `before` (null: no row, an empty one or one past its time).
export async function swapRow(
  db: D1Database,
  p: Place,
  data: string,
  before: string | null,
  expires: string | null = null,
): Promise<boolean> {
  const cols = [...TABLES[p.table], "data", "updated_at", "expires_at"],
    n = cols.length + 1;
  const is = TABLES[p.table].map((c, i) => `${c} = ?${i + 1}`).join(" AND "),
    set = [n - 3, n - 2, n - 1];
  // A missing row was deleted: a change to it doesn't bring it back.
  const change =
    before != null
      ? `UPDATE ${p.table} SET data = ?${set[0]}, updated_at = ?${set[1]}, expires_at = ?${set[2]} WHERE ${is} AND data = ?${n}`
      : `INSERT INTO ${p.table} (${cols.join(", ")}) VALUES (${cols.map((_, i) => "?" + (i + 1)).join(", ")}) ON CONFLICT DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at, expires_at = excluded.expires_at
       WHERE ${p.table}.data IS ?${n}${before == null ? ` OR ${p.table}.expires_at <= ?${set[1]}` : ""}`;
  const values = [...p.id, data, stamp(), expires, before];
  let tries = 0;
  const { meta } = await withTables(
    db,
    () => (
      tries++,
      db
        .prepare(change)
        .bind(...values)
        .run()
    ),
  );
  if (meta.changes) return true;
  // Sent twice after a lost connection: the first one may have been saved.
  return tries > 1 && (await readRows(db, [p]))[0] === data;
}

// Read rows: for each place its data, null when it's deleted or expired, undefined when there is no row.
export async function readRows(db: D1Database, places: Place[]): Promise<(string | null | undefined)[]> {
  const arg = JSON.stringify(places.map((p) => [p.table, ...p.id]));
  const { results } = await withTables(db, () => db.prepare(READ).bind(arg).all<{ i: number; v: string | null }>());
  const out: (string | null | undefined)[] = places.map(() => undefined);
  for (const { i, v } of results) {
    if (v == null) continue;
    const bar = v.indexOf("|"),
      exp = v.slice(0, bar);
    out[i] = v === "x" || (exp && exp <= stamp()) ? null : v.slice(bar + 1);
  }
  return out;
}

// The store for one request.
export function wattsStore(kv: any, db: D1Database) {
  let used = 0; // queries so far (free plan: 50 per request), for the morning run to stop in time
  // Reads asked for in the same moment (a page asks for all its records up front) go out as one query.
  let waiting: { place: Place; ok: (v: string | null) => void; no: (e: any) => void }[] = [];
  const flush = async () => {
    const batch = waiting;
    waiting = [];
    used++;
    try {
      const rows = await readRows(
        db,
        batch.map((b) => b.place),
      );
      batch.forEach((b, i) => b.ok(rows[i] ?? null));
    } catch (e) {
      batch.forEach((b) => b.no(e));
    }
  };
  const read = (place: Place) =>
    new Promise<string | null>((ok, no) => {
      if (!waiting.length) queueMicrotask(flush);
      waiting.push({ place, ok, no });
    });

  return {
    get(key: string, type?: any) {
      const place = placeOf(key);
      if (!place) return kv.get(key, type);
      const t = typeof type === "string" ? type : type?.type;
      return read(place).then((v) => (v != null && t === "json" ? JSON.parse(v) : v));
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
      return swapRow(db, place, value, before, ttl ? stamp(Date.now() / 1000 + ttl) : null);
    },
    async delete(key: string) {
      const place = placeOf(key);
      if (!place) return kv.delete(key);
      used++;
      const where = TABLES[place.table].map((c, i) => `${c} = ?${i + 1}`).join(" AND ");
      await withTables(db, () =>
        db
          .prepare(`DELETE FROM ${place.table} WHERE ${where}`)
          .bind(...place.id)
          .run(),
      );
    },
    // Every sign-in of one athlete (null: those without one).
    async endSessions(athleteId: string | null, keep: string | null = null) {
      used++;
      const { results } = await withTables(db, () =>
        db
          .prepare("DELETE FROM sessions WHERE rider_id IS ?1 AND session_hash IS NOT ?2 RETURNING session_hash")
          .bind(athleteId, keep)
          .all<{ session_hash: string }>(),
      );
      return results.length;
    },
    // Everything a rider other than the owner has (deleteRiderData, src/watts/account/rider.ts). `keys`: theirs in KV, the
    // short-lived copies.
    async wipe(riderId: string, keys: string[]) {
      const own = TABLE_NAMES.filter((t) => t !== "accounts" && (TABLES[t] as readonly string[]).includes("rider_id"));
      await withTables(db, () =>
        db.batch(own.map((t) => db.prepare(`DELETE FROM ${t} WHERE rider_id = ?1`).bind(riderId))),
      );
      await Promise.all(keys.map((k) => kv.delete(k)));
    },
    // One rider's activity_data of some kinds (src/watts/garmin/garminlink.ts). rider: "owner" for the owner.
    async dropKinds(rider: string, kinds: string[]) {
      used++;
      await withTables(db, () =>
        db
          .prepare("DELETE FROM activity_data WHERE rider_id = ?1 AND kind IN (SELECT value FROM json_each(?2))")
          .bind(rider, JSON.stringify(kinds))
          .run(),
      );
    },
  };
}

// Rows past their time (every night).
export async function tidy(db: D1Database) {
  await withTables(db, () =>
    db.batch(EXPIRING.map((t) => db.prepare(`DELETE FROM ${t} WHERE expires_at <= ?1`).bind(stamp()))),
  );
}
