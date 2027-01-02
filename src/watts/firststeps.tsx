// A new rider's first days: the setup guide on the page that asks how they want to train, what Watts Next can already read (on Set up), and a
// card on top of Today with the next step of that guide, until they're all done or skipped.
//
// KV watts:start { at, done: [step ids], off, keys }: made when the owner approves a rider (approveRider, rider.ts), so only
// new riders ever have one. A step is done when the data says so, or when the rider says so. Its wording follows the
// "You're in" email (mail.tsx). keys: this rider has heard of the optional Anthropic key, here or on the "New" card (news.tsx).

import { usesGarmin } from "./account.js";
import { garminOffered } from "./garmincard.js";
import { rideHrZones, refreshAthlete } from "./owner.js";
import { addDays } from "../util.js";
import { WATTS_HOST } from "../config.js";
import { intervals } from "../intervals/api.js";
import { withTimeout } from "./timeout.js";
import { isStub } from "./garminfill.js";
import { isRunGoal } from "./methods.js";
import { isNew, startSession } from "./starttest.js";
import { loadPush } from "./push.js";
import { fmtPace, isRideActivity, isRunActivity, paceAt } from "./sport.js";
import type { Child } from "../jsx.js";
import type { Prefs } from "./suggest.js";
import { bodyData, noNights } from "./wear.js";
import { garminRefuses, incoming, offs } from "./devices.js";
import { hasGarmin, loadHistory, lookDue, lookHistory, type History } from "./history.js";
import type { Env } from "../types.js";

export const START_KEY = "watts:start";
const STEP_IDS = [
  "numbers",
  "pace",
  "rides",
  "test",
  "checkin",
  "device",
  "history",
  "garmin",
  "claude",
  "phone",
] as const;
type StepId = (typeof STEP_IDS)[number];
export interface Start {
  at: string;
  done: StepId[];
  off?: boolean;
  keys?: boolean;
}

/** The rider's first steps, or null: not a new rider, or finished with them. */
export async function loadStart(env: Env): Promise<Start | null> {
  const s = await env.USERS.get<any>(START_KEY, "json").catch(() => null);
  return s && !s.off ? { at: s.at, done: Array.isArray(s.done) ? s.done : [] } : null;
}
/** The same for the setup guide, which keeps its ticks when the card on Today is gone. */
export async function loadTicks(env: Env): Promise<Start | null> {
  const s = await env.USERS.get<any>(START_KEY, "json").catch(() => null);
  return s && { at: s.at, done: Array.isArray(s.done) ? s.done : [], off: !!s.off };
}
const saveStart = (env: Env, s: Start) => env.USERS.put(START_KEY, JSON.stringify(s));

/** Tick a step off. Nothing happens for riders without first steps. */
export async function markStep(env: Env, step: string) {
  const s = await loadStart(env),
    id = STEP_IDS.find((x) => x === step);
  if (s && id && !s.done.includes(id)) await saveStart(env, { ...s, done: [...s.done, id] });
}
/** The buttons on the list: one step done or skipped, or all of them. */
export async function stepAction(env: Env, form: any) {
  if (form.get("do") !== "off") return markStep(env, String(form.get("step") || ""));
  const s = await loadStart(env);
  if (s) await saveStart(env, { ...s, off: true, keys: true });
}
/** Whether this rider has heard of the optional key. A read that fails counts as yes: better no card than twice. */
export const heardOfKeys = (env: Env) =>
  env.USERS.get<any>(START_KEY, "json").then(
    (s) => !!s?.keys,
    () => true,
  );
export async function toldOfKeys(env: Env) {
  const s = await env.USERS.get<any>(START_KEY, "json");
  await saveStart(env, {
    at: s?.at || new Date().toISOString(),
    done: s?.done || [],
    off: s ? !!s.off : true,
    keys: true,
  });
}

// ---------- the list: whole in the setup guide (setup.tsx), its next step on Today ----------

