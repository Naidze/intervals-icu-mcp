// Watts Next (/watts-next): the training coach's router and the handlers behind its forms. The pages are JSX
// components in the *page.tsx / *pages.tsx files.

import { readForm } from "../form.js";
import { pwaResponse } from "./pwa.js";
import { BASE_PATH } from "../config.js";
import { intervals } from "../intervals/api.js";
import { DATE_RE, addDays, hm, sameOrigin } from "../util.js";
import { checkToken, endSession, hasSession, getSession, sessionHash, startSession } from "./auth.js";
import { riderRecord, takeAI, approveRider, deleteRiderData, listRiders, removeRider, riderClaudeKey, riderEnv, setRiderClaudeKey, withClaudeKey, touchRider } from "./rider.js";
import { typedRight } from "./removerider.js";
import { checkClaudeKey, ownerClaudeKey, setOwnerClaudeKey } from "./claude.js";
import { tooMany } from "../limits.js";
import { callbackUri, intervalsOAuthReady, startIntervalsSignIn } from "../intervals/oauth.js";
import { libraryPage, workoutNotFound, workoutPage } from "./workoutpages.js";
import { cleanOwn, copyOf, deleteOwn, finishGym, gymAhead, gymById, gymEvent, gymItems, gymOn, loadBody, loadKit, loadOwn, putGym, refreshOwn, saveBody, saveKit, saveOwn, sendGym, type GymSession } from "./gym.js";
import { exerciseById } from "./exercises.js";
import { exercisePage, exercisesPage, figureHtml, buildPage, gymLibraryPage, sessionPage } from "./gympages.js";
import { logChanges } from "./adapt.js";
import { dailyQuestion, learnAction, learnPage, learnSport, lessonFor, loadLearn, sawLearn, startLearning, testAction, waitingTest } from "./learn.js";
import { lastDone } from "./practice.js";
import { keepWatts, learnNews, rideNews, setupNews, sleepNews, wearNews } from "./news.js";
import { garminOffNews, sawGarminOff, setGarminOff } from "./garminoff.js";
import { keyPage, setupGuide } from "./setup.js";
import { connectPage } from "./connectguide.js";
import { howOf } from "./starttest.js";
import { firstSteps, heardOfKeys, loadStart, lookAround, markStep, stepAction, toldOfKeys } from "./firststeps.js";
import { aboutPage, aboutPost } from "./aboutpage.js";
import { historyPrev, historyScan, loadSuggest, prefsFromForm, saveSuggest, suggestInputs, gymToday, pickAt, sportInstead, gymInstead, suggestToday } from "./suggest.js";
import { dailyHome, setupPage } from "./suggestpage.js";
import { GARMIN_MODEL, garminZones, modelById, modelZones, ownZones, validZones } from "./hrmodels.js";
import { pushZones, restoreZones, withMax } from "./hrsync.js";
import { athleteInfo, getOwner, refreshAthlete, rideByOf, rideHrZones, riderFor, runHrZones, setMyPace, setOwner, setRideBy, setRunBy, thresholds, wearsOf } from "./owner.js";
import { SLEPT, saveWear, sleepIn, wearQuestion } from "./wear.js";
import { SPORTS, parsePace, parseTime, sportOf, thresholdFromRace } from "./sport.js";
import { homeWithPlan } from "./todaypage.js";
import { changeThisWeek, changeWeek, thisWeekPage, createPlan, weekPage, endPlan, newPlanPage, noPlanHome, planPage, setAiDaily, syncNow } from "./planpages.js";
import { changeWhatIf, whatIfPage } from "./seasonpage.js";
import { coachPage, coachPost, coachReply } from "./coachpage.js";
import { hasCoachAI, withTimeout } from "./gemini.js";
import { garminSnapshot, getSnapshot, getTE, putSnapshot, sameSnapshot } from "./garminready.js";
import { applyThresholds, getThrSkip, skipThresholds } from "./garminthr.js";
import { getIcuSnap, sameIcuSnap } from "./icuready.js";
import { readinessPage } from "./readypage.js";
import { testAlert, report } from "./alerts.js";
import { backupsPage, restoreAction } from "./backupspage.js";
import { settingsPage } from "./settingspage.js";
import { approvalEmail, cleanEmail, riderMailReady, setApprovalEmail, tellApproved, testMails } from "./mail.js";
import { agreed, consentPage, mayUseData, saveConsent } from "./consent.js";
import { LOGIN_ERRORS, TOKEN_ERR, loginPage, waitingPage } from "./welcomepage.js";
import { dayAction, dayPage } from "./daypages.js";
import { dailyProgressPage, progressPage } from "./progresspage.js";
import { loadDebrief } from "./debriefcard.js";
import { changeFocus, profilePage } from "./profilepage.js";
import { pastYearsPage, yearPage } from "./year.js";
import { shareCard, sharePage } from "./share.js";
import { RUN_BUDGET_MS, waitBudget, aiRetryDue, checkReadiness, READY_CHECK_MS, readyCheckDue, checkRides, dailyDue, ridesCheckDue, ridesSig, noteDue, renewNote, getCheckin, getLiftTraces, getRideTrace, putCheckin, recordRpe, refreshReadiness, runDaily } from "./daily.js";
import { FIRST_KINDS, MORE_KINDS, REMIND_HOURS, addDevice, dropDevices, loadPush, sendTo, updatePush, validSub, vapid } from "./push.js";
import { kindsOn } from "./pushcard.js";
import { HOURLY_CRON, localHour, rows, runAndTell, tellPending, tellWeek, weekDue } from "./notify.js";
import { laterDue, morningDue, tellLater, tellMorning } from "./reminders.js";
import { loadPlan, removeFutureEvents, savePlan, syncPlan } from "./sync.js";
import { setNight } from "./night.js";
import { thrAt, type Place } from "./place.js";
import { allSessions, weekOf } from "./plan.js";
import { connectCallback, connectStart, handleWebhook, webhookReady } from "./webhook.js";
import { changeRideTargets } from "./ridetargets.js";
import { aboutFor, exportBy, toIntervalsText, useCustom, workoutById } from "./workouts.js";
import { canRecord, cleanLog, loadWeights, recordGym, saveWeights } from "./gymlog.js";
import { followPage } from "./gymfollow.js";
import { gymPlanPage, kitChanged, saveGymPlan } from "./gymplanpage.js";
import { mobilityTip } from "./gymplan.js";
import { FIGURE_SLOT, NEXT_SLOT, NextRide, SIDE_END, SIDE_START, TABS_END, TABS_START, cleanTabs, sideHtml, tabsHtml } from "./layout.js";
import { render } from "./jsx.js";
import { prefetch, readCache } from "./kvread.js";
import { KEEP_HEADER, LIVE_ATTR, WARM_HEADER } from "./pagecache.js";
import { garminExchange } from "../garmin/api.js";
import { accountKey, garminFor, setGarminKey } from "./account.js";
import { garminGet } from "../garmin/api.js";
import type { Env, Plan, Workout } from "../types.js";

// What failed, for the owner (alerts.ts).
const DAILY = "Updating a plan for today", MORNING = "The morning update of a plan";

// Answered without a sign-in: nothing to read ahead for.
const PUBLIC_GET = new Set(["/offline", "/connect", "/figure.js", "/skel.js", "/sw.js", "/manifest.webmanifest"]);
// What every page reads: the plan and the settings loadPlan reads with it, the athlete info, the phone tabs (side
// nav) and the owner's saved Claude key.
const PAGE_KEYS = ["train:plan", "train:athlete", "train:runpace", "train:runby", "train:rideby", "train:hrzones", "train:wear", "train:tabs", "train:claude-key"];

