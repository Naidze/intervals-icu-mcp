// Today for a rider with a plan: one big view of the day's workout that changes through the day instead of a stack
// of cards. Three moments, switched with the tabs on top: Morning (readiness and check-in), Before (the workout) and
// After (what you did). The server opens the one that fits (momentOf); the coach's note, the day's other sessions
// and the week sit below all three. A day without a workout has one view with all of it.

import { dayLabel, daysBetween } from "./days.js";
import { InsteadRow, SportIcon } from "./sporticon.js";
import { canSwitchSport } from "./manage.js";
import { fmtPace, paceAt, thrFor, unitsOf } from "./sport.js";
import { addDays, plainDates } from "../util.js";
import { longDur, PowerGraph, summaryLine } from "./graph.js";
import { wattsPage } from "./layout.js";
import { type Child, render } from "../jsx.js";
import { usesGarmin } from "./account.js";
import { LeadSkeleton, MiniSkeleton, NoteSkeleton, RingSkeleton } from "./skeleton.js";
import { rideByOn, thrOn } from "./place.js";
import { allSessions, weekOf } from "./planweeks.js";
import { goalName } from "./plan.js";
import { isRunGoal } from "./methods.js";
import { PlaceRow } from "./ridetargets.js";
import { SYNC_DAYS } from "./sync.js";
import { workoutById } from "./workouts.js";
import { debriefPins } from "./debriefcard.js";
import {
  DoneWorkout,
  FuelNote,
  LiftCards,
  NightHint,
  NightRow,
  ReadyRing,
  rideTotal,
  RideLegend,
  ShareFoot,
  TssTip,
  UnmatchButton,
} from "./cards.js";
import { freshOffer, isStrengthDay, isWeeklyStrength, longerOption, sessionsOn } from "./adapt.js";
import { AI_TRIES, noteStale, phaseNotes, sleepMessage, waitingForSleep } from "./daily.js";
import { gymDone, gymOn } from "./gym.js";
import { GymRows, GymTip, TipGone } from "./gympages.js";
import { mobilityTip } from "./gymplan.js";
import { fuelFor } from "./fuel.js";
import { icuStats, miniStats, ReadyMini } from "./readypage.js";
import { DailyCard, LessonCard, TestCard, TESTED } from "./learn.js";
import { feelLine, isNew } from "./starttest.js";
import { ZonesFold } from "./zonescard.js";
import { asksFirst, noNumbers } from "./wear.js";
import { scoreClass, scoreText } from "./score.js";
import { AI_FLASH, BUSY_DAILY } from "./planpages.js";
import { focusNote, roleSport } from "./roles.js";
import type { Moment } from "./apptypes.js";
import type { Day } from "../types.js";
import { GARMIN_PART, GARMIN_READY, GarminBy } from "./garmincredit.js";
import { CheckinForm, Fold, Hero, HeroStats, ThisWeek, WorkoutFolds } from "./pageparts.js";

export const BAND: Record<string, string[]> = {
  go: ["Ready to train", "Go ahead with today's plan."],
  ease: ["Take it a bit easier", "Today's key session is eased."],
  rest: ["Recover today", "Today is a day off. Hard work moves later in the week if there's room."],
};

// While a refresh runs in the background: ask every 2.5 s whether it has finished, then reload (up to about 45 s).
const REFRESH_JS = (base: any, after = "?refreshed=1") => `
(function () {
  var el = document.getElementById("refreshing"),
    since = el.dataset.since,
    n = 0;
  function done() {
    location.replace("${base}/${after}");
  }
  function check() {
    fetch("${base}/refresh/status?since=" + since, { cache: "no-store", credentials: "same-origin" })
      .then(function (r) {
        return r.json();
      })
      .then(function (o) {
        if (o.done) return done();
        next();
      })
      .catch(next);
  }
  function next() {
    if (++n > 18) {
      document.querySelectorAll(".skw").forEach(function (s) {
        s.remove();
      });
      el.textContent = "Still working on it. Pull to reload in a minute.";
      return;
    }
    setTimeout(check, 2500);
  }
  setTimeout(check, 1500);
})();
`;
/** noBody: without a watch there is only training to fetch. */
export const busyRefresh = (noBody: boolean) =>
  noBody ? BUSY_REFRESH.map((x) => x.replace("sleep, HRV and rides", "training")) : BUSY_REFRESH;
const BUSY_REFRESH = [
  "Refreshing today",
  "Fetching your latest sleep, HRV and rides…",
  "Working out your readiness…",
  "Checking today's ride…",
  "Writing today's note…",
];
// "Updated 9:41" in the rider's time zone.
export const timeIn = (iso: string | number | Date, tz: any) => {
  try {
    return new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: tz || "UTC" });
  } catch {
    return "";
  }
};

