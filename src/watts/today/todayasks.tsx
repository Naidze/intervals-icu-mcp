// What Today asks or tells beside the day itself, on the website and in the phone app: the year's story, a new rider's next
// step, news, a lesson, what a test found, the question of the day. One thing at a time, the most pressing first.

import type { Asks } from "../phone/apptypes.js";
import { cardOf } from "../phone/appjsx.js";
import { firstSteps, heardOfKeys, loadTicks } from "../account/firststeps.js";
import { HistoryCard, loadHistory, lookHistory, lookLater, wasHere } from "../garmin/history.js";
import type { Child } from "../../jsx.js";
import { dailyQuestion, LessonCard, learnSport, lessonFor, loadLearn, TestCard, waitingTest } from "../learn/learn.js";
import { quizOf } from "../learn/learndata.js";
import { isRunGoal } from "../plan/methods.js";
import { garminAsked, garminNews, learnNews, rideNews, setupNews, sleepNews, wearNews } from "./news.js";
import { AvailabilityPrompt } from "../plan/planpages.js";
import { loadSuggest } from "./suggest.js";
import type { Day, Plan } from "../../types.js";
import { newYear } from "../progress/year.js";

/** icu: last night from Intervals.icu. warm: the page is only being got ready. updating: the day's first update still runs.
 *  ua: the browser, "app" in the phone app. */
export async function todayAsks(
  ctx: any,
  plan: Plan | null,
  today: Day,
  { icu, warm = false, updating = false, ua }: { icu: Promise<any>; warm?: boolean; updating?: boolean; ua: string },
) {
  const { env, base, owner, athlete, exec } = ctx;
  // New riders' first steps (firststeps.tsx).
  const ticks = ctx.isOwner ? null : loadTicks(env),
    first = ticks && ticks.then((s) => (s?.off ? null : s));
  const guideFor = async (how: any): Promise<Child> =>
    firstSteps(ctx, await first, { ...how, warm, today, ua }).catch(() => null);
  const [snap, guide, learn, test, keysTold, garminTold, newStory, history, starting, st] = await Promise.all([
    icu,
    plan ? guideFor({ plan }) : null,
    loadLearn(env),
    plan && !updating ? waitingTest(env, plan, today).catch(() => null) : null,
    // Riders with a key of their own have nothing to hear.
    ctx.claudeKey || heardOfKeys(env),
    garminAsked(env),
    newYear(env, today),
    loadHistory(env),
    first,
    plan ? null : loadSuggest(env),
  ]);
  // Garmin's history: looked for after the page has gone out, so the next visit can say it's there, or ask about it.
  const here = !!owner && wasHere(await ticks);
  if (owner && !warm && lookLater(history, here, athlete?.links) && exec?.waitUntil)
    exec.waitUntil(lookHistory(env, owner, athlete?.links, today).catch(() => null));
  // The Sunday check-in expires overnight. The year's story can wait until it is answered.
  const availability = plan && AvailabilityPrompt({ base, plan, today });
  const year = !availability && owner && newStory ? newStory : null;
  const lesson = year ? null : lessonFor(learn, plan, today, athlete),
    tested = year ? null : test;
  const out = {
    year,
    st,
    starting,
    lesson,
    tested,
    top: null as Child,
    daily: null as ReturnType<typeof dailyQuestion>,
  };
  if (!plan && !(st?.prefs && owner)) return out;
  const how: any = plan ? { plan } : { prefs: st!.prefs };
  out.top = availability;
  if (!year && !out.top) {
    // Garmin can be connected: before the setup guide too, unless that still has it as a step.
    const notes: Child =
      (garminTold ? null : garminNews(ctx, starting)) ||
      HistoryCard({ base, h: history, today, here }) ||
      (plan ? guide : await guideFor(how));
    // ... or what's new since an earlier rider joined (news.tsx), when nothing else asks for attention.
    out.top =
      notes ||
      (owner && !lesson && !tested
        ? rideNews(ctx, how) ||
          wearNews(ctx, snap) ||
          sleepNews(ctx, snap) ||
          learnNews(ctx, learn) ||
          (keysTold ? null : setupNews(ctx))
        : null);
  }
  // The question of the day comes last: only when nothing else is there to read or answer.
  if (!year && !lesson && !tested && !out.top && !updating)
    out.daily = dailyQuestion(learn, learnSport(plan, st?.prefs?.sport).own, ctx.thr, today);
  return out;
}

/** The same for the phone app. err: why a test's number wasn't saved. */
export function asksData(
  { base, athlete }: any,
  plan: Plan | null,
  a: Awaited<ReturnType<typeof todayAsks>>,
  err: string | null,
): Asks {
  const run = plan ? isRunGoal(plan.goal) : a.st?.prefs?.sport === "run";
  return {
    top: cardOf(a.top, base),
    test: a.tested
      ? cardOf(
          <TestCard base={base} s={a.tested.s} trace={a.tested.trace} athlete={athlete} plan={plan} err={err} />,
          base,
        )
      : null,
    lesson: a.lesson ? cardOf(<LessonCard base={base} lesson={a.lesson} run={run} />, base) : null,
    question: a.daily
      ? {
          quiz: quizOf([a.daily.q], "Question of the day"),
          link: { text: `${a.daily.title} ›`, open: "/learn#" + a.daily.id },
          off: { label: "Turn off", kind: "quiet", send: { do: "page", path: "/learn", act: "off" } },
          done: { do: "asked" },
        }
      : null,
  };
}
