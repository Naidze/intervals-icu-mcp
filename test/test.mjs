import { createHash } from "node:crypto";
// Local tests: mock KV + Intervals.icu API, drive the worker end to end.
import app from "../src/index.js";
import { browser } from "./test-browser.mjs";
import { withFakeD1 } from "./test-d1.mjs";
import { findMember, tokenRenewed, userForSub } from "../src/connector/users.js";
import { sealRecord } from "../src/credentials.js";
import { sealSecret, sha256 } from "../src/util.js";

const B = browser(),
  worker = { ...app, fetch: B.over(app.fetch) };

// --- mock KV ---
const store = new Map();
const D1 = withFakeD1(store, worker); // WATTS_D1=1 runs all of this with the database
const USERS = {
  async get(k, type) {
    const v = D1.get(k);
    return v == null ? null : type === "json" ? JSON.parse(v) : v;
  },
  async put(k, v) {
    D1.put(k, v);
  },
  async delete(k) {
    D1.del(k);
  },
  async list({ prefix }) {
    return { keys: [...D1.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true };
  },
};

const env = {
  ...D1.env,
  USERS,
  INVITE_CODE: "ride2026",
  ADMIN_TOKEN: "admintok",
  PATH_TOKEN: "legacy-owner-token",
  INTERVALS_API_KEY: "ownerkey",
  CREDENTIALS_KEY: "",
};

// --- mock Intervals.icu: keys -> athletes ---
const athletes = {
  ownerkey: { id: "i1", name: "Naidze" },
  tomaskey1: { id: "i2", name: "Tomas" },
  rutakey12: { id: "i3", name: "Rūta" },
};
const calls = [];
// mock Intervals.icu OAuth: authorization code -> { token, athlete key }, Bearer token -> API key of that athlete
const IO = { codes: {}, tokens: {}, tokenCalls: [] };
const MOCK = {
  folders: [
    {
      id: 11,
      type: "FOLDER",
      name: "Hard days",
      children: [
        {
          id: 21,
          type: "Ride",
          name: "VO2 5x4",
          moving_time: 3600,
          icu_training_load: 80,
          description: "Main Set 5x\n- 4m 112%\n- 4m 50%",
        },
      ],
    },
    { id: 12, type: "FOLDER", name: "Runs", children: [] },
    {
      id: 13,
      type: "PLAN",
      name: "Base plan",
      children: [{ id: 22, type: "Ride", name: "Z2", moving_time: 5400, day: 0 }],
    },
  ],
  events: {
    555: {
      id: 555,
      category: "WORKOUT",
      type: "Ride",
      name: "4x8 SS",
      start_date_local: "2026-11-07T00:00:00",
      moving_time: 4200,
      external_id: "claude-2026-11-07-1",
      description: "- 10m 50%",
    },
    556: { id: 556, category: "NOTE", name: "Travel", start_date_local: "2026-11-08T00:00:00" },
    557: {
      id: 557,
      category: "WORKOUT",
      type: "Run",
      name: "Easy run",
      start_date_local: "2026-11-09T00:00:00",
      external_id: "coach-plan-9",
    },
  },
  sports: [
    {
      types: ["Ride", "VirtualRide"],
      ftp: 280,
      indoor_ftp: 270,
      lthr: 168,
      max_hr: 190,
      power_zones: [55, 75, 90, 105, 120, 150, 999],
      hr_zones: [137, 150, 160, 168, 175, 190],
    },
  ],
  activities: [
    {
      id: "i101",
      start_date_local: "2026-11-04T18:00:00",
      type: "VirtualRide",
      name: "Zwift Z2",
      moving_time: 3600,
      distance: 32000,
      icu_training_load: 48,
      icu_intensity: 68.2,
      icu_average_watts: 185,
      icu_weighted_avg_watts: 192,
      icu_ftp: 280,
      average_heartrate: 132,
      max_heartrate: 150,
      trainer: true,
    },
    {
      id: "i100",
      start_date_local: "2026-11-02T09:00:00",
      type: "Ride",
      name: "4x3 Z5",
      moving_time: 3300,
      distance: 30500,
      total_elevation_gain: 210,
      icu_training_load: 72,
      icu_intensity: 88.6,
      icu_average_watts: 215,
      icu_weighted_avg_watts: 248,
      icu_ftp: 280,
      average_heartrate: 148,
      max_heartrate: 178,
      icu_rpe: 7,
      description: "Legs ok",
      interval_summary: ["4x 3m 309w"],
      icu_joules: 710000,
      icu_zone_times: [
        { id: "Z1", secs: 900 },
        { id: "Z2", secs: 1200 },
        { id: "Z5", secs: 720 },
      ],
      icu_hr_zone_times: [600, 1500, 900, 300],
      device_name: "Garmin Edge 840",
      calories: 690,
      average_temp: 11.5,
      icu_sync_date: "2026-11-02T10:00:00Z",
      strava_id: "123",
      stream_types: ["watts", "heartrate"],
    },
    {
      id: "i099",
      start_date_local: "2026-10-27T07:00:00",
      type: "Run",
      name: "Easy run",
      moving_time: 2400,
      distance: 7000,
      icu_training_load: 30,
      average_heartrate: 140,
      max_heartrate: 155,
    },
    {
      id: "i098",
      start_date_local: "2026-10-26T07:00:00",
      type: "WeightTraining",
      name: "Gym",
      moving_time: 2700,
      icu_training_load: 25,
    },
  ],
  wellness: Array.from({ length: 42 }, (_, i) => ({
    id: new Date(Date.UTC(2026, 8, 25 + i)).toISOString().slice(0, 10),
    ctl: 50 + i * 0.3,
    atl: 55 + (i % 7),
    rampRate: 2.1,
    hrv: i === 41 ? 61 : undefined,
    restingHR: i === 41 ? 48 : undefined,
    sleepSecs: i === 41 ? 26100 : undefined,
    vo2max: i === 41 ? 54.3 : null,
    spO2: i === 41 ? 96 : null,
    respiration: i === 41 ? 14.2 : null,
    steps: i === 41 ? 9123 : null,
    updated: "2026-11-05T06:00:00Z",
    tempWeight: false,
    sportInfo: i === 41 ? [{ type: "Ride", eftp: 207.36, wPrime: 17250.1, pMax: 970.2 }] : [],
  })),
  intervals: {
    icu_intervals: [
      {
        type: "WORK",
        label: "Rep 1",
        moving_time: 180,
        average_watts: 310,
        weighted_average_watts: 312,
        max_watts: 380,
        zone: 5,
        average_heartrate: 165,
        max_heartrate: 172,
        average_cadence: 94,
      },
      {
        type: "RECOVERY",
        moving_time: 180,
        average_watts: 140,
        zone: 1,
        average_heartrate: 140,
        max_heartrate: 165,
        average_cadence: 85,
      },
    ],
  },
};
const NIGHT0 = Date.UTC(2026, 10, 4, 22, 30);
const G = { tokenCalls: 0, goodKey: "garmin-key-1234", otherKeys: ["friend-key-5678", "friend-watts-key-9"], seen: [] };
const b64u = (o) => btoa(JSON.stringify(o)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
const garminFetch = async (url, init) => {
  const path = url.slice("https://personal.connectapi.garmin.com".length);
  const auth = init.headers.Authorization;
  if (path === "/personalapitoken-service/personal-api/personal-api-key/token") {
    G.tokenCalls++;
    const k = String(auth).replace(/^ApiKey /, "");
    if (k !== G.goodKey && !G.otherKeys.includes(k)) return new Response("bad key", { status: 401 });
    // the signature part names the key, so tests can see whose key a call used
    return new Response(`${b64u({ alg: "none" })}.${b64u({ exp: Math.floor(Date.now() / 1000) + 86400 })}.sig-${k}`, {
      headers: { "content-type": "text/plain" },
    });
  }
  G.seen.push({ path, auth });
  if (!/^Bearer .+\..+\..+/.test(auth || "")) return new Response("no", { status: 401 });
  if (path === "/sleep-service/sleep/dailySleep?date=2026-11-05") {
    // shape seen from the real Personal API: flat night record, no timelines
    return Response.json({
      calendarDate: "2026-11-05",
      sleepTimeSeconds: 27600,
      deepSleepSeconds: 5340,
      remSleepSeconds: 6000,
      avgSleepStress: 21,
      napTimeSeconds: 0,
      sleepStartTimestampGMT: NIGHT0,
      sleepEndTimestampGMT: NIGHT0 + 8 * 3600e3,
      sleepScores: { overall: { value: 81, qualifierKey: "GOOD" } },
      retro: false,
    });
  }
  if (path === "/wellness-service/wellness/dailyHeartRate?date=2026-11-05") {
    return Response.json({
      calendarDate: "2026-11-05",
      minHeartRate: 53,
      maxHeartRate: 89,
      restingHeartRate: 55,
      heartRateValues: Array.from({ length: 300 }, (_, i) => [NIGHT0 - 60 * 60e3 + i * 120e3, 55 + (i % 9)]),
    });
  }
  if (path === "/wellness-service/wellness/bodyBattery/reports/daily?startDate=2026-11-05&endDate=2026-11-05") {
    return Response.json([
      {
        date: "2026-11-05",
        charged: 50,
        drained: 4,
        bodyBatteryValuesArray: [
          [NIGHT0 - 3600e3, 20],
          [NIGHT0 + 3600e3, 23],
          [NIGHT0 + 4 * 3600e3, 42],
          [NIGHT0 + 8 * 3600e3, 71],
          [NIGHT0 + 10 * 3600e3, 69],
        ],
        bodyBatteryActivityEvent: [
          { eventType: "SLEEP", bodyBatteryImpact: 51 },
          { eventType: "ACTIVITY", bodyBatteryImpact: -12 },
        ],
      },
    ]);
  }
  if (path.startsWith("/usersummary-service/stats/stress/daily/"))
    return Response.json([
      {
        calendarDate: "2026-11-05",
        values: { overallStressLevel: 31, restStressDuration: 33000, highStressDuration: null },
      },
    ]);
  if (path.startsWith("/wellness-service/wellness/bodyBattery/reports/daily"))
    return Response.json([
      {
        date: "2026-11-05",
        charged: 61,
        drained: 48,
        bodyBatteryValuesArray: Array.from({ length: 200 }, (_, i) => [i, 50]),
      },
    ]);
  if (path.startsWith("/usersummary-service/v2/dailysummaries"))
    return Response.json([
      {
        calendarDate: "2026-11-05",
        totalSteps: 3730,
        restingHeartRate: 53,
        averageStressLevel: 31,
        bodyBatteryHighestValue: 88,
        unknownThing: null,
      },
    ]);
  if (path.startsWith("/sleep-service/sleep/dailySleepSummariesByDate"))
    return Response.json([{ calendarDate: "2026-11-05", sleepScore: 90, deepSleepSeconds: 5400.123456 }]);
  if (path.startsWith("/hrv-service/hrv/daily/")) return new Response("{}", { status: 404 });
  if (path.startsWith("/activitylist-service/activities/search/activities"))
    return Response.json([
      { activityId: 987654321, activityName: "Endurance #2", aerobicTrainingEffect: 2.8, activityTrainingLoad: 61.2 },
    ]);
  if (path === "/activity-service/activity/987654321")
    return Response.json({ activityId: 987654321, summaryDTO: { trainingEffect: 2.8 } });
  if (path.startsWith("/fitnessage-service/fitnessage/v2/"))
    return Response.json({ fitnessAge: 33, chronologicalAge: 36 });
  return new Response("{}", { status: 404 });
};
globalThis.fetch = async (url, init = {}) => {
  if (String(url).startsWith("https://personal.connectapi.garmin.com")) return garminFetch(String(url), init);
  if (String(url) === "https://intervals.icu/api/oauth/token") {
    const f = Object.fromEntries(new URLSearchParams(String(init.body)));
    IO.tokenCalls.push(f);
    const grant = IO.codes[f.code];
    if (!grant || f.client_secret !== "isecret") return new Response('{"error":"invalid"}', { status: 400 });
    return Response.json({
      token_type: "Bearer",
      access_token: grant.token,
      scope: "ACTIVITY:READ,WELLNESS:READ,CALENDAR:WRITE,SETTINGS:WRITE",
      athlete: { id: grant.athlete.replace(/^i/, ""), name: "From token" },
    });
  }
  const authz = init.headers.Authorization;
  const bearer = authz.startsWith("Bearer ") ? authz.slice(7) : null;
  const key = bearer ? IO.tokens[bearer] : atob(authz.slice(6)).split(":")[1];
  calls.push({ url, key, bearer, init });
  const a = athletes[key];
  if (!a) return new Response('{"error":"unauthorized"}', { status: 401 });
  if (url.endsWith("/athlete/0")) return Response.json(a);
  if (url.includes("/events/bulk")) {
    const ev = JSON.parse(init.body)[0];
    return Response.json([{ id: 100, ...ev, moving_time: 3240 }]);
  }
  const evm = url.match(/\/athlete\/0\/events\/(\d+)$/);
  if (evm) {
    const ev = MOCK.events[evm[1]];
    if (!ev) return new Response('{"error":"not found"}', { status: 404 });
    const method = init.method || "GET";
    if (method === "GET") return Response.json(ev);
    if (method === "DELETE") {
      delete MOCK.events[evm[1]];
      return new Response("", { status: 200 });
    }
    if (method === "PUT") {
      Object.assign(ev, JSON.parse(init.body));
      return Response.json(ev);
    }
  }
  const m = init.method || "GET";
  if (MOCK.forbid && m !== "GET") return new Response('{"error":"forbidden"}', { status: 403 });
  if (url.endsWith("/athlete/0/events") && m === "POST") return Response.json({ id: 700, ...JSON.parse(init.body) });
  if (/\/activity\/i100$/.test(url) && m === "PUT")
    return Response.json({ ...MOCK.activities[1], ...JSON.parse(init.body) });
  if (/\/activity\/i100\/messages$/.test(url) && m === "POST")
    return Response.json({ id: 1, ...JSON.parse(init.body) });
  if (/\/athlete\/0\/wellness\/2026-11-05$/.test(url) && m === "PUT")
    return Response.json({ ...MOCK.wellness[41], ...JSON.parse(init.body) });
  if (url.endsWith("/athlete/0/folders")) return Response.json(MOCK.folders);
  if (url.endsWith("/athlete/0/workouts") && m === "POST")
    return Response.json({ id: 900, moving_time: 2700, ...JSON.parse(init.body) });
  if (/\/athlete\/0\/wellness\/2026-11-05$/.test(url)) return Response.json(MOCK.wellness[41]);
  if (/\/activity\/i100\/streams/.test(url))
    return Response.json([{ type: "watts", data: Array.from({ length: 20000 }, (_, i) => 200 + (i % 50)) }]);
  if (/\/activity\/i100\/file$/.test(url))
    return new Response(new Uint8Array([14, 16, 0, 0]), { headers: { "content-type": "application/octet-stream" } });
  if (url.endsWith("/athlete/0/sport-settings")) return Response.json(MOCK.sports);
  if (url.includes("/athlete/0/activities?")) return Response.json(MOCK.activities);
  if (url.includes("/athlete/0/wellness?")) return Response.json(MOCK.wellness);
  if (/\/activity\/i100\/intervals$/.test(url)) return Response.json(MOCK.intervals);
  if (/\/activity\/i100$/.test(url)) return Response.json(MOCK.activities[1]);
  if (/\/activity\//.test(url)) return new Response('{"error":"not found"}', { status: 404 });
  if (url.includes("/events?"))
    return Response.json([
      {
        start_date_local: "2026-10-15T00:00:00",
        category: "WORKOUT",
        type: "Ride",
        name: `${a.name}'s ride`,
        moving_time: 3240,
      },
    ]);
  return new Response("?", { status: 404 });
};

const req = (path, init = {}) => worker.fetch(new Request("https://w.dev" + path, init), env);
// The connector is OAuth only: tests talk to /mcp with a Bearer access token, minted here as /token would.
const mint = async (sub, base = "") => {
  const tok = [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, "0")).join("");
  store.set(
    "oauth_at:" + (await sha256(tok)),
    JSON.stringify({
      sub: String(sub),
      clientId: "test",
      resource: "https://w.dev" + base + "/mcp",
      exp: Date.now() + 3600e3,
    }),
  );
  return tok;
};
const rpc = async (token, body) => {
  const r = await req("/mcp", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer " + token },
    body: JSON.stringify(body),
  });
  return { status: r.status, body: r.status === 200 ? await r.json() : null };
};
const create = (token, date) =>
  rpc(token, {
    jsonrpc: "2.0",
    id: 9,
    method: "tools/call",
    params: { name: "create_workout", arguments: { date, name: "4x3 Z5", description: "- 10m ramp 45-70%" } },
  });
// A member (as joined before OAuth-only, with an API key, so calls can be traced to each key) plus an access token.
// A member as they were saved over time: from before OAuth with an API key. Joining again kept their Garmin key.
async function createMember(env, { athleteId, apiKey, accessToken, ...rest }) {
  const old = await findMember(env, athleteId),
    key = "user:" + (await sha256(Math.random() + athleteId));
  if (old) await env.USERS.delete(old.key);
  const { garminKey, garminSavedAt, garminOwn } = old?.rec || { garminOwn: true };
  const rec = await sealRecord(env, {
    ...rest,
    athleteId,
    created: new Date().toISOString(),
    garminOwn,
    garminKey,
    garminSavedAt,
    apiKey,
    accessToken,
  });
  await env.USERS.put(key, JSON.stringify(rec));
  await env.USERS.put("athlete:" + athleteId, key.slice(5));
  return { rec };
}
// Returns a stand-in for a page: "token <tok> <name>", plus "kept from before" when a Garmin key was kept.
const join = async (invite, key, base = "") => {
  if (invite !== env.INVITE_CODE) return "invite code isn&#39;t right";
  const a = athletes[key];
  const { rec } = await createMember(env, { athleteId: a.id, name: a.name, apiKey: key, via: "key" });
  return `token ${await mint(a.id, base)} ${a.name}${rec.garminKey ? " kept from before" : ""}`;
};
const tokenFrom = (html) => (html.match(/token ([a-f0-9]{48})/) || [])[1];
const admin = (path, method = "GET", tok = "admintok") =>
  req(path, { method, headers: { authorization: "Bearer " + tok } });
let n = 0;
const assert = (c, m) => {
  if (!c) {
    console.error("FAIL:", m);
    process.exit(1);
  }
  n++;
  console.log("ok -", m);
};

// --- join page (OAuth only: invite code + Connect Intervals.icu; without the app's secrets, sign-up is closed) ---
let html = await (await req("/join")).text();
assert(
  html.includes("Sign-up isn&#39;t open") && !html.includes('name="key"'),
  "GET /join without the Intervals.icu app: closed, no API key field",
);
assert((await req("/")).status === 302, "/ redirects to /join");
assert(
  html.includes('id="open-help"') &&
    html.includes('<dialog id="help"') &&
    html.includes("Connect Intervals.icu") &&
    !html.includes("Developer Settings"),
  "join page has Instructions button + dialog, no API-key steps",
);
r0: {
  const rj = await req("/join", {
    method: "POST",
    body: new URLSearchParams({ invite: "ride2026", key: "tomaskey1" }),
  });
  assert(rj.status === 200 && !store.has("athlete:i2"), "an API key posted to /join no longer makes a member");
}

html = await join("ride2026", "tomaskey1");
const tTomas = tokenFrom(html);
assert(tTomas && html.includes("Tomas"), "Tomas is a member with an access token");
html = await join("ride2026", "rutakey12");
const tRuta = tokenFrom(html);
assert(tRuta && tRuta !== tTomas && html.includes("Rūta"), "Rūta too, with a different token");

assert(![...store.keys()].some((k) => k.includes(tTomas)), "raw tokens are not stored in KV (hashed)");

// --- MCP per user ---
let r = await rpc(tTomas, { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } });
assert(r.body.result.serverInfo.name === "intervals-icu", "initialize via Tomas's URL");
assert(r.body.result.instructions.includes("lengvai = easy"), "initialize carries photo-reading instructions");
const tl = await rpc(tTomas, { jsonrpc: "2.0", id: 3, method: "tools/list" });
assert(
  tl.body.result.tools[0].description.includes("Z5 = 110%") &&
    tl.body.result.tools[0].description.includes("BEFORE calling create_workout"),
  "create_workout description carries zone map + confirm rule",
);
assert(
  tl.body.result.tools[0].description.includes("power graph") &&
    tl.body.result.tools[0].description.includes("dashed FTP line"),
  "create_workout description asks for the power graph",
);
assert(
  tl.body.result.tools[0].description.includes("every time a ride or run is proposed") &&
    tl.body.result.tools[0].description.includes("LTHR <bpm> bpm"),
  "create_workout description asks for a graph for runs too",
);
assert(!html.includes("Capabilities → Skills"), "no skill step in instructions");
// --- protocol versions + transport ---
const mcpReq = (token, body, headers = {}) =>
  req("/mcp", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      authorization: "Bearer " + token,
      ...headers,
    },
    body: JSON.stringify(body),
  });
