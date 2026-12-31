import type { LearnPart } from "./apptypes.js";
import { readiness } from "./adapt.js";

type Chart = Extract<LearnPart, { kind: "wellness" }>;
type Scene = Chart["scenes"][number];
const week = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
// Each column has a 44-unit hit area on a 308 × 140 plot.
const x = (i: number) => 22 + 44 * i;
const path = (ys: number[]) =>
  ys.map((v, i) => (i ? "L" : "M") + x(i) + " " + v).join("");
const rect = (left: number, top: number, w: number, h: number) =>
  `M${left} ${top}h${w}v${h}h-${w}Z`;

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
      ? `Usual range · ${lo}–${hi} ms`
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
          ? `${-delta} ms below the range. Check whether the dip lasts and how you feel.`
          : "Inside this athlete’s usual range. Switch athletes to compare Sunday’s 50 ms."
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
            ? "Below range"
            : "In range"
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
      value:
        Math.floor(total / 60) +
        " h " +
        (total % 60 ? (total % 60) + " min" : ""),
      detail: "asleep in 8 h",
      note: `${v} min awake this hour. Across the night, ${480 - total} minutes awake left ${total / 60 < 6.5 ? "less than 6½ hours of sleep." : "nearly eight hours of sleep."}`,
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
            ? `Overnight peak of ${v}. That’s a gain of ${v - 25} points while you slept.`
            : `Down ${levels[3] - v} since waking. The morning peak still describes overnight recharge.`,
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
            : "More hard days widen the gap. Form below −20 can lower readiness.",
    })),
  };
}

function score(mask: number): Scene {
  const short = !!(mask & 1),
    tired = !!(mask & 2),
    sore = !!(mask & 4);
  const result = readiness(
    [{ sleepSecs: (short ? 5 : 8) * 3600, soreness: sore ? 3 : 1 }],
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
          "Start at 75" +
          (short ? " − 15 for short sleep" : "") +
          (tired ? " − 15 for fatigue" : "") +
          (sore ? " − 8 for sore legs" : "") +
          ". " +
          (mask
            ? "Remove a factor to see its effect."
            : "Add a factor to see how the plan changes."),
      },
    ],
  };
}

export function wellnessChart(id: string): Chart {
  const defs: Record<string, [string, number, (alt: boolean) => Scene]> = {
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
