// Daily suggestions pages (suggest.ts): the setup form (/suggest/setup), Today for a rider without a plan, and
// the actions (/suggest: send, another, easy). Buttons are footer rows (text left, one short button right), the
// app's style.

import { InsteadRow, SportIcon } from "./sporticon.js";
import { KnownFields, MeterFields, PlaceSwitch, targetsOf } from "./ridetargets.js";
import { DailyCard, LessonCard } from "./learn.js";
import { wattsPage } from "./layout.js";
import { PowerGraph, summaryLine, longDur } from "./graph.js";
import { ReadyRing, TssTip } from "./cards.js";
import { fuelFor } from "./fuel.js";
import { CheckinForm, Hero, HeroStats, WorkoutFolds } from "./pageparts.js";
import { WearCard, asksFirst, noNumbers } from "./wear.js";
import { feelLine } from "./starttest.js";
import type { Wears } from "./owner.js";
import { thrAt } from "./place.js";
import { LEVELS, WEEKDAYS } from "./plan.js";
import { unitsOf } from "./sport.js";
import { workoutById } from "./workouts.js";
import { gymById } from "./gym.js";
import { GymTip, TipGone } from "./gympages.js";
import type { Kit } from "./exercises.js";
import {
  MINUTE_CHOICES,
  historyLine,
  type History,
  type Pick,
  type Prefs,
  type Recent,
  type SuggestState,
} from "./suggest.js";

const Radio = ({
  name,
  value,
  label,
  checked,
  hint = "",
}: {
  name: string;
  value: string;
  label: string;
  checked: boolean;
  hint?: string;
}) => (
  <label class="opt">
    <input type="radio" name={name} value={value} checked={checked} />
    <span>
      <b>{label}</b>
      {hint ? <small>{hint}</small> : null}
    </span>
  </label>
);

// The run share slider shows its words as it moves ("40% runs · 60% rides").
const SETUP_JS = `
(function () {
  var f = document.getElementById("sugg-setup");
  if (!f) return;
  var s = f.querySelector("input[name=share]"),
    o = document.getElementById("share-out"),
    box = document.getElementById("sharebox");
  function up() {
    var v = +s.value;
    o.textContent = v + "% runs · " + (100 - v) + "% rides";
    box.hidden = f.sport.value !== "both";
    document.getElementById("metercard").hidden = f.sport.value === "run";
    f.querySelectorAll(".sn").forEach(function (x) {
      x.textContent = x.dataset[f.sport.value === "run" ? "run" : "ride"];
    });
  }
  s.addEventListener("input", up);
  f.addEventListener("change", up);
  up();
})();
`;

export function shareWords(p: Prefs) {
  return p.sport === "ride"
    ? "Rides only"
    : p.sport === "run"
      ? "Runs only"
      : `${100 - p.runShare}% rides, ${p.runShare}% runs`;
}

