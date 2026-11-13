// Multi-user remote MCP server (Streamable HTTP, stateless JSON) for Intervals.icu.
// Each person gets a personal connector URL: https://<worker>/mcp/<their token>
// which maps to THEIR Intervals.icu API key, stored in Cloudflare KV.
//
// Works with any MCP client that takes a remote URL: Claude (custom connector), ChatGPT (developer mode app).
//
// Bindings:
//   USERS (KV namespace)  - user records (keyed by sha256(token)) + editable texts (config:guide, config:coach, config:help)
// Secrets:
//   INVITE_CODE  - shared code friends enter on /join (change it to stop new sign-ups)
//   ADMIN_TOKEN  - for /admin (members, editable texts)
// Optional legacy single-user secrets (your original setup keeps working):
//   PATH_TOKEN, INTERVALS_API_KEY

const APP_NAME = "Intervals.icu for Claude & ChatGPT";
const SERVER_INFO = { name: "intervals-icu", title: APP_NAME, version: "2.2.0" };

// Optional path prefix, for serving under e.g. https://naidzinavicius.dev/intervals-mcp via a Worker route.
// Requests with or without the prefix both work, and every link the Worker
// generates keeps the prefix the request came in with, so workers.dev URLs keep working too.
const BASE_PATH = "/intervals-mcp";
// Newest first: initialize answers with the client's version when it's listed, otherwise the first one.
// Transport is stateless Streamable HTTP with plain JSON replies. The spec lets a server answer every POST
// with application/json and refuse GET with 405, so no SSE stream is needed while no tool sends progress
// notifications or asks the client anything mid-call.
const SUPPORTED_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const API_BASE = "https://intervals.icu/api/v1";

const WORKOUT_FORMAT = `Intervals.icu workout text. One step per line starting with "- ", e.g. "- 10m ramp 45-70%", "- 3m 110%", "- 5m 50%". Durations: 30s, 3m, 1h. Power in % of FTP. A repeat block is a header line like "Main Set 4x" followed by its steps. Leave a blank line between blocks. Optional section headers: Warmup, Cooldown. Example:
Warmup
- 10m ramp 45-70%

Main Set 4x
- 3m 110%
- 3m 50%

Cooldown
- 10m ramp 55-40%`;

// AI instructions: how to turn a photo of a workout (often a gym whiteboard, often in Lithuanian) into a workout.
// Sent both as server instructions and inside the create_workout description, so it works
// even in clients that ignore server instructions. Editable in /admin (stored in KV as config:guide);
// this is the default used when nothing is stored.
const DEFAULT_GUIDE = `Typical use: the user sends a photo of a workout (gym whiteboard, notes, screenshot) and wants it on their calendar.
1. Transcribe every line. Lithuanian shorthand: lengvai = easy; WU = warm-up; T = rest between reps ("4 x 3 min Z5, T 3 min" = 4 reps of 3 min at Z5 with 3 min easy between); Z1-Z6 = power zones. If a line is unreadable or ambiguous, ask about that line only.
2. Power as % FTP: easy/Z1 = 50%, Z2 = 65%, Z3 = 82%, Z4 = 97%, Z5 = 110%, Z6 = 130%. Warm-up = ramp 45-70%. A zone range like "Z2-Z5" = ramp 65-110%. "N x M min" with rest = repeat block. Final easy block = cooldown ramp 55-40%.
3. Strength sessions (e.g. pull-ups, squats, plank): type = WeightTraining, each exercise with sets/reps as a plain line in the description.
4. BEFORE calling create_workout, show the user the workout text, total duration and date (default: today in the user's time zone) and wait for their yes.
5. After saving, call list_events for that date to confirm, then reply in one line with the date, name and duration.`;

// AI instructions for reading training data and suggesting workouts. Editable in /admin (KV config:coach);
// this is the default used when nothing is stored. Sent as server instructions and inside the
// get_training_overview description.
const DEFAULT_COACH = `Reading training data and suggesting workouts:
1. Start with get_training_overview, passing today as the user's local date (default 14 days). It returns FTP and zones, recent activities, the fitness/fatigue/form trend and the next 7 days of planned workouts. Dig deeper with list_activities (summary = "weekly" for anything longer than ~3 months), get_activity (one session: zones, intervals, all fields) and get_wellness (every daily value incl. HRV, sleep, VO2max). For anything else (power curves, second-by-second streams, a single raw record) use query_intervals. If garmin_* tools are available, use garmin_daily for stress, Body Battery and Garmin's own sleep/HRV figures, which Intervals.icu doesn't have, and garmin_sleep for one night's minute-by-minute detail (sleep stages, stress, HR, Body Battery). Prefer one well-chosen call over many.
2. How to read the numbers: fitness = CTL (42-day load), fatigue = ATL (7-day load), form = CTL - ATL. Form above +5 is fresh; -10 to -30 is a normal productive training block; below about -30 is heavily loaded. Ramp rate above about 7 per week is aggressive. Intensity factor (IF = NP / FTP) >= 0.85 is a hard day, below 0.75 easy. Decoupling under 5% on a long steady interval means good aerobic durability. Falling HRV, rising resting HR, short sleep or low readiness argue for an easier day.
3. Common questions: "how were my last 2 weeks" = overview, then summarise volume, load, hard days and the direction of fitness/form; "how has my fitness changed since X" = get_wellness for the range (CTL at start, peak, now) plus weekly list_activities to explain why; "how did yesterday's intervals go" = list_activities to find the id, then get_activity and compare reps (power fade, HR drift); "compare this month to last" = weekly list_activities over both. Quote the actual numbers and keep it to a few bullets unless asked for more.
4. Suggesting: avoid two hard days in a row, keep about 80% of time easy (Z1-Z2), choose recovery (30-45 min Z1) or endurance (Z2) when form is very low, ramp is high or wellness is poor, and only schedule a quality session (threshold, sweet spot, VO2max) when form is neutral or better and the last hard day was 48h+ ago. Respect workouts already planned; don't put a hard day before a planned key session or race. Give targets as % FTP using the athlete's FTP.
5. Explain each suggestion in a sentence with its numbers (e.g. "form -24, 3 hard days this week, so an easy 60 min Z2"). Only save it with create_workout after the user says yes, using the workout text format.
This is training guidance, not medical advice; if the user mentions pain, illness or injury, suggest rest and a professional.`;

const DATE_PROP = { type: "string", description: "YYYY-MM-DD" };
const READ_ONLY = { readOnlyHint: true };

const buildTools = (guide, coach) => [
  {
    name: "create_workout",
    description:
      "Add (or replace) a planned workout on the user's Intervals.icu calendar. One workout per date and slot: calling again for the same date and slot replaces it. It then syncs to Zwift/Garmin/Wahoo if connected in Intervals.icu.\n\n" +
      guide,
    inputSchema: {
      type: "object",
      properties: {
        date: { type: "string", description: "Local date, YYYY-MM-DD" },
        name: { type: "string", description: "Short workout title, e.g. '4x3 Z5'" },
        description: { type: "string", description: WORKOUT_FORMAT },
        type: {
          type: "string",
          enum: ["Ride", "VirtualRide", "Run", "Swim", "WeightTraining"],
          default: "Ride",
        },
        slot: {
          type: "integer",
          description: "Use 2, 3... only to add a second workout on the same date. Default 1.",
          default: 1,
        },
      },
      required: ["date", "name", "description"],
    },
  },
  {
    name: "get_training_overview",
    description:
      "One-call snapshot for suggesting workouts: athlete FTP/zones, activities in the last N days, the fitness (CTL) / fatigue (ATL) / form trend over the last 6 weeks, and planned workouts for the next 7 days.\n\n" +
      coach,
    inputSchema: {
      type: "object",
      properties: {
        days: { type: "integer", description: "How many days of activities to include (1-90). Default 14.", default: 14 },
        today: { type: "string", description: "Today's date in the user's time zone, YYYY-MM-DD. Defaults to the server's UTC date." },
      },
    },
    annotations: READ_ONLY,
  },
  {
    name: "get_athlete",
    description: "The athlete's profile and per-sport settings: FTP (indoor and outdoor), LTHR, max HR, power and HR zones, threshold pace.",
    inputSchema: { type: "object", properties: {} },
    annotations: READ_ONLY,
  },
  {
    name: "list_activities",
    description:
      "Completed activities between two dates (inclusive). summary = \"list\" gives one line per activity (date, type, name, time, distance, load, intensity, power, HR, RPE); use it for up to ~3 months. summary = \"weekly\" gives one line per week (sessions, hours, distance, load, hours by sport); use it for longer history, up to 3 years. Each list line ends with the activity id for get_activity.",
    inputSchema: {
      type: "object",
      properties: {
        oldest: DATE_PROP,
        newest: DATE_PROP,
        summary: { type: "string", enum: ["list", "weekly"], default: "list" },
        type: { type: "string", description: "Optional filter, e.g. Ride, VirtualRide, Run, WeightTraining. Rides include virtual rides." },
      },
      required: ["oldest", "newest"],
    },
    annotations: READ_ONLY,
  },
  {
    name: "get_activity",
    description: "One activity in detail: summary, description and notes, time in each power and HR zone, its intervals (work/recovery laps with duration, power, HR, cadence, zone), and every other field Intervals.icu stores for it (device, training effect, calories, temperature, etc.).",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string", description: "Activity id from list_activities, e.g. i12345678" } },
      required: ["id"],
    },
    annotations: READ_ONLY,
  },
  {
    name: "get_wellness",
    description:
      "Daily wellness and load between two dates (inclusive, up to 1 year): fitness (CTL), fatigue (ATL), form (CTL - ATL), ramp rate, plus every other wellness value recorded that day, e.g. HRV, resting HR, sleep, weight, readiness, VO2max, SpO2, respiration, steps, body fat, blood pressure, stress, soreness, mood, motivation, notes. Values synced from Garmin appear here.",
    inputSchema: {
      type: "object",
      properties: { oldest: DATE_PROP, newest: DATE_PROP },
      required: ["oldest", "newest"],
    },
    annotations: READ_ONLY,
  },
  {
    name: "query_intervals",
    description:
      "Read-only escape hatch: GET any Intervals.icu API path for the user's own data and return the raw JSON (truncated to about 60,000 characters). Use it for data the other tools don't cover. Paths must start with /athlete/0 or /activity/<id>. Useful examples: /athlete/0/wellness/2026-11-05 (one day, all fields); /athlete/0/activities?oldest=2026-10-01&newest=2026-10-31 (all activity fields); /activity/i12345678 (all fields); /activity/i12345678/streams?types=watts,heartrate,cadence (second-by-second data, large: prefer short activities); /athlete/0/activity-power-curves?oldest=2026-01-01&newest=2026-11-05&type=Ride (best power per activity); /athlete/0/sport-settings; /athlete/0/gear. Prefer the specific tools when they cover the question.",
    inputSchema: {
      type: "object",
      properties: { path: { type: "string", description: "API path with optional query string, e.g. /athlete/0/wellness/2026-11-05" } },
      required: ["path"],
    },
    annotations: READ_ONLY,
  },
  {
    name: "list_events",
    description: "Planned events on the user's Intervals.icu calendar between two dates (inclusive): workouts, notes, races. Each line ends with the event id, used by update_workout and delete_workout. Use to verify a workout landed or to see what is already planned.",
    inputSchema: {
      type: "object",
      properties: { oldest: DATE_PROP, newest: DATE_PROP },
      required: ["oldest", "newest"],
    },
    annotations: READ_ONLY,
  },
  {
    name: "update_workout",
    description:
      "Change a planned workout on the user's calendar: move it to another date, rename it, change its steps, or change its type. Only planned workouts (category WORKOUT) can be changed, not notes or races. Get the id from list_events. Only pass the fields that change. BEFORE calling, show the user exactly what will change (old -> new) and wait for their yes. Changed steps use the same workout text format as create_workout.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "Event id from list_events, e.g. 12345678" },
        date: { type: "string", description: "New local date, YYYY-MM-DD" },
        name: { type: "string", description: "New title" },
        description: { type: "string", description: "New workout text (replaces all steps). " + WORKOUT_FORMAT },
        type: { type: "string", enum: ["Ride", "VirtualRide", "Run", "Swim", "WeightTraining"] },
      },
      required: ["id"],
    },
    annotations: { destructiveHint: true, idempotentHint: true },
  },
  {
    name: "delete_workout",
    description:
      "Delete a planned workout from the user's calendar (also removes it from Zwift/Garmin/Wahoo on the next sync). Only planned workouts (category WORKOUT) can be deleted, not notes, races or completed activities. Get the id from list_events. BEFORE calling, name the workout and date to the user and wait for their yes.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string", description: "Event id from list_events, e.g. 12345678" } },
      required: ["id"],
    },
    annotations: { destructiveHint: true, idempotentHint: true },
  },
];

