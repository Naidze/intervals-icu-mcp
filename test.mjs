// Local tests: mock KV + Intervals.icu API, drive the worker end to end.
import worker from "./src/index.js";

// --- mock KV ---
const store = new Map();
const USERS = {
  async get(k, type) { const v = store.get(k); return v == null ? null : type === "json" ? JSON.parse(v) : v; },
  async put(k, v) { store.set(k, v); },
  async delete(k) { store.delete(k); },
  async list({ prefix }) { return { keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }; },
};

const env = { USERS, INVITE_CODE: "ride2026", ADMIN_TOKEN: "admintok", PATH_TOKEN: "legacy-owner-token", INTERVALS_API_KEY: "ownerkey" };

// --- mock Intervals.icu: keys -> athletes ---
const athletes = { ownerkey: { id: "i1", name: "Naidze" }, tomaskey1: { id: "i2", name: "Tomas" }, rutakey12: { id: "i3", name: "Rūta" } };
const calls = [];
globalThis.fetch = async (url, init = {}) => {
  const key = atob(init.headers.Authorization.slice(6)).split(":")[1];
  calls.push({ url, key, init });
  const a = athletes[key];
  if (!a) return new Response('{"error":"unauthorized"}', { status: 401 });
  if (url.endsWith("/athlete/0")) return Response.json(a);
  if (url.includes("/events/bulk")) { const ev = JSON.parse(init.body)[0]; return Response.json([{ id: 100, ...ev, moving_time: 3240 }]); }
  if (url.includes("/events?")) return Response.json([{ start_date_local: "2026-10-15T00:00:00", category: "WORKOUT", type: "Ride", name: `${a.name}'s ride`, moving_time: 3240 }]);
  return new Response("?", { status: 404 });
};

const req = (path, init = {}) => worker.fetch(new Request("https://w.dev" + path, init), env);
const rpc = async (token, body) => {
  const r = await req("/mcp/" + token, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return { status: r.status, body: r.status === 202 || r.status === 404 ? null : await r.json() };
};
const create = (token, date) => rpc(token, { jsonrpc: "2.0", id: 9, method: "tools/call", params: { name: "create_workout", arguments: { date, name: "4x3 Z5", description: "- 10m ramp 45-70%" } } });
const join = (invite, key) => req("/join", { method: "POST", body: new URLSearchParams({ invite, key }) }).then((r) => r.text());
const tokenFrom = (html) => (html.match(/\/mcp\/([a-f0-9]{48})/) || [])[1];
const admin = (path, method = "GET", tok = "admintok") => req(path, { method, headers: { authorization: "Bearer " + tok } });
let n = 0;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } n++; console.log("ok -", m); };

// --- join page ---
let html = await (await req("/join")).text();
assert(html.includes('name="invite"') && html.includes('name="key"'), "GET /join shows form");
assert((await req("/")).status === 302, "/ redirects to /join");
assert(html.includes('id="open-help"') && html.includes('<dialog id="help"') && html.includes("Developer Settings"), "join page has Instructions button + dialog");

assert((await join("nope", "tomaskey1")).includes("invite code isn&#39;t right"), "wrong invite rejected");
assert((await join("ride2026", "badkey999")).includes("accept that key"), "invalid Intervals key rejected");
assert((await join("ride2026", "a b<script>")).includes("look like an Intervals"), "malformed key rejected");

html = await join("ride2026", "tomaskey1");
const tTomas = tokenFrom(html);
assert(tTomas && html.includes("Tomas"), "Tomas joins and gets a URL");
html = await join("ride2026", "rutakey12");
const tRuta = tokenFrom(html);
assert(tRuta && tRuta !== tTomas && html.includes("Rūta"), "Rūta joins and gets a different URL");

assert(![...store.keys()].some((k) => k.includes(tTomas)), "raw tokens are not stored in KV (hashed)");

