// Lessons for riders new to FTP, zones and training load: one short card at a time on Today, when it's about to matter,
// and all of them on the Learn page (/learn), which every rider can open, for cycling or running, with something to try and a few
// questions in each (learntry.tsx). Plus the card that says what a test found.
//
// After its lessons the page has practice (practice.tsx), and Today a question a day about what the rider has read.
//
// KV watts:learn { at, read: [lesson ids], day, off, asked }: made when a rider says they're new to this (goal page, daily
// suggestions setup). day: when the last one was read; the next one comes a day later at the earliest.
// asked: the last day the question of the day was answered.

import { wellness } from "./wellnessLessons.js";
import { redirect, addDays } from "../../util.js";
import type { Child } from "../../jsx.js";
import type { Day, Env, Plan, Session } from "../../types.js";
import { refreshAthlete, rideHrZones, runHrZones, setMyPace, setRunBy, thresholds } from "../account/owner.js";
import { applyRunThresholds, applyThresholds } from "../workouts/thresholds.js";
import { pushZones, withMax } from "../workouts/hrsync.js";
import {
  LEARN_JS,
  QUIZ_JS,
  Questions,
  Quiz,
  TRY,
  byOf,
  easyHour,
  questionsFor,
  zoneList,
  type Sport,
  type Zone,
} from "./learntry.js";
import { PRACTICE_JS, Practice, type Lately } from "./practice.js";
import { ActRow, OPEN_JS, wattsPage } from "../ui/layout.js";
import { getRideTrace } from "../today/daily.js";
import { rideByOn } from "../place.js";
import { allSessions, weekOf } from "../plan/planweeks.js";
import { isRunGoal } from "../plan/methods.js";
import { planNumbers } from "../workouts/ridetargets.js";
import { fmtPace } from "../workouts/sport.js";
import {
  isCheck,
  isNew,
  openCheck,
  openTest,
  placeCheck,
  skipStart,
  startSession,
  testResult,
  type TestResult,
} from "../workouts/starttest.js";
import { loadPlan, savePlan, syncPlan } from "../plan/sync.js";
import { workoutById } from "../workouts/workouts.js";

export const LEARN_KEY = "watts:learn";
export interface Learn {
  at: Day;
  read: string[];
  day?: Day;
  off?: boolean;
  asked?: Day;
}
export const loadLearn = (env: Env) => env.USERS.get<Learn>(LEARN_KEY, "json").catch(() => null);
const saveLearn = (env: Env, l: Learn) => env.USERS.put(LEARN_KEY, JSON.stringify(l));
/** The rider has heard of the Learn page (news.tsx). The lessons on Today stay off. */
export async function sawLearn(env: Env, today: Day) {
  // Not loadLearn: a read that fails must not look like a rider without a record.
  if (!(await env.USERS.get(LEARN_KEY))) await saveLearn(env, { at: today, read: [], off: true });
}
/** Turns the lessons on. Someone who had them before goes on where they were. */
export async function startLearning(env: Env, today: Day) {
  const l = await loadLearn(env);
  if (!l || l.off) await saveLearn(env, { at: l?.at || today, read: l?.read || [] });
}