// And what each page reads on top. day: today where the rider is; a wrong guess only costs a read.
function pageKeys(path: string, day: string) {
  const own: Record<string, string[]> = {
    "/": ["train:garmin:" + day, "train:icu:" + day, "train:te:" + day, "train:thrskip", "train:learn"],
    "/learn": ["train:learn"],
    "/readiness": ["train:garmin:" + day, "train:icu:" + day],
    "/progress": ["train:garmin:" + day],
    "/coach": ["train:chat"],
    "/about-you": ["train:brain"],
    "/settings": ["train:push", "train:vapid"],
    "/setup": ["train:push", "train:start"],
  };
  const d = path.match(/^\/day\/(\d{4}-\d{2}-\d{2})$/)?.[1];
  if (path.startsWith("/workouts")) return [...PAGE_KEYS, "train:figure", "train:kit", "train:gym", ...(/\/go$|\/exercise\//.test(path) ? ["train:weights"] : [])];
  return [...PAGE_KEYS, ...(d ? ["train:ride:" + d, "train:te:" + d] : own[path] || [])];
}
// Pages the service worker may keep a copy of (pagecache.ts).
const KEPT = /^\/(|plan|coach|readiness|progress|profile|workouts(\/[a-z0-9-]+)?|about-you|learn|settings|day\/\d{4}-\d{2}-\d{2})$/;

const redirect = (to: string, headers = {}) => new Response(null, { status: 303, headers: { location: to, ...headers } });

export const localDay = (tz: any, d = new Date()) => {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  } catch {
    return d.toISOString().slice(0, 10);
  }
};

// A page view (GET) reads each KV key once and the keys Today needs all together (kvread.ts); the reads go straight
// to KV again once the answer is ready.
export async function handleTrain(request: any, env: any, base: string, path: string, exec: any = null) {
  if (request.method !== "GET" || !env?.USERS) return trainRoutes(request, env, base, path, exec);
  const cache = readCache(env.USERS);
  // Read with the session: the owner's record (a page view by someone else wastes a read).
  const id = env.OWNER_ATHLETE_ID ? String(env.OWNER_ATHLETE_ID) : "";
  // The owner's page data starts with them too (their keys carry no athlete id); other riders' as soon as the session
  // says who they are.
  if (id && !PUBLIC_GET.has(path) && hasSession(request)) prefetch(cache.kv, [accountKey(id), ...pageKeys(path, localDay(request.cf?.timezone))]);
  try {
    return await trainRoutes(request, { ...env, USERS: cache.kv }, base, path, exec);
  } finally {
    cache.end();
  }
}

async function trainRoutes(request: any, env: any, base: string, path: string, exec: any = null) {
  const url = new URL(request.url);
  const method = request.method;

  const app = pwaResponse(base, path, method); // home-screen app files, no sign-in needed
  if (app) return app;

  // Intervals.icu webhook: public, checked by its shared secret (before the same-origin and sign-in checks).
  if (path === "/webhook" && method === "POST") return handleWebhook(request, env, (tz) => localDay(tz), exec);

  if (method === "POST" && !sameOrigin(request)) return new Response("Forbidden", { status: 403 });

  // How to connect a device to Intervals.icu: open to all, new riders do it before or while they wait to be let in.
  if (path === "/connect" && (method === "GET" || method === "HEAD")) return connectPage(base);

  if (path === "/login" && method === "POST") {
    const wait = await tooMany(request, env, "login");
    if (wait) return wait;
    const form = await readForm(request);
    if (!checkToken(form.get("token"), env)) return loginPage(base, env, TOKEN_ERR, 401);
    return redirect(base + "/", { "set-cookie": await startSession(env, base) });
  }
  // "Sign in with Intervals.icu": the callback is the connector's (<BASE_PATH>/intervals/callback, the redirect URL
  // registered on the app), which signs the rider in here, see wattsSignIn. Watts Next's own domain has its own.
  if (path === "/login/intervals" && method === "GET" && intervalsOAuthReady(env)) {
    const wait = await tooMany(request, env, "signin");
    if (wait) return wait;
    return startIntervalsSignIn(env, base ? callbackUri(request, BASE_PATH, env) : url.origin + "/intervals/callback", { purpose: "watts", base }, { sameWorker: !base });
  }

  const session = await getSession(request, env);
  const rider = session ? await riderFor(session, env) : null;
  if (!rider) {
    // HEAD too: crawlers and link checkers ask with it whether the front page is there.
    if (method !== "GET" && method !== "HEAD") return new Response("Sign in first", { status: 401 });
    const why = LOGIN_ERRORS[url.searchParams.get("err") as keyof typeof LOGIN_ERRORS];
    if (why) return loginPage(base, env, why, 200);
    if (session) return loginPage(base, env, "You don't have access to Watts Next any more.", 200, await endSession(request, env, base));
    return loginPage(base, env, "", 200, null, url);
  }

  if (path === "/logout" && method === "POST") {
    // This device's notifications end with its session.
    const sid = await sessionHash(request);
    if (sid) await dropDevices(riderEnv(env, rider.riderId), (s) => s.sid === sid).catch(() => null);
    return redirect(base + "/", { "set-cookie": await endSession(request, env, base) });
  }
  // Leaving is possible before the consent and while waiting too.
  if (path === "/settings/delete" && method === "POST" && !rider.isOwner && (rider.waiting || !agreed(rider.owner))) {
    const renv = riderEnv(env, rider.riderId);
    return deleteMyData(request, { env: renv, sharedEnv: env, base, owner: rider.owner, riderId: rider.riderId, athlete: await athleteInfo(renv, rider.owner, exec).catch(() => null) });
  }
  // Riders agree to the terms and to the use of their health data and AI before anything else, those who were in before
  // it was asked too. The owner runs it all, so they aren't asked.
  if (!rider.isOwner && !agreed(rider.owner)) {
    if (path === "/consent" && method === "POST") {
      const form = await readForm(request);
      if (!(await saveConsent(env, rider.riderId, form))) return consentPage(base, rider, form);
      return redirect(base + "/");
    }
    if (method !== "GET") return new Response("Agree to the terms first", { status: 403 });
    return consentPage(base, rider);
  }
  if (path === "/consent") return redirect(base + "/");
  if (rider.waiting) {
    // Where to send "You're in" (mail.ts); an empty address takes it back.
    if (path === "/notify" && method === "POST" && riderMailReady(env)) {
      const typed = String((await readForm(request)).get("email") || "").trim(), email = cleanEmail(typed);
      if (typed && !email) return waitingPage(base, rider.owner, { email: null, bad: typed });
      if (email !== (await approvalEmail(env, rider.owner))) await setApprovalEmail(env, rider.riderId, email);
      return redirect(base + "/");
    }
    if (method !== "GET") return new Response("Waiting for approval", { status: 403 });
    return waitingPage(base, rider.owner, riderMailReady(env) ? { email: await approvalEmail(env, rider.owner) } : null);
  }

  // From here on, env.USERS reads and writes this rider's own plan, chat and check-ins (rider.js).
  const sharedEnv = env;
  env = riderEnv(env, rider.riderId);
  const owner = rider.owner;
  // A rider's coach chat uses Claude only with their own Anthropic key (riderEnv leaves the owner's out).
  // The owner's key saved in Settings wins over the ANTHROPIC_API_KEY secret (read only where the chat or
  // Settings need it). claudeKey: where the key in use comes from, for Settings.
  // Every AI job the rider sees (chat, Today's note, morning review, plan builds) uses it first.
  // A page's reads all start together (they used to wait for each other, ~100-200 ms each when not cached nearby).
  if (method === "GET") prefetch(env.USERS, pageKeys(path, localDay(request.cf?.timezone)).filter((k) => rider.isOwner || k !== "train:claude-key"));
  if (method === "GET" && path === "/" && !rider.isOwner) prefetch(env.USERS, ["train:start"]);
  let claudeKey: any = null;
  // The Claude key and the athlete info don't depend on each other: read both at once.
  const [key, athlete] = await Promise.all([
    rider.isOwner ? ownerClaudeKey(env).catch(() => null) : riderClaudeKey(sharedEnv, owner),
    owner ? athleteInfo(env, owner, exec).catch(() => null) : null,
  ]);
  if (!rider.isOwner) {
    if (key) env = { ...env, ANTHROPIC_API_KEY: key };
    if (key) claudeKey = { source: "saved", savedAt: owner?.anthropicSavedAt || null };
  } else {
    const saved: any = key;
    if (saved) env = { ...env, ANTHROPIC_API_KEY: saved.key };
    claudeKey = saved ? { source: "saved", savedAt: saved.savedAt } : env.ANTHROPIC_API_KEY ? { source: "secret" } : null;
  }
  const ctx: any = { env, base, url, exec, owner, athlete, ftp: athlete?.ftp || null, thr: thresholds(athlete), isOwner: rider.isOwner, riderId: rider.riderId, sharedEnv, claudeKey };

  // The coach for riders on daily suggestions puts a new pick on the calendar in place of one already sent.
  ctx.sendDaily = (pick: any, date: string) => (pick?.id && workoutById(pick.id) ? sendSuggestion(ctx, workoutById(pick.id)!, date) : Promise.resolve());
  const today = localDay(athlete?.timezone);
  if (!rider.isOwner) ctx.aiAllowed = (kind: any) => takeAI(env, kind, today);
  if (!rider.isOwner && method === "GET") await touchRider(sharedEnv, rider.riderId, today).catch(() => null);
  const res = await signedIn(request, env, base, path, exec, { url, method, owner, athlete, ctx, today });
  // A change from the coach chat, a day page or the week pages leaves today's coach note out of date: it's
  // written again in the background (renewNote does nothing when the note still fits the plan).
  if (method === "POST" && owner && exec?.waitUntil && !NO_RENEW.has(path)) exec.waitUntil(renewNote(env, today, athlete).catch((e) => report(env, "Writing today's note", e)));
  return withNextRide(res, env, base, today, method === "GET" && KEPT.test(path) && !url.search);
}

// The side nav's "Next ride" card (layout.tsx leaves a slot for it): the next planned session from today on, read
// from the saved plan. Without a plan, Plan leaves the side nav, the phone tabs and the More sheet (Today offers to
// make one). Forms shown again with an error (400) get the same nav. Pages without the nav, redirects and other
// answers pass through untouched.
async function withNextRide(res: Response, env: Env, base: string, today: string, keep = false) {
  if (!res || (res.status !== 200 && res.status !== 400) || !(res.headers.get("content-type") || "").startsWith("text/html")) return res;
  const page = await res.text();
  let card = "", hasPlan = true;
  if (page.includes(NEXT_SLOT)) {
    const plan = await env.USERS.get<any>("train:plan", "json").catch(() => undefined);
    hasPlan = plan !== null; // a failed read (undefined) keeps Plan in the nav
    if (plan?.weeks) {
      useCustom(plan.custom);
      const s = allSessions(plan).find((x) => x.date >= today && x.status === "planned" && workoutById(x.workoutId));
      const w = s && workoutById(s.workoutId);
      if (s && w) {
        const when = s.date === today ? "Today" : s.date === addDays(today, 1) ? "Tomorrow" : new Date(s.date + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short", timeZone: "UTC" });
        const sub = [hm(w.duration), w.tss ? `${Math.round(w.tss)} TSS` : null].filter(Boolean).join(" · ");
        card = render(NextRide({ base, sport: sportOf(w), href: `/day/${s.date}`, label: w.sport === "run" ? "Next run" : "Next ride", when, name: w.name, sub }));
      }
    }
  }
  let out = page.replace(NEXT_SLOT, card);
  if (out.includes(FIGURE_SLOT)) out = out.replace(FIGURE_SLOT, out.includes('id="figure"') ? "" : figureHtml(base, await loadBody(env)));
  // The phone tabs: the rider's own pick (Settings, Phone tabs) in place of the default ones.
  const a = out.indexOf(TABS_START), b = out.indexOf(TABS_END);
  if (a >= 0 && b > a) {
    const saved = await env.USERS.get<any>("train:tabs", "json").catch(() => null);
    if (saved || !hasPlan) {
      const active = (out.slice(a, b).match(/data-active="([^"]*)"/) || [])[1] ?? "";
      out = out.slice(0, a) + tabsHtml(base, active, cleanTabs(saved), hasPlan) + out.slice(b + TABS_END.length);
      const c = out.indexOf(SIDE_START), d = out.indexOf(SIDE_END);
      if (!hasPlan && c >= 0 && d > c) out = out.slice(0, c) + sideHtml(base, active, false) + out.slice(d + SIDE_END.length);
    }
  }
  const headers = new Headers(res.headers);
  // A page in the middle of an update (today's data or note) reloads itself when that's done: no copy of it is kept.
  headers.set(KEEP_HEADER, keep && res.status === 200 && !out.includes('id="refreshing"') && !out.includes('id="snap-wait"') && !out.includes('id="note-stale"') ? "1" : "no");
  return new Response(out, { status: res.status, headers });
}

// Settings, Phone tabs: the four tabs a rider wants on their phone. Each select saves as it changes; picking a page
// another slot already shows swaps the two. "reset" goes back to the defaults.
async function saveTabs({ env, base }: any, form: any) {
  if (form.get("reset")) {
    await env.USERS.delete("train:tabs");
    return redirect(`${base}/settings?tabs=reset#tabs`);
  }
  const old = cleanTabs(await env.USERS.get("train:tabs", "json").catch(() => null));
  const picked = [0, 1, 2, 3].map((i) => String(form.get("t" + i) ?? old[i]));
  for (let i = 0; i < 4; i++) {
    if (picked[i] === old[i]) continue;
    const j = picked.findIndex((p, k) => k !== i && p === picked[i]);
    if (j >= 0) picked[j] = old[i];
  }
  await env.USERS.put("train:tabs", JSON.stringify(cleanTabs(picked)));
  return redirect(`${base}/settings?tabs=saved#tabs`);
}

// A page shown from the saved plan asks /rides/check for new rides after it loads, and reloads when one came in.
// With ?ready=1 (Today, the Readiness page) it also reads the latest Garmin / Intervals.icu data for today's
// readiness (no AI, at most every 5 min), and the page reloads when readiness changed.
// snap: the page shows Garmin's numbers (Readiness), so it reloads when any of those changed too.
// Never twice within a minute: a page read back from KV can lag behind what the check saved.
// A page still waiting for its first Garmin data (id="snap-wait") says so when the check brings none.
const RIDES_JS = (base: any, ready = false, snap = false) => `fetch('${base}/rides/check${ready ? "?ready=1" : ""}${snap ? (ready ? "&" : "?") + "snap=1" : ""}',{method:'POST',credentials:'same-origin',cache:'no-store'}).then(function(r){return r.json();}).then(function(o){if(!o.changed||document.querySelector('.busy,.skel-go'))return none();var k='wn-reload:'+location.pathname,t=0;try{t=+sessionStorage.getItem(k)||0;sessionStorage.setItem(k,Date.now());}catch(e){}if(Date.now()-t>6e4)location.reload();else none();}).catch(none);function none(){var w=document.getElementById('snap-wait');if(w){w.className='note';w.textContent=w.dataset.none;}}`;
async function ridesCheck(res: any, base: any, ready = false, snap = false) {
  res = await res;
  const html = (await res.text()).replace("</body>", `<script ${LIVE_ATTR}>${RIDES_JS(base, ready, snap)}</script></body>`);
  return new Response(html, { status: res.status, headers: res.headers });
}

// Whether Garmin's numbers on the Readiness page need reading on their own: there are none for today yet, or they're
// over 5 minutes old and today has no readiness (whose own check, readyCheckDue, reads them too). The snapshot's own
// time isn't enough to go by: it is only saved when the numbers change (kvquiet.ts), so it often looks old.
const snapDue = (plan: Plan | null, snap: any, today: string) =>
  !snap || (plan?.readiness?.date !== today && !(Date.now() - Date.parse(snap.at || "") < READY_CHECK_MS));
// The same for Intervals.icu's numbers, which a rider without a plan also gets the score from. With a plan, today's
// readiness brings them; until that is there they're read on their own.
const icuDue = (plan: Plan | null, snap: any, icu: any, today: string) =>
  (!plan || (!snap && plan.readiness?.date !== today)) && !(Date.now() - Date.parse(icu?.at || "") < READY_CHECK_MS);
async function readSnapshot(env: Env, owner: any, today: string) {
  const snap = await garminSnapshot(env, owner, today, (p, f) => withTimeout(p, 8000, "data").catch(() => f)).catch(() => null);
  if (snap) await putSnapshot(env, today, snap).catch(() => null);
  return snap;
}

// These run the daily update themselves (which writes the note), or don't touch the plan.
const NO_RENEW = new Set(["/refresh", "/checkin", "/first-steps", "/news", "/learn", "/night", "/plan", "/logout", "/rides/check", "/push/on", "/push/off", "/push/test", "/settings/push"]);

async function signedIn(request: any, env: Env, base: string, path: string, exec: any, { url, method, owner, athlete, ctx, today }: any) {
  // Fetched ahead by the service worker, not opened by the rider: the saved page only, no updates, no AI.
  const warm = method === "GET" && !!request.headers.get(WARM_HEADER);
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
        if (!warm) exec.waitUntil(runDaily(env, owner, today, { athlete, budgetMs: RUN_BUDGET_MS }).catch((e) => report(env, DAILY, e)));
      }
    } else {
      // First visit of the day adapts the plan (the cron job usually got there first).
      plan = owner ? await runDaily(env, owner, today, { athlete, budgetMs: RUN_BUDGET_MS }).catch(() => loadPlan(env)) : await loadPlan(env);
    }
    // The AI coach couldn't answer earlier today: ask again in the background (the page doesn't wait).
    if (!warm && !updating && owner && exec?.waitUntil && aiRetryDue(plan!, today)) exec.waitUntil(runDaily(env, owner, today, { force: true, athlete, budgetMs: RUN_BUDGET_MS }).catch((e) => report(env, DAILY, e)));
    // The note no longer fits the plan (changed since it was written): write it again in the background.
    else if (!warm && !updating && owner && exec?.waitUntil && noteDue(plan!, today)) exec.waitUntil(renewNote(env, today, athlete).catch((e) => report(env, "Writing today's note", e)));
    // The debrief needs the trace, so it follows it while the other reads run beside them. While the day's first
    // update runs it is left out: the page reloads by itself when that's done.
    const ride = plan && allSessions(plan).some((x) => x.date === today && x.status === "done") ? getRideTrace(env, today) : null;
    // New riders' first steps (firststeps.tsx).
    const starting = ctx.isOwner ? null : loadStart(env);
    const guideFor = async (how: any) => firstSteps(ctx, await starting, { ...how, warm, ua: request.headers.get("user-agent") || "" }).catch(() => null);
    const [trace, debrief, liftTrace, gsnap, icu, te, thrSkip, guide, kit, learn, tested, keysTold, garminNote] = await Promise.all([
      ride,
      ride && !updating ? ride.then((t) => loadDebrief(env, plan!, today, t)) : null,
      plan ? getLiftTraces(env, plan, today) : null,
      plan && garminFor(owner) ? getSnapshot(env, today) : null,
      getIcuSnap(env, today),
      plan && garminFor(owner) ? getTE(env, today) : null,
      plan && garminFor(owner) ? getThrSkip(env) : null,
      plan ? guideFor({ plan }) : null,
      // Only read when Today has stretches to offer (left out like the debrief while the first update runs).
      plan && !updating && mobilityTip(plan, today, null) ? loadKit(env).catch(() => null) : null,
      loadLearn(env),
      plan && !updating ? waitingTest(env, plan, today).catch(() => null) : null,
      // Riders with both keys have nothing to hear.
      (owner?.garminKey && ctx.claudeKey) || heardOfKeys(env),
      garminOffNews(ctx),
    ]);
    const lesson = lessonFor(learn, plan, today, athlete);
    // ... or what's new since an earlier rider joined (news.tsx), when nothing else asks for attention.
    const news = (how: any) => (owner && !lesson && !tested ? rideNews(ctx, how) || wearNews(ctx, icu) || sleepNews(ctx, icu) || learnNews(ctx, learn) || (keysTold ? null : setupNews(ctx)) : null);
    // The question of the day comes last: only when nothing else is there to read or answer.
    const daily = (sport: "ride" | "run", other: unknown) => (lesson || tested || other || updating ? null : dailyQuestion(learn, sport, ctx.thr, today));
    if (!plan) {
      const st = await loadSuggest(env);
      if (st.prefs && owner) {
        const top = garminNote || (await guideFor({ prefs: st.prefs })) || news({ prefs: st.prefs });
        return suggestHome({ ...ctx, lesson, daily: daily(learnSport(null, st.prefs.sport).own, top), guide: top }, st, today);
      }
      return noPlanHome(base, athlete, ctx.ftp, !owner, owner && (await starting) ? await lookAround(owner, today) : null);
    }
    const top = garminNote || guide || news({ plan });
    const res = homeWithPlan({ ...ctx, trace, debrief, liftTrace, updating, gsnap, icu, te, thrSkip, guide: top, kit, lesson, tested, daily: daily(learnSport(plan, undefined).own, top) }, plan, today);
    return bg && !updating && (ridesCheckDue(plan) || readyCheckDue(plan, today, owner)) ? ridesCheck(res, base, true) : res;
  }
  // Lessons for riders new to all this, and what a test found (learn.tsx).
  if (path === "/learn" && method === "GET") {
    const [plan, l] = await Promise.all([loadPlan(env), loadLearn(env)]);
    const show = learnSport(plan, plan ? undefined : (await loadSuggest(env)).prefs?.sport, url.searchParams.get("s"));
    return learnPage(ctx, plan, show, l, today, await lastDone(env, plan, show.sport).catch(() => null));
  }
  if (path === "/learn" && method === "POST") return learnAction(ctx, await readForm(request), today);
  if (path === "/test" && method === "POST") return testAction(ctx, await readForm(request), today);
  if (path === "/setup" && method === "GET") return setupGuide(ctx, today, request.headers.get("user-agent") || "");
  if (path === "/first-steps" && method === "POST") {
    const form = await readForm(request);
    if (!ctx.isOwner) await stepAction(env, form);
    return redirect(base + (form.get("back") === "setup" ? "/setup" : "/"));
  }
  if (path === "/news" && method === "POST") {
    const form = await readForm(request), learn = form.get("learn"), setup = form.get("setup");
    if (form.get("garmin")) {
      await sawGarminOff(env, owner);
      return redirect(base + "/");
    }
    if (setup) {
      await toldOfKeys(env);
      return redirect(base + (setup === "open" ? "/setup" : "/"));
    }
    if (learn) {
      await sawLearn(env, today);
      return redirect(base + (learn === "open" ? "/learn" : "/"));
    }
    await keepWatts(env, athlete);
    return redirect(base + "/");
  }
  // Looks for rides uploaded since the last check (Intervals.icu, at most every 3 min) after a page has shown; the
  // page reloads only when something changed.
  if (path === "/rides/check" && method === "POST") {
    const wantIcu = url.searchParams.get("snap") === "1" && !!owner, wantSnap = wantIcu && garminFor(owner);
    const [before, snapBefore, icuBefore] = await Promise.all([loadPlan(env), wantSnap ? getSnapshot(env, today) : null, wantIcu ? getIcuSnap(env, today) : null]);
    if (!owner || (!before && !wantIcu)) return Response.json({ changed: false });
    const wantReady = url.searchParams.get("ready") === "1";
    // Garmin's numbers on their own, when the readiness check below won't read them.
    const alone = wantSnap && !(wantReady && readyCheckDue(before, today, owner)) && snapDue(before, snapBefore, today) ? readSnapshot(env, owner, today) : null;
    const icuAlone = wantIcu && icuDue(before, snapBefore, icuBefore, today) ? suggestInputs(env, owner, today).catch(() => null) : null;
    const sig = before && ridesSig(before);
    const plan = before && (await checkRides(env, owner, today, before, athlete?.ftp).catch(() => null));
    // After the ride check (it saves the plan first), so the two never overwrite each other.
    const ready = before && wantReady ? await checkReadiness(env, owner, today).catch(() => null) : null;
    const snap = ready?.snap || (await alone);
    const snapNew = !!(wantSnap && snap && !sameSnapshot(snap, snapBefore));
    // Intervals.icu's numbers count only where the page shows them: without Garmin's, or for the score without a plan.
    await icuAlone;
    const icu = wantIcu && (!before || !(snap || snapBefore)) ? await getIcuSnap(env, today) : null;
    const icuNew = !!icu && !sameIcuSnap(icu, icuBefore);
    return Response.json({ changed: (!!plan && ridesSig(plan) !== sig) || !!ready?.changed || snapNew || icuNew }, { headers: { "cache-control": "no-store" } });
  }
  if (path === "/plan" && method === "GET") {
    const plan = exec?.waitUntil ? await loadPlan(env) : await checkRides(env, owner, today, (await loadPlan(env))!, athlete?.ftp).catch(() => loadPlan(env));
    if (!plan) return (await loadSuggest(env)).prefs ? dailyProgressPage(ctx, today) : redirect(base + "/plan/new");
    return exec?.waitUntil && owner && ridesCheckDue(plan) ? ridesCheck(planPage(ctx, plan, today), base) : planPage(ctx, plan, today);
  }
  if (path === "/plan/new" && method === "GET") {
    const plan = await loadPlan(env);
    // First plan: the form is filled in from the last 90 days on Intervals.icu.
    const starting = !plan && !ctx.isOwner && !!(await loadStart(env));
    const [hist, wear] = await Promise.all([!plan && owner ? history(owner, today) : null, wearQuestion(ctx, today, starting)]);
    return newPlanPage(base, today, "", hist ? historyPrev(hist) : null, plan, hasCoachAI(env), hist, athlete, starting, wear);
  }
  if (path === "/suggest/setup" && method === "GET") {
    const st = await loadSuggest(env);
    const starting = !st.prefs && !ctx.isOwner && !!(await loadStart(env));
    const [hist, wear] = await Promise.all([!st.prefs && owner ? history(owner, today) : null, wearQuestion(ctx, today, starting)]);
    return setupPage(ctx, st, hist, "", starting, wear);
  }
  if (path === "/suggest/setup" && method === "POST") {
    const st = await loadSuggest(env);
    const form = await readForm(request);
    const prefs = prefsFromForm(form);
    if ("error" in prefs) return setupPage(ctx, st, null, prefs.error, false, form.get("wear") ? { now: wearsOf(form.get("wear")) } : null);
    // What rides go by, when this rider does any.
    const ride = prefs.sport === "run" ? null : rideByOf(form);
    if (ride) await setRideBy(env, ride);
    await saveWear(env, form);
    if ((ride?.by || athlete?.rideBy) === "hr") prefs.hr = true;
    if (!st.prefs && howOf(form) === "new") await startLearning(env, today).catch(() => null);
    st.prefs = prefs;
    delete st.picks[today]; // picked again with the new preferences
    await saveSuggest(env, st, today);
    return redirect(base + "/");
  }
  if (path === "/suggest" && method === "POST") return suggestAction(ctx, await readForm(request), today);
  if (path === "/plan/week" && method === "GET") {
    const plan = await loadPlan(env);
    return plan ? weekPage(base, plan) : redirect(base + "/plan/new");
  }
  if (path === "/plan/week" && method === "POST") return changeWeek(ctx, await readForm(request), today);
  if (path === "/plan/strength" && method === "GET") {
    const [plan, kit] = await Promise.all([loadPlan(env), loadKit(env)]);
    return plan ? gymPlanPage(base, plan, kit, today) : redirect(base + "/plan/new");
  }
  if (path === "/plan/strength" && method === "POST") return saveGymPlan(ctx, await readForm(request), today);
  if (path === "/plan/thisweek" && method === "GET") {
    const plan = await loadPlan(env);
    return plan && weekOf(plan, today) ? thisWeekPage(base, plan, today) : redirect(base + (plan ? "/plan" : "/plan/new"));
  }
  if (path === "/plan/thisweek" && method === "POST") return changeThisWeek(ctx, await readForm(request), today);
  if (path === "/plan/whatif" && method === "GET") {
    const plan = await loadPlan(env);
    if (!plan) return redirect(base + "/plan/new");
    return today < plan.goal.date! ? whatIfPage(ctx, plan, today) : redirect(base + "/plan");
  }
  if (path === "/plan/whatif" && method === "POST") return changeWhatIf(ctx, await readForm(request), today);
  if (path === "/plan/daily" && method === "POST") return setAiDaily(ctx, await readForm(request), today);
  if (path === "/plan" && method === "POST") return createPlan(ctx, await readForm(request), today);
  // Refresh today's readiness, adjustments and note (new sleep or HRV data synced after the morning run).
  // The new readiness is worked out and shown straight away; the adjustments and the coach's note follow after
  // the answer (waitUntil), so a slow AI never holds the page. Today checks /refresh/status, then reloads.
  if (path === "/refresh" && method === "POST") {
    if (!owner) return redirect(base + "/");
    const since = Date.now();
    if (exec?.waitUntil) await refreshReadiness(env, owner, today).catch((e) => report(env, "Reading today's readiness", e));
    const job = runDaily(env, owner, today, { force: true, fresh: true, athlete, budgetMs: RUN_BUDGET_MS }).catch((e) => report(env, DAILY, e));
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
    const form = await readForm(request);
    // The slider's words post "pick"; the slider itself posts "feel", counted only once it was moved ("set" = 1).
    const feel = Number(form.get("pick") || (form.get("set") === "0" ? 0 : form.get("feel"))), slept = Number(form.get("slept"));
    const prev: any = (await getCheckin(env, today)) || {};
    await putCheckin(env, today, { feel: feel >= 1 && feel <= 5 ? feel : prev.feel || null, ...(SLEPT[slept] ? { slept } : prev.slept ? { slept: prev.slept } : {}), sick: form.get("sick") === "1", at: new Date().toISOString() });
    if (!ctx.isOwner) await markStep(env, "checkin").catch(() => null);
    // Daily suggestions (riders without a watch check in there): picked again, unless it's sent or one they chose.
    const st = await loadSuggest(env), pick = st.picks[today];
    if (pick && !pick.sent && !pick.seed && !pick.gym && !pick.back && !(await loadPlan(env))) {
      delete st.picks[today];
      await saveSuggest(env, st, today);
    }
    if (owner) await runDaily(env, owner, today, { force: true, athlete, budgetMs: waitBudget(env) }).catch((e) => report(env, DAILY, e));
    return redirect(base + "/");
  }
  // Leave last night's watch data out of readiness (ignore=1) or count it again (ignore=0), night.ts.
  if (path === "/night" && method === "POST") {
    const form = await readForm(request);
    const plan = await loadPlan(env);
    if (plan) {
      setNight(plan, today, form.get("ignore") === "1");
      await savePlan(env, plan);
      if (owner) await runDaily(env, owner, today, { force: true, athlete, budgetMs: waitBudget(env) }).catch((e) => report(env, DAILY, e));
    }
    return redirect(base + (form.get("back") === "readiness" ? "/readiness" : "/"));
  }
  if (path === "/rpe" && method === "POST") {
    const form = await readForm(request);
    const rpe = Number(form.get("rpe")), date = String(form.get("date") || "");
    if (DATE_RE.test(date) && rpe >= 1 && rpe <= 10) await recordRpe(env, owner, date, rpe, today);
    return redirect(base + "/");
  }
  const dm = path.match(/^\/day\/(\d{4}-\d{2}-\d{2})$/);
  if (dm) {
    const plan = await loadPlan(env);
    if (!plan) return redirect(base + "/plan/new");
    if (method === "GET") {
      const ride = getRideTrace(env, dm[1]);
      const [trace, debrief, liftTrace, te] = await Promise.all([ride, ride.then((t) => loadDebrief(env, plan, dm[1], t)), getLiftTraces(env, plan, dm[1]), garminFor(owner) ? getTE(env, dm[1]) : null]);
      return dayPage({ ...ctx, trace, debrief, liftTrace, te }, plan, dm[1], today);
    }
    if (method === "POST") return dayAction(ctx, dm[1], await readForm(request), today);
  }
  const sm = path.match(/^\/share\/(\d{4}-\d{2}-\d{2})(?:\/([A-Za-z0-9_-]+))?$/);
  if (sm && method === "GET") {
    const plan = await loadPlan(env);
    if (!plan) return redirect(base + "/");
    const [, date, id = ""] = sm;
    const card = shareCard(plan, date, id ? null : await getRideTrace(env, date), id ? await getLiftTraces(env, plan, date) : null, id);
    const back = url.searchParams.get("back") === "today" ? base + "/" : `${base}/day/${date}`;
    return card ? sharePage(base, card, back) : redirect(back);
  }
  if (path === "/plan/put" && method === "POST") {
    const form = await readForm(request);
    const date = String(form.get("date") || "");
    if (!DATE_RE.test(date)) return redirect(base + "/plan");
    return dayAction(ctx, date, form, today);
  }
  if (path === "/about-you" && method === "GET") return aboutPage(ctx, await loadPlan(env));
  if (path === "/about-you" && method === "POST") return aboutPost(ctx, await readForm(request), await loadPlan(env));
  if (path === "/coach" && method === "GET") return coachPage(ctx, await loadPlan(env), today);
  if (path === "/coach/reply" && method === "GET") return coachReply(ctx, url.searchParams.get("cid"), today);
  if (path === "/coach" && method === "POST") return coachPost(ctx, await readForm(request), today, (request.headers.get("accept") || "").includes("application/json"));
  // Readiness page: the day's saved Garmin snapshot, at once, or without one Intervals.icu's numbers (icuready.ts). It
  // never waits for either (up to 8 s): they and
  // readiness are checked again after the page shows (rides check with ready=1 and snap=1), like on Today, and the
  // day's first visit says the data is on its way. Without waitUntil (tests, the demo) it reads Garmin first.
  if (path === "/readiness" && method === "GET") {
    let [plan, snap, icu] = await Promise.all([loadPlan(env), owner?.garminOff ? null : getSnapshot(env, today), getIcuSnap(env, today)]);
    const due = owner && garminFor(owner) && snapDue(plan, snap, today);
    if (exec?.waitUntil) {
      const ready = owner && readyCheckDue(plan, today, owner);
      const icuToo = owner && icuDue(plan, snap, icu, today);
      const page = readinessPage(ctx, plan, snap, today, { icu, loading: ready || due || icuToo });
      return ready || due || icuToo ? ridesCheck(page, base, ready, true) : page;
    }
    if (due) snap = (await readSnapshot(env, owner, today)) || snap;
    if (owner && icuDue(plan, snap, icu, today)) {
      await suggestInputs(env, owner, today).catch(() => null);
      icu = await getIcuSnap(env, today);
    }
    return readinessPage(ctx, plan, snap, today, { icu });
  }
  // Copy Garmin's FTP / LTHR into Intervals.icu (or hide the offer on Today until Garmin's numbers change).
  if (path === "/thresholds" && method === "POST" && owner) {
    const form = await readForm(request);
    const val = (k: string, lo: number, hi: number) => {
      const n = Math.round(Number(form.get(k)));
      return Number.isFinite(n) && n >= lo && n <= hi ? n : null;
    };
    const vals = { ftp: val("ftp", 50, 600), lthr: val("lthr", 100, 230) };
    const to = form.get("back");
    const back = base + (to === "readiness" ? "/readiness" : to === "settings" ? "/settings" : "/");
    const hash = to === "settings" ? "#ftp" : "";
    if (!vals.ftp && !vals.lthr) return redirect(back);
    if (form.get("do") === "skip") {
      await skipThresholds(env, vals);
      return redirect(back);
    }
    try {
      const done = await applyThresholds(owner.cred, vals);
      await env.USERS.delete("train:athlete").catch(() => null);
      // A zone model picked in Settings follows the LTHR, in Intervals.icu too.
      if (vals.lthr && athlete?.myHr?.model && !athlete.myHr.max)
        await athleteInfo(env, owner).then((a) => pushZones(env, owner.cred, a, { model: a.myHr.model })).catch((e) => console.log("zones not updated:", String(e?.message || e)));
      return redirect(`${back}?thr=${done}${hash}`);
    } catch (e: any) {
      console.log("threshold update failed:", String(e?.message || e));
      return redirect(`${back}?threrr=${e?.scope ? "scope" : "failed"}${hash}`);
    }
  }
  if (path === "/settings/readiness" && method === "POST") {
    const plan = await loadPlan(env);
    if (plan) {
      plan.readinessSource = (await readForm(request)).get("source") === "watts" ? "watts" : undefined;
      await savePlan(env, plan);
      if (owner) await refreshReadiness(env, owner, today).catch((e) => report(env, "Reading today's readiness", e));
    }
    return redirect(base + "/settings?readiness=1#source");
  }
  // The year in cards: any year by its number, or the list of past years.
  const ym = path.match(/^\/year(?:\/(20\d\d))?$/);
  if (ym && method === "GET") {
    if (!ym[1]) return pastYearsPage(ctx, today);
    const year = Number(ym[1]);
    return year > Number(today.slice(0, 4)) ? redirect(`${base}/progress`) : yearPage(ctx, year, today);
  }
  if (path === "/progress" && method === "GET") {
    const plan = exec?.waitUntil ? await loadPlan(env) : await checkRides(env, owner, today, (await loadPlan(env))!, athlete?.ftp).catch(() => loadPlan(env));
    // Training status from the day's Garmin snapshot (Readiness and Today keep it fresh).
    const snap = owner && garminFor(owner) ? await getSnapshot(env, today).catch(() => null) : null;
    if (!plan) return (await loadSuggest(env)).prefs ? dailyProgressPage(ctx, today, snap) : redirect(base + "/plan/new");
    return exec?.waitUntil && owner && ridesCheckDue(plan) ? ridesCheck(progressPage(ctx, plan, today, snap), base) : progressPage(ctx, plan, today, snap);
  }
  if (path === "/profile" && method === "GET") return profilePage(ctx, await loadPlan(env), today);
  if (path === "/profile" && method === "POST") return changeFocus(ctx, await readForm(request), today);
  if (path === "/plan/sync" && method === "POST") return syncNow(ctx, today);
  if (path === "/plan/end" && method === "POST") return endPlan(ctx, today);
  const kit = () => loadKit(env);
  if (path === "/workouts" && method === "GET") return ["strength", "mobility"].includes(url.searchParams.get("s")) ? gymLibraryPage(ctx, await kit(), await loadOwn(env)) : libraryPage(ctx);
  if (path === "/workouts/exercises" && method === "GET") return exercisesPage(ctx, await kit(), await loadOwn(env));
  if (path === "/workouts/kit" && method === "POST") {
    const form = await readForm(request), back = String(form.get("back") || "");
    await saveKit(env, form.getAll("kit").map(String));
    await kitChanged(env, owner, form.getAll("kit").map(String), today);
    return redirect(base + (/^\/workouts[/?]/.test(back) ? back : "/workouts?s=strength"));
  }
  // Building a session: a new one, a copy of a library one (its id), or changing an own one.
  const bm = path.match(/^\/workouts\/build(?:\/([a-z0-9-]+))?$/);
  if (bm && method === "GET") {
    const id = bm[1] || "", [k, own] = await Promise.all([kit(), loadOwn(env)]), from = gymById(id) || own.find((o) => o.id === id);
    if (id && !from) return workoutNotFound(base);
    const kind = String(url.searchParams.get("s"));
    return buildPage(ctx, from ? copyOf(from, k) : cleanOwn({ kind: ["mobility", "physio"].includes(kind) ? kind : "strength" }).s, k, from && !from.own ? from : null);
  }
  if (bm && method === "POST") return saveSession(ctx, await readForm(request), today);
  const xm = path.match(/^\/workouts\/exercise\/([a-z0-9]+)$/);
  if (xm && method === "GET") {
    const x = exerciseById(xm[1]);
    return x ? exercisePage(ctx, x, (await loadWeights(env))[x.id]) : workoutNotFound(base);
  }
  const gm = path.match(/^\/workouts\/session\/([a-z0-9-]+)(\/put|\/delete|\/go|\/done|\/record)?$/);
  if (gm) {
    const [k, plan, own] = await Promise.all([kit(), loadPlan(env), gm[1].startsWith("my-") ? loadOwn(env) : ([] as GymSession[])]);
    // A deleted own session still opens from the days it's on.
    const s = gymById(gm[1]) || own.find((o) => o.id === gm[1]) || Object.keys(plan?.gym || {}).flatMap((d) => gymOn(plan, d)).find((x) => x.s.id === gm[1])?.s;
    if (!s) return workoutNotFound(base);
    if (!gm[2] && method === "GET") return sessionPage(ctx, s, k, today, plan, "", own.includes(s));
    if (gm[2] === "/delete" && method === "POST") {
      await deleteOwn(env, s.id);
      return redirect(`${base}/workouts?s=${s.kind}&c=own`);
    }
    const onDay = gymOn(plan, today).find((x) => x.s.id === s.id), picked = s.own ? undefined : onDay?.e.x;
    if (gm[2] === "/go" && method === "GET") return followPage(base, s, k, today, picked, !!plan, await loadWeights(env));
    if (gm[2] === "/done" && method === "POST") {
      // Followed to the end. The day it was started, also when that was just before midnight.
      const form = await readForm(request), date = String(form.get("date") || "");
      if (!plan || ![today, addDays(today, -1)].includes(date)) return Response.json({ error: "Not that day." }, { status: 400 });
      const items = gymItems(s, k || [], picked), log = cleanLog(s, items, form.get("log"));
      // When it was, by the phone's clock, or by its length if that clock is off.
      const now = Date.now(), min = Math.max(1, Math.min(360, Number(form.get("min")) || 1)), clock = (v: any, d: number) => (Number(v) > now - 36 * 3600e3 && Number(v) <= now + 60e3 ? Number(v) : d);
      const at = clock(form.get("at"), now), from = Math.min(clock(form.get("from"), at - min * 60e3), at - 60e3);
      finishGym(plan, s, items, date, { min, sets: form.get("sets"), of: form.get("of"), rpe: form.get("rpe"), log, from, at });
      await savePlan(env, plan);
      await saveWeights(env, log, date, Number(form.get("rpe")) || undefined).catch((e: any) => console.log("weights not saved:", String(e?.message || e)));
      return Response.json({ to: date === today ? `${base}/` : `${base}/day/${date}` });
    }
    if (gm[2] === "/record" && method === "POST") {
      const date = String((await readForm(request)).get("date") || ""), e = gymOn(plan, date).find((x) => x.s.id === s.id)?.e, to = date === today ? `${base}/` : `${base}/day/${date}`;
      if (!plan || !owner || !e || !canRecord(plan, date, s, e, today)) return redirect(to);
      try {
        await recordGym(owner.cred, s, e, date, athlete?.timezone);
      } catch (err: any) {
        return redirect(`${to}?setserr=1`);
      }
      await savePlan(env, plan);
      return redirect(to);
    }
    if (gm[2] === "/put" && method === "POST") return useSession(ctx, s, await readForm(request), today);
  }
  const wm = path.match(/^\/workouts\/([a-z0-9-]+)(\/send)?$/);
  if (wm) {
    // A coach-built workout (plan.custom) is only for the rider whose plan has it: the registry of them is shared
    // by everyone the Worker serves (workouts.js useCustom).
    let w = workoutById(wm[1]);
    if (w?.custom && !(await loadPlan(env))?.custom?.[w.id]) w = null;
    if (!w) return workoutNotFound(base);
    if (!wm[2] && method === "GET") return workoutPage(ctx, w, localDay(athlete?.timezone), "", await loadPlan(env));
    if (wm[2] && method === "POST") return sendWorkout(ctx, w, await readForm(request));
  }
  if (path === "/settings" && method === "GET") return settingsPage({ ...ctx, today });
  if (path === "/settings/delete" && method === "POST" && !ctx.isOwner) return deleteMyData(request, ctx);
  if (path === "/settings/ride" && method === "POST") return saveRideTargets(ctx, await readForm(request), today);
  if (path === "/settings/wear" && method === "POST") {
    const [form, icu] = await Promise.all([readForm(request), getIcuSnap(env, today)]);
    const seen = sleepIn(icu), to = await saveWear(env, form, seen);
    if (form.get("back") !== "today") return redirect(`${base}/settings?wear=1#wear`);
    // They wear one, but nothing comes in: how to connect it.
    return redirect(base + (to === "night" && !seen ? "/setup#connect" : "/"));
  }
  if (path === "/settings/pace" && method === "POST") return savePace(ctx, await readForm(request));
  if (path === "/settings/hrzones" && method === "POST") return saveHrZones(ctx, await readForm(request));
  if (path === "/settings/garmin" && method === "POST") return garminAction(ctx, await readForm(request));
  if (path.startsWith("/push/") && method === "POST") return pushAction(request, env, path, base);
  if (path === "/settings/push" && method === "POST") return savePushKinds(ctx, request);
  if (path === "/settings/tabs" && method === "POST") return saveTabs(ctx, await readForm(request));
  if (path === "/settings/figure" && method === "POST") {
    const form = await readForm(request);
    await saveBody(env, String(form.get("body") || ""));
    return form.get("ask") ? new Response(null, { status: 204 }) : redirect(`${base}/settings?figure=saved#figure`);
  }
  if (path === "/settings/claude" && method === "POST") return claudeKeyAction(ctx, await readForm(request));
  // Picking the account, riders and the Intervals.icu webhook are the owner's.
  if (path.startsWith("/settings/") && !ctx.isOwner) return redirect(base + "/settings");
  if (path === "/settings" && method === "POST" && !ctx.isOwner) return redirect(base + "/settings");
  if (path === "/settings/riders" && method === "POST") return ridersAction(ctx, await readForm(request));
  if (path === "/settings/garminkeys" && method === "POST") {
    await setGarminOff(env, (await readForm(request)).get("to") === "off");
    return redirect(`${base}/settings?garminkeys=1#garminkeys`);
  }
  if (path === "/settings/alerts" && method === "POST") {
    const why = await testAlert(env);
    return redirect(`${base}/settings?alert=${why ? encodeURIComponent(why) : "sent"}#errors`);
  }
  if (path === "/settings/backups" && method === "GET") return backupsPage(ctx);
  if (path === "/settings/backups" && method === "POST") return restoreAction(ctx, await readForm(request));
  if (path === "/settings/connect" && method === "GET" && webhookReady(env)) return connectStart(env, url.origin + base + "/settings/connected");
  if (path === "/settings/connected" && method === "GET" && webhookReady(env)) {
    const res = await connectCallback(env, url, url.origin + base + "/settings/connected");
    return redirect(`${base}/settings?${res.error ? "hookerr=" + encodeURIComponent(res.error) : "hooked=1"}#icu`);
  }
  if (path === "/settings" && method === "POST") {
    const form = await readForm(request);
    const ok = await setOwner(env, String(form.get("owner") || ""));
    return redirect(`${base}/settings?${ok ? "saved=1" : "err=1"}`);
  }
  return new Response("Not found", { status: 404 });
}

