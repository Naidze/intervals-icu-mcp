// OAuth token endpoint: authorization_code (PKCE S256) and refresh_token (rotated).

import { userForSub } from "../users.js";
import { randomToken, sha256, timingSafeEqual } from "../../util.js";
import {
  ACCESS_TTL,
  OAUTH_SCOPE,
  REFRESH_TTL,
  clientOf,
  jsonNoStore,
  keepClient,
  oauthError,
  resourceOf,
  withCors,
} from "./common.js";
import type { Env } from "../../types.js";

async function pkceS256(verifier: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return btoa(String.fromCharCode(...new Uint8Array(buf)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

async function issueTokens(env: Env, grant: any) {
  const access = randomToken() + randomToken();
  const refresh = randomToken() + randomToken();
  const base = { sub: grant.sub, clientId: grant.clientId, resource: grant.resource, scope: OAUTH_SCOPE };
  await env.USERS.put(
    "oauth_at:" + (await sha256(access)),
    JSON.stringify({ ...base, exp: Date.now() + ACCESS_TTL * 1000 }),
    { expirationTtl: ACCESS_TTL },
  );
  await env.USERS.put(
    "oauth_rt:" + (await sha256(refresh)),
    JSON.stringify({ ...base, exp: Date.now() + REFRESH_TTL * 1000 }),
    { expirationTtl: REFRESH_TTL },
  );
  return jsonNoStore({
    access_token: access,
    token_type: "Bearer",
    expires_in: ACCESS_TTL,
    refresh_token: refresh,
    scope: OAUTH_SCOPE,
  });
}

export async function handleToken(request: Request, env: Env, base: string) {
  if (request.method === "OPTIONS") return withCors(new Response(null, { status: 204 }));
  if (request.method !== "POST") return withCors(new Response("Method not allowed", { status: 405 }));
  if (!env.USERS) return withCors(oauthError("temporarily_unavailable", "Not configured", 503));
  let form;
  try {
    form = await request.formData();
  } catch {
    return withCors(oauthError("invalid_request", "Send the request as application/x-www-form-urlencoded."));
  }
  const get = (k: string) => String(form.get(k) ?? "");
  // Public clients send client_id in the body; accept it from HTTP Basic too (a secret, if any, is ignored).
  let clientId = get("client_id");
  const basic = (request.headers.get("authorization") || "").match(/^Basic\s+(.+)$/i);
  if (!clientId && basic) {
    try {
      clientId = decodeURIComponent(atob(basic[1]).split(":")[0]);
    } catch {}
  }
  const client = await clientOf(env, clientId);
  if (!client) return withCors(oauthError("invalid_client", "Unknown client_id.", 401));
  const resourceOk = (r: string) => !r || r.replace(/\/$/, "") === resourceOf(request.url, base);

  const grantType = get("grant_type");
  if (grantType === "authorization_code") {
    const key = "oauth_code:" + (await sha256(get("code")));
    const rec = get("code") ? await env.USERS.get<any>(key, "json") : null;
    if (rec) await env.USERS.delete(key); // single use
    if (!rec || !(rec.exp > Date.now()) || rec.clientId !== client.client_id)
      return withCors(oauthError("invalid_grant", "The code is invalid, expired or already used."));
    if (get("redirect_uri") && get("redirect_uri") !== rec.redirectUri)
      return withCors(oauthError("invalid_grant", "redirect_uri doesn't match."));
    const verifier = get("code_verifier");
    if (!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier) || !timingSafeEqual(await pkceS256(verifier), rec.challenge)) {
      return withCors(oauthError("invalid_grant", "PKCE verification failed."));
    }
    if (!resourceOk(get("resource"))) return withCors(oauthError("invalid_target", "Unknown resource."));
    const tokens = await issueTokens(env, rec);
    await keepClient(env, client, true).catch((e: any) => console.log("app not kept:", String(e?.message || e)));
    return withCors(tokens);
  }
  if (grantType === "refresh_token") {
    const key = "oauth_rt:" + (await sha256(get("refresh_token")));
    const rec = get("refresh_token") ? await env.USERS.get<any>(key, "json") : null;
    if (!rec || !(rec.exp > Date.now()) || rec.clientId !== client.client_id)
      return withCors(oauthError("invalid_grant", "The refresh token is invalid or expired."));
    if (!resourceOk(get("resource"))) return withCors(oauthError("invalid_target", "Unknown resource."));
    if (!(await userForSub(rec.sub, env))) {
      await env.USERS.delete(key);
      return withCors(oauthError("invalid_grant", "This member no longer exists."));
    }
    // The new tokens first: if saving them fails, the app still has one that works.
    const fresh = await issueTokens(env, rec);
    await env.USERS.delete(key).catch((e: any) =>
      console.log("used refresh token not deleted:", String(e?.message || e)),
    );
    await keepClient(env, client, true).catch((e: any) => console.log("app not kept:", String(e?.message || e)));
    return withCors(fresh);
  }
  return withCors(oauthError("unsupported_grant_type", "Use authorization_code or refresh_token."));
}
