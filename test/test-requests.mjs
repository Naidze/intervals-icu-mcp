// Requests to Intervals.icu and Garmin: time limits, one more try, and calendar workouts that couldn't be deleted. Requests
// to us: how often one address may try something, registered apps, the headers of every answer.
import { ask } from "../src/request.ts";
import { intervals } from "../src/intervals/api.ts";
import { removeFutureEvents, syncPlan } from "../src/watts/plan/sync.ts";
import { calendarFailed } from "../src/watts/messages/alerts.ts";
import { whereOf } from "../src/util.ts";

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
    const a = list[Math.min(calls.length, list.length) - 1],
      v = typeof a === "function" ? a(url, init) : a;
    if (v === "down") throw new TypeError("fetch failed");
    if (v === "slow")
      return new Promise((_, no) => init.signal.addEventListener("abort", () => no(init.signal.reason)));
    return v instanceof Response ? v : new Response(v === 200 ? '{"a":1}' : "no", { status: v });
  };
};
const fails = (p) =>
  p.then(
    () => null,
    (e) => e,
  );

answers(503, 200);
assert(
  (await intervals("k", "/athlete/0")).a === 1 && calls.length === 2,
  "a read that fails on their side is tried once more",
);
answers("down", 200);
assert((await intervals("k", "/athlete/0")).a === 1 && calls.length === 2, "a lost connection too");
answers(500);
assert(
  (await fails(intervals("k", "/athlete/0"))).status === 500 && calls.length === 2,
  "twice at most, and the error says which status",
);
answers(404);
assert((await fails(intervals("k", "/athlete/0"))).status === 404 && calls.length === 1, "a refusal isn't tried again");
answers(503);
await fails(intervals("k", "/x", { method: "POST", body: "{}" }));
assert(calls.length === 1, "something that saves isn't sent twice");
answers(() => new Response("", { status: 429, headers: { "retry-after": "60" } }));
assert(
  (await ask("X", "https://x.test")).status === 429 && calls.length === 1,
  "asked to wait a minute: no second try",
);
answers("slow");
let t = Date.now();
assert(
  /^X didn't answer in time/.test((await fails(ask("X", "https://x.test", {}, { ms: 80 }))).message) &&
    calls.length === 1 &&
    Date.now() - t < 1000,
  "no answer: given up at the time limit",
);
answers("down");
assert(
  /^X didn't answer: fetch failed/.test((await fails(ask("X", "https://x.test"))).message),
  "can't be reached: the error says who",
);

const today = "2026-12-28",
  day = (date, eventId, more = {}) => ({ date, workoutId: "none", status: "planned", eventId, ...more });
const plan = (sessions, more = {}) => ({
  id: "p",
  days: {},
  goal: {},
  weeks: [{ start: today, n: 1, sessions }],
  ...more,
});
const by = (map) => (url) => map[url.split("/").pop()] ?? 200;

let p = plan([], { pendingDeletes: [1, 2, 3, 4] });
answers(by({ 2: 503, 3: 404, 4: 422 }));
await syncPlan("k", p, today);
assert(
  JSON.stringify(p.pendingDeletes) === "[2]",
  "a calendar workout that couldn't be deleted stays on the list; one that's gone doesn't",
);
answers(200);
await syncPlan("k", p, today);
assert(!p.pendingDeletes.length && calls.length === 1, "the next sync deletes it");
answers(by({ 12: 500 }));
assert(
  JSON.stringify(await removeFutureEvents("k", plan([day(today, 11), day("2026-12-29", 12)]), today)) === "[12]",
  "a replaced plan says which workouts are still there",
);
p = plan([], { pendingDeletes: [5] });
answers("slow");
t = Date.now();
await fails(syncPlan("k", p, today, { ms: 80 }));
assert(Date.now() - t < 1000 && p.pendingDeletes[0] === 5, "a sync out of time stops, and forgets nothing");

const said = [],
  log = console.log;
console.log = (...a) => said.push(a.join(" "));
await calendarFailed({}, Object.assign(new Error("no longer accepts"), { status: 401 }));
await calendarFailed({}, new Error("boom"));
console.log = log;
assert(
  /isn't connected/.test(said[0]) && /calendar failed: boom .*test-requests/.test(said[1]),
  "a failed calendar update is logged with where it happened; a disconnected app isn't an alert",
);
assert(!whereOf("text") && !/secret/.test(whereOf(new Error("secret"))), "where it happened never repeats the message");

// ---- how often one address may try something, registered apps, and what every answer carries ----
const store = new Map(),
  ttl = new Map(),
  counts = new Map();
