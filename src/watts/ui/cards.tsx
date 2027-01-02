// Small cards and marks shared by several Watts Next pages: the workout score, what you rode, Garmin's training
// effect, strength and other session cards, the Garmin threshold offer, the coach's workout preview and the status
// marks in plan lists. The logic behind them stays in score.ts, garminready.ts, thresholds.ts and photo.ts.

import { GarminBy, garminName } from "../garmin/garmincredit.js";
import { SportIcon, signOf, type SportSign } from "../workouts/sporticon.js";
import { Bests, Debrief, type DebriefData } from "../workouts/debriefcard.js";
import type { Effect, WorkoutOption } from "../phone/apptypes.js";
import { fuelFor } from "../workouts/fuel.js";
import { HrGraph, PowerGraph, StepRows, ZoneLegend, alignTrace, longDur, summaryLine } from "../workouts/graph.js";
import { scoreClass, scoreText } from "../workouts/score.js";
import { teFor } from "../garmin/garminready.js";
import { sessionsOn } from "../plan/adapt.js";
import { allSessions } from "../plan/planweeks.js";
import { workoutById, flatten } from "../workouts/workouts.js";
import { fmtPace, sportOf, unitsFor } from "../workouts/sport.js";
import { dayName, draftThr } from "../workouts/photo.js";
import { render, type Child } from "../../jsx.js";
import { nightText } from "../readiness/night.js";
import { ZonesFold } from "../workouts/zonescard.js";
import type { Day, Plan, Workout } from "../../types.js";
import { gymDone } from "../strength/gym.js";

// Last night's watch data (night.ts), as a footer-style row under the reasons (the Readiness page; Today for
// riders without one): left out (why, and "Count it"),
// or a hole the watch left / a bad night reading, with "Leave out". Nothing when the night looks fine.
const NIGHT_REASON = /resting HR|HRV|sleep|Body Battery/i;
/** What to offer about last night's data; ignore: leaving it out, or counting it again. */
export function nightOffer(r: any): { text: string; ignore: boolean; button: string } | null {
  const n = r?.night || {},
    offer = (text: string, ignore = true) => ({ text, ignore, button: ignore ? "Leave out" : "Count it" });
  if (n.ignored) return offer(`${n.choice ? "" : nightText(n.auto) + " "}Last night is left out of readiness.`, false);
  if (n.auto) return offer(`${nightText(n.auto)} Leave last night out?`);
  return (r?.reasons || []).some((x: any) => x.delta < 0 && NIGHT_REASON.test(x.text))
    ? offer("Watch data wrong last night?")
    : null;
}
export function NightRow({ r, base, back = "" }: { r: any; base: string; back?: string }) {
  const o = nightOffer(r);
  if (!o) return null;
  return (
    <form method="post" action={`${base}/night`} class="refresh night" data-busy={JSON.stringify(BUSY_NIGHT)}>
      <input type="hidden" name="ignore" value={o.ignore ? "1" : "0"} />
      {back ? <input type="hidden" name="back" value={back} /> : null}
      <span class="note">{o.text}</span>
      <button class="ghost small" type="submit">
        {o.button}
      </button>
    </form>
  );
}
export const BUSY_NIGHT = [
  "Updating readiness",
  "Working out your readiness…",
  "Checking today's ride…",
  "Writing today's note…",
];

// Today, with a Readiness page: only a short line when last night is left out (it changes the score); the row
// with its button is on the Readiness page (the rider's ask, 2026-12-11).
export const nightLeftOut = (r: any) =>
  r?.night?.ignored
    ? `Last night is left out${r.night.choice ? "" : r.night.auto?.from ? ` (watch stopped at ${r.night.auto.from})` : " (no watch data)"}.`
    : "";
export const NightHint = ({ r }: { r: any }) =>
  r.night?.ignored ? <p class="note mt-2 mx-0 mb-0">{nightLeftOut(r)}</p> : null;

// ---------- readiness ring ----------

// Readiness score 0-100 in five colour steps, from red (worn out) through orange and amber to green and blue (fully
// fresh). The steps line up with the advice bands: below 45 rest, 45-64 take it easier, 65+ ready to train.
export const readyTier = (score: number) => (score >= 85 ? 5 : score >= 65 ? 4 : score >= 45 ? 3 : score >= 25 ? 2 : 1);

// What each colour step means, shown when you hover or tap a section of the ring: [from, to, name, advice].
export const READY_STEPS: [number, number, string, string][] = [
  [0, 24, "Very low", "Rest today"],
  [25, 44, "Low", "Rest or a very easy spin"],
  [45, 64, "Moderate", "Take it easier"],
  [65, 84, "Good", "Ready to train"],
  [85, 100, "High", "Fresh for hard work"],
];

