// The plan, its days and weeks, daily suggestions, progress, the year and sharing.
// Null: not one of these pages.

import { loadPlan } from "./sync.js";
import { checkRides, getLiftTraces, getRideTrace, ridesCheckDue } from "../today/daily.js";
import { historyPrev, loadSuggest, prefsFromForm, saveSuggest } from "../today/suggest.js";
import { progressPage } from "../progress/progresspage.js";
import { ridesCheck } from "../today/visit.js";
import {
  nextWeekPage,
  changeThisWeek,
  changeWeek,
  createPlan,
  endPlan,
  newPlanPage,
  planPage,
  setAiDaily,
  syncNow,
  thisWeekPage,
  weekPage,
} from "./planpages.js";
import { loadStart } from "../account/firststeps.js";
import { history, suggestAction } from "../today/suggestsend.js";
import { saveWear, wearQuestion } from "../readiness/wear.js";
import { hasCoachAI } from "../coach/ai.js";
import { setupPage } from "../today/suggestpage.js";
import { calendarPage, changeCalendar } from "./calendarpage.js";
import { readForm } from "../../form.js";
import { rideByOf, setRideBy, wearsOf } from "../account/owner.js";
import { howOf } from "../workouts/starttest.js";
import { startLearning } from "../learn/learn.js";
import { loadKit } from "../strength/gym.js";
import { gymPlanPage, saveGymPlan } from "../strength/gymplanpage.js";
import { weekOf } from "./planweeks.js";
import { changeWhatIf, whatIfPage } from "./seasonpage.js";
import { loadDebrief } from "../workouts/debriefcard.js";
import { usesGarmin } from "../account/account.js";
import { getSnapshot, getTE } from "../garmin/garminready.js";
import { dayAction, dayPage } from "../today/daypages.js";
import { dayCard, sharePage } from "../workouts/share.js";
import { redirect, DATE_RE } from "../../util.js";
import { checkYears, loadYears, pastYearsPage, yearPage, yearStory, yearsDue } from "../progress/year.js";
import { changeFocus, profilePage } from "../progress/profilepage.js";
import { type Visit } from "../today/visit.js";

/** What a setup form starts from. first: a first plan or first suggestions, filled in from the last 90 days on Intervals.icu. */
export async function setupAsks(ctx: any, first: boolean, today: string) {
  const starting = first && !ctx.isOwner && !!(await loadStart(ctx.env));
  const [hist, wear] = await Promise.all([
    first && ctx.owner ? history(ctx.owner, today) : null,
    wearQuestion(ctx, today, starting),
  ]);
  return { starting, hist, wear };
}

