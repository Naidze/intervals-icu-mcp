// /join: self-service sign-up, behind the invite code.
//
// Enter the invite code and press "Connect Intervals.icu": sign in on intervals.icu and allow the app; the member's
// record keeps the OAuth token (src/intervals/oauth.js). Then they add <base>/mcp to Claude or ChatGPT and sign in
// with Intervals.icu there too (src/oauth/). There are no personal connector URLs and no API-key sign-up any more.
// Joining doesn't ask for a Garmin key: members add their own later at /garmin.

import { tokenRenewed } from "../bridge.js";
import { APP_NAME, LOGO_URL, MCP_URL, OLD_HOST, WATTS_HOST } from "../config.js";
import { callbackUri, intervalsOAuthReady, startIntervalsSignIn } from "../intervals/oauth.js";
import { resourceOf } from "../oauth/common.js";
import { getConfig } from "../texts.js";
import { escapeHtml, randomToken, sealSecret, sha256, timingSafeEqual } from "../util.js";
import { CHAT_CSS, chatArt } from "./art.js";
import { BRAND, HELP_BUTTON, page } from "./layout.js";
import type { Env } from "../types.js";

const JOIN_CSS = `${CHAT_CSS}
.hero{overflow:hidden}.hero .bar,.in{max-width:1000px;margin:0 auto;padding-left:20px;padding-right:20px}.hero .bar{padding-top:20px}
.pitch h1{font-size:44px;line-height:1.06;letter-spacing:-.035em;margin:0 0 14px}.pitch h1 em{font-style:normal;color:#ffd34d}.pitch>p{color:#d9ece4;font-size:18px;margin:0 0 24px;max-width:27em;text-wrap:pretty}
.cols{display:grid;gap:36px;padding-top:32px}.signup{background:var(--card);color:var(--ink);border-radius:16px;padding:20px;box-shadow:0 18px 40px -18px rgba(0,0,0,.5)}
.signup label{margin-top:0}.signup .err{margin-bottom:12px}.signup .hint{margin-top:12px}
.other{display:flex;align-items:center;gap:12px;margin-top:24px;color:#fff;text-decoration:none}.other img{flex:none;border-radius:10px;box-shadow:0 0 0 1px rgba(255,255,255,.35)}.other span{flex:1}.other b,.other small{display:block}.other small{font-size:14px;color:#d9ece4}.other i{font-style:normal;font-size:24px;line-height:1}.other:hover b{text-decoration:underline;text-underline-offset:3px}
.hero .chat{border-radius:24px 24px 0 0;box-shadow:0 0 0 8px #0c1210,0 24px 60px rgba(0,0,0,.4)}
main{max-width:1000px;padding:48px 20px}h2{font-size:24px;letter-spacing:-.02em;line-height:1.25;margin:0 0 20px}
.three{display:grid;gap:28px;margin:0 0 56px;padding:0;list-style:none}.three li{margin:0}.three p{margin:0}.three b{display:block;color:var(--ink)}
.ask q{display:inline-block;quotes:none;background:#1f7a5a;color:#fff;font-weight:500;padding:10px 16px;border-radius:18px 18px 18px 5px;margin-bottom:10px}
.num{counter-reset:n}.num li{counter-increment:n;position:relative;padding-left:42px}.num li::before{content:counter(n);position:absolute;left:0;top:0;width:28px;height:28px;border-radius:50%;background:#1f7a5a;color:#fff;font-weight:700;font-size:15px;display:grid;place-items:center}
.foot{display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px 24px;border-top:1px solid var(--line);padding-top:20px;font-size:14px}.foot p{margin:0}
@media (min-width:860px){.cols{grid-template-columns:minmax(0,1fr) minmax(0,440px);gap:64px;padding-top:44px}.pitch{padding-bottom:56px}.pitch h1{font-size:56px}.hero .chat{align-self:end}
main{padding-top:64px}.three{grid-template-columns:repeat(3,1fr);gap:32px}}`;