for (const v of ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"]) {
  r = await rpc(tTomas, { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: v } });
  assert(r.body.result.protocolVersion === v, `initialize echoes supported version ${v}`);
}
r = await rpc(tTomas, { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2099-01-01" } });
assert(r.body.result.protocolVersion === "2025-11-25", "unknown version falls back to newest (2025-11-25)");
r = await rpc(tTomas, { jsonrpc: "2.0", id: 1, method: "initialize", params: {} });
assert(r.body.result.protocolVersion === "2025-11-25", "missing version falls back to newest");
assert(r.body.result.serverInfo.title && r.body.result.serverInfo.version, "serverInfo has title and version");
assert(
  r.body.result.serverInfo.icons.every(
    (i) =>
      /^https:\/\/watts-next\.cc\/icon-\d+\.png$/.test(i.src) &&
      i.sizes[0] === i.src.match(/\d+/)[0] + "x" + i.src.match(/\d+/)[0],
  ),
  "serverInfo has the logo",
);
{
  const { readFileSync } = await import("node:fs");
  const ico = readFileSync("public/favicon.ico");
  assert(
    ico.readUInt16LE(2) === 1 && Array.from({ length: ico.readUInt16LE(4) }, (_, i) => ico[6 + 16 * i]).includes(48),
    "favicon.ico is an icon with a 48 px picture",
  );
}
let hr = await mcpReq(tTomas, { jsonrpc: "2.0", id: 2, method: "ping" }, { "mcp-protocol-version": "2025-11-25" });
assert(
  hr.status === 200 && hr.headers.get("content-type").includes("application/json") && (await hr.json()).result,
  "2025-11-25 header accepted, plain JSON reply even when SSE is acceptable",
);
hr = await mcpReq(tTomas, { jsonrpc: "2.0", id: 2, method: "ping" }, { "mcp-protocol-version": "1999-01-01" });
assert(hr.status === 400 && (await hr.json()).error.code === -32600, "unsupported MCP-Protocol-Version header -> 400");
hr = await mcpReq(tTomas, { jsonrpc: "2.0", id: 2, method: "ping" });
assert(hr.status === 200, "no MCP-Protocol-Version header is fine");
hr = await mcpReq(
  tTomas,
  { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2099-01-01" } },
  { "mcp-protocol-version": "2099-01-01" },
);
assert(
  hr.status === 200 && (await hr.json()).result.protocolVersion === "2025-11-25",
  "initialize is never refused over the header",
);
hr = await req("/mcp", { method: "GET", headers: { accept: "text/event-stream", authorization: "Bearer " + tTomas } });
assert(hr.status === 405 && hr.headers.get("allow") === "POST", "GET (SSE stream) -> 405, allowed by spec");
r = await rpc(tTomas, { jsonrpc: "2.0", method: "notifications/initialized" });
assert(r.status === 202, "notification -> 202");

r = await create(tTomas, "2026-10-15");
assert(
  calls.at(-1).key === "tomaskey1" && r.body.result.content[0].text.includes("Saved"),
  "Tomas's workout uses Tomas's key",
);
r = await create(tRuta, "2026-10-15");
assert(calls.at(-1).key === "rutakey12", "Rūta's workout uses Rūta's key");
const ev = JSON.parse(calls.at(-1).init.body)[0];
assert(
  ev.category === "WORKOUT" &&
    ev.external_id === "claude-2026-10-15-1" &&
    calls.at(-1).url.includes("/athlete/0/events/bulk?upsert=true"),
  "event body + endpoint",
);

// Runs: a bare "%" / "Z5" is power, which Garmin drops for runs, so the workout must carry HR or pace targets.
const runCall = (text, type = "Run") =>
  rpc(tRuta, {
    jsonrpc: "2.0",
    id: 11,
    method: "tools/call",
    params: { name: "create_workout", arguments: { date: "2026-10-16", name: "5x2 VO2max", type, description: text } },
  });
let nBulk = calls.filter((c) => c.url.includes("/events/bulk")).length;
r = await runCall("Warmup\n- 10m Z2\n\nMain Set 5x\n- 2m Z5\n- 2m 60%");
assert(
  r.body.result.isError &&
    /Not saved/.test(r.body.result.content[0].text) &&
    r.body.result.content[0].text.includes("- 2m Z5") &&
    r.body.result.content[0].text.includes("Z5 HR"),
  "run with power-only steps is refused with the HR/pace syntax",
);
assert(calls.filter((c) => c.url.includes("/events/bulk")).length === nBulk, "refused run never reaches Intervals.icu");
r = await runCall("Warmup\n- 10m Z1-Z2 HR\n\nMain Set 5x\n- 2m Z5 HR\n- 2m Z1 HR\n\nCooldown\n- 10m Z1 HR");
let runEv = JSON.parse(calls.filter((c) => c.url.includes("/events/bulk")).at(-1).init.body)[0];
assert(
  runEv.type === "Run" && runEv.description.includes("- 2m Z5 HR") && /Saved/.test(r.body.result.content[0].text),
  "HR-zone run is saved as type Run with its targets",
);
assert(
  /no LTHR \/ heart rate zones/.test(r.body.result.content[0].text),
  "warns when the athlete has no Run LTHR / HR zones",
);
MOCK.sports.push({
  types: ["Run", "VirtualRun"],
  lthr: 186,
  hr_zones: [157, 166, 175, 185, 190, 196, 205],
  threshold_pace: 4.0,
});
r = await runCall("- 10m Z2 Pace\n- 3m 95-100% LTHR\n- 1km 4:10-4:20/km Pace\n- 2m 300w\n- 1m");
assert(
  /Saved/.test(r.body.result.content[0].text) && !/Warning/.test(r.body.result.content[0].text),
  "pace, % LTHR, absolute pace, watts and target-less steps pass; no warning with Run settings set",
);
r = await rpc(tRuta, { jsonrpc: "2.0", id: 12, method: "tools/call", params: { name: "get_athlete", arguments: {} } });
assert(r.body.result.content[0].text.includes("threshold pace 4:10/km"), "get_athlete shows the Run threshold pace");
MOCK.sports.pop();
r = await runCall("- 5m 75%", "Ride");
assert(/Saved/.test(r.body.result.content[0].text), "rides keep bare % FTP");

r = await rpc(tRuta, {
  jsonrpc: "2.0",
  id: 2,
  method: "tools/call",
  params: { name: "list_events", arguments: { oldest: "2026-10-15", newest: "2026-10-15" } },
});
assert(r.body.result.content[0].text.includes("Rūta's ride"), "list_events per user");

// an OAuth grant from the legacy single-user setup (sub "owner") still works
r = await create(await mint("owner"), "2026-10-15");
assert(calls.at(-1).key === "ownerkey", "legacy owner grant still works");

// bad tokens
assert(
  (await rpc("f".repeat(48), { jsonrpc: "2.0", id: 1, method: "tools/list" })).status === 401,
  "unknown token -> 401",
);

// --- personal connector URLs are retired ---
for (const path of [
  "/mcp/legacy-owner-token",
  "/mcp/" + "a".repeat(48),
  "/intervals-mcp/mcp/" + "a".repeat(48) + "/",
]) {
  const rr = await req(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
  });
  const j = await rr.json();
  assert(
    rr.status === 410 &&
      j.error.message.includes("/mcp instead") &&
      j.error.message.includes("sign in with Intervals.icu"),
    `${path}: 410 with how to switch`,
  );
}
assert(
  (await (await req("/intervals-mcp/mcp/x", { method: "POST" })).json()).error.message.includes(
    "https://w.dev/intervals-mcp/mcp instead",
  ),
  "the 410 names the prefixed /mcp URL",
);

// --- re-joining keeps OAuth grants (they point at the athlete) ---
html = await join("ride2026", "tomaskey1");
const tTomas2 = tokenFrom(html);
assert(
  (await rpc(tTomas, { jsonrpc: "2.0", id: 1, method: "tools/list" })).body.result.tools.length === 17,
  "earlier grant still works after re-joining",
);
assert(
  (await rpc(tTomas2, { jsonrpc: "2.0", id: 1, method: "tools/list" })).body.result.tools.length === 17,
  "new grant works",
);

// --- admin ---
const ap = await (await req("/admin")).text();
assert(
  ap.includes('id="tok"') && !ap.includes("Tomas") && !ap.includes('id="open-help"'),
  "/admin page loads, shows no data before token",
);
assert((await admin("/admin/users", "GET", "wrong")).status === 404, "admin rejects bad token");
// Inline page scripts run as plain browser JavaScript: TypeScript syntax there
// (e.g. r.json<any>()) breaks the whole page, which no type check catches.
for (const path of ["/admin", "/join", "/garmin", "/privacy"]) {
  const pg = await (await req(path)).text();
  const scripts = [...pg.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  let bad = "";
  for (const js of scripts) {
    try {
      new Function(js);
    } catch (e) {
      bad = e.message;
    }
  }
  assert(!bad, `${path}: inline scripts are valid JavaScript${bad ? " (" + bad + ")" : ""}`);
}
let users = await (await admin("/admin/users")).json();
assert(
  users.length === 2 && users.some((u) => u.name === "Tomas") && !JSON.stringify(users).includes("key"),
  "admin lists users without keys",
);
r = await admin("/admin/users/i3", "DELETE");
assert((await r.json()).removed, "admin removes Rūta");
assert(
  (await rpc(tRuta, { jsonrpc: "2.0", id: 1, method: "tools/list" })).status === 401,
  "removed member's grant stops working",
);
users = await (await admin("/admin/users")).json();
assert(users.length === 1, "one user left");

// --- AI and friend texts: only from the code, no longer editable in /admin ---
assert(!/<textarea|admin\/config|data-key/.test(ap) && ap.includes("Members"), "/admin has only the member list");
assert(
  (await admin("/admin/config")).status === 404 && (await admin("/admin/config/guide", "DELETE")).status === 404,
  "the text endpoints are gone",
);
for (const k of ["guide", "coach", "help"]) store.set("config:" + k, "OLD SAVED TEXT");
r = await rpc(tTomas2, { jsonrpc: "2.0", id: 1, method: "initialize", params: {} });
assert(
  r.body.result.instructions.includes("lengvai") &&
    r.body.result.instructions.includes("get_training_overview") &&
    !r.body.result.instructions.includes("OLD SAVED"),
  "instructions = photo guide + coaching text from the code",
);
r = await rpc(tTomas2, { jsonrpc: "2.0", id: 2, method: "tools/list" });
assert(
  r.body.result.tools[0].description.includes("lengvai") &&
    r.body.result.tools.find((t) => t.name === "get_training_overview").description.includes("fitness = CTL"),
  "tool descriptions carry the texts too",
);
html = await (await req("/join")).text();
assert(
  html.includes("Add custom MCP server") && !html.includes("Developer mode") && !html.includes("OLD SAVED"),
  "join dialog shows the guide from the code",
);
for (const k of ["guide", "coach", "help"]) store.delete("config:" + k);

{
  const { connectorPage } = await import("../src/connector/pages/join.js");
  html = await connectorPage(new Request("https://w.dev/join"), "/intervals-mcp", { name: "Tomas" }).text();
  assert(
    html.includes("Add custom MCP server") &&
      html.includes("claude.ai") &&
      html.includes("https://w.dev/intervals-mcp/mcp<") &&
      html.includes("Sign in with Intervals.icu") &&
      !/\/mcp\/\w/.test(html),
    "success page shows the one /mcp URL + Claude and ChatGPT steps with sign-in",
  );
}

// --- served under /intervals-mcp (Worker route on a custom domain) ---
const P = "/intervals-mcp";
html = await (await req("/join")).text();
assert(html.includes('action="/join"'), "root: form posts to /join");
html = await (await req(P + "/join")).text();
assert(html.includes(`action="${P}/join"`), "prefix: form posts to /intervals-mcp/join");
let rr = await req(P);
assert(
  rr.status === 302 && rr.headers.get("location") === "https://w.dev" + P + "/join",
  "prefix: /intervals-mcp redirects to /intervals-mcp/join",
);
rr = await req(P + "/");
assert(rr.status === 302 && rr.headers.get("location").endsWith(P + "/join"), "prefix: trailing slash redirects too");
assert((await req("/intervals-mcpx/join")).status === 404, "lookalike prefix is not stripped");

const prefTok = tokenFrom(await join("ride2026", "rutakey12", P));
r = await req(P + "/mcp", {
  method: "POST",
  headers: { "content-type": "application/json", authorization: "Bearer " + prefTok },
  body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
});
assert(r.status === 200 && (await r.json()).result.tools.length === 17, "prefix: /intervals-mcp/mcp works");
assert(
  (await rpc(prefTok, { jsonrpc: "2.0", id: 1, method: "tools/list" })).status === 401,
  "a grant is bound to the URL it was issued for",
);

const apP = await (await req(P + "/admin")).text();
assert(apP.includes('var B = "/intervals-mcp"'), "prefix: admin page calls /intervals-mcp/admin/*");
assert((await req("/admin").then((x) => x.text())).includes('var B = ""'), "root: admin page calls /admin/*");
r = await req(P + "/admin/users", { headers: { authorization: "Bearer admintok" } });
assert(r.status === 200 && Array.isArray(await r.json()), "prefix: admin API works");

// --- reading training data ---
const call = (tok, name, args) =>
  rpc(tok, { jsonrpc: "2.0", id: 50, method: "tools/call", params: { name, arguments: args } }).then(
    (x) => x.body.result,
  );
const T = tokenFrom(await join("ride2026", "tomaskey1"));
r = await rpc(T, { jsonrpc: "2.0", id: 1, method: "tools/list" });
const tools = Object.fromEntries(r.body.result.tools.map((t) => [t.name, t]));
assert(
  [
    "get_training_overview",
    "get_athlete",
    "list_activities",
    "get_activity",
    "get_wellness",
    "list_events",
    "create_workout",
  ].every((n) => tools[n]),
  "read tools + create listed",
);
assert(
  Object.values(tools)
    .filter(
      (t) =>
        ![
          "create_workout",
          "update_workout",
          "delete_workout",
          "add_calendar_entry",
          "update_calendar_entry",
          "delete_calendar_entry",
          "update_activity",
          "log_wellness",
          "save_workout_to_library",
        ].includes(t.name),
    )
    .every((t) => t.annotations?.readOnlyHint),
  "every read tool is marked read-only",
);
assert(
  tools.get_training_overview.description.includes("form = CTL - ATL"),
  "overview description carries coaching rules",
);
r = await rpc(T, { jsonrpc: "2.0", id: 1, method: "initialize", params: {} });
assert(
  r.body.result.instructions.includes("lengvai") && r.body.result.instructions.includes("get_training_overview"),
  "instructions = photo guide + coaching",
);

let out = await call(T, "get_athlete", {});
assert(
  out.content[0].text.includes("FTP 280 W") &&
    out.content[0].text.includes("indoor FTP 270 W") &&
    out.content[0].text.includes("Z1 0-55%"),
  "get_athlete: FTP + zones",
);

out = await call(T, "list_activities", { oldest: "2026-10-20", newest: "2026-11-05" });
let txt = out.content[0].text;
assert(
  txt.split("\n").length === 4 && txt.indexOf("2026-10-26") < txt.indexOf("2026-11-04"),
  "list_activities: one line each, oldest first",
);
assert(
  txt.includes("IF 0.89") &&
    txt.includes("NP 248 W") &&
    txt.includes("id i100") &&
    txt.includes("HR 148/178") &&
    txt.includes("RPE 7"),
  "list_activities: IF from %, NP, HR, RPE, id",
);
out = await call(T, "list_activities", { oldest: "2026-10-20", newest: "2026-11-05", type: "Ride" });
assert(
  out.content[0].text.split("\n").length === 2 && !out.content[0].text.includes("Run"),
  "type=Ride includes virtual rides only",
);
out = await call(T, "list_activities", { oldest: "2026-10-20", newest: "2026-11-05", summary: "weekly" });
txt = out.content[0].text;
assert(
  txt.includes("week of 2026-10-26") &&
    txt.includes("week of 2026-11-02") &&
    txt.includes("2 sessions") &&
    txt.includes("load 120"),
  "weekly summary groups Mon-Sun",
);
out = await call(T, "list_activities", { oldest: "2026-01-01", newest: "2026-11-05" });
assert(out.isError && out.content[0].text.includes("max 120"), "list range capped; weekly allows more");
out = await call(T, "list_activities", { oldest: "2024-01-01", newest: "2026-11-05", summary: "weekly" });
assert(!out.isError, "weekly accepts ~3 years");

out = await call(T, "get_activity", { id: "i100" });
txt = out.content[0].text;
assert(
  txt.includes("Intervals (2):") &&
    txt.includes("WORK · Rep 1 · 3m · avg 310 W") &&
    txt.includes("Description: Legs ok") &&
    txt.includes("kJ 710"),
  "get_activity: summary + intervals",
);
out = await call(T, "get_activity", { id: "../athlete/0" });
assert(out.isError, "get_activity rejects path tricks");

out = await call(T, "get_wellness", { oldest: "2026-09-25", newest: "2026-11-05" });
txt = out.content[0].text.split("\n");
assert(
  txt.length === 42 && txt[41].includes("form") && txt[41].includes("HRV 61") && txt[41].includes("sleep 7.3h"),
  "get_wellness: daily lines with form, HRV, sleep",
);

out = await call(T, "get_training_overview", { days: 14, today: "2026-11-05" });
txt = out.content[0].text;
assert(
  txt.includes("Today: 2026-11-05") &&
    txt.includes("FTP 280 W") &&
    txt.includes("LAST 14 DAYS") &&
    txt.includes("FITNESS / FATIGUE / FORM") &&
    txt.includes("PLANNED, NEXT 7 DAYS"),
  "overview has all sections",
);
assert(txt.includes("1 with IF >= 0.85"), "overview counts hard sessions");
const actCall = calls.filter((c) => c.url.includes("/activities?")).at(-1).url;
assert(actCall.includes("oldest=2026-10-23&newest=2026-11-05"), "overview: 14 days back from today");
const evCall = calls.filter((c) => c.url.includes("/events?")).at(-1).url;
assert(evCall.includes("oldest=2026-11-06&newest=2026-11-12"), "overview: planned = next 7 days");
const wl = txt.slice(txt.indexOf("FITNESS"), txt.indexOf("PLANNED")).trim().split("\n").length - 1;
assert(wl >= 11 && wl <= 13, "overview: ~5 weekly points + last 7 days of wellness");

// --- editing and deleting planned workouts ---
r = await rpc(T, { jsonrpc: "2.0", id: 1, method: "tools/list" });
const tl2 = Object.fromEntries(r.body.result.tools.map((t) => [t.name, t]));
assert(
  tl2.update_workout && tl2.delete_workout && r.body.result.tools.length === 17,
  "update_workout + delete_workout listed (17 tools)",
);
assert(
  tl2.update_workout.annotations.destructiveHint &&
    !tl2.update_workout.annotations.readOnlyHint &&
    tl2.delete_workout.description.includes("wait for their yes"),
  "write tools are destructive and require a yes",
);
out = await call(T, "list_events", { oldest: "2026-11-01", newest: "2026-11-30" });
assert(out.content[0].text.includes("id"), "list_events lines include the event id");

out = await call(T, "update_workout", { id: "555", name: "3x10 SS", description: "Main Set 3x\n- 10m 90%\n- 5m 50%" });
let putCall = calls.at(-1);
let body = JSON.parse(putCall.init.body);
assert(
  putCall.init.method === "PUT" &&
    putCall.url.endsWith("/athlete/0/events/555") &&
    body.name === "3x10 SS" &&
    body.description.startsWith("Main Set") &&
    !("start_date_local" in body) &&
    !("external_id" in body),
  "update sends only changed fields",
);
assert(
  out.content[0].text.includes("Was: 2026-11-07") && out.content[0].text.includes('"3x10 SS"'),
  "update reports was/now",
);

out = await call(T, "update_workout", { id: "555", date: "2026-11-08" });
body = JSON.parse(calls.at(-1).init.body);
assert(
  body.start_date_local === "2026-11-08T00:00:00" && body.external_id === "claude-moved-555",
  "moving a connector workout gives it its own external_id",
);
out = await call(T, "update_workout", { id: "557", date: "2026-11-10" });
body = JSON.parse(calls.at(-1).init.body);
assert(!("external_id" in body), "moving someone else's workout keeps its external_id");

out = await call(T, "update_workout", { id: "556", name: "x" });
assert(out.isError && out.content[0].text.includes("NOTE"), "notes can't be edited");
out = await call(T, "delete_workout", { id: "556" });
assert(out.isError && MOCK.events[556], "notes can't be deleted");
out = await call(T, "update_workout", { id: "555" });
assert(out.isError && out.content[0].text.includes("nothing to change"), "update with no fields is rejected");
out = await call(T, "update_workout", { id: "555", date: "8/11" });
assert(out.isError, "bad date rejected");
out = await call(T, "delete_workout", { id: "../activities" });
assert(out.isError && out.content[0].text.includes("numeric"), "non-numeric ids rejected");
out = await call(T, "delete_workout", { id: "999" });
assert(out.isError && out.content[0].text.includes("No event with id 999"), "unknown id gives a clear error");

const before = calls.length;
out = await call(T, "delete_workout", { id: "555" });
assert(
  !out.isError &&
    out.content[0].text.startsWith("Deleted:") &&
    !MOCK.events[555] &&
    calls.slice(before).some((c) => c.init.method === "DELETE"),
  "delete removes the workout",
);

// --- calendar entries, activity edits, wellness, library ---
out = await call(T, "add_calendar_entry", { category: "NOTE", date: "2026-11-13", name: "Travelling" });
body = JSON.parse(calls.at(-1).init.body);
assert(
  !out.isError &&
    calls.at(-1).init.method === "POST" &&
    calls.at(-1).url.endsWith("/athlete/0/events") &&
    body.category === "NOTE" &&
    body.start_date_local === "2026-11-13T00:00:00" &&
    out.content[0].text.includes("Added:"),
  "add_calendar_entry adds a note",
);
out = await call(T, "add_calendar_entry", {
  category: "SICK",
  date: "2026-11-10",
  end_date: "2026-11-12",
  name: "Flu",
});
body = JSON.parse(calls.at(-1).init.body);
assert(!out.isError && body.end_date_local === "2026-11-12T00:00:00", "sick period with an end date");
out = await call(T, "add_calendar_entry", { category: "RACE_A", date: "2027-05-01", name: "Gran Fondo", type: "Ride" });
assert(!out.isError && JSON.parse(calls.at(-1).init.body).type === "Ride", "race with a sport");
out = await call(T, "add_calendar_entry", { category: "WORKOUT", date: "2026-11-13", name: "x" });
assert(out.isError, "add_calendar_entry refuses workouts");
out = await call(T, "add_calendar_entry", {
  category: "RACE_A",
  date: "2026-11-13",
  end_date: "2026-11-14",
  name: "x",
});
assert(out.isError, "races are one day");
out = await call(T, "add_calendar_entry", { category: "SICK", date: "2026-11-13", end_date: "2026-11-12", name: "x" });
assert(out.isError, "end before start rejected");
MOCK.events[558] = { id: 558, category: "NOTE", name: "Travel", start_date_local: "2026-11-08T00:00:00" };
out = await call(T, "update_calendar_entry", { id: "558", name: "Travelling to Riga" });
body = JSON.parse(calls.at(-1).init.body);
assert(
  !out.isError &&
    body.name === "Travelling to Riga" &&
    body.category === "NOTE" &&
    out.content[0].text.includes("Was:"),
  "update_calendar_entry edits a note",
);
out = await call(T, "update_calendar_entry", { id: "557", name: "x" });
assert(
  out.isError && out.content[0].text.includes("update_workout"),
  "update_calendar_entry points workouts to update_workout",
);
out = await call(T, "delete_calendar_entry", { id: "557" });
assert(out.isError && MOCK.events[557], "delete_calendar_entry never deletes workouts");
out = await call(T, "delete_calendar_entry", { id: "558" });
assert(!out.isError && !MOCK.events[558], "delete_calendar_entry deletes a note");

out = await call(T, "update_activity", { id: "i100", feel: 2, rpe: 8, comment: "Felt strong" });
const actPut = calls.find((c, i) => i > calls.length - 4 && c.init.method === "PUT");
const msg = calls.at(-1);
assert(
  !out.isError &&
    JSON.parse(actPut.init.body).icu_rpe === 8 &&
    JSON.parse(actPut.init.body).feel === 2 &&
    msg.url.endsWith("/activity/i100/messages") &&
    JSON.parse(msg.init.body).content === "Felt strong",
  "update_activity sets feel, RPE and adds a comment",
);
assert(out.content[0].text.includes("RPE: 7 -> 8"), "update_activity reports old -> new");
out = await call(T, "update_activity", { id: "i100", rpe: 11 });
assert(out.isError, "rpe out of range rejected");
out = await call(T, "update_activity", { id: "i100" });
assert(out.isError && out.content[0].text.includes("nothing to change"), "update_activity with nothing rejected");

out = await call(T, "log_wellness", { date: "2026-11-05", soreness: 3, mood: 1, kcal: 2500.4, comments: "Tired legs" });
body = JSON.parse(calls.at(-1).init.body);
assert(
  !out.isError &&
    calls.at(-1).init.method === "PUT" &&
    body.id === "2026-11-05" &&
    body.soreness === 3 &&
    body.mood === 1 &&
    body.kcalConsumed === 2500 &&
    body.comments === "Tired legs" &&
    !("hrv" in body) &&
    !("weight" in body),
  "log_wellness saves only the given fields",
);
out = await call(T, "log_wellness", { date: "2026-11-05", mood: 5 });
assert(out.isError, "wellness scale is 1-4");

out = await call(T, "get_workout_library", {});
txt = out.content[0].text;
assert(
  txt.includes('Folder "Hard days"') &&
    txt.includes('"VO2 5x4"') &&
    txt.includes('Plan "Base plan"') &&
    !txt.includes("112%"),
  "library lists folders and workouts",
);
out = await call(T, "get_workout_library", { folder: "hard", steps: true });
assert(
  out.content[0].text.includes("- 4m 112%") && !out.content[0].text.includes("Runs"),
  "library folder filter + steps",
);
out = await call(T, "save_workout_to_library", {
  folder: "hard days",
  name: "Threshold 3x10",
  description: "Main Set 3x\n- 10m 97%\n- 5m 50%",
});
body = JSON.parse(calls.at(-1).init.body);
assert(
  !out.isError && calls.at(-1).url.endsWith("/athlete/0/workouts") && body.folder_id === 11 && body.type === "Ride",
  "save_workout_to_library saves to the named folder",
);
out = await call(T, "save_workout_to_library", {
  folder: "Runs",
  name: "Intervals",
  type: "Run",
  description: "- 2m 110%",
});
assert(out.isError && out.content[0].text.includes("heart rate or pace"), "library run with power targets is refused");
out = await call(T, "save_workout_to_library", { folder: "nope", name: "x", description: "- 1m 50%" });
assert(out.isError && out.content[0].text.includes("Hard days"), "unknown folder lists the folders");

// --- all fields + raw queries ---
out = await call(T, "get_wellness", { oldest: "2026-11-05", newest: "2026-11-05" });
txt = out.content[0].text;
assert(
  txt.includes("vo2max 54.3") &&
    txt.includes("spO2 96") &&
    txt.includes("respiration 14.2") &&
    txt.includes("steps 9123"),
  "get_wellness passes through VO2max, SpO2, respiration, steps",
);
assert(!txt.includes("updated") && !txt.includes("tempWeight"), "wellness hides internal fields");
assert(txt.includes("Ride · eFTP 207 W · W' 17.3 kJ · Pmax 970 W"), "wellness shows eFTP, W' and Pmax from sportInfo");
out = await call(T, "get_training_overview", { days: 14, today: "2026-11-05" });
assert(!out.content[0].text.includes("vo2max"), "overview stays compact");

out = await call(T, "get_activity", { id: "i100" });
txt = out.content[0].text;
assert(
  txt.includes("Time in power zones: Z1 15m, Z2 20m, Z5 12m") &&
    txt.includes("Time in HR zones: Z1 10m, Z2 25m, Z3 15m, Z4 5m"),
  "get_activity shows time in zones",
);
assert(
  txt.includes("device_name Garmin Edge 840") && txt.includes("calories 690") && txt.includes("average_temp 11.5"),
  "get_activity shows other fields",
);
assert(
  !txt.includes("icu_sync_date") && !txt.includes("strava_id") && !txt.includes("stream_types"),
  "get_activity hides noise fields",
);

out = await call(T, "query_intervals", { path: "/athlete/0/wellness/2026-11-05" });
assert(!out.isError && JSON.parse(out.content[0].text).vo2max === 54.3, "query_intervals returns raw JSON");
out = await call(T, "query_intervals", { path: "https://intervals.icu/api/v1/athlete/0/wellness/2026-11-05" });
assert(!out.isError, "query_intervals accepts a full API URL");
out = await call(T, "query_intervals", { path: "/activity/i100/streams?types=watts" });
txt = out.content[0].text;
assert(txt.length < 61000 && txt.includes("truncated"), "large responses are truncated");
for (const bad of [
  "/athlete/12345/wellness",
  "/athlete/0/../athlete/9",
  "/oauth/token",
  "/athlete/0/wellness?x=<script>",
  "athlete/0 ; rm",
]) {
  out = await call(T, "query_intervals", { path: bad });
  assert(out.isError, "query_intervals rejects " + bad);
}
out = await call(T, "query_intervals", { path: "/activity/i100/file" });
assert(out.isError && out.content[0].text.includes("returns a file"), "binary downloads refused");
const qi = (await rpc(T, { jsonrpc: "2.0", id: 1, method: "tools/list" })).body.result.tools.find(
  (t) => t.name === "query_intervals",
);
assert(qi.annotations.readOnlyHint, "query_intervals is read-only");

// --- Garmin: each member's own key, at /garmin (or Watts Next Settings) ---
// /garmin: the member signs in with Intervals.icu (mocked here) to show it's them; `who` is the athlete who signs in.
const genv = { ...env, INTERVALS_CLIENT_ID: "icid", INTERVALS_CLIENT_SECRET: "isecret" };
const greq = (path, init = {}) => worker.fetch(new Request("https://w.dev" + path, init), genv);
let gcode = 0;
const gpost = async (fields, who, prefix = "") => {
  const rr = await greq(prefix + "/garmin", { method: "POST", body: new URLSearchParams(fields) });
  if (rr.status !== 302) return rr.text();
  const st = new URL(rr.headers.get("location")).searchParams.get("state");
  const c = "gc" + ++gcode;
  IO.codes[c] = { token: "gtok-" + c, athlete: who };
  IO.tokens["gtok-" + c] = Object.keys(athletes).find((k) => athletes[k].id === who);
  return (await greq(`${prefix}/intervals/callback?code=${c}&state=${st}`)).text();
};
const setGarmin = (who, gkey) => gpost({ gkey, consent: "1", action: "save" }, who);
const toolNames = async (tok) =>
  (await rpc(tok, { jsonrpc: "2.0", id: 1, method: "tools/list" })).body.result.tools.map((t) => t.name);
const gOwner = tokenFrom(await join("ride2026", "rutakey12")); // Rūta = i3
const friendTok = tokenFrom(await join("ride2026", "tomaskey1")); // Tomas = i2
store.set("watts:owner", "i3"); // Rūta is the owner in these tests

assert(
  (await req("/admin/garmin", { headers: { authorization: "Bearer admintok" } })).status === 404,
  "admin Garmin endpoint is gone",
);
const apG = await (await req("/admin")).text();
assert(
  !apG.includes('id="g-who"') && !apG.includes("Garmin Connect (your own key)"),
  "admin page has no Garmin section",
);
assert(!(await toolNames(gOwner)).some((t) => t.startsWith("garmin_")), "no Garmin tools before a key is added");

let gp = await (await greq("/garmin")).text();
assert(
  !gp.includes('name="url"') &&
    gp.includes('name="gkey"') &&
    gp.includes('name="consent"') &&
    gp.includes("Garmin could revoke") &&
    gp.includes("Sign in with Intervals.icu and save"),
  "/garmin page has key, consent box and Intervals.icu sign-in, no connector URL",
);
assert(
  !(await (await req("/garmin")).text()).includes('name="gkey"'),
  "/garmin is closed without the Intervals.icu app",
);
assert(
  (await (await greq("/intervals-mcp/garmin")).text()).includes('action="/intervals-mcp/garmin"'),
  "/garmin works under the path prefix",
);
gp = await gpost({ gkey: G.goodKey, action: "save" }, "i3");
assert(gp.includes("tick the box") && !(await toolNames(gOwner)).includes("garmin_daily"), "consent is required");
gp = await setGarmin("i1", G.goodKey);
assert(gp.includes("isn&#39;t a member"), "an Intervals.icu account that isn't a member is refused");
gp = await setGarmin("i3", "wrong-key-0000");
assert(
  gp.includes("rejected the API key") && gp.includes("/garmin") && !gp.includes("/admin"),
  "bad Garmin key refused with a /garmin hint",
);

gp = await setGarmin("i3", G.goodKey);
assert(gp.includes("Garmin connected for Rūta"), "owner adds their key at /garmin");
const ownerRec = JSON.parse(
  [...store.entries()].find(([k, v]) => k.startsWith("user:") && JSON.parse(v).athleteId === "i3")[1],
);
assert(ownerRec.garminKey === G.goodKey && !gp.includes(G.goodKey), "key stored in the member's record, never echoed");
let names = await toolNames(gOwner);
assert(
  ["garmin_daily", "garmin_sleep", "garmin_activities", "garmin_activity", "garmin_query"].every((t) =>
    names.includes(t),
  ) && names.length === 22,
  "owner sees the 5 Garmin tools",
);
assert(
  !(await toolNames(friendTok)).some((t) => t.startsWith("garmin_")),
  "members without a key don't see Garmin tools",
);
out = await call(friendTok, "garmin_daily", { oldest: "2026-11-01", newest: "2026-11-05" });
assert(out.isError && out.content[0].text.includes("isn't set up"), "calling a Garmin tool without a key is refused");

const tokBefore = G.tokenCalls;
out = await call(gOwner, "garmin_daily", { oldest: "2026-11-01", newest: "2026-11-05" });
txt = out.content[0].text;
const daily = JSON.parse(txt);
assert(
  daily.stress[0].values.overallStressLevel === 31 &&
    daily.body_battery[0].charged === 61 &&
    daily.summary[0].totalSteps === 3730 &&
    daily.sleep[0].sleepScore === 90,
  "garmin_daily returns stress, Body Battery, summary, sleep",
);
assert(
  daily.body_battery[0].bodyBatteryValuesArray.startsWith("[200 samples omitted") &&
    !txt.includes("unknownThing") &&
    !txt.includes("highStressDuration") &&
    daily.sleep[0].deepSleepSeconds === 5400.12,
  "time series summarised, nulls dropped, decimals rounded",
);
assert(
  daily.hrv.error && daily.hrv.error.includes("404"),
  "a missing section reports its error without failing the rest",
);
assert(G.tokenCalls === tokBefore, "access token cached from the save (no new exchange)");
assert(
  G.seen.every((x) => x.auth.startsWith("Bearer ")),
  "data calls use the bearer token",
);
out = await call(gOwner, "garmin_daily", { oldest: "2026-10-01", newest: "2026-11-05" });
assert(out.isError && out.content[0].text.includes("max 27"), "garmin_daily range capped at 28 days");
out = await call(gOwner, "garmin_daily", { oldest: "2026-11-01", newest: "2026-11-05", sections: ["stress"] });
assert(Object.keys(JSON.parse(out.content[0].text)).join() === "stress", "sections picks a subset");
out = await call(gOwner, "garmin_activities", { oldest: "2026-10-01", newest: "2026-11-05", limit: 500 });
assert(
  JSON.parse(out.content[0].text)[0].activityId === 987654321 && G.seen.at(-1).path.includes("limit=100"),
  "garmin_activities works, limit capped at 100",
);
out = await call(gOwner, "garmin_activity", { id: "987654321" });
assert(JSON.parse(out.content[0].text).summaryDTO.trainingEffect === 2.8, "garmin_activity works");
out = await call(gOwner, "garmin_activity", { id: "i100" });
assert(out.isError, "garmin_activity needs a numeric id");
out = await call(gOwner, "garmin_query", { path: "/fitnessage-service/fitnessage/v2/2026-11-05" });
assert(JSON.parse(out.content[0].text).fitnessAge === 33, "garmin_query reads any service path");
for (const bad of [
  "/download-service/files/activity/1",
  "/personalapitoken-service/personal-api/personal-api-key/token",
  "/fitnessage-service/../x",
  "https://evil.example/x",
  "/notaservice/x",
]) {
  out = await call(gOwner, "garmin_query", { path: bad });
  assert(out.isError, "garmin_query rejects " + bad);
}
out = await call(gOwner, "garmin_query", { path: "/hrv-service/hrv/2026-11-05" });
assert(out.isError && out.content[0].text.includes("VO2max"), "404 explains what the Personal API lacks");

// revoked key: clear message; saving a new one fixes it
store.delete("garmin_token:i3");
G.goodKey = "rotated-key-9999";
out = await call(gOwner, "garmin_daily", { oldest: "2026-11-01", newest: "2026-11-05" });
assert(
  out.isError && out.content[0].text.includes("rejected the API key") && out.content[0].text.includes("/garmin"),
  "revoked key gives a clear error pointing to /garmin",
);
gp = await setGarmin("i3", "rotated-key-9999");
assert(
  gp.includes("Garmin connected") &&
    !(await call(gOwner, "garmin_daily", { oldest: "2026-11-01", newest: "2026-11-05", sections: ["stress"] })).isError,
  "new key fixes it",
);

// any member can add their own key: their connector gets the Garmin tools, which use only their key
gp = await gpost({ gkey: "friend-key-5678", action: "save" }, "i2");
assert(
  gp.includes("tick the box") && !(await toolNames(friendTok)).includes("garmin_daily"),
  "members also need the consent box",
);
gp = await setGarmin("i2", "friend-key-5678");
assert(
  gp.includes("Garmin connected for Tomas") && !gp.includes("only for the site"),
  "a member adds their own key at /garmin",
);
names = await toolNames(friendTok);
assert(names.includes("garmin_daily") && names.length === 22, "a member with their own key sees the 5 Garmin tools");
G.seen.length = 0;
out = await call(friendTok, "garmin_daily", { oldest: "2026-11-01", newest: "2026-11-05", sections: ["stress"] });
assert(
  !out.isError && G.seen.length && G.seen.every((s) => s.auth.endsWith("sig-friend-key-5678")),
  "a member's Garmin calls use only their own key",
);
{
  // Members' Garmin keys switched off by the owner (Watts Next, garminoff.tsx): both the tools and the key forms.
  store.set("watts:garmin-off", JSON.stringify({ at: "2026-12-27T00:00:00Z" }));
  G.seen.length = 0;
  out = await call(friendTok, "garmin_daily", { oldest: "2026-11-01", newest: "2026-11-05", sections: ["stress"] });
  assert(
    !(await toolNames(friendTok)).some((t) => t.startsWith("garmin_")) &&
      out.isError &&
      out.content[0].text.includes("turned off") &&
      !G.seen.length,
    "switched off: no Garmin tools for members, and a call says why",
  );
  gp = await setGarmin("i2", G.goodKey);
  assert(
    gp.includes("wasn&#39;t saved") &&
      gp.includes("Garmin keys are turned off") &&
      JSON.parse(store.get("user:" + store.get("athlete:i2"))).garminKey === "friend-key-5678",
    "no new keys are taken, and the saved one stays",
  );
  store.set("watts:owner", "i3");
  assert(
    (await toolNames(gOwner)).includes("garmin_daily") &&
      (await setGarmin("i3", "rotated-key-9999")).includes("Garmin connected"),
    "the owner's tools and key form keep working",
  );
  store.delete("watts:owner");
  store.delete("watts:garmin-off");
  assert((await toolNames(friendTok)).includes("garmin_daily"), "switched back on, the member's saved key works again");
}
G.seen.length = 0;
out = await call(gOwner, "garmin_daily", { oldest: "2026-11-01", newest: "2026-11-05", sections: ["stress"] });
assert(
  !out.isError && G.seen.length && G.seen.every((s) => !s.auth.includes("friend")),
  "the owner's calls never use a member's key",
);
// a key the member saved in Watts Next Settings (their watts:rider record) works too, and only for them
gp = await gpost({ action: "remove" }, "i2");
assert(!(await toolNames(friendTok)).includes("garmin_daily"), "removing the key removes the tools");
const separate = (id, own) => {
  const k = "user:" + store.get("athlete:" + id),
    rec = JSON.parse(store.get(k));
  if (own) rec.garminOwn = true;
  else delete rec.garminOwn;
  store.set(k, JSON.stringify(rec));
};
assert(
  JSON.parse(store.get("user:" + store.get("athlete:i2"))).garminOwn,
  "a member's Garmin key is the connector's own",
);
separate("i2", false); // a member from before the connector and Watts Next were separated
store.set(
  "watts:rider:i2",
  JSON.stringify({
    name: "Tomas",
    athleteId: "i2",
    accessToken: "tok-i2",
    garminKey: "friend-watts-key-9",
    garminSavedAt: "2026-12-01T00:00:00Z",
  }),
);
store.set(
  "watts:rider:i9",
  JSON.stringify({
    name: "Other",
    athleteId: "i9",
    accessToken: "tok-i9",
    garminKey: "someone-elses-key",
    garminSavedAt: "2026-12-01T00:00:00Z",
  }),
);
assert(
  (await toolNames(friendTok)).includes("garmin_daily"),
  "a key saved in Watts Next before the two were separated keeps giving the member the Garmin tools",
);
G.seen.length = 0;
out = await call(friendTok, "garmin_daily", { oldest: "2026-11-01", newest: "2026-11-05", sections: ["stress"] });
assert(
  !out.isError && G.seen.length && G.seen.every((s) => s.auth.endsWith("sig-friend-watts-key-9")),
  "and its calls use that member's own Watts Next key",
);
store.set(
  "watts:rider:i2",
  JSON.stringify({
    name: "Tomas",
    athleteId: "i2",
    accessToken: "tok-i2",
    garminKey: "later-watts-key",
    garminSavedAt: "2026-12-30T00:00:00Z",
  }),
);
await toolNames(friendTok);
assert(
  JSON.parse(store.get("user:" + store.get("athlete:i2"))).garminKey === "friend-watts-key-9",
  "copied once: a later key in Watts Next stays there",
);
gp = await gpost({ action: "remove" }, "i2");
assert(
  !(await toolNames(friendTok)).includes("garmin_daily") &&
    JSON.parse(store.get("watts:rider:i2")).garminKey === "later-watts-key",
  "removing it at /garmin leaves Watts Next's key, and it doesn't come back",
);
store.delete("watts:rider:i2");
store.delete("watts:rider:i9");
store.delete("garmin_token:i2");
assert(!(await toolNames(friendTok)).includes("garmin_daily"), "no key, no Garmin tools");
// an old key on the member record (saved before) works again and can still be removed
{
  const h = await USERS.get("athlete:i2");
  const rec = JSON.parse(store.get("user:" + h));
  store.set(
    "user:" + h,
    JSON.stringify({ ...rec, garminKey: "friend-old-key", garminSavedAt: "2026-11-20T00:00:00Z" }),
  );
}
assert((await toolNames(friendTok)).includes("garmin_daily"), "a member's old Garmin key gives them the Garmin tools");
const users2 = await (await admin("/admin/users")).json();
assert(
  users2.find((u) => u.athleteId === "i3").garmin === true &&
    !JSON.stringify(users2).includes(G.goodKey) &&
    !JSON.stringify(users2).includes("friend-old-key"),
  "admin list shows who has Garmin, never the key",
);
gp = await gpost({ action: "remove" }, "i2");
assert(
  gp.includes("was removed") && !JSON.parse(store.get("user:" + (await USERS.get("athlete:i2")))).garminKey,
  "a member can remove their key",
);
G.goodKey = "rotated-key-9999";

// rejoin keeps the key; remove works (under the prefix too)
const ownerJoin = await join("ride2026", "rutakey12");
const gOwner2 = tokenFrom(ownerJoin);
assert((await toolNames(gOwner2)).includes("garmin_daily"), "re-joining keeps the owner's Garmin key");
assert(ownerJoin.includes("kept from before"), "re-joining reports the kept Garmin key");
gp = await gpost({ action: "remove" }, "i3", "/intervals-mcp");
assert(
  gp.includes("was removed") &&
    !(await toolNames(gOwner2)).includes("garmin_daily") &&
    !(await USERS.get("garmin_token:i3")),
  "owner removes their Garmin key",
);

// admin removing a member clears their Garmin token
await setGarmin("i3", G.goodKey);
assert(await USERS.get("garmin_token:i3"), "token cached after save");
await admin("/admin/users/i3", "DELETE");
assert(!(await USERS.get("garmin_token:i3")), "removing a member deletes their Garmin token");

{
  const { connectorPage } = await import("../src/connector/pages/join.js");
  html = await connectorPage(new Request("https://w.dev/join"), "", { name: "Tomas" }).text();
  assert(
    !html.includes("kept from before") && html.includes("Connections") && html.includes("Garmin"),
    "a member's success page points to Garmin via Intervals.icu",
  );
  const withKey = await connectorPage(new Request("https://w.dev/join"), "", { name: "Tomas", garmin: true }).text();
  assert(
    html.includes('href="/garmin"') &&
      html.includes(">Add key<") &&
      withKey.includes(">Manage<") &&
      !withKey.includes(">Add key<"),
    "the success page offers the optional Garmin key, but not to someone who has one",
  );
}
assert(
  (await (await req("/join")).text()).includes("download activities and wellness"),
  "instructions say Garmin data comes through Intervals.icu",
);

// --- the join form no longer takes a Garmin key ---
let jp = await (await greq("/join")).text();
assert(
  !jp.includes('name="gkey"') && !jp.includes('name="consent"') && !jp.includes('name="key"'),
  "join form has no Garmin key or API key field",
);
const gpage = await (await greq("/garmin")).text();
assert(
  gpage.includes("Garmin could revoke") &&
    gpage.includes("only to read your own Garmin data") &&
    !gpage.includes("owner only"),
  "/garmin is open to members and keeps the consent wording",
);

// --- sleep detail and time-series sampling ---
G.goodKey = "night-key-3333";
const nightTok = tokenFrom(await join("ride2026", "rutakey12"));
await setGarmin("i3", G.goodKey);
out = await call(nightTok, "garmin_sleep", { date: "2026-11-05" });
let night = JSON.parse(out.content[0].text);
const nightPaths = G.seen
  .slice(-3)
  .map((x) => x.path)
  .sort()
  .join(" ");
assert(
  !out.isError &&
    nightPaths.includes("dailySleep?date=2026-11-05") &&
    nightPaths.includes("dailyHeartRate?date=2026-11-05") &&
    nightPaths.includes("bodyBattery/reports/daily"),
  "garmin_sleep combines night totals, heart rate and Body Battery",
);
assert(
  night.sleep.deepSleepSeconds === 5340 &&
    night.sleep.sleepScores.overall.value === 81 &&
    night.sleep.avgSleepStress === 21,
  "night totals and scores kept",
);
assert(
  night.heart_rate.values.length === 241 &&
    night.heart_rate.values.every(([ts]) => ts >= NIGHT0 && ts <= NIGHT0 + 8 * 3600e3) &&
    night.heart_rate.resting === 55,
  "heart rate filtered to the sleep window",
);
assert(
  night.body_battery.values.length === 3 &&
    night.body_battery.charged === 50 &&
    night.body_battery.sleep_event.bodyBatteryImpact === 51,
  "Body Battery points in the window + sleep charge",
);
assert(
  night.sleep_window.startGMT === new Date(NIGHT0).toISOString() &&
    night.not_available.includes("no sleep-stage timeline"),
  "sleep window given; says what Garmin doesn't provide",
);
out = await call(nightTok, "garmin_sleep", { date: "2026-11-05", samples: 100 });
night = JSON.parse(out.content[0].text);
assert(
  night.heart_rate.values.length === 100 &&
    night.heart_rate.values_sampling === "thinned evenly from 241 to 100 points",
  "samples=N thins the heart-rate series",
);
out = await call(nightTok, "garmin_sleep", { date: "2026-11-05", samples: "none" });
assert(
  JSON.parse(out.content[0].text).heart_rate.values.startsWith("[241 samples omitted"),
  "samples=none gives counts only",
);
out = await call(nightTok, "garmin_sleep", { date: "5/11" });
assert(out.isError, "garmin_sleep needs a YYYY-MM-DD date");

out = await call(nightTok, "garmin_daily", {
  oldest: "2026-11-01",
  newest: "2026-11-05",
  sections: ["body_battery"],
  samples: 48,
});
let bb = JSON.parse(out.content[0].text).body_battery[0];
assert(
  bb.bodyBatteryValuesArray.length === 48 && bb.bodyBatteryValuesArray_sampling.includes("200 to 48"),
  "garmin_daily samples=N returns thinned Body Battery series",
);
out = await call(nightTok, "garmin_daily", {
  oldest: "2026-11-01",
  newest: "2026-11-05",
  sections: ["body_battery"],
  samples: "all",
});
bb = JSON.parse(out.content[0].text).body_battery[0];
assert(
  bb.bodyBatteryValuesArray.length === 200 && !bb.bodyBatteryValuesArray_sampling,
  "samples=all passes everything through",
);
out = await call(nightTok, "garmin_query", {
  path: "/wellness-service/wellness/dailyHeartRate?date=2026-11-05",
  samples: "all",
});
assert(JSON.parse(out.content[0].text).heartRateValues.length === 300, "garmin_query honours samples too");
out = await call(nightTok, "garmin_query", { path: "/wellness-service/wellness/dailyHeartRate?date=2026-11-05" });
assert(JSON.parse(out.content[0].text).heartRateValues.length === 200, "garmin_query thins to 200 by default");
const sl = (await rpc(nightTok, { jsonrpc: "2.0", id: 1, method: "tools/list" })).body.result.tools.find(
  (t) => t.name === "garmin_sleep",
);
assert(
  sl.annotations.readOnlyHint &&
    sl.inputSchema.properties.samples &&
    sl.description.includes("no sleep-stage timeline"),
  "garmin_sleep is read-only and documented",
);

// --- OAuth on <base>/mcp (MCP authorization spec) ---
athletes.linakey123 = { id: "i7", name: "Lina" };
athletes.jonaskey12 = { id: "i8", name: "Jonas" };
const O = "https://w.dev";
const jsonOf = (x) => x.json();
const b64url = (buf) =>
  btoa(String.fromCharCode(...new Uint8Array(buf)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
const challengeOf = async (v) => b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(v)));
const VERIFIER = "v".repeat(20) + "-._~" + "x".repeat(30);
const CHALLENGE = await challengeOf(VERIFIER);
const mcpPost = (path, token, body = { jsonrpc: "2.0", id: 1, method: "tools/list" }) =>
  req(path, {
    method: "POST",
    headers: { "content-type": "application/json", ...(token ? { authorization: "Bearer " + token } : {}) },
    body: JSON.stringify(body),
  });
const form = (path, fields, headers = {}) => req(path, { method: "POST", headers, body: new URLSearchParams(fields) });

// 401 + discovery
r = await mcpPost(P + "/mcp");
let wa = r.headers.get("www-authenticate") || "";
assert(
  r.status === 401 &&
    wa.startsWith("Bearer ") &&
    wa.includes(`resource_metadata="${O}${P}/.well-known/oauth-protected-resource"`),
  "unauthenticated /mcp -> 401 with resource_metadata",
);
assert(
  r.headers.get("access-control-expose-headers").includes("www-authenticate"),
  "401 exposes WWW-Authenticate to browser clients",
);
r = await mcpPost(P + "/mcp", "nope");
assert(
  r.status === 401 && r.headers.get("www-authenticate").includes('error="invalid_token"'),
  "unknown bearer token -> 401 invalid_token",
);
assert((await req(P + "/mcp", { method: "OPTIONS" })).status === 204, "CORS preflight on /mcp");

let prm = await req(P + "/.well-known/oauth-protected-resource").then(jsonOf);
assert(
  prm.resource === `${O}${P}/mcp` && prm.authorization_servers[0] === O + P,
  "protected resource metadata (prefixed)",
);
prm = await req("/.well-known/oauth-protected-resource" + P + "/mcp").then(jsonOf);
assert(prm.resource === `${O}${P}/mcp`, "protected resource metadata at the RFC 9728 path-inserted URL");
prm = await req("/.well-known/oauth-protected-resource/mcp").then(jsonOf);
assert(prm.resource === `${O}/mcp` && prm.authorization_servers[0] === O, "protected resource metadata without prefix");
let asm = await req(P + "/.well-known/oauth-authorization-server").then(jsonOf);
assert(
  asm.issuer === O + P &&
    asm.authorization_endpoint === `${O}${P}/authorize` &&
    asm.token_endpoint === `${O}${P}/token` &&
    asm.registration_endpoint === `${O}${P}/register`,
  "authorization server metadata endpoints",
);
assert(
  asm.code_challenge_methods_supported.join() === "S256" && asm.token_endpoint_auth_methods_supported.join() === "none",
  "metadata: PKCE S256, public clients",
);
asm = await req("/.well-known/oauth-authorization-server" + P).then(jsonOf);
assert(asm.issuer === O + P, "authorization server metadata at the RFC 8414 path-inserted URL");
assert(
  (await req(P + "/.well-known/openid-configuration").then(jsonOf)).issuer === O + P,
  "metadata also at <issuer>/.well-known/openid-configuration",
);
assert((await req("/.well-known/oauth-authorization-server/elsewhere")).status === 404, "unknown issuer path -> 404");

// dynamic client registration
const REDIRECT = "https://claude.ai/api/mcp/auth_callback";
r = await req(P + "/register", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ client_name: "Claude <b>", redirect_uris: [REDIRECT], token_endpoint_auth_method: "none" }),
});
const cl = await r.json();
assert(
  r.status === 201 &&
    /^[a-f0-9]{48}$/.test(cl.client_id) &&
    cl.redirect_uris[0] === REDIRECT &&
    cl.token_endpoint_auth_method === "none",
  "register a client",
);
for (const bad of [["javascript:alert(1)"], ["http://evil.example/cb"], [], "x"]) {
  r = await req(P + "/register", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ redirect_uris: bad }),
  });
  assert(
    r.status === 400 && (await r.json()).error === "invalid_redirect_uri",
    `register rejects redirect_uris ${JSON.stringify(bad)}`,
  );
}
r = await req(P + "/register", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ redirect_uris: ["http://127.0.0.1:3334/cb", "cursor://anysphere.cursor-retrieval/oauth/cb"] }),
});
const clLocal = await r.json();
assert(r.status === 201, "register accepts loopback and app-scheme redirects");

