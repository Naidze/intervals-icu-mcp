// Portfolio demo of Watts Next (/watts-next): renders the real pages once, with made-up sample data, into static HTML.
//
//   node demo/snapshot.mjs <out-dir> [base-path]
//   e.g. node demo/snapshot.mjs ../naidze.github.io/public/portfolio/watts-next /portfolio/watts-next
//
// Nothing here talks to the network: Intervals.icu and the AI models are answered by the mocks below, the "rider" is
// invented (FTP 250 W), and the plan's history is simulated day by day with the real daily run. Only HTML,
// demo.css and demo.js are written; none of the app's code is shipped.
// Forms can't post on a static site: demo.js shows a note instead, and the Coach page gets canned answers
// (worked out here with the real chat and tools, on a copy of the plan). A workout photo sent in the demo chat
// comes back as a made-up whiteboard workout, and the next one as a strength session, drawn here with the real preview card.
//
// The same command then writes <out-dir>/no-plan: the rider without a plan, on daily suggestions (DAILY below). Its
// workout links go to the main demo's library, so the library isn't written twice.
// The library is a sample, not all of it: a few workouts of each type, picked under "a small library" below.
// And <out-dir>/evening: Today with the ride done, at 19:30 (EVENING below). The "After" tab on Today opens it.

import { mkdirSync, writeFileSync, rmSync, copyFileSync, cpSync, readFileSync, renameSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";

const OUT = process.argv[2];
const MAIN = (process.argv[3] || "/portfolio/watts-next").replace(/\/$/, "");
// The second pass, for the rider without a plan (started at the end of the first one).
const DAILY = process.env.DEMO_DAILY === "1";
// The pass for Today after the ride (run before the main one, which needs the coach's answer about that ride).
const EVENING = process.env.DEMO_EVENING === "1";
const BASE = DAILY ? MAIN + "/no-plan" : EVENING ? MAIN + "/evening" : MAIN;
if (!OUT) {
  console.error("usage: node demo/snapshot.mjs <out-dir> [base-path]");
  process.exit(1);
}
const HERE = dirname(fileURLToPath(import.meta.url));
const ORIGIN = "https://demo.invalid";

// ---------- made-up rider ----------
const FTP = 250,
  FTP_START = 241,
  TZ = "UTC";
const RUN_PACE = 1000 / 270; // threshold pace 4:30 /km, as speed (m/s) the way Intervals.icu keeps it
const STRENGTH = [1, 4]; // Mon + Thu, set by the rider's own strength coach
const iso = (d) => d.toISOString().slice(0, 10);
const add = (day, n) => iso(new Date(Date.parse(day + "T12:00:00Z") + n * 864e5));
const dow = (day) => ((new Date(day + "T12:00:00Z").getUTCDay() + 6) % 7) + 1; // 1 = Mon
const mondayOf = (day) => add(day, 1 - dow(day));
// "Today" in the demo: DEMO_TODAY, else the last Wednesday (a key-session day, so Today shows a workout).
const REAL_TODAY = iso(new Date());
const TODAY = process.env.DEMO_TODAY || add(REAL_TODAY, -((dow(REAL_TODAY) - 3 + 7) % 7));
// The app reads the clock itself: freeze it at 07:30 that morning, so the pages are the same on every build.
{
  const FIXED = Date.parse(TODAY + "T" + (EVENING ? "19:30" : "07:30") + ":00Z");
  const RealDate = Date;
  globalThis.Date = class extends RealDate {
    constructor(...a) {
      super(...(a.length ? a : [FIXED]));
    }
    static now() {
      return FIXED;
    }
  };
}
const PLAN_START = add(mondayOf(TODAY), -21); // three weeks of history
const EVENT = add(mondayOf(TODAY), 7 * 15 + 5); // a Saturday about 15 weeks out

// Deterministic noise per key.
const rnd = (key) => {
  let h = 2166136261;
  for (const c of String(key)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return ((h >>> 0) % 100000) / 100000;
};
const jitter = (key, spread) => (rnd(key) * 2 - 1) * spread;

// ---------- in-memory KV ----------
const store = new Map();
const USERS = {
  async get(k, type) {
    const v = store.get(k);
    return v == null ? null : type === "json" ? JSON.parse(v) : v;
  },
  async put(k, v) {
    store.set(k, typeof v === "string" ? v : JSON.stringify(v));
  },
  async delete(k) {
    store.delete(k);
  },
  async list({ prefix }) {
    return {
      keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })),
      list_complete: true,
    };
  },
};
// DEMO_HR=1: the same rider without a power meter, on rides by heart rate (for previews; the demo itself has power).
// DEMO_HR=in or out: with power only indoors, mostly riding there.
const HR = process.env.DEMO_HR === "1";
// Without an answer Today shows the "New" card about heart rate rides (DEMO_HR=new shows it).
if (process.env.DEMO_HR !== "new") store.set("watts:rideby", JSON.stringify({ meter: true, by: "power" }));
// ... and the one about the lessons (DEMO_LEARN=new shows it, =daily the question of the day).
if (process.env.DEMO_LEARN !== "new")
  store.set(
    "watts:learn",
    JSON.stringify({
      at: TODAY,
      read: process.env.DEMO_LEARN === "daily" ? ["easy", "zones", "test", "threshold", "load", "rest"] : [],
      off: process.env.DEMO_LEARN !== "daily",
    }),
  );
// ... and the one about the two keys and the setup guide (DEMO_SETUP=new shows it).
if (process.env.DEMO_SETUP !== "new")
  store.set("watts:start", JSON.stringify({ at: TODAY, done: [], off: true, keys: true }));
if (/^(in|out)$/.test(process.env.DEMO_HR || ""))
  store.set(
    "watts:rideby",
    JSON.stringify({ meter: true, by: process.env.DEMO_HR === "out" ? "hr" : "power", in: true }),
  );
if (HR) store.set("watts:rideby", JSON.stringify({ meter: false, by: "hr" }));
// DEMO_GARMIN=0: the same rider without Garmin connected (for previews).
// DEMO_WEAR=no, train or night: without Garmin or any sleep and heart rate data, with that answer; =ask: never asked;
// =new: said no, and now a watch sends its first nights.
const WEAR = process.env.DEMO_WEAR || "";
if (WEAR && WEAR !== "ask") store.set("watts:wear", WEAR === "new" ? "no" : WEAR);
const GARMIN =
  WEAR || process.env.DEMO_GARMIN === "0"
    ? {}
    : { garminLink: { user: "demo", permissions: ["ACTIVITY_EXPORT", "HEALTH_EXPORT"], at: "2026-11-01T00:00:00Z" } };
// The GARMIN_ values only make Settings show the Garmin row; nothing is sent anywhere.
const env = {
  USERS,
  ADMIN_TOKEN: "demo-token-not-real",
  CREDENTIALS_KEY: "demo",
  GARMIN_CLIENT_ID: "demo",
  GARMIN_CLIENT_SECRET: "demo",
  GARMIN_PUSH_SECRET: "demo",
  AI: { run: async (model, input) => demoAI(input) },
  AI_RETRY_MS: 0,
  AI_COOLDOWN_MS: 0,
};
// The demo rider has Garmin connected: what it sent is made up below (sentDay), so Today shows the Garmin readiness
// tiles and the Readiness page.
store.set("user:demo", JSON.stringify({ name: "Demo Rider", athleteId: "i0", apiKey: "demo" }));
store.set("athlete:i0", "demo");
if (GARMIN.garminLink)
  store.set("watts:rider:i0", JSON.stringify({ name: "Demo Rider", athleteId: "i0", apiKey: "demo", ...GARMIN }));
store.set("watts:owner", "i0");
// What the coach knows about the demo rider (About you page, brain.ts): some typed, some remembered from chat.
store.set(
  "watts:brain",
  JSON.stringify({
    facts: [
      {
        id: "f1",
        branch: "goals",
        text: DAILY
          ? "Wants to stay fit through the winter, no race planned"
          : "Wants to finish the gran fondo under 5 hours",
        by: "you",
        at: "2026-11-02T08:00:00Z",
      },
      {
        id: "f2",
        branch: "training",
        text: "Bike-commutes 25 min each way on weekdays",
        by: "coach",
        at: "2026-11-05T08:00:00Z",
      },
      {
        id: "f3",
        branch: "health",
        text: "Left knee gets sore on long climbs",
        by: "coach",
        at: "2026-11-09T08:00:00Z",
      },
      {
        id: "f4",
        branch: "life",
        text: "Busy at work in the last week of each month",
        by: "you",
        at: "2026-11-10T08:00:00Z",
      },
      {
        id: "f5",
        branch: "likes",
        text: "Loves over-unders, finds long Z2 indoors boring",
        by: "you",
        at: "2026-11-12T08:00:00Z",
      },
      {
        id: "f6",
        branch: "gear",
        text: "Smart trainer at home, power meter on the road bike",
        by: "you",
        at: "2026-11-12T08:10:00Z",
      },
      {
        id: "f7",
        branch: "health",
        text: "Sleeps badly after late evening sessions",
        by: "coach",
        at: "2026-11-20T08:00:00Z",
      },
    ],
  }),
);

// Imported after the env exists (modules read nothing at import time, but keep it obvious).
const { default: worker } = await import("../src/index.js");
const { generatePlan, parseGoalForm } = await import("../src/watts/plan/plan.js");
const { allSessions } = await import("../src/watts/plan/planweeks.js");
const { savePlan, loadPlan } = await import("../src/watts/plan/sync.js");
const { runDaily } = await import("../src/watts/today/daily.js");
const { CONSENT_V } = await import("../src/watts/account/consent.js");
const { chat } = await import("../src/watts/coach/chat.js");
const { categoriesFor, flatten, libraryFor, workoutById } = await import("../src/watts/workouts/workouts.js");
const { EXERCISES } = await import("../src/watts/strength/exercises.js");
const { pwaResponse } = await import("../src/watts/ui/pwa.js");
const { sha256, plainDates } = await import("../src/util.js");
const { toDraft, draftReply, withThr, dayName: photoDay } = await import("../src/watts/workouts/photo.js");
const { draftCard } = await import("../src/watts/ui/cards.js");
const { loadBrain } = await import("../src/watts/coach/brain.js");
const { memNote } = await import("../src/watts/coach/coachpage.js");
const { GYM, cleanOwn, finishGym, gymAhead, gymItems, gymOn, putGym } = await import("../src/watts/strength/gym.js");
const { cleanLog, loadWeights, nextWeight, saveWeights, takesWeight } = await import("../src/watts/strength/gymlog.js");

// ---------- the plan's ride history ----------
const MISSED = new Set(); // filled after the plan exists: one ride the rider "didn't do"
const sessionOn = (plan, d) => (plan ? allSessions(plan).find((s) => s.date === d && s.status !== "skipped") : null);
let planCache = null;
const currentPlan = () => planCache;