// ---------- daily suggestions (suggest.ts) ----------
// The last 90 days of activities, read once for the setup forms. Null when there's too little or the read fails.
async function history(owner: any, today: string) {
  const acts = await withTimeout(intervals(owner.cred, `/athlete/0/activities?oldest=${addDays(today, -90)}&newest=${today}`), 8000, "history").catch(() => null);
  return Array.isArray(acts) ? historyScan(acts, today) : null;
}
async function suggestHome(ctx: any, st: any, today: string) {
  const { recent, ready, checkin } = await suggestInputs(ctx.env, ctx.owner, today);
  const had = st.picks[today];
  const pick = suggestToday(st, recent, ready, checkin, today);
  if (pick !== had) await saveSuggest(ctx.env, st, today);
  const gym = gymToday(st.prefs, pick, recent, ready, checkin, today);
  return dailyHome(ctx, st, pick, recent, ready, today, gym, gym || pick?.gym ? await loadKit(ctx.env) : null, checkin);
}
// A library workout as its calendar text: what it is, then its steps.
const workoutText = (w: Workout, thr: any) => {
  const by = exportBy(sportOf(w), thr);
  return `${aboutFor(w, by)}\n\n${toIntervalsText(w.steps, by)}`;
};
// The day's workout on the rider's Intervals.icu calendar; one per day (the same external_id is replaced).
async function sendSuggestion(ctx: any, w: Workout, date: string, at?: Place) {
  const event = {
    category: "WORKOUT",
    start_date_local: `${date}T00:00:00`,
    type: SPORTS[sportOf(w)].type,
    name: w.name,
    description: workoutText(w, thrAt(ctx.thr, at)),
    external_id: `train-daily-${date}`,
  };
  await intervals(ctx.owner.cred, "/athlete/0/events/bulk?upsert=true", { method: "POST", body: JSON.stringify([event]) });
}
// Strength in its place: the same address on the calendar, so one replaces the other.
async function sendGymToday(ctx: any, s: GymSession, date: string) {
  const event = { ...gymEvent(s, gymItems(s, (await loadKit(ctx.env)) || []), date), external_id: `train-daily-${date}` };
  await intervals(ctx.owner.cred, "/athlete/0/events/bulk?upsert=true", { method: "POST", body: JSON.stringify([event]) });
}
// Send / Another / Easy, or Run / Ride / Strength instead, on Today's suggestion. A new pick replaces one already sent on the calendar too.
async function suggestAction(ctx: any, form: any, today: string) {
  const { env, base, owner } = ctx;
  const st = await loadSuggest(env);
  if (!st.prefs || !owner) return redirect(base + "/");
  const act = String(form.get("do") || "");
  let pick = st.picks[today];
  const wasSent = !!pick?.sent, place = pick?.place;
  if (act === "another" || act === "easy") {
    const { recent, ready, checkin } = await suggestInputs(env, owner, today);
    pick = suggestToday(st, recent, ready, checkin, today, { another: act === "another", easy: act === "easy" })!;
  } else if ((act === "run" || act === "ride") && pick?.id) {
    pick = sportInstead(st, pick, act, today);
  } else if ((act === "strength" || act === "mobility") && pick?.id) {
    const { recent, ready, checkin } = await suggestInputs(env, owner, today);
    pick = gymInstead(st, pick, act, recent, ready, checkin, today);
  }
  // Indoors or outdoors, or watts or heart rate; another pick keeps it.
  if (ctx.athlete?.hasMeter !== false && pick) {
    const to = act === "place" ? (form.get("at") === "out" ? "out" : "in") : place;
    if (to) pick = pickAt(st, pick, to, today);
    if (act === "place") await markStep(env, "rides");
  }
  let q = "";
  if (pick?.id && (act === "send" || wasSent)) {
    const w = workoutById(pick.id), gs = pick.gym ? gymById(pick.gym) : null;
    try {
      if (gs) await sendGymToday(ctx, gs, today);
      else if (w) await sendSuggestion(ctx, w, today, pick.place);
      pick.sent = true;
      q = act === "send" ? "?sent=1" : "";
    } catch (e: any) {
      console.log("suggestion send failed:", String(e?.message || e));
      pick.sent = false;
      q = "?err=send";
    }
  }
  await saveSuggest(env, st, today);
  return redirect(base + "/" + q);
}