// --- MCP per user ---
let r = await rpc(tTomas, { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } });
assert(r.body.result.serverInfo.name === "intervals-icu", "initialize via Tomas's URL");
assert(r.body.result.instructions.includes("lengvai = easy"), "initialize carries photo-reading instructions");
const tl = await rpc(tTomas, { jsonrpc: "2.0", id: 3, method: "tools/list" });
assert(tl.body.result.tools[0].description.includes("Z5 = 110%") && tl.body.result.tools[0].description.includes("BEFORE calling create_workout"), "create_workout description carries zone map + confirm rule");
assert(!html.includes("Capabilities → Skills"), "no skill step in instructions");
r = await rpc(tTomas, { jsonrpc: "2.0", method: "notifications/initialized" });
assert(r.status === 202, "notification -> 202");

r = await create(tTomas, "2026-10-15");
assert(calls.at(-1).key === "tomaskey1" && r.body.result.content[0].text.includes("Saved"), "Tomas's workout uses Tomas's key");
r = await create(tRuta, "2026-10-15");
assert(calls.at(-1).key === "rutakey12", "Rūta's workout uses Rūta's key");
const ev = JSON.parse(calls.at(-1).init.body)[0];
assert(ev.category === "WORKOUT" && ev.external_id === "claude-2026-10-15-1" && calls.at(-1).url.includes("/athlete/0/events/bulk?upsert=true"), "event body + endpoint");

r = await rpc(tRuta, { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "list_events", arguments: { oldest: "2026-10-15", newest: "2026-10-15" } } });
assert(r.body.result.content[0].text.includes("Rūta's ride"), "list_events per user");

// legacy owner URL still works
r = await create("legacy-owner-token", "2026-10-15");
assert(calls.at(-1).key === "ownerkey", "legacy owner URL still works");

// bad tokens
assert((await rpc("f".repeat(48), { jsonrpc: "2.0", id: 1, method: "tools/list" })).status === 404, "unknown token -> 404");
assert((await rpc("short", { jsonrpc: "2.0", id: 1, method: "tools/list" })).status === 404, "malformed token -> 404");

// --- rejoin rotates URL ---
html = await join("ride2026", "tomaskey1");
const tTomas2 = tokenFrom(html);
assert(tTomas2 && tTomas2 !== tTomas, "rejoin issues new URL");
assert((await rpc(tTomas, { jsonrpc: "2.0", id: 1, method: "tools/list" })).status === 404, "old URL revoked after rejoin");
assert((await rpc(tTomas2, { jsonrpc: "2.0", id: 1, method: "tools/list" })).body.result.tools.length === 2, "new URL works");

// --- admin ---
const ap = await (await req("/admin")).text();
assert(ap.includes('id="tok"') && !ap.includes("Tomas") && !ap.includes('id="open-help"'), "/admin page loads, shows no data before token");
assert((await admin("/admin/users", "GET", "wrong")).status === 404, "admin rejects bad token");
let users = await (await admin("/admin/users")).json();
assert(users.length === 2 && users.some((u) => u.name === "Tomas") && !JSON.stringify(users).includes("key"), "admin lists users without keys");
r = await admin("/admin/users/i3", "DELETE");
assert((await r.json()).removed, "admin removes Rūta");
assert((await rpc(tRuta, { jsonrpc: "2.0", id: 1, method: "tools/list" })).status === 404, "removed user's URL stops working");
users = await (await admin("/admin/users")).json();
assert(users.length === 1, "one user left");

// --- editable texts (KV config) ---
const put = (k, body, tok = "admintok") => req("/admin/config/" + k, { method: "PUT", headers: { authorization: "Bearer " + tok, "content-type": "text/plain" }, body });
let cfg = await (await admin("/admin/config")).json();
assert(!cfg.guide.custom && cfg.guide.value.includes("lengvai") && !cfg.help.custom && cfg.help.value.includes("ChatGPT"), "config defaults served (help mentions ChatGPT)");
assert((await req("/admin/config")).status === 404, "config needs admin token");
assert((await put("guide", "x", "wrong")).status === 404, "config PUT rejects bad token");
assert((await put("guide", "   ")).status === 400, "empty text rejected");
assert((await put("guide", "y".repeat(20001))).status === 400, "oversized text rejected");