// ---------- editable texts (KV with code defaults) ----------

const CONFIG_KEYS = { guide: "config:guide", coach: "config:coach", help: "config:help" };
const configDefault = (name) => (name === "guide" ? DEFAULT_GUIDE : name === "coach" ? DEFAULT_COACH : DEFAULT_HELP);
const CONFIG_MAX = 20000;

async function getConfig(env, name) {
  const fallback = configDefault(name);
  if (!env.USERS) return fallback;
  try {
    const v = await env.USERS.get(CONFIG_KEYS[name]);
    return v && v.trim() ? v : fallback;
  } catch {
    return fallback;
  }
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// ---------- helpers ----------

async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function randomToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function timingSafeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

async function intervals(apiKey, path, init = {}) {
  const res = await fetch(API_BASE + path, {
    ...init,
    headers: {
      Authorization: "Basic " + btoa("API_KEY:" + apiKey),
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Intervals.icu ${res.status}: ${text.slice(0, 500)}`);
  return text ? JSON.parse(text) : null;
}

// Resolve a URL token to a user record { name, apiKey } or null.
async function resolveUser(token, env) {
  if (env.PATH_TOKEN && env.INTERVALS_API_KEY && timingSafeEqual(token, env.PATH_TOKEN)) {
    return { name: "owner", athleteId: null, apiKey: env.INTERVALS_API_KEY };
  }
  if (!env.USERS || !/^[a-f0-9]{48}$/.test(token)) return null;
  const rec = await env.USERS.get("user:" + (await sha256(token)), "json");
  return rec && rec.apiKey ? rec : null;
}

// ---------- Garmin Connect Personal API (per member, added at /garmin) ----------
// Each member can add their own Personal API key at /garmin; only their own connector gets the Garmin tools.

const GARMIN_BASE = "https://personal.connectapi.garmin.com";
const garminTokenKey = (athleteId) => "garmin_token:" + athleteId; // { token, exp, forKey }

const userKey = (user) => (user.athleteId ? String(user.athleteId) : "owner");
const garminFor = (user) => (user.garminKey ? { apiKey: user.garminKey, athleteId: userKey(user), savedAt: user.garminSavedAt } : null);

function jwtExp(tok) {
  try {
    const p = JSON.parse(atob(tok.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return typeof p.exp === "number" ? p.exp * 1000 : null;
  } catch {
    return null;
  }
}

async function garminExchange(apiKey) {
  const res = await fetch(GARMIN_BASE + "/personalapitoken-service/personal-api/personal-api-key/token", {
    method: "POST",
    headers: { Authorization: "ApiKey " + apiKey, Accept: "application/json, text/plain, */*" },
  });
  const text = await res.text();
  if (res.status === 401 || res.status === 403) {
    throw new Error("Garmin rejected the API key (wrong, expired or revoked). Create a new one in Garmin Connect and add it at /garmin.");
  }
  if (!res.ok) throw new Error(`Garmin token request failed (${res.status}): ${text.slice(0, 200)}`);
  let token = text.trim();
  try {
    const j = JSON.parse(text);
    token = typeof j === "string" ? j : j.access_token || j.accessToken || j.token || j.jwt || "";
  } catch {}
  token = String(token).replace(/^"|"$/g, "");
  if (!token) throw new Error("Garmin returned no access token.");
  return { token, exp: jwtExp(token) || Date.now() + 23 * 3600e3 };
}

async function garminToken(env, g, force = false) {
  if (!force) {
    const c = await env.USERS.get(garminTokenKey(g.athleteId), "json");
    if (c && c.token && c.forKey === g.savedAt && c.exp - Date.now() > 10 * 60e3) return c.token;
  }
  const t = await garminExchange(g.apiKey);
  await env.USERS.put(garminTokenKey(g.athleteId), JSON.stringify({ ...t, forKey: g.savedAt }));
  return t.token;
}

async function garminGet(env, g, path) {
  const get = (token, accept = "application/json") => fetch(GARMIN_BASE + path, { headers: { Authorization: "Bearer " + token, Accept: accept } });
  let res = await get(await garminToken(env, g));
  if (res.status === 401) res = await get(await garminToken(env, g, true));
  if (res.status === 406) res = await get(await garminToken(env, g), "*/*");
  const text = await res.text();
  if (res.status === 404) {
    throw new Error(`Garmin has no data at ${path} (404). Some data, e.g. VO2max, training readiness and training status, isn't in the Personal API.`);
  }
  if (!res.ok) throw new Error(`Garmin ${res.status}: ${text.slice(0, 300)}`);
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

// Drop empty values and round long decimals. Long arrays (time series such as stress, Body Battery, HR or sleep
// stages) follow the samples setting: "none" replaces them with a count, a number thins them evenly to that many
// points (first and last kept), "all" passes them through. A thinned array gets a sibling "<key>_sampling" note.
function parseSamples(v, dflt) {
  if (v === "all" || v === "none") return v;
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? Math.min(5000, Math.max(10, n)) : dflt;
}

function thin(arr, max) {
  if (arr.length <= max) return arr;
  const out = [];
  for (let i = 0; i < max; i++) out.push(arr[Math.round((i * (arr.length - 1)) / (max - 1))]);
  return out;
}

const LONG = 60;
function compact(v, samples = "none") {
  if (v == null || v === "") return undefined;
  if (Array.isArray(v)) {
    if (v.length > LONG && samples === "none") return `[${v.length} samples omitted; ask with samples = a number or "all" to get them]`;
    const src = v.length > LONG && typeof samples === "number" ? thin(v, samples) : v;
    const arr = src.map((x) => compact(x, samples)).filter((x) => x !== undefined);
    return arr.length ? arr : undefined;
  }
  if (typeof v === "object") {
    const o = {};
    for (const [k, x] of Object.entries(v)) {
      const c = compact(x, samples);
      if (c === undefined) continue;
      o[k] = c;
      if (Array.isArray(x) && Array.isArray(c) && typeof samples === "number" && x.length > LONG && x.length > samples) {
        o[k + "_sampling"] = `thinned evenly from ${x.length} to ${c.length} points`;
      }
    }
    return Object.keys(o).length ? o : undefined;
  }
  if (typeof v === "number" && !Number.isInteger(v)) return Math.round(v * 100) / 100;
  return v;
}

const OUT_MAX = 60000;
const clip = (s) =>
  s.length > OUT_MAX ? s.slice(0, OUT_MAX) + `\n…(truncated: ${s.length} characters in total; narrow the date range or ask for fewer samples)` : s;
const garminText = (obj, samples = "none") => clip(typeof obj === "string" ? obj : JSON.stringify(compact(obj, samples) ?? {}));

const SAMPLES_PROP = (dflt) => ({
  description: `Long time series (stress, Body Battery, HR, sleep stages, etc.): "none" = just a count, a number = thinned evenly to that many points, "all" = everything (can be cut off past ~60,000 characters). Default ${JSON.stringify(dflt)}.`,
  anyOf: [{ type: "string", enum: ["none", "all"] }, { type: "integer", minimum: 10, maximum: 5000 }],
});

const GARMIN_TOOLS = [
  {
    name: "garmin_daily",
    description:
      "Garmin Connect daily health data for a date range (up to 28 days), straight from Garmin: daily summary (steps, calories, intensity minutes, resting HR, stress and Body Battery figures), stress, Body Battery, sleep totals and overnight HRV. Use it for what Intervals.icu doesn't have, above all stress and Body Battery. Returns Garmin's own JSON, trimmed. sections picks a subset. For one night's minute-by-minute detail use garmin_sleep.",
    inputSchema: {
      type: "object",
      properties: {
        oldest: DATE_PROP,
        newest: DATE_PROP,
        sections: { type: "array", items: { type: "string", enum: ["summary", "stress", "body_battery", "sleep", "hrv"] }, description: "Default: all" },
        samples: SAMPLES_PROP("none"),
      },
      required: ["oldest", "newest"],
    },
    annotations: READ_ONLY,
  },
  {
    name: "garmin_sleep",
    description:
      "One night from Garmin (the date is the morning you woke up), combining: the night's totals and scores (deep/light/REM/awake minutes, sleep score and its parts, SpO2, respiration, average sleep stress, sleep need), heart rate across the sleep window ([timestamp ms, bpm], about every 2 minutes), and Body Battery across the night ([timestamp ms, level] points plus the sleep charge). Garmin's Personal API has no sleep-stage timeline and no stress timeline, so a true hypnogram or a stress curve isn't possible; chart heart rate and Body Battery over the night instead and use the stage totals.",
    inputSchema: { type: "object", properties: { date: DATE_PROP, samples: SAMPLES_PROP(500) }, required: ["date"] },
    annotations: READ_ONLY,
  },
  {
    name: "garmin_activities",
    description: "Activities from Garmin Connect between two dates (Garmin's own summaries: training effect, training load, HR zones, etc.). Each item has an activityId for garmin_activity.",
    inputSchema: {
      type: "object",
      properties: {
        oldest: DATE_PROP,
        newest: DATE_PROP,
        limit: { type: "integer", description: "1-100, default 20", default: 20 },
      },
      required: ["oldest", "newest"],
    },
    annotations: READ_ONLY,
  },
  {
    name: "garmin_activity",
    description: "One Garmin Connect activity in detail, by Garmin activityId.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string", description: "Garmin activityId (numbers)" }, samples: SAMPLES_PROP(200) },
      required: ["id"],
    },
    annotations: READ_ONLY,
  },
  {
    name: "garmin_query",
    description:
      "Read-only: GET any Garmin Connect Personal API path and return trimmed JSON. Paths look like /<name>-service/..., e.g. /wellness-service/wellness/dailyHeartRate?date=2026-11-05, /fitnessage-service/fitnessage/v2/2026-11-05, /biometric-service/heartRateZones/v2, /usersummary-service/stats/steps/daily/2026-11-01/2026-11-05, /wellness-service/wellness/daily/spo2acclimation/2026-11-05. File downloads are not allowed.",
    inputSchema: { type: "object", properties: { path: { type: "string" }, samples: SAMPLES_PROP(200) }, required: ["path"] },
    annotations: READ_ONLY,
  },
];

async function callGarminTool(name, args, env, g) {
  if (name === "garmin_daily") {
    const { oldest, newest } = args;
    checkRange(oldest, newest, 27);
    const want = Array.isArray(args.sections) && args.sections.length ? args.sections : ["summary", "stress", "body_battery", "sleep", "hrv"];
    const paths = {
      summary: `/usersummary-service/v2/dailysummaries?startDate=${oldest}&endDate=${newest}`,
      stress: `/usersummary-service/stats/stress/daily/${oldest}/${newest}`,
      body_battery: `/wellness-service/wellness/bodyBattery/reports/daily?startDate=${oldest}&endDate=${newest}`,
      sleep: `/sleep-service/sleep/dailySleepSummariesByDate?startDate=${oldest}&endDate=${newest}`,
      hrv: `/hrv-service/hrv/daily/${oldest}/${newest}`,
    };
    const out = {};
    await Promise.all(
      want.filter((k) => paths[k]).map(async (k) => {
        try {
          out[k] = await garminGet(env, g, paths[k]);
        } catch (e) {
          if (/rejected the API key/.test(e.message)) throw e;
          out[k] = { error: e.message };
        }
      })
    );
    return garminText(out, parseSamples(args.samples, "none"));
  }
  if (name === "garmin_sleep") {
    const date = String(args.date || "");
    if (!DATE_RE.test(date)) throw new Error("date must be YYYY-MM-DD (the morning you woke up)");
    const soft = (p) =>
      garminGet(env, g, p).catch((e) => {
        if (/rejected the API key/.test(e.message)) throw e;
        return { error: e.message };
      });
    const [sleep, hr, bb] = await Promise.all([
      soft(`/sleep-service/sleep/dailySleep?date=${date}`),
      soft(`/wellness-service/wellness/dailyHeartRate?date=${date}`),
      soft(`/wellness-service/wellness/bodyBattery/reports/daily?startDate=${date}&endDate=${date}`),
    ]);
    const s0 = num(sleep?.sleepStartTimestampGMT), s1 = num(sleep?.sleepEndTimestampGMT);
    const inNight = (row) => Array.isArray(row) && (s0 == null || s1 == null || (row[0] >= s0 && row[0] <= s1));
    const hrValues = Array.isArray(hr?.heartRateValues) ? hr.heartRateValues.filter(inNight) : null;
    const bbDay = Array.isArray(bb) ? bb[0] : bb;
    const out = {
      sleep,
      sleep_window: s0 != null && s1 != null ? { startGMT: new Date(s0).toISOString(), endGMT: new Date(s1).toISOString() } : undefined,
      heart_rate: hr?.error ? hr : { values: hrValues, columns: ["timestamp_ms", "bpm"], min: hr?.minHeartRate, max: hr?.maxHeartRate, resting: hr?.restingHeartRate },
      body_battery: bbDay?.error
        ? bbDay
        : {
            values: Array.isArray(bbDay?.bodyBatteryValuesArray) ? bbDay.bodyBatteryValuesArray.filter(inNight) : undefined,
            columns: ["timestamp_ms", "level"],
            charged: bbDay?.charged,
            drained: bbDay?.drained,
            sleep_event: Array.isArray(bbDay?.bodyBatteryActivityEvent) ? bbDay.bodyBatteryActivityEvent.find((e) => e.eventType === "SLEEP") : undefined,
          },
      not_available: "Garmin's Personal API has no sleep-stage timeline or stress timeline; use the stage totals and avgSleepStress in sleep.",
    };
    return garminText(out, parseSamples(args.samples, 500));
  }
  if (name === "garmin_activities") {
    const { oldest, newest } = args;
    checkRange(oldest, newest, 366);
    const limit = Math.min(100, Math.max(1, parseInt(args.limit ?? 20, 10) || 20));
    return garminText(await garminGet(env, g, `/activitylist-service/activities/search/activities?start=0&limit=${limit}&startDate=${oldest}&endDate=${newest}`));
  }
  if (name === "garmin_activity") {
    const id = String(args.id ?? "").trim();
    if (!/^\d{1,20}$/.test(id)) throw new Error("id must be a numeric Garmin activityId");
    return garminText(await garminGet(env, g, `/activity-service/activity/${id}`), parseSamples(args.samples, 200));
  }
  if (name === "garmin_query") {
    let path = String(args.path || "").trim().replace(/^https?:\/\/personal\.connectapi\.garmin\.com/, "");
    if (!path.startsWith("/")) path = "/" + path;
    const SAFE = /^\/[a-z0-9]+(-[a-z0-9]+)*-service(\/[A-Za-z0-9_.-]+)+\/?(\?[A-Za-z0-9_.,:%=&+-]*)?$/;
    if (!SAFE.test(path) || path.includes("..") || /^\/(download|upload|personalapitoken)-service/.test(path)) {
      throw new Error("path must be a Garmin API path like /wellness-service/wellness/dailyHeartRate?date=2026-11-05 (no file downloads)");
    }
    return garminText(await garminGet(env, g, path), parseSamples(args.samples, 200));
  }
  throw Object.assign(new Error(`Unknown tool: ${name}`), { code: -32602 });
}

// ---------- MCP ----------

// ---------- reading training data ----------

const DAY_MS = 864e5;
const isoDay = (d) => new Date(d).toISOString().slice(0, 10);
const addDays = (day, n) => isoDay(Date.parse(day + "T00:00:00Z") + n * DAY_MS);
const daysBetween = (a, b) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / DAY_MS);

