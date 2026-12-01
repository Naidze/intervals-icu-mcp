// /train: the owner's personal training coach. Router and pages.

import { pwaResponse } from "./pwa.js";
import { privacyPage } from "../pages/privacy.js";
import { BASE_PATH } from "../config.js";
import { intervals } from "../intervals/api.js";
import { DATE_RE, addDays, escapeHtml } from "../util.js";
import { checkToken, endSession, isSignedIn, sameOrigin, startSession } from "./auth.js";
import { longDur, powerGraph, stepRows, summaryLine, zoneLegend } from "./graph.js";
import { trainPage } from "./layout.js";
import { athleteInfo, getOwner, ownerChoices, setOwner } from "./owner.js";
import { changeThisWeek, changeWeek, thisWeekPage, createPlan, dayLabel, weekPage, endPlan, homeWithPlan, newPlanPage, noPlanHome, planPage, setAiDaily, syncNow } from "./planpages.js";
import { coachPage, coachPost, coachReply } from "./coachpage.js";
import { hasCoachAI } from "./gemini.js";
import { dayAction, dayPage, progressPage } from "./daypages.js";
import { RUN_BUDGET_MS, aiRetryDue, checkRides, noteStale, renewNote, getCheckin, getLiftTrace, getRideTrace, putCheckin, recordRpe, refreshReadiness, runDaily } from "./daily.js";
import { loadPlan } from "./sync.js";
import { allSessions, weekOf } from "./plan.js";
import { connectCallback, connectStart, handleWebhook, webhookLink, webhookReady } from "./webhook.js";
import { CATEGORIES, WORKOUTS, toIntervalsText, workoutById } from "./workouts.js";

const redirect = (to, headers = {}) => new Response(null, { status: 303, headers: { location: to, ...headers } });
const esc = escapeHtml;

export const localDay = (tz, d = new Date()) => {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  } catch {
    return d.toISOString().slice(0, 10);
  }
};

export async function handleTrain(request, env, base, path, exec = null) {
  const url = new URL(request.url);
  const method = request.method;

  const app = pwaResponse(base, path, method); // home-screen app files, no sign-in needed
  if (app) return app;

  if (path === "/privacy" && method === "GET") return privacyPage(BASE_PATH); // public, linked from the Intervals.icu app

  // Intervals.icu webhook: public, checked by its shared secret (before the same-origin and sign-in checks).
  if (path === "/webhook" && method === "POST") return handleWebhook(request, env, (tz) => localDay(tz), exec);

  if (method === "POST" && !sameOrigin(request)) return new Response("Forbidden", { status: 403 });

  if (path === "/login" && method === "POST") {
    const form = await request.formData();
    if (!checkToken(form.get("token"), env)) return loginPage(base, "That token doesn't match.", 401);
    return redirect(base + "/", { "set-cookie": await startSession(env, base) });
  }

  if (!(await isSignedIn(request, env))) {
    if (method !== "GET") return new Response("Sign in first", { status: 401 });
    return loginPage(base);
  }

  if (path === "/logout" && method === "POST") return redirect(base + "/", { "set-cookie": await endSession(request, env, base) });

  const owner = await getOwner(env);
  let athlete = null;
  if (owner) athlete = await athleteInfo(env, owner).catch(() => null);
  const ctx = { env, base, url, owner, athlete, ftp: athlete?.ftp || null };

  const today = localDay(athlete?.timezone);
  const res = await signedIn(request, env, base, path, exec, { url, method, owner, athlete, ctx, today });
  // A change from the coach chat, a day page or the week pages leaves today's coach note out of date: it's
  // written again in the background (renewNote does nothing when the note still fits the plan).
  if (method === "POST" && owner && exec?.waitUntil && !NO_RENEW.has(path)) exec.waitUntil(renewNote(env, today, athlete).catch(() => null));
  return res;
}

// These run the daily update themselves (which writes the note), or don't touch the plan.
const NO_RENEW = new Set(["/refresh", "/checkin", "/plan", "/logout"]);

