// OAuth authorization endpoint: the sign-in page and issuing authorization codes.

import { readForm } from "../form.js";
import { APP_NAME } from "../config.js";
import { callbackUri, intervalsOAuthReady, startIntervalsSignIn } from "../intervals/oauth.js";
import { chatArt } from "../pages/art.js";
import { checkGarminForm, garminFields, openGarmin } from "../pages/garmin.js";
import { BRAND, HERO_CSS, page } from "../pages/layout.js";
import { garminOff, saveWithGarminKey, setGarminKey, tokenRenewed } from "../users.js";
import { escapeHtml, randomToken, sealSecret, sha256, timingSafeEqual } from "../util.js";
import { CODE_TTL, issuerOf, resourceOf } from "./common.js";
import type { Env } from "../types.js";

const OAUTH_PARAMS = ["response_type", "client_id", "redirect_uri", "state", "code_challenge", "code_challenge_method", "resource", "scope"];

function redirectWith(redirectUri: any, params: any) {
  const u = new URL(redirectUri);
  for (const [k, v] of Object.entries(params)) if (v != null && v !== "") u.searchParams.set(k, String(v));
  return new Response(null, { status: 302, headers: { location: u.toString(), "cache-control": "no-store" } });
}

// Check an authorization request. Returns { fail: Response } or { req, client }.
// Bad client_id or redirect_uri: shown as a page (never redirect to an unverified URI). Other errors go back to the client.
async function checkAuthRequest(p: any, request: Request, env: Env, base: any) {
  const errPage = (msg: any) => ({ fail: page("Can't connect · " + APP_NAME, `<h1>Can't connect</h1><div class="card"><p class="err">${escapeHtml(msg)}</p><p>Go back to the app and add the connector again.</p></div>`) });
  if (!env.USERS) return { fail: new Response("Not configured", { status: 503 }) };
  const client = p.client_id && /^[a-f0-9]{48}$/.test(p.client_id) ? await env.USERS.get<any>("oauth_client:" + p.client_id, "json") : null;
  if (!client) return errPage("This app isn't registered with the server (unknown client_id).");
  let redirectUri = p.redirect_uri;
  if (!redirectUri && client.redirect_uris.length === 1) redirectUri = client.redirect_uris[0];
  if (!redirectUri || !client.redirect_uris.includes(redirectUri)) return errPage("The app's redirect address doesn't match what it registered.");
  const iss = issuerOf(request.url, base);
  const back = (error: string, description: string) => ({ fail: redirectWith(redirectUri, { error, error_description: description, state: p.state, iss }) });
  if (p.response_type !== "code") return back("unsupported_response_type", "Only response_type=code is supported.");
  if (!p.code_challenge || p.code_challenge_method !== "S256" || !/^[A-Za-z0-9_-]{43}$/.test(p.code_challenge)) {
    return back("invalid_request", "PKCE with code_challenge_method=S256 is required.");
  }
  if (p.resource && p.resource.replace(/\/$/, "") !== resourceOf(request.url, base)) return back("invalid_target", "Unknown resource.");
  return { client, req: { ...p, redirect_uri: redirectUri } };
}

const SIGNIN_CSS = `${HERO_CSS}
body{background:#14513b}main{display:none}.signin{min-height:100dvh}.signin .pitch{padding-bottom:40px}.signin .pitch h1{overflow-wrap:anywhere}.signup .near{margin-top:6px}.signup label.check{margin-top:16px}
.signup summary span{color:var(--muted);font-weight:500;font-size:14px;margin-left:4px}
@media (max-width:859px){.signin .chat{display:none}}
@media (min-width:860px){.signin{display:flex;flex-direction:column}.signin .bar{width:100%}.signin .cols{width:100%;flex:1;grid-template-rows:1fr}.signin .chat{align-self:stretch}}`;

