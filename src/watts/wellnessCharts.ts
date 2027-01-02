import type { LearnPart } from "./apptypes.js";
import { readiness } from "./adapt.js";
import { addDays } from "../util.js";
import { readinessV2, weights } from "./readiness-v2.js";
import { recoveryDemand } from "./recovery.js";
import { sleepDebt } from "./sleep-debt.js";

type Chart = Extract<LearnPart, { kind: "wellness" }>;
type Scene = Chart["scenes"][number];
const week = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
// Each column has a 44-unit hit area on a 308 × 140 plot.
const x = (i: number) => 22 + 44 * i;
const path = (ys: number[]) =>
  ys.map((v, i) => (i ? "L" : "M") + x(i) + " " + v).join("");
const rect = (left: number, top: number, w: number, h: number) =>
  `M${left} ${top}h${w}v${h}h-${w}Z`;

const hm = (m: number) =>
  [m >= 60 && Math.floor(m / 60) + " h", m % 60 && (m % 60) + " min"].filter(Boolean).join(" ") || "0 h";

// Seven gaps between beats, one second on average in both.
function beats(strained: boolean): Scene {
  const gaps = strained
    ? [1000, 1010, 995, 1005, 990, 1010, 990]
    : [960, 1010, 1050, 1030, 970, 940, 1040];
  const steps = gaps.slice(1).map((g, i) => g - gaps[i]);
  const rmssd = Math.round(Math.sqrt(steps.reduce((t, d) => t + d * d, 0) / steps.length));
  const y = (ms: number) => 70 - (ms - 1000) * 0.6;
  return {
    ticks: [1100, 1000, 900],
    name: strained ? "Under strain" : "Relaxed",
    legend: `60 bpm · HRV ${rmssd} ms`,
    layers: [{ d: path(gaps.map(y)), color: "accent" }],
    points: gaps.map((g, i) => ({
      label: String(i + 1),
      y: y(g),
      value: g + " ms",
      detail: i ? `${Math.abs(steps[i - 1])} ms ${steps[i - 1] < 0 ? "shorter" : "longer"}` : "First gap",
      note: strained
        ? "Nearly even gaps. The heart still beats 60 times a minute, but HRV is low."
        : "The gaps grow and shrink with each breath. Same 60 beats a minute, much higher HRV.",
    })),
  };
}

function debt(catchUp: boolean): Scene {
  const hours = catchUp ? [7, 6.5, 7, 6.5, 8.5, 9, 9] : [7, 6.5, 7, 6.5, 7, 7.5, 7];
  const nights = hours.map((h, i) => ({ d: addDays("2000-01-03", i), secs: h * 3600 }));
  const y = (h: number) => 130 - 12 * h;
  return {
    ticks: [10, 5, 0],
    name: catchUp ? "Catching up" : "Always a bit short",
    legend: "bars: hours slept, line: 8 h needed",
    layers: [
      { d: hours.map((h, i) => rect(x(i) - 12, y(h), 24, 12 * h)).join(""), color: "accent", fill: true, opacity: 0.55 },
      { d: `M0 ${y(8)}H308`, color: "warm" },
    ],
    points: hours.map((h, i) => {
      // One night alone has no balance yet in the app.
      const owed = sleepDebt(nights.slice(0, i + 1), nights[i].d)?.minutes ?? Math.max(0, 480 - h * 60);
      const diff = h * 60 - 480;
      return {
        label: week[i],
        value: hm(h * 60),
        detail: "Debt " + hm(owed),
        note:
          (diff < 0 ? `${hm(-diff)} short of 8 hours.` : `${hm(diff)} more than needed, which pays some back.`) +
          (i < 6
            ? " Tap the next nights and watch the debt."
            : catchUp
              ? " Three longer nights won back part of the week."
              : " No night looked terrible, and still most of a night is missing."),
      };
    }),
  };
}

