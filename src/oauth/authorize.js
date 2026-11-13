// OAuth authorization endpoint: the sign-in page and issuing authorization codes.

import { APP_NAME } from "../config.js";
import { intervals } from "../intervals/api.js";
import { page } from "../pages/layout.js";
import { resolveUser } from "../users.js";
import { escapeHtml, randomToken, sha256, timingSafeEqual } from "../util.js";
import { CODE_TTL, issuerOf, resourceOf } from "./common.js";

const OAUTH_PARAMS = ["response_type", "client_id", "redirect_uri", "state", "code_challenge", "code_challenge_method", "resource", "scope"];

function redirectWith(redirectUri, params) {
  const u = new URL(redirectUri);
  for (const [k, v] of Object.entries(params)) if (v != null && v !== "") u.searchParams.set(k, v);
  return new Response(null, { status: 302, headers: { location: u.toString(), "cache-control": "no-store" } });
}

// Check an authorization request. Returns { fail: Response } or { req, client }.
// Bad client_id or redirect_uri: shown as a page (never redirect to an unverified URI). Other errors go back to the client.
async function checkAuthRequest(p, request, env, base) {
  const errPage = (msg) => ({ fail: page("Can't connect · " + APP_NAME, `<h1>Can't connect</h1><div class="card"><p class="err">${escapeHtml(msg)}</p><p>Go back to the app and add the connector again.</p></div>`) });
  if (!env.USERS) return { fail: new Response("Not configured", { status: 503 }) };
  const client = p.client_id && /^[a-f0-9]{48}$/.test(p.client_id) ? await env.USERS.get("oauth_client:" + p.client_id, "json") : null;
  if (!client) return errPage("This app isn't registered with the server (unknown client_id).");
  let redirectUri = p.redirect_uri;
  if (!redirectUri && client.redirect_uris.length === 1) redirectUri = client.redirect_uris[0];
  if (!redirectUri || !client.redirect_uris.includes(redirectUri)) return errPage("The app's redirect address doesn't match what it registered.");
  const iss = issuerOf(request.url, base);
  const back = (error, description) => ({ fail: redirectWith(redirectUri, { error, error_description: description, state: p.state, iss }) });
  if (p.response_type !== "code") return back("unsupported_response_type", "Only response_type=code is supported.");
  if (!p.code_challenge || p.code_challenge_method !== "S256" || !/^[A-Za-z0-9_-]{43}$/.test(p.code_challenge)) {
    return back("invalid_request", "PKCE with code_challenge_method=S256 is required.");
  }
  if (p.resource && p.resource.replace(/\/$/, "") !== resourceOf(request.url, base)) return back("invalid_target", "Unknown resource.");
  return { client, req: { ...p, redirect_uri: redirectUri } };
}

function authorizePage(base, client, req, error = "") {
  const hidden = OAUTH_PARAMS.filter((k) => req[k]).map((k) => `<input type="hidden" name="${k}" value="${escapeHtml(req[k])}">`).join("");
  const app = client.client_name || "An app";
  let host = "";
  try {
    host = new URL(req.redirect_uri).host;
  } catch {}
  return page(
    "Connect · " + APP_NAME,
    `<h1>Connect ${escapeHtml(app)}</h1>
<p><b>${escapeHtml(app)}</b>${host ? ` (returns to <code>${escapeHtml(host)}</code>)` : ""} wants to read your Intervals.icu training and manage your planned workouts. Only continue if you just started this from that app.</p>
<div class="card"><form method="post" action="${base}/authorize">
${error ? `<p class="err">${escapeHtml(error)}</p>` : ""}
${hidden}
<label for="cred">Your connector URL or Intervals.icu API key</label><input id="cred" name="cred" type="password" autocomplete="off" required>
<div class="hint">The personal URL you got when you joined, or your API key from Intervals.icu → Settings → Developer Settings.</div>
<details class="opt"><summary>New here? Add the invite code</summary>
<label for="invite">Invite code</label><input id="invite" name="invite" autocomplete="off">
<div class="hint">Only needed the first time, together with your API key.</div>
</details>
<button type="submit">Allow</button>
</form></div>`
  );
}

// Who is signing in. Returns { sub } or { error }.
async function signIn(cred, invite, env) {
  const tok = cred.match(/\/mcp\/([^/?#\s]+)\/?$/) || cred.match(/^([a-f0-9]{48})$/);
  if (tok) {
    const u = await resolveUser(tok[1], env);
    if (u?.legacy) return { sub: "owner" };
    if (u?.athleteId) return { sub: String(u.athleteId) };
    if (cred.includes("/mcp/")) return { error: "That connector URL isn't active. If you joined again, use the newest URL, or use your API key." };
  }
  if (!/^[A-Za-z0-9]{8,128}$/.test(cred)) return { error: "Paste your connector URL or your Intervals.icu API key." };
  let athlete;
  try {
    athlete = await intervals(cred, "/athlete/0");
  } catch {
    return { error: "Intervals.icu didn't accept that key. Copy it again from Settings → Developer Settings." };
  }
  const athleteId = athlete?.id ? String(athlete.id) : null;
  if (!athleteId) return { error: "Intervals.icu didn't return an athlete for that key." };
  const hash = await env.USERS.get("athlete:" + athleteId);
  const rec = hash ? await env.USERS.get("user:" + hash, "json") : null;
  if (rec) {
    // They proved they own the athlete: keep the member, take the newer key if it changed.
    if (rec.apiKey !== cred) await env.USERS.put("user:" + hash, JSON.stringify({ ...rec, apiKey: cred }));
    return { sub: athleteId };
  }
  if (!env.INVITE_CODE || !timingSafeEqual(invite, env.INVITE_CODE)) {
    return { error: "You're not a member yet. Open “New here?” and enter the invite code too." };
  }
  // New member, same record as /join. Their URL token is never shown; they can join again to get a URL.
  const newHash = await sha256(randomToken());
  const name = athlete?.name || athlete?.firstname || athleteId;
  await env.USERS.put("user:" + newHash, JSON.stringify({ name, athleteId, apiKey: cred, created: new Date().toISOString(), via: "oauth" }));
  await env.USERS.put("athlete:" + athleteId, newHash);
  return { sub: athleteId };
}

export async function handleAuthorize(request, env, base) {
  if (request.method !== "GET" && request.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const form = request.method === "POST" ? await request.formData() : null;
  const src = form ? (k) => form.get(k) : (k) => new URL(request.url).searchParams.get(k);
  const p = Object.fromEntries(OAUTH_PARAMS.map((k) => [k, String(src(k) ?? "").slice(0, 2000)]));
  const chk = await checkAuthRequest(p, request, env, base);
  if (chk.fail) return chk.fail;
  if (!form) return authorizePage(base, chk.client, chk.req);

  const who = await signIn(String(form.get("cred") || "").trim(), String(form.get("invite") || "").trim(), env);
  if (who.error) return authorizePage(base, chk.client, chk.req, who.error);
  const code = randomToken() + randomToken();
  await env.USERS.put(
    "oauth_code:" + (await sha256(code)),
    JSON.stringify({
      clientId: chk.client.client_id,
      redirectUri: chk.req.redirect_uri,
      challenge: chk.req.code_challenge,
      sub: who.sub,
      resource: resourceOf(request.url, base),
      exp: Date.now() + CODE_TTL * 1000,
    }),
    { expirationTtl: CODE_TTL }
  );
  return redirectWith(chk.req.redirect_uri, { code, state: chk.req.state, iss: issuerOf(request.url, base) });
}