function checkRange(oldest, newest, maxDays) {
  if (!DATE_RE.test(oldest || "") || !DATE_RE.test(newest || "")) throw new Error("dates must be YYYY-MM-DD");
  const span = daysBetween(oldest, newest);
  if (span < 0) throw new Error("oldest must be on or before newest");
  if (span > maxDays) throw new Error(`range too long (max ${maxDays} days)`);
}

const num = (v) => (typeof v === "number" && isFinite(v) ? v : null);
const r0 = (v) => (num(v) == null ? null : Math.round(v));
const r1 = (v) => (num(v) == null ? null : Math.round(v * 10) / 10);
const r2 = (v) => (num(v) == null ? null : Math.round(v * 100) / 100);
const hm = (secs) => {
  if (num(secs) == null) return null;
  const m = Math.round(secs / 60);
  return m >= 60 ? `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}` : `${m}m`;
};
// Join "label value" parts, skipping missing values.
const parts = (...items) => items.filter(([, v]) => v != null && v !== "").map(([k, v]) => (k ? `${k} ${v}` : v)).join(" · ");
const isRide = (t) => /Ride$/.test(t || "");
const typeMatches = (want, t) => !want || t === want || (want === "Ride" && isRide(t));

// Intensity factor: Intervals.icu reports icu_intensity as a percentage (e.g. 85.3); show it as IF 0.85.
const ifOf = (a) => (num(a.icu_intensity) == null ? null : r2(a.icu_intensity > 3 ? a.icu_intensity / 100 : a.icu_intensity));

function activityLine(a) {
  const km = num(a.distance) ? r1(a.distance / 1000) : null;
  return parts(
    ["", (a.start_date_local || "").slice(0, 10)],
    ["", a.type],
    ["", a.name ? `"${a.name}"` : null],
    ["", hm(a.moving_time)],
    ["", km ? `${km} km` : null],
    ["", r0(a.total_elevation_gain) ? `${r0(a.total_elevation_gain)} m up` : null],
    ["load", r0(a.icu_training_load)],
    ["IF", ifOf(a)],
    ["avg", r0(a.icu_average_watts) ? `${r0(a.icu_average_watts)} W` : null],
    ["NP", r0(a.icu_weighted_avg_watts) ? `${r0(a.icu_weighted_avg_watts)} W` : null],
    ["FTP", r0(a.icu_ftp)],
    ["HR", r0(a.average_heartrate) ? `${r0(a.average_heartrate)}/${r0(a.max_heartrate) ?? "?"}` : null],
    ["RPE", a.icu_rpe ?? a.rpe ?? null],
    ["", a.trainer ? "indoor" : null],
    ["", a.race ? "race" : null],
    ["id", a.id]
  );
}

