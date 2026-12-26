// A new rider's first days: the setup guide on the page that asks how they want to train, what Watts Next can already read (on Set up), and a
// short list of first steps on top of Today until they're done or skipped.
//
// KV train:start { at, done: [step ids], off, keys }: made when the owner approves a rider (approveRider, rider.ts), so only
// new riders ever have one. A step is done when the data says so, or when the rider says so. Its wording follows the
// "You're in" email (mail.ts). keys: this rider has heard of the two optional keys, here or on the "New" card (news.tsx).

import { rideHrZones } from "./owner.js";
import { addDays } from "../util.js";
import { WATTS_HOST } from "../config.js";
import { intervals } from "../intervals/api.js";
import { withTimeout } from "./gemini.js";
import { isStub } from "./garminfill.js";
import { refreshAthlete } from "./owner.js";
import { isRunGoal } from "./plan.js";
import { isNew, startSession } from "./starttest.js";
import { loadPush } from "./push.js";
import { fmtPace, isRideActivity, isRunActivity, paceAt } from "./sport.js";
import { SYNC_DAYS } from "./sync.js";
import type { Child } from "./jsx.js";
import type { Prefs } from "./suggest.js";
import type { Env } from "../types.js";

export const START_KEY = "train:start";
const STEP_IDS = ["numbers", "pace", "rides", "test", "checkin", "device", "garmin", "claude", "phone"] as const;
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
const saveStart = (env: Env, s: Start) => env.USERS.put(START_KEY, JSON.stringify(s));

/** Tick a step off. Nothing happens for riders without first steps. */
export async function markStep(env: Env, step: string) {
  const s = await loadStart(env), id = STEP_IDS.find((x) => x === step);
  if (s && id && !s.done.includes(id)) await saveStart(env, { ...s, done: [...s.done, id] });
}
/** The buttons on the list: one step done or skipped, or all of them. */
export async function stepAction(env: Env, form: any) {
  if (form.get("do") !== "off") return markStep(env, String(form.get("step") || ""));
  const s = await loadStart(env);
  if (s) await saveStart(env, { ...s, off: true, keys: true });
}
/** Whether this rider has heard of the two optional keys. A read that fails counts as yes: better no card than twice. */
export const heardOfKeys = (env: Env) => env.USERS.get<any>(START_KEY, "json").then((s) => !!s?.keys, () => true);
export async function toldOfKeys(env: Env) {
  const s = await env.USERS.get<any>(START_KEY, "json");
  await saveStart(env, { at: s?.at || new Date().toISOString(), done: s?.done || [], off: s ? !!s.off : true, keys: true });
}

// ---------- the list on Today ----------

interface Step {
  id: StepId | "goal";
  title: string;
  done: boolean;
  text?: Child;
  go?: Child; // the button that does it
  skip?: string; // the button that ticks it off
}

/** The list for Today, or null when there's nothing (left) to show. plan or prefs: how they train. ua: the browser.
 *  warm: fetched ahead, so nothing is asked from Intervals.icu. */
