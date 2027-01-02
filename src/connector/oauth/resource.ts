// The OAuth-protected /mcp endpoint: bearer token check, then the normal MCP handler.

import { serveMcp } from "../mcp.js";
import { userForSub } from "../users.js";
import { sha256 } from "../../util.js";
import { OAUTH_SCOPE, jsonNoStore, prmUrlOf, resourceOf, withCors } from "./common.js";
import type { Env } from "../../types.js";

function unauthorized(request: Request, base: any, error?: string) {
  const params = [`resource_metadata="${prmUrlOf(request.url, base)}"`, `scope="${OAUTH_SCOPE}"`];
  if (error) params.unshift(`error="invalid_token"`, `error_description="${error}"`);
  return withCors(
    jsonNoStore(
      {
        error: error ? "invalid_token" : "unauthorized",
        error_description: error || "Sign in with OAuth to use this connector.",
      },
      401,
      {
        "www-authenticate": "Bearer " + params.join(", "),
      },
    ),
  );
}

export async function handleOAuthMcp(request: Request, env: Env, base: string) {
  if (request.method === "OPTIONS") return withCors(new Response(null, { status: 204 }));
  const auth = request.headers.get("authorization") || "";
  const m = auth.match(/^Bearer\s+([A-Za-z0-9._~+/-]+=*)$/i);
  if (!m) return unauthorized(request, base);
  const rec = env.USERS ? await env.USERS.get<any>("oauth_at:" + (await sha256(m[1])), "json") : null;
  if (!rec || !(rec.exp > Date.now())) return unauthorized(request, base, "The access token is invalid or expired.");
  if (rec.resource !== resourceOf(request.url, base))
    return unauthorized(request, base, "The access token was issued for another resource.");
  const user = await userForSub(rec.sub, env);
  if (!user) return unauthorized(request, base, "This member no longer exists. Sign in again.");
  return withCors(await serveMcp(request, user, env));
}