async function signedIn(request, env, base, path, exec, { url, method, owner, athlete, ctx, today }) {
  if (path === "/" && method === "GET") {
    // First visit of the day adapts the plan (the cron job usually got there first).
    const plan = owner ? await runDaily(env, owner, today, { athlete, budgetMs: RUN_BUDGET_MS }).catch(() => loadPlan(env)) : await loadPlan(env);
    // The AI coach couldn't answer earlier today: ask again in the background (the page doesn't wait).
    if (owner && exec?.waitUntil && aiRetryDue(plan, today)) exec.waitUntil(runDaily(env, owner, today, { force: true, athlete, budgetMs: RUN_BUDGET_MS }).catch((e) => console.log("AI retry failed:", String(e?.message || e))));
    // The note no longer fits the plan (changed since it was written): write it again in the background.
    else if (owner && exec?.waitUntil && noteStale(plan, today)) exec.waitUntil(renewNote(env, today, athlete).catch(() => null));
    const trace = plan && allSessions(plan).some((x) => x.date === today && x.status === "done") ? await getRideTrace(env, today) : null;
    const liftTrace = plan?.lifts?.[today] ? await getLiftTrace(env, today) : null;
    return plan ? homeWithPlan({ ...ctx, trace, liftTrace }, plan, today) : noPlanHome(base, athlete, ctx.ftp, owner ? "" : needOwner(base));
  }
  if (path === "/plan" && method === "GET") {
    const plan = await checkRides(env, owner, today, await loadPlan(env), athlete?.ftp).catch(() => loadPlan(env));
    return plan ? planPage(ctx, plan, today) : redirect(base + "/plan/new");
  }
  if (path === "/plan/new" && method === "GET") return newPlanPage(base, today, "", null, await loadPlan(env), hasCoachAI(env));
  if (path === "/plan/week" && method === "GET") {
    const plan = await loadPlan(env);
    return plan ? weekPage(base, plan) : redirect(base + "/plan/new");
  }
  if (path === "/plan/week" && method === "POST") return changeWeek(ctx, await request.formData(), today);
  if (path === "/plan/thisweek" && method === "GET") {
    const plan = await loadPlan(env);
    return plan && weekOf(plan, today) ? thisWeekPage(base, plan, today) : redirect(base + (plan ? "/plan" : "/plan/new"));
  }
  if (path === "/plan/thisweek" && method === "POST") return changeThisWeek(ctx, await request.formData(), today);
  if (path === "/plan/daily" && method === "POST") return setAiDaily(ctx, await request.formData(), today);
  if (path === "/plan" && method === "POST") return createPlan(ctx, await request.formData(), today);
  // Refresh today's readiness, adjustments and note (new sleep or HRV data synced after the morning run).
  // The new readiness is worked out and shown straight away; the adjustments and the coach's note follow after
  // the answer (waitUntil), so a slow AI never holds the page. Today checks /refresh/status, then reloads.
  if (path === "/refresh" && method === "POST") {
    if (!owner) return redirect(base + "/");
    const since = Date.now();
    if (exec?.waitUntil) await refreshReadiness(env, owner, today).catch(() => null);
    const job = runDaily(env, owner, today, { force: true, fresh: true, athlete, budgetMs: RUN_BUDGET_MS }).catch((e) => console.log("refresh failed:", String(e?.message || e)));
    if (exec?.waitUntil) {
      exec.waitUntil(job);
      return redirect(`${base}/?refreshing=${since}`);
    }
    await job;
    return redirect(base + "/?refreshed=1");
  }
  if (path === "/refresh/status" && method === "GET") {
    const plan = await loadPlan(env);
    const since = Number(url.searchParams.get("since") || 0);
    const at = Date.parse(plan?.readiness?.at || "") || 0;
    return Response.json({ done: at >= since && !plan?.readiness?.pending }, { headers: { "cache-control": "no-store" } });
  }
  if (path === "/checkin" && method === "POST") {
    const form = await request.formData();
    const feel = Number(form.get("feel"));
    const prev = (await getCheckin(env, today)) || {};
    await putCheckin(env, today, { feel: feel >= 1 && feel <= 5 ? feel : prev.feel || null, sick: form.get("sick") === "1", at: new Date().toISOString() });
    if (owner) await runDaily(env, owner, today, { force: true, athlete, budgetMs: RUN_BUDGET_MS }).catch(() => null);
    return redirect(base + "/");
  }
  if (path === "/rpe" && method === "POST") {
    const form = await request.formData();
    const rpe = Number(form.get("rpe")), date = String(form.get("date") || "");
    if (DATE_RE.test(date) && rpe >= 1 && rpe <= 10) await recordRpe(env, owner, date, rpe, today);
    return redirect(base + "/");
  }
  const dm = path.match(/^\/day\/(\d{4}-\d{2}-\d{2})$/);
  if (dm) {
    const plan = await loadPlan(env);
    if (!plan) return redirect(base + "/plan/new");
    if (method === "GET") return dayPage({ ...ctx, trace: await getRideTrace(env, dm[1]), liftTrace: plan.lifts?.[dm[1]] ? await getLiftTrace(env, dm[1]) : null }, plan, dm[1], today);
    if (method === "POST") return dayAction(ctx, dm[1], await request.formData(), today);
  }
  if (path === "/plan/put" && method === "POST") {
    const form = await request.formData();
    const date = String(form.get("date") || "");
    if (!DATE_RE.test(date)) return redirect(base + "/plan");
    return dayAction(ctx, date, form, today);
  }
  if (path === "/coach" && method === "GET") return coachPage(ctx, await loadPlan(env), today);
  if (path === "/coach/reply" && method === "GET") return coachReply(env, url.searchParams.get("cid"));
  if (path === "/coach" && method === "POST") return coachPost(ctx, await request.formData(), today, (request.headers.get("accept") || "").includes("application/json"));
  if (path === "/progress" && method === "GET") {
    const plan = await checkRides(env, owner, today, await loadPlan(env), athlete?.ftp).catch(() => loadPlan(env));
    return plan ? progressPage(ctx, plan, today) : redirect(base + "/plan/new");
  }
  if (path === "/plan/sync" && method === "POST") return syncNow(ctx, today);
  if (path === "/plan/end" && method === "POST") return endPlan(ctx, today);
  if (path === "/workouts" && method === "GET") return libraryPage(ctx);
  const wm = path.match(/^\/workouts\/([a-z0-9-]+)(\/send)?$/);
  if (wm) {
    const w = workoutById(wm[1]);
    if (!w) return trainPage(base, "Not found", `<h1>Workout not found</h1><p class="sub"><a href="${base}/workouts">Back to workouts</a></p>`, { active: "/workouts", status: 404 });
    if (!wm[2] && method === "GET") return workoutPage(ctx, w, "", await loadPlan(env));
    if (wm[2] && method === "POST") return sendWorkout(ctx, w, await request.formData());
  }
  if (path === "/settings" && method === "GET") return settingsPage(ctx);
  if (path === "/settings/connect" && method === "GET" && webhookReady(env)) return connectStart(env, url.origin + base + "/settings/connected");
  if (path === "/settings/connected" && method === "GET" && webhookReady(env)) {
    const res = await connectCallback(env, url, url.origin + base + "/settings/connected");
    return redirect(`${base}/settings?${res.error ? "hookerr=" + encodeURIComponent(res.error) : "hooked=1"}`);
  }
  if (path === "/settings" && method === "POST") {
    const form = await request.formData();
    const ok = await setOwner(env, String(form.get("owner") || ""));
    return redirect(`${base}/settings?${ok ? "saved=1" : "err=1"}`);
  }
  return new Response("Not found", { status: 404 });
}