export function setupPage(
  { base, athlete }: any,
  state: SuggestState,
  hist: History | null,
  msg = "",
  starting = false,
  askWear: { now: Wears | null } | null = null,
) {
  const p: Prefs = state.prefs || {
    sport: hist?.sport || "ride",
    runShare: hist && hist.sport === "both" ? hist.runShare : 30,
    minutes: hist?.minutes || { 1: 0, 2: 60, 3: 0, 4: 60, 5: 0, 6: 90, 7: 60 },
    level: hist?.level || (starting ? "beginner" : "intermediate"),
  };
  return wattsPage(
    base,
    "Daily suggestions",
    <>
      <h1>Daily suggestions</h1>
      <p class="sub">
        No plan, no goal date: each day you get one workout that fits how you feel, what you did lately and the time you
        have. Send it to your Intervals.icu calendar, or ask for another.
      </p>
      {msg ? <div class="flash err">{msg}</div> : null}
      {hist && !state.prefs ? (
        <div class="flash ok">{historyLine(hist)} The form below is filled in from that.</div>
      ) : null}
      <form method="post" action={`${base}/suggest/setup`} id="sugg-setup">
        <div class="card">
          <h2 class="first">What do you train?</h2>
          <div class="opts">
            <Radio name="sport" value="ride" label="Cycling" checked={p.sport === "ride"} hint="Rides only." />
            <Radio name="sport" value="run" label="Running" checked={p.sport === "run"} hint="Runs only." />
            <Radio
              name="sport"
              value="both"
              label="Both"
              checked={p.sport === "both"}
              hint="You choose how many are runs."
            />
          </div>
          <div id="sharebox" class="share-box" hidden={p.sport !== "both"}>
            <label for="share">How many suggestions should be runs?</label>
            <input
              type="range"
              id="share"
              name="share"
              min="10"
              max="90"
              step="10"
              value={String(p.sport === "both" ? p.runShare : 30)}
            />
            <p class="note mt-1 mb-0" id="share-out">
              {p.runShare}% runs · {100 - p.runShare}% rides
            </p>
          </div>
        </div>
        <div class="card" id="metercard" hidden={p.sport === "run"}>
          <MeterFields now={targetsOf(athlete)} />
        </div>
        {state.prefs ? null : (
          <div class="card">
            <KnownFields
              run={p.sport === "run"}
              now={
                starting && !(p.sport === "run" ? athlete?.runPace || athlete?.myPace : athlete?.ftp) ? "new" : "skip"
              }
              plan={false}
            />
          </div>
        )}
        <WearCard ask={askWear} />
        <div class="card">
          <h2 class="first">When can you train?</h2>
          <p class="note mt-0">The most time you have on each day. Rest days get no suggestion.</p>
          <div class="days">
            {WEEKDAYS.map((name, i) => {
              const d = i + 1,
                cur = p.minutes[d] || 0;
              return (
                <label class="dayopt">
                  <span>{name}</span>
                  <select name={`day${d}`}>
                    {MINUTE_CHOICES.map((m) => (
                      <option value={m} selected={m === cur}>
                        {m ? longDur(m * 60) : "Rest"}
                      </option>
                    ))}
                  </select>
                </label>
              );
            })}
          </div>
        </div>
        <div class="card">
          <h2 class="first">Your level</h2>
          <div class="opts">
            {Object.entries(LEVELS).map(([k, l]) => (
              <Radio name="level" value={k} label={l[0]} checked={p.level === k} hint={l[1]} />
            ))}
          </div>
        </div>
        <div class="card">
          <h2 class="first">Strength and mobility</h2>
          <p class="note mt-0">Optional, beside your ride or run on easy and rest days.</p>
          <div class="days wide">
            <label class="dayopt">
              <span>Strength</span>
              <select name="strength">
                {(
                  [
                    [0, "None, or my own coach's"],
                    [1, "Once a week"],
                    [2, "Twice a week"],
                  ] as const
                ).map(([v, t]) => (
                  <option value={v} selected={v === (p.gym?.strength || 0)}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            <label class="dayopt">
              <span>Mobility</span>
              <select name="mob">
                {(
                  [
                    [0, "None"],
                    [10, "10 min, every other day"],
                    [30, "Half an hour, twice a week"],
                    [60, "An hour, once a week"],
                  ] as const
                ).map(([v, t]) => (
                  <option value={v} selected={v === (p.gym?.mob || 0)}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
        <button type="submit" class="mt-4">
          {state.prefs ? "Save" : "Start daily suggestions"}
        </button>
      </form>
      <script dangerouslySetInnerHTML={{ __html: SETUP_JS }} />
    </>,
    { active: "" },
  );
}

export const KIND_WORD: Record<string, string> = {
  hard: "Key session",
  easy: "Easy day",
  long: "Long day",
  recovery: "Recovery",
  rest: "Rest day",
};
export const BAND_WORD: Record<string, string> = { go: "Ready to train", ease: "Take it easier", rest: "Rest today" };
const hm = (secs: number) => `${Math.floor(secs / 3600)}h ${String(Math.round((secs % 3600) / 60)).padStart(2, "0")}`;

/** Today's session counts as done when an activity of that sport took most of the suggested time (a commute doesn't). */
export function isDone(pick: Pick | null, recent: Recent, today: string): boolean {
  const w = pick?.id ? workoutById(pick.id) : null,
    lift = pick?.gym ? gymById(pick.gym) : null;
  if (lift && (lift.kind === "strength" ? recent.liftDays?.includes(today) : recent.otherToday)) return true;
  return (
    !!w &&
    recent.doneToday.some(
      (a: any) =>
        (/Run/.test(a.type) ? "run" : "ride") === pick!.sport && (Number(a.moving_time) || 0) >= 0.6 * w.duration!,
    )
  );
}
/** A ride or run of today in a few words. */
export const doneWords = (a: any) => {
  const run = /Run/.test(a.type);
  return {
    sign: run ? ("run" as const) : ("ride" as const),
    name: String(a.name || (run ? "Run" : "Ride")),
    text: [hm(Number(a.moving_time) || 0), a.icu_training_load ? `${Math.round(a.icu_training_load)} TSS` : null]
      .filter(Boolean)
      .join(" · "),
  };
};

// Today for a rider on daily suggestions.
export function dailyHome(
  { base, athlete, thr, ftp, url, guide = null, lesson = null, daily = null }: any,
  state: SuggestState,
  pick: Pick | null,
  recent: Recent,
  ready: any,
  today: string,
  gym: { id: string; why: string } | null = null,
  kit: Kit[] | null = null,
  checkin: any = null,
) {
  // Without watch data the score waits for the check-in.
  const ask = asksFirst({ ...ready, checkin });
  const gs = gym && gymById(gym.id);
  const prefs = state.prefs!;
  const w = pick?.id ? workoutById(pick.id) : null;
  const lift = pick?.gym ? gymById(pick.gym) : null; // strength or mobility instead of the workout
  const U = unitsOf(thrAt(thr, pick?.place) || ftp);
  const place =
    athlete?.hasMeter !== false && pick?.sport === "ride" ? pick.place || (thr.rideBy === "hr" ? "out" : "in") : null;
  const sent = url?.searchParams?.get("sent") === "1";
  const err = url?.searchParams?.get("err");
  const sportWord = pick?.sport === "run" ? "run" : "ride";
  const done = recent.doneToday;
  const doneIt = isDone(pick, recent, today);
  const date = new Date(today + "T12:00:00Z").toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
  const fuel = fuelFor(w);
  // One row per other thing to do with today's suggestion.
  const Do = ({ what, label, children }: { what: string; label: string; children: any }) => (
    <form class="cardfoot" method="post" action={`${base}/suggest`}>
      <input type="hidden" name="do" value={what} />
      <span>{children}</span>
      <button type="submit" class="ghost small">
        {label}
      </button>
    </form>
  );
  // For a rider without a watch. On top while today's suggestion can still follow it.
  const first = ask && !doneIt && !pick?.sent;
  const CheckIn = () => (
    <section class={first ? "rsec top" : "rsec"}>
      <div class="rhead">
        {ask ? null : <ReadyRing score={ready.score} href={`${base}/readiness`} />}
        <div>
          <h2>{ask ? "How are you today?" : BAND_WORD[ready.band]}</h2>
          <p class="lead">
            {ask
              ? "Say how you slept and feel, and today's suggestion follows."
              : ready.reasons.map((r: any) => r.text).join(" · ") || "Nothing stands out today."}
          </p>
        </div>
      </div>
      <CheckinForm base={base} c={checkin} sleep />
    </section>
  );
  return wattsPage(
    base,
    "Today",
    <div class="tday">
      {err ? (
        <div class="flash err">Intervals.icu didn't take it just now. Try again in a minute.</div>
      ) : sent ? (
        <div class="flash ok">On your Intervals.icu calendar for today.</div>
      ) : null}
      {guide}
      {first ? <CheckIn /> : null}
      {doneIt ? (
        <Hero eyebrow={date} title="Done for today">
          <p class="lead">Nice work: that's today's session done. Tomorrow's suggestion takes it into account.</p>
        </Hero>
      ) : pick && lift ? (
        <>
          <Hero
            eyebrow={
              <>
                <SportIcon s={lift.kind} />
                {`${lift.kind === "strength" ? "Strength" : "Mobility"} · Instead of your ${sportWord}`}
              </>
            }
            title={lift.n}
            href={`${base}/workouts/session/${lift.id}`}
          >
            <p class="lead">{lift.about}</p>
          </Hero>
          <div class="sg-lift">
            <GymTip
              base={base}
              title=""
              tip={{ s: lift, why: lift.kind === "strength" ? "Follow it set by set." : "Follow it move by move." }}
              kit={kit}
            />
          </div>
          <div class="sg-rows">
            {pick.sent ? (
              <div class="cardfoot">
                <span>On your Intervals.icu calendar for today.</span>
              </div>
            ) : (
              <Do what="send" label="Send">
                Put it on your Intervals.icu calendar for today.
              </Do>
            )}
            <div class="cardfoot">
              <span>Not this one? Pick another {lift.kind} session.</span>
              <a class="btn ghost small" href={`${base}/workouts?s=${lift.kind}`}>
                Browse
              </a>
            </div>
            <InsteadRow
              action={`${base}/suggest`}
              text={`Changed your mind? ${w ? `${w.name} is still here.` : ""}`}
              signs={[
                pick.sport,
                pick.sport === "run" ? "ride" : "run",
                lift.kind === "strength" ? "mobility" : "strength",
              ]}
            />
          </div>
        </>
      ) : pick && w ? (
        <>
          <Hero
            eyebrow={
              <>
                <SportIcon s={sportWord} />
                {`Suggested ${sportWord} · ${KIND_WORD[pick.kind]}`}
              </>
            }
            title={w.name}
            href={`${base}/workouts/${w.id}`}
          >
            <p class="lead">{summaryLine(w, U(w))}</p>
          </Hero>
          <PowerGraph steps={w.steps} units={U(w)} hero="hs" sport={pick.sport} />
          <HeroStats
            items={[
              ready?.hasData && !ask ? [ready.score, "Ready", `rt-${ready.band}`] : null,
              fuel?.per ? [fuel.per, "Carbs"] : null,
              [
                w.tss,
                <>
                  TSS
                  <TssTip />
                </>,
              ],
              [longDur(w.duration), "Time"],
            ]}
          />
          {noNumbers(athlete) && feelLine(w) ? <p class="feel">{feelLine(w)}</p> : null}
          <p class="sg-why">{pick.why}</p>
          <div class="sg-rows">
            {place ? (
              <PlaceSwitch
                where={!!thr?.rideIn}
                zones={thr?.rideHr ? "" : `${base}/settings#hrzones`}
                at={place}
                action={`${base}/suggest`}
                fields={{ do: "place" }}
                swapped={pick.inside && workoutById(pick.inside)?.name}
              />
            ) : null}
            <WorkoutFolds w={w} units={U(w)} />
            {pick.sent ? (
              <div class="cardfoot">
                <span>On your Intervals.icu calendar for today.</span>
              </div>
            ) : (
              <Do what="send" label="Send">
                Put it on your Intervals.icu calendar, so it reaches your watch or trainer app.
              </Do>
            )}
            {pick.kind === "hard" ? (
              <>
                <Do what="easy" label="Easy">
                  Not feeling it? An easy session instead.
                </Do>
                <Do what="another" label="Another">
                  Or another hard one.
                </Do>
              </>
            ) : (
              <Do what="another" label="Another">
                Not this one? Another {KIND_WORD[pick.kind].toLowerCase()} {sportWord}.
              </Do>
            )}
            <InsteadRow
              action={`${base}/suggest`}
              text={`Rather not ${sportWord} today? Do this instead.`}
              signs={[sportWord === "run" ? "ride" : "run", "strength", "mobility"]}
            />
          </div>
        </>
      ) : (
        <>
          <Hero
            eyebrow={
              <>
                <SportIcon s="rest" />
                {date}
              </>
            }
            title="Rest day"
          >
            <p class="lead">{pick?.why || "Nothing fits today."}</p>
          </Hero>
          <Do what="easy" label="Easy session">
            Feel like moving anyway?
          </Do>
        </>
      )}
      {lesson ? (
        <LessonCard base={base} lesson={lesson} run={prefs.sport === "run"} />
      ) : daily ? (
        <DailyCard base={base} daily={daily} />
      ) : null}
      {gs && state.tipOff === today ? (
        <TipGone />
      ) : gs ? (
        <GymTip
          base={base}
          title={w && !doneIt ? "Also today, if you like" : "If you like"}
          tip={{ s: gs, why: gym!.why }}
          kit={kit}
          hide
        />
      ) : null}
      {done.length ? (
        <section class="rsec">
          <p class="eyebrow">Done today</p>
          {done.map(doneWords).map((x) => (
            <div class="ghead">
              <h2>
                <SportIcon s={x.sign} />
                {x.name}
              </h2>
              <span>{x.text}</span>
            </div>
          ))}
        </section>
      ) : null}
      {ready?.noBody ? (
        first ? null : (
          <CheckIn />
        )
      ) : ready?.hasData ? (
        <section class="rsec">
          <div class="rhead">
            <ReadyRing score={ready.score} href={`${base}/readiness`} />
            <div>
              <h2>{BAND_WORD[ready.band]}</h2>
              <p class="lead">
                {ready.reasons.length ? ready.reasons.map((r: any) => r.text).join(" · ") : "Nothing stands out today."}
              </p>
            </div>
          </div>
        </section>
      ) : null}
      <div class="sg-rows last">
        <div class="cardfoot">
          <span>
            <b class="text-ink">Your mix:</b> {shareWords(prefs)}
          </span>
          <a class="btn ghost small" href={`${base}/suggest/setup`}>
            Change
          </a>
        </div>
        <div class="cardfoot">
          <span>Training for something? A plan builds up to your goal date.</span>
          <a class="btn ghost small" href={`${base}/plan/new`}>
            Set a goal
          </a>
        </div>
      </div>
    </div>,
    { active: "", install: true },
  );
}

// The start page's two ways in, as footer-style rows (shown on Today when there's no plan and no suggestions yet).
export const START_WAYS = [
  {
    bold: "Follow a plan.",
    text: "Tell me your goal and when you can train: a plan in phases, straight to your Intervals.icu calendar.",
    button: "Set a goal",
    open: "/plan/new",
  },
  {
    bold: "Just tell me what to do today.",
    text: "One suggested workout a day, rides, runs or both, fitted to how you feel.",
    button: "Start",
    open: "/suggest/setup",
  },
];
export const StartChoices = ({ base }: { base: string }) => (
  <>
    {START_WAYS.map((w) => (
      <div class="card rowcard">
        <div class="cardfoot">
          <span>
            <b class="text-ink">{w.bold}</b> {w.text}
          </span>
          <a class="btn ghost" href={base + w.open}>
            {w.button}
          </a>
        </div>
      </div>
    ))}
  </>
);
