// Watts Next's database (src/db/): where keys go, the copy over from KV and going back. Runs on Node's SQLite, and with
// WORKERD=1 on Cloudflare's own local D1 (comes with wrangler).
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { KV_ONLY, placeOf, SCHEMA } from "./src/db/schema.js";
import { wattsStore, copyDone, tidy } from "./src/db/store.js";
import { migrate, upToDate } from "./src/db/migrate.js";
import { copyState, copyStep } from "./src/db/copy.js";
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

// ---- the copy ----
const db = await newDb(), kv = fakeKV(old()), before = JSON.stringify([...kv.m]);
{
  const s = wattsStore(kv, db);
  assert((await s.get("watts:plan", "json")).level === "intermediate", "before the copy a record is read from KV (and the tables are made by themselves)");
  await copyStep(kv, db);
  await copyStep(kv, db);
  assert((await copyState(db)).copied === 0 && !(await all(db, "SELECT * FROM plans")).length, "nothing is copied in the first minutes after a deploy");
  // changes made before their record is copied
  await s.put("watts:u:i2:plan", JSON.stringify({ ...PLAN, level: "advanced" }));
  await s.delete("watts:runby");
  kv.m.set("watts:runby", "hr"); // KV still showing the old value for a while
  kv.m.set("watts:u:i2:plan", JSON.stringify({ ...PLAN, level: "beginner" }));
  assert((await s.get("watts:runby")) === null, "a deleted record doesn't come back from KV");
  const puts = kv.log.length;
  let steps = 0;
  while (!copyDone(db) && steps++ < 20) await copyStep(kv, db, 0);
  assert(copyDone(db) && steps === 3 && kv.log.length === puts, "the copy goes through KV in steps and changes nothing there");
  assert((await s.get("watts:u:i2:plan", "json")).level === "advanced" && (await s.get("watts:runby")) === null, "changes made during the copy win over the old records");
  let same = 0;
  for (const [k, v] of Object.entries(old())) if (placeOf(k) && !["watts:u:i2:plan", "watts:runby"].includes(k)) same += (await s.get(k)) === v ? 1 : -1000;
  assert(same === 127, `all other records are the same, character for character (${same})`);
  const quiet = wattsStore({ get: () => { throw new Error("KV read"); } }, db);
  assert((await quiet.get("watts:kit")) === null, "after the copy, KV isn't asked for missing records");
  assert((await all(db, "SELECT expires_at FROM sessions"))[0].expires_at === "2100-01-01 00:00:00", "expiry times come along");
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
  assert(JSON.stringify(await listRiders(env)) === old()["watts:riders"], "the riders list moves over as it was");
  await Promise.all([requestRider(env, "i4", "Jonas", "2026-12-23"), requestRider(env, "i5", "Ona", "2026-12-23"), touchRider(env, "i2", "2026-12-23")]);
  const r = await listRiders(env);
  assert(r.i4 && r.i5 && r.i2.seen === "2026-12-23", "changes at the same moment are all kept");
  const full = { ...env, WATTS_MAX_RIDERS: 2 };
  const ok = [await approveRider(full, "i4"), await approveRider(full, "i5")];
  assert(ok[0] && !ok[1] && (await approveRider(full, "i4")), "no more riders than there's room for");
  await removeRider(env, "i5");
  assert(JSON.stringify(JSON.parse(kv.m.get("watts:riders"))) === JSON.stringify(await listRiders(env)) && !(await listRiders(env)).i5, "the KV backup of the riders list follows");
  assert((await all(db, "SELECT status FROM rider_overview WHERE rider_id = 'i2'"))[0].status === "approved", "and rider_overview shows them");
}

// ---- writes, the KV backup, going back ----
{
  const s = wattsStore(kv, db);
  await s.put("watts:tabs", '["/plan"]');
  await s.put("watts:checkin:2026-12-23", '{"feel":5}', { expirationTtl: 60 });
  assert(kv.m.get("watts:tabs") === '["/plan"]' && kv.log.at(-1)[2].expirationTtl === 60, "every change is saved to KV too, with its expiry");
  const rolledBack = [...kv.m].filter(([k]) => placeOf(k));
  let same = 0;
  for (const [k, v] of rolledBack) same += !["watts:runby", "watts:u:i2:plan"].includes(k) && (await s.get(k)) !== v ? -1000 : 1;
  assert(same === rolledBack.length, "without the database, KV has the same data");
  kv.fail = true;
  await s.put("watts:tabs", '["/coach"]');
  kv.fail = false;
  assert((await s.get("watts:tabs")) === '["/coach"]', "KV out of writes for the day: the change is still saved");
  await db.prepare("UPDATE checkins SET expires_at = '2026-01-01 00:00:00' WHERE day = '2026-12-23'").bind().run();
  assert((await s.get("watts:checkin:2026-12-23")) === null, "an expired record is gone");
  await tidy(db);
  assert((await all(db, "SELECT * FROM checkins")).length === 1, "and removed by the tidy-up");
  const big = JSON.stringify({ x: "ą".repeat(700_000) });
  await s.put("watts:brain", big);
  assert((await s.get("watts:brain")) === big, "a very large record fits");
  await s.delete("watts:tabs");
  assert((await s.get("watts:tabs")) === null && !kv.m.has("watts:tabs"), "a delete removes both");
}