let pr = await (await put("guide", "Z5 = 115% CUSTOM GUIDE")).json();
assert(pr.custom && pr.value.includes("CUSTOM"), "guide saved");
r = await rpc(tTomas2, { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } });
assert(r.body.result.instructions.includes("CUSTOM GUIDE"), "initialize uses KV guide");
r = await rpc(tTomas2, { jsonrpc: "2.0", id: 2, method: "tools/list" });
assert(r.body.result.tools[0].description.includes("Z5 = 115%"), "tool description uses KV guide");

await put("help", "<h3>CUSTOM HELP</h3>");
html = await (await req("/join")).text();
assert(html.includes("CUSTOM HELP") && !html.includes("Developer Settings</b> and copy"), "join dialog uses KV help");

r = await admin("/admin/config/guide", "DELETE");
assert(!(await r.json()).custom, "guide reset to default");
r = await rpc(tTomas2, { jsonrpc: "2.0", id: 1, method: "initialize", params: {} });
assert(r.body.result.instructions.includes("lengvai") && !r.body.result.instructions.includes("CUSTOM"), "initialize back to default guide");
await admin("/admin/config/help", "DELETE");
html = await (await req("/join")).text();
assert(html.includes("Add custom MCP server") && !html.includes("Developer mode"), "join dialog back to default with ChatGPT steps");

html = await join("ride2026", "tomaskey1");
assert(html.includes("Add custom MCP server") && html.includes("claude.ai"), "success page shows Claude + ChatGPT steps");

// --- served under /intervals-mcp (Worker route on a custom domain) ---
const P = "/intervals-mcp";
html = await (await req("/join")).text();
assert(html.includes('action="/join"'), "root: form posts to /join");
html = await (await req(P + "/join")).text();
assert(html.includes(`action="${P}/join"`), "prefix: form posts to /intervals-mcp/join");
let rr = await req(P);
assert(rr.status === 302 && rr.headers.get("location") === "https://w.dev" + P + "/join", "prefix: /intervals-mcp redirects to /intervals-mcp/join");
rr = await req(P + "/");
assert(rr.status === 302 && rr.headers.get("location").endsWith(P + "/join"), "prefix: trailing slash redirects too");
assert((await req("/intervals-mcpx/join")).status === 404, "lookalike prefix is not stripped");

html = await req(P + "/join", { method: "POST", body: new URLSearchParams({ invite: "ride2026", key: "rutakey12" }) }).then((r) => r.text());
const prefTok = tokenFrom(html);
assert(prefTok && html.includes(`https://w.dev${P}/mcp/${prefTok}`), "prefix: join hands out a /intervals-mcp/mcp/ URL");
r = await req(P + "/mcp/" + prefTok, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) });
assert(r.status === 200 && (await r.json()).result.tools.length === 2, "prefix: connector URL works");
assert((await rpc(prefTok, { jsonrpc: "2.0", id: 1, method: "tools/list" })).status === 200, "same token also works without prefix");

const apP = await (await req(P + "/admin")).text();
assert(apP.includes('var B="/intervals-mcp"') && apP.includes(`href="${P}/join"`), "prefix: admin page calls /intervals-mcp/admin/*");
assert((await req("/admin").then((x) => x.text())).includes('var B=""'), "root: admin page calls /admin/*");
r = await req(P + "/admin/users", { headers: { authorization: "Bearer admintok" } });
assert(r.status === 200 && Array.isArray(await r.json()), "prefix: admin API works");

console.log(`\nall ${n} tests passed`);