const workouts: [name: string, hours: number, load: number, intensity: number][] = [
  ["Easy hour", 1, 42, 65],
  ["Intervals", 1.25, 100, 90],
  ["Long day", 4, 196, 70],
];
function recovery([name, hours, load, intensity]: (typeof workouts)[number]): Scene {
  const end = Date.parse("2000-01-01T12:00:00Z"), secs = hours * 3600;
  const workout = {
    start_date_local: new Date(end - secs * 1000).toISOString().slice(0, 19),
    moving_time: secs,
    icu_training_load: load,
    icu_intensity: intensity,
  };
  const after = [0, 8, 16, 24, 36, 48, 60];
  const left = after.map((h) => Math.round(recoveryDemand([workout], end + h * 3600e3) ?? 0));
  const ys = left.map((h) => 130 - (h * 120) / 72);
  return {
    ticks: [72, 36, 0],
    name,
    legend: `${hm(hours * 60)}, load ${load} · hours left`,
    layers: [{ d: path(ys), color: "accent" }],
    points: after.map((h, i) => ({
      label: h ? h + "h" : "End",
      y: ys[i],
      value: left[i] ? left[i] + " h left" : "Recovered",
      detail: h ? h + " h later" : "Just finished",
      note: !left[i]
        ? "The clock has run out. If you feel good too, you’re ready for a hard session."
        : left[i] >= 16
          ? "Still recovering. Rest or something easy fits here."
          : "Nearly there. Easy work is fine, and a hard session can come soon.",
    })),
  };
}

// Three mornings through the real calculation. What each part can add is drawn pale, what it adds in full colour.
const morning = (short: boolean, tired: boolean) => {
  const date = "2000-01-10", night = (i: number, h: number, score: number) => ({ d: addDays(date, -i), secs: h * 3600, score });
  const last = short ? { h: 5.5, score: 55, hrv: 46, wake: 48, recharge: 32, stress: 27 } : { h: 8, score: 88, hrv: 62, wake: 88, recharge: 65, stress: 14 };
  const start = (d: number) => addDays(date, -d) + "T17:00:00";
  return readinessV2(
    {
      date,
      sleep: { lastNight: true, score: last.score, nights: [night(0, last.h, last.score), ...[1, 2, 3, 4, 5, 6].map((i) => night(i, 7.75, 82))] },
      hrv: { d: date, last: last.hrv, week: 59, lo: 52, hi: 70 },
      recoveryNights: [{ day: date, wake: last.wake, recharge: last.recharge, stress: last.stress }],
      stress: { days: [1, 2, 3].map((i) => [addDays(date, -i), tired ? 36 : 27, 0]) },
    },
    tired ? { ctl: 50, atl: 78 } : { ctl: 50, atl: 54 },
    tired
      ? [{ start_date_local: start(1), moving_time: 5400, icu_training_load: 120, icu_intensity: 90 }, { start_date_local: start(2), moving_time: 9000, icu_training_load: 150, icu_intensity: 78 }]
      : [{ start_date_local: start(1), moving_time: 3600, icu_training_load: 42, icu_intensity: 65 }],
  );
};
const PARTS: [key: keyof typeof weights, label: string, name: string, low: string, good: string][] = [
  ["sleep", "Night", "Last night", "The night was short and the sleep score low.", "A long night with a good sleep score."],
  ["history", "Week", "Recent sleep", "Short nights this week hold it back.", "The nights before were good too."],
  ["hrv", "HRV", "HRV", "Below the baseline, so it adds less.", "Inside the baseline."],
  ["battery", "Body", "Body Battery", "It recharged only part of the way.", "Nearly full on waking."],
  ["recovery", "Legs", "Workout recovery", "The last hard sessions haven’t worn off yet.", "Yesterday’s workout has nearly worn off."],
  ["load", "Load", "Training load", "Much more training than usual lately.", "About as much training as usual."],
  ["stress", "Stress", "Stress", "Several days with more stress.", "Calm days and a calm night."],
];
function parts(name: string, short: boolean, tired: boolean): Scene {
  const { score, parts: got } = morning(short, tired);
  const bar = (i: number, points: number) => rect(x(i) - 14, 130 - 6 * points, 28, 6 * points);
  const points = PARTS.map(([key]) => Math.round((weights[key] * got[key]!) / 100));
  return {
    ticks: [20, 10, 0],
    name,
    legend: `Readiness ${score}, ${score >= 65 ? "ready" : score >= 45 ? "take it easier" : "rest"}`,
    layers: [
      { d: PARTS.map(([key], i) => bar(i, weights[key])).join(""), color: "accent", fill: true, opacity: 0.2 },
      { d: points.map((p, i) => bar(i, p)).join(""), color: "accent", fill: true },
    ],
    points: PARTS.map(([key, label, detail, low, good], i) => ({
      label,
      value: `${points[i]} of ${weights[key]}`,
      detail,
      note: (got[key]! < 65 ? low : good) + (points[i] < weights[key] ? " The pale part is what it could still add." : " It adds all it can."),
    })),
  };
}