// The AI coach couldn't review today: a small warning sign by the title; a tap (or hover) tells why.
export const aiWhy = (r: any) =>
  `The AI coach couldn't answer${r.aiError ? ` (${r.aiError})` : ""}, so the training rules adjusted today.${(r.aiTries || 0) < AI_TRIES ? " It will try again in a few minutes." : ""}`;
function AiWarn({ r }: { r: any }) {
  return (
    <button
      type="button"
      class="warnbtn"
      popovertarget="aiwarn-pop"
      aria-label="The AI coach couldn't answer"
      title={aiWhy(r)}
    >
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path d="M8 1.6 15.2 14H.8Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" />
        <path d="M8 6v3.6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
        <circle cx="8" cy="11.7" r=".95" fill="currentColor" />
      </svg>
    </button>
  );
}
// Its popover, outside the title so it doesn't take the heading's font.
const AiWarnPop = ({ r }: { r: any }) => (
  <div id="aiwarn-pop" popover class="pop">
    <b>AI coach unavailable</b>
    <p>{aiWhy(r)}</p>
    <button type="button" class="ghost small" popovertarget="aiwarn-pop" popovertargetaction="hide">
      Got it
    </button>
  </div>
);

// An easier ride picked while tired, and the rider woke up fresher (freshOffer): the planned one is offered back, in
// place of the "Adjusted from" note. Nothing changes unless they tap.
function FreshOffer({
  offer,
  date,
  base,
}: {
  offer: NonNullable<ReturnType<typeof freshOffer>>;
  date: string;
  base: string;
}) {
  return (
    <form method="post" action={`${base}/day/${date}`} class="flash flashfoot">
      <input type="hidden" name="action" value="set" />
      <input type="hidden" name="workout" value={offer.workout.id} />
      <input type="hidden" name="back" value="today" />
      <span>
        {offer.why} Bring back <b>{offer.workout.name}</b> ({longDur(offer.workout.duration)})?
      </span>
      <button class="ghost small" type="submit">
        Bring back
      </button>
    </form>
  );
}

// "Adjusted from X." plus the reason from the change log, in plain words: sentences that only repeat the swap
// ("Changed 2026-12-01 from A to B.") are dropped and dates read as "today" / "Wed 2 Dec". Only a log line that
// led to the ride on the day now gives the reason (an older change may be about a ride that was replaced again),
// and a ride by the same name as the one planned isn't called adjusted.
// A ride still to do gets a button to put the planned workout back (it stays put: a manual change isn't eased again).
export function adaptedWhy(plan: any, todays: any[], today: string) {
  const s = todays.find((x) => x.adapted && x.original && x.status !== "skipped");
  if (!s) return null;
  const now = workoutById(s.workoutId)?.name || "",
    was = workoutById(s.original)?.name || "";
  if (!now || now === was) return null;
  const text = (plan.log || []).find((l: any) => l.date === s.date && String(l.text || "").includes(now))?.text || "";
  const why = plainDates(
    text
      .split(/(?<=[.!?])\s+/)
      .filter((x: string) => x && !/^(Changed \d{4}-\d{2}-\d{2} from .+ to .+|Back to .+ \(was .+\))\.$/.test(x))
      .join(" "),
    today,
  );
  return { s, was, why };
}
function AdaptedNote({ plan, todays, today, base }: { plan: any; todays: any[]; today: string; base?: string }) {
  const it = adaptedWhy(plan, todays, today);
  if (!it) return null;
  const { s, was, why } = it;
  const text_ = (
    <>
      Adjusted from <b>{was}</b>.{why ? " " + why : ""}
    </>
  );
  // A ride still to do: the note is a footer-style row, the reason on the left and "Bring back" on the right.
  if (base != null && s.status === "planned" && s.date >= today)
    return (
      <form method="post" action={`${base}/day/${s.date}`} class="flash flashfoot">
        <input type="hidden" name="action" value="set" />
        <input type="hidden" name="workout" value={s.original} />
        <span>{text_}</span>
        <button class="ghost small" type="submit">
          Bring back
        </button>
      </form>
    );
  return <div class="flash">{text_}</div>;
}
// A Great check-in with today's ride as planned (nothing eased, or put back): offer a longer take on the ride (same kind, about 15 min more) as a
// footer-style row. Taking it is a manual change, so Today's "Adjusted from" note then offers Bring back.
export function longerToday(plan: any, todays: any[], today: string) {
  const c = plan.readiness?.date === today ? plan.readiness.checkin : null;
  if (!c || Number(c.feel) !== 5 || c.sick) return null;
  const s = todays.find((x) => x.status === "planned");
  // Only while the ride is the planned one: never set (or put back with Bring back), or put back by Great.
  if (!s || (s.original && s.original !== s.workoutId) || ["ease", "rest", "rpe-easier", "run"].includes(s.adapted))
    return null;
  const w = workoutById(s.workoutId),
    alt = longerOption(plan, s);
  return w && alt ? { s, alt, more: Math.round((alt.duration - w.duration) / 60) } : null;
}
function LongerOffer({ plan, todays, today, base }: { plan: any; todays: any[]; today: string; base: string }) {
  const it = longerToday(plan, todays, today);
  if (!it) return null;
  const { s, alt, more } = it;
  return (
    <form method="post" action={`${base}/day/${s.date}`} class="flash flashfoot">
      <input type="hidden" name="action" value="set" />
      <input type="hidden" name="workout" value={alt.id} />
      <input type="hidden" name="why" value="great" />
      <input type="hidden" name="back" value="today" />
      <span>
        Feeling great? Go longer: <b>{alt.name}</b> (+{more} min).
      </span>
      <button class="ghost small" type="submit">
        Go longer
      </button>
    </form>
  );
}

