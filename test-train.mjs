// Tests for /train (owner-only training coach): mock KV + Intervals.icu, drive the worker end to end.
import worker from "./src/index.js";
import { WORKOUTS, CATEGORIES, metrics, toIntervalsText, workoutById } from "./src/train/workouts.js";
import { powerGraph, stepRows, summaryLine } from "./src/train/graph.js";
import { allSessions, generatePlan, mondayOf, parseGoalForm, phaseLayout, weekLoad } from "./src/train/plan.js";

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
  if (/\/athlete\/0\/events\/\d+$/.test(url) && init.method === "DELETE") return new Response("", { status: 200 });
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


// --- plan generator ---
const TODAY = "2026-11-27"; // a Friday
const form = (o) => new URLSearchParams(o);
assert(mondayOf(TODAY) === "2026-11-23" && mondayOf("2026-11-23") === "2026-11-23", "weeks start on Monday");
assert(JSON.stringify(phaseLayout(12, false)) === JSON.stringify([...Array(6).fill("base"), ...Array(4).fill("build"), ...Array(2).fill("peak")]), "12-week layout: base, build, peak");
assert(phaseLayout(8, true).at(-1) === "taper" && phaseLayout(16, true).slice(-2).every((p) => p === "taper"), "event plans end with a taper");
assert(parseGoalForm(form({ type: "event", date: "2026-12-01", day2: "60", day4: "60" }), TODAY).error.includes("weeks away"), "event too close is refused");
assert(parseGoalForm(form({ type: "ftp", day2: "60" }), TODAY).error.includes("2 days"), "needs 2 riding days");
assert(parseGoalForm(form({ type: "bogus" }), TODAY).error, "unknown goal refused");
const evForm = { type: "event", date: "2027-04-18", name: "Fondo", focus: "race", level: "intermediate", day2: "75", day3: "60", day4: "75", day6: "180", day7: "120" };
const plan = generatePlan(parseGoalForm(form(evForm), TODAY), TODAY);
const ps = allSessions(plan);
assert(plan.weeks.length === 21 && plan.weeks[0].start === "2026-11-23", "event plan runs from this week to the event week");
assert(ps.every((s) => s.date >= TODAY && s.date < "2027-04-18"), "no sessions in the past or on/after the event day");
assert(ps.every((s) => [2, 3, 4, 6, 0].includes(new Date(s.date + "T12:00:00Z").getUTCDay())), "only on the chosen days");
assert(ps.every((s) => workoutById(s.workoutId).duration <= ({ 2: 75, 3: 60, 4: 75, 6: 180, 0: 120 })[new Date(s.date + "T12:00:00Z").getUTCDay()] * 60), "every workout fits the time that day");
const hard = (s) => !["endurance", "recovery"].includes(workoutById(s.workoutId).cat);
assert(!ps.some((s, i) => i && hard(s) && hard(ps[i - 1]) && Date.parse(s.date) - Date.parse(ps[i - 1].date) === 864e5), "never two hard days in a row");
assert(plan.weeks.filter((w) => w.recovery).every((w, i, a) => weekLoad(w) < weekLoad(plan.weeks[w.n - 2])), "recovery weeks are lighter than the week before");
assert(plan.weeks.filter((w) => w.recovery).length === 4, "a recovery week every 4th week");
const peakCats = plan.weeks.filter((w) => w.phase === "peak").flatMap((w) => w.sessions).map((s) => workoutById(s.workoutId).cat);
assert(peakCats.includes("vo2max") && peakCats.includes("anaerobic"), "race focus: peak has VO2max and anaerobic work");
assert(plan.weeks.find((w) => w.phase === "base" && !w.recovery && w.n > 1).sessions.every((s) => ["endurance", "recovery", "sweetspot", "tempo"].includes(workoutById(s.workoutId).cat)), "base phase: endurance plus tempo or sweet spot");
const eve = ps.find((s) => s.date === "2027-04-17");
assert(eve && eve.role === "openers", "day before the event: openers");
const qIds = plan.weeks.slice(1, 4).map((w) => w.sessions.find((s) => s.role === "quality")?.workoutId);
assert(new Set(qIds).size > 1, "key sessions vary week to week");
const ftpPlan = generatePlan(parseGoalForm(form({ type: "ftp", level: "beginner", day2: "60", day4: "60", day6: "120" }), TODAY), TODAY);
assert(ftpPlan.weeks.length === 12 && allSessions(ftpPlan).some((s) => s.role === "test" && s.date >= ftpPlan.weeks[11].start), "FTP plan: 12 weeks, ends with a test");
assert(ftpPlan.weeks.slice(1).every((w) => w.sessions.some((s) => s.role === "quality" || s.role === "test")), "short days still get a key session");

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
assert(html.includes("Hi, Naidze") && html.includes("FTP 230 W") && html.includes('href="/train/plan/new"'), "home without a plan: name, FTP and a link to set a goal");
assert(calls.some((c) => c.key === "ownerkey" && c.url.endsWith("/sport-settings")), "without a pick, the original setup's key is used");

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


