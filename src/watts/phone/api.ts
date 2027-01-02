// What the phone app asks (app/ in this repository): one answer per screen, as JSON, below /api/v1.
//
//   POST /api/v1/session   {code, verifier} from the sign-in (signin.ts) → {token}
//   DELETE /api/v1/session signs this phone out
//   GET  /api/v1/today     Today (todaydata.ts), the day's suggestion without a plan (suggestdata.ts, state "daily"), or why there is none:
//                          {state: "consent" | "waiting" | "none"}
//   POST /api/v1/gate      a new rider's way in: agreeing, the address for "You're in", deleting it all (gate.ts)
//   POST /api/v1/today     a tap: {do: ...} (below) → Today as it is then
//   GET  /api/v1/plan      the plan and its weeks (plandata.ts)
//   POST /api/v1/plan      {do: "sync" | "undo" | "daily", ai} → the plan as it is then
//   GET  /api/v1/day/2026-12-28   one day (daydata.ts)
//   POST /api/v1/day/2026-12-28   {do: ...}: a change → the day it's about then, and what was done
//                          {do: "end"} → {state: "none"}
//   GET  /api/v1/form/plan   a form of the website to fill in (formdata.ts): plan (a new one) | week | thisweek | strength | daily
//   POST /api/v1/form/plan   its values → {state: "sent"}: what was done and where to go; an error names what is missing. Building a
//                          plan with the AI coach takes up to a minute
//   GET  /api/v1/calendar  the workouts ahead and done, the plan's and all others (calendarpage.tsx); ?m=2026-11: with that month
//   POST /api/v1/calendar  {do: "save", id, date, name, text} | {do: "delete", id}: one that isn't the plan's; {do: "move", what, date}: any → the same, as it is then
//   GET  /api/v1/season?do=off&days=7   what a change to the plan would do (seasondata.ts)
//   POST /api/v1/season    {do: "off" | "skip" | "add" | "hours", ...} | {do: "undo"} | {do: "cancel", from} → the same, as it is then
//   GET  /api/v1/coach     the coach chat (chatdata.ts)
//   POST /api/v1/coach     {do: "ask", text, cid, photo?, thumb?, retry?} | {do: "choose" | "options", id, pick} | {do: "save", id, date, pick?} | {do: "cancel", id, pick?} | {do: "clear"} → the
//                          chat as it is then. An answer can take 50 s; it's worked out to the end when the app stops waiting.
//   GET  /api/v1/coach/reply  ?cid=: whether that message has its answer
//   GET  /api/v1/settings  what is set, and what each setting opens to (settingsapp.ts)
//   POST /api/v1/settings  a change, as `send` said (formOf there) → the same, with what came of it. Also {do: "others"}: sign out
//                          on other devices; {do: "garmin", way: "finish", code, secret}: back from Garmin (garmin/connect.ts);
//                          {do: "delete"}: all of the rider's data, and this phone is signed out
//   GET  /api/v1/setup     the setup guide (setupdata.tsx): what to connect, step by step
//   POST /api/v1/setup     a tap there: {do: "page", path, ...} (a form of the website, PAGES below) or a change of the settings → the same
//   GET  /api/v1/learn     ?s=ride | run: the lessons, what to try in them, questions, practice (learndata.ts)
//   POST /api/v1/learn     {do: "read", ids: "easy,zones", s} | {do: "on" | "off", s} → the same
//   GET  /api/v1/push      the coach's notifications (pushdata.ts)
//   POST /api/v1/push      {do: "on", platform: "ios", token} | {do: "off"} | {do: "kinds", on: "change,best", hour} | {do: "test"} → the same, as it is then
//   GET  /api/v1/tabs      the pages with a tab at the bottom, and those under More (settingsapp.ts); picked in the settings
//   GET  /api/v1/about     what the coach knows about the rider (aboutpage.tsx)
//   POST /api/v1/about     {do: "add", fact, branch} | {do: "remove", id} → the same
//   GET  /api/v1/exercise/goblet   your last times and the sessions with it (gymdata.ts)
//   GET  /api/v1/library   ?s=ride | run | strength | mobility: the workout library (librarydata.ts)
//   POST /api/v1/library   {do: "kit", s, kit: "dumbbells,bench"}: your equipment → that library, as it is then
//   GET  /api/v1/workout/tempo-2x20     a ride or run
//   POST /api/v1/workout/tempo-2x20     {do: "put" | "send", date}: on the plan, only on the calendar → the same, and what was done
//   GET  /api/v1/session/s-heavy-30     a strength or mobility session, with all it takes to follow it
//   POST /api/v1/session/s-heavy-30     {do: "put", date} | {do: "kit", kit} | {do: "done", date, min, sets, of, rpe, log, from, at} → the same
//                          {do: "delete"}: an own one, off the list → {state: "gone", text}
//   GET  /api/v1/build     ?s=strength | mobility | physio: building a session (librarydata.ts); /build/s-heavy-30: a copy of that one; /build/my-…: changing an own one
//   POST /api/v1/build     {def}: saves it → {state: "sent", to: its id, message}; an error names what is missing
//   GET  /api/v1/share/2026-12-28       the share card of that day's done session; /share/2026-12-28/i123: of an extra one
//   GET  /api/v1/years     the past years; GET /api/v1/year/2026: that year's story (year.tsx), read from Intervals.icu while the rider waits
//   GET  /api/v1/readiness how today's readiness came about (numbersdata.ts)
//   POST /api/v1/readiness {do: "night", ignore: 1 | 0}: leave last night's data out, count it again → the same, as it is then
//   GET  /api/v1/progress  fitness, weekly load, weight
//   GET  /api/v1/profile   ?s=ride | run: the athlete profile
//   POST /api/v1/profile   {do: "focus", id}: some key workouts train that weak spot; id "": no longer → the same
//   GET  /api/v1/status    ?since=<updating>: whether the update Today spoke of is done
//   POST /api/v1/check     new rides or sleep? → {changed}
//
// The app signs in with the token in "Authorization: Bearer"; a browser's cookie doesn't count here. The app out there
// can be months old: what v1 answers may grow, but what's there keeps its name and meaning.