async function sendWorkout(ctx: any, w: Workout, form: any) {
  const { base, owner } = ctx;
  const date = String(form.get("date") || "");
  if (!owner) return redirect(base + "/settings");
  if (!DATE_RE.test(date)) return workoutPage(ctx, w, localDay(ctx.athlete?.timezone), "Pick a date.");
  const event = {
    category: "WORKOUT",
    start_date_local: `${date}T00:00:00`,
    type: SPORTS[sportOf(w)].type,
    name: w.name,
    description: workoutText(w, ctx.thr),
    external_id: `train-${date}-${w.id}`,
  };
  try {
    await intervals(owner.cred, "/athlete/0/events/bulk?upsert=true", { method: "POST", body: JSON.stringify([event]) });
  } catch (e: any) {
    return workoutPage(ctx, w, localDay(ctx.athlete?.timezone), "Intervals.icu didn't accept it: " + e.message);
  }
  return redirect(`${base}/workouts/${w.id}?sent=${date}`);
}

// Puts a strength or mobility session on a day of the plan (and the calendar), or only on the calendar when there's no
// plan or the day is outside it.
// The builder's Save. Days ahead that have the session follow a change.
async function saveSession(ctx: any, form: any, today: string) {
  const { env, base, owner } = ctx;
  let raw: any = null;
  try {
    raw = JSON.parse(String(form.get("def") || ""));
  } catch {}
  const got = cleanOwn(raw), kit = await loadKit(env);
  if (got.error) return buildPage(ctx, got.s, kit, null, got.error);
  const { s, error } = await saveOwn(env, got.s);
  if (error) return buildPage(ctx, got.s, kit, null, error);
  const plan = got.s.id ? await loadPlan(env) : null;
  let late = "";
  if (plan && refreshOwn(plan, s, today)) {
    if (owner) await syncPlan(owner.cred, plan, today).catch(() => (late = "&late=1"));
    await savePlan(env, plan);
  }
  return redirect(`${base}/workouts/session/${s.id}?saved=1${late}`);
}