function rideFor(d) {
  const s = sessionOn(currentPlan(), d);
  if (!s || MISSED.has(d) || d > TODAY || (d === TODAY && !EVENING)) return null;
  const w = workoutById(s.workoutId);
  if (!w) return null;
  const k = (x) => d + x;
  const indoor = w.duration < 100 * 60;
  // Mostly to plan; now and then cut short.
  const time = Math.round(w.duration * (rnd(k("cut")) < 0.2 ? 0.86 : 0.985 + jitter(k("t"), 0.012)));
  const ifac = w.if * (0.99 + jitter(k("if"), 0.025));
  return {
    id: "demo-r-" + d,
    type: indoor ? "VirtualRide" : "Ride",
    trainer: indoor,
    name: indoor ? w.name : "Morning ride",
    start_date_local: d + (d === TODAY ? "T17:30:00" : "T07:05:00"),
    moving_time: time,
    elapsed_time: time + 120,
    icu_training_load: Math.round(w.tss * (time / w.duration) * (0.95 + jitter(k("l"), 0.06))),
    icu_ftp: FTP,
    icu_weighted_avg_watts: Math.round(FTP * ifac),
    icu_average_watts: Math.round(FTP * ifac * 0.93),
    average_heartrate: Math.round(118 + ifac * 30 + jitter(k("hr"), 3)),
    max_heartrate: Math.round(150 + ifac * 25),
    distance: Math.round((indoor ? 30 : 29) * (time / 3600) * 1000),
  };
}
function liftFor(d) {
  if (!STRENGTH.includes(dow(d)) || d >= TODAY) return null;
  return {
    id: "demo-s-" + d,
    type: "WeightTraining",
    name: "Strength",
    start_date_local: d + "T18:00:00",
    moving_time: (dow(d) === 4 ? 2220 : 3000) + Math.round(jitter(d, 200)),
    icu_training_load: 32,
    average_heartrate: 104,
    max_heartrate: 148,
  };
}
// Last Monday the rider also had physio after the gym (Garmin uploads it as a plain "Workout", like the gym
// session), so that day shows two session cards and the main one can be picked.
const PHYSIO_DAY = add(mondayOf(TODAY), TODAY === mondayOf(TODAY) ? -7 : 0);
function physioFor(d) {
  if (d !== PHYSIO_DAY || d >= TODAY) return null;
  return {
    id: "demo-x-" + d,
    type: "Workout",
    name: "Physio",
    start_date_local: d + "T19:10:00",
    moving_time: 1980,
    icu_training_load: 9,
    average_heartrate: 92,
    max_heartrate: 118,
  };
}
// And an unplanned treadmill run (it wasn't on the plan, so it gets its own card with pace and heart rate).
const RUN_DAY = add(mondayOf(TODAY), -1); // last Sunday, after the long ride
function runFor(d) {
  if (d !== RUN_DAY || d >= TODAY) return null;
  return {
    id: "demo-run-" + d,
    type: "VirtualRun",
    trainer: true,
    name: "Treadmill run",
    start_date_local: d + "T17:30:00",
    moving_time: 1860,
    elapsed_time: 1900,
    distance: 5600,
    icu_training_load: 31,
    average_heartrate: 151,
    max_heartrate: 167,
  };
}
// And bike commutes: this morning's (the workout is still to come tonight) and yesterday's (before that day's
// workout). They get cards of their own and never count as the planned workout.
function commuteFor(d) {
  if (d !== TODAY && d !== add(TODAY, -1)) return null;
  return {
    id: "demo-c-" + d,
    type: "Ride",
    commute: true,
    name: "Ride to work",
    start_date_local: d + "T07:05:00",
    moving_time: 1080,
    elapsed_time: 1200,
    distance: 5200,
    icu_training_load: 11,
    average_heartrate: 128,
    max_heartrate: 151,
  };
}
// Load on the days before the plan started: Tue and Sat rides, Wed and Sun runs.
const EARLIER = { 2: 35, 3: 40, 6: 85, 7: 50 };
const earlierLoad = (d) => (EARLIER[dow(d)] || 0) * (0.85 + rnd(d) * 0.3);
// The rider without a plan sees the last 12 weeks on Progress, so those days get their activities too.
function earlierFor(d) {
  const load = Math.round(earlierLoad(d));
  if (!load) return null;
  const run = dow(d) === 3 || dow(d) === 7;
  const time = load * (run ? 58 : 66);
  return {
    id: "demo-e-" + d,
    type: run ? "Run" : "Ride",
    name: run ? "Easy run" : "Endurance ride",
    start_date_local: d + "T07:05:00",
    moving_time: time,
    elapsed_time: time + 90,
    distance: Math.round(time * (run ? 2.9 : 7.9)),
    icu_training_load: load,
    average_heartrate: run ? 146 : 134,
    max_heartrate: run ? 161 : 156,
  };
}
const BIG_DAY = add(mondayOf(TODAY.slice(0, 4) + "-07-15"), 5); // a long Saturday in July, the year's biggest ride
const away = (d) => /-03-(09|1\d|2[0-2])$/.test(d); // two weeks off in March
// Whole years, only for Your 2026 and Past years (year.tsx; two years back, each with a bit less training): the months before the plan too, more in summer, with climbing, FTP
// and fitness on every activity.
function yearActivities(oldest, newest) {
  const out = [],
    thisYear = +TODAY.slice(0, 4),
    first = `${thisYear - 2}-01-01`;
  for (let d = oldest > first ? oldest : first; d <= newest; d = add(d, 1)) {
    const ago = thisYear - +d.slice(0, 4);
    const month = +d.slice(5, 7),
      season = 1 + 0.45 * Math.sin(((month - 4) / 12) * 2 * Math.PI);
    const early = d < PLAN_START;
    for (const a of early
      ? [rnd(d + "off") < 0.14 + ago * 0.12 || away(d) ? null : earlierFor(d), away(d) ? null : liftFor(d)]
      : activities(d, d)) {
      if (!a) continue;
      const k = early && a.id.startsWith("demo-e-") ? season * (dow(d) === 6 ? (d === BIG_DAY ? 1.75 : 1.35) : 1) : 1;
      const distance = Math.round((a.distance || 0) * k),
        ride = /Ride$/.test(a.type);
      // Before work on most weekdays, later at the weekend.
      const at = !early
        ? a.start_date_local
        : `${d}T${String((dow(d) > 5 ? 8 : 6) + Math.floor(rnd(d + a.id) * 2.6)).padStart(2, "0")}:10:00`;
      const time = Math.round(a.moving_time * k),
        sweet = dow(d) === 2 ? 0.55 : 0.22;
      const zones =
        ride && early
          ? {
              icu_zone_times: [0.2, 0.42, 0.24, 0.1, 0.03, 0.01, 0]
                .map((v, i) => ({ id: "Z" + (i + 1), secs: Math.round(time * v) }))
                .concat({ id: "SS", secs: Math.round(time * sweet) }),
            }
          : {};
      out.push({
        ...a,
        ...zones,
        ...(d === BIG_DAY ? { icu_weighted_avg_watts: 189, average_heartrate: 146 } : {}),
        start_date_local: at,
        moving_time: time,
        icu_training_load: Math.round(a.icu_training_load * k),
        distance,
        total_elevation_gain:
          a.distance && !a.trainer ? Math.round((distance / 1000) * (ride ? 7 : 5) * (0.7 + rnd(d + "up") * 0.7)) : 0,
        icu_ftp: ride ? Math.min(FTP, Math.round(226 - ago * 14 + month * 1.6)) : null,
        icu_ctl: Math.round((early ? 30 - ago * 4 + 9 * (season - 1) * 2 : 33) * 10) / 10,
      });
    }
  }
  return out;
}
function activities(oldest, newest) {
  const out = [];
  for (let d = oldest; d <= newest; d = add(d, 1)) {
    if (d < PLAN_START) {
      const a = DAILY && earlierFor(d);
      if (a) out.push(a);
      continue;
    }
    for (const a of [rideFor(d), liftFor(d), physioFor(d), runFor(d), commuteFor(d)]) if (a) out.push(withZones(a));
  }
  return out;
}
// Second-by-second power and heart rate that follow the planned workout, with a little noise.
function streams(id) {
  const d = id.slice(-10);
  const t = [],
    hr = [];
  if (id.startsWith("demo-c-")) {
    // A commute: steady, a little harder up the hills, stops at the lights.
    let h = 90;
    for (let i = 0; i < 1080; i++) {
      const target = i % 300 > 240 ? 112 : i % 420 < 90 ? 145 : 128;
      h += (target - h) / 30;
      t.push(i);
      hr.push(Math.round(h + jitter(d + i, 1.5)));
    }
    return [
      { type: "heartrate", data: hr },
      { type: "time", data: t },
    ];
  }
  if (id.startsWith("demo-x-") || id.startsWith("demo-run-")) {
    // Physio: calm, a little up during the exercises. Treadmill run: easy, then a few strides at the end.
    const run = id.startsWith("demo-run-");
    const speed = []; // m/s: a slow start, steady, then the strides
    let h = run ? 95 : 78;
    for (let i = 0; i < (run ? 1860 : 1980); i++) {
      const target = run ? (i < 240 ? 135 : i > 1500 && (i - 1500) % 90 < 25 ? 166 : 152) : i % 240 < 50 ? 108 : 88;
      h += (target - h) / 30;
      t.push(i);
      hr.push(Math.round(h + jitter(d + i, 1.5)));
      speed.push((i < 240 ? 2.6 : target === 166 ? 4.1 : 3) + 0.08 * Math.sin(i / 60) + jitter(d + "v" + i, 0.1));
    }
    return [
      { type: "heartrate", data: hr },
      ...(run ? [{ type: "velocity_smooth", data: speed }] : []),
      { type: "time", data: t },
    ];
  }
  if (id.startsWith("demo-s-")) {
    let h = 80;
    for (let i = 0; i < (dow(d) === 4 ? 2220 : 3000); i++) {
      const target = i % 300 < 60 ? 135 : 98;
      h += (target - h) / 25;
      t.push(i);
      hr.push(Math.round(h + jitter(d + i, 2)));
    }
    return [
      { type: "heartrate", data: hr },
      { type: "time", data: t },
    ];
  }
  if (id === "demo-e-" + BIG_DAY) {
    // The biggest ride of the year: rolling roads and three climbs, each a little harder.
    const len = 12600,
      watts = [];
    let h = 95;
    for (let i = 0; i < len; i++) {
      const climb = [3200, 6300, 9600].findIndex((s) => i > s && i < s + 1300),
        base = climb >= 0 ? 222 + climb * 14 : i % 1900 > 1720 ? 60 : 165;
      const pw = Math.max(
        0,
        Math.round(
          base * (1 + 0.16 * Math.sin(i / 140) + 0.08 * Math.sin(i / 37) + jitter(d + "w" + i, 0.15)) +
            (i > 12300 ? 150 : 0),
        ),
      );
      watts.push(pw);
      h += (98 + (pw / FTP) * 66 - h) / 45;
      hr.push(Math.round(h));
      t.push(i);
    }
    return [
      { type: "watts", data: watts },
      { type: "heartrate", data: hr },
      { type: "time", data: t },
    ];
  }
  const s = sessionOn(currentPlan(), d);
  const w = s && workoutById(s.workoutId);
  if (!w) return [];
  const watts = [];
  const outdoor = rideFor(d)?.type === "Ride";
  let h = 90,
    i = 0;
  for (const seg of flatten(w.steps)) {
    for (let x = 0; x < seg.d; x++, i++) {
      const p = seg.p != null ? seg.p : seg.from + ((seg.to - seg.from) * x) / seg.d;
      const fade = p > 100 ? 1 - Math.min(0.04, x / seg.d / 20) : 1;
      // Outdoors the power wanders with the terrain; on the trainer it stays close to target.
      const terrain = outdoor ? 0.1 * Math.sin(i / 97 + rnd(d) * 6) + 0.06 * Math.sin(i / 23) : 0;
      const pw = Math.max(
        0,
        Math.round(((FTP * p) / 100) * fade * (1 + terrain + jitter(d + "w" + i, outdoor ? 0.1 : 0.04))),
      );
      watts.push(pw);
      h += (92 + (pw / FTP) * 72 + i / 400 - h) / 40; // follows power, with slow cardiac drift
      hr.push(Math.round(h + jitter(d + "h" + i, 1.5)));
      t.push(i);
    }
  }
  return [...(HR ? [] : [{ type: "watts", data: watts }]), { type: "heartrate", data: hr }, { type: "time", data: t }];
}
// Time in zones, the way Intervals.icu puts it on every activity, counted from the streams above.
const POWER_TOPS = [55, 75, 90, 105, 120, 150, 999],
  HR_TOPS = [136, 149, 158, 167, 172, 177, 192];
