// Watts Next (/watts-next): the training coach's router and the handlers behind its forms. The pages are JSX
// components in the *page.tsx / *pages.tsx files.

import { localDay } from "./today/visit.js";
import { sendSuggestion } from "./today/suggestsend.js";
import type { Visit } from "./today/visit.js";
import { todayRoutes } from "./today/todayroutes.js";
import { planRoutes } from "./plan/planroutes.js";
import { workoutRoutes } from "./workouts/workoutroutes.js";
import { apiRoutes, apiSession, isApi, signedOut } from "./phone/api.js";
import { challengeOf } from "./phone/appcode.js";
import { deleteMyData, endOthers, settingsRoutes } from "./account/settingsroutes.js";
import { readForm } from "../form.js";
import { pwaResponse } from "./ui/pwa.js";
import { BASE_PATH } from "../config.js";
import { redirect, addDays, hm, sameOrigin } from "../util.js";
import {
  canEndSessions,
  checkToken,
  endSession,
  hasSession,
  getSession,
  sessionHash,
  startSession,
} from "./account/auth.js";
import { takeAI, riderClaudeKey, riderEnv, touchRider } from "./account/rider.js";
import { ownerClaudeKey } from "./coach/claude.js";
import { tooMany } from "../limits.js";
import { callbackUri, intervalsOAuthReady, startIntervalsSignIn } from "../intervals/oauth.js";
import { loadBody, loadLook } from "./strength/gym.js";
import { figureHtml } from "./strength/gympages.js";
import { connectPage } from "./account/connectguide.js";
import { athleteInfo, riderFor, thresholds } from "./account/owner.js";
import { sportOf } from "./workouts/sport.js";
import { report } from "./messages/alerts.js";
import { gateApi } from "./account/gate.js";
import { approvalEmail, cleanEmail, riderMailReady, setApprovalEmail } from "./messages/mail.js";
import { agreed, consentPage, saveConsent } from "./account/consent.js";
import { LOGIN_ERRORS, TOKEN_ERR, loginPage, waitingPage } from "./account/welcomepage.js";
import { renewNote } from "./today/daily.js";
import { dropDevices } from "./messages/push.js";
import { allSessions } from "./plan/planweeks.js";
import { garminNight, handleWebhook } from "./webhook.js";
import { handleGarminPush } from "./garmin/garminpush.js";
import { garminFromApp, garminRoutes } from "./garmin/garminroutes.js";
import { useCustom, workoutById } from "./workouts/workouts.js";
import {
  FIGURE_SLOT,
  NEXT_SLOT,
  NextRide,
  SIDE_END,
  SIDE_START,
  TABS_END,
  TABS_START,
  cleanTabs,
  sideHtml,
  tabsHtml,
} from "./ui/layout.js";
import { render } from "../jsx.js";
import { prefetch, readCache } from "./kvread.js";
import { KEEP_HEADER } from "./pagecache.js";
import { accountKey } from "./account/account.js";
import type { Env } from "../types.js";

// Answered without a sign-in: nothing to read ahead for.
const PUBLIC_GET = new Set(["/offline", "/connect", "/figure.js", "/skel.js", "/sw.js", "/manifest.webmanifest"]);
// What every page reads: the plan and the settings loadPlan reads with it, the athlete info, the phone tabs (side
// nav) and the owner's saved Claude key.
const PAGE_KEYS = [
  "watts:plan",
  "watts:athlete",
  "watts:runpace",
  "watts:runby",
  "watts:rideby",
  "watts:hrzones",
  "watts:wear",
  "watts:sleep-target",
  "watts:tabs",
  "watts:claude-key",
];