// ---- "Delete my data", also in the middle of the copy ----
for (const during of [false, true]) {
  const d = await newDb(), k = fakeKV(old()), env = { USERS: wattsStore(k, d), WATTS_DB: d };
  await copyStep(k, d, 0);
  if (!during) while (!copyDone(d)) await copyStep(k, d, 0);
  const keep = new Map(k.m); // what a slow KV would still list
  await deleteRiderData(env, "i2");
  assert(![...k.m.keys()].some((x) => x.startsWith("watts:u:i2:")) && k.m.has("watts:plan"), `delete my data${during ? " during the copy" : ""}: gone from KV, the owner's stays`);
  if (during) for (const [a, b] of keep) k.m.set(a, b);
  while (!copyDone(d)) await copyStep(k, d, 0);
  const left = [...(await all(d, "SELECT * FROM plans WHERE rider_id = 'i2' AND data IS NOT NULL")), ...(await all(d, "SELECT * FROM checkins WHERE rider_id = 'i2' AND data IS NOT NULL"))];
  assert(!left.length && (await env.USERS.get("watts:plan")) && (await scopedKV(env.USERS, "i2").get("watts:plan")) === null, "and from the database, for good");
}

// ---- the tables of version 1 (23 Dec 2026, test-db-v1.json) brought up to date ----
{
  const v1 = await newDb(), v2 = await newDb();
  await v1.batch(JSON.parse(readFileSync("test-db-v1.json", "utf8")).map((q) => v1.prepare(q)));
  const k = fakeKV(old()), s = wattsStore(k, v1);
  await copyStep(k, v1, 0);
  while (!copyDone(v1)) await copyStep(k, v1, 0);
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
  const d = await newDb(), k = fakeKV(old()), s = wattsStore(k, d), had = old()["watts:plan"];
  await s.get("watts:plan");
  while (!copyDone(d)) await copyStep(k, d, 0);
  await s.put("watts:plan", had);
  assert(!(await s.swap("watts:plan", "[1]", "[0]")) && (await s.get("watts:plan")) === had, "swap: not over something else");
  assert((await s.swap("watts:plan", "[1]", had)) && (await s.get("watts:plan")) === "[1]" && k.m.get("watts:plan") === "[1]", "swap: over what was read, in the KV backup too");
  await s.delete("watts:plan");
  assert(!(await s.swap("watts:plan", "[2]", "[1]")) && (await s.swap("watts:plan", "[3]", null)) && !(await s.swap("watts:plan", "[4]", null)), "swap: a deleted one stays gone, a new one is made once");
}

// ---- records saved before December 2026, under names that began with "train:" ----
{
  const { withOldNames } = await import("./src/db/oldnames.js");
  const was = { "train:plan": "[1]", "train:chat": "[2]", "watts:chat": "[3]", "train:athlete": "{}", "train:u:i1:plan": "[4]", "train:u:i1:chat": "[5]", "train:u:i2:plan": "[6]", "user:x": "me" };
  const k = fakeKV(was), kv = withOldNames(k);
  assert((await kv.get("watts:plan", "json"))[0] === 1 && (await kv.get("watts:chat")) === "[3]" && (await kv.get("user:x")) === "me" && (await kv.get("watts:kit")) === null, "old names: read when there's none by the new name");
  await kv.put("watts:u:i1:plan", "[7]");
  const names = [];
  let cursor;
  do {
    const page = await kv.list({ prefix: "watts:u:i1:", limit: 1, cursor });
    names.push(...page.keys.map((x) => x.name));
    cursor = page.list_complete ? null : page.cursor;
  } while (cursor);
  assert([...new Set(names)].sort().join() === "watts:u:i1:chat,watts:u:i1:plan", "old names: listed with the new ones");
  assert((await kv.list({ prefix: "user:" })).list_complete, "old names: other lists as they were");
  const d = await newDb();
  await deleteRiderData({ USERS: wattsStore(kv, d) }, "i1");
  assert(![...k.m.keys()].some((x) => x.includes(":u:i1:")) && k.m.has("train:u:i2:plan"), "old names: a rider's deleted data is gone under both");
}

// ---- a removed rider's sign-ins ----
{
  const { startSession, getSession } = await import("./src/watts/auth.js");
  const k = fakeKV(), d = await newDb(), env = { USERS: wattsStore(k, d), WATTS_DB: d };
  const cookies = [];
  for (const id of ["i1", "i1", "i2", null]) cookies.push((await startSession(env, "", id)).split(";")[0]);
  await removeRider(env, "i1");
  const left = await Promise.all(cookies.map((cookie) => getSession(new Request("https://x", { headers: { cookie } }), env)));
  assert(left.map((x) => !!x).join() === "false,false,true,true" && [...k.m.keys()].filter((x) => x.includes(":sid:")).length === 2, "removing a rider ends all their sign-ins, and nobody else's");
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
  assert(threw === 2 && k.m.get("watts:plan") === old()["watts:plan"], "the database down: an error, never an old plan taken for the current one");
  assert(SCHEMA.every((x) => /IF NOT EXISTS|ON CONFLICT/.test(x)), "making the tables twice does no harm");
}

await mf?.dispose();
console.log(`\nall ${n} database tests passed`);