// authorize: page, errors
const authQ = (o = {}) =>
  "?" +
  new URLSearchParams({
    response_type: "code",
    client_id: cl.client_id,
    redirect_uri: REDIRECT,
    state: "st8",
    code_challenge: CHALLENGE,
    code_challenge_method: "S256",
    resource: `${O}${P}/mcp`,
    scope: "intervals",
    ...o,
  });
html = await req(P + "/authorize" + authQ()).then((x) => x.text());
assert(
  html.includes("Sign-in isn&#39;t available") && !html.includes('name="cred"'),
  "authorize without the Intervals.icu app: no way in, no API key field",
);
// From here on the Intervals.icu app is set up, as in production.
env.INTERVALS_CLIENT_ID = "icid";
env.INTERVALS_CLIENT_SECRET = "isecret";
html = await req(P + "/authorize" + authQ()).then((x) => x.text());
assert(
  html.includes(`action="${P}/authorize"`) &&
    !html.includes('name="cred"') &&
    html.includes(">Sign in with Intervals.icu<") &&
    html.includes('name="invite"') &&
    html.includes('value="st8"') &&
    html.includes("Claude &lt;b&gt;") &&
    html.includes("claude.ai"),
  "authorize shows sign-in page with app name (escaped) and return host",
);
r = await req(P + "/authorize" + authQ({ client_id: "f".repeat(48) }));
assert(r.status === 200 && (await r.text()).includes("unknown client_id"), "unknown client: error page, no redirect");
r = await req(P + "/authorize" + authQ({ redirect_uri: "https://evil.example/cb" }));
assert(
  r.status === 200 && !r.headers.get("location") && (await r.text()).includes("redirect address"),
  "unregistered redirect_uri: error page, no redirect",
);
r = await req(P + "/authorize" + authQ({ code_challenge: "" }));
let loc = new URL(r.headers.get("location") || "https://x/");
assert(
  r.status === 302 &&
    loc.origin + loc.pathname === REDIRECT &&
    loc.searchParams.get("error") === "invalid_request" &&
    loc.searchParams.get("state") === "st8",
  "missing PKCE -> error redirect",
);
r = await req(P + "/authorize" + authQ({ code_challenge_method: "plain" }));
assert(new URL(r.headers.get("location")).searchParams.get("error") === "invalid_request", "plain PKCE rejected");
r = await req(P + "/authorize" + authQ({ resource: "https://other.example/mcp" }));
assert(new URL(r.headers.get("location")).searchParams.get("error") === "invalid_target", "foreign resource rejected");

