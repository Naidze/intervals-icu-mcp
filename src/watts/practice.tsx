// Practice on the Learn page (learn.tsx): the rider's last workout with questions about it, situations to choose for,
// a week to build and zones to guess. Everything runs on the page; nothing the rider tries or answers is sent or kept.

import type { Child } from "../jsx.js";
import type { Day, Env, Plan } from "../types.js";
import { getRideTrace } from "./daily.js";
import { movingRide } from "./graph.js";
import { modelById, modelZones } from "./hrmodels.js";
import {
  IF,
  Questions,
  UNIT,
  byOf,
  threshold,
  tssOf,
  zoneList,
  type By,
  type Kind,
  type Question,
  type Sport,
  type Zone,
} from "./learntry.js";
import { allSessions } from "./planweeks.js";
import { fmtPace, sportOf } from "./sport.js";
import { workoutById } from "./workouts.js";

// ---------- the rider's last workout ----------

/** A finished workout as the questions need it. ex: made up, for riders who haven't done one yet. */
export interface Lately {
  name: string;
  date: Day | null;
  trace: any;
  ex?: boolean;
}
/** The last finished workout of the plan in this sport that has a line to show, or null. Reads at most three. */
export async function lastDone(env: Env, plan: Plan | null, sport: Sport): Promise<Lately | null> {
  if (!plan) return null;
  const done = allSessions(plan)
    .filter((s) => s.status === "done" && sportOf(workoutById(s.workoutId)) === sport)
    .sort((a, b) => b.date.localeCompare(a.date));
  for (const s of done.slice(0, 3)) {
    const trace: any = await getRideTrace(env, s.date);
    if (Math.max(trace?.w?.length || 0, trace?.h?.length || 0, trace?.v?.length || 0) >= 40)
      return { name: workoutById(s.workoutId)!.name, date: s.date, trace };
  }
  return null;
}

// Example numbers for riders whose own aren't known yet.
const EXAMPLE = { ftp: 200, lthr: 160, max: 186, pace: 3.03 };
/** An hour with three hard blocks, ridden or run at the rider's own thresholds when there are any. */
function example(sport: Sport, by: By, now: number): Lately {
  const parts = [
    [600, 0.55, 0.78],
    [480, 0.96, 0.98],
    [240, 0.5, 0.82],
    [480, 0.96, 1],
    [240, 0.5, 0.84],
    [480, 0.96, 1.01],
    [600, 0.5, 0.76],
  ];
  const out: number[] = [],
    h: number[] = [];
  let beat = 0.6;
  parts.forEach(([secs, power, heart]) => {
    for (let k = 0; k < secs / 30; k++) {
      const i = out.length;
      beat += (heart - beat) * 0.3;
      // The run's easy parts are closer to its hard ones than the ride's.
      out.push(
        (sport === "run" ? 0.6 + 0.42 * power : power) * (1 + 0.03 * Math.sin(i * 2.1) + 0.02 * Math.sin(i * 0.7)),
      );
      h.push(beat);
    }
  });
  const scale = (a: number[], x: number) => a.map((v) => v * x);
  const trace =
    by === "hr"
      ? { step: 30, h: scale(h, now).map(Math.round) }
      : by === "pace"
        ? { step: 30, v: scale(out, now) }
        : { step: 30, ftp: now, w: scale(out, now).map(Math.round) };
  return { name: "Threshold, 3 × 8 min", date: null, trace, ex: true };
}

const mean = (a: number[]) => a.reduce((t, v) => t + v, 0) / a.length;
interface Part {
  at: number;
  v: number;
}
/** Three parts of the workout that don't overlap, in order: the hardest one and two easier. Null when it was much the same all the way. */
function threeParts(line: number[], len: number, by: By): Part[] | null {
  const all: Part[] = [];
  for (let at = 0; at + len <= line.length; at++) all.push({ at, v: mean(line.slice(at, at + len)) });
  const apart = (a: Part, b: Part) => Math.abs(a.at - b.at) >= len + 2;
  const top = all.reduce((m, p) => (p.v > m.v ? p : m));
  let rest = all.filter((p) => apart(p, top));
  if (!rest.length) return null;
  const low = rest.reduce((m, p) => (p.v < m.v ? p : m)),
    mid = (top.v + low.v) / 2;
  rest = rest.filter((p) => apart(p, low));
  if (!rest.length) return null;
  const other = rest.reduce((m, p) => (Math.abs(p.v - mid) < Math.abs(m.v - mid) ? p : m));
  return top.v >= other.v * { power: 1.1, hr: 1.04, pace: 1.05 }[by]
    ? [top, low, other].sort((a, b) => a.at - b.at)
    : null;
}