export const adaptedNote = (plan: any, todays: any, today: string) =>
  render(<AdaptedNote plan={plan} todays={todays} today={today} />);

// "How hard was it?" for finished rides without a rating: today's (After), or the last three days' (`earlier`, Morning).
export const unrated = (plan: any, today: string, earlier = false) =>
  allSessions(plan).filter(
    (s) =>
      s.status === "done" &&
      s.rpe == null &&
      (earlier ? s.date >= addDays(today, -3) && s.date < today : s.date === today),
  );
function RpePrompts({
  plan,
  today,
  base,
  earlier = false,
}: {
  plan: any;
  today: string;
  base: string;
  earlier?: boolean;
}) {
  const due = unrated(plan, today, earlier);
  return (
    <>
      {due.map((s) => (
        <form class="card rpe" method="post" action={`${base}/rpe`}>
          <input type="hidden" name="date" value={s.date} />
          <div>
            <b>How hard was {workoutById(s.workoutId).name}?</b>
            <span class="note block m-0">{dayLabel(s.date)} · 1 = very easy, 10 = all-out</span>
          </div>
          <div class="rpes">
            {Array.from({ length: 10 }, (_, i) => (
              <button type="submit" name="rpe" value={i + 1}>
                {i + 1}
              </button>
            ))}
          </div>
        </form>
      ))}
    </>
  );
}

export const hourIn = (tz?: string) => {
  try {
    return Number(
      new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: tz || "UTC" }).format(new Date()),
    );
  } catch {
    return new Date().getUTCHours();
  }
};
/** Which view Today opens on: After once the workout is done; Morning until noon or the check-in, and after an
 *  action that lives there (Refresh, the Garmin threshold offer); else Before. */
export function momentOf(plan: any, s: any, today: string, hour: number, back = false): Moment {
  if (s.status === "done") return "after";
  const c = plan.readiness?.date === today ? plan.readiness.checkin : null;
  return back || (!c?.feel && !c?.sick && hour < 12) ? "morning" : "before";
}
// The tabs are radio buttons, so they work without JS. The script keeps the rider's own pick over a reload (the page
// reloads by itself when a ride or the coach's new note comes in), until Today itself moves on to another moment.
const MOMENT_JS = `
(function () {
  var b = document.querySelector(".tday"),
    k = "wn-moment",
    d = b.dataset.day + b.dataset.moment;
  try {
    var o = JSON.parse(sessionStorage.getItem(k) || "null");
    if (o && o.d === d && Date.now() - o.t < 6e5) document.getElementById("v-" + o.v).checked = true;
  } catch (e) {}
  b.addEventListener("change", function (e) {
    if (e.target.name !== "moment") return;
    try {
      sessionStorage.setItem(k, JSON.stringify({ d: d, v: e.target.value, t: Date.now() }));
    } catch (e) {}
  });
  b.querySelectorAll(".mtoday").forEach(function (l) {
    l.addEventListener("click", function () {
      scrollTo(0, 0);
    });
  });
})();
`;