import { BadRequest } from "../../form.js";
import { aboutData, changeAbout } from "../coach/aboutpage.js";
import { usesGarmin } from "../account/account.js";
import { hasCoachAI } from "../coach/ai.js";
import { report } from "../messages/alerts.js";
import { openAppCode } from "./appcode.js";
import { endSession, getSession, newSession, sessionHash } from "../account/auth.js";
import { calendarData, calendarSays } from "../plan/calendarpage.js";
import { chatData } from "../coach/chatdata.js";
import { CHAT_KEY, CHOICE_MISSING, chooseWorkout, coachPost, settleDraft } from "../coach/coachpage.js";
import {
  aiRetryDue,
  dailyDue,
  getLiftTraces,
  getRideTrace,
  noteDue,
  readyCheckDue,
  refreshReadiness,
  renewNote,
  ridesCheckDue,
  RUN_BUDGET_MS,
  runDaily,
  waitingForSleep,
} from "../today/daily.js";
import { loadDebrief } from "../workouts/debriefcard.js";
import { getSnapshot, getTE } from "../garmin/garminready.js";
import { exerciseById } from "../strength/exercises.js";
import { deleteOwn, loadBody, loadKit, loadLook, loadOwn, saveKit } from "../strength/gym.js";
import { exerciseData } from "../strength/gymdata.js";
import { loadWeights } from "../strength/gymlog.js";
import { mobilityTip } from "../strength/gymplan.js";
import { kitChanged } from "../strength/gymplanpage.js";
import { getIcuSnap } from "../readiness/icuready.js";
import { cardOf } from "./appjsx.js";
import { dayData } from "../today/daydata.js";
import { loadStart, lookAround, setupMissing, SetupCard } from "../account/firststeps.js";
import { learnSport, loadLearn } from "../learn/learn.js";
import { learnData } from "../learn/learndata.js";
import { lastDone } from "../learn/practice.js";
import { setupData } from "../account/setupdata.js";
import { asksData, todayAsks } from "../today/todayasks.js";
import { dayLabel } from "../days.js";
import { buildData, libraryData, sessionData, sessionsData, workoutPageData } from "../workouts/librarydata.js";
import { nextMonday } from "../plan/planweeks.js";
import { nextWeekPage } from "../plan/planpages.js";
import {
  dailyForm,
  FORM_PATH,
  formFields,
  planForm,
  sentOf,
  strengthForm,
  thisWeekForm,
  weekForm,
} from "../plan/formdata.js";
import { sessionAt } from "../plan/manage.js";
import { seasonData } from "../plan/seasondata.js";
import { profileData, progressData, readinessData } from "../readiness/numbersdata.js";
import { planData } from "../plan/plandata.js";
import { parseDaysForm, parseGoalForm } from "../plan/plan.js";
import { planRoutes, setupAsks } from "../plan/planroutes.js";
import { riderFor } from "../account/owner.js";
import { dropDevices } from "../messages/push.js";
import { riderEnv } from "../account/rider.js";
import { FLASH, openProfile } from "../progress/profilepage.js";
import { dailyProgress, planProgress } from "../progress/progresspage.js";
import { pushData, pushTap } from "../messages/pushdata.js";
import type { Phone } from "../messages/push.js";
import { forgetApple, healthData, loadApple, saveNights } from "../readiness/apple.js";
import { tellNight } from "../messages/reminders.js";
import { garminRoutes, linkFromApp } from "../garmin/garminroutes.js";
import { barTabs, formOf, settingsData } from "../account/settingsapp.js";
import { deleteMyData, endOthers, settingsRoutes } from "../account/settingsroutes.js";
import { loadPlan } from "../plan/sync.js";
import { loadSuggest, prefsFromForm } from "../today/suggest.js";
import { calendarSaid, dailyData } from "../today/suggestdata.js";
import { START_WAYS } from "../today/suggestpage.js";
import { suggestNow } from "../today/suggestsend.js";
import { todayData } from "../today/todaydata.js";
import { todayRoutes } from "../today/todayroutes.js";
import { DATE_RE, plainDates } from "../../util.js";
import { DAILY, icuDue, snapDue, type Visit } from "../today/visit.js";
import {
  openBuilder,
  openSession,
  putSession,
  saveBuilt,
  saveFollowed,
  sendWorkout,
  workoutFor,
  workoutRoutes,
} from "../workouts/workoutroutes.js";
import { dayCard, MAX_STATS } from "../workouts/share.js";
import { checkYears, loadYears, pastRows, readStory, yearsDue } from "../progress/year.js";
import type { DailyData, FormPage, NoToday, ShareData, TabsData, YearData, YearsData } from "./apptypes.js";
import type { Env, Plan } from "../../types.js";

export const API = "/api/v1/";
export const isApi = (path: string) => path.startsWith(API);

export const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "cache-control": "no-store" } });
/** Why there's no screen to show; the app says `text` with a way to the website. */
const no = (state: string, text: string, status: number) => json({ state, text }, status);
export const signedOut = () => no("signedout", "Sign in to see your training.", 401);

export async function body(request: Request): Promise<Record<string, unknown>> {
  const o = await request.json().catch(() => null);
  if (!o || typeof o !== "object" || Array.isArray(o)) throw new BadRequest("not JSON");
  return o as Record<string, unknown>;
}

/** Signing in and out, before anyone is known. Null: another path. */
export async function apiSession(request: Request, env: Env, path: string, base: string): Promise<Response | null> {
  if (path !== API + "session") return null;
  if (request.method === "DELETE") {
    // This phone's notifications end with its session.
    const session = await getSession(request, env),
      rider = session ? await riderFor(session, env) : null,
      sid = await sessionHash(request);
    if (rider) await dropDevices(riderEnv(env, rider.riderId), (s) => s.sid === sid).catch(() => null);
    await endSession(request, env, base);
    return json({ ok: true });
  }
  if (request.method !== "POST") return json({ error: "Not found" }, 404);
  const { code, verifier } = await body(request);
  const athleteId = await openAppCode(env, code, verifier);
  return athleteId
    ? json({ token: await newSession(env, athleteId) })
    : json({ error: "That sign-in took too long. Try again." }, 400);
}