/** What the last workout is asked about, from its own numbers. */
export function lately(sport: Sport, thr: any, last: Lately | null) {
  let by = byOf(sport, thr),
    t = threshold(sport, thr);
  const has = (x: any) => x?.length >= 40;
  const trace: any = last && movingRide(last.trace);
  const line = (tr: any): number[] | null => (by === "power" ? tr?.w : by === "hr" ? tr?.h : tr?.v) || null;
  // The zones of that day: the FTP it was ridden with.
  if (by === "power" && trace?.ftp) thr = { ...thr, ftp: trace.ftp };
  const own = t.own && has(line(trace));
  if (!t.own) {
    const hr = {
      max: modelZones(
        modelById("5")!,
        sport === "run"
          ? { runLthr: EXAMPLE.lthr, runMax: EXAMPLE.max }
          : { rideLthr: EXAMPLE.lthr, rideMax: EXAMPLE.max },
        sport,
      )!,
    };
    thr =
      by === "hr"
        ? { ...thr, lthr: EXAMPLE.lthr, rideLthr: EXAMPLE.lthr, hrZones: hr, rideHr: hr }
        : by === "pace"
          ? { ...thr, pace: EXAMPLE.pace }
          : { ...thr, ftp: EXAMPLE.ftp };
  }
  t = threshold(sport, thr);
  const now = by === "pace" ? thr.pace : t.now;
  const w = own ? { ...last!, trace } : example(sport, by, now);
  const v = line(w.trace)!.map((x) => x || 0),
    zones = zoneList(sport, thr);
  const show = (x: number) => (by === "pace" ? `${fmtPace(1000 / x)} /km` : Math.round(x) + UNIT[by]);
  const zoneOf = (x: number) => {
    const i = t.tops.findIndex(
      (top) => top == null || (by === "pace" ? x <= top * now : Math.round(x) <= Math.round(top * now)),
    );
    return i < 0 ? zones.length - 1 : i;
  };
  const len = Math.max(8, Math.round(v.length * 0.08)),
    parts = threeParts(v, len, by),
    L = "ABC";
  const you = w.ex && !t.own ? "" : " for you",
    qs: Question[] = [];
  const zoneName = (i: number) => `Z${i + 1}, ${zones[i].name}`;
  // Three zones that lie together, the right one first.
  const near = (i: number) => {
    const from = Math.max(0, Math.min(zones.length - 3, i - 1)),
      three = [from, from + 1, from + 2];
    return {
      three: [i, ...three.filter((x) => x !== i)],
      order: three.map((x) => (x === i ? 0 : three.filter((y) => y !== i).indexOf(x) + 1)),
    };
  };
  if (parts) {
    const top = parts.reduce((m, p) => (p.v > m.v ? p : m)),
      k = parts.indexOf(top),
      other = [0, 1, 2].filter((i) => i !== k);
    const what = { power: "power", hr: "heart rate", pace: "pace" }[by];
    qs.push({
      q: "Which of the three parts was the hardest?",
      a: [
        [
          `Part ${L[k]}`,
          `${show(top.v)} on average, the ${by === "pace" ? "fastest" : "highest"} ${what} of the three.`,
        ],
        ...other.map((i): [string, string] => [
          `Part ${L[i]}`,
          `That was ${show(parts[i].v)} on average. Part ${L[k]} was ${show(top.v)}.`,
        ]),
      ],
      order: [0, 1, 2].map((i) => (i === k ? 0 : other.indexOf(i) + 1)),
    });
    const z = zoneOf(top.v),
      n = near(z);
    qs.push({
      q: `Part ${L[k]} was ${show(top.v)} on average. Which zone is that${you}?`,
      a: n.three.map((i): [string, string] => [
        zoneName(i),
        i === z
          ? `Z${i + 1} is ${zones[i].range}${you}. ${zones[i].feel}`
          : `Z${i + 1} is ${zones[i].range}${you}. ${show(top.v)} is in Z${z + 1}.`,
      ]),
      order: n.order,
    });
  }
  // How the heart kept up, where the debrief has it. In watts, so not for rides by heart rate.
  const heart = by === "power" && !w.ex ? heartQuestion(w.trace.d) : null;
  if (heart) qs.push(heart);
  if (qs.length < 3) {
    const mins = zones.map((_, i) => (v.filter((x) => x > 0 && zoneOf(x) === i).length * w.trace.step) / 60);
    const z = mins.indexOf(Math.max(...mins)),
      n = near(z),
      m = (i: number) => (mins[i] < 1 ? "less than a minute" : `about ${Math.round(mins[i])} min`);
    qs.push({
      q: `Which zone ${w.ex ? "has" : "did you spend"} the most time${w.ex ? "" : " in"}?`,
      a: n.three.map((i): [string, string] => [
        zoneName(i),
        i === z
          ? `${m(i)[0].toUpperCase()}${m(i).slice(1)}. ${zones[i].trains}`
          : `That was ${m(i)}. Z${z + 1} had ${m(z)}.`,
      ]),
      order: n.order,
    });
  }
  return { w, by, v, parts, len, now, show, qs };
}
function heartQuestion(d: any): Question | null {
  if (d?.kind === "reps" && d.reps?.length > 1) {
    const a = d.reps[0],
      b = d.reps.at(-1);
    if (!a.hr || !b.hr || Math.abs(b.power / a.power - 1) > 0.04) return null;
    const q = `First block: ${a.power} W at ${a.hr} bpm. Last block: ${b.power} W at ${b.hr} bpm.`;
    return b.hr - a.hr >= 5
      ? {
          q: `${q} What happened?`,
          a: [
            [
              "The work was piling up",
              "About the same watts cost more heartbeats. That's normal late in a hard set, and drinking between the blocks helps.",
            ],
            [
              "You got fitter on the way",
              "That takes weeks. Here your body had to work more for about the same watts.",
            ],
            [
              "The last block was harder",
              "The watts were about the same. Your body had to work more for them because it was tired.",
            ],
          ],
          order: [1, 0, 2],
        }
      : {
          q: `${q} What does that say?`,
          a: [
            [
              "You had it under control",
              "About the same watts for about the same heartbeats, to the end. That's how this workout should look.",
            ],
            [
              "You should have gone all-out",
              "Then the last blocks would have fallen apart. Even is what you want here.",
            ],
            [
              "Your heart rate strap is wrong",
              "It's a good sign: your heart hardly had to work more as the blocks went by.",
            ],
          ],
          order: [1, 2, 0],
        };
  }
  if (d?.kind === "steady" && d.drift != null)
    return d.drift >= 5
      ? {
          q: `In the second half, the same power cost ${d.drift.toFixed(1)}% more heartbeats. Why?`,
          a: [
            [
              "You were getting tired, warm or thirsty",
              "All three do it. Eating and drinking early helps, and so does more easy riding over the weeks.",
            ],
            [
              "You were getting fitter",
              "That takes weeks, and then you need fewer heartbeats for the same power, not more.",
            ],
            ["You were riding much harder", "The power was about the same in both halves."],
          ],
          order: [1, 0, 2],
        }
      : {
          q: "Your heart rate hardly rose in the second half for the same power. What does that say?",
          a: [
            [
              "You have good endurance at this effort",
              "Your heart could keep this up without working harder and harder.",
            ],
            ["It was too easy to help", "Easy, steady rides like this are where endurance comes from."],
            ["You should ride it faster next time", "Easy days stay easy. Ride longer first, if you want more."],
          ],
          order: [1, 0, 2],
        };
  return null;
}