function loginPage(base, err = "", status = 200) {
  return trainPage(
    base,
    "Sign in",
    `<div class="login"><h1>Watts Next</h1><p class="sub">Your personal training plan. Sign in with your admin token; you'll stay signed in on this device.</p>
<form class="card" method="post" action="${base}/login"><label for="t">Admin token</label><input id="t" name="token" type="password" autocomplete="current-password" required autofocus>
${err ? `<p class="err">${esc(err)}</p>` : ""}<div style="margin-top:14px"><button type="submit">Sign in</button></div></form></div>`,
    { status }
  );
}

const needOwner = (base) =>
  `<div class="flash">Pick which Intervals.icu account to train with in <a href="${base}/settings">Settings</a>.</div>`;

const LENGTHS = [
  ["short", "Under 50 min", 0, 50],
  ["medium", "50-75 min", 50, 76],
  ["long", "75-120 min", 76, 121],
  ["xl", "Over 2 h", 121, 1e9],
];

function libraryPage({ base, url, owner, ftp }) {
  const c = url.searchParams.get("c") || "";
  const cat = CATEGORIES.find((x) => x.id === c);
  const len = LENGTHS.find((x) => x[0] === url.searchParams.get("d"));
  const forDay = DATE_RE.test(url.searchParams.get("for") || "") ? url.searchParams.get("for") : "";
  const list = WORKOUTS.filter((w) => (!cat || w.cat === cat.id) && (!len || (w.duration / 60 >= len[2] && w.duration / 60 < len[3]))).sort(
    (a, b) => (cat ? a.level - b.level || a.duration - b.duration : 0)
  );
  const q = (cc, dd) => {
    const p = new URLSearchParams();
    if (cc) p.set("c", cc);
    if (dd) p.set("d", dd);
    if (forDay) p.set("for", forDay);
    const t = p.toString();
    return `${base}/workouts${t ? "?" + t : ""}`;
  };
  const chips = [`<a href="${q("", len?.[0])}"${cat ? "" : ' class="on"'}>All</a>`]
    .concat(CATEGORIES.map((x) => `<a href="${q(x.id, len?.[0])}"${cat === x ? ' class="on"' : ""}>${x.name}</a>`))
    .join("");
  const lens = [`<a href="${q(cat?.id, "")}"${len ? "" : ' class="on"'}>Any length</a>`]
    .concat(LENGTHS.map((x) => `<a href="${q(cat?.id, x[0])}"${len === x ? ' class="on"' : ""}>${x[1]}</a>`))
    .join("");
  const cards = list
    .map(
      (w) => `<a class="wk" href="${base}/workouts/${w.id}${forDay ? "?for=" + forDay : ""}"><h3>${esc(w.name)}</h3>
<div class="meta">${longDur(w.duration)} · ${w.tss} TSS · level ${w.level}</div>${powerGraph(w.steps, ftp, { compact: true })}</a>`
    )
    .join("");
  return trainPage(
    base,
    "Workouts",
    `${owner ? "" : needOwner(base)}<h1>Workouts</h1><p class="sub">${cat ? esc(cat.blurb) : `${WORKOUTS.length} structured workouts, from easy spins to sprints. Power is in % of your FTP.`}</p>
${forDay ? `<div class="flash">Pick a workout for ${dayLabel(forDay)}.</div>` : ""}<div class="chips">${chips}</div><div class="chips small">${lens}</div><p class="note">${list.length} workout${list.length === 1 ? "" : "s"}</p><div class="grid">${cards || `<p class="note">Nothing matches. Try another length.</p>`}</div>`,
    { active: "/workouts" }
  );
}