const zoneCache = new Map();
function withZones(a) {
  if (!zoneCache.has(a.id)) {
    const get = (t) => streams(a.id).find((s) => s.type === t)?.data;
    const count = (data, tops) =>
      data.reduce(
        (n, v) => (
          n[
            Math.max(
              0,
              tops.findIndex((t) => v <= t),
            )
          ]++,
          n
        ),
        tops.map(() => 0),
      );
    const w = get("watts"),
      h = get("heartrate");
    zoneCache.set(a.id, {
      ...(w
        ? {
            icu_power_zones: POWER_TOPS,
            icu_zone_times: count(
              w.map((v) => (v / FTP) * 100),
              POWER_TOPS,
            ).map((secs, i) => ({ id: `Z${i + 1}`, secs })),
          }
        : {}),
      ...(h ? { icu_hr_zones: HR_TOPS, icu_hr_zone_times: count(h, HR_TOPS) } : {}),
    });
  }
  const out = { ...a, ...zoneCache.get(a.id) };
  if (HR) for (const k of ["icu_ftp", "icu_weighted_avg_watts", "icu_average_watts"]) delete out[k];
  return out;
}
function weighIn(d) {
  const days = (Date.parse(TODAY) - Date.parse(d)) / 864e5;
  const kg = 74.6 + Math.min(days, 150) * 0.011 + jitter(d + "kg", 0.45);
  return {
    weight: Math.round(kg * 10) / 10,
    bodyFat: Math.round((17.2 + Math.min(days, 150) * 0.006 + jitter(d + "bf", 0.3)) * 10) / 10,
  };
}
// Best power per ride for the Athlete profile page: strong over 5 minutes, weaker at 30 s to 1 min, no hard hour yet.
function powerCurves(secs) {
  const BEST = {
    5: 1050,
    15: 815,
    30: 590,
    60: 455,
    120: 392,
    300: 322,
    480: 292,
    720: 276,
    1200: 262,
    1800: 240,
    3600: 205,
  };
  // Tonight's ride (the evening pass) is the best hour in months.
  const tonight = EVENING
    ? [
        {
          id: "demo-r-" + TODAY,
          start_date_local: TODAY + "T17:30:00",
          weight: 74.8,
          watts: secs.map((s) => (s === 3600 ? 208 : Math.round((BEST[s] || 200) * 0.75))),
        },
      ]
    : [];
  return {
    secs,
    curves: [
      ...tonight,
      ...Array.from({ length: 24 }, (_, i) => {
        const d = add(TODAY, -3 - i * 7);
        return {
          id: "demo-p-" + d,
          start_date_local: d + "T07:05:00",
          weight: 74.8,
          watts: secs.map((s) => Math.round((BEST[s] || 200) * ((i * 5 + s) % 7 === 0 ? 1 : 0.8 + rnd(d + s) * 0.18))),
        };
      }),
    ],
  };
}
// Best times per run for its Running side: a quick 5 and 10 km, a half marathon that fell off, easy runs in between.
function paceCurves(distances) {
  const RACES = [
    [9, 3000, 228],
    [23, 5000, 236],
    [44, 400, 176],
    [58, 10000, 246],
    [79, 21097.5, 276],
  ]; // days ago, distance, s/km
  const run = (ago, long, pace) => ({
    id: "demo-r-" + ago,
    start_date_local: add(TODAY, -ago) + "T18:10:00",
    weight: 74.8,
    secs: distances.filter((d) => d <= long + 1).map((d) => Math.round((d / 1000) * pace)),
  });
  return {
    distances,
    gap: false,
    curves: [
      ...RACES.map(([a, m, p]) => run(a, m, p)),
      ...Array.from({ length: 16 }, (_, i) => run(4 + i * 10, i % 3 ? 5000 : 10000, 335 + ((i * 7) % 20))),
    ],
  };
}
// Fitness (CTL) and fatigue (ATL) from the daily loads, with recovery numbers around a steady norm.
function wellness(oldest, newest) {
  let ctl = 29,
    atl = 28;
  const out = [];
  for (let d = add(PLAN_START, -120); d <= newest; d = add(d, 1)) {
    let load;
    if (d < PLAN_START) load = earlierLoad(d);
    else
      load = [rideFor(d), liftFor(d), physioFor(d), runFor(d), commuteFor(d)].reduce(
        (t, a) => t + (a?.icu_training_load || 0),
        0,
      );
    ctl += (load - ctl) / 42;
    atl += (load - atl) / 7;
    if (d < oldest) continue;
    const today = d === TODAY;
    out.push({
      id: d,
      ctl: Math.round(ctl * 10) / 10,
      atl: Math.round(atl * 10) / 10,
      rampRate: 0,
      ...(WEAR && !(WEAR === "new" && d >= add(TODAY, -1))
        ? {}
        : {
            restingHR: Math.round(47 + jitter(d + "rhr", 2)),
            hrv: Math.round((today ? 66 : 61) + jitter(d + "hrv", 6)),
            sleepSecs: Math.round((today ? 7.6 : 7.1) * 3600 + jitter(d + "sl", 2400)),
            sleepScore: Math.round(80 + jitter(d + "ss", 8)),
          }),
      // Smart-scale weigh-ins on most mornings (a week away in the autumn with none), slowly coming down.
      ...(rnd(d + "wt") < 0.6 && !(d >= add(TODAY, -62) && d <= add(TODAY, -52)) ? weighIn(d) : {}),
    });
  }
  return out;
}

// ---------- the AI coach, canned ----------
// It sees what the AI would see (the plan context), and answers from it with simple rules.
// The prompt writes dates with their weekday ("Wed 2026-12-02"); the rules below read plain dates.
const plainDays = (text) => String(text).replace(/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun) (\d{4}-\d{2}-\d{2})/g, "$2");
const ctxLines = (text) => plainDays(text).split("\n");
const lineWith = (text, start) => ctxLines(text).find((l) => l.startsWith(start)) || "";
const sessionsIn = (text) =>
  ctxLines(text)
    .map((l) => l.match(/^(\d{4}-\d{2}-\d{2}): ([a-z0-9-]+), ([^,]+), (\d+), (\d+), (\w+)/))
    .filter(Boolean)
    .map(([, date, id, name, min, load, status]) => ({ date, id, name, min: +min, load: +load, status }));
const dayName = (d) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" });

function noteFor(ctx) {
  ctx = plainDays(ctx);
  const today = lineWith(ctx, "TODAY");
  const ss = sessionsIn(ctx);
  const day = (today.match(/TODAY \((\d{4}-\d{2}-\d{2})\)/) || [])[1] || TODAY;
  const next = ss.find((s) => s.date > day && s.status === "planned");
  const ready = (lineWith(ctx, "Readiness today").match(/(\d+)\/100/) || [])[1];
  if (/strength day/.test(today) && /no ride/.test(today))
    return `Strength day with your own coach, so no ride today. Eat well afterwards and keep the legs moving with a short walk; ${next ? `${next.name} on ${dayName(next.date)} is your next ride, and it stays easy-ish because of today's session.` : "the next ride stays easy because of today's session."}`;
  if (/no ride/.test(today))
    return `Rest day: nothing planned, which is where the fitness from this week's rides sinks in. ${next ? `Next up is ${next.name} on ${dayName(next.date)}.` : ""}`.trim();
  const t = ss.find((s) => s.date === day);
  if (!t) return "Ride as planned and keep the easy parts truly easy.";
  if (t.status === "done")
    return `Well done, ${t.name} is in the bag. Sessions like this are what lift the power you can hold for a long climb. Eat something with carbs and protein now, and keep tomorrow easy: it's a strength day.`;
  const w = workoutById(t.id);
  const hard = w && !["endurance", "recovery"].includes(w.cat);
  return hard
    ? `${t.name} today${ready ? ` with readiness at ${ready}` : ""}: you're fresh enough for quality work. Start the first effort a touch under target and build into it; if the last rep fades by more than 5%, call it there.`
    : `${t.name} today: steady zone 2, conversational all the way. It's the volume that builds the base for ${
        lineWith(ctx, "Goal")
          .replace(/^Goal: /, "")
          .split(" on ")[0] || "your goal"
      }, so resist the urge to push the climbs.`;
}

