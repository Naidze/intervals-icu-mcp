// /train: the owner's personal training coach. Router and pages.

import { pwaResponse } from "./pwa.js";
import { privacyPage } from "../pages/privacy.js";
import { BASE_PATH } from "../config.js";
import { intervals } from "../intervals/api.js";
import { DATE_RE, addDays, escapeHtml } from "../util.js";
import { checkToken, endSession, getSession, sameOrigin, startSession } from "./auth.js";
import { riderRecord, takeAI, approveRider, approvedCount, deleteRiderData, listRiders, maxRiders, removeRider, riderEnv, touchRider } from "./rider.js";
import { callbackUri, intervalsOAuthReady, startIntervalsSignIn } from "../intervals/oauth.js";
import { longDur, powerGraph, stepRows, summaryLine, zoneLegend } from "./graph.js";
import { actionList, trainPage } from "./layout.js";
import { athleteInfo, getOwner, ownerChoices, riderFor, runHrZones, setMyHrZones, setMyPace, setOwner, setRunBy, thresholds, validZones } from "./owner.js";
import { RACES, SPORTS, bpmRange, fmtPace, hrZoneFor, paceAt, parsePace, parseTime, sportOf, thresholdFromRace, unitsOf } from "./sport.js";
import { changeThisWeek, changeWeek, thisWeekPage, createPlan, dayLabel, weekPage, endPlan, homeWithPlan, newPlanPage, noPlanHome, planPage, setAiDaily, syncNow } from "./planpages.js";
import { coachPage, coachPost, coachReply } from "./coachpage.js";
import { hasCoachAI, withTimeout } from "./gemini.js";
import { garminSnapshot, getSnapshot, getTE, putSnapshot } from "./garminready.js";
import { applyThresholds, getThrSkip, skipThresholds } from "./garminthr.js";
import { readinessPage } from "./readypage.js";
import { usageCard, workersAIUsage } from "./aiusage.js";
import { dayAction, dayPage, progressPage } from "./daypages.js";
import { RUN_BUDGET_MS, aiRetryDue, checkRides, dailyDue, ridesCheckDue, ridesSig, noteStale, renewNote, getCheckin, getLiftTraces, getRideTrace, putCheckin, recordRpe, refreshReadiness, runDaily } from "./daily.js";
import { loadPlan, removeFutureEvents, savePlan } from "./sync.js";
import { allSessions, weekOf } from "./plan.js";
import { connectCallback, connectStart, handleWebhook, webhookLink, webhookReady } from "./webhook.js";
import { categoriesFor, flatten, libraryFor, toIntervalsText, workoutById } from "./workouts.js";
import { garminExchange } from "../garmin/api.js";
import { garminFor, setGarminKey } from "../users.js";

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
    if (!checkToken(form.get("token"), env)) return loginPage(base, env, TOKEN_ERR, 401);
    return redirect(base + "/", { "set-cookie": await startSession(env, base) });
  }
  // "Sign in with Intervals.icu": the callback is the connector's (<BASE_PATH>/intervals/callback, the redirect URL
  // registered on the app), which signs the rider in here, see wattsSignIn.
  if (path === "/login/intervals" && method === "GET" && intervalsOAuthReady(env)) {
    return startIntervalsSignIn(env, callbackUri(request, BASE_PATH, env), { purpose: "watts", base });
  }

  const session = await getSession(request, env);
  const rider = session ? await riderFor(session, env) : null;
  if (!rider) {
    if (method !== "GET") return new Response("Sign in first", { status: 401 });
    const why = LOGIN_ERRORS[url.searchParams.get("err")];
    if (why) return loginPage(base, env, why, 200);
    if (session) return loginPage(base, env, "You don't have access to Watts Next any more.", 200, await endSession(request, env, base));
    return loginPage(base, env, "", 200, null, url);
  }

  if (path === "/logout" && method === "POST") return redirect(base + "/", { "set-cookie": await endSession(request, env, base) });
  if (rider.waiting) return method === "GET" ? waitingPage(base, rider.owner) : new Response("Waiting for approval", { status: 403 });

  // From here on, env.USERS reads and writes this rider's own plan, chat and check-ins (rider.js).
  const sharedEnv = env;
  env = riderEnv(env, rider.riderId);
  const owner = rider.owner;
  let athlete = null;
  if (owner) athlete = await athleteInfo(env, owner, exec).catch(() => null);
  const ctx = { env, base, url, owner, athlete, ftp: athlete?.ftp || null, thr: thresholds(athlete), isOwner: rider.isOwner, riderId: rider.riderId, sharedEnv };

  const today = localDay(athlete?.timezone);
  if (!rider.isOwner) ctx.aiAllowed = (kind) => takeAI(env, kind, today);
  if (!rider.isOwner && method === "GET") await touchRider(sharedEnv, rider.riderId, today).catch(() => null);
  const res = await signedIn(request, env, base, path, exec, { url, method, owner, athlete, ctx, today });
  // A change from the coach chat, a day page or the week pages leaves today's coach note out of date: it's
  // written again in the background (renewNote does nothing when the note still fits the plan).
  if (method === "POST" && owner && exec?.waitUntil && !NO_RENEW.has(path)) exec.waitUntil(renewNote(env, today, athlete).catch(() => null));
  return res;
}

// A page shown from the saved plan asks /rides/check for new rides after it loads, and reloads when one came in.
const RIDES_JS = (base) => `fetch('${base}/rides/check',{method:'POST',credentials:'same-origin',cache:'no-store'}).then(function(r){return r.json();}).then(function(o){if(o.changed&&!document.querySelector('.busy'))location.reload();}).catch(function(){});`;
async function ridesCheck(res, base) {
  res = await res;
  const html = (await res.text()).replace("</body>", `<script>${RIDES_JS(base)}</script></body>`);
  return new Response(html, { status: res.status, headers: res.headers });
}

// These run the daily update themselves (which writes the note), or don't touch the plan.
const NO_RENEW = new Set(["/refresh", "/checkin", "/plan", "/logout", "/rides/check"]);