async function useSession(ctx: any, s: GymSession, form: any, today: string) {
  const { env, base, owner } = ctx, date = String(form.get("date") || "");
  const [kit, plan] = await Promise.all([loadKit(env), loadPlan(env)]);
  const items = gymItems(s, kit || []), sorry = (msg: string) => sessionPage(ctx, s, kit, today, plan, msg);
  if (!DATE_RE.test(date) || date < today) return sorry("Pick today or a later day.");
  if (!plan || !weekOf(plan, date)) {
    if (!owner) return redirect(base + "/settings");
    try {
      await sendGym(owner.cred, s, items, date);
    } catch (e: any) {
      return sorry("Intervals.icu didn't accept it: " + e.message);
    }
    return redirect(`${base}/workouts/session/${s.id}?sent=${date}`);
  }
  const res = putGym(plan, s, items, date, today);
  if (res.error) return sorry(res.error);
  logChanges(plan, [{ date, kind: "manual", text: res.text }, ...(res.changes || [])], today);
  let note = [res.text, ...(res.changes || []).map((c: any) => c.text)].join(" ");
  if (owner) {
    try {
      await syncPlan(owner.cred, plan, today);
    } catch {
      note += " Intervals.icu couldn't be reached, so it isn't on your calendar yet: use Sync now on the Plan page.";
    }
  }
  await savePlan(env, plan);
  return redirect(`${base}/day/${date}?msg=${encodeURIComponent(note)}`);
}

