// The Garmin connection (src/garmin/connect.ts, src/watts/garmin/garmin{link,push,routes}.ts) with made-up Garmin data and a
// made-up Garmin: connecting, receiving, disconnecting, and that nothing of it stays behind.
import worker, { joined } from "../src/index.js";
import { addRider, approve } from "../src/db/riders.js";
import { startSession } from "../src/watts/account/auth.js";
import { dropGarminData, garminAccess } from "../src/watts/garmin/garminlink.js";
import { sentSnapshot } from "../src/watts/garmin/garminsent.js";
import { garminActivities, garminDays } from "../src/watts/garmin/garminfill.js";
import { readiness } from "../src/watts/readiness/readiness-model.js";
import { garminSnapshot } from "../src/watts/garmin/garminready.js";
import { hrvVerdict } from "../src/watts/readiness/hrv.js";
import { readinessData } from "../src/watts/readiness/numbersdata.js";
import { bbFrame, readinessPage } from "../src/watts/readiness/readypage.js";
import { deleteRiderData, removeRider, riderEnv, saveRiderRecord } from "../src/watts/account/rider.js";
import { dropOldSent, withoutSent } from "../src/watts/garmin/garminplan.js";
import { applyLifts, applyRuns, markCompletion } from "../src/watts/plan/adapt.js";
import { fillActivities } from "../src/watts/garmin/garminfill.js";
import { generatePlan } from "../src/watts/plan/plan.js";
import { workoutById } from "../src/watts/workouts/workouts.js";
import { DoneWorkout, liftCards } from "../src/watts/ui/cards.js";
import { garminName } from "../src/watts/garmin/garmincredit.js";
import { CONSENT_V } from "../src/watts/account/consent.js";
import { render } from "../src/jsx.js";
import { shareCard } from "../src/watts/workouts/share.js";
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

// now: the start of this quarter of an hour, because Body Battery is kept per quarter.
const HOST = "https://watts-next.cc",
  SECRET = "pushsecret123";
const DAY = 86400,
  now = Math.floor(Date.now() / 900e3) * 900,
  day = (ago = 0) => new Date((now - ago * DAY) * 1000).toISOString().slice(0, 10);

// ---- Garmin ----
let calls = [],
  garminUser = "g-owner",
  down = false,
  busy = 0,
  made = 0,
  history = () => 202,
  older = false;
let mail = [],
  mailStatus = 200,
  people = {}; // emails to riders, and who they are on Intervals.icu
globalThis.fetch = async (url, init = {}) => {
  url = String(url);
  const auth = new Headers(init.headers).get("authorization");
  calls.push({ url, method: init.method || "GET", auth, body: init.body ? new URLSearchParams(init.body) : null });
  if (url === "https://api.resend.com/emails")
    return (
      mail.push({ ...JSON.parse(init.body), key: new Headers(init.headers).get("idempotency-key") }),
      Response.json({}, { status: mailStatus })
    );
  if (url.endsWith("/api/v1/athlete/0") && auth) return Response.json(people[auth.replace("Bearer ", "")] || {});
  if (!/garmin\.com/.test(url)) return Response.json([]);
  if (down) return new Response("no", { status: 500 });
  if (url === "https://diauth.garmin.com/di-oauth2-service/oauth/token")
    return Response.json({ access_token: "ACCESS" + ++made, refresh_token: "REFRESH" + made, expires_in: 86400 });
  if (url.includes("/rest/backfill/")) {
    const status = history(url.match(/backfill\/(\w+)/)[1]);
    return new Response(
      status === 412 ? '{"errorMessage":"[id]Access denied for x required HISTORICAL_DATA_EXPORT"}' : null,
      { status },
    );
  }
  if (url.endsWith("/user/id")) return Response.json({ userId: garminUser });
  if (url.endsWith("/user/permissions"))
    return Response.json(["ACTIVITY_EXPORT", "HEALTH_EXPORT", ...(older ? ["HISTORICAL_DATA_EXPORT"] : [])]);
  if (url.endsWith("/user/registration") && init.method === "DELETE")
    return new Response(null, { status: busy-- > 0 ? 503 : 204 });
  return new Response("?", { status: 404 });
};

const fakeKV = () => {
  const m = new Map();
  return {
    m,
    get: async (k, t) => {
      const v = m.get(k);
      return v == null ? null : t === "json" ? JSON.parse(v) : v;
    },
    put: async (k, v) => void m.set(k, v),
    delete: async (k) => void m.delete(k),
    list: async ({ prefix, limit = 1000 }) => ({
      keys: [...m.keys()]
        .filter((k) => k.startsWith(prefix))
        .slice(0, limit)
        .map((name) => ({ name })),
      list_complete: true,
    }),
  };
};
const ctx = { waitUntil: () => {}, passThroughOnException: () => {} };