function chatAnswer(planData, messages) {
  const ctx = plainDays(planData).split("\n\n")[0];
  const last = messages.at(-1);
  const question = plainDays(messages.filter((m) => m.role === "user").at(-1).content)
    .split("\n\n")
    .at(-1);
  const ss = sessionsIn(ctx);
  const today = (lineWith(ctx, "Today is").match(/Today is (\d{4}-\d{2}-\d{2})/) || [])[1];
  const text = (t) => ({ response: t });
  const calls = (...fc) => ({ response: "", tool_calls: fc.map((c) => ({ name: c.name, arguments: c.args })) });

  // After a tool ran: pick from find_workouts, or report.
  if (last.role === "tool") {
    const res = JSON.parse(last.content);
    if (last.name === "remember" && !res.error)
      return text(
        "Thanks, I'll keep that in mind: on Friday evenings I'll suggest something short or early in the day, and I won't put a key session there.",
      );
    if (last.name === "find_workouts" && res.workouts?.length) {
      const pick = [...res.workouts].sort((a, b) => b.minutes - a.minutes)[0];
      return calls({ name: "set_ride", args: { date: today, workout_id: pick.id } });
    }
    return text(res.error ? `I couldn't make that change: ${res.error}` : "Done.");
  }
  if (/why is today/i.test(question)) {
    const wk = lineWith(ctx, "This is week").match(/week (\d+) of (\d+), (.+?) phase( \(recovery week\))?/) || [];
    const ready = (lineWith(ctx, "Readiness today").match(/(\d+)\/100/) || [])[1];
    const t = ss.find((s) => s.date === today && s.status !== "skipped");
    const w = t && workoutById(t.id);
    const phase = wk[3]
      ? `You're in week ${wk[1]} of ${wk[2]}, the ${wk[3].toLowerCase()} phase${wk[4] ? ", in a lighter recovery week" : ""}.`
      : "";
    if (!w)
      return text(
        `${phase} Today has no ride: it's ${/strength day/.test(lineWith(ctx, "TODAY")) ? "a strength day with your own coach, and" : "a rest day, and"} the plan keeps hard rides off strength days and the day after them.`.trim(),
      );
    const why =
      {
        endurance: "Steady zone 2 builds the aerobic engine everything else sits on, without adding much fatigue",
        recovery: "An easy spin helps you absorb the work from the last few days",
        tempo: "Tempo builds muscular endurance for long efforts at a steady pace",
        sweetspot:
          "Sweet spot gives the most FTP gain for the fatigue it costs, which is why base and build lean on it",
        threshold: "Threshold work raises your FTP directly",
        vo2max: "VO2max efforts lift your ceiling so threshold has room to grow",
        anaerobic: "Short, very hard efforts sharpen your top end for attacks and climbs",
      }[w.cat] || "It's the key session for this week";
    return text(
      `${phase} ${why}. It sits on Wednesday because Monday and Thursday are your strength days: the plan never puts a hard ride on a strength day or the day after one, so this is when your legs are freshest. ${ready ? `Readiness is ${ready}/100 this morning, so it stays as planned.` : ""}`.trim(),
    );
  }
  if (/away this weekend/i.test(question)) {
    const sat = ss.find((s) => s.date >= today && dow(s.date) === 6 && s.status === "planned");
    const sun = ss.find((s) => s.date >= today && dow(s.date) === 7 && s.status === "planned");
    const fri = sat && add(sat.date, -1);
    const out = [];
    if (sat)
      out.push(
        ss.some((s) => s.date === fri)
          ? { name: "skip_ride", args: { date: sat.date } }
          : { name: "move_ride", args: { from: sat.date, to: fri } },
      );
    if (sun) out.push({ name: "skip_ride", args: { date: sun.date } });
    return out.length ? calls(...out) : text("There's nothing planned this weekend, so you're free to go.");
  }
  if (/45 minutes/i.test(question)) {
    const t = ss.find((s) => s.date === today && s.status === "planned");
    if (!t) {
      const next = ss.find((s) => s.date > today && s.status === "planned");
      return text(
        `No ride is planned today${/strength day/.test(lineWith(ctx, "TODAY")) ? " (it's a strength day with your own coach)" : ""}, so 45 minutes is plenty. ${next ? `Your next ride is ${next.name} on ${dayName(next.date)}; tell me then if you're short on time and I'll swap in a shorter version.` : ""}`.trim(),
      );
    }
    if (t.min <= 45) return text(`Today's ${t.name} is already ${t.min} minutes, so it fits as it is.`);
    const w = workoutById(t.id);
    return calls({ name: "find_workouts", args: { category: w?.cat || "endurance", max_minutes: 45 } });
  }
  if (/strength or mobility session/i.test(question)) {
    // The first day ahead without a ride or strength: half an hour of mobility.
    const free = [1, 2, 3, 4, 5, 6, 7]
      .map((n) => add(today, n))
      .find((d) => !STRENGTH.includes(dow(d)) && !ss.some((s) => s.date === d && s.status !== "skipped"));
    return calls({ name: "set_session", args: { date: free || add(today, 1), session_id: "m-ride-30" } });
  }
  if (/how is my training/i.test(question)) {
    const past = ss.filter((s) => s.date < today);
    const done = past.filter((s) => s.status === "done");
    const missed = past.filter((s) => s.status === "missed");
    const load = done.reduce((t, s) => t + s.load, 0);
    const form = (lineWith(ctx, "Readiness today").match(/Form (-?\d+)/) || [])[1];
    return text(
      `Going well. ${past.length === 1 ? (done.length ? "You did your last planned ride" : "You missed your last planned ride") : `Lately you rode ${done.length} of ${past.length} planned sessions`}${missed.length ? ` (${missed.map((s) => dayName(s.date)).join(", ")} was missed, and the plan simply moved on)` : ""}, about ${load} load in total. ${form != null ? `Form is ${form}, ${+form < -20 ? "a solid training block: keep sleep high" : "so you're absorbing the work well"}.` : ""} FTP has gone from ${FTP_START} to ${FTP} W since the plan started.`.trim(),
    );
  }
  if (/threshold run/i.test(question)) {
    const day = today || TODAY;
    const fri = add(day, (5 - dow(day) + 7) % 7 || 7);
    return calls({
      name: "build_workout",
      args: {
        date: fri,
        sport: "run",
        name: "Threshold run 3×8",
        about: "Settle into each 8 minutes at threshold pace and keep the jogs truly easy.",
        steps: [
          { minutes: 12, from_percent: 70, to_percent: 85, label: "Warm-up" },
          {
            repeat: 3,
            steps: [
              { minutes: 8, percent: 100, label: "Threshold" },
              { minutes: 2, percent: 70, label: "Jog" },
            ],
          },
          { minutes: 10, from_percent: 80, to_percent: 70, label: "Cool-down" },
        ],
      },
    });
  }
  if (/friday evenings/i.test(question))
    return calls({
      name: "remember",
      args: { fact: "You coach your kid's football team on Friday evenings.", branch: "life" },
    });
  if (/recovery week/i.test(question)) {
    const n = +(lineWith(ctx, "This is week").match(/week (\d+) of/) || [])[1];
    return n
      ? calls({ name: "recovery_week", args: { week: n + 1 } })
      : text("I couldn't find next week in your plan.");
  }
  return text(
    "I can explain today's ride, rearrange your week around plans, shorten a session or report how training is going.",
  );
}

// The coach of the rider without a plan (dailycoach.ts) answers in JSON, with a library workout when today's changes.
function dailyAnswerFor(asked) {
  const question = asked.split("\n\n").at(-1);
  const out = (reply, workout_id = null) => JSON.stringify({ reply, workout_id, remember: [], forget: [] });
  if (/why this workout/i.test(question))
    return out(
      "Your knee was sore after Sunday's run, so today is a light spin: it keeps the legs moving without the impact of running. Your recovery numbers are fine, so expect something harder again once the knee feels normal.",
    );
  if (/30 minutes/i.test(question))
    return out("No problem, 30 minutes is enough today. I picked Easy spin 30: same idea, just shorter.", "rec-30");
  if (/run instead/i.test(question))
    return out(
      "I'd wait with that one: your knee was sore after Sunday's run, and a day or two off your feet helps more than an easy run. If it feels normal on Friday, we start with a short, easy run.",
    );
  return out(
    "Steady: you ride and run most weeks, and your fitness is higher than it was 12 weeks ago. Most of it was easy, which is what you want without a race in sight. Keep the easy days easy while the knee settles.",
  );
}

// Stands in for Workers AI (env.AI). input: { messages, tools? }, with the plan data at the end of the system message.
const PLAN_AT = "\n\nPlan data:\n";
function demoAI({ messages, tools }) {
  const [system, ...rest] = messages,
    prompt = system.content;
  if (DAILY && prompt.includes("don't follow a plan")) return { response: dailyAnswerFor(rest.at(-1).content) };
  if (tools) return chatAnswer(prompt.slice(prompt.indexOf(PLAN_AT) + PLAN_AT.length), rest);
  if (prompt.startsWith("You are a friendly, concise cycling coach")) return { response: noteFor(rest[0].content) };
  // JSON answers (AI-built plans, AI daily review) aren't simulated: they fail, so the rules decide.
  throw new Error("not in the demo");
}

// ---------- fetch mock: Intervals.icu ----------
let eventId = 5000;

// ---------- what Garmin sent, made up (as garminpush.ts keeps it) ----------
const datesIn = (a, b) => {
  const out = [];
  for (let d = a; d <= b; d = add(d, 1)) out.push(d);
  return out;
};
const dayMs = (d) => Date.parse(d + "T00:00:00Z"); // demo time zone is UTC
const bbMemo = new Map();
function bbDay(d) {
  // Carries on from the day before: charges while asleep (23:05-07:00), drains through the day, drops in the ride.
  if (bbMemo.has(d)) return bbMemo.get(d);
  const prev = d > add(TODAY, -40) ? bbDay(add(d, -1)) : null;
  const ride = rideFor(d);
  const vals = [];
  let v = prev ? prev.last : 30;
  for (let m = 0; m < 24 * 60; m += 15) {
    const t = dayMs(d) + m * 60e3;
    if (t > Date.now()) break;
    if (m < 7 * 60 || m >= 23 * 60 + 5) v += (100 - v) * 0.045 + jitter(d + m, 0.3);
    else if (ride && m >= 7 * 60 + 5 && m < 7 * 60 + 5 + ride.moving_time / 60) v -= 2.4;
    else v -= 0.55 + rnd(d + "d" + m) * 0.35;
    v = Math.max(5, Math.min(100, v));
    vals.push([t, Math.round(v)]);
  }
  const out = Object.assign(vals, { last: vals.at(-1)?.[1] ?? v });
  bbMemo.set(d, out);
  return out;
}
function sleepNight(d) {
  const long = d === add(TODAY, -3); // long but poor: the week's graph shows its score low, however tall its bar
  const short = d >= add(TODAY, -11) && d <= add(TODAY, -4); // a week of short nights, being caught up since: the sleep debt graph
  const tot = Math.round(
    (d === TODAY ? 8.1 : long ? 8.9 : short ? 6.8 : d > add(TODAY, -4) ? 8.3 : 7.9) * 3600 + jitter(d + "sl", 1000),
  );
  const deep = Math.round(tot * (0.19 + jitter(d + "dp", 0.04))),
    rem = Math.round(tot * (0.22 + jitter(d + "rm", 0.03)));
  return {
    start: dayMs(add(d, -1)) / 1000 + (23 * 60 + 5) * 60,
    secs: tot,
    deep,
    rem,
    light: tot - deep - rem,
    awake: Math.round(180 + rnd(d + "aw") * 600),
    score: d === TODAY ? 86 : long ? 64 : Math.round((short ? 74 : 84) + jitter(d + "ss", 3)),
  };
}
function sentDay(d) {
  const pts = bbDay(d).map(([t, v]) => [t / 1000, v]),
    levels = pts.map((p) => p[1]);
  const acts = activities(d, d).map((a, i) => {
    const run = a.type === "VirtualRun",
      type =
        a.type === "WeightTraining" || a.type === "Workout"
          ? "STRENGTH_TRAINING"
          : run
            ? "TREADMILL_RUNNING"
            : a.type === "VirtualRide"
              ? "VIRTUAL_RIDE"
              : "ROAD_BIKING";
    return {
      id: d.replaceAll("-", "") + i,
      name: a.name,
      type,
      startLocal: a.start_date_local,
      start: Date.parse(a.start_date_local + "Z") / 1000,
      secs: a.moving_time,
      distance: a.distance,
      avgHR: a.average_heartrate,
      maxHR: a.max_heartrate,
      device: type === "ROAD_BIKING" ? "Edge 840" : "Forerunner 965",
    };
  });
  return {
    daily: {
      secs: 86400,
      restingHR: Math.round(47 + jitter(d + "rhr", 2)),
      stressAvg: Math.round(24 + jitter(d + "st", 9)),
    },
    sleep: sleepNight(d),
    hrv: { avg: Math.round((d === TODAY ? 66 : 61) + jitter(d + "hrv", 6)) },
    ...(pts.length ? { stress: { bbHigh: Math.max(...levels), bbLow: Math.min(...levels), off: 0, pts } } : {}),
    ...(dow(d) === 3 ? { vo2: { bike: d < add(TODAY, -14) ? 49 : 50 } } : {}),
    acts: Object.fromEntries(acts.map((a) => [a.id, a])),
  };
}