export interface Step {
  id: StepId;
  at: string; // its place in the setup guide: /setup#at
  title: string;
  tag: string; // under the title while it's open
  done: boolean;
  skipped?: boolean; // ticked by the rider, not by the data
  waits?: boolean; // nothing to do now: the plan's test finds the numbers
  text: Child;
  go?: Child; // for steps that aren't done in the guide: the button that does it
  skip: string; // the button that ticks it off
}
export interface StepsFor {
  base: string;
  owner?: any;
  athlete: any;
  claudeKey?: string | null;
  canGarmin?: boolean; // Garmin can be connected here (garminOffered)
  start: Start | null; // null: not a new rider
  plan?: any;
  sport?: string | null; // for riders without a plan; null when unknown
  push: any;
  ua: string; // the browser; "app": the phone app
  history?: History | null; // how far back a Garmin rider's training goes (history.tsx)
}

/** Which numbers are missing for what they train. */
function lacks(athlete: any, sport?: string | null) {
  const a = athlete || {},
    speed = a.runPace || a.myPace,
    hr = a.rideBy === "hr";
  if (!sport) return { ftp: !a.ftp && !speed && !rideHrZones(a), pace: false };
  return {
    ftp: sport !== "run" && (((!hr || a.meterIn) && !a.ftp) || ((hr || a.meterIn) && !rideHrZones(a))),
    pace: sport !== "ride" && !speed,
  };
}
const sportOf = (plan: any, sport?: string | null) => (plan ? (isRunGoal(plan.goal) ? "run" : "ride") : sport);

