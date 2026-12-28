// What the phone app asks (app/ in this repository): one answer per screen, as JSON, below /api/v1.
//
//   POST /api/v1/session   {code, verifier} from the sign-in (signin.ts) → {token}
//   DELETE /api/v1/session signs this phone out
//   GET  /api/v1/today     Today (todaydata.ts), or why there is none: {state: "consent" | "waiting" | "none"}
//   POST /api/v1/today     a tap: {do: ...} (below) → Today as it is then
//   GET  /api/v1/status    ?since=<updating>: whether the update Today spoke of is done
//   POST /api/v1/check     new rides or sleep? → {changed}
//
// The app signs in with the token in "Authorization: Bearer"; a browser's cookie doesn't count here. The app out there
// can be months old: what v1 answers may grow, but what's there keeps its name and meaning.

import { BadRequest } from "../form.js";
import { usesGarmin } from "./account.js";
import { report } from "./alerts.js";
import { openAppCode } from "./appcode.js";
import { endSession, newSession } from "./auth.js";
import { aiRetryDue, dailyDue, getRideTrace, noteDue, readyCheckDue, renewNote, ridesCheckDue, RUN_BUDGET_MS, runDaily } from "./daily.js";
import { getSnapshot } from "./garminready.js";
import { getIcuSnap } from "./icuready.js";
import { planRoutes } from "./planroutes.js";
import { allSessions } from "./planweeks.js";
import { loadPlan } from "./sync.js";
import { todayData } from "./todaydata.js";
import { todayRoutes } from "./todayroutes.js";
import { DATE_RE } from "../util.js";
import { DAILY, type Visit } from "./visit.js";
import type { Env } from "../types.js";

export const API = "/api/v1/";
export const isApi = (path: string) => path.startsWith(API);

export const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "cache-control": "no-store" } });
/** Why there's no screen to show; the app says `text` with a way to the website. */
const no = (state: string, text: string, status: number) => json({ state, text }, status);
export const signedOut = () => no("signedout", "Sign in to see your training.", 401);
export const needsConsent = () => no("consent", "Before you start, read and agree to the terms on the website. Then come back here.", 403);
export const isWaiting = () => no("waiting", "You're on the list. You can start as soon as you're let in.", 403);

async function body(request: Request): Promise<Record<string, unknown>> {
  const o = await request.json().catch(() => null);
  if (!o || typeof o !== "object" || Array.isArray(o)) throw new BadRequest("not JSON");
  return o as Record<string, unknown>;
}

/** Signing in and out, before anyone is known. Null: another path. */
export async function apiSession(request: Request, env: Env, path: string, base: string): Promise<Response | null> {
  if (path !== API + "session") return null;
  if (request.method === "DELETE") {
    await endSession(request, env, base);
    return json({ ok: true });
  }
  if (request.method !== "POST") return json({ error: "Not found" }, 404);
  const { code, verifier } = await body(request);
  const athleteId = await openAppCode(env, code, verifier);
  return athleteId ? json({ token: await newSession(env, athleteId) }) : json({ error: "That sign-in took too long. Try again." }, 400);
}

// The taps, each done by the form the website has for it.
const DAY = new Set(["set", "unskip", "skipstrength", "unstrength"]);
function formFor(o: Record<string, unknown>): { path: string; fields: Record<string, unknown> } | null {
  const { do: what, date, ...rest } = o, day = String(date || "");
  if (what === "checkin") return { path: "/checkin", fields: { ...rest, set: Number(rest.feel) >= 1 ? 1 : 0, sick: rest.sick ? 1 : 0 } };
  if (what === "refresh") return { path: "/refresh", fields: {} };
  if (!DATE_RE.test(day)) return null;
  if (what === "rpe") return { path: "/rpe", fields: { date: day, rpe: rest.rpe } };
  return DAY.has(String(what)) ? { path: "/day/" + day, fields: { workout: rest.workout, why: rest.why, action: what, back: "today" } } : null;
}

export async function apiRoutes(v: Visit): Promise<Response> {
  const { request, path, method, base } = v;
  if (path === API + "today" && method === "GET") return json(await today(v, true));
  if (path === API + "today" && method === "POST") {
    const form = formFor(await body(request));
    if (!form) return json({ error: "This version of the app can't do that. Update it and try again." }, 400);
    const fields = new URLSearchParams(Object.entries(form.fields).flatMap(([k, x]) => (x == null ? [] : [[k, String(x)]])));
    const url = new URL(base + form.path, v.url), sent = new Request(url, { method: "POST", body: fields });
    const as = { ...v, request: sent, url, path: form.path };
    const res = (await todayRoutes(as)) || (await planRoutes(as));
    const to = new URL(res?.headers.get("location") || "/?err=1", url).searchParams;
    // A day's own refusals are sentences for the rider ("That day can't be changed.").
    if (form.path.startsWith("/day/") && to.get("err")) return json({ error: to.get("err") }, 409);
    if (res?.status !== 303 || to.has("err") || to.has("syncerr")) return json({ error: to.has("syncerr") ? "Saved, but Intervals.icu couldn't be reached. It's tried again later." : "That didn't work. Try again in a moment." }, 502);
    if (form.path.startsWith("/day/")) renew(v);
    return json({ ...(await today(v, false)), ...(to.has("refreshing") ? { updating: Number(to.get("refreshing")) } : {}) });
  }
  if (path === API + "status" && method === "GET") return (await todayRoutes({ ...v, path: "/refresh/status" }))!;
  if (path === API + "check" && method === "POST") {
    const url = new URL(base + "/rides/check?ready=1&snap=1", v.url);
    return (await todayRoutes({ ...v, url, path: "/rides/check" }))!;
  }
  return json({ error: "Not found" }, 404);
}

const later = ({ env, exec }: Visit, job: Promise<unknown>, what: string) => exec?.waitUntil?.(job.catch((e: any) => report(env, what, e)));
/** Today's note, written again after the answer when it no longer fits the plan. */
const renew = (v: Visit) => later(v, renewNote(v.env, v.today, v.athlete), "Writing today's note");

// opening: the app shows Today (not the answer to a tap): the day's first update starts, and what failed is tried again,
// after the answer, as on the website (todayroutes.ts).
async function today(v: Visit, opening: boolean) {
  const { env, owner, exec, athlete, ctx, today: day } = v;
  const plan = await loadPlan(env);
  if (!plan) return { state: "none", text: "The app shows Today for riders with a training plan. Make one on the website, or see your daily suggestion there." };
  let updating = 0;
  if (opening && owner && exec?.waitUntil) {
    const run = (more = {}) => later(v, runDaily(env, owner, day, { athlete, budgetMs: RUN_BUDGET_MS, ...more }), DAILY);
    if (dailyDue(plan, day, env)) {
      updating = Date.now();
      run();
    } else if (aiRetryDue(plan, day)) run({ force: true });
    else if (noteDue(plan, day)) renew(v);
  }
  const [trace, gsnap, icu] = await Promise.all([
    allSessions(plan).some((x) => x.date === day && x.status === "done") ? getRideTrace(env, day) : null,
    usesGarmin(owner) ? getSnapshot(env, day) : null,
    getIcuSnap(env, day),
  ]);
  const check = !updating && !!owner && (ridesCheckDue(plan) || readyCheckDue(plan, day, owner));
  return todayData({ ...ctx, trace, gsnap, icu, updating, check }, plan, day);
}
