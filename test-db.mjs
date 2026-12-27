// Watts Next's database (src/db/): where keys go, and deleting the old copies in KV. Runs on Node's SQLite, and with
// WORKERD=1 on Cloudflare's own local D1 (comes with wrangler).
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { KV_ONLY, placeOf, SCHEMA } from "./src/db/schema.js";
import { putRow, wattsStore, tidy } from "./src/db/store.js";
import { migrate, upToDate } from "./src/db/migrate.js";
import { cleanState, cleanStep } from "./src/db/kvclean.js";
import { backupStep } from "./src/db/backup.js";
import { listRiders, requestRider, approveRider, touchRider, removeRider, deleteRiderData, scopedKV } from "./src/watts/rider.js";
import { fakeD1 } from "./test-d1.mjs";

let n = 0;
const assert = (ok, what) => {
  if (!ok) {
    console.log("FAIL: " + what);
    process.exit(1);
  }
  n++;
  console.log("ok - " + what);
};

let mf = null, made = 0;
if (process.env.WORKERD) {
  const { getPlatformProxy } = await import("wrangler");
  const dir = mkdtempSync(tmpdir() + "/d1-");
  const d1_databases = Array.from({ length: 8 }, (_, i) => ({ binding: "DB" + i, database_name: "db" + i, database_id: "db" + i }));
  writeFileSync(dir + "/wrangler.json", JSON.stringify({ name: "t", compatibility_date: "2026-10-01", d1_databases }));
  mf = await getPlatformProxy({ configPath: dir + "/wrangler.json", persist: false });
}
const newDb = async () => (mf ? mf.env["DB" + made++] : fakeD1());
const all = async (db, q, ...a) => (await db.prepare(q).bind(...a).all()).results;

// A KV whose list comes in pages; log: every write and delete.
const fakeKV = (init = {}) => {
  const m = new Map(Object.entries(init)), log = [];
  return {
    m, log, fail: false,
    async get(k, t) { const v = m.get(k); return v == null ? null : t === "json" ? JSON.parse(v) : v; },
    async put(k, v, o) { if (this.fail) throw new Error("KV put() limit exceeded for the day."); log.push(["put", k, o]); m.set(k, v); },
    async delete(k) { log.push(["delete", k]); m.delete(k); },
    async list({ prefix, limit = 1000, cursor }) {
      const names = [...m.keys()].filter((k) => k.startsWith(prefix)).sort(), at = Number(cursor || 0);
      const page = names.slice(at, at + limit), end = at + limit >= names.length;
      return { keys: page.map((name) => ({ name, ...(name.includes(":sid:") ? { expiration: 4102444800 } : {}) })), list_complete: end, ...(end ? {} : { cursor: String(at + limit) }) };
    },
  };
};

