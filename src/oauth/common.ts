// OAuth (MCP authorization spec): shared constants and response helpers.

// A second way to connect: the plain URL <base>/mcp, protected by OAuth 2.1 instead of a secret in the URL.
// The Worker is both the protected resource and its own authorization server:
//   <base>/.well-known/oauth-protected-resource   RFC 9728 (also at /.well-known/oauth-protected-resource<base>/mcp)
//   <base>/.well-known/oauth-authorization-server RFC 8414 (also at /.well-known/oauth-authorization-server<base>)
//   <base>/register   dynamic client registration (RFC 7591), public clients only
//   <base>/authorize  sign-in page: the member's connector URL, or their Intervals.icu API key (+ invite code if new)
//   <base>/token      authorization_code (PKCE S256 required) and refresh_token (rotated)
// Tokens point at the member's athlete id, not at their URL token, so re-joining (which rotates the URL)
// keeps OAuth connections working, and removing a member in /admin cuts them off.
// The personal /mcp/<token> URLs work exactly as before.
// KV keys: oauth_client:<id>, oauth_code:<sha256>, oauth_at:<sha256>, oauth_rt:<sha256>.

export const OAUTH_SCOPE = "intervals";
export const CODE_TTL = 600;
export const ACCESS_TTL = 3600;
export const REFRESH_TTL = 90 * 86400;

export const issuerOf = (url: any, base: any) => new URL(url).origin + base;
export const resourceOf = (url: any, base: any) => issuerOf(url, base) + "/mcp";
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