// The ring on Today and the Readiness page, styled like the Plan page's phase bar: all five colour steps, the one
// the score falls in bright and the others dimmed, with a tick at the score (ready-ring.css). Hover or tap a
// section for what it means (RING_JS). With an href (Today) the ring is a link to the Readiness page: a tap opens it,
// and only a mouse gets the labels.
export const ReadyRing = ({ score, href }: { score: number; href?: string }) => {
  const t = readyTier(score);
  const label = `Readiness ${score} of 100: ${READY_STEPS[t - 1][2].toLowerCase()}`;
  const inner = (
    <>
      <b>{score}</b>
      <span class="ring-tip" hidden></span>
    </>
  );
  return href ? (
    <a class={`ring t-${t}`} href={href} data-t={t} style={`--v:${score}`} aria-label={`${label}. See details`}>
      {inner}
    </a>
  ) : (
    <div class={`ring t-${t}`} data-t={t} style={`--v:${score}`} role="img" aria-label={label}>
      {inner}
    </div>
  );
};

// Hover (or tap) a section of the ring: a label with its range and advice. The middle shows the score's own step.
export const RING_JS = `
(function () {
  var S = ${JSON.stringify(READY_STEPS)};
  document.querySelectorAll(".ring").forEach(function (r) {
    var tip = r.querySelector(".ring-tip");
    if (!tip) return;
    function show(e) {
      if (r.href && e.pointerType !== "mouse") return;
      var b = r.getBoundingClientRect(),
        dx = e.clientX - b.left - b.width / 2,
        dy = e.clientY - b.top - b.height / 2,
        i;
      if (Math.hypot(dx, dy) < b.width * 0.39) i = +r.dataset.t - 1;
      else {
        var p = ((Math.atan2(dx, -dy) / (2 * Math.PI) + 1) % 1) * 100;
        for (i = S.length - 1; i > 0 && p < S[i][0]; i--);
      }
      var s = S[i];
      tip.innerHTML = "";
      var h = document.createElement("b"),
        sw = document.createElement("i");
      sw.className = "sw s" + (i + 1);
      h.appendChild(sw);
      h.appendChild(document.createTextNode(s[0] + "–" + s[1] + " · " + s[2]));
      tip.appendChild(h);
      var d = document.createElement("div");
      d.textContent = s[3];
      tip.appendChild(d);
      tip.hidden = false;
      r.dataset.hl = i + 1;
    }
    function hide() {
      tip.hidden = true;
      delete r.dataset.hl;
    }
    r.addEventListener("pointermove", show);
    r.addEventListener("pointerdown", show);
    r.addEventListener("pointerleave", function (e) {
      if (e.pointerType === "mouse") hide();
    });
    document.addEventListener("pointerdown", function (e) {
      if (!r.contains(e.target)) hide();
    });
  });
})();
`;

// ---------- TSS ----------

// "What is TSS?": a small (i) after a TSS figure opens one shared popover (TssPop, added once per page by the layout).
export const TssTip = () => (
  <button type="button" class="info" popovertarget="tss-pop" aria-label="What is TSS?">
    i
  </button>
);
export const TSS_WORDS = {
  title: "What is TSS?",
  text: [
    "Training Stress Score: how much a ride takes out of you, from how long and how hard it is. TSS = hours × IF² × 100, where IF (intensity factor) is your normalised power ÷ FTP. An hour flat out at FTP is 100; an hour easy at 65% of FTP is about 42.",
    "A planned workout's target TSS comes from its steps. A finished ride's TSS comes from Intervals.icu, from your power. Without power, Intervals.icu estimates it from heart rate, and strength sessions show a heart-rate load.",
  ],
};
export const TssPop = () => (
  <div id="tss-pop" popover class="pop">
    <b>{TSS_WORDS.title}</b>
    {TSS_WORDS.text.map((x) => (
      <p>{x}</p>
    ))}
    <button type="button" class="ghost small" popovertarget="tss-pop" popovertargetaction="hide">
      Got it
    </button>
  </div>
);

// ---------- status marks ----------

export const OkMark = () => (
  <i class="mk ok" title="Done">
    ✓
  </i>
);
const MissMark = () => (
  <i class="mk miss" title="Missed">
    ✕
  </i>
);
const AdaptedMark = () => (
  <i class="mk ad" title="Adjusted">
    ↻
  </i>
);

// A small score badge for lists.
export const ScoreBadge = ({ s }: { s: any }) =>
  s?.actual?.score != null ? (
    <b class={`score ${scoreClass(s.actual.score)}`} title="Workout score: how closely the ride followed the plan">
      {scoreText(s.actual.score)}
    </b>
  ) : null;

// The Plan list's status column: one mark per row, so rows stay on one line.
export const PlanMark = ({ s }: { s: any }) => (
  <span class="st">
    {s.status === "done" ? (
      s.actual?.score != null ? (
        <ScoreBadge s={s} />
      ) : (
        <OkMark />
      )
    ) : s.status === "missed" ? (
      <MissMark />
    ) : s.adapted && s.status !== "skipped" ? (
      <AdaptedMark />
    ) : null}
  </span>
);
// ---------- a finished workout ----------

