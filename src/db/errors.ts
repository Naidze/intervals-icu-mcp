// What failed, one row per kind (table errors), for the alerts to the owner (src/watts/messages/alerts.ts). Kept 30 days.

import type { D1Database } from "@cloudflare/workers-types";
import { withTables } from "./schema.js";
import { stamp } from "./store.js";

const DAY = 86400; // seconds
const ago = (seconds: number) => stamp(Date.now() / 1000 - seconds);

/** It happened n more times. Counting starts over after a quiet day. */
export const countError = (db: D1Database, kind: string, what: string, message: string, n: number) =>
  withTables(db, () =>
    db
      .prepare(
        `INSERT INTO errors (kind, what, message, times, first_at, last_at) VALUES (?1, ?2, ?3, ?4, ?5, ?5) ON CONFLICT DO UPDATE SET message = excluded.message,
        times = CASE WHEN last_at < ?6 THEN excluded.times ELSE times + excluded.times END, first_at = CASE WHEN last_at < ?6 THEN excluded.first_at ELSE first_at END, last_at = excluded.last_at`,
      )
      .bind(kind, what, message, n, stamp(), ago(DAY))
      .run(),
  );

/** Whether to tell the owner now: from its `min`th time, once a day, and at most `max` alerts a day in all. One
 *  statement, so of several instances at the same moment only one gets a yes. */
export async function claimAlert(db: D1Database, kind: string, min: number, max: number) {
  const { results } = await db
    .prepare(
      `UPDATE errors SET told_at = ?2 WHERE kind = ?1 AND times >= ?4 AND (told_at IS NULL OR told_at < ?3) AND (SELECT count(*) FROM errors WHERE told_at >= ?3) < ?5
      RETURNING times, first_at, (SELECT count(*) FROM errors WHERE told_at >= ?3) AS mails`,
    )
    .bind(kind, stamp(), ago(DAY), min, max)
    .all<{ times: number; first_at: string; mails: number }>();
  return results[0] || null;
}

/** Not told after all: the next time it fails tries again. */
export const unclaimAlert = (db: D1Database, kind: string) =>
  withTables(db, () => db.prepare("UPDATE errors SET told_at = NULL WHERE kind = ?1").bind(kind).run());

/** Errors of the last 7 days, newest first. */
export const recentErrors = async (db: D1Database) =>
  (
    await withTables(db, () =>
      db
        .prepare("SELECT what, message, times, last_at FROM errors WHERE last_at >= ?1 ORDER BY last_at DESC LIMIT 10")
        .bind(ago(7 * DAY))
        .all<{ what: string; message: string; times: number; last_at: string }>(),
    )
  ).results;

export const dropOldErrors = (db: D1Database) =>
  withTables(db, () =>
    db
      .prepare("DELETE FROM errors WHERE last_at < ?1")
      .bind(ago(30 * DAY))
      .run(),
  );
