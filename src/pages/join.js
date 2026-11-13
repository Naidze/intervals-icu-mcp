// /join: self-service sign-up.

import { APP_NAME } from "../config.js";
import { garminExchange, garminToken, garminTokenKey } from "../garmin/api.js";
import { intervals } from "../intervals/api.js";
import { getConfig } from "../texts.js";
import { escapeHtml, randomToken, sha256, timingSafeEqual } from "../util.js";
import { GARMIN_CONSENT, page } from "./layout.js";

function joinForm(help, base, error = "") {
  return page(
    "Join · " + APP_NAME,
    `<h1>${APP_NAME}</h1>
<p>Get a personal connector so Claude or ChatGPT can read your Intervals.icu training (history, fitness, fatigue and form), answer questions about it, suggest workouts, and add them to your calendar, including straight from a photo of the whiteboard.</p>
<div class="card"><form method="post" action="${base}/join">
${error ? `<p class="err">${escapeHtml(error)}</p>` : ""}
<label for="invite">Invite code</label><input id="invite" name="invite" autocomplete="off" required>
<label for="key">Your Intervals.icu API key</label><input id="key" name="key" autocomplete="off" required>
<div class="hint">Intervals.icu → Settings → Developer Settings → API key. It's stored only on this server and used only to read your training and manage your planned workouts.</div>
<details class="opt"><summary>Use Garmin? Add your Garmin key (optional)</summary>
<p class="hint">Lets Claude or ChatGPT also read Garmin data that Intervals.icu doesn't have: stress, Body Battery, and Garmin's own sleep and HRV detail. Read-only. You can also add or remove it later at <a href="${base}/garmin">/garmin</a>.</p>
<label for="gkey">Garmin API key</label><input id="gkey" name="gkey" type="password" autocomplete="off">
<div class="hint">Create one in <a href="https://connect.garmin.com/app/settings/personalApiToken" target="_blank" rel="noopener">Garmin Connect → Personal API</a>.</div>
<label class="check"><input type="checkbox" name="consent" value="1"> ${GARMIN_CONSENT}</label>
</details>
<button type="submit">Get my connector URL</button>
</form></div>`,
    { help }
  );
}

export async function handleJoin(request, env, base) {
  if (!env.USERS || !env.INVITE_CODE) return new Response("Sign-up is not configured", { status: 503 });
  if (request.method !== "GET" && request.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const help = await getConfig(env, "help");
  if (request.method === "GET") return joinForm(help, base);

  const form = await request.formData();
  const invite = String(form.get("invite") || "").trim();
  const apiKey = String(form.get("key") || "").trim();
  if (!timingSafeEqual(invite, env.INVITE_CODE)) return joinForm(help, base, "That invite code isn't right.");
  if (!/^[A-Za-z0-9]{8,128}$/.test(apiKey)) return joinForm(help, base, "That doesn't look like an Intervals.icu API key.");

  let athlete;
  try {
    athlete = await intervals(apiKey, "/athlete/0");
  } catch {
    return joinForm(help, base, "Intervals.icu didn't accept that key. Copy it again from Settings → Developer Settings.");
  }
  const name = athlete?.name || athlete?.firstname || athlete?.id || "athlete";
  const athleteId = athlete?.id || null;

  // One active connector per Intervals.icu athlete: re-joining replaces the old URL (keeping a saved Garmin key).
  let keep = {};
  if (athleteId) {
    const prev = await env.USERS.get("athlete:" + athleteId);
    if (prev) {
      const old = await env.USERS.get("user:" + prev, "json");
      if (old?.garminKey) keep = { garminKey: old.garminKey, garminSavedAt: old.garminSavedAt };
      await env.USERS.delete("user:" + prev);
    }
  }

  // Optional Garmin key: never blocks joining. A problem is reported on the success page instead.
  const gkey = String(form.get("gkey") || "").trim();
  let garminNote = keep.garminKey ? "kept" : "";
  let garminToken = null;
  if (gkey) {
    if (form.get("consent") !== "1") garminNote = "Your Garmin key wasn't saved because the consent box wasn't ticked.";
    else if (!/^[\x21-\x7e]{8,1024}$/.test(gkey)) garminNote = "Your Garmin key wasn't saved: it doesn't look like a Garmin API key.";
    else {
      try {
        garminToken = await garminExchange(gkey);
        keep = { garminKey: gkey, garminSavedAt: new Date().toISOString() };
        garminNote = "saved";
      } catch (e) {
        garminNote = "Your Garmin key wasn't saved: " + e.message;
      }
    }
  }

  const token = randomToken();
  const hash = await sha256(token);
  await env.USERS.put("user:" + hash, JSON.stringify({ name, athleteId, apiKey, created: new Date().toISOString(), ...keep }));
  if (athleteId) await env.USERS.put("athlete:" + athleteId, hash);
  if (athleteId && garminToken) await env.USERS.put(garminTokenKey(athleteId), JSON.stringify({ ...garminToken, forKey: keep.garminSavedAt }));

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
<li>In Intervals.icu Settings, connect Zwift, Garmin and/or Wahoo so planned workouts sync to them.</li>
<li>Send a photo of a workout and say which date you want it on.</li>
</ol>
${
  garminNote === "saved" || garminNote === "kept"
    ? `<p class="ok" style="margin:12px 0 0">Garmin connected${garminNote === "kept" ? " (kept from before)" : ""}. Manage it at <a href="${base}/garmin">/garmin</a>.</p>`
    : `${garminNote ? `<p class="err" style="margin:12px 0 4px">${escapeHtml(garminNote)}</p>` : `<p style="margin:12px 0 4px;color:var(--ink)"><b>Use Garmin?</b> (optional)</p>`}
<p style="margin:0">Add your Garmin key at <a href="${base}/garmin">${escapeHtml(new URL(request.url).host)}${base}/garmin</a> to get stress, Body Battery and Garmin's own sleep and HRV data too.</p>`
}
<div class="hint">You can use the same URL in both apps. Lost it? Come back to this page and join again. You'll get a new URL and the old one stops working.</div></div>`,
    { help }
  );
}