export interface Lesson {
  id: string;
  title: (run: boolean) => string;
  /** One or two sentences: all there is on Today, the start of it on the Learn page. */
  short: (run: boolean) => string;
  more: (run: boolean) => string[];
  /** Where the rider's own numbers for it are. */
  see?: { text: string; open: string };
  /** Whether it's time for it. done: workouts finished so far on this plan. */
  due: (c: { plan: Plan | null; today: Day; done: number; tested: boolean }) => boolean;
}
export const LESSONS: Lesson[] = [
  {
    id: "easy",
    title: () => "How easy is easy?",
    short: (run) =>
      `Most of your ${run ? "runs" : "rides"} should feel easy. The check: say a full sentence out loud. If you have to stop for breath, slow down.`,
    more: () => [
      "Easy training builds your heart and muscles without wearing you out, so you can do more of it and be fresh for the hard days.",
      "Nearly everyone new goes too hard on easy days. Going slower than feels right is normal.",
    ],
    due: () => true,
  },
  {
    id: "zones",
    title: () => "What are zones?",
    short: () =>
      "Zones split effort into steps. Z1 is the easiest, and each one above it is harder. Your workouts say which zone each part should be in.",
    more: (run) => [
      `Each zone trains something different, so a harder one isn\'t a better one. Your ${run ? "watch" : "watch or bike computer"} shows if you're in the right one.`,
      "Watts and heart rate have their own zones, and there is more than one way to split them. Heart rate can be three simple zones or seven fine ones. Pick the set you like in Settings, or copy the one on your Garmin.",
    ],
    due: ({ done }) => done >= 1,
  },
  {
    id: "test",
    title: () => "Your first test",
    short: () =>
      "Zones are personal, so a short test finds yours. It starts easy, gets harder step by step, and only the last few minutes are really hard.",
    more: (run) => [
      "Come rested, eat something two or three hours before, and wear your heart rate strap or watch. There's no pass or fail: whatever you reach is the right answer.",
      `Stop if you feel dizzy, sick or have chest pain. If you have a heart condition, or haven't trained for years, ask your doctor before any all-out effort. You can skip the test and keep ${run ? "running" : "riding"} by feel.`,
    ],
    due: ({ plan, today }) => {
      const s = startSession(plan);
      return !!s && s.status === "planned" && s.date <= addDays(today, 1);
    },
  },
  {
    id: "threshold",
    title: (run) => (run ? "Threshold pace and threshold heart rate" : "FTP and threshold heart rate"),
    short: (run) =>
      `Your threshold is the hardest effort you can hold for about an hour. ${run ? "As a speed it's your threshold pace, as a heart rate your threshold heart rate (LTHR)." : "In watts it's your FTP, as a heart rate your threshold heart rate (LTHR)."}`,
    more: (run) => [
      `All your zones are worked out from it. As you get fitter, ${run ? "your threshold pace gets faster" : "your FTP goes up"}, while your threshold heart rate stays about the same.`,
      `After your first test comes a zone check: one block in each zone up to ${run ? "Z5" : "Z6"}, so you can feel if the numbers fit. Later, plans end with a new test to see the progress.`,
    ],
    due: ({ tested }) => tested,
  },
  {
    id: "load",
    title: () => "What is TSS?",
    short: (run) =>
      `TSS is one number for how much a workout takes out of you: how long it was and how hard. An hour as hard as you can go is 100. An easy hour is about ${easyHour(run)}.`,
    more: () => [
      "Watts Next adds it up for each week, so your training grows a little at a time instead of all at once. You don't need to chase it.",
    ],
    due: ({ done }) => done >= 4,
  },
  {
    id: "rest",
    title: () => "Why rest makes you fitter",
    short: () =>
      "Training makes you tired. You get fitter afterwards, while you rest and sleep. So rest days are part of the plan, and about every fourth week is lighter.",
    more: () => [
      "Your readiness score looks at your sleep, your heart rate and how you say you feel. After a bad night, today's workout can get easier. That isn't falling behind.",
    ],
    due: ({ plan, today, done }) => done >= 6 || !!(plan && weekOf(plan, today)?.recovery),
  },
  ...wellness.map((topic) => ({
    id: topic.id,
    title: () => topic.title,
    short: () => topic.intro,
    more: () => topic.more,
    see: topic.see,
    due: ({ done }: { done: number }) => done >= 2,
  })),
];

/** The lesson for Today, or null. */
export function lessonFor(l: Learn | null, plan: Plan | null, today: Day, athlete: any): Lesson | null {
  if (!l || l.off || l.day === today) return null;
  const all = plan ? allSessions(plan) : [];
  // Without a plan nothing is counted here: a new lesson every other day.
  const days = Math.round((Date.parse(today) - Date.parse(l.at)) / 864e5);
  const done = plan ? all.filter((s) => s.status === "done").length : Math.floor(days / 2);
  const tested = plan
    ? startSession(plan)?.status === "done"
    : days >= 4 && !!(athlete?.ftp || athlete?.rideLthr || athlete?.runLthr);
  // Before its test a new rider hears about the test first, whatever else is waiting.
  const open = LESSONS.filter((x) => !l.read.includes(x.id) && x.due({ plan, today, done, tested: !!tested }));
  return open.find((x) => x.id === "test") || open[0] || null;
}

