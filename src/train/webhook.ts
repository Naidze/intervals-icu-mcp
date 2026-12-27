// Intervals.icu webhooks: a ride or strength session is picked up within a minute or two of uploading (marked done, the RPE
// question appears on Today, and the plan adapts) instead of at the next morning run.
// Wellness data does the same for the night: once sleep or HRV is in, the plan is updated and the morning message goes.
//
// Setup (once): create an app at intervals.icu/oauth/apply, then under Settings → Manage App set the webhook
// URL to <base>/webhook and turn on activity events (ACTIVITY_UPLOADED, ACTIVITY_ANALYZED) and WELLNESS_UPDATED. For the webhook
// authorization header, make up a long random string and enter it as "Bearer <string>". Add the client id,
// client secret and that string to the Worker as INTERVALS_CLIENT_ID, INTERVALS_CLIENT_SECRET and INTERVALS_WEBHOOK_SECRET, then press
// "Connect" in /train/settings so your account authorises the app (webhooks are only sent for athletes who did).

import { report } from "./alerts.js";
import { SCOPES, athleteKey } from "../intervals/oauth.js";
import { timingSafeEqual } from "../util.js";
import { tokenRenewed } from "./account.js";
import { athleteInfo, getOwner } from "./owner.js";
import { listRiders, riderEnv, riderRecord, withClaudeKey } from "./rider.js";
import { mayUseData } from "./consent.js";
import { runAndTell } from "./notify.js";
import { checkRides } from "./daily.js";
import { loadPush } from "./push.js";
import { sessionAt } from "./manage.js";
import { tellAfter, tellNight } from "./reminders.js";
import { loadPlan } from "./sync.js";
import type { Day, Env } from "../types.js";