/** A day without a workout: what it is, and the sentence under it. */
export function dayOff(plan: any, today: string) {
  const all = allSessions(plan);
  const off: any = all.find((s) => s.date === today);
  const next = all.find((s) => s.date > today && s.status === "planned");
  const lifted = plan.lifts?.[today];
  const strength = isStrengthDay(plan, today) || !!lifted;
  // Mobility in the workout's place ("Do this instead").
  const mob = off?.instead && !strength ? gymOn(plan, today).find((x) => x.s.kind === "mobility" && !x.s.physio) : null;
  const mobility = !!off?.instead && !strength;
  const title = mobility
    ? mob?.e.done
      ? "Mobility done"
      : "Mobility day"
    : strength
      ? lifted || gymDone(plan, today)
        ? "Strength done"
        : "Strength day"
      : sessionsOn(plan, today).some((x) => !x.commute) && !off
        ? "No workout planned"
        : "Rest day";
  const offName: string = off ? workoutById(off.workoutId).name : "";
  const why =
    off?.adapted === "rest-day"
      ? `${offName} is off today so you can recover. If you feel better later today, check in again and it comes back.`
      : mobility
        ? `${mob ? `${mob.s.n}, ${mob.e.min} min,` : "Mobility"} instead of ${offName}.`
        : off
          ? `You're taking today off: ${offName} is skipped and off your Intervals.icu calendar.`
          : strength && !lifted && !gymDone(plan, today)
            ? `${gymOn(plan, today).find((x) => x.s.kind === "strength")?.s.n || "Strength session"} today, no ${isRunGoal(plan.goal) ? "run" : "ride"}.`
            : plan.gymRest === today
              ? "Strength is off today so you can recover."
              : "";
  const then = next
    ? `Next: ${workoutById(next.workoutId).name} on ${dayLabel(next.date)}.`
    : off || strength
      ? ""
      : "Nothing else planned.";
  const sign: "mobility" | "strength" | "rest" | null = mobility
    ? "mobility"
    : strength
      ? "strength"
      : title === "Rest day"
        ? "rest"
        : null;
  return { off, lifted, strength, mob, mobility, title, offName, sign, lead: [why, then].filter(Boolean).join(" ") };
}