/** The score in words. */
export const scoreVerdict = (score: number) =>
  score >= 9
    ? "Spot on."
    : score >= 8
      ? "Close to the plan."
      : score >= 6
        ? "Partly to plan."
        : "Quite far from the plan.";
// The parts show what was compared: "steps 90%" (a steady ride: "time in zones 90%"), "time 53 of 45 min (fine up to +30%)", "TSS 32 of 31".
export function scoreFacts(s: any, w: Partial<Workout> | null = null) {
  const a = s?.actual;
  if (!a || a.score == null) return null;
  const sc = a.scored || {};
  const verdict = scoreVerdict(a.score);
  const pct = (x: any) => (x == null ? "" : Math.round(x * 100) + "%");
  const mins = (sec: any) => Math.round((sec || 0) / 60);
  const parts = [
    sc.power
      ? `${sc.by === "hr" ? "time in heart rate zones" : sc.by === "zones" ? "time in zones" : "steps"} ${pct(sc.exec)}`
      : a.ride?.run
        ? "from time and load"
        : "no power data, so from time and load",
    w ? `time ${mins(a.time)} of ${mins(w.duration)} min ${pct(sc.dur)}` : `time ${pct(sc.dur)}`,
    w ? `TSS ${a.load} of ${w.tss} ${pct(sc.load)}` : `TSS ${pct(sc.load)}`,
  ];
  return {
    title: "Workout score",
    text: verdict + (sc.worst ? ` Furthest off: ${sc.worst}.` : ""),
    detail: parts.join(" · "),
  };
}
export function ScoreLine({ s, w = null }: { s: any; w?: Partial<Workout> | null }) {
  const x = scoreFacts(s, w);
  return (
    x && (
      <p class="scoreline">
        <b class={`score big ${scoreClass(s.actual.score)}`}>{scoreText(s.actual.score)}</b>
        <span>
          <b>{x.title}</b> {x.text}
          <span class="note block m-0">{x.detail}</span>
        </span>
      </p>
    )
  );
}

// Garmin's training effect for one activity: aerobic and anaerobic bars, label, load and Garmin's message.
const LABELS: Record<string, string> = {
  RECOVERY: "Recovery",
  AEROBIC_BASE: "Base",
  TEMPO: "Tempo",
  LACTATE_THRESHOLD: "Threshold",
  VO2MAX: "VO2 max",
  ANAEROBIC_CAPACITY: "Anaerobic",
  SPRINT: "Sprint",
};
// Garmin's message keys read like IMPROVING_AEROBIC_FITNESS_2: words, without the number.
const msgText = (m: any) => {
  const t = String(m || "")
    .replace(/_\d+$/, "")
    .replace(/_/g, " ")
    .toLowerCase();
  return t && !/^no /.test(t) ? t.charAt(0).toUpperCase() + t.slice(1) : "";
};
const TE_WORD = (v: any) =>
  v == null
    ? ""
    : v < 1
      ? "none"
      : v < 2
        ? "minor"
        : v < 3
          ? "maintaining"
          : v < 4
            ? "improving"
            : v < 5
              ? "highly improving"
              : "overreaching";
export function effectData(a: any): Effect | null {
  if (!a || (a.te == null && a.ate == null)) return null;
  const row = (name: string, v: number | null) => ({
    name,
    value: v != null ? v.toFixed(1) : "–",
    word: TE_WORD(v),
    share: Math.min(1, (v || 0) / 5),
  });
  return {
    title: "Garmin training effect",
    text: [a.label && LABELS[a.label], a.load != null ? `load ${Math.round(a.load)}` : "", msgText(a.teMsg)]
      .filter(Boolean)
      .join(" · "),
    rows: [row("Aerobic", a.te), row("Anaerobic", a.ate)],
  };
}
export function TeLine({ a }: { a: any }) {
  const x = effectData(a);
  return (
    x && (
      <div class="te">
        <p class="note sm mx-0 mt-0 mb-1">
          <b>{x.title}</b>
          {x.text ? ` · ${x.text}` : ""}
        </p>
        {x.rows.map((r, i) => (
          <div class="terow">
            <span>{r.name}</span>
            <span class={`tebar ${i ? "an" : "ae"}`}>
              <i style={`width:${r.share * 100}%`}></i>
            </span>
            <b>{r.value}</b>
            <em>{r.word}</em>
          </div>
        ))}
      </div>
    )
  );
}
/** TeLine as an HTML string. */
export const teLine = (a: any) => render(<TeLine a={a} />);

