// OAuth (MCP authorization spec): shared constants and response helpers.

// The connector: the plain URL <base>/mcp, protected by OAuth 2.1.
// The Worker is both the protected resource and its own authorization server:
//   <base>/.well-known/oauth-protected-resource   RFC 9728 (also at /.well-known/oauth-protected-resource<base>/mcp)
//   <base>/.well-known/oauth-authorization-server RFC 8414 (also at /.well-known/oauth-authorization-server<base>)
//   <base>/register   dynamic client registration (RFC 7591), public clients only
//   <base>/authorize  sign-in page: Sign in with Intervals.icu (+ invite code if new)
//   <base>/token      authorization_code (PKCE S256 required) and refresh_token (rotated)
// On watts-next.cc, <base> is /mcp and the endpoint is <base> itself (see connectorRoute in src/address.ts).
// Tokens point at the member's athlete id, so re-joining keeps OAuth connections working, and removing a member in
// /admin cuts them off. The old personal /mcp/<token> URLs are retired (410, see index.ts).
// KV keys: oauth_client:<id>, oauth_code:<sha256>, oauth_at:<sha256>, oauth_rt:<sha256>.

import { MCP_BASE } from "../../config.js";
import type { Env } from "../../types.js";

export const OAUTH_SCOPE = "intervals";
export const CODE_TTL = 600;
export const ACCESS_TTL = 3600;
export const REFRESH_TTL = 90 * 86400;

export const issuerOf = (url: any, base: any) => new URL(url).origin + base;
export const resourceOf = (url: any, base: any) => issuerOf(url, base) + (base === MCP_BASE ? "" : "/mcp");
export const prmUrlOf = (url: any, base: any) => issuerOf(url, base) + "/.well-known/oauth-protected-resource";

// Registered apps. One nobody signed in with goes after a month; one in use is kept for a year after its last use. Saved
// again at most once a month (a week while unused), since most of the free plan's KV writes are needed elsewhere.
const CLIENT_UNUSED = 30 * 86400,
  CLIENT_USED = 400 * 86400;
export const clientOf = (env: Env, id: string) =>
  /^[a-f0-9]{48}$/.test(id || "") ? env.USERS.get<any>("oauth_client:" + id, "json") : Promise.resolve(null);
export async function keepClient(env: Env, client: any, inUse = false) {
  const now = Math.floor(Date.now() / 1000),
    used = inUse || !!client.used;
  if (client.kept && !!client.used === used && now - client.kept < (used ? 30 : 7) * 86400) return;
  await env.USERS.put("oauth_client:" + client.client_id, JSON.stringify({ ...client, used, kept: now }), {
    expirationTtl: used ? CLIENT_USED : CLIENT_UNUSED,
  });
}

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "authorization, content-type, mcp-protocol-version, mcp-session-id, last-event-id",
  "access-control-expose-headers": "www-authenticate, mcp-session-id, mcp-protocol-version",
  "access-control-max-age": "86400",
};

export function withCors(res: any) {
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(CORS)) out.headers.set(k, v);
  return out;
}

export const jsonNoStore = (obj: any, status = 200, extra: any = {}) =>
  Response.json(obj, { status, headers: { "cache-control": "no-store", pragma: "no-cache", ...extra } });
export const oauthError = (error: string, description: string, status = 400) =>
  jsonNoStore({ error, error_description: description }, status);
