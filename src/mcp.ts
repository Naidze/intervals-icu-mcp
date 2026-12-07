// MCP over stateless Streamable HTTP: JSON-RPC dispatch and the POST transport.

import { SERVER_INFO, SUPPORTED_VERSIONS } from "./config.js";
import { GARMIN_TOOLS } from "./garmin/tools.js";
import { buildTools, callTool } from "./intervals/tools.js";
import { DEFAULT_COACH, DEFAULT_GUIDE, getConfig } from "./texts.js";
import { memberGarmin, resolveUser } from "./users.js";
import type { Env } from "./types.js";

async function handleRpc(msg: any, user: any, texts: any) {
  const { id, method, params } = msg || {};
  const isNotification = id === undefined || id === null;
  const ok = (result: any) => ({ jsonrpc: "2.0", id, result });
  const err = (code: number, message: string) => ({ jsonrpc: "2.0", id, error: { code, message } });

  switch (method) {
    case "initialize": {
      const asked = params?.protocolVersion;
      const protocolVersion = SUPPORTED_VERSIONS.includes(asked) ? asked : SUPPORTED_VERSIONS[0];
      return ok({ protocolVersion, capabilities: { tools: {} }, serverInfo: SERVER_INFO, instructions: texts.guide + "\n\n" + texts.coach });
    }
    case "ping":
      return ok({});
    case "tools/list":
      return ok({ tools: [...buildTools(texts.guide, texts.coach), ...(texts.garmin ? GARMIN_TOOLS : [])] });
    case "tools/call":
      try {
        const text = await callTool(params?.name, params?.arguments, user, texts);
        return ok({ content: [{ type: "text", text }] });
      } catch (e: any) {
        if (e.code === -32602) return err(-32602, e.message);
        return ok({ content: [{ type: "text", text: String(e.message || e) }], isError: true });
      }
    default:
      if (isNotification) return null;
      return err(-32601, `Method not found: ${method}`);
  }
}

export async function handleMcp(request: Request, token: any, env: Env) {
  const user = await resolveUser(token, env);
  if (!user) return new Response("Not found", { status: 404 });
  return serveMcp(request, user, env);
}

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
  // Garmin tools for any member who saved their own Garmin key, using only that key (see memberGarmin).
  texts.garmin = needsGarmin ? await memberGarmin(user, env) : null;
  const replies = (await Promise.all(msgs.map((m: any) => handleRpc(m, user, texts)))).filter(Boolean);
  if (!replies.length) return new Response(null, { status: 202 });
  return Response.json(batch ? replies : replies[0]);
}
