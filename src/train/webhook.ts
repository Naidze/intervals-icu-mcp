// Intervals.icu webhooks: a ride or strength session is picked up within a minute or two of uploading (marked done, the RPE
// question appears on Today, and the plan adapts) instead of at the next morning run.
//
// Setup (once): create an app at intervals.icu/oauth/apply, then under Settings → Manage App set the webhook
// URL to <base>/webhook and turn on activity events (ACTIVITY_UPLOADED, ACTIVITY_ANALYZED). For the webhook
// authorization header, make up a long random string and enter it as "Bearer <string>". Add the client id,
// client secret and that string to the Worker as INTERVALS_CLIENT_ID, INTERVALS_CLIENT_SECRET and INTERVALS_WEBHOOK_SECRET, then press
// "Connect" in /train/settings so your account authorises the app (webhooks are only sent for athletes who did).

import { SCOPES, athleteKey, saveMemberToken } from "../intervals/oauth.js";
import { timingSafeEqual } from "../util.js";
import { athleteInfo, getOwner } from "./owner.js";
import { listRiders, riderEnv, riderRecord, withClaudeKey } from "./rider.js";
import { runAndTell } from "./notify.js";
import { tellAfter } from "./reminders.js";
import type { Day, Env } from "../types.js";

const AUTHORIZE = "https://intervals.icu/oauth/authorize";
const TOKEN = "https://intervals.icu/api/oauth/token";
const ACTIVITY_EVENTS = new Set(["ACTIVITY_UPLOADED", "ACTIVITY_ANALYZED", "ACTIVITY_UPDATED"]);
const STATE_KEY = "train:webhook:state";
const LINK_KEY = "train:webhook:link";

export const webhookReady = (env: Env) => !!(env.INTERVALS_WEBHOOK_SECRET && env.INTERVALS_CLIENT_ID && env.INTERVALS_CLIENT_SECRET);
export const webhookLink = (env: Env) => env.USERS.get<any>(LINK_KEY, "json");

// POST <base>/webhook from Intervals.icu. Public: the secret in the body is the check. Always answers 200
// for a valid secret (Intervals.icu retries anything else), even when the event isn't ours.
// With exec (the Worker's ctx), it answers at once and updates the plan after the answer (waitUntil), so
// Intervals.icu never waits on the AI coach.
export async function handleWebhook(request: Request, env: Env, today: (tz?: string) => Day, exec: any = null) {
  if (!env.INTERVALS_WEBHOOK_SECRET) return new Response("Not configured", { status: 404 });
  let body;
  try {
    body = await request.json<any>();
  } catch {
    return new Response("Bad request", { status: 400 });
  }
  // Either the "secret" Intervals.icu puts in the body, or the webhook authorization header set on Manage App
  // ("Bearer <secret>" or just the secret).
  const auth = String(request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const ok = (v: string) => !!v && timingSafeEqual(String(v), env.INTERVALS_WEBHOOK_SECRET);
  if (!ok(body?.secret) && !ok(auth)) return new Response("Forbidden", { status: 403 });
  const owner = await getOwner(env);
  const link = await webhookLink(env);
  const riders = await listRiders(env);
  // Whose plan each event is for: the owner's, or an approved rider's (their data is under their athlete id).
  const jobs = new Map();
  // Whose activity has been analysed (its score and best powers are known): the message about it, see reminders.ts.
  const analyzed = new Set<string>();
  for (const e of body.events || []) {
    if (!ACTIVITY_EVENTS.has(e?.type)) continue;
    const id = String(e.athlete_id);
    if (owner && (id === String(link?.athleteId) || id === String(owner.athleteId))) {
      jobs.set("", owner);
      if (e.type === "ACTIVITY_ANALYZED") analyzed.add("");
    } else {
      const key = athleteKey(e.athlete_id);
      if (riders[key!]?.approved && !jobs.has(key)) {
        const rec = await riderRecord(env, key);
        if (rec) jobs.set(key, rec);
      }
      if (jobs.has(key) && e.type === "ACTIVITY_ANALYZED") analyzed.add(key!);
    }
  }
  if (!jobs.size) return Response.json({ ok: true, used: 0 });
  const job = (async () => {
    // "Last event" in Settings: at most once an hour (each upload sends two or three events).
    if (jobs.has("")) {
      const last = Date.parse((await env.USERS.get("train:webhook:last").catch(() => null)) || "") || 0;
      if (Date.now() - last > 3600e3) await env.USERS.put("train:webhook:last", new Date().toISOString()).catch(() => null);
    }
    for (const [riderId, rec] of jobs) {
      try {
        const { env: renv } = await withClaudeKey(env, riderEnv(env, riderId), riderId, rec);
        const athlete = await athleteInfo(renv, rec).catch(() => null);
        const day = today(athlete?.timezone);
        const plan = await runAndTell(renv, rec, day, athlete?.timezone, { force: true, athlete });
        if (analyzed.has(riderId)) await tellAfter(renv, rec, day, plan, athlete?.timezone);
      } catch {
        // The morning run catches up; don't make Intervals.icu retry.
      }
    }
  })();
  if (exec?.waitUntil) exec.waitUntil(job);
  else await job;
  return Response.json({ ok: true, used: jobs.size });
}

// Settings → Connect: send the owner to Intervals.icu to authorise the app. It asks for the same scopes as
// "Connect Intervals.icu" on /join: authorising again replaces the athlete's token, so the member token must keep working.
export async function connectStart(env: Env, redirectUri: string) {
  const state = crypto.randomUUID();
  await env.USERS.put(STATE_KEY, state, { expirationTtl: 900 });
  const q = new URLSearchParams({ client_id: env.INTERVALS_CLIENT_ID!, redirect_uri: redirectUri, scope: SCOPES, state });
  return new Response(null, { status: 302, headers: { location: `${AUTHORIZE}?${q}` } });
}

// Back from Intervals.icu: check the state, swap the code for a token (that completes the authorisation)
// and remember which athlete it is. If the athlete is a member, the new token replaces their stored one.
export async function connectCallback(env: Env, url: any, redirectUri: string) {
  const want = await env.USERS.get(STATE_KEY);
  await env.USERS.delete(STATE_KEY);
  if (url.searchParams.get("error")) return { error: "Intervals.icu didn't authorise the app." };
  if (!want || url.searchParams.get("state") !== want) return { error: "That sign-in link expired. Try Connect again." };
  const res = await fetch(TOKEN, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env.INTERVALS_CLIENT_ID!,
      client_secret: env.INTERVALS_CLIENT_SECRET!,
      code: url.searchParams.get("code") || "",
      redirect_uri: redirectUri,
    }),
  });
  const data = await res.json<any>().catch(() => null);
  if (!res.ok || !data) return { error: `Intervals.icu said no (${res.status}).` };
  const athleteId = data.athlete?.id || data.athlete_id || null;
  await env.USERS.put(LINK_KEY, JSON.stringify({ athleteId, at: new Date().toISOString() }));
  if (athleteId && data.access_token) await saveMemberToken(env, athleteKey(athleteId), data.access_token, data.scope || "");
  return { ok: true };
}
