// Changes to tables that already exist: each Worker instance looks once at the version kept in the database (app_state,
// "schema") and brings the tables up to date (src/index.ts). A new database starts at the latest version. A change runs
// as one batch, so it happens completely or not at all; requests with the older code keep working, since the columns
// they save to stay the same.

import { ERRORS, VERSION, dropViews, makeViews, remake, setVersion, withTables } from "./schema.js";
import { readRows } from "./store.js";

// version: what brings the one before it up to this version.
const MIGRATIONS: Record<number, () => string[]> = {
  // Definitions without commas in the calculated columns, which crashed the dashboard's table viewer.
  2: () => [
    ...dropViews,
    ...remake("plans"),
    ...remake("chats"),
    ...remake("notification_settings"),
    "ALTER TABLE activity_data DROP COLUMN day",
    ...makeViews,
  ],
  // The errors table (src/watts/messages/alerts.ts).
  3: () => [ERRORS],
  // Notes of the move from KV, finished in December 2026.
  4: () => ["DELETE FROM app_state WHERE name IN ('kv-copy', 'riders-copied', 'kv-clean')"],
};

const current = new WeakSet<object>();
export const upToDate = (db: D1Database) => current.has(db);

export async function migrate(db: D1Database) {
  if (upToDate(db)) return;
  const at = async () => Number((await readRows(db, [{ table: "app_state", id: ["schema"] }]))[0]) || 1;
  const from = await at();
  if (from < VERSION) {
    const steps = Object.entries(MIGRATIONS)
      .filter(([v]) => Number(v) > from)
      .flatMap(([, make]) => make());
    try {
      await withTables(db, () => db.batch([...steps, setVersion].map((s) => db.prepare(s))));
      console.log(`Watts Next database: version ${from} to ${VERSION}`);
    } catch (e) {
      if ((await at()) < VERSION) throw e; // else another instance did it at the same moment
    }
  }
  current.add(db);
}