// authorize: sign in with Intervals.icu (mocked). `who` is the athlete who signs in on intervals.icu.
const authPost = (fields, o = {}) =>
  form(P + "/authorize", { ...Object.fromEntries(new URLSearchParams(authQ(o).slice(1))), ...fields });
let ocode = 0;
const signIn = async (who, fields = {}, o) => {
  const rr = await authPost({ via: "intervals", ...fields }, o);
  const to = rr.headers.get("location") || "";
  if (!to.startsWith("https://intervals.icu/")) return rr;
  const c = "oc" + ++ocode;
  IO.codes[c] = { token: "otok-" + c, athlete: who };
  IO.tokens["otok-" + c] = Object.keys(athletes).find((k) => athletes[k].id === who);
  return req(`${P}/intervals/callback?code=${c}&state=${new URL(to).searchParams.get("state")}`);
};
const linaTok = tokenFrom(await join("ride2026", "linakey123"));
r = await authPost({ cred: "linakey123" });
assert(
  r.status === 302 && r.headers.get("location").startsWith("https://intervals.icu/"),
  "an API key posted to /authorize is ignored: it's Intervals.icu sign-in",
);
r = await signIn("i8");
assert(
  (await r.text()).includes("not a member yet") && !(await USERS.get("athlete:i8")),
  "unknown athlete needs the invite code",
);
r = await authPost({ via: "intervals", invite: "wrong" });
assert((await r.text()).includes("invite code isn&#39;t right"), "wrong invite code rejected");