function workoutPage({ base, url, owner, athlete, ftp }, w, msg = "", plan = null) {
  const sent = url.searchParams.get("sent");
  const flash = msg
    ? `<div class="flash err">${esc(msg)}</div>`
    : sent && DATE_RE.test(sent)
      ? `<div class="flash ok">Added to your Intervals.icu calendar on ${dayLabel(sent)}.</div>`
      : "";
  const cat = CATEGORIES.find((c) => c.id === w.cat);
  const today = localDay(athlete?.timezone);
  return trainPage(
    base,
    w.name,
    `<a class="back" href="${base}/workouts?c=${w.cat}">← ${esc(cat.name)}</a>${flash}
<div class="card"><div class="ghead"><h2>${esc(w.name)}</h2><span>${esc(summaryLine(w, ftp))}</span></div>
${powerGraph(w.steps, ftp)}${zoneLegend(w.steps)}
<div class="stats"><div><b>${longDur(w.duration)}</b><span>Duration</span></div><div><b>${w.tss}</b><span>Target TSS</span></div><div><b>${w.if.toFixed(2)}</b><span>Intensity</span></div><div><b>${w.level}/10</b><span>Level</span></div></div>
<p class="note" style="font-size:15px;color:var(--ink)">${esc(w.about)}</p>
${stepRows(w.steps, ftp)}</div>
${
  plan
    ? (() => {
        const forDay = DATE_RE.test(url.searchParams.get("for") || "") ? url.searchParams.get("for") : today;
        return `<h2>Put on my plan</h2><form class="card row" method="post" action="${base}/plan/put"><input type="hidden" name="action" value="set"><input type="hidden" name="workout" value="${w.id}"><div class="grow"><label for="pd">Day</label><input id="pd" type="date" name="date" value="${forDay}" min="${today}" max="${plan.goal.date}" required></div><button type="submit">Use this workout</button></form>
<p class="note">Replaces that day's ride in your plan (or adds one on a rest day) and updates your calendar.</p>`;
      })()
    : ""
}
<h2>${plan ? "Or just add it to your calendar" : "Add to your calendar"}</h2>
${
  owner
    ? `<form class="card row" method="post" action="${base}/workouts/${w.id}/send"><div class="grow"><label for="d">Date</label><input id="d" type="date" name="date" value="${today}" min="${addDays(today, -1)}" required></div><button type="submit">Send to Intervals.icu</button></form>
<p class="note">It syncs on from Intervals.icu to Zwift, Garmin or Wahoo if you connected them there. Sending it again for the same day replaces it.</p>`
    : needOwner(base)
}`,
    { active: "/workouts", status: msg ? 502 : 200 }
  );
}

async function sendWorkout(ctx, w, form) {
  const { base, owner } = ctx;
  const date = String(form.get("date") || "");
  if (!owner) return redirect(base + "/settings");
  if (!DATE_RE.test(date)) return workoutPage(ctx, w, "Pick a date.");
  const event = {
    category: "WORKOUT",
    start_date_local: `${date}T00:00:00`,
    type: "Ride",
    name: w.name,
    description: `${w.about}\n\n${toIntervalsText(w.steps)}`,
    external_id: `train-${date}-${w.id}`,
  };
  try {
    await intervals(owner.apiKey, "/athlete/0/events/bulk?upsert=true", { method: "POST", body: JSON.stringify([event]) });
  } catch (e) {
    return workoutPage(ctx, w, "Intervals.icu didn't accept it: " + e.message);
  }
  return redirect(`${base}/workouts/${w.id}?sent=${date}`);
}

async function settingsPage({ env, base, url, owner, athlete }) {
  const choices = await ownerChoices(env);
  const current = owner ? (owner.legacy ? "owner" : String(owner.athleteId)) : "";
  const flash = url.searchParams.get("saved")
    ? `<div class="flash ok">Saved.</div>`
    : url.searchParams.get("err")
      ? `<div class="flash err">That account isn't a member any more.</div>`
      : "";
  return trainPage(
    base,
    "Settings",
    `${flash}<h1>Settings</h1><p class="sub">Only you can open these pages.</p>
<h2>Intervals.icu account</h2>
<form class="card" method="post" action="${base}/settings"><label for="o">Train with</label>
${
  choices.length
    ? `<select id="o" name="owner">${choices.map((c) => `<option value="${esc(c.sub)}"${c.sub === current ? " selected" : ""}>${esc(c.name)}</option>`).join("")}</select>
<p class="note">Workouts go to this account's calendar, and FTP${owner?.garminKey ? ", recovery and Garmin data" : " and recovery data"} come from it.${athlete?.ftp ? ` Current FTP: ${athlete.ftp} W.` : ""}</p>
<div style="margin-top:12px"><button type="submit">Save</button></div>`
    : `<p class="note">No members yet. Join at the connector's join page first.</p>`
}</form>
<h2>Instant updates</h2>${await hookCard(env, base, url)}
<h2>Session</h2>
<form class="card row" method="post" action="${base}/logout"><div class="grow note" style="margin:0">You stay signed in on this device for 90 days.</div><button class="ghost" type="submit">Sign out</button></form>`,
    { active: "/settings" }
  );
}

// Intervals.icu webhook status and setup steps.
async function hookCard(env, base, url) {
  const err = url.searchParams.get("hookerr");
  const flash = err ? `<p class="err">${esc(err)}</p>` : url.searchParams.get("hooked") ? `<p class="note" style="color:var(--accent)">Connected.</p>` : "";
  if (!webhookReady(env)) {
    return `<div class="card"><p class="note" style="margin-top:0">Rides are picked up at the morning runs, when you open Today or check in. To pick them up within a minute or two of uploading:</p>