export async function firstSteps({ env, base, owner, athlete, exec, claudeKey }: any, start: Start | null, { plan = null, prefs = null, ua = "", warm = false }: { plan?: any; prefs?: Prefs | null; ua?: string; warm?: boolean }) {
  if (!start) return null;
  const did = (id: StepId) => start.done.includes(id);
  // Just back from connecting a device in Intervals.icu, or from setting the FTP there: don't wait for the hourly read.
  const sport = plan ? (isRunGoal(plan.goal) ? "run" : "ride") : prefs?.sport || "ride";
  const noFtp = (a: any) => (a?.rideBy !== "hr" || a?.meterIn) && !a?.ftp;
  const lacks = (a: any) => ({ ftp: sport !== "run" && (noFtp(a) || ((a?.rideBy === "hr" || a?.meterIn) && !rideHrZones(a))), pace: sport !== "ride" && !(a?.runPace || a?.myPace) });
  // Riders who do both have a step for each number.
  const paceId = sport === "both" ? "pace" : "numbers";
  const linked = (a: any) => !!a?.sendsTo?.length;
  const open = (a: any) => (!did("device") && !linked(a)) || (!did("numbers") && lacks(a).ftp) || (!did(paceId) && lacks(a).pace);
  if (owner && !warm && open(athlete) && Date.now() - (athlete?.at || 0) > 60e3) athlete = (await withTimeout(refreshAthlete(env, owner), 2500, "athlete").catch(() => null)) || athlete;
  const push = did("phone") ? null : await loadPush(env).catch(() => null);

  // A plan that starts with a test finds the numbers itself: nothing to ask for until then.
  const test = plan ? startSession(plan) : null, ahead = test?.status === "planned";
  const need = lacks(athlete);
  const Go = ({ href, children }: { href: string; children: Child }) => (
    <a class="btn small" href={href}>
      {children}
    </a>
  );
  const steps: Step[] = [
    { id: "goal", title: plan ? "Set your goal" : "Choose how you train", done: true },
    // Ticked for riders who have the number already: a step never leaves the list once it's done.
    ...(sport === "run" || (ahead && need.ftp)
      ? []
      : [
          (need.ftp ? !noFtp(athlete) : athlete?.rideBy === "hr" && !athlete.meterIn)
            ? { id: "numbers" as const, title: "Set your threshold heart rate", done: did("numbers") || !need.ftp, text: `Your ${athlete.meterIn ? "outdoor " : ""}rides only say Z1 to Z5 until Watts Next knows it. A guess is the highest heart rate you could hold for an hour.`, go: <Go href={`${base}/settings#ridetargets`}>Set it</Go>, skip: "Skip" }
            : { id: "numbers" as const, title: "Set your FTP", done: did("numbers") || !need.ftp, text: "Your rides are in % until Watts Next knows it. A guess is about 95% of your best 20 minutes. No power meter, or only on your trainer? Say so under Ride targets in Settings.", go: <Go href={`${base}/settings#ftp`}>Set FTP</Go>, skip: "Skip" },
        ]),
    ...(sport === "ride" || (ahead && need.pace)
      ? []
      : [{ id: paceId, title: "Set your running pace", done: did(paceId) || !need.pace, text: "Your runs are in % until Watts Next knows your threshold pace. A recent race time is enough.", go: <Go href={`${base}/settings#pace`}>Set pace</Go>, skip: "Skip" } satisfies Step]),
    // Power only indoors: how to switch a ride. Using the switch ticks it off.
    ...(athlete?.meterIn && sport !== "run"
      ? [{ id: "rides" as const, title: "Switch a ride when you go outside", done: did("rides"), text: `Your rides are set for ${athlete.rideBy === "hr" ? "outdoors, in bpm. On the trainer today? Tap Indoors on the ride and it changes to watts" : "indoors, in watts. Riding outside today? Tap Outdoors on the ride and it changes to bpm"}. Your calendar follows.`, skip: "Got it" }]
      : []),
    // Daily suggestions have no check-in on Today.
    ...(plan
      ? [{ id: "checkin" as const, title: "Say how you feel each morning", done: did("checkin"), text: "Today's workout can get easier after a bad night.", go: <a class="btn small" href="#checkin" onclick={TO_CHECKIN}>Check in</a>, skip: "Skip" }]
      : []),
    {
      id: "device",
      title: sport === "run" ? "Get workouts on your watch" : "Get workouts on your bike computer or watch",
      done: did("device") || linked(athlete),
      text: (
        <>
          Connect {sport === "run" ? "Garmin, COROS, Suunto or another watch" : "Garmin, Wahoo, Zwift, MyWhoosh or another app"} in Intervals.icu. The setup guide has the steps for each.{" "}
          {plan ? `Your next ${SYNC_DAYS} days then show up there.` : "What you send from Today then shows up there."}
        </>
      ),
      go: <Go href={`${base}/setup#connect`}>Show me how</Go>,
      skip: "Done",
    },
    { id: "garmin", title: "Add your Garmin key", done: did("garmin") || !!owner?.garminKey, text: "Optional, if you have a Garmin. It adds Body Battery, stress and Garmin-style readiness.", go: <Go href={`${base}/setup#garmin`}>Show me how</Go>, skip: "Skip" },
    { id: "claude", title: "Make your coach quicker", done: did("claude") || !!claudeKey, text: "Optional. The free AI is sometimes slow or busy. With your own Anthropic key the chat uses Claude, usually for under $1 a month.", go: <Go href={`${base}/setup#claude`}>Show me how</Go>, skip: "Skip" },
    ...(test
      ? [{
          id: "test" as const,
          title: isNew(plan) ? "Find your zones" : "Do your first test",
          done: did("test") || !ahead,
          text: `Your test is on ${new Date(test.date + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })}.${isNew(plan) ? " Until then your workouts are easy and go by feel, so there's nothing to set up." : ""} Watts Next reads the result and sets your workouts from it.`,
          go: <Go href={`${base}/day/${test.date}`}>See the test</Go>,
          skip: "Got it",
        }]
      : []),
    // Taken off on its day page: ticked, like a step that's skipped here.
    ...(!test && plan?.intro?.off ? [{ id: "test" as const, title: isNew(plan) ? "Find your zones" : "Do your first test", done: true }] : []),
    { id: "phone", title: "Put it on your phone", done: did("phone") || !!push?.subs.length, text: <PhoneText ua={ua} />, go: <Go href={`${base}/settings#notifications`}>Notifications</Go>, skip: "Done" },
  ];
  const now = steps.find((s) => !s.done);
  if (!now) {
    // All done: the list doesn't come back when, say, notifications are turned off later.
    const off = saveStart(env, { ...start, off: true, keys: true }).catch(() => null);
    if (exec?.waitUntil) exec.waitUntil(off);
    else await off;
    return null;
  }
  return <StepList base={base} steps={steps} now={now} />;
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

function StepList({ base, steps, now }: { base: string; steps: Step[]; now: Step }) {
  return (
    <section class="fsteps" aria-labelledby="fs-h">
      <div class="fs-top">
        <h2 id="fs-h">First steps</h2>
        <form method="post" action={`${base}/first-steps`}>
          <button class="fs-off" type="submit" name="do" value="off">
            Skip all
          </button>
        </form>
      </div>
      <ol>
        {steps.map((s, i) => (
          <li class={s.done ? "did" : s === now ? "now" : undefined} {...(s === now ? { "aria-current": "step" } : {})}>
            <i aria-hidden="true">{s.done ? "✓" : i + 1}</i>
            <div>
              <b>
                {s.title}
                {s.done ? <span class="fs-sr"> (done)</span> : null}
              </b>
              {s === now ? (
                <>
                  <p>{s.text}</p>
                  <form method="post" action={`${base}/first-steps`}>
                    {s.go}
                    <button class="ghost small" type="submit" name="step" value={s.id}>
                      {s.skip}
                    </button>
                  </form>
                </>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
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
  const get = (what: string, days: number) => withTimeout(intervals(owner.cred, `/athlete/0/${what}?oldest=${addDays(today, -days)}&newest=${today}`), 5000, what).then((x: any) => (Array.isArray(x) ? x : null), () => null);
  const [acts, wellness] = await Promise.all([get("activities", 90), get("wellness", 14)]);
  return { acts: acts && countActs(acts), body: wellness && bodyData(wellness) };
}
export const countActs = (acts: any[]) => ({
  rides: acts.filter((a) => !isStub(a) && isRideActivity(a)).length,
  runs: acts.filter((a) => !isStub(a) && isRunActivity(a)).length,
  // Strava doesn't allow passing its activities on: Intervals.icu answers with an empty one.
  strava: acts.filter((a) => isStub(a) && a.source === "STRAVA").length,
});
export const bodyData = (days: any[]) => ([["sleep", "sleepSecs"], ["HRV", "hrv"], ["resting heart rate", "restingHR"]] as const).filter(([, k]) => days.some((d) => Number(d?.[k]) > 0)).map(([n]) => n);

const count = (n: number, one: string) => (n ? `${n} ${one}${n === 1 ? "" : "s"}` : "");
const and = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}` : xs[0] || "");
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const onlyStrava = (acts: Seen["acts"]) => !!acts && acts.strava > acts.rides + acts.runs;
/** Whether something is missing that the setup guide helps with. What Intervals.icu didn't answer doesn't count. */
export const setupMissing = (athlete: any, { acts, body }: Seen) =>
  (!!acts && !(acts.rides + acts.runs)) || onlyStrava(acts) || !!(body && !body.length) || !!(athlete && !(athlete.ftp || athlete.runPace || athlete.myPace));

/** The setup guide on top of the first page, while something is missing. */
export const SetupCard = ({ base, seen }: { base: string; seen: Seen }) => (
  <section class="fsteps news" aria-labelledby="setup-h">
    <h2 id="setup-h">First, get set up</h2>
    <p>
      {onlyStrava(seen.acts)
        ? "Your activities come from Strava, which doesn't let Intervals.icu pass them on. Connect your watch or bike computer directly. The guide shows each step."
        : "Connect Garmin, Wahoo, MyWhoosh or what you use, so your training comes in and your workouts go out. The guide shows each step."}
    </p>
    <a class="btn small" href={`${base}/setup`}>
      Open setup guide
    </a>
  </section>
);

/** The rows under "What Watts Next can see": what's there, and what to do about what isn't. */
export function SeenRows({ base, athlete, seen }: { base: string; athlete: any; seen: Seen }) {
  const Item = ({ ok, title, children, href, button }: { ok: boolean; title: string; children?: Child; href?: string; button?: string }) => (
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
  const a = seen.acts, total = a ? a.rides + a.runs : 0;
  const ftp = athlete?.ftp ? `FTP ${athlete.ftp} W` : "";
  const speed = athlete?.runPace || athlete?.myPace, pace = speed ? `threshold pace ${fmtPace(paceAt(100, speed))}/km` : "";
  // Which numbers matter: the sport they do, or either one while that's unknown.
  const runner = !!a?.runs && !a.rides, rider = !!a?.rides && !a.runs;
  const has = and([runner ? "" : ftp, rider ? "" : pace].filter(Boolean));
  return (
    <section class="seenlist">
      <h2>What Watts Next can see</h2>
      {!a ? null : onlyStrava(a) ? (
        <Item ok={false} title="Your activities come from Strava" href={`${base}/setup#connect`} button="Connect">
          Strava doesn't let Intervals.icu pass them on. Connect your watch or bike computer to Intervals.icu directly. You can start your plan now.
        </Item>
      ) : total ? (
        <Item ok title={`${and([count(a.rides, "ride"), count(a.runs, "run")].filter(Boolean))} in the last 90 days`}>
          {total < 4 ? "A short history is fine. You pick your days and level yourself." : "Your days and level are filled in from them."}
        </Item>
      ) : (
        <Item ok={false} title="No rides or runs yet" href={`${base}/setup#connect`} button="Connect">
          Connect your watch or bike computer to Intervals.icu, so finished workouts show up here. You can start your plan now.
        </Item>
      )}
      {!athlete ? null : has ? (
        <Item ok title={upper(has)}>Your workouts are set from {ftp && pace && !runner && !rider ? "these" : "this"}.</Item>
      ) : (
        <Item ok={false} title={runner ? "No threshold pace yet" : rider ? "No FTP yet" : "No FTP or running pace yet"} href={`${base}/settings#${runner ? "pace" : rider ? "ftp" : "training"}`} button="Add">
          Workouts are in % until you add {runner || rider ? "it" : "one"}. Don't know {runner || rider ? "it" : "them"}? Your plan can start with a test that finds {runner || rider ? "it" : "them"}.
        </Item>
      )}
      {!seen.body ? null : seen.body.length ? (
        <Item ok title={upper(and(seen.body))}>Your plan can ease off after a bad night.</Item>
      ) : (
        <Item ok={false} title="No sleep or recovery data yet">Most sports watches send it through Intervals.icu. Without it, your morning check-in guides the plan.</Item>
      )}
    </section>
  );
}
