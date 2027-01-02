import { wellnessChart } from "./wellnessCharts.js";
// The Learn page's chapters: something to try in each lesson and a few questions at its end (learn.tsx has the lessons).
// Everything here runs on the page; nothing the rider tries or answers is sent or kept.

import { wellness } from "./wellnessLessons.js";
import type { Child } from "../../jsx.js";
import { bpmRange, fmtPace, paceAt, zonesFor } from "../workouts/sport.js";
import { modelById, modelZones } from "../workouts/hrmodels.js";
import { FIRST_HR_TEST, FIRST_RUN_TEST, RAMP_TEST, workoutById } from "../workouts/workouts.js";

export type Sport = "ride" | "run";
/** What a rider's zones go by: watts, heart rate or pace. */
export type By = "power" | "hr" | "pace";
export const byOf = (sport: Sport, thr: any): By =>
  sport === "run"
    ? thr?.runBy === "hr" || (!thr?.pace && thr?.hrZones)
      ? "hr"
      : "pace"
    : thr?.rideBy === "hr" || (!thr?.ftp && thr?.rideHr)
      ? "hr"
      : "power";

export interface TryProps {
  base: string;
  sport: Sport;
  thr: any;
  zones: Zone[];
  /** Shown while they aren't. */
  unknown: string;
}

// ---------- the zones this rider sees ----------

export interface Zone {
  name: string;
  feel: string;
  trains: string;
  /** The rider's own numbers, "" while they aren't known. */
  range: string;
  /** Colour class, 1 to 7. */
  c: number;
  kind: Kind;
}
/** What kind of effort a zone is, whatever its number in the rider's set. */
export type Kind =
  "rest" | "easy" | "steady" | "fairly" | "hard" | "over" | "very" | "toughest" | "allout" | "sprint" | "max";
type Text = [feel: string, trains: string, kind: Kind];
const REST: Text = ["Very easy. A walk in the park.", "Helps you recover between harder days.", "rest"];
const EASY: Text = [
  "Easy. You can talk in full sentences.",
  "Builds endurance. Most of your training is here.",
  "easy",
];
const STEADY: Text = ["Steady. Short sentences.", "Lets you hold a brisk, steady effort for longer.", "steady"];
const HARD: Text = ["Hard. A few words at a time.", "Raises the effort you can hold for a long time.", "hard"];
const VERY: Text = [
  "Very hard. No talking.",
  "Makes your heart stronger. Done in blocks of a few minutes, with rest between them.",
  "very",
];
const ALLOUT: Text = [
  "Close to all-out. You can hold it for a minute or two at most.",
  "Builds power for short climbs and attacks.",
  "allout",
];
const SPRINT: Text = ["All-out. A few seconds at a time.", "Trains your sprint.", "sprint"];
// Heart rate zones, by how many the rider has.
const BY_COUNT: Record<number, Text[]> = {
  3: [EASY, ["Fairly hard. Short sentences at most.", "Lets you hold a brisk effort for longer.", "fairly"], VERY],
  4: [
    REST,
    EASY,
    STEADY,
    [
      "Hard to very hard. A few words, or none.",
      "Raises the effort you can hold and makes your heart stronger.",
      "toughest",
    ],
  ],
  5: [REST, EASY, STEADY, HARD, VERY],
  6: [
    REST,
    EASY,
    STEADY,
    HARD,
    VERY,
    ["As hard as you can go.", "Your heart only gets here at the end of hard efforts.", "max"],
  ],
  7: [
    REST,
    EASY,
    STEADY,
    HARD,
    ["Just above your threshold. A word or two.", "Helps you hold hard efforts for longer.", "over"],
    VERY,
    ["As hard as you can go.", "Your heart only gets here at the end of hard efforts.", "max"],
  ],
};
/** Cycling power zones, the same seven as in the rest of the app. */
const POWER_ZONES = zonesFor("ride");
const topsFor = (by: By) =>
  (by === "pace" ? zonesFor("run") : POWER_ZONES).map((z) => (Number.isFinite(z.max) ? z.max / 100 : null));

/** Heart rate zones from a set of limits, or n zones without numbers. */
export function hrList(sport: Sport, max: number[] | null | undefined, names: string[] | undefined, n = 5): Zone[] {
  const count = max && BY_COUNT[max.length] ? max.length : n,
    base = zonesFor(sport);
  return BY_COUNT[count].map(([feel, trains, kind], i) => ({
    name: names?.[i] || modelById(count)?.names[i] || (count === 5 ? base[i].name : `Zone ${i + 1}`),
    feel,
    trains,
    range: max?.length === count ? bpmRange({ lo: i ? max[i - 1] + 1 : null, hi: max[i] }) : "",
    c: count === 3 ? [2, 3, 5][i] : i + 1,
    kind,
  }));
}
export const hrOf = (sport: Sport, thr: any) => (sport === "run" ? thr?.hrZones : thr?.rideHr);
export function listFor(sport: Sport, by: By, thr: any): Zone[] {
  if (by === "hr") return hrList(sport, hrOf(sport, thr)?.max, hrOf(sport, thr)?.names);
  const ref = by === "pace" ? thr?.pace : thr?.ftp,
    names = by === "pace" ? zonesFor("run") : POWER_ZONES;
  const rows = ref ? ranges(by, topsFor(by), by === "pace" ? paceAt(100, ref)! : ref) : [];
  return [REST, EASY, STEADY, HARD, VERY, ALLOUT, SPRINT].slice(0, names.length).map(([feel, trains, kind], i) => ({
    name: names[i].name,
    feel,
    trains,
    range: rows[i] ? rows[i] + UNIT[by] : "",
    c: i + 1,
    kind,
  }));
}
/** Every zone of what this rider trains by: seven for watts, six for pace, as many as their own set has for heart rate. */
export const zoneList = (sport: Sport, thr: any): Zone[] => listFor(sport, byOf(sport, thr), thr);

const Try = ({ kind, title, data, children }: { kind: string; title: string; data?: unknown; children: Child }) => (
  <div class={`try try-${kind}`} data-try={kind} data-d={data ? JSON.stringify(data) : undefined}>
    <small class="trytag">Try it</small>
    <b class="tryq">{title}</b>
    {children}
  </div>
);

// ---------- one per lesson ----------