/** Everything to set up, in the order of the guide. New riders also get a few steps for their first days. */
export function setupSteps({
  base,
  owner,
  athlete,
  claudeKey,
  canGarmin,
  start,
  plan,
  sport,
  push,
  ua,
  history,
}: StepsFor): Step[] {
  const did = (id: StepId) => !!start?.done.includes(id);
  // First days: until the list is over; what was ticked by then stays.
  const early = (id: StepId) => !!start && (!start.off || did(id));
  const doing = sportOf(plan, sport),
    need = lacks(athlete, doing),
    sends: string[] = athlete?.sendsTo || [];
  // A plan that starts with a test finds the numbers itself: nothing to ask for until then.
  const test = plan ? startSession(plan) : null,
    ahead = test?.status === "planned";
  const missing = [
    need.ftp ? (athlete?.rideBy === "hr" || (athlete?.meterIn && athlete.ftp) ? "threshold heart rate" : "FTP") : "",
    need.pace ? "running pace" : "",
  ].filter(Boolean);
  const numbers = !missing.length;
  const noWatch = noNights(athlete);
  const linked = usesGarmin(owner);
  // Where Garmin's app isn't set up there's nothing to connect, but a step already ticked stays.
  const noGarmin = !canGarmin && !linked && !did("garmin");
  // Connected, but its switch for planned workouts is off in Intervals.icu: one tap here turns everything on.
  const off = offs(athlete?.links, !noWatch),
    noOut = off.find((x) => x.parts.includes("out"));
  const refuses = garminRefuses(athlete?.links) && !sends.length;
  const steps: Step[] = [
    {
      id: "device",
      at: "connect",
      title: "Connect your devices",
      tag: refuses ? "Garmin doesn't get your workouts yet" : "Needed",
      // Connected counts before the first activity is in: that one may be days away.
      done: did("device") || sends.length > 0 || (incoming(athlete?.links).length > 0 && !noOut && !refuses),
      text: refuses
        ? "Garmin is connected, but it doesn't get your planned workouts yet. Connect it again in Intervals.icu and allow everything."
        : noOut
          ? `${noOut.name} is connected, but your workouts don't go to it yet. One tap turns that on.`
          : `Connect ${athlete?.wears === "no" ? "Wahoo, Zwift, MyWhoosh or the app you record with" : doing === "run" ? "Garmin, COROS, Suunto or another watch" : "Garmin, Wahoo, Zwift, MyWhoosh or another app"}, so your training comes in and your workouts go out.`,
      go: noOut ? (
        <button class="small" type="submit" formaction={`${base}/devices/on`} name="id" value="all">
          Turn it on
        </button>
      ) : undefined,
      skip: noOut ? "Skip" : "Done",
    },
    {
      id: "numbers",
      at: "numbers",
      title: "Set your numbers",
      tag: ahead && !numbers ? "Your first test finds them" : "Needed, or do a test",
      done: numbers || did("numbers"),
      skipped: !numbers,
      waits: ahead && !numbers,
      text: `Add your ${missing.join(" and ")}, so your workouts fit you. A guess is fine to start with.`,
      skip: "Skip",
    },
    // Nothing to do while Garmin prepares the export: Today asks about it when it's time (HistoryCard).
    ...(history || did("history")
      ? [
          {
            id: "history" as const,
            at: "history",
            title: "Bring in your Garmin history",
            tag: history?.asked && !history.pasted ? "Waiting for Garmin's email" : "Optional, Garmin only",
            done:
              did("history") ||
              !!history?.pasted ||
              (!!history && history.depth !== "short" && !history.asked) ||
              history?.depth === "more",
            skipped: history?.depth === "short" && !history.pasted,
            waits: !!history?.asked,
            text: "Less than a year of your training is here. One button in Intervals.icu brings in up to a year, so your fitness starts from your real training.",
            skip: "Skip",
          },
        ]
      : []),
    ...(noGarmin
      ? []
      : [
          {
            id: "garmin" as const,
            at: "garmin",
            title: "Connect Garmin",
            tag: "Optional, Garmin only",
            done: did("garmin") || linked,
            skipped: !linked,
            text: "Optional, if you have a Garmin. Sign in at Garmin to add Body Battery, sleep stages, stress and overnight recovery data.",
            skip: "Skip",
          },
        ]),
    {
      id: "claude",
      at: "claude",
      title: "Add your Anthropic key",
      tag: "Optional, for a quicker coach",
      done: did("claude") || !!claudeKey,
      skipped: !claudeKey,
      text: "Optional. The free AI is sometimes slow or busy. With your own key the coach chat uses Claude, usually for under $1 a month.",
      skip: "Skip",
    },
    {
      id: "phone",
      at: "phone",
      title: ua === "app" ? "Turn on notifications" : "Put it on your phone",
      tag: "Optional",
      done: did("phone") || !!push?.subs?.length,
      text: <PhoneText ua={ua} />,
      skip: ua === "app" ? "Skip" : "Done",
    },
  ];
  // Those numbers come from wearing a Garmin day and night. A step ticked off before stays on the list.
  if (noWatch && !noGarmin && !linked && !did("garmin"))
    steps.splice(
      steps.findIndex((s) => s.id === "garmin"),
      1,
    );
  // Daily suggestions have a check-in on Today only for riders without a watch.
  if ((plan || noWatch) && early("checkin"))
    steps.push({
      id: "checkin",
      at: "checkin-how",
      title: "Say how you feel each morning",
      tag: "On Today",
      done: did("checkin"),
      text: noWatch
        ? "Without a watch, this is how Watts Next knows to go easier on you."
        : "Today's workout can get easier after a bad night.",
      go: (
        <a class="btn small" href={`${base}/#checkin`} onclick={TO_CHECKIN}>
          Check in
        </a>
      ),
      skip: "Skip",
    });
  // Power only indoors: how to switch a ride. Using the switch ticks it off.
  if (athlete?.meterIn && doing !== "run" && early("rides"))
    steps.push({
      id: "rides",
      at: "rides",
      title: "Switch a ride when you go outside",
      tag: "On the ride",
      done: did("rides"),
      text: `Your rides are set for ${athlete.rideBy === "hr" ? "outdoors, in bpm. On the trainer today? Tap Indoors on the ride and it changes to watts" : "indoors, in watts. Riding outside today? Tap Outdoors on the ride and it changes to bpm"}. Your calendar follows.`,
      skip: "Got it",
    });
  // Taken off on its day page: ticked, like a step that's skipped here.
  if ((test || plan?.intro?.off) && early("test")) {
    const day = test
      ? new Date(test.date + "T12:00:00Z").toLocaleDateString("en-GB", {
          weekday: "long",
          day: "numeric",
          month: "long",
          timeZone: "UTC",
        })
      : "";
    steps.push({
      id: "test",
      at: "test",
      title: isNew(plan) ? "Find your zones" : "Do your first test",
      tag: day,
      done: did("test") || !ahead,
      text: test
        ? `Your test is on ${day}.${isNew(plan) ? " Until then your workouts are easy and go by feel, so there's nothing to set up." : ""} Watts Next reads the result and sets your workouts from it.`
        : "You took the test off your plan.",
      go: test ? (
        <a class="btn small" href={`${base}/day/${test.date}`}>
          See the test
        </a>
      ) : undefined,
      skip: "Got it",
    });
  }
  return steps;
}
export const nextStep = (steps: Step[]) => steps.find((s) => !s.done && !s.waits);

