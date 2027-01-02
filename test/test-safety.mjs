// Backups (src/db/backup.ts) and error alerts (src/watts/messages/alerts.ts). On Node's SQLite, and with WORKERD=1 on Cloudflare's
// own local D1 and KV. The restore test is the real thing away from the live data: made-up riders are backed up from one
// database and put back into another, empty one.
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import worker from "../src/index.js";
import { answerMcp } from "../src/workers/mcpfetch.js";
import { TABLES } from "../src/db/schema.js";
import { wattsStore, putRow } from "../src/db/store.js";
import { addRider, approve, allRiders } from "../src/db/riders.js";
import { backupState, backupStep, listBackups, restore } from "../src/db/backup.js";
import { deleteRiderData, removeRider } from "../src/watts/account/rider.js";
import { WATCH_CRON, cleanError, report, resetAlerts, watch } from "../src/watts/messages/alerts.js";
import { recentErrors } from "../src/db/errors.js";
import { fakeD1, inRequest, most } from "./test-d1.mjs";

let n = 0;
const assert = (ok, what) => {
  if (!ok) {
    console.log("FAIL: " + what);
    process.exit(1);
  }
  n++;
  console.log("ok - " + what);
};
const threw = (p) =>
  p.then(
    () => "",
    (e) => String(e.message),
  );

let mf = null,
  made = 0;
if (process.env.WORKERD) {
  const { getPlatformProxy } = await import("wrangler");
  const dir = mkdtempSync(tmpdir() + "/safety-"),
    names = [0, 1, 2, 3, 4, 5];
  writeFileSync(
    dir + "/wrangler.json",
    JSON.stringify({
      name: "t",
      compatibility_date: "2026-10-01",
      d1_databases: names.map((i) => ({ binding: "DB" + i, database_name: "db" + i, database_id: "db" + i })),
      kv_namespaces: names.map((i) => ({ binding: "KV" + i, id: "kv" + i })),
    }),
  );
  mf = await getPlatformProxy({ configPath: dir + "/wrangler.json", persist: false });
}
const fakeKV = () => {
  const m = new Map(),
    ttl = new Map();
  return {
    m,
    ttl,
    async get(k, t) {
      const v = m.get(k);
      return v == null ? null : t === "json" ? JSON.parse(v) : t === "arrayBuffer" ? v.slice().buffer : v;
    },
    async put(k, v, o) {
      m.set(k, v);
      ttl.set(k, o?.expirationTtl);
    },
    async delete(k) {
      m.delete(k);
    },
    async list({ prefix }) {
      return { keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true };
    },
  };
};
const mails = [];
const newEnv = async () => {
  const i = made++,
    db = mf ? mf.env["DB" + i] : fakeD1(),
    kv = mf ? mf.env["KV" + i] : fakeKV();
  const env = {
    WATTS_DB: db,
    CREDENTIALS_KEY: "secret-1",
    OWNER_EMAIL: "owner@example.com",
    EMAIL: { send: async (m) => void mails.push(m) },
    kv,
  };
  env.USERS = wattsStore(kv, db);
  await env.USERS.get("watts:plan"); // makes the tables
  return env;
};
const q = async (env, sql, ...a) =>
  (
    await env.WATTS_DB.prepare(sql)
      .bind(...a)
      .all()
  ).results;
const DATA = ["plans", "chats", "checkins", "activity_data", "rider_settings"];
const dump = async (env, rider) =>
  JSON.stringify(
    await Promise.all(
      DATA.map((t) =>
        q(
          env,
          `SELECT ${[...TABLES[t], "data", "updated_at", "expires_at"].join(", ")} FROM ${t} WHERE rider_id = ?1 AND NOT (${t === "rider_settings" ? "name = 'claude-key'" : "0"}) ORDER BY ${TABLES[t].join(", ")}`,
          rider,
        ),
      ),
    ),
  );
