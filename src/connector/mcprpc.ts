// The MCP server's answers to JSON-RPC messages: which tools there are (tools/list) and running one (tools/call).
// Two callers: the connector's HTTP transport (mcp.ts) and Watts Next's coach (watts/coachtools.ts), an MCP client
// that takes its tools from here. So this file knows nothing about whose records the access came from.

import { SERVER_INFO, SUPPORTED_VERSIONS } from "../config.js";
import { GARMIN_TOOLS } from "../garmin/tools.js";
import { buildTools, callTool } from "../intervals/tools.js";

// user: { cred }, the person's Intervals.icu access. texts: { guide, coach, env, garmin }.
export async function handleRpc(msg: any, user: any, texts: any) {
  const { id, method, params } = msg || {};
  const isNotification = id === undefined || id === null;
  const ok = (result: any) => ({ jsonrpc: "2.0", id, result });
  const err = (code: number, message: string) => ({ jsonrpc: "2.0", id, error: { code, message } });

  switch (method) {
    case "initialize": {
      const asked = params?.protocolVersion;
      const protocolVersion = SUPPORTED_VERSIONS.includes(asked) ? asked : SUPPORTED_VERSIONS[0];
      return ok({
        protocolVersion,
        capabilities: { tools: {} },
        serverInfo: SERVER_INFO,
        instructions: texts.guide + "\n\n" + texts.coach,
      });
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