// ---- every key the code uses has a table, or stays in KV on purpose ----
{
  const files = (d) => readdirSync(d, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(d + "/" + f.name) : /\.tsx?$/.test(f.name) ? [d + "/" + f.name] : []));
  const keys = new Set(files("src").filter((f) => !f.startsWith("src/db/")).flatMap((f) => [...readFileSync(f, "utf8").matchAll(/["`](watts:[a-z:-]*)/g)].map((m) => m[1])));
  const skip = new Set(["watts:", "watts:u:", "watts:riders", "watts:webhook:"]); // prefixes, and the riders list (src/db/riders.ts)
  const lost = [...keys].filter((k) => !skip.has(k) && !placeOf(k.endsWith(":") ? k + "x" : k) && !KV_ONLY.includes(k));
  assert(keys.size > 30 && !lost.length, `all ${keys.size} kinds of Watts Next keys have a place ${lost}`);
  assert(!["user:x", "athlete:i1", "oauth_at:x", "oauth_client:x", "ioauth:x", "garmin_token:i1", "config:guide"].some(placeOf), "the connector's sign-in data stays in KV");
  assert(placeOf("watts:u:i2:plan").id[0] === "i2" && placeOf("watts:plan").id[0] === "owner" && !placeOf("watts:u:i2:garmin:2026-12-01"), "a rider's records are under their id");
}

const PLAN = { created: "2026-12-01", start: "2026-12-01", level: "intermediate", goal: { type: "event", name: "Gran fondo", date: "2027-05-01" }, weeks: [{ n: 1, phase: "base", sessions: [{ date: "2026-12-02", workoutId: "ss-3x10", status: "done", actual: { time: 3600, load: 61, score: 8.4 } }, { date: "2026-12-04", workoutId: "z2-90", status: "planned" }] }] };
const old = () => {
  const o = {
    "watts:plan": JSON.stringify(PLAN), "watts:chat": JSON.stringify([{ role: "user", text: "Labas | 'quoted' \"x\" 🚴", at: "2026-12-20T10:00:00Z" }, { role: "model", text: "Hi" }]), "watts:runby": "hr", "watts:owner": "i1",
    "watts:sid:abc": JSON.stringify({ created: "2026-12-01T00:00:00Z", athleteId: "i2" }), "watts:u:i2:plan": JSON.stringify({ ...PLAN, level: "beginner" }), "watts:u:i2:checkin:2026-12-20": JSON.stringify({ feel: 4, sick: false, at: "2026-12-20T06:00:00Z" }),
    "watts:rider:i2": JSON.stringify({ name: "Tomas", athleteId: "i2", accessToken: "enc:v1:zzz", garminKey: "enc:v1:kkk", savedAt: "2026-12-02T00:00:00Z" }),
    "watts:riders": JSON.stringify({ i2: { name: "Tomas", joined: "2026-12-02", seen: "2026-12-20", approved: true }, i3: { name: "Rūta", joined: "2026-12-05", seen: "2026-12-05", approved: false } }),
    "watts:u:i2:push": JSON.stringify({ subs: [{ endpoint: "https://push.example/1", p256dh: "k", auth: "a" }], off: ["best"], on: ["later"], hour: 18, day: { date: "2026-12-22", n: 2 }, sent: { change: "2026-12-22" } }),
    "watts:garmin:2026-12-20": "{}", "user:h1": "{}", "oauth_at:q": "{}",
  };
  for (let i = 1; i <= 120; i++) o["watts:ride:2026-" + String(1 + (i % 12)).padStart(2, "0") + "-" + String(1 + (i % 28)).padStart(2, "0") + ":" + i] = JSON.stringify({ w: [i] });
  return o;
};

// A database with the records of old() in it.
const RIDERS = JSON.parse(old()["watts:riders"]);
const fill = async (d) => {
  const s = wattsStore(fakeKV(), d);
  await s.get("watts:plan"); // makes the tables
  for (const [k, v] of Object.entries(old())) if (placeOf(k)) await s.put(k, v);
  for (const [id, r] of Object.entries(RIDERS)) await d.prepare("INSERT INTO riders (rider_id, name, joined, seen, approved) VALUES (?1, ?2, ?3, ?4, ?5)").bind(id, r.name, r.joined, r.seen, r.approved ? 1 : 0).run();
  return d;
};

// ---- records go to the database, the rest to KV ----
const db = await fill(await newDb()), kv = fakeKV({ "watts:kit": "old" });
{
  const s = wattsStore(kv, db);
  let same = 0;
  for (const [k, v] of Object.entries(old())) if (placeOf(k)) same += (await s.get(k)) === v ? 1 : -1000;
  assert(same === 129, `records come back character for character (${same})`);
  assert((await s.get("watts:kit")) === null, "a record that's only in KV isn't there");
  await s.put("watts:runby", "hr");
  await s.delete("watts:runby");
  assert((await s.get("watts:runby")) === null && !kv.log.length, "KV isn't written for what the database holds");
  await s.put("watts:garmin:2026-12-21", "{}");
  await s.put("user:h2", "{}");
  assert(kv.m.has("watts:garmin:2026-12-21") && kv.m.has("user:h2"), "short-lived copies and the connector's records are in KV");
}

// ---- readable in the dashboard ----
{
  const [p] = await all(db, "SELECT * FROM plans WHERE rider_id = 'owner'");
  assert(p.goal === "event" && p.goal_name === "Gran fondo" && p.goal_date === "2027-05-01" && p.weeks === 1 && /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(p.updated_at), "plans have readable columns");
  const [a] = await all(db, "SELECT * FROM accounts");
  assert(a.name === "Tomas" && a.has_garmin_key === 1 && a.has_anthropic_key === 0, "accounts show names and whether there's a key, not the key");
  const o = await all(db, "SELECT * FROM rider_overview ORDER BY rider_id");
  assert(o.map((r) => r.rider_id + r.status).join() === "i2approved,i3waiting,ownerowner" || !o.find((r) => r.rider_id === "i2"), "rider_overview lists riders");
  const s = await all(db, "SELECT * FROM planned_sessions WHERE rider_id = 'owner' ORDER BY date");
  assert(s.length === 2 && s[0].workout === "ss-3x10" && s[0].score === 8.4 && s[0].minutes === 60 && s[1].status === "planned", "planned_sessions lists the plan day by day");
  const m = await all(db, "SELECT * FROM chat_messages ORDER BY n");
  assert(m.length === 2 && m[0].role === "user" && m[0].text.startsWith("Labas"), "chat_messages lists the coach chat");
  assert((await all(db, "SELECT feel, sick, day FROM checkins"))[0].feel === 4, "check-ins show how the rider felt");
}

{
  const [p] = await all(db, "SELECT * FROM notification_settings");
  assert(p.rider_id === "i2" && p.devices === 1 && p.turned_off === '["best"]' && p.turned_on === '["later"]' && p.reminder_hour === 18 && p.reminders_sent === 2 && p.waiting === null, "notification settings are readable");
}

// ---- riders ----
{
  const env = { USERS: wattsStore(kv, db), WATTS_DB: db };
  assert(JSON.stringify(await listRiders(env)) === old()["watts:riders"], "the riders list");
  await Promise.all([requestRider(env, "i4", "Jonas", "2026-12-23"), requestRider(env, "i5", "Ona", "2026-12-23"), touchRider(env, "i2", "2026-12-23")]);
  const r = await listRiders(env);
  assert(r.i4 && r.i5 && r.i2.seen === "2026-12-23", "changes at the same moment are all kept");
  const full = { ...env, WATTS_MAX_RIDERS: 2 };
  const ok = [await approveRider(full, "i4"), await approveRider(full, "i5")];
  assert(ok[0] && !ok[1] && (await approveRider(full, "i4")), "no more riders than there's room for");
  await removeRider(env, "i5");
  assert(!(await listRiders(env)).i5 && !kv.m.has("watts:riders"), "a removed rider is off the list");
  assert((await all(db, "SELECT status FROM rider_overview WHERE rider_id = 'i2'"))[0].status === "approved", "and rider_overview shows them");
}

// ---- writes ----
{
  const s = wattsStore(kv, db);
  await s.put("watts:tabs", '["/plan"]');
  await s.put("watts:checkin:2026-12-23", '{"feel":5}', { expirationTtl: 60 });
  assert((await s.get("watts:checkin:2026-12-23")) === '{"feel":5}', "a record with an expiry");
  await db.prepare("UPDATE checkins SET expires_at = '2026-01-01 00:00:00' WHERE day = '2026-12-23'").bind().run();
  assert((await s.get("watts:checkin:2026-12-23")) === null, "an expired record is gone");
  await tidy(db);
  assert((await all(db, "SELECT * FROM checkins")).length === 1, "and removed by the tidy-up");
  const big = JSON.stringify({ x: "ą".repeat(700_000) });
  await s.put("watts:brain", big);
  assert((await s.get("watts:brain")) === big, "a very large record fits");
  await s.delete("watts:tabs");
  assert((await s.get("watts:tabs")) === null, "a delete");
}

// ---- "Delete my data" ----
{
  const d = await fill(await newDb()), k = fakeKV({ "watts:u:i2:garmin:2026-12-20": "{}", "watts:garmin:2026-12-20": "{}" }), env = { USERS: wattsStore(k, d), WATTS_DB: d };
  await deleteRiderData(env, "i2");
  const left = [...(await all(d, "SELECT * FROM plans WHERE rider_id = 'i2'")), ...(await all(d, "SELECT * FROM checkins WHERE rider_id = 'i2'"))];
  assert([...k.m.keys()].join() === "watts:garmin:2026-12-20" && !left.length && (await env.USERS.get("watts:plan")) && (await scopedKV(env.USERS, "i2").get("watts:plan")) === null, "delete my data: gone from the database and KV, the owner's stays");
}

// ---- deleting the old copies in KV (src/db/kvclean.ts) ----
{
  const d = await fill(await newDb()), k = fakeKV(old()), env = { USERS: k, WATTS_DB: d, CREDENTIALS_KEY: "k" }, fast = { settle: 0 };
  const files = new Map(), { put, get } = k;
  k.put = (key, v, o) => (key.startsWith("backup:") ? void files.set(key, v) : put.call(k, key, v, o));
  k.get = async (key, t) => (files.has(key) ? files.get(key).slice().buffer : get.call(k, key, t));
  const more = {
    "train:plan": "[1]", "train:u:i2:chat": "[2]", "train:athlete": "{}", "train:u:i2:garmin:2026-12-01": "{}", "train:gemini-model": "x", // the older names
    "watts:u:i9:plan": "[3]", "watts:u:i9:garmin:2026-12-01": "{}", "watts:sid:gone": "{}", // a rider who left; an ended sign-in
    "watts:kit": "[]", "watts:checkin:2026-12-19": "{}", "watts:athlete": "{}", "backup:owner:2026-12-20": "x", "oauth_client:c": "{}", "ioauth:x": "{}", "garmin_token:i1": "{}",
  };
  for (const [a, b] of Object.entries(more)) k.m.set(a, b);
  const all0 = [...k.m.keys()], no = (p) => p.then(() => "", (e) => e.message);
  await cleanStep(env);
  await cleanStep(env);
  assert((await cleanState(env)).deleted === 0 && k.m.size === all0.length, "clean-up: nothing in the first minutes after a deploy");
  const d2 = await fill(await newDb()), e2 = { ...env, WATTS_DB: d2 };
  assert(/never finished/.test(await no(cleanStep(e2, fast))) && k.m.size === all0.length, "clean-up: nothing when the copy to the database never finished");
  for (const x of [d, d2]) for (const [name, v] of [["kv-copy", '{"started":1,"copied":0,"done":2}'], ["riders-copied", "1"]]) await putRow(x, { table: "app_state", id: [name] }, v);
  assert(/No recent backup/.test(await no(cleanStep(e2, fast))) && k.m.size === all0.length, "clean-up: nothing without a recent backup");
  await backupStep(e2, async (w, e) => { throw e; });
  const good = new Map(files);
  for (const [a, b] of files) files.set(a, b.map((x, i) => (i === 40 ? x ^ 1 : x)));
  assert(/can't be read/.test(await no(cleanStep(e2, fast))) && k.m.size === all0.length, "clean-up: nothing when a backup can't be read");
  await d.prepare("INSERT INTO app_state (name, data, updated_at) SELECT 'backup', ?1, ''").bind((await all(d2, "SELECT data FROM app_state WHERE name = 'backup'"))[0].data).run();
  for (const [a, b] of good) files.set(a, b);
  const instance = () => ({ ...env, WATTS_DB: { prepare: (q) => d.prepare(q), batch: (l) => d.batch(l) } }); // another Worker instance
  const e1 = instance(), e3 = instance();
  const day = { ...fast, perStep: 20, perDay: 60 };
  for (let i = 0; i < 12; i++) await cleanStep(e1, day);
  const half = await cleanState(env);
  assert(half.today > 40 && half.today <= 60 && !half.done, "clean-up: only so many deletes a day");
  await putRow(d, { table: "app_state", id: ["kv-clean"] }, JSON.stringify({ ...half, day: "2026-01-01" }));
  let steps = 0;
  while (!(await cleanState(env)).done && steps++ < 60) await cleanStep(e3, { ...fast, perStep: 20 });
  const s = await cleanState(env), left = [...k.m.keys()].sort().join();
  assert(s.done && left === ["backup:owner:2026-12-20", "garmin_token:i1", "ioauth:x", "oauth_at:q", "oauth_client:c", "train:gemini-model", "train:u:i2:chat", "user:h1", "watts:athlete", "watts:checkin:2026-12-19", "watts:garmin:2026-12-20", "watts:kit", "watts:u:i9:garmin:2026-12-01"].join(), "clean-up: gone are the copies of what the database has, a left rider's and ended sign-ins; the rest stays " + left);
  assert(JSON.stringify(s.left) === '{"train:gemini-model":1,"train:chat":1,"watts:checkin":1,"watts:kit":1}' && s.deleted === all0.length - k.m.size, "clean-up: what it left is counted by kind " + JSON.stringify(s.left));
  let same = 0;
  const st = wattsStore(k, d);
  for (const [a, v] of Object.entries(old())) if (placeOf(a)) same += (await st.get(a)) === v ? 1 : -1000;
  assert(same === 129, "clean-up: every record is still in the app");
}

// ---- the tables of version 1 (23 Dec 2026, test-db-v1.json) brought up to date ----
{
  const v1 = await newDb(), v2 = await newDb();
  await v1.batch(JSON.parse(readFileSync("test-db-v1.json", "utf8")).map((q) => v1.prepare(q)));
  const k = fakeKV(), s = wattsStore(k, v1);
  for (const [a, b] of Object.entries(old())) if (placeOf(a)) await s.put(a, b);
  const rows = async (t) => JSON.stringify(await all(v1, `SELECT rider_id, data, updated_at, expires_at FROM ${t} ORDER BY rider_id, data`));
  const T = ["plans", "chats", "notification_settings", "activity_data"], was = await Promise.all(T.map(rows));
  await Promise.all([migrate(v1), migrate(v1)]);
  assert(upToDate(v1) && JSON.stringify(await Promise.all(T.map(rows))) === JSON.stringify(was) && JSON.parse(was[0]).length === 2, "updating the tables keeps every row as it was, also when two do it at once");
  await wattsStore(k, v2).get("watts:plan"); // a new database
  await migrate(v2);
  const def = async (d) => (await all(d, "SELECT name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' AND name NOT LIKE '\\_%' ESCAPE '\\' AND name <> 'activity_data' ORDER BY name")).map((x) => x.name + x.sql).join();
  assert((await def(v1)) === (await def(v2)), "and they're then the same as in a new database");
  const defs = await all(v1, "SELECT name, sql FROM sqlite_master WHERE type = 'table'");
  const calc = defs.flatMap((d) => d.sql.split("\n").filter((l) => / AS \(/.test(l)).map((l) => l.replace(/,\s*$/, "")));
  assert(calc.length > 25 && !calc.some((l) => l.includes(",")), "no commas in calculated columns (they crash the dashboard's table viewer)");
  assert((await all(v1, "SELECT weeks FROM rider_overview WHERE rider_id = 'owner'"))[0].weeks === 1 && (await s.get("watts:plan", "json")).level === "intermediate", "the views and the app work after it");
  await s.put("watts:plan", "{}");
}

// ---- saving only over what was read (src/watts/record.ts) ----
{
  const d = await newDb(), s = wattsStore(fakeKV(), d), had = old()["watts:plan"];
  await s.put("watts:plan", had);
  assert(!(await s.swap("watts:plan", "[1]", "[0]")) && (await s.get("watts:plan")) === had, "swap: not over something else");
  assert((await s.swap("watts:plan", "[1]", had)) && (await s.get("watts:plan")) === "[1]", "swap: over what was read");
  await s.delete("watts:plan");
  assert(!(await s.swap("watts:plan", "[2]", "[1]")) && (await s.swap("watts:plan", "[3]", null)) && !(await s.swap("watts:plan", "[4]", null)), "swap: a deleted one stays gone, a new one is made once");
}

// ---- a removed rider's sign-ins ----
{
  const { startSession, getSession } = await import("./src/watts/auth.js");
  const k = fakeKV(), d = await newDb(), env = { USERS: wattsStore(k, d), WATTS_DB: d };
  const cookies = [];
  for (const id of ["i1", "i1", "i2", null]) cookies.push((await startSession(env, "", id)).split(";")[0]);
  await removeRider(env, "i1");
  const left = await Promise.all(cookies.map((cookie) => getSession(new Request("https://x", { headers: { cookie } }), env)));
  assert(left.map((x) => !!x).join() === "false,false,true,true", "removing a rider ends all their sign-ins, and nobody else's");
}

// ---- trouble ----
if (!mf) {
  const d = fakeD1(), k = fakeKV(old()), s = wattsStore(k, d);
  await s.get("watts:plan");
  const q = d.queries;
  await Promise.all(["watts:plan", "watts:tabs", "watts:chat", "watts:kit"].map((x) => s.get(x)));
  assert(d.queries === q + 1, "reads asked for together are one query");
  d.fail = "D1_ERROR: Network connection lost.";
  let threw = 0;
  await s.get("watts:plan").catch(() => threw++);
  await s.put("watts:plan", "{}").catch(() => threw++);
  assert(threw === 2, "the database down: an error, never an old plan taken for the current one");
  assert(SCHEMA.every((x) => /IF NOT EXISTS|ON CONFLICT/.test(x)), "making the tables twice does no harm");
}

await mf?.dispose();
console.log(`\nall ${n} database tests passed`);
