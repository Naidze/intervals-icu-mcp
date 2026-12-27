// Multi-user remote MCP server (Streamable HTTP, stateless JSON) for Intervals.icu.
// Everyone adds https://watts-next.cc/mcp and signs in with Intervals.icu (OAuth, see src/oauth/); new members also give
// the invite code. Each member's Intervals.icu access is stored in Cloudflare KV. The old personal /mcp/<token> URLs
// are retired: they answer 410 with how to switch.
//
// Works with any MCP client that takes a remote URL: Claude (custom connector), ChatGPT (developer mode app).
//
// Bindings:
//   USERS (KV namespace)  - user records (keyed by sha256(token))
//   WATTS_DB (D1 database "watts-next") - Watts Next's data, see src/db/ (without it, that stays in USERS too)
// Secrets:
//   INVITE_CODE  - shared code friends enter on /join (change it to stop new sign-ups)
//   ADMIN_TOKEN  - for /admin (members)
//   INTERVALS_CLIENT_ID, INTERVALS_CLIENT_SECRET - the Intervals.icu app: turns on "Connect Intervals.icu" (src/intervals/oauth.js)
// Optional legacy single-user secrets (your original setup keeps working):
//   PATH_TOKEN, INTERVALS_API_KEY
//
// This file is only the router. The rest of the code is split by area, see "Code layout" in README.md.

import { refused } from "./form.js";
import { connectorRoute, onWattsHost, wattsRoute } from "./address.js";
import { mcpLink } from "./bridge/mcp.js";
import { wattsLink } from "./bridge/watts.js";
import { BASE_PATH, MCP_BASE } from "./config.js";
import { answerConnector } from "./connector.js";
import { copyState, copyStep } from "./db/copy.js";
import { migrate, upToDate } from "./db/migrate.js";
import { copyDone, readRows, tidy, wattsStore } from "./db/store.js";
import { finishIntervalsSignIn } from "./intervals/oauth.js";
import { liveAnswer, wantsLive } from "./watts/live.js";
import { scheduledWatts } from "./watts/cron.js";
import { handleWatts } from "./watts/index.js";
import { finishWattsSignIn } from "./watts/signin.js";
import { privacyPage } from "./pages/privacy.js";
import { termsPage } from "./pages/terms.js";
import { WATCH_CRON, checkJobs, lateJobs, ran, report, watch } from "./watts/alerts.js";
import { HOURLY_CRON } from "./watts/notify.js";
import { backupStep } from "./db/backup.js";
import { sorry } from "./sorry.js";
import { video } from "./video.js";
import { withHeaders } from "./headers.js";
import { withOldNames } from "./db/oldnames.js";
import type { Env } from "./types.js";

// With the Watts Next database, its records are read and saved there; the rest of env.USERS is KV as before.
const withDb = (env: Env, ctx?: ExecutionContext): Env => {
  if (!env.USERS) return env;
  const kv = withOldNames(env.USERS);
  return { ...env, USERS: env.WATTS_DB ? wattsStore(kv, env.WATTS_DB, ctx) : kv };
};

// Both sides with a way to the other (src/bridge/links.ts). The connector is its own Worker where wrangler.toml binds one
// as MCP; everywhere else (previews, tests, and until it has moved) it runs in here.
export function joined(env: Env, ctx?: ExecutionContext): Env {
  const both = { ...withDb(env, ctx) };
  both.MCP = env.MCP || mcpLink(both);
  both.WATTS = wattsLink(both, ctx);
  return both;
}

// Where Watts Next's data is and whether the copy from KV is done. Public, and says nothing about anyone's data.
async function storageStatus(env: Env) {
  // jobs: whether the timed jobs run (UptimeRobot looks for "jobs":"ok" here, see README.md).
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
    const db = env.WATTS_DB, kv = withOldNames(env.USERS);
    // The database's own chores afterwards: more of the copy from KV, and at 03:00 UTC old rows out.
    const watching = event.cron === WATCH_CRON;
    const early = new Date(event.scheduledTime || Date.now()).toISOString().slice(11, 13) === "03";
    const upkeep = () => (db ? copyStep(kv, db).then(() => (early ? tidy(db) : undefined)).catch((e) => report(env, "The database's nightly tidy-up", e)) : undefined);
    const work = async () => {
      const e2 = joined(env, ctx), job = watching ? "watch" : event.cron === HOURLY_CRON ? "hourly" : "morning";
      try {
        if (watching) {
          await watch(e2);
          await backupStep(e2, (what, e) => report(e2, what, e));
        } else await scheduledWatts(e2, event.cron);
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
    return withHeaders(await handle(request, env, ctx));
  },
} satisfies ExportedHandler<Env>;

async function handle(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const failed = async (e: any) => {
    const no = refused(request, e);
    if (no) return no;
    const told = report(env, connectorRoute(new URL(request.url)) && !wattsRoute(request, env) ? "Answering a connector request" : "Opening a page or saving a change", e);
    if (ctx?.waitUntil) ctx.waitUntil(told);
    else await told;
    return sorry(request);
  };
  // A Watts Next form sent from its loading screen hears how it goes while it waits (live.ts).
  const coach = wantsLive(request) ? wattsRoute(request, env) : null;
  if (coach && !(coach instanceof Response)) return liveAnswer(env, coach.base + "/", (e) => answer(request, e, ctx), failed, ctx);
  return answer(request, env, ctx).catch(failed);
}

async function answer(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const url = new URL(request.url);
  const film = await video(request, env);
  if (film) return film;
  // Watts Next, the training coach (the owner, and riders the owner approves): watts-next.cc, or /watts-next on the
  // connector's addresses (address.ts).
  const coach = wattsRoute(request, env);
  if (coach instanceof Response) return coach;
  if (coach) {
    if (env.WATTS_DB && !copyDone(env.WATTS_DB)) ctx?.waitUntil?.(copyStep(withOldNames(env.USERS), env.WATTS_DB).catch((e) => report(env, "Copying to the database", e)));
    if (env.WATTS_DB && !upToDate(env.WATTS_DB)) ctx?.waitUntil?.(migrate(env.WATTS_DB).catch((e) => report(env, "Updating the database's tables", e)));
    if (coach.path === "/storage") return storageStatus(env);
    env = joined(env, ctx);
    // Public, linked from the Intervals.icu app.
    if (coach.path === "/privacy" && request.method === "GET") return privacyPage(coach.base ? BASE_PATH : MCP_BASE, coach.base);
    if (coach.path === "/terms" && request.method === "GET") return termsPage(coach.base);
    // On its own domain, Intervals.icu sends riders back here and not to the connector.
    if (coach.path === "/intervals/callback" && onWattsHost(url) && request.method === "GET") {
      const done = await finishIntervalsSignIn(env, request);
      return finishWattsSignIn(env, done.payload?.purpose === "watts" ? done : { error: "That sign-in wasn't started here." }, ctx);
    }
    return handleWatts(request, env, coach.base, coach.path, ctx);
  }
  // The connector: its own Worker when there is one (env.MCP), whichever address the request came in at.
  if (env.MCP?.fetch) return env.MCP.fetch(request);
  return answerConnector(request, joined(env, ctx));
}