/** The question of the day for Today, from the lessons the rider has read; null when there's none today. A lesson that's
 *  waiting comes first (index.ts), and the day a lesson was read has no question. */
export function dailyQuestion(l: Learn | null, sport: Sport, thr: any, today: Day) {
  if (!l || l.off || l.day === today || l.asked === today) return null;
  const by = byOf(sport, thr),
    count = zoneList(sport, thr).length;
  const all = LESSONS.filter((x) => l.read.includes(x.id)).flatMap((x) =>
    questionsFor(x.id, sport, by, count).map((q) => ({ id: x.id, title: x.title(sport === "run"), q })),
  );
  // A prime stride larger than the question bank (three for each lesson) visits every question.
  return all.length ? all[((Date.parse(today) / 864e5) * 53) % all.length] : null;
}
export type Daily = NonNullable<ReturnType<typeof dailyQuestion>>;
/** The question of the day on Today. Answering it takes it off Today from the next time the page opens. */
export function DailyCard({ base, daily }: { base: string; daily: Daily }) {
  return (
    <section class="lesson daily" aria-label="Question of the day">
      <Questions qs={[daily.q]} name="Question of the day" />
      <form method="post" action={`${base}/learn`} class="cardfoot">
        <a href={`${base}/learn#${daily.id}`}>{daily.title} ›</a>
        <button class="linkbtn" type="submit" name="do" value="off">
          Turn off
        </button>
      </form>
      <script
        dangerouslySetInnerHTML={{
          __html: `
${QUIZ_JS};
(function () {
  var d = document.querySelector(".daily"),
    n;
  d.addEventListener("click", function (e) {
    if (n || !e.target.closest("[data-say]")) return;
    n = 1;
    fetch(${JSON.stringify(base + "/learn")}, {
      method: "POST",
      body: new URLSearchParams({ do: "asked" }),
      credentials: "same-origin",
      redirect: "manual",
      keepalive: true,
    }).catch(function () {
      n = 0;
    });
  });
})();
`,
        }}
      />
    </section>
  );
}

/** One lesson on Today; the whole of it, with something to try, is on the Learn page. */
export function LessonCard({ base, lesson, run }: { base: string; lesson: Lesson; run: boolean }) {
  const n = LESSONS.indexOf(lesson) + 1;
  return (
    <section class="lesson" aria-label="Lesson">
      <small>
        Learn · {n} of {LESSONS.length}
      </small>
      <h2>{lesson.title(run)}</h2>
      <p>{lesson.short(run)}</p>
      <a class="lsn-open" href={`${base}/learn#${lesson.id}`}>
        Try it ›
      </a>
      <form method="post" action={`${base}/learn`} class="cardfoot">
        <input type="hidden" name="id" value={lesson.id} />
        <button class="linkbtn" type="submit" name="do" value="off">
          No more lessons
        </button>
        <button class="small" type="submit" name="do" value="read">
          Got it
        </button>
      </form>
    </section>
  );
}

// ---------- the Learn page ----------

export const GROUPS: [string, string[]][] = [
  ["Start here", ["easy", "zones"]],
  ["Your numbers", ["test", "threshold"]],
  ["Getting fitter", ["load", "rest"]],
  ["Your heart", ["beats", "hrv", "rhr"]],
  ["Your sleep", ["sleep", "debt"]],
  ["Strain and recovery", ["stress", "recovery", "form"]],
  ["Your readiness", ["readiness", "score"]],
];