// And what each page reads on top. day: today where the rider is; a wrong guess only costs a read.
function pageKeys(path: string, day: string) {
  const own: Record<string, string[]> = {
    "/": [
      "watts:garmin:" + day,
      "watts:icu:" + day,
      "watts:te:" + day,
      "watts:thrskip",
      "watts:learn",
      "watts:year",
      "watts:years",
      "watts:history",
    ],
    "/api/v1/today": ["watts:garmin:" + day, "watts:icu:" + day],
    "/learn": ["watts:learn"],
    "/readiness": ["watts:garmin:" + day, "watts:icu:" + day],
    "/progress": ["watts:garmin:" + day, "watts:years"],
    "/coach": ["watts:chat"],
    "/api/v1/coach": ["watts:chat"],
    "/about-you": ["watts:brain"],
    "/api/v1/about": ["watts:brain"],
    "/settings": ["watts:push", "watts:vapid"],
    "/setup": ["watts:push", "watts:start", "watts:history"],
  };
  const d = path.match(/^(?:\/api\/v1)?\/day\/(\d{4}-\d{2}-\d{2})$/)?.[1];
  if (path.startsWith("/workouts"))
    return [
      ...PAGE_KEYS,
      "watts:figure",
      "watts:look",
      "watts:kit",
      "watts:gym",
      ...(/\/go$|\/exercise\//.test(path) ? ["watts:weights"] : []),
    ];
  return [...PAGE_KEYS, ...(d ? ["watts:ride:" + d, "watts:te:" + d] : own[path] || [])];
}
// Pages the service worker may keep a copy of (pagecache.ts).
const KEPT =
  /^\/(|plan|coach|readiness|progress|profile|workouts(\/[a-z0-9-]+)?|about-you|learn|settings|day\/\d{4}-\d{2}-\d{2})$/;

// A page view (GET) reads each KV key once and the keys Today needs all together (kvread.ts); the reads go straight
// to KV again once the answer is ready.
export async function handleWatts(
  request: any,
  env: any,
  base: string,
  path: string,
  exec: any = null,
): Promise<Response> {
  if (request.method !== "GET" || !env?.USERS) return routes(request, env, base, path, exec);
  const cache = readCache(env.USERS);
  // Read with the session: the owner's record (a page view by someone else wastes a read).
  const id = env.OWNER_ATHLETE_ID ? String(env.OWNER_ATHLETE_ID) : "";
  // The owner's page data starts with them too (their keys carry no athlete id); other riders' as soon as the session
  // says who they are.
  if (id && !PUBLIC_GET.has(path) && hasSession(request))
    prefetch(cache.kv, [accountKey(id), ...pageKeys(path, localDay(request.cf?.timezone))]);
  try {
    return await routes(request, { ...env, USERS: cache.kv }, base, path, exec);
  } finally {
    cache.end();
  }
}

async function routes(request: any, env: any, base: string, path: string, exec: any = null): Promise<Response> {
  const url = new URL(request.url);
  const method = request.method;

  const app = pwaResponse(base, path, method); // home-screen app files, no sign-in needed
  if (app) return app;

  // Intervals.icu webhook: public, checked by its shared secret (before the same-origin and sign-in checks).
  if (path === "/webhook" && method === "POST") return handleWebhook(request, env, (tz) => localDay(tz), exec);

  // Garmin sending a connected rider's data: public too, checked by the secret in the address.
  if (path.startsWith("/garmin/push/") && method === "POST")
    return handleGarminPush(request, env, path.slice("/garmin/push/".length), (space, day) => {
      exec?.waitUntil(
        garminNight(env, space, day, localDay).catch((e) => report(env, "Updating a plan after Garmin sleep", e)),
      );
    });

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
    return startIntervalsSignIn(
      env,
      base ? callbackUri(request, BASE_PATH, env) : url.origin + "/intervals/callback",
      { purpose: "watts", base, ...(challengeOf(url) ? { app: challengeOf(url) } : {}) },
      { sameWorker: !base },
    );
  }

  // Connecting Garmin from the phone app: its browser isn't signed in here.
  if (path === "/garmin/app") {
    const wait = await tooMany(request, env, "signin");
    if (wait) return wait;
  }
  const garmin = await garminFromApp(env, request, url, base, path);
  if (garmin) return garmin;

  const api = isApi(path);
  if (api) {
    const wait = path.endsWith("/session") ? await tooMany(request, env, "login") : null;
    const res = wait || (await apiSession(request, env, path, base));
    if (res) return res;
  }

  const session = await getSession(request, env);
  const rider = session ? await riderFor(session, env) : null;
  if (!rider) {
    if (api) return signedOut();
    // HEAD too: crawlers and link checkers ask with it whether the front page is there.
    if (method !== "GET" && method !== "HEAD") return new Response("Sign in first", { status: 401 });
    const why = LOGIN_ERRORS[url.searchParams.get("err") as keyof typeof LOGIN_ERRORS];
    if (why) return loginPage(base, env, why, 200);
    if (session)
      return loginPage(
        base,
        env,
        "You don't have access to Watts Next any more.",
        200,
        await endSession(request, env, base),
      );
    return loginPage(base, env, "", 200, null, url);
  }

  if (path === "/logout" && method === "POST") {
    // This device's notifications end with its session.
    const sid = await sessionHash(request);
    if (sid) await dropDevices(riderEnv(env, rider.riderId), (s) => s.sid === sid).catch(() => null);
    return redirect(base + "/", { "set-cookie": await endSession(request, env, base) });
  }
  // Settings, "Sign out on other devices": this one stays signed in. Their notifications end too.
  if (path === "/logout/others" && method === "POST" && canEndSessions(env)) {
    return redirect((await endOthers(env, request, rider)) ? `${base}/settings?others=1#account` : base + "/settings");
  }
  // Leaving is possible before the consent and while waiting too.
  if (path === "/settings/delete" && method === "POST" && !rider.isOwner && (rider.waiting || !agreed(rider.owner))) {
    const renv = riderEnv(env, rider.riderId);
    return deleteMyData(request, {
      env: renv,
      sharedEnv: env,
      base,
      owner: rider.owner,
      riderId: rider.riderId,
      athlete: await athleteInfo(renv, rider.owner, exec).catch(() => null),
    });
  }
  if (api) {
    const res = await gateApi(request, env, path, base, rider, exec);
    if (res) return res;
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
    // Where to send "You're in" (mail.tsx); an empty address takes it back.
    if (path === "/notify" && method === "POST" && riderMailReady(env)) {
      const typed = String((await readForm(request)).get("email") || "").trim(),
        email = cleanEmail(typed);
      if (typed && !email) return waitingPage(base, rider.owner, { email: null, bad: typed });
      if (email !== (await approvalEmail(env, rider.owner))) await setApprovalEmail(env, rider.riderId, email);
      return redirect(base + "/");
    }
    if (method !== "GET") return new Response("Waiting for approval", { status: 403 });
    return waitingPage(
      base,
      rider.owner,
      riderMailReady(env) ? { email: await approvalEmail(env, rider.owner) } : null,
    );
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
  if (method === "GET")
    prefetch(
      env.USERS,
      pageKeys(path, localDay(request.cf?.timezone)).filter((k) => rider.isOwner || k !== "watts:claude-key"),
    );
  if (method === "GET" && path === "/" && !rider.isOwner) prefetch(env.USERS, ["watts:start"]);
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
    claudeKey = saved
      ? { source: "saved", savedAt: saved.savedAt }
      : env.ANTHROPIC_API_KEY
        ? { source: "secret" }
        : null;
  }
  const ctx: any = {
    env,
    base,
    url,
    exec,
    owner,
    athlete,
    ftp: athlete?.ftp || null,
    thr: thresholds(athlete),
    isOwner: rider.isOwner,
    riderId: rider.riderId,
    sharedEnv,
    claudeKey,
  };

  // The coach for riders on daily suggestions puts a new pick on the calendar in place of one already sent.
  ctx.sendDaily = (pick: any, date: string) =>
    pick?.id && workoutById(pick.id) ? sendSuggestion(ctx, workoutById(pick.id)!, date) : Promise.resolve();
  const today = localDay(athlete?.timezone);
  if (!rider.isOwner) ctx.aiAllowed = (kind: any) => takeAI(env, kind, today);
  if (!rider.isOwner && method === "GET") await touchRider(sharedEnv, rider.riderId, today).catch(() => null);
  const visit: Visit = { request, env, base, path, exec, url, method, owner, athlete, ctx, today };
  const res = await (api ? apiRoutes(visit) : signedIn(visit));
  // A change from the coach chat, a day page or the week pages leaves today's coach note out of date: it's
  // written again in the background (renewNote does nothing when the note still fits the plan).
  if (method === "POST" && owner && exec?.waitUntil && !NO_RENEW.has(path))
    exec.waitUntil(renewNote(env, today, athlete).catch((e) => report(env, "Writing today's note", e)));
  // A setting changed in the app: the answer is what is set now, read afresh, as after the redirect on the website.
  if (api && res.status === 303)
    return handleWatts(
      new Request(new URL(res.headers.get("location")!, url), { headers: request.headers }),
      sharedEnv,
      base,
      path,
      exec,
    );
  return withNextRide(res, env, base, today, method === "GET" && KEPT.test(path) && !url.search);
}