async function setup(withDb) {
  ((calls = []), (garminUser = "g-owner"), (down = false));
  const db = withDb ? fakeD1() : undefined,
    kv = fakeKV();
  const env = {
    USERS: kv,
    ...(db ? { WATTS_DB: db } : {}),
    OWNER_ATHLETE_ID: "i1",
    CREDENTIALS_KEY: "k".repeat(40),
    GARMIN_CLIENT_ID: "app1",
    GARMIN_CLIENT_SECRET: "appsecret",
    GARMIN_PUSH_SECRET: SECRET,
  };
  const all = joined(env);
  await saveRiderRecord(all, "i1", "Owner", "TOKEN1");
  await saveRiderRecord(all, "i2", "Tomas", "TOKEN2");
  if (db) (await addRider(db, "i2", "Tomas", day()), await approve(db, "i2", 10));
  await all.USERS.put(
    "watts:rider:i2",
    JSON.stringify({
      ...JSON.parse(await all.USERS.get("watts:rider:i2")),
      consent: { v: CONSENT_V, at: "2026-12-23T00:00:00Z" },
    }),
  );
  const signIn = async (id) => (await startSession(all, "", id)).split(";")[0];
  const go = (path, init = {}, context = ctx) =>
    worker.fetch(new Request(HOST + path, { redirect: "manual", ...init }), env, context);
  const push = async (body, secret = SECRET, headers = {}) => {
    const tasks = [];
    const response = await go(
      "/garmin/push/" + secret,
      { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json", ...headers } },
      { ...ctx, waitUntil: (p) => tasks.push(p) },
    );
    await Promise.all(tasks);
    return response;
  };
  const read = async (key) => JSON.parse((await all.USERS.get(key)) || "null");
  const account = (id) => read("watts:rider:" + id);
  const connect = async (cookie) => {
    const start = await go("/garmin/connect", { headers: { cookie } }),
      to = new URL(start.headers.get("location"));
    const mine = start.headers.get("set-cookie").split(";")[0];
    const back = await go(`/garmin/callback?code=CODE&state=${to.searchParams.get("state")}`, {
      headers: { cookie: cookie + "; " + mine },
    });
    return { to, back, mine };
  };
  // Any trace of Garmin's data, in the database and KV.
  const kept = () =>
    (db ? db.sql.prepare("SELECT rider_id, kind, ref FROM activity_data WHERE kind = 'gday'").all().length : 0) +
    [...kv.m.keys()].filter((k) => /:gday:/.test(k)).length;
  return {
    env,
    all,
    db,
    kv,
    go,
    push,
    read,
    account,
    connect,
    kept,
    signIn,
    owner: await signIn("i1"),
    rider: await signIn("i2"),
  };
}

const DAILY = {
  userId: "g-owner",
  calendarDate: day(),
  durationInSeconds: 40000,
  steps: 5000,
  restingHeartRateInBeatsPerMinute: 48,
  averageStressLevel: -1,
};
const SLEEP = {
  userId: "g-owner",
  calendarDate: day(),
  startTimeInSeconds: now - 30000,
  durationInSeconds: 27000,
  deepSleepDurationInSeconds: 5000,
  lightSleepDurationInSeconds: 15000,
  remSleepInSeconds: 7000,
  awakeDurationInSeconds: 600,
  overallSleepScore: { value: 82, qualifierKey: "GOOD" },
};
const RIDE = {
  userId: "g-owner",
  activityId: 123456,
  summaryId: "123456",
  activityName: "Morning ride",
  activityType: "ROAD_BIKING",
  startTimeInSeconds: now - 7200,
  startTimeOffsetInSeconds: 7200,
  durationInSeconds: 3600,
  distanceInMeters: 30000,
  averageHeartRateInBeatsPerMinute: 140,
  deviceName: "Edge 540",
  startingLatitudeInDegree: 54.68,
  startingLongitudeInDegree: 25.27,
};

const LOCAL = new Date((RIDE.startTimeInSeconds + 7200) * 1000).toISOString().slice(0, 10); // the ride's day where it was ridden

// ---- what the plan works out from it, and taking that out again ----
const ride = workoutById("end-60");
const planned = (dates) => ({
  id: "p1",
  days: {},
  goal: {},
  weeks: [{ n: 1, start: day(6), sessions: dates.map((date) => ({ date, workoutId: ride.id, status: "planned" })) }],
});
const sentAct = (id, ago, type, extra = {}) => ({
  id: "garmin-" + id,
  garmin: true,
  sent: true,
  type,
  name: "Garmin " + id,
  start_date_local: day(ago) + "T08:00:00",
  moving_time: 3600,
  elapsed_time: 3600,
  average_heartrate: 141,
  device: "Garmin Edge 540",
  ...extra,
});
const sentPlan = () => {
  const plan = planned([day(1), day(3)]),
    T = day();
  // Yesterday's ride only Garmin has; the one before is Intervals.icu's. A stub of Intervals.icu's gets Garmin's figures.
  const icu = [
    { id: "i55", type: "Ride", start_date_local: day(3) + "T08:00:00", moving_time: 3600, icu_training_load: 60 },
    { id: "i56", type: "WeightTraining", name: "Gym", start_date_local: day(2) + "T08:00:00", _note: "stub" },
  ];
  const acts = fillActivities(icu, [
    sentAct(1, 1, "Ride"),
    sentAct(2, 2, "WeightTraining"),
    sentAct(3, 2, "Run", { start_date_local: day(2) + "T18:00:00" }),
  ]);
  markCompletion(plan, acts, T);
  applyRuns(plan, acts, T);
  applyLifts(plan, acts, T);
  const mine = plan.weeks[0].sessions[0];
  mine.rpe = 6;
  return Object.assign(plan, {
    readiness: { date: T, score: 71, sent: true },
    note: { date: T, text: "Slept well" },
    adaptedOn: T,
    picked: { [day(1)]: "garmin-1" },
    unmatched: { [day(2)]: ["garmin-3", "i9"] },
  });
};
{
  // Garmin's name, and its device's, is on every card and picture with its numbers, and on no other.
  const plan = sentPlan(),
    s = plan.weeks[0].sessions,
    done = (x) => render(DoneWorkout({ s: x, trace: null, te: null, w: ride }));
  assert(
    done(s[0]).includes("Garmin Edge 540") && !done(s[1]).includes("Garmin"),
    "a finished ride names the Garmin it came from",
  );
  assert(/Garmin Edge 540/.test(liftCards(plan, day(2), {}, "")), "so do the other sessions");
  assert(
    shareCard(plan, day(1), null, {}).credit === "Garmin Edge 540" &&
      !("credit" in shareCard(plan, day(3), null, {})) &&
      shareCard(plan, day(2), null, {}, "garmin-3").credit === "Garmin Edge 540",
    "and the picture you share",
  );
  assert(
    !/0 TSS/.test(done(s[0]) + JSON.stringify(shareCard(plan, day(1), null, {}))) && done(s[1]).includes("60 TSS"),
    "a load Garmin doesn't send isn't shown as 0",
  );
  assert(
    garminName("Garmin Fenix 7") === "Garmin Fenix 7" &&
      garminName("unknown") === "Garmin" &&
      garminName() === "Garmin",
    "without a device's name it's just Garmin",
  );
}
{
  const plan = sentPlan(),
    text = JSON.stringify(plan),
    [a, b] = plan.weeks[0].sessions;
  assert(
    a.status === "done" && a.actual.sent && b.status === "done" && !b.actual.sent,
    "a done session knows whether its ride came from Garmin",
  );
  assert(
    plan.lifts[day(2)].sent &&
      plan.lifts[day(2)].id === "i56" &&
      plan.runs[day(2)].sent &&
      plan.extras[day(2)].every((x) => x.sent),
    "and so do strength sessions and runs, also when only the figures were Garmin's",
  );
  const left = withoutSent(plan),
    [a2, b2] = left.weeks[0].sessions;
  assert(
    a2.status === "done" && a2.rpe === 6 && !a2.actual && JSON.stringify(b2) === JSON.stringify(b),
    "taken out: the session stays done with the rider's rating, without Garmin's figures; the other ride stays as it is",
  );
  assert(
    !/garmin-|"sent"|Slept well|141/.test(JSON.stringify(left)) &&
      !left.readiness &&
      !left.adaptedOn &&
      left.unmatched[day(2)].join() === "i9",
    "nothing of it is left, and readiness is worked out again",
  );
  assert(
    JSON.stringify(plan) === text && withoutSent(left) === undefined && withoutSent(null) === undefined,
    "nothing to take out: nothing to save",
  );
  dropOldSent(plan, day());
  assert(JSON.stringify(plan) === text, "recent ones stay while Garmin is connected");
  dropOldSent(plan, day(-62));
  assert(
    !plan.weeks[0].sessions[0].actual && plan.weeks[0].sessions[1].actual && !plan.runs[day(2)],
    "after 60 days they go",
  );
}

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
      if (k === "GARMIN_PUSH_SECRET")
        assert(
          (await s.push({ dailies: [DAILY] })).status === 404 && (await s.push({}, "undefined")).status === 404,
          "and nothing is received",
        );
      s.env[k] = was;
    }
  }

  // ---- in Settings ----
  {
    const s = await setup(withDb),
      page = async (cookie, q = "") => (await s.go("/settings" + q, { headers: { cookie } })).text();
    assert(
      (await page(s.owner)).includes('href="/garmin/connect"') &&
        (!withDb || (await page(s.rider)).includes('href="/garmin/connect"')),
      "Settings offers it to the owner and to riders",
    );
    assert(!(await page(s.owner)).includes('id="gkey"'), "and no longer offers a personal key");
    await s.connect(s.owner);
    assert((await page(s.owner, "?glink=on")).includes("Waiting for your next sync"), "connected, nothing in yet");
    await s.push({ sleeps: [SLEEP], activities: [RIDE] });
    const html = await page(s.owner);
    assert(
      html.includes("Garmin Edge 540") &&
        html.includes('action="/garmin/disconnect"') &&
        !html.includes('href="/garmin/connect"'),
      "then the day and the device it came from",
    );
    assert(
      !(await page(s.owner, "?glinkerr=%3Cscript%3Ex")).includes("<script>x"),
      "a message in the address can't add code",
    );
    delete s.env.GARMIN_CLIENT_SECRET;
    assert(!(await page(s.owner)).includes("/garmin/connect"), "without the app's keys at Garmin it isn't offered");
  }

  // ---- connecting ----
  const s = await setup(withDb);
  assert(!/garmin\.com/.test((await s.go("/garmin/connect")).headers.get("location") || ""), "nobody signed out can");
  const { to, back, mine } = await s.connect(s.owner),
    q = to.searchParams;
  assert(
    to.origin + to.pathname === "https://connect.garmin.com/oauth2Confirm" &&
      q.get("client_id") === "app1" &&
      q.get("code_challenge_method") === "S256" &&
      q.get("redirect_uri") === HOST + "/garmin/callback",
    "connecting opens Garmin's consent page",
  );
  assert(back.headers.get("location") === "/settings?glink=on#garmin", "back from Garmin: connected");
  const asked = calls.find((c) => c.url.includes("oauth/token")).body,
    hash = Buffer.from(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(asked.get("code_verifier"))),
    ).toString("base64url");
  assert(
    hash === q.get("code_challenge") &&
      asked.get("client_secret") === "appsecret" &&
      asked.get("grant_type") === "authorization_code" &&
      !String(to).includes("appsecret"),
    "the code is exchanged with the matching verifier, and the secret stays on the server",
  );
  const link = (await s.account("i1")).garminLink;
  assert(
    link.user === "g-owner" && link.permissions.length === 2 && !/ACCESS|REFRESH/.test(JSON.stringify(link)),
    "the connection is on the account, its tokens encrypted",
  );
  assert(
    (await s.go("/garmin/callback?code=CODE&state=wrong", { headers: { cookie: s.owner + "; " + mine } })).headers
      .get("location")
      .includes("glinkerr") &&
      (await s.go(`/garmin/callback?code=CODE&state=${q.get("state")}`, { headers: { cookie: s.owner } })).headers
        .get("location")
        .includes("glinkerr"),
    "a wrong state, or another browser, doesn't connect",
  );
  await saveRiderRecord(s.all, "i1", "Owner", "TOKEN1b");
  assert((await s.account("i1")).garminLink?.user === "g-owner", "signing in again keeps the connection");

  // ---- receiving ----
  assert(
    (await s.push({ dailies: [DAILY] }, "wrong")).status === 403 &&
      (await s.push({ dailies: [DAILY] }, SECRET, { "garmin-client-id": "someone" })).status === 403 &&
      !s.kept(),
    "a wrong secret or app is refused",
  );
  assert(
    (
      await s.push(
        {
          dailies: [DAILY],
          sleeps: [SLEEP],
          hrv: [{ userId: "g-owner", calendarDate: day(), lastNightAvg: 61 }],
          stressDetails: [
            {
              userId: "g-owner",
              calendarDate: day(),
              startTimeInSeconds: now - 9000,
              timeOffsetBodyBatteryValues: { 0: 40, 180: 75, 360: 70 },
            },
          ],
          activities: [RIDE],
          somethingNew: [{ userId: "g-owner" }],
        },
        SECRET,
        { "garmin-client-id": "app1" },
      )
    ).status === 200,
    "a message is taken",
  );
  const today = await s.read("watts:gday:" + day()),
    ride = Object.values((await s.read("watts:gday:" + LOCAL)).acts)[0];
  assert(
    today.daily.restingHR === 48 &&
      today.daily.stressAvg === undefined &&
      today.sleep.score === 82 &&
      today.hrv.avg === 61 &&
      today.stress.bbHigh === 75 &&
      today.stress.pts.at(-1)[1] === 70,
    "a day has its summary, sleep, HRV and Body Battery together",
  );
  assert(
    ride.device === "Edge 540" && ride.secs === 3600 && !/54\.68|25\.27|g-owner/.test(JSON.stringify([ride, today])),
    "a ride is kept with its device, without the place or Garmin's user id",
  );
  let writes = 0;
  if (withDb) s.db.saving = (sql) => /activity_data/.test(sql) && /^(INSERT|UPDATE)/.test(sql) && writes++;
  assert(
    (await s.push({ sleeps: [SLEEP], activities: [RIDE] })).status === 200 && !writes,
    "the same thing sent again changes nothing",
  );
  if (withDb) s.db.saving = null;
  await s.push({
    dailies: [
      { ...DAILY, durationInSeconds: 60000, steps: 9000 },
      { ...DAILY, durationInSeconds: 10000, steps: 900 },
    ],
    sleeps: [{ ...SLEEP, startTimeInSeconds: now - 5000, durationInSeconds: 1500 }],
  });
  const nap = { napStartTimeInSeconds: now - 1200, napDurationInSeconds: 900 };
  await s.push({ sleeps: [{ userId: SLEEP.userId, calendarDate: day(), naps: [nap, nap] }] });
  assert(
    (await s.read("watts:gday:" + day())).sleep.napSecs === 900,
    "nap-only updates are deduplicated and preserve the main sleep",
  );
  await s.push({ sleeps: [{ ...SLEEP, totalNapDurationInSeconds: 1200, naps: [nap] }] });
  const later = await s.read("watts:gday:" + day());
  assert(later.sleep.napSecs === 1200, "total nap duration replaces individual estimates");
  assert(
    later.daily.steps === 9000 && later.sleep.secs === 27000 && later.hrv.avg === 61,
    "a fuller summary replaces the day's, a late one or a nap doesn't",
  );
  const before = s.kept();
  assert(
    (
      await s.push({
        dailies: [
          { ...DAILY, userId: "stranger" },
          { ...DAILY, calendarDate: "2020-01-01" },
          { ...DAILY, calendarDate: "x:y" },
          null,
          5,
        ],
        activities: [{ ...RIDE, activityId: "../x" }],
      })
    ).status === 200 && s.kept() === before,
    "strangers, old days and nonsense are answered and dropped",
  );
  assert(
    (await s.go("/garmin/push/" + SECRET, { method: "POST", body: "{" })).status === 400,
    "a broken message is refused",
  );
  const many = {
    activities: Array.from({ length: 30 }, (_, i) => ({
      ...RIDE,
      activityId: 1000 + i,
      startTimeInSeconds: now - (i + 3) * DAY,
    })),
  };
  const answers = [await s.push(many), await s.push(many)].map((r) => r.status);
  assert(
    answers.join() === "503,200" && s.kept() === before + 30,
    "more than fits in one request: the rest is taken when Garmin sends it again",
  );
  if (withDb) {
    s.db.fail = "D1 is down";
    assert(
      (await s.push({ activities: [{ ...RIDE, activityId: 77 }] })).status >= 500,
      "not saved: Garmin hears that, and sends it again",
    );
    s.db.fail = null;
  }
  await s.push({ userPermissionsChange: [{ userId: "g-owner", permissions: ["ACTIVITY_EXPORT"] }] });
  assert(
    (await s.account("i1")).garminLink.permissions.join() === "ACTIVITY_EXPORT",
    "a change of what's allowed is noted",
  );

  // ---- the month before ----
  {
    const asked = () => calls.filter((c) => c.url.includes("/backfill/")).map((c) => new URL(c.url)),
      html = async () => (await s.go("/settings", { headers: { cookie: s.owner } })).text();
    const post = () => s.go("/garmin/history", { method: "POST", headers: { cookie: s.owner, origin: HOST } }),
      left = async () => (await s.account("i1")).garminLink.history.left.join();
    calls = [];
    await s.connect(s.owner);
    await post();
    assert(
      !asked().length && !(await html()).includes("last month"),
      "Garmin gives a Starter app nothing from before: it isn't asked for or offered",
    );
    older = true;
    history = (t) => (t === "hrv" ? 429 : t === "dailies" ? 409 : 202);
    await s.connect(s.owner);
    const q = asked(),
      span = q[0].searchParams.get("summaryEndTimeInSeconds") - q[0].searchParams.get("summaryStartTimeInSeconds");
    assert(
      q
        .map((u) => u.pathname.split("/").pop())
        .sort()
        .join() === "activities,dailies,hrv,sleeps,stressDetails,userMetrics" && span === 30 * DAY,
      "connecting asks Garmin for the 30 days before",
    );
    assert(
      (await left()) === "hrv" && (await html()).includes("Try again"),
      "what was too much at once is left to ask for again; what it sent before isn't",
    );
    calls = [];
    history = () => 412;
    const log = console.log,
      told = [];
    console.log = (...x) => told.push(x.join(" "));
    await post();
    console.log = log;
    assert(
      asked().length === 1 && (await html()).includes("Historical Data"),
      "not allowed: Settings says where to turn it on",
    );
    assert(!told.length, "and the owner gets no error about it");
    history = () => 202;
    await post();
    assert(
      (await left()) === "" &&
        !(await html()).includes('action="/garmin/history"') &&
        (await html()).includes("sending your last 30 days"),
      "all asked for: no button any more",
    );
    calls = [];
    await post();
    assert(!asked().length, "and nothing is asked for twice");
    const acc = await s.account("i1"),
      { history: _, ...link } = acc.garminLink;
    await s.all.USERS.put("watts:rider:i1", JSON.stringify({ ...acc, garminLink: link }));
    assert((await html()).includes("Get your last month"), "a connection from before this can ask too");
    older = false;
  }

  // ---- pausing ----
  {
    const post = (path) => s.go(path, { method: "POST", headers: { cookie: s.owner, origin: HOST } }),
      today = () => s.read("watts:gday:" + day()),
      was = JSON.stringify(await today()),
      asked = calls.length;
    assert(
      (await post("/garmin/pause")).headers.get("location") === "/settings?glink=paused#garmin" &&
        (await s.account("i1")).garminLink.paused,
      "Garmin can be paused",
    );
    assert(
      (
        await s.push({
          dailies: [{ ...DAILY, durationInSeconds: 80000, steps: 9999 }],
          activities: [{ ...RIDE, activityId: 88 }],
        })
      ).status === 200 &&
        JSON.stringify(await today()) === was &&
        calls.length === asked,
      "while paused, what comes in is dropped, what's here stays, and Garmin isn't told",
    );
    const html = await (await s.go("/settings", { headers: { cookie: s.owner } })).text();
    assert(
      html.includes('action="/garmin/resume"') &&
        !html.includes('action="/garmin/pause"') &&
        html.includes('action="/garmin/disconnect"') &&
        html.includes("Latest data"),
      "Settings says so, and offers to go on or disconnect",
    );
    await post("/garmin/resume");
    assert(!("paused" in (await s.account("i1")).garminLink), "and turned on again without signing in");
    await s.push({ hrv: [{ userId: "g-owner", calendarDate: day(), lastNightAvg: 61 }] });
    assert((await today()).hrv.avg === 61, "new data is kept again");
    await post("/garmin/pause");
    await s.push({ userPermissionsChange: [{ userId: "g-owner", permissions: ["HEALTH_EXPORT"] }] });
    assert(
      (await s.account("i1")).garminLink.permissions.join() === "HEALTH_EXPORT",
      "a change at Garmin still counts while paused",
    );
    await post("/garmin/resume");
  }

  // ---- what it's used for ----
  {
    const T = day(),
      rider = { athleteId: "i1", cred: "k", garminLink: {} },
      fetchWas = globalThis.fetch;
    // From before the connection: Intervals.icu's.
    const old = Array.from({ length: 24 }, (_, i) => ({
      id: day(i + 1),
      hrv: 60 + (i % 3),
      restingHR: 50,
      sleepSecs: 25000,
      sleepScore: 70,
    }));
    globalThis.fetch = async (url, init) =>
      String(url).includes("/wellness?") ? Response.json(old) : fetchWas(url, init);
    await s.push({
      dailies: [{ ...DAILY, durationInSeconds: 70000, averageStressLevel: 24 }],
      userMetrics: [{ userId: "g-owner", calendarDate: T, vo2Max: 48 }],
    });
    const snap = await garminSnapshot(s.all, rider, T);
    assert(
      snap.sleep.lastNight && snap.sleep.score === 82 && snap.sleep.deep === 83 && snap.sleep.nights.length === 7,
      "last night is Garmin's, the nights before are Intervals.icu's",
    );
    {
      const more = Array.from({ length: 50 }, (_, i) => ({ id: day(i + 1), sleepSecs: 25000 }));
      globalThis.fetch = async (url, init) =>
        String(url).includes("/wellness?") ? Response.json(more) : fetchWas(url, init);
      const m = (await garminSnapshot(s.all, rider, T)).sleep.month;
      assert(
        m.length === 34 && m.some((n) => n.d === day(33)) && new Set(m.map((n) => n.d)).size === 34,
        "the sleep debt graph has the nights before its first morning too, each once",
      );
      globalThis.fetch = async (url, init) =>
        String(url).includes("/wellness?") ? Response.json(old) : fetchWas(url, init);
    }
    assert(
      snap.hrv.last === 61 &&
        snap.hrv.lo === 57 &&
        snap.hrv.hi === 65 &&
        snap.rhr.now === 48 &&
        snap.rhr.norm === 50 &&
        snap.stress.roll === 24 &&
        snap.vo2.run === 48,
      "HRV with a usual range, resting heart rate, stress and VO2max",
    );
    {
      // Made-up nights that vary a lot (mean 60, spread about 15), with two weeks without the watch among them.
      const nights = [75, 62, 48, 80, 38, 66, 51],
        worn = (n) => n < 18 || (n > 31 && n < 60);
      const own = Array.from({ length: 59 }, (_, i) => 59 - i)
        .filter(worn)
        .map((n) => ({ id: day(n), hrv: nights[n % 7] }));
      let asked = "";
      const serve = (list) =>
        (globalThis.fetch = async (url, init) =>
          String(url).includes("/wellness?") ? ((asked = String(url)), Response.json(list)) : fetchWas(url, init));
      await s.push({ hrv: [{ userId: "g-owner", calendarDate: T, lastNightAvg: 64 }] });
      serve(own);
      const { hrv, form } = await garminSnapshot(s.all, rider, T);
      assert(
        asked.includes("oldest=" + day(86)) && hrv.lo === 50 && hrv.hi === 88 && hrv.week === 57,
        `the HRV range is as wide as the rider's nights vary: ${hrv.lo}-${hrv.hi}, week ${hrv.week}`,
      );
      assert(
        hrvVerdict(hrv).tone === "good" && hrvVerdict({ ...hrv, last: 28 }).tone === "bad",
        "an ordinary night is normal, a very low one isn't",
      );
      assert(hrv.nights[0][0] >= day(27) && !form, "the older nights are only for the range, not drawn");
      // Each night carries the range it had then: the worn nights changed, so it moves; the last one's is today's.
      const kept = hrv.nights.map((x) => x.slice(3).join("-"));
      assert(
        kept.at(-1) === "50-88" && new Set(kept).size > 2 && kept.every((x) => x !== "-"),
        "the range moves from day to day: " + [...new Set(kept)].join(" "),
      );
      serve(own.slice(-20));
      const few = (await garminSnapshot(s.all, rider, T)).hrv;
      assert(
        few.last === 64 && few.lo === null && few.hi === null && hrvVerdict(few) === null,
        "with under three weeks of nights there's no range yet",
      );
      await s.push({ hrv: [{ userId: "g-owner", calendarDate: T, lastNightAvg: 61 }] });
    }
    assert(
      snap.bb.now === 70 && snap.bb.high === null,
      "Body Battery from before the wake-up isn't taken for the morning's",
    );
    await s.push({
      stressDetails: [
        {
          userId: "g-owner",
          calendarDate: T,
          startTimeInSeconds: now - 2000,
          timeOffsetBodyBatteryValues: { 0: 88, 1200: 86 },
        },
      ],
    });
    const stressOnly = {
      userId: "g-owner",
      calendarDate: T,
      startTimeInSeconds: SLEEP.startTimeInSeconds,
      timeOffsetStressLevelValues: Object.fromEntries([
        ...Array.from({ length: 28 }, (_, i) => [i * 900, 41]),
        [25200, -1],
        [26100, 110],
      ]),
    };
    await s.push({ stressDetails: [stressOnly, stressOnly] });
    const { bb, ...rest } = await garminSnapshot(s.all, rider, T);
    assert(
      rest.recoveryNights.at(-1)?.stress === 41,
      "stress-only pushes merge overnight readings and exclude invalid levels",
    );
    snap.bb = bb;
    assert(
      bb.now === 86 &&
        bb.high === 88 &&
        bb.low === 70 &&
        bb.points.length >= 3 &&
        bb.sleep[1] - bb.sleep[0] === 460 &&
        !rest.load &&
        !rest.recovery,
      "with the morning's it counts, and nothing is made up for the load",
    );
    const r = readiness([], null, null, { snapshot: snap, date: T });
    assert(r.score > 50 && r.score <= 100, `readiness comes from them (${r.score})`);
    const res = readinessPage({ base: "", athlete: { timezone: "UTC" }, owner: rider }, null, snap, T),
      html = typeof res === "string" ? res : await res.text();
    assert(
      html.includes("Road biking") && html.includes("Morning ride"),
      "the chart and list keep the Garmin sport and title",
    );
    const { blocks } = readinessData(
      { env: s.all, owner: rider, athlete: { timezone: "UTC" } },
      null,
      snap,
      null,
      T,
      false,
    );
    const chart = blocks.find((b) => b.kind === "chart").chart;
    assert(
      chart.points.some((p) => p.rows.some((r) => r.name === "Road biking" && r.value === "1h 00m")),
      "without a drain the tooltip shows duration",
    );
    assert(
      blocks
        .find((b) => b.kind === "lines")
        .of.some((x) => x.name === "Road biking" && x.text.includes("Morning ride")),
      "the app lists the same ride",
    );
    const legacyBB = { start: 0, points: [], acts: [[448, 513]] };
    assert(bbFrame(legacyBB).hover[0].r[0].join() === "Activity,1h 05m,z3", "older snapshots still show duration");
    const during = bbFrame({ ...legacyBB, points: [[480, 55]], acts: [[450, 510, "RUNNING"]] });
    assert(
      during.hover.find((p) => p.until > 480 / 1440).r[1]?.[0] === "Running",
      "a battery reading at the activity midpoint also names the sport",
    );
    const ride = {
      ...legacyBB,
      acts: [[425, 443, "ROAD_BIKING"]],
      points: [
        [420, 84],
        [435, 83],
        [450, 83],
      ],
    };
    const rideFrame = bbFrame(ride);
    assert(
      rideFrame.events[0].change === "−1" && rideFrame.events[0].label.text === "−1",
      "the list and band use readings around the workout",
    );
    assert(
      rideFrame.hover
        .filter((p) => p.until > 425 / 1440 && p.until <= 443 / 1440)
        .every((p) => p.r.some((r) => r[1] === "−1")),
      "the change spans the workout",
    );
    const delta = (overrides) => bbFrame({ ...ride, ...overrides }).events[0].change;
    assert(delta({ ev: [["activity", 425, 443, 0]] }) === "0", "a recorded zero takes precedence");
    assert(
      delta({
        points: [
          [420, 80],
          [450, 82],
        ],
      }) === "+2" &&
        delta({
          points: [
            [420, 80],
            [450, 80],
          ],
        }) === "0",
      "changes can rise or stay flat",
    );
    assert(
      delta({
        points: [
          [420, 85],
          [426, 84],
          [442, 80],
          [450, 77],
        ],
      }) === "−8",
      "closer readings inside the ride never replace the outside readings",
    );
    assert(
      delta({
        points: [
          [410, 88],
          [458, 79],
        ],
      }) === "−9" &&
        delta({
          points: [
            [425, 85],
            [443, 81],
          ],
        }) === "−4",
      "include exact endpoints and the 15-minute limit",
    );
    assert(
      !delta({
        points: [
          [409, 85],
          [443, 81],
        ],
      }) &&
        !delta({
          points: [
            [425, 85],
            [459, 81],
          ],
        }) &&
        !delta({ acts: [[425, 455]] }),
      "skip missing readings and gaps over 15 minutes on either side",
    );
    const delayed = {
      acts: [[540, 600, "ROAD_BIKING"]],
      points: [
        [540, 85],
        [595, 70],
        [720, 65],
      ],
    };
    assert(
      !delta(delayed) &&
        bbFrame({ ...ride, ...delayed }).hover.some((p) =>
          p.r.some(([name, v]) => name === "Road biking" && v === "1h 00m"),
        ),
      "watch back on at noon after a 10am finish shows duration only",
    );
    assert(
      delta({ ...delayed, ev: [["activity", 540, 600, -14]] }) === "−14",
      "Garmin's change survives a two-hour gap",
    );
    const bands = bbFrame({
      start: 0,
      points: [
        [440, 60],
        [455, 61],
        [470, 64],
        [485, 67],
        [500, 70],
      ],
      ev: [
        ["sleep", 448, 489, 10],
        ["activity", 490, 494, -2],
      ],
    });
    const readAt = (minute) => bands.hover.find((p) => p.until > minute / 1440).r;
    assert(
      [448, 455, 470, 485, 488.9].every((m) => readAt(m).some(([name, value]) => name === "Sleep" && value === "+10")),
      "the gain covers the full sleep band",
    );
    assert(
      [447, 489, 494].every((m) => readAt(m).length === 1 && readAt(m)[0][0] === "Body Battery"),
      "changes stop at each boundary",
    );
    assert(
      [490, 493.9].every((m) => readAt(m)[0][1] === "−2"),
      "a drain between readings covers the whole activity",
    );
    const merged = bbFrame({ ...legacyBB, acts: [[448, 513, "TRAIL_RUNNING"]], ev: [["activity", 450, 510, -8]] });
    assert(
      merged.events.length === 1 && merged.events[0].name === "Trail running" && merged.events[0].change === "−8",
      "one named event keeps Garmin's change",
    );
    assert(html.includes("Body Battery") && !/NaN|undefined|Infinity/.test(html), "the Readiness page shows them");
    assert(
      (html.match(/height="0"/g) || []).length === 0 && (html.match(/class="f-light"/g) || []).length === 7,
      "nights without stages are drawn as long as they were",
    );
    assert(
      /<h1>[^<]*<\/h1><p class="srcby">Based in part on data from Garmin/.test(html),
      "with Garmin's name under the title",
    );
    const days = await garminDays(s.all, rider, day(3), T),
      acts = await garminActivities(s.all, rider, day(3), T);
    assert(
      days[T].sleepScore === 82 && days[T].hrv === 61 && days[T].bodyBattery === 88,
      "missing days are filled from it",
    );
    const a = acts.find((x) => x.id === "garmin-123456");
    assert(a.type === "Ride" && a.moving_time === 3600 && a.start_date_local.startsWith(LOCAL), "and missing rides");
    assert(
      (await garminSnapshot(s.all, { athleteId: "i1", cred: "k" }, T)) === null,
      "without a connection there's none",
    );
    globalThis.fetch = async (url, init) =>
      String(url).includes("/wellness?") ? new Response("no", { status: 500 }) : fetchWas(url, init);
    assert((await sentSnapshot(s.all, rider, T)).sleep.score === 82, "it works while Intervals.icu doesn't answer");
    globalThis.fetch = fetchWas;
    await s.all.USERS.put("watts:garmin:" + T, JSON.stringify(snap));
  }

  // ---- a resting heart rate from a sync in the middle of the night ----
  {
    const T = day(),
      rider = { athleteId: "i1", cred: "k", garminLink: {} },
      fetchWas = globalThis.fetch,
      midnight = Date.parse(T + "T00:00:00Z") / 1000,
      key = "watts:gday:" + T,
      was = await s.read(key);
    const wellness = Array.from({ length: 10 }, (_, i) => ({
      id: day(9 - i),
      restingHR: i === 9 ? 59 : 50,
      ctl: 40,
      atl: 40,
    }));
    globalThis.fetch = async (url, init) =>
      String(url).includes("/wellness?") ? Response.json(wellness) : fetchWas(url, init);
    const sleep = { start: midnight - 3600, secs: 27000, awake: 600, score: 82 };
    const at = async (hour, slept = sleep) => {
      await s.all.USERS.put(
        key,
        JSON.stringify({
          daily: { restingHR: 59, start: midnight, off: 0, secs: hour * 3600, worn: [[0, hour * 3600]] },
          sleep: slept,
        }),
      );
      return { rhr: (await sentSnapshot(s.all, rider, T)).rhr, day: (await garminDays(s.all, rider, T, T))[T] };
    };
    const night = await at(3),
      up = await at(7),
      noSleep = await at(3, undefined);
    assert(
      night.rhr.d === day(1) && night.rhr.now === 50 && night.day.restingHR === undefined && night.day.earlyHR,
      "synced at 03:00: today's resting HR waits, Intervals.icu's too",
    );
    assert(noSleep.rhr.d === day(1), "also before the sleep is in");
    assert(
      up.rhr.d === T && up.rhr.now === 59 && up.day.restingHR === 59 && !up.day.earlyHR,
      "synced after the wake-up: it counts",
    );
    await s.all.USERS.put(key, JSON.stringify(was));
    globalThis.fetch = fetchWas;
  }

  // ---- a watch that stopped in the night, and form ----
  {
    const T = day(),
      rider = { athleteId: "i1", cred: "k", garminLink: {} },
      fetchWas = globalThis.fetch,
      clock = Date.now,
      midnight = Date.parse(T + "T00:00:00Z") / 1000;
    globalThis.fetch = async (url, init) =>
      String(url).includes("/wellness?") ? Response.json([{ id: T, ctl: 40, atl: 52 }]) : fetchWas(url, init);
    const beats = (from, to) =>
      Object.fromEntries(Array.from({ length: Math.floor((to - from) / 60) + 1 }, (_, i) => [from + i * 60, 55]));
    const night = async (samples, secs) => {
      await s.push({
        dailies: [
          {
            ...DAILY,
            startTimeInSeconds: midnight,
            startTimeOffsetInSeconds: 0,
            durationInSeconds: secs,
            timeOffsetHeartRateSamples: samples,
          },
        ],
      });
      Date.now = () => (midnight + 13 * 3600) * 1000;
      const was = await s.read("watts:gday:" + T);
      await s.all.USERS.put("watts:gday:" + T, JSON.stringify({ ...was, sleep: undefined }));
      const snap = await garminSnapshot(s.all, rider, T);
      await s.all.USERS.put("watts:gday:" + T, JSON.stringify(was));
      Date.now = clock;
      return snap;
    };
    let snap = await night({ ...beats(0, 3780), ...beats(18000, 45000) }, 80001);
    assert(
      snap.night?.kind === "gap" && snap.night.from === "01:03" && snap.night.to === "05:00",
      "a hole in the night is noticed: " + JSON.stringify(snap.night),
    );
    assert(
      !/55/.test(JSON.stringify((await s.read("watts:gday:" + T)).daily.worn)),
      "from the times alone, without keeping the heart rate",
    );
    snap = await night(beats(0, 46000), 80002);
    assert(!snap.night, "worn all night: nothing to say");
    assert(snap.form.now === -12, "form comes from Intervals.icu");
    globalThis.fetch = fetchWas;
  }

  // ---- renewing the token ----
  assert((await garminAccess(s.all, "i1")) === "ACCESS" + made, "a token that still works is used");
  const acc = await s.account("i1");
  await s.all.USERS.put("watts:rider:i1", JSON.stringify({ ...acc, garminLink: { ...acc.garminLink, exp: 1 } }));
  const old = made;
  assert(
    (await garminAccess(s.all, "i1")) === "ACCESS" + (old + 1) &&
      calls.at(-1).body.get("refresh_token") === "REFRESH" + old,
    "one that ran out is renewed",
  );
  await s.all.USERS.put(
    "watts:rider:i1",
    JSON.stringify({ ...(await s.account("i1")), garminLink: { ...(await s.account("i1")).garminLink, exp: 1 } }),
  );
  await garminAccess(s.all, "i1");
  assert(calls.at(-1).body.get("refresh_token") === "REFRESH" + (old + 1), "with the newest refresh token each time");

  // ---- disconnecting ----
  await s.all.USERS.put("watts:ride:" + day(), '{"w":[1]}');
  await s.all.USERS.put("watts:plan", JSON.stringify(sentPlan()));
  busy = 1;
  assert(
    (await s.go("/garmin/disconnect", { method: "POST", headers: { cookie: s.owner, origin: "https://evil.example" } }))
      .status === 403 && s.kept(),
    "another site can't disconnect it",
  );
  const off = await s.go("/garmin/disconnect", { method: "POST", headers: { cookie: s.owner, origin: HOST } });
  assert(
    off.status === 303 &&
      calls.some((c) => c.method === "DELETE" && c.url.endsWith("/user/registration") && /^Bearer ACCESS/.test(c.auth)),
    "disconnecting tells Garmin",
  );
  assert(calls.filter((c) => c.method === "DELETE").length === 2, "again when it didn't answer the first time");
  assert(
    !s.kept() && !(await s.account("i1")).garminLink && !(await s.all.USERS.get("watts:garmin-user:g-owner")),
    "and deletes the connection and everything Garmin sent",
  );
  assert(!(await s.all.USERS.get("watts:garmin:" + day())), "the Readiness page's copy too");
  assert(
    /"done"/.test(await s.all.USERS.get("watts:plan")) && !/garmin-|"sent"/.test(await s.all.USERS.get("watts:plan")),
    "and what the plan worked out from it",
  );
  assert(
    (await s.account("i1")).accessToken && (await s.all.USERS.get("watts:ride:" + day())),
    "the account and other data stay",
  );
  assert((await s.push({ dailies: [DAILY] })).status === 200 && !s.kept(), "what comes afterwards is dropped");

  // ---- ended on Garmin's side, or Garmin not answering ----
  await s.connect(s.owner);
  await s.push({ activities: [RIDE] });
  assert(s.kept() === 1, "connected again");
  assert(
    (await s.push({ deregistrations: [{ userId: "g-owner" }], activities: [{ ...RIDE, activityId: 5 }] })).status ===
      200 &&
      !s.kept() &&
      !(await s.account("i1")).garminLink,
    "disconnected at Garmin: everything is deleted here",
  );
  await s.connect(s.owner);
  await s.push({ activities: [RIDE] });
  garminUser = "g-other";
  await s.connect(s.owner);
  assert(
    !s.kept() &&
      (await s.all.USERS.get("watts:garmin-user:g-owner")) === null &&
      (await s.account("i1")).garminLink.user === "g-other",
    "connecting another Garmin account deletes what the first one sent",
  );
  await s.push({ activities: [{ ...RIDE, userId: "g-other" }] });
  down = true;
  await s.go("/garmin/disconnect", { method: "POST", headers: { cookie: s.owner, origin: HOST } });
  down = false;
  assert(!s.kept() && !(await s.account("i1")).garminLink, "deleted here even when Garmin doesn't answer");

  // ---- riders: connecting, the card on Today, the email ----
  if (withDb) {
    const s = await setup(true),
      page = async (path, cookie = s.rider) => (await s.go(path, { headers: { cookie } })).text(),
      form = (path, x, cookie = s.rider) =>
        s.go(path, { method: "POST", body: new URLSearchParams(x), headers: { cookie, origin: HOST } });
    const plan = JSON.stringify(
      generatePlan(
        { goal: { type: "ftp" }, level: "intermediate", days: { 2: 60, 4: 60, 6: 120 }, strength: [] },
        day(),
        day(),
      ),
    );
    for (const k of ["watts:plan", "watts:u:i2:plan"]) await s.all.USERS.put(k, plan);
    const card = "Garmin Connect is here";
    assert(
      (await page("/")).includes(card) &&
        (await page("/")).includes("Got a Garmin?") &&
        (await page("/", s.owner)).includes(card),
      "Today tells riders and the owner that Garmin can be connected",
    );
    const go = await form("/news", { garmin: "open" });
    assert(
      go.headers.get("location") === "/settings#garmin" && !(await page("/")).includes(card),
      "its button opens Settings, and the card is gone",
    );
    await form("/news", { garmin: "no" }, s.owner);
    assert(!(await page("/", s.owner)).includes(card), "so it is after No thanks");
    await s.all.USERS.delete("watts:u:i2:garmin-seen");
    await s.all.USERS.put(
      "watts:rider:i2",
      JSON.stringify({ ...(await s.account("i2")), garminKey: "old-key", garminSavedAt: "2026-12-01T00:00:00Z" }),
    );
    assert(
      (await page("/")).includes("replaces your Garmin key") &&
        !(await s.account("i2")).garminKey &&
        (await s.account("i2")).hadGarminKey,
      "someone who had a key hears that this replaces it, and the key is deleted",
    );

    // From the setup guide, and back to it.
    const setupPage = await page("/setup");
    assert(
      setupPage.includes('href="/garmin/connect?back=setup"') && setupPage.includes("Connect Garmin"),
      "the setup guide has it as a step",
    );
    garminUser = "g-rider";
    const start = await s.go("/garmin/connect?back=setup", { headers: { cookie: s.rider } }),
      to = new URL(start.headers.get("location")),
      mine = start.headers.get("set-cookie").split(";")[0];
    const callback = (cookie) =>
      s.go(`/garmin/callback?code=CODE&state=${to.searchParams.get("state")}`, {
        headers: { cookie: cookie + "; " + mine },
      });
    assert(
      (await callback(s.owner)).headers.get("location").includes("glinkerr") && !(await s.account("i1")).garminLink,
      "someone else can't finish a rider's sign-in",
    );
    assert(
      (await callback(s.rider)).headers.get("location") === "/setup?glink=on#garmin" &&
        (await s.account("i2")).garminLink.user === "g-rider" &&
        !(await s.account("i1")).garminLink,
      "a rider connects their own Garmin and comes back to the guide",
    );
    await s.push({
      sleeps: [{ ...SLEEP, userId: "g-rider" }],
      hrv: [{ userId: "g-rider", calendarDate: day(), lastNightAvg: 61 }],
    });
    assert(
      (await s.read("watts:u:i2:gday:" + day())).sleep.score === 82 && !(await s.read("watts:gday:" + day())),
      "what Garmin sends for them is theirs alone",
    );
    assert(
      !(await page("/")).includes(card) && (await page("/settings")).includes('action="/garmin/disconnect"'),
      "connected: no card, and Settings can end it",
    );

    // From the phone app, whose browser isn't signed in here.
    {
      const app = (cookie) => async (send) =>
        (
          await s.go("/api/v1/settings", {
            method: send ? "POST" : "GET",
            headers: { authorization: "Bearer " + cookie.split("=")[1], "content-type": "application/json" },
            ...(send ? { body: JSON.stringify(send) } : {}),
          })
        ).json();
      const rider = app(s.rider),
        owner = app(s.owner),
        row = (x) => x.groups[2].rows.find((y) => y.id === "garmin"),
        press = (x, button) => row(x).inside.find((y) => y.button === button).send;
      let r = await rider();
      assert(
        row(r).value === "Connected" && row(r).inside[0].text.startsWith("Latest data"),
        "the app sees the connection",
      );
      r = await rider(press(r, "Pause"));
      assert(
        row(r).value === "Paused" && r.said.id === "garmin" && (await s.account("i2")).garminLink.paused,
        "pauses it",
      );
      r = await rider(press(r, "Resume"));
      r = await rider(press(r, "Disconnect"));
      assert(
        row(r).value === "Not connected" &&
          row(r).inside[0].connect &&
          !(await s.account("i2")).garminLink &&
          !(await s.read("watts:u:i2:gday:" + day())),
        "and ends it, with everything Garmin sent",
      );

      const secret = "a".repeat(64),
        challenge = Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret))).toString(
          "hex",
        );
      const start = await s.go("/garmin/app?app=" + challenge),
        to = new URL(start.headers.get("location")),
        mine = start.headers.get("set-cookie").split(";")[0],
        state = to.searchParams.get("state");
      assert(
        to.host === "connect.garmin.com" && to.searchParams.get("redirect_uri") === HOST + "/garmin/callback",
        "the app's browser goes to Garmin without being signed in",
      );
      const home = async (q, cookie = mine) =>
        (await s.go("/garmin/callback?" + q, { headers: { cookie } })).headers.get("location") || "";
      assert(
        (await home("state=" + state)).endsWith("?err=denied") &&
          (await home("code=CODE&state=wrong")).endsWith("?err=failed") &&
          !(await home(`code=CODE&state=${state}`, "")).startsWith("wattsnext:"),
        "refused at Garmin, a wrong state, another browser",
      );
      calls = [];
      const back = new URL(await home(`code=CODE&state=${state}`, mine + "; " + s.owner)),
        code = back.searchParams.get("code");
      assert(
        back.protocol === "wattsnext:" &&
          back.host === "garmin" &&
          !code.includes("CODE") &&
          !calls.some((c) => /garmin/.test(c.url)) &&
          !(await s.account("i1")).garminLink,
        "back to the app with a sealed code; nothing is connected yet, not to whoever is signed in there either",
      );
      assert(
        (await rider({ do: "garmin", way: "finish", code, secret: "b".repeat(64) })).said.bad &&
          (await rider({ do: "garmin", way: "finish", code: "x", secret })).said.bad &&
          !(await s.account("i2")).garminLink,
        "another app, or a made-up code, can't finish it",
      );
      r = await rider({ do: "garmin", way: "finish", code, secret });
      assert(
        row(r).value === "Connected" &&
          !r.said.bad &&
          (await s.account("i2")).garminLink.user === "g-rider" &&
          !(await s.account("i1")).garminLink,
        "the app that started it connects its own rider",
      );
      assert((await owner({ do: "others" })).said.id === "account", "signing out on other devices");
      await s.push({ sleeps: [{ ...SLEEP, userId: "g-rider" }] });
    }

    // They had a key here: the two weeks it used to read are brought over, once.
    {
      const ENV = s.all,
        T = day(),
        U = "watts:u:i2:",
        old = Array.from({ length: 14 }, (_, i) => day(i)),
        mine = () => riderEnv(joined(s.env), "i2"); // a new request each time: its queries are counted
      const wipe = async (acc) => {
        await ENV.USERS.delete(U + "garmin:" + T);
        await dropGarminData(ENV, "i2");
        await ENV.USERS.put(
          "watts:rider:i2",
          JSON.stringify({ ...(await s.account("i2")), garminPast: undefined, ...acc }),
        );
      };
      const run = async () => garminSnapshot(mine(), { ...(await s.account("i2")), cred: "k" }, T);
      // Not a member of the connector: from the Readiness page's copies.
      await wipe();
      await s.push({ sleeps: [{ ...SLEEP, userId: "g-rider" }] });
      const night = (ago, score) => ({ d: day(ago), score, deep: 60, light: 240, rem: 90, awake: 10, secs: 23400 });
      const copies = {
        [day(1)]: {
          sleep: { nights: [night(2, 75), night(1, 77)] },
          stress: {
            days: [
              [day(2), 31],
              [day(1), 33],
            ],
          },
        },
        [day(2)]: { sleep: { nights: [night(3, 73), night(2, 1)] }, stress: { days: [[day(2), 5]] } },
      };
      for (const [d, x] of Object.entries(copies)) await ENV.USERS.put(U + "garmin:" + d, JSON.stringify(x));
      let snap = await run();
      assert(
        snap.sleep.score === 82 &&
          snap.sleep.nights.map((n) => n.score).join() === "73,75,77,82" &&
          snap.sleep.nights[1].deep === 60 &&
          snap.stress.days.map((x) => x[1]).join() === "31,33",
        "a rider who had a key gets the nights and stress from the saved copies, the newest one of each day, and what Garmin sent stays",
      );
      const once = (await s.account("i2")).garminPast;
      await dropGarminData(ENV, "i2");
      assert(
        once && (await run()) === null && !(await s.read(U + "gday:" + day(1))),
        "only once: deleted data doesn't come back",
      );
      await saveRiderRecord(ENV, "i2", "Tomas", "TOKEN2");
      assert((await s.account("i2")).garminPast === once, "also after signing in again");

      // A member: read with the key the connector has.
      await ENV.USERS.put("athlete:i2", "m2");
      await ENV.USERS.put(
        "user:m2",
        JSON.stringify({
          name: "Tomas",
          athleteId: "i2",
          accessToken: "t",
          garminKey: "member-key",
          garminSavedAt: "x",
          garminOwn: true,
        }),
      );
      const was = globalThis.fetch;
      let answer = 200,
        asked = 0;
      globalThis.fetch = async (url, init) => {
        url = String(url);
        if (!url.startsWith("https://personal.connectapi.garmin.com")) return was(url, init);
        asked++;
        if (url.endsWith("/token")) return answer === 401 ? new Response("no", { status: 401 }) : new Response("TOKEN");
        if (answer !== 200) return new Response("no", { status: answer });
        if (url.includes("/sleep/"))
          return Response.json([
            { calendarDate: day(1), nextSleepNeed: {} },
            ...old.map((d) => ({
              calendarDate: d,
              sleepTimeSeconds: 25000,
              sleepStartTimestampGMT: 1797026865000,
              deepSleepSeconds: 6000,
              lightSleepSeconds: 12000,
              remSleepSeconds: 7000,
              awakeSleepSeconds: 0,
              sleepScores: { overall: { value: 90 } },
            })),
          ]);
        if (url.includes("/hrv/"))
          return Response.json({ hrvSummaries: old.map((calendarDate) => ({ calendarDate, lastNightAvg: 70 })) });
        if (url.includes("/stress/"))
          return Response.json(old.map((calendarDate) => ({ calendarDate, values: { overallStressLevel: 30 } })));
        return new Response("none", { status: 404 });
      };
      await wipe();
      await s.push({ sleeps: [{ ...SLEEP, userId: "g-rider" }] });
      answer = 400;
      snap = await run();
      assert(
        !(await s.account("i2")).garminPast && snap.stress.days.length === 2,
        "Garmin didn't answer: the copies for now, and it's asked again next time",
      );
      answer = 200;
      await wipe();
      await s.push({ sleeps: [{ ...SLEEP, userId: "g-rider" }] });
      snap = await run();
      const n = asked;
      assert(
        snap.sleep.nights.length === 7 &&
          snap.sleep.nights.every((x) => x.deep) &&
          snap.sleep.score === 82 &&
          snap.sleep.nights[0].score === 90 &&
          snap.stress.days.length === 14 &&
          snap.hrv.last === 70,
        "a connector member gets two weeks of sleep stages, stress and HRV read with their key",
      );
      await run();
      assert(asked === n && (await s.account("i2")).garminPast, "and the key isn't used again");
      await wipe({ garminLink: { ...(await s.account("i2")).garminLink, paused: "x" } });
      await run();
      assert(asked === n && !(await s.read(U + "gday:" + day(1))), "nor while paused");
      await wipe({ garminLink: { ...(await s.account("i2")).garminLink, paused: undefined }, hadGarminKey: undefined });
      await run();
      assert(asked === n && !(await s.read(U + "gday:" + day(1))), "nor for someone who never had a key in Watts Next");
      // On a page, with everything else it asks the database (the count is checked at the end).
      answer = 200;
      await wipe({ hadGarminKey: true });
      await s.push({ sleeps: [{ ...SLEEP, userId: "g-rider" }] });
      const p2 = JSON.parse(plan);
      p2.readiness = {
        date: T,
        score: 60,
        band: "ease",
        reasons: [],
        at: T + "T00:00:00Z",
        checkedAt: T + "T00:00:00Z",
      };
      await ENV.USERS.put(U + "plan", JSON.stringify(p2));
      const told = await (await form("/rides/check?ready=1&snap=1", {})).json(); // what the open page asks for
      const html = await page("/readiness");
      assert(
        (html.match(/class="f-deep"/g) || []).length === 7 && html.includes("Average stress per day") && told.changed,
        "the open Readiness page brings them over by itself",
      );
      answer = 401;
      await wipe({ hadGarminKey: true });
      snap = await run();
      assert(
        snap.stress.days.length === 2 && (await s.account("i2")).garminPast,
        "a key Garmin no longer takes: the copies are all there is",
      );
      globalThis.fetch = was;
      await s.push({ sleeps: [{ ...SLEEP, userId: "g-rider" }] });
    }
    await form("/garmin/disconnect", {});
    assert(
      !(await s.account("i2")).garminLink && !(await s.read("watts:u:i2:gday:" + day())),
      "a rider can disconnect, and it's deleted",
    );

    // One email to each rider who hasn't connected.
    s.env.RESEND_API_KEY = "re_x";
    for (const [id, name, ok] of [
      ["i3", "Ona", 1],
      ["i4", "Jonas", 1],
      ["i5", "Rasa", 1],
      ["i6", "Waiting", 0],
    ]) {
      await saveRiderRecord(s.all, id, name, "TOKEN" + id.slice(1));
      await addRider(s.db, id, name, day());
      if (ok) await approve(s.db, id, 10);
    }
    await s.all.USERS.put(
      "watts:rider:i4",
      JSON.stringify({ ...(await s.account("i4")), garminLink: { user: "g-four" } }),
    );
    people = {
      TOKEN2: { id: "i2", email: "tomas@example.com", icu_email_verified: true },
      TOKEN3: { id: "i3", email: "ona@example.com", icu_email_verified: false },
      TOKEN4: { id: "i4", email: "jonas@example.com", icu_email_verified: true },
      TOKEN5: { id: "i5", email: "rasa@example.com", icu_email_verified: true },
      TOKEN6: { id: "i6", email: "w@example.com", icu_email_verified: true },
    };
    assert(
      (await page("/settings", s.owner)).includes("Email 3 riders") &&
        !(await page("/settings")).includes("garminmail"),
      "the owner sees how many riders would get the email; riders see nothing of it",
    );
    assert(
      (await form("/settings/riders", { action: "garminmail" })).status !== 303 || !mail.length,
      "a rider can't send it",
    );
    assert(!mail.length, "and nothing has gone out by itself");
    mailStatus = 422;
    let r = await form("/settings/riders", { action: "garminmail" }, s.owner),
      q = new URL(HOST + r.headers.get("location")).searchParams;
    assert(
      q.get("failed") === "2" && q.get("sent") === "0" && !(await s.account("i5")).garminMail,
      "what couldn't be sent can be sent again",
    );
    ((mail = []), (mailStatus = 200));
    ((r = await form("/settings/riders", { action: "garminmail" }, s.owner)),
      (q = new URL(HOST + r.headers.get("location")).searchParams));
    assert(
      mail
        .map((m) => m.to.join())
        .sort()
        .join() === "rasa@example.com,tomas@example.com" &&
        q.get("sent") === "2" &&
        q.get("failed") === "0",
      "it goes to approved riders with a confirmed address who haven't connected, each on their own",
    );
    const [had, not] = [mail.find((m) => m.to[0].startsWith("tomas")), mail.find((m) => m.to[0].startsWith("rasa"))];
    assert(
      had.text.includes("Tomas, you can now connect") &&
        had.text.includes("replaces your Garmin key") &&
        !not.text.includes("Garmin key") &&
        had.text.includes(HOST + "/settings#garmin") &&
        had.key === "garmin-i2",
      "with their name, the link, and a word about the key only for who had one",
    );
    assert(
      (await s.account("i3")).garminMail.none &&
        ![
          ...s.kv.m.values(),
          ...s.db.sql
            .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
            .all()
            .map((t) => JSON.stringify(s.db.sql.prepare(`SELECT * FROM "${t.name}"`).all())),
        ].some((v) => /@example\.com/.test(v)),
      "no address is kept",
    );
    mail = [];
    r = await form("/settings/riders", { action: "garminmail" }, s.owner);
    assert(!mail.length && !(await page("/settings", s.owner)).includes("Email 3 riders"), "nobody gets it twice");
    await saveRiderRecord(s.all, "i5", "Rasa", "TOKEN5b");
    assert((await s.account("i5")).garminMail, "also after signing in again");
    garminUser = "g-owner";
  }

  // ---- a rider leaves ----
  if (withDb) {
    garminUser = "g-owner";
    await s.connect(s.owner);
    const tokens = (await s.account("i1")).garminLink;
    await s.all.USERS.put(
      "watts:rider:i2",
      JSON.stringify({ ...(await s.account("i2")), garminLink: { ...tokens, user: "g-two" } }),
    );
    await s.all.USERS.put("watts:garmin-user:g-two", "i2");
    await s.push({ activities: [RIDE, { ...RIDE, userId: "g-two", activityId: 9 }] });
    assert(
      (await s.read("watts:u:i2:gday:" + LOCAL)).acts[9] && !(await s.read("watts:gday:" + LOCAL)).acts[9],
      "each rider's data is under their own id",
    );
    garminUser = "g-two";
    assert(
      (await s.connect(s.owner)).back.headers.get("location").includes("glinkerr") &&
        (await s.account("i1")).garminLink.user === "g-owner",
      "a Garmin account can't be connected to two riders",
    );
    calls = [];
    await deleteRiderData(s.all, "i2");
    await removeRider(s.all, "i2");
    assert(
      calls.some((c) => c.method === "DELETE") &&
        !(await s.read("watts:u:i2:gday:" + LOCAL)) &&
        !(await s.all.USERS.get("watts:garmin-user:g-two")) &&
        !(await s.account("i2")),
      "a rider who deletes their data is disconnected, and Garmin is told",
    );
    assert((await s.read("watts:gday:" + LOCAL)).acts[123456], "the owner's data stays");
  }
}
assert(most.n <= 45, `within the free plan's 50 queries per request (${most.n}: ${most.what})`);
console.log(`${n} Garmin connection checks passed`);