/** One chapter: what it's about, something to try, the rest of it and some questions. */
function Chapter({
  base,
  x,
  sport,
  thr,
  read,
  open,
  back,
  ...tryProps
}: {
  base: string;
  x: Lesson;
  sport: Sport;
  thr: any;
  read: string[];
  open: boolean;
  back: Record<string, string>;
  zones: Zone[];
  unknown: string;
}) {
  const run = sport === "run",
    did = read.includes(x.id),
    next = nextAfter(x.id, read),
    Try = TRY[x.id];
  return (
    <details class={`lsn${did ? " did" : ""}`} id={x.id} name="lesson" open={open}>
      <summary>
        <i aria-hidden="true">{did ? "✓" : LESSONS.indexOf(x) + 1}</i>
        <b>{x.title(run)}</b>
        {did ? <span class="fs-sr">Done</span> : null}
      </summary>
      <div class="lsn-in">
        <p>{x.short(run)}</p>
        <Try base={base} sport={sport} thr={thr} {...tryProps} />
        {x.more(run).map((t) => (
          <p>{t}</p>
        ))}
        {x.see ? (
          <p>
            <a href={base + x.see.open}>{x.see.text}</a>
          </p>
        ) : null}
        <Quiz id={x.id} sport={sport} thr={thr} count={tryProps.zones.length} />
        {did ? null : (
          <ActRow
            title={next ? `Next: ${LESSONS.find((y) => y.id === next)!.title(run)}` : "That's the last one"}
            button="Done"
            action={`${base}/learn`}
            fields={{ do: "read", id: x.id, ...back }}
          />
        )}
      </div>
    </details>
  );
}
/** The next lesson not read yet after this one, going round to the start; "" when there is none. */
function nextAfter(id: string, read: string[]): string {
  const i = LESSONS.findIndex((x) => x.id === id);
  return [...LESSONS.slice(i + 1), ...LESSONS.slice(0, i)].find((x) => !read.includes(x.id))?.id || "";
}

/** Lessons on Today, on or off: here and in Settings. */
export const TodayRow = ({ base, on, back }: { base: string; on: boolean; back: Record<string, string> }) => (
  <ActRow
    title="Lessons on Today"
    sub={`${on ? "On" : "Off"}. One lesson at a time, then a quick question a day.`}
    button={on ? "Turn off" : "Turn on"}
    action={`${base}/learn`}
    fields={{ do: on ? "off" : "on", ...back }}
  />
);
export const lessonsOn = (l: Learn | null) => !!l && !l.off;

export const ALL_DONE = "You've done all the lessons. Open any of them again whenever you like.";
/** The sport the rider trains for, and the one the page shows: pick is the one asked for with the switch (?s=). */
export function learnSport(
  plan: Plan | null,
  prefsSport: string | undefined,
  pick?: string | null,
): { own: Sport; sport: Sport } {
  const own: Sport = (plan ? isRunGoal(plan.goal) : prefsSport === "run") ? "run" : "ride";
  return { own, sport: pick === "run" || pick === "ride" ? pick : own };
}
/** Under zones without numbers. test: the plan's, when it's in the sport shown. */
export const unknownText = (test: Session | null, today: Day) =>
  `Your own numbers show up here ${test?.status === "planned" && test.date >= today ? "after your first test" : "once Watts Next knows your threshold"}.`;
export const LEARN_TITLE = "Learn the basics",
  LEARN_SUB = "Explore training, sleep and recovery with short lessons and quizzes.";
export function learnPage(
  { base, thr }: any,
  plan: Plan | null,
  { own, sport }: { own: Sport; sport: Sport },
  l: Learn | null,
  today: Day,
  last: Lately | null = null,
) {
  const run = sport === "run";
  // What the forms send, so that the page comes back in the same sport.
  const back: Record<string, string> = sport === own ? { back: "learn" } : { back: "learn", s: sport };
  // The plan's test is in the plan's sport.
  const test = sport === own ? startSession(plan) : null;
  const on = lessonsOn(l);
  const read = LESSONS.filter((x) => l?.read.includes(x.id)).map((x) => x.id),
    n = read.length,
    all = LESSONS.length;
  const first = LESSONS.find((x) => !read.includes(x.id))?.id;
  const zones = zoneList(sport, thr);
  const unknown = unknownText(test, today);
  return wattsPage(
    base,
    "Learn",
    <div class="tday learn" data-all={ALL_DONE}>
      <h1>{LEARN_TITLE}</h1>
      <div class="lswitch">
        <nav class="wksport" aria-label="Sport">
          <a href={`${base}/learn?s=ride`} aria-current={run ? undefined : "page"}>
            Cycling
          </a>
          <a href={`${base}/learn?s=run`} aria-current={run ? "page" : undefined}>
            Running
          </a>
        </nav>
      </div>
      <p class="sub">{n === all ? ALL_DONE : LEARN_SUB}</p>
      <div class="lprog">
        <span class="lprog-bar" aria-hidden="true">
          {LESSONS.map((x) => (
            <i class={read.includes(x.id) ? "on" : undefined}></i>
          ))}
        </span>
        <span>
          {n} of {all} done
        </span>
      </div>
      {GROUPS.map(([name, ids]) => (
        <section>
          <h2>{name}</h2>
          {ids.map((id) => (
            <Chapter
              base={base}
              x={LESSONS.find((x) => x.id === id)!}
              sport={sport}
              thr={thr}
              read={read}
              open={id === first}
              back={back}
              zones={zones}
              unknown={unknown}
            />
          ))}
        </section>
      ))}
      <Practice base={base} sport={sport} thr={thr} zones={zones} last={last} />
      <TodayRow base={base} on={on} back={back} />
      <script dangerouslySetInnerHTML={{ __html: [LEARN_JS, QUIZ_JS, PRACTICE_JS, OPEN_JS].join(";") }} />
    </div>,
    { active: "/learn" },
  );
}

