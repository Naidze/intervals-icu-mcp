// MCP over stateless Streamable HTTP: the POST transport for connector members. The answers come from mcprpc.ts.

import { withWattsGarmin } from "./bridge.js";
import { SUPPORTED_VERSIONS } from "./config.js";
import { handleRpc } from "./mcprpc.js";
import { DEFAULT_COACH, DEFAULT_GUIDE, getConfig } from "./texts.js";
import { garminFor } from "./users.js";
import type { Env } from "./types.js";

export async function serveMcp(request: Request, user: any, env: Env) {
  if (request.method !== "POST") {
    return new Response("Method not allowed", { status: 405, headers: { Allow: "POST" } });
  }
  // After initialize, clients send the negotiated version in this header. An unknown one gets 400 (spec 2025-06-18+).
  // A missing header is allowed, and the server then assumes 2025-03-26 as the spec says, which needs nothing different here.
  const headerVersion = request.headers.get("mcp-protocol-version");
  let body;
  try {
    body = await request.json<any>();
  } catch {
    return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, { status: 400 });
  }
  const batch = Array.isArray(body);
  const msgs = batch ? body : [body];
  if (headerVersion && !SUPPORTED_VERSIONS.includes(headerVersion) && !msgs.some((m: any) => m && m.method === "initialize")) {
    return Response.json(
      { jsonrpc: "2.0", id: null, error: { code: -32600, message: `Unsupported MCP-Protocol-Version: ${headerVersion}. Supported: ${SUPPORTED_VERSIONS.join(", ")}` } },
      { status: 400 },
    );
  }
  const needsTexts = msgs.some((m: any) => m && (m.method === "initialize" || m.method === "tools/list"));
  const texts: any = needsTexts
    ? { guide: await getConfig(env, "guide"), coach: await getConfig(env, "coach") }
    : { guide: DEFAULT_GUIDE, coach: DEFAULT_COACH };
  const needsGarmin = msgs.some((m: any) => m && (m.method === "tools/list" || m.method === "tools/call"));
  texts.env = env;
  // Garmin tools for any member who saved their own Garmin key, using only that key (garminFor in users.ts).
  texts.garmin = needsGarmin ? garminFor(await withWattsGarmin(env, user)) : null;
  const replies = (await Promise.all(msgs.map((m: any) => handleRpc(m, user, texts)))).filter(Boolean);
  if (!replies.length) return new Response(null, { status: 202 });
  return Response.json(batch ? replies : replies[0]);
}
