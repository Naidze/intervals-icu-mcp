// MCP over stateless Streamable HTTP: the POST transport for connector members. The answers come from mcprpc.ts.

import { SUPPORTED_VERSIONS } from "../config.js";
import { handleRpc } from "./mcprpc.js";
import { COACH, GUIDE } from "../texts.js";
import { garminNow } from "./users.js";
import type { Env } from "../types.js";

const MAX_BATCH = 20;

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
    return Response.json(
      { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } },
      { status: 400 },
    );
  }
  const batch = Array.isArray(body);
  const msgs = batch ? body : [body];
  // Each message can ask Intervals.icu something, and one request may only make so many requests of its own.
  if (msgs.length > MAX_BATCH) {
    return Response.json(
      { jsonrpc: "2.0", id: null, error: { code: -32600, message: `At most ${MAX_BATCH} messages at once.` } },
      { status: 400 },
    );
  }
  if (
    headerVersion &&
    !SUPPORTED_VERSIONS.includes(headerVersion) &&
    !msgs.some((m: any) => m && m.method === "initialize")
  ) {
    return Response.json(
      {
        jsonrpc: "2.0",
        id: null,
        error: {
          code: -32600,
          message: `Unsupported MCP-Protocol-Version: ${headerVersion}. Supported: ${SUPPORTED_VERSIONS.join(", ")}`,
        },
      },
      { status: 400 },
    );
  }
  const needsGarmin = msgs.some((m: any) => m && (m.method === "tools/list" || m.method === "tools/call"));
  const texts: any = { guide: GUIDE, coach: COACH, env };
  // Garmin tools for any member who saved their own Garmin key, using only that key (garminNow in users.ts).
  const { garmin, off } = needsGarmin ? await garminNow(env, user) : { garmin: null, off: false };
  Object.assign(texts, { garmin, garminOff: off });
  const replies = (await Promise.all(msgs.map((m: any) => handleRpc(m, user, texts)))).filter(Boolean);
  if (!replies.length) return new Response(null, { status: 202 });
  return Response.json(batch ? replies : replies[0]);
}
