// Multi-user remote MCP server (Streamable HTTP, stateless JSON) for Intervals.icu.
// Everyone adds https://<worker>/mcp and signs in with Intervals.icu (OAuth, see src/oauth/); new members also give
// the invite code. Each member's Intervals.icu access is stored in Cloudflare KV. The old personal /mcp/<token> URLs
// are retired: they answer 410 with how to switch.
//
// Works with any MCP client that takes a remote URL: Claude (custom connector), ChatGPT (developer mode app).
//
// Bindings:
//   USERS (KV namespace)  - user records (keyed by sha256(token)) + editable texts (config:guide, config:coach, config:help)
// Secrets:
//   INVITE_CODE  - shared code friends enter on /join (change it to stop new sign-ups)
//   ADMIN_TOKEN  - for /admin (members, editable texts)
//   INTERVALS_CLIENT_ID, INTERVALS_CLIENT_SECRET - the Intervals.icu app: turns on "Connect Intervals.icu" (src/intervals/oauth.js)
// Optional legacy single-user secrets (your original setup keeps working):
//   PATH_TOKEN, INTERVALS_API_KEY
//
// This file is only the router. The rest of the code is split by area, see "Code layout" in README.md.

import { BASE_PATH } from "./config.js";
import { handleAuthorize } from "./oauth/authorize.js";
import { handleWellKnown } from "./oauth/discovery.js";
import { handleRegister } from "./oauth/register.js";
import { handleOAuthMcp } from "./oauth/resource.js";
import { handleToken } from "./oauth/token.js";
import { adminPage, handleAdmin } from "./pages/admin.js";
import { handleIntervalsCallback } from "./pages/connect.js";
import { handleGarminPage } from "./pages/garmin.js";
import { handleJoin } from "./pages/join.js";
import { handleTrain, scheduledTrain } from "./train/index.js";

// Where the training coach lives, and where it used to.
const COACH_PATH = "/watts-next";
const OLD_COACH_PATH = "/train";
import { privacyPage } from "./pages/privacy.js";
import type { Env } from "./types.js";

export default {
  // Cron trigger (wrangler.toml [triggers]): the training coach's daily plan update.
  async scheduled(event: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(scheduledTrain(env, event.cron));
  },

  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    // Watts Next, the training coach (the owner, and riders the owner approves): naidzinavicius.dev/watts-next (own Worker route) or
    // <base>/watts-next.
    for (const tb of [COACH_PATH, BASE_PATH + COACH_PATH]) {
      if (url.pathname === tb || url.pathname.startsWith(tb + "/")) return handleTrain(request, env, tb, url.pathname.slice(tb.length) || "/", ctx);
    }
    // Its old address (/train): pages and links redirect to the new one. The webhook still works there, so an
    // Intervals.icu app that still points at the old URL keeps sending rides until it's updated.
    for (const [ob, nb] of [[OLD_COACH_PATH, COACH_PATH], [BASE_PATH + OLD_COACH_PATH, BASE_PATH + COACH_PATH]]) {
      if (url.pathname !== ob && !url.pathname.startsWith(ob + "/")) continue;
      const rest = url.pathname.slice(ob.length) || "/";
      if (rest === "/webhook" && request.method === "POST") return handleTrain(request, env, nb, rest, ctx);
      return Response.redirect(url.origin + nb + rest + url.search, request.method === "GET" || request.method === "HEAD" ? 301 : 308);
    }

    let base = "";
    let path = url.pathname;
    if (path === BASE_PATH || path.startsWith(BASE_PATH + "/")) {
      base = BASE_PATH;
      path = path.slice(BASE_PATH.length) || "/";
    }
    if (/^\/mcp\/[^/]+\/?$/.test(path)) return retiredUrl(url.origin + base);
    if (path === "/mcp" || path === "/mcp/") return handleOAuthMcp(request, env, base);
    if (path.startsWith("/.well-known/")) return handleWellKnown(request, path, base) || new Response("Not found", { status: 404 });
    if (path === "/authorize") return handleAuthorize(request, env, base);
    if (path === "/token") return handleToken(request, env, base);
    if (path === "/register") return handleRegister(request, env);
    if (path === "/join") return handleJoin(request, env, base);
    if (path === "/intervals/callback") return handleIntervalsCallback(request, env, base);
    if (path === "/privacy") return privacyPage(base);
    if (path === "/garmin") return handleGarminPage(request, env, base);
    if (path === "/admin" || path === "/admin/") {
      return request.method === "GET" ? adminPage(base) : new Response("Method not allowed", { status: 405 });
    }
    if (path.startsWith("/admin/")) return handleAdmin(request, env, path);
    if (path === "/") return Response.redirect(url.origin + base + "/join", 302);
    return new Response("Not found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;

// A personal connector URL from before OAuth-only. Clients show the message (JSON-RPC error) where they can.
function retiredUrl(root: string) {
  const message = `Personal connector URLs no longer work. Remove this connector, add ${root}/mcp instead, and sign in with Intervals.icu. You stay a member; no invite code needed.`;
  return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32001, message } }, { status: 410 });
}