// --- plan pages ---
r = await req("/train/plan");
assert(r.status === 303 && r.headers.get("location") === "/train/plan/new", "no plan yet: /plan goes to the goal form");
html = await (await req("/train/plan/new")).text();
assert(html.includes('name="type" value="event" checked') && html.includes('name="day6"') && html.includes('<option value="120" selected>'), "goal form with sensible default days");
r = await post("/train/plan", { type: "event", date: "2026-12-02", name: "Too soon", day2: "60", day4: "60" });
assert(r.status === 400 && (await r.text()).includes("weeks away"), "form errors are shown");
const nBulk = calls.filter((c) => c.url.includes("/events/bulk")).length;
r = await post("/train/plan", { ...evForm });
assert(r.status === 303 && r.headers.get("location") === "/train/?made=1", "plan created");
let stored = JSON.parse(store.get("train:plan"));
const bulk = calls.filter((c) => c.url.includes("/events/bulk"));
assert(bulk.length === nBulk + 1, "one bulk call to sync");
const evs = JSON.parse(bulk.at(-1).init.body);
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Vilnius" }).format(new Date());
const horizon = new Date(Date.parse(today + "T12:00:00Z") + 13 * 864e5).toISOString().slice(0, 10);
assert(evs.length > 0 && evs.every((e) => e.external_id === "train-plan-" + e.start_date_local.slice(0, 10) && e.start_date_local.slice(0, 10) <= horizon), "syncs the next 14 days with one external id per day");
assert(evs.every((e) => e.description.includes("- ") && e.category === "WORKOUT"), "synced workouts carry their steps");
assert(allSessions(stored).filter((s) => s.eventId != null).length === evs.length && stored.syncedThrough === horizon, "event ids and sync window are saved");
html = await (await req("/train/?made=1")).text();
assert(html.includes("Your plan is ready") && html.includes("Fondo") && html.includes("Week ") && html.includes('class="phases"'), "home shows goal, week and phases");
assert(html.includes('class="week"') && (html.match(/class="day/g) || []).length === 7, "home shows this week day by day");
html = await (await req("/train/plan")).text();
assert(html.includes("Weekly load") && (html.match(/class="wkrow"/g) || []).length + (html.match(/class="wkrow" open/g) || []).length >= 20, "plan page lists every week");
assert(html.includes("Taper") && html.includes("Peak"), "plan page shows phases");

// re-plan: old future workouts on days the new plan doesn't use are deleted
const oldIds = allSessions(stored).filter((s) => s.eventId != null).map((s) => s.date);
r = await post("/train/plan", { type: "fitness", level: "beginner", day1: "60", day5: "90" });
const dels = calls.filter((c) => c.init.method === "DELETE").length;
assert(r.status === 303 && dels === oldIds.length, "new plan removes the old plan's upcoming workouts on days it doesn't use");
stored = JSON.parse(store.get("train:plan"));
assert(stored.goal.type === "fitness" && stored.weeks.length === 12, "new plan saved");
r = await post("/train/plan/sync", {});
assert(r.headers.get("location") === "/train/?synced=1", "sync now");
r = await post("/train/plan/end", {});
assert(r.status === 303 && store.get("train:plan") == null && calls.filter((c) => c.init.method === "DELETE").length > dels, "end plan deletes it and its upcoming workouts");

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