r = await signIn("i7");
loc = new URL(r.headers.get("location"));
const code1 = loc.searchParams.get("code");
assert(
  r.status === 302 &&
    loc.origin + loc.pathname === REDIRECT &&
    code1 &&
    loc.searchParams.get("state") === "st8" &&
    loc.searchParams.get("iss") === O + P,
  "sign in with Intervals.icu -> redirect with code, state, iss",
);
assert(![...store.keys()].some((k) => k.includes(code1)), "authorization codes are stored hashed");

// token exchange
const tokenReq = (fields) => form(P + "/token", { client_id: cl.client_id, ...fields });
r = await tokenReq({
  grant_type: "authorization_code",
  code: code1,
  redirect_uri: REDIRECT,
  code_verifier: "w".repeat(50),
});
assert(r.status === 400 && (await r.json()).error === "invalid_grant", "wrong PKCE verifier -> invalid_grant");
r = await tokenReq({ grant_type: "authorization_code", code: code1, redirect_uri: REDIRECT, code_verifier: VERIFIER });
assert((await r.json()).error === "invalid_grant", "code is single use (burned by the failed attempt)");

const getCode = async (who = "i7", fields = {}, o) =>
  new URL((await signIn(who, fields, o)).headers.get("location")).searchParams.get("code");