const NO_PLAN = { state: "none", text: "This needs a training plan. Make one on Today." };
/** Without a plan: the ways to start. A rider on daily suggestions has one of them already. */
async function noPlan({ env, athlete }: Visit): Promise<NoToday> {
  const daily = !!(await loadSuggest(env)).prefs,
    name = String(athlete?.name || "").split(" ")[0];
  return {
    state: "none",
    tabs: await barTabs(env), // without its Plan tab, in an app that still had one
    text: "Make a plan, or get one suggested workout a day.",
    start: {
      title: daily ? "No plan yet" : name ? `Hi, ${name}` : "Welcome",
      text: daily
        ? "You're on daily suggestions, one workout a day on Today. You can switch any time."
        : "How do you want to train? You can switch any time.",
      ways: START_WAYS.filter((w) => !daily || w.open === "/plan/new"),
    },
  };
}

/** The same on Today, where a new rider also hears what to set up first. */
async function welcome(v: Visit): Promise<NoToday> {
  const { env, base, owner, athlete, today: day, ctx } = v,
    out = await noPlan(v),
    start = owner && !ctx.isOwner ? await loadStart(env) : null,
    seen = start && (await lookAround(owner, day).catch(() => null));
  if (!seen) return out;
  const card = setupMissing(athlete, seen) ? cardOf(SetupCard({ base, athlete, seen }), base) : null;
  return { ...out, start: { ...out.start!, ...(card ? { card } : {}) } };
}

// The taps, each done by the form the website has for it.
// The website's own forms behind the cards on Today and in the setup guide (appjsx.ts reads them off those).
const PAGES = new Set(["/news", "/settings/wear", "/first-steps", "/history", "/test", "/learn", "/devices/on"]);
function pageForm({
  do: what,
  path,
  act,
  ...rest
}: Record<string, unknown>): { path: string; fields: Record<string, unknown> } | null {
  if (what === "page" && path === "/plan/nextweek" && rest.keep === "1")
    return { path, fields: { start: rest.start, keep: "1" } };
  return what === "page" && PAGES.has(String(path))
    ? { path: String(path), fields: { ...rest, ...(act == null ? {} : { do: act }) } }
    : null;
}
const DAY = new Set([
  "set",
  "unskip",
  "skipstrength",
  "unstrength",
  "run",
  "ride",
  "strength",
  "mobility",
  "place",
  "rematch",
  "mainlift",
  "unmatch",
]);
function formFor(o: Record<string, unknown>): { path: string; fields: Record<string, unknown> } | null {
  const { do: what, date, ...rest } = o,
    day = String(date || "");
  if (what === "page") return pageForm(o);
  if (what === "asked") return { path: "/learn", fields: { do: "asked" } };
  if (what === "checkin")
    return { path: "/checkin", fields: { ...rest, set: Number(rest.feel) >= 1 ? 1 : 0, sick: rest.sick ? 1 : 0 } };
  if (what === "refresh") return { path: "/refresh", fields: {} };
  if (what === "suggest") return { path: "/suggest", fields: { do: rest.what, at: rest.at } };
  if (what === "skiptest") return { path: "/test", fields: { do: "skip" } };
  if (what === "thresholds") return { path: "/thresholds", fields: { ftp: rest.ftp, lthr: rest.lthr } };
  if (what === "hidetip") return { path: "/tip", fields: {} };
  if (what === "nostory") return { path: "/news", fields: { year: "no" } };
  if (!DATE_RE.test(day)) return null;
  if (what === "record") return recordForm(rest.id, day);
  if (what === "rpe") return { path: "/rpe", fields: { date: day, rpe: rest.rpe } };
  return DAY.has(String(what))
    ? {
        path: "/day/" + day,
        fields: { workout: rest.workout, why: rest.why, id: rest.id, at: rest.at, action: what, back: "today" },
      }
    : null;
}
/** A finished strength session to Intervals.icu. */
const recordForm = (id: unknown, date: string) =>
  /^[a-z0-9-]+$/.test(String(id)) ? { path: `/workouts/session/${id}/record`, fields: { date } } : null;

/** Posts one of the website's forms; what it answers with is where the browser would go next. */
async function post(v: Visit, path: string, fields: Record<string, unknown> | [string, string][]) {
  const body = new URLSearchParams(
    (Array.isArray(fields) ? fields : Object.entries(fields)).flatMap(([k, x]) => (x == null ? [] : [[k, String(x)]])),
  );
  const url = new URL(v.base + path, v.url),
    as = { ...v, request: new Request(url, { method: "POST", body }), url, path };
  const res =
      (await todayRoutes(as)) ||
      (await planRoutes(as)) ||
      (await garminRoutes(as)) ||
      (await settingsRoutes(as)) ||
      (await workoutRoutes(as)),
    to = res?.status === 303 ? new URL(res.headers.get("location") || "/?err=1", url) : null;
  return {
    ok: !!to && !["err", "syncerr", "threrr", "setserr", "testerr"].some((k) => to.searchParams.has(k)),
    to: to || new URL("/", url),
  };
}
const OLD_APP = "This version of the app can't do that. Update it and try again.",
  FAILED = "That didn't work. Try again in a moment.",
  UNSYNCED = "Saved, but Intervals.icu couldn't be reached. It's tried again later.";