/** POST /learn: a lesson read (do=read, id; the Learn page may send several), all of them off or on again. */
export async function learnAction({ env, base }: any, form: any, today: Day) {
  const act = form.get("do"),
    onPage = form.get("back") === "learn",
    s = form.get("s");
  const page = `${base}/learn${s === "run" || s === "ride" ? "?s=" + s : ""}`,
    to = redirect(onPage ? page : base + (form.get("back") === "settings" ? "/settings?lessons=saved#app" : "/"));
  const l = await loadLearn(env);
  const ids: string[] = form.getAll("id").filter((i: any) => LESSONS.some((x) => x.id === i)),
    id = ids.at(-1);
  if (act === "read" && id && onPage) {
    // Riders who never asked for lessons can follow them here too: that doesn't turn them on for Today.
    const was = l || { at: today, read: [], off: true };
    const read = [...new Set([...was.read, ...ids])];
    if (read.length > was.read.length) await saveLearn(env, { ...was, read, day: today });
    const next = nextAfter(id, read);
    return redirect(page + (next ? "#" + next : ""));
  }
  if (act === "on") {
    await saveLearn(env, { at: today, read: l?.read || [], ...(l?.day ? { day: l.day } : {}) });
    return to;
  }
  if (!l) return to;
  if (act === "asked" && l.asked !== today) await saveLearn(env, { ...l, asked: today });
  if (act === "off") await saveLearn(env, { ...l, off: true });
  if (act === "read" && id && !l.read.includes(id)) await saveLearn(env, { ...l, read: [...l.read, id], day: today });
  return to;
}

// ---------- what a test found ----------

const valueText = (r: TestResult) =>
  r.key === "ftp" ? `${r.value} W` : r.key === "lthr" ? `${r.value} bpm` : `${fmtPace(1000 / r.value)}/km`;
const NAME = { ftp: "FTP", lthr: "threshold heart rate", pace: "threshold pace" };
const nowOf = (r: TestResult, athlete: any, run: boolean) =>
  (r.key === "ftp"
    ? athlete?.ftp
    : r.key === "lthr"
      ? run
        ? athlete?.runLthr
        : athlete?.rideLthr
      : athlete?.runPace || athlete?.myPace) || null;

// ---------- after a zone check: did the numbers feel right? ----------

// How far one answer moves the number, in %. Small: a wrong answer does no harm.
const NUDGE = { ftp: 5, lthr: 2, pace: 3 };
/** The number that day's zones came from, and what "too easy" and "too hard" would make it. Null when there is none to
 *  move: no number yet, or heart rate zones that don't follow the threshold. */