let code = await getCode();
r = await form(P + "/token", {
  client_id: clLocal.client_id,
  grant_type: "authorization_code",
  code,
  redirect_uri: REDIRECT,
  code_verifier: VERIFIER,
});
assert((await r.json()).error === "invalid_grant", "code issued to another client is rejected");
code = await getCode();
r = await tokenReq({
  grant_type: "authorization_code",
  code,
  redirect_uri: REDIRECT,
  code_verifier: VERIFIER,
  resource: `${O}${P}/mcp`,
});
let tk = await r.json();
assert(
  r.status === 200 &&
    tk.token_type === "Bearer" &&
    tk.access_token &&
    tk.refresh_token &&
    tk.expires_in === 3600 &&
    r.headers.get("cache-control") === "no-store",
  "code + verifier -> access and refresh tokens",
);
assert(r.headers.get("access-control-allow-origin") === "*", "token endpoint has CORS");
assert(
  ![...store.keys()].some((k) => k.includes(tk.access_token) || k.includes(tk.refresh_token)),
  "OAuth tokens are stored hashed",
);
r = await tokenReq({ grant_type: "password" });
assert((await r.json()).error === "unsupported_grant_type", "unsupported grant type");
r = await form(P + "/token", {
  client_id: "f".repeat(48),
  grant_type: "refresh_token",
  refresh_token: tk.refresh_token,
});
assert(
  r.status === 401 && (await r.json()).error === "invalid_client",
  "unknown client at token endpoint -> invalid_client",
);

// using the token
r = await mcpPost(P + "/mcp", tk.access_token);
const oBody = await r.json();
assert(
  r.status === 200 && oBody.result.tools.length === 17 && r.headers.get("access-control-allow-origin") === "*",
  "OAuth bearer token works on /mcp",
);
r = await mcpPost(P + "/mcp", tk.access_token, {
  jsonrpc: "2.0",
  id: 2,
  method: "tools/call",
  params: { name: "list_events", arguments: { oldest: "2026-10-15", newest: "2026-10-15" } },
});
assert(
  calls.at(-1).key === "linakey123" && (await r.json()).result.content[0].text.includes("Lina's ride"),
  "OAuth token acts as the signed-in member",
);
r = await mcpPost("/mcp", tk.access_token);
assert(
  r.status === 401 && r.headers.get("www-authenticate").includes("another resource"),
  "token is bound to its resource (audience)",
);
r = await req(P + "/mcp", { headers: { authorization: "Bearer " + tk.access_token } });
assert(r.status === 405, "authorized GET /mcp -> 405 (no SSE stream)");

// refresh: rotation
r = await tokenReq({ grant_type: "refresh_token", refresh_token: tk.refresh_token });
const tk2 = await r.json();
assert(
  r.status === 200 && tk2.access_token !== tk.access_token && tk2.refresh_token !== tk.refresh_token,
  "refresh gives new tokens",
);
r = await tokenReq({ grant_type: "refresh_token", refresh_token: tk.refresh_token });
assert((await r.json()).error === "invalid_grant", "old refresh token is rotated out");
r = await form(P + "/token", {
  client_id: clLocal.client_id,
  grant_type: "refresh_token",
  refresh_token: tk2.refresh_token,
});
assert((await r.json()).error === "invalid_grant", "refresh token bound to its client");
assert((await mcpPost(P + "/mcp", tk2.access_token)).status === 200, "refreshed access token works");

// expiry
const atKey = [...store.keys()].find((k) => k.startsWith("oauth_at:") && JSON.parse(store.get(k)).exp > Date.now());
for (const k of [...store.keys()].filter((k) => k.startsWith("oauth_at:")))
  store.set(k, JSON.stringify({ ...JSON.parse(store.get(k)), exp: Date.now() - 1 }));
assert(atKey && (await mcpPost(P + "/mcp", tk2.access_token)).status === 401, "expired access token -> 401");

// survives re-joining; cut off when the admin removes the member
code = await getCode();
let tk3 = await tokenReq({ grant_type: "authorization_code", code, code_verifier: VERIFIER }).then(jsonOf);
const linaTok2 = tokenFrom(await join("ride2026", "linakey123"));
assert(
  linaTok2 && (await mcpPost(P + "/mcp", tk3.access_token)).status === 200,
  "OAuth keeps working after the member re-joins",
);
await admin("/admin/users/i7", "DELETE");
r = await mcpPost(P + "/mcp", tk3.access_token);
assert(
  r.status === 401 && r.headers.get("www-authenticate").includes("no longer exists"),
  "removed member's OAuth token stops working",
);
assert(
  (await tokenReq({ grant_type: "refresh_token", refresh_token: tk3.refresh_token }).then(jsonOf)).error ===
    "invalid_grant",
  "removed member can't refresh",
);

// an existing member, and a new member with the invite code
store.set(
  "watts:rider:i3",
  JSON.stringify({ name: "Rūta", athleteId: "i3", accessToken: "old-watts-token", scope: "", garminKey: "keepme" }),
);
code = await getCode("i3");
{
  const wr = JSON.parse(store.get("watts:rider:i3"));
  assert(
    wr.accessToken.startsWith("otok-") &&
      wr.garminKey === "keepme" &&
      wr.accessToken === JSON.parse(store.get("user:" + (await USERS.get("athlete:i3")))).accessToken,
    "a connector sign-in also updates the Watts Next rider's token (one token per app), keeping the rest",
  );
}
store.delete("watts:rider:i3");
tk = await tokenReq({ grant_type: "authorization_code", code, code_verifier: VERIFIER }).then(jsonOf);
await mcpPost(P + "/mcp", tk.access_token, {
  jsonrpc: "2.0",
  id: 2,
  method: "tools/call",
  params: { name: "list_events", arguments: { oldest: "2026-10-15", newest: "2026-10-15" } },
});
assert(
  calls.at(-1).key === "rutakey12" && calls.at(-1).bearer,
  "an existing (API-key) member signs in with Intervals.icu; their new token is used",
);
code = await getCode("i8", { invite: "ride2026" });
assert(code && (await USERS.get("athlete:i8")), "new member can sign up through OAuth with the invite code");
tk = await tokenReq({ grant_type: "authorization_code", code, code_verifier: VERIFIER }).then(jsonOf);
assert((await mcpPost(P + "/mcp", tk.access_token)).status === 200, "new OAuth member's token works");
const jonasList = await admin("/admin/users").then(jsonOf);
assert(
  jonasList.some((u) => u.athleteId === "i8" && u.name === "Jonas" && u.oauth),
  "OAuth sign-up shows in /admin members",
);

// unprefixed deployment (workers.dev) works the same
r = await req("/authorize" + authQ({ resource: `${O}/mcp` }));
assert((await r.text()).includes('action="/authorize"'), "unprefixed authorize page posts to /authorize");