/** How far they are. */
export function StepsDone({ steps }: { steps: Step[] }) {
  const all = steps.filter((s) => s.done || !s.waits),
    n = all.filter((s) => s.done).length;
  return (
    <div class="lprog">
      <span class="lprog-bar" aria-hidden="true">
        {all.map((_, i) => (
          <i class={i < n ? "on" : undefined} />
        ))}
      </span>
      <span>
        {n} of {all.length} done
      </span>
    </div>
  );
}

/** The card on Today, or null when there's nothing (left) to do. plan or prefs: how they train. ua: the browser.
 *  warm: fetched ahead, so nothing is asked from Intervals.icu. */
export async function firstSteps(
  { env, base, owner, athlete, exec, claudeKey }: any,
  start: Start | null,
  {
    plan = null,
    prefs = null,
    ua = "",
    warm = false,
    today,
  }: { plan?: any; prefs?: Prefs | null; ua?: string; warm?: boolean; today: string },
) {
  if (!start) return null;
  const sport = prefs?.sport || "ride",
    did = (id: StepId) => start.done.includes(id);
  // Just back from connecting a device in Intervals.icu, or from setting the FTP there: don't wait for the hourly read.
  const need = lacks(athlete, sportOf(plan, sport));
  const open = (!did("device") && !athlete?.sendsTo?.length) || (!did("numbers") && (need.ftp || need.pace));
  if (owner && !warm && open && Date.now() - (athlete?.at || 0) > 60e3)
    athlete = (await withTimeout(refreshAthlete(env, owner), 2500, "athlete").catch(() => null)) || athlete;
  const push = did("phone") ? null : await loadPush(env).catch(() => null);
  // Looked up at most once a day, and not while the page is only being got ready.
  const saved = hasGarmin(athlete?.links) ? await loadHistory(env) : null;
  const history =
    !warm && owner && hasGarmin(athlete?.links) && !did("history") && lookDue(saved)
      ? await lookHistory(env, owner, athlete.links, today).catch(() => saved)
      : saved;
  const steps = setupSteps({
    base,
    owner,
    athlete,
    claudeKey,
    canGarmin: garminOffered(env, owner),
    start,
    plan,
    sport,
    push,
    ua,
    history,
  });
  const now = nextStep(steps);
  if (!now) {
    // All done: the card doesn't come back when, say, notifications are turned off later.
    const off = saveStart(env, { ...start, off: true, keys: true }).catch(() => null);
    if (exec?.waitUntil) exec.waitUntil(off);
    else await off;
    return null;
  }
  return <NextStep base={base} steps={steps} now={now} />;
}

// The check-in sits under Today's Morning tab.
const TO_CHECKIN = "var m=document.getElementById('v-morning');if(m&&!m.checked)m.click()";

// How to add it depends on the phone; in the app that's done already.
export function PhoneText({ ua }: { ua: string }) {
  const how = /iPhone|iPad|iPod/.test(ua)
    ? "In Safari, tap Share, then Add to Home Screen. Open it from there and turn on notifications to hear from your coach."
    : /Android/.test(ua)
      ? "In your browser's menu, tap Add to Home screen. Then turn on notifications to hear from your coach."
      : `Open ${WATTS_HOST} on your phone, sign in, and add it to your home screen. Then turn on notifications there to hear from your coach.`;
  return (
    <>
      <span class="fs-web">{how}</span>
      <span class="fs-app">Turn on notifications to hear from your coach.</span>
    </>
  );
}