const dayText = (d: Day) =>
  new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
const clock = (secs: number) =>
  secs >= 3600 ? `${Math.floor(secs / 3600)} h ${Math.round((secs % 3600) / 60)} min` : `${Math.round(secs / 60)} min`;
/** The last workout as it's drawn: `of` puts a value between the bottom (0) and the top (1). */
export function lastGraph(sport: Sport, thr: any, last: Lately | null) {
  const { w, by, v, parts, len, now, show, qs } = lately(sport, thr, last),
    word = sport === "run" ? "run" : "ride",
    t = threshold(sport, thr);
  const hi = Math.max(now, ...v) * 1.04,
    lo = by === "power" ? 0 : Math.min(...v.filter((x) => x > 0)) * 0.94;
  return {
    v,
    parts,
    len,
    now,
    qs,
    w,
    of: (x: number) => (Math.max(lo, x) - lo) / (hi - lo),
    text: w.ex
      ? `An example ${word}${t.own ? " with your numbers" : ""}. Your own shows up here once you've finished one from your plan.`
      : `Your last ${word} from the plan.`,
    tag: w.date ? dayText(w.date) : "Example",
    label: `${{ power: "Power", hr: "Heart rate", pace: "Pace" }[by]} through the ${word}`,
    foot: [
      "0",
      `Dashed: ${t.name === "FTP" ? "FTP" : t.name.toLowerCase()}, ${show(now)}`,
      clock(v.length * w.trace.step),
    ],
  };
}
function LastTry({ base, sport, thr, last }: PracticeProps) {
  const { w, v, parts, len, now, qs, of, text, tag, label, foot } = lastGraph(sport, thr, last);
  const W = 320,
    H = 110;
  const y = (x: number) => (H - of(x) * H).toFixed(1),
    x = (i: number) => ((i / (v.length - 1)) * W).toFixed(1);
  const path = v.map((p, i) => `${x(i)} ${y(p)}`).join("L"),
    pc = (i: number) => ((i / v.length) * 100).toFixed(1);
  return (
    <>
      <p>
        {text} {w.ex ? null : <a href={`${base}/day/${w.date}`}>Open it</a>}
      </p>
      <div class="try">
        <small class="trytag">{tag}</small>
        <b class="tryq">{w.name}</b>
        <div class="lgraph" role="img" aria-label={label}>
          {(parts || []).map((p, i) => (
            <span style={`left:${pc(p.at)}%;width:${pc(len)}%`}>{"ABC"[i]}</span>
          ))}
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
            <path class="fill" d={`M0 ${H}L${path}L${W} ${H}Z`} />
            <path d={`M${path}`} />
            <line x1="0" x2={W} y1={y(now)} y2={y(now)} />
          </svg>
        </div>
        <div class="ends" aria-hidden="true">
          {foot.map((x) => (
            <span>{x}</span>
          ))}
        </div>
      </div>
      <Questions qs={qs} />
    </>
  );
}