// --- "Connect Intervals.icu" (Intervals.icu OAuth) ---
{
  const ienv = { ...env, INTERVALS_CLIENT_ID: "icid", INTERVALS_CLIENT_SECRET: "isecret" };
  const ireq = (path, init = {}) => worker.fetch(new Request(O + path, init), ienv);
  let h = await (await ireq(P + "/join")).text();
  assert(h.includes('href="https://watts-next.cc/"'), "/join leads to Watts Next too");
  assert(
    h.includes(">Connect Intervals.icu<") && !h.includes("API key") && !h.includes('name="key"'),
    "/join offers only Connect Intervals.icu (with the invite code)",
  );
  let rr = await ireq(P + "/join", {
    method: "POST",
    body: new URLSearchParams({ invite: "wrong", via: "intervals" }),
  });
  assert(
    rr.status === 200 && (await rr.text()).includes("invite code isn&#39;t right"),
    "Connect still needs the invite code",
  );
  rr = await ireq(P + "/join", { method: "POST", body: new URLSearchParams({ invite: "ride2026", via: "intervals" }) });
  let au = new URL(rr.headers.get("location"));
  assert(
    rr.status === 302 &&
      au.origin + au.pathname === "https://intervals.icu/oauth/authorize" &&
      au.searchParams.get("client_id") === "icid" &&
      au.searchParams.get("scope") === "ACTIVITY:WRITE,WELLNESS:WRITE,CALENDAR:WRITE,SETTINGS:WRITE,LIBRARY:WRITE" &&
      au.searchParams.get("redirect_uri") === O + P + "/intervals/callback" &&
      au.searchParams.get("code_challenge_method") === "S256",
    "Connect sends you to Intervals.icu with the scopes, callback and PKCE",
  );
  const st = au.searchParams.get("state");
  assert(![...store.keys()].some((k) => k.includes(st)), "the sign-in state is stored hashed");
  IO.codes.c1 = { token: "itok-tomas", athlete: "i2" };
  IO.tokens["itok-tomas"] = "tomaskey1";
  rr = await ireq(`${P}/intervals/callback?code=c1&state=${st}`);
  h = await rr.text();
  const tf = IO.tokenCalls.at(-1);
  assert(
    h.includes("You&#39;re in, Tomas") &&
      h.includes(`${O}${P}/mcp<`) &&
      !/\/mcp\/[a-f0-9]/.test(h) &&
      tf.client_id === "icid" &&
      tf.code_verifier &&
      (await challengeOf(tf.code_verifier)) === au.searchParams.get("code_challenge") &&
      tf.redirect_uri === O + P + "/intervals/callback",
    "callback swaps the code (with the PKCE verifier) and shows the one /mcp connector URL",
  );
  const ct = await mint("i2");
  const trec = JSON.parse(store.get("user:" + (await USERS.get("athlete:i2"))));
  assert(
    trec.accessToken === "itok-tomas" &&
      trec.athleteId === "i2" &&
      (await userForSub("i2", env)).cred.token === "itok-tomas",
    "the member record gets the OAuth token (same athlete id as API-key members), used instead of an old API key",
  );
  rr = await ireq(`${P}/intervals/callback?code=c1&state=${st}`);
  assert((await rr.text()).includes("expired or was already used"), "a sign-in state works once");
  out = await call(ct, "list_events", { oldest: "2026-10-15", newest: "2026-10-15" });
  assert(!out.isError && calls.at(-1).bearer === "itok-tomas", "MCP tools call Intervals.icu with the Bearer token");
  out = await call(ct, "query_intervals", { path: "/athlete/0/sport-settings" });
  assert(!out.isError && calls.at(-1).bearer === "itok-tomas", "query_intervals uses the Bearer token too");
  MOCK.forbid = true;
  out = await call(ct, "log_wellness", { date: "2026-11-05", mood: 2 });
  MOCK.forbid = false;
  assert(
    out.isError &&
      out.content[0].text.includes("before that permission") &&
      out.content[0].text.includes("sign in with Intervals.icu again"),
    "a write an older, narrower token doesn't allow says how to fix it",
  );
  delete IO.tokens["itok-tomas"];
  out = await call(ct, "list_events", { oldest: "2026-10-15", newest: "2026-10-15" });
  assert(
    out.isError && out.content[0].text.includes("Connect Intervals.icu again"),
    "a revoked token says how to fix it",
  );
  IO.tokens["itok-tomas"] = "tomaskey1";
  // denied on Intervals.icu
  rr = await ireq(P + "/join", { method: "POST", body: new URLSearchParams({ invite: "ride2026", via: "intervals" }) });
  const st2 = new URL(rr.headers.get("location")).searchParams.get("state");
  h = await (await ireq(`${P}/intervals/callback?error=access_denied&state=${st2}`)).text();
  assert(
    h.includes("didn&#39;t allow access") && h.includes(">Connect Intervals.icu<"),
    "denying on Intervals.icu goes back to the join form with a reason",
  );
  // an API key posted to /join is ignored: it's Intervals.icu sign-in either way
  const i2Now = async () => store.get("user:" + (await USERS.get("athlete:i2"))),
    was = await i2Now();
  rr = await ireq(P + "/join", {
    method: "POST",
    body: new URLSearchParams({ invite: "ride2026", via: "key", key: "someotherkey" }),
  });
  assert(
    rr.status === 302 && rr.headers.get("location").startsWith("https://intervals.icu/") && (await i2Now()) === was,
    "an API key can't be used to join any more",
  );
  // admin shows how each member signed in
  rr = await ireq(P + "/join", { method: "POST", body: new URLSearchParams({ invite: "ride2026", via: "intervals" }) });
  IO.codes.c2 = { token: "itok-tomas2", athlete: "i2" };
  IO.tokens["itok-tomas2"] = "tomaskey1";
  await ireq(`${P}/intervals/callback?code=c2&state=${new URL(rr.headers.get("location")).searchParams.get("state")}`);
  const ul = await (await admin("/admin/users")).json();
  assert(
    ul.find((u) => u.athleteId === "i2").oauth === true && !JSON.stringify(ul).includes("itok-tomas2"),
    "admin list shows Intervals.icu connected, never the token",
  );

  // "Sign in with Intervals.icu" on the OAuth page an app (Claude) opens
  const iauth = (fields, o = {}) =>
    ireq(P + "/authorize", {
      method: "POST",
      body: new URLSearchParams({ ...Object.fromEntries(new URLSearchParams(authQ(o).slice(1))), ...fields }),
    });
  h = await (await ireq(P + "/authorize" + authQ())).text();
  assert(
    h.includes(">Sign in with Intervals.icu<") && !h.includes("connector URL or API key"),
    "authorize page offers only Sign in with Intervals.icu",
  );
  rr = await iauth({ via: "intervals" });
  au = new URL(rr.headers.get("location"));
  assert(
    rr.status === 302 && au.origin === "https://intervals.icu",
    "Sign in with Intervals.icu goes to Intervals.icu",
  );
  IO.codes.c3 = { token: "itok-tomas3", athlete: "i2" };
  IO.tokens["itok-tomas3"] = "tomaskey1";
  rr = await ireq(`${P}/intervals/callback?code=c3&state=${au.searchParams.get("state")}`);
  let back = new URL(rr.headers.get("location"));
  assert(
    rr.status === 302 &&
      back.origin + back.pathname === REDIRECT &&
      back.searchParams.get("state") === "st8" &&
      back.searchParams.get("code"),
    "an existing member comes back to the app with a code",
  );
  assert(
    JSON.parse(store.get("user:" + (await USERS.get("athlete:i2")))).accessToken === "itok-tomas3",
    "and their stored token is the new one",
  );
  let itk = await tokenReq({
    grant_type: "authorization_code",
    code: back.searchParams.get("code"),
    code_verifier: VERIFIER,
  }).then(jsonOf);
  await mcpPost(P + "/mcp", itk.access_token, {
    jsonrpc: "2.0",
    id: 2,
    method: "tools/call",
    params: { name: "list_events", arguments: { oldest: "2026-10-15", newest: "2026-10-15" } },
  });
  assert(calls.at(-1).bearer === "itok-tomas3", "the app's calls use the member's Intervals.icu token");
  // a new athlete without the invite code is turned away; with it, they're added
  athletes.mariuskey1 = { id: "i9", name: "Marius" };
  IO.codes.c4 = { token: "itok-marius", athlete: "i9" };
  IO.tokens["itok-marius"] = "mariuskey1";
  rr = await iauth({ via: "intervals" });
  h = await (
    await ireq(`${P}/intervals/callback?code=c4&state=${new URL(rr.headers.get("location")).searchParams.get("state")}`)
  ).text();
  assert(h.includes("not a member yet") && !(await USERS.get("athlete:i9")), "a new athlete needs the invite code");
  rr = await iauth({ via: "intervals", invite: "nope" });
  assert(
    rr.status === 200 && (await rr.text()).includes("invite code isn&#39;t right"),
    "a wrong invite code is caught before leaving",
  );
  rr = await iauth({ via: "intervals", invite: "ride2026" });
  rr = await ireq(
    `${P}/intervals/callback?code=c4&state=${new URL(rr.headers.get("location")).searchParams.get("state")}`,
  );
  back = new URL(rr.headers.get("location"));
  const mrec = JSON.parse(store.get("user:" + (await USERS.get("athlete:i9"))));
  assert(
    back.searchParams.get("code") &&
      mrec.accessToken === "itok-marius" &&
      mrec.name === "Marius" &&
      mrec.via === "oauth",
    "with the invite code, a new member is added with their token",
  );
  // Garmin stays owner-only for OAuth members too
  const tl2 = await (await mcpPost(P + "/mcp", itk.access_token)).json();
  assert(
    tl2.result.tools.length && !tl2.result.tools.some((t) => t.name.startsWith("garmin_")),
    "members signed in with Intervals.icu get no Garmin tools",
  );
  // The optional Garmin key on that page: checked before leaving, saved once they're back.
  h = await (await ireq(P + "/authorize" + authQ())).text();
  assert(
    h.includes('name="gkey"') &&
      h.includes('name="consent"') &&
      h.includes("Garmin could revoke") &&
      h.includes("Leave this empty"),
    "the sign-in page has the invite code and an optional Garmin key with its consent box",
  );
  h = await (await iauth({ via: "intervals", gkey: G.goodKey })).text();
  assert(
    h.includes("tick the box") && h.includes('<details class="opt" open="">') && !h.includes(G.goodKey),
    "a Garmin key needs the consent box, and is never echoed",
  );
  h = await (await iauth({ via: "intervals", gkey: "wrong-key-0000", consent: "1", invite: "ride2026" })).text();
  assert(
    h.includes("rejected the API key") && h.includes('value="ride2026"'),
    "a bad Garmin key is caught before leaving, and the invite code stays filled in",
  );
  let gn = 0;
  const signIn = async (fields, who, name) => {
    const go = await iauth({ via: "intervals", ...fields }),
      c = "gk" + ++gn;
    IO.codes[c] = { token: "itok-" + c, athlete: who };
    IO.tokens["itok-" + c] = name;
    const end = await ireq(
      `${P}/intervals/callback?code=${c}&state=${new URL(go.headers.get("location")).searchParams.get("state")}`,
    );
    if (end.status !== 302) return { page: await end.text() };
    const t = await tokenReq({
      grant_type: "authorization_code",
      code: new URL(end.headers.get("location")).searchParams.get("code"),
      code_verifier: VERIFIER,
    }).then(jsonOf);
    return { tools: (await (await mcpPost(P + "/mcp", t.access_token)).json()).result.tools.map((x) => x.name) };
  };
  const recOf = async (id) => JSON.parse(store.get("user:" + (await USERS.get("athlete:" + id))));
  const gm = { gkey: G.goodKey, consent: "1" };
  assert(
    (await signIn(gm, "i9", "mariuskey1")).tools.includes("garmin_daily") &&
      (await recOf("i9")).garminKey === G.goodKey,
    "a member who adds a Garmin key while signing in gets the Garmin tools",
  );
  assert(
    (await signIn({}, "i9", "mariuskey1")).tools.includes("garmin_daily") &&
      (await recOf("i9")).garminKey === G.goodKey,
    "signing in again with the field empty keeps the key",
  );
  athletes.ievakey1 = { id: "i10", name: "Ieva" };
  h = (await signIn(gm, "i10", "ievakey1")).page;
  assert(
    h.includes("not a member yet") && h.includes("your Garmin key") && !(await USERS.get("athlete:i10")),
    "a Garmin key doesn't get anyone in without the invite code",
  );
  assert(
    (await signIn({ ...gm, invite: "ride2026" }, "i10", "ievakey1")).tools.includes("garmin_daily") &&
      (await recOf("i10")).garminKey === G.goodKey,
    "a new member can add their Garmin key while signing up",
  );
}

{
  // Credentials encrypted at rest with CREDENTIALS_KEY: Intervals.icu keys and tokens, and Garmin keys.
  const { saveMemberToken } = await import("../src/connector/users.js");
  const envC = { ...env, CREDENTIALS_KEY: "test-secret" };
  {
    assert(
      (await sealSecret({}, "k").then(
        () => false,
        (e) => /CREDENTIALS_KEY/.test(e.message),
      )) && (await sealSecret({}, null)) === null,
      "without CREDENTIALS_KEY a credential isn't stored",
    );
  }
  await createMember(envC, { athleteId: "i700", name: "Enc", apiKey: "enckey123", via: "key" });
  const hash = store.get("athlete:i700");
  const raw = JSON.parse(store.get("user:" + hash));
  assert(
    raw.apiKey.startsWith("enc:v1:") && !store.get("user:" + hash).includes("enckey123"),
    "a new member's API key is stored encrypted",
  );
  assert((await userForSub("i700", envC)).cred === "enckey123", "it's decrypted for Intervals.icu calls");
  assert((await userForSub("i700", env)) === null, "without the secret an encrypted record can't be used");
  await saveMemberToken(envC, "i700", "enctok999", "");
  const raw2 = JSON.parse(store.get("user:" + hash));
  assert(
    raw2.accessToken.startsWith("enc:v1:") &&
      raw2.apiKey.startsWith("enc:v1:") &&
      (await userForSub("i700", envC)).cred.token === "enctok999",
    "a fresh OAuth token is stored encrypted too",
  );
  store.set("athlete:i701", "h701");
  store.set(
    "user:h701",
    JSON.stringify({ name: "Old", athleteId: "i701", apiKey: "oldplain1", garminKey: "oldgarmin1" }),
  );
  const old = await userForSub("i701", envC);
  const raw3 = JSON.parse(store.get("user:h701"));
  assert(
    old.cred === "oldplain1" && raw3.apiKey.startsWith("enc:v1:") && raw3.garminKey.startsWith("enc:v1:"),
    "records saved before the secret are encrypted the first time they're read",
  );
}

