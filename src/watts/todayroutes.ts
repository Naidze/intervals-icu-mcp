// Today and the pages about how the rider is doing: the check-in, readiness, lessons, first steps and the coach.
// Null: not one of these pages.

import { WARM_HEADER } from "./pagecache.js";
import { loadPlan, savePlan } from "./sync.js";
import { RUN_BUDGET_MS, aiRetryDue, checkReadiness, checkRides, dailyDue, getLiftTraces, getRideTrace, noteDue, readyCheckDue, recordRpe, refreshReadiness, renewNote, ridesCheckDue, ridesSig, runDaily, waitBudget } from "./daily.js";
import { report } from "./alerts.js";
import { DAILY, icuDue, readSnapshot, ridesCheck, snapDue } from "./visit.js";
import { allSessions } from "./planweeks.js";
import { firstSteps, heardOfKeys, loadTicks, lookAround, markStep, stepAction, toldOfKeys } from "./firststeps.js";
import { loadDebrief } from "./debriefcard.js";
import { usesGarmin } from "./account.js";
import { getSnapshot, sameSnapshot } from "./garminready.js";
import { getIcuSnap, sameIcuSnap } from "./icuready.js";
import { mobilityTip } from "./gymplan.js";
import { loadKit } from "./gym.js";
import { dailyQuestion, learnAction, learnPage, learnSport, lessonFor, loadLearn, sawLearn, testAction, waitingTest } from "./learn.js";
import { garminAsked, garminNews, keepWatts, learnNews, rideNews, setupNews, sleepNews, toldOfGarmin, wearNews } from "./news.js";
import { checkYears, loadYears, newYear, sawYear, YearCard, yearsDue } from "./year.js";
import { recapYear } from "./yearstats.js";
import { loadSuggest, saveSuggest, suggestInputs, type SuggestState } from "./suggest.js";
import { suggestHome } from "./suggestsend.js";
import { noPlanHome } from "./planpages.js";
import { homeWithPlan } from "./todaypage.js";
import { lastDone } from "./practice.js";
import { readForm } from "../form.js";
import { setupGuide } from "./setup.js";
import { turnOn } from "./devices.js";
import { noNights } from "./wear.js";
import { HistoryCard, historyAction, loadHistory, lookHistory, lookLater, wasHere } from "./history.js";
import { getCheckin, putCheckin } from "./checkin.js";
import { SLEPT } from "./wear.js";
import { setNight } from "./night.js";
import { DATE_RE } from "../util.js";
import { aboutPage, aboutPost } from "./aboutpage.js";
import { coachPage, coachPost, coachReply } from "./coachpage.js";
import { readinessPage } from "./readypage.js";
import { redirect, type Visit } from "./visit.js";

