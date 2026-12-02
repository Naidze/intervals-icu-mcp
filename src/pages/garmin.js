// /garmin: the owner adds or removes their Garmin Personal API key. Other members get Garmin data through
// Intervals.icu's own Garmin sync; they can still remove a key they saved before this was owner-only.

import { APP_NAME } from "../config.js";
import { garminExchange, garminTokenKey } from "../garmin/api.js";
import { getConfig } from "../texts.js";
import { isOwner } from "../users.js";
import { escapeHtml, sealSecret, sha256 } from "../util.js";
import { GARMIN_CONSENT, page } from "./layout.js";

function garminForm(base, help, msg = "", ok = false) {
  return page(
    "Garmin · " + APP_NAME,
    `<h1>Add your Garmin data</h1>
<p>For the site's owner only. Lets Claude or ChatGPT read Garmin data that Intervals.icu doesn't have: stress, Body Battery, and Garmin's own sleep and HRV detail. Read-only. It can't change anything in Garmin.</p>
<p>Everyone else: in Intervals.icu → Settings → Connections, connect Garmin. Your rides, sleep, HRV and resting heart rate then come through Intervals.icu.</p>
<div class="card"><form method="post" action="${base}/garmin">
${msg ? `<p class="${ok ? "ok" : "err"}">${escapeHtml(msg)}</p>` : ""}
<label for="url">Your connector URL</label><input id="url" name="url" autocomplete="off" required placeholder="https://…/mcp/…">
<div class="hint">The personal URL you got when you joined. It shows this is you.</div>
<label for="gkey">Garmin API key</label><input id="gkey" name="gkey" type="password" autocomplete="off">
<div class="hint">Create one in <a href="https://connect.garmin.com/app/settings/personalApiToken" target="_blank" rel="noopener">Garmin Connect → Personal API</a>. Keys expire after up to a year, then add the new one here.</div>
<label class="check"><input type="checkbox" name="consent" value="1"> ${GARMIN_CONSENT}</label>
<div class="row"><button type="submit" name="action" value="save">Save Garmin key</button><button type="submit" name="action" value="remove" class="ghost" formnovalidate>Remove my Garmin key</button></div>
</form></div>`,
    { help }
  );
}

export async function handleGarminPage(request, env, base) {
  if (!env.USERS) return new Response("Not configured", { status: 503 });
  const help = await getConfig(env, "help");
  if (request.method === "GET") return garminForm(base, help);
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const form = await request.formData();
  const m = String(form.get("url") || "").trim().match(/(?:\/mcp\/)?([a-f0-9]{48})\/?$/);
  if (!m) return garminForm(base, help, "Paste the full connector URL you got when you joined.");
  const hash = await sha256(m[1]);
  const rec = await env.USERS.get("user:" + hash, "json");
  if (!rec) return garminForm(base, help, "That connector URL isn't active. If you joined again, use the newest URL.");

  if (String(form.get("action")) === "remove") {
    delete rec.garminKey;
    delete rec.garminSavedAt;
    await env.USERS.put("user:" + hash, JSON.stringify(rec));
    if (rec.athleteId) await env.USERS.delete(garminTokenKey(rec.athleteId));
    return garminForm(base, help, "Your Garmin key was removed. Refresh the connector in Claude or ChatGPT.", true);
  }

  if (!(await isOwner(rec, env))) {
    return garminForm(base, help, "Direct Garmin access is only for the site's owner. Connect Garmin in Intervals.icu → Settings → Connections instead: your Garmin rides, sleep and HRV then reach Claude through Intervals.icu.");
  }
  if (form.get("consent") !== "1") return garminForm(base, help, "Please tick the box to confirm you understand how your key is used.");
  const key = String(form.get("gkey") || "").trim();
  if (!/^[\x21-\x7e]{8,1024}$/.test(key)) return garminForm(base, help, "Paste your Garmin API key.");
  let t;
  try {
    t = await garminExchange(key);
  } catch (e) {
    return garminForm(base, help, e.message);
  }
  rec.garminKey = await sealSecret(env, key);
  rec.garminSavedAt = new Date().toISOString();
  await env.USERS.put("user:" + hash, JSON.stringify(rec));
  if (rec.athleteId) await env.USERS.put(garminTokenKey(rec.athleteId), JSON.stringify({ ...t, forKey: rec.garminSavedAt }));
  return garminForm(base, help, `Garmin connected for ${rec.name}. Refresh the connector in Claude or ChatGPT to see the Garmin tools.`, true);
}