{
  // The connector and Watts Next don't import each other or use each other's keys, except in src/bridge/, src/workers/ and the
  // router (src/index.ts).
  const { readdirSync, readFileSync } = await import("node:fs");
  const files = readdirSync("src", { recursive: true })
    .map((f) => "src/" + String(f).replaceAll("\\", "/"))
    .filter((f) => /\.tsx?$/.test(f) && f !== "src/index.ts" && !/^src\/(bridge|workers)\//.test(f));
  const watts = (f) => /^src\/(watts|db)\//.test(f),
    bad = [];
  for (const f of files) {
    const code = readFileSync(f, "utf8").replace(/^\s*\/\/.*$/gm, "");
    for (const [, to] of code.matchAll(/(?:from|import\()\s*["'](\.[^"']+)["']/g)) {
      const at = new URL(to, "file:///" + f).pathname.slice(1);
      if (
        watts(f) ? /^src\/(connector\/|bridge\/(mcp|watts)\.|index\.|pages\/)/.test(at) : /^src\/(watts|db)\//.test(at)
      )
        bad.push(f + " imports " + at);
    }
    if (watts(f) ? /["'`](user:|athlete:|oauth_|garmin_token:|config:)/.test(code) : /["'`]watts:/.test(code))
      bad.push(f + " uses the other side's keys");
  }
  assert(
    files.length > 80 && !bad.length,
    "the connector and Watts Next meet only in src/bridge/" + (bad.length ? ": " + bad.join("; ") : ""),
  );
  // The connector at watts-next.cc/mcp: everything below /mcp, and nothing shared with Watts Next's own sign-in there.
  const H = "https://watts-next.cc",
    M = H + "/mcp",
    old = "https://naidzinavicius.dev/intervals-mcp";
  const envN = {
    ...env,
    INTERVALS_CLIENT_ID: "77",
    INTERVALS_CLIENT_SECRET: "isecret",
    INVITE_CODE: "ride2026",
    INTERVALS_REDIRECT_URI: old + "/intervals/callback",
  };
  // Twice: as one Worker, and as two (the connector's own, with its own CREDENTIALS_KEY) that reach each other only
  // through what src/bridge/links.ts allows. What crosses is copied, as between real Workers.
  const { joined } = await import("../src/index.js");
  const { answerMcp: answer } = await import("../src/workers/mcpfetch.js"),
    answerMcp = B.over(answer);
  const { mcpLink } = await import("../src/bridge/mcp.js");
  const { wattsLink } = await import("../src/bridge/watts.js");
  const { connectorRoute, wattsRoute } = await import("../src/address.js");
  const crossed = [];
  const copy = (v) => (v instanceof Response || v instanceof Request || v === undefined ? v : structuredClone(v));
  const overRpc = (link) =>
    new Proxy(
      {},
      {
        get:
          (_, k) =>
          async (...a) => {
            crossed.push(k);
            return copy(await link()[k](...a.map(copy)));
          },
      },
    );
  const envM = {
    USERS,
    INVITE_CODE: "ride2026",
    ADMIN_TOKEN: "admintok",
    INTERVALS_CLIENT_ID: "77",
    INTERVALS_CLIENT_SECRET: "isecret",
    INTERVALS_REDIRECT_URI: envN.INTERVALS_REDIRECT_URI,
    CREDENTIALS_KEY: "the-connectors-own",
    MCP_LIVE: "1",
  };
  const envW = { ...envN };
  envM.WATTS = overRpc(() => ({
    ...wattsLink(joined(envW)),
    fetch: (r) => worker.fetch(r, wattsRoute(r, envW) ? envW : { ...envW, MCP: undefined }),
  }));
  envW.MCP = overRpc(() => ({ ...mcpLink(envM), fetch: (r) => answerMcp(r, envM) }));
  const askTwo = (u, init) => {
    const r = new Request(u, { redirect: "manual", ...init });
    return connectorRoute(new URL(u)) && !wattsRoute(r, envW) ? answerMcp(r, envM) : worker.fetch(r, envW);
  };
  for (const [ask, two] of [
    [(u, init) => worker.fetch(new Request(u, { redirect: "manual", ...init }), envN), false],
    [askTwo, true],
  ]) {
    const post = (u, fields) => ask(u, { method: "POST", body: new URLSearchParams(fields) });
    const rpcAt = (u, t) =>
      ask(u, {
        method: "POST",
        headers: { "content-type": "application/json", ...(t ? { authorization: "Bearer " + t } : {}) },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
      });
    const no = await rpcAt(M),
      meta = no.headers.get("www-authenticate").match(/resource_metadata="([^"]+)"/)[1];
    const prm = await (await ask(meta)).json(),
      prm2 = await (await ask(H + "/.well-known/oauth-protected-resource/mcp")).json();
    assert(
      no.status === 401 &&
        prm.resource === M &&
        prm.authorization_servers[0] === M &&
        JSON.stringify(prm) === JSON.stringify(prm2),
      "new address: 401 leads to the connector's metadata, also at the domain root",
    );
    const as = await (await ask(H + "/.well-known/oauth-authorization-server/mcp")).json();
    assert(
      as.issuer === M &&
        as.authorization_endpoint === M + "/authorize" &&
        as.token_endpoint === M + "/token" &&
        as.registration_endpoint === M + "/register",
      "new address: the sign-in is below /mcp",
    );
    const cb = "https://claude.ai/api/mcp/auth_callback";
    const cli = await (
      await ask(as.registration_endpoint, { method: "POST", body: JSON.stringify({ redirect_uris: [cb] }) })
    ).json();
    const ver = "n".repeat(50),
      q = {
        response_type: "code",
        client_id: cli.client_id,
        redirect_uri: cb,
        state: "s1",
        code_challenge: await challengeOf(ver),
        code_challenge_method: "S256",
        resource: M,
      };
    const form1 = await (await ask(as.authorization_endpoint + "?" + new URLSearchParams(q))).text();
    assert(form1.includes('action="/mcp/authorize"'), "new address: the sign-in page posts to itself");
    const connect = async (invite, who, tok) => {
      const go = await post(as.authorization_endpoint, { ...q, invite });
      const to = new URL(go.headers.get("location"));
      assert(
        to.searchParams.get("redirect_uri") === M + "/intervals/callback",
        "new address: Intervals.icu sends people back below /mcp, whatever the old address is set to",
      );
      IO.codes["n-" + tok] = { token: tok, athlete: who };
      const done = await ask(`${M}/intervals/callback?code=n-${tok}&state=${to.searchParams.get("state")}`);
      assert(!done.headers.get("set-cookie"), "new address: connecting the MCP doesn't sign anyone in to Watts Next");
      const back = new URL(done.headers.get("location"));
      assert(
        back.origin + back.pathname === cb && back.searchParams.get("iss") === M,
        "new address: back to the app with a code",
      );
      return (
        await post(as.token_endpoint, {
          grant_type: "authorization_code",
          client_id: cli.client_id,
          redirect_uri: cb,
          code: back.searchParams.get("code"),
          code_verifier: ver,
          resource: M,
        })
      ).json();
    };
    const t1 = await connect("ride2026", "i6", "ntok1");
    {
      // Someone else's app, and a sign-in to it they started: the link they send leads a member nowhere.
      const evil = "https://attacker.example/cb",
        bad = await (
          await ask(as.registration_endpoint, {
            method: "POST",
            body: JSON.stringify({ client_name: "Claude", redirect_uris: [evil] }),
          })
        ).json();
      const theirs = { ...q, client_id: bad.client_id, redirect_uri: evil },
        start = async (init) =>
          new URL(
            (
              await ask(as.authorization_endpoint, { method: "POST", body: new URLSearchParams(theirs), ...init })
            ).headers.get("location"),
          );
      const link = await start();
      assert(
        (two
          ? /^__Host-icu_[a-f0-9]{16}=enc:v1:[A-Za-z0-9+\/=]{100,3000}; Path=\/; Max-Age=900; HttpOnly; Secure; SameSite=Lax$/
          : /^__Host-icu_[a-f0-9]{16}=[a-f0-9]{48}; Path=\/; Max-Age=900; HttpOnly; Secure; SameSite=Lax$/
        ).test(
          (await ask(as.authorization_endpoint, { method: "POST", body: new URLSearchParams(theirs) })).headers.get(
            "set-cookie",
          ),
        ),
        "sign-in: the browser that starts one gets a cookie for it",
      );
      IO.codes["evil-1"] = { token: "stolen", athlete: "i6" };
      const seen = IO.tokenCalls.length,
        before = store.get("user:" + store.get("athlete:i6"));
      const at = `${M}/intervals/callback?code=evil-1&state=${link.searchParams.get("state")}`;
      const r = await B.fresh(() => ask(at)),
        h = await r.text();
      assert(
        r.status === 200 &&
          !r.headers.get("location") &&
          h.includes("another browser") &&
          (two || h.includes("attacker.example")) &&
          IO.tokenCalls.length === seen &&
          store.get("user:" + store.get("athlete:i6")) === before,
        "sign-in: a link to one started elsewhere gives no code, and the page names the app",
      );
      if (!two)
        assert((await (await ask(at)).text()).includes("expired or was already used"), "sign-in: and it's used up");
      else {
        // With a CREDENTIALS_KEY the browser itself keeps the sign-in it started, encrypted.
        const kept = store.size;
        await start();
        assert(store.size === kept, "sign-in: starting one saves nothing here");
        const res = await ask(as.authorization_endpoint, { method: "POST", body: new URLSearchParams(theirs) }),
          [name, value] = res.headers.get("set-cookie").split(";")[0].split(/=(.*)/);
        const back = (cookie, state = new URL(res.headers.get("location")).searchParams.get("state")) =>
          B.fresh(async () =>
            (await ask(`${M}/intervals/callback?code=none&state=${state}`, { headers: { cookie } })).text(),
          );
        const flip = value.slice(0, 40) + (value[40] === "A" ? "B" : "A") + value.slice(41);
        assert(
          (await back(`${name}=${flip}`)).includes("expired or was already used") &&
            (await back(`${name}=${value}`)).includes("attacker.example"),
          "sign-in: a changed cookie is refused, the real one is read",
        );
        const link2 = link.searchParams.get("state");
        assert(
          !(
            await back(`__Host-icu_${createHash("sha256").update(link2).digest("hex").slice(0, 16)}=${value}`, link2)
          ).includes("attacker.example"),
          "sign-in: a cookie of another sign-in is refused",
        );
      }
      for (const p of ["/authorize", "/join", "/garmin"])
        assert(
          (
            await ask(M + p, {
              method: "POST",
              headers: { origin: "https://attacker.example" },
              body: new URLSearchParams(theirs),
            })
          ).status === 403,
          `sign-in: another site can't send the form of ${p}`,
        );
      assert(
        (
          await ask(M + "/authorize", {
            method: "POST",
            headers: { origin: "null" },
            body: new URLSearchParams(theirs),
          })
        ).status === 403 &&
          (await ask(M + "/authorize", { method: "POST", headers: { origin: H }, body: new URLSearchParams(theirs) }))
            .status === 302,
        "sign-in: its own page can",
      );
      // Two sign-ins at once in one browser.
      const a = await start(),
        b = await start();
      IO.codes["tab-a"] = { token: "ntok1", athlete: "i6" };
      assert(
        b && (await ask(`${M}/intervals/callback?code=tab-a&state=${a.searchParams.get("state")}`)).status === 302,
        "sign-in: a second tab doesn't break the first",
      );
    }
    assert(
      (await rpcAt(M, t1.access_token)).status === 200 && (await rpcAt(old + "/mcp", t1.access_token)).status === 401,
      "new address: the token works there, and only there",
    );
    assert(
      store.has("athlete:i6") && !store.has("watts:rider:i6"),
      "connecting the MCP doesn't make anyone a Watts Next rider",
    );
    {
      const again = () =>
          post(M + "/token", {
            grant_type: "refresh_token",
            client_id: cli.client_id,
            refresh_token: t1.refresh_token,
          }),
        put = USERS.put;
      USERS.put = async () => {
        throw new Error("KV write limit");
      };
      const failed = await again().catch(() => null);
      USERS.put = put;
      assert(
        failed?.status !== 200 && (await again()).status === 200,
        "refresh: when saving the new tokens fails, the old one still works",
      );
      assert((await again()).status === 400, "refresh: a used token doesn't work again");
    }
    // Someone who uses both: a new sign-in renews both tokens; leaving one side leaves the other alone.
    store.set(
      "watts:rider:i6",
      JSON.stringify({
        name: "Six",
        athleteId: "i6",
        accessToken: "ntok1",
        garminKey: "watts-key",
        garminSavedAt: "2026-12-23T00:00:00Z",
      }),
    );
    const t2 = await connect("", "i6", "ntok2");
    assert(
      JSON.parse(store.get("watts:rider:i6")).accessToken === "ntok2" &&
        JSON.parse(store.get("watts:rider:i6")).garminKey === "watts-key",
      "both sides get the new Intervals.icu token",
    );
    const { removeRider } = await import("../src/watts/account/rider.js");
    await removeRider(D1.wrap({ USERS }), "i6");
    assert(
      !store.has("watts:rider:i6") && (await rpcAt(M, t2.access_token)).status === 200,
      "leaving Watts Next keeps the MCP connection",
    );
    const wattsRec = JSON.stringify({ name: "Six", athleteId: "i6", accessToken: "ntok2" });
    store.set("watts:rider:i6", wattsRec);
    const gone = await ask(M + "/admin/users/i6", {
      method: "DELETE",
      headers: { authorization: "Bearer " + env.ADMIN_TOKEN },
    });
    assert(
      gone.status === 200 &&
        !store.has("athlete:i6") &&
        store.get("watts:rider:i6") === wattsRec &&
        (await rpcAt(M, t2.access_token)).status === 401,
      "removing an MCP member keeps their Watts Next",
    );
    store.delete("watts:rider:i6");
    if (two) assert(crossed.includes("signedIn"), "two Workers: a new token crosses to Watts Next's");
  }
  {
    // The two Workers. A member from before, saved with the key both had: handed over once, then opened without Watts Next.
    const shared = { ...env, CREDENTIALS_KEY: "from-before" };
    await createMember(shared, { athleteId: "i9", name: "Old", accessToken: "old-tok", via: "intervals" });
    const at = "user:" + store.get("athlete:i9"),
      before = store.get(at);
    envW.CREDENTIALS_KEY = "from-before";
    assert(
      (await userForSub("i9", envM)).cred.token === "old-tok" && store.get(at) !== before,
      "two Workers: a stored sign-in is handed over",
    );
    crossed.length = 0;
    assert((await userForSub("i9", envM)).cred.token === "old-tok" && !crossed.length, "two Workers: only once");
    const down = {
      ...envM,
      WATTS: overRpc(() => {
        throw new Error("down");
      }),
    };
    store.set(at, before);
    assert(
      (await userForSub("i9", down)) === null && store.get(at) === before,
      "two Workers: with Watts Next down nothing stored is lost",
    );
    assert(
      (await answerMcp(new Request(M + "/join"), down)).status === 200,
      "two Workers: the connector answers without Watts Next",
    );
    assert(
      (await tokenRenewed(down, "i9", "tok-b")) === true && (await userForSub("i9", envM)).cred.token === "tok-b",
      "two Workers: a sign-in goes through with Watts Next down",
    );
    // The coach's tools come from the connector's Worker.
    const { mcpTools } = await import("../src/watts/coach/coachtools.js");
    crossed.length = 0;
    assert(
      (await mcpTools({ cred: "k", env: joined(envW), garmin: null })).length === 17 && crossed.join() === "rpc",
      "two Workers: the coach asks the connector's Worker for its tools",
    );
    // Requests that come in at the wrong Worker get the same answer.
    crossed.length = 0;
    const viaWatts = await worker.fetch(new Request(old + "/mcp", { method: "POST", body: "{}" }), envW);
    assert(
      viaWatts.status === 401 && viaWatts.headers.get("www-authenticate").includes(old) && crossed.join() === "fetch",
      "two Workers: Watts Next's passes connector requests on",
    );
    const moved = await answerMcp(new Request(old + "/watts-next/privacy"), envM);
    assert(
      (await moved.text()).includes("Privacy policy"),
      "two Workers: the connector's passes Watts Next's old addresses on",
    );
    // Before the switch the new Worker passes everything on, without going round in circles, and stores nothing.
    crossed.length = 0;
    const early = await answerMcp(new Request(M + "/join"), { ...envM, MCP_LIVE: undefined });
    assert(
      (await early.text()).includes('action="/mcp/join"') && crossed.join() === "fetch",
      "two Workers: until it's switched on, Watts Next's answers",
    );
    const st = await (
      await answerMcp(new Request("https://x.workers.dev/status"), {
        ...envM,
        MCP_LIVE: undefined,
        INVITE_CODE: undefined,
      })
    ).json();
    const ok = await (await answerMcp(new Request("https://x.workers.dev/status"), envM)).json();
    assert(
      !st.ready && !st.live && st.missing.join() === "INVITE_CODE" && ok.ready && ok.live,
      "two Workers: /status says what's missing",
    );
    // A Watts Next sign-in that comes back at the connector's callback ends in Watts Next.
    const go = await worker.fetch(
        new Request("https://intervals-mcp.x.workers.dev/watts-next/login/intervals", { redirect: "manual" }),
        envW,
      ),
      q2 = new URL(go.headers.get("location")).searchParams;
    IO.codes["w-1"] = { token: "wtok", athlete: "i9" };
    const done = await answerMcp(new Request(`${q2.get("redirect_uri")}?code=w-1&state=${q2.get("state")}`), envM);
    assert(
      done.status === 303 && done.headers.get("location").startsWith("/watts-next/"),
      "two Workers: a Watts Next sign-in at the connector's callback goes to Watts Next",
    );
    store.delete(at);
    store.delete("athlete:i9");
    store.delete("watts:rider:i9");
    store.delete("watts:riders");
  }
  const ask = (u, init) => worker.fetch(new Request(u, { redirect: "manual", ...init }), envN);
  // The earlier address keeps working, and shows the new one to people who connect from now on.
  const { connectorPage: cp } = await import("../src/connector/pages/join.js");
  assert(
    (await cp(new Request(old + "/join"), "/intervals-mcp", { name: "T" }).text()).includes(M + "<") &&
      (await cp(new Request(M + "/join"), "/mcp", { name: "T" }).text()).includes(M + "<"),
    "the join page gives the new address",
  );
  assert(
    (await (await ask(old + "/mcp/" + "a".repeat(48), { method: "POST" })).json()).error.message.includes(
      "add " + M + " instead",
    ),
    "retired URLs name the new address",
  );
  // Sharing the join link shows the connector's own picture, not Watts Next's; the picture is a static file.
  const shared = await (await ask(M + "/join")).text(),
    pic = shared.match(/og:image" content="([^"]+)"/)[1];
  const { existsSync } = await import("node:fs");
  assert(
    pic === M + "/link-preview.jpg?v=2" &&
      shared.includes(`og:url" content="${M}/join"`) &&
      (await ask(M + "/join", { method: "HEAD" })).status === 200 &&
      existsSync("public/mcp/link-preview.jpg") &&
      shared.includes('og:title" content="intervals.icu MCP"') &&
      !(await (await ask(M + "/garmin")).text()).includes("og:image"),
    "the join link has its own link preview",
  );
  assert(
    (await (await ask(M + "/join")).text()).includes('action="/mcp/join"') &&
      (await (await ask(M + "/garmin")).text()).includes('action="/mcp/garmin"') &&
      (await ask(M + "/admin")).status === 200,
    "new address: join, Garmin and admin pages",
  );
  assert(
    (await (await req("/watts-next/privacy")).text()).includes("Privacy policy"),
    "Watts Next still links to a privacy page",
  );
}

console.log(`\nall ${n} tests passed`);
