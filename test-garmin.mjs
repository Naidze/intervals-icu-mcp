// The Garmin connection (src/garmin/connect.ts, src/watts/garmin{link,push,routes}.ts) with made-up Garmin data and a
// made-up Garmin: connecting, receiving, disconnecting, and that nothing of it stays behind.
import worker, { joined } from "./src/index.js";
import { addRider, approve } from "./src/db/riders.js";
import { startSession } from "./src/watts/auth.js";
import { garminAccess } from "./src/watts/garminlink.js";
import { deleteRiderData, removeRider, saveRiderRecord } from "./src/watts/rider.js";
import { countRequests, fakeD1, most } from "./test-d1.mjs";

let n = 0;
const assert = (ok, what) => {
  if (!ok) {
    console.log("FAIL: " + what);
    process.exit(1);
  }
  n++;
  console.log("ok - " + what);
};
countRequests(worker);

const HOST = "https://watts-next.cc", SECRET = "pushsecret123";
const DAY = 86400, now = Math.floor(Date.now() / 1000), day = (ago = 0) => new Date((now - ago * DAY) * 1000).toISOString().slice(0, 10);

// ---- Garmin ----
let calls = [], garminUser = "g-owner", down = false, made = 0;
globalThis.fetch = async (url, init = {}) => {
  url = String(url);
  const auth = new Headers(init.headers).get("authorization");
  calls.push({ url, method: init.method || "GET", auth, body: init.body ? new URLSearchParams(init.body) : null });
  if (!/garmin\.com/.test(url)) return Response.json([]);
  if (down) return new Response("no", { status: 500 });
  if (url === "https://diauth.garmin.com/di-oauth2-service/oauth/token") return Response.json({ access_token: "ACCESS" + ++made, refresh_token: "REFRESH" + made, expires_in: 86400 });
  if (url.endsWith("/user/id")) return Response.json({ userId: garminUser });
  if (url.endsWith("/user/permissions")) return Response.json(["ACTIVITY_EXPORT", "HEALTH_EXPORT"]);
  if (url.endsWith("/user/registration") && init.method === "DELETE") return new Response(null, { status: 204 });
  return new Response("?", { status: 404 });
};

const fakeKV = () => {
  const m = new Map();
  return {
    m,
    get: async (k, t) => { const v = m.get(k); return v == null ? null : t === "json" ? JSON.parse(v) : v; },
    put: async (k, v) => void m.set(k, v),
    delete: async (k) => void m.delete(k),
    list: async ({ prefix, limit = 1000 }) => ({ keys: [...m.keys()].filter((k) => k.startsWith(prefix)).slice(0, limit).map((name) => ({ name })), list_complete: true }),
  };
};
const ctx = { waitUntil: () => {}, passThroughOnException: () => {} };

