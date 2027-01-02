// Riders other than the owner, one row each (table riders), so two changes at the same moment can't overwrite each
// other. Without the database they're one KV record, watts:riders = { <athleteId>: { name, joined, seen, approved } }.

import type { D1Database } from "@cloudflare/workers-types";
import { withTables } from "./schema.js";

export const RIDERS_KEY = "watts:riders";

const INSERT =
  "INSERT INTO riders (rider_id, name, joined, seen, approved) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT DO NOTHING";

export async function allRiders(db: D1Database): Promise<Record<string, any>> {
  const { results } = await withTables(db, () =>
    db.prepare("SELECT * FROM riders ORDER BY joined, rider_id").all<any>(),
  );
  return Object.fromEntries(
    results.map((r) => [r.rider_id, { name: r.name, joined: r.joined, seen: r.seen, approved: !!r.approved }]),
  );
}

const change = async (db: D1Database, sql: string, ...args: any[]) =>
  (
    await withTables(db, () =>
      db
        .prepare(sql)
        .bind(...args)
        .run(),
    )
  ).meta.changes > 0;

export const addRider = (db: D1Database, id: string, name: string, today: string) =>
  change(db, INSERT, id, name, today, today, 0);
// Only while there's room (max approved riders).
export const approve = (db: D1Database, id: string, max: number) =>
  change(
    db,
    "UPDATE riders SET approved = 1 WHERE rider_id = ?1 AND approved = 0 AND (SELECT count(*) FROM riders WHERE approved = 1) < ?2",
    id,
    max,
  );
export const seen = (db: D1Database, id: string, today: string) =>
  change(db, "UPDATE riders SET seen = ?2 WHERE rider_id = ?1 AND seen <> ?2", id, today);
export const dropRider = (db: D1Database, id: string) => change(db, "DELETE FROM riders WHERE rider_id = ?1", id);
