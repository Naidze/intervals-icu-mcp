// Multi-user remote MCP server (Streamable HTTP, stateless JSON) for Intervals.icu.
// Everyone adds https://watts-next.cc/mcp and signs in with Intervals.icu (OAuth, see src/oauth/); new members also give
// the invite code. Each member's Intervals.icu access is stored in Cloudflare KV. The old personal /mcp/<token> URLs
// are retired: they answer 410 with how to switch.
//
// Works with any MCP client that takes a remote URL: Claude (custom connector), ChatGPT (developer mode app).
//
// Bindings:
//   USERS (KV namespace)  - user records (keyed by sha256(token)) + editable texts (config:guide, config:coach, config:help)
//   WATTS_DB (D1 database "watts-next") - Watts Next's data, see src/db/ (without it, that stays in USERS too)
// Secrets:
//   INVITE_CODE  - shared code friends enter on /join (change it to stop new sign-ups)
//   ADMIN_TOKEN  - for /admin (members, editable texts)
//   INTERVALS_CLIENT_ID, INTERVALS_CLIENT_SECRET - the Intervals.icu app: turns on "Connect Intervals.icu" (src/intervals/oauth.js)
// Optional legacy single-user secrets (your original setup keeps working):
//   PATH_TOKEN, INTERVALS_API_KEY
//
// This file is only the router. The rest of the code is split by area, see "Code layout" in README.md.

import { connectorRoute, onWattsHost, wattsRoute } from "./address.js";
import { BASE_PATH, MCP_BASE, MCP_URL, OLD_HOST } from "./config.js";
import { copyState, copyStep } from "./db/copy.js";
import { migrate, upToDate } from "./db/migrate.js";
import { copyDone, readRows, tidy, wattsStore } from "./db/store.js";
import { handleAuthorize } from "./oauth/authorize.js";
import { handleWellKnown } from "./oauth/discovery.js";
import { resourceOf } from "./oauth/common.js";
import { handleRegister } from "./oauth/register.js";
import { handleOAuthMcp } from "./oauth/resource.js";
import { handleToken } from "./oauth/token.js";
import { finishIntervalsSignIn } from "./intervals/oauth.js";
import { adminPage, handleAdmin } from "./pages/admin.js";
import { handleIntervalsCallback } from "./pages/connect.js";
import { handleGarminPage } from "./pages/garmin.js";
import { handleJoin } from "./pages/join.js";
import { handleTrain, scheduledTrain } from "./train/index.js";
import { finishWattsSignIn } from "./train/signin.js";
import { privacyPage } from "./pages/privacy.js";
import { termsPage } from "./pages/terms.js";
import { WATCH_CRON, checkJobs, lateJobs, ran, report, watch } from "./train/alerts.js";
import { HOURLY_CRON } from "./train/notify.js";
import { backupStep } from "./db/backup.js";
import type { Env } from "./types.js";

// With the Watts Next database, its records are read and saved there; the rest of env.USERS is KV as before.
const withDb = (env: Env, ctx?: ExecutionContext): Env => (env.WATTS_DB && env.USERS ? { ...env, USERS: wattsStore(env.USERS, env.WATTS_DB, ctx) as any } : env);

// Where Watts Next's data is and whether the copy from KV is done. Public, and says nothing about anyone's data.
async function storageStatus(env: Env) {
  // jobs: whether the timed jobs run (the uptime check in .github/workflows/uptime.yml reads it).
  const say = (storage: string, copy: string | null, version?: number, jobs?: string) => Response.json({ storage, copy, version, jobs }, { headers: { "cache-control": "no-store" } });
  if (!env.WATTS_DB) return say("kv", null);
  try {
    const s = await copyState(env.WATTS_DB);
    const [v] = await readRows(env.WATTS_DB, [{ table: "app_state", id: ["schema"] }]);
    return say("d1", s?.done ? "done" : s ? "running" : "not started", Number(v) || 1, (await lateJobs(env.WATTS_DB)).length ? "late" : "ok");
  } catch (e: any) {
    console.log("database not reachable:", String(e?.message || e));
    return say("d1", "error");
  }
}

export default {
  // Cron trigger (wrangler.toml [triggers]): the training coach's daily plan update.
  async scheduled(event: ScheduledController, env: Env, ctx: ExecutionContext) {
    const db = env.WATTS_DB, kv = env.USERS;
    // The database's own chores afterwards: more of the copy from KV, and at 03:00 UTC old rows out.
    const watching = event.cron === WATCH_CRON;
    const early = new Date(event.scheduledTime || Date.now()).toISOString().slice(11, 13) === "03";
    const upkeep = () => (db ? copyStep(kv, db).then(() => (early ? tidy(db) : undefined)).catch((e) => report(env, "The database's nightly tidy-up", e)) : undefined);
    const work = async () => {
      const e2 = withDb(env, ctx), job = watching ? "watch" : event.cron === HOURLY_CRON ? "hourly" : "morning";
      try {
        if (watching) {
          await watch(e2);
          await backupStep(e2, (what, e) => report(e2, what, e));
        } else await scheduledTrain(e2, event.cron);
        if (db) await ran(db, job);
        // Each of the two hourly jobs looks whether the other still runs.
        if (db && job === "hourly") await checkJobs(e2);
      } catch (e) {
        await report(e2, job === "morning" ? "The morning update" : job === "hourly" ? "The hourly check for messages" : "The hourly check for errors and backups", e);
      }
    };
    ctx.waitUntil(watching ? work() : work().finally(upkeep));
  },

  // Whatever goes wrong unexpectedly: the owner hears of it (alerts.ts) and the person gets a page that says so.
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    try {
      return await answer(request, env, ctx);
    } catch (e) {
      const told = report(env, connectorRoute(new URL(request.url)) && !wattsRoute(request, env) ? "Answering a connector request" : "Opening a page or saving a change", e);
      if (ctx?.waitUntil) ctx.waitUntil(told);
      else await told;
      return sorry(request);
    }
  },
} satisfies ExportedHandler<Env>;