let puts = 0;
const USERS = {
  get: async (k, t) => (store.has(k) ? (t === "json" ? JSON.parse(store.get(k)) : store.get(k)) : null),
  put: async (k, v, o) => void (puts++, store.set(k, v), ttl.set(k, o?.expirationTtl)),
  delete: async (k) => void store.delete(k),
  list: async () => ({ keys: [], list_complete: true }),
};
const RATE = { limit: async ({ key }) => ({ success: counts.set(key, (counts.get(key) || 0) + 1).get(key) <= 20 }) };
const env = {
  USERS,
  RATE,
  ADMIN_TOKEN: "right",
  INVITE_CODE: "x",
  INTERVALS_CLIENT_ID: "1",
  INTERVALS_CLIENT_SECRET: "s",
  CREDENTIALS_KEY: "k",
  MCP_LIVE: "1",
};
const { answerMcp } = await import("../src/workers/mcpfetch.ts");
const worker = (await import("../src/index.ts")).default;
const H = "https://watts-next.cc";
const go = (path, init = {}, ip = "203.0.113.5") => {
  const r = new Request(H + path, {
    redirect: "manual",
    ...init,
    headers: { "cf-connecting-ip": ip, ...init.headers },
  });
  return path.startsWith("/mcp") ? answerMcp(r, env) : worker.fetch(r, env, {});
};
const many = async (k, path, init, ip) => {
  let res;
  for (let i = 0; i < k; i++) res = await go(path, init, ip);
  return res.status;
};
const guess = { headers: { authorization: "Bearer wrong" } };
assert(
  (await many(20, "/mcp/admin/users", guess)) === 404 && (await many(1, "/mcp/admin/users", guess)) === 429,
  "admin token: 20 tries a minute from one address",
);
assert(
  (await many(1, "/mcp/admin/users", { headers: { authorization: "Bearer right" } }, "203.0.113.6")) === 200,
  "another address isn't held up by it",
);
assert(
  (await many(20, "/mcp/admin/users", guess, "2001:db8:1:2::1")) === 404 &&
    (await many(1, "/mcp/admin/users", guess, "2001:db8:1:2:ffff::9")) === 429,
  "IPv6: counted by network, not by address",
);
assert(
  (await many(20, "/login/intervals")) === 302 && (await many(1, "/login/intervals")) === 429 && puts === 0,
  "sign-ins: limited, and starting one writes nothing to KV",
);
const login = { method: "POST", body: "token=no", headers: { "content-type": "application/x-www-form-urlencoded" } };
assert(
  (await many(20, "/login", login)) === 401 && (await many(1, "/login", login)) === 429,
  "the owner's token sign-in is limited too",
);
const down = { ...env, RATE: { limit: async () => Promise.reject(new Error("down")) } };
assert(
  (await worker.fetch(new Request(H + "/login/intervals", { headers: { "cf-connecting-ip": "1.1.1.1" } }), down, {}))
    .status === 302,
  "the counter not answering keeps nobody out",
);

const app = (name, ip) =>
  go(
    "/mcp/register",
    { method: "POST", body: JSON.stringify({ client_name: name, redirect_uris: ["https://claude.ai/cb"] }) },
    ip,
  ).then(async (r) => ({ status: r.status, ...(await r.json()) }));
const one = await app("Claude"),
  two = await app("Claude"),
  other = await app("Other"),
  key = "oauth_client:" + one.client_id;
assert(
  one.status === 201 &&
    one.client_id === two.client_id &&
    one.client_id !== other.client_id &&
    puts === 2 &&
    !("kept" in two),
  "an app that registers again the same way keeps its id, without another write",
);
assert(ttl.get(key) === 30 * 86400, "an app nobody signs in with goes after a month");
const { keepClient } = await import("../src/connector/oauth/common.ts");
await keepClient(env, await USERS.get(key, "json"), true);
assert(ttl.get(key) === 400 * 86400, "one that's used stays");
await keepClient(env, await USERS.get(key, "json"), true);
assert(puts === 3, "and isn't saved again at every use");
await app("Claude");
assert(puts === 3 && JSON.parse(store.get(key)).used, "registering again doesn't shorten that");

const { serveMcp } = await import("../src/connector/mcp.ts");
const batch = (k) =>
  serveMcp(
    new Request(H + "/mcp", {
      method: "POST",
      body: JSON.stringify(Array(k).fill({ jsonrpc: "2.0", id: 1, method: "ping" })),
    }),
    {},
    env,
  );
assert((await batch(20)).status === 200 && (await batch(21)).status === 400, "at most 20 messages in one request");

for (const path of ["/", "/mcp/join", "/connect"]) {
  const h = (await go(path)).headers;
  assert(
    h.get("x-content-type-options") === "nosniff" &&
      h.get("referrer-policy") === "strict-origin-when-cross-origin" &&
      /frame-ancestors 'none'/.test(h.get("content-security-policy")),
    `${path}: the security headers`,
  );
}
assert(!(await go("/mcp/status")).headers.get("content-security-policy"), "only pages get the one about scripts");

globalThis.fetch = real;
clearInterval(awake);
console.log(`\nall ${n} request tests passed`);