// opts: error; invite: the code to fill in again; garmin: open the Garmin part (its error, or a key to type again).
async function authorizePage(base: any, client: any, req: any, env: Env, { error = "", invite = "", garmin = false } = {}) {
  const off = await garminOff(env, "");
  const hidden = OAUTH_PARAMS.filter((k) => req[k]).map((k) => `<input type="hidden" name="${k}" value="${escapeHtml(req[k])}">`).join("");
  const app = client.client_name || "An app";
  let host = "";
  try {
    host = new URL(req.redirect_uri).host;
  } catch {}
  const hero = `<header class="green hero signin"><div class="bar">${BRAND}</div>
<div class="in cols"><div class="pitch"><h1>Connect <em>${escapeHtml(app)}</em></h1>
<p><b>${escapeHtml(app)}</b>${host ? ` (returns to ${escapeHtml(host)})` : ""} wants to read your Intervals.icu training and manage your planned workouts. Only continue if you just started this from that app.</p>
<form class="signup" method="post" action="${base}/authorize">
${error ? `<p class="err" role="alert">${escapeHtml(error)}</p>` : ""}
${hidden}
${
  intervalsOAuthReady(env)
    ? `<label for="invite">Invite code</label><input id="invite" name="invite" autocomplete="off" autocapitalize="none" value="${escapeHtml(invite)}">
<div class="hint near">Already a member? Leave this empty.</div>
${off ? "" : `<details class="opt"${garmin ? " open" : ""}><summary>Add a Garmin key <span>Optional</span></summary>
<p class="hint">For stress, Body Battery and detailed sleep. If you've already added one, leave this empty and it stays.</p>
${garminFields("You can also add one later.")}
</details>`}
<button type="submit" name="via" value="intervals">Sign in with Intervals.icu</button>
<div class="hint">You'll sign in on intervals.icu and allow this app.</div>`
    : `<p class="err">Sign-in isn't available right now.</p>`
}
</form></div>
${chatArt()}
</div></header>`;
  return page("Connect · " + APP_NAME, "", { hero, css: SIGNIN_CSS });
}

export async function handleAuthorize(request: Request, env: Env, base: string) {
  if (request.method !== "GET" && request.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const form = request.method === "POST" ? await readForm(request) : null;
  const src = form ? (k: any) => form.get(k) : (k: any) => new URL(request.url).searchParams.get(k);
  const p = Object.fromEntries(OAUTH_PARAMS.map((k) => [k, String(src(k) ?? "").slice(0, 2000)]));
  const chk: any = await checkAuthRequest(p, request, env, base);
  if (chk.fail) return chk.fail;
  if (!form) return authorizePage(base, chk.client, chk.req, env);

  const invite = String(form.get("invite") || "").trim();
  if (intervalsOAuthReady(env)) {
    // Sign in on Intervals.icu first; the code for the app is issued on the way back (finishAuthorize).
    const inviteOk = !!env.INVITE_CODE && !!invite && timingSafeEqual(invite, env.INVITE_CODE);
    if (invite && !inviteOk) return authorizePage(base, chk.client, chk.req, env, { error: "That invite code isn't right.", garmin: !!form.get("gkey") });
    // Optional: their own Garmin key, saved once they're back (finishAuthorize). Left empty, a saved one stays.
    let garmin;
    if (String(form.get("gkey") || "").trim() && !(await garminOff(env, ""))) {
      const { error, sealed } = await checkGarminForm(env, form);
      if (error) return authorizePage(base, chk.client, chk.req, env, { error, invite, garmin: true });
      garmin = sealed;
    }
    return startIntervalsSignIn(env, callbackUri(request, base, env), { purpose: "authorize", req: chk.req, inviteOk, garmin });
  }
  return authorizePage(base, chk.client, chk.req, env);
}

// Back from "Sign in with Intervals.icu": make sure the app's request is still valid, find or add the member
// (new members only with the invite code given before), then send the app its code.
export async function finishAuthorize(request: Request, env: Env, base: any, done: any) {
  const chk: any = await checkAuthRequest(done.payload.req, request, env, base);
  if (chk.fail) return chk.fail;
  const sent = done.payload.garmin;
  if (done.error) return authorizePage(base, chk.client, chk.req, env, { error: done.error, garmin: !!sent });
  const garmin = sent && !(await garminOff(env, done.athleteId)) ? await openGarmin(env, sent) : null;
  if (!(await tokenRenewed(env, done.athleteId, done.accessToken, done.scope))) {
    if (!done.payload.inviteOk) return authorizePage(base, chk.client, chk.req, env, { error: `You're not a member yet. Enter the invite code${sent ? " and your Garmin key" : ""}, then sign in again.`, garmin: !!sent });
    const now = new Date().toISOString();
    const hash = await sha256(randomToken());
    const rec = { name: done.name, athleteId: done.athleteId, accessToken: await sealSecret(env, done.accessToken), scope: done.scope, tokenSavedAt: now, created: now, via: "oauth", garminOwn: true };
    if (garmin) await saveWithGarminKey(env, "user:" + hash, rec, done.athleteId, garmin.key, garmin.token);
    else await env.USERS.put("user:" + hash, JSON.stringify(rec));
    await env.USERS.put("athlete:" + done.athleteId, hash);
  } else if (garmin) await setGarminKey(env, done.athleteId, garmin.key, garmin.token);
  return issueCode(request, env, base, chk, done.athleteId);
}

async function issueCode(request: Request, env: Env, base: any, chk: any, sub: any) {
  const code = randomToken() + randomToken();
  await env.USERS.put(
    "oauth_code:" + (await sha256(code)),
    JSON.stringify({
      clientId: chk.client.client_id,
      redirectUri: chk.req.redirect_uri,
      challenge: chk.req.code_challenge,
      sub,
      resource: resourceOf(request.url, base),
      exp: Date.now() + CODE_TTL * 1000,
    }),
    { expirationTtl: CODE_TTL }
  );
  return redirectWith(chk.req.redirect_uri, { code, state: chk.req.state, iss: issuerOf(request.url, base) });
}