async function answer(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const url = new URL(request.url);
  // Watts Next, the training coach (the owner, and riders the owner approves): watts-next.cc, or /watts-next on the
  // connector's addresses (address.ts).
  const coach = wattsRoute(request, env);
  if (coach instanceof Response) return coach;
  if (coach) {
    if (env.WATTS_DB && !copyDone(env.WATTS_DB)) ctx?.waitUntil?.(copyStep(env.USERS, env.WATTS_DB).catch((e) => report(env, "Copying to the database", e)));
    if (env.WATTS_DB && !upToDate(env.WATTS_DB)) ctx?.waitUntil?.(migrate(env.WATTS_DB).catch((e) => report(env, "Updating the database's tables", e)));
    if (coach.path === "/storage") return storageStatus(env);
    env = withDb(env, ctx);
    // Public, linked from the Intervals.icu app.
    if (coach.path === "/privacy" && request.method === "GET") return privacyPage(coach.base ? BASE_PATH : MCP_BASE, coach.base);
    if (coach.path === "/terms" && request.method === "GET") return termsPage(coach.base);
    // On its own domain, Intervals.icu sends riders back here and not to the connector.
    if (coach.path === "/intervals/callback" && onWattsHost(url) && request.method === "GET") {
      const done = await finishIntervalsSignIn(env, url);
      return finishWattsSignIn(env, done.payload?.purpose === "watts" ? done : { error: "That sign-in wasn't started here." }, ctx);
    }
    return handleTrain(request, env, coach.base, coach.path, ctx);
  }
  env = withDb(env, ctx);

  // The connector: watts-next.cc/mcp, or its earlier address (<BASE_PATH>/mcp).
  const { base, path } = connectorRoute(url)!;
  if (/^\/mcp\/[^/]+\/?$/.test(path)) return retiredUrl(url.hostname === OLD_HOST ? MCP_URL : resourceOf(url, base));
  if (path === "/mcp" || path === "/mcp/") return handleOAuthMcp(request, env, base);
  if (path.startsWith("/.well-known/")) return handleWellKnown(request, path, base) || new Response("Not found", { status: 404 });
  if (path === "/authorize") return handleAuthorize(request, env, base);
  if (path === "/token") return handleToken(request, env, base);
  if (path === "/register") return handleRegister(request, env);
  if (path === "/join") return handleJoin(request, env, base);
  if (path === "/intervals/callback") return handleIntervalsCallback(request, env, base, (e, done) => finishWattsSignIn(e, done, ctx));
  if (path === "/privacy") return privacyPage(base);
  if (path === "/garmin") return handleGarminPage(request, env, base);
  if (path === "/admin" || path === "/admin/") {
    return request.method === "GET" ? adminPage(base) : new Response("Method not allowed", { status: 405 });
  }
  if (path.startsWith("/admin/")) return handleAdmin(request, env, path);
  if (path === "/") return Response.redirect(url.origin + base + "/join", 302);
  return new Response("Not found", { status: 404 });
}

function sorry(request: Request) {
  const headers = { "cache-control": "no-store" }, text = "Something went wrong on our side. Try again in a minute.";
  if (!(request.headers.get("accept") || "").includes("text/html")) return Response.json({ error: text }, { status: 500, headers });
  return new Response(
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Something went wrong</title>
<style>:root{color-scheme:light dark}body{font:17px/1.5 system-ui,sans-serif;max-width:26em;margin:20vh auto 0;padding:0 24px}h1{font-size:28px;line-height:1.2;margin:0 0 8px}p{margin:0 0 24px}a{color:light-dark(#1f7a5a,#5fcfa0)}</style>
<h1>Something went wrong</h1><p>It's on our side, and we've been told about it. Try again in a minute.</p><a href="">Try again</a></html>`,
    { status: 500, headers: { ...headers, "content-type": "text/html; charset=utf-8" } }
  );
}

// A personal connector URL from before OAuth-only. Clients show the message (JSON-RPC error) where they can.
function retiredUrl(address: string) {
  const message = `Personal connector URLs no longer work. Remove this connector, add ${address} instead, and sign in with Intervals.icu. You stay a member; no invite code needed.`;
  return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32001, message } }, { status: 410 });
}
