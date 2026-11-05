// Multi-user remote MCP server (Streamable HTTP, stateless JSON) for Intervals.icu.
// Each person gets a personal connector URL: https://<worker>/mcp/<their token>
// which maps to THEIR Intervals.icu API key, stored in Cloudflare KV.
//
// Works with any MCP client that takes a remote URL: Claude (custom connector), ChatGPT (developer mode app).
//
// Bindings:
//   USERS (KV namespace)  - user records (keyed by sha256(token)) + editable texts (config:guide, config:help)
// Secrets:
//   INVITE_CODE  - shared code friends enter on /join (change it to stop new sign-ups)
//   ADMIN_TOKEN  - for /admin (members, editable texts)
// Optional legacy single-user secrets (your original setup keeps working):
//   PATH_TOKEN, INTERVALS_API_KEY

const SERVER_INFO = { name: "intervals-icu", version: "2.1.0" };
const APP_NAME = "Intervals.icu for Claude & ChatGPT";

// Optional path prefix, for serving under e.g. https://naidzinavicius.dev/intervals-mcp via a Worker route.
// Requests with or without the prefix both work, and every link the Worker
// generates keeps the prefix the request came in with, so workers.dev URLs keep working too.
const BASE_PATH = "/intervals-mcp";
const SUPPORTED_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];
const API_BASE = "https://intervals.icu/api/v1";

const WORKOUT_FORMAT = `Intervals.icu workout text. One step per line starting with "- ", e.g. "- 10m ramp 45-70%", "- 3m 110%", "- 5m 50%". Durations: 30s, 3m, 1h. Power in % of FTP. A repeat block is a header line like "Main Set 4x" followed by its steps. Leave a blank line between blocks. Optional section headers: Warmup, Cooldown. Example:
Warmup
- 10m ramp 45-70%

Main Set 4x
- 3m 110%
- 3m 50%

Cooldown
- 10m ramp 55-40%`;

// AI instructions: how to turn a photo of a workout (often a gym whiteboard, often in Lithuanian) into a workout.
// Sent both as server instructions and inside the create_workout description, so it works
// even in clients that ignore server instructions. Editable in /admin (stored in KV as config:guide);
// this is the default used when nothing is stored.
const DEFAULT_GUIDE = `Typical use: the user sends a photo of a workout (gym whiteboard, notes, screenshot) and wants it on their calendar.
1. Transcribe every line. Lithuanian shorthand: lengvai = easy; WU = warm-up; T = rest between reps ("4 x 3 min Z5, T 3 min" = 4 reps of 3 min at Z5 with 3 min easy between); Z1-Z6 = power zones. If a line is unreadable or ambiguous, ask about that line only.
2. Power as % FTP: easy/Z1 = 50%, Z2 = 65%, Z3 = 82%, Z4 = 97%, Z5 = 110%, Z6 = 130%. Warm-up = ramp 45-70%. A zone range like "Z2-Z5" = ramp 65-110%. "N x M min" with rest = repeat block. Final easy block = cooldown ramp 55-40%.
3. Strength sessions (e.g. pull-ups, squats, plank): type = WeightTraining, each exercise with sets/reps as a plain line in the description.
4. BEFORE calling create_workout, show the user the workout text, total duration and date (default: today in the user's time zone) and wait for their yes.
5. After saving, call list_events for that date to confirm, then reply in one line with the date, name and duration.`;