<ol class="note"><li>Create an app at <a href="https://intervals.icu/oauth/apply" rel="noopener">intervals.icu/oauth/apply</a> and wait for it to be approved.</li>
<li>In Intervals.icu Settings, find the app and press Manage App. Add the redirect URL <code>${esc(url.origin + base)}/settings/connected</code> and the webhook URL <code>${esc(url.origin + base)}/webhook</code> ticking ACTIVITY_UPLOADED and ACTIVITY_ANALYZED. For the webhook authorization header, make up a long random string and enter <code>Bearer &lt;string&gt;</code>.</li>
<li>In Cloudflare, add the secrets <code>INTERVALS_CLIENT_ID</code> and <code>INTERVALS_CLIENT_SECRET</code> from that page, and <code>INTERVALS_WEBHOOK_SECRET</code> set to the same random string.</li>
<li>Come back here and press Connect.</li></ol></div>`;
  }
  const link = await webhookLink(env);
  const last = await env.USERS.get("train:webhook:last");
  return `<div class="card row">${flash}<div class="grow note" style="margin:0">${
    link ? `Connected. New rides are picked up within a minute or two of uploading.${last ? ` Last update ${esc(last.slice(0, 16).replace("T", " "))} UTC.` : ""}` : "Set up in Cloudflare. Connect your Intervals.icu account so it sends new rides here."
  }</div><a class="btn${link ? " ghost" : ""}" href="${base}/settings/connect">${link ? "Reconnect" : "Connect"}</a></div>`;
}

// Cron trigger: adapt the plan each morning and keep the next 14 days on the calendar.
export async function scheduledTrain(env) {
  const owner = await getOwner(env);
  if (!owner) return;
  const athlete = await athleteInfo(env, owner).catch(() => null);
  await runDaily(env, owner, localDay(athlete?.timezone), { force: true, athlete });
}