function pulse(hrv: boolean, alternate: boolean): Scene {
  const values = hrv
    ? alternate
      ? [66, 71, 68, 64, 59, 54, 50]
      : [49, 54, 47, 45, 51, 55, 50]
    : alternate
      ? [52, 53, 52, 56, 58, 59, 60]
      : [52, 51, 53, 59, 54, 52, 51];
  const [lo, hi] = hrv ? (alternate ? [61, 75] : [42, 56]) : [52, 52];
  const unit = hrv ? "ms" : "bpm";
  const y = (v: number) => (hrv ? 130 - (v - 40) * 3 : 130 - (v - 50) * 10);
  return {
    ticks: hrv ? [80, 60, 40] : [62, 56, 50],
    name: hrv
      ? alternate
        ? "Alex"
        : "Sam"
      : alternate
        ? "Steady rise"
        : "One spike",
    legend: hrv
      ? `Baseline · ${lo}–${hi} ms`
      : "Usual resting rate · 52 bpm",
    layers: [
      {
        d: rect(0, y(hi), 308, Math.max(2, y(lo) - y(hi))),
        color: "accent",
        opacity: hrv ? 0.16 : 0.45,
        fill: true,
      },
      { d: path(values.map(y)), color: "accent" },
    ],
    points: values.map((v, i) => {
      const delta = v - lo;
      const note = hrv
        ? delta < 0
          ? `${-delta} ms below the baseline. Check whether the dip lasts and how you feel.`
          : "Inside this athlete’s baseline. Switch athletes to compare Sunday’s 50 ms."
        : delta >= 4
          ? alternate && i >= 5
            ? "Several mornings above normal. Look for changes in sleep, stress or how you feel."
            : "At least 4 bpm up. Look at the following mornings before calling it a trend."
          : i > 3
            ? "Back near baseline. A single spike can pass quickly."
            : "Close to the usual rate. Watch what happens after Wednesday.";
      return {
        label: week[i],
        y: y(v),
        value: v + " " + unit,
        detail: hrv
          ? delta < 0
            ? "Below baseline"
            : "In baseline"
          : (delta > 0 ? "+" : "") + delta + " vs usual",
        note,
      };
    }),
  };
}

function sleep(broken: boolean): Scene {
  const awake = broken
    ? [10, 20, 5, 45, 0, 35, 5, 0]
    : [10, 0, 0, 5, 0, 0, 0, 0];
  const left = (i: number) => (308 / 8) * (i + 0.5) - 14;
  const total = 480 - awake.reduce((a, b) => a + b, 0);
  return {
    name: broken ? "Interrupted" : "Settled",
    legend: "Asleep · teal     Awake · orange",
    layers: [
      {
        d: awake.map((_, i) => rect(left(i), 10, 28, 120)).join(""),
        fill: true,
        color: "accent",
      },
      {
        d: awake.map((v, i) => rect(left(i), 10, 28, 2 * v)).join(""),
        fill: true,
        color: "warm",
      },
    ],
    points: awake.map((v, i) => ({
      label: ["11p", "12a", "1a", "2a", "3a", "4a", "5a", "6a"][i],
      value: hm(total),
      detail: "asleep in 8 h",
      note: `${v} min awake this hour. Across the night, ${480 - total} minutes awake left ${hm(total)} of sleep.`,
    })),
  };
}

function battery(busy: boolean): Scene {
  const levels = busy
    ? [25, 33, 45, 55, 42, 24, 16]
    : [25, 46, 71, 90, 78, 65, 48];
  const stress = busy
    ? [36, 31, 42, 45, 65, 82, 60]
    : [18, 12, 10, 16, 30, 42, 26];
  const ys = levels.map((v) => 130 - v * 1.2);
  return {
    ticks: [100, 50, 0],
    name: busy ? "Restless night" : "Restful night",
    legend: "Battery · line     Stress · bars",
    layers: [
      {
        d: stress
          .map((v, i) => rect(x(i) - 12, 130 - 1.2 * v, 24, 1.2 * v))
          .join(""),
        color: "warm",
        fill: true,
        opacity: 0.65,
      },
      { d: path(ys), color: "accent" },
    ],
    points: levels.map((v, i) => ({
      label: ["10p", "1a", "4a", "7a", "10a", "1p", "4p"][i],
      value: "Battery " + v,
      detail: "Stress " + stress[i],
      y: ys[i],
      note:
        i < 3
          ? `Up ${v - 25} points since bedtime. Compare the slopes through the night.`
          : i === 3
            ? `${v} on waking. That’s a gain of ${v - 25} points while you slept, and the level that counts for readiness.`
            : `Down ${levels[3] - v} since waking. Readiness still goes by the level at wake-up.`,
    })),
  };
}