// What rides go by (power or heart rate), or the threshold heart rate of a rider without zones: it's set in
// Intervals.icu, and the zones follow from it (5 zones, % of threshold).
async function saveRideTargets({ env, base, athlete, owner }: any, form: any, today: string) {
  const back = (q: string) => redirect(`${base}/settings?${q}#ridetargets`);
  if (form.get("lthr") != null) {
    const lthr = Math.round(Number(form.get("lthr")));
    if (!(lthr >= 100 && lthr <= 230)) return back("lthrerr=bad");
    if (!owner) return back("lthrerr=failed");
    try {
      await applyThresholds(owner.cred, { lthr });
      const now = await refreshAthlete(env, owner);
      if (!rideHrZones(now)) await pushZones(env, owner.cred, withMax(now, lthr), { model: "5" });
    } catch (e: any) {
      console.log("threshold heart rate not saved:", String(e?.message || e));
      return back(e?.scope ? "lthrerr=scope" : "lthrerr=failed");
    }
    // The coming rides were sent as zones; with the bpm known they are sent again.
    const plan = await loadPlan(env);
    const ok = !plan || (await syncPlan(owner.cred, plan, today, { all: true }).then(() => savePlan(env, plan), () => false)) !== false;
    return back(ok ? "ride=saved" : "ride=nosync");
  }
  const to = rideByOf(form);
  if (!to) return back("");
  return back((await changeRideTargets(env, owner, athlete, to, today)) ? "ride=saved" : "ride=nosync");
}