// The side nav's "Next ride" card (layout.tsx leaves a slot for it): the next planned session from today on, read
// from the saved plan. Without a plan, Plan leaves the side nav, the phone tabs and the More sheet (Today offers to
// make one). Forms shown again with an error (400) get the same nav. Pages without the nav, redirects and other
// answers pass through untouched.
async function withNextRide(res: Response, env: Env, base: string, today: string, keep = false) {
  if (
    !res ||
    (res.status !== 200 && res.status !== 400) ||
    !(res.headers.get("content-type") || "").startsWith("text/html")
  )
    return res;
  const page = await res.text();
  let card = "",
    hasPlan = true;
  if (page.includes(NEXT_SLOT)) {
    const plan = await env.USERS.get<any>("watts:plan", "json").catch(() => undefined);
    hasPlan = plan !== null; // a failed read (undefined) keeps Plan in the nav
    if (plan?.weeks) {
      useCustom(plan.custom);
      const s = allSessions(plan).find((x) => x.date >= today && x.status === "planned" && workoutById(x.workoutId));
      const w = s && workoutById(s.workoutId);
      if (s && w) {
        const when =
          s.date === today
            ? "Today"
            : s.date === addDays(today, 1)
              ? "Tomorrow"
              : new Date(s.date + "T12:00:00Z").toLocaleDateString("en-GB", {
                  weekday: "long",
                  day: "numeric",
                  month: "short",
                  timeZone: "UTC",
                });
        const sub = [hm(w.duration), w.tss ? `${Math.round(w.tss)} TSS` : null].filter(Boolean).join(" · ");
        card = render(
          NextRide({
            base,
            sport: sportOf(w),
            href: `/day/${s.date}`,
            label: w.sport === "run" ? "Next run" : "Next ride",
            when,
            name: w.name,
            sub,
          }),
        );
      }
    }
  }
  let out = page.replace(NEXT_SLOT, card);
  if (out.includes(FIGURE_SLOT)) {
    const [body, look] = await Promise.all([loadBody(env), loadLook(env)]);
    out = out.replace(FIGURE_SLOT, figureHtml(base, body, look, !out.includes('id="figure"')));
  }
  // The phone tabs: the rider's own pick (Settings, Phone tabs) in place of the default ones.
  const a = out.indexOf(TABS_START),
    b = out.indexOf(TABS_END);
  if (a >= 0 && b > a) {
    const saved = await env.USERS.get<any>("watts:tabs", "json").catch(() => null);
    if (saved || !hasPlan) {
      const active = (out.slice(a, b).match(/data-active="([^"]*)"/) || [])[1] ?? "";
      out = out.slice(0, a) + tabsHtml(base, active, cleanTabs(saved), hasPlan) + out.slice(b + TABS_END.length);
      const c = out.indexOf(SIDE_START),
        d = out.indexOf(SIDE_END);
      if (!hasPlan && c >= 0 && d > c)
        out = out.slice(0, c) + sideHtml(base, active, false) + out.slice(d + SIDE_END.length);
    }
  }
  const headers = new Headers(res.headers);
  // A page in the middle of an update (today's data or note) reloads itself when that's done: no copy of it is kept.
  headers.set(
    KEEP_HEADER,
    keep &&
      res.status === 200 &&
      !out.includes('id="refreshing"') &&
      !out.includes('id="snap-wait"') &&
      !out.includes('id="note-stale"')
      ? "1"
      : "no",
  );
  return new Response(out, { status: res.status, headers });
}

// These run the daily update themselves (which writes the note), or don't touch the plan.
const NO_RENEW = new Set([
  "/api/v1/today",
  "/api/v1/check",
  "/refresh",
  "/checkin",
  "/first-steps",
  "/devices/on",
  "/history",
  "/news",
  "/learn",
  "/night",
  "/plan",
  "/calendar",
  "/api/v1/calendar",
  "/logout",
  "/logout/others",
  "/rides/check",
  "/push/on",
  "/push/off",
  "/push/test",
  "/settings/push",
]);

async function signedIn(v: Visit): Promise<Response> {
  return (
    (await todayRoutes(v)) ||
    (await planRoutes(v)) ||
    (await workoutRoutes(v)) ||
    (await garminRoutes(v)) ||
    (await settingsRoutes(v)) ||
    new Response("Not found", { status: 404 })
  );
}