// What the demo rider has connected to Intervals.icu (Settings, Devices and apps).
const CONNECTED = {
  icu_garmin_health: true,
  icu_garmin_training: true,
  icu_garmin_sync_activities: true,
  icu_garmin_download_wellness: true,
  icu_garmin_upload_workouts: true,
  zwift_user_id: "demo",
  zwift_sync_activities: true,
  zwift_upload_workouts: true,
};
const recordedOn = (a) => ({ ...a, source: a.type === "VirtualRide" ? "ZWIFT" : "GARMIN_CONNECT" });

globalThis.fetch = async (input, init = {}) => {
  const url = String(input);
  if (!url.startsWith("https://intervals.icu/api/v1")) throw new Error("demo: no network (" + url + ")");
  const u = new URL(url);
  const p = u.pathname.replace("/api/v1", "");
  const q = (k) => u.searchParams.get(k);
  if (p === "/athlete/0") return Response.json({ id: "i0", name: "Demo Rider", timezone: TZ, ...CONNECTED });
  if (p === "/athlete/0/sport-settings")
    return Response.json([
      { id: 1, types: ["Ride", "VirtualRide"], ftp: FTP, lthr: 168, max_hr: HR_TOPS.at(-1), hr_zones: HR_TOPS },
      {
        id: 2,
        types: ["Run", "VirtualRun"],
        threshold_pace: RUN_PACE,
        lthr: 174,
        max_hr: 197,
        hr_zones: [142, 155, 164, 173, 178, 183, 197],
      }, // 4:30 /km
    ]);
  if (p === "/athlete/0/wellness") return Response.json(wellness(q("oldest"), q("newest")));
  if (p === "/athlete/0/activity-power-curves") return Response.json(powerCurves(q("secs").split(",").map(Number)));
  if (p === "/athlete/0/activity-pace-curves") return Response.json(paceCurves(q("distances").split(",").map(Number)));
  if (p === "/athlete/0/activities" && q("fields")?.includes("oauth_client_name"))
    return Response.json(activities(q("oldest"), q("newest") > TODAY ? TODAY : q("newest")).map(recordedOn));
  if (p === "/athlete/0/activities")
    return Response.json(
      (q("fields")?.includes("moving_time") ? yearActivities : activities)(
        q("oldest"),
        q("newest") > TODAY ? TODAY : q("newest"),
      ),
    );
  if (/^\/activity\/[^/]+\/streams$/.test(p)) return Response.json(streams(p.split("/")[2]));
  if (p === "/athlete/0/events/bulk") return Response.json(JSON.parse(init.body).map((e) => ({ id: eventId++, ...e })));
  if (/^\/athlete\/0\/events\/\d+$/.test(p)) return new Response("", { status: 200 });
  // Workouts beside the plan, for the Calendar page: one missed, one sent from the library, one by another app.
  if (p === "/athlete/0/events")
    return Response.json(
      [
        {
          id: 500,
          category: "WORKOUT",
          type: "Run",
          name: "Easy run 30",
          start_date_local: add(TODAY, -6) + "T00:00:00",
          moving_time: 1800,
        },
        {
          id: 501,
          category: "WORKOUT",
          type: "Ride",
          name: "Easy spin 30",
          start_date_local: add(TODAY, 1) + "T00:00:00",
          moving_time: 1800,
          icu_training_load: 12,
          external_id: `watts-${add(TODAY, 1)}-rec-30`,
          description: "Short, very easy ride.\n\n- 5m ramp 40-50%\n- 20m 50%\n- 5m ramp 50-40%",
        },
        {
          id: 502,
          category: "WORKOUT",
          type: "Run",
          name: "Easy run with strides",
          start_date_local: add(TODAY, 5) + "T00:00:00",
          moving_time: 2100,
          icu_training_load: 28,
          oauth_client_id: 1,
          description: "- 30m Z2 HR\n\n5x\n- 20s Z5 Pace\n- 40s Z1 HR",
        },
      ].filter((e) => e.start_date_local.slice(0, 10) >= q("oldest") && e.start_date_local.slice(0, 10) <= q("newest")),
    );
  return new Response("not in the demo", { status: 404 });
};

// ---------- build the history ----------
const goal = new URLSearchParams([
  ["type", "event"],
  ["date", EVENT],
  ["name", "Spring Gran Fondo"],
  ["focus", "endurance"],
  ["level", "intermediate"],
  ["day2", "60"],
  ["day3", "75"],
  ["day5", "60"],
  ["day6", "180"],
  ["day7", "120"],
  ["strength", "1"],
  ["strength", "4"],
]);
const parsed = parseGoalForm(goal, PLAN_START);
if (HR) parsed.goal.hr = true; // as the goal page does
if (parsed.error) throw new Error(parsed.error);
const plan = generatePlan(parsed, PLAN_START);
plan.ftpStart = FTP_START;
// Strength: Monday is the rider's own coach's, Thursday is planned here for the equipment at home, with two half hours
// of mobility a week.
const KIT = ["dumbbells", "bench", "band", "pullbar", "gymball", "medball"];
store.set("watts:kit", JSON.stringify(KIT));
store.set("watts:figure", "man");
// The years with enough training for a story: this one and the two before (yearActivities).
store.set("watts:years", JSON.stringify({ at: TODAY, list: [0, 1, 2].map((n) => Number(TODAY.slice(0, 4)) - n) }));
if (!DAILY) plan.gymAuto = { days: [4], mob: 30, fresh: false, kit: KIT, from: PLAN_START };
// Two sessions the rider built: one of their own, and their physio's exercises.
const OWN = [
  {
    id: "my-hotel123",
    kind: "strength",
    n: "Quick one before work",
    about: "No time for the gym: two rounds and done.",
    own: [
      { id: "goblet", sets: 3, reps: 10, rest: 60 },
      { id: "pushup", sets: 3, reps: 12, rest: 45 },
      { id: "pullup", sets: 3, reps: 5, rest: 90 },
      { id: "sideplank", sets: 2, reps: 30, rest: 30 },
    ],
  },
  {
    id: "my-knee1234",
    kind: "physio",
    n: "Knee exercises",
    about: "From my physio, twice a week.",
    own: [
      { id: "stepdown", sets: 3, reps: 10, rest: 45, note: "slow, knee over the toes" },
      { id: "wallsit", sets: 3, reps: 45, rest: 60 },
      { n: "Band pull behind the knee", sets: 3, reps: 15, rest: 30, side: true, note: "red band" },
    ],
  },
].map((o) => {
  const { s, error } = cleanOwn(o);
  if (error || s.own.length !== o.own.length)
    throw new Error(`demo session ${o.n}: ${error || "an exercise is missing"}`);
  return s;
});
store.set("watts:gym", JSON.stringify(OWN));
// The days a strength session was followed in the app: every rep, and the weight the app suggested that day.
const START_KG = { goblet: 15, dbrdl: 15, dbsplit: 12.5, splitsquat: 10, calf: 12.5, row: 17.5 };
async function liftInApp(p, d) {
  const lift = liftFor(d),
    x = gymOn(p, d).find((g) => g.s.kind === "strength" && g.e.auto);
  if (!lift || !x) return false;
  const past = await loadWeights(env),
    items = gymItems(x.s, KIT, x.e.x);
  const kg = (i) => (takesWeight(i.x, x.s) ? nextWeight(i.x, i.reps, past[i.x.id], d).kg || START_KG[i.x.id] || 0 : 0);
  const log = cleanLog(
    x.s,
    items,
    JSON.stringify(items.map((i, k) => [k, Array.from({ length: i.sets }, () => [i.reps, kg(i)])])),
  );
  const at = Date.parse(d + "T18:00:00Z") + lift.moving_time * 1e3,
    sets = items.reduce((n, i) => n + i.sets, 0);
  finishGym(p, x.s, items, d, {
    min: Math.round(lift.moving_time / 60),
    sets,
    of: sets,
    rpe: 7,
    log,
    from: at - lift.moving_time * 1e3,
    at,
  });
  gymOn(p, d).find((g) => g.s.id === x.s.id).e.done.sent = lift.id; // on the watch's recording
  await saveWeights(env, log, d, 7);
  return true;
}
await savePlan(env, plan);
// The rider skipped one weekday ride about ten days ago.
const miss = allSessions(plan).find((s) => s.date >= add(TODAY, -12) && s.date <= add(TODAY, -8) && dow(s.date) < 6);
if (miss) MISSED.add(miss.date);

// The nights and days before it. Then each morning since the plan started, as the cron job would have run it.
if (GARMIN.garminLink)
  for (const d of datesIn(add(PLAN_START, -30), add(PLAN_START, -1)))
    store.set("watts:gday:" + d, JSON.stringify(sentDay(d)));
for (let d = PLAN_START; d <= TODAY; d = add(d, 1)) {
  planCache = await loadPlan(env);
  if (GARMIN.garminLink) for (const x of [add(d, -1), d]) store.set("watts:gday:" + x, JSON.stringify(sentDay(x))); // as far as the day has come
  await runDaily(env, { name: "Demo Rider", athleteId: "i0", apiKey: "demo", ...GARMIN }, d, {
    force: true,
    athlete: { id: "i0", name: "Demo Rider", timezone: TZ, ftp: FTP },
  });
  planCache = await loadPlan(env);
  if (d < TODAY && !DAILY && (await liftInApp(planCache, d))) await savePlan(env, planCache);
}
// This Friday the physio's exercises.
if (!DAILY) {
  const p = await loadPlan(env),
    { error } = putGym(p, OWN[1], gymItems(OWN[1], KIT), add(mondayOf(TODAY), 4), TODAY);
  if (error) throw new Error(error);
  await savePlan(env, p);
  planCache = p;
}
// A couple of RPE answers, as the rider would have given them.
{
  const p = await loadPlan(env);
  for (const s of allSessions(p)
    .filter((x) => x.status === "done")
    .slice(-3, -1))
    s.rpe = workoutById(s.workoutId)?.cat === "endurance" ? 4 : 7;
  await savePlan(env, p);
  planCache = p;
}

// ---------- the Coach's canned answers (real chat + tools on a copy of the plan) ----------
const SUGGESTIONS = [
  "Why is today's workout what it is?",
  "I'm away this weekend, can you rearrange my week?",
  "I only have 45 minutes today.",
  "Which strength or mobility session fits this week?",
  "How is my training going?",
];
// Three more, shown only in the demo (the real chat takes anything): a run built on a cycling plan, moving the
// recovery week, and a fact the coach remembers (About you). They go after the app's own suggestion buttons.
const DEMO_SUGGESTIONS = DAILY
  ? []
  : [
      "Build me a threshold run for Friday.",
      "I'm travelling next week, make it a recovery week.",
      "I coach my kid's football team on Friday evenings, remember that.",
    ];