// What you actually rode: "Your ride · Morning Ride" over a grid of numbers (time, distance, power, HR, TSS),
// then, unless the day's other rides have cards of their own (`cards`), an "Also:" line.
const hm = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`);
export function rideNumbers(a: any): [string, string][] {
  const r = a.ride || {};
  const m = Math.round((a.time || 0) / 60);
  return (
    [
      ["Time", hm(m)],
      r.dist ? ["Distance", `${r.dist} km`] : null,
      r.pace ? ["Pace", `${Math.floor(r.pace / 60)}:${String(r.pace % 60).padStart(2, "0")}/km`] : null,
      r.avg ? ["Avg power", `${r.avg} W`] : null,
      r.np ? ["NP", `${r.np} W`] : null,
      r.hr ? [r.maxHr ? `HR · max ${r.maxHr}` : "Heart rate", `${r.hr} bpm`] : null,
      a.load || !a.sent ? ["Load", `${a.load} TSS`] : null, // Garmin doesn't send a load
    ] as ([string, string] | null)[]
  ).filter((x): x is [string, string] => !!x);
}
/** "1 h 14 · 78 TSS"; a ride from Garmin comes without a load. */
export const rideTotal = (a: any) => longDur(a.time || 0) + (a.load || !a.sent ? ` · ${a.load} TSS` : "");
export function RideSummary({ s, cards = false }: { s: any; cards?: boolean }) {
  const a = s?.actual;
  if (!a) return null;
  const r = a.ride || {},
    stats = rideNumbers(a);
  return (
    <>
      <div class="ridehead">
        <span>Your {r.run ? "run" : "ride"}</span>
        {r.name ? <b>{r.name}</b> : null}
        {a.sent ? <GarminBy text={garminName(a.device)} /> : null}
      </div>
      <dl class="ridestats">
        {stats.map(([k, v]) => (
          <div>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <AlsoLine s={s} cards={cards} />
    </>
  );
}
/** "Also: 2 commutes": the day's other rides, unless they have cards of their own (`cards`). */
export function alsoText(s: any, cards = false) {
  const o = cards ? null : s?.actual?.also;
  return o
    ? `Also: ${o.commutes === o.n ? `${o.n} commute${o.n > 1 ? "s" : ""}` : o.commutes ? `${o.n} more rides (${o.commutes} commute${o.commutes > 1 ? "s" : ""})` : `${o.n} more ride${o.n > 1 ? "s" : ""}`} · ${Math.round((o.time || 0) / 60)} min · ${o.load} TSS. They count for your weekly load and fatigue, not this workout's score.`
    : "";
}
export function AlsoLine({ s, cards = false }: { s: any; cards?: boolean }) {
  const text = alsoText(s, cards);
  return text ? <p class="note m-0">{text}</p> : null;
}
// bare: the big graph on Today, which has no heart rate scale on the right.
export const RideLegend = ({ trace, steps, bare = false }: { trace: any; steps?: any; bare?: boolean }) =>
  trace?.w?.length || trace?.h?.length || trace?.v?.length ? (
    <ul class="legend">
      {trace.w?.length ? (
        <li>
          <i class="sw ride"></i>Your power (30 s average)
        </li>
      ) : null}
      {trace.v?.some((v: number) => v > 0) ? (
        <li>
          <i class="sw ride"></i>Your pace (30 s average)
        </li>
      ) : null}
      {trace.h?.some((v: number) => v > 0) ? (
        <li>
          <i class="sw hr"></i>Heart rate{bare ? "" : " (bpm, right)"}
        </li>
      ) : null}
      {alignTrace(steps, trace).some((p) => "skip" in p) ? (
        <li>
          <i class="sw skip"></i>Not ridden
        </li>
      ) : null}
    </ul>
  ) : null;
/** A card's footer row: a line of text on the left, one button on the right (above a divider). */
const CardFoot = ({
  base,
  date,
  action,
  id,
  label,
  fromToday = false,
  children,
}: {
  base: string;
  date: Day;
  action: string;
  id?: string;
  label: string;
  fromToday?: boolean;
  children?: any;
}) => (
  <form method="post" action={`${base}/day/${date}`} class="cardfoot">
    <input type="hidden" name="action" value={action} />
    {id ? <input type="hidden" name="id" value={id} /> : null}
    {fromToday ? <input type="hidden" name="back" value="today" /> : null}
    <span>{children}</span>
    <button class="ghost small" type="submit">
      {label}
    </button>
  </form>
);
/** "Share": the row that opens the Share page (share.tsx) for a finished workout, or one extra ride or run (id). */
export const ShareFoot = ({
  base,
  date,
  id = "",
  fromToday = false,
  run = false,
  what = "",
}: {
  base?: string;
  date: Day;
  id?: string;
  fromToday?: boolean;
  run?: boolean;
  what?: string;
}) =>
  base != null ? (
    <div class="cardfoot">
      <span>Post it to your story, on a photo or as a sticker.</span>
      <a
        class="btn ghost small"
        href={`${base}/share/${date}${id ? "/" + encodeURIComponent(id) : ""}${fromToday ? "?back=today" : ""}`}
        aria-label={`Share this ${what || (run ? "run" : "ride")}`}
      >
        Share
      </a>
    </div>
  ) : null;
