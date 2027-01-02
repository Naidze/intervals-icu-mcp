// The Watts Next database (Cloudflare D1, named "watts-next", binding WATTS_DB): its tables, and which table each of
// the code's keys lives in.
//
// The code keeps addressing its data by key (watts:plan, watts:checkin:<date>, and watts:u:<athleteId>:... for riders
// other than the owner, see src/watts/account/rider.ts); src/db/store.ts turns a key into a row here. `data` is what the code
// saved: JSON, or a short text; the other columns are for reading. Credentials in it are encrypted as before (sealSecret).
//
// Not here, still in Workers KV: the connector's own sign-in data (user:, athlete:, oauth_*:, ioauth:, garmin_token:,
// config:) and short-lived copies that are fetched again when they're gone (KV_ONLY below).

import type { D1Database } from "@cloudflare/workers-types";

// The key columns of each table, in order.
export const TABLES = {
  accounts: ["rider_id"], // a rider's Intervals.icu access and own Anthropic key (encrypted)
  sessions: ["session_hash"], // Watts Next sign-ins
  plans: ["rider_id"],
  chats: ["rider_id"], // coach chat, last 20 messages
  checkins: ["rider_id", "day"],
  activity_data: ["rider_id", "kind", "ref"], // kind: ride | best | lift | te (graphs, debrief, training effect), gday (sent by Garmin), comparison (readiness); ref: <day> or <day>:<activity>
  notification_settings: ["rider_id"], // devices signed up, kinds switched on or off, reminder hour, what was last sent
  rider_settings: ["rider_id", "name"], // phone tabs, gym kit, own sessions, weights lifted, run pace, HR zones, facts for the coach, first steps...
  ai_usage: ["rider_id", "name"], // AI allowance per day, Claude tokens per month
  app_state: ["name"], // shared: owner pick, riders' Garmin keys switched off, which rider a Garmin account belongs to, webhook link, push key, progress of the copy from KV, last backups, when the timed jobs last ran
} as const;
export type Table = keyof typeof TABLES;
export const TABLE_NAMES = Object.keys(TABLES) as Table[];

// Tables whose rows can expire (checked on every read; removed every night).
export const EXPIRING: Table[] = ["sessions", "checkins", "activity_data", "rider_settings", "ai_usage"];

// Riders other than the owner: real columns, so they can be counted and searched (src/db/riders.ts).
const RIDERS = `CREATE TABLE IF NOT EXISTS riders (
  rider_id TEXT PRIMARY KEY, name TEXT NOT NULL, joined TEXT NOT NULL, seen TEXT NOT NULL, approved INTEGER NOT NULL DEFAULT 0
) WITHOUT ROWID`;

// What went wrong, one row per kind of error, for the emails to the owner (src/watts/messages/alerts.ts). No rider's name or id.
// times: since it last was quiet for a day. told_at: when the owner was last emailed about it.
export const ERRORS = `CREATE TABLE IF NOT EXISTS errors (
  kind TEXT PRIMARY KEY, what TEXT NOT NULL, message TEXT NOT NULL, times INTEGER NOT NULL, first_at TEXT NOT NULL, last_at TEXT NOT NULL, told_at TEXT
) WITHOUT ROWID`;

// For reading the tables in the Cloudflare dashboard: columns worked out from `data` by the database itself, so they
// always match it and take no space or writes. Keys and tokens show only as "has one".
// No commas inside these expressions: the dashboard's table viewer splits the definition there, finds columns that
// don't exist and crashes on the table.
const json = (path: string, type = "TEXT") =>
  `${type} AS (CASE WHEN json_valid(data) THEN data->>'${path}' END) VIRTUAL`;
const has = (path: string) => `INTEGER AS (CASE WHEN json_valid(data) THEN data->>'${path}' IS NOT NULL END) VIRTUAL`;
const count = (path: string) =>
  `INTEGER AS (CASE WHEN json_valid(data) THEN json_array_length(data->'${path}') END) VIRTUAL`;