const athlete = { id: "i0", name: "Demo Rider", timezone: TZ, ftp: FTP, runPace: RUN_PACE, runLthr: 174 };
const replies = {};
const RUN_THR = { ftp: FTP, pace: RUN_PACE, lthr: 174 };
const drafts = {}; // preview cards the demo chat can show, by id: { card, saved, cancelled, savedText }
const draftSet = (cid, d) => {
  const savedText = `Saved ${d.name} for ${photoDay(d.date, TODAY)} (${
    d.min ||
    Math.round(
      d.steps.reduce(function m(t, x) {
        return t + (x.repeat ? x.repeat * x.steps.reduce(m, 0) : x.d || 0);
      }, 0) / 60,
    )
  } min). It's on your plan and in Intervals.icu.`;
  drafts[cid] = {
    card: draftCard(BASE, { ...d, status: "pending" }, cid, TODAY),
    cancelled: draftCard(BASE, { ...d, status: "cancelled" }, cid, TODAY),
    saved: draftCard(BASE, { ...d, status: "saved", savedText }, cid, TODAY),
    savedText,
  };
};
for (const qq of [...SUGGESTIONS, ...DEMO_SUGGESTIONS]) {
  const copy = JSON.parse(store.get("watts:plan"));
  const out = await chat(env, copy, TODAY, athlete, [{ role: "user", text: qq }], { brain: await loadBrain(env) });
  replies[qq] = {
    reply: plainDates(out.reply),
    changes: (out.changes || []).map((c) => plainDates(c)),
    memNote: memNote(out) || null,
  };
  if (out.draft) {
    const cid = "demo" + Object.keys(drafts).length;
    draftSet(cid, withThr(out.draft, RUN_THR));
    replies[qq] = {
      reply: [out.changes?.length ? plainDates(out.reply) : "", draftReply(out.draft, TODAY)].filter(Boolean).join(" "),
      changes: out.changes || [],
      draft: cid,
    };
  }
}
// A workout photo: whatever the visitor sends, this whiteboard (as the AI would read it) comes back, for tomorrow.
const photoCid = "demophoto";
const photoDraft = toDraft(
  {
    kind: "ride",
    name: "VO2max 4×3",
    date: add(TODAY, 1),
    lines: ["WU 15 min lengvai → Z3", "4 x 3 min Z5, T 3 min", "10 min Z2", "lengvai 10 min"],
    steps: [
      { minutes: 15, from_percent: 45, to_percent: 70, label: "Warm-up" },
      {
        repeat: 4,
        steps: [
          { minutes: 3, percent: 110, label: "Z5" },
          { minutes: 3, percent: 50, label: "Easy" },
        ],
      },
      { minutes: 10, percent: 65, label: "Z2" },
      { minutes: 10, from_percent: 55, to_percent: 40, label: "Cool-down" },
    ],
  },
  TODAY,
  FTP,
);
const photoCard = (status, extra = {}) => draftCard(BASE, { ...photoDraft, status, ...extra }, photoCid, TODAY);
const photo = {
  cid: photoCid,
  reply: draftReply(photoDraft, TODAY),
  note: "Demo: the camera button sends a sample whiteboard photo, read as this workout. Tap it again for a strength one.",
  card: photoCard("pending"),
  cancelled: photoCard("cancelled"),
  saved: photoCard("saved", {
    savedText: `Saved ${photoDraft.name} for ${photoDay(photoDraft.date, TODAY)} (59 min). It's on your plan and in Intervals.icu.`,
  }),
  savedText: `Saved ${photoDraft.name} for ${photoDay(photoDraft.date, TODAY)} (59 min). It's on your plan and in Intervals.icu.`,
};

// The camera button's second photo: a coach's strength session, half in Lithuanian, matched to the exercise library.
const boardCid = "demoboard";
const boardDraft = toDraft(
  {
    kind: "strength",
    name: "Strength from the whiteboard",
    date: add(TODAY, 1),
    lines: [
      "Jėga",
      "Pritūpimai 4x6 60 kg",
      "RDL 3x8 50 kg",
      "Prisitraukimai 3x6",
      "Bulgarian split squat 3x8",
      "Lenta 3x45 s",
    ],
    exercises: [
      { text: "Pritūpimai 4x6 60 kg", name: "Back squat", sets: 4, reps: 6, weight: "60 kg" },
      { text: "RDL 3x8 50 kg", name: "Romanian deadlift", sets: 3, reps: 8, weight: "50 kg" },
      { text: "Prisitraukimai 3x6", name: "Pull-up", sets: 3, reps: 6 },
      { text: "Bulgarian split squat 3x8", name: "Bulgarian split squat", sets: 3, reps: 8 },
      { text: "Lenta 3x45 s", name: "Plank", sets: 3, seconds: 45 },
    ],
  },
  TODAY,
  FTP,
);
if (boardDraft.kind !== "gym" || boardDraft.items.some((i) => !i.id))
  throw new Error("the demo's strength whiteboard wasn't read");
const boardCard = (status, extra = {}) => draftCard(BASE, { ...boardDraft, status, ...extra }, boardCid, TODAY);
const boardSaved = `Saved ${boardDraft.name} for ${photoDay(boardDraft.date, TODAY)} (${boardDraft.min} min). It's also under Your sessions, to use again.`;
photo.next = {
  cid: boardCid,
  reply: draftReply(boardDraft, TODAY),
  note: "Demo: this time a sample strength whiteboard, matched to the exercise library.",
  card: boardCard("pending"),
  cancelled: boardCard("cancelled"),
  saved: boardCard("saved", { savedText: boardSaved }),
  savedText: boardSaved,
};

// Sign-in for the pages: a session in KV for an all-zero cookie.
const SID = "0".repeat(48);
await USERS.put("watts:sid:" + (await sha256(SID)), "{}");

// One exchange already on the page, so it doesn't open empty.
await USERS.put(
  "watts:chat",
  JSON.stringify([
    { role: "user", text: SUGGESTIONS[0], at: new Date().toISOString() },
    { role: "model", text: replies[SUGGESTIONS[0]].reply, changes: [], at: new Date().toISOString() },
  ]),
);

// The rider without a plan, on daily suggestions (40% runs).
if (DAILY) {
  store.delete("watts:plan");
  store.set(
    "watts:suggest",
    JSON.stringify({
      prefs: {
        sport: "both",
        runShare: 40,
        minutes: { 1: 0, 2: 60, 3: 75, 4: 0, 5: 45, 6: 120, 7: 90 },
        level: "intermediate",
        gym: {
          strength: 1,
          mob:
            [30, 10, 60].find((m) => Math.floor(Date.parse(TODAY) / 864e5) % (m === 10 ? 2 : m === 30 ? 3 : 7) === 0) ||
            30,
        },
      },
      picks: {
        [TODAY]: {
          id: "rec-45",
          seed: 0,
          kind: "recovery",
          sport: "ride",
          cat: "recovery",
          why: "Picked with your coach in chat.",
          at: new Date().toISOString(),
        },
      },
    }),
  );
  const at = new Date().toISOString();
  store.set(
    "watts:chat",
    JSON.stringify([
      { role: "user", text: "My knee is a bit sore after Sunday's run. Can I do something short and easy today?", at },
      {
        role: "model",
        text: "Yes, keep it easy and off your feet today: I swapped in Easy spin 45, a light spin that keeps the legs moving without loading the knee. If it still hurts on Thursday, tell me and I'll keep the runs short this week.",
        changes: ["Today's suggestion is now Easy spin 45."],
        remembered: [{ text: "Your knee gets sore after long runs.", branch: "health" }],
        at,
      },
    ]),
  );
  // The suggested questions, answered by the real chat, each from this same state.
  const { DAILY_SUGGESTIONS } = await import("../src/watts/coach/coachpage.js");
  const before = new Map(store);
  for (const k of Object.keys(replies)) delete replies[k];
  for (const qq of DAILY_SUGGESTIONS) {
    const res = await worker.fetch(
      new Request(ORIGIN + "/watts-next/coach", {
        method: "POST",
        headers: { cookie: "watts_sid=" + SID, origin: ORIGIN, accept: "application/json" },
        body: new URLSearchParams({ q: qq }),
      }),
      env,
      {},
    );
    const o = await res.json();
    if (o.error || !o.reply) throw new Error(`no answer to "${qq}": ${o.reply}`);
    replies[qq] = { reply: o.reply, changes: o.changes || [], memNote: o.memNote || null };
    store.clear();
    for (const [k, v] of before) store.set(k, v);
  }
}

// ---------- the other two passes first ----------
// Evening: the coach's answer about today's ride goes on the main Coach page. No plan: its workout links open pages of
// the main demo. Each leaves a pass.json with those answers and links.
const beside = (name) => OUT.replace(/\/$/, "") + "-" + name;
const PASS = "pass.json",
  MAIN_PASS = !DAILY && !EVENING;
const wanted = new Set(); // main demo pages the other passes link to
const asks = {};
if (MAIN_PASS && !process.env.DEMO_APP) {
  for (const [name, flag] of [
    ["evening", "DEMO_EVENING"],
    ["no-plan", "DEMO_DAILY"],
  ]) {
    const out = beside(name);
    const r = spawnSync(process.execPath, [...process.execArgv, fileURLToPath(import.meta.url), out, MAIN], {
      stdio: "inherit",
      env: { ...process.env, DEMO_TODAY: TODAY, [flag]: "1" },
    });
    if (r.status !== 0) process.exit(1);
    const left = JSON.parse(readFileSync(join(out, PASS), "utf8"));
    if (name === "evening") Object.assign(asks, left.asks);
    for (const route of left.wanted) wanted.add(route);
    rmSync(join(out, PASS));
  }
}