// ---------- pick the workout ----------

type Choice = "Easy" | "Hard" | "Rest";
const CHOICES: Choice[] = ["Easy", "Hard", "Rest"];
const SITUATIONS: { facts: string; q: string; best: Choice; say: Record<Choice, string> }[] = [
  {
    facts: "It's Wednesday. You slept badly, and you race on Saturday. The plan says hard intervals.",
    q: "What do you do today?",
    best: "Easy",
    say: {
      Easy: "Nothing you do now makes you fitter by Saturday, but you can still get tired. Easy keeps your legs moving.",
      Hard: "You'd bring the tiredness to the race, and it can't make you fitter by Saturday.",
      Rest: "Not a bad choice, but a short easy one keeps your legs awake for the race.",
    },
  },
  {
    facts: "Two easy days are behind you, you slept well and your legs feel good. The plan says hard intervals.",
    q: "What do you do today?",
    best: "Hard",
    say: {
      Easy: "You could, but you're rested, and this is the day hard work pays off most.",
      Hard: "Rested and ready: that's what the easy days were for.",
      Rest: "You've already recovered. Another day off gives you nothing extra.",
    },
  },
  {
    facts: "You have a sore throat and a fever. The plan says an easy hour.",
    q: "What do you do today?",
    best: "Rest",
    say: {
      Easy: "Not with a fever, not even easy. Your body needs everything it has to get well.",
      Hard: "Training hard with a fever can be dangerous. Rest until it's gone.",
      Rest: "Never train with a fever. A few days off cost you almost no fitness.",
    },
  },
  {
    facts: "Work got in the way and you missed two workouts. It's Sunday, and the plan says an easy one.",
    q: "What do you do today?",
    best: "Easy",
    say: {
      Easy: "Go on with the plan. Missed workouts are gone, and two of them don't change much.",
      Hard: "Squeezing it all into one day only makes next week harder.",
      Rest: "You've had rest this week already. An easy one gets you going again.",
    },
  },
  {
    facts:
      "Third morning in a row with low readiness. Your legs are heavy and you slept five hours. The plan says easy.",
    q: "What do you do today?",
    best: "Rest",
    say: {
      Easy: "One bad morning, fine. After three, your body is asking for a day off.",
      Hard: "You'd dig the hole deeper. Hard days need fresh legs.",
      Rest: "Three in a row is a clear sign. A day off now saves you a week later.",
    },
  },
  {
    facts: "You race tomorrow, and today you feel great.",
    q: "What do you do today?",
    best: "Easy",
    say: {
      Easy: "Short and easy, with a few quick seconds in it if you like. Save the rest for tomorrow.",
      Hard: "Feeling great is the point. Use it tomorrow.",
      Rest: "Fine too, but many feel sluggish after a full day off. Short and easy is the usual choice.",
    },
  },
  {
    facts: "The plan says hard intervals. You slept well and your legs are fine, but you're nervous about it.",
    q: "What do you do today?",
    best: "Hard",
    say: {
      Easy: "Nerves aren't tiredness. Your body is ready, so start calmly and see how the first block goes.",
      Hard: "Your body is ready. Start calmly, and you can always stop after a block or two.",
      Rest: "You're rested already. Being a bit nervous before a hard day is normal.",
    },
  },
  {
    facts: "Your knee started to hurt yesterday, a sharp pain, and it's still there.",
    q: "What do you do today?",
    best: "Rest",
    say: {
      Easy: "Not on a sharp pain. Easy or not, you use the same knee.",
      Hard: "Sore muscles are one thing. Sharp pain in a joint means stop.",
      Rest: "Sharp pain in a joint means stop. If it doesn't get better in a few days, have it looked at.",
    },
  },
];
export const situations = (): Question[] =>
  SITUATIONS.map((s) => ({
    facts: s.facts,
    q: s.q,
    a: [s.best, ...CHOICES.filter((c) => c !== s.best)].map((c): [string, string] => [c, s.say[c]]),
    order: CHOICES.map((c) => (c === s.best ? 0 : CHOICES.filter((x) => x !== s.best).indexOf(c) + 1)),
  }));

