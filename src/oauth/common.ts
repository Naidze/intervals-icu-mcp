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

import { MCP_BASE } from "../config.js";

export const OAUTH_SCOPE = "intervals";
export const CODE_TTL = 600;
export const ACCESS_TTL = 3600;
export const REFRESH_TTL = 90 * 86400;

export const issuerOf = (url: any, base: any) => new URL(url).origin + base;
export const resourceOf = (url: any, base: any) => issuerOf(url, base) + (base === MCP_BASE ? "" : "/mcp");
export const prmUrlOf = (url: any, base: any) => issuerOf(url, base) + "/.well-known/oauth-protected-resource";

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
export const oauthError = (error: string, description: string, status = 400) => jsonNoStore({ error, error_description: description }, status);