const READABLE: Partial<Record<Table, Record<string, string>>> = {
  accounts: {
    name: json("$.name"),
    signed_in: json("$.savedAt"),
    scope: json("$.scope"),
    has_garmin_key: has("$.garminKey"),
    has_anthropic_key: has("$.anthropicKey"),
  },
  sessions: { rider_id: json("$.athleteId"), created: json("$.created") },
  plans: {
    goal: json("$.goal.type"),
    goal_name: json("$.goal.name"),
    goal_date: json("$.goal.date"),
    sport: json("$.goal.sport"),
    level: json("$.level"),
    starts: json("$.start"),
    weeks: count("$.weeks"),
  },
  chats: { messages: count("$") },
  checkins: { feel: json("$.feel", "INTEGER"), sick: json("$.sick", "INTEGER"), at: json("$.at") },
  notification_settings: {
    devices: count("$.subs"),
    turned_off: json("$.off"),
    turned_on: json("$.on"),
    reminder_hour: json("$.hour", "INTEGER"),
    last_sent: json("$.sent"),
    reminders_day: json("$.day.date"),
    reminders_sent: json("$.day.n", "INTEGER"),
    waiting: json("$.pending.msg.title"),
  },
  ai_usage: {
    chats: json("$.chat", "INTEGER"),
    plans: json("$.plan", "INTEGER"),
    claude_answers: json("$.msgs", "INTEGER"),
    claude_tokens_out: json("$.output", "INTEGER"),
  },
};

// Ready-made lists for the dashboard's console, e.g. SELECT * FROM planned_sessions WHERE date >= date('now').
const VIEWS = [
  `CREATE VIEW IF NOT EXISTS planned_sessions AS SELECT p.rider_id, s.value->>'date' AS date, s.value->>'workoutId' AS workout, s.value->>'status' AS status,
  round((s.value->>'$.actual.time') / 60.0) AS minutes, s.value->>'$.actual.load' AS load, s.value->>'$.actual.score' AS score, s.value->>'adapted' AS adapted, w.value->>'n' AS week, w.value->>'phase' AS phase
  FROM plans p, json_each(p.data, '$.weeks') w, json_each(w.value, '$.sessions') s`,
  `CREATE VIEW IF NOT EXISTS chat_messages AS SELECT c.rider_id, m.key + 1 AS n, m.value->>'at' AS at, m.value->>'role' AS role, m.value->>'text' AS text
  FROM chats c, json_each(c.data) m`,
  `CREATE VIEW IF NOT EXISTS rider_overview AS SELECT r.rider_id, r.name, r.status, r.joined, r.seen, p.goal, p.goal_date, p.weeks, p.updated_at AS plan_changed,
  (SELECT max(day) FROM checkins c WHERE c.rider_id = r.rider_id AND c.data IS NOT NULL) AS last_checkin, (SELECT updated_at FROM chats c WHERE c.rider_id = r.rider_id AND c.data IS NOT NULL) AS last_chat
  FROM (SELECT 'owner' AS rider_id, 'Owner' AS name, 'owner' AS status, NULL AS joined, NULL AS seen
    UNION ALL SELECT rider_id, name, CASE approved WHEN 1 THEN 'approved' ELSE 'waiting' END, joined, seen FROM riders) r
  LEFT JOIN plans p ON p.rider_id = r.rider_id`,
];

const createTable = (t: Table) => {
  const cols = TABLES[t];
  return `CREATE TABLE IF NOT EXISTS ${t} (
  ${[...cols.map((c) => `${c} TEXT NOT NULL`), ...Object.entries(READABLE[t] || {}).map(([c, def]) => `${c} ${def}`), "updated_at TEXT NOT NULL", "expires_at TEXT", "data TEXT"].join(",\n  ")},
  PRIMARY KEY (${cols.join(", ")})
) WITHOUT ROWID`;
};

// Raised with every step in MIGRATIONS (migrate.ts); kept in app_state, "schema".
export const VERSION = 4;
export const setVersion = `INSERT INTO app_state (name, data, updated_at) VALUES ('schema', '${VERSION}', datetime('now')) ON CONFLICT DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`;

