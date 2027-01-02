// What the phone app asks (src/watts/phone/api.ts): signing in, Today and its taps. The app's own code is checked in app/.
import { createHash, generateKeyPairSync, randomBytes, verify } from "node:crypto";
import { readFileSync } from "node:fs";
import worker from "../src/index.ts";
import { generatePlan, parseGoalForm } from "../src/watts/plan/plan.js";
import { allSessions } from "../src/watts/plan/planweeks.js";
import { workoutById } from "../src/watts/workouts/workouts.js";
import { graphData } from "../src/watts/workouts/graphdata.js";
import { unitsFor } from "../src/watts/workouts/sport.js";
import { appCode } from "../src/watts/phone/appcode.js";
import { deliver } from "../src/watts/messages/notify.js";
import { addDays } from "../src/util.js";

let n = 0;
const assert = (c, m) => {
  if (!c) {
    console.error("FAIL:", m);
    process.exit(1);
  }
  n++;
};
const HOME = "https://watts-next.cc",
  today = new Date().toISOString().slice(0, 10);
const s = new Map();
const kv = {
  async get(k, t) {
    const v = s.get(k);
    return v == null ? null : t === "json" ? JSON.parse(v) : v;
  },
  async put(k, v) {
    s.set(k, v);
  },
  async delete(k) {
    s.delete(k);
  },
  async list() {
    return { keys: [], list_complete: true };
  },
};
const env = {
  USERS: kv,
  CREDENTIALS_KEY: randomBytes(32).toString("base64"),
  ADMIN_TOKEN: "admintok",
  OWNER_ATHLETE_ID: "i1",
  INTERVALS_CLIENT_ID: "7",
  INTERVALS_CLIENT_SECRET: "s",
};
let who = "i1",
  events = 200,
  data = {}; // data: what Intervals.icu has, by a part of its address; null: it fails