export async function todayRoutes({ request, env, base, path, exec, url, method, owner, athlete, ctx, today }: Visit): Promise<Response | null> {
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
    const ticks = ctx.isOwner ? null : loadTicks(env);
    const starting = ticks && ticks.then((s) => (s?.off ? null : s));
    const guideFor = async (how: any) => firstSteps(ctx, await starting, { ...how, warm, today, ua: request.headers.get("user-agent") || "" }).catch(() => null);
    const [trace, debrief, liftTrace, gsnap, icu, guide, kit, learn, test, keysTold, garminTold, newStory, history, years] = await Promise.all([
      ride,
      ride && !updating ? ride.then((t) => loadDebrief(env, plan!, today, t)) : null,
      plan ? getLiftTraces(env, plan, today) : null,
      plan && usesGarmin(owner) ? getSnapshot(env, today) : null,
      getIcuSnap(env, today),
      plan ? guideFor({ plan }) : null,
      // Only read when Today has stretches to offer (left out like the debrief while the first update runs).
      plan && !updating && mobilityTip({ ...plan, tipOff: undefined }, today, null) ? loadKit(env).catch(() => null) : null,
      loadLearn(env),
      plan && !updating ? waitingTest(env, plan, today).catch(() => null) : null,
      // Riders with a key of their own have nothing to hear.
      ctx.claudeKey || heardOfKeys(env),
      garminAsked(env),
      newYear(env, today),
      loadHistory(env),
      loadYears(env),
    ]);
    // Garmin's history: looked for after the page has gone out, so the next visit can say it's there, or ask about it.
    const here = !!owner && wasHere(await ticks);
    if (owner && !warm && lookLater(history, here, athlete?.links) && exec?.waitUntil) exec.waitUntil(lookHistory(env, owner, athlete?.links, today).catch(() => null));
    // The same for the years with enough training for a story (year.tsx).
    if (owner && !warm && yearsDue(years, today) && exec?.waitUntil) exec.waitUntil(checkYears(env, owner, today).catch(() => null));
    // Garmin can be connected: before the setup guide too, unless that still has it as a step.
    const garminNote = garminTold ? null : garminNews(ctx, await starting);
    const historyNote = HistoryCard({ base, h: history, today, here });
    // The year's story goes first, for everyone with enough training; whatever else asks for attention waits until it's opened or turned down.
    const story = owner && newStory ? YearCard({ base, year: newStory }) : null;
    const lesson = story ? null : lessonFor(learn, plan, today, athlete), tested = story ? null : test;
    // ... or what's new since an earlier rider joined (news.tsx), when nothing else asks for attention.
    const news = (how: any) => (owner && !lesson && !tested ? rideNews(ctx, how) || wearNews(ctx, icu) || sleepNews(ctx, icu) || learnNews(ctx, learn) || (keysTold ? null : setupNews(ctx)) : null);
    // The question of the day comes last: only when nothing else is there to read or answer.
    const daily = (sport: "ride" | "run", other: unknown) => (lesson || tested || other || updating ? null : dailyQuestion(learn, sport, ctx.thr, today));
    if (!plan) {
      const st = await loadSuggest(env);
      if (st.prefs && owner) {
        const top = story || garminNote || historyNote || (await guideFor({ prefs: st.prefs })) || news({ prefs: st.prefs });
        return suggestHome({ ...ctx, lesson, daily: daily(learnSport(null, st.prefs.sport).own, top), guide: top }, st, today);
      }
      return noPlanHome(base, athlete, ctx.ftp, !owner, owner && (await starting) ? await lookAround(owner, today) : null, story);
    }
    const top = story || garminNote || historyNote || guide || news({ plan });
    const res = homeWithPlan({ ...ctx, trace, debrief, liftTrace, updating, gsnap, icu, guide: top, kit, lesson, tested, daily: daily(learnSport(plan, undefined).own, top) }, plan, today);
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
  // The setup guide's one tap for the switches in Intervals.icu, and Garmin's history (history.tsx).
  if (path === "/devices/on" && method === "POST" && owner) {
    const form = await readForm(request), to = form.get("back") === "settings" ? ["/settings", "#devices"] : ["/setup", "#connect"];
    try {
      await turnOn(owner.cred, String(form.get("id") || ""), !noNights(athlete));
      await env.USERS.delete("watts:athlete").catch(() => null);
      return redirect(`${base}${to[0]}?on=1${to[1]}`);
    } catch (e: any) {
      console.log("switches not turned on:", String(e?.message || e));
      return redirect(`${base}${to[0]}?onerr=${e?.scope ? "scope" : "failed"}${to[1]}`);
    }
  }
  if (path === "/history" && method === "POST") {
    const form = await readForm(request);
    await historyAction(env, form, today);
    return redirect(base + (form.get("back") === "setup" || form.get("do") === "here" ? "/setup#history" : "/"));
  }
  if (path === "/news" && method === "POST") {
    const form = await readForm(request), learn = form.get("learn"), setup = form.get("setup");
    if (form.get("garmin")) {
      await toldOfGarmin(env);
      return redirect(base + (form.get("garmin") === "open" ? "/settings#garmin" : "/"));
    }
    if (form.get("year")) {
      const y = recapYear(today);
      if (y) await sawYear(env, y);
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
    const wantIcu = url.searchParams.get("snap") === "1" && !!owner, wantSnap = wantIcu && usesGarmin(owner);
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
  // The "If you like" card, hidden for today (do=hide) or shown again.
  if (path === "/tip" && method === "POST") {
    const hide = (await readForm(request)).get("do") === "hide", plan = await loadPlan(env), at = plan || (await loadSuggest(env));
    if (hide) at.tipOff = today;
    else delete at.tipOff;
    await (plan ? savePlan(env, plan) : saveSuggest(env, at as SuggestState, today));
    return redirect(`${base}/${hide ? "?tip=off" : ""}#tip`);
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
    let [plan, snap, icu] = await Promise.all([loadPlan(env), usesGarmin(owner) ? getSnapshot(env, today) : null, getIcuSnap(env, today)]);
    const due = owner && usesGarmin(owner) && snapDue(plan, snap, today);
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
  return null;
}