export function joinForm(help: any, base: string, error = "", env: Partial<Env> = {}) {
  const body = intervalsOAuthReady(env)
    ? `<label for="invite">Invite code</label><input id="invite" name="invite" autocomplete="off" autocapitalize="none" required>
<button type="submit" name="via" value="intervals">Connect Intervals.icu</button>
<div class="hint">You'll sign in on intervals.icu and allow this app to read your activities, wellness and settings and to manage your planned workouts. You can disconnect it any time in Intervals.icu settings.</div>`
    : `<p class="err">Sign-up isn't open right now.</p>`;
  const hero = `<header class="green hero"><div class="bar">${BRAND}${HELP_BUTTON}</div>
<div class="in cols"><div class="pitch"><h1>Your training, in your <em>chat</em></h1>
<p>Connect Intervals.icu to Claude or ChatGPT. Ask how your training is going, or send a photo of a workout and have it on your calendar.</p>
<form class="signup" method="post" action="${base}/join">
${error ? `<p class="err" role="alert">${escapeHtml(error)}</p>` : ""}
${body}
</form>
<a class="other" href="https://${WATTS_HOST}/"><img src="${LOGO_URL}" width="40" height="40" alt=""><span><b>Want a full training plan?</b><small>Try Watts Next. It adapts to you every morning. Each rider is approved by hand.</small></span><i aria-hidden="true">›</i></a></div>
${chatArt()}
</div></header>`;
  return page(
    "Join · " + APP_NAME,
    `<h2>Things you can ask</h2>
<ul class="three ask">
<li><q>How were my last 2 weeks?</q><p>Your hours, hard days, and whether fitness and form are going up or down.</p></li>
<li><q>Suggest tomorrow's ride</q><p>Picked from your form, your recovery and what's already planned.</p></li>
<li><q>Move Saturday's ride to Sunday</q><p>You see the change first. It's saved when you say yes.</p></li>
</ul>
<h2>How to join</h2>
<ol class="three num">
<li><b>Connect Intervals.icu</b><p>Enter the invite code you were given and sign in. New to it? <a href="https://intervals.icu" target="_blank" rel="noopener">Make a free account</a> first.</p></li>
<li><b>Add it to Claude or ChatGPT</b><p>The next page gives you one address to paste, and the steps for each app.</p></li>
<li><b>Send your first message</b><p>Saved workouts go on to Zwift, Garmin or Wahoo if you've connected them in Intervals.icu.</p></li>
</ol>
<div class="foot"><p>Already joined? You don't need the code again: add <b>${MCP_URL}</b> in Claude or ChatGPT and sign in.</p><p><a href="${base}/privacy">What is stored and who handles it</a></p></div>`,
    { help, hero, share: true, css: JOIN_CSS }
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

const DONE_CSS = `.green .bar,.in,main{max-width:860px}.green .bar{padding-top:20px}.in{margin:0 auto;padding:28px 16px 36px}.in h1{font-size:36px;letter-spacing:-.03em}.in p{color:#d9ece4;max-width:36em;font-size:17px}
.addr{display:flex;gap:8px;padding:8px;background:#fff;color:#17191a;border-radius:12px}.addr .url{flex:1;min-width:0;align-self:center;margin:0;padding:4px 8px;border:0;background:none;font-size:16px}.addr button{width:auto;margin:0;padding:10px 18px;flex:none;background:#1f7a5a;color:#fff}
.apps{display:grid;gap:16px;margin-bottom:32px}h2{font-size:20px;letter-spacing:-.01em;margin:0 0 10px}.then{margin:0;padding-left:20px}
.more{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-top:28px}.more h2{font-size:17px;margin:0 0 4px}.more h2 span{color:var(--muted);font-size:14px;font-weight:500;letter-spacing:0;white-space:nowrap}.more p{margin:0;font-size:15px}
.btn{flex:none;padding:10px 16px;border-radius:8px;background:var(--accent);color:var(--accent-ink);font-weight:650;text-decoration:none}
@media (min-width:720px){.apps{grid-template-columns:1fr 1fr}}`;
const COPY_SCRIPT = `<script>
(function(){var b=document.getElementById('copy');if(!navigator.clipboard)return;b.hidden=false;
b.addEventListener('click',function(){navigator.clipboard.writeText(document.querySelector('.addr .url').textContent).then(function(){b.textContent='Copied';setTimeout(function(){b.textContent='Copy';},2000);});});})();
</script>`;

// The "You're in" page: the one connector URL everyone uses, and how to add it.
export function connectorPage(request: any, base: string, help: any, { name, garmin = false }: any) {
  const url = new URL(request.url).hostname === OLD_HOST ? MCP_URL : resourceOf(request.url, base); // new connections use the new address
  const hero = `<header class="green"><div class="bar">${BRAND}${HELP_BUTTON}</div>
<div class="in"><h1>You're in, ${escapeHtml(name)}</h1>
<p>Now add this address to Claude or ChatGPT. It's the same for everyone; signing in is what makes it yours.</p>
<div class="addr"><span class="url">${escapeHtml(url)}</span><button type="button" id="copy" hidden>Copy</button></div></div></header>`;
  return page(
    "Your connector · " + APP_NAME,
    `<div class="apps">
<section class="card"><h2>Claude</h2>
<ol>
<li>On <a href="https://claude.ai" target="_blank" rel="noopener">claude.ai</a>, open Settings → Connectors → <b>Add custom connector</b>.</li>
<li>Name it <b>Intervals.icu</b>, paste the address, and save. Leave the OAuth fields empty.</li>
<li>Press <b>Connect</b>, then <b>Sign in with Intervals.icu</b>.</li>
</ol></section>
<section class="card"><h2>ChatGPT</h2>
<ol>
<li>On <a href="https://chatgpt.com" target="_blank" rel="noopener">chatgpt.com</a> in a web browser, open Settings → Plugins → Add → <b>Add custom MCP server</b>.</li>
<li>Name it <b>Intervals.icu</b>, paste the address, choose <b>OAuth</b>, and save.</li>
<li>Press <b>Sign in with Intervals.icu</b> when it asks.</li>
</ol></section>
</div>
<h2>Then</h2>
<ul class="then">
<li>In Intervals.icu Settings → Connections, connect <b>Garmin</b> (and Zwift or Wahoo if you use them). Your rides, sleep, HRV and resting heart rate then come in through Intervals.icu, and planned workouts go out to your devices.</li>
<li>Send a photo of a workout and say which date you want it on.</li>
</ul>
<div class="card more">${
  garmin
    ? `<div><h2>Garmin key</h2><p>Your key was kept from before, so stress, Body Battery and detailed sleep still work.</p></div><a class="btn" href="${base}/garmin" target="_blank" rel="noopener">Manage</a>`
    : `<div><h2>Want more from Garmin? <span>Optional</span></h2><p>Stress, Body Battery and detailed sleep need your own Garmin key. You can add it any time.</p></div><a class="btn" href="${base}/garmin" target="_blank" rel="noopener">Add key</a>`
}</div>`,
    { help, hero, css: DONE_CSS, script: COPY_SCRIPT }
  );
}

export async function handleJoin(request: Request, env: Env, base: string) {
  if (!env.USERS || !env.INVITE_CODE) return new Response("Sign-up is not configured", { status: 503 });
  const read = request.method === "GET" || request.method === "HEAD"; // HEAD: apps that look at a link before showing it
  if (!read && request.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const help = await getConfig(env, "help");
  if (read) return joinForm(help, base, "", env);

  const form = await request.formData();
  const invite = String(form.get("invite") || "").trim();
  if (!timingSafeEqual(invite, env.INVITE_CODE)) return joinForm(help, base, "That invite code isn't right.", env);
  if (!intervalsOAuthReady(env)) return joinForm(help, base, "", env);
  return startIntervalsSignIn(env, callbackUri(request, base, env), { purpose: "join" });
}