// What the day page's forms can do (dayAction). `to`, `id` and so on are checked there.
const CHANGES = new Set([
  "set",
  "move",
  "makeup",
  "skip",
  "unskip",
  "run",
  "ride",
  "place",
  "strength",
  "mobility",
  "unstrength",
  "skipstrength",
  "unskipstrength",
  "ungym",
  "mainlift",
  "rematch",
  "unmatch",
]);
async function day(v: Visit, date: string, message = "") {
  const plan = await loadPlan(v.env);
  if (!plan) return NO_PLAN;
  return dayData({ ...v.ctx, ...(await seen(v, plan, date)) }, plan, date, v.today, message);
}
/** What the day's rides and sessions looked like: their lines, the debrief, Garmin's training effect. */
async function seen({ env, owner }: Visit, plan: Plan, date: string) {
  const ride = sessionAt(plan, date)?.status === "done" ? getRideTrace(env, date) : Promise.resolve(null);
  const [trace, debrief, liftTrace, te] = await Promise.all([
    ride,
    ride.then((t) => t && loadDebrief(env, plan, date, t, owner)),
    getLiftTraces(env, plan, date, owner),
    getTE(env, date),
  ]);
  return { trace, debrief, liftTrace, te };
}
async function changeDay(v: Visit, date: string) {
  const { do: what, workout, to, id, at } = await body(v.request);
  const other =
    what === "skiptest" ? { path: "/test", fields: { do: "skip" } } : what === "record" ? recordForm(id, date) : null;
  if (other)
    return (await post(v, other.path, other.fields)).ok ? json(await day(v, date)) : json({ error: FAILED }, 502);
  if (!CHANGES.has(String(what))) return json({ error: OLD_APP }, 400);
  const res = await post(v, "/day/" + date, { action: what, workout, to, id, at }),
    q = res.to.searchParams;
  if (!res.ok) return json({ error: plainDates(q.get("err") || FAILED, v.today) }, 409);
  return json(
    await day(
      v,
      res.to.pathname.match(/\/day\/(\d{4}-\d{2}-\d{2})$/)?.[1] || date,
      plainDates(q.get("msg") || "", v.today),
    ),
  );
}

async function plan(v: Visit) {
  const p = await loadPlan(v.env);
  return p ? planData({ ...v.ctx, check: !!v.owner && ridesCheckDue(p) }, p, v.today) : noPlan(v);
}
async function changePlan(v: Visit) {
  const { do: what, ai } = await body(v.request);
  if (what === "end") {
    await post(v, "/plan/end", {});
    return json(await plan(v));
  }
  const res =
    what === "daily"
      ? await post(v, "/plan/daily", { ai: Number(ai) ? 1 : 0 })
      : what === "sync"
        ? await post(v, "/plan/sync", {})
        : what === "undo"
          ? await post(v, "/plan/whatif", { undo: 1 })
          : null;
  if (!res) return json({ error: OLD_APP }, 400);
  return res.ok ? json(await plan(v)) : json({ error: res.to.searchParams.has("syncerr") ? UNSYNCED : FAILED }, 502);
}

// ---- the forms ----
async function form(v: Visit, id: string): Promise<FormPage | NoToday> {
  const { env, ctx, athlete, today: day } = v;
  if (id === "daily") {
    const st = await loadSuggest(env),
      { starting, hist, wear } = await setupAsks(ctx, !st.prefs, day);
    return dailyForm(athlete, st, hist, wear, starting);
  }
  const p = await loadPlan(env);
  if (id === "plan") {
    const { starting, hist, wear } = await setupAsks(ctx, !p, day);
    return planForm(athlete, p, hist, wear, { ai: hasCoachAI(env), starting }, day);
  }
  if (!p) return noPlan(v);
  if (id === "nextweek") {
    const start = nextMonday(day),
      editor = thisWeekForm(p, start);
    if (!editor) return { state: "none", text: "There is no upcoming week in this plan." };
    const heading = editor.parts[0];
    if (heading.kind === "card") heading.of[0] = { kind: "title", text: "Your time next week" };
    return {
      ...editor,
      id,
      title: "Next week only",
      text: "Set your availability for the week of " + start + ". Review the coach’s proposal before confirming.",
      values: { ...editor.values, start },
      button: "Review next week",
      busy: ["Preparing next week"],
      other: { button: "Leave unchanged", send: { start, keep: "1" } },
    };
  }
  if (id === "week") return weekForm(p);
  if (id === "strength") return strengthForm(p, await loadKit(env), day);
  return thisWeekForm(p, day) || { state: "none", text: "This plan has no week to change now." };
}
/** What's wrong with the answers, as the page would say it. */
function wrongIn(id: string, fields: [string, string][], today: string): string {
  const said = new FormData();
  for (const [k, x] of fields) said.append(k, x);
  const got: any =
    id === "plan"
      ? parseGoalForm(said, today)
      : id === "week"
        ? parseDaysForm(said)
        : id === "daily"
          ? prefsFromForm(said)
          : {};
  return got.error || "";
}
async function sendForm(v: Visit, id: string) {
  if (!["plan", "daily"].includes(id) && !(await loadPlan(v.env))) return json(await noPlan(v));
  const fields = formFields(await body(v.request)),
    wrong = wrongIn(id, fields, v.today);
  if (wrong) return json({ error: wrong }, 409);
  if (id === "nextweek") {
    const data = new FormData(),
      start = nextMonday(v.today);
    for (const [k, x] of fields) data.set(k, x);
    if (data.get("start") !== start) return json({ error: "This week has passed." }, 409);
    const response = await nextWeekPage(v.ctx, v.today, data, (confirm, lines) =>
      json({
        state: "plan",
        id,
        title: "Review next week",
        text: "Week of " + start + ". Your plan stays as it is until you confirm.",
        values: { start, confirm },
        parts: lines.map((text) => ({ kind: "note", text })),
        button: "Confirm next week",
        busy: ["Updating next week"],
        other: { button: "Leave unchanged", send: { start, keep: "1" } },
      } satisfies FormPage),
    );
    if (response.status === 200) return response;
    if (response.status !== 303) return json({ error: "Reopen next week to review the latest schedule." }, 409);
    return json(sentOf(id, new URL(response.headers.get("location")!, v.url).searchParams, null, v.today));
  }
  const { ok, to } = await post(v, FORM_PATH[id], fields),
    q = to.searchParams;
  return ok || q.has("syncerr")
    ? json({ ...sentOf(id, q, await loadPlan(v.env), v.today), tabs: await barTabs(v.env) })
    : json({ error: FAILED }, 502);
}

async function season(v: Visit, message = "") {
  const p = await loadPlan(v.env);
  if (!p) return NO_PLAN;
  return v.today >= p.goal.date!
    ? { state: "none", text: "This plan is finished, so there's no season ahead to change." }
    : seasonData(v.env, p, message ? new URLSearchParams() : v.url.searchParams, v.today, message);
}
async function changeSeason(v: Visit) {
  const { do: what, from, days, dow, mins, hours, weeks } = await body(v.request);
  const fields =
    what === "undo"
      ? { undo: 1 }
      : what === "cancel"
        ? { cancel: from }
        : ["off", "skip", "add", "hours"].includes(String(what))
          ? { do: what, from, days, dow, mins, hours, weeks }
          : null;
  if (!fields) return json({ error: OLD_APP }, 400);
  const res = await post(v, "/plan/whatif", fields),
    q = res.to.searchParams;
  if (!res.ok && !q.has("syncerr"))
    return json({ error: "That change couldn't be made any more. Pull down to see the plan as it is now." }, 409);
  return json(
    await season(
      v,
      q.has("syncerr")
        ? UNSYNCED
        : what === "undo"
          ? "Undone. The coming days are back as they were."
          : what === "cancel"
            ? "Cancelled. Those days are planned again."
            : "Applied. Your plan has the change now.",
    ),
  );
}