function weeklySummary(acts) {
  const weeks = new Map();
  for (const a of acts) {
    const day = (a.start_date_local || "").slice(0, 10);
    if (!DATE_RE.test(day)) continue;
    const dow = (new Date(day + "T00:00:00Z").getUTCDay() + 6) % 7; // Monday = 0
    const monday = addDays(day, -dow);
    const w = weeks.get(monday) || { n: 0, secs: 0, m: 0, load: 0, byType: {} };
    w.n++;
    w.secs += num(a.moving_time) || 0;
    w.m += num(a.distance) || 0;
    w.load += num(a.icu_training_load) || 0;
    const t = a.type || "Other";
    w.byType[t] = (w.byType[t] || 0) + (num(a.moving_time) || 0);
    weeks.set(monday, w);
  }
  return [...weeks.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([monday, w]) =>
      parts(
        ["week of", monday],
        ["", `${w.n} sessions`],
        ["", hm(w.secs)],
        ["", w.m ? `${r0(w.m / 1000)} km` : null],
        ["load", r0(w.load)],
        ["", Object.entries(w.byType).sort((a, b) => b[1] - a[1]).map(([t, secs]) => `${t} ${hm(secs)}`).join(", ")]
      )
    )
    .join("\n");
}

// Every other non-empty scalar field of a record, as "key value", for "show me everything" questions.
const NOISE_KEY = /(^id$|_id$|^updated$|^created$|sync|oauth|^file_|_url$|^timezone$|^analyzed$|^temp[A-Z]|^locked$|^deleted$|^source$|^external_id$|^strava_id$)/;
function otherFields(obj, used) {
  return Object.entries(obj || {})
    .filter(([k, v]) => !used.has(k) && !NOISE_KEY.test(k) && v != null && v !== "" && v !== false && (typeof v !== "object"))
    .map(([k, v]) => `${k} ${typeof v === "number" ? (Number.isInteger(v) ? v : r2(v)) : typeof v === "string" ? v.slice(0, 80) : v}`)
    .join(" · ");
}

const WELLNESS_USED = new Set(["id", "ctl", "atl", "rampRate", "hrv", "restingHR", "sleepSecs", "sleepScore", "readiness", "weight", "soreness", "fatigue", "stress", "mood", "motivation", "comments"]);

// Per-sport power model estimates Intervals.icu keeps on each wellness day (eFTP, W', Pmax).
function sportInfoText(w) {
  if (!Array.isArray(w.sportInfo) || !w.sportInfo.length) return "";
  return w.sportInfo
    .map((si) => parts(["", si.type], ["eFTP", r0(si.eftp) ? `${r0(si.eftp)} W` : null], ["W'", num(si.wPrime) ? `${r1(si.wPrime / 1000)} kJ` : null], ["Pmax", r0(si.pMax) ? `${r0(si.pMax)} W` : null]))
    .filter((t) => t.includes(" "))
    .join(" · ");
}

function wellnessFull(w) {
  const extra = [otherFields(w, WELLNESS_USED), sportInfoText(w)].filter(Boolean).join(" · ");
  return extra ? `${wellnessLine(w)} · ${extra}` : wellnessLine(w);
}

function zoneTimes(a) {
  const out = [];
  const pz = Array.isArray(a.icu_zone_times) ? a.icu_zone_times : null;
  if (pz && pz.length) {
    const txt = pz.map((z, i) => (typeof z === "object" ? [z.id || `Z${i + 1}`, z.secs] : [`Z${i + 1}`, z])).filter(([, secs]) => num(secs)).map(([id, secs]) => `${id} ${hm(secs)}`).join(", ");
    if (txt) out.push("Time in power zones: " + txt);
  }
  const hz = Array.isArray(a.icu_hr_zone_times) ? a.icu_hr_zone_times : null;
  if (hz && hz.length) {
    const txt = hz.map((secs, i) => [`Z${i + 1}`, secs]).filter(([, secs]) => num(secs)).map(([id, secs]) => `${id} ${hm(secs)}`).join(", ");
    if (txt) out.push("Time in HR zones: " + txt);
  }
  return out;
}

const ACTIVITY_USED = new Set(["id", "start_date_local", "start_date", "type", "name", "description", "moving_time", "distance", "total_elevation_gain", "icu_training_load", "icu_intensity", "icu_average_watts", "icu_weighted_avg_watts", "icu_ftp", "average_heartrate", "max_heartrate", "icu_rpe", "rpe", "trainer", "race", "elapsed_time", "icu_eftp", "icu_joules", "power_load", "hr_load", "feel", "compliance", "interval_summary", "icu_zone_times", "icu_hr_zone_times"]);

function wellnessLine(w) {
  const ctl = num(w.ctl), atl = num(w.atl);
  return parts(
    ["", w.id],
    ["fitness", r1(ctl)],
    ["fatigue", r1(atl)],
    ["form", ctl != null && atl != null ? r1(ctl - atl) : null],
    ["ramp", r1(w.rampRate)],
    ["HRV", r0(w.hrv)],
    ["RHR", r0(w.restingHR)],
    ["sleep", num(w.sleepSecs) ? `${r1(w.sleepSecs / 3600)}h` : null],
    ["sleep score", r0(w.sleepScore)],
    ["readiness", r0(w.readiness)],
    ["weight", r1(w.weight)],
    ["soreness", w.soreness],
    ["fatigue (felt)", w.fatigue],
    ["stress", w.stress],
    ["mood", w.mood],
    ["motivation", w.motivation],
    ["note", w.comments ? String(w.comments).slice(0, 120) : null]
  );
}

function eventLine(e) {
  return parts(
    ["", (e.start_date_local || "").slice(0, 10)],
    ["", e.category],
    ["", e.type],
    ["", e.name ? `"${e.name}"` : null],
    ["", hm(e.moving_time)],
    ["load", r0(e.icu_training_load)],
    ["id", e.id]
  );
}

function zonesText(z, names, unit) {
  if (!Array.isArray(z) || !z.length) return null;
  let lo = 0;
  return z
    .map((hi, i) => {
      const label = (names && names[i]) || `Z${i + 1}`;
      const txt = i === z.length - 1 && hi >= 900 ? `${label} >${lo - 1}${unit}` : `${label} ${lo}-${hi}${unit}`;
      lo = hi + 1;
      return txt;
    })
    .join(", ");
}

function sportLine(s) {
  return parts(
    ["", (s.types || []).join("/") || "Sport"],
    ["FTP", r0(s.ftp) ? `${r0(s.ftp)} W` : null],
    ["indoor FTP", r0(s.indoor_ftp) ? `${r0(s.indoor_ftp)} W` : null],
    ["LTHR", r0(s.lthr)],
    ["max HR", r0(s.max_hr)],
    ["power zones (% FTP)", zonesText(s.power_zones, s.power_zone_names, "%")],
    ["HR zones", zonesText(s.hr_zones, s.hr_zone_names, "")]
  );
}

async function athleteText(apiKey) {
  const [a, sports] = await Promise.all([
    intervals(apiKey, "/athlete/0"),
    intervals(apiKey, "/athlete/0/sport-settings").catch(() => null),
  ]);
  const head = parts(["", a?.name], ["", a?.sex], ["weight", r1(a?.icu_weight ?? a?.weight)], ["time zone", a?.timezone]);
  const list = Array.isArray(sports) ? sports : a?.sportSettings || [];
  return [head || "Athlete", ...list.map(sportLine)].join("\n");
}