export const TITLES = {
  talk: "Go harder, and see what happens to your weekend story.",
  zones: "Tap a zone.",
  test: "Walk through the test.",
  thr: "Move the number. Every zone moves with it.",
  tss: "Build a workout and see what it costs you.",
  rest: "This week is hard every day. Tap days to rest.",
};
export const TALK = [
  [
    "“So on Saturday we drove to the lake, had a swim, and then my sister called to say...”",
    "Very easy",
    "Right for a recovery day.",
  ],
  [
    "“On Saturday we drove to the lake and had a swim. You should come next time.”",
    "Easy",
    "This is where most of your training belongs.",
  ],
  ["“We went to the lake... Had a swim... It was good.”", "Steady", "Too hard for an easy day, even if it feels fine."],
  ["“Lake... Good... You?”", "Hard", "Save this for the days your plan asks for it."],
  ["“...”", "Very hard", "You can only hold this for a few minutes."],
];
function EasyTry() {
  return (
    <Try kind="talk" title={TITLES.talk}>
      {TALK.map(([say, name, note], i) => (
        <div data-i={i} hidden={i !== 1}>
          <p class="bubble">{say}</p>
          <p class="tryout">
            <b class={i < 2 ? "ok" : "no"}>{name}</b> {note}
          </p>
        </div>
      ))}
      <input
        type="range"
        class="lrange"
        min="0"
        max="4"
        step="1"
        value="1"
        aria-label="Effort"
        aria-valuetext={TALK[1][1]}
      />
      <div class="ends" aria-hidden="true">
        <span>Very easy</span>
        <span>Very hard</span>
      </div>
    </Try>
  );
}

/** Bars to tap, with what each zone is. */
function ZoneSet({ zones }: { zones: Zone[] }) {
  return (
    <div class="zset">
      <div class="zbars">
        {zones.map((z, i) => (
          <button
            type="button"
            class={`z${z.c}`}
            data-k={i}
            aria-pressed={i === 1 ? "true" : "false"}
            aria-label={`Zone ${i + 1}, ${z.name}`}
          >
            <i style={`height:${Math.round(34 + (66 * i) / (zones.length - 1))}%`}>Z{i + 1}</i>
          </button>
        ))}
      </div>
      {zones.map((z, i) => (
        <div class="zinfo" data-i={i} hidden={i !== 1}>
          <p>
            <b>{z.name}</b>
            {z.range ? <em>{z.range}</em> : null}
          </p>
          <p>{z.feel}</p>
          <p class="note">{z.trains}</p>
        </div>
      ))}
    </div>
  );
}
/** Buttons that show one of the panes after them. */
const Switch = ({ label, names, on, children }: { label: string; names: string[]; on: number; children: Child[] }) => (
  <div class="sw">
    <div class="pick" role="group" aria-label={label}>
      {names.map((n, i) => (
        <button type="button" aria-pressed={i === on ? "true" : "false"}>
          {n}
        </button>
      ))}
    </div>
    {children.map((c, i) => (
      <div class="pane" hidden={i !== on}>
        {c}
      </div>
    ))}
  </div>
);
// The rider's own set and the others they could pick in Settings, worked out from their own threshold and max heart rate.
export function hrSets(sport: Sport, thr: any) {
  const own = hrOf(sport, thr),
    max: number[] | undefined = own?.max,
    mine = max && BY_COUNT[max.length] ? max.length : 0;
  const lthr = sport === "run" ? thr?.lthr : thr?.rideLthr,
    top = max?.at(-1);
  const counts = [...new Set([3, 5, 7, ...(mine ? [mine] : [])])].sort();
  const sets = counts.map((n) =>
    n === mine
      ? hrList(sport, max, own.names)
      : hrList(
          sport,
          modelZones(
            modelById(n)!,
            sport === "run" ? { runLthr: lthr, runMax: top } : { rideLthr: lthr, rideMax: top },
            sport,
          ),
          undefined,
          n,
        ),
  );
  return { mine, counts, sets };
}
/** Under them: which one they use, and where to change it. */
export const setsNote = (mine: number, unknown: string) => ({
  text: `${mine ? `You use ${mine} zones.` : unknown} The same number can be a different effort in another set, so go by the feel.`,
  link: mine ? "Change yours in Settings" : "Pick a set in Settings",
});
function HrSets({ sport, thr, base, unknown }: { sport: Sport; thr: any; base: string; unknown: string }) {
  const { mine, counts, sets } = hrSets(sport, thr),
    note = setsNote(mine, unknown);
  return (
    <>
      <Switch label="How many zones" names={counts.map((n) => `${n} zones`)} on={counts.indexOf(mine || 5)}>
        {sets.map((z) => (
          <ZoneSet zones={z} />
        ))}
      </Switch>
      <p class="note">
        {note.text} <a href={`${base}/settings#hrzones`}>{note.link}</a>
      </p>
    </>
  );
}
export const ZONES_OF: Record<string, string> = {
  "ride-power": "Cycling power",
  "ride-hr": "Cycling heart rate",
  "run-hr": "Running heart rate",
  "run-pace": "Running pace",
};
export const SAME_SEVEN = "Garmin and Intervals.icu use the same seven for power.";
/** What this rider trains by first; beside it running heart rate, or cycling power for those who run by heart rate. */
export function zoneTabs(sport: Sport, thr: any) {
  const own = `${sport}-${byOf(sport, thr)}`;
  return [own, own === "run-hr" ? "ride-power" : "run-hr"];
}
function ZonesTry({ base, sport, thr, unknown }: TryProps) {
  const tabs = zoneTabs(sport, thr);
  return (
    <Try kind="zones" title={TITLES.zones}>
      <Switch label="Zones for" names={tabs.map((t) => ZONES_OF[t])} on={0}>
        {tabs.map((t) => {
          const [sp, by] = t.split("-") as [Sport, By];
          if (by === "hr") return <HrSets sport={sp} thr={thr} base={base} unknown={unknown} />;
          const zones = listFor(sp, by, thr);
          return (
            <>
              <ZoneSet zones={zones} />
              {zones[0].range ? null : <p class="note">{unknown}</p>}
              {by === "power" ? <p class="note">{SAME_SEVEN}</p> : null}
            </>
          );
        })}
      </Switch>
    </Try>
  );
}

