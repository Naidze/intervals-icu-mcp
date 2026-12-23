// /join: self-service sign-up, behind the invite code.
//
// Enter the invite code and press "Connect Intervals.icu": sign in on intervals.icu and allow the app; the member's
// record keeps the OAuth token (src/intervals/oauth.js). Then they add <base>/mcp to Claude or ChatGPT and sign in
// with Intervals.icu there too (src/oauth/). There are no personal connector URLs and no API-key sign-up any more.
// Joining doesn't ask for a Garmin key: members add their own later at /garmin.

import { tokenRenewed } from "../bridge.js";
import { APP_NAME, MCP_URL, OLD_HOST } from "../config.js";
import { callbackUri, intervalsOAuthReady, startIntervalsSignIn } from "../intervals/oauth.js";
import { resourceOf } from "../oauth/common.js";
import { getConfig } from "../texts.js";
import { escapeHtml, randomToken, sealSecret, sha256, timingSafeEqual } from "../util.js";
import { page } from "./layout.js";
import type { Env } from "../types.js";

const INTRO = `<p>Connect Claude or ChatGPT to your Intervals.icu training so they can read your history, fitness, fatigue and form, answer questions about it, suggest workouts, and add them to your calendar, including straight from a photo of the whiteboard.</p>`;

export function joinForm(help: any, base: string, error = "", env: Partial<Env> = {}) {
  const body = intervalsOAuthReady(env)
    ? `<label for="invite">Invite code</label><input id="invite" name="invite" autocomplete="off" required>
<button type="submit" name="via" value="intervals" class="connect">Connect Intervals.icu</button>
<div class="hint">You'll sign in on intervals.icu and allow this app to read your activities, wellness and settings and to manage your planned workouts. You can disconnect it any time in Intervals.icu settings.</div>`
    : `<p class="err">Sign-up isn't open right now.</p>`;
  return page(
    "Join · " + APP_NAME,
    `<h1>${APP_NAME}</h1>
${INTRO}
<div class="card"><form method="post" action="${base}/join">
${error ? `<p class="err">${escapeHtml(error)}</p>` : ""}
${body}
</form></div>`,
    { help }
  );
}

// Make (or replace) a member. One record per Intervals.icu athlete: joining again replaces the old record and
// credential, keeping a saved Garmin key. Records are keyed user:<random hash> (from when each member had a URL token).
export async function createMember(env: Env, { athleteId, name, apiKey = null, accessToken = null, scope = "", via }: any) {
  // Watts Next needs the new token too, whether or not there was a member record before.
  if (accessToken && athleteId) await tokenRenewed(env, athleteId, accessToken, scope);
  let keep: any = { garminOwn: true };
  if (athleteId) {
    const prev = await env.USERS.get("athlete:" + athleteId);
    if (prev) {
      const old = await env.USERS.get<any>("user:" + prev, "json");
      if (old) keep = { garminOwn: old.garminOwn, garminKey: old.garminKey, garminSavedAt: old.garminSavedAt };
      await env.USERS.delete("user:" + prev);
    }
  }
  const hash = await sha256(randomToken());
  const now = new Date().toISOString();
  const rec: any = { name, athleteId, created: now, via, ...keep };
  if (apiKey) rec.apiKey = await sealSecret(env, apiKey);
  if (accessToken) Object.assign(rec, { accessToken: await sealSecret(env, accessToken), scope, tokenSavedAt: now });
  await env.USERS.put("user:" + hash, JSON.stringify(rec));
  if (athleteId) await env.USERS.put("athlete:" + athleteId, hash);
  return { rec };
}

// The "You're in" page: the one connector URL everyone uses, and how to add it.
export function connectorPage(request: any, base: string, help: any, { name, garmin = false }: any) {
  const url = new URL(request.url).hostname === OLD_HOST ? MCP_URL : resourceOf(request.url, base); // new connections use the new address
  return page(
    "Your connector · " + APP_NAME,
    `<h1>You're in, ${escapeHtml(name)}</h1>
<p>Add this connector URL to Claude or ChatGPT. When the app asks, press <b>Sign in with Intervals.icu</b>. It's the same URL for everyone; signing in is what makes it yours.</p>
<div class="card"><span class="url">${escapeHtml(url)}</span>
<p style="margin:12px 0 4px;color:var(--ink)"><b>Claude</b></p>
<ol>
<li>On <b>claude.ai</b>, open Settings → Connectors → <b>Add custom connector</b>.</li>
<li>Name it <b>Intervals.icu</b>, paste the URL above, and save. Leave the OAuth fields empty.</li>
<li>Press <b>Connect</b> and sign in with Intervals.icu.</li>
</ol>
<p style="margin:12px 0 4px;color:var(--ink)"><b>ChatGPT</b></p>
<ol>
<li>On <b>chatgpt.com</b> in a web browser, open Settings → Plugins → Add → <b>Add custom MCP server</b>.</li>
<li>Name it <b>Intervals.icu</b>, paste the URL above, choose <b>OAuth</b>, and save.</li>
<li>Sign in with Intervals.icu when it asks.</li>
</ol>
<p style="margin:12px 0 4px;color:var(--ink)"><b>Then</b></p>
<ol>
<li>In Intervals.icu Settings → Connections, connect <b>Garmin</b> (and Zwift or Wahoo if you use them). Your rides, sleep, HRV and resting heart rate then come in through Intervals.icu, and planned workouts go out to your devices.</li>
<li>Send a photo of a workout and say which date you want it on.</li>
</ol>
${garmin ? `<p class="ok" style="margin:12px 0 0">Garmin direct access kept from before. Manage it at <a href="${base}/garmin">/garmin</a>.</p>` : ""}
</div>`,
    { help }
  );
}

export async function handleJoin(request: Request, env: Env, base: string) {
  if (!env.USERS || !env.INVITE_CODE) return new Response("Sign-up is not configured", { status: 503 });
  if (request.method !== "GET" && request.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const help = await getConfig(env, "help");
  if (request.method === "GET") return joinForm(help, base, "", env);

  const form = await request.formData();
  const invite = String(form.get("invite") || "").trim();
  if (!timingSafeEqual(invite, env.INVITE_CODE)) return joinForm(help, base, "That invite code isn't right.", env);
  if (!intervalsOAuthReady(env)) return joinForm(help, base, "", env);
  return startIntervalsSignIn(env, callbackUri(request, base, env), { purpose: "join" });
}