async function savePace({ env, base, athlete }: any, form: any) {
  const back = (q: string) => redirect(`${base}/settings?${q}#pace`);
  if (form.get("runby")) {
    await setRunBy(env, form.get("runby") === "hr" && athlete?.runLthr ? "hr" : "pace");
    return redirect(`${base}/settings?runby=saved#targets`);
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

const GARMIN_MS = 15000;
// Heart rate zones: a zone model, Garmin's zones (Sync from Garmin), the top bpm of each zone changed by hand (z1.. for runs, b1.. for rides), or back
// to the rider's Intervals.icu zones. Saved here and in Intervals.icu (hrsync.ts). Numbers that are just the model's
// aren't kept, so they follow the LTHR. sync: write the zones to Intervals.icu again, when it has others.
async function saveHrZones({ env, base, athlete, owner }: any, form: any) {
  const back = (q: string) => redirect(`${base}/settings?${q}#hrzones`);
  const same = (a: any, b: any) => JSON.stringify(a) === JSON.stringify(b);
  if (!owner || !athlete) return back("hr=failed");
  const save = async (work: Promise<void>, q: string) => {
    try {
      await work;
      return back(q);
    } catch (e: any) {
      console.log("zones not saved:", String(e?.message || e));
      return back(e?.scope ? "hr=scope" : "hr=failed");
    }
  };
  if (form.get("reset") || form.get("model") === "icu") return save(restoreZones(env, owner.cred), "hr=reset");
  const my = athlete.myHr, m = modelById(my?.model);
  if (form.get("sync") && my) return save(pushZones(env, owner.cred, athlete, my.max ? my : { model: my.model }), "hr=saved");
  if (form.get("model") === GARMIN_MODEL) {
    const g = garminFor(owner);
    if (!g) return back("hr=garmin");
    const at = new Date().toISOString();
    const zones = garminZones(await withTimeout(garminGet(env, g, "/biometric-service/heartRateZones/v2"), GARMIN_MS, "Garmin zones").catch((e: any) => console.log("Garmin zones not read:", String(e?.message || e))));
    if (!zones) return back("hr=garmin");
    return save(pushZones(env, owner.cred, athlete, { model: GARMIN_MODEL, max: zones.run, ride: zones.ride, at }), "hr=saved");
  }
  if (form.get("model")) {
    const pick = modelById(form.get("model"));
    if (!pick || !modelZones(pick, athlete, "run") || !modelZones(pick, athlete, "ride")) return back("hr=need");
    return save(pushZones(env, owner.cred, athlete, { model: pick.id }), "hr=saved");
  }
  const n = runHrZones(athlete)?.max.length || 7;
  const read = (k: string) => Array.from({ length: n }, (_, i) => Number(form.get(k + (i + 1))));
  const max = read("z"), sentRide = form.get("b1") != null;
  let ride: any = sentRide ? read("b") : ownZones(athlete, "ride")?.max || null;
  if (!validZones(max) || (sentRide && !validZones(ride))) return back("hr=bad");
  const std = (sport: "run" | "ride") => (m ? modelZones(m, athlete, sport) : (sport === "run" ? athlete.runHr : athlete.rideHr)?.max);
  const stdRide = !ride || same(ride, std("ride"));
  if (same(max, std("run")) && stdRide) {
    // Nothing changed by hand: the model as it is, or Intervals.icu's zones.
    if (m) return save(pushZones(env, owner.cred, athlete, { model: m.id }), "hr=saved");
    if (!my) return back("hr=saved");
  }
  // Garmin's zones saved as they are stay Garmin's.
  if (my?.model === GARMIN_MODEL && same(max, my.max) && same(ride, my.ride)) return save(pushZones(env, owner.cred, athlete, my), "hr=saved");
  // Without a model, rides left at Intervals.icu's zones keep following them.
  if (!m && stdRide && !my?.ride) ride = null;
  return save(pushZones(env, owner.cred, athlete, { ...(m ? { model: m.id } : {}), max, ...(ride ? { ride } : {}) }), "hr=saved");
}

async function deleteMyData(request: any, { env, sharedEnv, base, owner, riderId, athlete }: any) {
  const plan = await loadPlan(env).catch(() => null);
  const today = localDay(athlete?.timezone);
  const left = plan && owner ? await removeFutureEvents(owner.cred, plan, today, new Set(), gymAhead(plan, today).map((x) => x.e.ev).filter((id) => id != null)) : [];
  if (left.length) await report(sharedEnv, "Taking a deleted rider's workouts off their calendar", `Intervals.icu didn't delete ${left.length} of them.`);
  await deleteRiderData(sharedEnv, riderId);
  await removeRider(sharedEnv, riderId);
  return redirect(base + "/", { "set-cookie": await endSession(request, sharedEnv, base) });
}

async function ridersAction({ sharedEnv, base }: any, form: any) {
  const id = String(form.get("id") || "");
  const action = form.get("action");
  if (action === "approve") {
    if (!(await approveRider(sharedEnv, id))) return redirect(`${base}/settings?full=1#riders`);
    const mail = await tellApproved(sharedEnv, id).catch(() => "failed");
    return redirect(`${base}/settings${mail === "none" ? "" : "?mail=" + mail}#riders`);
  }
  if (action === "testmail") {
    const t = await testMails(sharedEnv);
    return redirect(`${base}/settings?${new URLSearchParams({ mail: "test", ...(t.owner ? { mailowner: t.owner } : {}), ...(t.rider ? { mailrider: t.rider } : {}) })}#riders`);
  }
  if (action === "remove" && id) {
    const rider = (await listRiders(sharedEnv))[id];
    if (rider?.approved && !typedRight(form.get("typed"), id, rider.name)) return redirect(`${base}/settings?remove=name#riders`);
    await removeRider(sharedEnv, id);
    await deleteRiderData(sharedEnv, id);
  }
  return redirect(`${base}/settings#riders`);
}

// Notifications on one device: on (the browser's subscription), off, and a test message to it. Called from the
// Settings card's script (PUSH_JS in settingspage.tsx), answered as JSON.
async function pushAction(request: Request, env: Env, path: string, base: string) {
  const x = await request.json<any>().catch(() => null);
  if (!x?.endpoint) return Response.json({ ok: false }, { status: 400 });
  if (path === "/push/on") {
    if (!validSub(x)) return Response.json({ ok: false }, { status: 400 });
    await addDevice(env, x, await sessionHash(request), !base);
    return Response.json({ ok: true });
  }
  if (path === "/push/off") {
    await dropDevices(env, (s) => s.endpoint === x.endpoint);
    return Response.json({ ok: true });
  }
  if (path !== "/push/test") return Response.json({ ok: false }, { status: 404 });
  const sub = (await loadPush(env)).subs.find((s) => s.endpoint === x.endpoint);
  const v = sub && (await vapid(env));
  const out = v ? await sendTo(v, sub, { title: "It works", body: rows(["Title", "the news, in a few words"], ["Lines", "one fact each, like today's workout"], "Tap a message to open its page"), path: "/", tag: "test" }, { ttl: 300, urgent: true }) : "gone";
  if (sub && out === "gone") await dropDevices(env, (s) => s.endpoint === x.endpoint);
  return Response.json({ ok: out === "ok", gone: out === "gone" });
}

// Which messages the coach sends, and the hour of the reminder; the card's script saves each change as it's made
// (no reload), without scripts the form has a Save button.
async function savePushKinds({ env, base }: any, request: Request) {
  const form: any = await readForm(request);
  const off = FIRST_KINDS.filter((k) => form.get(k) !== "1"), on = MORE_KINDS.filter((k) => form.get(k) === "1");
  const hour = Number(form.get("hour"));
  const rec = await updatePush(env, (r) => {
    if (off.length) r.off = off;
    else delete r.off;
    if (on.length) r.on = on;
    else delete r.on;
    if (Number.isInteger(hour) && hour >= REMIND_HOURS[0] && hour <= REMIND_HOURS[1]) r.hour = hour;
  });
  return form.get("js") ? Response.json({ ok: true, on: kindsOn(rec!) }) : redirect(`${base}/settings?push=saved#notifications`);
}

async function garminAction({ sharedEnv, base, owner, isOwner }: any, form: any) {
  const back = (q: string) => redirect(`${base}${keyPage(form)}?${q}#garmin`);
  const err = (m: string|number|boolean) => back("garminerr=" + encodeURIComponent(m));
  const id = owner?.athleteId;
  if (!id) return err("Pick an Intervals.icu account first.");
  if (form.get("action") === "remove") {
    await setGarminKey(sharedEnv, id, null);
    return back("garmin=removed");
  }
  if (owner.garminOff) return err("Garmin keys are turned off for now, so yours wasn't saved.");
  const key = String(form.get("gkey") || "").trim();
  if (!/^[\x21-\x7e]{8,1024}$/.test(key)) return err("Paste your Garmin API key.");
  // Riders replacing a key already agreed when they first added it.
  if (!isOwner && !owner.garminKey && form.get("consent") !== "1") return err("Please tick the box to confirm you understand how your key is used.");
  let token;
  try {
    token = await garminExchange(key);
  } catch (e: any) {
    return err(String(e?.message || e).replace(/ Create a new one in Garmin Connect.*$/, " Create a new one in Garmin Connect and paste it here.").slice(0, 300));
  }
  if (!(await setGarminKey(sharedEnv, id, key, token))) return err("Couldn't find your account record. Sign out and sign in with Intervals.icu again.");
  return back("garmin=saved");
}

// Your own Anthropic key for your coach chat: checked with Anthropic, then saved encrypted; or removed. A rider's
// goes on their record, the owner's in the owner's space (it then wins over the ANTHROPIC_API_KEY secret).
async function claudeKeyAction({ env, sharedEnv, base, riderId, isOwner }: any, form: any) {
  const back = (q: string) => redirect(`${base}${keyPage(form)}?${q}#claude`);
  const err = (m: string) => back("claudeerr=" + encodeURIComponent(m));
  if (form.get("action") === "remove") {
    if (isOwner) await setOwnerClaudeKey(env, null);
    else await setRiderClaudeKey(sharedEnv, riderId, null);
    return back("claude=removed");
  }
  const key = String(form.get("ckey") || "").trim();
  if (!/^sk-ant-[\w-]{20,300}$/.test(key)) return err("Paste your Anthropic API key (it starts with sk-ant-).");
  const why = await checkClaudeKey(sharedEnv, key);
  if (why) return err(why);
  if (isOwner) {
    await setOwnerClaudeKey(env, key);
    return back("claude=saved");
  }
  if (!(await setRiderClaudeKey(sharedEnv, riderId, key))) return err("Couldn't find your account record. Sign out and sign in with Intervals.icu again.");
  return back("claude=saved");
}

// The morning update of a plan comes with last night's data: the webhook (webhook.ts), the hourly check for messages
// (below) or the rider opening Today. This one, every hour at :20, is for a day when none of them did: from 10 in the
// rider's morning it adapts the plan with what there is and keeps the next 14 days on the calendar.
// The owner first, then up to RIDERS_PER_CRON approved riders who opened Watts Next in the last two weeks, most
// recent first. A Free-plan run may make only 50 requests, and each rider takes several (Intervals.icu, the AI coach);
// anyone left out gets theirs an hour later, or when they open Today.
const RIDERS_PER_CRON = 4;
const LATE_FROM = 10, LATE_TO = 14;
// D1's free plan allows 50 queries per run: a run stops before a rider it may not finish.
const queriesLeft = (env: Env) => 50 - ((env.USERS as any).used?.() || 0);

export async function scheduledTrain(env: Env, cron = "") {
  if (cron === HOURLY_CRON) return hourly(env);
  const since = addDays(new Date().toISOString().slice(0, 10), -14);
  const riders = Object.entries<any>(await listRiders(env))
    .filter(([, r]) => r.approved && String(r.seen) >= since)
    .sort(([, a], [, b]) => String(b.seen).localeCompare(String(a.seen)));
  let done = 0;
  for (const id of ["", ...riders.map(([id]) => id)]) {
    if (done > RIDERS_PER_CRON || queriesLeft(env) < 18) break;
    try {
      const rec = id ? await riderRecord(env, id) : await getOwner(env);
      if (!rec || (id && !mayUseData(rec))) continue;
      const renv = riderEnv(env, id);
      const athlete = await athleteInfo(renv, rec).catch(() => null);
      const today = localDay(athlete?.timezone), hour = localHour(athlete?.timezone);
      if (hour < LATE_FROM || hour > LATE_TO) continue;
      const plan = await loadPlan(renv);
      if (!plan || plan.adaptedOn === today) continue;
      done++;
      await runAndTell((await withClaudeKey(env, renv, id, rec)).env, rec, today, athlete?.timezone, { force: true, athlete });
    } catch (e: any) {
      await report(env, MORNING, e);
    }
  }
}

// Every hour: the messages that go by the rider's clock (the Sunday review in notify.ts, the reminders in
// reminders.ts), for the owner and every approved rider with notifications on. Whether any is due shows in the push
// record; only then is more read. A run stops after HOURLY_WORK (a morning message may need the daily run, so it
// counts double); the next hour does the rest, except reminders tied to one hour, which come first.
const HOURLY_WORK = 5;
async function hourly(env: Env, now = Date.now()) {
  const riders = await listRiders(env);
  const all = ["", ...Object.keys(riders).filter((id) => riders[id].approved)];
  // A run that has to stop early would always leave out the same riders: each hour starts with the next one.
  const from = Math.floor(now / 3600e3) % all.length;
  const ids = [...all.slice(from), ...all.slice(0, from)];
  const pushes = await Promise.all(ids.map((id) => loadPush(riderEnv(env, id))));
  const jobs: { id: string; rec: any; renv: Env; athlete: any; today: string; hour: number; later: boolean; morning: boolean }[] = [];
  for (const [i, id] of ids.entries()) {
    const push = pushes[i];
    if (!push.subs.length) continue;
    if (queriesLeft(env) < 18) break;
    try {
      const rec = id ? await riderRecord(env, id) : await getOwner(env);
      if (!rec || (id && !mayUseData(rec))) continue;
      const renv = riderEnv(env, id);
      const athlete = await athleteInfo(renv, rec).catch(() => null);
      const today = localDay(athlete?.timezone), hour = localHour(athlete?.timezone);
      const later = !!laterDue(push, today, hour), morning = morningDue(push, today, hour);
      const week = weekDue(today, hour) && !push.off?.includes("week") && push.sent?.week !== today;
      if (later || morning || week || push.pending) jobs.push({ id, rec, renv, athlete, today, hour, later, morning });
    } catch (e: any) {
      await report(env, "The hourly check for messages", e);
    }
  }
  let work = 0;
  for (const j of jobs.sort((a, b) => Number(b.later) - Number(a.later))) {
    const cost = j.morning ? 2 : 1;
    if (work + cost > HOURLY_WORK || queriesLeft(env) < (j.morning ? 18 : 12)) continue;
    work += cost;
    const { renv, rec, today, hour, athlete } = j, tz = athlete?.timezone;
    try {
      if (weekDue(today, hour)) await tellWeek(renv, rec, today, athlete);
      if (j.morning) await tellMorning((await withClaudeKey(env, renv, j.id, rec)).env, rec, today, tz, { athlete }, hour);
      if (j.later) await tellLater(renv, rec, today, athlete, hour);
      await tellPending(renv, today, tz, hour);
    } catch (e: any) {
      await report(env, "Sending messages", e);
    }
  }
}
