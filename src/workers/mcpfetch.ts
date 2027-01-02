// A request at the connector's own Worker. Apart from mcp.ts, so the tests can run it (Node has no cloudflare:workers).

import { wattsRoute } from "../address.js";
import { answerConnector } from "../connector/connector.js";
import { refused } from "../form.js";
import { withHeaders } from "../headers.js";
import { sorry } from "../sorry.js";
import type { Env } from "../types.js";
import { whereOf } from "../util.js";

const NEEDED = [
  "INVITE_CODE",
  "ADMIN_TOKEN",
  "INTERVALS_CLIENT_ID",
  "INTERVALS_CLIENT_SECRET",
  "CREDENTIALS_KEY",
] as const;

export const answerMcp = async (request: Request, env: Env, ctx?: ExecutionContext) =>
  withHeaders(await handle(request, env, ctx));

async function handle(request: Request, env: Env, ctx?: ExecutionContext): Promise<Response> {
  try {
    if (/^\/(mcp\/)?status$/.test(new URL(request.url).pathname)) return await status(env);
    // Until it's switched on (MCP_LIVE), Watts Next's Worker answers as before.
    if (env.MCP_LIVE !== "1")
      return env.WATTS?.fetch ? await env.WATTS.fetch(request) : new Response("Not set up yet", { status: 503 });
    // An old Watts Next address below the connector's (/intervals-mcp/watts-next).
    if (wattsRoute(request, env))
      return env.WATTS?.fetch ? await env.WATTS.fetch(request) : new Response("Not found", { status: 404 });
    return await answerConnector(request, env);
  } catch (e: any) {
    const no = refused(request, e);
    if (no) return no;
    const message = String(e?.message || e);
    console.log("Answering a connector request failed:", message, whereOf(e));
    const told = env.WATTS?.report("Answering a connector request", message).catch(() => undefined);
    if (told && ctx?.waitUntil) ctx.waitUntil(told);
    else await told;
    return sorry(request);
  }
}

// Is this Worker set up? Which secrets are missing, by name, and whether it reaches Watts Next. Nothing about anyone.
// UptimeRobot looks for "ready":true here (README.md).
async function status(env: Env) {
  const missing: string[] = NEEDED.filter((k) => !env[k]);
  const reached = await env.WATTS?.open([])
    .then(() => true)
    .catch((e: any) => void console.log("Watts Next not reachable:", String(e?.message || e)));
  const watts = reached ? "reachable" : "not reachable";
  return Response.json(
    { ready: !missing.length && !!reached, live: env.MCP_LIVE === "1", missing, watts },
    { headers: { "cache-control": "no-store" } },
  );
}