const noFail = async (what, e) => {
  throw new Error(`${what}: ${e.message}`);
};
const day = (d) => new Date(`${d}T00:40:00Z`);

const fill = async (env, pre, level) => {
  const s = env.USERS;
  await s.put(
    pre + "plan",
    JSON.stringify({ level, goal: { type: "event", name: "Žalgiris | 'gran' \"fondo\" 🚴" }, weeks: [] }),
  );
  await s.put(pre + "chat", JSON.stringify([{ role: "user", text: "Labas, kaip sekasi?" }]));
  await s.put(pre + "tabs", '["/plan"]');
  await s.put(pre + "runby", "hr");
  await s.put(pre + "checkin:2026-12-20", '{"feel":4}', { expirationTtl: 60 * 86400 });
  for (let i = 0; i < 400; i++)
    await s.put(
      `${pre}ride:${2024 + (i % 3)}-01-01:${i}`,
      JSON.stringify({ w: Array(i % 40 ? 240 : 4000).fill(200 + i), h: Array(240).fill(140) }),
      { expirationTtl: 400 * 86400 },
    );
};

// ---- backing up, and restoring into an empty database ----
{
  const a = await newEnv();
  await fill(a, "watts:", "advanced");
  await fill(a, "watts:u:i2:", "beginner");
  for (const [id, name] of [
    ["i2", "Tomas"],
    ["i3", "Rūta"],
    ["i4", "Jonas"],
  ])
    await addRider(a.WATTS_DB, id, name, "2026-12-02");
  await approve(a.WATTS_DB, "i2", 10);
  await approve(a.WATTS_DB, "i4", 10);
  await a.USERS.put("watts:claude-key", "OWNERKEY");
  await a.USERS.put("watts:rider:i2", JSON.stringify({ accessToken: "TOKEN", garminKey: "GARMIN" }));
  await a.USERS.put("watts:sid:abc", '{"athleteId":"i2"}');
  await a.USERS.put("watts:u:i2:push", '{"subs":[{"endpoint":"https://push.example/1"}]}');
  const was = { owner: await dump(a, "owner"), i2: await dump(a, "i2") };
  // What Garmin sent stays out of the copies (src/watts/garmin/garminlink.ts).
  for (const k of ["watts:gday:2026-12-20", "watts:u:i2:gday:2026-12-20", "watts:u:i2:comparison:2026-12-20"])
    await a.USERS.put(k, '{"id":"123"}', { expirationTtl: 60 * 86400 });

  await inRequest("backup", () => backupStep(a, noFail, day("2026-12-24")));
  assert(mf || most.n <= 40, `a run stays within the free plan's 50 queries (${most.n})`);
  let list = await listBackups(a);
  assert(
    Object.keys(list).sort().join() === "i2,owner" && (await backupState(a.WATTS_DB)).i4.day === "2026-12-24",
    "the owner and approved riders with data are backed up, not those waiting",
  );
  const file = new Uint8Array(await a.kv.get("backup:i2:2026-12-24", "arrayBuffer")),
    text = new TextDecoder("latin1").decode(file);
  assert(file.length > 100_000 && !/Tomas|Labas|beginner|TOKEN/.test(text), "the file is encrypted");
  if (!mf) assert(a.kv.ttl.get("backup:i2:2026-12-24") === 7 * 86400, "kept 7 days");

  // Another Worker with the same secret, an empty database, and only the backup files.
  const b = await newEnv();
  for (const k of ["backup:owner:2026-12-24", "backup:i2:2026-12-24"])
    await b.kv.put(k, await a.kv.get(k, "arrayBuffer").then((x) => new Uint8Array(x)));
  const out = await inRequest("restore", () => restore(b, "backup:i2:2026-12-24"));
  await restore(b, "backup:owner:2026-12-24");
  assert(
    out.rows === 405 && (await dump(b, "i2")) === was.i2 && (await dump(b, "owner")) === was.owner,
    "restored into an empty database, every row is the same, character for character",
  );
  const r = await allRiders(b.WATTS_DB);
  assert(
    r.i2.name === "Tomas" && r.i2.approved && JSON.parse(await b.USERS.get("watts:u:i2:plan")).level === "beginner",
    "the rider is on the list again and the app reads their plan",
  );
  const all = JSON.stringify(await Promise.all(Object.keys(TABLES).map((t) => q(b, `SELECT * FROM ${t}`))));
  assert(
    !/OWNERKEY|TOKEN|GARMIN|push\.example|athleteId/.test(all),
    "sign-ins, access, keys and notification devices were never in the files",
  );

  // Restoring leaves what Garmin sent as it is.
  await restore(a, "backup:i2:2026-12-24");
  const garmin = ["watts:gday:2026-12-20", "watts:u:i2:gday:2026-12-20", "watts:u:i2:comparison:2026-12-20"];
  for (const k of garmin) {
    assert(
      (await a.USERS.get(k)) && !(await b.USERS.get(k)),
      `${k}: not in the backup, and still there after restoring`,
    );
    await a.USERS.delete(k);
  }

  // Nor what the plan worked out from it (src/watts/garmin/garminplan.ts).
  {
    const c = await newEnv(),
      plan = {
        weeks: [
          { sessions: [{ date: "2026-12-20", status: "done", actual: { sent: true, time: 3600, ids: ["garmin-1"] } }] },
        ],
      };
    await c.USERS.put("watts:plan", JSON.stringify(plan));
    await backupStep(c, noFail, day("2026-12-24"));
    assert((await c.USERS.get("watts:plan")).includes("garmin-1"), "backing up doesn't change the plan");
    await restore(c, "backup:owner:2026-12-24");
    assert(
      (await c.USERS.get("watts:plan")) === '{"weeks":[{"sessions":[{"date":"2026-12-20","status":"done"}]}]}',
      "a restored plan has the session done, without Garmin's figures",
    );
  }

  // Over newer data, and back again.
  await a.USERS.put("watts:u:i2:plan", '{"level":"newer"}');
  await a.USERS.put("watts:u:i2:kit", '["mat"]');
  const newer = await dump(a, "i2");
  await restore(a, "backup:i2:2026-12-24");
  assert(
    (await dump(a, "i2")) === was.i2 && (await dump(a, "owner")) === was.owner,
    "over newer data: back as it was, and nobody else changes",
  );
  assert(
    (await a.USERS.get("watts:rider:i2")).includes("TOKEN") &&
      (await a.USERS.get("watts:claude-key")) === "OWNERKEY" &&
      (await a.USERS.get("watts:u:i2:push")),
    "their sign-in, keys and devices stay as they are",
  );
  const before = (await listBackups(a)).i2.find((x) => x.length > 10);
  await restore(a, "backup:i2:" + before);
  assert((await dump(a, "i2")) === newer, "a restore can be undone");

  // Damaged, swapped or without its key.
  const now = await dump(a, "i2");
  const bad = file.slice();
  bad[5000] ^= 1;
  await a.kv.put("backup:i2:2026-12-23", bad);
  await a.kv.put("backup:i2:2026-12-22", new Uint8Array(await a.kv.get("backup:owner:2026-12-24", "arrayBuffer")));
  const e1 = await threw(restore(a, "backup:i2:2026-12-23")),
    e2 = await threw(restore(a, "backup:i2:2026-12-22")),
    e3 = await threw(restore({ ...a, CREDENTIALS_KEY: "other" }, "backup:i2:2026-12-24"));
  assert(
    [e1, e2, e3].every((e) => /can't be read/.test(e)) && (await dump(a, "i2")) === now,
    "a damaged file, another rider's file or a changed secret is refused, and nothing changes",
  );

  // The next days.
  await backupStep(a, noFail, day("2026-12-24"));
  await a.kv.put("backup:owner:2026-12-24", bad);
  const told = [];
  await backupStep(a, async (what) => void told.push(what), day("2026-12-27"));
  assert(
    told.join() === "Checking a backup" && (await listBackups(a)).owner.includes("2026-12-27"),
    "yesterday's copy is opened every day; one that can't be read is reported",
  );
  if (!mf) assert(a.kv.ttl.get("backup:i2:2026-12-27") === 28 * 86400, "Sunday's copy is kept 28 days");
  await backupStep({ ...a, CREDENTIALS_KEY: "" }, async (what, e) => void told.push(e.message), day("2026-12-28"));
  assert(
    told.some((x) => /CREDENTIALS_KEY/.test(x)) && (await backupState(a.WATTS_DB)).i2.day === "2026-12-27",
    "without the secret nothing is saved unencrypted, and it's tried again",
  );

  // Leaving.
  await deleteRiderData(a, "i2");
  await removeRider(a, "i2");
  list = await listBackups(a);
  assert(
    !list.i2 && list.owner && (await dump(a, "i2")) === JSON.stringify(DATA.map(() => [])),
    "a rider who deletes their data is gone from the backups at once, others stay",
  );
  // Back the same day, and approved again: their old backup is gone because they left, so that's no failure.
  assert(
    !("i2" in (await backupState(a.WATTS_DB))) && (await backupState(a.WATTS_DB)).owner.key,
    "nor is it remembered that they had one",
  );
  await fill(a, "watts:u:i2:", "beginner");
  await addRider(a.WATTS_DB, "i2", "Tomas", "2026-12-27");
  await approve(a.WATTS_DB, "i2", 10);
  await backupStep(a, noFail, day("2026-12-27"));
  assert(
    (await listBackups(a)).i2.join() === "2026-12-27",
    "a rider who comes back is backed up again the same day, without an alert",
  );
  await a.kv.delete("backup:i2:2026-12-27");
  const gone = [];
  await backupStep(a, async (what, e) => void gone.push(`${what}: ${e.message}`), day("2026-12-28"));
  assert(
    gone.join() === "Checking a backup: That backup isn't there any more.",
    "a backup that goes missing while the rider is still here is reported",
  );
  if (!mf) {
    const c = await newEnv();
    await fill(c, "watts:u:i2:", "beginner");
    await addRider(c.WATTS_DB, "i2", "Tomas", "2026-12-02");
    await approve(c.WATTS_DB, "i2", 10);
    const put = c.kv.put;
    c.kv.put = async (k, ...x) => {
      if (k.startsWith("backup:")) await removeRider(c, "i2");
      return put(k, ...x);
    };
    await backupStep(c, noFail, day("2026-12-24"));
    assert(!(await listBackups(c)).i2, "also when they leave while their backup is being made");
  }
}

// ---- alerts ----
{
  const env = await newEnv(),
    log = console.log;
  console.log = (...a) => (/^ok|^FAIL/.test(a[0]) ? log(...a) : null);
  const fail = async (what, message) => (resetAlerts(), report(env, what, new Error(message))); // each from a new Worker instance
  await fail("The morning update", "Cannot read properties of undefined (reading 'x')");
  assert(
    mails.length === 1 &&
      mails[0].to === "owner@example.com" &&
      /The morning update failed/.test(mails[0].subject) &&
      /reading 'x'/.test(mails[0].text),
    "an error is emailed to the owner",
  );
  for (let i = 0; i < 30; i++) await fail("The morning update", "Cannot read properties of undefined (reading 'x')");
  assert(
    mails.length === 1 && (await recentErrors(env.WATTS_DB))[0].times === 31,
    "the same one again: counted, no second email that day",
  );
  await env.WATTS_DB.prepare("UPDATE errors SET told_at = '2026-01-01 00:00:00'").bind().run();
  await fail("The morning update", "Cannot read properties of undefined (reading 'x')");
  assert(
    mails.length === 2 && /32 times/.test(mails[1].text),
    "still failing the next day: one more, saying how often",
  );
  await fail("Sending messages", "Intervals.icu 502");
  await fail("Sending messages", "Intervals.icu 502");
  assert(mails.length === 2, "a hiccup at another service isn't told");
  await fail("Sending messages", "Intervals.icu 503");
  assert(mails.length === 3, "from the third time it is");
  for (let i = 0; i < 20; i++) await fail("Job " + String.fromCharCode(65 + i), "broken");
  assert(
    mails.length === 6 && /last alert/.test(mails[5].text) && !/last alert/.test(mails[4].text),
    "20 different errors at once: 5 kinds told in a day, the last email says so",
  );
  assert((await recentErrors(env.WATTS_DB)).length === 10, "Settings lists them all the same");
  if (!mf) {
    resetAlerts();
    const was = env.WATTS_DB.queries;
    for (let i = 0; i < 500; i++) await report(env, "Loop", new Error("again " + i));
    assert(env.WATTS_DB.queries - was <= 3, "500 in a row in one Worker instance cost 2 queries");
  }
  assert(
    cleanError(new Error("GET https://x.y/z?token=abc for i414838 a.b@c.lt")) ===
      "GET https://x.y/z for (id) (address)" &&
      cleanError(new Error(`Unexpected token 'L', "Labas, man skauda" is not valid JSON`)).indexOf("Labas") < 0,
    "no addresses, ids, tokens or chat text in an error",
  );

  const none = { ...env, EMAIL: undefined };
  await env.WATTS_DB.prepare("DELETE FROM errors").bind().run();
  resetAlerts();
  await report(none, "X", new Error("broken"));
  assert(
    (await q(env, "SELECT told_at FROM errors"))[0].told_at === null,
    "when it can't be sent, the next time tries again",
  );

  // The database down.
  if (!mf) {
    const kept = new Map();
    globalThis.caches = { default: { match: async (k) => kept.get(k), put: async (k, v) => void kept.set(k, v) } };
    env.WATTS_DB.fail = "D1_ERROR: Network connection lost.";
    const had = mails.length;
    resetAlerts();
    for (let i = 0; i < 40; i++)
      await report(env, "Page " + "abcdefghij"[i % 10], new Error("D1_ERROR: Network connection lost."));
    assert(
      mails.length === had + 1 && /database isn't answering/i.test(mails.at(-1).subject),
      "the database down: one email, though nothing can be counted",
    );
    env.WATTS_DB.fail = null;
  }

  // Timed jobs and what Cloudflare cut off.
  await env.WATTS_DB.prepare("DELETE FROM errors").bind().run();
  resetAlerts();
  const had = mails.length;
  await watch(env);
  assert(mails.length === had, "all well: silence");
  await putRow(
    env.WATTS_DB,
    { table: "app_state", id: ["ran:morning"] },
    new Date(Date.now() - 30 * 3600e3).toISOString(),
  );
  let graph;
  const real = globalThis.fetch;
  globalThis.fetch = async (u, i) => (
    (graph = i.body),
    Response.json({
      data: {
        viewer: {
          accounts: [
            {
              workersInvocationsAdaptive: [
                { sum: { requests: 900 }, dimensions: { status: "success" } },
                { sum: { requests: 7 }, dimensions: { status: "exceededResources" } },
              ],
            },
          ],
        },
      },
    })
  );
  await watch({ ...env, CF_API_TOKEN: "t", CF_ACCOUNT_ID: "a".repeat(32) });
  assert(
    mails.length === had + 2 &&
      /morning update/.test(mails[had].subject) &&
      /7 over the free plan's limits/.test(mails[had + 1].text) &&
      graph.includes("workersInvocationsAdaptive"),
    "a job that stopped running, and requests Cloudflare cut off, are told",
  );
  globalThis.fetch = real;

  // Through the Worker.
  let job;
  const raw = { ...env, USERS: env.kv, ADMIN_TOKEN: "admintok" };
  await env.USERS.put("watts:tabs", "[]");
  await worker.scheduled({ cron: WATCH_CRON, scheduledTime: Date.now() }, raw, { waitUntil: (p) => (job = p) });
  await job;
  assert(
    (await listBackups(raw)).owner?.length === 1 &&
      (await q(env, "SELECT data FROM app_state WHERE name = 'ran:watch'")).length === 1,
    "the hourly run makes the backup",
  );
  const status = async () =>
    (await worker.fetch(new Request("https://watts-next.cc/storage"), raw, { waitUntil: () => {} })).json();
  assert((await status()).jobs === "late", "the public status says a job is late");
  await putRow(env.WATTS_DB, { table: "app_state", id: ["ran:morning"] }, new Date().toISOString());
  assert((await status()).jobs === "ok", "and that all is well");
  await env.WATTS_DB.prepare("DELETE FROM errors").bind().run();
  resetAlerts();
  const wait = [];
  const bad = {
    ...raw,
    USERS: {
      ...env.kv,
      get: () => {
        throw new Error("boom");
      },
    },
  };
  const res = await worker.fetch(
    new Request("https://watts-next.cc/mcp", {
      method: "POST",
      headers: { accept: "text/html", authorization: "Bearer x" },
      body: "{}",
    }),
    bad,
    { waitUntil: (p) => wait.push(p) },
  );
  await Promise.all(wait);
  assert(
    res.status === 500 &&
      /Something went wrong/.test(await res.text()) &&
      (await q(env, "SELECT * FROM errors")).length === 1,
    "an unexpected error: a page that says so, and the owner hears",
  );

  // A request that isn't a form, as scanners send: refused, and nobody is emailed.
  await env.WATTS_DB.prepare("DELETE FROM errors").bind().run();
  resetAlerts();
  const told = mails.length,
    reports = [],
    open = { ...raw, INVITE_CODE: "ride", INTERVALS_CLIENT_ID: "c", INTERVALS_CLIENT_SECRET: "s" };
  const post = (path, type, body) =>
    new Request("https://watts-next.cc" + path, {
      method: "POST",
      headers: { "content-type": type, origin: "https://watts-next.cc" },
      body,
    });
  const mcp = { ...open, MCP_LIVE: "1", WATTS: { report: async (...a) => void reports.push(a) } };
  const codes = [];
  for (const path of ["/mcp/authorize", "/mcp/join", "/mcp/garmin", "/mcp/token"])
    for (const [type, body] of [
      ["application/json", "{}"],
      ["text/plain", "x"],
      ["multipart/form-data", "x"],
      ["multipart/form-data; boundary=a", "x"],
    ]) {
      codes.push((await worker.fetch(post(path, type, body), open, { waitUntil: (p) => wait.push(p) })).status);
      codes.push((await answerMcp(post(path, type, body), mcp)).status);
    }
  codes.push(
    (await worker.fetch(post("/login", "application/json", "{}"), open, { waitUntil: (p) => wait.push(p) })).status,
  );
  await Promise.all(wait);
  assert(
    codes.length === 33 &&
      codes.every((c) => c === 400) &&
      !reports.length &&
      mails.length === told &&
      !(await q(env, "SELECT * FROM errors")).length,
    `a request that isn't a form gets a 400 and no alert, at both Workers (${[...new Set(codes)]})`,
  );
  assert(
    (await answerMcp(post("/mcp/join", "application/x-www-form-urlencoded", "invite=x"), mcp)).status === 200,
    "a real form works as before",
  );
  const cut = post("/mcp/join", "application/x-www-form-urlencoded", "invite=x");
  cut.formData = async () => {
    throw new Error("boom");
  };
  assert(
    (await answerMcp(cut, mcp)).status === 500 && reports.length === 1,
    "any other fault while reading it still alerts",
  );
  console.log = log;
}

await mf?.dispose();
console.log(`\nall ${n} backup and alert tests passed`);