// ---------- build a week ----------

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const LEVELS = ["rest", "easy", "hard"];
export const START_WEEK = [2, 2, 2, 1, 1, 1, 1];
// Where the week starts: fitness and tiredness both at 35, an example. A hard day is an hour with intervals.
export const START_FIT = 35;
export const weekTss = (sport: Sport) => [0, tssOf(60, IF[sport][0]), tssOf(60, sport === "run" ? 0.91 : 0.87)];
export const WEEK_TITLE = "Turn this into a good week. Tap a day to change it.",
  WEEK_NOTE = `Tiredness comes and goes in days, fitness takes weeks. An example that starts at ${START_FIT}, with an hour each day.`;
function WeekTry({ sport }: PracticeProps) {
  const tss = weekTss(sport);
  return (
    <div class="try" data-prac="week" data-d={JSON.stringify({ tss, fit: START_FIT })}>
      <small class="trytag">Try it</small>
      <b class="tryq">{WEEK_TITLE}</b>
      <div class="bweek">
        {DAYS.map((d, i) => (
          <button type="button" data-l={START_WEEK[i]} aria-label={`${d}: ${LEVELS[START_WEEK[i]]}`}>
            <span aria-hidden="true">
              <i></i>
            </span>
            <b aria-hidden="true">{LEVELS[START_WEEK[i]]}</b>
            <small aria-hidden="true">{d}</small>
          </button>
        ))}
      </div>
      <p class="tryout" data-out aria-live="polite"></p>
      <svg viewBox="0 0 280 72" role="img" aria-label="Fitness and tiredness through the week">
        <path class="tired" d="" />
        <path class="fit" d="" />
      </svg>
      <dl class="bstats">
        <div>
          <dt class="fit">Fitness</dt>
          <dd data-fit></dd>
        </div>
        <div>
          <dt class="tired">Tiredness</dt>
          <dd data-tired></dd>
        </div>
        <div>
          <dt>Week's TSS</dt>
          <dd data-tss></dd>
        </div>
      </dl>
      <p class="note">{WEEK_NOTE}</p>
    </div>
  );
}

// ---------- guess the zone ----------