// Times are UTC text, "2026-12-23 14:05:00".
export const SCHEMA = [RIDERS, ERRORS, ...TABLE_NAMES.map(createTable), ...VIEWS, setVersion];

// Run a query; the very first one on a new database creates the tables. One more try after a lost connection: every
// query here gives the same result when it runs twice.
export async function withTables<T>(db: D1Database, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (e: any) {
    if (/no such table/i.test(String(e?.message || e))) await db.batch(SCHEMA.map((s) => db.prepare(s)));
    return run();
  }
}

// Make a table again with today's definition, keeping its rows. For inside one batch: all of it happens, or nothing.
export const remake = (t: Table) => {
  const cols = [...TABLES[t], "data", "updated_at", "expires_at"].join(", ");
  return [
    `ALTER TABLE ${t} RENAME TO ${t}_old`,
    createTable(t),
    `INSERT INTO ${t} (${cols}) SELECT ${cols} FROM ${t}_old`,
    `DROP TABLE ${t}_old`,
  ];
};
export const dropViews = VIEWS.map((v) => `DROP VIEW IF EXISTS ${v.match(/EXISTS (\w+)/)![1]}`);
export const makeViews = VIEWS;

// ---- keys to rows ----

export interface Place {
  table: Table;
  id: string[]; // values of the table's key columns
}

// Short-lived copies and counters that stay in KV.
export const KV_ONLY = ["watts:garmin:", "watts:icu:", "watts:athlete", "watts:ai-cool", "watts:ai-out"];
export const kvOnly = (k: string) =>
  KV_ONLY.some((p) => (p.endsWith(":") ? k.startsWith(p) : k === p || k === p + "-why"));

const OWNER = "owner"; // rider_id of the owner, whose keys carry no athlete id
const SETTINGS = new Set([
  "tabs",
  "apple",
  "kit",
  "figure",
  "look",
  "gym",
  "weights",
  "runpace",
  "runby",
  "rideby",
  "hrzones",
  "hrbefore",
  "thrskip",
  "gftp",
  "claude-key",
  "brain",
  "suggest",
  "start",
  "learn",
  "sleep-target",
  "wear",
  "garmin-seen",
  "year",
  "years",
  "history",
]);
const SHARED_STATE = new Set(["owner", "vapid", "garmin-off", "webhook:link", "webhook:last"]);

// Where a key's data is in the database; null for a key that stays in KV.
export function placeOf(key: string): Place | null {
  if (typeof key !== "string" || !key.startsWith("watts:")) return null;
  let rest = key.slice("watts:".length),
    rider = OWNER;
  if (rest.startsWith("u:")) {
    const end = rest.indexOf(":", 2);
    if (end < 0) return null;
    rider = rest.slice(2, end);
    rest = rest.slice(end + 1);
  } else {
    if (rest.startsWith("sid:")) return { table: "sessions", id: [rest.slice(4)] };
    if (rest.startsWith("rider:")) return { table: "accounts", id: [rest.slice(6)] };
    if (SHARED_STATE.has(rest) || rest.startsWith("garmin-user:")) return { table: "app_state", id: [rest] };
  }
  if (!rider || kvOnly("watts:" + rest)) return null;
  if (rest === "plan") return { table: "plans", id: [rider] };
  if (rest === "push") return { table: "notification_settings", id: [rider] };
  if (rest === "chat") return { table: "chats", id: [rider] };
  if (rest.startsWith("checkin:")) return { table: "checkins", id: [rider, rest.slice(8)] };
  const act = rest.match(/^(ride|best|lift|te|gday|comparison):(.+)$/);
  if (act) return { table: "activity_data", id: [rider, act[1], act[2]] };
  if (/^(aiuse|claude-use):/.test(rest)) return { table: "ai_usage", id: [rider, rest] };
  if (SETTINGS.has(rest)) return { table: "rider_settings", id: [rider, rest] };
  return null;
}