// ---------- a small library ----------
// The demo's library shows a few workouts of each type instead of all of them. Workouts the demo's own days use keep
// their pages, also when they aren't in the lists.
const PER_TYPE = 3;
const GYM_SAMPLE = [
  "s-learn",
  "s-glutes",
  "s-heavy-30",
  "s-keep-10",
  "s-sprint",
  "s-core",
  "s-calves",
  "s-hotel",
  "s-ball-core",
  "s-med-power",
  "m-pre-ride",
  "m-pre-run",
  "m-hips",
  "m-evening-30",
  "m-full-30",
  "m-roll-legs",
];
const FULL = {
  ride: libraryFor("ride").length,
  run: libraryFor("run").length,
  session: GYM.length,
  exercise: EXERCISES.length,
};
const SAMPLE = {};
if (MAIN_PASS) {
  const planned = new Set(allSessions(planCache).map((s) => s.workoutId));
  // From the easiest to the hardest, evenly spread; the ones on the plan first when a type has enough of them.
  const spread = (list, n) =>
    list.length <= n ? list : Array.from({ length: n }, (_, i) => list[Math.round((i * (list.length - 1)) / (n - 1))]);
  for (const sport of ["ride", "run"]) {
    const lib = libraryFor(sport);
    const picked = new Set(
      categoriesFor(sport).flatMap((c) => {
        const all = lib.filter((w) => w.cat === c.id).sort((a, b) => a.level - b.level || a.duration - b.duration),
          on = all.filter((w) => planned.has(w.id));
        return spread(on.length >= PER_TYPE ? on : all, PER_TYPE);
      }),
    );
    SAMPLE[sport] = lib.filter((w) => picked.has(w));
  }
  // Sessions: the ones above and those on a day or linked from another pass. Exercises: what those sessions use.
  const onDays = gymAhead(planCache, PLAN_START);
  const linked = [...wanted].map((route) => route.match(/^\/workouts\/session\/([^/?]+)/)?.[1]);
  const ids = new Set([...GYM_SAMPLE, ...onDays.map((x) => x.s.id), ...linked]);
  for (const id of GYM_SAMPLE) if (!GYM.some((s) => s.id === id)) throw new Error(`no session ${id} in the library`);
  const sessions = GYM.filter((s) => ids.has(s.id));
  const items = [
    ...[...sessions, ...OWN].map((s) => gymItems(s, KIT)),
    ...onDays.map((x) => gymItems(x.s, KIT, x.e.x)),
  ].flat();
  const used = new Set(items.flatMap((i) => [i.x.id, i.instead?.id]));
  GYM.splice(0, GYM.length, ...sessions);
  EXERCISES.splice(0, EXERCISES.length, ...EXERCISES.filter((x) => used.has(x.id)));
}
// The rides and runs are cut only while their list is drawn: the plan looks its workouts up in the same arrays.
async function withSample(route, draw) {
  if (!MAIN_PASS || !/^\/workouts(\?|$)/.test(route)) return draw();
  const cut = ["ride", "run"].map((sport) => [libraryFor(sport), [...libraryFor(sport)], SAMPLE[sport]]);
  for (const [lib, , few] of cut) lib.splice(0, lib.length, ...few);
  try {
    return await draw();
  } finally {
    for (const [lib, all] of cut) lib.splice(0, lib.length, ...all);
  }
}

// ---------- crawl and write ----------
const SKIP = [/^\/settings\//, /^\/logout/, /^\/login/, /^\/coach\/reply/, /^\/refresh/];
// Pages the no-plan demo links to in the main one.
const IN_MAIN = EVENING ? [new RegExp(`^/(?!(day|share)/${TODAY}|$)`)] : DAILY ? [/^\/workouts/] : [];
// "Ask" on a finished ride opens the coach with a question about it: the question, with the canned answer.
async function askAbout(route, rel) {
  const q = new URL(rel, ORIGIN).searchParams.get("ask"),
    d = route.match(/\d{4}-\d\d-\d\d/)?.[0] || TODAY;
  if (!q || asks[q]) return;
  const s = sessionOn(await loadPlan(env), d),
    line = s?.actual?.debrief;
  if (!line) return;
  const missed = (s.actual.score ?? 10) < 8;
  asks[q] = {
    reply: plainDates(
      `${missed ? "A useful ride, even if it wasn't all to plan." : "That was a good one."} What I see in it: ${line.replace(/\.$/, "")}. Next time, ${missed ? "start the first effort a little under target so there's something left for the last one" : /^steady/.test(line) ? "hold the same even power for a little longer" : "keep the same start and let the last effort be the strongest"}.`,
    ),
    changes: [],
  };
}
const KEEP_PARAMS = new Set(["c", "d", "s", "do", "m", "v"]); // library filters (category, length, sport), the calendar's month or view and the season simulator's change; other query strings (flash messages, "for" a day) are dropped
function staticPath(rel) {
  const u = new URL(rel, ORIGIN);
  let path = u.pathname.replace(/\/$/, "") || "";
  let params = [...u.searchParams].filter(([k]) => KEEP_PARAMS.has(k)).sort();
  // The library is filtered by type or by length, not both: with a few workouts of each type most pairs would be empty.
  if (u.pathname === "/workouts" && u.searchParams.get("c")) params = params.filter(([k]) => k !== "d");
  if (params.length) path += "/q-" + params.map(([k, v]) => `${k}-${v}`).join("_");
  return {
    route: u.pathname + (params.length ? "?" + new URLSearchParams(params) : ""),
    href: BASE + path + "/" + u.hash,
    file: join(path, "index.html"),
  };
}
// Settings is drawn as a rider who isn't the owner sees it (no riders to approve, no instant updates): a second rider
// with a copy of the demo rider's data (watts:u:<id>:..., rider.ts), signed in with a session of their own.
const RIDER = "i7",
  RIDER_SID = "1".repeat(48);
{
  const month = TODAY.slice(0, 7);
  for (const [k, v] of [...store])
    if (/^watts:(?!sid:|owner|u:|rider|vapid|webhook)/.test(k)) store.set(`watts:u:${RIDER}:${k.slice(6)}`, v);
  store.set(
    `watts:u:${RIDER}:claude-use:${month}`,
    JSON.stringify({ msgs: 24, input: 31000, cacheRead: 210000, cacheWrite: 46000, output: 9800 }),
  );
  store.set(
    "watts:rider:" + RIDER,
    JSON.stringify({
      name: "Demo Rider",
      athleteId: RIDER,
      accessToken: "demo",
      ...GARMIN,
      anthropicKey: "demo",
      anthropicSavedAt: "2026-12-01T00:00:00Z",
      consent: { v: CONSENT_V, at: "2026-12-23T00:00:00Z" },
    }),
  );
  store.set(
    "watts:riders",
    JSON.stringify({ [RIDER]: { name: "Demo Rider", approved: true, at: "2026-11-01T00:00:00Z" } }),
  );
  store.set("watts:sid:" + (await sha256(RIDER_SID)), JSON.stringify({ athleteId: RIDER }));
}
// The phone app's sample day (app/tools/sample.mjs): only what its API says, and no page is drawn.
if (process.env.DEMO_APP) {
  Object.assign(env, { APNS_KEY: "x", APNS_KEY_ID: "x", APNS_TEAM_ID: "x" }); // so its Notifications can be turned on
  const ask = async (path, sid = SID) =>
    (
      await worker.fetch(
        new Request("https://watts-next.cc/api/v1/" + path, { headers: { authorization: "Bearer " + sid } }),
        env,
        {},
      )
    ).text();
  writeFileSync(join(process.env.DEMO_APP, EVENING ? "after.json" : "before.json"), await ask("today"));
  // What the sample's days can share, the years, and the session builder.
  const share = {},
    sharing = async (text) => {
      for (const [, path] of text.matchAll(/"\/share\/([^"?]+)/g))
        share[path] ||= JSON.parse(await ask("share/" + path));
    };
  if (EVENING) {
    await sharing(await ask("today"));
    writeFileSync(join(process.env.DEMO_APP, "share-after.json"), JSON.stringify(share));
  }
  if (!EVENING) {
    const settings = JSON.parse(await ask("settings", RIDER_SID));
    writeFileSync(
      join(process.env.DEMO_APP, "more.json"),
      JSON.stringify({
        settings,
        push: JSON.parse(await ask("push")),
        health: JSON.parse(await ask("health")),
        about: JSON.parse(await ask("about")),
        calendar: { ...JSON.parse(await ask("calendar")), first: TODAY.slice(0, 7) }, // earlier months are asked for
        exercise: { goblet: JSON.parse(await ask("exercise/goblet")) },
      }),
    );
    const pages = {};
    for (const p of ["readiness", "progress", "profile", "profile?s=ride", "profile?s=run"])
      pages[p] = { ...JSON.parse(await ask(p)), check: false };
    writeFileSync(join(process.env.DEMO_APP, "pages.json"), JSON.stringify(pages));
    const plan = JSON.parse(await ask("plan")),
      at = plan.weeks.findIndex((w) => w.current),
      days = {};
    // The days around today: every one of them would make the app bigger for little.
    for (const date of new Set(
      plan.weeks.slice(Math.max(0, at - 1), at + 2).flatMap((w) => w.lines.map((l) => l.date)),
    ))
      days[date] = JSON.parse(await ask("day/" + date));
    await sharing(JSON.stringify(days));
    const build = {};
    for (const id of ["", "s-heavy-30", ...OWN.map((x) => x.id)])
      build[id] = JSON.parse(await ask("build" + (id && "/" + id)));
    writeFileSync(
      join(process.env.DEMO_APP, "share.json"),
      JSON.stringify({
        share,
        years: JSON.parse(await ask("years")),
        year: { [TODAY.slice(0, 4)]: JSON.parse(await ask("year/" + TODAY.slice(0, 4))) },
        build,
      }),
    );
    const season = {}; // each change with what it starts at
    for (const what of ["off", "skip", "add", "hours"]) season[what] = JSON.parse(await ask("season?do=" + what));
    writeFileSync(
      join(process.env.DEMO_APP, "plan.json"),
      JSON.stringify({ plan: { ...plan, check: false }, days, season }),
    );
    // A few of each library, and what opens from them.
    const library = {},
      workout = {},
      session = {},
      names = { ride: SAMPLE.ride, run: SAMPLE.run };
    for (const s of ["ride", "run", "strength", "mobility"]) {
      const l = JSON.parse(await ask("library?s=" + s)),
        some = names[s]?.map((w) => w.id);
      if (some)
        Object.assign(l, {
          list: l.list.filter((x) => some.includes(x.id)),
          order: l.order.filter((id) => some.includes(id)),
        });
      library[s] = l;
      for (const x of l.list)
        (some ? workout : session)[x.id] = JSON.parse(await ask((some ? "workout/" : "session/") + x.id));
    }
    writeFileSync(join(process.env.DEMO_APP, "library.json"), JSON.stringify({ library, workout, session }));
    // The chat: a question, a ride read from a photo and saved, and a strength session waiting to be.
    const at0 = new Date().toISOString(),
      msg = (role, cid, more) => ({ role, cid, at: at0, ...more });
    const small = (name) => "data:image/jpeg;base64," + readFileSync(new URL(name, import.meta.url)).toString("base64");
    store.set(
      `watts:chat`,
      JSON.stringify([
        msg("user", "sample1", { text: SUGGESTIONS[0] }),
        msg("model", "sample1", { text: replies[SUGGESTIONS[0]].reply }),
        msg("user", "sample2", { text: "", photo: small("whiteboard.jpg") }),
        msg("model", "sample2", {
          text: photo.reply,
          draft: { ...photoDraft, status: "saved", savedText: photo.savedText },
        }),
        msg("user", "sample3", { text: "And this one for Friday?", photo: small("whiteboard-strength.jpg") }),
        msg("model", "sample3", {
          text: draftReply({ ...boardDraft, date: add(TODAY, 2) }, TODAY),
          draft: { ...boardDraft, date: add(TODAY, 2), status: "pending" },
        }),
      ]),
    );
    writeFileSync(join(process.env.DEMO_APP, "coach.json"), await ask("coach"));
    // The setup guide as a new rider has it, and the lessons, two of them done.
    store.set(`watts:u:${RIDER}:start`, JSON.stringify({ at: "2026-12-14T08:00:00Z", done: [] }));
    store.set("watts:learn", JSON.stringify({ at: TODAY, read: ["easy", "zones"] }));
    writeFileSync(
      join(process.env.DEMO_APP, "learn.json"),
      JSON.stringify({
        setup: JSON.parse(await ask("setup", RIDER_SID)),
        learn: { ride: JSON.parse(await ask("learn?s=ride")), run: JSON.parse(await ask("learn?s=run")) },
      }),
    );
    // The forms about the plan; then the second rider without one, on daily suggestions.
    const forms = {};
    for (const id of ["plan", "week", "thisweek", "strength", "daily"]) forms[id] = JSON.parse(await ask("form/" + id));
    store.delete(`watts:u:${RIDER}:plan`);
    store.set(
      `watts:u:${RIDER}:suggest`,
      JSON.stringify({
        prefs: {
          sport: "both",
          runShare: 30,
          minutes: { 1: 0, 2: 60, 3: 60, 4: 0, 5: 45, 6: 120, 7: 90 },
          level: "intermediate",
        },
        picks: {},
      }),
    );
    writeFileSync(
      join(process.env.DEMO_APP, "forms.json"),
      JSON.stringify({ forms, daily: JSON.parse(await ask("today", RIDER_SID)) }),
    );
  }
  process.exit(0);
}
const attr = (t) => t.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const askLinks = [];
const pages = new Map(); // route -> html
const files = new Map(); // path -> what's in it
const queue = ["/", ...wanted];
const seen = new Set(queue);
while (queue.length) {
  const route = queue.shift();
  const res = await withSample(route, () =>
    worker.fetch(
      new Request(ORIGIN + "/watts-next" + route, {
        headers: { cookie: "watts_sid=" + (route === "/settings" || route === "/setup" ? RIDER_SID : SID) },
      }),
      env,
      {},
    ),
  ); // no waitUntil: pages are worked out in full (no checks left for later)
  if (res.status !== 200) {
    console.warn("skip", route, res.status);
    continue;
  }
  let html = await res.text();
  html = html.replace(/href="\/watts-next([^"]*)"/g, (all, rel) => {
    let r = (rel || "/").replace(/&#39;/g, "%27").replace(/&amp;/g, "&"); // JSX pages write & in links as &amp; (valid HTML)
    const ask = r.startsWith("/coach?ask=") ? r.slice("/coach".length) : "";
    if (ask) askLinks.push([route, r]);
    if (/^\/(terms|privacy)$/.test(r)) return `href="https://watts-next.cc${r}"`; // the real ones, not copies
    if (SKIP.some((re) => re.test(r))) return `href="#" data-demo-off`;
    if (/\.(png|webmanifest|js)(\?|$)/.test(r)) return all;
    // The calendar's weeks and days: only those around today, or there'd be a page for every day of two years.
    const cal = r.match(/^\/calendar\?v=(two|week|day)&d=([\d-]{10})$/);
    if (cal) {
      const days = (a, b) => (Date.parse(b) - Date.parse(a)) / 864e5,
        step = { two: 14, week: 7, day: 1 }[cal[1]],
        by = (days(mondayOf(TODAY), mondayOf(cal[2])) / step) | 0;
      if (step === 1 ? Math.abs(days(TODAY, cal[2])) > 3 : Math.abs(by) > 1) return `href="#" data-demo-off`;
      if (step > 1) r = "/calendar?v=" + cal[1] + (by ? "&d=" + add(TODAY, by * step) : "");
    }
    const sp = staticPath(r);
    if (IN_MAIN.some((re) => re.test(r))) wanted.add(sp.route);
    if (IN_MAIN.some((re) => re.test(r))) return `href="${MAIN}${sp.href.slice(BASE.length)}${attr(ask)}"`;
    if (!seen.has(sp.route)) {
      seen.add(sp.route);
      queue.push(sp.route);
    }
    return `href="${sp.href}${attr(ask)}"`;
  });
  pages.set(route, html);
  // A year's story asks for its cards; here they lie beside the page as a file.
  if (/^\/year\/\d+$/.test(route)) {
    const story = await worker.fetch(
      new Request(`${ORIGIN}/watts-next${route}/cards`, { headers: { cookie: "watts_sid=" + SID } }),
      env,
      {},
    );
    const text = await story.text();
    if (!JSON.parse(text).cards) throw new Error(`no story for ${route}: ${text}`);
    files.set(route + "/cards.json", text);
  }
}
for (const [route, r] of askLinks) await askAbout(route, r);