const NO_COACH = {
  state: "none",
  text: "The coach needs an AI to answer with, and there is none at the moment. The rest of the app works as usual.",
};
const messages = async (v: Visit): Promise<any[]> => (await v.env.USERS.get<any[]>(CHAT_KEY, "json")) || [];
async function coach(v: Visit, more: Parameters<typeof chatData>[3] = {}) {
  const daily = !(await loadPlan(v.env));
  if (daily && !(await loadSuggest(v.env)).prefs) return noPlan(v);
  return hasCoachAI(v.env)
    ? chatData(v.env, await messages(v), v.today, { ...more, daily, credit: usesGarmin(v.owner) })
    : NO_COACH;
}
async function changeCoach(v: Visit) {
  const o = await body(v.request),
    text = (k: string) => (typeof o[k] === "string" ? (o[k] as string) : "");
  if (o.do === "choose" || o.do === "options") {
    const m = await chooseWorkout(v.ctx, text("id"), o.do, text("pick"), v.today);
    return m ? json(await coach(v)) : json({ error: CHOICE_MISSING }, 409);
  }
  if (o.do === "save" || o.do === "cancel") {
    const { draft, error } = await settleDraft(v.ctx, text("id"), o.do, text("date"), v.today, text("pick"));
    return draft
      ? json(await coach(v, { failed: { id: text("id"), error } }))
      : json({ error: "That workout isn't in the chat any more." }, 409);
  }
  const form = new FormData();
  if (o.do === "clear") form.set("clear", "1");
  else if (o.do === "ask")
    for (const [name, x] of [
      ["q", text("text")],
      ["cid", text("cid")],
      ["photo", text("photo")],
      ["thumb", text("thumb")],
      ["retry", o.retry ? "1" : ""],
    ])
      form.set(name, x);
  else return json({ error: OLD_APP }, 400);
  const now = await coach(v);
  if (now.state !== "plan") return json(now);
  const res = await coachPost(v.ctx, form, v.today, true),
    said: any = o.do === "ask" ? await res.json() : null;
  // What went wrong with the answer is in the chat; a message that wasn't taken isn't.
  const taken = !said?.error || (await messages(v)).some((m) => m.cid && m.cid === text("cid"));
  return json(await coach(v, { problem: taken ? "" : said.reply }));
}

// ---- the workout library ----
async function library(v: Visit, s: unknown) {
  if (s !== "strength" && s !== "mobility") return libraryData(s === "run" ? "run" : "ride", v.ctx.thr, v.today);
  const [kit, own] = await Promise.all([loadKit(v.env), loadOwn(v.env)]);
  return sessionsData(s, kit, own, v.today);
}
/** kit: what's ticked, with commas between. The sessions Watts Next put on the days ahead follow it. */
async function changeKit(v: Visit, kit: unknown) {
  const picked = String(kit || "")
    .split(",")
    .filter(Boolean);
  await saveKit(v.env, picked);
  await kitChanged(v.env, v.owner, picked, v.today);
}
const onCalendar = (date: string) => ({
    message: `Added to your Intervals.icu calendar on ${dayLabel(date)}.`,
    see: { button: "Open calendar", open: `/calendar?m=${date.slice(0, 7)}` },
  }),
  GONE = "This isn't in the library any more.";

async function workout(v: Visit, id: string) {
  const plan = await loadPlan(v.env),
    w = workoutFor(plan, id),
    thr = v.ctx.thr;
  if (!w) return json({ error: GONE }, 404);
  const planned = !!plan;
  if (v.method === "GET") return json(workoutPageData(w, thr, v.today, { planned }));
  const { do: what, date } = await body(v.request),
    day = String(date || "");
  if (what === "send") {
    const error = v.owner ? await sendWorkout(v.ctx, w, day) : FAILED;
    return error ? json({ error }, 502) : json(workoutPageData(w, thr, v.today, { ...onCalendar(day), planned }));
  }
  if (what !== "put" || !plan) return json({ error: OLD_APP }, 400);
  if (!DATE_RE.test(day)) return json({ error: "Pick a date." }, 409);
  const { ok, to } = await post(v, "/plan/put", { action: "set", workout: w.id, date: day }),
    q = to.searchParams;
  return ok
    ? json(workoutPageData(w, thr, v.today, { message: plainDates(q.get("msg") || "", v.today), to: day }))
    : json({ error: plainDates(q.get("err") || FAILED, v.today) }, 409);
}

async function session(v: Visit, id: string) {
  const open = () => openSession(v.env, id, v.today),
    got = await open();
  if (!got) return json({ error: GONE }, 404);
  const show = async (now: typeof got, said = {}) => {
    const [weights, who] = await Promise.all([loadWeights(v.env), loadBody(v.env)]);
    return json(sessionData(now, weights, who, v.today, said));
  };
  if (v.method === "GET") return show(got);
  const o = await body(v.request),
    date = String(o.date || "");
  if (o.do === "kit") {
    await changeKit(v, o.kit);
    return show((await open()) || got);
  }
  if (o.do === "delete") {
    if (!got.mine) return json({ error: GONE }, 404);
    await deleteOwn(v.env, got.s.id);
    return json({ state: "gone", text: `${got.s.n} is deleted.` });
  }
  if (o.do === "done")
    return (await saveFollowed(v.env, got, o, v.today))
      ? show(got, { to: date })
      : json({ error: "It's too long ago to save it on the day you did it." }, 409);
  if (o.do !== "put") return json({ error: OLD_APP }, 400);
  const put = await putSession(v.ctx, got, date, v.today);
  if ("error" in put) return json({ error: put.error }, 409);
  return put.owner
    ? json({ error: FAILED }, 502)
    : show(got, put.sent ? onCalendar(date) : { message: plainDates(put.text!, v.today), to: date });
}

