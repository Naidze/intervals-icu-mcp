// The connector's router: watts-next.cc/mcp, or its earlier address (<BASE_PATH>/mcp). It answers from its own Worker
// (src/workers/mcp.ts), or from Watts Next's where there's only one (src/index.ts).

import { connectorRoute } from "../address.js";
import { MCP_URL, OLD_HOST } from "../config.js";
import { tooMany } from "../limits.js";
import { handleAuthorize } from "./oauth/authorize.js";
import { resourceOf, withCors } from "./oauth/common.js";
import { handleWellKnown } from "./oauth/discovery.js";
import { handleRegister } from "./oauth/register.js";
import { handleOAuthMcp } from "./oauth/resource.js";
import { handleToken } from "./oauth/token.js";
import { adminPage, handleAdmin } from "./pages/admin.js";
import { handleIntervalsCallback } from "./pages/connect.js";
import { handleGarminPage } from "./pages/garmin.js";
import { handleJoin } from "./pages/join.js";
import { privacyPage } from "../pages/privacy.js";
import { sameOrigin } from "../util.js";
import type { Env } from "../types.js";

const LIMITED = ["/authorize", "/join", "/garmin", "/register", "/admin"];

export async function answerConnector(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const { base, path } = connectorRoute(url)!;
  if (/^\/mcp\/[^/]+\/?$/.test(path)) return retiredUrl(url.hostname === OLD_HOST ? MCP_URL : resourceOf(url, base));
  if (path === "/mcp" || path === "/mcp/") return handleOAuthMcp(request, env, base);
  if (path.startsWith("/.well-known/"))
    return handleWellKnown(request, path, base) || new Response("Not found", { status: 404 });
  // The pages with a form: another site mustn't be able to send one for the person (the rest is for apps, from anywhere).
  if (request.method === "POST" && ["/authorize", "/join", "/garmin"].includes(path) && !sameOrigin(request))
    return new Response("Forbidden", { status: 403 });
  const what = LIMITED.find((p) => path === p || path.startsWith(p + "/"));
  const wait =
    what && (what === "/admin" ? path !== "/admin" : request.method === "POST")
      ? await tooMany(request, env, what)
      : null;
  if (wait) return what === "/register" ? withCors(wait) : wait;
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
}

// A personal connector URL from before OAuth-only. Clients show the message (JSON-RPC error) where they can.
function retiredUrl(address: string) {
  const message = `Personal connector URLs no longer work. Remove this connector, add ${address} instead, and sign in with Intervals.icu. You stay a member; no invite code needed.`;
  return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32001, message } }, { status: 410 });
}