/** "Remove from plan": takes the ride off a done workout (adapt.ts unmatchRide); it becomes an extra ride. */
export const UnmatchButton = ({ base, date, fromToday = false }: { base?: string; date: Day; fromToday?: boolean }) =>
  base != null ? (
    <CardFoot base={base} date={date} action="unmatch" label="Remove from plan" fromToday={fromToday}>
      Not this workout? Keep it as an extra ride.
    </CardFoot>
  ) : null;
/** A finished workout: legend for its graph, then one panel with what you rode, the score, Garmin's training
 * effect and your RPE, so the result reads as one block apart from the plan's description and steps below it. */
export const DoneWorkout = ({
  s,
  trace,
  te,
  w,
  cards = false,
  base,
  debrief = null,
  tip = null,
}: {
  s: any;
  trace: any;
  te: any;
  w?: Partial<Workout> | null;
  cards?: boolean;
  base?: string;
  tip?: Child;
  debrief?: DebriefData;
}) => (
  <>
    <RideLegend trace={trace} steps={w?.steps} />
    <Debrief base={base} date={s.date} data={debrief} />
    {tip}
    <div class="done">
      <RideSummary s={s} cards={cards} />
      <ScoreLine s={s} w={w} />
      <TeLine
        a={teFor(
          te,
          s.actual?.ride?.start
            ? { start: s.actual.ride.start }
            : { name: s.actual?.ride?.name, sport: s.actual?.ride?.run ? "run" : "ride" },
        )}
      />
      {s.actual && s.rpe ? <p class="note m-0">You rated it RPE {s.rpe}.</p> : null}
    </div>
  </>
);

// ---------- strength and other sessions ----------

// A day's finished strength and other sessions (sessionsOn: physio, yoga, swims...), one card each with its numbers
// and heart rate graph. No score: there's no plan for them. With more than one, the main session (the one the plan
// counts as the strength session) is marked, and any other can be made the main one.
const TYPE_NAMES: Record<string, string> = {
  Other: "Other session",
  Yoga: "Yoga",
  Swim: "Swim",
  OpenWaterSwim: "Swim",
  Hike: "Hike",
  Rowing: "Rowing",
  VirtualRow: "Rowing",
};
const typeName = (t: string | number) =>
  TYPE_NAMES[t] || (t ? String(t).replace(/([a-z])([A-Z])/g, (_, a, b) => `${a} ${b.toLowerCase()}`) : "Other session");
// The card is titled with the activity's own name in Intervals.icu (Cardio, Physiotherapy...: Garmin uploads them
// all as plain "Workout", so the name is what tells them apart, and a rename there shows here), else its type.
const sessionTitle = (l: any) =>
  String(l.name || "").trim() ||
  (l.kind === "gym"
    ? "Strength"
    : l.kind === "run"
      ? "Run"
      : l.kind === "ride"
        ? l.commute
          ? "Commute"
          : "Ride"
        : typeName(l.type));
// A run's type, distance and pace (min/km), for its numbers line.
const runBits = (l: any) => {
  const km = l.dist ? l.dist / 1000 : 0;
  return [
    l.indoor ? "Indoor run" : "",
    km ? `${km.toFixed(km < 10 ? 2 : 1)} km` : "",
    km && l.time ? `${fmtPace(l.time / km)} /km` : "",
  ];
};
// A ride's distance and average speed, for its numbers line.
const rideBits = (l: any) => {
  const km = l.dist ? l.dist / 1000 : 0;
  return [
    l.indoor ? "Indoor ride" : "",
    km ? `${km.toFixed(km < 10 ? 1 : 0)} km` : "",
    km && l.time ? `${(km / (l.time / 3600)).toFixed(1)} km/h` : "",
  ];
};
// The type goes on the numbers line only when it says something the title doesn't ("Workout" never does).
const sessionType = (l: any, title: string) =>
  l.type && !["Workout", "Other"].includes(l.type) && typeName(l.type).toLowerCase() !== title.toLowerCase()
    ? typeName(l.type)
    : "";

