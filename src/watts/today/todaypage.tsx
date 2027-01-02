// Today for a rider with a plan: one big view of the day's workout that changes through the day instead of a stack
// of cards. Three moments, switched with the tabs on top: Morning (readiness and check-in), Before (the workout) and
// After (what you did). The server opens the one that fits (momentOf); the coach's note, the day's other sessions
// and the week sit below all three. A day without a workout has one view with all of it.

import { dayLabel } from "../days.js";
import { InsteadRow, SportIcon } from "../workouts/sporticon.js";
import { plainDates } from "../../util.js";
import { PowerGraph, summaryLine } from "../workouts/graph.js";
import { wattsPage } from "../ui/layout.js";
import { type Child } from "../../jsx.js";
import { usesGarmin } from "../account/account.js";
import { LeadSkeleton, MiniSkeleton, NoteSkeleton, RingSkeleton } from "../ui/skeleton.js";
import { isRunGoal } from "../plan/methods.js";
import { PlaceRow } from "../workouts/ridetargets.js";
import { SYNC_DAYS } from "../plan/sync.js";
import { workoutById } from "../workouts/workouts.js";
import { debriefPins } from "../workouts/debriefcard.js";
import {
  DoneWorkout,
  FuelNote,
  LiftCards,
  NightHint,
  NightRow,
  ReadyRing,
  RideLegend,
  ShareFoot,
  UnmatchButton,
} from "../ui/cards.js";
import { sessionsOn } from "../plan/adapt.js";
import { noteStale, phaseNotes, sleepMessage } from "./daily.js";
import { GymRows, GymTip, TipGone } from "../strength/gympages.js";
import { mobilityTip } from "../strength/gymplan.js";
import { icuStats, miniStats, ReadyMini } from "../readiness/readypage.js";
import { DailyCard, LessonCard, TestCard, TESTED } from "../learn/learn.js";
import { feelLine, isNew } from "../workouts/starttest.js";
import { ZonesFold } from "../workouts/zonescard.js";
import { noNumbers } from "../readiness/wear.js";
import { scoreClass, scoreText } from "../workouts/score.js";
import { AI_FLASH, BUSY_DAILY } from "../plan/planpages.js";
import type { Moment } from "../phone/apptypes.js";
import type { Day } from "../../types.js";
import { GARMIN_PART, GARMIN_READY, GarminBy } from "../garmin/garmincredit.js";
import { aiWhy, busyRefresh, hourIn, momentOf, timeIn, todayRules, type TodayOffer, unrated } from "./todayrules.js";
import { alsoHint } from "../workouts/workoutdata.js";
import { CheckinForm, Fold, Hero, HeroStats, statName, ThisWeek, WorkoutFolds } from "../ui/pageparts.js";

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
// A small warning sign by the title; a tap (or hover) tells why.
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

/** One of Today's offers: what it says on the left, its button on the right. */
function OfferRow({
  o,
  base,
  back = true,
  flash = false,
}: {
  o?: TodayOffer | null;
  base: string;
  back?: boolean;
  flash?: boolean;
}) {
  if (!o) return null;
  const { do: action, date, ...fields } = o.send;
  const text = (
    <span>
      <Bold text={o.text} of={o.bold} />
    </span>
  );
  if (o.open)
    return (
      <div class="cardfoot">
        {text}
        <a class="btn ghost small" href={base + o.open}>
          {o.button}
        </a>
      </div>
    );
  return (
    <form method="post" action={`${base}/day/${date}`} class={flash ? "flash flashfoot" : "cardfoot"}>
      <input type="hidden" name="action" value={action} />
      {Object.entries(fields).map(([k, v]) => (
        <input type="hidden" name={k} value={String(v)} />
      ))}
      {back ? <input type="hidden" name="back" value="today" /> : null}
      {text}
      <button class="ghost small" type="submit">
        {o.button}
      </button>
    </form>
  );
}
// A finished workout only says what it was adjusted from (adaptedWhy in todayrules.ts).
const EasedNote = ({ o }: { o?: TodayOffer | null }) =>
  o ? (
    <div class="flash">
      <Bold text={o.text} of={o.bold} />
    </div>
  ) : null;