globalThis.fetch = async (url, init = {}) => {
  url = String(url);
  if (/^https:\/\/api\.(sandbox\.)?push\.apple\.com\//.test(url)) return apple(url, init);
  if (/^https:\/\/(oauth2|fcm)\.googleapis\.com\//.test(url)) return google(url, init);
  if (url.endsWith("/api/oauth/token"))
    return Response.json({ access_token: "tok", scope: "", athlete: { id: who, name: "N" } });
  if (url.endsWith("/athlete/0"))
    return Response.json({
      id: who,
      name: "N",
      timezone: "UTC",
      icu_ftp: 250,
      sportSettings: [{ types: ["Ride"], ftp: 250 }],
    });
  if (url.includes("/events"))
    return init.method === "POST" ? new Response("[]", { status: events }) : Response.json([]);
  const has = Object.keys(data).find((k) => url.includes(k));
  if (has) return data[has] ? Response.json(data[has]) : new Response("{}", { status: 500 });
  if (/activities|wellness|sport-settings/.test(url)) return Response.json([]);
  return new Response("{}", { status: 404 });
};
let apple = null,
  google = null; // stand in for their push services
let waits = [];
const ask = (path, init = {}) =>
  worker.fetch(new Request(HOME + path, { redirect: "manual", ...init }), env, { waitUntil: (p) => waits.push(p) });
const settle = async () => {
  while (waits.length) await Promise.all(waits.splice(0));
};
const app =
  (token) =>
  async (path, method = "GET", data) => {
    const r = await ask("/api/v1/" + path, {
      method,
      headers: { ...(token ? { authorization: "Bearer " + token } : {}), "content-type": "application/json" },
      ...(data ? { body: JSON.stringify(data) } : {}),
    });
    return {
      status: r.status,
      type: r.headers.get("content-type"),
      cookie: r.headers.get("set-cookie"),
      ...(await r.json()),
    };
  };
const sha = (t) => createHash("sha256").update(t).digest("hex");

// ---- signing in ----
const verifier = randomBytes(32).toString("hex");
const signIn = async (challenge, more = "&code=c") => {
  const go = await ask("/login/intervals?app=" + challenge);
  const state = new URL(go.headers.get("location")).searchParams.get("state");
  return ask(`/intervals/callback?state=${state}${more}`, {
    headers: { cookie: go.headers.get("set-cookie").split(";")[0] },
  });
};
let r = await signIn(sha(verifier));
const back = new URL(r.headers.get("location"));
assert(
  r.status === 303 && back.protocol === "wattsnext:" && back.host === "signin" && !r.headers.get("set-cookie"),
  "the browser goes back to the app, without a session of its own",
);
const code = back.searchParams.get("code");
assert(
  (await app()("session", "POST", { code, verifier: randomBytes(32).toString("hex") })).status === 400,
  "another app can't use the code",
);
assert(
  (await app()("session", "POST", { code: "x", verifier })).status === 400 &&
    (await app()("session", "POST", { code: code.slice(0, -6) + "AAAAA=", verifier })).status === 400,
  "nor is a made-up code any good",
);
const now = Date.now;
Date.now = () => now() - 3 * 60 * 1000;
const old = await appCode(env, "i1", sha(verifier));
Date.now = now;
assert((await app()("session", "POST", { code: old, verifier })).status === 400, "a code runs out");
const { token } = await app()("session", "POST", { code, verifier });
assert(
  /^[a-f0-9]{48}$/.test(token) && ![...s.keys(), ...s.values()].some((x) => x.includes(token)),
  "the app gets a session; only its hash is kept",
);
assert(
  new URL((await signIn(sha(verifier), "&error=access_denied")).headers.get("location")).search === "?err=denied",
  "turned down on Intervals.icu: the app hears of it",
);
r = await signIn("not-a-challenge");
assert(
  r.headers.get("location") === "/" && r.headers.get("set-cookie"),
  "without a proper challenge it's the website's sign-in",
);
const cookie = r.headers.get("set-cookie").split(";")[0];
assert((await ask("/api/v1/today", { headers: { cookie } })).status === 401, "a browser's cookie doesn't open the API");
assert(
  (await (await ask("/", { headers: { authorization: "Bearer " + token } })).text()).includes(
    "Sign in with Intervals.icu",
  ),
  "and the app's token no page",
);
r = await app()("today");
assert(r.status === 401 && r.state === "signedout" && /json/.test(r.type), "signed out: an answer the app can read");

// ---- Today ----
const me = app(token);
r = await me("today");
assert(
  r.status === 200 &&
    r.state === "none" &&
    r.text &&
    r.start.ways.map((w) => w.open).join() === "/plan/new,/suggest/setup",
  "no plan yet: the ways to start",
);
const form = new URLSearchParams({
  type: "ftp",
  level: "intermediate",
  day1: "60",
  day2: "60",
  day3: "60",
  day4: "60",
  day5: "60",
  day6: "120",
  day7: "90",
});
const fresh = () => {
  const p = generatePlan(parseGoalForm(form, today), today);
  s.set("watts:plan", JSON.stringify(p));
  return p;
};
const plan = () => JSON.parse(s.get("watts:plan"));
const sess = () => allSessions(plan()).find((x) => x.date === today);
fresh();
if (!sess()) {
  const p = plan();
  p.weeks
    .find((w) => today >= w.start && today <= addDays(w.start, 6))
    .sessions.push({ date: today, workoutId: "end-60", role: "endurance", status: "planned" });
  s.set("watts:plan", JSON.stringify(p));
}
r = await me("today");
assert(
  r.state === "plan" && r.updating > 0 && waits.length,
  "the day's first look starts its update and doesn't wait for it",
);
assert((await me("status?since=" + r.updating)).done === false, "still running");
await settle();
assert((await me("status?since=" + r.updating)).done === true, "and then done");
r = await me("today");
const w = workoutById(sess().workoutId);
assert(
  !r.updating &&
    r.date === today &&
    r.workout.name === w.name &&
    r.off === null &&
    ["morning", "before"].includes(r.moment),
  "then Today with the workout",
);
assert(
  r.workout.steps.length &&
    r.workout.graph.blocks.length &&
    r.workout.stats.length >= 2 &&
    r.week.days.length === 7 &&
    r.week.days.filter((d) => d.today).length === 1 &&
    r.goal.name,
  "with its steps, graph, week and goal",
);
assert(
  r.ready.title && r.ready.checkin.feelings.length === 5 && r.ready.checkin.feel === null,
  "and the check-in, not filled in",
);
assert(
  /^Refreshing today\n/.test(r.ready.wait) && !r.ready.checkin.wait,
  "what the loading screen says during a refresh; a check-in by the training rules is quick",
);
assert(!/[<>]|undefined|NaN|\[object/.test(JSON.stringify(r)), "plain words only");
assert(/^\d+ steps$/.test(r.workout.hints.steps), "how many steps, on the row that opens");

// ---- something else today ----
assert(r.change && r.instead.options.some((o) => o.send.do === "mobility"), "what else to do today");
r = await me("today", "POST", r.instead.options.find((o) => o.send.do === "mobility").send);
assert(
  !r.workout && /Mobility/.test(r.off.title) && r.gym.length === 1 && r.gym[0].stills.length && !r.instead,
  "mobility instead: its card, with pictures",
);
assert(
  r.gym[0].offers.some((o) => o.button === "Start" && o.open.endsWith("/go")) && r.offers.some((o) => o.open),
  "what only the website has says where it is",
);
r = await me("today", "POST", r.offers.find((o) => o.send.do === "unskip").send);
assert(r.workout.name === w.name, "and back again");

// ---- taps ----
r = await me("today", "POST", { do: "checkin", feel: 4 });
assert(
  r.status === 200 && r.ready.checkin.feel === 4 && r.moment === "before",
  "a check-in answers with Today as it is now",
);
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
assert(
  (await me("today", "POST", { do: "deleteplan", date: today })).status === 400 &&
    (await me("today", "POST", { do: "set", date: "../settings/delete" })).status === 400,
  "only the taps it knows",
);
assert(
  (await ask("/api/v1/today", { method: "POST", headers: { authorization: "Bearer " + token }, body: "a=b" }))
    .status === 400,
  "not JSON: refused",
);
assert((await me("nothing")).status === 404, "an unknown path");
{
  const p = plan(),
    x = allSessions(p).find((y) => y.date === today);
  Object.assign(x, { status: "done", actual: { time: 3600, load: 50, score: 8.2 } });
  s.set("watts:plan", JSON.stringify(p));
  r = await me("today");
  assert(
    r.moment === "after" && r.workout.done.score === "8.2" && r.rate[0].send.do === "rpe",
    "done: the score, and how hard was it",
  );
  r = await me("today", "POST", { ...r.rate[0].send, rpe: 6 });
  assert(r.status === 200 && !r.rate.length && sess().rpe === 6, "rated");
}
assert(typeof (await me("check", "POST")).changed === "boolean", "new rides are looked for");
await settle();

// ---- the small numbers ----
{
  const { sparkLines } = await import("../src/watts/readiness/readypage.js");
  assert(
    JSON.stringify(sparkLines([10, 20, null, 15])) === "[[[0,0],[0.3333333333333333,1],[1,0.5]]]",
    "a missing night is bridged",
  );
  assert(
    sparkLines([1, 2, null, null, 3, 4]).length === 2 && !sparkLines([null, 5]).length,
    "a longer gap breaks the line, one value draws none",
  );
  const { zonesData } = await import("../src/watts/workouts/zonescard.js");
  const z = zonesData({ p: [600, 1200, 0, 0, 0, 0, 0], pTop: [138, 188, 225, 263, 300, 375], h: null });
  assert(
    z.hint === "Power mostly Z2" &&
      z.parts.length === 1 &&
      z.parts[0].rows.length === 5 &&
      z.parts[0].rows[1].bar === 1 &&
      z.parts[0].rows[2].time === "–",
    "time in zones: five rows, the longest is full",
  );
}

// ---- the graph ----
for (const [id, sport, thr] of [
  ["ss-2x20", "ride", { ftp: 250 }],
  ["ss-2x20", "ride", { rideBy: "hr", rideLthr: 165, rideHr: { max: [130, 145, 155, 165, 190] } }],
  ["test-ramp", "ride", {}],
]) {
  const x = workoutById(id),
    g = graphData(x.steps, unitsFor(sport, thr));
  const fits = (v) => v >= 0 && v <= 1;
  assert(
    g.blocks[0].x0 === 0 &&
      g.blocks.at(-1).x1 === 1 &&
      g.blocks.every(
        (b, i) => fits(b.y0) && fits(b.y1) && b.zone >= 1 && b.zone <= 7 && (!i || b.x0 === g.blocks[i - 1].x1),
      ) &&
      g.minutes === Math.round(x.duration / 60),
    `${id}: the blocks fill the graph`,
  );
}
{
  const x = workoutById("ss-2x20"),
    sec = [];
  const walk = (l) =>
    l.forEach((y) =>
      y.reps
        ? Array.from({ length: y.reps }, () => walk(y.steps))
        : sec.push(...Array.from({ length: y.d }, (_, i) => 2.5 * (y.p ?? y.from + ((y.to - y.from) * i) / y.d))),
    );
  walk(x.steps);
  const w30 = Array.from({ length: Math.floor(sec.length / 30) }, (_, i) => Math.round(sec[i * 30 + 15]));
  const g = graphData(x.steps, unitsFor("ride", { ftp: 250 }), {
    step: 30,
    ftp: 250,
    w: w30,
    h: w30.map((v) => 90 + Math.round(v / 4)),
  });
  assert(
    g.ride.flat().length > w30.length * 0.9 && g.hr.length && !g.blocks.some((b) => b.skip),
    "ridden as planned: the lines cover it, nothing is skipped",
  );
  const half = graphData(x.steps, unitsFor("ride", { ftp: 250 }), {
    step: 30,
    ftp: 250,
    w: w30.slice(0, w30.length / 2),
    h: [],
  });
  assert(half.blocks.some((b) => b.skip) && !half.hr, "stopped half way: the rest shows as not ridden");
}

// ---- a finished ride, with everything the page has ----
{
  fresh();
  const p = plan(),
    x = workoutById("ss-2x20"),
    sec = [];
  const walk = (l) =>
    l.forEach((y) =>
      y.reps
        ? Array.from({ length: y.reps }, () => walk(y.steps))
        : sec.push(...Array.from({ length: y.d }, (_, i) => 2.5 * (y.p ?? y.from + ((y.to - y.from) * i) / y.d))),
    );
  walk(x.steps);
  const trace = {
    step: 30,
    ftp: 250,
    w: Array.from({ length: Math.floor(sec.length / 30) }, (_, i) => Math.round(sec[i * 30 + 15])),
  };
  trace.h = trace.w.map((v) => 90 + Math.round(v / 4));
  const week = p.weeks.find((y) => today >= y.start && today <= addDays(y.start, 6));
  week.sessions = [
    ...week.sessions.filter((y) => y.date !== today),
    {
      date: today,
      workoutId: x.id,
      role: "key",
      status: "done",
      rpe: 6,
      actual: {
        time: x.duration,
        load: x.tss,
        score: 9.4,
        scored: { power: true, exec: 0.96, dur: 1, load: 1 },
        ride: { name: "Evening ride", avg: 180, np: 201, hr: 141, maxHr: 160, dist: 31 },
        ids: ["a1"],
      },
    },
  ];
  p.extras = {
    [today]: [{ id: "c1", kind: "ride", commute: true, name: "To work", time: 1200, load: 11, dist: 6000, hr: 110 }],
  };
  p.readiness = { date: today, at: Date.now(), score: 80, band: "go", reasons: [], by: "rules" };
  p.adaptedOn = today;
  s.set("watts:plan", JSON.stringify(p));
  s.set("watts:ride:" + today, JSON.stringify(trace));
  s.set(`watts:lift:${today}:c1`, JSON.stringify({ step: 30, h: [100, 105, 110, 120, 118, 0], v: [5, 5, 5, 5, 5, 0] }));
  for (const at of ["today", "day/" + today]) {
    r = await me(at);
    const d = r.workout.done;
    assert(
      d.debrief.moments.length &&
        r.workout.graph.pins.length === d.debrief.moments.length &&
        r.workout.graph.pins.every((y) => y.x >= 0 && y.x <= 1) &&
        new Set(r.workout.graph.pins.map((y) => y.x)).size > 1,
      at + ": the debrief's moments, each with its pin",
    );
    assert(
      d.debrief.reps.rows.length === 2 &&
        d.debrief.reps.rows.every((y) => y.bar > 0 && y.bar <= 1) &&
        /What went well/.test(d.debrief.ask) &&
        d.debrief.tip,
      at + ": rep by rep, a tip and the question for the coach",
    );
    assert(
      d.figures.length === 4 &&
        d.result.score.detail.includes("steps 96%") &&
        d.result.hint === "9.4 · RPE 6" &&
        d.result.title === "Score",
      at + ": its figures and how the score came about",
    );
    assert(
      r.also.hint === "To work · 20 min" &&
        !r.also.open &&
        r.others[0].tag === "Commute" &&
        r.others[0].share &&
        r.others[0].offer.button === "Swap",
      at + ": the commute, folded",
    );
    assert(!/undefined|NaN|\[object/.test(JSON.stringify(r)), at + ": plain words");
  }
  assert(
    r.actions.map((y) => y.title).join() === "Go deeper,Share,Not this workout?" &&
      r.actions[0].open.startsWith("/coach?ask="),
    "the day's rows in the page's order",
  );
  r = await me("today");
  assert(r.tip && r.tip.stills.length === 4 && !r.instead && !r.change, "stretches that fit after a ride");
  r = await me("today", "POST", { do: "hidetip" });
  assert(r.status === 200 && !r.tip && r.workout.done && !(await me("today")).tip, "hidden for today");
  assert(
    r.week.days.find((y) => y.today).score === "9.4" && r.week.days.find((y) => y.today).more === 1,
    "the week has the score and that there was more",
  );
  r = await me("today", "POST", { do: "unmatch", date: today });
  assert(r.status === 200 && r.workout && !r.workout.done, "off the plan again");
}
{
  const { pulseData } = await import("../src/watts/workouts/graphdata.js");
  const g = pulseData({ step: 30, h: [100, 0, 120, 140], v: [3, 0, 3.2, 3.1] }, true);
  assert(
    g.hr.length === 3 && g.pace.length === 3 && g.beats.length === 3 && g.beats[0].y === 0 && g.minutes[0].text === "0",
    "a session's own graph, pauses left out",
  );
  assert(pulseData(null) === null && pulseData({ step: 30, h: [0, 90] }) === null, "too little to draw");
}

// ---- the plan and its days ----
{
  fresh();
  const words = (x) =>
    !/[<>]|undefined|NaN|\[object|\d{4}-\d\d-\d\d/.test(
      JSON.stringify(x, (k, y) => (["date", "send", "open", "share", "library"].includes(k) ? undefined : y)),
    );
  r = await me("plan");
  assert(
    r.state === "plan" &&
      r.weeks.length === plan().weeks.length &&
      r.weeks.filter((x) => x.current).length === 1 &&
      Math.max(...r.weeks.map((x) => x.height)) === 100 &&
      r.goal.name &&
      r.stats.length >= 2,
    "the plan: every week, one of them now",
  );
  const cur = r.weeks.find((x) => x.current),
    lines = r.weeks.flatMap((x) => x.lines);
  assert(
    new Set(cur.lines.map((x) => x.date)).size === cur.lines.length ||
      cur.lines.some((x) => x.kind === "mobility" || x.kind === "strength"),
    "a line for each day",
  );
  assert(
    allSessions(plan()).every((x) => lines.some((l) => l.date === x.date && l.name === workoutById(x.workoutId).name)),
    "with every workout on its day",
  );
  assert(words(r) && r.phases.length && r.about.text.length, "in plain words");
  const next = allSessions(plan()).filter((x) => x.date > today && x.status === "planned"),
    d1 = next[0].date,
    name = workoutById(next[0].workoutId).name;
  const at = (d) => allSessions(plan()).find((x) => x.date === d);
  const act = (d, send) => me("day/" + d, "POST", send);
  r = await me("day/" + d1);
  assert(
    r.state === "plan" &&
      r.date === d1 &&
      r.head.title === name &&
      r.workout.graph.blocks.length &&
      r.workout.steps.length &&
      !r.workout.done,
    "a day: its workout",
  );
  assert(
    r.swap.length &&
      r.swap.every((g) => g.list.every((x) => x.graph.blocks.length && x.send.do === "set")) &&
      r.move.length &&
      r.actions.some((x) => x.send.do === "skip") &&
      words(r),
    "and what can be done with it",
  );
  assert(r.choices[0].options.filter((o) => o.on).length === 1, "watts or heart rate");
  r = await act(d1, r.choices[0].options[1].send);
  assert(r.choices[0].options[1].on && plan().rideAt[d1] === "out", "by heart rate this once");
  r = await act(d1, r.choices[0].options[0].send);
  const alt = r.swap[0].list[0];
  r = await act(d1, alt.send);
  assert(
    r.head.title === alt.name && r.message && words(r) && r.offers[0].send.workout === next[0].workoutId,
    "swapped, with a way back",
  );
  r = await act(d1, r.offers[0].send);
  assert(r.head.title === name && !r.offers.length, "and back");
  r = await act(d1, { do: "mobility" });
  assert(
    at(d1).instead?.kind === "mobility" && r.actions[0].send.do === "unskip",
    "replace a planned workout with mobility from its day",
  );
  r = await act(d1, r.actions[0].send);
  r = await act(d1, { do: "skip" });
  assert(
    at(d1).status === "skipped" && r.actions[0].send.do === "unskip" && !r.swap.length,
    "skipped: only bringing it back is left",
  );
  r = await act(d1, r.actions[0].send);
  assert(at(d1).status === "planned", "brought back");
  const to = r.move.find((x) => at(x.send.to)) || r.move[0],
    there = at(to.send.to);
  r = await act(d1, to.send);
  assert(
    r.date === to.send.to && r.head.title === name && (!there || at(d1).workoutId === there.workoutId),
    "moved: the answer is the new day",
  );
  await act(to.send.to, { do: "move", to: d1 });
  r = await act(d1, r.actions.find((x) => x.send.do === "strength")?.send || { do: "strength" });
  assert(r.head.title === "Strength day" && r.actions.some((x) => x.send.do === "unstrength"), "a strength day");
  r = await act(d1, { do: "unstrength" });
  assert(r.head.title === name, "a riding day again");
  r = await act(d1, { do: "set", workout: "nope" });
  assert(r.status === 409 && r.error && words(r), "a refusal in words");
  assert(
    (await act(d1, { do: "delete" })).status === 400 && (await act("2026-13-1", { do: "skip" })).status === 404,
    "nothing it doesn't know",
  );
  r = await me("day/2001-01-01");
  assert(r.head.title === "Rest day" && !r.actions.length && !r.move.length, "a day outside the plan can't be changed");
  r = await me("plan", "POST", { do: "sync" });
  assert(
    r.status === 200 && r.state === "plan" && r.offers.some((o) => /synced up to/.test(o.text)),
    "sent to the calendar",
  );
  assert(
    r.actions.find((x) => x.button === "End").send.do === "end" && r.actions.find((x) => x.button === "End").sure,
    "ending the plan asks first",
  );
  assert(
    r.now.days.length === 7 && r.menu.length === 4 && r.menu.every((x) => x.open.startsWith("/plan/")),
    "this week as on Today, and the pencil's menu",
  );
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
  const sWords = (x) =>
    words({
      ...x,
      sim: {
        ...x.sim,
        changes: x.sim.changes.map((c) => c.name),
        fields: x.sim.fields.map((f) => f.options.map((o) => o.name)),
      },
    });
  assert(
    r.state === "plan" &&
      r.sim.changes.length === 4 &&
      r.sim.changes[0].on &&
      r.sim.fields.length === 2 &&
      r.sim.fields.every((f) => f.options.filter((o) => o.on).length === 1),
    "what if: time off first",
  );
  assert(
    r.sim.chart.plan.length === r.sim.chart.change.length &&
      r.sim.chart.band &&
      r.sim.stats.length === 3 &&
      r.sim.say &&
      sWords(r),
    "with both lines and what it means",
  );
  const q = (ask) => "season?" + new URLSearchParams(ask);
  for (const c of r.sim.changes) {
    const x = await me(q(c.ask));
    assert(x.sim.changes.find((y) => y.on).name === c.name && sWords(x), "asked: " + c.name);
  }
  r = await me(q(r.sim.fields[1].options[3].ask));
  assert(r.sim.fields[1].options[3].on && r.sim.weeks.length && r.sim.apply.send.days === "10", "ten days off");
  const before = JSON.stringify(allSessions(plan()).map((x) => [x.date, x.workoutId, x.status]));
  r = await me("season", "POST", r.sim.apply.send);
  assert(
    r.status === 200 &&
      /^Applied/.test(r.message) &&
      plan().timeOff.length === 1 &&
      r.now.length === 2 &&
      JSON.stringify(allSessions(plan()).map((x) => [x.date, x.workoutId, x.status])) !== before,
    "applied",
  );
  r = await me("season", "POST", r.now.find((x) => x.send.do === "undo").send);
  assert(!plan().timeOff?.length && !r.now.length, "undone");
  assert(
    (await me("season", "POST", { do: "undo" })).status === 409 &&
      (await me("season", "POST", { do: "end" })).status === 400,
    "nothing left to undo, nothing it doesn't know",
  );
  s.set("watts:plan", was);
  const p = plan(),
    x = allSessions(p).find((y) => y.date === today) || allSessions(p).find((y) => y.date < today);
  if (x) {
    Object.assign(x, { status: "done", actual: { time: 3600, load: 50, score: 8.2, ids: ["a1"] } });
    p.extras = {
      ...p.extras,
      [x.date]: [{ id: "c1", kind: "ride", commute: true, name: "To work", time: 1200, load: 11 }],
    };
    s.set("watts:plan", JSON.stringify(p));
    r = await me("day/" + x.date);
    assert(
      r.workout.done.score === "8.2" &&
        r.actions.some((y) => y.send.do === "unmatch") &&
        r.others.some((o) => o.offer?.button === "Swap") &&
        words(r),
      "a finished day: its score, and which ride counts",
    );
  }
}
await settle();

// ---- the forms about the plan ----
{
  const plain = (h) =>
    h
      .replace(/<(script|style)[\s\S]*?<\/\1>/g, "")
      .replace(/<[^>]+>/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&#39;|&#x27;/g, "'")
      .replace(/&quot;/g, '"')
      .replace(/\s+/g, " ");
  const page = async (path) => (await ask(path, { headers: { cookie } })).text();
  const squash = (x) => x.replace(/\s+/g, "");
  const PAGE = {
    plan: "/plan/new",
    week: "/plan/week",
    thisweek: "/plan/thisweek",
    strength: "/plan/strength",
    daily: "/suggest/setup",
  };
  /** Every word of the form is on the website's page, and every field of it is too, with the same answer. */
  const same = async (id) => {
    const f = await me("form/" + id),
      html = await page(PAGE[id]),
      run = html.replace(/<span class="sn"[^>]*data-run="([^"]*)"[^>]*>[^<]*</g, "<span>$1<"),
      text = squash(plain(html) + plain(run)),
      all = html
        .replace(/&amp;/g, "&")
        .replace(/&#39;/g, "'")
        .replace(/&quot;/g, '"');
    assert(f.status === 200 && f.state === "plan" && f.id === id, "a form: " + id);
    const see = (x) => x && assert(text.includes(squash(x)) || all.includes(x), `${id}: the website says it too: ${x}`),
      names = new Set();
    const walk = (p) => {
      if (p.kind === "card") return p.of.forEach(walk);
      if (p.name) names.add(p.name);
      if (p.kind !== "share") for (const k of ["title", "text", "label", "hint", "button"]) see(p[k]);
      for (const o of p.options || []) {
        see(o.title);
        see(o.text);
      }
      for (const r of p.rows || []) {
        if (r.name && r.fixed == null) names.add(r.name);
        if (r.label) see(r.label);
        for (const o of r.options || []) see(o.title);
        see(r.title);
        see(r.text);
      }
    };
    see(f.title);
    see(f.text);
    see(f.button);
    f.parts.forEach(walk);
    const theirs = new Set([...html.matchAll(/<(?:input|select)[^>]*\bname="([^"]+)"/g)].map((m) => m[1]));
    for (const x of names) assert(theirs.has(x), `${id}: the website asks for ${x}`);
    assert(
      Object.keys(f.values).every((k) => names.has(k)),
      `${id}: only fields it shows have answers: ${Object.keys(f.values).filter((k) => !names.has(k))}`,
    );
    return f;
  };
  const send = (id, values) => me("form/" + id, "POST", values);
  s.delete("watts:plan");
  assert(
    (await me("form/week")).state === "none" &&
      (await send("week", {})).state === "none" &&
      (await me("form/nope")).status === 404 &&
      (await me("form/toString")).status === 404,
    "no plan, no usual week; nothing it doesn't know",
  );
  let f = await same("plan");
  const soon = addDays(today, 70);
  r = await send("plan", { ...f.values, date: "" });
  assert(r.status === 409 && r.error && !s.has("watts:plan"), "an event without a date: said, and nothing made");
  r = await send("plan", {
    ...f.values,
    date: soon,
    name: "Spring fondo",
    day1: "0",
    day2: "0",
    day3: "0",
    day4: "0",
    day5: "0",
    day6: "60",
    day7: "0",
  });
  assert(r.status === 409 && r.error, "one day a week is too few");
  r = await send("plan", { ...f.values, date: soon, name: "Spring fondo", strength: "1,4", known: "skip" });
  let p = JSON.parse(s.get("watts:plan"));
  assert(
    r.state === "sent" &&
      r.open === "/" &&
      /ready/.test(r.text) &&
      !r.bad &&
      p.goal.name === "Spring fondo" &&
      p.goal.date === soon &&
      p.strength.join() === "1,4",
    "a new plan, as asked for",
  );
  await settle();
  await same("plan");
  f = await same("week");
  r = await send("week", { ...f.values, day2: "45", strength: "" });
  p = JSON.parse(s.get("watts:plan"));
  assert(
    r.state === "sent" && r.open === "/plan" && p.days[2] === 45 && !(p.strength || []).length,
    "another usual week, without strength days",
  );
  await send("week", { ...f.values, strength: "2" });
  const upcoming = await me("form/nextweek");
  const proposal = await send("nextweek", { ...upcoming.values, day1: upcoming.values.day1 === "30" ? "60" : "30" });
  assert(
    proposal.state === "plan" && proposal.values.confirm && proposal.parts.length === 7,
    "native availability previews seven days",
  );
  assert((await send("nextweek", proposal.other.send)).state === "sent", "native preview can be declined");
  f = await same("thisweek");
  const left = Object.keys(f.values).at(-1);
  r = await send("thisweek", { ...f.values, [left]: "30" });
  assert(r.state === "sent" && /This week now uses/.test(r.text), "this week only");
  f = await same("thisweek");
  assert(
    f.values[left] === "30" && f.other && /back to your usual/.test((await send("thisweek", f.other.send)).text),
    "and back",
  );
  f = await same("strength");
  assert(f.values.who2 === "coach", "one strength day, the rider's own");
  r = await send("strength", { ...f.values, who2: "app", mob: "10", kit: "dumbbells,barbell" });
  p = JSON.parse(s.get("watts:plan"));
  f = await same("strength");
  assert(
    r.state === "sent" &&
      r.open === "/plan" &&
      f.values.who2 === "app" &&
      f.values.mob === "10" &&
      f.values.kit === "dumbbells,barbell" &&
      f.parts.some((x) => x.kind === "stages"),
    "who plans strength, mobility and the kit",
  );
  events = 500;
  r = await send("week", (f = (await me("form/week")).values));
  assert(r.state === "sent" && r.bad && /couldn't be reached/.test(r.text), "saved, but the calendar didn't take it");
  events = 200;
  r = await me("plan", "POST", { do: "end" });
  assert(r.state === "none" && r.start && !s.has("watts:plan"), "the plan ended: the ways to start again");
  await settle();

  // Without a plan: one suggestion a day.
  f = await same("daily");
  const none = Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((d) => ["day" + d, "0"]));
  r = await send("daily", { ...f.values, ...none });
  assert(r.status === 409 && r.error, "no day at all: said");
  r = await send("daily", {
    ...f.values,
    ...Object.fromEntries(Object.keys(none).map((d) => [d, "60"])),
    sport: "both",
    share: "40",
    known: "skip",
  });
  assert(r.state === "sent" && r.open === "/", "daily suggestions on");
  await same("daily");
  const words = (x) => !/[<>]|undefined|NaN|\[object/.test(JSON.stringify(x)),
    tap = (send) => me("today", "POST", send);
  r = await me("today");
  assert(
    r.status === 200 && r.state === "daily" && r.head.title && r.last.length === 2 && words(r),
    "today without a plan",
  );
  const web = async (d) => {
    const t = squash(plain(await page("/")));
    for (const x of [
      d.head.title,
      d.head.text,
      d.workout?.why,
      d.sent,
      d.instead?.text,
      ...d.offers.flatMap((o) => [o.text, o.button]),
      ...d.last.map((o) => o.text),
      ...d.choices.map((c) => c.text),
    ])
      if (x) assert(t.includes(squash(x)), "Today says it too: " + x);
  };
  await web(r);
  const first = r;
  for (const o of [...r.offers, ...(r.instead?.options || [])]) {
    const x = await tap(o.send);
    assert(x.state === "daily" && words(x), "a tap on " + (o.button || o.name));
    await web(x);
  }
  r = await tap({ do: "suggest", what: "ride" });
  assert(
    r.head.sign === "ride" && r.workout.steps.length && r.choices.length,
    "a ride instead, by watts or heart rate",
  );
  r = await tap(r.choices[0].options.find((o) => !o.on).send);
  assert(r.state === "daily" && r.choices[0].options.some((o) => o.on), "the other way to ride it");
  r = await tap({ do: "suggest", what: "strength" });
  assert(r.session && !r.workout && r.head.sign === "strength" && r.instead.options.length === 3, "strength instead");
  r = await tap({ do: "suggest", what: "send" });
  assert(first.date === today && r.state === "daily" && (r.sent || r.message), "on the calendar");
  assert((await tap({ do: "suggest", what: "rm -rf" })).status !== 500, "nothing it doesn't know");
  assert(
    (await me("plan")).state === "none" && (await me("plan")).start.ways.length === 1,
    "the Plan tab offers a plan",
  );
  r = await me("library?s=ride");
  assert(r.status === 200 && r.list.length > 20, "the library works without a plan");
  r = await me("workout/" + r.list[0].id);
  assert(r.status === 200 && words(r), "and a workout");
  s.delete("watts:suggest");
  await settle();
}

// ---- the coach chat ----
{
  const p0 = fresh(),
    words = (x) =>
      !/[<>]|undefined|NaN|\[object|\d{4}-\d\d-\d\d/.test(
        JSON.stringify(x, (k, y) => (k === "date" || k === "photo" ? undefined : y)),
      );
  assert(p0 && (await me("coach")).state === "none", "without an AI there's no coach, and the app is told so");
  const chat = () => JSON.parse(s.get("watts:chat") || "[]"),
    set = (m) => s.set("watts:chat", JSON.stringify(m)),
    last = () => r.messages.at(-1);
  let says = "**Rest** is part of it:\n\n- ride *easy*\n- sleep\n\n2. eat <b>",
    asked = 0;
  env.AI = {
    run: async () => {
      asked++;
      if (says instanceof Error) throw says;
      return { response: says };
    },
  };
  r = await me("coach");
  assert(
    r.state === "plan" &&
      !r.messages.length &&
      r.empty &&
      r.suggestions.length > 3 &&
      r.about.length === 2 &&
      !r.waiting &&
      words(r),
    "an empty chat: what to ask",
  );
  r = await me("coach", "POST", { do: "ask", text: "How is my week?", cid: "abc123" });
  const [q, a] = r.messages;
  assert(
    r.messages.length === 2 &&
      q.mine &&
      q.lines[0].words[0].text === "How is my week?" &&
      !a.mine &&
      a.cid === "abc123" &&
      !a.error &&
      !r.problem &&
      asked,
    "a question and its answer",
  );
  assert(
    JSON.stringify(a.lines) ===
      JSON.stringify([
        { mark: "", words: [{ text: "Rest", bold: true }, { text: " is part of it:" }] },
        { mark: "•", words: [{ text: "ride " }, { text: "easy", italic: true }] },
        { mark: "•", words: [{ text: "sleep" }] },
        { mark: "2.", words: [{ text: "eat <b>" }] },
      ]),
    "written as the website writes it",
  );
  const n0 = asked;
  assert(
    (await me("coach", "POST", { do: "ask", text: "How is my week?", cid: "abc123" })).messages.length === 2 &&
      asked === n0 &&
      (await me("coach/reply?cid=abc123")).done &&
      !(await me("coach/reply?cid=zzz999")).done &&
      !(await me("coach/reply")).done,
    "sent twice, it's answered once",
  );
  r = await me("coach", "POST", { do: "ask", text: " ", cid: "empty01" });
  assert(r.problem && r.messages.length === 2, "a message that isn't taken: why, and it isn't in the chat");
  says = new Error("down");
  r = await me("coach", "POST", { do: "ask", text: "Again?", cid: "fail01" });
  assert(
    last().error && last().retry === "Again?" && !r.problem && words(last()),
    "a failed answer can be asked again",
  );
  says = "Here you go.";
  r = await me("coach", "POST", { do: "ask", text: "Again?", cid: "fail01", retry: 1 });
  assert(r.messages.length === 4 && !last().error && !last().retry, "and then takes the place of the failed one");
  set([...chat(), { role: "user", text: "Still there?", cid: "wait01", at: new Date().toISOString() }]);
  assert((await me("coach")).waiting === "wait01", "still being answered");
  set([
    ...chat().slice(0, -1),
    { role: "user", text: "Still there?", cid: "wait01", at: new Date(Date.now() - 6e5).toISOString() },
  ]);
  r = await me("coach");
  assert(!r.waiting && last().error && last().retry === "Still there?", "never answered: ask again");
  set([
    {
      role: "user",
      text: "",
      photo: "data:image/jpeg;base64,AAAA",
      cid: "photo1",
      at: new Date(Date.now() - 6e5).toISOString(),
    },
  ]);
  r = await me("coach");
  assert(
    r.messages[0].photo && !r.messages[0].lines.length && last().error && !("retry" in last()),
    "a photo has to be sent again",
  );

  // Workout suggestions are choices, and opening or revisiting one doesn't save anything.
  const model = env.AI,
    planBeforeChoices = s.get("watts:plan");
  let choiceCalls = 0;
  env.AI = {
    run: async () => {
      choiceCalls++;
      return {
        tool_calls: [
          {
            name: "suggest_workouts",
            arguments: {
              date: today,
              workout_ids: ["rec-20", "missing", "rec-30", "rec-20", "rec-45", "rec-40-highcad"],
            },
          },
          { name: "set_ride", arguments: { date: today, workout_id: "rec-20" } },
          { name: "set_ride", arguments: { date: addDays(today, 1), workout_id: "rec-45" } },
        ],
      };
    },
  };
  r = await me("coach", "POST", { do: "ask", text: "Suggest me some light spin workout for today", cid: "picks01" });
  const choices = last().choices;
  assert(
    !last().card &&
      choices.map((x) => x.id).join() === "rec-20,rec-30,rec-45" &&
      choices.every((x) => x.sign === "ride" && x.note) &&
      s.get("watts:plan") === planBeforeChoices,
    "coach choices: three distinct library workouts and no plan change",
  );
  assert(
    (await me("coach", "POST", { do: "choose", id: "picks01", pick: "rec-40-highcad" })).status === 409,
    "coach choices: cannot pick a workout that was not offered",
  );
  r = await me("coach", "POST", { do: "choose", id: "picks01", pick: "rec-30" });
  assert(
    !last().choices &&
      last().card.name === "Easy spin 30" &&
      last().card.optionId === "rec-30" &&
      last().card.graph.blocks.length === 3 &&
      last().card.steps.length === 3 &&
      last().card.date === today,
    "coach choices: selection opens the existing draft preview",
  );
  r = await me("coach", "POST", { do: "options", id: "picks01", pick: "rec-30" });
  assert(
    !last().card &&
      JSON.stringify(last().choices) === JSON.stringify(choices) &&
      s.get("watts:plan") === planBeforeChoices &&
      choiceCalls === 1,
    "coach choices: back restores the same options without an AI call or plan change",
  );
  r = await me("coach", "POST", { do: "choose", id: "picks01", pick: "rec-45" });
  assert(
    last().card.name === "Easy spin 45" && (await me("coach")).messages.at(-1).card.name === "Easy spin 45",
    "coach choices: another choice persists after reload",
  );
  assert(
    (await me("coach", "POST", { do: "save", id: "picks01", pick: "rec-30", date: today })).status === 409 &&
      s.get("watts:plan") === planBeforeChoices,
    "coach choices: a stale preview can't save a different selection",
  );
  r = await me("coach", "POST", { do: "save", id: "picks01", pick: "rec-45", date: today });
  assert(
    last().card.status === "saved" &&
      sess()?.workoutId === "rec-45" &&
      (await me("coach", "POST", { do: "options", id: "picks01", pick: "rec-45" })).status === 409,
    "coach choices: Save adds the selected workout and closes the choices",
  );
  // Advice that names a workout: the coach's words stay, and the one already on that day is no suggestion.
  for (const [name, cid] of [
    ["Easy spin 45", "advice1"],
    ["Easy spin 30", "advice2"],
  ]) {
    env.AI = { run: async () => ({ response: `Yes, do ${name}. Your legs need it.` }) };
    r = await me("coach", "POST", { do: "ask", text: "Do you recommend doing a workout today?", cid });
    assert(
      JSON.stringify(last().lines).includes("Your legs need it") && !!last().choices === (cid === "advice2"),
      "coach choices: advice keeps its words: " + name,
    );
  }
  env.AI = model;

  // previews
  const steps = [
      { d: 600, from: 50, to: 70, label: "Warm-up" },
      { d: 1200, p: 90, label: "Z3" },
    ],
    at = new Date().toISOString();
  const draft = (cid, more) => ({
    role: "model",
    text: "Check it.",
    cid,
    at,
    draft: {
      status: "pending",
      from: "coach",
      kind: "ride",
      name: "Tempo 20",
      date: addDays(today, 2),
      steps,
      ftp: 250,
      ...more,
    },
  });
  set([
    draft("card01", {}),
    draft("card02", { question: "How many rounds?" }),
    draft("card03", {
      kind: "gym",
      gym: "strength",
      from: "photo",
      min: 40,
      date: addDays(today, -3),
      items: [
        { id: "push-up", n: "Push-up", dose: "3 × 10", note: "" },
        { n: "Row", dose: "3 × 8", note: "slow", other: true, said: "irklas" },
      ],
    }),
    draft("card04", { status: "saved", savedText: "It's done." }),
  ]);
  r = await me("coach");
  const cards = r.messages.map((m) => m.card);
  assert(
    cards[0].graph.blocks.length === 2 &&
      cards[0].steps.length === 2 &&
      cards[0].days.length === 28 &&
      cards[0].days[0].day === "Today" &&
      cards[0].days[1].day === "Tomorrow" &&
      cards[0].date === addDays(today, 2) &&
      cards[0].say &&
      words(r),
    "a preview: graph, steps and the days it can go on",
  );
  assert(
    cards[1].status === "pending" && !cards[1].days.length && /question/.test(cards[1].say),
    "asked something first: no day to pick yet",
  );
  assert(
    cards[2].date === today &&
      cards[2].exercises[0].id === "push-up" &&
      cards[2].exercises[1].said === "irklas" &&
      cards[2].text === "Strength · 40 min",
    "a session from a photo, whose day has passed",
  );
  assert(cards[3].saved.endsWith("Saved") && cards[3].more === "It's done." && !cards[3].days.length, "a saved one");
  r = await me("coach", "POST", { do: "save", id: "card01", date: addDays(today, -9) });
  assert(
    r.messages[0].card.status === "pending" && r.messages[0].card.error && !r.messages[1].card.error,
    "a day that can't be: said on that preview",
  );
  r = await me("coach", "POST", { do: "save", id: "card01", date: addDays(today, 3) });
  assert(
    r.messages[0].card.status === "saved" &&
      allSessions(plan()).some((x) => x.date === addDays(today, 3) && workoutById(x.workoutId)?.name === "Tempo 20"),
    "saved on the day that was picked",
  );
  r = await me("coach", "POST", { do: "cancel", id: "card02" });
  assert(
    r.messages[1].card.status === "cancelled" &&
      (await me("coach", "POST", { do: "cancel", id: "nope" })).status === 409,
    "dropped",
  );
  assert((await me("coach", "POST", { do: "sing" })).status === 400, "and nothing else");
  r = await me("coach", "POST", { do: "clear" });
  assert(r.state === "plan" && !r.messages.length && !chat().length, "cleared");
  delete env.AI;
}
await settle();

// ---- settings, and what's kept about an exercise ----
{
  r = await me("settings");
  const rows = r.groups.flatMap((g) => g.rows),
    find = (name) => rows.find((x) => x.name === name);
  assert(
    r.state === "plan" &&
      r.who.includes("Intervals.icu") &&
      rows.every((x) => x.open.startsWith("/") && (x.button ? x.text : x.value)),
    "settings: each with its value and where to change it",
  );
  const page = await (await ask("/settings", { headers: { cookie } })).text();
  for (const x of rows.filter((x) => x.value))
    assert(
      page.includes(`<details class="stepsx" id="${x.open.split("#")[1]}"><summary><span>${x.name}</span>`),
      `${x.name} is there on the website`,
    );
  // ---- changing them ----
  const inside = (x, id) => x.groups.flatMap((g) => g.rows).find((y) => y.id === id).inside,
    part = (x, id, kind) => inside(x, id).filter((y) => y.kind === kind),
    set = (send) => me("settings", "POST", send);
  assert(
    rows.filter((x) => x.id).length >= 9 && rows.filter((x) => x.id).every((x) => x.inside.length),
    "each opens in the app",
  );
  let sent = [];
  const ride = { id: 1, types: ["Ride"], ftp: 250 };
  const was = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    if (init.method && init.method !== "GET" && String(url).includes("intervals.icu"))
      sent.push([init.method, String(url), String(init.body || "")]);
    if (String(url).includes("/sport-settings")) {
      if (init.method === "PUT") Object.assign(ride, JSON.parse(init.body));
      return Response.json([ride]);
    }
    if (String(url).includes("api.anthropic.com")) return Response.json({ id: "claude" });
    return was(url, init);
  };
  s.delete("watts:athlete");
  r = await me("settings");
  let f = part(r, "ftp", "form")[0];
  assert(f.fields[0].value === "250", "the FTP as it is");
  r = await set({ ...f.send, ftp: "265" });
  assert(
    r.state === "plan" &&
      r.said.id === "ftp" &&
      !r.said.bad &&
      sent.some((x) => x[0] === "PUT" && x[2].includes("265")),
    "a new FTP goes to Intervals.icu, and the answer says so",
  );
  const hr = part(r, "ridetargets", "choice")[0].options.find((o) => o.name === "No");
  r = await set(hr.send);
  assert(
    r.said.id === "ridetargets" &&
      part(r, "ridetargets", "choice").length === 1 &&
      part(r, "ridetargets", "choice")[0].options[2].on &&
      !r.groups[0].rows.some((x) => x.id === "ftp"),
    "no power meter: read again after the change, so the FTP row is gone and there's no second question",
  );
  r = await set(part(r, "ridetargets", "choice")[0].options[1].send);
  assert(
    part(r, "ridetargets", "choice")[1]
      .options.map((o) => o.name)
      .join() === "Indoors,Outdoors",
    "power only indoors: where they ride",
  );
  r = await set(part(r, "ridetargets", "choice")[0].options[0].send);
  assert(part(r, "ridetargets", "choice")[1].options[0].name === "Power", "and back");
  f = part(r, "pace", "form");
  assert((await set({ ...f[0].send, pace: "abc" })).said.bad, "a pace that isn't one");
  r = await set({ ...f[0].send, pace: "4:30" });
  assert(
    r.said.text === "Saved." &&
      inside(r, "pace")[0].bold[0] === "4:30/km" &&
      part(r, "pace", "row")[0].button === "Forget it",
    "a threshold pace",
  );
  r = await set({ ...f[1].send, race: "10000", time: "45:00" });
  assert(!r.said.bad && inside(r, "pace")[0].bold[0] !== "4:30/km", "or from a race");
  r = await set(part(r, "pace", "row")[0].send);
  assert(!inside(r, "pace")[0].bold, "forgotten");
  assert(!r.groups.some((g) => g.rows.some((x) => x.id === "model")), "the phone has no readiness model selector");
  assert((await set({ do: "model", model: "v1" })).status === 400, "old clients cannot switch scoring models");
  const sleepPick = () => part(r, "sleepTarget", "pick")[0].options,
    sleepOn = () =>
      sleepPick()
        .filter((o) => o.on)
        .map((o) => o.name)
        .join();
  assert(sleepOn() === "Automatic" && sleepPick().length === 26, "sleep baseline is picked from a list");
  r = await set(sleepPick().find((o) => o.name === "7h 45m").send);
  assert(r.said.id === "sleepTarget" && sleepOn() === "7h 45m", "sleep baseline is saved for this rider");
  r = await set({ do: "sleepTarget", target: "7:50" });
  assert(sleepOn() === "7h 50m" && sleepPick().length === 27, "a time typed before the list stays picked");
  r = await set({ do: "sleepTarget", target: "7:99" });
  assert(r.said.bad && sleepOn() === "7h 50m", "an invalid baseline preserves the old value");
  r = await set(sleepPick()[0].send);
  assert(sleepOn() === "Automatic", "automatic sleep baseline restored");
  r = await set(part(r, "wear", "choice")[0].options[2].send);
  assert(r.said.id === "wear" && part(r, "wear", "choice")[0].options[2].on, "no watch");
  r = await set(part(r, "figure", "choice")[0].options[1].send);
  assert(r.groups[1].rows.find((x) => x.id === "figure").value === "Woman", "the athlete");
  r = await set(part(r, "figure", "choice")[1].options[2].send);
  assert(
    r.athlete === "glow" &&
      r.said.id === "figure" &&
      r.groups[1].rows.find((x) => x.id === "figure").value === "Woman, glow" &&
      part(r, "figure", "choice")[1].options[2].on &&
      part(r, "figure", "choice")[0].options[1].on &&
      (await me("tabs")).athlete === "glow",
    "its look: Glow, still a woman, and the app hears of it as it opens",
  );
  assert(
    part(r, "hrzones", "pick")[0].options.some((o) => o.off) && (await set({ do: "zones", model: "5" })).said.bad,
    "a zone model that doesn't work without a threshold",
  );
  f = part(r, "claude", "form")[0];
  r = await set({ ...f.send, ckey: "nonsense" });
  assert(
    r.said.id === "claude" && r.said.bad && !JSON.stringify(r).includes("nonsense"),
    "a key that isn't one, and it isn't repeated",
  );
  const key = "sk-ant-api03-good-key-0123456789";
  r = await set({ ...f.send, ckey: key });
  assert(
    !r.said.bad &&
      r.groups[2].rows.find((x) => x.id === "claude").value === "Claude Haiku 5.5" &&
      !JSON.stringify(r).includes("good-key") &&
      ![...s.values()].some((v) => String(v).includes("good-key")),
    "a Claude key: kept encrypted, never sent back",
  );
  assert(part(r, "claude", "row")[0].form.send.do === "claude", "another key can take its place");
  r = await set(part(r, "claude", "row")[0].send);
  assert(r.groups[2].rows.find((x) => x.id === "claude").value === "Free models", "and removed");
  assert(
    (await set({ do: "delete" })).status === 409 && s.has("watts:plan"),
    "the owner can't delete everything from here",
  );
  // The phone's tabs: the website's choice, for the app too.
  r = await me("tabs");
  assert(
    r.state === "plan" &&
      r.tabs.bar.join() === "/,/plan,/coach,/progress" &&
      r.tabs.more.join() === "/readiness,/profile,/workouts,/calendar,/about-you,/learn,/settings",
    "the tabs everyone starts with",
  );
  r = await me("settings");
  const pickOf = (x, i) => part(x, "tabs", "pick")[i].options,
    named = (x, i) => pickOf(x, i).find((o) => o.on).name;
  assert(
    part(r, "tabs", "tabs")[0]
      .of.map((x) => x.name)
      .join() === "Today,Plan,Coach,Progress" &&
      !part(r, "tabs", "row").length &&
      pickOf(r, 0).length === 10,
    "Phone tabs in the settings",
  );
  r = await set(pickOf(r, 0).find((o) => o.name === "Workouts").send);
  assert(
    r.tabs.bar.join() === "/workouts,/plan,/coach,/progress" && r.tabs.more[0] === "/" && r.said.id === "tabs",
    "Workouts first, and Today under More",
  );
  r = await set(pickOf(r, 3).find((o) => o.name === "Today").send);
  r = await set(pickOf(r, 0).find((o) => o.name === "Today").send);
  assert(
    r.tabs.bar.join() === "/,/plan,/coach,/workouts" && named(r, 3) === "Workouts",
    "one that has a tab already: the two swap",
  );
  assert(
    /data-active[^]*?<\/nav>/.exec(await (await ask("/plan", { headers: { cookie } })).text())[0].includes("Workouts"),
    "the website has the same ones",
  );
  r = await set(part(r, "tabs", "row")[0].send);
  assert(r.tabs.bar.join() === "/,/plan,/coach,/progress" && r.said.text === "Back to the default tabs.", "and back");
  assert(
    (await set({ do: "riders", action: "remove", id: "i1" })).status === 400 &&
      (await set({ do: "garmin", way: "../settings/delete" })).status === 400,
    "only the settings it knows",
  );
  assert(
    (
      await ask("/api/v1/settings", {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: "{}",
      })
    ).status === 401,
    "and not with a browser's cookie",
  );
  globalThis.fetch = was;
  assert(
    find("Run targets") && r.groups.map((g) => g.title).join() === "Training,App,Connections,Owner",
    "in the website's groups",
  );
  s.set(
    "watts:weights",
    JSON.stringify({
      goblet: [
        {
          d: addDays(today, -6),
          t: 0,
          s: [
            [8, 17.5],
            [8, 17.5],
          ],
        },
      ],
    }),
  );
  r = await me("exercise/goblet");
  assert(
    r.state === "plan" &&
      r.sessions.length &&
      r.sessions.every((x) => x.name && x.open.startsWith("/workouts/session/")) &&
      r.last.length === 1 &&
      r.last[0].text.includes("17.5"),
    "an exercise: your last times and the sessions with it",
  );
  assert((await me("exercise/nothing")).status === 404, "and only the ones there are");
}

// ---- readiness, progress, the athlete profile ----
{
  const clean = (x) =>
    !/<|undefined|NaN|null|Infinity|\[object|\d{4}-\d\d-\d\d/.test(
      JSON.stringify(x, (k, y) => (["send", "open", "cookie"].includes(k) ? undefined : y)),
    );
  const all = (l) => l.flatMap((b) => [b, ...all(b.inside || b.of?.inside || [])]),
    charts = (x) =>
      all(x.blocks)
        .filter((b) => b.kind === "chart")
        .map((b) => b.chart),
    metrics = (x) => x.blocks.filter((b) => b.kind === "metric").map((b) => b.of);
  const inside = (c) =>
    [
      ...(c.lines || []).flatMap((l) => l.pieces.flat(2)),
      ...[...(c.dots || []), ...(c.tags || []), ...(c.scale || []), ...(c.rules || [])].flatMap((p) => [p.x ?? 0, p.y]),
      ...(c.boxes || []).flatMap((b) => [b.x0, b.x1, b.y0, b.y1]),
      ...(c.under || []).map((u) => u.x),
      ...(c.points || []).map((p) => p.x),
    ].every((v) => v >= -0.001 && v <= 1.001);
  const days = (n, f) => Array.from({ length: n }, (_, i) => f(addDays(today, i - n + 1), i));
  fresh();
  s.delete("train:icu:" + today);
  r = await me("readiness");
  assert(
    r.state === "plan" &&
      r.check &&
      r.wait.text.includes("Intervals.icu") &&
      r.wait.none &&
      !charts(r).length &&
      clean(r),
    "readiness before any data: it's on its way",
  );
  data = {
    wellness: days(60, (id, i) => ({
      id,
      ctl: 30 + i / 5,
      atl: 32 + (i % 9),
      weight: 75 - (i % 6) / 10,
      sleepSecs: 27000 + (i % 5) * 600,
      sleepScore: 78 + (i % 9),
      hrv: 60 + (i % 7),
      restingHR: 47 + (i % 3),
    })),
    "/activities": days(40, (d, i) => ({
      id: "a" + i,
      type: i % 4 ? "Ride" : "Run",
      start_date_local: d + "T08:00:00",
      icu_training_load: 40 + i,
      moving_time: 3600,
    })),
  };
  assert((await me("check", "POST")).changed, "the check brings it");
  await settle();
  r = await me("readiness");
  assert(
    !r.wait &&
      r.head.line &&
      metrics(r)
        .map((m) => m.id)
        .join() === "sleep,sleep-debt,hrv,rhr,form" &&
      metrics(r).every((m) => m.inside.length) &&
      clean(r),
    "the rows from Intervals.icu",
  );
  assert(
    charts(r).length === 5 && charts(r).every(inside) && charts(r).every((c) => c.label && c.points.length),
    "each with its graph",
  );
  assert(
    all(r.blocks).every((b) => !b.open || b.open.startsWith("/")),
    "and ways on",
  );
  const page = await (await ask("/readiness", { headers: { cookie } })).text();
  assert(
    metrics(r).every((m) => page.includes(m.name) && page.includes(m.text)) &&
      page.includes(`<h1>${r.head.title}</h1>`),
    "in the page's own words",
  );

  const p1 = plan();
  p1.readiness = {
    ...(p1.readiness || {}),
    date: today,
    score: 55,
    band: "ease",
    at: new Date().toISOString(),
    reasons: [{ text: "sleep score 48", delta: -20 }],
  };
  s.set("watts:plan", JSON.stringify(p1));
  r = await me("readiness");
  const night = r.blocks.find((b) => b.send?.do === "night");
  assert(
    r.head.ring.score === 55 && r.blocks[0].kind === "reasons" && !r.blocks[0].of[0].good && night.send.ignore === 1,
    "a bad night: why, and the offer to leave it out",
  );
  assert(night.send.wait.startsWith("Updating readiness\n"), "with the lines of the loading screen");
  r = await me("readiness", "POST", night.send);
  assert(
    r.state === "plan" && r.blocks.find((b) => b.send?.do === "night").send.ignore === 0,
    "left out, and it can count again",
  );
  assert((await me("readiness", "POST", { do: "dance" })).status === 400, "a tap it doesn't know is refused");

  // Garmin's snapshot, by itself: the account here has no Garmin.
  const { readinessData, progressData } = await import("../src/watts/readiness/numbersdata.js");
  const nights = days(14, (d, i) => ({ d, deep: 80, light: 240, rem: 90, awake: 12, score: i === 3 ? null : 70 + i }));
  const snap = {
    date: today,
    at: new Date().toISOString(),
    sleep: {
      d: today,
      lastNight: true,
      score: 84,
      secs: 24600,
      need: 480,
      deep: 80,
      light: 240,
      rem: 90,
      awake: 12,
      nights: nights.map((x) => ({ ...x, secs: 24600 })),
    },
    hrv: { d: today, last: 62, week: 60, lo: 56, hi: 66, nights: days(20, (d, i) => [d, 55 + (i % 8), 60]) },
    rhr: { d: today, now: 46, norm: 47, days: days(20, (d, i) => [d, 45 + (i % 4), 47]) },
    stress: { roll: 28, days: days(14, (d, i) => [d, 20 + i * 3, 25 + i]) },
    form: { now: -4, ctl: 36, atl: 40, days: days(20, (d, i) => [d, -i % 9]) },
    bb: {
      start: Date.parse(today + "T07:00:00Z"),
      now: 80,
      high: 85,
      low: 30,
      overnight: 50,
      points: Array.from({ length: 96 }, (_, i) => [i * 15, 30 + (i % 50)]),
      sleep: [900, 1380],
      ev: [
        ["sleep", 900, 1380, 50],
        ["activity", 60, 120, -13],
        ["stress", 200, 210, -2],
      ],
      acts: [],
    },
  };
  const g = readinessData(
    { env, athlete: { timezone: "UTC" }, owner: { garminLink: {} } },
    null,
    snap,
    null,
    today,
    false,
  );
  assert(
    g.head.credit.includes("Garmin") &&
      metrics(g)
        .map((m) => m.id)
        .join() === "sleep,sleep-debt,hrv,rhr,stress,form" &&
      metrics(g)[0].parts.length === 4 &&
      clean(g),
    "Garmin's numbers, with its name",
  );
  assert(
    charts(g).length === 7 &&
      charts(g).every(inside) &&
      g.blocks[0].chart.wide &&
      g.blocks[0].chart.boxes.length === 3 &&
      g.blocks[0].chart.tags.some((x) => x.text === "Sleep +50"),
    "Body Battery with its events",
  );
  const hrvBand = (nights) =>
    charts(
      readinessData(
        { env, athlete: { timezone: "UTC" }, owner: { garminLink: {} } },
        null,
        { ...snap, hrv: { ...snap.hrv, nights } },
        null,
        today,
        false,
      ),
    ).find((c) => c.head?.text.startsWith("Your baseline")).boxes;
  const moved = hrvBand(snap.hrv.nights.map((x, i) => [...x, i < 10 ? 50 : 56, 66]));
  assert(
    hrvBand(snap.hrv.nights).length === 1 &&
      moved.length === 6 &&
      moved.every((b, i) => !i || (b.x0 === moved[i - 1].x1 && b.y0 > moved[i - 1].y0)) &&
      moved[0].y0 < moved[5].y0 &&
      moved[5].x1 === 1,
    "the HRV band slopes with the nights, and stays flat for numbers saved before",
  );

  fresh();
  r = await me("progress");
  assert(
    r.head.score.name === "Fitness" &&
      charts(r).length === 4 &&
      charts(r).every(inside) &&
      metrics(r)
        .map((m) => m.id)
        .join()
        .startsWith("form,weight") &&
      clean(r),
    "progress: fitness, the weeks, form and weight",
  );
  assert(
    r.blocks.find((b) => b.about).about.text.length === 2 && r.blocks.some((b) => b.open === "/profile"),
    "what TSS is, and the way to the profile",
  );
  const { dailyProgress } = await import("../src/watts/progress/progresspage.js");
  const acc = JSON.parse(JSON.stringify({ cred: "tok" })),
    free = progressData(
      await dailyProgress({ owner: acc, athlete: { ftp: 250 } }, today),
      null,
      { list: [], at: today },
      today,
      false,
    );
  assert(
    charts(free).length === 4 &&
      charts(free).every(inside) &&
      charts(free)[1].legend.length === 2 &&
      free.blocks.at(-1).open === "/plan/new" &&
      clean(free),
    "without a plan: twelve weeks, rides and runs apart",
  );
  data = { ...data, wellness: [], "/activities": [] };
  r = await me("progress");
  assert(!r.head.score && !metrics(r).length && clean(r), "nothing yet: no graph, only words");

  const BEST = { 5: 1050, 15: 815, 30: 560, 60: 430, 120: 392, 300: 322, 1200: 262, 3600: 205 };
  data = {
    "activity-power-curves": {
      secs: Object.keys(BEST).map(Number),
      curves: days(8, (d) => ({
        start_date_local: addDays(d, -3) + "T07:00:00",
        weight: 75,
        watts: Object.values(BEST),
      })),
    },
    "activity-pace-curves": {
      distances: [400, 5000, 10000],
      curves: days(8, (d) => ({ start_date_local: d + "T07:00:00", secs: [80, 1200, 2520] })),
    },
  };
  r = await me("profile?s=ride");
  const card = () => r.blocks.find((b) => b.kind === "card" && b.inside.some((x) => x.send)),
    add = card()?.inside.find((x) => x.send);
  assert(
    r.sides[0].on &&
      charts(r).length === 1 &&
      charts(r).every(inside) &&
      r.blocks.some((b) => b.inside?.some((x) => x.kind === "lines" && x.of.length === 5)) &&
      clean(r),
    "the profile: the curve and the abilities",
  );
  assert(
    add?.send.do === "focus" &&
      add.send.id &&
      card().inside.some((x) => x.kind === "swaps" && x.of.every((y) => y.open.startsWith("/workouts/"))),
    "and what the plan can do for the weak spot",
  );
  r = await me("profile", "POST", add.send);
  assert(
    r.transient &&
      r.message.includes("weak spot") &&
      plan().focus.id === add.send.id &&
      card().inside.at(-1).send.id === "",
    "it's in the plan now, and can be taken out",
  );
  r = await me("profile", "POST", card().inside.at(-1).send);
  assert(r.transient && r.message.startsWith("Taken out") && !plan().focus, "taken out");
  assert((await me("profile", "POST", { do: "focus", id: "nothing" })).status === 409, "a spot there isn't");
  r = await me("profile?s=run");
  assert(
    r.sides[1].on && r.blocks.some((b) => b.title === "Race times") && charts(r).every(inside) && clean(r),
    "the running side",
  );
  data = { "activity-power-curves": null };
  assert(
    (await me("profile?s=ride")).blocks[0].inside[0].text.includes("didn't answer"),
    "Intervals.icu not answering is said",
  );
  data = {};
  await settle();
  fresh();
}

// ---- the workout library ----
{
  fresh();
  const clean = (x) => !/undefined|NaN|\[object/.test(JSON.stringify(x));
  for (const [q, least] of [
    ["ride", 200],
    ["run", 100],
    ["strength", 20],
    ["mobility", 15],
  ]) {
    r = await me("library?s=" + q);
    const types = new Set(r.types.map((x) => x.id)),
      lengths = new Set(r.lengths.map((x) => x.id));
    assert(
      r.state === "plan" &&
        r.sport === q &&
        r.list.length >= least &&
        new Set(r.list.map((x) => x.id)).size === r.list.length &&
        clean(r),
      `${q}: the whole library`,
    );
    assert(
      r.list.every(
        (x) =>
          x.name &&
          x.text &&
          x.find &&
          lengths.has(x.length) &&
          x.in.some((i) => types.has(i)) &&
          (x.blocks?.length || x.stills) &&
          x.open.endsWith("/" + x.id),
      ),
      `${q}: each one can be filtered, drawn and opened`,
    );
    assert(JSON.stringify(r).length < 400_000, `${q}: not too much for a phone`);
  }
  r = await me("library", "POST", { do: "kit", s: "strength", kit: "band" });
  assert(
    r.sport === "strength" &&
      r.kit.options
        .filter((x) => x.on)
        .map((x) => x.id)
        .join() === "band",
    "your equipment is kept, and the list follows",
  );
  assert((await me("library", "POST", { do: "dance" })).status === 400, "a tap it doesn't know is refused");

  const free = addDays(today, 3),
    put = (d) => allSessions(plan()).find((x) => x.date === d);
  r = await me("workout/tempo-2x15");
  assert(
    r.state === "plan" &&
      r.head.title &&
      r.workout.graph.blocks.length &&
      r.workout.steps.length &&
      r.use.rows.map((x) => x.do).join() === "put,send" &&
      clean(r),
    "a workout, and how to use it",
  );
  r = await me("workout/tempo-2x15", "POST", { do: "put", date: free });
  assert(
    r.to === free && r.message && !/\d{4}-\d\d-\d\d/.test(r.message) && put(free)?.workoutId === "tempo-2x15",
    "put on a day of the plan",
  );
  const before = JSON.stringify(plan());
  r = await me("workout/tempo-2x15", "POST", { do: "send", date: addDays(today, 4) });
  assert(
    r.message.startsWith("Added to your Intervals.icu calendar") && !r.to && JSON.stringify(plan()) === before,
    "only on the calendar: the plan stays as it is",
  );
  events = 500;
  r = await me("workout/tempo-2x15", "POST", { do: "send", date: addDays(today, 4) });
  assert(r.status === 502 && r.error, "Intervals.icu down: it says so");
  events = 200;
  assert(
    (await me("workout/tempo-2x15", "POST", { do: "put", date: "soon" })).status === 409 &&
      (await me("workout/tempo-2x15", "POST", { do: "put", date: addDays(today, 4000) })).status === 409 &&
      (await me("workout/tempo-2x15", "POST", { do: "dance" })).status === 400,
    "no such day, or no such tap",
  );
  assert(
    (await me("workout/nothing")).status === 404 && (await me("session/nothing")).status === 404,
    "nor what isn't in the library",
  );

  r = await me("session/s-heavy-30");
  assert(
    r.state === "plan" &&
      r.items.length &&
      r.show.length &&
      r.follow.x.length === r.items.length &&
      r.start &&
      clean(r),
    "a strength session, with all it takes to follow it",
  );
  r = await me("session/s-heavy-30", "POST", { do: "kit", kit: "dumbbells,bench" });
  assert(r.kit.options.filter((x) => x.on).length === 2 && r.items.length, "other equipment: the session follows");
  r = await me("session/s-heavy-30", "POST", { do: "put", date: today });
  assert(
    r.to === today && r.days.some((x) => x.date === today) && plan().gym[today].some((x) => x.id === "s-heavy-30"),
    "put on today",
  );
  assert(
    (await me("session/s-heavy-30", "POST", { do: "put", date: addDays(today, -30) })).status === 409,
    "not on a day long gone",
  );
  const at = Date.now(),
    x0 = r.follow.x.findIndex((x) => x.load),
    done = {
      do: "done",
      date: today,
      min: 28,
      sets: 2,
      of: 9,
      rpe: 7,
      log: JSON.stringify([
        [
          x0,
          [
            [5, 20],
            [5, 22.5],
          ],
        ],
      ]),
      from: at - 28 * 60000,
      at,
    };
  r = await me("session/s-heavy-30", "POST", done);
  const entry = () => plan().gym[today].find((x) => x.id === "s-heavy-30");
  assert(
    r.to === today && entry().done && JSON.stringify(entry().done).includes("22.5"),
    "followed to the end: done today, with the weights",
  );
  await settle();
  assert(
    JSON.parse(s.get("watts:weights"))[r.follow.x[x0].id]?.[0].s.some((x) => x[1] === 22.5) &&
      r.follow.last[x0].text.includes("22.5"),
    "which are there next time",
  );
  const once = plan().gym[today].length;
  await me("session/s-heavy-30", "POST", done);
  assert(plan().gym[today].length === once, "saved twice is there once");
  assert(
    (await me("session/s-heavy-30", "POST", { ...done, date: addDays(today, -60) })).status === 409,
    "too long ago to save",
  );
  await settle();
}

// ---- sharing, the years, sessions of their own ----
{
  assert(
    (await import("../app/tools/drawn.mjs")).upToDate(),
    "the app draws the share card and the year with the website's code: npx tsx app/tools/drawn.mjs",
  );
  r = await me("today", "POST", { do: "rpe", date: today, rpe: 5 });
  const days = [0, 1, 2, 3].map((i) => addDays(today, -i)),
    cards = await Promise.all(days.map((d) => me("share/" + d)));
  assert(
    cards.every((x) =>
      x.state === "plan"
        ? x.title.startsWith("Share your ") && x.card.stats.length && x.card.stats.length >= 1 && x.most >= 4
        : x.status === 404 && x.error,
    ),
    "what's done can be shared, an empty day can't",
  );
  assert(
    (await me("years")).state === "plan" && (await me(`year/${Number(today.slice(0, 4)) + 1}`)).status === 404,
    "no story of a year to come",
  );
  r = await me("build?s=strength");
  assert(
    r.state === "plan" && !r.def.own.length && r.kinds.length === 3 && r.library.flatMap((g) => g.list).length > 50,
    "an empty builder, with the library",
  );
  const moves = r.library.flatMap((g) => g.list),
    hold = moves.find((x) => x.hold),
    rep = moves.find((x) => !x.hold);
  assert(
    (await me("build", "POST", { def: { id: "", kind: "strength", n: "", about: "", own: [] } })).status === 409,
    "it needs a name and an exercise",
  );
  const own = [
    { id: rep.id, sets: 3, reps: 8, rest: 60 },
    { id: hold.id, sets: 2, secs: 30, rest: 30 },
  ];
  r = await me("build", "POST", { def: { id: "", kind: "strength", n: "Mine", about: "", own } });
  assert(r.state === "sent" && r.to.startsWith("my-"), "saved: " + JSON.stringify(r));
  const id = r.to;
  r = await me("session/" + id);
  assert(
    r.head.title === "Mine" && r.items.length === 2 && r.remove && r.actions.some((x) => x.open.includes(id)),
    "their own page, to change or to throw away",
  );
  r = await me("build/" + id);
  assert(r.def.id === id && r.def.own.length === 2 && !r.kinds, "changing it starts from what it is");
  assert(
    !(await me("session/s-heavy-30")).remove && (await me("build/s-heavy-30")).def.id === "",
    "the library's own can only be copied",
  );
  r = await me("session/" + id, "POST", { do: "delete" });
  assert(r.state === "gone" && (await me("session/" + id)).status === 404, "gone");
}

// ---- the setup guide, the lessons and what Today asks ----
{
  const { LESSONS, LessonCard } = await import("../src/watts/learn/learn.js"),
    { cardOf } = await import("../src/watts/phone/appjsx.js");
  const clean = (x) => !/undefined|NaN|\[object/.test(JSON.stringify(x));
  r = await me("setup");
  console.log("DBG", JSON.stringify(r).slice(0, 3000));
  assert(
    r.state === "plan" &&
      r.steps.length >= 4 &&
      r.progress.of === r.steps.length &&
      r.steps.filter((x) => x.open).length <= 1 &&
      clean(r),
    "the setup guide",
  );
  const guide = r.steps.find((x) => x.at === "connect").inside.find((x) => x.kind === "guide");
  assert(
    guide.of.length >= 10 && guide.of.every((x) => x.id.startsWith("dev-") && x.name && x.text && x.inside.length),
    "each brand, and how to connect it",
  );
  assert(
    r.steps.every((x) => x.done || x.inside.length),
    "something to do in each step",
  );
  assert((await me("setup", "POST", { do: "page", path: "/session" })).status === 400, "only the guide's own forms");
  s.delete("watts:learn");
  for (const sport of ["ride", "run"]) {
    r = await me("learn?s=" + sport);
    const all = r.groups.flatMap((g) => g.lessons);
    assert(
      r.sport === sport &&
        all.length === LESSONS.length &&
        all.every(
          (x) =>
            !x.done &&
            x.title &&
            x.parts.some((p) => p.kind === "quiz") &&
            x.parts.some((p) => !["text", "quiz"].includes(p.kind)),
        ) &&
        r.practice.of.length === 4 &&
        clean(r),
      sport + ": each lesson with something to try and questions",
    );
    const chart = (id) => all.find((x) => x.id === id).parts.find((p) => p.kind === "wellness");
    for (const id of ["beats", "hrv", "rhr", "sleep", "debt", "stress", "recovery", "form", "readiness", "score"]) {
      const c = chart(id);
      assert(
        c.scenes.every((s) => s.points[c.at] && s.layers.length && s.points.every((p) => p.note && p.value)),
        id + " has selectable readings",
      );
    }
    const sunday = chart("hrv").scenes.map((s) => s.points[6]);
    assert(
      sunday.every((p) => p.value === "50 ms") && sunday[0].detail !== sunday[1].detail,
      "same reading, different personal ranges",
    );
    assert(
      chart("debt")
        .scenes.map((s) => s.points[6].detail)
        .join() === "Debt 5 h 45 min,Debt 1 h 4 min",
      "sleep debt adds up, and longer nights pay some back",
    );
    assert(
      chart("recovery").scenes.every((s) => s.points.every((p, i) => !i || p.y >= s.points[i - 1].y)),
      "recovery hours only run down",
    );
    for (const s of chart("score").scenes) {
      const sum = s.points.reduce((n, p) => n + +p.value.split(" ")[0], 0);
      assert(
        s.points.reduce((n, p) => n + +p.value.split(" ").at(-1), 0) === 100 &&
          Math.abs(sum - +/\d+/.exec(s.legend)[0]) <= 3,
        "the parts add up to the score: " + sum + ", " + s.legend,
      );
    }
    assert(
      all.find((x) => x.id === "debt").parts.some((p) => p.links?.[0].open === "/readiness#sleep-debt"),
      "a way to the rider's own numbers",
    );
    assert(
      chart("sleep").scenes.every((s) => s.points.length === 8),
      "one column per hour",
    );
    assert(
      chart("readiness")
        .scenes.map((s) => s.points[0].value.split(" ")[0])
        .join() === "70,58,55,43,62,50,47,35",
      "check-in factors combine independently",
    );
    for (const q of [...all, ...r.practice.of]
      .flatMap((x) => x.parts)
      .filter((p) => p.kind === "quiz")
      .flatMap((p) => p.of))
      assert(q.a.filter((a) => a.right).length >= 1 && q.a.every((a) => a.text && a.say), "a right answer, and why");
  }
  r = await me("learn", "POST", { do: "read", ids: "easy,zones", s: "run" });
  assert(
    r.sport === "run" &&
      r.groups
        .flatMap((g) => g.lessons)
        .filter((x) => x.done)
        .map((x) => x.id)
        .join() === "easy,zones",
    "two done",
  );
  assert(
    (await me("learn", "POST", { do: "off" })).today.send.do === "on" &&
      (await me("learn", "POST", { do: "on" })).today.send.do === "off" &&
      (await me("learn", "POST", { do: "dance" })).status === 400,
    "Today's lessons off and on",
  );
  r = (await me("settings")).groups.flatMap((g) => g.rows).find((x) => x.name === "Lessons on Today");
  assert(
    (await me("settings", "POST", r.send)).groups.flatMap((g) => g.rows).find((x) => x.name === "Lessons on Today").send
      .on === 1,
    "from Settings too",
  );
  await me("learn", "POST", { do: "on" });
  const { AvailabilityPrompt } = await import("../src/watts/plan/planpages.js");
  const planForSunday = { weeks: [{ start: "2027-01-04" }, { start: "2027-01-11" }] };
  const ask = (today) => cardOf(AvailabilityPrompt({ base: "/watts-next", plan: planForSunday, today }), "/watts-next");
  assert(!ask("2027-01-01") && !ask("2027-01-02") && !ask("2027-01-04"), "availability stays hidden outside Sunday");
  const sunday = ask("2027-01-03");
  assert(
    sunday.actions[0].open === "/plan/nextweek" &&
      sunday.actions[1].send.keep === "1" &&
      sunday.actions[1].send.start === "2027-01-04",
    "one Sunday card with update and keep actions",
  );
  planForSunday.availabilityChecked = "2027-01-04";
  assert(
    !ask("2027-01-03") && ask("2027-01-10") && !ask("2027-01-17"),
    "returns the next Sunday only if another week exists",
  );
  const card = cardOf(LessonCard({ base: "", lesson: LESSONS[1], run: false }), "");
  assert(
    card.plain && card.link.open === "/learn#zones" && card.actions.map((x) => x.send.act).join() === "off,read",
    "a lesson on Today, with the website's buttons",
  );
  r = await me("today");
  assert(
    r.asks && Object.keys(r.asks).join() === "top,test,lesson,question",
    "what Today asks: " + Object.keys(r.asks || {}),
  );
  r = await me("today", "POST", { do: "page", path: "/learn", act: "off", back: "today" });
  assert(
    r.state === "plan" && JSON.parse(s.get("watts:learn")).off && !r.asks.lesson && !r.asks.question,
    "a card's button is the website's own form",
  );
  assert((await me("today", "POST", { do: "page", path: "/plan/end" })).status === 400, "and only the cards' forms");
}

// ---- Calendar: every workout ahead ----
{
  const was = globalThis.fetch,
    day = addDays(today, 2),
    to = addDays(today, 40),
    sent = [];
  let evs = [
    {
      id: 20,
      category: "WORKOUT",
      type: "Ride",
      name: "Easy <spin>",
      description: "Hi\n\n- 30m 50%",
      start_date_local: day + "T00:00:00",
      moving_time: 1800,
      external_id: `watts-${day}-rec-30`,
    },
    {
      id: 21,
      category: "WORKOUT",
      type: "Run",
      name: "Theirs",
      start_date_local: day + "T09:00:00",
      oauth_client_id: 173,
      athlete_cannot_edit: true,
    },
  ];
  globalThis.fetch = async (url, init = {}) => {
    if (String(url).includes("/activities")) return Response.json([]);
    if (!String(url).includes("/events")) return was(url, init);
    if (!evs) return new Response("x", { status: 503 });
    const id = String(url).match(/events\/(\d+)$/)?.[1],
      e = evs.find((x) => String(x.id) === id);
    if (!id) return Response.json(init.method === "POST" ? [] : evs);
    if (!e) return new Response("no", { status: 404 });
    if (init.method) sent.push([init.method, id]);
    if (init.method === "PUT") Object.assign(e, JSON.parse(init.body));
    if (init.method === "DELETE") evs = evs.filter((x) => x !== e);
    return Response.json(e);
  };
  r = await me("calendar");
  const page = await (await ask("/calendar", { headers: { cookie } })).text(),
    own = (x) => x.items.filter((i) => i.own);
  assert(
    r.state === "plan" &&
      r.today === today &&
      own(r)
        .map((i) => i.id)
        .join() === "20,21" &&
      r.items.some((i) => !i.own && !i.id && i.open === "/day/" + i.date) &&
      r.items.every((i) => !i.workout || r.workouts[i.workout].graph.blocks.length) &&
      r.items.some((i) => i.workout) &&
      page.includes(r.hint) &&
      r.list[0].text === "Hi\n\n- 30m 50%" &&
      !r.list[0].locked &&
      r.list[1].locked,
    "the plan's workouts and the others, with what can be changed",
  );
  assert(
    [
      ...r.views.map((v) => v.name),
      r.legend.plan,
      r.legend.own,
      r.steps,
      r.add.title,
      r.add.text,
      r.list[0].sub,
      r.list[1].sub,
      r.list[1].locked,
    ].every((x) => page.includes(x)),
    "the calendar in the website's words",
  );
  r = await me("calendar", "POST", { do: "save", id: "20", date: to, name: "Spin", text: "- 20m 50%" });
  assert(
    r.message.startsWith("Saved.") &&
      own(r).some((i) => i.id === "20" && i.date === to && i.name === "Spin") &&
      r.list[1].text === "- 20m 50%" &&
      sent.pop().join() === "PUT,20",
    "one is moved, renamed and changed",
  );
  assert(
    (await me("calendar", "POST", { do: "save", id: "20", date: addDays(today, -1), name: "x", text: "" })).error ===
      "Pick a day from today on." &&
      (await me("calendar", "POST", { do: "delete", id: "99" })).status === 409 &&
      (await me("calendar", "POST", { do: "dance" })).status === 400 &&
      !sent.length,
    "nothing else goes through",
  );
  r = await me("calendar", "POST", { do: "delete", id: "20" });
  assert(
    r.message === "Deleted from your calendar." && own(r).length === 1 && sent.pop().join() === "DELETE,20",
    "and deleted",
  );
  const ride = (await me("calendar")).items.find((i) => i.move && !i.own && i.date > today),
    free = addDays(ride.date, 1);
  r = await me("calendar", "POST", { ...ride.move, date: free, m: "2020-01" });
  assert(
    /^Moved\./.test(r.message) && r.items.some((i) => !i.own && i.name === ride.name && i.date === free),
    "a ride of the plan on another day",
  );
  r = await me("calendar", "POST", {
    ...r.items.find((i) => i.name === ride.name && i.date === free).move,
    date: ride.date,
  });
  assert(
    r.items.some((i) => i.name === ride.name && i.date === ride.date),
    "and back",
  );
  evs = null;
  r = await me("calendar");
  assert(
    r.trouble && !r.heading && !r.list.length && r.items.length,
    "Intervals.icu doesn't answer: the plan still shows",
  );
  globalThis.fetch = was;
  r = await me("workout/rec-30", "POST", { do: "send", date: to });
  assert(r.see.open === "/calendar?m=" + to.slice(0, 7), "after sending one: where to see it");
}

// ---- About you ----
{
  const { kgMap } = await import("../app/lib/drawn.js"),
    was = s.get("watts:brain");
  s.set(
    "watts:brain",
    JSON.stringify({
      facts: [
        { id: "a1", branch: "health", text: "Left knee", by: "coach", at: "x" },
        { id: "a2", branch: "gear", text: "Smart trainer", by: "you", at: "x" },
      ],
    }),
  );
  r = await me("about");
  const of = (x, id) => x.branches.find((b) => b.id === id);
  assert(
    r.branches.length === 6 &&
      of(r, "health").facts[0].tag === "coach" &&
      of(r, "health").facts[0].remove.id === "a1" &&
      !of(r, "gear").facts[0].tag,
    "what the coach knows, by branch, and who said it",
  );
  assert(
    of(r, "goals").facts[0].tag === "plan" &&
      !of(r, "goals").facts[0].remove &&
      r.count === r.branches.reduce((n, b) => n + b.facts.length, 0),
    "what the plan says is there too, and can't be removed",
  );
  const page = await (await ask("/about-you", { headers: { cookie } })).text();
  assert(
    [r.title, r.text, r.tip, r.heading, r.ask, r.hint, r.pick].every((x) => page.includes(x)),
    "the website's words",
  );
  r = await me("about", "POST", { do: "add", fact: "Works nights in January", branch: "" });
  assert(
    of(r, "life").facts.some((f) => f.text === "Works nights in January"),
    "a new fact finds its branch",
  );
  r = await me("about", "POST", { do: "add", fact: "Loves hills", branch: "likes" });
  assert(
    of(r, "likes").facts[0].by === "you" && JSON.parse(s.get("watts:brain")).facts.length === 4,
    "or goes where the rider says",
  );
  assert(
    (await me("about", "POST", { do: "add", fact: "  " })).error === "Write something to remember." &&
      (await me("about", "POST", { do: "dance" })).status === 400,
    "nothing written, nothing kept",
  );
  r = await me("about", "POST", { do: "remove", id: "a1" });
  assert(
    !of(r, "health").facts.length &&
      of(r, "health").hint &&
      !(await me("about", "POST", { do: "remove" })).error &&
      JSON.parse(s.get("watts:brain")).facts.length === 3,
    "a fact is removed, and only that one",
  );

  // The map draws, and a tap finds what was drawn there.
  const words = [],
    c = new Proxy(
      {},
      {
        get: (_, k) =>
          k === "fillText"
            ? (t, x, y) => words.push([t, x, y])
            : k === "createRadialGradient"
              ? () => ({ addColorStop() {} })
              : () => {},
        set: () => true,
      },
    );
  const map = kgMap({ count: r.count, branches: r.branches }, () => "#888888");
  map.draw(c, 360, 440, 0.6, -0.25, null);
  const [, x, y] = words.find((w) => w[0] === "You"),
    hit = map.at(x, y - 5);
  assert(
    words.length === 7 &&
      hit.kind === "you" &&
      map.say(hit)[1] === r.count + " things your coach knows about you" &&
      map.at(2, 2) === null,
    "the map: you, six branches, and what a tap says",
  );
  was ? s.set("watts:brain", was) : s.delete("watts:brain");
}

// ---- Apple Health ----
{
  const { nightsOf } = await import("../app/lib/nights.ts"),
    { fillApple } = await import("../src/watts/readiness/apple.js");
  // Nights out of what the phone has. Times are the phone's own, so they're made that way here.
  const at = (day, h, m = 0) => {
    const [y, mo, d] = day.split("-").map(Number);
    return new Date(y, mo - 1, d, h, m).getTime();
  };
  const day = "2026-12-16",
    eve = "2026-12-15",
    W = "com.apple.health.AAAA",
    O = "com.ouraring.oura";
  const raw = {
    sleep: [
      [W, at(eve, 23), at(day, 7), 0], // in bed doesn't count
      [W, at(eve, 23), at(day, 3), 3],
      [W, at(day, 3), at(day, 3, 30), 2],
      [W, at(day, 3, 30), at(day, 6, 30), 5],
      [W, at(day, 6), at(day, 7), 3],
      [W, at(day, 14), at(day, 16, 10), 1], // a nap
      [O, at(eve, 23), at(day, 7), 1], // the same night from another app
      ...[1, 2].map((i) => [W, at(addDays(eve, -i), 23), at(addDays(day, -i), 6), 1]),
    ],
    hrv: [
      [W, at(day, 2), at(day, 2), 40],
      [W, at(day, 5), at(day, 5), 50.4],
      [W, at(day, 12), at(day, 12), 120],
    ],
    resting: [
      [W, at(day, 0), at(day, 10), 52],
      [W, at(day, 0), at(day, 18), 50],
    ],
  };
  const nights = nightsOf(raw, at(day, 20));
  assert(
    nights[day].s === 7.5 * 3600 && nights[day].h === 45.2 && nights[day].r === 50,
    "asleep once, without the nap, being awake or the other app; HRV only from the night: " +
      JSON.stringify(nights[day]),
  );
  assert(
    Object.keys(nights).join() === "2026-12-14,2026-12-15,2026-12-16" &&
      !nightsOf({ sleep: [], hrv: raw.hrv, resting: [] }, at(day, 20))[day],
    "each night by the day it ended on; no HRV without a night",
  );
  assert(
    nightsOf({ ...raw, sleep: [[W, at(eve, 18, 30), at(eve, 23, 30), 1]] }, at(day, 20))[day].s === 5 * 3600,
    "asleep before midnight only: still the next day's",
  );

  // One source for each number.
  const apple = { nights: { [day]: { s: 27000, h: 45, r: 50 }, [eve]: { s: 25000, h: 40 } } };
  const days = [
    { id: "2026-12-01", hrv: 90, restingHR: 44 },
    { id: eve, restingHR: 48, ctl: 40 },
    { id: day, ctl: 41 },
  ];
  assert(
    fillApple(days, apple, day).join() === "s,h" &&
      days[2].hrv === 45 &&
      days[2].restingHR === undefined &&
      days[0].hrv === undefined &&
      days[1].sleepSecs === 25000 &&
      days[2].ctl === 41,
    "used where nobody else had anything this week, and then alone",
  );
  assert(
    !fillApple([{ id: day, hrv: 60, restingHR: 50, sleepSecs: 1 }], apple, day).length &&
      !fillApple([{ id: day }], null, day).length,
    "a watch that sends to Intervals.icu goes first",
  );

  const ios = (path, method = "GET", data) =>
    ask("/api/v1/" + path, {
      method,
      headers: { authorization: "Bearer " + token, "content-type": "application/json", "x-app": "ios" },
      ...(data ? { body: JSON.stringify(data) } : {}),
    }).then((x) => x.json());
  const row = async () => (await ios("settings")).groups.flatMap((g) => g.rows).find((x) => x.name === "Apple Health");
  assert(
    (await row()).value === "Not connected" &&
      !(await me("settings")).groups.flatMap((g) => g.rows).some((x) => x.name === "Apple Health"),
    "a row in Settings, on iPhones only",
  );
  r = await me("health");
  assert(
    !r.on &&
      r.rows.length === 3 &&
      r.agree.includes("AI") &&
      r.agree.includes("Cloudflare") &&
      r.agree.includes("Anthropic"),
    "what is read, and who gets it, before it's connected",
  );
  assert(
    (await me("health", "POST", { do: "nights", nights: {}, quiet: 1 })).state === "off" && !s.get("watts:apple"),
    "nothing is kept before the rider connects it",
  );
  assert(
    (await me("health", "POST", { do: "nights", nights: [1] })).status === 400 &&
      (await me("health", "POST", { do: "dance" })).status === 400,
    "nonsense is refused",
  );
  const mine = Object.fromEntries(
    Array.from({ length: 10 }, (_, i) => [addDays(today, -i), { s: 27000 + i, h: 50 + (i % 3), r: 50 }]),
  );
  r = await me("health", "POST", {
    do: "nights",
    nights: { ...mine, "2020-01-01": { s: 27000 }, soon: { s: 1 }, [addDays(today, -11)]: { s: 5, h: -1, r: "x" } },
  });
  await settle();
  assert(
    r.on &&
      r.rows.every((x) => x.value && x.text === "Counts in your readiness.") &&
      Object.keys(JSON.parse(s.get("watts:apple")).nights).length === 10,
    "connected: three numbers, and only real nights kept",
  );
  assert(
    plan().readiness.slept && !plan().readiness.noBody && (await row()).value === "Connected",
    "readiness goes by them",
  );
  const icu = JSON.parse(s.get("watts:icu:" + today));
  assert(
    icu.apple.join() === "s,h,r" &&
      icu.hrv.last === 50 &&
      JSON.stringify(await me("readiness")).includes("come from Apple Health"),
    "the Readiness page shows them, and where they're from",
  );
  const kept = s.get("watts:apple");
  assert(
    (await me("health", "POST", { do: "nights", nights: mine, quiet: 1 })).state === "on" &&
      s.get("watts:apple") === kept,
    "the same again isn't written again",
  );
  assert(
    (await me("health", "POST", { do: "nights", nights: {}, quiet: 1 })).state === "on" &&
      (await me("health")).empty.includes("Health app"),
    "nothing came in: where to allow it",
  );
  await me("health", "POST", { do: "nights", nights: mine });
  r = await me("health", "POST", { do: "off" });
  assert(
    !r.on &&
      r.message &&
      !s.get("watts:apple") &&
      !JSON.stringify(JSON.parse(s.get("watts:icu:" + today) || "{}")).includes('"s"'),
    "off: all of it is deleted",
  );
  await settle();
}

// ---- notifications on the phone ----
const phone = "ab".repeat(32),
  subs = () => JSON.parse(s.get("watts:push") || "{}").subs || [];
{
  assert(
    (await me("push")).ready === false &&
      (await me("push", "POST", { do: "on", platform: "ios", token: phone })).status === 409 &&
      !subs().length,
    "without Apple's key nothing can be turned on",
  );
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  Object.assign(env, {
    APNS_KEY: privateKey.export({ type: "pkcs8", format: "pem" }).replace(/\n/g, " "),
    APNS_KEY_ID: "KEY1234567",
    APNS_TEAM_ID: "TEAM123456",
  });
  r = await me("push");
  assert(
    r.ready &&
      !r.on &&
      r.groups.flatMap((g) => g.rows).length === 13 &&
      r.groups[0].rows
        .filter((x) => x.on)
        .map((x) => x.id)
        .join() === "change",
    "off, with the website's kinds",
  );
  for (const bad of [{ token: "../x" }, { token: phone, platform: "android" }, { token: 5 }])
    assert(
      (await me("push", "POST", { do: "on", platform: "ios", ...bad })).status === 409,
      "only an iPhone's address",
    );
  r = await me("push", "POST", { do: "on", platform: "ios", token: phone });
  await me("push", "POST", { do: "on", platform: "ios", token: phone });
  assert(
    r.on &&
      subs().length === 1 &&
      subs()[0].endpoint === "apns:" + phone &&
      (await me("settings")).groups[1].rows.find((x) => x.name === "Notifications").value === "3 of 13 on",
    "on, once",
  );
  const sent = [];
  apple = (url, init) => (
    sent.push({ url, ...init }),
    url.includes("sandbox")
      ? new Response(null, { status: 200 })
      : Response.json({ reason: "BadDeviceToken" }, { status: 400 })
  );
  r = await me("push", "POST", { do: "test" });
  const [head, claims, sig] = sent[1].headers.authorization.replace("bearer ", "").split("."),
    said = JSON.parse(sent[1].body);
  assert(
    r.message && sent.length === 2 && sent[1].url === "https://api.sandbox.push.apple.com/3/device/" + phone,
    "an app put there by Xcode has its address at Apple's other server",
  );
  assert(
    verify(
      "sha256",
      Buffer.from(head + "." + claims),
      { key: publicKey, dsaEncoding: "ieee-p1363" },
      Buffer.from(sig, "base64url"),
    ) &&
      JSON.parse(Buffer.from(head, "base64url")).kid === "KEY1234567" &&
      JSON.parse(Buffer.from(claims, "base64url")).iss === "TEAM123456",
    "signed with the key, also when it lost its line breaks",
  );
  assert(
    said.aps.alert.title === "It works" &&
      said.body.path === "/" &&
      sent[1].headers["apns-topic"] === "cc.wattsnext.app",
    "with its page to open",
  );
  r = await me("push", "POST", { do: "kinds", on: "best,done,nothing", hour: 19 });
  assert(
    r.groups
      .flatMap((g) => g.rows)
      .filter((x) => x.on)
      .map((x) => x.id)
      .join() === "done,best" &&
      r.hour === 19 &&
      (await me("push", "POST", { do: "kinds" })).status === 400,
    "which kinds, and the hour",
  );
  sent.length = 0;
  assert(
    (await deliver(env, "done", "k1", { title: "Done", body: "Score: 9", path: "/", tag: "done" })) &&
      !(await deliver(env, "week", "k2", { title: "Week", body: "x", path: "/", tag: "week" })) &&
      sent.length === 2,
    "the coach's messages reach the phone, the kinds it wants",
  );
  apple = () => Response.json({ reason: "InvalidProviderToken" }, { status: 403 });
  assert(
    (await me("push", "POST", { do: "test" })).status === 409 && subs().length === 1,
    "our key turned down: the phone stays on the list",
  );
  apple = () => Response.json({ reason: "Unregistered" }, { status: 410 });
  assert(
    (await me("push", "POST", { do: "test" })).status === 409 && !subs().length && !(await me("push")).on,
    "the app gone from the phone: off the list",
  );
  await me("push", "POST", { do: "on", platform: "ios", token: phone });
  await me("push", "POST", { do: "on", platform: "ios", token: "cd".repeat(32) });
  assert(subs().length === 1 && subs()[0].endpoint.endsWith("cd"), "a new address takes the old one's place");
  assert(
    !(await (await ask("/settings", { headers: { cookie } })).text()).includes("apns:"),
    "the website's card is about browsers",
  );
  assert(!(await me("push", "POST", { do: "off" })).on && !subs().length, "and off");
  await me("push", "POST", { do: "on", platform: "ios", token: phone });
}

// ---- and on Android ----
{
  const had = s.get("watts:push"),
    t = "fT0:" + "Ab_9-".repeat(28);
  const droid = async (method, data) => {
    const x = await ask("/api/v1/push", {
      method,
      headers: { authorization: "Bearer " + token, "content-type": "application/json", "x-app": "android" },
      ...(data ? { body: JSON.stringify(data) } : {}),
    });
    return { status: x.status, ...(await x.json()) };
  };
  s.delete("watts:push");
  assert(
    !(await droid("GET")).ready &&
      (await me("push")).ready &&
      (await droid("POST", { do: "on", platform: "android", token: t })).status === 409 &&
      !subs().length,
    "Apple's key says nothing about Android",
  );
  env.FCM_KEY = "not a key file";
  assert(!(await droid("GET")).ready, "nor does nonsense in Google's");
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  env.FCM_KEY = JSON.stringify({
    project_id: "watts-1",
    client_email: "a@b.c",
    private_key: privateKey.export({ type: "pkcs8", format: "pem" }),
  });
  assert(
    (await droid("GET")).ready &&
      (await droid("POST", { do: "on", platform: "ios", token: phone })).status === 409 &&
      (await droid("POST", { do: "on", platform: "android", token: "a b" })).status === 409,
    "only an Android address from an Android phone",
  );
  assert(
    (await droid("POST", { do: "on", platform: "android", token: t })).on &&
      subs()[0].endpoint === "fcm:" + t &&
      subs()[0].app === "android",
    "on, its capitals kept",
  );
  const sent = [];
  let answer = () => Response.json({ name: "x" });
  google = (url, init) => (
    sent.push({ url, ...init }),
    url.includes("oauth2") ? Response.json({ access_token: "pass", expires_in: 3599 }) : answer()
  );
  assert(
    (await droid("POST", { do: "test" })).message && (await droid("POST", { do: "test" })).message && sent.length === 3,
    "sent twice with one pass",
  );
  const [head, claims, sig] = sent[0].body.get("assertion").split("."),
    said = JSON.parse(sent[1].body).message;
  assert(
    verify("sha256", Buffer.from(head + "." + claims), publicKey, Buffer.from(sig, "base64url")) &&
      JSON.parse(Buffer.from(claims, "base64url")).iss === "a@b.c",
    "signed with the key",
  );
  assert(
    sent[1].url.includes("/projects/watts-1/") &&
      sent[1].headers.authorization === "Bearer pass" &&
      said.token === t &&
      said.data.title === "It works" &&
      JSON.parse(said.data.body).path === "/" &&
      !said.notification &&
      Object.values(said.data).every((x) => typeof x === "string"),
    "shown by the app itself, with its page to open",
  );
  answer = () => Response.json({ error: { status: "PERMISSION_DENIED" } }, { status: 403 });
  assert((await droid("POST", { do: "test" })).status === 409 && subs().length === 1, "turned down: the phone stays");
  answer = () =>
    Response.json({ error: { status: "NOT_FOUND", details: [{ errorCode: "UNREGISTERED" }] } }, { status: 404 });
  assert((await droid("POST", { do: "test" })).status === 409 && !subs().length, "the app gone: off the list");
  delete env.FCM_KEY;
  s.set("watts:push", had);
}

// ---- other riders, and signing out ----
who = "i2";
const v2 = randomBytes(32).toString("hex");
const c2 = new URL((await signIn(sha(v2))).headers.get("location")).searchParams.get("code");
const other = app((await app()("session", "POST", { code: c2, verifier: v2 })).token);
r = await other("today");
assert(r.status === 403 && r.state === "consent", "a new rider agrees to the terms first");
{
  const g = r.gate;
  assert(
    g.boxes.length === 3 && g.uses.some((u) => u.text.includes("Cloudflare")) && g.links[0].open === "/terms",
    "with what it uses, what for and which AI companies get it",
  );
  r = await other("gate", "POST", { do: "agree", health: "1", terms: "1" });
  assert(
    r.status === 400 && r.error.includes("all three") && (await other("plan")).state === "consent",
    "one box missing: nothing is saved",
  );
  r = await other("gate", "POST", { do: "agree", health: "1", ai: "1", terms: "1" });
  assert(r.state === "waiting" && r.gate.remove.text.includes("your request"), "agreed: on the list");
  assert(
    (await other("today")).state === "waiting" && (await other("settings")).status === 403,
    "and nothing else opens until they're let in",
  );
  assert((await other("gate", "POST", { do: "agree" })).state === "waiting", "agreeing twice changes nothing");
  env.RESEND_API_KEY = "re_test";
  assert(
    (await other("gate", "POST", { do: "email", email: "nope" })).status === 400,
    "an address that can't be right",
  );
  r = await other("gate", "POST", { do: "email", email: "new@example.com" });
  assert(
    r.gate.mail.email === "new@example.com" && (await other("today")).gate.mail.email === "new@example.com",
    "where to tell them they're in",
  );
  assert(!(await other("gate", "POST", { do: "email", email: "" })).gate.mail.email, "and taken back");
  delete env.RESEND_API_KEY;
  assert(
    (await other("gate", "POST", { do: "delete" })).state === "left" && (await other("today")).status === 401,
    "or they leave, and everything about them goes",
  );
}
r = await me("session", "DELETE");
assert(r.ok && (await me("today")).status === 401, "signed out: the token is no good any more");
assert(!subs().length, "and the phone gets no more messages");
await settle();
// How much room each movement takes is worked out beforehand for the phones.
{
  const { bounds } = await import("../src/watts/figure/body.ts"),
    { MOVES } = await import("../src/watts/figure/poses.ts"),
    boxes = JSON.parse(readFileSync("app/figure/boxes.json", "utf8"));
  const off = Object.entries(MOVES)
    .filter(([id, m]) => {
      const b = bounds(m);
      return ![...b.at, b.w, b.h, b.d].every((v, i) => Math.abs(v - boxes[id]?.[i]) < 0.06);
    })
    .map(([id]) => id);
  assert(!off.length, `app/figure/boxes.json is old (npx tsx app/tools/boxes.mjs): ${off}`);
}
// ---- TestFlight's notes ----
{
  const { plain } = await import("../app/tools/testnotes.mjs");
  assert(
    plain("- Did (✓) and missed (✕), 🎉 3×8 – “x” ❤️.\n\n- Next") === "- Did and missed, 3×8 – “x”.\n\n- Next",
    "the notes go without the signs Apple refuses",
  );
}

console.log(`all ${n} app tests passed`);
process.exit(0);