function NextStep({ base, steps, now }: { base: string; steps: Step[]; now: Step }) {
  return (
    <section class="fsteps" aria-labelledby="fs-h">
      <div class="fs-top">
        <h2 id="fs-h">
          <a href={`${base}/setup`}>Set up Watts Next</a>
        </h2>
        <form method="post" action={`${base}/first-steps`}>
          <button class="fs-off" type="submit" name="do" value="off">
            Skip all
          </button>
        </form>
      </div>
      <StepsDone steps={steps} />
      <h3>Next: {now.title}</h3>
      <p>{now.text}</p>
      <form method="post" action={`${base}/first-steps`}>
        {now.go || (
          <a class="btn small" href={`${base}/setup#${now.at}`}>
            Show me how
          </a>
        )}
        <button class="ghost small" type="submit" name="step" value={now.id}>
          {now.skip}
        </button>
      </form>
    </section>
  );
}

// ---------- the first page: what there is to work with ----------

export interface Seen {
  /** Rides and runs in the last 90 days, and how many Strava keeps back; null when Intervals.icu didn't answer. */
  acts: { rides: number; runs: number; strava: number } | null;
  /** Which of these the last two weeks have; null as above. */
  body: string[] | null;
}
/** What Intervals.icu has on a new rider. */
export async function lookAround(owner: any, today: string): Promise<Seen> {
  const get = (what: string, days: number) =>
    withTimeout(
      intervals(owner.cred, `/athlete/0/${what}?oldest=${addDays(today, -days)}&newest=${today}`),
      5000,
      what,
    ).then(
      (x: any) => (Array.isArray(x) ? x : null),
      () => null,
    );
  const [acts, wellness] = await Promise.all([get("activities", 90), get("wellness", 14)]);
  return { acts: acts && countActs(acts), body: wellness && bodyData(wellness) };
}
export const countActs = (acts: any[]) => ({
  rides: acts.filter((a) => !isStub(a) && isRideActivity(a)).length,
  runs: acts.filter((a) => !isStub(a) && isRunActivity(a)).length,
  // Strava doesn't allow passing its activities on: Intervals.icu answers with an empty one.
  strava: acts.filter((a) => isStub(a) && a.source === "STRAVA").length,
});

const count = (n: number, one: string) => (n ? `${n} ${one}${n === 1 ? "" : "s"}` : "");
const and = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}` : xs[0] || "");
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Most activities are Strava's and nothing else is connected. With a device connected, new ones come in by themselves. */
const onlyStrava = (acts: Seen["acts"], athlete: any) =>
  !!acts && acts.strava > acts.rides + acts.runs && !incoming(athlete?.links).length;
/** Whether something is missing that the setup guide helps with. What Intervals.icu didn't answer doesn't count. */
export const setupMissing = (athlete: any, { acts, body }: Seen) =>
  (!!acts && !(acts.rides + acts.runs) && !incoming(athlete?.links).length) ||
  onlyStrava(acts, athlete) ||
  garminRefuses(athlete?.links) ||
  !!(body && !body.length && !noNights(athlete)) ||
  !!(athlete && !(athlete.ftp || athlete.runPace || athlete.myPace));

/** The setup guide on top of the first page, while something is missing. */
export const SetupCard = ({ base, athlete, seen }: { base: string; athlete: any; seen: Seen }) => (
  <section class="fsteps news" aria-labelledby="setup-h">
    <h2 id="setup-h">First, get set up</h2>
    <p>
      {onlyStrava(seen.acts, athlete)
        ? "Your activities come from Strava, which doesn't let Intervals.icu pass them on. Connect your watch or bike computer directly. The guide shows each step."
        : incoming(athlete?.links).length
          ? `${and(incoming(athlete.links))} ${incoming(athlete.links).length > 1 ? "are" : "is"} connected. The guide shows what's left.`
          : "Connect Garmin, Wahoo, MyWhoosh or what you use, so your training comes in and your workouts go out. The guide shows each step."}
    </p>
    <a class="btn small" href={`${base}/setup`}>
      Open setup guide
    </a>
  </section>
);

