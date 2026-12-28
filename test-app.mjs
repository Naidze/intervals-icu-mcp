// What the phone app asks (src/watts/api.ts): signing in, Today and its taps. The app's own code is checked in app/.
import { createHash, generateKeyPairSync, randomBytes, verify } from "node:crypto";
import worker from "./src/index.ts";
import { generatePlan, parseGoalForm } from "./src/watts/plan.js";
import { allSessions } from "./src/watts/planweeks.js";
import { workoutById } from "./src/watts/workouts.js";
import { graphData } from "./src/watts/graphdata.js";
import { unitsFor } from "./src/watts/sport.js";
import { appCode } from "./src/watts/appcode.js";
import { deliver } from "./src/watts/notify.js";
import { addDays } from "./src/util.js";

let n = 0;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } n++; };
const HOME = "https://watts-next.cc", today = new Date().toISOString().slice(0, 10);
const s = new Map();
const kv = { async get(k, t) { const v = s.get(k); return v == null ? null : t === "json" ? JSON.parse(v) : v; }, async put(k, v) { s.set(k, v); }, async delete(k) { s.delete(k); }, async list() { return { keys: [], list_complete: true }; } };
const env = { USERS: kv, CREDENTIALS_KEY: randomBytes(32).toString("base64"), ADMIN_TOKEN: "admintok", OWNER_ATHLETE_ID: "i1", INTERVALS_CLIENT_ID: "7", INTERVALS_CLIENT_SECRET: "s" };
let who = "i1", events = 200;
globalThis.fetch = async (url, init = {}) => {
  url = String(url);
  if (/^https:\/\/api\.(sandbox\.)?push\.apple\.com\//.test(url)) return apple(url, init);
  if (url.endsWith("/api/oauth/token")) return Response.json({ access_token: "tok", scope: "", athlete: { id: who, name: "N" } });
  if (url.endsWith("/athlete/0")) return Response.json({ id: who, name: "N", timezone: "UTC", icu_ftp: 250, sportSettings: [{ types: ["Ride"], ftp: 250 }] });
  if (url.includes("/events")) return init.method === "POST" ? new Response("[]", { status: events }) : Response.json([]);
  if (/activities|wellness|sport-settings/.test(url)) return Response.json([]);
  return new Response("{}", { status: 404 });
};
let apple = null; // stands in for its push service
let waits = [];
const ask = (path, init = {}) => worker.fetch(new Request(HOME + path, { redirect: "manual", ...init }), env, { waitUntil: (p) => waits.push(p) });
const settle = async () => { while (waits.length) await Promise.all(waits.splice(0)); };
const app = (token) => async (path, method = "GET", data) => {
  const r = await ask("/api/v1/" + path, { method, headers: { ...(token ? { authorization: "Bearer " + token } : {}), "content-type": "application/json" }, ...(data ? { body: JSON.stringify(data) } : {}) });
  return { status: r.status, type: r.headers.get("content-type"), cookie: r.headers.get("set-cookie"), ...(await r.json()) };
};
const sha = (t) => createHash("sha256").update(t).digest("hex");

// ---- signing in ----
const verifier = randomBytes(32).toString("hex");
const signIn = async (challenge, more = "&code=c") => {
  const go = await ask("/login/intervals?app=" + challenge);
  const state = new URL(go.headers.get("location")).searchParams.get("state");
  return ask(`/intervals/callback?state=${state}${more}`, { headers: { cookie: go.headers.get("set-cookie").split(";")[0] } });
};
let r = await signIn(sha(verifier));
const back = new URL(r.headers.get("location"));
assert(r.status === 303 && back.protocol === "wattsnext:" && back.host === "signin" && !r.headers.get("set-cookie"), "the browser goes back to the app, without a session of its own");
const code = back.searchParams.get("code");
assert((await app()("session", "POST", { code, verifier: randomBytes(32).toString("hex") })).status === 400, "another app can't use the code");
assert((await app()("session", "POST", { code: "x", verifier })).status === 400 && (await app()("session", "POST", { code: code.slice(0, -6) + "AAAAA=", verifier })).status === 400, "nor is a made-up code any good");
const now = Date.now;
Date.now = () => now() - 3 * 60 * 1000;
const old = await appCode(env, "i1", sha(verifier));
Date.now = now;
assert((await app()("session", "POST", { code: old, verifier })).status === 400, "a code runs out");
const { token } = await app()("session", "POST", { code, verifier });
assert(/^[a-f0-9]{48}$/.test(token) && ![...s.keys(), ...s.values()].some((x) => x.includes(token)), "the app gets a session; only its hash is kept");
assert(new URL((await signIn(sha(verifier), "&error=access_denied")).headers.get("location")).search === "?err=denied", "turned down on Intervals.icu: the app hears of it");
r = await signIn("not-a-challenge");
assert(r.headers.get("location") === "/" && r.headers.get("set-cookie"), "without a proper challenge it's the website's sign-in");
const cookie = r.headers.get("set-cookie").split(";")[0];
assert((await ask("/api/v1/today", { headers: { cookie } })).status === 401, "a browser's cookie doesn't open the API");
assert((await (await ask("/", { headers: { authorization: "Bearer " + token } })).text()).includes("Sign in with Intervals.icu"), "and the app's token no page");
r = await app()("today");
assert(r.status === 401 && r.state === "signedout" && /json/.test(r.type), "signed out: an answer the app can read");

// ---- Today ----
const me = app(token);
r = await me("today");
assert(r.status === 200 && r.state === "none" && r.text, "no plan yet");
const form = new URLSearchParams({ type: "ftp", level: "intermediate", day1: "60", day2: "60", day3: "60", day4: "60", day5: "60", day6: "120", day7: "90" });
const fresh = () => { const p = generatePlan(parseGoalForm(form, today), today); s.set("watts:plan", JSON.stringify(p)); return p; };
const plan = () => JSON.parse(s.get("watts:plan"));
const sess = () => allSessions(plan()).find((x) => x.date === today);
fresh();
if (!sess()) { const p = plan(); p.weeks.find((w) => today >= w.start && today <= addDays(w.start, 6)).sessions.push({ date: today, workoutId: "end-60", role: "endurance", status: "planned" }); s.set("watts:plan", JSON.stringify(p)); }
r = await me("today");
assert(r.state === "plan" && r.updating > 0 && waits.length, "the day's first look starts its update and doesn't wait for it");
assert((await me("status?since=" + r.updating)).done === false, "still running");
await settle();
assert((await me("status?since=" + r.updating)).done === true, "and then done");
r = await me("today");
const w = workoutById(sess().workoutId);
assert(!r.updating && r.date === today && r.workout.name === w.name && r.off === null && ["morning", "before"].includes(r.moment), "then Today with the workout");
assert(r.workout.steps.length && r.workout.graph.blocks.length && r.workout.stats.length >= 2 && r.week.days.length === 7 && r.week.days.filter((d) => d.today).length === 1 && r.goal.name, "with its steps, graph, week and goal");
assert(r.ready.title && r.ready.checkin.feelings.length === 5 && r.ready.checkin.feel === null, "and the check-in, not filled in");
assert(!/[<>]|undefined|NaN|\[object/.test(JSON.stringify(r)), "plain words only");
assert(/^\d+ steps$/.test(r.workout.hints.steps), "how many steps, on the row that opens");

// ---- something else today ----
assert(r.change && r.instead.options.some((o) => o.send.do === "mobility"), "what else to do today");
r = await me("today", "POST", r.instead.options.find((o) => o.send.do === "mobility").send);
assert(!r.workout && /Mobility/.test(r.off.title) && r.gym.length === 1 && r.gym[0].stills.length && !r.instead, "mobility instead: its card, with pictures");
assert(r.gym[0].offers.some((o) => o.button === "Start" && o.open.endsWith("/go")) && r.offers.some((o) => o.open), "what only the website has says where it is");
r = await me("today", "POST", r.offers.find((o) => o.send.do === "unskip").send);
assert(r.workout.name === w.name, "and back again");

// ---- taps ----
r = await me("today", "POST", { do: "checkin", feel: 4 });
assert(r.status === 200 && r.ready.checkin.feel === 4 && r.moment === "before", "a check-in answers with Today as it is now");
r = await me("today", "POST", { do: "checkin", feel: 4, sick: true });
assert(r.ready.checkin.sick && !r.workout && r.off, "sick: the day is off");
r = await me("today", "POST", { do: "checkin", feel: 4, sick: false });
assert(!r.ready.checkin.sick && r.workout, "well again: it's back");
const easy = "rec-30";
r = await me("today", "POST", { do: "set", date: today, workout: easy });
assert(r.workout.name === workoutById(easy).name, "another workout");
const undo = r.offers.find((o) => o.send.do === "set" && o.button === "Bring back");
assert(undo, "with a way back");
r = await me("today", "POST", undo.send);
assert(r.workout.name === w.name, "which the app posts as it got it");
r = await me("today", "POST", { do: "set", date: today, workout: "nope" });
assert(r.status === 409 && r.error, "a refusal is a sentence");
assert((await me("today", "POST", { do: "deleteplan", date: today })).status === 400 && (await me("today", "POST", { do: "set", date: "../settings/delete" })).status === 400, "only the taps it knows");
assert((await ask("/api/v1/today", { method: "POST", headers: { authorization: "Bearer " + token }, body: "a=b" })).status === 400, "not JSON: refused");
assert((await me("nothing")).status === 404, "an unknown path");
{
  const p = plan(), x = allSessions(p).find((y) => y.date === today);
  Object.assign(x, { status: "done", actual: { time: 3600, load: 50, score: 8.2 } });
  s.set("watts:plan", JSON.stringify(p));
  r = await me("today");
  assert(r.moment === "after" && r.workout.done.score === "8.2" && r.rate[0].send.do === "rpe", "done: the score, and how hard was it");
  r = await me("today", "POST", { ...r.rate[0].send, rpe: 6 });
  assert(r.status === 200 && !r.rate.length && sess().rpe === 6, "rated");
}
assert(typeof (await me("check", "POST")).changed === "boolean", "new rides are looked for");
await settle();

// ---- the small numbers ----
{
  const { sparkLines } = await import("./src/watts/readypage.js");
  assert(JSON.stringify(sparkLines([10, 20, null, 15])) === "[[[0,0],[0.3333333333333333,1],[1,0.5]]]", "a missing night is bridged");
  assert(sparkLines([1, 2, null, null, 3, 4]).length === 2 && !sparkLines([null, 5]).length, "a longer gap breaks the line, one value draws none");
  const { zonesData } = await import("./src/watts/zonescard.js");
  const z = zonesData({ p: [600, 1200, 0, 0, 0, 0, 0], pTop: [138, 188, 225, 263, 300, 375], h: null });
  assert(z.hint === "Power mostly Z2" && z.parts.length === 1 && z.parts[0].rows.length === 5 && z.parts[0].rows[1].bar === 1 && z.parts[0].rows[2].time === "–", "time in zones: five rows, the longest is full");
}

// ---- the graph ----
for (const [id, sport, thr] of [["ss-2x20", "ride", { ftp: 250 }], ["ss-2x20", "ride", { rideBy: "hr", rideLthr: 165, rideHr: { max: [130, 145, 155, 165, 190] } }], ["test-ramp", "ride", {}]]) {
  const x = workoutById(id), g = graphData(x.steps, unitsFor(sport, thr));
  const fits = (v) => v >= 0 && v <= 1;
  assert(g.blocks[0].x0 === 0 && g.blocks.at(-1).x1 === 1 && g.blocks.every((b, i) => fits(b.y0) && fits(b.y1) && b.zone >= 1 && b.zone <= 7 && (!i || b.x0 === g.blocks[i - 1].x1)) && g.minutes === Math.round(x.duration / 60), `${id}: the blocks fill the graph`);
}
{
  const x = workoutById("ss-2x20"), sec = [];
  const walk = (l) => l.forEach((y) => (y.reps ? Array.from({ length: y.reps }, () => walk(y.steps)) : sec.push(...Array.from({ length: y.d }, (_, i) => 2.5 * (y.p ?? y.from + ((y.to - y.from) * i) / y.d)))));
  walk(x.steps);
  const w30 = Array.from({ length: Math.floor(sec.length / 30) }, (_, i) => Math.round(sec[i * 30 + 15]));
  const g = graphData(x.steps, unitsFor("ride", { ftp: 250 }), { step: 30, ftp: 250, w: w30, h: w30.map((v) => 90 + Math.round(v / 4)) });
  assert(g.ride.flat().length > w30.length * 0.9 && g.hr.length && !g.blocks.some((b) => b.skip), "ridden as planned: the lines cover it, nothing is skipped");
  const half = graphData(x.steps, unitsFor("ride", { ftp: 250 }), { step: 30, ftp: 250, w: w30.slice(0, w30.length / 2), h: [] });
  assert(half.blocks.some((b) => b.skip) && !half.hr, "stopped half way: the rest shows as not ridden");
}

// ---- a finished ride, with everything the page has ----
{
  fresh();
  const p = plan(), x = workoutById("ss-2x20"), sec = [];
  const walk = (l) => l.forEach((y) => (y.reps ? Array.from({ length: y.reps }, () => walk(y.steps)) : sec.push(...Array.from({ length: y.d }, (_, i) => 2.5 * (y.p ?? y.from + ((y.to - y.from) * i) / y.d)))));
  walk(x.steps);
  const trace = { step: 30, ftp: 250, w: Array.from({ length: Math.floor(sec.length / 30) }, (_, i) => Math.round(sec[i * 30 + 15])) };
  trace.h = trace.w.map((v) => 90 + Math.round(v / 4));
  const week = p.weeks.find((y) => today >= y.start && today <= addDays(y.start, 6));
  week.sessions = [...week.sessions.filter((y) => y.date !== today), { date: today, workoutId: x.id, role: "key", status: "done", rpe: 6, actual: { time: x.duration, load: x.tss, score: 9.4, scored: { power: true, exec: 0.96, dur: 1, load: 1 }, ride: { name: "Evening ride", avg: 180, np: 201, hr: 141, maxHr: 160, dist: 31 }, ids: ["a1"] } }];
  p.extras = { [today]: [{ id: "c1", kind: "ride", commute: true, name: "To work", time: 1200, load: 11, dist: 6000, hr: 110 }] };
  p.readiness = { date: today, at: Date.now(), score: 80, band: "go", reasons: [], by: "rules" };
  p.adaptedOn = today;
  s.set("watts:plan", JSON.stringify(p));
  s.set("watts:ride:" + today, JSON.stringify(trace));
  s.set(`watts:lift:${today}:c1`, JSON.stringify({ step: 30, h: [100, 105, 110, 120, 118, 0], v: [5, 5, 5, 5, 5, 0] }));
  for (const at of ["today", "day/" + today]) {
    r = await me(at);
    const d = r.workout.done;
    assert(d.debrief.moments.length && r.workout.graph.pins.length === d.debrief.moments.length && r.workout.graph.pins.every((y) => y.x >= 0 && y.x <= 1) && new Set(r.workout.graph.pins.map((y) => y.x)).size > 1, at + ": the debrief's moments, each with its pin");
    assert(d.debrief.reps.rows.length === 2 && d.debrief.reps.rows.every((y) => y.bar > 0 && y.bar <= 1) && /What went well/.test(d.debrief.ask) && d.debrief.tip, at + ": rep by rep, a tip and the question for the coach");
    assert(d.figures.length === 4 && d.result.score.detail.includes("steps 96%") && d.result.hint === "9.4 · RPE 6" && d.result.title === "Score", at + ": its figures and how the score came about");
    assert(r.also.hint === "To work · 20 min" && !r.also.open && r.others[0].tag === "Commute" && r.others[0].share && r.others[0].offer.button === "Swap", at + ": the commute, folded");
    assert(!/undefined|NaN|\[object/.test(JSON.stringify(r)), at + ": plain words");
  }
  assert(r.actions.map((y) => y.title).join() === "Go deeper,Share,Not this workout?" && r.actions[0].open.startsWith("/coach?ask="), "the day's rows in the page's order");
  r = await me("today");
  assert(r.tip && r.tip.stills.length === 4 && !r.instead && !r.change, "stretches that fit after a ride");
  r = await me("today", "POST", { do: "hidetip" });
  assert(r.status === 200 && !r.tip && r.workout.done && !(await me("today")).tip, "hidden for today");
  r = await me("today", "POST", { do: "showtip" });
  assert(r.tip?.stills.length === 4 && !("tipOff" in JSON.parse(s.get("watts:plan"))), "and back with Undo");
  assert(r.week.days.find((y) => y.today).score === "9.4" && r.week.days.find((y) => y.today).more === 1, "the week has the score and that there was more");
  r = await me("today", "POST", { do: "unmatch", date: today });
  assert(r.status === 200 && r.workout && !r.workout.done, "off the plan again");
}
{
  const { pulseData } = await import("./src/watts/graphdata.js");
  const g = pulseData({ step: 30, h: [100, 0, 120, 140], v: [3, 0, 3.2, 3.1] }, true);
  assert(g.hr.length === 3 && g.pace.length === 3 && g.beats.length === 3 && g.beats[0].y === 0 && g.minutes[0].text === "0", "a session's own graph, pauses left out");
  assert(pulseData(null) === null && pulseData({ step: 30, h: [0, 90] }) === null, "too little to draw");
}

// ---- the plan and its days ----
{
  fresh();
  const words = (x) => !/[<>]|undefined|NaN|\[object|\d{4}-\d\d-\d\d/.test(JSON.stringify(x, (k, y) => (["date", "send", "open", "share", "library"].includes(k) ? undefined : y)));
  r = await me("plan");
  assert(r.state === "plan" && r.weeks.length === plan().weeks.length && r.weeks.filter((x) => x.current).length === 1 && Math.max(...r.weeks.map((x) => x.height)) === 100 && r.goal.name && r.stats.length >= 2, "the plan: every week, one of them now");
  const cur = r.weeks.find((x) => x.current), lines = r.weeks.flatMap((x) => x.lines);
  assert(new Set(cur.lines.map((x) => x.date)).size === cur.lines.length || cur.lines.some((x) => x.kind === "mobility" || x.kind === "strength"), "a line for each day");
  assert(allSessions(plan()).every((x) => lines.some((l) => l.date === x.date && l.name === workoutById(x.workoutId).name)), "with every workout on its day");
  assert(words(r) && r.phases.length && r.about.text.length, "in plain words");
  const next = allSessions(plan()).filter((x) => x.date > today && x.status === "planned"), d1 = next[0].date, name = workoutById(next[0].workoutId).name;
  const at = (d) => allSessions(plan()).find((x) => x.date === d);
  const act = (d, send) => me("day/" + d, "POST", send);
  r = await me("day/" + d1);
  assert(r.state === "plan" && r.date === d1 && r.head.title === name && r.workout.graph.blocks.length && r.workout.steps.length && !r.workout.done, "a day: its workout");
  assert(r.swap.length && r.swap.every((g) => g.list.every((x) => x.graph.blocks.length && x.send.do === "set")) && r.move.length && r.actions.some((x) => x.send.do === "skip") && words(r), "and what can be done with it");
  assert(r.choices[0].options.filter((o) => o.on).length === 1, "watts or heart rate");
  r = await act(d1, r.choices[0].options[1].send);
  assert(r.choices[0].options[1].on && plan().rideAt[d1] === "out", "by heart rate this once");
  r = await act(d1, r.choices[0].options[0].send);
  const alt = r.swap[0].list[0];
  r = await act(d1, alt.send);
  assert(r.head.title === alt.name && r.message && words(r) && r.offers[0].send.workout === next[0].workoutId, "swapped, with a way back");
  r = await act(d1, r.offers[0].send);
  assert(r.head.title === name && !r.offers.length, "and back");
  r = await act(d1, { do: "skip" });
  assert(at(d1).status === "skipped" && r.actions[0].send.do === "unskip" && !r.swap.length, "skipped: only bringing it back is left");
  r = await act(d1, r.actions[0].send);
  assert(at(d1).status === "planned", "brought back");
  const to = r.move.find((x) => at(x.send.to)) || r.move[0], there = at(to.send.to);
  r = await act(d1, to.send);
  assert(r.date === to.send.to && r.head.title === name && (!there || at(d1).workoutId === there.workoutId), "moved: the answer is the new day");
  await act(to.send.to, { do: "move", to: d1 });
  r = await act(d1, r.actions.find((x) => x.send.do === "strength")?.send || { do: "strength" });
  assert(r.head.title === "Strength day" && r.actions.some((x) => x.send.do === "unstrength"), "a strength day");
  r = await act(d1, { do: "unstrength" });
  assert(r.head.title === name, "a riding day again");
  r = await act(d1, { do: "set", workout: "nope" });
  assert(r.status === 409 && r.error && words(r), "a refusal in words");
  assert((await act(d1, { do: "delete" })).status === 400 && (await act("2026-13-1", { do: "skip" })).status === 404, "nothing it doesn't know");
  r = await me("day/2001-01-01");
  assert(r.head.title === "Rest day" && !r.actions.length && !r.move.length, "a day outside the plan can't be changed");
  r = await me("plan", "POST", { do: "sync" });
  assert(r.status === 200 && r.state === "plan" && r.offers.some((o) => /synced up to/.test(o.text)), "sent to the calendar");
  assert((await me("plan", "POST", { do: "end" })).status === 400 && r.actions.find((x) => x.button === "End").open === "/plan", "the app can't end the plan: that's on the website");
  assert(r.now.days.length === 7 && r.menu.length === 4 && r.menu.every((x) => x.open.startsWith("/plan/")), "this week as on Today, and the pencil's menu");
  // The season simulator: asking changes nothing, applying does, and it can be undone.
  const was = s.get("watts:plan");
  r = await me("season");
  if (!r.sim) {
    const p = plan();
    p.readiness = { ...p.readiness, date: today, ctl: 40, atl: 45 };
    s.set("watts:plan", JSON.stringify(p));
    assert(/hasn't come in/.test(r.text), "no fitness yet: it says so");
    r = await me("season");
  }
  const sWords = (x) => words({ ...x, sim: { ...x.sim, changes: x.sim.changes.map((c) => c.name), fields: x.sim.fields.map((f) => f.options.map((o) => o.name)) } });
  assert(r.state === "plan" && r.sim.changes.length === 4 && r.sim.changes[0].on && r.sim.fields.length === 2 && r.sim.fields.every((f) => f.options.filter((o) => o.on).length === 1), "what if: time off first");
  assert(r.sim.chart.plan.length === r.sim.chart.change.length && r.sim.chart.band && r.sim.stats.length === 3 && r.sim.say && sWords(r), "with both lines and what it means");
  const q = (ask) => "season?" + new URLSearchParams(ask);
  for (const c of r.sim.changes) {
    const x = await me(q(c.ask));
    assert(x.sim.changes.find((y) => y.on).name === c.name && sWords(x), "asked: " + c.name);
  }
  r = await me(q(r.sim.fields[1].options[3].ask));
  assert(r.sim.fields[1].options[3].on && r.sim.weeks.length && r.sim.apply.send.days === "10", "ten days off");
  const before = JSON.stringify(allSessions(plan()).map((x) => [x.date, x.workoutId, x.status]));
  r = await me("season", "POST", r.sim.apply.send);
  assert(r.status === 200 && /^Applied/.test(r.message) && plan().timeOff.length === 1 && r.now.length === 2 && JSON.stringify(allSessions(plan()).map((x) => [x.date, x.workoutId, x.status])) !== before, "applied");
  r = await me("season", "POST", r.now.find((x) => x.send.do === "undo").send);
  assert(!plan().timeOff?.length && !r.now.length, "undone");
  assert((await me("season", "POST", { do: "undo" })).status === 409 && (await me("season", "POST", { do: "end" })).status === 400, "nothing left to undo, nothing it doesn't know");
  s.set("watts:plan", was);
  const p = plan(), x = allSessions(p).find((y) => y.date === today) || allSessions(p).find((y) => y.date < today);
  if (x) {
    Object.assign(x, { status: "done", actual: { time: 3600, load: 50, score: 8.2, ids: ["a1"] } });
    p.extras = { ...p.extras, [x.date]: [{ id: "c1", kind: "ride", commute: true, name: "To work", time: 1200, load: 11 }] };
    s.set("watts:plan", JSON.stringify(p));
    r = await me("day/" + x.date);
    assert(r.workout.done.score === "8.2" && r.actions.some((y) => y.send.do === "unmatch") && r.others.some((o) => o.offer?.button === "Swap") && words(r), "a finished day: its score, and which ride counts");
  }
}
await settle();

// ---- the coach chat ----
{
  const p0 = fresh(), words = (x) => !/[<>]|undefined|NaN|\[object|\d{4}-\d\d-\d\d/.test(JSON.stringify(x, (k, y) => (k === "date" || k === "photo" ? undefined : y)));
  assert(p0 && (await me("coach")).state === "none", "without an AI there's no coach, and the app is told so");
  const chat = () => JSON.parse(s.get("watts:chat") || "[]"), set = (m) => s.set("watts:chat", JSON.stringify(m)), last = () => r.messages.at(-1);
  let says = "**Rest** is part of it:\n\n- ride *easy*\n- sleep\n\n2. eat <b>", asked = 0;
  env.AI = { run: async () => { asked++; if (says instanceof Error) throw says; return { response: says }; } };
  r = await me("coach");
  assert(r.state === "plan" && !r.messages.length && r.empty && r.suggestions.length > 3 && r.about.length === 2 && !r.waiting && words(r), "an empty chat: what to ask");
  r = await me("coach", "POST", { do: "ask", text: "How is my week?", cid: "abc123" });
  const [q, a] = r.messages;
  assert(r.messages.length === 2 && q.mine && q.lines[0].words[0].text === "How is my week?" && !a.mine && a.cid === "abc123" && !a.error && !r.problem && asked, "a question and its answer");
  assert(JSON.stringify(a.lines) === JSON.stringify([{ mark: "", words: [{ text: "Rest", bold: true }, { text: " is part of it:" }] }, { mark: "•", words: [{ text: "ride " }, { text: "easy", italic: true }] }, { mark: "•", words: [{ text: "sleep" }] }, { mark: "2.", words: [{ text: "eat <b>" }] }]), "written as the website writes it");
  const n0 = asked;
  assert((await me("coach", "POST", { do: "ask", text: "How is my week?", cid: "abc123" })).messages.length === 2 && asked === n0 && (await me("coach/reply?cid=abc123")).done && !(await me("coach/reply?cid=zzz999")).done && !(await me("coach/reply")).done, "sent twice, it's answered once");
  r = await me("coach", "POST", { do: "ask", text: " ", cid: "empty01" });
  assert(r.problem && r.messages.length === 2, "a message that isn't taken: why, and it isn't in the chat");
  says = new Error("down");
  r = await me("coach", "POST", { do: "ask", text: "Again?", cid: "fail01" });
  assert(last().error && last().retry === "Again?" && !r.problem && words(last()), "a failed answer can be asked again");
  says = "Here you go.";
  r = await me("coach", "POST", { do: "ask", text: "Again?", cid: "fail01", retry: 1 });
  assert(r.messages.length === 4 && !last().error && !last().retry, "and then takes the place of the failed one");
  set([...chat(), { role: "user", text: "Still there?", cid: "wait01", at: new Date().toISOString() }]);
  assert((await me("coach")).waiting === "wait01", "still being answered");
  set([...chat().slice(0, -1), { role: "user", text: "Still there?", cid: "wait01", at: new Date(Date.now() - 6e5).toISOString() }]);
  r = await me("coach");
  assert(!r.waiting && last().error && last().retry === "Still there?", "never answered: ask again");
  set([{ role: "user", text: "", photo: "data:image/jpeg;base64,AAAA", cid: "photo1", at: new Date(Date.now() - 6e5).toISOString() }]);
  r = await me("coach");
  assert(r.messages[0].photo && !r.messages[0].lines.length && last().error && !("retry" in last()), "a photo has to be sent again");

  // previews
  const steps = [{ d: 600, from: 50, to: 70, label: "Warm-up" }, { d: 1200, p: 90, label: "Z3" }], at = new Date().toISOString();
  const draft = (cid, more) => ({ role: "model", text: "Check it.", cid, at, draft: { status: "pending", from: "coach", kind: "ride", name: "Tempo 20", date: addDays(today, 2), steps, ftp: 250, ...more } });
  set([draft("card01", {}), draft("card02", { question: "How many rounds?" }), draft("card03", { kind: "gym", gym: "strength", from: "photo", min: 40, date: addDays(today, -3), items: [{ id: "push-up", n: "Push-up", dose: "3 × 10", note: "" }, { n: "Row", dose: "3 × 8", note: "slow", other: true, said: "irklas" }] }), draft("card04", { status: "saved", savedText: "It's done." })]);
  r = await me("coach");
  const cards = r.messages.map((m) => m.card);
  assert(cards[0].graph.blocks.length === 2 && cards[0].steps.length === 2 && cards[0].days.length === 28 && cards[0].days[0].day === "Today" && cards[0].days[1].day === "Tomorrow" && cards[0].date === addDays(today, 2) && cards[0].say && words(r), "a preview: graph, steps and the days it can go on");
  assert(cards[1].status === "pending" && !cards[1].days.length && /question/.test(cards[1].say), "asked something first: no day to pick yet");
  assert(cards[2].date === today && cards[2].exercises[0].id === "push-up" && cards[2].exercises[1].said === "irklas" && cards[2].text === "Strength · 40 min", "a session from a photo, whose day has passed");
  assert(cards[3].saved.endsWith("Saved") && cards[3].more === "It's done." && !cards[3].days.length, "a saved one");
  r = await me("coach", "POST", { do: "save", id: "card01", date: addDays(today, -9) });
  assert(r.messages[0].card.status === "pending" && r.messages[0].card.error && !r.messages[1].card.error, "a day that can't be: said on that preview");
  r = await me("coach", "POST", { do: "save", id: "card01", date: addDays(today, 3) });
  assert(r.messages[0].card.status === "saved" && allSessions(plan()).some((x) => x.date === addDays(today, 3) && workoutById(x.workoutId)?.name === "Tempo 20"), "saved on the day that was picked");
  r = await me("coach", "POST", { do: "cancel", id: "card02" });
  assert(r.messages[1].card.status === "cancelled" && (await me("coach", "POST", { do: "cancel", id: "nope" })).status === 409, "dropped");
  assert((await me("coach", "POST", { do: "sing" })).status === 400, "and nothing else");
  r = await me("coach", "POST", { do: "clear" });
  assert(r.state === "plan" && !r.messages.length && !chat().length, "cleared");
  delete env.AI;
}
await settle();

// ---- settings, and what's kept about an exercise ----
{
  r = await me("settings");
  const rows = r.groups.flatMap((g) => g.rows), find = (name) => rows.find((x) => x.name === name);
  assert(r.state === "plan" && r.who.includes("Intervals.icu") && rows.every((x) => x.open.startsWith("/") && (x.button ? x.text : x.value)), "settings: each with its value and where to change it");
  const page = await (await ask("/settings", { headers: { cookie } })).text();
  for (const x of rows.filter((x) => x.value)) assert(page.includes(`<details class="stepsx" id="${x.open.split("#")[1]}"><summary><span>${x.name}</span>`), `${x.name} is there on the website`);
  assert(find("Run targets") && r.groups.map((g) => g.title).join() === "Training,App,Connections,Owner", "in the website's groups");
  s.set("watts:weights", JSON.stringify({ goblet: [{ d: addDays(today, -6), t: 0, s: [[8, 17.5], [8, 17.5]] }] }));
  r = await me("exercise/goblet");
  assert(r.state === "plan" && r.sessions.length && r.sessions.every((x) => x.name && x.open.startsWith("/workouts/session/")) && r.last.length === 1 && r.last[0].text.includes("17.5"), "an exercise: your last times and the sessions with it");
  assert((await me("exercise/nothing")).status === 404, "and only the ones there are");
}

// ---- the workout library ----
{
  fresh();
  const clean = (x) => !/undefined|NaN|\[object/.test(JSON.stringify(x));
  for (const [q, least] of [["ride", 200], ["run", 100], ["strength", 20], ["mobility", 15]]) {
    r = await me("library?s=" + q);
    const types = new Set(r.types.map((x) => x.id)), lengths = new Set(r.lengths.map((x) => x.id));
    assert(r.state === "plan" && r.sport === q && r.list.length >= least && new Set(r.list.map((x) => x.id)).size === r.list.length && clean(r), `${q}: the whole library`);
    assert(r.list.every((x) => x.name && x.text && x.find && lengths.has(x.length) && x.in.some((i) => types.has(i)) && (x.blocks?.length || x.stills) && x.open.endsWith("/" + x.id)), `${q}: each one can be filtered, drawn and opened`);
    assert(JSON.stringify(r).length < 400_000, `${q}: not too much for a phone`);
  }
  r = await me("library", "POST", { do: "kit", s: "strength", kit: "band" });
  assert(r.sport === "strength" && r.kit.options.filter((x) => x.on).map((x) => x.id).join() === "band", "your equipment is kept, and the list follows");
  assert((await me("library", "POST", { do: "dance" })).status === 400, "a tap it doesn't know is refused");

  const free = addDays(today, 3), put = (d) => allSessions(plan()).find((x) => x.date === d);
  r = await me("workout/tempo-2x15");
  assert(r.state === "plan" && r.head.title && r.workout.graph.blocks.length && r.workout.steps.length && r.use.rows.map((x) => x.do).join() === "put,send" && clean(r), "a workout, and how to use it");
  r = await me("workout/tempo-2x15", "POST", { do: "put", date: free });
  assert(r.to === free && r.message && !/\d{4}-\d\d-\d\d/.test(r.message) && put(free)?.workoutId === "tempo-2x15", "put on a day of the plan");
  const before = JSON.stringify(plan());
  r = await me("workout/tempo-2x15", "POST", { do: "send", date: addDays(today, 4) });
  assert(r.message.startsWith("Added to your Intervals.icu calendar") && !r.to && JSON.stringify(plan()) === before, "only on the calendar: the plan stays as it is");
  events = 500;
  r = await me("workout/tempo-2x15", "POST", { do: "send", date: addDays(today, 4) });
  assert(r.status === 502 && r.error, "Intervals.icu down: it says so");
  events = 200;
  assert((await me("workout/tempo-2x15", "POST", { do: "put", date: "soon" })).status === 409 && (await me("workout/tempo-2x15", "POST", { do: "put", date: addDays(today, 4000) })).status === 409 && (await me("workout/tempo-2x15", "POST", { do: "dance" })).status === 400, "no such day, or no such tap");
  assert((await me("workout/nothing")).status === 404 && (await me("session/nothing")).status === 404, "nor what isn't in the library");

  r = await me("session/s-heavy-30");
  assert(r.state === "plan" && r.items.length && r.show.length && r.follow.x.length === r.items.length && r.start && clean(r), "a strength session, with all it takes to follow it");
  r = await me("session/s-heavy-30", "POST", { do: "kit", kit: "dumbbells,bench" });
  assert(r.kit.options.filter((x) => x.on).length === 2 && r.items.length, "other equipment: the session follows");
  r = await me("session/s-heavy-30", "POST", { do: "put", date: today });
  assert(r.to === today && r.days.some((x) => x.date === today) && plan().gym[today].some((x) => x.id === "s-heavy-30"), "put on today");
  assert((await me("session/s-heavy-30", "POST", { do: "put", date: addDays(today, -30) })).status === 409, "not on a day long gone");
  const at = Date.now(), x0 = r.follow.x.findIndex((x) => x.load), done = { do: "done", date: today, min: 28, sets: 2, of: 9, rpe: 7, log: JSON.stringify([[x0, [[5, 20], [5, 22.5]]]]), from: at - 28 * 60000, at };
  r = await me("session/s-heavy-30", "POST", done);
  const entry = () => plan().gym[today].find((x) => x.id === "s-heavy-30");
  assert(r.to === today && entry().done && JSON.stringify(entry().done).includes("22.5"), "followed to the end: done today, with the weights");
  await settle();
  assert(JSON.parse(s.get("watts:weights"))[r.follow.x[x0].id]?.[0].s.some((x) => x[1] === 22.5) && r.follow.last[x0].text.includes("22.5"), "which are there next time");
  const once = plan().gym[today].length;
  await me("session/s-heavy-30", "POST", done);
  assert(plan().gym[today].length === once, "saved twice is there once");
  assert((await me("session/s-heavy-30", "POST", { ...done, date: addDays(today, -60) })).status === 409, "too long ago to save");
  await settle();
}

// ---- notifications on the phone ----
const phone = "ab".repeat(32), subs = () => JSON.parse(s.get("watts:push") || "{}").subs || [];
{
  assert((await me("push")).ready === false && (await me("push", "POST", { do: "on", platform: "ios", token: phone })).status === 409 && !subs().length, "without Apple's key nothing can be turned on");
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  Object.assign(env, { APNS_KEY: privateKey.export({ type: "pkcs8", format: "pem" }).replace(/\n/g, " "), APNS_KEY_ID: "KEY1234567", APNS_TEAM_ID: "TEAM123456" });
  r = await me("push");
  assert(r.ready && !r.on && r.groups.flatMap((g) => g.rows).length === 13 && r.groups[0].rows.filter((x) => x.on).map((x) => x.id).join() === "change", "off, with the website's kinds");
  for (const bad of [{ token: "../x" }, { token: phone, platform: "android" }, { token: 5 }]) assert((await me("push", "POST", { do: "on", platform: "ios", ...bad })).status === 409, "only an iPhone's address");
  r = await me("push", "POST", { do: "on", platform: "ios", token: phone });
  await me("push", "POST", { do: "on", platform: "ios", token: phone });
  assert(r.on && subs().length === 1 && subs()[0].endpoint === "apns:" + phone && (await me("settings")).groups[1].rows[0].value === "3 of 13 on", "on, once");
  const sent = [];
  apple = (url, init) => (sent.push({ url, ...init }), url.includes("sandbox") ? new Response(null, { status: 200 }) : Response.json({ reason: "BadDeviceToken" }, { status: 400 }));
  r = await me("push", "POST", { do: "test" });
  const [head, claims, sig] = sent[1].headers.authorization.replace("bearer ", "").split("."), said = JSON.parse(sent[1].body);
  assert(r.message && sent.length === 2 && sent[1].url === "https://api.sandbox.push.apple.com/3/device/" + phone, "an app put there by Xcode has its address at Apple's other server");
  assert(verify("sha256", Buffer.from(head + "." + claims), { key: publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(sig, "base64url")) && JSON.parse(Buffer.from(head, "base64url")).kid === "KEY1234567" && JSON.parse(Buffer.from(claims, "base64url")).iss === "TEAM123456", "signed with the key, also when it lost its line breaks");
  assert(said.aps.alert.title === "It works" && said.body.path === "/" && sent[1].headers["apns-topic"] === "cc.wattsnext.app", "with its page to open");
  r = await me("push", "POST", { do: "kinds", on: "best,done,nothing", hour: 19 });
  assert(r.groups.flatMap((g) => g.rows).filter((x) => x.on).map((x) => x.id).join() === "done,best" && r.hour === 19 && (await me("push", "POST", { do: "kinds" })).status === 400, "which kinds, and the hour");
  sent.length = 0;
  assert((await deliver(env, "done", "k1", { title: "Done", body: "Score: 9", path: "/", tag: "done" })) && !(await deliver(env, "week", "k2", { title: "Week", body: "x", path: "/", tag: "week" })) && sent.length === 2, "the coach's messages reach the phone, the kinds it wants");
  apple = () => Response.json({ reason: "InvalidProviderToken" }, { status: 403 });
  assert((await me("push", "POST", { do: "test" })).status === 409 && subs().length === 1, "our key turned down: the phone stays on the list");
  apple = () => Response.json({ reason: "Unregistered" }, { status: 410 });
  assert((await me("push", "POST", { do: "test" })).status === 409 && !subs().length && !(await me("push")).on, "the app gone from the phone: off the list");
  await me("push", "POST", { do: "on", platform: "ios", token: phone });
  await me("push", "POST", { do: "on", platform: "ios", token: "cd".repeat(32) });
  assert(subs().length === 1 && subs()[0].endpoint.endsWith("cd"), "a new address takes the old one's place");
  assert(!(await (await ask("/settings", { headers: { cookie } })).text()).includes("apns:"), "the website's card is about browsers");
  assert(!(await me("push", "POST", { do: "off" })).on && !subs().length, "and off");
  await me("push", "POST", { do: "on", platform: "ios", token: phone });
}

// ---- other riders, and signing out ----
who = "i2";
const v2 = randomBytes(32).toString("hex");
const c2 = new URL((await signIn(sha(v2))).headers.get("location")).searchParams.get("code");
const other = app((await app()("session", "POST", { code: c2, verifier: v2 })).token);
r = await other("today");
assert(r.status === 403 && r.state === "consent", "a new rider agrees to the terms first");
r = await me("session", "DELETE");
assert(r.ok && (await me("today")).status === 401, "signed out: the token is no good any more");
assert(!subs().length, "and the phone gets no more messages");
await settle();
console.log(`all ${n} app tests passed`);
process.exit(0);
