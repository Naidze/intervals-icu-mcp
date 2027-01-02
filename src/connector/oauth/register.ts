// OAuth dynamic client registration (RFC 7591), public clients only.

import { sha256 } from "../../util.js";
import { OAUTH_SCOPE, clientOf, keepClient, jsonNoStore, oauthError, withCors } from "./common.js";
import type { Env } from "../../types.js";

function validRedirectUri(u: string) {
  let p;
  try {
    p = new URL(u);
  } catch {
    return false;
  }
  if (p.hash) return false;
  if (p.protocol === "https:") return true;
  if (p.protocol === "http:") return ["localhost", "127.0.0.1", "[::1]"].includes(p.hostname);
  // Native apps may use a private-use scheme (RFC 8252), e.g. cursor://...; never script-like schemes.
  return (
    /^[a-z][a-z0-9+.-]*:$/.test(p.protocol) &&
    !["javascript:", "data:", "file:", "vbscript:", "blob:", "about:"].includes(p.protocol)
  );
}

export async function handleRegister(request: Request, env: Env) {
  if (request.method === "OPTIONS") return withCors(new Response(null, { status: 204 }));
  if (request.method !== "POST") return withCors(new Response("Method not allowed", { status: 405 }));
  if (!env.USERS) return withCors(oauthError("temporarily_unavailable", "Not configured", 503));
  let body;
  try {
    body = await request.json<any>();
  } catch {
    return withCors(oauthError("invalid_client_metadata", "Body must be JSON."));
  }
  const uris = body?.redirect_uris;
  if (
    !Array.isArray(uris) ||
    !uris.length ||
    uris.length > 10 ||
    !uris.every((u) => typeof u === "string" && u.length <= 2000 && validRedirectUri(u))
  ) {
    return withCors(
      oauthError("invalid_redirect_uri", "redirect_uris must be https URLs, http loopback URLs or app schemes."),
    );
  }
  const grants = Array.isArray(body.grant_types) ? body.grant_types : ["authorization_code", "refresh_token"];
  if (
    !grants.includes("authorization_code") ||
    grants.some((g: string) => !["authorization_code", "refresh_token"].includes(g))
  ) {
    return withCors(
      oauthError("invalid_client_metadata", "Only authorization_code and refresh_token grants are supported."),
    );
  }
  const asked = {
    client_name: typeof body.client_name === "string" ? body.client_name.slice(0, 100) : undefined,
    client_uri:
      typeof body.client_uri === "string" && /^https:\/\//.test(body.client_uri)
        ? body.client_uri.slice(0, 500)
        : undefined,
    redirect_uris: uris,
    grant_types: grants,
    response_types: ["code"],
    token_endpoint_auth_method: "none",
    scope: OAUTH_SCOPE,
  };
  // An app that registers again the same way (Claude does for each person) gets the same id rather than one more record.
  // Nothing about an app is secret: it's what it may ask for, and people still sign in themselves.
  const client_id = (await sha256("oauth client " + JSON.stringify(asked))).slice(0, 48);
  const { used, kept, ...client } = (await clientOf(env, client_id)) || {
    client_id,
    client_id_issued_at: Math.floor(Date.now() / 1000),
    ...asked,
  };
  await keepClient(env, { ...client, used, kept });
  return withCors(jsonNoStore(client, 201));
}