async function signedIn(request, env, base, path, exec, { url, method, owner, athlete, ctx, today }) {
  if (path === "/" && method === "GET") {
    // On Cloudflare (waitUntil) Today never waits for Intervals.icu or the AI coach: it shows the saved plan at once.
    // The day's first update (when the cron job hasn't run yet) then runs after the answer and the page reloads
    // when it's done; new rides are looked for from the page (see ridesCheck).
    const bg = owner && exec?.waitUntil;
    let plan, updating = 0;
    if (bg) {
      plan = await loadPlan(env);
      if (plan && dailyDue(plan, today, env)) {
        updating = Date.now();
        exec.waitUntil(runDaily(env, owner, today, { athlete, budgetMs: RUN_BUDGET_MS }).catch((e) => console.log("daily run failed:", String(e?.message || e))));
      }
    } else {
      // First visit of the day adapts the plan (the cron job usually got there first).
      plan = owner ? await runDaily(env, owner, today, { athlete, budgetMs: RUN_BUDGET_MS }).catch(() => loadPlan(env)) : await loadPlan(env);
    }
    // The AI coach couldn't answer earlier today: ask again in the background (the page doesn't wait).
    if (!updating && owner && exec?.waitUntil && aiRetryDue(plan, today)) exec.waitUntil(runDaily(env, owner, today, { force: true, athlete, budgetMs: RUN_BUDGET_MS }).catch((e) => console.log("AI retry failed:", String(e?.message || e))));
    // The note no longer fits the plan (changed since it was written): write it again in the background.
    else if (!updating && owner && exec?.waitUntil && noteStale(plan, today)) exec.waitUntil(renewNote(env, today, athlete).catch(() => null));
    const [trace, liftTrace, gsnap, te, thrSkip] = await Promise.all([
      plan && allSessions(plan).some((x) => x.date === today && x.status === "done") ? getRideTrace(env, today) : null,
      plan ? getLiftTraces(env, plan, today) : null,
      plan && garminFor(owner) ? getSnapshot(env, today) : null,
      plan && garminFor(owner) ? getTE(env, today) : null,
      plan && garminFor(owner) ? getThrSkip(env) : null,
    ]);
    if (!plan) return noPlanHome(base, athlete, ctx.ftp, owner ? "" : needOwner(base));
    const res = homeWithPlan({ ...ctx, trace, liftTrace, updating, gsnap, te, thrSkip }, plan, today);
    return bg && !updating && ridesCheckDue(plan) ? ridesCheck(res, base) : res;
  }
  // Looks for rides uploaded since the last check (Intervals.icu, at most every 3 min) after a page has shown; the
  // page reloads only when something changed.
  if (path === "/rides/check" && method === "POST") {
    const before = await loadPlan(env);
    if (!before || !owner) return Response.json({ changed: false });
    const sig = ridesSig(before);
    const plan = await checkRides(env, owner, today, before, athlete?.ftp).catch(() => null);
    return Response.json({ changed: !!plan && ridesSig(plan) !== sig }, { headers: { "cache-control": "no-store" } });
  }
  if (path === "/plan" && method === "GET") {
    const plan = exec?.waitUntil ? await loadPlan(env) : await checkRides(env, owner, today, await loadPlan(env), athlete?.ftp).catch(() => loadPlan(env));
    if (!plan) return redirect(base + "/plan/new");
    return exec?.waitUntil && owner && ridesCheckDue(plan) ? ridesCheck(planPage(ctx, plan, today), base) : planPage(ctx, plan, today);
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
    if (method === "GET") return dayPage({ ...ctx, trace: await getRideTrace(env, dm[1]), liftTrace: await getLiftTraces(env, plan, dm[1]), te: garminFor(owner) ? await getTE(env, dm[1]) : null }, plan, dm[1], today);
    if (method === "POST") return dayAction(ctx, dm[1], await request.formData(), today);
  }
  if (path === "/plan/put" && method === "POST") {
    const form = await request.formData();
    const date = String(form.get("date") || "");
    if (!DATE_RE.test(date)) return redirect(base + "/plan");
    return dayAction(ctx, date, form, today);
  }
  if (path === "/coach" && method === "GET") return coachPage(ctx, await loadPlan(env), today);
  if (path === "/coach/reply" && method === "GET") return coachReply(ctx, url.searchParams.get("cid"), today);
  if (path === "/coach" && method === "POST") return coachPost(ctx, await request.formData(), today, (request.headers.get("accept") || "").includes("application/json"));
  // Readiness page: the day's Garmin snapshot, read again from Garmin when it's over 20 minutes old.
  if (path === "/readiness" && method === "GET") {
    const plan = await loadPlan(env);
    let snap = await getSnapshot(env, today);
    let fetched = false;
    if (owner && garminFor(owner) && (!snap || Date.now() - Date.parse(snap.at || "") > 20 * 60e3)) {
      fetched = true;
      const fresh = await garminSnapshot(env, owner, today, (p, f) => withTimeout(p, 8000, "data").catch(() => f)).catch(() => null);
      if (fresh) {
        snap = fresh;
        await putSnapshot(env, today, fresh).catch(() => null);
      }
    }
    return readinessPage(ctx, plan, snap, today, { fetched });
  }
  // Copy Garmin's FTP / LTHR into Intervals.icu (or hide the offer on Today until Garmin's numbers change).
  if (path === "/thresholds" && method === "POST" && owner) {
    const form = await request.formData();
    const val = (k, lo, hi) => {
      const n = Math.round(Number(form.get(k)));
      return Number.isFinite(n) && n >= lo && n <= hi ? n : null;
    };
    const vals = { ftp: val("ftp", 50, 600), lthr: val("lthr", 100, 230) };
    const back = base + (form.get("back") === "readiness" ? "/readiness" : "/");
    if (!vals.ftp && !vals.lthr) return redirect(back);
    if (form.get("do") === "skip") {
      await skipThresholds(env, vals);
      return redirect(back);
    }
    try {
      const done = await applyThresholds(owner.cred, vals);
      await env.USERS.delete("train:athlete").catch(() => null);
      return redirect(`${back}?thr=${done}`);
    } catch (e) {
      console.log("threshold update failed:", String(e?.message || e));
      return redirect(`${back}?threrr=${e?.scope ? "scope" : "failed"}`);
    }
  }
  if (path === "/settings/readiness" && method === "POST") {
    const plan = await loadPlan(env);
    if (plan) {
      plan.readinessSource = (await request.formData()).get("source") === "watts" ? "watts" : undefined;
      await savePlan(env, plan);
      if (owner) await refreshReadiness(env, owner, today).catch(() => null);
    }
    return redirect(base + "/settings?readiness=1#garmin");
  }
  if (path === "/progress" && method === "GET") {
    const plan = exec?.waitUntil ? await loadPlan(env) : await checkRides(env, owner, today, await loadPlan(env), athlete?.ftp).catch(() => loadPlan(env));
    if (!plan) return redirect(base + "/plan/new");
    return exec?.waitUntil && owner && ridesCheckDue(plan) ? ridesCheck(progressPage(ctx, plan, today), base) : progressPage(ctx, plan, today);
  }
  if (path === "/plan/sync" && method === "POST") return syncNow(ctx, today);
  if (path === "/plan/end" && method === "POST") return endPlan(ctx, today);
  if (path === "/workouts" && method === "GET") return libraryPage(ctx);
  const wm = path.match(/^\/workouts\/([a-z0-9-]+)(\/send)?$/);
  if (wm) {
    // A coach-built workout (plan.custom) is only for the rider whose plan has it: the registry of them is shared
    // by everyone the Worker serves (workouts.js useCustom).
    let w = workoutById(wm[1]);
    if (w?.custom && !(await loadPlan(env))?.custom?.[w.id]) w = null;
    if (!w) return trainPage(base, "Not found", `<h1>Workout not found</h1><p class="sub"><a href="${base}/workouts">Back to workouts</a></p>`, { active: "/workouts", status: 404 });
    if (!wm[2] && method === "GET") return workoutPage(ctx, w, "", await loadPlan(env));
    if (wm[2] && method === "POST") return sendWorkout(ctx, w, await request.formData());
  }
  if (path === "/settings" && method === "GET") return settingsPage(ctx);
  if (path === "/settings/delete" && method === "POST" && !ctx.isOwner) return deleteMyData(request, ctx);
  if (path === "/settings/pace" && method === "POST") return savePace(ctx, await request.formData());
  if (path === "/settings/hrzones" && method === "POST") return saveHrZones(ctx, await request.formData());
  if (path === "/settings/garmin" && method === "POST") return garminAction(ctx, await request.formData());
  // Picking the account, riders and the Intervals.icu webhook are the owner's.
  if (path.startsWith("/settings/") && !ctx.isOwner) return redirect(base + "/settings");
  if (path === "/settings" && method === "POST" && !ctx.isOwner) return redirect(base + "/settings");
  if (path === "/settings/riders" && method === "POST") return ridersAction(ctx, await request.formData());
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

// Signed in, not approved yet.
function waitingPage(base, rec) {
  return trainPage(
    base,
    "Waiting for approval",
    `<div class="login"><h1>Almost there</h1><p class="sub">Thanks for signing in${rec?.name ? `, ${esc(rec.name)}` : ""}. Watts Next opens once the owner approves you. Come back to this page later; you'll stay signed in.</p>
${actionList([{ action: `${base}/logout`, title: "Sign out", sub: "Your request stays, so you can sign in again later." }])}</div>`
  );
}

const LOGIN_ERRORS = {
  waiting: "Too many riders are waiting to be approved right now. Try again in a few days.",
  denied: "You didn't allow access on Intervals.icu, so you're not signed in.",
  failed: "Intervals.icu didn't complete the sign-in. Try again.",
};

// Everyone, the owner too, signs in with Intervals.icu (the owner is recognised by the account picked in settings,
// see isOwner). The admin token form isn't shown: it's only at <base>/?owner=1, as a fallback for the owner
// (or the only way in while no Intervals.icu app is set up).
function loginPage(base, env, err = "", status = 200, cookie = null, url = null) {
  const oauth = intervalsOAuthReady(env);
  const showToken = !oauth || url?.searchParams.get("owner") === "1" || err === TOKEN_ERR;
  const tokenForm = `<form method="post" action="${base}/login"${oauth ? ' style="margin-top:14px"' : ""}><label for="t">Admin token</label><input id="t" name="token" type="password" autocomplete="current-password" required${oauth ? "" : " autofocus"}>
<div style="margin-top:14px"><button type="submit"${oauth ? ' class="ghost"' : ""}>Sign in</button></div></form>`;
  return trainPage(
    base,
    "Sign in",
    `<div class="login"><h1>Watts Next</h1><p class="sub">A training plan that adapts to you every day, built from your Intervals.icu rides and recovery.</p>
<div class="card">${err ? `<p class="err" style="margin-top:0">${esc(err)}</p>` : ""}${
      oauth
        ? `<a class="btn" style="display:block;text-align:center" href="${base}/login/intervals">Sign in with Intervals.icu</a>
<p class="note">New here? Sign in to ask to join. You can start once you're approved.</p>${showToken ? tokenForm : ""}`
        : tokenForm
    }</div></div>`,
    { status, headers: cookie ? { "set-cookie": cookie } : {} }
  );
}
const TOKEN_ERR = "That token doesn't match.";

const needOwner = (base) =>
  `<div class="flash">Pick which Intervals.icu account to train with in <a href="${base}/settings">Settings</a>.</div>`;

const LENGTHS = [
  ["short", "Under 50 min", 0, 50],
  ["medium", "50-75 min", 50, 76],
  ["long", "75-120 min", 76, 121],
  ["xl", "Over 2 h", 121, 1e9],
];

function libraryPage({ base, url, owner, ftp, thr = ftp }) {
  const U = unitsOf(thr);
  const sport = url.searchParams.get("s") === "run" ? "run" : "ride";
  const cats = categoriesFor(sport);
  const c = url.searchParams.get("c") || "";
  const cat = cats.find((x) => x.id === c);
  const len = LENGTHS.find((x) => x[0] === url.searchParams.get("d"));
  const forDay = DATE_RE.test(url.searchParams.get("for") || "") ? url.searchParams.get("for") : "";
  const lib = libraryFor(sport);
  const list = lib.filter((w) => (!cat || w.cat === cat.id) && (!len || (w.duration / 60 >= len[2] && w.duration / 60 < len[3]))).sort(
    (a, b) => (cat ? a.level - b.level || a.duration - b.duration : 0)
  );
  const q = (cc, dd, ss = sport) => {
    const p = new URLSearchParams();
    if (ss === "run") p.set("s", "run");
    if (cc) p.set("c", cc);
    if (dd) p.set("d", dd);
    if (forDay) p.set("for", forDay);
    const t = p.toString();
    return `${base}/workouts${t ? "?" + t : ""}`;
  };
  const chips = [`<a href="${q("", len?.[0])}"${cat ? "" : ' class="on"'}>All</a>`]
    .concat(cats.map((x) => `<a href="${q(x.id, len?.[0])}"${cat === x ? ' class="on"' : ""}>${x.name}</a>`))
    .join("");
  const lens = [`<a href="${q(cat?.id, "")}"${len ? "" : ' class="on"'}>Any length</a>`]
    .concat(LENGTHS.map((x) => `<a href="${q(cat?.id, x[0])}"${len === x ? ' class="on"' : ""}>${x[1]}</a>`))
    .join("");
  const cards = list
    .map(
      (w) => `<a class="wk" href="${base}/workouts/${w.id}${forDay ? "?for=" + forDay : ""}"><h3>${esc(w.name)}</h3>
<div class="meta">${longDur(w.duration)} · ${w.tss} TSS · level ${w.level}</div>${powerGraph(w.steps, U(w), { compact: true })}</a>`
    )
    .join("");
  return trainPage(
    base,
    "Workouts",
    `${owner ? "" : needOwner(base)}<h1>Workouts</h1><p class="sub">${cat ? esc(cat.blurb) : sport === "run" ? `${lib.length} structured runs, from easy jogs to fast reps. Pace is in % of your threshold pace${thr?.pace ? ` (${fmtPace(paceAt(100, thr.pace))}/km)` : ""}.` : `${lib.length} structured workouts, from easy spins to sprints. Power is in % of your FTP.`}</p>
${sport === "run" && !thr?.pace ? `<div class="flash">Paces show once Watts Next knows your threshold pace. Set it in Intervals.icu (Settings, Run) or <a href="${base}/settings#pace">in Watts Next settings</a>.</div>` : ""}
${forDay ? `<div class="flash">Pick a workout for ${dayLabel(forDay)}.</div>` : ""}<div class="chips sport"><a href="${q("", len?.[0], "ride")}"${sport === "ride" ? ' class="on"' : ""}>Cycling</a><a href="${q("", len?.[0], "run")}"${sport === "run" ? ' class="on"' : ""}>Running</a></div><div class="chips">${chips}</div><div class="chips small">${lens}</div><p class="note">${list.length} workout${list.length === 1 ? "" : "s"}</p><div class="grid">${cards || `<p class="note">Nothing matches. Try another length.</p>`}</div>`,
    { active: "/workouts" }
  );
}

function workoutPage({ base, url, owner, athlete, ftp, thr = ftp }, w, msg = "", plan = null) {
  const U = unitsOf(thr);
  const sent = url.searchParams.get("sent");
  const flash = msg
    ? `<div class="flash err">${esc(msg)}</div>`
    : sent && DATE_RE.test(sent)
      ? `<div class="flash ok">Added to your Intervals.icu calendar on ${dayLabel(sent)}.</div>`
      : "";
  const sport = sportOf(w);
  const cat = categoriesFor(sport).find((c) => c.id === w.cat);
  const today = localDay(athlete?.timezone);
  return trainPage(
    base,
    w.name,
    `<a class="back" href="${base}/workouts?${sport === "run" ? "s=run&" : ""}c=${w.cat}">← ${esc(cat.name)}</a>${flash}
<div class="card"><div class="ghead"><h2>${esc(w.name)}</h2><span>${esc(summaryLine(w, U(w)))}</span></div>
${powerGraph(w.steps, U(w))}${zoneLegend(w.steps, U(w))}
<div class="stats"><div><b>${longDur(w.duration)}</b><span>Duration</span></div>${sport === "run" && thr?.pace ? `<div><b>≈ ${runKm(w, thr.pace)} km</b><span>Distance</span></div>` : ""}<div><b>${w.tss}</b><span>Target TSS</span></div><div><b>${w.if.toFixed(2)}</b><span>Intensity</span></div><div><b>${w.level}/10</b><span>Level</span></div></div>
<p class="note" style="font-size:15px;color:var(--ink)">${esc(w.about)}</p>
${stepRows(w.steps, U(w))}</div>
${
  plan
    ? (() => {
        const forDay = DATE_RE.test(url.searchParams.get("for") || "") ? url.searchParams.get("for") : today;
        return `<h2>Put on my plan</h2><form class="card row" method="post" action="${base}/plan/put"><input type="hidden" name="action" value="set"><input type="hidden" name="workout" value="${w.id}"><div class="grow"><label for="pd">Day</label><input id="pd" type="date" name="date" value="${forDay}" min="${today}" max="${plan.goal.date}" required></div><button type="submit">Use this workout</button></form>
<p class="note">Replaces that day's ${sport === "run" ? "workout" : "ride"} in your plan (or adds one on a rest day) and updates your calendar.${sport === "run" ? " A run on a cycling plan counts like any other session: it's done when you upload a run that day." : ""}</p>`;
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

// How far a run comes to at the rider's threshold pace (m/s), in km with one decimal.
const runKm = (w, speed) => Math.round(flatten(w.steps).reduce((m, x) => m + (x.d * speed * (x.p != null ? x.p : (x.from + x.to) / 2)) / 100, 0) / 100) / 10;

async function sendWorkout(ctx, w, form) {
  const { base, owner } = ctx;
  const date = String(form.get("date") || "");
  if (!owner) return redirect(base + "/settings");
  if (!DATE_RE.test(date)) return workoutPage(ctx, w, "Pick a date.");
  const event = {
    category: "WORKOUT",
    start_date_local: `${date}T00:00:00`,
    type: SPORTS[sportOf(w)].type,
    name: w.name,
    description: `${w.about}\n\n${toIntervalsText(w.steps, { sport: sportOf(w), pace: ctx.thr?.pace, by: ctx.thr?.runBy, hrZones: ctx.thr?.hrZones })}`,
    external_id: `train-${date}-${w.id}`,
  };
  try {
    await intervals(owner.cred, "/athlete/0/events/bulk?upsert=true", { method: "POST", body: JSON.stringify([event]) });
  } catch (e) {
    return workoutPage(ctx, w, "Intervals.icu didn't accept it: " + e.message);
  }
  return redirect(`${base}/workouts/${w.id}?sent=${date}`);
}

// The signed-in account (name, athlete id, FTP) with Sign out.
function accountCard(base, owner, athlete, about) {
  const id = athlete?.id || owner?.athleteId || "";
  return `<div class="card"><div class="acct"><div class="grow"><b>${esc(athlete?.name || owner?.name || "You")}</b><span class="note" style="display:block;margin:0">${id ? `Intervals.icu ${esc(id)}` : "Intervals.icu"}${athlete?.ftp ? ` · FTP ${athlete.ftp} W` : ""}</span></div><form method="post" action="${base}/logout"><button class="ghost small" type="submit">Sign out</button></form></div>
<p class="note">${about} Change FTP and zones in Intervals.icu; Watts Next picks them up within the hour. You stay signed in on this device for 90 days unless you sign out.</p></div>`;
}

// Running: the threshold pace runs are shown and sent with. Intervals.icu's (Settings, Run) is used when it's set;
// otherwise the rider can give one here, as a pace or from a recent race (thresholdFromRace).
function paceCard({ base, athlete }) {
  const icu = athlete?.runPace, mine = athlete?.myPace;
  const now = icu || mine;
  const races = RACES.map(([m, label]) => `<option value="${m}">${label}</option>`).join("");
  const status = icu
    ? `Threshold pace <b>${fmtPace(paceAt(100, icu))}/km</b>, from your Intervals.icu run settings. Change it there and Watts Next picks it up within the hour.`
    : mine
      ? `Threshold pace <b>${fmtPace(paceAt(100, mine))}/km</b>, set here. Intervals.icu has none, so runs go to your calendar with these paces written out.`
      : `Watts Next doesn't know your threshold pace yet, so runs show in % only. The best place for it is Intervals.icu (Settings, Run, threshold pace). Or give it here:`;
  const form = icu
    ? ""
    : `<form method="post" action="${base}/settings/pace" class="paceform"><div class="row"><div class="grow"><label for="tp">Threshold pace (min:sec per km)</label><input id="tp" name="pace" autocomplete="off" placeholder="4:30" value="${mine ? fmtPace(paceAt(100, mine)) : ""}" pattern="\\d{1,2}:[0-5]\\d"></div><button type="submit">Save</button></div></form>
<form method="post" action="${base}/settings/pace" class="paceform"><p class="note" style="margin:12px 0 6px">Don't know it? Use a race or hard solo run from the last couple of months:</p><div class="row"><div><label for="rd">Distance</label><select id="rd" name="race">${races}</select></div><div class="grow"><label for="rt">Time</label><input id="rt" name="time" autocomplete="off" placeholder="24:30" pattern="\\d{1,2}(:[0-5]\\d){1,2}"></div><button type="submit">Work it out</button></div></form>
${mine ? `<form method="post" action="${base}/settings/pace"><input type="hidden" name="clear" value="1"><button class="ghost small" type="submit" style="margin-top:10px">Forget it</button></form>` : ""}`;
  return `<div class="card"><p class="note" style="margin-top:0;color:var(--ink)">${status}</p>${form}<p class="note">Threshold pace is about the pace you could race for an hour. Running workouts are set in % of it: easy runs near 80%, intervals around 100-110%.${now ? "" : " Without it, runs still go to your calendar in % of the threshold pace set in Intervals.icu."}</p></div>
${targetsCard(base, athlete)}`;
}

// What heart rate targets go by: the rider's own zones from Intervals.icu (Run settings, else another sport's), or
// % of LTHR when there are none.
function hrText(athlete) {
  const z = runHrZones(athlete);
  if (!z) return `Each step has a heart rate range from your LTHR (${athlete.runLthr} bpm): threshold reps at about 96-99%, easy running at 84-89%.`;
  const from = z.from === "run" ? "Run" : z.from === "ride" ? "Ride" : "";
  if (z.from === "watts") return `Each step uses the heart rate zones you set below: easy running in ${atZ(z, 80)}, steady running in ${atZ(z, 90)}, threshold reps in ${atZ(z, 98)}, VO2max reps in ${atZ(z, 108)}.`;
  return `Each step uses your own heart rate zones from Intervals.icu${from ? ` (${from} settings)` : ""}: easy running in ${atZ(z, 80)}, steady running in ${atZ(z, 90)}, threshold reps in ${atZ(z, 98)}, VO2max reps in ${atZ(z, 108)}.`;
}
const atZ = (z, p) => { const x = hrZoneFor(p, z); return `Z${x.n}${x.name ? " " + esc(x.name) : ""} (${bpmRange(x)})`; };
// The zones runs use, which kind of run goes in each, and the top of each zone to change (your own zones, kept in
// Watts Next; Intervals.icu's stay as they are). Shown when runs go by heart rate.
const ZONE_USE = ["Recovery jogs, cool-downs", "Easy and long runs", "Steady, marathon pace", "Threshold, tempo", "VO2max, 5 km pace", "Short fast reps (on pace)", ""];
function hrZonesCard(base, athlete, err = "") {
  const z = runHrZones(athlete);
  if (!z) return "";
  const own = z.from === "watts", icu = athlete?.runHr;
  const rows = z.max.map((hi, i) => `<tr><td><b>Z${i + 1}</b> ${esc(z.names[i] || "")}<small class="muted" style="display:block">${ZONE_USE[i] || ""}</small></td><td class="zlo">${i ? `${z.max[i - 1] + 1} to` : "up to"}</td><td><input type="number" name="z${i + 1}" value="${hi}" min="80" max="230" inputmode="numeric" aria-label="Top of Z${i + 1} (bpm)"> bpm</td></tr>`).join("");
  const src = own ? "Your own zones, set here." : `From your Intervals.icu ${icu?.from === "ride" ? "Ride" : icu?.from === "run" ? "Run" : ""} settings.`;
  return `<form class="card" method="post" action="${base}/settings/hrzones" id="hrzones" style="margin-top:12px"><label style="margin-top:0">Heart rate zones for runs</label><p class="note" style="margin-top:0">${src} Change the top of any zone to use your own (say, the zones on your watch). Intervals.icu keeps its own zones; runs are sent with your bpm ranges.</p>
${err ? `<div class="flash err">${esc(err)}</div>` : ""}<table class="hrz"><tbody>${rows}</tbody></table>
<div class="row" style="margin-top:12px;gap:8px"><button type="submit">Save zones</button>${own ? `<button class="ghost" type="submit" name="reset" value="1">Use Intervals.icu zones</button>` : ""}</div>
<p class="note">Zones from Garmin Connect don't come through to Intervals.icu, so if your watch uses different zones, set them here (or in both).</p></form>`;
}

// Pace or heart rate targets for runs. Heart rate goes as % of LTHR, which Intervals.icu turns into bpm from the
// LTHR in its run settings, so it needs one there.
function targetsCard(base, athlete) {
  const lthr = athlete?.runLthr, by = athlete?.runBy === "hr" && lthr ? "hr" : "pace";
  const opt = (v, title, sub, off = false) => `<label class="opt"${off ? ' style="opacity:.55"' : ""}><input type="radio" name="runby" value="${v}"${by === v ? " checked" : ""}${off ? " disabled" : ""}><span><b>${title}</b><small>${sub}</small></span></label>`;
  return `<form class="card" method="post" action="${base}/settings/pace" style="margin-top:12px"><label style="margin-top:0">Run targets</label><div class="opts">
${opt("pace", "Pace", "Each step has a pace range in min/km. Best on flat routes and the track.")}
${opt("hr", "Heart rate", lthr ? `${hrText(athlete)} Steadier on hills, in heat and on tired legs. Reps under 2 minutes keep a pace target, since heart rate can't catch up with them.` : "Needs a threshold heart rate (LTHR) in your Intervals.icu settings (Heart Rate Settings, Threshold HR).", !lthr)}</div>
<div style="margin-top:12px"><button type="submit">Save</button></div><p class="note">Runs already on your calendar change at the next sync, or press Sync now on the Plan page.</p></form>
${by === "hr" ? hrZonesCard(base, athlete) : ""}`;
}

async function savePace({ env, base, athlete }, form) {
  const back = (q) => redirect(`${base}/settings?${q}#pace`);
  if (form.get("runby")) {
    await setRunBy(env, form.get("runby") === "hr" && athlete?.runLthr ? "hr" : "pace");
    return back("pace=saved");
  }
  if (form.get("clear")) {
    await setMyPace(env, null);
    return back("pace=cleared");
  }
  let speed = null;
  const p = parsePace(form.get("pace"));
  if (p) speed = Math.round((1000 / p) * 10000) / 10000;
  else if (form.get("race")) speed = thresholdFromRace(Number(form.get("race")), parseTime(form.get("time")));
  if (!speed) return back("pace=bad");
  await setMyPace(env, speed);
  return back("pace=saved");
}

// Your own heart rate zones for runs (the top bpm of each), or back to Intervals.icu's.
async function saveHrZones({ env, base, athlete }, form) {
  const back = (q) => redirect(`${base}/settings?${q}#hrzones`);
  if (form.get("reset")) {
    await setMyHrZones(env, null);
    return back("hr=reset");
  }
  const n = runHrZones(athlete)?.max.length || 7;
  const max = Array.from({ length: n }, (_, i) => Number(form.get("z" + (i + 1))));
  if (!validZones(max)) return back("hr=bad");
  // The same as Intervals.icu's: nothing of your own to keep.
  if (athlete?.runHr && JSON.stringify(athlete.runHr.max) === JSON.stringify(max)) await setMyHrZones(env, null);
  else await setMyHrZones(env, max);
  return back("hr=saved");
}

function settingsFlash(url) {
  const h = url.searchParams.get("hr");
  if (h === "bad") return `<div class="flash err">Each zone's top needs to be a whole number of bpm (80-230), higher than the zone below it.</div>`;
  if (h === "reset") return `<div class="flash ok">Runs use your Intervals.icu zones again.</div>`;
  if (h === "saved") return `<div class="flash ok">Zones saved. Runs already on your calendar change at the next sync, or press Sync now on the Plan page.</div>`;
  const p = url.searchParams.get("pace");
  if (p === "bad") return `<div class="flash err">That doesn't look like a pace or a race time. Try 4:30 for a pace, or 24:30 (or 1:52:00) for a time.</div>`;
  if (p === "cleared") return `<div class="flash ok">Forgotten. Runs show in % until there's a threshold pace again.</div>`;
  if (p === "saved" || url.searchParams.get("saved")) return `<div class="flash ok">Saved.</div>`;
  return "";
}

// Settings for riders other than the owner: their account, signing out, and deleting what Watts Next keeps.
async function riderSettingsPage(ctx) {
  const { base, owner, athlete, url } = ctx;
  const source = (await loadPlan(ctx.env))?.readinessSource;
  return trainPage(
    base,
    "Settings",
    `${settingsFlash(url)}<h1>Settings</h1><p class="sub">Signed in with Intervals.icu as ${esc(athlete?.name || owner?.name || "you")}.</p>
<h2>Intervals.icu account</h2>
${accountCard(base, owner, athlete, "Your plan's workouts go to this account's calendar, and FTP and recovery data come from it.")}
<h2 id="pace">Running</h2>${paceCard(ctx)}
<h2 id="garmin">Garmin</h2>${garminCard(base, owner, url, { rider: true, source })}
<h2>Your data</h2>
<form class="card" method="post" action="${base}/settings/delete" onsubmit="return confirm('Delete your plan, coach chat and check-ins? This can\\'t be undone.')"><p class="note" style="margin-top:0">Deletes your plan, coach chat, check-ins and saved ride graphs, and takes the plan's upcoming workouts off your Intervals.icu calendar. Your rides on Intervals.icu stay. You also leave Watts Next; signing in again asks the owner to approve you again.</p><button class="ghost" type="submit">Delete my Watts Next data</button></form>`,
    { active: "/settings" }
  );
}

async function deleteMyData(request, { env, sharedEnv, base, owner, riderId, athlete }) {
  const plan = await loadPlan(env).catch(() => null);
  if (plan && owner) await removeFutureEvents(owner.cred, plan, localDay(athlete?.timezone)).catch(() => null);
  await deleteRiderData(sharedEnv, riderId);
  await removeRider(sharedEnv, riderId);
  return redirect(base + "/", { "set-cookie": await endSession(request, sharedEnv, base) });
}

async function settingsPage(ctx) {
  if (!ctx.isOwner) return riderSettingsPage(ctx);
  const { env, base, url, owner, athlete } = ctx;
  const fixed = !!env.OWNER_ATHLETE_ID;
  const choices = fixed ? [] : await ownerChoices(env);
  const source = (await loadPlan(env))?.readinessSource;
  const current = owner ? (owner.legacy ? "owner" : String(owner.athleteId)) : "";
  const flash = url.searchParams.get("saved") || url.searchParams.get("pace")
    ? settingsFlash(url)
    : url.searchParams.get("full")
      ? `<div class="flash err">Watts Next is full (${maxRiders(env)} riders). Remove someone first, or raise WATTS_MAX_RIDERS in Cloudflare.</div>`
      : url.searchParams.get("err")
        ? `<div class="flash err">That account isn't a member any more.</div>`
        : "";
  return trainPage(
    base,
    "Settings",
    `${flash}<h1>Settings</h1><p class="sub">Only you can see the account, riders, Garmin and instant-update settings.</p>
<h2>Riders</h2>${await ridersCard(env, base)}
${env.AI ? `<h2>Workers AI today</h2>${await aiUsageCard(env)}` : ""}
<h2>Intervals.icu account</h2>
${
  fixed
    ? accountCard(base, owner, athlete, `Workouts go to this account's calendar, and FTP${owner?.garminKey ? ", recovery and Garmin data" : " and recovery data"} come from it.`)
    : `<form class="card" method="post" action="${base}/settings"><label for="o">Train with</label>
${
  choices.length
    ? `<select id="o" name="owner">${choices.map((c) => `<option value="${esc(c.sub)}"${c.sub === current ? " selected" : ""}>${esc(c.name)}</option>`).join("")}</select>
<p class="note">Workouts go to this account's calendar, and FTP${owner?.garminKey ? ", recovery and Garmin data" : " and recovery data"} come from it.${athlete?.ftp ? ` Current FTP: ${athlete.ftp} W.` : ""}</p>
<div style="margin-top:12px"><button type="submit">Save</button></div>`
    : `<p class="note">No members yet. Join at the connector's join page first.</p>`
}</form>`
}
<h2 id="pace">Running</h2>${paceCard(ctx)}
<h2 id="garmin">Garmin</h2>${garminCard(base, owner, url, { source })}
<h2>Instant updates</h2>${await hookCard(env, base, url)}
${fixed ? "" : `<h2>Session</h2>
${actionList([{ action: `${base}/logout`, title: "Sign out", sub: "Otherwise you stay signed in on this device for 90 days." }])}`}`,
    { active: "/settings" }
  );
}

// Today's Workers AI neurons against the free daily allowance (aiusage.js), and whether it's paused after running out.
async function aiUsageCard(env) {
  const [u, out] = await Promise.all([workersAIUsage(env), env.USERS.get("train:ai-out").catch(() => null)]);
  return usageCard(u, { paused: !!out });
}

// Riders who signed in with Intervals.icu: waiting ones first, each with Approve / Remove.
async function ridersCard(env, base) {
  const all = Object.entries(await listRiders(env)).sort(([, a], [, b]) => Number(!!a.approved) - Number(!!b.approved) || String(b.seen).localeCompare(String(a.seen)));
  const count = approvedCount(Object.fromEntries(all));
  if (!all.length) return `<div class="card"><p class="note" style="margin:0">No one else yet. Anyone with an Intervals.icu account can sign in at this page's address (they don't need the connector), then they show up here for you to approve. Up to ${maxRiders(env)} riders.</p></div>`;
  const btn = (id, action, label, ghost) => `<form method="post" action="${base}/settings/riders"><input type="hidden" name="id" value="${esc(id)}"><input type="hidden" name="action" value="${action}"><button class="small${ghost ? " ghost" : ""}" type="submit">${label}</button></form>`;
  const rows = all
    .map(([id, r]) => `<li><div class="grow"><b>${esc(r.name || id)}</b><span class="note" style="display:block;margin:0">${r.approved ? `Last opened ${dayLabel(r.seen)}` : `Waiting since ${dayLabel(r.joined)}`}</span></div>${r.approved ? "" : btn(id, "approve", "Approve")}${btn(id, "remove", r.approved ? "Remove" : "Decline", true)}</li>`)
    .join("");
  return `<div class="card"><ul class="riders">${rows}</ul><p class="note">${count} of ${maxRiders(env)} places taken. Removing a rider deletes their plan, chat and check-ins here; workouts already on their Intervals.icu calendar stay.</p></div>`;
}

async function ridersAction({ sharedEnv, base }, form) {
  const id = String(form.get("id") || "");
  const action = form.get("action");
  if (action === "approve") return redirect(`${base}/settings?${(await approveRider(sharedEnv, id)) ? "saved=1" : "full=1"}`);
  if (action === "remove" && id) {
    await removeRider(sharedEnv, id);
    await deleteRiderData(sharedEnv, id);
  }
  return redirect(`${base}/settings?saved=1`);
}

// A Garmin Personal API key, the owner's or a rider's own: Garmin's Body Battery and sleep score go into the daily
// readiness, and rides, sleep, HRV and resting HR that Intervals.icu leaves out are filled in from Garmin
// (garminfill.js). Each key only ever reads its own rider's data. The owner's key is kept on their connector member
// record; a rider's on their Watts Next record (setGarminKey). Either way the connector's Garmin tools use it too,
// for that member only (memberGarmin in users.js). Garmin's terms say a Personal API key is for its owner's own use, so riders confirm they understand
// that Watts Next stores theirs.
const GARMIN_KEY_URL = "https://connect.garmin.com/app/settings/personalApiToken";
const GARMIN_DONE = { removed: "Garmin key removed." };
const RIDER_GARMIN_CONSENT = "I understand Garmin's terms say a Personal API key is for my own use, and that Watts Next, run by someone else, will store my key and use it only to read my own Garmin data. Garmin could revoke the key.";

function garminCard(base, owner, url, { rider = false, source = null } = {}) {
  const err = url.searchParams.get("garminerr");
  const done = GARMIN_DONE[url.searchParams.get("garmin")];
  const flash = err ? `<p class="err" style="margin-top:0">${esc(err)}</p>` : done ? `<p class="ok" style="margin-top:0">${done}</p>` : "";
  if (!owner?.athleteId) return `<div class="card"><p class="note" style="margin:0">Garmin needs an Intervals.icu account. Pick one above first.</p></div>`;
  const keyField = (label) => `<label for="gkey">${label}</label><input id="gkey" name="gkey" type="password" autocomplete="off" required>`;
  const uses = `Garmin's sleep, HRV, Body Battery, stress and activity load give you Garmin-style readiness and the Readiness page, and if Intervals.icu leaves out rides, sleep or HRV, Watts Next fills them in from Garmin.${rider ? " If you also use the Claude connector, it gets the Garmin tools too, reading only your own data." : " Your Claude connector gets the Garmin tools too."}`;
  if (owner.garminKey) {
    const saved = owner.garminSavedAt ? dayLabel(owner.garminSavedAt.slice(0, 10), { day: "numeric", month: "short", year: "numeric" }) : "";
    // The key box stays hidden until Replace key is pressed (or a replacement just failed, to show why).
    const open = !!err;
    return `<div class="card">${flash}<div class="acct"><div class="grow"><b>Connected</b><span class="note" style="display:block;margin:0">${saved ? `Added ${esc(saved)}` : "Read-only"}</span></div>
<button id="grep" class="ghost small" type="button"${open ? " hidden" : ""} onclick="this.hidden=true;var f=document.getElementById('grepf');f.hidden=false;f.querySelector('input[name=gkey]').focus()">Replace</button>
<form method="post" action="${base}/settings/garmin" onsubmit="return confirm('Remove your Garmin key?')"><input type="hidden" name="action" value="remove"><button class="ghost small" type="submit">Remove</button></form></div>
<form method="post" action="${base}/settings/readiness" class="rsrcform"><span class="note">Readiness on Today:</span><div class="feels"><button type="submit" name="source" value="garmin" class="feel${source !== "watts" ? " on" : ""}">Garmin-style</button><button type="submit" name="source" value="watts" class="feel${source === "watts" ? " on" : ""}">Watts Next's own</button></div></form>${url.searchParams.get("readiness") ? `<p class="ok" style="margin:6px 0 0">Readiness updated.</p>` : ""}
<p class="note">${uses} Read-only. Keys expire after up to a year: when it stops working, create a new one in <a href="${GARMIN_KEY_URL}" target="_blank" rel="noopener">Garmin Connect → Personal API</a> and replace it here.</p>
<form id="grepf" method="post" action="${base}/settings/garmin" style="margin-top:12px"${open ? "" : " hidden"}><input type="hidden" name="action" value="save">${keyField("New key")}
<div class="row" style="margin-top:12px"><button type="submit">Save new key</button><button class="ghost" type="button" onclick="this.form.hidden=true;this.form.reset();document.getElementById('grep').hidden=false">Cancel</button></div></form></div>`;
  }
  return `<form class="card" method="post" action="${base}/settings/garmin">${flash}<p class="note" style="margin-top:0">Optional. Add your own Garmin Personal API key and ${uses} Read-only: it can't change anything in Garmin.</p>
<input type="hidden" name="action" value="save">${keyField("Garmin API key")}
<p class="note">Create one in <a href="${GARMIN_KEY_URL}" target="_blank" rel="noopener">Garmin Connect → Personal API</a>. It's used only to read your own data.</p>
${rider ? `<label class="opt" style="margin-top:12px"><input type="checkbox" name="consent" value="1" required><small>${RIDER_GARMIN_CONSENT}</small></label>` : ""}
<div style="margin-top:12px"><button type="submit">Connect Garmin</button></div></form>`;
}

async function garminAction({ sharedEnv, base, owner, isOwner }, form) {
  const back = (q) => redirect(`${base}/settings?${q}#garmin`);
  const err = (m) => back("garminerr=" + encodeURIComponent(m));
  const id = owner?.athleteId;
  if (!id) return err("Pick an Intervals.icu account first.");
  const opts = { wattsOnly: !isOwner };
  if (form.get("action") === "remove") {
    await setGarminKey(sharedEnv, id, null, null, opts);
    return back("garmin=removed");
  }
  const key = String(form.get("gkey") || "").trim();
  if (!/^[\x21-\x7e]{8,1024}$/.test(key)) return err("Paste your Garmin API key.");
  // Riders replacing a key already agreed when they first added it.
  if (!isOwner && !owner.garminKey && form.get("consent") !== "1") return err("Please tick the box to confirm you understand how your key is used.");
  let token;
  try {
    token = await garminExchange(key);
  } catch (e) {
    return err(String(e?.message || e).replace(/ Create a new one in Garmin Connect.*$/, " Create a new one in Garmin Connect and paste it here.").slice(0, 300));
  }
  if (!(await setGarminKey(sharedEnv, id, key, token, opts))) return err("Couldn't find your account record. Sign out and sign in with Intervals.icu again.");
  return back("garmin=saved");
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
// The owner first, then up to RIDERS_PER_CRON approved riders who opened Watts Next in the last two weeks, most
// recent first, that this morning hasn't reached yet. A Free-plan run may make only 50 requests, and each rider
// takes several (Intervals.icu, the AI coach); anyone left out gets their update when they open Today.
const RIDERS_PER_CRON = 4;

export async function scheduledTrain(env) {
  const owner = await getOwner(env);
  if (owner) {
    const athlete = await athleteInfo(env, owner).catch(() => null);
    await runDaily(env, owner, localDay(athlete?.timezone), { force: true, athlete }).catch((e) => console.log("morning run failed:", String(e?.message || e)));
  }
  const since = addDays(new Date().toISOString().slice(0, 10), -14);
  const riders = Object.entries(await listRiders(env))
    .filter(([, r]) => r.approved && String(r.seen) >= since)
    .sort(([, a], [, b]) => String(b.seen).localeCompare(String(a.seen)));
  let done = 0;
  for (const [id] of riders) {
    if (done >= RIDERS_PER_CRON) break;
    try {
      const rec = await riderRecord(env, id);
      if (!rec) continue;
      const renv = riderEnv(env, id);
      const athlete = await athleteInfo(renv, rec).catch(() => null);
      const today = localDay(athlete?.timezone);
      const plan = await loadPlan(renv);
      if (!plan || plan.adaptedOn === today) continue;
      done++;
      await runDaily(renv, rec, today, { athlete });
    } catch (e) {
      console.log("morning run failed for a rider:", String(e?.message || e));
    }
  }
}