function form(rest: boolean): Scene {
  const fitness = [46, 47, 48, 50, 50, 50, 50],
    fatigue = rest
      ? [52, 60, 68, 75, 61, 49, 40]
      : [52, 60, 68, 75, 78, 82, 85];
  const y = (v: number) => 190 - 2 * v;
  return {
    ticks: [90, 60, 30],
    name: rest ? "Ease off" : "Keep building",
    legend: "Fitness · teal     Fatigue · orange",
    layers: [
      { d: path(fitness.map(y)), color: "accent" },
      { d: path(fatigue.map(y)), color: "warm" },
    ],
    points: fitness.map((v, i) => ({
      label: week[i],
      value: "Form " + (v > fatigue[i] ? "+" : "") + (v - fatigue[i]),
      detail: v + " − " + fatigue[i],
      y: y(fatigue[i]),
      note:
        i < 4
          ? "Fatigue is climbing faster than fitness. Try changing the end of the week."
          : rest
            ? "Fatigue drops on lighter days while fitness holds steady. Watch where the lines cross."
            : "More hard days widen the gap. The wider it gets, the more it lowers readiness.",
    })),
  };
}

function score(mask: number): Scene {
  const short = !!(mask & 1),
    tired = !!(mask & 2),
    sore = !!(mask & 4);
  const result = readiness(
    [{ id: "2000-01-01", sleepSecs: (short ? 5 : 8) * 3600, soreness: sore ? 3 : 1 }],
    null,
    { feel: tired ? 2 : 3 },
  );
  const v = result.score;
  return {
    name: "Check-in",
    legend: "Rest below 45 · Easier 45–64 · Ready 65+",
    layers: [
      { d: rect(4, 55, 135, 30), color: "warm", fill: true },
      { d: rect(139, 55, 60, 30), color: "muted", fill: true, opacity: 0.45 },
      { d: rect(199, 55, 105, 30), color: "accent", fill: true },
      { d: `M${4 + 3 * v} 36v68`, color: "ink" },
    ],
    points: [
      {
        label: "Today",
        value: v + " / 100",
        detail: { rest: "Rest", ease: "Easier", go: "Ready" }[
          result.band as "rest" | "ease" | "go"
        ],
        note:
          "Limited data estimate from sleep and check-in. " +
          (mask
            ? "Remove a factor to see its effect."
            : "Add a factor to see how the plan changes."),
      },
    ],
  };
}

export function wellnessChart(id: string): Chart {
  const scenes: Record<string, [string, number, () => Scene[]]> = {
    recovery: ["Pick a workout, then follow the clock.", 2, () => workouts.map(recovery)],
    score: [
      "Three mornings. Tap each part to see what it adds.",
      0,
      () => [parts("Fresh", false, false), parts("Short night", true, false), parts("Hard week", false, true)],
    ],
  };
  if (scenes[id]) {
    const [title, at, make] = scenes[id];
    return { kind: "wellness", title, at, scenes: make() };
  }
  const defs: Record<string, [string, number, (alt: boolean) => Scene]> = {
    beats: ["Two hearts, both at 60 bpm. Tap the gaps between beats.", 2, beats],
    debt: ["Tap through the week. What does a little less each night add up to?", 6, debt],
    hrv: [
      "Tap a night. Who had a low Sunday at 50 ms?",
      6,
      (a) => pulse(true, a),
    ],
    rhr: ["Find the spike. Does it last?", 3, (a) => pulse(false, a)],
    sleep: ["Same bedtime, same alarm. Where did the sleep go?", 3, sleep],
    stress: ["Track stress and energy from bedtime to afternoon.", 3, battery],
    form: [
      "Change the last three days. When does fatigue fall below fitness?",
      6,
      form,
    ],
  };
  if (id === "readiness")
    return {
      kind: "wellness",
      title: "Build a morning check-in. Combine any of these factors.",
      at: 0,
      toggles: ["5 h sleep", "Tired", "Sore legs"],
      scenes: Array.from({ length: 8 }, (_, i) => score(i)),
    };
  const [title, at, make] = defs[id];
  return { kind: "wellness", title, at, scenes: [make(false), make(true)] };
}
