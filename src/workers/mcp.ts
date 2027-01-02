// The connector's own Worker (wrangler.mcp.toml): the MCP, its sign-in and its pages, and what Watts Next's Worker may ask of
// it. The class is for Workers that bind to it by name; it has no address on the internet.

import { WorkerEntrypoint } from "cloudflare:workers";
import { mcpLink } from "../bridge/mcp.js";
import type { McpLink as Link } from "../bridge/links.js";
import type { Env } from "../types.js";
import { answerMcp } from "./mcpfetch.js";

export default {
  fetch: (request: Request, env: Env, ctx: ExecutionContext) => answerMcp(request, env, ctx),
} satisfies ExportedHandler<Env>;

export class McpLink extends WorkerEntrypoint<Env> implements Link {
  fetch(request: Request) {
    return answerMcp(request, this.env, this.ctx);
  }
  signedIn(athleteId: string, accessToken: string, scope: string) {
    return mcpLink(this.env).signedIn(athleteId, accessToken, scope);
  }
  rpc(message: any, who: { cred: any; garmin: any }) {
    return mcpLink(this.env).rpc(message, who);
  }
  member(athleteId: string) {
    return mcpLink(this.env).member(athleteId);
  }
  keepGarminKey(athleteId: string, theirs: { garminKey: string; garminSavedAt?: string }) {
    return mcpLink(this.env).keepGarminKey(athleteId, theirs);
  }
  garminPast(athleteId: string, oldest: string, newest: string) {
    return mcpLink(this.env).garminPast(athleteId, oldest, newest);
  }
  members() {
    return mcpLink(this.env).members();
  }
}