/** The session builder. */
async function builder(v: Visit, id: string) {
  if (v.method === "GET") {
    const [got, who] = await Promise.all([
      openBuilder(v.env, id, String(v.url.searchParams.get("s"))),
      loadBody(v.env),
    ]);
    return got ? json(buildData(got.s, got.kit, got.from, who)) : json({ error: GONE }, 404);
  }
  const { s, error, late } = await saveBuilt(v.ctx, (await body(v.request)).def, v.today);
  return error ? json({ error }, 409) : json({ state: "sent", to: s.id, message: late ? UNSYNCED : "Saved." });
}

// ---- sharing, and the year as a story ----
async function share(v: Visit, date: string, id: string) {
  const plan = await loadPlan(v.env),
    card = plan && (await dayCard(v.env, plan, date, id));
  if (!plan) return json(NO_PLAN);
  return card
    ? json({ state: "plan", title: `Share your ${card.sport}`, card, most: MAX_STATS } satisfies ShareData)
    : json({ error: "There's nothing done on that day to share." }, 404);
}
async function years(v: Visit) {
  const { rows, none } = await pastRows(v.ctx, v.today);
  return json({
    state: "plan",
    title: "Past years",
    list: rows.map((y) => ({ title: y.title, text: y.sub, button: y.button, open: y.path })),
    text: rows.length ? "" : none,
  } satisfies YearsData);
}
async function story(v: Visit, year: number) {
  const got =
    year > Number(v.today.slice(0, 4))
      ? { error: "That year is still to come.", few: true }
      : await readStory(v.ctx, year, v.today);
  return "error" in got
    ? json(got, got.few ? 404 : 502)
    : json({ state: "plan", year, cards: got.cards } satisfies YearData);
}

// ---- the rider's numbers ----
// As on their pages (todayroutes.ts, planroutes.ts): what is saved is shown at once, and with `check` the app asks for newer data.
async function readiness(v: Visit) {
  const { env, owner, today: day } = v;
  const [plan, snap, icu] = await Promise.all([
    loadPlan(env),
    usesGarmin(owner) ? getSnapshot(env, day) : null,
    getIcuSnap(env, day),
  ]);
  const check =
    !!owner &&
    ((!!plan && readyCheckDue(plan, day, owner)) ||
      (usesGarmin(owner) && snapDue(plan, snap, day)) ||
      icuDue(plan, snap, icu, day));
  return readinessData(v.ctx, plan, snap, icu, day, check);
}
async function progress(v: Visit) {
  const { env, owner, ctx, today: day } = v,
    plan = await loadPlan(env);
  if (!plan && !(await loadSuggest(env)).prefs) return noPlan(v);
  const [parts, snap, years] = await Promise.all([
    plan ? planProgress(ctx, plan, day) : dailyProgress(ctx, day),
    usesGarmin(owner) ? getSnapshot(env, day) : null,
    loadYears(env),
  ]);
  if (owner && yearsDue(years, day))
    later(
      v,
      checkYears(env, owner, day).catch(() => null),
      "",
    );
  return progressData(parts, snap, years, day, !!owner && !!plan && ridesCheckDue(plan));
}
const profile = async (v: Visit, asked: string | null, message = "") =>
  profileData(await openProfile(v.ctx, await loadPlan(v.env), v.today, asked), message);
async function changeProfile(v: Visit) {
  const { do: what, id = "" } = await body(v.request);
  if (what !== "focus") return json({ error: OLD_APP }, 400);
  const { to } = await post(v, "/profile", { focus: id }),
    done = FLASH[to.searchParams.get("done") || ""];
  return done
    ? json(await profile(v, null, to.searchParams.has("syncerr") ? `${done} ${UNSYNCED}` : done))
    : json({ error: "That can't be changed in your plan any more. Pull down to see it as it is now." }, 409);
}

// The answer is a redirect to the settings with what the website's own redirect says; index.ts follows it, so they are read
// again from the start: the rider's account, their Claude key and what Intervals.icu has.
const again = (v: Visit, screen: string, q: URLSearchParams | Record<string, string>) =>
  new Response(null, { status: 303, headers: { location: `${v.base}${API}${screen}?${new URLSearchParams(q)}` } });
async function changeSettings(v: Visit): Promise<Response> {
  const o = await body(v.request),
    back = (q: URLSearchParams | Record<string, string>) => again(v, "settings", q);
  if (o.do === "watch" && !v.ctx.isOwner) return json({ error: "Owner only" }, 403);
  if (o.do === "others")
    return (await endOthers(v.ctx.sharedEnv, v.request, v.ctx)) ? back({ others: "1" }) : json({ error: FAILED }, 502);
  if (o.do === "delete") {
    if (v.ctx.isOwner) return json({ error: "The owner's data can't be deleted here." }, 409);
    await deleteMyData(v.request, v.ctx);
    return json({ state: "left", text: "Your Watts Next data is deleted." });
  }
  if (o.do === "garmin" && o.way === "finish") {
    const error = await linkFromApp(v, o.code, o.secret);
    return back(error ? { glinkerr: error } : { glink: "on" });
  }
  const form = formOf(o);
  return form ? back((await post(v, form.path, form.fields)).to.searchParams) : json({ error: OLD_APP }, 400);
}

