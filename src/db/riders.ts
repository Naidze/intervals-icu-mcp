// Riders other than the owner, one row each (table riders), so two changes at the same moment can't overwrite each
// other. In KV they were one record, train:riders = { <athleteId>: { name, joined, seen, approved } }: it's read in
// once, and kept up to date as the backup (KV_BACKUP).

import type { D1Database } from "@cloudflare/workers-types";
import { withTables, type Place } from "./schema.js";
import { KV_BACKUP, putRow, readRows } from "./store.js";

export const RIDERS_KEY = "train:riders";
const READ_IN: Place = { table: "app_state", id: ["riders-copied"] };
const ready = new WeakSet<object>();

const INSERT = "INSERT INTO riders (rider_id, name, joined, seen, approved) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT DO NOTHING";

async function readIn(kv: any, db: D1Database) {
  if (ready.has(db)) return;
  const [was] = await readRows(db, [READ_IN]);
  if (was == null) {
    const all: Record<string, any> = (await kv.get(RIDERS_KEY, "json")) || {};
    const list = Object.entries(all);
    if (list.length) await db.batch(list.map(([id, r]) => db.prepare(INSERT).bind(id, String(r.name || id), String(r.joined || ""), String(r.seen || ""), r.approved ? 1 : 0)));
    await putRow(db, READ_IN, "1");
  }
  ready.add(db);
}

export async function allRiders(kv: any, db: D1Database): Promise<Record<string, any>> {
  await readIn(kv, db);
  const { results } = await withTables(db, () => db.prepare("SELECT * FROM riders ORDER BY joined, rider_id").all<any>());
  return Object.fromEntries(results.map((r) => [r.rider_id, { name: r.name, joined: r.joined, seen: r.seen, approved: !!r.approved }]));
}

const change = async (kv: any, db: D1Database, sql: string, ...args: any[]) => {
  await readIn(kv, db);
  const res = await withTables(db, () => db.prepare(sql).bind(...args).run());
  if (KV_BACKUP && res.meta.changes) {
    const all = await allRiders(kv, db);
    await Promise.resolve(kv.put(RIDERS_KEY, JSON.stringify(all))).catch((e: any) => console.log("KV backup failed: riders", String(e?.message || e)));
  }
  return res.meta.changes > 0;
};

export const addRider = (kv: any, db: D1Database, id: string, name: string, today: string) => change(kv, db, INSERT, id, name, today, today, 0);
// Only while there's room (max approved riders).
export const approve = (kv: any, db: D1Database, id: string, max: number) =>
  change(kv, db, "UPDATE riders SET approved = 1 WHERE rider_id = ?1 AND approved = 0 AND (SELECT count(*) FROM riders WHERE approved = 1) < ?2", id, max);
export const seen = (kv: any, db: D1Database, id: string, today: string) => change(kv, db, "UPDATE riders SET seen = ?2 WHERE rider_id = ?1 AND seen <> ?2", id, today);
export const dropRider = (kv: any, db: D1Database, id: string) => change(kv, db, "DELETE FROM riders WHERE rider_id = ?1", id);