async function setup(withDb) {
  calls = [], garminUser = "g-owner", down = false;
  const db = withDb ? fakeD1() : undefined, kv = fakeKV();
  const env = { USERS: kv, ...(db ? { WATTS_DB: db } : {}), OWNER_ATHLETE_ID: "i1", CREDENTIALS_KEY: "k".repeat(40), GARMIN_CLIENT_ID: "app1", GARMIN_CLIENT_SECRET: "appsecret", GARMIN_PUSH_SECRET: SECRET };
  const all = joined(env);
  await saveRiderRecord(all, "i1", "Owner", "TOKEN1");
  await saveRiderRecord(all, "i2", "Tomas", "TOKEN2");
  if (db) await addRider(db, "i2", "Tomas", day()), await approve(db, "i2", 10);
  const signIn = async (id) => (await startSession(all, "", id)).split(";")[0];
  const go = (path, init = {}) => worker.fetch(new Request(HOST + path, { redirect: "manual", ...init }), env, ctx);
  const push = (body, secret = SECRET, headers = {}) => go("/garmin/push/" + secret, { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json", ...headers } });
  const read = async (key) => JSON.parse((await all.USERS.get(key)) || "null");
  const account = (id) => read("watts:rider:" + id);
  const connect = async (cookie) => {
    const start = await go("/garmin/connect", { headers: { cookie } }), to = new URL(start.headers.get("location"));
    const mine = start.headers.get("set-cookie").split(";")[0];
    const back = await go(`/garmin/callback?code=CODE&state=${to.searchParams.get("state")}`, { headers: { cookie: cookie + "; " + mine } });
    return { to, back, mine };
  };
  // Any trace of Garmin's data, in the database and KV.
  const kept = () => (db ? db.sql.prepare("SELECT rider_id, kind, ref FROM activity_data WHERE kind IN ('gday', 'gact')").all().length : 0) + [...kv.m.keys()].filter((k) => /:g(day|act):/.test(k)).length;
  return { env, all, db, kv, go, push, read, account, connect, kept, signIn, owner: await signIn("i1"), rider: await signIn("i2") };
}

const DAILY = { userId: "g-owner", calendarDate: day(), durationInSeconds: 40000, steps: 5000, restingHeartRateInBeatsPerMinute: 48, averageStressLevel: -1 };
const SLEEP = { userId: "g-owner", calendarDate: day(), startTimeInSeconds: now - 30000, durationInSeconds: 27000, deepSleepDurationInSeconds: 5000, lightSleepDurationInSeconds: 15000, remSleepInSeconds: 7000, awakeDurationInSeconds: 600, overallSleepScore: { value: 82, qualifierKey: "GOOD" } };
const RIDE = { userId: "g-owner", activityId: 123456, summaryId: "123456", activityName: "Morning ride", activityType: "ROAD_BIKING", startTimeInSeconds: now - 7200, startTimeOffsetInSeconds: 7200, durationInSeconds: 3600, distanceInMeters: 30000, averageHeartRateInBeatsPerMinute: 140, deviceName: "Edge 540", startingLatitudeInDegree: 54.68, startingLongitudeInDegree: 25.27 };

for (const withDb of [true, false]) {
  console.log(withDb ? "-- with the database" : "-- a preview, KV only");
  // ---- off until the keys are in ----
  {
    const s = await setup(withDb);
    for (const k of ["GARMIN_CLIENT_ID", "GARMIN_CLIENT_SECRET", "GARMIN_PUSH_SECRET"]) {
      const was = s.env[k];
      delete s.env[k];
      const res = await s.go("/garmin/connect", { headers: { cookie: s.owner } });
      assert(!/garmin\.com/.test(res.headers.get("location") || ""), `without ${k} there's nothing to connect`);
      if (k === "GARMIN_PUSH_SECRET") assert((await s.push({ dailies: [DAILY] })).status === 404 && (await s.push({}, "undefined")).status === 404, "and nothing is received");
      s.env[k] = was;
    }
  }

  // ---- connecting ----
  const s = await setup(withDb);
  if (withDb) assert(!/garmin\.com/.test((await s.go("/garmin/connect", { headers: { cookie: s.rider } })).headers.get("location") || ""), "only the owner can connect for now");
  assert(!/garmin\.com/.test((await s.go("/garmin/connect")).headers.get("location") || ""), "nobody signed out can");
  const { to, back, mine } = await s.connect(s.owner), q = to.searchParams;
  assert(to.origin + to.pathname === "https://connect.garmin.com/oauth2Confirm" && q.get("client_id") === "app1" && q.get("code_challenge_method") === "S256" && q.get("redirect_uri") === HOST + "/garmin/callback", "connecting opens Garmin's consent page");
  assert(back.status === 200, "back from Garmin: connected");
  const asked = calls.find((c) => c.url.includes("oauth/token")).body, hash = Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(asked.get("code_verifier")))).toString("base64url");
  assert(hash === q.get("code_challenge") && asked.get("client_secret") === "appsecret" && asked.get("grant_type") === "authorization_code" && !String(to).includes("appsecret"), "the code is exchanged with the matching verifier, and the secret stays on the server");
  const link = (await s.account("i1")).garminLink;
  assert(link.user === "g-owner" && link.permissions.length === 2 && !/ACCESS|REFRESH/.test(JSON.stringify(link)), "the connection is on the account, its tokens encrypted");
  assert((await s.go("/garmin/callback?code=CODE&state=wrong", { headers: { cookie: s.owner + "; " + mine } })).status === 400 && (await s.go(`/garmin/callback?code=CODE&state=${q.get("state")}`, { headers: { cookie: s.owner } })).status === 400, "a wrong state, or another browser, doesn't connect");
  await saveRiderRecord(s.all, "i1", "Owner", "TOKEN1b");
  assert((await s.account("i1")).garminLink?.user === "g-owner", "signing in again keeps the connection");

  // ---- receiving ----
  assert((await s.push({ dailies: [DAILY] }, "wrong")).status === 403 && (await s.push({ dailies: [DAILY] }, SECRET, { "garmin-client-id": "someone" })).status === 403 && !s.kept(), "a wrong secret or app is refused");
  assert((await s.push({ dailies: [DAILY], sleeps: [SLEEP], hrv: [{ userId: "g-owner", calendarDate: day(), lastNightAvg: 61 }], stressDetails: [{ userId: "g-owner", calendarDate: day(), startTimeInSeconds: now - 9000, timeOffsetBodyBatteryValues: { 0: 40, 180: 75, 360: 70 } }], activities: [RIDE], somethingNew: [{ userId: "g-owner" }] }, SECRET, { "garmin-client-id": "app1" })).status === 200, "a message is taken");
  const today = await s.read("watts:gday:" + day()), ride = await s.read("watts:gact:123456");
  assert(today.daily.restingHR === 48 && today.daily.stressAvg === undefined && today.sleep.score === 82 && today.hrv.avg === 61 && today.stress.bbHigh === 75 && today.stress.bbLast === 70, "a day has its summary, sleep, HRV and Body Battery together");
  assert(ride.device === "Edge 540" && ride.secs === 3600 && !/54\.68|25\.27|g-owner/.test(JSON.stringify([ride, today])), "a ride is kept with its device, without the place or Garmin's user id");
  let writes = 0;
  if (withDb) s.db.saving = (sql) => /activity_data/.test(sql) && /^(INSERT|UPDATE)/.test(sql) && writes++;
  assert((await s.push({ sleeps: [SLEEP], activities: [RIDE] })).status === 200 && !writes, "the same thing sent again changes nothing");
  if (withDb) s.db.saving = null;
  await s.push({ dailies: [{ ...DAILY, durationInSeconds: 60000, steps: 9000 }, { ...DAILY, durationInSeconds: 10000, steps: 900 }], sleeps: [{ ...SLEEP, startTimeInSeconds: now - 5000, durationInSeconds: 1500 }] });
  const later = await s.read("watts:gday:" + day());
  assert(later.daily.steps === 9000 && later.sleep.secs === 27000 && later.hrv.avg === 61, "a fuller summary replaces the day's, a late one or a nap doesn't");
  const before = s.kept();
  assert((await s.push({ dailies: [{ ...DAILY, userId: "stranger" }, { ...DAILY, calendarDate: "2020-01-01" }, { ...DAILY, calendarDate: "x:y" }, null, 5], activities: [{ ...RIDE, activityId: "../x" }] })).status === 200 && s.kept() === before, "strangers, old days and nonsense are answered and dropped");
  assert((await s.go("/garmin/push/" + SECRET, { method: "POST", body: "{" })).status === 400, "a broken message is refused");
  const many = { activities: Array.from({ length: 30 }, (_, i) => ({ ...RIDE, activityId: 1000 + i })) };
  const answers = [await s.push(many), await s.push(many)].map((r) => r.status);
  assert(answers.join() === "503,200" && s.kept() === before + 30, "more than fits in one request: the rest is taken when Garmin sends it again");
  if (withDb) {
    s.db.fail = "D1 is down";
    assert((await s.push({ activities: [{ ...RIDE, activityId: 77 }] })).status >= 500, "not saved: Garmin hears that, and sends it again");
    s.db.fail = null;
  }
  await s.push({ userPermissionsChange: [{ userId: "g-owner", permissions: ["ACTIVITY_EXPORT"] }] });
  assert((await s.account("i1")).garminLink.permissions.join() === "ACTIVITY_EXPORT", "a change of what's allowed is noted");

  // ---- renewing the token ----
  assert((await garminAccess(s.all, "i1")) === "ACCESS" + made, "a token that still works is used");
  const acc = await s.account("i1");
  await s.all.USERS.put("watts:rider:i1", JSON.stringify({ ...acc, garminLink: { ...acc.garminLink, exp: 1 } }));
  const old = made;
  assert((await garminAccess(s.all, "i1")) === "ACCESS" + (old + 1) && calls.at(-1).body.get("refresh_token") === "REFRESH" + old, "one that ran out is renewed");
  await s.all.USERS.put("watts:rider:i1", JSON.stringify({ ...(await s.account("i1")), garminLink: { ...(await s.account("i1")).garminLink, exp: 1 } }));
  await garminAccess(s.all, "i1");
  assert(calls.at(-1).body.get("refresh_token") === "REFRESH" + (old + 1), "with the newest refresh token each time");

  // ---- disconnecting ----
  await s.all.USERS.put("watts:ride:" + day(), '{"w":[1]}');
  assert((await s.go("/garmin/disconnect", { method: "POST", headers: { cookie: s.owner, origin: "https://evil.example" } })).status === 403 && s.kept(), "another site can't disconnect it");
  const off = await s.go("/garmin/disconnect", { method: "POST", headers: { cookie: s.owner, origin: HOST } });
  assert(off.status === 303 && calls.some((c) => c.method === "DELETE" && c.url.endsWith("/user/registration") && /^Bearer ACCESS/.test(c.auth)), "disconnecting tells Garmin");
  assert(!s.kept() && !(await s.account("i1")).garminLink && !(await s.all.USERS.get("watts:garmin-user:g-owner")), "and deletes the connection and everything Garmin sent");
  assert((await s.account("i1")).accessToken && (await s.all.USERS.get("watts:ride:" + day())), "the account and other data stay");
  assert((await s.push({ dailies: [DAILY] })).status === 200 && !s.kept(), "what comes afterwards is dropped");

  // ---- ended on Garmin's side, or Garmin not answering ----
  await s.connect(s.owner);
  await s.push({ activities: [RIDE] });
  assert(s.kept() === 1, "connected again");
  assert((await s.push({ deregistrations: [{ userId: "g-owner" }], activities: [{ ...RIDE, activityId: 5 }] })).status === 200 && !s.kept() && !(await s.account("i1")).garminLink, "disconnected at Garmin: everything is deleted here");
  await s.connect(s.owner);
  await s.push({ activities: [RIDE] });
  garminUser = "g-other";
  await s.connect(s.owner);
  assert(!s.kept() && (await s.all.USERS.get("watts:garmin-user:g-owner")) === null && (await s.account("i1")).garminLink.user === "g-other", "connecting another Garmin account deletes what the first one sent");
  await s.push({ activities: [{ ...RIDE, userId: "g-other" }] });
  down = true;
  await s.go("/garmin/disconnect", { method: "POST", headers: { cookie: s.owner, origin: HOST } });
  down = false;
  assert(!s.kept() && !(await s.account("i1")).garminLink, "deleted here even when Garmin doesn't answer");

  // ---- a rider leaves ----
  if (withDb) {
    garminUser = "g-owner";
    await s.connect(s.owner);
    const tokens = (await s.account("i1")).garminLink;
    await s.all.USERS.put("watts:rider:i2", JSON.stringify({ ...(await s.account("i2")), garminLink: { ...tokens, user: "g-two" } }));
    await s.all.USERS.put("watts:garmin-user:g-two", "i2");
    await s.push({ activities: [RIDE, { ...RIDE, userId: "g-two", activityId: 9 }] });
    assert(await s.read("watts:u:i2:gact:9"), "each rider's data is under their own id");
    garminUser = "g-two";
    assert((await s.connect(s.owner)).back.status === 400 && (await s.account("i1")).garminLink.user === "g-owner", "a Garmin account can't be connected to two riders");
    calls = [];
    await deleteRiderData(s.all, "i2");
    await removeRider(s.all, "i2");
    assert(calls.some((c) => c.method === "DELETE") && !(await s.read("watts:u:i2:gact:9")) && !(await s.all.USERS.get("watts:garmin-user:g-two")) && !(await s.account("i2")), "a rider who deletes their data is disconnected, and Garmin is told");
    assert(await s.read("watts:gact:123456"), "the owner's data stays");
  }
}
assert(most.n <= 45, `within the free plan's 50 queries per request (${most.n}: ${most.what})`);
console.log(`${n} Garmin connection checks passed`);