// ---- Apple Health ----
/** {do: "nights", nights}: what the app read; quiet: no need for the screen's words. {do: "off"}: all of it goes. */
async function changeHealth(v: Visit): Promise<Response> {
  const { env, ctx, owner, athlete, today: day } = v,
    { do: what, nights, quiet } = await body(v.request);
  if (what === "off") {
    await forgetApple(env, day);
    if (owner) await refreshReadiness(env, owner, day).catch((e) => report(env, "Reading today's readiness", e));
    return json(await healthData(ctx, day, "Off. What came from Apple Health is deleted here."));
  }
  if (what !== "nights") return json({ error: OLD_APP }, 400);
  // Turned off on another phone, or on the way out: only pressing Connect starts it again.
  if (quiet && !(await loadApple(env))) return json({ state: "off" });
  const saved = await saveNights(env, nights, day);
  if (!saved) return json({ error: OLD_APP }, 400);
  // Last night came in after the day's first update: the plan is looked at again, as when a watch syncs late (webhook.ts).
  // ... or is still waiting for it.
  const plan = quiet && saved.news && owner ? await loadPlan(env) : null;
  if (plan && (plan.adaptedOn === day || waitingForSleep(plan, day)))
    later(
      v,
      tellNight(env, owner, day, athlete?.timezone, { athlete, budgetMs: RUN_BUDGET_MS }),
      "Updating a plan after the night",
    );
  if (!quiet && owner)
    await refreshReadiness(env, owner, day).catch((e) => report(env, "Reading today's readiness", e));
  return json(quiet ? { state: "on" } : await healthData(ctx, day));
}

// ---- the setup guide and the lessons ----
async function changeSetup(v: Visit): Promise<Response> {
  const o = await body(v.request);
  if (o.do === "garmin" && o.way === "finish") {
    const error = await linkFromApp(v, o.code, o.secret);
    return again(v, "setup", error ? { glinkerr: error } : { glink: "on" });
  }
  const form = pageForm(o) || formOf(o);
  return form
    ? again(v, "setup", (await post(v, form.path, form.fields)).to.searchParams)
    : json({ error: OLD_APP }, 400);
}
async function learn({ env, ctx, today: day }: Visit, asked: unknown) {
  const [p, l] = await Promise.all([loadPlan(env), loadLearn(env)]),
    show = learnSport(p, p ? undefined : (await loadSuggest(env)).prefs?.sport, String(asked || ""));
  return learnData(ctx.thr, p, show, l, day, await lastDone(env, p, show.sport).catch(() => null));
}
/** {do: "read", ids: "easy,zones"}: lessons done; {do: "on" | "off"}: whether Today has them. s: the sport shown. */
async function changeLearn(v: Visit) {
  const { do: what, ids, s } = await body(v.request);
  if (!["read", "on", "off"].includes(String(what))) return json({ error: OLD_APP }, 400);
  await post(v, "/learn", [
    ["do", String(what)],
    ["back", "learn"],
    ...String(ids || "")
      .split(",")
      .filter(Boolean)
      .map((id): [string, string] => ["id", id]),
  ]);
  return json(await learn(v, s));
}

/** Which phone the app runs on (app/lib/api.ts says). */
const phoneOf = (r: Request): Phone => (r.headers.get("x-app") === "android" ? "android" : "ios");