async function callTool(name, args, user, ctx = {}) {
  args = args || {};
  const key = user.apiKey;

  if (String(name).startsWith("garmin_")) {
    if (!ctx.garmin) throw new Error("Garmin isn't set up for this connector.");
    return callGarminTool(name, args, ctx.env, ctx.garmin);
  }

  if (name === "create_workout") {
    const { date, name: title, description, type = "Ride", slot = 1 } = args;
    if (!DATE_RE.test(date || "")) throw new Error("date must be YYYY-MM-DD");
    if (!title || !description) throw new Error("name and description are required");
    const event = {
      category: "WORKOUT",
      start_date_local: `${date}T00:00:00`,
      type,
      name: title,
      description,
      external_id: `claude-${date}-${slot}`,
    };
    const out = await intervals(key, "/athlete/0/events/bulk?upsert=true", {
      method: "POST",
      body: JSON.stringify([event]),
    });
    const e = Array.isArray(out) ? out[0] : out;
    const mins = e && e.moving_time ? Math.round(e.moving_time / 60) : null;
    return `Saved "${title}" on ${date} (event id ${e?.id ?? "?"}${mins ? `, ${mins} min` : ""}).`;
  }

  if (name === "list_events") {
    const { oldest, newest } = args;
    checkRange(oldest, newest, 366);
    const out = await intervals(key, `/athlete/0/events?oldest=${oldest}&newest=${newest}`);
    if (!out || !out.length) return "No events in that range.";
    return out.map(eventLine).join("\n");
  }

  if (name === "get_athlete") return athleteText(key);

  if (name === "list_activities") {
    const { oldest, newest, summary = "list", type } = args;
    const weekly = summary === "weekly";
    checkRange(oldest, newest, weekly ? 1100 : 120);
    const out = await intervals(key, `/athlete/0/activities?oldest=${oldest}&newest=${newest}`);
    const acts = (Array.isArray(out) ? out : [])
      .filter((a) => typeMatches(type, a.type))
      .sort((a, b) => String(a.start_date_local).localeCompare(String(b.start_date_local)));
    if (!acts.length) return "No activities in that range.";
    if (weekly) return weeklySummary(acts);
    const MAX = 200;
    const lines = acts.slice(-MAX).map(activityLine);
    if (acts.length > MAX) lines.unshift(`(${acts.length} activities; showing the latest ${MAX}. Use summary = "weekly" for the whole range.)`);
    return lines.join("\n");
  }

  if (name === "get_activity") {
    const id = String(args.id || "").trim();
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(id)) throw new Error("id must be an activity id like i12345678");
    const [a, iv] = await Promise.all([
      intervals(key, `/activity/${id}`),
      intervals(key, `/activity/${id}/intervals`).catch(() => null),
    ]);
    const lines = [activityLine(a)];
    const extra = parts(
      ["elapsed", hm(a.elapsed_time)],
      ["eFTP", r0(a.icu_eftp)],
      ["kJ", num(a.icu_joules) ? r0(a.icu_joules / 1000) : null],
      ["power load", r0(a.power_load)],
      ["HR load", r0(a.hr_load)],
      ["feel", a.feel],
      ["compliance", r0(a.compliance) != null ? `${r0(a.compliance)}%` : null]
    );
    if (extra) lines.push(extra);
    if (a.description) lines.push("Description: " + String(a.description).slice(0, 1000));
    if (Array.isArray(a.interval_summary) && a.interval_summary.length) lines.push("Interval summary: " + a.interval_summary.join("; "));
    lines.push(...zoneTimes(a));
    const more = otherFields(a, ACTIVITY_USED);
    if (more) lines.push("Other fields: " + more);
    const ivs = (iv && iv.icu_intervals) || a.icu_intervals || [];
    if (ivs.length) {
      lines.push(`Intervals (${ivs.length}):`);
      for (const x of ivs.slice(0, 80)) {
        lines.push(
          "- " +
            parts(
              ["", x.type],
              ["", x.label],
              ["", hm(x.moving_time ?? (num(x.end_time) != null && num(x.start_time) != null ? x.end_time - x.start_time : null))],
              ["avg", r0(x.average_watts) ? `${r0(x.average_watts)} W` : null],
              ["NP", r0(x.weighted_average_watts) ? `${r0(x.weighted_average_watts)} W` : null],
              ["max", r0(x.max_watts) ? `${r0(x.max_watts)} W` : null],
              ["Z", x.zone],
              ["HR", r0(x.average_heartrate) ? `${r0(x.average_heartrate)}/${r0(x.max_heartrate) ?? "?"}` : null],
              ["cad", r0(x.average_cadence)],
              ["decoupling", num(x.decoupling) != null ? `${r1(x.decoupling)}%` : null]
            )
        );
      }
      if (ivs.length > 80) lines.push(`(+${ivs.length - 80} more)`);
    }
    return lines.join("\n");
  }

  if (name === "query_intervals") {
    let path = String(args.path || "").trim().replace(/^https?:\/\/intervals\.icu\/api\/v1/, "");
    if (!path.startsWith("/")) path = "/" + path;
    const SAFE = /^\/(athlete\/0|activity\/[A-Za-z0-9_-]{1,40})(\/[A-Za-z0-9_.-]+)*\/?(\?[A-Za-z0-9_.,:%=&+-]*)?$/;
    if (!SAFE.test(path) || path.includes("..")) {
      throw new Error("path must start with /athlete/0 or /activity/<id>, e.g. /athlete/0/wellness/2026-11-05");
    }
    const res = await fetch(API_BASE + path, { headers: { Authorization: "Basic " + btoa("API_KEY:" + key), Accept: "application/json" } });
    const text = await res.text();
    if (!res.ok) throw new Error(`Intervals.icu ${res.status}: ${text.slice(0, 300)}`);
    const ct = res.headers.get("content-type") || "";
    if (!/json|text/.test(ct) && text && !/^[\[{]/.test(text.trim())) throw new Error(`That path returns a file (${ct || "binary"}), not data.`);
    const MAX = 60000;
    return text.length > MAX ? text.slice(0, MAX) + `\n…(truncated: ${text.length} characters in total; narrow the date range or ask for fewer stream types)` : text || "(empty response)";
  }

  if (name === "get_wellness") {
    const { oldest, newest } = args;
    checkRange(oldest, newest, 366);
    const out = await intervals(key, `/athlete/0/wellness?oldest=${oldest}&newest=${newest}`);
    const rows = (Array.isArray(out) ? out : []).sort((a, b) => String(a.id).localeCompare(String(b.id)));
    if (!rows.length) return "No wellness data in that range.";
    return rows.map(wellnessFull).join("\n");
  }

  if (name === "get_training_overview") {
    const days = Math.min(90, Math.max(1, parseInt(args.days ?? 14, 10) || 14));
    const today = DATE_RE.test(args.today || "") ? args.today : isoDay(Date.now());
    const from = addDays(today, -(days - 1));
    const [athlete, acts, well, planned] = await Promise.all([
      athleteText(key).catch((e) => "Athlete: unavailable (" + e.message + ")"),
      intervals(key, `/athlete/0/activities?oldest=${from}&newest=${today}`).catch(() => []),
      intervals(key, `/athlete/0/wellness?oldest=${addDays(today, -41)}&newest=${today}`).catch(() => []),
      intervals(key, `/athlete/0/events?oldest=${addDays(today, 1)}&newest=${addDays(today, 7)}`).catch(() => []),
    ]);
    const actList = (Array.isArray(acts) ? acts : []).sort((a, b) => String(a.start_date_local).localeCompare(String(b.start_date_local)));
    const wellRows = (Array.isArray(well) ? well : []).sort((a, b) => String(a.id).localeCompare(String(b.id)));
    // Six weeks of load trend: one line per week (the last day of each 7-day block) plus the last 7 days in full.
    const lastWeek = wellRows.slice(-7);
    const earlier = wellRows.slice(0, -7).filter((_, i, arr) => (arr.length - 1 - i) % 7 === 0);
    const totals = actList.reduce(
      (t, a) => ({ secs: t.secs + (num(a.moving_time) || 0), load: t.load + (num(a.icu_training_load) || 0), hard: t.hard + ((ifOf(a) ?? 0) >= 0.85 ? 1 : 0) }),
      { secs: 0, load: 0, hard: 0 }
    );
    return [
      `Today: ${today}`,
      "",
      "ATHLETE",
      athlete,
      "",
      `LAST ${days} DAYS: ${actList.length} activities · ${hm(totals.secs) || "0m"} · load ${r0(totals.load)} · ${totals.hard} with IF >= 0.85`,
      actList.length ? actList.map(activityLine).join("\n") : "(no activities)",
      "",
      "FITNESS / FATIGUE / FORM (weekly, then last 7 days)",
      wellRows.length ? [...earlier, ...lastWeek].map(wellnessLine).join("\n") : "(no wellness data)",
      "",
      "PLANNED, NEXT 7 DAYS",
      Array.isArray(planned) && planned.length ? planned.map(eventLine).join("\n") : "(nothing planned)",
    ].join("\n");
  }

  if (name === "update_workout" || name === "delete_workout") {
    const id = String(args.id ?? "").trim();
    if (!/^\d{1,15}$/.test(id)) throw new Error("id must be a numeric event id from list_events");
    let ev;
    try {
      ev = await intervals(key, `/athlete/0/events/${id}`);
    } catch (e) {
      if (/Intervals\.icu 404/.test(e.message)) throw new Error(`No event with id ${id}. Call list_events to find the right id.`);
      throw e;
    }
    if (!ev || ev.category !== "WORKOUT") {
      throw new Error(`Event ${id} is ${ev?.category ? "a " + ev.category : "not a planned workout"}; only planned workouts can be changed or deleted here.`);
    }
    const was = eventLine(ev);

    if (name === "delete_workout") {
      await intervals(key, `/athlete/0/events/${id}`, { method: "DELETE" });
      return `Deleted: ${was}`;
    }

    const { date, name: title, description, type } = args;
    const change = {};
    if (date != null) {
      if (!DATE_RE.test(date)) throw new Error("date must be YYYY-MM-DD");
      change.start_date_local = `${date}T00:00:00`;
    }
    if (title != null) {
      if (!String(title).trim()) throw new Error("name can't be empty");
      change.name = String(title);
    }
    if (description != null) {
      if (!String(description).trim()) throw new Error("description can't be empty");
      change.description = String(description);
    }
    if (type != null) change.type = type;
    if (!Object.keys(change).length) throw new Error("nothing to change: pass date, name, description or type");
    // Workouts saved by create_workout carry external_id "claude-<date>-<slot>", which makes a later
    // create_workout for that date replace them. A moved workout must not keep its old date's id, or a new
    // workout for the old date would overwrite it, so give it an id of its own.
    if (change.start_date_local && /^claude-\d{4}-\d{2}-\d{2}-\d+$/.test(ev.external_id || "")) {
      change.external_id = `claude-moved-${id}`;
    }
    const out = await intervals(key, `/athlete/0/events/${id}`, {
      method: "PUT",
      body: JSON.stringify({ category: "WORKOUT", ...change }),
    });
    return `Updated.\nWas: ${was}\nNow: ${eventLine(out && out.id ? out : { ...ev, ...change })}`;
  }

  throw Object.assign(new Error(`Unknown tool: ${name}`), { code: -32602 });
}

async function handleRpc(msg, user, texts) {
  const { id, method, params } = msg || {};
  const isNotification = id === undefined || id === null;
  const ok = (result) => ({ jsonrpc: "2.0", id, result });
  const err = (code, message) => ({ jsonrpc: "2.0", id, error: { code, message } });

  switch (method) {
    case "initialize": {
      const asked = params?.protocolVersion;
      const protocolVersion = SUPPORTED_VERSIONS.includes(asked) ? asked : SUPPORTED_VERSIONS[0];
      return ok({ protocolVersion, capabilities: { tools: {} }, serverInfo: SERVER_INFO, instructions: texts.guide + "\n\n" + texts.coach });
    }
    case "ping":
      return ok({});
    case "tools/list":
      return ok({ tools: [...buildTools(texts.guide, texts.coach), ...(texts.garmin ? GARMIN_TOOLS : [])] });
    case "tools/call":
      try {
        const text = await callTool(params?.name, params?.arguments, user, texts);
        return ok({ content: [{ type: "text", text }] });
      } catch (e) {
        if (e.code === -32602) return err(-32602, e.message);
        return ok({ content: [{ type: "text", text: String(e.message || e) }], isError: true });
      }
    default:
      if (isNotification) return null;
      return err(-32601, `Method not found: ${method}`);
  }
}

async function handleMcp(request, token, env) {
  const user = await resolveUser(token, env);
  if (!user) return new Response("Not found", { status: 404 });
  if (request.method !== "POST") {
    return new Response("Method not allowed", { status: 405, headers: { Allow: "POST" } });
  }
  // After initialize, clients send the negotiated version in this header. An unknown one gets 400 (spec 2025-06-18+).
  // A missing header is allowed, and the server then assumes 2025-03-26 as the spec says, which needs nothing different here.
  const headerVersion = request.headers.get("mcp-protocol-version");
  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, { status: 400 });
  }
  const batch = Array.isArray(body);
  const msgs = batch ? body : [body];
  if (headerVersion && !SUPPORTED_VERSIONS.includes(headerVersion) && !msgs.some((m) => m && m.method === "initialize")) {
    return Response.json(
      { jsonrpc: "2.0", id: null, error: { code: -32600, message: `Unsupported MCP-Protocol-Version: ${headerVersion}. Supported: ${SUPPORTED_VERSIONS.join(", ")}` } },
      { status: 400 },
    );
  }
  const needsTexts = msgs.some((m) => m && (m.method === "initialize" || m.method === "tools/list"));
  const texts = needsTexts
    ? { guide: await getConfig(env, "guide"), coach: await getConfig(env, "coach") }
    : { guide: DEFAULT_GUIDE, coach: DEFAULT_COACH };
  const needsGarmin = msgs.some((m) => m && (m.method === "tools/list" || m.method === "tools/call"));
  texts.env = env;
  texts.garmin = needsGarmin ? garminFor(user) : null;
  const replies = (await Promise.all(msgs.map((m) => handleRpc(m, user, texts)))).filter(Boolean);
  if (!replies.length) return new Response(null, { status: 202 });
  return Response.json(batch ? replies : replies[0]);
}