const AUTHORIZE = "https://intervals.icu/oauth/authorize";
const TOKEN = "https://intervals.icu/api/oauth/token";
const ACTIVITY_EVENTS = new Set(["ACTIVITY_UPLOADED", "ACTIVITY_ANALYZED", "ACTIVITY_UPDATED"]);
// Cloudflare stops work done after the answer (waitUntil) 30 s after it. Everything here has to fit in that, a slow AI
// coach included: the plan update gets what's left of WORK_MS, and isn't started with less than MIN_RUN_MS.
const WORK_MS = 27000;
const MIN_RUN_MS = 8000;
const AGAIN_MS = 4000;
const NIGHT_BUDGET_MS = 18000; // the message comes after the plan update, so this one ends well before WORK_MS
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
  // Whose activity is new or analysed again: the message about it, see reminders.ts. A new one may bring only
  // ACTIVITY_UPLOADED ("New activity uploaded"; ACTIVITY_ANALYZED is "Existing activity re-analyzed"), so either will
  // do. Nothing is sent twice.
  const fresh = new Set<string>();
  const nights = new Map<string, any>(); // whose wellness data is new
  for (const e of body.events || []) {
    if (e?.type === "WELLNESS_UPDATED") {
      const id = String(e.athlete_id), key = athleteKey(e.athlete_id);
      if (owner && (id === String(link?.athleteId) || id === String(owner.athleteId))) nights.set("", owner);
      else if (riders[key!]?.approved && !nights.has(key!)) {
        const rec = await riderRecord(env, key);
        if (rec && mayUseData(rec)) nights.set(key!, rec);
      }
      continue;
    }
    if (!ACTIVITY_EVENTS.has(e?.type)) continue;
    const id = String(e.athlete_id);
    if (owner && (id === String(link?.athleteId) || id === String(owner.athleteId))) {
      jobs.set("", owner);
      if (e.type !== "ACTIVITY_UPDATED") fresh.add("");
    } else {
      const key = athleteKey(e.athlete_id);
      if (riders[key!]?.approved && !jobs.has(key)) {
        const rec = await riderRecord(env, key);
        if (rec && mayUseData(rec)) jobs.set(key, rec);
      }
      if (jobs.has(key) && e.type !== "ACTIVITY_UPDATED") fresh.add(key!);
    }
  }
  const used = new Set([...jobs.keys(), ...nights.keys()]).size;
  if (!used) return Response.json({ ok: true, used });
  const end = Date.now() + WORK_MS;
  const job = (async () => {
    // "Last event" in Settings: at most once an hour (each upload sends two or three events).
    if (jobs.has("")) {
      const last = Date.parse((await env.USERS.get("train:webhook:last").catch(() => null)) || "") || 0;
      if (Date.now() - last > 3600e3) await env.USERS.put("train:webhook:last", new Date().toISOString()).catch(() => null);
    }
    // The messages first, from a quick look at the activities; the AI coach's update of the plan can take longer than
    // there is time for, and a message after it would then never go out.
    const runs: (() => Promise<unknown>)[] = [];
    for (const [riderId, rec] of jobs) {
      try {
        const renv = riderEnv(env, riderId);
        const athlete = await athleteInfo(renv, rec).catch(() => null);
        const day = today(athlete?.timezone), tz = athlete?.timezone;
        runs.push(async () => runAndTell((await withClaudeKey(env, renv, riderId, rec)).env, rec, day, tz, { force: true, athlete, budgetMs: end - Date.now() }));
        if (!fresh.has(riderId) || !(await loadPush(renv)).subs.length) continue;
        const look = async () => {
          const saved = await loadPlan(renv);
          return saved && (await checkRides(renv, rec, day, saved, athlete?.ftp, true));
        };
        let plan = await look();
        // Its load or score isn't there yet: once more in a moment, then the message goes with what there is.
        const s = plan && sessionAt(plan, day);
        if (s?.status === "done" && (!s.actual?.load || s.actual.score == null)) {
          await new Promise((ok) => setTimeout(ok, AGAIN_MS));
          plan = await look();
        }
        const sent = await tellAfter(renv, rec, day, plan, tz);
        console.log(`new activity: ${sent ? "message sent" : "no message to send"}`);
      } catch (e: any) {
        await report(env, "The message about a new activity", e);
      }
    }
    for (const [riderId, rec] of nights) {
      const budgetMs = Math.min(NIGHT_BUDGET_MS, end - Date.now() - 4000);
      if (budgetMs < MIN_RUN_MS) break;
      try {
        const renv = riderEnv(env, riderId);
        const athlete = await athleteInfo(renv, rec).catch(() => null);
        const { env: kenv } = await withClaudeKey(env, renv, riderId, rec);
        if (await tellNight(kenv, rec, today(athlete?.timezone), athlete?.timezone, { athlete, budgetMs })) console.log("last night's data is in: plan updated");
      } catch (e: any) {
        await report(env, "Updating a plan after the night", e);
      }
    }
    // The next event, the morning run or a visit to Today catches up on what doesn't fit; don't make Intervals.icu retry.
    for (const run of runs) {
      if (end - Date.now() < MIN_RUN_MS) break;
      await run().catch((e) => report(env, "Updating a plan after an activity", e));
    }
  })();
  if (exec?.waitUntil) exec.waitUntil(job);
  else await job;
  return Response.json({ ok: true, used });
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
// and remember which athlete it is. The new token replaces the stored ones.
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
    signal: AbortSignal.timeout(20000),
  }).catch(() => null);
  if (!res) return { error: "Couldn't reach Intervals.icu. Try again in a minute." };
  const data = await res.json<any>().catch(() => null);
  if (!res.ok || !data) return { error: `Intervals.icu said no (${res.status}).` };
  const athleteId = data.athlete?.id || data.athlete_id || null;
  await env.USERS.put(LINK_KEY, JSON.stringify({ athleteId, at: new Date().toISOString() }));
  if (athleteId && data.access_token) await tokenRenewed(env, athleteKey(athleteId), data.access_token, data.scope || "");
  return { ok: true };
}
