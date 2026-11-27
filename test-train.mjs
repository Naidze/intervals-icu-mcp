// Tests for /train (owner-only training coach): mock KV + Intervals.icu, drive the worker end to end.
import worker from "./src/index.js";
import { WORKOUTS, CATEGORIES, metrics, toIntervalsText, workoutById } from "./src/train/workouts.js";
import { powerGraph, stepRows, summaryLine } from "./src/train/graph.js";

const store = new Map();
const USERS = {
  async get(k, type) { const v = store.get(k); return v == null ? null : type === "json" ? JSON.parse(v) : v; },
  async put(k, v) { store.set(k, v); },
  async delete(k) { store.delete(k); },
  async list({ prefix }) { return { keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }; },
};
const env = { USERS, ADMIN_TOKEN: "admintok", PATH_TOKEN: "legacy", INTERVALS_API_KEY: "ownerkey" };
// a member record, as /join creates it
store.set("user:h1", JSON.stringify({ name: "Naidze", athleteId: "i1", apiKey: "memberkey" }));
store.set("athlete:i1", "h1");

const calls = [];
globalThis.fetch = async (url, init = {}) => {
  const key = atob(init.headers.Authorization.slice(6)).split(":")[1];
  calls.push({ url: String(url), key, init });
  if (url.endsWith("/athlete/0")) return Response.json({ id: "i1", name: key === "memberkey" ? "Naidze Member" : "Naidze Owner", timezone: "Europe/Vilnius" });
  if (url.endsWith("/athlete/0/sport-settings")) return Response.json([{ types: ["Ride", "VirtualRide"], ftp: key === "memberkey" ? 250 : 230 }]);
  if (url.includes("/events/bulk")) return Response.json(JSON.parse(init.body).map((e, i) => ({ id: 900 + i, ...e })));
  if (url.includes("/athlete/0/events?")) return Response.json([{ category: "WORKOUT", name: "Sweet spot 2×20", start_date_local: "2026-11-28T00:00:00", moving_time: 4380 }, { category: "NOTE", name: "Travel", start_date_local: "2026-11-29T00:00:00" }]);
  return new Response("?", { status: 404 });
};

let n = 0;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } n++; console.log("ok -", m); };
const O = "https://naidzinavicius.dev";
let cookie = "";
const req = (path, init = {}) => worker.fetch(new Request(O + path, { ...init, headers: { ...(cookie ? { cookie } : {}), ...(init.headers || {}) } }), env);
const post = (path, fields, headers = {}) => req(path, { method: "POST", body: new URLSearchParams(fields), headers: { origin: O, ...headers } });

// --- library maths ---
assert(WORKOUTS.length >= 40, `library has ${WORKOUTS.length} workouts`);
assert(new Set(WORKOUTS.map((w) => w.id)).size === WORKOUTS.length, "workout ids are unique");
assert(CATEGORIES.every((c) => WORKOUTS.some((w) => w.cat === c.id)), "every category has workouts");
assert(WORKOUTS.every((w) => w.level >= 1 && w.level <= 10 && w.tss > 0 && w.duration > 0), "every workout has level, load and duration");
const m = metrics([{ d: 3600, p: 100 }]);
assert(m.tss === 100 && m.if === 1 && m.duration === 3600, "1 h at FTP = 100 TSS, IF 1.00");
assert(metrics([{ d: 600, from: 50, to: 100 }]).zoneSecs.reduce((a, b) => a + b) === 600, "ramp seconds land in zones");
const ss = workoutById("ss-2x20");
assert(toIntervalsText(ss.steps).includes("Main set 2x\n- 20m 90%\n- 5m 55%"), "repeat block in Intervals.icu text");
assert(toIntervalsText(ss.steps).startsWith("- 10m ramp 45-75%"), "ramp step in Intervals.icu text");
const t3030 = toIntervalsText(workoutById("vo2-30-30").steps);
assert(t3030.includes("Set 1 8x\n- 30s 125%\n- 30s 50%") && t3030.includes("Set 3 8x") && !/\d+x\n\S+ \d+x/.test(t3030), "nested repeats are written out set by set");
assert(toIntervalsText(workoutById("sp-6x15").steps).includes("- 4m45s 50%"), "mixed minute/second durations");
const g = powerGraph(ss.steps, 230);
assert(g.includes("FTP 230 W") && g.includes(">207 W<") && g.includes(">20'<"), "graph has FTP line, watts and duration labels");
assert(g.includes('class="z2"') && g.includes("<polygon"), "graph colours by zone and draws ramps as slopes");
assert(!powerGraph(ss.steps, 230, { compact: true }).includes("<text"), "compact graph has no labels");
assert(summaryLine(ss, 230) === "1 h 13 · 40 min at 207 W", "summary line: " + summaryLine(ss, 230));
const rows = stepRows(ss.steps, 230);
assert(rows.includes("2 × Sweet spot") && rows.includes("20 min each · 90%") && rows.includes("104 → 173 W"), "step rows group repeats and show ramps in watts");
assert(stepRows(workoutById("vo2-30-30").steps, 230).includes("3 sets of 8 × On"), "nested repeat row");