// ---------- /join (self-service sign-up) ----------

// Friend-facing setup guide shown in the Instructions dialog. Editable in /admin (KV config:help, HTML);
// this is the default used when nothing is stored.
const DEFAULT_HELP = `<p>Send Claude or ChatGPT a photo of the whiteboard, or ask about your training, e.g. <i>"how were my last 2 weeks?"</i> or <i>"suggest tomorrow's ride"</i>. Workouts land on your Intervals.icu calendar, then in Zwift, on your Garmin or on your Wahoo. Setup is one-time and takes about 10 minutes.</p>

<h3>1. Intervals.icu</h3>
<ol>
<li>Create a free account at <b>intervals.icu</b> if you don't have one yet.</li>
<li>Go to <b>Settings</b> and connect the devices you use:
<ul>
<li><b>Zwift:</b> click Connect. Workouts for the next 7 days show up in Zwift under Workouts → Custom → Intervals.icu.</li>
<li><b>Garmin:</b> click Connect and allow it to upload workouts.</li>
<li><b>Wahoo:</b> click Connect, turn on <b>Upload planned workouts</b>, and set the workout type filter to <b>Ride</b>.</li>
</ul></li>
<li>Check that your <b>FTP</b> is correct in Intervals.icu, because workouts are set as a percentage of FTP. For Zwift, your FTP should match in both apps.</li>
<li>Go to <b>Settings → Developer Settings</b> and copy your <b>API key</b>.</li>
</ol>

<h3>2. Get your personal connector</h3>
<ol>
<li>On this page, enter the invite code you were given and your API key.</li>
<li>Copy the URL it shows you. <b>It's shown only once, so keep it private.</b> Anyone who has it can add workouts to your calendar.</li>
</ol>
<p class="note">Lost it? Just join again. You'll get a new URL and the old one stops working.</p>

<h3>Optional: Garmin</h3>
<p>To also give it Garmin data that Intervals.icu doesn't have (stress, Body Battery, Garmin's own sleep and HRV detail), create a Personal API key in <a href="https://connect.garmin.com/app/settings/personalApiToken" target="_blank" rel="noopener">Garmin Connect → Personal API</a> and add it in the optional Garmin section when you join, or later on the <b>/garmin</b> page of this site together with your connector URL. You can remove it there any time.</p>

<h3>3a. Claude</h3>
<p class="note">Set this up on claude.ai in a web browser. After that, it works from the Claude mobile app too.</p>
<ol>
<li>Go to <b>Settings → Connectors → Add custom connector</b>. Name it <b>Intervals.icu</b>, paste your URL, and save. Leave the OAuth fields empty.</li>
<li>In a chat, check that the Intervals.icu connector is switched on in the tools/connectors menu.</li>
</ol>

<h3>3b. ChatGPT</h3>
<p class="note">Set this up on chatgpt.com in a web browser. After that, it works from the ChatGPT mobile app too.</p>
<ol>
<li>Go to <b>Settings → Plugins → Add → Add custom MCP server</b>.</li>
<li>Name it <b>Intervals.icu</b>, paste your URL, choose no authentication, and save.</li>
<li>In a chat, check that the Intervals.icu plugin is switched on. ChatGPT may ask you to approve each save. That's expected.</li>
</ol>

<h3>4. Use it</h3>
<p>Send a photo of the board and say something like <i>"add this for tomorrow"</i>. You'll be shown the workout that was read. Check it, then reply <b>yes</b>.</p>
<ul>
<li>You can also ask for advice, e.g. <i>"look at my last 2 weeks and suggest tomorrow's ride"</i> or <i>"how has my fitness changed since summer?"</i>. It reads your Intervals.icu history, fitness, fatigue and form, and only saves a workout after you say yes.</li>
<li>A new photo for the same date <b>replaces</b> that day's workout instead of adding a second one.</li>
<li>You can change or remove planned workouts too, e.g. <i>"move Saturday's ride to Sunday"</i>, <i>"make tomorrow's intervals 3x10 instead"</i> or <i>"delete Friday's workout"</i>. You'll be asked to confirm first.</li>
<li><b>Strength workouts</b> go onto your Intervals calendar, but Garmin receives them only as timed steps, without exercise names.</li>
<li><b>Wahoo</b> doesn't support ramps, so warm-ups show as a fixed power target.</li>
</ul>`;

const helpDialog = (html) => `<dialog id="help" aria-labelledby="help-title">
<div class="dlg-head"><h2 id="help-title">How it works</h2><button type="button" class="ghost" id="close-help">Close</button></div>
<div class="dlg-body">${html}</div>
</dialog>`;

const HELP_SCRIPT = `<script>
(function(){var d=document.getElementById('help'),o=document.getElementById('open-help'),c=document.getElementById('close-help');
if(!d||!d.showModal){o.style.display='none';return;}
o.addEventListener('click',function(){d.showModal();});
c.addEventListener('click',function(){d.close();});
d.addEventListener('click',function(e){if(e.target===d)d.close();});})();
</script>`;