// What an effort in each kind of zone is like; each has to fit that zone and none beside it.
export const CLUES: Record<Kind, string[]> = {
  rest: [
    "It feels like a walk in the park. You could go on all day.",
    "Your legs are only spinning off yesterday's hard workout.",
    "Between two hard blocks, you let your breathing calm right down.",
  ],
  easy: [
    "You tell a friend a long story, in full sentences, and you know you're training.",
    "This is where most of your training time goes.",
    "Two hours of this, and you still feel fine.",
  ],
  steady: [
    "It takes some focus, and you talk in short sentences.",
    "It's too hard for an easy day, but you aren't fighting for breath.",
  ],
  fairly: [
    "It takes some focus, and you talk in short sentences at most.",
    "It's too hard for an easy day, but you can still say something.",
  ],
  hard: [
    "You can say a few words at a time, no more.",
    "It's hard, right around what you could just hold for an hour.",
  ],
  over: ["One word or two is all you get out. It's just more than you could hold for an hour."],
  very: [
    "You can't talk at all. Three minutes of this, then you need a rest.",
    "Your breathing is as fast as it goes, and you count down the minutes.",
  ],
  toughest: ["You can say a few words, or nothing at all.", "Three minutes of this, then you need a rest."],
  allout: ["A short, steep hill, as hard as you can for one minute."],
  sprint: ["Everything you have, for ten seconds.", "You race a friend to the next road sign."],
  max: ["The last seconds of an all-out finish. Your heart can't go any faster."],
};
function GuessTry({ zones }: PracticeProps) {
  const qs = zones.flatMap((z, i) => CLUES[z.kind].map((c) => [c, i]));
  const first = qs.find(([, i]) => i === 1)!;
  return (
    <div
      class="try"
      data-prac="guess"
      data-d={JSON.stringify({ qs, z: zones.map((z, i) => [`Z${i + 1}, ${z.name}`, z.feel]) })}
    >
      <small class="trytag">Which zone is this?</small>
      <p class="bubble" data-q aria-live="polite">
        {first[0]}
      </p>
      <div class="zbars">
        {zones.map((z, i) => (
          <button
            type="button"
            class={`z${z.c}`}
            data-k={i}
            aria-pressed="false"
            aria-label={`Zone ${i + 1}, ${z.name}`}
          >
            <i style={`height:${Math.round(34 + (66 * i) / (zones.length - 1))}%`}>Z{i + 1}</i>
          </button>
        ))}
      </div>
      <p class="tryout" data-out role="status">
        Tap the zone it fits.
      </p>
      <button type="button" class="ghost small" data-new>
        Another one
      </button>
    </div>
  );
}

// ---------- the section ----------

export interface PracticeProps {
  base: string;
  sport: Sport;
  thr: any;
  zones: Zone[];
  last: Lately | null;
}
export const PRACTICE_ICON: Record<string, string> = {
  last: "M1 8h3l2-5 3 10 2-5h4",
  pick: "M8 14V8M8 8L3 3M8 8l5-5M3 6V3h3M10 3h3v3",
  week: "M3 13V8M8 13V3M13 13v-3",
  guess: "M5.5 6a2.5 2.5 0 1 1 3.6 2.2C8.300 8.700 8 9 8 10M8 13v.01",
};
export const PRACTICE = {
  title: "Practice",
  text: "As often as you like. Nothing here is saved or changes your plan.",
  last: (sport: Sport) => `Read your last ${sport === "run" ? "run" : "ride"}`,
  pick: "Pick the workout",
  week: "Build a week",
  guess: "Guess the zone",
};
/** The section. */
export function Practice(p: PracticeProps) {
  const rows: [string, string, Child][] = [
    ["last", PRACTICE.last(p.sport), <LastTry {...p} />],
    ["pick", PRACTICE.pick, <Questions qs={situations()} name="Situation" class="picks" />],
    ["week", PRACTICE.week, <WeekTry {...p} />],
    ["guess", PRACTICE.guess, <GuessTry {...p} />],
  ];
  return (
    <section id="practice">
      <h2>{PRACTICE.title}</h2>
      <p class="note">{PRACTICE.text}</p>
      {rows.map(([id, title, body]) => (
        <details class="lsn prac" id={"p-" + id} name="lesson">
          <summary>
            <i aria-hidden="true">
              <svg viewBox="0 0 16 16">
                <path d={PRACTICE_ICON[id]} />
              </svg>
            </i>
            <b>{title}</b>
          </summary>
          <div class="lsn-in">{body}</div>
        </details>
      ))}
    </section>
  );
}

