// /join: self-service sign-up.
//
// Two ways in, both behind the invite code:
// - "Connect Intervals.icu" (when INTERVALS_CLIENT_ID / INTERVALS_CLIENT_SECRET are set): sign in on intervals.icu
//   and allow the app; the member's record keeps the OAuth token (src/intervals/oauth.js).
// - Pasting a personal Intervals.icu API key: the fallback, and the only way while OAuth isn't set up.
// Joining doesn't ask for a Garmin key: members add their own later at /garmin or in Watts Next Settings.

import { APP_NAME } from "../config.js";
import { intervals } from "../intervals/api.js";
import { callbackUri, intervalsOAuthReady, startIntervalsSignIn } from "../intervals/oauth.js";
import { getConfig } from "../texts.js";
import { escapeHtml, randomToken, sealSecret, sha256, timingSafeEqual } from "../util.js";
import { page } from "./layout.js";
import type { Env } from "../types.js";

const INTRO = `<p>Get a personal connector so Claude or ChatGPT can read your Intervals.icu training (history, fitness, fatigue and form), answer questions about it, suggest workouts, and add them to your calendar, including straight from a photo of the whiteboard.</p>`;

const keyFields = (required: boolean) => `<label for="key">Your Intervals.icu API key</label><input id="key" name="key" autocomplete="off"${required ? " required" : ""}>
<div class="hint">Intervals.icu → Settings → Developer Settings → API key. It's stored only on this server and used only to read your training and manage your planned workouts.</div>`;

export function joinForm(help: any, base: string, error = "", env: Partial<Env> = {}) {
  const oauth = intervalsOAuthReady(env);
  const body = oauth
    ? `<label for="invite">Invite code</label><input id="invite" name="invite" autocomplete="off" required>
<button type="submit" name="via" value="intervals" class="connect">Connect Intervals.icu</button>
<div class="hint">You'll sign in on intervals.icu and allow this app to read your activities, wellness and settings and to manage your planned workouts. No API key needed. You can disconnect it any time in Intervals.icu settings.</div>
<details class="opt"><summary>Or paste an API key instead</summary>
${keyFields(false)}
<button type="submit" name="via" value="key">Get my connector URL</button>
</details>`
    : `<label for="invite">Invite code</label><input id="invite" name="invite" autocomplete="off" required>
${keyFields(true)}
<button type="submit" name="via" value="key">Get my connector URL</button>`;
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

// Make (or replace) a member and their connector URL token. One active URL per Intervals.icu athlete:
// joining again replaces the old URL and credential, keeping a saved Garmin key.
export async function createMember(env: Env, { athleteId, name, apiKey = null, accessToken = null, scope = "", via }: any) {
  let keep: any = {};
  if (athleteId) {
    const prev = await env.USERS.get("athlete:" + athleteId);
    if (prev) {
      const old = await env.USERS.get<any>("user:" + prev, "json");
      if (old?.garminKey) keep = { garminKey: old.garminKey, garminSavedAt: old.garminSavedAt };
      await env.USERS.delete("user:" + prev);
    }
  }
  const token = randomToken();
  const hash = await sha256(token);
  const now = new Date().toISOString();
  const rec: any = { name, athleteId, created: now, via, ...keep };
  if (apiKey) rec.apiKey = await sealSecret(env, apiKey);
  if (accessToken) Object.assign(rec, { accessToken: await sealSecret(env, accessToken), scope, tokenSavedAt: now });
  await env.USERS.put("user:" + hash, JSON.stringify(rec));
  if (athleteId) await env.USERS.put("athlete:" + athleteId, hash);
  return { token, rec };
}

// The "You're in" page with the connector URL (shown once).
export function connectorPage(request: any, base: string, help: any, { name, token, garmin = false }: any) {
  const url = `${new URL(request.url).origin}${base}/mcp/${token}`;
  return page(
    "Your connector · " + APP_NAME,
    `<h1>You're in, ${escapeHtml(name)}</h1>
<p>This is your personal connector URL. Treat it like a password: anyone with it can add workouts to your calendar. It's shown only once, so copy it now.</p>
<div class="card"><span class="url">${escapeHtml(url)}</span>
<p style="margin:12px 0 4px;color:var(--ink)"><b>Claude</b></p>
<ol>
<li>On <b>claude.ai</b>, open Settings → Connectors → <b>Add custom connector</b>.</li>
<li>Name it <b>Intervals.icu</b>, paste the URL above, and save. Leave the OAuth fields empty.</li>
</ol>
<p style="margin:12px 0 4px;color:var(--ink)"><b>ChatGPT</b></p>
<ol>
<li>On <b>chatgpt.com</b> in a web browser, open Settings → Plugins → Add → <b>Add custom MCP server</b>.</li>
<li>Name it <b>Intervals.icu</b>, paste the URL above, choose no authentication, and save.</li>
</ol>
<p style="margin:12px 0 4px;color:var(--ink)"><b>Then</b></p>
<ol>
<li>In Intervals.icu Settings → Connections, connect <b>Garmin</b> (and Zwift or Wahoo if you use them). Your rides, sleep, HRV and resting heart rate then come in through Intervals.icu, and planned workouts go out to your devices.</li>
<li>Send a photo of a workout and say which date you want it on.</li>
</ol>
${garmin ? `<p class="ok" style="margin:12px 0 0">Garmin direct access kept from before. Manage it at <a href="${base}/garmin">/garmin</a>.</p>` : ""}
<div class="hint">You can use the same URL in both apps. Lost it? Come back to this page and join again. You'll get a new URL and the old one stops working.</div></div>`,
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

  if (String(form.get("via")) === "intervals" && intervalsOAuthReady(env)) {
    return startIntervalsSignIn(env, callbackUri(request, base, env), { purpose: "join" });
  }

  const apiKey = String(form.get("key") || "").trim();
  if (!/^[A-Za-z0-9]{8,128}$/.test(apiKey)) return joinForm(help, base, apiKey ? "That doesn't look like an Intervals.icu API key." : "Paste your Intervals.icu API key, or use Connect Intervals.icu.", env);
  let athlete;
  try {
    athlete = await intervals(apiKey, "/athlete/0");
  } catch {
    return joinForm(help, base, "Intervals.icu didn't accept that key. Copy it again from Settings → Developer Settings.", env);
  }
  const name = athlete?.name || athlete?.firstname || athlete?.id || "athlete";
  const athleteId = athlete?.id || null;
  const { token, rec } = await createMember(env, { athleteId, name, apiKey, via: "key" });
  return connectorPage(request, base, help, { name, token, garmin: !!rec.garminKey });
}