const buildTools = (guide) => [
  {
    name: "create_workout",
    description:
      "Add (or replace) a planned workout on the user's Intervals.icu calendar. One workout per date and slot: calling again for the same date and slot replaces it. It then syncs to Zwift/Garmin/Wahoo if connected in Intervals.icu.\n\n" +
      guide,
    inputSchema: {
      type: "object",
      properties: {
        date: { type: "string", description: "Local date, YYYY-MM-DD" },
        name: { type: "string", description: "Short workout title, e.g. '4x3 Z5'" },
        description: { type: "string", description: WORKOUT_FORMAT },
        type: {
          type: "string",
          enum: ["Ride", "VirtualRide", "Run", "Swim", "WeightTraining"],
          default: "Ride",
        },
        slot: {
          type: "integer",
          description: "Use 2, 3... only to add a second workout on the same date. Default 1.",
          default: 1,
        },
      },
      required: ["date", "name", "description"],
    },
  },
  {
    name: "list_events",
    description: "List planned events on the user's Intervals.icu calendar between two dates (inclusive). Use to verify a workout landed.",
    inputSchema: {
      type: "object",
      properties: {
        oldest: { type: "string", description: "YYYY-MM-DD" },
        newest: { type: "string", description: "YYYY-MM-DD" },
      },
      required: ["oldest", "newest"],
    },
    annotations: { readOnlyHint: true },
  },
];

// ---------- editable texts (KV with code defaults) ----------

const CONFIG_KEYS = { guide: "config:guide", help: "config:help" };
const CONFIG_MAX = 20000;