export function homeWithPlan(
  {
    base,
    owner,
    ftp,
    thr = ftp,
    athlete,
    url,
    trace = null,
    liftTrace = null,
    updating = 0,
    gsnap = null,
    icu = null,
    debrief = null,
    guide = null,
    kit = null,
    lesson = null,
    daily = null,
    tested = null,
  }: any,
  plan: any,
  today: string,
) {
  const U = unitsOf(thrOn(thr, plan, today));
  // No sleep or heart rate data in weeks (wear.tsx): the check-in stands in for it.
  const noBody = !!plan.readiness?.noBody;
  const week = weekOf(plan, today);
  const todays = allSessions(plan).filter((s) => s.date === today);
  const toGo = daysBetween(today, plan.goal.date);
  const q = (k: string) => url.searchParams.get(k);
  const aiF = AI_FLASH[q("ai")];
  const Refreshing = ({ since, after, children }: { since: Day; after?: string; children: Child }) => (
    <>
      <div class="flash" id="refreshing" data-since={since}>
        <span class="spin"></span> {children}
      </div>
      <script dangerouslySetInnerHTML={{ __html: REFRESH_JS(base, after) }} />
    </>
  );
  const flash = updating ? (
    <Refreshing since={updating} after="">
      Getting today ready: reading your {noBody ? "latest training" : "sleep, HRV and rides"}. This page updates by
      itself in a moment.
    </Refreshing>
  ) : q("made") ? (
    <div class={`flash ${["none", "limit"].includes(q("ai")) ? "err" : "ok"}`}>
      Your plan is ready. The next {SYNC_DAYS} days are on your Intervals.icu calendar.{aiF ? " " + aiF : ""}
    </div>
  ) : q("tested") ? (
    <div class="flash ok">
      {TESTED[q("tested")!] || "Saved"}
      {q("tested") === "right" ? "." : ", and your coming workouts follow."}
    </div>
  ) : q("testoff") ? (
    <div class="flash ok">The test is off your plan, and what was planned there is back.</div>
  ) : q("synced") ? (
    <div class="flash ok">Synced to Intervals.icu.</div>
  ) : q("mained") ? (
    <div class="flash ok">Main session changed.</div>
  ) : q("refreshed") ? (
    <div class="flash ok">Today is refreshed with your latest data.</div>
  ) : /^\d+$/.test(q("refreshing") || "") ? (
    <Refreshing since={q("refreshing")}>
      Your latest data is in. The coach is updating today's {isRunGoal(plan.goal) ? "run" : "ride"} and note, and this
      page updates by itself in a moment.
    </Refreshing>
  ) : q("syncerr") ? (
    <div class="flash err">Couldn't reach Intervals.icu. Try Sync now again in a moment.</div>
  ) : null;

  // The day's workout, unless it was taken off. (A plan never puts two on a day; a second one gets a row.)
  const s: any = todays.find((x) => x.status !== "skipped");
  const w: any = s ? workoutById(s.workoutId) : null;
  const run = w ? w.sport === "run" : isRunGoal(plan.goal);
  const done = s?.status === "done";
  const waiting = waitingForSleep(plan, today);
  const r = !waiting && plan.readiness && plan.readiness.date === today ? plan.readiness : null;
  const snap = gsnap && gsnap.date === today ? gsnap : null;
  // The small numbers under the ring: Garmin's, else the ones Intervals.icu has.
  const nums = snap ? miniStats(snap) : icuStats(icu);
  const date = dayLabel(today, { weekday: "long", day: "numeric", month: "long" });
  const others = sessionsOn(plan, today);
  // Once the day's training is done, and on rest days: short stretches that fit. Not while the first update runs: the page reloads after it.
  const tip = updating ? null : mobilityTip(plan, today, kit);
  const Tip = () =>
    tip ? (
      <GymTip base={base} title="If you like" tip={tip} kit={kit} hide />
    ) : plan.tipOff === today ? (
      <TipGone />
    ) : null;

  // ----- readiness and check-in (Morning) -----
  const c = r?.checkin;
  const ask = asksFirst(r);
  const ReadyHead = ({ big }: { big: boolean }) => {
    const title = r && !ask ? BAND[r.band][0] : "How are you today?";
    const warn = r?.by === "rules-fallback" ? <AiWarn r={r} /> : null;
    const text = ask ? (
      <p class="lead">
        Say how you slept and feel, and {s ? `today's ${run ? "run" : "ride"} follows` : "the coming days follow"}.
      </p>
    ) : r ? (
      <p class="lead">
        {w || r.band !== "go"
          ? BAND[r.band][1]
          : r.reasons.some((x: any) => x.delta < 0)
            ? "Good enough to train, but not everything is at its best."
            : "Nothing is holding you back today."}
        {r.form != null && !snap ? ` Form ${Math.round(r.form)}.` : ""}
      </p>
    ) : updating ? (
      <LeadSkeleton />
    ) : null;
    const by = snap ? <GarminBy text={GARMIN_PART} /> : null;
    const ring = ask ? null : r ? (
      <ReadyRing score={r.score} href={`${base}/readiness`} />
    ) : updating ? (
      <RingSkeleton />
    ) : null;
    return (
      <>
        {big ? (
          <Hero
            eyebrow={date}
            title={
              <>
                {title}
                {warn}
              </>
            }
            side={ring}
          >
            {by}
            {text}
          </Hero>
        ) : (
          <div class="rhead">
            {ring}
            <div>
              <h2>
                {title}
                {warn}
              </h2>
              {by}
              {text}
            </div>
          </div>
        )}
        {warn ? <AiWarnPop r={r} /> : null}
      </>
    );
  };
  const ReadyBody = () => (
    <>
      <CheckinForm base={base} c={c} sleep={noBody} busy={plan.aiDaily ? JSON.stringify(BUSY_DAILY) : undefined} />
      {nums.length && r ? (
        <ReadyMini stats={nums} base={base} />
      ) : updating && usesGarmin(owner) ? (
        <MiniSkeleton />
      ) : null}
      {r?.reasons.length ? (
        <ul class="why">
          {r.reasons.map((x: any) => (
            <li class={x.delta < 0 ? "neg" : "pos"}>{x.text}</li>
          ))}
        </ul>
      ) : null}
      {r ? snap || nums.length ? <NightHint r={r} /> : <NightRow r={r} base={base} /> : null}
      {r?.by === "ai" ? <p class="note mt-2 mx-0 mb-0">The AI coach reviewed today and the coming days.</p> : null}
      <form method="post" action={`${base}/refresh`} class="refresh" data-busy={JSON.stringify(busyRefresh(noBody))}>
        <span class="note">
          {r?.at ? `Updated ${timeIn(r.at, athlete?.timezone)}.` : ""}{" "}
          {noBody ? "New training on Intervals.icu?" : "New sleep or HRV data?"}{" "}
          {snap || nums.length ? <a href={`${base}/readiness`}>All details</a> : null}
        </span>
        <button class="ghost small" type="submit">
          Refresh
        </button>
      </form>
    </>
  );

  // Morning's odd jobs, under the coach's note: rides from the last days without a rating.
  const ReadyExtras = () => <RpePrompts plan={plan} today={today} base={base} earlier />;

  // ----- shared by every view -----
  const stale = noteStale(plan, today);
  const followNote = `
(function () {
  if (window.wnNote) return;
  window.wnNote = 1;
  var delay = ${waiting ? 60000 : 4000},
    tries = 0;
  async function check() {
    if (!document.hidden)
      try {
        var res = await fetch("${base}/refresh/status?note=1", { cache: "no-store" });
        if (res.ok && (await res.json()).done) return location.reload();
      } catch (e) {}
    if (delay === 60000 || ++tries < 45) setTimeout(check, delay);
  }
  setTimeout(check, delay);
})();
`;
  const completion = done ? focusNote(plan, s) : "";
  const notes = phaseNotes(plan, today, completion);
  const Note = ({ phase }: { phase?: Moment }) => {
    const note = phase
      ? notes[phase]
      : plan.note?.date === today
        ? { text: [plainDates(plan.note.text, today), completion].filter(Boolean).join(" "), stale }
        : null;
    const pending = waiting ? phase !== "after" : note?.stale;
    return pending || (!waiting && note) ? (
      <div class="cnote">
        <i aria-hidden="true">C</i>
        <div>
          {waiting ? (
            <p role="status">{sleepMessage}</p>
          ) : pending ? (
            <>
              <p role="status" class="motion-safe:animate-pulse" id="note-stale">
                Coach is reviewing your updated plan…
              </p>
            </>
          ) : (
            <p>{note?.text}</p>
          )}
          {pending && !updating ? <script dangerouslySetInnerHTML={{ __html: followNote }} /> : null}
          <a href={`${base}/coach`}>Ask your coach →</a>
        </div>
      </div>
    ) : updating ? (
      <NoteSkeleton />
    ) : null;
  };
  const Lesson = () =>
    lesson ? (
      <LessonCard base={base} lesson={lesson} run={isRunGoal(plan.goal)} />
    ) : daily ? (
      <DailyCard base={base} daily={daily} />
    ) : null;
  const Tested = () =>
    tested ? (
      <TestCard base={base} s={tested.s} trace={tested.trace} athlete={athlete} plan={plan} err={q("testerr")} />
    ) : null;
  const extraTime = others.reduce((t, x) => t + (x.time || 0), 0);
  const Others = ({ open }: { open: boolean }) =>
    others.length ? (
      <Fold
        name="Also today"
        hint={`${others.length === 1 ? others[0].name || "1 session" : `${others.length} sessions`} · ${longDur(extraTime)}`}
        open={open}
      >
        <Cards />
      </Fold>
    ) : null;
  const Cards = () => (
    <LiftCards plan={plan} date={today} traces={liftTrace} base={base} fromToday hrTops={thr?.hrTops} />
  );
  const Foot = () => (
    <>
      {week ? <ThisWeek plan={plan} week={week} today={today} base={base} U={U} /> : null}
      <a class="goalrow" href={`${base}/plan`}>
        <span>
          <b>{goalName(plan.goal)}</b>
          <small>
            {week ? `Week ${week.n} of ${plan.weeks.length}` : today < plan.start ? "Starts soon" : "Plan finished"}
            {isRunGoal(plan.goal)
              ? athlete?.runPace || athlete?.myPace
                ? ` · Threshold ${fmtPace(paceAt(100, athlete.runPace || athlete.myPace))}/km`
                : ""
              : athlete?.rideBy === "hr"
                ? athlete.rideLthr
                  ? ` · Threshold ${athlete.rideLthr} bpm`
                  : ""
                : athlete?.ftp
                  ? ` · FTP ${athlete.ftp} W`
                  : ""}
          </small>
        </span>
        <em>{toGo > 0 ? `${toGo} ${toGo === 1 ? "day" : "days"} to go` : toGo === 0 ? "Today's the day" : "Done"} ›</em>
      </a>
    </>
  );

  // ----- a day without a workout: one view -----
  if (!s) {
    const { off, lifted, strength, mob, mobility, title, offName, sign, lead } = dayOff(plan, today);
    return wattsPage(
      base,
      "Today",
      <div class="tday">
        {flash}
        {guide}
        <Tested />
        <Hero
          eyebrow={
            <>
              <SportIcon s={sign} />
              {date}
            </>
          }
          title={title}
        >
          <p class="lead">{lead}</p>
        </Hero>
        {off && off.adapted !== "rest-day" && !mob?.e.done ? (
          <form method="post" action={`${base}/day/${today}`} class="cardfoot">
            <input type="hidden" name="action" value="unskip" />
            <input type="hidden" name="back" value="today" />
            <span>Changed your mind?{mobility ? ` ${offName} comes back.` : ""}</span>
            <button class="ghost small" type="submit">
              {mobility ? "Undo" : "Bring it back"}
            </button>
          </form>
        ) : null}
        {!off && !lifted && !gymDone(plan, today) && isWeeklyStrength(plan, today) ? (
          // Not lifting today after all: one tap makes it a normal day (just today; the weekly days stay).
          <form method="post" action={`${base}/day/${today}`} class="cardfoot">
            <input type="hidden" name="action" value="skipstrength" />
            <input type="hidden" name="back" value="today" />
            <span>No strength today?</span>
            <button class="ghost small" type="submit">
              Skip
            </button>
          </form>
        ) : null}
        <GymRows base={base} plan={plan} date={today} today={today} failed={!!url.searchParams.get("setserr")} />
        {mobility && !mob?.e.done ? (
          <div class="cardfoot">
            <span>{mob ? "Not this one? Pick another mobility session." : "Pick a mobility session to follow."}</span>
            <a class="btn ghost small" href={`${base}/workouts?s=mobility&for=${today}`}>
              Browse
            </a>
          </div>
        ) : null}
        {strength && !lifted && !gymOn(plan, today).some((x) => x.s.kind === "strength") ? (
          <div class="cardfoot">
            <span>Want a session to follow? Your own coach's needs nothing here.</span>
            <a class="btn ghost small" href={`${base}/workouts?s=strength&for=${today}`}>
              Browse
            </a>
          </div>
        ) : null}
        {/* Strength picked for today (the row above on a workout day): one tap brings the workout back. */}
        {plan.strengthDates?.[today] && !lifted && !gymDone(plan, today) ? (
          <form method="post" action={`${base}/day/${today}`} class="cardfoot">
            <input type="hidden" name="action" value="unstrength" />
            <input type="hidden" name="back" value="today" />
            <span>
              Changed your mind?
              {plan.strengthDates[today].ride
                ? ` ${workoutById(plan.strengthDates[today].ride.workoutId)?.name} comes back.`
                : ""}
            </span>
            <button class="ghost small" type="submit">
              Undo
            </button>
          </form>
        ) : null}
        <Note />
        <Lesson />
        {/* Your session is the day; commutes alone stay folded. */}
        {others.every((x) => x.commute) ? <Others open={false} /> : <Cards />}
        <Tip />
        <section class="rsec">
          <ReadyHead big={false} />
          <ReadyBody />
          <ReadyExtras />
        </section>
        <Foot />
      </div>,
      { active: "", install: true },
    );
  }

  // ----- a workout day: Morning, Before, After -----
  const u = unitsOf(thrFor(thrOn(thr, plan, today), s, trace))(w);
  const noun = run ? "run" : "ride";
  const moment = momentOf(
    plan,
    s,
    today,
    hourIn(athlete?.timezone),
    !!(q("refreshed") || q("refreshing") || q("thr") || q("threrr")),
  );
  const offer = freshOffer(plan, s, today);
  const eased = s.adapted && s.original && s.original !== s.workoutId;
  const verdict =
    !r || done || ask
      ? ""
      : r.band === "go"
        ? eased
          ? ""
          : "You're ready for it."
        : eased
          ? "Eased to suit your day."
          : r.band === "ease"
            ? "Take it a bit easier."
            : "Your body asks for rest today.";
  const rides = (week?.sessions || [])
    .filter((x: any) => x.status !== "skipped")
    .sort((a: any, b: any) => a.date.localeCompare(b.date));
  const fuel = fuelFor(w);
  // A ride that didn't count for the open workout: show it, its card has "Add to plan".
  const openOthers = !done && others.some((x) => x.kind === "ride" && !x.commute);
  const completed = { morning: !!(c?.feel || c?.sick), before: done, after: done && !unrated(plan, today).length };
  const Tab = ({ v, children }: { v: Moment; children: Child }) => (
    <label for={`v-${v}`}>
      {children}
      {completed[v] ? <span aria-label="completed"> ✓</span> : null}
    </label>
  );
  const a = s.actual;
  return wattsPage(
    base,
    "Today",
    <div class="tday" data-day={today} data-moment={moment}>
      {flash}
      {guide}
      <Tested />
      {(["morning", "before", "after"] as Moment[]).map((v) => (
        <input
          type="radio"
          name="moment"
          class="mradio"
          id={`v-${v}`}
          value={v}
          checked={v === moment}
          autocomplete="off"
        />
      ))}
      <div class="moments">
        <Tab v="morning">Morning</Tab>
        <Tab v="before">Before you {noun}</Tab>
        <Tab v="after">After</Tab>
      </div>
      <script dangerouslySetInnerHTML={{ __html: MOMENT_JS }} />

      <section class="v-morning">
        <ReadyHead big />
        <label class="mtoday" for={done ? "v-after" : "v-before"}>
          <span>
            <small class="when">
              <SportIcon s={noun} />
              {done ? "Done today" : "Today"}
            </small>
            <b>{w.name}</b>
            <small>{summaryLine(w, u)}</small>
          </span>
          <PowerGraph steps={w.steps} units={u} compact />
        </label>
        {offer ? <FreshOffer offer={offer} date={s.date} base={base} /> : null}
        <ReadyBody />
      </section>

      <section class="v-before">
        <Hero
          eyebrow={
            <>
              <SportIcon s={noun} />
              {[date, roleSport(plan, s, w)].filter(Boolean).join(" · ")}
            </>
          }
          title={w.name}
          href={`${base}/day/${s.date}`}
        >
          <p class="lead">
            {summaryLine(w, u)}. {verdict}
          </p>
          {(isNew(plan) || noNumbers(athlete)) && feelLine(w) ? <p class="feel">{feelLine(w)}</p> : null}
        </Hero>
        <PowerGraph steps={w.steps} units={u} hero="hb" />
        <HeroStats
          items={[
            r && !ask ? [r.score, "Ready", `rt-${r.band}`] : null,
            fuel?.per ? [fuel.per, "Carbs"] : null,
            [
              w.tss,
              <>
                TSS
                <TssTip />
              </>,
            ],
            rides.length ? [`${rides.indexOf(s) + 1} of ${rides.length}`, `${run ? "Runs" : "Rides"} this week`] : null,
          ]}
        />
        {snap && r && !ask ? <GarminBy text={GARMIN_READY} /> : null}
        <FuelNote w={w} />
        {done || run || !plan.rideIn ? null : <PlaceRow plan={plan} s={s} base={base} fromToday />}
        {s.start && !done ? (
          <form method="post" action={`${base}/test`} class="cardfoot">
            <span>Already know your numbers, or not up for it? What was planned here comes back.</span>
            <button class="ghost small" type="submit" name="do" value="skip">
              Skip the test
            </button>
          </form>
        ) : null}
        {offer ? (
          <FreshOffer offer={offer} date={s.date} base={base} />
        ) : done ? null : (
          <AdaptedNote plan={plan} todays={todays} today={today} base={base} />
        )}
        <LongerOffer plan={plan} todays={todays} today={today} base={base} />
      </section>

      <section class="v-after">
        {done ? (
          <>
            <Hero
              eyebrow={
                <>
                  <SportIcon s={noun} />
                  {a?.ride?.name && a.ride.name !== w.name ? `Done · ${a.ride.name}` : "Done today"}
                </>
              }
              title={w.name}
              href={`${base}/day/${s.date}`}
              side={
                a?.score != null ? (
                  <div class={`bigscore ${scoreClass(a.score)}`}>
                    <b>{scoreText(a.score)}</b>
                    <small>Score</small>
                  </div>
                ) : null
              }
            >
              <p class="lead">{a ? rideTotal(a) : summaryLine(w, u)}</p>
            </Hero>
            <PowerGraph steps={w.steps} units={u} ride={trace} hero="ha" pins={debriefPins(debrief)} />
            <RideLegend trace={trace} steps={w.steps} bare />
          </>
        ) : (
          <Hero eyebrow={date} title={run ? "Not run yet" : "Not ridden yet"}>
            <p class="lead">
              Your {noun} shows up here once it's on Intervals.icu, with its score and how it compared with {w.name}.
              {openOthers ? " Already did it? Add it to the plan below." : ""}
            </p>
          </Hero>
        )}
      </section>

      {(["morning", "before", "after"] as Moment[]).map((phase) => (
        <section class={`v-${phase}`}>
          <Note phase={phase} />
        </section>
      ))}
      <Lesson />

      <section class="v-morning">
        <ReadyExtras />
      </section>
      <section class="v-before">
        <WorkoutFolds w={w} units={u} fuel={false} />
        {s.status === "planned" ? (
          // One button: the day page's "Change this ride" part (move, swap, shorter...).
          <div class="cardfoot">
            <span>
              {run || plan.rideIn || athlete?.hasMeter === false
                ? "Move it to another day, swap it or make it shorter."
                : `Move it, swap it, make it shorter or ride it by ${rideByOn(plan, today) === "hr" ? "watts" : "heart rate"}.`}
            </span>
            <a class="btn ghost small" href={`${base}/day/${s.date}#move`}>
              Change
            </a>
          </div>
        ) : null}
        {s.status === "planned" ? (
          <InsteadRow
            action={`${base}/day/${s.date}`}
            name="action"
            fields={{ back: "today" }}
            text={`Rather not ${noun} today? Do this instead.`}
            signs={[
              ...(canSwitchSport(s) ? ([run ? "ride" : "run"] as const) : []),
              ...(isStrengthDay(plan, today) ? [] : (["strength"] as const)),
              "mobility",
            ]}
          />
        ) : null}
      </section>
      {done ? (
        <section class="v-after">
          <DoneWorkout
            base={base}
            debrief={debrief}
            s={s}
            trace={null}
            te={null}
            w={w}
            cards={others.some((x) => x.kind === "ride")}
            tip={<Tip />}
          />
          <ZonesFold z={a?.zones} tops={thr?.hrTops?.[run ? "run" : "ride"]} trace={trace} />
          <AdaptedNote plan={plan} todays={todays} today={today} base={base} />
          <RpePrompts plan={plan} today={today} base={base} />
          {a ? <ShareFoot base={base} date={s.date} fromToday run={run} /> : null}
          {a?.ids?.length ? <UnmatchButton base={base} date={s.date} fromToday /> : null}
        </section>
      ) : null}

      <GymRows base={base} plan={plan} date={today} today={today} failed={!!url.searchParams.get("setserr")} />
      <Others open={openOthers} />
      {todays
        .filter((x) => x !== s && x.status !== "skipped")
        .map((x) => (
          <div class="cardfoot">
            <span>Also planned today: {workoutById(x.workoutId).name}</span>
            <a class="btn ghost small" href={`${base}/day/${x.date}`}>
              Open
            </a>
          </div>
        ))}
      <Foot />
    </div>,
    { active: "", install: true },
  );
}