export async function planRoutes({
  request,
  env,
  base,
  path,
  exec,
  url,
  method,
  owner,
  athlete,
  ctx,
  today,
}: Visit): Promise<Response | null> {
  if (path === "/plan" && method === "GET") {
    const plan = exec?.waitUntil
      ? await loadPlan(env)
      : await checkRides(env, owner, today, (await loadPlan(env))!, athlete?.ftp).catch(() => loadPlan(env));
    if (!plan) return (await loadSuggest(env)).prefs ? progressPage(ctx, null, today) : redirect(base + "/plan/new");
    return exec?.waitUntil && owner && ridesCheckDue(plan)
      ? ridesCheck(planPage(ctx, plan, today), base)
      : planPage(ctx, plan, today);
  }
  if (path === "/plan/new" && method === "GET") {
    const plan = await loadPlan(env),
      { starting, hist, wear } = await setupAsks(ctx, !plan, today);
    return newPlanPage(
      base,
      today,
      "",
      hist ? historyPrev(hist) : null,
      plan,
      hasCoachAI(env),
      hist,
      athlete,
      starting,
      wear,
    );
  }
  if (path === "/suggest/setup" && method === "GET") {
    const st = await loadSuggest(env),
      { starting, hist, wear } = await setupAsks(ctx, !st.prefs, today);
    return setupPage(ctx, st, hist, "", starting, wear);
  }
  if (path === "/suggest/setup" && method === "POST") {
    const st = await loadSuggest(env);
    const form = await readForm(request);
    const prefs = prefsFromForm(form);
    if ("error" in prefs)
      return setupPage(ctx, st, null, prefs.error, false, form.get("wear") ? { now: wearsOf(form.get("wear")) } : null);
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
  if (path === "/calendar" && method === "GET") return calendarPage(ctx, today);
  if (path === "/calendar" && method === "POST") return changeCalendar(ctx, await readForm(request), today);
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
  if (path === "/plan/nextweek" && (method === "GET" || method === "POST"))
    return nextWeekPage(ctx, today, method === "POST" ? await readForm(request) : null);
  if (path === "/plan/thisweek" && method === "GET") {
    const plan = await loadPlan(env);
    return plan && weekOf(plan, today)
      ? thisWeekPage(base, plan, today)
      : redirect(base + (plan ? "/plan" : "/plan/new"));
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
  const dm = path.match(/^\/day\/(\d{4}-\d{2}-\d{2})$/);
  if (dm) {
    const plan = await loadPlan(env);
    if (!plan) return redirect(base + "/plan/new");
    if (method === "GET") {
      const ride = getRideTrace(env, dm[1]);
      const [trace, debrief, liftTrace, te] = await Promise.all([
        ride,
        ride.then((t) => loadDebrief(env, plan, dm[1], t, owner)),
        getLiftTraces(env, plan, dm[1], owner),
        getTE(env, dm[1]),
      ]);
      return dayPage({ ...ctx, trace, debrief, liftTrace, te }, plan, dm[1], today);
    }
    if (method === "POST") return dayAction(ctx, dm[1], await readForm(request), today);
  }
  const sm = path.match(/^\/share\/(\d{4}-\d{2}-\d{2})(?:\/([A-Za-z0-9_-]+))?$/);
  if (sm && method === "GET") {
    const plan = await loadPlan(env);
    if (!plan) return redirect(base + "/");
    const [, date, id = ""] = sm;
    const card = await dayCard(env, plan, date, id);
    const back = url.searchParams.get("back") === "today" ? base + "/" : `${base}/day/${date}`;
    return card ? sharePage(base, card, back) : redirect(back);
  }
  if (path === "/plan/put" && method === "POST") {
    const form = await readForm(request);
    const date = String(form.get("date") || "");
    if (!DATE_RE.test(date)) return redirect(base + "/plan");
    return dayAction(ctx, date, form, today);
  }
  // The year as a story: any year by its number (and its cards, asked for by the page), or the list of past years.
  const ym = path.match(/^\/year(?:\/(20\d\d)(\/cards)?)?$/);
  if (ym && method === "GET") {
    if (!ym[1]) return pastYearsPage(ctx, today);
    const year = Number(ym[1]);
    if (ym[2]) return yearStory(ctx, year, today);
    return year > Number(today.slice(0, 4)) ? redirect(`${base}/progress`) : yearPage(ctx, year, today);
  }
  if (path === "/progress" && method === "GET") {
    const plan = exec?.waitUntil
      ? await loadPlan(env)
      : await checkRides(env, owner, today, (await loadPlan(env))!, athlete?.ftp).catch(() => loadPlan(env));
    // Training status from the day's Garmin snapshot (Readiness and Today keep it fresh).
    const [snap, years] = await Promise.all([
      owner && usesGarmin(owner) ? getSnapshot(env, today).catch(() => null) : null,
      loadYears(env),
    ]);
    if (owner && yearsDue(years, today) && exec?.waitUntil)
      exec.waitUntil(checkYears(env, owner, today).catch(() => null));
    const withYears = { ...ctx, years };
    if (!plan)
      return (await loadSuggest(env)).prefs ? progressPage(withYears, null, today, snap) : redirect(base + "/plan/new");
    return exec?.waitUntil && owner && ridesCheckDue(plan)
      ? ridesCheck(progressPage(withYears, plan, today, snap), base)
      : progressPage(withYears, plan, today, snap);
  }
  if (path === "/profile" && method === "GET") return profilePage(ctx, await loadPlan(env), today);
  if (path === "/profile" && method === "POST") return changeFocus(ctx, await readForm(request), today);
  if (path === "/plan/sync" && method === "POST") return syncNow(ctx, today);
  if (path === "/plan/end" && method === "POST") return endPlan(ctx, today);
  return null;
}