export const PRACTICE_JS = `
(function () {
  function all(e, s) {
    return Array.prototype.slice.call(e.querySelectorAll(s));
  }
  function say(o, c, a, b) {
    o.innerHTML = "<b></b> ";
    o.firstChild.className = c;
    o.firstChild.textContent = a;
    o.appendChild(document.createTextNode(b));
  }
  all(document, '[data-prac="guess"]').forEach(function (t) {
    var d = JSON.parse(t.dataset.d),
      bs = all(t, "[data-k]"),
      q = t.querySelector("[data-q]"),
      o = t.querySelector("[data-out]"),
      bag = [],
      now;
    function next() {
      if (!bag.length)
        bag = d.qs
          .filter(function (x) {
            return x !== now;
          })
          .map(function (x) {
            return [Math.random(), x];
          })
          .sort(function (a, b) {
            return a[0] - b[0];
          })
          .map(function (x) {
            return x[1];
          });
      now = bag.pop();
      q.textContent = now[0];
      o.textContent = "Tap the zone it fits.";
      bs.forEach(function (b) {
        b.setAttribute("aria-pressed", "false");
        b.classList.remove("miss");
      });
    }
    bs.forEach(function (b) {
      b.onclick = function () {
        var k = +b.dataset.k,
          z = now[1];
        bs.forEach(function (x) {
          x.setAttribute("aria-pressed", String(+x.dataset.k === z));
          x.classList.toggle("miss", x === b && k !== z);
        });
        if (k === z) say(o, "ok", "Right.", "It's " + d.z[z][0] + ". " + d.z[z][1]);
        else
          say(
            o,
            "no",
            "A bit " + (k < z ? "harder" : "easier") + " than that.",
            "It's " + d.z[z][0] + ". " + d.z[z][1],
          );
      };
    });
    t.querySelector("[data-new]").onclick = next;
    next();
  });
  all(document, '[data-prac="week"]').forEach(function (t) {
    var d = JSON.parse(t.dataset.d),
      bs = all(t, "[data-l]"),
      names = bs.map(function (b) {
        return b.getAttribute("aria-label").split(":")[0];
      }),
      L = ["rest", "easy", "hard"];
    function draw() {
      var l = bs.map(function (b) {
          return +b.dataset.l;
        }),
        n = function (k) {
          return l.filter(function (x) {
            return x === k;
          }).length;
        },
        f = d.fit,
        a = d.fit,
        F = [f],
        A = [a],
        sum = 0;
      l.forEach(function (k) {
        var x = d.tss[k];
        sum += x;
        f += (x - f) / 42;
        a += (x - a) / 7;
        F.push(f);
        A.push(a);
      });
      var close = l.some(function (x, i) {
          return x === 2 && l[i + 1] === 2;
        }),
        h = n(2),
        e = n(1),
        r = n(0);
      var m =
        r === 7
          ? ["", "A week off", "You lose a little fitness. Now and then that does no harm."]
          : close
            ? [
                "no",
                "Hard days too close together",
                "You'd still be tired for the second one. Put an easy or a rest day between them.",
              ]
            : h > 3
              ? ["no", "Too many hard days", "Two or three are enough, also for good riders."]
              : !r
                ? ["no", "No day off", "Give the week's work a day to pay off."]
                : !h
                  ? ["ok", "An easy week", "Good when you're new or tired. A hard day or two makes you faster."]
                  : e < 2
                    ? ["", "Room for more", "Easy days build endurance without tiring you much."]
                    : ["ok", "A good week", "Hard days with easy ones and rest between them."];
      say(t.querySelector("[data-out]"), m[0], m[1] + ".", m[2]);
      function p(y) {
        return (
          "M" +
          y
            .map(function (v, i) {
              return (
                Math.round((i * 276) / 7 + 2) + " " + (69 - ((Math.max(12, Math.min(62, v)) - 12) / 50) * 66).toFixed(1)
              );
            })
            .join("L")
        );
      }
      t.querySelector("path.fit").setAttribute("d", p(F));
      t.querySelector("path.tired").setAttribute("d", p(A));
      t.querySelector("[data-fit]").textContent = Math.round(F[0]) + " to " + Math.round(f);
      t.querySelector("[data-tired]").textContent = Math.round(A[0]) + " to " + Math.round(a);
      t.querySelector("[data-tss]").textContent = Math.round(sum);
      t.dataset.end = m[0];
    }
    bs.forEach(function (b, i) {
      b.onclick = function () {
        var k = (+b.dataset.l + 2) % 3;
        b.dataset.l = k;
        b.querySelector("b").textContent = L[k];
        b.setAttribute("aria-label", names[i] + ": " + L[k]);
        draw();
      };
    });
    draw();
  });
})();
`;