/** The rows under "What Watts Next can see": what's there, and what to do about what isn't. older: where bringing in Garmin's older activities stands. */
export function SeenRows({
  base,
  athlete,
  seen,
  older,
}: {
  base: string;
  athlete: any;
  seen: Seen;
  older?: "open" | "asked" | "coming" | null;
}) {
  const Item = ({
    ok,
    title,
    children,
    href,
    button,
  }: {
    ok: boolean;
    title: string;
    children?: Child;
    href?: string;
    button?: string;
  }) => (
    <div class={`actrow seen${ok ? " have" : ""}`}>
      <i aria-hidden="true">{ok ? "✓" : "!"}</i>
      <span>
        <b>{title}</b>
        {children ? <small>{children}</small> : null}
      </span>
      {href ? (
        <a class="btn ghost small" href={href}>
          {button}
        </a>
      ) : null}
    </div>
  );
  const a = seen.acts,
    total = a ? a.rides + a.runs : 0,
    on = incoming(athlete?.links);
  const ftp = athlete?.ftp ? `FTP ${athlete.ftp} W` : "";
  const speed = athlete?.runPace || athlete?.myPace,
    pace = speed ? `threshold pace ${fmtPace(paceAt(100, speed))}/km` : "";
  // Which numbers matter: the sport they do, or either one while that's unknown.
  const runner = !!a?.runs && !a.rides,
    rider = !!a?.rides && !a.runs;
  const has = and([runner ? "" : ftp, rider ? "" : pace].filter(Boolean));
  return (
    <section class="seenlist">
      <h2>What Watts Next can see</h2>
      {!a ? null : onlyStrava(a, athlete) ? (
        <Item ok={false} title="Your activities come from Strava" href={`${base}/setup#connect`} button="Connect">
          Strava doesn't let Intervals.icu pass them on. Connect your watch or bike computer to Intervals.icu directly.
          You can start your plan now.
        </Item>
      ) : total ? (
        <Item ok title={`${and([count(a.rides, "ride"), count(a.runs, "run")].filter(Boolean))} in the last 90 days`}>
          {total < 4
            ? "A short history is fine. You pick your days and level yourself."
            : "Your days and level are filled in from them."}
        </Item>
      ) : on.length ? (
        <Item
          ok
          title={`${and(on)} ${on.length > 1 ? "are" : "is"} connected`}
          href={older === "open" || older === "asked" ? `${base}/setup#history` : undefined}
          button={older === "asked" ? "Next step" : "Get older ones"}
        >
          New rides and runs show up here by themselves.
          {a.strava ? " Your older ones came from Strava, which doesn't let Intervals.icu pass them on." : ""}
          {older === "asked"
            ? " The history you asked Garmin for fills them in, once its email is here."
            : older === "coming"
              ? " Your Garmin history is on its way and fills them in."
              : ""}
        </Item>
      ) : (
        <Item ok={false} title="No rides or runs yet" href={`${base}/setup#connect`} button="Connect">
          Connect your watch or bike computer to Intervals.icu, so finished workouts show up here. You can start your
          plan now.
        </Item>
      )}
      {!athlete ? null : has ? (
        <Item ok title={upper(has)}>
          Your workouts are set from {ftp && pace && !runner && !rider ? "these" : "this"}.
        </Item>
      ) : (
        <Item
          ok={false}
          title={runner ? "No threshold pace yet" : rider ? "No FTP yet" : "No FTP or running pace yet"}
          href={`${base}/settings#${runner ? "pace" : rider ? "ftp" : "training"}`}
          button="Add"
        >
          Workouts are in % until you add {runner || rider ? "it" : "one"}. Don't know {runner || rider ? "it" : "them"}
          ? Your plan can start with a test that finds {runner || rider ? "it" : "them"}.
        </Item>
      )}
      {!seen.body ? null : seen.body.length ? (
        <Item ok title={upper(and(seen.body))}>
          Your plan can ease off after a bad night.
        </Item>
      ) : noNights(athlete) ? (
        <Item ok title="No watch or ring at night" href={`${base}/settings#wear`} button="Change">
          Your morning check-in guides your workouts instead.
        </Item>
      ) : (
        <Item
          ok={false}
          title="No sleep or recovery data yet"
          href={athlete && !athlete.wears ? `${base}/settings#wear` : undefined}
          button="No watch?"
        >
          Most sports watches send it through Intervals.icu. Without it, your morning check-in guides the plan.
        </Item>
      )}
    </section>
  );
}