function finish(html, route) {
  // Forms keep their real actions (demo.js stops them); point them under the demo path for readability.
  html = html
    .replace(/action="\/watts-next/g, `action="${BASE}`)
    .replace(/(['"])\/watts-next(\/|['"])/g, `$1${BASE}$2`);
  // No home-screen app bits: manifest, service worker, apple tags.
  html = html
    .replace(/<link rel="manifest"[^>]*>\n?/, "")
    .replace(/<link rel="apple-touch-icon"[^>]*>\n?/, "")
    .replace(/<meta name="(mobile-web-app-capable|apple-mobile-web-app-[a-z-]+)"[^>]*>/g, "")
    .replace(/<script>\s*if \("serviceWorker"[^<]*<\/script>/, "")
    .replace(/href="[^"]*\/icon-192\.png(\?v=\d+)?"/, `href="${BASE}/icon-192.png$1"`)
    .replaceAll('src="/watts-next/garmin-connect.png"', `src="${MAIN}/garmin-connect.png"`);
  html = html.replace(/(data-src="[^"]*\/year\/\d+\/cards)"/, '$1.json"');
  // The 3D athlete's script is written once, for the main demo.
  if (BASE !== MAIN) html = html.replaceAll(`${BASE}/figure.js`, `${MAIN}/figure.js`);
  // Settings: nobody should type a real key into a demo, so the key fields are off. The demo never
  // subscribes to notifications: the row always reads Off, whatever the visitor's browser allows, without its script and
  // key (made anew on every build), and Turn on shows a note (demo.js).
  // Only offered with the database, which the demo runs without.
  if (route === "/settings")
    html = html.replace(
      '<div class="actrow" id="terms">',
      '<form class="actrow" method="post" action="/watts-next/logout/others"><span><b>Sign out on other devices</b><small>Ends every other sign-in and its notifications. You stay signed in here.</small></span><button class="ghost small" type="submit">Sign out others</button></form>$&',
    );
  if (route === "/settings" || route === "/setup")
    html = html
      .replace(
        /<input([^>]*) type="password"([^>]*?)\/?>/g,
        (all, a, b) =>
          `<input${a} type="password"${b.replace(/ placeholder="[^"]*"/, "")} placeholder="Not needed in the demo" disabled>`,
      )
      .replace(/ data-key="[^"]*"/, ' data-key=""')
      .replace(/<script>\s*\(function \(\) \{\s*var c = document\.getElementById\("pushcard"\)[\s\S]*?<\/script>/, "")
      .replace(/(id="push-s">)Checking\.\.\./, "$1Off. Nothing is sent to this device.")
      .replace(/(id="push-b") hidden(="")?/, "$1");
  // The library lists: say that this is a sample, and no length menu on a type's page (staticPath).
  if (/^\/workouts(\/exercises)?(\?|$)/.test(route)) {
    html = html.replace(
      /<div class="wkgrid/,
      `<p class="note demo-lib">A small sample for the demo. The app has ${FULL.ride} rides, ${FULL.run} runs, ${FULL.session} strength and mobility sessions and ${FULL.exercise} exercises.</p>$&`,
    );
    if (/[?&]c=/.test(route))
      html = html.replace(
        /<details class="wklen"><summary[^>]*>[^<]*<\/summary><nav aria-label="Length">[\s\S]*?<\/details>/,
        "",
      );
  }
  // The camera button in the demo never opens the camera or a file picker: the label no longer points at the file
  // input, and the input is disabled (demo.js sends the sample photo through it instead).
  html = html
    .replace(
      /<input type="file" id="photo"([^>]*?)\/?>/,
      '<input type="file" id="photo"$1 disabled tabindex="-1" aria-hidden="true">',
    )
    .replace('<label for="photo" class="pbtn"', '<label class="pbtn" role="button" tabindex="0"');
  // demo.js and demo.css carry a version, so a browser holding an older copy picks up the new one.
  const v = (f) =>
    createHash("sha256")
      .update(readFileSync(join(HERE, f)))
      .digest("hex")
      .slice(0, 10);
  const extra = `<link rel="stylesheet" href="${BASE}/demo.css?v=${v("demo.css")}"><script>window.DEMO=${JSON.stringify({ base: BASE, home: "/portfolio", replies: route === "/coach" ? replies : null, drafts: route === "/coach" ? drafts : null, photo: route === "/coach" && !DAILY ? photo : null, daily: DAILY, evening: EVENING, main: MAIN })}</script><script src="${BASE}/demo.js?v=${v("demo.js")}"></script>`;
  html = html.replace("</head>", extra + "</head>");
  // The demo-only suggestions, after the app's own.
  if (route === "/coach") {
    html = html.replace(
      /(<form[^>]*class="sugg"[^>]*>[\s\S]*?)(<\/form>)/,
      (all, head, end) =>
        head +
        DEMO_SUGGESTIONS.map((t) => `<button type="submit" name="q" value="${attr(t)}">${attr(t)}</button>`).join("") +
        end,
    );
  }
  html = html.replace(
    /<body([^>]*)>/,
    `<body$1><div class="demo-bar"><span><b>Demo</b> with made-up sample data. Changes aren't saved.</span><span class="demo-links">${DAILY ? `<a href="${MAIN}/">See it with a plan</a>` : `<a href="${MAIN}/no-plan/">See it without a plan</a>`}<a href="/portfolio">← Portfolio</a></span></div>`,
  );
  return html;
}

if (!EVENING) Object.assign(replies, asks);
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
let bytes = 0;
for (const [route, html] of pages) {
  const { file } = staticPath(route);
  const out = finish(html, route);
  mkdirSync(dirname(join(OUT, file)), { recursive: true });
  writeFileSync(join(OUT, file), out);
  bytes += out.length;
}
for (const [file, text] of files) writeFileSync(join(OUT, file), text);
const icon = pwaResponse("/watts-next", "/icon-192.png", "GET");
writeFileSync(join(OUT, "icon-192.png"), Buffer.from(await icon.arrayBuffer()));
if (MAIN_PASS) copyFileSync(join(HERE, "../public/watts-next/garmin-connect.png"), join(OUT, "garmin-connect.png")); // Garmin's row in Settings
if (MAIN_PASS) writeFileSync(join(OUT, "figure.js"), await pwaResponse("/watts-next", "/figure.js", "GET").text()); // the 3D athlete
if (MAIN_PASS) cpSync(join(HERE, "../public/watts-next/athlete"), join(OUT, "athlete"), { recursive: true });
writeFileSync(join(OUT, "skel.js"), await pwaResponse("/watts-next", "/skel.js", "GET").text()); // the skeletons
copyFileSync(join(HERE, "demo.css"), join(OUT, "demo.css"));
copyFileSync(join(HERE, "demo.js"), join(OUT, "demo.js"));
if (!MAIN_PASS) writeFileSync(join(OUT, PASS), JSON.stringify({ asks, wanted: [...wanted] }));
if (MAIN_PASS) for (const f of ["whiteboard.jpg", "whiteboard-strength.jpg"]) copyFileSync(join(HERE, f), join(OUT, f)); // the sample photos the demo's camera button sends
console.log(`wrote ${pages.size} pages (${Math.round(bytes / 1024)} KB) to ${OUT}, today = ${TODAY}`);
if (MAIN_PASS) for (const name of ["evening", "no-plan"]) renameSync(beside(name), join(OUT, name));
