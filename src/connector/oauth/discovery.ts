// OAuth discovery documents: RFC 9728 protected resource and RFC 8414 authorization server metadata.

import { APP_NAME, BASE_PATH } from "../../config.js";
import { OAUTH_SCOPE, issuerOf, resourceOf, withCors } from "./common.js";

function protectedResourceMetadata(url: any, base: any) {
  return {
    resource: resourceOf(url, base),
    authorization_servers: [issuerOf(url, base)],
    scopes_supported: [OAUTH_SCOPE],
    bearer_methods_supported: ["header"],
    resource_name: APP_NAME,
  };
}

function authServerMetadata(url: any, base: any) {
  const iss = issuerOf(url, base);
  return {
    issuer: iss,
    authorization_endpoint: iss + "/authorize",
    token_endpoint: iss + "/token",
    registration_endpoint: iss + "/register",
    scopes_supported: [OAUTH_SCOPE],
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    token_endpoint_auth_methods_supported: ["none"],
    code_challenge_methods_supported: ["S256"],
    authorization_response_iss_parameter_supported: true,
  };
}

// Well-known documents. `rest` is whatever follows the document name; RFC 8414/9728 put the
// resource or issuer path there (e.g. /.well-known/oauth-protected-resource/intervals-mcp/mcp).
export function handleWellKnown(request: Request, path: string, base: string) {
  const m = path.match(
    /^\/\.well-known\/(oauth-protected-resource|oauth-authorization-server|openid-configuration)(\/.*)?$/,
  );
  if (!m) return null;
  if (request.method === "OPTIONS") return withCors(new Response(null, { status: 204 }));
  if (request.method !== "GET") return withCors(new Response("Method not allowed", { status: 405 }));
  let rest = (m[2] || "").replace(/\/$/, "");
  if (!base && (rest === BASE_PATH || rest.startsWith(BASE_PATH + "/"))) {
    base = BASE_PATH;
    rest = rest.slice(BASE_PATH.length);
  }
  const doc = m[1] === "oauth-protected-resource" ? protectedResourceMetadata : authServerMetadata;
  const okRest = m[1] === "oauth-protected-resource" ? ["", "/mcp"] : [""];
  if (!okRest.includes(rest)) return withCors(new Response("Not found", { status: 404 }));
  return withCors(Response.json(doc(request.url, base), { headers: { "cache-control": "public, max-age=3600" } }));
}