// --- access: owner only ---
let r = await req("/train");
let html = await r.text();
assert(r.status === 200 && html.includes('action="/train/login"') && !html.includes("Workouts</a>"), "signed out: sign-in page only");
r = await req("/train/workouts");
assert((await r.text()).includes('action="/train/login"'), "workouts need sign-in");
r = await post("/train/settings", { owner: "i1" });
assert(r.status === 401 && store.get("train:owner") == null, "posts need sign-in");
r = await post("/train/login", { token: "wrong" });
assert(r.status === 401 && !r.headers.get("set-cookie"), "wrong token is refused");
r = await post("/train/login", { token: "admintok" }, { origin: "https://evil.example" });
assert(r.status === 403, "cross-site sign-in post is refused");
r = await post("/train/login", { token: "admintok" });
const sc = r.headers.get("set-cookie") || "";
assert(r.status === 303 && /train_sid=[a-f0-9]{48}; Path=\/train;.*HttpOnly; Secure; SameSite=Lax/.test(sc), "sign-in sets an HttpOnly session cookie scoped to /train");
assert([...store.keys()].some((k) => k.startsWith("train:sid:") && !k.includes(sc.slice(10, 58))), "KV keeps only the session hash");
cookie = sc.split(";")[0];

// --- home + legacy owner by default ---
html = await (await req("/train")).text();
assert(html.includes("Hi, Naidze") && html.includes("FTP 230 W") && html.includes("Sweet spot 2×20") && !html.includes("Travel"), "home: name, FTP and this week's planned workouts");
assert(calls.some((c) => c.key === "ownerkey" && c.url.includes("events?oldest=")), "without a pick, the original setup's key is used");

// --- library ---
html = await (await req("/train/workouts")).text();
assert((html.match(/class="wk"/g) || []).length === WORKOUTS.length, "library lists every workout");
html = await (await req("/train/workouts?c=vo2max")).text();
assert((html.match(/class="wk"/g) || []).length === WORKOUTS.filter((w) => w.cat === "vo2max").length && html.includes('class="on">VO2max'), "category filter");
html = await (await req("/train/workouts/ss-2x20")).text();
assert(html.includes("<svg") && html.includes("207 W") && html.includes('name="date"') && html.includes('value="20'), "workout page: graph in watts and a date to send");
r = await req("/train/workouts/nope");
assert(r.status === 404, "unknown workout 404");

// --- send to Intervals.icu ---
r = await post("/train/workouts/ss-2x20/send", { date: "2026-11-30" });
assert(r.status === 303 && r.headers.get("location") === "/train/workouts/ss-2x20?sent=2026-11-30", "send redirects back with a confirmation");
const sent = calls.findLast((c) => c.url.includes("/events/bulk?upsert=true"));
const ev = JSON.parse(sent.init.body)[0];
assert(ev.external_id === "train-2026-11-30-ss-2x20" && ev.start_date_local === "2026-11-30T00:00:00" && ev.description.includes("Main set 2x"), "upserts a planned workout with a stable external id");
r = await post("/train/workouts/ss-2x20/send", { date: "tomorrow" });
assert(r.status === 502 && (await r.text()).includes("Pick a date"), "bad date is refused");
html = await (await req("/train/workouts/ss-2x20?sent=2026-11-30")).text();
assert(html.includes("Added to your Intervals.icu calendar on Mon 30 Nov"), "confirmation message");

// --- settings: pick the member account ---
html = await (await req("/train/settings")).text();
assert(html.includes('value="owner" selected') && html.includes('value="i1"'), "settings lists the original setup and members");
r = await post("/train/settings", { owner: "i9" });
assert(r.headers.get("location").endsWith("err=1") && store.get("train:owner") == null, "unknown member refused");
r = await post("/train/settings", { owner: "i1" });
assert(r.headers.get("location").endsWith("saved=1") && store.get("train:owner") === "i1", "member picked");
html = await (await req("/train/workouts/ss-2x20")).text();
assert(html.includes("FTP 250 W") && html.includes("225 W"), "FTP now comes from the picked member's account");

// --- also under /intervals-mcp/train (workers.dev) ---
r = await req("/intervals-mcp/train/workouts");
html = await r.text();
assert(r.status === 200 && html.includes('href="/intervals-mcp/train/workouts/ss-2x20"'), "also served under /intervals-mcp/train, with its own links");

// --- sign out ---
r = await post("/train/logout", {});
assert(r.status === 303 && /Max-Age=0/.test(r.headers.get("set-cookie")), "sign out clears the cookie");
html = await (await req("/train/workouts")).text();
assert(html.includes('action="/train/login"'), "session is gone after sign-out");

// MCP routes are untouched
r = await req("/intervals-mcp/trainer");
assert(r.status === 404, "/intervals-mcp/trainer is not the coach");

console.log(`\nall ${n} train tests passed`);