export function checkNumbers(plan: any, s: Session, athlete: any) {
  const run = workoutById(s.workoutId)?.sport === "run",
    thr = thresholds(athlete || {});
  const key: TestResult["key"] = run
    ? thr.runBy === "hr"
      ? "lthr"
      : "pace"
    : rideByOn(plan, s.date) === "hr"
      ? "lthr"
      : "ftp";
  const now = nowOf({ key } as TestResult, athlete, run);
  if (!now || (key === "lthr" && (!athlete.myHr?.model || athlete.myHr.max))) return null;
  const to = (sign: number) => {
    const v = now * (1 + (sign * NUDGE[key]) / 100);
    return key === "pace" ? v : Math.round(v);
  };
  return { key, run, now, easy: to(1), hard: to(-1) };
}
function CheckCard({
  base,
  s,
  athlete,
  plan,
  err,
}: {
  base: string;
  s: any;
  athlete: any;
  plan: any;
  err: string | null;
}) {
  const n = checkNumbers(plan, s, athlete);
  if (!n) return null;
  const show = (value: number) => valueText({ key: n.key, value } as TestResult);
  const Row = ({ act, title, sub }: { act: string; title: string; sub: string }) => (
    <form method="post" action={`${base}/test`} class="cardfoot">
      <input type="hidden" name="date" value={s.date} />
      <span>
        <b>{title}</b>
        <small>{sub}</small>
      </span>
      <button class="ghost small" type="submit" name="do" value={act} aria-label={title}>
        {act === "right" ? "Keep" : "Change"}
      </button>
    </form>
  );
  return (
    <section class="testcard checkcard">
      <small>Zone check</small>
      <h2>Did your zones feel right?</h2>
      <p>Full sentences in Z2, a few words in Z4, no talking in Z5: that's right.</p>
      {err ? <SaveErr err={err} /> : null}
      <Row act="right" title="About right" sub={`Your ${NAME[n.key]} stays ${show(n.now)}.`} />
      <Row act="easy" title="Too easy" sub={`${show(n.now)} becomes ${show(n.easy)}.`} />
      <Row act="hard" title="Too hard" sub={`${show(n.now)} becomes ${show(n.hard)}.`} />
    </section>
  );
}
const SaveErr = ({ err }: { err: string }) => (
  <p class="err">
    {err === "scope"
      ? "Intervals.icu didn't allow the change. Sign out and in again to give Watts Next access to your settings."
      : "Intervals.icu couldn't be reached. Try again in a minute."}
  </p>
);

/** The card on Today and the day page after a test. s: the test (openTest), trace: its recording. */
export function TestCard({
  base,
  s,
  trace,
  athlete,
  plan,
  err = null,
}: {
  base: string;
  s: any;
  trace: any;
  athlete: any;
  plan: any;
  err?: string | null;
}) {
  if (isCheck(s.workoutId)) return <CheckCard base={base} s={s} athlete={athlete} plan={plan} err={err} />;
  const w = workoutById(s.workoutId),
    run = w?.sport === "run",
    r = testResult(s.workoutId, trace);
  const Post = ({ act, children }: { act: string; children: Child }) => (
    <form method="post" action={`${base}/test`}>
      <input type="hidden" name="date" value={s.date} />
      <button class={act === "use" ? "" : "ghost"} type="submit" name="do" value={act}>
        {children}
      </button>
    </form>
  );
  if (!r) {
    // Only at the start of a plan: a rider with numbers doesn't need to hear that a test had none.
    if (!s.start) return null;
    const where = run ? "pace" : w?.id === "test-ramp" || w?.id === "test-20" ? "ftp" : "ridetargets";
    return (
      <section class="testcard">
        <h2>Your test is in, but its number isn't</h2>
        <p>
          The recording has no {where === "ftp" ? "power" : "heart rate or pace"} Watts Next can read. Check that your
          sensor was connected and do it again on another day, or type the number in yourself.
        </p>
        <div class="acts">
          <a class="btn" href={`${base}/settings#${where}`}>
            Type it in
          </a>
          <Post act="no">Not now</Post>
        </div>
      </section>
    );
  }
  const now = nowOf(r, athlete, run),
    before = now ? valueText({ ...r, value: now }) : null;
  if (before === valueText(r)) return null;
  return (
    <section class="testcard">
      <small>Your test found your {NAME[r.key]}</small>
      <b class="big">{valueText(r)}</b>
      <p>
        {r.how} {r.lthr ? `Your threshold heart rate is about ${r.lthr} bpm. ` : ""}
        {before ? `Until now it was ${before}. ` : ""}
        {isNew(plan)
          ? "Use it and every workout from here on is set to your own zones."
          : "Use it and your coming workouts are set from it."}
      </p>
      {err ? <SaveErr err={err} /> : null}
      <div class="acts">
        <Post act="use">Use {valueText(r)}</Post>
        <Post act="no">{before ? `Keep ${before}` : "Not now"}</Post>
      </div>
    </section>
  );
}