function Bold({ text, of }: { text: string; of?: string }) {
  const at = of ? text.indexOf(of) : -1;
  return at < 0 ? (
    <>{text}</>
  ) : (
    <>
      {text.slice(0, at)}
      <b>{of}</b>
      {text.slice(at + of!.length)}
    </>
  );
}

// "How hard was it?" (unrated in todayrules.ts).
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
  const t = todayRules({ thr, athlete, gsnap, trace }, plan, today),
    { U, s, w, run, noun, done, waiting, r, snap, ask, week, todays, noBody, date } = t;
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

  // The small numbers under the ring: Garmin's, else the ones Intervals.icu has.
  const nums = snap ? miniStats(snap) : icuStats(icu);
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
  const ReadyHead = ({ big }: { big: boolean }) => {
    const { title } = t.ready;
    const warn = r?.by === "rules-fallback" ? <AiWarn r={r} /> : null;
    const text = t.ready.text ? <p class="lead">{t.ready.text}</p> : updating ? <LeadSkeleton /> : null;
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
  const notes = phaseNotes(plan, today, t.completion);
  const Note = ({ phase }: { phase?: Moment }) => {
    const note = phase
      ? notes[phase]
      : plan.note?.date === today
        ? { text: [plainDates(plan.note.text, today), t.completion].filter(Boolean).join(" "), stale }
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
  const Others = ({ open }: { open: boolean }) =>
    others.length ? (
      <Fold name="Also today" hint={alsoHint(others)} open={open}>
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
          <b>{t.goal.name}</b>
          <small>{t.goal.text}</small>
        </span>
        <em>{t.goal.left} ›</em>
      </a>
    </>
  );

  // ----- a day without a workout: one view -----
  if (!s) {
    const { title, sign, lead, offers } = t.off!;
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
        <OfferRow o={offers.unskip} base={base} />
        <OfferRow o={offers.skipStrength} base={base} />
        <GymRows base={base} plan={plan} date={today} today={today} failed={!!url.searchParams.get("setserr")} />
        <OfferRow o={offers.pickMobility} base={base} />
        <OfferRow o={offers.pickStrength} base={base} />
        <OfferRow o={offers.unstrength} base={base} />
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
  const u = t.u,
    words = t.workout!,
    { fresh, eased, longer, skipTest } = words.offers;
  const moment = momentOf(
    plan,
    s,
    today,
    hourIn(athlete?.timezone),
    !!(q("refreshed") || q("refreshing") || q("thr") || q("threrr")),
  );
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
        <OfferRow o={fresh} base={base} flash />
        <ReadyBody />
      </section>

      <section class="v-before">
        <Hero
          eyebrow={
            <>
              <SportIcon s={noun} />
              {[date, words.role].filter(Boolean).join(" · ")}
            </>
          }
          title={w.name}
          href={`${base}/day/${s.date}`}
        >
          <p class="lead">{words.text}</p>
          {(isNew(plan) || noNumbers(athlete)) && feelLine(w) ? <p class="feel">{feelLine(w)}</p> : null}
        </Hero>
        <PowerGraph steps={w.steps} units={u} hero="hb" />
        <HeroStats items={words.stats.map((x) => [x.value, statName(x.name), x.tone && `rt-${x.tone}`])} />
        {snap && r && !ask ? <GarminBy text={GARMIN_READY} /> : null}
        <FuelNote w={w} />
        {done || run || !plan.rideIn ? null : <PlaceRow plan={plan} s={s} base={base} fromToday />}
        {skipTest ? (
          <form method="post" action={`${base}/test`} class="cardfoot">
            <span>{skipTest.text}</span>
            <button class="ghost small" type="submit" name="do" value="skip">
              {skipTest.button}
            </button>
          </form>
        ) : null}
        <OfferRow o={fresh} base={base} flash />
        {fresh || done ? null : s.status === "planned" ? (
          // "Bring back" here leads to the day's page, which says what changed.
          <OfferRow o={eased} base={base} back={false} flash />
        ) : (
          <EasedNote o={eased} />
        )}
        <OfferRow o={longer} base={base} flash />
      </section>

      <section class="v-after">
        {done ? (
          <>
            <Hero
              eyebrow={
                <>
                  <SportIcon s={noun} />
                  {words.doneLine}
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
              <p class="lead">{words.doneText}</p>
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
            <span>{words.change}</span>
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
            text={words.instead.text}
            signs={words.instead.signs}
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
          <EasedNote o={eased} />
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