/** The first test in four parts, with the height of each step. */
export function testParts(sport: Sport, thr: any) {
  const by = byOf(sport, thr),
    w = workoutById(sport === "run" ? FIRST_RUN_TEST : by === "hr" ? FIRST_HR_TEST : RAMP_TEST);
  // Nobody gets through all of the ramp: drawn up to where most stop.
  const steps = (w.steps as any[])
    .filter((s) => !(w.id === RAMP_TEST && s.p > 128))
    .map((s) => ({ d: s.d, p: s.p ?? (s.from + s.to) / 2 }));
  const last = steps.length - 1,
    hardFrom = w.id === RAMP_TEST ? 104 : 98;
  const part = (s: any, i: number) => (i === 0 ? 0 : i === last ? 3 : s.p < hardFrom ? 1 : 2);
  const go = sport === "run" ? "Jog" : "Spin";
  const parts = [
    ["Warm-up", `${go} along and get your legs moving. It should feel like nothing.`],
    [
      "Getting harder",
      w.id === RAMP_TEST
        ? "A little more power every minute. It feels easy at first, then you stop being able to chat."
        : "From easy to steady. You can still say short sentences.",
    ],
    [
      "The hard part",
      w.id === RAMP_TEST
        ? "Keep going until you can't hold the power any more, then stop. That's how this test is meant to end."
        : "Hard first, then as hard as you can hold for the last three minutes.",
    ],
    ["Cool-down", `${go} very easily. You're done, and Watts Next reads the result by itself.`],
  ];
  const top = Math.max(...steps.map((s) => s.p));
  return parts.map(([name, text], k) => ({
    name,
    text,
    bars: steps
      .filter((s, i) => part(s, i) === k)
      .map((s) => ({ secs: s.d as number, high: Math.round((s.p / top) * 100) })),
  }));
}
function TestTry({ sport, thr }: TryProps) {
  const parts = testParts(sport, thr);
  return (
    <Try kind="test" title={TITLES.test}>
      <div class="tbars">
        {parts.map(({ name, bars }, k) => {
          const secs = bars.reduce((t, s) => t + s.secs, 0);
          return (
            <button
              type="button"
              data-k={k}
              aria-pressed={k === 0 ? "true" : "false"}
              aria-label={name}
              style={`flex-grow:${secs}`}
            >
              {bars.map((s) => (
                <i style={`height:${s.high}%;flex-grow:${s.secs}`}></i>
              ))}
            </button>
          );
        })}
      </div>
      {parts.map(({ name, text }, k) => (
        <div data-i={k} hidden={k !== 0}>
          <p class="tryout">
            <b>{name}</b> {text}
          </p>
        </div>
      ))}
      <button type="button" class="ghost small" data-next>
        Next part
      </button>
    </Try>
  );
}

// The slider's number and the top of each zone as a share of it; null for the last one, which has no top.
export function threshold(sport: Sport, thr: any) {
  const by = byOf(sport, thr);
  if (by === "hr") {
    const lthr = sport === "run" ? thr?.lthr : thr?.rideLthr,
      max: number[] | undefined = (sport === "run" ? thr?.hrZones : thr?.rideHr)?.max;
    const now = lthr || 160;
    // The rider's own zones when there are any, else the usual five.
    const own = lthr && max?.length ? max.slice(0, -1) : null;
    const tops = [...(own ? own.map((m) => m / now) : modelById("5")![sport].map((p) => p / 100 - 1 / now)), null];
    return {
      by,
      own: !!lthr,
      now,
      min: Math.min(120, now),
      max: Math.max(195, now),
      step: 1,
      tops,
      name: "Threshold heart rate",
    };
  }
  const pcts = topsFor(by);
  // Seconds per km, left to right from slow to fast.
  if (by === "pace") {
    const now = thr?.pace ? Math.round(1000 / thr.pace) : 330;
    return {
      by,
      own: !!thr?.pace,
      now,
      min: Math.min(180, now),
      max: Math.max(480, now),
      step: 1,
      tops: pcts,
      name: "Threshold pace",
    };
  }
  const now = thr?.ftp || 200;
  return {
    by,
    own: !!thr?.ftp,
    now,
    min: Math.min(80, now),
    max: Math.max(400, now),
    step: 1,
    tops: pcts,
    name: "FTP",
  };
}
/** Each zone's range for a threshold. The page does the same sum in LEARN_JS (zr). */
function ranges(by: By, tops: (number | null)[], x: number): string[] {
  const at = (t: number) => (by === "pace" ? fmtPace(x / t) : String(Math.round(x * t)));
  return tops.map((t, i) => {
    const from = i ? tops[i - 1]! : 0;
    if (t == null) return `${by === "pace" ? "faster than" : "over"} ${at(from)}`;
    if (!i) return `${by === "pace" ? "slower than" : "up to"} ${at(t)}`;
    return by === "pace" ? `${at(from)} to ${at(t)}` : `${Math.round(x * from) + 1}-${at(t)}`;
  });
}
export const UNIT = { power: " W", hr: " bpm", pace: " /km" };
export const threshNote = (own: boolean) =>
  own ? "It starts at your own number. Nothing here is saved." : "An example, until Watts Next knows yours.";
function ThresholdTry({ sport, thr, zones }: TryProps) {
  const t = threshold(sport, thr),
    unit = UNIT[t.by],
    rows = ranges(t.by, t.tops, t.now);
  const show = t.by === "pace" ? fmtPace(t.now) : String(t.now);
  return (
    <Try kind="thr" title={TITLES.thr} data={{ by: t.by, tops: t.tops, now: t.now, min: t.min, max: t.max }}>
      <p class="bignum">
        <span>{t.name}</span>
        <b>
          <i data-v>{show}</i>
          {unit}
        </b>
      </p>
      <input
        type="range"
        class="lrange plain"
        min={t.min}
        max={t.max}
        step={t.step}
        value={t.by === "pace" ? t.min + t.max - t.now : t.now}
        aria-label={t.name}
        aria-valuetext={show + unit}
      />
      <ul class="zlist">
        {rows.map((r, i) => (
          <li>
            <i class={`z${zones[i]?.c || i + 1}`}>Z{i + 1}</i>
            <span data-z>{r}</span>
            {unit}
          </li>
        ))}
      </ul>
      <div class="trynow">
        <span class="note">{threshNote(t.own)}</span>
        <button type="button" class="linkbtn" data-reset hidden>
          Reset
        </button>
      </div>
    </Try>
  );
}