// help: HTML for the Instructions dialog, or false for no dialog.
function page(title, inner, { help = false, script = "" } = {}) {
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title>
<style>
:root{--bg:#f7f7f5;--card:#fff;--ink:#1d1d1b;--muted:#6b6b66;--line:#e2e2dc;--accent:#2f6fde;--err:#b3261e}
@media (prefers-color-scheme:dark){:root{--bg:#161615;--card:#1f1f1d;--ink:#ececea;--muted:#9a9a94;--line:#33332f;--accent:#7aa7ff;--err:#ff8a80}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 system-ui,-apple-system,sans-serif}
main{max-width:520px;margin:0 auto;padding:32px 16px}h1{font-size:22px;margin:0 0 8px}p{color:var(--muted);margin:0 0 16px}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:20px}
label{display:block;font-weight:600;margin:14px 0 6px}input,select{width:100%;padding:12px;border:1px solid var(--line);border-radius:8px;background:var(--bg);color:var(--ink);font:inherit}
button{margin-top:18px;width:100%;padding:12px;border:0;border-radius:8px;background:var(--accent);color:#fff;font:inherit;font-weight:600}
.hint{font-size:13px;color:var(--muted);margin-top:6px}.ok{color:var(--accent);font-weight:600}
details.opt{margin-top:18px;border-top:1px solid var(--line);padding-top:14px}details.opt summary{cursor:pointer;font-weight:600;color:var(--accent)}
label.check{display:flex;gap:10px;align-items:flex-start;font-weight:400;font-size:14px;color:var(--muted);margin-top:18px}label.check input{width:auto;margin-top:3px}.err{color:var(--err);font-weight:600}
code,.url{font-family:ui-monospace,monospace;font-size:13px;word-break:break-all}.url{display:block;padding:12px;border:1px dashed var(--line);border-radius:8px;background:var(--bg);margin:8px 0}
ol{padding-left:20px;margin:0}li{margin:6px 0}
.top{display:flex;justify-content:flex-end;margin-bottom:12px}
.ghost{margin:0;width:auto;padding:8px 14px;background:transparent;color:var(--accent);border:1px solid var(--line);border-radius:999px;font-size:14px}
dialog{width:min(560px,calc(100vw - 32px));max-height:calc(100dvh - 32px);padding:0;border:1px solid var(--line);border-radius:14px;background:var(--card);color:var(--ink)}
dialog::backdrop{background:rgba(0,0,0,.45)}
.dlg-head{position:sticky;top:0;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:16px 20px;border-bottom:1px solid var(--line);background:var(--card)}
.dlg-head h2{font-size:18px;margin:0}.dlg-head button{margin:0;width:auto;padding:6px 12px}
.dlg-body{padding:4px 20px 20px}.dlg-body h3{font-size:16px;margin:20px 0 6px}.dlg-body p,.dlg-body li{color:var(--ink)}
.dlg-body ul{padding-left:20px;margin:6px 0}.dlg-body .note{color:var(--muted);font-size:14px}
.users{list-style:none;padding:0;margin:16px 0 0}.users li{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 0;border-top:1px solid var(--line);margin:0}
.card>.users{margin:0}.card>.users li:first-child{border-top:0;padding-top:0}.users .who b{display:block}.users .who span{font-size:13px;color:var(--muted)}
.sec{font-size:17px;margin:28px 0 8px}
textarea{width:100%;padding:12px;border:1px solid var(--line);border-radius:8px;background:var(--bg);color:var(--ink);font:13px/1.5 ui-monospace,monospace;resize:vertical}
.row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:12px}.row button{margin:0;width:auto;padding:10px 16px}
.link{display:inline-block;text-decoration:none}
.badge{display:inline-block;font-size:12px;font-weight:600;padding:2px 10px;border-radius:999px;border:1px solid var(--line);color:var(--muted);margin-bottom:10px}.badge.on{color:var(--accent);border-color:var(--accent)}
.danger{margin:0;width:auto;padding:8px 14px;background:transparent;color:var(--err);border:1px solid var(--line);border-radius:999px;font-size:14px}
</style></head><body><main>
${help ? `<div class="top"><button type="button" class="ghost" id="open-help">Instructions</button></div>` : ""}
${inner}
</main>
${help ? helpDialog(help) + HELP_SCRIPT : ""}
${script}
</body></html>`,
    { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-frame-options": "DENY" } }
  );
}

const GARMIN_CONSENT =
  "I understand that Garmin's terms say a Personal API key is for my own use, and that this shared service, run by the group's admin, will store my key and use it to read my Garmin data. Garmin could revoke the key.";

function joinForm(help, base, error = "") {
  return page(
    "Join · " + APP_NAME,
    `<h1>${APP_NAME}</h1>
<p>Get a personal connector so Claude or ChatGPT can read your Intervals.icu training (history, fitness, fatigue and form), answer questions about it, suggest workouts, and add them to your calendar, including straight from a photo of the whiteboard.</p>
<div class="card"><form method="post" action="${base}/join">
${error ? `<p class="err">${escapeHtml(error)}</p>` : ""}
<label for="invite">Invite code</label><input id="invite" name="invite" autocomplete="off" required>
<label for="key">Your Intervals.icu API key</label><input id="key" name="key" autocomplete="off" required>
<div class="hint">Intervals.icu → Settings → Developer Settings → API key. It's stored only on this server and used only to read your training and manage your planned workouts.</div>
<details class="opt"><summary>Use Garmin? Add your Garmin key (optional)</summary>
<p class="hint">Lets Claude or ChatGPT also read Garmin data that Intervals.icu doesn't have: stress, Body Battery, and Garmin's own sleep and HRV detail. Read-only. You can also add or remove it later at <a href="${base}/garmin">/garmin</a>.</p>
<label for="gkey">Garmin API key</label><input id="gkey" name="gkey" type="password" autocomplete="off">
<div class="hint">Create one in <a href="https://connect.garmin.com/app/settings/personalApiToken" target="_blank" rel="noopener">Garmin Connect → Personal API</a>.</div>
<label class="check"><input type="checkbox" name="consent" value="1"> ${GARMIN_CONSENT}</label>
</details>
<button type="submit">Get my connector URL</button>
</form></div>`,
    { help }
  );
}

async function handleJoin(request, env, base) {
  if (!env.USERS || !env.INVITE_CODE) return new Response("Sign-up is not configured", { status: 503 });
  if (request.method !== "GET" && request.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const help = await getConfig(env, "help");
  if (request.method === "GET") return joinForm(help, base);

  const form = await request.formData();
  const invite = String(form.get("invite") || "").trim();
  const apiKey = String(form.get("key") || "").trim();
  if (!timingSafeEqual(invite, env.INVITE_CODE)) return joinForm(help, base, "That invite code isn't right.");
  if (!/^[A-Za-z0-9]{8,128}$/.test(apiKey)) return joinForm(help, base, "That doesn't look like an Intervals.icu API key.");

  let athlete;
  try {
    athlete = await intervals(apiKey, "/athlete/0");
  } catch {
    return joinForm(help, base, "Intervals.icu didn't accept that key. Copy it again from Settings → Developer Settings.");
  }
  const name = athlete?.name || athlete?.firstname || athlete?.id || "athlete";
  const athleteId = athlete?.id || null;

  // One active connector per Intervals.icu athlete: re-joining replaces the old URL (keeping a saved Garmin key).
  let keep = {};
  if (athleteId) {
    const prev = await env.USERS.get("athlete:" + athleteId);
    if (prev) {
      const old = await env.USERS.get("user:" + prev, "json");
      if (old?.garminKey) keep = { garminKey: old.garminKey, garminSavedAt: old.garminSavedAt };
      await env.USERS.delete("user:" + prev);
    }
  }

  // Optional Garmin key: never blocks joining. A problem is reported on the success page instead.
  const gkey = String(form.get("gkey") || "").trim();
  let garminNote = keep.garminKey ? "kept" : "";
  let garminToken = null;
  if (gkey) {
    if (form.get("consent") !== "1") garminNote = "Your Garmin key wasn't saved because the consent box wasn't ticked.";
    else if (!/^[\x21-\x7e]{8,1024}$/.test(gkey)) garminNote = "Your Garmin key wasn't saved: it doesn't look like a Garmin API key.";
    else {
      try {
        garminToken = await garminExchange(gkey);
        keep = { garminKey: gkey, garminSavedAt: new Date().toISOString() };
        garminNote = "saved";
      } catch (e) {
        garminNote = "Your Garmin key wasn't saved: " + e.message;
      }
    }
  }

  const token = randomToken();
  const hash = await sha256(token);
  await env.USERS.put("user:" + hash, JSON.stringify({ name, athleteId, apiKey, created: new Date().toISOString(), ...keep }));
  if (athleteId) await env.USERS.put("athlete:" + athleteId, hash);
  if (athleteId && garminToken) await env.USERS.put(garminTokenKey(athleteId), JSON.stringify({ ...garminToken, forKey: keep.garminSavedAt }));

  const url = `${new URL(request.url).origin}${base}/mcp/${token}`;
  return page(
    "Your connector · " + APP_NAME,
    `<h1>You're in, ${escapeHtml(name)}</h1>
<p>This is your personal connector URL. Treat it like a password: anyone with it can add workouts to your calendar. It's shown only once, so copy it now.</p>
<div class="card"><span class="url">${escapeHtml(url)}</span>
<p style="margin:12px 0 4px;color:var(--ink)"><b>Claude</b></p>
<ol>
<li>On <b>claude.ai</b>, open Settings → Connectors → <b>Add custom connector</b>.</li>
<li>Name it <b>Intervals.icu</b>, paste the URL above, and save. Leave the OAuth fields empty.</li>
</ol>
<p style="margin:12px 0 4px;color:var(--ink)"><b>ChatGPT</b></p>
<ol>
<li>On <b>chatgpt.com</b> in a web browser, open Settings → Plugins → Add → <b>Add custom MCP server</b>.</li>
<li>Name it <b>Intervals.icu</b>, paste the URL above, choose no authentication, and save.</li>
</ol>
<p style="margin:12px 0 4px;color:var(--ink)"><b>Then</b></p>
<ol>
<li>In Intervals.icu Settings, connect Zwift, Garmin and/or Wahoo so planned workouts sync to them.</li>
<li>Send a photo of a workout and say which date you want it on.</li>
</ol>
${
  garminNote === "saved" || garminNote === "kept"
    ? `<p class="ok" style="margin:12px 0 0">Garmin connected${garminNote === "kept" ? " (kept from before)" : ""}. Manage it at <a href="${base}/garmin">/garmin</a>.</p>`
    : `${garminNote ? `<p class="err" style="margin:12px 0 4px">${escapeHtml(garminNote)}</p>` : `<p style="margin:12px 0 4px;color:var(--ink)"><b>Use Garmin?</b> (optional)</p>`}
<p style="margin:0">Add your Garmin key at <a href="${base}/garmin">${escapeHtml(new URL(request.url).host)}${base}/garmin</a> to get stress, Body Battery and Garmin's own sleep and HRV data too.</p>`
}
<div class="hint">You can use the same URL in both apps. Lost it? Come back to this page and join again. You'll get a new URL and the old one stops working.</div></div>`,
    { help }
  );
}

// ---------- /garmin (members add or remove their own Garmin key) ----------

function garminForm(base, help, msg = "", ok = false) {
  return page(
    "Garmin · " + APP_NAME,
    `<h1>Add your Garmin data</h1>
<p>Optional. Lets Claude or ChatGPT read Garmin data that Intervals.icu doesn't have: stress, Body Battery, and Garmin's own sleep and HRV detail. Read-only. It can't change anything in Garmin.</p>
<div class="card"><form method="post" action="${base}/garmin">
${msg ? `<p class="${ok ? "ok" : "err"}">${escapeHtml(msg)}</p>` : ""}
<label for="url">Your connector URL</label><input id="url" name="url" autocomplete="off" required placeholder="https://…/mcp/…">
<div class="hint">The personal URL you got when you joined. It shows this is you.</div>
<label for="gkey">Garmin API key</label><input id="gkey" name="gkey" type="password" autocomplete="off">
<div class="hint">Create one in <a href="https://connect.garmin.com/app/settings/personalApiToken" target="_blank" rel="noopener">Garmin Connect → Personal API</a>. Keys expire after up to a year, then add the new one here.</div>
<label class="check"><input type="checkbox" name="consent" value="1"> ${GARMIN_CONSENT}</label>
<div class="row"><button type="submit" name="action" value="save">Save Garmin key</button><button type="submit" name="action" value="remove" class="ghost" formnovalidate>Remove my Garmin key</button></div>
</form></div>`,
    { help }
  );
}

async function handleGarminPage(request, env, base) {
  if (!env.USERS) return new Response("Not configured", { status: 503 });
  const help = await getConfig(env, "help");
  if (request.method === "GET") return garminForm(base, help);
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const form = await request.formData();
  const m = String(form.get("url") || "").trim().match(/(?:\/mcp\/)?([a-f0-9]{48})\/?$/);
  if (!m) return garminForm(base, help, "Paste the full connector URL you got when you joined.");
  const hash = await sha256(m[1]);
  const rec = await env.USERS.get("user:" + hash, "json");
  if (!rec) return garminForm(base, help, "That connector URL isn't active. If you joined again, use the newest URL.");

  if (String(form.get("action")) === "remove") {
    delete rec.garminKey;
    delete rec.garminSavedAt;
    await env.USERS.put("user:" + hash, JSON.stringify(rec));
    if (rec.athleteId) await env.USERS.delete(garminTokenKey(rec.athleteId));
    return garminForm(base, help, "Your Garmin key was removed. Refresh the connector in Claude or ChatGPT.", true);
  }

  if (form.get("consent") !== "1") return garminForm(base, help, "Please tick the box to confirm you understand how your key is used.");
  const key = String(form.get("gkey") || "").trim();
  if (!/^[\x21-\x7e]{8,1024}$/.test(key)) return garminForm(base, help, "Paste your Garmin API key.");
  let t;
  try {
    t = await garminExchange(key);
  } catch (e) {
    return garminForm(base, help, e.message);
  }
  rec.garminKey = key;
  rec.garminSavedAt = new Date().toISOString();
  await env.USERS.put("user:" + hash, JSON.stringify(rec));
  if (rec.athleteId) await env.USERS.put(garminTokenKey(rec.athleteId), JSON.stringify({ ...t, forKey: rec.garminSavedAt }));
  return garminForm(base, help, `Garmin connected for ${rec.name}. Refresh the connector in Claude or ChatGPT to see the Garmin tools.`, true);
}

// ---------- /admin (list + remove users) ----------

// Browser page for admins. The page itself is public and holds no data;
// it calls /admin/* with the token typed in, which is kept only in memory.
function adminPage(base) {
  return page(
    "Admin · " + APP_NAME,
    `<h1>Admin</h1>
<p>Members and the texts friends and the AI see. Changes apply immediately, with no redeploy.</p>
<div class="card">
<form id="auth"><label for="tok">Admin token</label><input id="tok" type="password" autocomplete="off" required>
<button type="submit">Open</button></form>
<p class="err" id="msg" hidden></p>
</div>
<div id="panel" hidden>
<h2 class="sec">Members</h2>
<div class="card"><ul class="users" id="list"></ul></div>

<h2 class="sec">AI instructions: reading photos</h2>
<p>Sent to Claude or ChatGPT with the connector: zones → % FTP, shorthand, how to confirm. Plain text.</p>
<div class="card cfg" data-key="guide">
<span class="badge" data-badge></span>
<textarea rows="14" spellcheck="false"></textarea>
<div class="row"><button type="button" data-save>Save</button><button type="button" class="ghost" data-reset>Reset to default</button></div>
<p class="hint" data-status></p>
</div>

<h2 class="sec">AI instructions: suggesting workouts</h2>
<p>How Claude or ChatGPT read your training history (fitness, fatigue, form, sessions, wellness), answer questions about it, and suggest workouts. Plain text.</p>
<div class="card cfg" data-key="coach">
<span class="badge" data-badge></span>
<textarea rows="14" spellcheck="false"></textarea>
<div class="row"><button type="button" data-save>Save</button><button type="button" class="ghost" data-reset>Reset to default</button></div>
<p class="hint" data-status></p>
</div>

<h2 class="sec">Friend instructions</h2>
<p>The Instructions dialog on the join page. HTML: &lt;h3&gt;, &lt;p&gt;, &lt;ol&gt;/&lt;ul&gt;/&lt;li&gt;, &lt;b&gt;, &lt;i&gt;, &lt;p class="note"&gt;.</p>
<div class="card cfg" data-key="help">
<span class="badge" data-badge></span>
<textarea rows="18" spellcheck="false"></textarea>
<div class="row"><button type="button" data-save>Save</button><button type="button" class="ghost" data-reset>Reset to default</button><a class="ghost link" href="${base}/join" target="_blank" rel="noopener">Open join page</a></div>
<p class="hint" data-status></p>
</div>
</div>`,
    {
      script: `<script>
(function(){
var B=${JSON.stringify(base)},tok='',list=document.getElementById('list'),msg=document.getElementById('msg'),panel=document.getElementById('panel');
function say(t){msg.textContent=t;msg.hidden=!t;}
function call(path,method,body){var h={Authorization:'Bearer '+tok};if(body!=null)h['Content-Type']='text/plain; charset=utf-8';return fetch(B+path,{method:method||'GET',headers:h,body:body});}
function render(users){
  list.innerHTML='';
  if(!users.length){var e=document.createElement('li');e.textContent='No members yet.';list.appendChild(e);return;}
  users.sort(function(a,b){return String(a.name).localeCompare(String(b.name));});
  users.forEach(function(u){
    var li=document.createElement('li'),who=document.createElement('div'),n=document.createElement('b'),s=document.createElement('span'),b=document.createElement('button');
    who.className='who';n.textContent=u.name;s.textContent=u.athleteId+' · joined '+String(u.created||'').slice(0,10)+(u.garmin?' · Garmin connected':'');
    who.appendChild(n);who.appendChild(s);
    b.type='button';b.className='danger';b.textContent='Remove';
    b.addEventListener('click',function(){
      if(b.dataset.armed!=='1'){b.dataset.armed='1';b.textContent='Tap again to remove';return;}
      b.disabled=true;
      call('/admin/users/'+encodeURIComponent(u.athleteId),'DELETE').then(function(r){if(!r.ok)throw 0;li.remove();if(!list.children.length)render([]);})
      .catch(function(){b.disabled=false;say('Could not remove '+u.name+'.');});
    });
    li.appendChild(who);li.appendChild(b);list.appendChild(li);
  });
}
function fillConfig(cfg){
  document.querySelectorAll('.cfg').forEach(function(box){
    var k=box.dataset.key,ta=box.querySelector('textarea'),badge=box.querySelector('[data-badge]'),st=box.querySelector('[data-status]');
    function show(c){ta.value=c.value;badge.textContent=c.custom?'Customised':'Default';badge.className='badge'+(c.custom?' on':'');}
    show(cfg[k]);
    box.querySelector('[data-save]').onclick=function(){
      st.textContent='Saving…';
      call('/admin/config/'+k,'PUT',ta.value).then(function(r){if(!r.ok)return r.text().then(function(t){throw new Error(t||r.status);});return r.json();})
      .then(function(c){show(c);st.textContent='Saved. Live now.';}).catch(function(e){st.textContent='Not saved: '+e.message;});
    };
    var rb=box.querySelector('[data-reset]');
    rb.onclick=function(){
      if(rb.dataset.armed!=='1'){rb.dataset.armed='1';rb.textContent='Tap again to reset';return;}
      rb.dataset.armed='';rb.textContent='Reset to default';st.textContent='Resetting…';
      call('/admin/config/'+k,'DELETE').then(function(r){if(!r.ok)throw 0;return r.json();})
      .then(function(c){show(c);st.textContent='Back to the default.';}).catch(function(){st.textContent='Could not reset.';});
    };
  });
}
document.getElementById('auth').addEventListener('submit',function(e){
  e.preventDefault();tok=document.getElementById('tok').value.trim();say('');
  Promise.all([call('/admin/users'),call('/admin/config')]).then(function(rs){
    if(rs[0].status===404)throw new Error('That admin token isn\\'t right.');
    if(!rs[0].ok||!rs[1].ok)throw new Error('Something went wrong.');
    return Promise.all([rs[0].json(),rs[1].json()]);
  }).then(function(d){render(d[0]);fillConfig(d[1]);panel.hidden=false;})
  .catch(function(err){panel.hidden=true;say(err.message);});
});
})();
</script>`,
    }
  );
}

async function configView(env, name) {
  const stored = env.USERS ? await env.USERS.get(CONFIG_KEYS[name]) : null;
  const custom = !!(stored && stored.trim());
  return { value: custom ? stored : configDefault(name), custom };
}

async function handleAdmin(request, env, path) {
  const auth = request.headers.get("authorization") || "";
  const given = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!env.ADMIN_TOKEN || !env.USERS || !timingSafeEqual(given, env.ADMIN_TOKEN)) {
    return new Response("Not found", { status: 404 });
  }
  if (path === "/admin/users" && request.method === "GET") {
    const users = [];
    let cursor;
    do {
      const page = await env.USERS.list({ prefix: "athlete:", cursor });
      for (const k of page.keys) {
        const hash = await env.USERS.get(k.name);
        const rec = hash ? await env.USERS.get("user:" + hash, "json") : null;
        if (rec) users.push({ athleteId: rec.athleteId, name: rec.name, created: rec.created, garmin: !!rec.garminKey });
      }
      cursor = page.list_complete ? undefined : page.cursor;
    } while (cursor);
    return Response.json(users);
  }
  const m = path.match(/^\/admin\/users\/([^/]+)$/);
  if (m && request.method === "DELETE") {
    const athleteId = decodeURIComponent(m[1]);
    const hash = await env.USERS.get("athlete:" + athleteId);
    if (!hash) return Response.json({ removed: false }, { status: 404 });
    await env.USERS.delete("user:" + hash);
    await env.USERS.delete("athlete:" + athleteId);
    await env.USERS.delete(garminTokenKey(athleteId));
    return Response.json({ removed: true, athleteId });
  }

  // Editable texts: GET all, PUT one (plain-text body), DELETE one (back to default).
  if (path === "/admin/config" && request.method === "GET") {
    return Response.json({ guide: await configView(env, "guide"), coach: await configView(env, "coach"), help: await configView(env, "help") });
  }
  const c = path.match(/^\/admin\/config\/(guide|coach|help)$/);
  if (c) {
    const name = c[1];
    if (request.method === "PUT") {
      const text = await request.text();
      if (!text.trim()) return new Response("Empty text. Use Reset to go back to the default.", { status: 400 });
      if (text.length > CONFIG_MAX) return new Response(`Too long (max ${CONFIG_MAX} characters).`, { status: 400 });
      await env.USERS.put(CONFIG_KEYS[name], text);
      return Response.json(await configView(env, name));
    }
    if (request.method === "DELETE") {
      await env.USERS.delete(CONFIG_KEYS[name]);
      return Response.json(await configView(env, name));
    }
  }
  return new Response("Not found", { status: 404 });
}

// ---------- router ----------

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    let base = "";
    let path = url.pathname;
    if (path === BASE_PATH || path.startsWith(BASE_PATH + "/")) {
      base = BASE_PATH;
      path = path.slice(BASE_PATH.length) || "/";
    }
    const mcp = path.match(/^\/mcp\/([^/]+)\/?$/);
    if (mcp) return handleMcp(request, mcp[1], env);
    if (path === "/join") return handleJoin(request, env, base);
    if (path === "/garmin") return handleGarminPage(request, env, base);
    if (path === "/admin" || path === "/admin/") {
      return request.method === "GET" ? adminPage(base) : new Response("Method not allowed", { status: 405 });
    }
    if (path.startsWith("/admin/")) return handleAdmin(request, env, path);
    if (path === "/") return Response.redirect(url.origin + base + "/join", 302);
    return new Response("Not found", { status: 404 });
  },
};