/** What a session's card says beside its name (also in the phone app, workoutdata.ts). */
export function sessionFacts(plan: Plan, date: Day, l: any) {
  const main = plan.lifts?.[date],
    isMain = !!main && !!l.id && main.id === l.id,
    gym = l.kind === "gym",
    run = l.kind === "run",
    ride = l.kind === "ride";
  const m = Math.round((l.time || 0) / 60),
    title = sessionTitle(l);
  const [runType, ...runNums] = run ? runBits(l) : ride ? rideBits(l) : [];
  const line = [
    run || ride ? runType : sessionType(l, title),
    hm(m),
    ...runNums,
    l.hr ? `HR ${l.hr}${l.maxHr ? ` (max ${l.maxHr})` : ""}` : "",
    l.load ? `load ${l.load}${gym ? " (from heart rate)" : ""}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  const tag = run
    ? "Unplanned run"
    : ride
      ? l.commute
        ? "Commute"
        : "Extra ride"
      : isMain
        ? sessionsOn(plan, date).length > 1 || !gym
          ? "Main session"
          : gymDone(plan, date)
            ? "From your watch"
            : "Your coach's session"
        : gym
          ? "Extra session"
          : "Not counted as strength";
  return { isMain, title, line, tag, sign: signOf(l) || (isMain ? ("strength" as const) : null) };
}

export function LiftCards({
  plan,
  date,
  traces,
  base,
  fromToday = false,
  te = null,
  hrTops = null,
}: {
  plan: Plan;
  date: Day;
  traces: any;
  base: string;
  fromToday?: boolean;
  te?: any;
  hrTops?: any;
}) {
  const list = sessionsOn(plan, date);
  if (!list.length) return null;
  const main = plan.lifts?.[date];
  // The day's ride workout, if any: an extra ride can be added to it, or swapped in for the ride that did it.
  const daySess = (plan.weeks ? allSessions(plan) : []).filter(
    (x) => x.date === date && x.status !== "skipped" && sportOf(workoutById(x.workoutId)) !== "run",
  );
  const rideSess = daySess.find((x) => x.status === "done") || daySess[0];
  const swap = rideSess?.status === "done";
  const wName = workoutById(rideSess?.workoutId)?.name || "the workout";
  const picked = !!plan.liftMain?.[date];
  const Btn = ({ id, label }: { id: string; label: string }) => (
    <form method="post" action={`${base}/day/${date}`} class="mainpick">
      <input type="hidden" name="action" value="mainlift" />
      <input type="hidden" name="id" value={id || ""} />
      {fromToday ? <input type="hidden" name="back" value="today" /> : null}
      <button class="ghost small" type="submit">
        {label}
      </button>
    </form>
  );
  return (
    <>
      {list.map((l) => {
        const { isMain, title, line, tag, sign } = sessionFacts(plan, date, l);
        const gym = l.kind === "gym";
        const run = l.kind === "run";
        const ride = l.kind === "ride";
        // Every extra ride offers the same action: "Add to plan" while the day's ride workout isn't done, "Swap" once
        // another ride did it (that ride becomes an extra ride, with its own Swap to undo).
        const canAdd = ride && !!l.id && !!rideSess;
        const action = canAdd ? (
          <CardFoot
            base={base}
            date={date}
            action="rematch"
            id={l.id}
            label={swap ? "Swap" : "Add to plan"}
            fromToday={fromToday}
          >
            {swap
              ? `Counts for your load, not as ${wName}. Swap to count this ride instead.`
              : "Counts for your load and fatigue, not as a planned workout."}
          </CardFoot>
        ) : run || ride || !l.id ? null : isMain ? (
          picked && !gym ? (
            <Btn id="" label="Don't count it as strength" />
          ) : null
        ) : (
          <Btn id={l.id} label={gym || main ? "Make this the main session" : "Count it as my strength session"} />
        );
        return (
          <div class={`card lift${isMain ? " main" : ""}`}>
            <div class="ghead">
              <h2>
                <SportIcon s={sign} />
                {title} <OkMark />
              </h2>
              <span class={tag === "Main session" ? "pill main" : undefined}>{tag}</span>
            </div>
            {l.sent ? <GarminBy text={garminName(l.device)} /> : null}
            <p class="ridesum">{line}</p>
            <Bests of={traces?.bests?.[l.id || ""]} />
            <TeLine
              a={teFor(
                te,
                l.start
                  ? { start: l.start }
                  : { name: l.name, ...(run ? { sport: "run" } : ride ? { sport: "ride" } : {}) },
              )}
            />
            <HrGraph trace={traces?.[l.id || ""]} moving={run || ride} />
            <ZonesFold z={l.zones} tops={ride ? hrTops?.ride : hrTops?.run} trace={traces?.[l.id || ""]} />
            {ride && !canAdd ? (
              <p class="note sm mx-0 mt-1 mb-0">Counts for your load and fatigue, not as a planned workout.</p>
            ) : null}
            {l.id ? (
              <ShareFoot
                base={base}
                date={date}
                id={l.id}
                fromToday={fromToday}
                run={run}
                what={run || ride ? "" : "session"}
              />
            ) : null}
            {action}
          </div>
        );
      })}
    </>
  );
}
/** LiftCards as an HTML string. */
export const liftCards = (plan: Plan, date: Day, traces: any, base: string, fromToday = false, te: any = null) =>
  render(<LiftCards plan={plan} date={date} traces={traces} base={base} fromToday={fromToday} te={te} />);

// ---------- Garmin's thresholds ----------

export const ThrError = ({ base, err }: { base: string; err: string }) =>
  err === "scope" ? (
    <p class="note bad">
      Intervals.icu didn't let Watts Next change your settings.{" "}
      <a href={`${base}/login/intervals`}>Sign in with Intervals.icu again</a> to allow it, then try again.
    </p>
  ) : (
    <p class="note bad">Intervals.icu didn't take the update. Try again in a minute.</p>
  );

// ---------- the coach's workout preview ----------

// Where a saved workout went, in a few words, and anything else the save had to say (a ride taken off the plan, a
// sync still to come). The day is on the card already, so the sentence's "Saved … for tomorrow (…)" isn't repeated.
export function savedNote(d: any): { where: string; more: string } {
  const text: string = d.savedText || "",
    lead = `Saved ${d.name} for `;
  const m = text.startsWith(lead)
    ? text
        .slice(lead.length)
        .match(/^(?:(?:today|tomorrow) \([^)]*\)|\w+ \d+ \w+)(?: \([^)]*\))?( in Intervals\.icu)?\.\s*([^]*)$/)
    : null;
  if (!m) return { where: "Saved", more: text };
  const more = m[2].replace(/^It's on your plan( and in Intervals\.icu)?\.\s*/, "");
  return { where: m[1] ? "In Intervals.icu" : "On your plan", more };
}

/** What a preview says, on the page and in the app (chatdata.ts). say: the line under it, by where it stands. */
export function draftFacts(d: any) {
  const ride = d.kind === "ride" || d.kind === "run",
    gym: string = d.kind === "gym" ? d.gym : "",
    sport = d.kind === "run" ? "run" : "ride",
    u = unitsFor(sport, draftThr(d));
  const w: Partial<Workout> | null = ride
    ? { steps: d.steps, duration: flatten(d.steps).reduce((a: any, s: any) => a + s.d, 0), sport }
    : null;
  const sign: SportSign = ride ? sport : gym === "mobility" ? "mobility" : "strength";
  const sum = ride
    ? summaryLine(w!, u)
    : gym
      ? `${d.physio ? "Physio" : gym === "strength" ? "Strength" : "Mobility"} · ${d.min} min`
      : "Strength";
  const say =
    d.status === "replaced"
      ? "Changed: see the updated version below."
      : d.status !== "pending"
        ? ""
        : d.question
          ? "Answer the question above and I'll update the workout before you save it."
          : gym
            ? `Saving puts it on that day${gym === "strength" ? ", in place of any ride or strength session there," : ", beside whatever else is there,"} and on Intervals.icu.${d.from === "photo" ? " It's kept under Your sessions too." : ""}`
            : ride
              ? d.calendarOnly
                ? "Saving adds it to your Intervals.icu calendar for that day."
                : "Saving puts it on your plan for that day, in place of any planned workout, and on Intervals.icu."
              : "Saving adds it to Intervals.icu as a strength session and makes that day a strength day on your plan.";
  return { ride, gym, sport, u, sign, sum, say } as const;
}
/** "Wed 16 Dec · 1 h · On your plan" */
export const savedLine = (d: any, today: Day) => {
  const { ride, sum } = draftFacts(d);
  return [
    dayName(d.date, today).replace(/^\w+ \((.+)\)$/, "$1"),
    ride ? sum.split(" · ")[0] : sum,
    savedNote(d).where,
  ].join(" · ");
};

export function workoutOption(d: any): WorkoutOption {
  const { sign, sum } = draftFacts(d);
  return { id: d.workoutId, sign, name: d.name, duration: sum.split(" · ")[0], note: d.note || "" };
}

export function WorkoutChoices({ base, choices, cid }: { base: string; choices: any[]; cid: string }) {
  return (
    <div class="pcard" id={`pc-${cid}`}>
      <form class="pchoose" method="post" action={`${base}/coach`} aria-label="Workout options">
        <input type="hidden" name="pact" value="choose" />
        <input type="hidden" name="did" value={cid} />
        {choices.map(workoutOption).map((w) => (
          <button type="submit" name="pick" value={w.id} class="ghost pchoice">
            <SportIcon s={w.sign} />
            <span class="pchoice-info">
              <b>{w.name}</b>
              {w.note ? <span>{w.note}</span> : null}
            </span>
            <span class="pchoice-time">{w.duration}</span>
            <span aria-hidden="true">›</span>
          </button>
        ))}
      </form>
    </div>
  );
}

// The preview card under the coach's message: name, length, power graph and steps (or the exercises), the day,
// and Save / Cancel while it waits. Cancelled, it folds into one line; saved, into a row that opens again on a tap.
export function DraftCard({
  base,
  d,
  cid,
  today,
  error = "",
  back = false,
}: {
  base: string;
  d: any;
  cid: string;
  today: Day;
  error?: string;
  back?: boolean;
}) {
  if (d.status === "cancelled")
    return (
      <div class="pcard off" id={`pc-${cid}`}>
        <span class="pname">{d.name}</span>
        <span>Not saved</span>
      </div>
    );
  const { ride, gym, sport, u, sign, sum, say } = draftFacts(d);
  // formnovalidate: the day doesn't matter when cancelling, so a past one must not block it.
  const Cancel = () => (
    <button type="submit" name="pact" value="cancel" class="ghost" formnovalidate>
      Cancel
    </button>
  );
  let foot: Child;
  // While the coach asks about a line it couldn't read, there's no Save: the answer comes first.
  if (d.status === "pending" && d.question)
    foot = (
      <>
        <p class="pq">{say}</p>
        <form method="post" action={`${base}/coach`} class="psave">
          <input type="hidden" name="did" value={cid} />
          <div class="pbtns">
            <Cancel />
          </div>
        </form>
      </>
    );
  else if (d.status === "pending")
    foot = (
      <>
        <form method="post" action={`${base}/coach`} class="psave">
          <input type="hidden" name="did" value={cid} />
          {back ? <input type="hidden" name="pick" value={d.workoutId} /> : null}
          <label class="pdate">
            <span>Day</span>
            <input type="date" name="date" value={d.date} min={today} required />
          </label>
          <div class="pbtns">
            <Cancel />
            <button type="submit" name="pact" value="save">
              Save
            </button>
          </div>
        </form>
        <p class="phint">{say}</p>
      </>
    );
  else if (d.status === "replaced") foot = <p class="pstate">{say}</p>;
  const body = (
    <>
      {ride ? (
        <>
          <PowerGraph steps={d.steps} units={u} sport={sport} />
          <ZoneLegend steps={d.steps} units={u} sport={sport} />
          <StepRows steps={d.steps} units={u} sport={sport} />
        </>
      ) : gym ? (
        <div class="exrows">
          {d.items.map((i: any) => {
            const row = (
              <>
                {i.id ? (
                  <canvas data-still={i.id} aria-hidden="true"></canvas>
                ) : (
                  <i class="nostill" aria-hidden="true">
                    {i.n[0]}
                  </i>
                )}
                <span>
                  <b>{i.n}</b>
                  <small>{[i.dose, i.note].filter(Boolean).join(" · ")}</small>
                  {i.other ? <small class="exnote">“{i.said}”</small> : null}
                </span>
              </>
            );
            return i.id ? (
              <a class="exrow" href={`${base}/workouts/exercise/${i.id}`}>
                {row}
                <em aria-hidden="true">›</em>
              </a>
            ) : (
              <div class="exrow">{row}</div>
            );
          })}
        </div>
      ) : (
        <ul class="lifts">
          {d.exercises.map((e: any) => (
            <li>{e}</li>
          ))}
        </ul>
      )}
    </>
  );
  if (d.status === "saved") {
    const { more } = savedNote(d);
    return (
      <details class="pcard saved" id={`pc-${cid}`}>
        <summary>
          <i aria-hidden="true">✓</i>
          <span>
            <b>
              <SportIcon s={sign} />
              {d.name}
            </b>
            <em>{savedLine(d, today)}</em>
            {more ? <em>{more}</em> : null}
          </span>
        </summary>
        {body}
      </details>
    );
  }
  return (
    <div class="pcard" id={`pc-${cid}`}>
      <div class="ghead">
        <h2>
          <SportIcon s={sign} />
          {d.name}
        </h2>
        <span>{sum}</span>
      </div>
      {body}
      {error ? <p class="perr">{error}</p> : null}
      {foot}
      {back && d.status === "pending" ? (
        <form class="pback" method="post" action={`${base}/coach`}>
          <input type="hidden" name="pact" value="options" />
          <input type="hidden" name="did" value={cid} />
          <input type="hidden" name="pick" value={d.workoutId} />
          <button type="submit" class="ghost small">
            <span aria-hidden="true">‹ </span>Back to options
          </button>
        </form>
      ) : null}
    </div>
  );
}
/** DraftCard as an HTML string: the coach chat sends it to the page as JSON when a draft changes. */
export const draftCard = (base: string, d: any, cid: string, today: Day, error = "", back = false) =>
  render(<DraftCard base={base} d={d} cid={cid} today={today} error={error} back={back} />);

// "Fuel" line under a planned workout (fuel.ts): carbs per hour and when to start, for long or hard sessions.
export function FuelNote({ w }: { w: any }) {
  const f = fuelFor(w);
  if (!f) return null;
  return (
    <p class="fuel">
      <b>Fuel</b>
      <span>
        {f.text}
        {f.before ? ` ${f.before}` : ""}
      </span>
    </p>
  );
}