// How hard an hour is, as a share of threshold; the easy one matches the library's easy rides and runs.
export const IF = { ride: [0.66, 0.83, 0.95], run: [0.78, 0.9, 0.97] };
export const tssOf = (mins: number, f: number) => Math.round((mins / 60) * f * f * 100);
/** TSS of an easy hour, to the nearest 5. */
export const easyHour = (run: boolean) => Math.round(tssOf(60, IF[run ? "run" : "ride"][0]) / 5) * 5;
function LoadTry({ sport }: TryProps) {
  return (
    <Try kind="tss" title={TITLES.tss} data={IF[sport]}>
      <p class="bignum">
        <span data-time>1 h</span>
        <b>
          <i data-v>{tssOf(60, IF[sport][0])}</i> TSS
        </b>
      </p>
      <div class="meter" aria-hidden="true">
        <i style={`width:${tssOf(60, IF[sport][0]) / 2}%`}></i>
      </div>
      <div class="ends" aria-hidden="true">
        <span>0</span>
        <span>100 = an hour all-out</span>
        <span>200</span>
      </div>
      <div class="pick" role="group" aria-label="Effort">
        {["Easy", "Steady", "Hard"].map((n, i) => (
          <button type="button" data-k={i} aria-pressed={i ? "false" : "true"}>
            {n}
          </button>
        ))}
      </div>
      <input
        type="range"
        class="lrange plain"
        min="20"
        max="120"
        step="10"
        value="60"
        aria-label="Length"
        aria-valuetext="1 h"
      />
      <div class="ends" aria-hidden="true">
        <span>20 min</span>
        <span>2 h</span>
      </div>
    </Try>
  );
}

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const REST_NOTE = "The line is how strong you are that day, against where you started. A simplified picture.";
function RestTry() {
  return (
    <Try kind="rest" title={TITLES.rest}>
      <svg viewBox="0 0 280 96" role="img" aria-label="How strong you feel through the week">
        <line x1="0" x2="280" y1="48" y2="48" />
        <path d="" />
        <circle r="4.5" cx="0" cy="48" />
      </svg>
      <div class="week">
        {DAYS.map((d, i) => (
          <button type="button" data-k={i} aria-pressed="false" aria-label={`${d}: hard`}>
            <i aria-hidden="true"></i>
            {d.slice(0, 1)}
          </button>
        ))}
      </div>
      <p class="tryout" data-out aria-live="polite"></p>
      <p class="note">{REST_NOTE}</p>
    </Try>
  );
}
function WellnessTry({ id }: { id: string }) {
  const { title, at, scenes, toggles } = wellnessChart(id);
  const buttons = toggles || scenes.map((s) => s.name);
  return (
    <Try
      kind="wellness"
      title={title}
      data={{ at, multi: !!toggles, scenes: scenes.map(({ points }) => ({ points })) }}
    >
      <div class="wc-controls">
        {buttons.map((name, i) => (
          <button type="button" aria-pressed={!toggles && !i ? "true" : "false"}>
            {name}
          </button>
        ))}
      </div>
      {scenes.map(({ legend, layers, points, ticks }, index) => (
        <div class="wc-scene" hidden={index !== 0}>
          <div class="wc-read">
            <strong>{points[at].value}</strong>
            <span>{points[at].detail}</span>
          </div>
          <div class="note">Example · {legend}</div>
          <div class={ticks ? "wc-plot wc-axis" : "wc-plot"}>
            {ticks ? (
              <div class="wc-ticks">
                {ticks.map((n) => (
                  <span>{n}</span>
                ))}
              </div>
            ) : null}
            <svg viewBox="0 0 308 140" aria-hidden="true">
              {toggles ? null : <path d="M0 10H308 M0 70H308 M0 130H308" stroke="var(--line)" fill="none" />}
              {layers.map((l) => (
                <path
                  d={l.d}
                  opacity={l.opacity ?? 1}
                  stroke-width="3"
                  stroke-linejoin="round"
                  stroke-linecap="round"
                  fill={l.fill ? "var(--" + l.color + ")" : "none"}
                  stroke={l.fill ? "none" : "var(--" + l.color + ")"}
                />
              ))}
              {points.map((p, i) =>
                p.y == null ? null : (
                  <circle
                    cx={22 + 44 * i}
                    cy={p.y}
                    r="4"
                    fill="var(--card)"
                    stroke={id === "form" ? "var(--warm)" : "var(--accent)"}
                    stroke-width="2"
                  />
                ),
              )}
            </svg>
            {toggles ? null : (
              <div class="wc-days">
                {points.map((p, i) => (
                  <button
                    type="button"
                    aria-label={p.label + ", " + p.value + ", " + p.detail}
                    aria-pressed={i === at ? "true" : "false"}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            )}
          </div>
          <p class="wc-note" role="status">
            {points[at].note}
          </p>
        </div>
      ))}
    </Try>
  );
}
export const TRY: Record<string, (p: TryProps) => Child> = {
  ...Object.fromEntries(wellness.map(({ id }) => [id, () => <WellnessTry id={id} />])),
  easy: EasyTry,
  zones: ZonesTry,
  test: TestTry,
  threshold: ThresholdTry,
  load: LoadTry,
  rest: RestTry,
};

// ---------- the questions at the end ----------

export interface Question {
  /** What to know before the question. */
  facts?: string;
  q: string;
  /** [answer, what to say to it]; the first is the right one here, `order` is how they're shown. */
  a: [string, string][];
  order: number[];
}
/** The questions of a lesson, asked one after another. count: how many zones the rider has. */
export function questionsFor(id: string, sport: Sport, by: By, count: number): Question[] {
  const topic = wellness.find((x) => x.id === id);
  if (topic) return topic.questions;
  const run = sport === "run",
    ride = run ? "run" : "ride",
    num = run ? "threshold pace" : "FTP";
  const all: Record<string, Question[]> = {
    easy: [
      {
        q: `You're on an easy ${ride} and a friend asks about your weekend. What should happen?`,
        a: [
          ["You tell the whole story", "If you can chat, it's easy enough."],
          ["You manage a few words", "That's too hard for an easy day. Slow down until you can chat."],
          ["You shake your head and breathe", "That's a very hard effort. Slow right down on easy days."],
        ],
        order: [1, 0, 2],
      },
      {
        q: `There's a hill in the middle of your easy ${ride}. What do you do?`,
        a: [
          [
            run ? "Slow down, or walk up" : "Shift down and go up slowly",
            "Easy is about the effort, not the speed. Going slowly uphill is fine.",
          ],
          [
            "Keep the same speed",
            "The same speed takes much more effort uphill, and the easy day turns into a hard one.",
          ],
          ["Push hard, it's only short", "A few of those and you'll be tired for your next hard day."],
        ],
        order: [2, 1, 0],
      },
      {
        q: `Why are most of your ${ride}s easy?`,
        a: [
          [
            "So you can train more and still be fresh",
            "Easy days build endurance and leave you ready for the hard ones.",
          ],
          ["Hard ones don't work", "They do, but only when you're rested enough to do them well."],
          ["They're only there to fill the week", "They do a lot of the work: this is where endurance comes from."],
        ],
        order: [0, 2, 1],
      },
    ],
    zones: [
      count === 3
        ? {
            q: "Your workout says 40 minutes in Z1. How should that feel?",
            a: [
              ["Easy, you could talk all the way", "Z1 is easy on purpose, and it's where endurance comes from."],
              ["Fairly hard, short sentences", "That's Z2. In Z1 you can chat in full sentences."],
              ["Very hard, no talking", "That's Z3, and you couldn't hold it for 40 minutes."],
            ],
            order: [2, 1, 0],
          }
        : {
            q: "Your workout says 40 minutes in Z2. How should that feel?",
            a: [
              ["Easy, you could talk all the way", "Z2 is easy on purpose, and it's where endurance comes from."],
              ["Hard, a few words at a time", "That's Z4. Z2 is much easier: full sentences."],
              ["Like nothing, a walk in the park", "That's Z1. Z2 takes a bit more, but you can still talk."],
            ],
            order: [2, 1, 0],
          },
      {
        q: `For a friend, ${{ power: "200 W", hr: "150 bpm", pace: "5:30/km" }[by]} is Z2. Which zone is it for you?`,
        a: [
          [
            "You can't tell from that",
            "Zones come from your own threshold, so the same number can be easy for one and hard for another.",
          ],
          ["Z2 as well", "Only if your thresholds happen to be the same. Zones are personal."],
          [
            "One zone higher, if you're new",
            "It could be any zone. It depends on your own threshold, not on how long you've trained.",
          ],
        ],
        order: [1, 0, 2],
      },
      {
        q: "Same heart rate, but your watch says Z3 and Watts Next says Z2. Why?",
        a: [
          [
            "They split heart rate in different ways",
            "There's more than one set of zones. Pick the same one in both and they agree.",
          ],
          [
            "One of them measures it wrong",
            "The heart rate is the same in both. Only the lines between the zones are in different places.",
          ],
          ["You're more tired than you think", "Being tired can change your heart rate, but not where the zones are."],
        ],
        order: [1, 2, 0],
      },
    ],
    test: [
      {
        q: "What's the best thing to do the day before your test?",
        a: [
          ["Rest, or something short and easy", "Fresh legs show what you can really do."],
          ["One last hard workout", "It won't make you fitter by tomorrow, only tired. Your result would be too low."],
          [`The longest ${ride} of the week`, "You'd start the test tired and get a number that's too low."],
        ],
        order: [1, 0, 2],
      },
      {
        q: "The first minutes of the test feel very easy. What do you do?",
        a: [
          ["Stick to what it says", "It's meant to start easy. The hard part comes by itself."],
          ["Go harder to save time", "Then you're tired before the part that counts."],
          ["Stop, something's wrong", "Nothing's wrong. It starts easy so you're warm when it gets hard."],
        ],
        order: [0, 1, 2],
      },
      {
        q: "You stop the test earlier than you hoped. What now?",
        a: [
          ["Use the result as it is", "It's where you are today, and your workouts will fit you."],
          ["Add a bit to the number", "Then every zone is too hard, easy days too. Use the real number."],
          [
            "Do it again tomorrow",
            "You'd be tired and get a lower number. Use this one, the next test will show the progress.",
          ],
        ],
        order: [1, 2, 0],
      },
    ],
    threshold: [
      {
        q: "About how long can you hold your threshold?",
        a: [
          ["An hour", "It's the hardest effort you can keep up for about that long."],
          ["A minute", "For a minute you can go much harder than your threshold."],
          ["As long as you like", "That's an easy effort. At your threshold you're done after about an hour."],
        ],
        order: [1, 0, 2],
      },
      ...(by === "hr"
        ? [
            {
              q: "You've trained for two months and got fitter. What do you notice?",
              a: [
                [
                  "You go faster at the same heart rate",
                  "Your threshold heart rate hardly moves, but you do more with it.",
                ],
                [
                  "Your threshold heart rate is much higher",
                  "It stays about the same. What changes is how fast you go at it.",
                ],
                ["Your zones no longer matter", "They still fit: the same heart rate now takes you further."],
              ] as [string, string][],
              order: [1, 2, 0],
            },
            {
              q: "A friend's threshold heart rate is 15 beats higher than yours. Who's fitter?",
              a: [
                [
                  "You can't tell from that",
                  "Everyone's heart is different. How fast you go at that heart rate says more.",
                ],
                ["Your friend", "A higher number doesn't mean fitter. Everyone's heart is different."],
                ["You", "A lower number doesn't mean fitter either. Everyone's heart is different."],
              ] as [string, string][],
              order: [0, 1, 2],
            },
          ]
        : [
            {
              q: `You've trained for two months and your ${run ? "threshold pace got faster" : "FTP went up"}. What happens to your zones?`,
              a: [
                [
                  run ? "They all get faster" : "They all move up",
                  `They're worked out from ${run ? "it" : "your FTP"}, so your workouts keep up with you.`,
                ],
                ["Nothing, zones are fixed", `They're worked out from your ${num}, so they move with it.`],
                ["Only the hardest ones change", "All of them move, the easy ones too."],
              ] as [string, string][],
              order: [1, 2, 0],
            },
            {
              q: `After a month off, a new test gives you a ${run ? "slower threshold pace" : "lower FTP"}. What now?`,
              a: [
                ["Train with the new number", "Your workouts fit you again, and the number comes back as you train."],
                ["Keep the old one", "Every workout would be too hard, the easy ones too."],
                ["Take one in between", "Still too hard for now. The test shows where you are today."],
              ] as [string, string][],
              order: [0, 1, 2],
            },
          ]),
    ],
    load: [
      {
        q: `You ${run ? "run" : "ride"} for an hour, as hard as you can hold. What's the TSS?`,
        a: [
          ["About 100", "It's measured against your own threshold, so this is about 100 for everyone."],
          [`About ${easyHour(run)}`, `That's an easy hour. As hard as you can hold is about 100.`],
          [
            `It depends on how fast you are`,
            "It's measured against your own threshold, so it's about 100 for a beginner and a pro.",
          ],
        ],
        order: [2, 0, 1],
      },
      {
        q: "Which one has the higher TSS?",
        a: [
          [
            "Two easy hours",
            `About ${tssOf(120, IF[sport][0])}, against ${tssOf(60, IF[sport][1])} for the steady hour. Long and easy adds up.`,
          ],
          [
            "One steady hour",
            `That's about ${tssOf(60, IF[sport][1])}. Two easy hours are about ${tssOf(120, IF[sport][0])}: long and easy adds up.`,
          ],
          [
            "They're the same",
            `Two easy hours are about ${tssOf(120, IF[sport][0])}, one steady hour about ${tssOf(60, IF[sport][1])}.`,
          ],
        ],
        order: [1, 2, 0],
      },
      {
        q: "You did 200 TSS this week and it felt fine. What's a good next week?",
        a: [
          ["A little more", "Small steps give your body time to keep up. Every few weeks a lighter one fits in."],
          ["Twice as much", "Big jumps are how people get hurt or worn out. Add a little at a time."],
          ["As much as you can fit in", "You'd be tired for weeks. Add a little at a time."],
        ],
        order: [1, 0, 2],
      },
    ],
    rest: [
      {
        q: "When does your body get stronger?",
        a: [
          ["While you rest and sleep", "Training gives your body the reason, and rest gives it the time."],
          ["During the hard parts", "That's when you get tired. The gain comes afterwards, while you rest."],
          ["Only when you train every day", "Without rest you just get more tired."],
        ],
        order: [1, 0, 2],
      },
      {
        q: "It's a rest day, but you feel great. What's best?",
        a: [
          ["Rest anyway", "Feeling great means the rest is working. A walk or some stretching is fine."],
          [`A hard ${ride}, while it lasts`, "Tempting, but you'd start the next hard day tired. Keep the rest."],
          ["Twice as long tomorrow", "Big jumps are how people get hurt. Rest today and do tomorrow as planned."],
        ],
        order: [1, 2, 0],
      },
      {
        q: "You slept badly and today's workout got easier. What now?",
        a: [
          ["Do the easier one", "You still train, and you'll be ready for the next hard day sooner."],
          ["Do the hard one anyway", "It would tire you more and give you less. One easier day costs you nothing."],
          ["Do extra tomorrow to make up for it", "There's nothing to make up for. Go on with the plan as it is."],
        ],
        order: [0, 1, 2],
      },
    ],
  };
  return all[id];
}
/** One question at a time: the next one can be opened once this one has an answer. */
export function Questions({ qs, name = "Question", class: cls }: { qs: Question[]; name?: string; class?: string }) {
  return (
    <div class={`quizzes${cls ? " " + cls : ""}`}>
      {qs.map(({ facts, q, a, order }, i) => (
        <fieldset class="quiz" tabindex={-1} hidden={i > 0}>
          <legend>
            <small>{qs.length > 1 ? `${name} ${i + 1} of ${qs.length}` : name}</small>
            {facts ? <span>{facts}</span> : null}
            {q}
          </legend>
          {order.map((k) => (
            <button type="button" data-ok={k ? undefined : ""} data-say={a[k][1]} aria-pressed="false">
              {a[k][0]}
            </button>
          ))}
          <p class="quizout" role="status"></p>
          {i < qs.length - 1 ? (
            <button type="button" class="ghost small" data-more hidden>
              Next {name.toLowerCase()}
            </button>
          ) : null}
        </fieldset>
      ))}
    </div>
  );
}
export const Quiz = ({ id, sport, thr, count }: { id: string; sport: Sport; thr: any; count: number }) => (
  <Questions qs={questionsFor(id, sport, byOf(sport, thr), count)} />
);

// ---------- the page's script ----------

/** Answers to questions, also on Today (the question of the day). */
export const QUIZ_JS = `
(function () {
  function all(e, s) {
    return Array.prototype.slice.call(e.querySelectorAll(s));
  }
  all(document, ".quiz").forEach(function (f) {
    var bs = all(f, "[data-say]"),
      o = f.querySelector(".quizout"),
      m = f.querySelector("[data-more]");
    if (m)
      m.onclick = function () {
        var n = f.nextElementSibling;
        f.hidden = true;
        n.hidden = false;
        n.focus({ preventScroll: true });
        if (n.getBoundingClientRect().top < parseFloat(getComputedStyle(n).scrollMarginTop))
          n.scrollIntoView({ block: "start" });
      };
    bs.forEach(function (b) {
      b.onclick = function () {
        var ok = "ok" in b.dataset;
        bs.forEach(function (x) {
          x.setAttribute("aria-pressed", String(x === b));
          x.classList.toggle("right", "ok" in x.dataset);
        });
        o.innerHTML = "<b></b> ";
        o.firstChild.textContent = ok ? "Right." : "Not quite.";
        o.appendChild(document.createTextNode(b.dataset.say));
        if (m) m.hidden = false;
      };
    });
  });
})();
`;
export const LEARN_JS = `
(function () {
  function all(e, s) {
    return Array.prototype.slice.call(e.querySelectorAll(s));
  }
  function pick(t, k) {
    all(t, "[data-k]").forEach(function (b) {
      b.setAttribute("aria-pressed", String(+b.dataset.k === k));
    });
    all(t, "[data-i]").forEach(function (d) {
      d.hidden = +d.dataset.i !== k;
    });
  }
  function fill(r) {
    r.style.setProperty("--at", (r.value - r.min) / (r.max - r.min));
  }
  function pace(s) {
    s = Math.round(s);
    return Math.floor(s / 60) + ":" + ("0" + (s % 60)).slice(-2);
  }
  var run = {
    wellness: function (t, d) {
      var mode = 0,
        at = d.at,
        scenes = all(t, ".wc-scene"),
        controls = all(t, ".wc-controls button");
      function draw() {
        controls.forEach(function (b, i) {
          b.setAttribute("aria-pressed", String(d.multi ? !!(mode & (1 << i)) : mode === i));
        });
        scenes.forEach(function (s, i) {
          s.hidden = i !== mode;
        });
        var s = scenes[mode],
          p = d.scenes[mode].points[at];
        s.querySelector("strong").textContent = p.value;
        s.querySelector(".wc-read span").textContent = p.detail;
        s.querySelector(".wc-note").textContent = p.note;
        all(s, ".wc-days button").forEach(function (b, i) {
          b.setAttribute("aria-pressed", String(at === i));
        });
        all(s, "circle").forEach(function (c, i) {
          c.setAttribute("r", at === i ? 7 : 4);
          c.setAttribute("stroke-width", at === i ? 4 : 2);
        });
      }
      controls.forEach(function (b, i) {
        b.onclick = function () {
          mode = d.multi ? mode ^ (1 << i) : i;
          draw();
        };
      });
      scenes.forEach(function (s) {
        all(s, ".wc-days button").forEach(function (b, i) {
          b.onclick = function () {
            at = i;
            draw();
          };
        });
      });
      draw();
    },
    talk: function (t) {
      var r = t.querySelector("input");
      r.oninput = function () {
        fill(r);
        pick(t, +r.value);
        r.setAttribute("aria-valuetext", t.querySelector('[data-i="' + r.value + '"] .tryout b').textContent);
      };
    },
    zones: function (t) {
      all(t, ".zset").forEach(function (s) {
        all(s, "[data-k]").forEach(function (b) {
          b.onclick = function () {
            pick(s, +b.dataset.k);
          };
        });
      });
      all(t, ".sw").forEach(function (w) {
        var kids = Array.prototype.slice.call(w.children),
          ps = kids.slice(1),
          bs = all(kids[0], "button");
        bs.forEach(function (b, i) {
          b.onclick = function () {
            bs.forEach(function (x, j) {
              x.setAttribute("aria-pressed", String(j === i));
              ps[j].hidden = j !== i;
            });
          };
        });
      });
    },
    test: function (t) {
      var bs = all(t, "[data-k]"),
        n = t.querySelector("[data-next]"),
        at = 0;
      function go(k) {
        at = k;
        pick(t, k);
        n.textContent = k === bs.length - 1 ? "From the start" : "Next part";
      }
      bs.forEach(function (b, i) {
        b.onclick = function () {
          go(i);
        };
      });
      n.onclick = function () {
        go((at + 1) % bs.length);
      };
    },
    thr: function (t, d) {
      var r = t.querySelector("input"),
        v = t.querySelector("[data-v]"),
        x = t.querySelector("[data-reset]"),
        z = all(t, "[data-z]"),
        p = d.by === "pace";
      function flip(n) {
        return p ? d.min + d.max - n : n;
      }
      function draw() {
        var n = flip(+r.value),
          o = p ? pace(n) : String(n);
        v.textContent = o;
        r.setAttribute("aria-valuetext", o + v.nextSibling.textContent);
        x.hidden = n === d.now;
        fill(r);
        z.forEach(function (e, i) {
          var a = d.tops[i],
            b = d.tops[i - 1];
          e.textContent =
            a == null
              ? p
                ? "faster than " + pace(n / b)
                : "over " + Math.round(n * b)
              : p
                ? i
                  ? pace(n / b) + " to " + pace(n / a)
                  : "slower than " + pace(n / a)
                : i
                  ? Math.round(n * b) + 1 + "-" + Math.round(n * a)
                  : "up to " + Math.round(n * a);
        });
      }
      r.oninput = draw;
      x.onclick = function () {
        r.value = flip(d.now);
        draw();
      };
      draw();
    },
    tss: function (t, d) {
      var r = t.querySelector("input"),
        k = 0;
      function draw() {
        var m = +r.value,
          h = Math.floor(m / 60),
          s = Math.round((m / 60) * d[k] * d[k] * 100),
          o = ((h ? h + " h " : "") + (m % 60 ? (m % 60) + " min" : "")).trim();
        t.querySelector("[data-v]").textContent = s;
        t.querySelector("[data-time]").textContent = o;
        r.setAttribute("aria-valuetext", o);
        t.querySelector(".meter i").style.width = Math.min(100, s / 2) + "%";
        fill(r);
      }
      r.oninput = draw;
      all(t, "[data-k]").forEach(function (b) {
        b.onclick = function () {
          k = +b.dataset.k;
          pick(t, k);
          draw();
        };
      });
      draw();
    },
    rest: function (t) {
      var bs = all(t, "[data-k]"),
        out = t.querySelector("[data-out]"),
        names = bs.map(function (b) {
          return b.getAttribute("aria-label").split(":")[0];
        });
      function draw() {
        var tired = 0,
          fit = 0,
          hard = 0,
          y = [0];
        bs.forEach(function (b, i) {
          var rest = b.getAttribute("aria-pressed") === "true";
          b.setAttribute("aria-label", names[i] + ": " + (rest ? "rest" : "hard"));
          if (rest) {
            var got = Math.min(tired, 1.5);
            if (tired <= 3) fit += got * 0.9;
            tired -= got;
          } else {
            tired++;
            hard++;
          }
          y.push(fit - tired);
        });
        var pts = y.map(function (v, i) {
            return [Math.round((i * 272) / 7) + 2, Math.round(48 - Math.max(-7, Math.min(4, v)) * (v < 0 ? 6 : 10))];
          }),
          e = pts[7],
          end = y[7];
        t.querySelector("path").setAttribute(
          "d",
          "M" +
            pts
              .map(function (q) {
                return q.join(" ");
              })
              .join("L"),
        );
        var c = t.querySelector("circle");
        c.setAttribute("cx", e[0]);
        c.setAttribute("cy", e[1]);
        var m = !hard
          ? ["", "Fresh, but no fitter", "With no training there's nothing to rest from."]
          : end <= -2
            ? ["no", "Worn out", "The hard days pile up faster than you recover."]
            : end <= 0
              ? ["no", "Still tired", "A little more rest and the training pays off."]
              : end < 1.5
                ? ["ok", "A little fitter", "There's room for more, with rest after it."]
                : ["ok", "Fitter than on Monday", "Each hard day had time to pay off."];
        t.dataset.end = m[0];
        out.innerHTML = '<b class="' + m[0] + '">' + m[1] + "</b> " + m[2];
      }
      bs.forEach(function (b) {
        b.onclick = function () {
          b.setAttribute("aria-pressed", String(b.getAttribute("aria-pressed") !== "true"));
          draw();
        };
      });
      draw();
    },
  };
  all(document, "[data-try]").forEach(function (t) {
    run[t.dataset.try](t, t.dataset.d ? JSON.parse(t.dataset.d) : null);
  });
  // Done ticks the lesson off and opens the next one at once (wnUp: layout.tsx); it's saved behind that, and tried again when the connection
  // fails. ids: done but not saved yet. They go out together, one request at a time, so none overwrites another.
  var ls = all(document, ".lsn:not(.prac)"),
    ids = [],
    busy = 0,
    tries = 0,
    timer,
    note;
  function left(d) {
    var i = ls.indexOf(d);
    return ls
      .slice(i + 1)
      .concat(ls.slice(0, i))
      .filter(function (x) {
        return !x.classList.contains("did");
      })[0];
  }
  function name(d) {
    return d.querySelector("summary b").textContent;
  }
  function say(on) {
    if (note) note.remove();
    note = null;
    if (!on) return;
    note = document.createElement("p");
    note.className = "note";
    note.setAttribute("role", "status");
    note.textContent =
      "Not saved yet, there's no connection to Watts Next. Keep this page open, it tries again by itself.";
    var o = document.querySelector(".lsn[open] .lsn-in");
    if (o) o.prepend(note);
    else document.querySelector(".lprog").after(note);
  }
  function save() {
    clearTimeout(timer);
    if (busy || !ids.length) return;
    busy = 1;
    var now = ids.slice(),
      b = new URLSearchParams({ do: "read", back: "learn" }),
      stop = new AbortController(),
      t = setTimeout(function () {
        stop.abort();
      }, 15000);
    now.forEach(function (i) {
      b.append("id", i);
    });
    fetch(save.to, {
      method: "POST",
      body: b,
      credentials: "same-origin",
      cache: "no-store",
      redirect: "manual",
      keepalive: true,
      signal: stop.signal,
    })
      .then(function (r) {
        if (r.status === 401 || r.status === 403) return location.reload();
        if (r.type !== "opaqueredirect" && !r.ok) throw r.status;
        ids = ids.filter(function (i) {
          return now.indexOf(i) < 0;
        });
        busy = tries = 0;
        say(0);
        document.dispatchEvent(new Event("wn-saved"));
        save();
      })
      .catch(function () {
        busy = 0;
        if (++tries > 1) say(1);
        timer = setTimeout(save, Math.min(30000, 500 * Math.pow(2, tries)));
      })
      .finally(function () {
        clearTimeout(t);
      });
  }
  // The switch opens the same lesson in the other sport, at the part that was being read: the last lesson, or part of the
  // open one, that starts above the middle of the switch. What's done here is saved first (or a moment later, when it can't be).
  var bar = document.querySelector(".lswitch"),
    K = "wn-learn";
  function parts() {
    return all(document, ".lsn, .lsn[open] > .lsn-in > *");
  }
  function top(e) {
    return e.getBoundingClientRect().top;
  }
  try {
    var was = JSON.parse(sessionStorage.getItem(K));
    sessionStorage.removeItem(K);
    if (was && Date.now() - was.t < 20000 && !location.hash) {
      all(document, ".lsn").forEach(function (d) {
        d.open = d.id === was.open;
      });
      var to = parts()[was.i];
      if (to) scrollBy({ top: top(to) - was.y, behavior: "instant" });
    }
  } catch (e) {}
  all(document, ".wksport a").forEach(function (a) {
    a.addEventListener("click", function (e) {
      if (e.metaKey || e.ctrlKey || e.shiftKey) return;
      var o = document.querySelector(".lsn[open]"),
        line = bar.getBoundingClientRect().bottom + 12,
        i = -1,
        p = parts();
      p.forEach(function (x, n) {
        if (top(x) <= line) i = n;
      });
      try {
        sessionStorage.setItem(
          K,
          JSON.stringify({ t: Date.now(), open: o ? o.id : "", i: i, y: i < 0 ? 0 : top(p[i]) }),
        );
      } catch (e) {}
      if (!ids.length) return;
      e.preventDefault();
      var go = function () {
        go = function () {};
        location.href = a.href;
      };
      document.addEventListener("wn-saved", function () {
        go();
      });
      setTimeout(function () {
        go();
      }, 2000);
      save();
    });
  });
  addEventListener("online", save);
  addEventListener("pagehide", save);
  all(document, ".lsn form.actrow").forEach(function (f) {
    f.addEventListener("submit", function (e) {
      if (e.defaultPrevented) return;
      e.preventDefault();
      var d = f.closest(".lsn"),
        h = d.querySelector("summary"),
        s = document.createElement("span"),
        n = left(d),
        y = n && n.firstElementChild.getBoundingClientRect().top;
      d.classList.add("did");
      h.querySelector("i").textContent = "✓";
      s.className = "fs-sr";
      s.textContent = "Done";
      h.append(s);
      f.remove();
      var k = ls.filter(function (x) {
        return x.classList.contains("did");
      }).length;
      all(document, ".lprog-bar i").forEach(function (b, i) {
        b.classList.toggle("on", ls[i].classList.contains("did"));
      });
      document.querySelector(".lprog > span:last-child").textContent = k + " of " + ls.length + " done";
      ls.forEach(function (x) {
        var b = x.querySelector("form.actrow b"),
          q = b && left(x);
        if (b) b.textContent = q ? "Next: " + name(q) : "That's the last one";
      });
      d.open = false;
      if (n) {
        n.open = true;
        wnUp(n.firstElementChild, y);
        n.firstElementChild.focus({ preventScroll: true });
      } else {
        document.querySelector(".learn > .sub").textContent = document.querySelector(".learn").dataset.all;
        scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
      }
      history.replaceState(null, "", location.pathname + location.search + (n ? "#" + n.id : ""));
      if (note) say(1);
      save.to = f.getAttribute("action");
      ids.push(d.id);
      save();
    });
  });
})();
`;