async function getConfig(env, name) {
  const fallback = name === "guide" ? DEFAULT_GUIDE : DEFAULT_HELP;
  if (!env.USERS) return fallback;
  try {
    const v = await env.USERS.get(CONFIG_KEYS[name]);
    return v && v.trim() ? v : fallback;
  } catch {
    return fallback;
  }
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// ---------- helpers ----------

async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function randomToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function timingSafeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

async function intervals(apiKey, path, init = {}) {
  const res = await fetch(API_BASE + path, {
    ...init,
    headers: {
      Authorization: "Basic " + btoa("API_KEY:" + apiKey),
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Intervals.icu ${res.status}: ${text.slice(0, 500)}`);
  return text ? JSON.parse(text) : null;
}

// Resolve a URL token to a user record { name, apiKey } or null.
async function resolveUser(token, env) {
  if (env.PATH_TOKEN && env.INTERVALS_API_KEY && timingSafeEqual(token, env.PATH_TOKEN)) {
    return { name: "owner", apiKey: env.INTERVALS_API_KEY };
  }
  if (!env.USERS || !/^[a-f0-9]{48}$/.test(token)) return null;
  const rec = await env.USERS.get("user:" + (await sha256(token)), "json");
  return rec && rec.apiKey ? rec : null;
}

// ---------- MCP ----------

async function callTool(name, args, user) {
  if (name === "create_workout") {
    const { date, name: title, description, type = "Ride", slot = 1 } = args || {};
    if (!DATE_RE.test(date || "")) throw new Error("date must be YYYY-MM-DD");
    if (!title || !description) throw new Error("name and description are required");
    const event = {
      category: "WORKOUT",
      start_date_local: `${date}T00:00:00`,
      type,
      name: title,
      description,
      external_id: `claude-${date}-${slot}`,
    };
    const out = await intervals(user.apiKey, "/athlete/0/events/bulk?upsert=true", {
      method: "POST",
      body: JSON.stringify([event]),
    });
    const e = Array.isArray(out) ? out[0] : out;
    const mins = e && e.moving_time ? Math.round(e.moving_time / 60) : null;
    return `Saved "${title}" on ${date} (event id ${e?.id ?? "?"}${mins ? `, ${mins} min` : ""}).`;
  }
  if (name === "list_events") {
    const { oldest, newest } = args || {};
    if (!DATE_RE.test(oldest || "") || !DATE_RE.test(newest || "")) throw new Error("dates must be YYYY-MM-DD");
    const out = await intervals(user.apiKey, `/athlete/0/events?oldest=${oldest}&newest=${newest}`);
    if (!out || !out.length) return "No events in that range.";
    return out
      .map(
        (e) =>
          `${(e.start_date_local || "").slice(0, 10)} · ${e.category} · ${e.type || ""} · ${e.name || ""}${
            e.moving_time ? ` · ${Math.round(e.moving_time / 60)} min` : ""
          }`
      )
      .join("\n");
  }
  throw Object.assign(new Error(`Unknown tool: ${name}`), { code: -32602 });
}

async function handleRpc(msg, user, guide) {
  const { id, method, params } = msg || {};
  const isNotification = id === undefined || id === null;
  const ok = (result) => ({ jsonrpc: "2.0", id, result });
  const err = (code, message) => ({ jsonrpc: "2.0", id, error: { code, message } });

  switch (method) {
    case "initialize": {
      const asked = params?.protocolVersion;
      const protocolVersion = SUPPORTED_VERSIONS.includes(asked) ? asked : SUPPORTED_VERSIONS[0];
      return ok({ protocolVersion, capabilities: { tools: {} }, serverInfo: SERVER_INFO, instructions: guide });
    }
    case "ping":
      return ok({});
    case "tools/list":
      return ok({ tools: buildTools(guide) });
    case "tools/call":
      try {
        const text = await callTool(params?.name, params?.arguments, user);
        return ok({ content: [{ type: "text", text }] });
      } catch (e) {
        if (e.code === -32602) return err(-32602, e.message);
        return ok({ content: [{ type: "text", text: String(e.message || e) }], isError: true });
      }
    default:
      if (isNotification) return null;
      return err(-32601, `Method not found: ${method}`);
  }
}

async function handleMcp(request, token, env) {
  const user = await resolveUser(token, env);
  if (!user) return new Response("Not found", { status: 404 });
  if (request.method !== "POST") {
    return new Response("Method not allowed", { status: 405, headers: { Allow: "POST" } });
  }
  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, { status: 400 });
  }
  const batch = Array.isArray(body);
  const msgs = batch ? body : [body];
  const needsGuide = msgs.some((m) => m && (m.method === "initialize" || m.method === "tools/list"));
  const guide = needsGuide ? await getConfig(env, "guide") : DEFAULT_GUIDE;
  const replies = (await Promise.all(msgs.map((m) => handleRpc(m, user, guide)))).filter(Boolean);
  if (!replies.length) return new Response(null, { status: 202 });
  return Response.json(batch ? replies : replies[0]);
}

// ---------- /join (self-service sign-up) ----------

// Friend-facing setup guide shown in the Instructions dialog. Editable in /admin (KV config:help, HTML);
// this is the default used when nothing is stored.
const DEFAULT_HELP = `<p>Take a photo of the whiteboard and send it to Claude or ChatGPT. The workout lands on your Intervals.icu calendar, then in Zwift, on your Garmin or on your Wahoo. Setup is one-time and takes about 10 minutes.</p>

<h3>1. Intervals.icu</h3>
<ol>
<li>Create a free account at <b>intervals.icu</b> if you don't have one yet.</li>
<li>Go to <b>Settings</b> and connect the devices you use:
<ul>
<li><b>Zwift:</b> click Connect. Workouts for the next 7 days show up in Zwift under Workouts → Custom → Intervals.icu.</li>
<li><b>Garmin:</b> click Connect and allow it to upload workouts.</li>
<li><b>Wahoo:</b> click Connect, turn on <b>Upload planned workouts</b>, and set the workout type filter to <b>Ride</b>.</li>
</ul></li>
<li>Check that your <b>FTP</b> is correct in Intervals.icu, because workouts are set as a percentage of FTP. For Zwift, your FTP should match in both apps.</li>
<li>Go to <b>Settings → Developer Settings</b> and copy your <b>API key</b>.</li>
</ol>

<h3>2. Get your personal connector</h3>
<ol>
<li>On this page, enter the invite code you were given and your API key.</li>
<li>Copy the URL it shows you. <b>It's shown only once, so keep it private.</b> Anyone who has it can add workouts to your calendar.</li>
</ol>
<p class="note">Lost it? Just join again. You'll get a new URL and the old one stops working.</p>

<h3>3a. Claude</h3>
<p class="note">Set this up on claude.ai in a web browser. After that, it works from the Claude mobile app too.</p>
<ol>
<li>Go to <b>Settings → Connectors → Add custom connector</b>. Name it <b>Intervals.icu</b>, paste your URL, and save. Leave the OAuth fields empty.</li>
<li>In a chat, check that the Intervals.icu connector is switched on in the tools/connectors menu.</li>
</ol>

<h3>3b. ChatGPT</h3>
<p class="note">Set this up on chatgpt.com in a web browser. After that, it works from the ChatGPT mobile app too.</p>
<ol>
<li>Go to <b>Settings → Plugins → Add → Add custom MCP server</b>.</li>
<li>Name it <b>Intervals.icu</b>, paste your URL, choose no authentication, and save.</li>
<li>In a chat, check that the Intervals.icu plugin is switched on. ChatGPT may ask you to approve each save. That's expected.</li>
</ol>

<h3>4. Use it</h3>
<p>Send a photo of the board and say something like <i>"add this for tomorrow"</i>. You'll be shown the workout that was read. Check it, then reply <b>yes</b>.</p>
<ul>
<li>A new photo for the same date <b>replaces</b> that day's workout instead of adding a second one.</li>
<li><b>Strength workouts</b> go onto your Intervals calendar, but Garmin receives them only as timed steps, without exercise names.</li>
<li><b>Wahoo</b> doesn't support ramps, so warm-ups show as a fixed power target.</li>
</ul>`;

const helpDialog = (html) => `<dialog id="help" aria-labelledby="help-title">
<div class="dlg-head"><h2 id="help-title">How it works</h2><button type="button" class="ghost" id="close-help">Close</button></div>
<div class="dlg-body">${html}</div>
</dialog>`;

const HELP_SCRIPT = `<script>
(function(){var d=document.getElementById('help'),o=document.getElementById('open-help'),c=document.getElementById('close-help');
if(!d||!d.showModal){o.style.display='none';return;}
o.addEventListener('click',function(){d.showModal();});
c.addEventListener('click',function(){d.close();});
d.addEventListener('click',function(e){if(e.target===d)d.close();});})();
</script>`;

// help: HTML for the Instructions dialog, or false for no dialog.
function page(title, inner, { help = false, script = "" } = {}) {
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title>
<style>
:root{--bg:#f7f7f5;--card:#fff;--ink:#1d1d1b;--muted:#6b6b66;--line:#e2e2dc;--accent:#2f6fde;--err:#b3261e}
@media (prefers-color-scheme:dark){:root{--bg:#161615;--card:#1f1f1d;--ink:#ececea;--muted:#9a9a94;--line:#33332f;--accent:#7aa7ff;--err:#ff8a80}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 system-ui,-apple-system,sans-serif}
main{max-width:520px;margin:0 auto;padding:32px 16px}h1{font-size:22px;margin:0 0 8px}p{color:var(--muted);margin:0 0 16px}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:20px}
label{display:block;font-weight:600;margin:14px 0 6px}input{width:100%;padding:12px;border:1px solid var(--line);border-radius:8px;background:var(--bg);color:var(--ink);font:inherit}
button{margin-top:18px;width:100%;padding:12px;border:0;border-radius:8px;background:var(--accent);color:#fff;font:inherit;font-weight:600}
.hint{font-size:13px;color:var(--muted);margin-top:6px}.err{color:var(--err);font-weight:600}
code,.url{font-family:ui-monospace,monospace;font-size:13px;word-break:break-all}.url{display:block;padding:12px;border:1px dashed var(--line);border-radius:8px;background:var(--bg);margin:8px 0}
ol{padding-left:20px;margin:0}li{margin:6px 0}
.top{display:flex;justify-content:flex-end;margin-bottom:12px}
.ghost{margin:0;width:auto;padding:8px 14px;background:transparent;color:var(--accent);border:1px solid var(--line);border-radius:999px;font-size:14px}
dialog{width:min(560px,calc(100vw - 32px));max-height:calc(100dvh - 32px);padding:0;border:1px solid var(--line);border-radius:14px;background:var(--card);color:var(--ink)}
dialog::backdrop{background:rgba(0,0,0,.45)}
.dlg-head{position:sticky;top:0;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:16px 20px;border-bottom:1px solid var(--line);background:var(--card)}
.dlg-head h2{font-size:18px;margin:0}.dlg-head button{margin:0;width:auto;padding:6px 12px}
.dlg-body{padding:4px 20px 20px}.dlg-body h3{font-size:16px;margin:20px 0 6px}.dlg-body p,.dlg-body li{color:var(--ink)}
.dlg-body ul{padding-left:20px;margin:6px 0}.dlg-body .note{color:var(--muted);font-size:14px}
.users{list-style:none;padding:0;margin:16px 0 0}.users li{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 0;border-top:1px solid var(--line);margin:0}
.card>.users{margin:0}.card>.users li:first-child{border-top:0;padding-top:0}.users .who b{display:block}.users .who span{font-size:13px;color:var(--muted)}
.sec{font-size:17px;margin:28px 0 8px}
textarea{width:100%;padding:12px;border:1px solid var(--line);border-radius:8px;background:var(--bg);color:var(--ink);font:13px/1.5 ui-monospace,monospace;resize:vertical}
.row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:12px}.row button{margin:0;width:auto;padding:10px 16px}
.link{display:inline-block;text-decoration:none}
.badge{display:inline-block;font-size:12px;font-weight:600;padding:2px 10px;border-radius:999px;border:1px solid var(--line);color:var(--muted);margin-bottom:10px}.badge.on{color:var(--accent);border-color:var(--accent)}
.danger{margin:0;width:auto;padding:8px 14px;background:transparent;color:var(--err);border:1px solid var(--line);border-radius:999px;font-size:14px}
</style></head><body><main>
${help ? `<div class="top"><button type="button" class="ghost" id="open-help">Instructions</button></div>` : ""}
${inner}
</main>
${help ? helpDialog(help) + HELP_SCRIPT : ""}
${script}
</body></html>`,
    { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-frame-options": "DENY" } }
  );
}

function joinForm(help, base, error = "") {
  return page(
    "Join · " + APP_NAME,
    `<h1>${APP_NAME}</h1>
<p>Get a personal connector so Claude or ChatGPT can add workouts from a photo straight to your Intervals.icu calendar.</p>
<div class="card"><form method="post" action="${base}/join">
${error ? `<p class="err">${escapeHtml(error)}</p>` : ""}
<label for="invite">Invite code</label><input id="invite" name="invite" autocomplete="off" required>
<label for="key">Your Intervals.icu API key</label><input id="key" name="key" autocomplete="off" required>
<div class="hint">Intervals.icu → Settings → Developer Settings → API key. It's stored only on this server and used only to add and read your planned workouts.</div>
<button type="submit">Get my connector URL</button>
</form></div>`,
    { help }
  );
}

async function handleJoin(request, env, base) {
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

  // One active connector per Intervals.icu athlete: re-joining replaces the old URL.
  if (athleteId) {
    const prev = await env.USERS.get("athlete:" + athleteId);
    if (prev) await env.USERS.delete("user:" + prev);
  }

  const token = randomToken();
  const hash = await sha256(token);
  await env.USERS.put("user:" + hash, JSON.stringify({ name, athleteId, apiKey, created: new Date().toISOString() }));
  if (athleteId) await env.USERS.put("athlete:" + athleteId, hash);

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
<div class="hint">You can use the same URL in both apps. Lost it? Come back to this page and join again. You'll get a new URL and the old one stops working.</div></div>`,
    { help }
  );
}

// ---------- /admin (list + remove users) ----------

// Browser page for admins. The page itself is public and holds no data;
// it calls /admin/* with the token typed in, which is kept only in memory.
function adminPage(base) {
  return page(
    "Admin · " + APP_NAME,
    `<h1>Admin</h1>
<p>Members and the texts friends and the AI see. Changes apply immediately, with no redeploy.</p>
<div class="card">
<form id="auth"><label for="tok">Admin token</label><input id="tok" type="password" autocomplete="off" required>
<button type="submit">Open</button></form>
<p class="err" id="msg" hidden></p>
</div>
<div id="panel" hidden>
<h2 class="sec">Members</h2>
<div class="card"><ul class="users" id="list"></ul></div>

<h2 class="sec">AI instructions</h2>
<p>Sent to Claude or ChatGPT with the connector: zones → % FTP, shorthand, how to confirm. Plain text.</p>
<div class="card cfg" data-key="guide">
<span class="badge" data-badge></span>
<textarea rows="14" spellcheck="false"></textarea>
<div class="row"><button type="button" data-save>Save</button><button type="button" class="ghost" data-reset>Reset to default</button></div>
<p class="hint" data-status></p>
</div>

<h2 class="sec">Friend instructions</h2>
<p>The Instructions dialog on the join page. HTML: &lt;h3&gt;, &lt;p&gt;, &lt;ol&gt;/&lt;ul&gt;/&lt;li&gt;, &lt;b&gt;, &lt;i&gt;, &lt;p class="note"&gt;.</p>
<div class="card cfg" data-key="help">
<span class="badge" data-badge></span>
<textarea rows="18" spellcheck="false"></textarea>
<div class="row"><button type="button" data-save>Save</button><button type="button" class="ghost" data-reset>Reset to default</button><a class="ghost link" href="${base}/join" target="_blank" rel="noopener">Open join page</a></div>
<p class="hint" data-status></p>
</div>
</div>`,
    {
      script: `<script>
(function(){
var B=${JSON.stringify(base)},tok='',list=document.getElementById('list'),msg=document.getElementById('msg'),panel=document.getElementById('panel');
function say(t){msg.textContent=t;msg.hidden=!t;}
function call(path,method,body){var h={Authorization:'Bearer '+tok};if(body!=null)h['Content-Type']='text/plain; charset=utf-8';return fetch(B+path,{method:method||'GET',headers:h,body:body});}
function render(users){
  list.innerHTML='';
  if(!users.length){var e=document.createElement('li');e.textContent='No members yet.';list.appendChild(e);return;}
  users.sort(function(a,b){return String(a.name).localeCompare(String(b.name));});
  users.forEach(function(u){
    var li=document.createElement('li'),who=document.createElement('div'),n=document.createElement('b'),s=document.createElement('span'),b=document.createElement('button');
    who.className='who';n.textContent=u.name;s.textContent=u.athleteId+' · joined '+String(u.created||'').slice(0,10);
    who.appendChild(n);who.appendChild(s);
    b.type='button';b.className='danger';b.textContent='Remove';
    b.addEventListener('click',function(){
      if(b.dataset.armed!=='1'){b.dataset.armed='1';b.textContent='Tap again to remove';return;}
      b.disabled=true;
      call('/admin/users/'+encodeURIComponent(u.athleteId),'DELETE').then(function(r){if(!r.ok)throw 0;li.remove();if(!list.children.length)render([]);})
      .catch(function(){b.disabled=false;say('Could not remove '+u.name+'.');});
    });
    li.appendChild(who);li.appendChild(b);list.appendChild(li);
  });
}
function fillConfig(cfg){
  document.querySelectorAll('.cfg').forEach(function(box){
    var k=box.dataset.key,ta=box.querySelector('textarea'),badge=box.querySelector('[data-badge]'),st=box.querySelector('[data-status]');
    function show(c){ta.value=c.value;badge.textContent=c.custom?'Customised':'Default';badge.className='badge'+(c.custom?' on':'');}
    show(cfg[k]);
    box.querySelector('[data-save]').onclick=function(){
      st.textContent='Saving…';
      call('/admin/config/'+k,'PUT',ta.value).then(function(r){if(!r.ok)return r.text().then(function(t){throw new Error(t||r.status);});return r.json();})
      .then(function(c){show(c);st.textContent='Saved. Live now.';}).catch(function(e){st.textContent='Not saved: '+e.message;});
    };
    var rb=box.querySelector('[data-reset]');
    rb.onclick=function(){
      if(rb.dataset.armed!=='1'){rb.dataset.armed='1';rb.textContent='Tap again to reset';return;}
      rb.dataset.armed='';rb.textContent='Reset to default';st.textContent='Resetting…';
      call('/admin/config/'+k,'DELETE').then(function(r){if(!r.ok)throw 0;return r.json();})
      .then(function(c){show(c);st.textContent='Back to the default.';}).catch(function(){st.textContent='Could not reset.';});
    };
  });
}
document.getElementById('auth').addEventListener('submit',function(e){
  e.preventDefault();tok=document.getElementById('tok').value.trim();say('');
  Promise.all([call('/admin/users'),call('/admin/config')]).then(function(rs){
    if(rs[0].status===404)throw new Error('That admin token isn\\'t right.');
    if(!rs[0].ok||!rs[1].ok)throw new Error('Something went wrong.');
    return Promise.all([rs[0].json(),rs[1].json()]);
  }).then(function(d){render(d[0]);fillConfig(d[1]);panel.hidden=false;})
  .catch(function(err){panel.hidden=true;say(err.message);});
});
})();
</script>`,
    }
  );
}

async function configView(env, name) {
  const stored = env.USERS ? await env.USERS.get(CONFIG_KEYS[name]) : null;
  const custom = !!(stored && stored.trim());
  return { value: custom ? stored : name === "guide" ? DEFAULT_GUIDE : DEFAULT_HELP, custom };
}

async function handleAdmin(request, env, path) {
  const auth = request.headers.get("authorization") || "";
  const given = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!env.ADMIN_TOKEN || !env.USERS || !timingSafeEqual(given, env.ADMIN_TOKEN)) {
    return new Response("Not found", { status: 404 });
  }
  if (path === "/admin/users" && request.method === "GET") {
    const users = [];
    let cursor;
    do {
      const page = await env.USERS.list({ prefix: "athlete:", cursor });
      for (const k of page.keys) {
        const hash = await env.USERS.get(k.name);
        const rec = hash ? await env.USERS.get("user:" + hash, "json") : null;
        if (rec) users.push({ athleteId: rec.athleteId, name: rec.name, created: rec.created });
      }
      cursor = page.list_complete ? undefined : page.cursor;
    } while (cursor);
    return Response.json(users);
  }
  const m = path.match(/^\/admin\/users\/([^/]+)$/);
  if (m && request.method === "DELETE") {
    const athleteId = decodeURIComponent(m[1]);
    const hash = await env.USERS.get("athlete:" + athleteId);
    if (!hash) return Response.json({ removed: false }, { status: 404 });
    await env.USERS.delete("user:" + hash);
    await env.USERS.delete("athlete:" + athleteId);
    return Response.json({ removed: true, athleteId });
  }

  // Editable texts: GET all, PUT one (plain-text body), DELETE one (back to default).
  if (path === "/admin/config" && request.method === "GET") {
    return Response.json({ guide: await configView(env, "guide"), help: await configView(env, "help") });
  }
  const c = path.match(/^\/admin\/config\/(guide|help)$/);
  if (c) {
    const name = c[1];
    if (request.method === "PUT") {
      const text = await request.text();
      if (!text.trim()) return new Response("Empty text. Use Reset to go back to the default.", { status: 400 });
      if (text.length > CONFIG_MAX) return new Response(`Too long (max ${CONFIG_MAX} characters).`, { status: 400 });
      await env.USERS.put(CONFIG_KEYS[name], text);
      return Response.json(await configView(env, name));
    }
    if (request.method === "DELETE") {
      await env.USERS.delete(CONFIG_KEYS[name]);
      return Response.json(await configView(env, name));
    }
  }
  return new Response("Not found", { status: 404 });
}

// ---------- router ----------

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    let base = "";
    let path = url.pathname;
    if (path === BASE_PATH || path.startsWith(BASE_PATH + "/")) {
      base = BASE_PATH;
      path = path.slice(BASE_PATH.length) || "/";
    }
    const mcp = path.match(/^\/mcp\/([^/]+)\/?$/);
    if (mcp) return handleMcp(request, mcp[1], env);
    if (path === "/join") return handleJoin(request, env, base);
    if (path === "/admin" || path === "/admin/") {
      return request.method === "GET" ? adminPage(base) : new Response("Method not allowed", { status: 405 });
    }
    if (path.startsWith("/admin/")) return handleAdmin(request, env, path);
    if (path === "/") return Response.redirect(url.origin + base + "/join", 302);
    return new Response("Not found", { status: 404 });
  },
};