export async function apiRoutes(v: Visit): Promise<Response> {
  const { request, path, method, base } = v;
  if (path === API + "plan" && method === "GET") return json(await plan(v));
  if (path === API + "plan" && method === "POST") return changePlan(v);
  const asked = ["GET", "POST"].includes(method) && path.match(/^\/api\/v1\/form\/([a-z]+)$/)?.[1];
  if (asked && Object.hasOwn(FORM_PATH, asked))
    return method === "GET" ? json(await form(v, asked)) : sendForm(v, asked);
  if (path === API + "calendar" && method === "GET")
    return json(await calendarData(v.ctx, v.today, v.url.searchParams.get("m")));
  if (path === API + "calendar" && method === "POST") {
    const { m, ...asked } = await body(request);
    if (!["save", "delete", "move"].includes(asked.do as string)) return json({ error: OLD_APP }, 400);
    const said = calendarSays((await post(v, "/calendar", asked)).to.searchParams);
    return "error" in said
      ? json({ error: said.error }, 409)
      : json(await calendarData(v.ctx, v.today, m, said.message));
  }
  if (path === API + "season" && method === "GET") return json(await season(v));
  if (path === API + "season" && method === "POST") return changeSeason(v);
  if (path === API + "coach" && method === "GET") return json(await coach(v));
  if (path === API + "coach" && method === "POST") return changeCoach(v);
  if (path === API + "coach/reply" && method === "GET")
    return json({
      done: (await messages(v)).some((m) => m.role === "model" && m.cid && m.cid === v.url.searchParams.get("cid")),
    });
  const date = path.match(/^\/api\/v1\/day\/(\d{4}-\d{2}-\d{2})$/)?.[1];
  if (date && method === "GET") return json(await day(v, date));
  if (date && method === "POST") return changeDay(v, date);
  if (path === API + "settings" && method === "GET")
    return json(
      await settingsData(
        { ...v.ctx, today: v.today },
        await sessionHash(request),
        v.url.searchParams,
        request.headers.get("x-app") === "ios",
      ),
    );
  if (path === API + "settings" && method === "POST") return changeSettings(v);
  if (path === API + "tabs" && method === "GET") {
    const [tabs, look] = await Promise.all([barTabs(v.env), loadLook(v.env)]);
    return json({ state: "plan", tabs, athlete: look || "athlete" } satisfies TabsData);
  }
  if (path === API + "setup" && method === "GET") return json(await setupData(v.ctx, v.url.searchParams, v.today));
  if (path === API + "setup" && method === "POST") return changeSetup(v);
  if (path === API + "learn" && method === "GET") return json(await learn(v, v.url.searchParams.get("s")));
  if (path === API + "learn" && method === "POST") return changeLearn(v);
  if (path === API + "push" && method === "GET")
    return json(await pushData(v.env, await sessionHash(request), phoneOf(request)));
  if (path === API + "push" && method === "POST") {
    const now = await pushTap(v.env, await sessionHash(request), phoneOf(request), await body(request));
    return now === null
      ? json({ error: OLD_APP }, 400)
      : typeof now === "string"
        ? json({ error: now }, 409)
        : json(now);
  }
  if (path === API + "about" && method === "GET") return json(await aboutData(v, await loadPlan(v.env)));
  if (path === API + "about" && method === "POST") {
    const { do: what, id, fact, branch } = await body(request);
    if (what !== "add" && what !== "remove") return json({ error: OLD_APP }, 400);
    const error = await changeAbout(v.env, what === "add" ? { fact, branch } : { del: id || "-" });
    return error ? json({ error }, 409) : json(await aboutData(v, await loadPlan(v.env)));
  }
  if (path === API + "health" && method === "GET") return json(await healthData(v.ctx, v.today));
  if (path === API + "health" && method === "POST") return changeHealth(v);
  const x = method === "GET" && exerciseById(path.match(/^\/api\/v1\/exercise\/([a-z0-9]+)$/)?.[1] || "");
  if (x) {
    const [past, who] = await Promise.all([loadWeights(v.env), loadBody(v.env)]);
    return json(exerciseData(x, past[x.id] || [], who));
  }
  if (path === API + "library" && method === "GET") return json(await library(v, v.url.searchParams.get("s")));
  if (path === API + "library" && method === "POST") {
    const { do: what, s, kit } = await body(request);
    if (what !== "kit") return json({ error: OLD_APP }, 400);
    await changeKit(v, kit);
    return json(await library(v, s));
  }
  const item = ["GET", "POST"].includes(method) && path.match(/^\/api\/v1\/(workout|session)\/([a-z0-9-]+)$/);
  if (item) return item[1] === "workout" ? workout(v, item[2]) : session(v, item[2]);
  const build = ["GET", "POST"].includes(method) && path.match(/^\/api\/v1\/build(?:\/([a-z0-9-]+))?$/);
  if (build) return builder(v, build[1] || "");
  const done = method === "GET" && path.match(/^\/api\/v1\/share\/(\d{4}-\d{2}-\d{2})(?:\/([A-Za-z0-9_-]+))?$/);
  if (done) return share(v, done[1], done[2] || "");
  if (path === API + "years" && method === "GET") return years(v);
  const year = method === "GET" && path.match(/^\/api\/v1\/year\/(20\d\d)$/);
  if (year) return story(v, Number(year[1]));
  if (path === API + "today" && method === "GET") return json(await today(v, true));
  if (path === API + "today" && method === "POST") {
    const form = formFor(await body(request));
    if (!form) return json({ error: OLD_APP }, 400);
    const { ok, to } = await post(v, form.path, form.fields),
      q = to.searchParams;
    // Read again from the start, the rider's account too: a number or an answer may have changed there.
    if (PAGES.has(form.path) && !q.has("syncerr")) return again(v, "today", q);
    if (form.path === "/suggest") return json(await today(v, false, calendarSaid(q)));
    // A day's own refusals are sentences for the rider ("That day can't be changed.").
    if (form.path.startsWith("/day/") && q.get("err")) return json({ error: q.get("err") }, 409);
    if (!ok)
      return json(
        {
          error: q.has("syncerr")
            ? UNSYNCED
            : q.get("threrr") === "scope"
              ? "Intervals.icu didn't let Watts Next change your settings. Sign out and in again to allow it, then try again."
              : FAILED,
        },
        502,
      );
    if (form.path.startsWith("/day/") || form.path === "/checkin") renew(v);
    return json({
      ...(await today(v, false)),
      ...(q.has("refreshing") ? { updating: Number(q.get("refreshing")) } : {}),
    });
  }
  if (path === API + "readiness" && method === "GET") return json(await readiness(v));
  if (path === API + "readiness" && method === "POST") {
    const { do: what, ignore } = await body(request);
    if (what !== "night") return json({ error: OLD_APP }, 400);
    await post(v, "/night", { ignore: Number(ignore) ? 1 : 0 });
    return json(await readiness(v));
  }
  if (path === API + "progress" && method === "GET") return json(await progress(v));
  if (path === API + "profile" && method === "GET") return json(await profile(v, v.url.searchParams.get("s")));
  if (path === API + "profile" && method === "POST") return changeProfile(v);
  if (path === API + "status" && method === "GET") return (await todayRoutes({ ...v, path: "/refresh/status" }))!;
  if (path === API + "check" && method === "POST") {
    const url = new URL(base + "/rides/check?ready=1&snap=1", v.url);
    return (await todayRoutes({ ...v, url, path: "/rides/check" }))!;
  }
  return json({ error: "Not found" }, 404);
}

const later = ({ env, exec }: Visit, job: Promise<unknown>, what: string) =>
  exec?.waitUntil?.(job.catch((e: any) => report(env, what, e)));
/** Today's note, written again after the answer when it no longer fits the plan. */
const renew = (v: Visit) => later(v, renewNote(v.env, v.today, v.athlete), "Writing today's note");

// opening: the app shows Today (not the answer to a tap): the day's first update starts, and what failed is tried again,
// after the answer, as on the website (todayroutes.ts).
async function today(v: Visit, opening: boolean, said?: DailyData["message"]) {
  const { env, owner, exec, athlete, ctx, today: day } = v;
  const plan = await loadPlan(env);
  if (!plan) {
    const st = await loadSuggest(env);
    if (!st.prefs || !owner) return welcome(v);
    const [now, asks] = await Promise.all([
      suggestNow(ctx, st, day),
      todayAsks(ctx, null, day, { icu: getIcuSnap(env, day), ua: "app" }),
    ]);
    return { ...dailyData({ ...ctx, story: asks.year }, now, day, said), asks: asksData(ctx, null, asks, null) };
  }
  let updating = 0;
  if (opening && owner && exec?.waitUntil) {
    const run = (more = {}) =>
      later(v, runDaily(env, owner, day, { athlete, budgetMs: RUN_BUDGET_MS, ...more }), DAILY);
    if (dailyDue(plan, day, env)) {
      updating = Date.now();
      run();
    } else if (aiRetryDue(plan, day)) run({ force: true });
    else if (noteDue(plan, day)) renew(v);
  }
  const icuNow = getIcuSnap(env, day);
  const [lines, kit, asks, gsnap, icu] = await Promise.all([
    seen(v, plan, day),
    mobilityTip(plan, day, null) ? loadKit(env).catch(() => null) : null,
    todayAsks(ctx, plan, day, { icu: icuNow, updating: !!updating, ua: "app" }),
    usesGarmin(owner) ? getSnapshot(env, day) : null,
    icuNow,
  ]);
  const check = !updating && !!owner && (ridesCheckDue(plan) || readyCheckDue(plan, day, owner));
  return {
    ...todayData({ ...ctx, ...lines, kit, story: asks.year, gsnap, icu, updating, check }, plan, day),
    asks: asksData(ctx, plan, asks, v.url.searchParams.get("testerr")),
  };
}
