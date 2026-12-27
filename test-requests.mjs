// Requests to Intervals.icu and Garmin: time limits, one more try, and calendar workouts that couldn't be deleted.
import { ask } from "./src/request.ts";
import { intervals } from "./src/intervals/api.ts";
import { removeFutureEvents, syncPlan } from "./src/train/sync.ts";
import { calendarFailed } from "./src/train/alerts.ts";
import { whereOf } from "./src/util.ts";

let n = 0;
const assert = (ok, what) => {
  if (!ok) throw new Error("FAIL: " + what);
  n++;
  console.log("ok - " + what);
};
const awake = setInterval(() => {}, 1000); // Node ends while only a time limit is left
const real = globalThis.fetch;
let calls = [];
/** Answers in turn; the last one for every request after it. A number is a status, "down" a failed connection. */
const answers = (...list) => {
  calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push((init.method || "GET") + " " + url);
    const a = list[Math.min(calls.length, list.length) - 1], v = typeof a === "function" ? a(url, init) : a;
    if (v === "down") throw new TypeError("fetch failed");
    if (v === "slow") return new Promise((_, no) => init.signal.addEventListener("abort", () => no(init.signal.reason)));
    return v instanceof Response ? v : new Response(v === 200 ? '{"a":1}' : "no", { status: v });
  };
};
const fails = (p) => p.then(() => null, (e) => e);

answers(503, 200);
assert((await intervals("k", "/athlete/0")).a === 1 && calls.length === 2, "a read that fails on their side is tried once more");
answers("down", 200);
assert((await intervals("k", "/athlete/0")).a === 1 && calls.length === 2, "a lost connection too");
answers(500);
assert((await fails(intervals("k", "/athlete/0"))).status === 500 && calls.length === 2, "twice at most, and the error says which status");
answers(404);
assert((await fails(intervals("k", "/athlete/0"))).status === 404 && calls.length === 1, "a refusal isn't tried again");
answers(503);
await fails(intervals("k", "/x", { method: "POST", body: "{}" }));
assert(calls.length === 1, "something that saves isn't sent twice");
answers(() => new Response("", { status: 429, headers: { "retry-after": "60" } }));
assert((await ask("X", "https://x.test")).status === 429 && calls.length === 1, "asked to wait a minute: no second try");
answers("slow");
let t = Date.now();
assert(/^X didn't answer in time/.test((await fails(ask("X", "https://x.test", {}, { ms: 80 }))).message) && calls.length === 1 && Date.now() - t < 1000, "no answer: given up at the time limit");
answers("down");
assert(/^X didn't answer: fetch failed/.test((await fails(ask("X", "https://x.test"))).message), "can't be reached: the error says who");

const today = "2026-12-28", day = (date, eventId, more = {}) => ({ date, workoutId: "none", status: "planned", eventId, ...more });
const plan = (sessions, more = {}) => ({ id: "p", days: {}, goal: {}, weeks: [{ start: today, n: 1, sessions }], ...more });
const by = (map) => (url) => map[url.split("/").pop()] ?? 200;

let p = plan([], { pendingDeletes: [1, 2, 3, 4] });
answers(by({ 2: 503, 3: 404, 4: 422 }));
await syncPlan("k", p, today);
assert(JSON.stringify(p.pendingDeletes) === "[2]", "a calendar workout that couldn't be deleted stays on the list; one that's gone doesn't");
answers(200);
await syncPlan("k", p, today);
assert(!p.pendingDeletes.length && calls.length === 1, "the next sync deletes it");
answers(by({ 12: 500 }));
assert(JSON.stringify(await removeFutureEvents("k", plan([day(today, 11), day("2026-12-29", 12)]), today)) === "[12]", "a replaced plan says which workouts are still there");
p = plan([], { pendingDeletes: [5] });
answers("slow");
t = Date.now();
await fails(syncPlan("k", p, today, { ms: 80 }));
assert(Date.now() - t < 1000 && p.pendingDeletes[0] === 5, "a sync out of time stops, and forgets nothing");

const said = [], log = console.log;
console.log = (...a) => said.push(a.join(" "));
await calendarFailed({}, Object.assign(new Error("no longer accepts"), { status: 401 }));
await calendarFailed({}, new Error("boom"));
console.log = log;
assert(/isn't connected/.test(said[0]) && /calendar failed: boom .*test-requests/.test(said[1]), "a failed calendar update is logged with where it happened; a disconnected app isn't an alert");
assert(!whereOf("text") && !/secret/.test(whereOf(new Error("secret"))), "where it happened never repeats the message");

globalThis.fetch = real;
clearInterval(awake);
console.log(`\nall ${n} request tests passed`);