/** The test whose result waits, with its recording, or the zone check that waits for an answer, for Today. */
export async function waitingTest(env: Env, plan: Plan | null, today: Day) {
  const s = openTest(plan, today);
  if (s) return { s, trace: await getRideTrace(env, s.date) };
  const c = openCheck(plan, today);
  return c ? { s: c, trace: null } : null;
}

/** POST /test: do=use saves the number the test found (Intervals.icu and here) and sends the coming workouts again;
 *  do=no puts the card away; do=skip takes a planned first test off the plan. After a zone check: do=right, easy or hard. */
export async function testAction({ env, base, owner }: any, form: any, today: Day) {
  const plan = await loadPlan(env),
    act = form.get("do"),
    date = String(form.get("date") || "");
  if (!plan) return redirect(base + "/");
  if (act === "skip") {
    const s = skipStart(plan, today);
    let q = "";
    if (s) {
      if (owner) await syncPlan(owner.cred, plan, today).catch(() => (q = "?syncerr=1"));
      await savePlan(env, plan);
    }
    return redirect(`${base}/${q || (s ? "?testoff=1" : "")}`);
  }
  const check = ["right", "easy", "hard"].includes(act),
    s = check ? openCheck(plan, today) : openTest(plan, today);
  if (!s || s.date !== date) return redirect(base + "/");
  let q = "";
  // Saves the number and sends the coming workouts again; what to show when that fails.
  const use = async (r: TestResult, run: boolean) => {
    try {
      await saveNumbers(env, owner, r, run);
    } catch (e: any) {
      console.log("test result not saved:", String(e?.message || e));
      return `?testerr=${e?.scope ? "scope" : "failed"}`;
    }
    const athlete = await refreshAthlete(env, owner).catch(() => null);
    if (athlete) planNumbers(plan, athlete);
    q = `?tested=${r.key}`;
    if (check) s.checked = act;
    else {
      s.tested = "used";
      if (s.start && isNew(plan)) plan.intro.check = today;
      placeCheck(plan, today);
    }
    await syncPlan(owner.cred, plan, today, { all: true }).catch(() => (q = "?syncerr=1"));
    return null;
  };
  if (act === "easy" || act === "hard") {
    const n = owner && checkNumbers(plan, s, await refreshAthlete(env, owner).catch(() => null));
    if (!n) return redirect(base + "/?testerr=failed");
    const err = await use({ key: n.key, value: n[act], how: "" }, n.run);
    if (err) return redirect(`${base}/${err}`);
  } else if (act === "right") {
    s.checked = "right";
    q = "?tested=right";
  } else if (act === "use") {
    const r = testResult(s.workoutId, await getRideTrace(env, s.date)),
      run = workoutById(s.workoutId)?.sport === "run";
    if (!r || !owner) return redirect(base + "/");
    const err = await use(r, run);
    if (err) return redirect(`${base}/${err}`);
  } else s.tested = "no";
  await savePlan(env, plan);
  return redirect(`${base}/${q}`);
}
async function saveNumbers(env: Env, owner: any, r: TestResult, run: boolean) {
  const lthr = r.key === "lthr" ? r.value : r.lthr;
  if (run) {
    await applyRunThresholds(owner.cred, { pace: r.key === "pace" ? r.value : null, lthr });
    if (r.key === "pace") await setMyPace(env, r.value);
    // Only a heart rate so far: runs go by it.
    else await setRunBy(env, "hr");
  } else await applyThresholds(owner.cred, r.key === "ftp" ? { ftp: r.value } : { lthr });
  await env.USERS.delete("watts:athlete").catch(() => null);
  if (!lthr) return;
  // Zones follow the threshold: the rider's own model, or five zones when there are none.
  const now = await refreshAthlete(env, owner),
    model =
      now.myHr?.model && !now.myHr.max ? now.myHr.model : !(run ? runHrZones(now) : rideHrZones(now)) ? "5" : null;
  if (model) await pushZones(env, owner.cred, withMax(now, lthr, r.top), { model });
}
export const TESTED: Record<string, string> = {
  ftp: "Your FTP is saved",
  lthr: "Your heart rate zones are set",
  pace: "Your threshold pace is saved",
  right: "Good, your zones stay as they are",
};
