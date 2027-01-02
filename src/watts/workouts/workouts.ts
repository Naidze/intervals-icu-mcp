// The workout library for Watts Next: structured cycling workouts in % of FTP, plus the maths on them
// (duration, load, zones) and the conversion to Intervals.icu workout text.
//
// A workout is a list of steps. A step is one of:
//   { d, p }            steady: d seconds at p % FTP
//   { d, from, to }     ramp from one % FTP to another
//   { reps, steps }     repeat block
// Any step can carry a `label` shown in the step list.
// aboutHr: the description for riders who go by heart rate, where `about` speaks of % of FTP (aboutFor).

import { RUN_CATEGORIES, RUN_RAW } from "./runs.js";
import {
  byFeel,
  HR_MIN_SECS,
  fmtPace,
  hrZoneFor,
  lthrPct,
  paceAt,
  sportOf,
  unitsFor,
  workAbove,
  zoneIn,
  zonesFor,
} from "./sport.js";
import type { Step } from "../../types.js";

export { RUN_CATEGORIES };

// ---- step builders (durations in minutes, fractions allowed) ----
const S = (min: number, p: number, label?: string): Step => ({
  d: Math.round(min * 60),
  p,
  ...(label ? { label } : {}),
});
const R = (min: number, from: number, to: number, label?: string): Step => ({
  d: Math.round(min * 60),
  from,
  to,
  ...(label ? { label } : {}),
});
const X = (reps: number, steps: Step[], label?: string): Step => ({ reps, steps, ...(label ? { label } : {}) });
const sec = (s: number) => s / 60;

const WU = (min = 10) => R(min, 45, 75, "Warm-up");
const WU_OPENERS = () => [
  R(10, 45, 75, "Warm-up"),
  X(3, [S(sec(30), 110, "Opener"), S(sec(90), 55, "Easy")], "Openers"),
  S(3, 55, "Easy"),
];
const CD = (min = 8) => R(min, 60, 40, "Cool-down");

// ---- zones (% FTP, or % threshold pace for runs: see sport.js), colour classes z1..z7 ----
export const zoneOf = (p: number, sport = "ride") => zoneIn(p, sport);

export const CATEGORIES: { id: string; name: string; blurb: string; blurbHr?: string }[] = [
  { id: "recovery", name: "Recovery", blurb: "Very easy spinning that helps you absorb training." },
  { id: "endurance", name: "Endurance", blurb: "Long steady Z2 riding, the base of every plan." },
  { id: "tempo", name: "Tempo", blurb: "Comfortably hard Z3 work that builds muscular endurance." },
  {
    id: "sweetspot",
    name: "Sweet spot",
    blurb: "88-93% FTP: lots of fitness for the fatigue it costs.",
    blurbHr: "Just below threshold: lots of fitness for the fatigue it costs.",
  },
  { id: "threshold", name: "Threshold", blurb: "Work at and around FTP to raise it." },
  { id: "vo2max", name: "VO2max", blurb: "Hard 2-6 minute efforts that lift your aerobic ceiling." },
  { id: "anaerobic", name: "Anaerobic", blurb: "Short, very hard efforts for attacks and climbs." },
  { id: "sprint", name: "Sprint", blurb: "All-out sprints with full recovery." },
  { id: "openers", name: "Openers", blurb: "Short, sharp rides for the day before a race." },
  { id: "test", name: "Test", blurb: "Find your current FTP." },
];

// ---- the library ----
const RAW = [
  // Recovery
  {
    id: "rec-30",
    cat: "recovery",
    name: "Easy spin 30",
    about: "Short, very easy ride. Keep the legs moving and your breathing relaxed.",
    steps: [R(5, 40, 50), S(20, 50), R(5, 50, 40)],
  },
  {
    id: "rec-45",
    cat: "recovery",
    name: "Easy spin 45",
    about: "Recovery ride. If it feels like training, go easier.",
    steps: [R(5, 40, 50), S(35, 52), R(5, 50, 40)],
  },
  {
    id: "rec-cadence",
    cat: "recovery",
    name: "Cadence spin 45",
    about: "Easy ride with short high-cadence pick-ups to keep the pedal stroke smooth.",
    steps: [
      R(8, 40, 52),
      X(6, [S(1, 55, "High cadence 105+ rpm"), S(3, 50, "Normal cadence")]),
      S(5, 50),
      R(8, 50, 40),
    ],
  },

  // Endurance
  {
    id: "end-60",
    cat: "endurance",
    name: "Endurance 60",
    about: "One hour of steady Z2. Conversational pace.",
    steps: [R(10, 45, 65), S(45, 68), R(5, 60, 45)],
  },
  {
    id: "end-75",
    cat: "endurance",
    name: "Endurance 75",
    about: "Steady Z2. Eat and drink as you would outside.",
    steps: [R(10, 45, 65), S(60, 68), R(5, 60, 45)],
  },
  {
    id: "end-90",
    cat: "endurance",
    name: "Endurance 90",
    about: "A longer Z2 ride. Hold a steady effort rather than chasing a number.",
    steps: [R(10, 45, 65), S(75, 68), R(5, 60, 45)],
  },
  {
    id: "end-120",
    cat: "endurance",
    name: "Endurance 2h",
    about: "Two hours of Z2. The long ride that builds your aerobic engine.",
    steps: [R(10, 45, 65), S(105, 68), R(5, 60, 45)],
  },
  {
    id: "end-150",
    cat: "endurance",
    name: "Endurance 2h30",
    about: "Long Z2 ride. Fuel from the start, about 60 g of carbs per hour.",
    steps: [R(10, 45, 65), S(135, 67), R(5, 60, 45)],
  },
  {
    id: "end-180",
    cat: "endurance",
    name: "Endurance 3h",
    about: "Long Z2 ride, best outdoors. Fuel from the start.",
    steps: [R(10, 45, 65), S(165, 66), R(5, 60, 45)],
  },
  {
    id: "end-90-bursts",
    cat: "endurance",
    name: "Endurance 90 with bursts",
    about: "Z2 with short punchy bursts to keep some snap in the legs.",
    steps: [
      R(10, 45, 65),
      S(20, 68),
      X(6, [S(sec(15), 150, "Burst"), S(sec(285), 65, "Endurance")]),
      S(25, 68),
      R(5, 60, 45),
    ],
  },
  {
    id: "end-120-tempo",
    cat: "endurance",
    name: "Endurance 2h with tempo",
    about: "Long Z2 ride with two tempo blocks in the middle.",
    steps: [R(10, 45, 65), S(30, 68), S(15, 82, "Tempo"), S(15, 68), S(15, 82, "Tempo"), S(30, 68), R(5, 60, 45)],
  },

  // Tempo
  {
    id: "tempo-2x15",
    cat: "tempo",
    name: "Tempo 2×15",
    about: "Two tempo blocks. You can talk in short sentences.",
    steps: [WU(), X(2, [S(15, 82, "Tempo"), S(5, 55, "Easy")]), S(10, 65), CD()],
  },
  {
    id: "tempo-3x15",
    cat: "tempo",
    name: "Tempo 3×15",
    about: "Three tempo blocks. Stay seated and smooth.",
    steps: [WU(), X(3, [S(15, 83, "Tempo"), S(5, 55, "Easy")]), CD()],
  },
  {
    id: "tempo-2x20",
    cat: "tempo",
    name: "Tempo 2×20",
    about: "Two long tempo blocks. Settle in and hold it steady.",
    steps: [WU(), X(2, [S(20, 84, "Tempo"), S(5, 55, "Easy")]), S(10, 65), CD()],
  },
  {
    id: "tempo-3x20",
    cat: "tempo",
    name: "Tempo 3×20",
    about: "An hour of tempo in three parts. Eat during the recoveries.",
    steps: [WU(), X(3, [S(20, 84, "Tempo"), S(5, 55, "Easy")]), CD()],
  },
  {
    id: "tempo-2x12",
    cat: "tempo",
    name: "Tempo 2×12 short",
    about: "A short tempo session for busy days.",
    steps: [WU(8), X(2, [S(12, 82, "Tempo"), S(4, 55, "Easy")]), CD(5)],
  },
  {
    id: "tempo-45",
    cat: "tempo",
    name: "Tempo 45 continuous",
    about: "One unbroken tempo block. Good practice for long climbs and breakaways.",
    steps: [WU(), S(45, 80, "Tempo"), S(5, 60), CD()],
  },

  // Sweet spot
  {
    id: "ss-2x12",
    cat: "sweetspot",
    name: "Sweet spot 2×12 short",
    about: "Sweet spot in under an hour.",
    steps: [WU(8), X(2, [S(12, 90, "Sweet spot"), S(4, 55, "Easy")]), CD(5)],
  },
  {
    id: "ss-3x10",
    cat: "sweetspot",
    name: "Sweet spot 3×10",
    about: "A first step into sweet spot: hard but sustainable.",
    steps: [WU(), X(3, [S(10, 89, "Sweet spot"), S(4, 55, "Easy")]), CD()],
  },
  {
    id: "ss-4x10",
    cat: "sweetspot",
    name: "Sweet spot 4×10",
    about: "Four sweet spot blocks with short recoveries.",
    steps: [WU(), X(4, [S(10, 90, "Sweet spot"), S(4, 55, "Easy")]), CD()],
  },
  {
    id: "ss-3x12",
    cat: "sweetspot",
    name: "Sweet spot 3×12",
    about: "Three 12-minute sweet spot blocks.",
    steps: [WU(), X(3, [S(12, 90, "Sweet spot"), S(4, 55, "Easy")]), CD()],
  },
  {
    id: "ss-3x15",
    cat: "sweetspot",
    name: "Sweet spot 3×15",
    about: "45 minutes of sweet spot. Focus on smooth, steady pedalling.",
    steps: [WU(), X(3, [S(15, 90, "Sweet spot"), S(5, 55, "Easy")]), CD()],
  },
  {
    id: "ss-2x20",
    cat: "sweetspot",
    name: "Sweet spot 2×20",
    about: "The classic. Two 20-minute blocks just under threshold.",
    steps: [WU(), X(2, [S(20, 90, "Sweet spot"), S(5, 55, "Easy")]), S(5, 60), CD()],
  },
  {
    id: "ss-3x20",
    cat: "sweetspot",
    name: "Sweet spot 3×20",
    about: "An hour of sweet spot. A big session: fuel it.",
    steps: [WU(), X(3, [S(20, 91, "Sweet spot"), S(5, 55, "Easy")]), CD()],
  },
  {
    id: "ss-2x30",
    cat: "sweetspot",
    name: "Sweet spot 2×30",
    about: "Two long sweet spot blocks. Builds durability at high power.",
    steps: [WU(), X(2, [S(30, 89, "Sweet spot"), S(6, 55, "Easy")]), CD()],
  },

  // Threshold
  {
    id: "th-4x5",
    cat: "threshold",
    name: "Threshold 4×5 short",
    about: "Short threshold efforts for a busy day.",
    steps: [WU(8), X(4, [S(5, 100, "Threshold"), S(3, 55, "Easy")]), CD(5)],
  },
  {
    id: "th-4x8",
    cat: "threshold",
    name: "Threshold 4×8",
    about: "Short threshold intervals. Controlled, not all-out.",
    steps: [WU_OPENERS(), X(4, [S(8, 98, "Threshold"), S(4, 55, "Easy")]), CD()].flat(),
  },
  {
    id: "th-3x10",
    cat: "threshold",
    name: "Threshold 3×10",
    about: "Three 10-minute efforts at FTP.",
    steps: [WU_OPENERS(), X(3, [S(10, 98, "Threshold"), S(5, 55, "Easy")]), CD()].flat(),
  },
  {
    id: "th-3x12",
    cat: "threshold",
    name: "Threshold 3×12",
    about: "Three 12-minute efforts at FTP. Pace the first one.",
    steps: [WU_OPENERS(), X(3, [S(12, 97, "Threshold"), S(5, 55, "Easy")]), CD()].flat(),
  },
  {
    id: "th-2x15",
    cat: "threshold",
    name: "Threshold 2×15",
    about: "Two long FTP efforts. Mentally tough: break them into 5-minute chunks.",
    steps: [WU_OPENERS(), X(2, [S(15, 97, "Threshold"), S(6, 55, "Easy")]), S(5, 60), CD()].flat(),
  },
  {
    id: "th-2x20",
    cat: "threshold",
    name: "Threshold 2×20",
    about: "Two 20-minute efforts just under FTP. A benchmark session.",
    steps: [WU_OPENERS(), X(2, [S(20, 95, "Threshold"), S(6, 55, "Easy")]), CD()].flat(),
  },
  {
    id: "th-ou-3x9",
    cat: "threshold",
    name: "Over-unders 3×9",
    about: "Alternate just under and just over FTP. Teaches you to clear lactate while riding hard.",
    steps: [WU_OPENERS(), X(3, [X(3, [S(2, 95, "Under"), S(1, 105, "Over")]), S(5, 55, "Easy")]), CD()].flat(),
  },
  {
    id: "th-ou-3x12",
    cat: "threshold",
    name: "Over-unders 3×12",
    about: "Longer over-under blocks.",
    steps: [WU_OPENERS(), X(3, [X(4, [S(2, 95, "Under"), S(1, 107, "Over")]), S(5, 55, "Easy")]), CD()].flat(),
  },
  {
    id: "th-30",
    cat: "threshold",
    name: "Threshold 30 continuous",
    about: "One unbroken 30 minutes at threshold. Race simulation.",
    steps: [WU_OPENERS(), S(30, 95, "Threshold"), S(5, 55), CD()].flat(),
  },

  // VO2max
  {
    id: "vo2-4x3",
    cat: "vo2max",
    name: "VO2max 4×3 short",
    about: "Four 3-minute efforts in under an hour.",
    steps: [WU(8), X(4, [S(3, 115, "VO2max"), S(3, 50, "Easy")]), CD(5)],
  },
  {
    id: "vo2-5x3",
    cat: "vo2max",
    name: "VO2max 5×3",
    about: "Five hard 3-minute efforts. Breathing should be heavy by the end of each.",
    steps: [WU_OPENERS(), X(5, [S(3, 115, "VO2max"), S(3, 50, "Easy")]), S(5, 55), CD()].flat(),
  },
  {
    id: "vo2-6x3",
    cat: "vo2max",
    name: "VO2max 6×3",
    about: "Six 3-minute efforts. Keep the last one as strong as the first.",
    steps: [WU_OPENERS(), X(6, [S(3, 115, "VO2max"), S(3, 50, "Easy")]), CD()].flat(),
  },
  {
    id: "vo2-4x4",
    cat: "vo2max",
    name: "VO2max 4×4",
    about: "Four 4-minute efforts. A classic for raising VO2max.",
    steps: [WU_OPENERS(), X(4, [S(4, 112, "VO2max"), S(4, 50, "Easy")]), S(5, 55), CD()].flat(),
  },
  {
    id: "vo2-5x4",
    cat: "vo2max",
    name: "VO2max 5×4",
    about: "Five 4-minute efforts. Hard: only when you feel fresh.",
    steps: [WU_OPENERS(), X(5, [S(4, 112, "VO2max"), S(4, 50, "Easy")]), CD()].flat(),
  },
  {
    id: "vo2-3x5",
    cat: "vo2max",
    name: "VO2max 3×5",
    about: "Three long VO2max efforts, a little lower in power.",
    steps: [WU_OPENERS(), X(3, [S(5, 108, "VO2max"), S(5, 50, "Easy")]), S(5, 55), CD()].flat(),
  },
  {
    id: "vo2-30-30",
    cat: "vo2max",
    name: "30/30s 3×8",
    about: "Three sets of 8 × 30 seconds hard, 30 seconds easy. Lots of time near VO2max.",
    steps: [WU_OPENERS(), X(3, [X(8, [S(sec(30), 125, "On"), S(sec(30), 50, "Off")]), S(5, 50, "Easy")]), CD()].flat(),
  },
  {
    id: "vo2-40-20",
    cat: "vo2max",
    name: "40/20s 3×6",
    about: "Three sets of 6 × 40 seconds hard, 20 seconds easy. Harder than it looks.",
    steps: [WU_OPENERS(), X(3, [X(6, [S(sec(40), 120, "On"), S(sec(20), 50, "Off")]), S(5, 50, "Easy")]), CD()].flat(),
  },

  // Anaerobic
  {
    id: "an-6x1",
    cat: "anaerobic",
    name: "Anaerobic 6×1 short",
    about: "Six hard minutes for a short session.",
    steps: [WU(8), X(6, [S(1, 130, "Hard"), S(3, 50, "Easy")]), CD(5)],
  },
  {
    id: "an-8x1",
    cat: "anaerobic",
    name: "Anaerobic 8×1",
    about: "Eight 1-minute efforts well above FTP with full recovery.",
    steps: [WU_OPENERS(), X(8, [S(1, 130, "Hard"), S(3, 50, "Easy")]), CD()].flat(),
  },
  {
    id: "an-10x1",
    cat: "anaerobic",
    name: "Anaerobic 10×1",
    about: "Ten 1-minute efforts. Go hard from the start of each.",
    steps: [WU_OPENERS(), X(10, [S(1, 130, "Hard"), S(3, 50, "Easy")]), CD()].flat(),
  },
  {
    id: "an-6x2",
    cat: "anaerobic",
    name: "Anaerobic 6×2",
    about: "Six 2-minute efforts, like long attacks or short steep climbs.",
    steps: [WU_OPENERS(), X(6, [S(2, 122, "Hard"), S(4, 50, "Easy")]), CD()].flat(),
  },

  // Sprint
  {
    id: "sp-6x15",
    cat: "sprint",
    name: "Sprints 6×15s",
    about: "Six all-out 15-second sprints with long recoveries. Turn ERG mode off.",
    steps: [WU_OPENERS(), S(5, 65), X(6, [S(sec(15), 200, "Sprint"), S(sec(285), 50, "Easy")]), S(10, 65), CD()].flat(),
  },
  {
    id: "sp-10x10",
    cat: "sprint",
    name: "Sprints 10×10s",
    about: "Ten short sprints from a rolling start. Turn ERG mode off.",
    steps: [WU_OPENERS(), X(10, [S(sec(10), 200, "Sprint"), S(sec(170), 50, "Easy")]), S(10, 65), CD()].flat(),
  },

  // Tests
  {
    id: "test-20",
    cat: "test",
    name: "FTP test 20 min",
    about:
      "A 5-minute effort to clear the legs, then 20 minutes as hard as you can hold. FTP is about 95% of the 20-minute average.",
    steps: [
      R(15, 45, 75, "Warm-up"),
      X(3, [S(1, 110, "Opener"), S(1, 55, "Easy")]),
      S(5, 55),
      S(5, 110, "Blow-out"),
      S(10, 50, "Easy"),
      S(20, 103, "Test: as hard as you can hold"),
      CD(10),
    ],
  },
  {
    id: "test-ramp",
    cat: "test",
    name: "Ramp test",
    about:
      "Power rises every minute until you can't go on. FTP is about 75% of your best minute. Stop when you fail: the last steps are there in case you keep going.",
    steps: [
      S(5, 45, "Warm-up"),
      ...[50, 56, 62, 68, 74, 80, 86, 92, 98, 104, 110, 116, 122, 128, 134, 140, 146].map((p) => S(1, p, "Ramp")),
      CD(5),
    ],
  },
];

// ---- generated families: common interval structures in many sizes ----
// Each family is a formula (reps × length at a power, recovery in proportion), so the library covers
// short, medium and long versions of every type. Ids are stable: <family>-<reps>x<length>.

const wu = (total: number) => (total >= 60 ? WU(12) : total >= 40 ? WU(10) : WU(8));
const cd = (total: number) => (total >= 60 ? CD(10) : CD(7));
const fmtLen = (min: any) =>
  min < 1
    ? `${Math.round(min * 60)}s`
    : Number.isInteger(min)
      ? `${min}`
      : `${Math.floor(min)}:${String(Math.round((min % 1) * 60)).padStart(2, "0")}`;
const idLen = (min: any) =>
  min < 1 ? `${Math.round(min * 60)}s` : Number.isInteger(min) ? `${min}` : `${Math.round(min * 60)}s`;

function intervals(
  fam: string,
  cat: string,
  name: string,
  reps: number,
  len: number,
  p: any,
  rest: number,
  restP: number,
  about: string,
  opts: { openers?: boolean; label?: string; extra?: Step[] } = {},
) {
  const work = reps * len;
  const steps = [
    ...(opts.openers ? WU_OPENERS() : [wu(work)]),
    X(reps, [S(len, p, opts.label || name), S(rest, restP, "Easy")]),
  ];
  if (opts.extra) steps.push(...opts.extra);
  steps.push(cd(work));
  return {
    id: `${fam}-${reps}x${idLen(len)}`,
    cat,
    name: `${name} ${reps}×${fmtLen(len)}${len < 1 ? "" : ""}`,
    about,
    steps,
  };
}

const GEN: any = [];
export const HR_TEST = "test-hr-30";
// Tests for riders who don't know their numbers yet (starttest.ts). The ramp's steps are % of FTP; without one it is sent
// in watts, as if the FTP were RAMP_FTP (100 W, then 12 W more every minute).
export const RAMP_TEST = "test-ramp",
  FIRST_HR_TEST = "test-zones",
  FIRST_RUN_TEST = "run-test-zones";
export const RAMP_FTP = 200;
// Through the zones one by one, after a test: do the numbers feel right? (starttest.ts, placeCheck)
export const ZONE_CHECK = "zone-check",
  RUN_ZONE_CHECK = "run-zone-check";
// Repeat counts must be whole numbers (checked in tests).
const push = (w: any) => GEN.push(w);

// Recovery
push({
  id: "rec-20",
  cat: "recovery",
  name: "Easy spin 20",
  about: "A short flush after a race or a hard day.",
  steps: [R(4, 40, 50), S(12, 50), R(4, 50, 40)],
});
push({
  id: "rec-60",
  cat: "recovery",
  name: "Easy spin 60",
  about: "An hour of very easy riding. Stay well below endurance pace.",
  steps: [R(5, 40, 52), S(50, 52), R(5, 52, 40)],
});
push({
  id: "rec-legs",
  cat: "recovery",
  name: "Single-leg drills 40",
  about: "Easy ride with short single-leg drills (clip one foot out on the trainer) for a smoother pedal stroke.",
  steps: [
    R(8, 40, 52),
    X(4, [S(1, 50, "Left leg only"), S(1, 50, "Right leg only"), S(3, 52, "Both legs")]),
    S(4, 52),
    R(8, 50, 40),
  ],
});

// Endurance: steady, plus drills, bursts, tempo and sweet spot inserts
for (const m of [45, 105, 210, 240]) {
  push({
    id: `end-${m}`,
    cat: "endurance",
    name: `Endurance ${m >= 60 ? (m % 60 ? `${Math.floor(m / 60)}h${m % 60}` : `${m / 60}h`) : m}`,
    about: m >= 180 ? "A long Z2 day. Fuel from the start and keep it steady." : "Steady Z2. Conversational pace.",
    steps: [R(10, 45, 65), S(m - 15, m >= 180 ? 66 : 68), R(5, 60, 45)],
  });
}
for (const m of [60, 90, 120]) {
  const sets = m / 30;
  push({
    id: `end-${m}-cadence`,
    cat: "endurance",
    name: `Endurance ${m} with cadence drills`,
    about: "Z2 riding with spin-ups: 1 minute fast (110+ rpm), then a low-cadence minute (60 rpm) at the same power.",
    steps: [
      R(10, 45, 65),
      X(
        sets,
        [S(18, 68), S(1, 68, "Fast cadence 110+"), S(1, 68, "Low cadence 60"), S(sec(30), 50, "Easy")].concat([]),
        "Drills",
      ),
      S(m - 10 - sets * 20.5 - 5, 68),
      R(5, 60, 45),
    ].filter((x: any) => x.d !== 0 && !(x.d < 0)),
  });
}
push({
  id: "end-60-bursts",
  cat: "endurance",
  name: "Endurance 60 with bursts",
  about: "Short Z2 ride with 10-second bursts every 5 minutes.",
  steps: [R(10, 45, 65), X(8, [S(sec(10), 160, "Burst"), S(sec(290), 66, "Endurance")]), S(5, 66), R(5, 60, 45)],
});
push({
  id: "end-150-bursts",
  cat: "endurance",
  name: "Endurance 2h30 with bursts",
  about: "Long Z2 ride with sprint-like bursts in the second half to practise fresh legs when tired.",
  steps: [
    R(10, 45, 65),
    S(70, 67),
    X(10, [S(sec(15), 160, "Burst"), S(sec(285), 66, "Endurance")]),
    S(15, 66),
    R(5, 60, 45),
  ],
});
for (const [m, blocks, len] of [
  [90, 2, 10],
  [150, 3, 15],
  [180, 3, 20],
]) {
  const rest = m - 15 - blocks * len;
  push({
    id: `end-${m}-tempo${blocks}`,
    cat: "endurance",
    name: `Endurance ${m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? m % 60 : ""}` : m} with ${blocks} tempo blocks`,
    about: "Endurance ride with tempo blocks spread through it. Like a group ride where the pace lifts on the climbs.",
    steps: [
      R(10, 45, 65),
      S(rest / (blocks + 1), 67),
      ...Array.from({ length: blocks }, () => [S(len, 82, "Tempo"), S(rest / (blocks + 1), 67)]).flat(),
      R(5, 60, 45),
    ],
  });
}
for (const [m, len] of [
  [120, 20],
  [180, 30],
]) {
  push({
    id: `end-${m}-ssfinish`,
    cat: "endurance",
    name: `Endurance ${m / 60}h with sweet spot finish`,
    about: "Long Z2 then a sweet spot block when you're already tired. Great preparation for long events.",
    steps: [R(10, 45, 65), S(m - 25 - len, 68), S(len, 88, "Sweet spot"), S(5, 60), R(5, 60, 45)],
  });
}

// Tempo
for (const [reps, len] of [
  [3, 10],
  [4, 10],
  [2, 25],
  [2, 30],
  [3, 25],
  [4, 15],
  [3, 30],
  [5, 12],
]) {
  const p = len >= 25 ? 80 : len >= 15 ? 82 : 84;
  push(
    intervals(
      "tempo",
      "tempo",
      "Tempo",
      reps,
      len,
      p,
      len >= 20 ? 5 : 4,
      55,
      "Tempo blocks: comfortably hard, steady breathing, seated.",
    ),
  );
}
push({
  id: "tempo-60",
  cat: "tempo",
  name: "Tempo 60 continuous",
  about: "An hour of unbroken tempo. Builds the engine for long efforts.",
  steps: [wu(60), S(60, 79, "Tempo"), cd(60)],
});
for (const [reps, len] of [
  [2, 15],
  [3, 15],
  [2, 20],
]) {
  push({
    id: `tempo-surge-${reps}x${len}`,
    cat: "tempo",
    name: `Tempo with surges ${reps}×${len}`,
    about: "Tempo blocks with a 20-second surge every 5 minutes, like pace changes in a group.",
    steps: [
      wu(reps * len),
      X(reps, [X(len / 5, [S(sec(280), 82, "Tempo"), S(sec(20), 125, "Surge")]), S(5, 55, "Easy")]),
      cd(reps * len),
    ],
  });
}

// Sweet spot
for (const [reps, len] of [
  [5, 8],
  [6, 8],
  [5, 10],
  [6, 10],
  [4, 12],
  [5, 12],
  [4, 15],
  [3, 18],
  [4, 20],
  [2, 25],
  [2, 40],
  [3, 25],
  [1, 45],
  [1, 60],
]) {
  const p = len >= 30 ? 88 : len >= 20 ? 89 : len >= 12 ? 90 : 92;
  push(
    intervals(
      "ss",
      "sweetspot",
      "Sweet spot",
      reps,
      len,
      p,
      Math.max(3, Math.round(len / 3)),
      55,
      len >= 30
        ? "Long sweet spot: settle into a rhythm and hold it."
        : "Sweet spot blocks with short recoveries. Hard but sustainable.",
    ),
  );
}
for (const [reps, len] of [
  [3, 12],
  [3, 15],
  [2, 21],
]) {
  push({
    id: `ss-burst-${reps}x${len}`,
    cat: "sweetspot",
    name: `Sweet spot with bursts ${reps}×${len}`,
    about: "Sweet spot with a short hard burst every 3 minutes. Trains you to recover while still riding hard.",
    steps: [
      wu(reps * len),
      X(reps, [X(len / 3, [S(sec(15), 140, "Burst"), S(sec(165), 89, "Sweet spot")]), S(5, 55, "Easy")]),
      cd(reps * len),
    ],
  });
}
push({
  id: "ss-pyramid",
  cat: "sweetspot",
  name: "Sweet spot pyramid",
  about: "Blocks of 8, 12, 16, 12 and 8 minutes. The middle one is the crux.",
  steps: [
    wu(56),
    S(8, 91, "Sweet spot"),
    S(4, 55),
    S(12, 90, "Sweet spot"),
    S(4, 55),
    S(16, 89, "Sweet spot"),
    S(4, 55),
    S(12, 90, "Sweet spot"),
    S(4, 55),
    S(8, 91, "Sweet spot"),
    cd(56),
  ],
});
push({
  id: "ss-ladder",
  cat: "sweetspot",
  name: "Sweet spot climb ladder",
  about: "Each block steps up from 85% to 95% over 12 minutes, like a climb that keeps getting steeper.",
  aboutHr: "Each 12-minute block builds from comfortably hard to hard, like a climb that keeps getting steeper.",
  steps: [wu(36), X(3, [S(4, 85, "Step 1"), S(4, 90, "Step 2"), S(4, 95, "Step 3"), S(4, 55, "Easy")]), cd(36)],
});

// Threshold
for (const [reps, len] of [
  [5, 5],
  [6, 5],
  [4, 6],
  [5, 6],
  [5, 8],
  [4, 10],
  [4, 12],
  [3, 15],
  [3, 20],
  [2, 25],
]) {
  const p = len <= 6 ? 102 : len <= 10 ? 99 : len <= 15 ? 97 : 95;
  push(
    intervals(
      "th",
      "threshold",
      "Threshold",
      reps,
      len,
      p,
      Math.max(3, Math.round(len / 2)),
      55,
      "Efforts at FTP. Controlled and even: the last minute should be as strong as the first.",
      { openers: reps * len >= 30 },
    ),
  );
}
for (const [sets, reps, under, over, pu, po] of [
  [3, 4, 2, 1, 95, 105],
  [3, 5, 2, 1, 95, 105],
  [4, 3, 3, 1, 93, 108],
  [3, 6, 1, 1, 92, 110],
  [2, 6, 2, 1, 95, 107],
  [4, 4, 1.5, 0.5, 94, 115],
]) {
  const len = reps * (under + over);
  push({
    id: `th-ou-${sets}x${reps}-${under * 10}-${over * 10}`,
    cat: "threshold",
    name: `Over-unders ${sets}×${len}' (${fmtLen(under)}/${fmtLen(over)})`,
    about: `Sets of ${reps} × ${fmtLen(under)} at ${pu}% then ${fmtLen(over)} at ${po}%. The overs build lactate; the unders teach you to clear it while still riding hard.`,
    steps: [
      ...WU_OPENERS(),
      X(sets, [X(reps, [S(under, pu, "Under"), S(over, po, "Over")]), S(5, 55, "Easy")]),
      cd(sets * len),
    ],
  });
}
push({
  id: "th-progressive",
  cat: "threshold",
  name: "Threshold progression 3×12",
  about: "Each block climbs from 92% to 104% in 4-minute steps. Pace it so the last step is hard but complete.",
  aboutHr:
    "Three 12-minute blocks that build. Start each one at the bottom of the heart rate range and finish near the top: hard, but complete.",
  steps: [
    ...WU_OPENERS(),
    X(3, [S(4, 92, "Step 1"), S(4, 98, "Step 2"), S(4, 104, "Step 3"), S(5, 55, "Easy")]),
    cd(51),
  ],
});
push({
  id: "th-2x20-cadence",
  cat: "threshold",
  name: "Threshold 2×20 cadence mix",
  about:
    "Two 20-minute threshold blocks alternating 5 minutes at normal cadence and 5 minutes at 65 rpm, for climbing strength.",
  steps: [
    ...WU_OPENERS(),
    X(2, [
      S(5, 95, "Normal cadence"),
      S(5, 95, "Low cadence 65 rpm"),
      S(5, 95, "Normal cadence"),
      S(5, 95, "Low cadence 65 rpm"),
      S(6, 55, "Easy"),
    ]),
    cd(40),
  ],
});
push({
  id: "th-40",
  cat: "threshold",
  name: "Threshold 40 continuous",
  about: "One 40-minute effort just below FTP. A real test of pacing and focus.",
  steps: [...WU_OPENERS(), S(40, 93, "Threshold"), S(5, 55), cd(40)],
});

// VO2max
for (const [reps, len] of [
  [6, 2],
  [8, 2],
  [10, 2],
  [4, 3],
  [7, 3],
  [8, 3],
  [3, 4],
  [6, 4],
  [4, 5],
  [5, 5],
  [3, 6],
  [4, 6],
]) {
  const p = { 2: 120, 3: 115, 4: 112, 5: 108, 6: 106 }[len];
  push(
    intervals(
      "vo2",
      "vo2max",
      "VO2max",
      reps,
      len,
      p,
      len,
      50,
      "Hard efforts with equal recovery. Breathing should be maxed out by the end of each.",
      { openers: true },
    ),
  );
}
for (const [sets, reps, on, off, p] of [
  [2, 10, 30, 30, 125],
  [3, 10, 30, 30, 122],
  [4, 8, 30, 30, 125],
  [3, 8, 30, 15, 118],
  [2, 12, 30, 15, 118],
  [3, 12, 15, 15, 135],
  [2, 20, 15, 15, 132],
  [3, 8, 40, 20, 120],
  [4, 6, 40, 20, 120],
  [3, 5, 60, 30, 115],
]) {
  push({
    id: `vo2-${on}-${off}-${sets}x${reps}`,
    cat: "vo2max",
    name: `${on}/${off}s ${sets}×${reps}`,
    about: `${sets} sets of ${reps} × ${on} seconds hard, ${off} seconds easy. Short reps pile up lots of time near VO2max.`,
    steps: [
      ...WU_OPENERS(),
      X(sets, [X(reps, [S(sec(on), p, "On"), S(sec(off), 50, "Off")]), S(5, 50, "Easy")]),
      cd(40),
    ],
  });
}
push({
  id: "vo2-pyramid",
  cat: "vo2max",
  name: "VO2max pyramid 1-2-3-4-3-2-1",
  about:
    "Efforts of 1 to 4 minutes and back down, with equal recovery. Power drops a little as the efforts get longer.",
  steps: [
    ...WU_OPENERS(),
    ...[1, 2, 3, 4, 3, 2, 1].flatMap((m) => [
      S(m, m <= 1 ? 125 : m === 2 ? 120 : m === 3 ? 115 : 112, "VO2max"),
      S(m, 50, "Easy"),
    ]),
    cd(30),
  ],
});
push({
  id: "vo2-descending",
  cat: "vo2max",
  name: "VO2max 5-4-3-2-1",
  about: "Five efforts that get shorter and harder. Recovery is equal to the effort before it.",
  steps: [
    ...WU_OPENERS(),
    ...[
      [5, 108],
      [4, 112],
      [3, 115],
      [2, 120],
      [1, 125],
    ].flatMap(([m, p]) => [S(m, p, "VO2max"), S(m, 50, "Easy")]),
    cd(30),
  ],
});
push({
  id: "vo2-hardstart",
  cat: "vo2max",
  name: "Hard-start 5×4",
  about: "Each 4 minutes starts with 30 seconds at 150% then settles to 108%. Gets you to VO2max fast.",
  steps: [...WU_OPENERS(), X(5, [S(sec(30), 150, "Hard start"), S(sec(210), 108, "VO2max"), S(4, 50, "Easy")]), cd(40)],
});

// Anaerobic
for (const [reps, len] of [
  [10, 0.5],
  [12, 0.5],
  [8, 0.75],
  [10, 0.75],
  [12, 1],
  [5, 1.5],
  [6, 1.5],
  [8, 2],
]) {
  const p = { 0.5: 150, 0.75: 140, 1: 130, 1.5: 125, 2: 120 }[len];
  push(
    intervals(
      "an",
      "anaerobic",
      "Anaerobic",
      reps,
      len,
      p,
      len * 4 > 4 ? 4 : Math.max(2, len * 4),
      50,
      "Short, very hard efforts with long recoveries. Start each one fast.",
      { openers: true },
    ),
  );
}
for (const sets of [2, 3]) {
  push({
    id: `an-tabata-${sets}`,
    cat: "anaerobic",
    name: `20/10s ${sets}×8`,
    about: `${sets} sets of 8 × 20 seconds very hard, 10 seconds easy. Brutal and short.`,
    steps: [...WU_OPENERS(), X(sets, [X(8, [S(sec(20), 145, "On"), S(sec(10), 40, "Off")]), S(6, 50, "Easy")]), cd(30)],
  });
}
push({
  id: "an-attacks",
  cat: "anaerobic",
  name: "Race attacks",
  about: "Tempo riding broken by attacks: 30 seconds very hard, then hold sweet spot for 2 minutes to make it stick.",
  steps: [...WU_OPENERS(), X(6, [S(sec(30), 150, "Attack"), S(2, 90, "Hold it"), S(4, 60, "Easy")]), cd(40)],
});

// Sprint
for (const [reps, s] of [
  [8, 8],
  [12, 8],
  [8, 12],
  [8, 20],
  [6, 30],
  [4, 30],
]) {
  push({
    id: `sp-${reps}x${s}s`,
    cat: "sprint",
    name: `Sprints ${reps}×${s}s`,
    about: "All-out sprints with full recovery. Turn ERG mode off and sprint from about 25 km/h.",
    steps: [
      ...WU_OPENERS(),
      S(5, 65),
      X(reps, [S(sec(s), s >= 20 ? 170 : 200, "Sprint"), S(Math.max(3, s / 6), 50, "Easy")]),
      S(10, 65),
      cd(40),
    ],
  });
}
push({
  id: "sp-standing-starts",
  cat: "sprint",
  name: "Standing starts 6×15s",
  about: "Sprints from almost stopped in a big gear. Builds torque for the jump. ERG mode off.",
  steps: [...WU_OPENERS(), X(6, [S(sec(15), 210, "Standing start"), S(5, 50, "Easy")]), S(10, 65), cd(40)],
});
push({
  id: "sp-endurance",
  cat: "sprint",
  name: "Endurance 90 with sprints",
  about: "An endurance ride with a sprint every 10 minutes. Keeps top-end speed while you build volume.",
  steps: [R(10, 45, 65), X(7, [S(sec(10), 200, "Sprint"), S(sec(590), 67, "Endurance")]), S(5, 67), R(5, 60, 45)],
});

// Tests
push({
  id: "test-8min",
  cat: "test",
  name: "FTP test 2×8 min",
  about: "Two 8-minute all-out efforts with 10 minutes between. FTP is about 90% of the average of the two.",
  steps: [
    R(15, 45, 75, "Warm-up"),
    X(3, [S(1, 110, "Opener"), S(1, 55, "Easy")]),
    S(5, 55),
    S(8, 108, "Test 1: as hard as you can hold"),
    S(10, 50, "Easy"),
    S(8, 108, "Test 2: as hard as you can hold"),
    CD(10),
  ],
});
push({
  id: "test-profile",
  cat: "test",
  name: "Power profile 1-5-20",
  about: "All-out 1 minute, 5 minutes and 20 minutes with full recovery. Shows your strengths and weaknesses.",
  steps: [
    R(15, 45, 75, "Warm-up"),
    S(5, 55),
    S(1, 150, "1 minute all-out"),
    S(10, 50, "Easy"),
    S(5, 115, "5 minutes all-out"),
    S(15, 50, "Easy"),
    S(20, 100, "20 minutes all-out"),
    CD(10),
  ],
});
push({
  id: "test-5min",
  cat: "test",
  name: "5-minute test",
  about: "A single 5-minute all-out effort: a good check of VO2max power.",
  steps: [
    R(15, 45, 75, "Warm-up"),
    X(3, [S(sec(30), 110, "Opener"), S(sec(90), 55, "Easy")]),
    S(5, 55),
    S(5, 115, "5 minutes all-out"),
    CD(10),
  ],
});

// Express versions (under 50 min) for busy days
const EX = (id: string, cat: string, name: string, about: string, main: Step[]) =>
  push({ id, cat, name: name + " express", about, steps: [WU(6), ...main, CD(5)] });
EX("tempo-x-2x10", "tempo", "Tempo 2×10", "Short tempo session: 20 minutes of work.", [
  X(2, [S(10, 84, "Tempo"), S(3, 55, "Easy")]),
]);
EX("tempo-x-30", "tempo", "Tempo 30", "Half an hour of steady tempo.", [S(30, 81, "Tempo")]);
EX("ss-x-3x8", "sweetspot", "Sweet spot 3×8", "Three short sweet spot blocks.", [
  X(3, [S(8, 91, "Sweet spot"), S(3, 55, "Easy")]),
]);
EX("ss-x-2x10", "sweetspot", "Sweet spot 2×10", "Two sweet spot blocks in a short ride.", [
  X(2, [S(10, 91, "Sweet spot"), S(3, 55, "Easy")]),
]);
EX("th-x-3x6", "threshold", "Threshold 3×6", "Short threshold efforts.", [
  X(3, [S(6, 101, "Threshold"), S(3, 55, "Easy")]),
]);
EX("th-x-2x10", "threshold", "Threshold 2×10", "Two 10-minute threshold efforts.", [
  X(2, [S(10, 98, "Threshold"), S(4, 55, "Easy")]),
]);
EX("th-x-4x4", "threshold", "Threshold 4×4", "Four short efforts just above FTP.", [
  X(4, [S(4, 104, "Threshold"), S(2, 55, "Easy")]),
]);
EX("vo2-x-5x2", "vo2max", "VO2max 5×2", "Five 2-minute efforts in a short session.", [
  X(5, [S(2, 120, "VO2max"), S(2, 50, "Easy")]),
]);
EX("vo2-x-4x2-30", "vo2max", "VO2max 4×2:30", "Four 2½-minute efforts.", [
  X(4, [S(2.5, 117, "VO2max"), S(2.5, 50, "Easy")]),
]);
EX("vo2-x-30-30", "vo2max", "30/30s 2×8", "Two sets of 30 seconds on, 30 off.", [
  X(2, [X(8, [S(sec(30), 125, "On"), S(sec(30), 50, "Off")]), S(4, 50, "Easy")]),
]);
EX("an-x-8x30s", "anaerobic", "Anaerobic 8×30s", "Eight hard 30-second efforts.", [
  X(8, [S(sec(30), 150, "Hard"), S(2, 50, "Easy")]),
]);
EX("sp-x-6x10s", "sprint", "Sprints 6×10s", "Six short sprints. ERG mode off.", [
  S(5, 65),
  X(6, [S(sec(10), 200, "Sprint"), S(3, 50, "Easy")]),
]);

// More sizes
for (const m of [60, 90, 120])
  push({
    id: `end-${m}-upper`,
    cat: "endurance",
    name: `Endurance ${m >= 120 ? "2h" : m} upper Z2`,
    about: "Steady riding at the top of Z2 (about 72%). A bit more work than a normal endurance ride.",
    aboutHr: "Steady riding at the top of Z2. A bit more work than a normal endurance ride.",
    steps: [R(10, 45, 70), S(m - 15, 72), R(5, 60, 45)],
  });
for (const m of [90, 120])
  push({
    id: `end-${m}-lowcad`,
    cat: "endurance",
    name: `Endurance ${m === 120 ? "2h" : m} with low-cadence blocks`,
    about: "Z2 with 5-minute blocks at 60-65 rpm and tempo power for strength on the bike.",
    steps: [
      R(10, 45, 65),
      X(m / 30, [S(5, 78, "Low cadence 60-65 rpm"), S((m - 15) / (m / 30) - 5, 67, "Endurance")]),
      R(5, 60, 45),
    ],
  });
for (const [reps, len] of [
  [4, 20],
  [6, 10],
])
  push(
    intervals(
      "tempo",
      "tempo",
      "Tempo",
      reps,
      len,
      len >= 20 ? 80 : 84,
      5,
      55,
      "Tempo blocks: comfortably hard, steady breathing, seated.",
    ),
  );
for (const [reps, len] of [
  [3, 30],
  [2, 45],
])
  push(
    intervals(
      "ss",
      "sweetspot",
      "Sweet spot",
      reps,
      len,
      88,
      8,
      55,
      "Long sweet spot: settle into a rhythm and hold it.",
    ),
  );
push(
  intervals("th", "threshold", "Threshold", 8, 4, 104, 2, 55, "Short efforts just over FTP with short recoveries.", {
    openers: true,
  }),
);
push(
  intervals(
    "vo2",
    "vo2max",
    "VO2max",
    12,
    1,
    122,
    1,
    50,
    "One minute hard, one minute easy. Short reps you can keep strong.",
    { openers: true },
  ),
);
push(
  intervals(
    "vo2",
    "vo2max",
    "VO2max",
    4,
    8,
    104,
    6,
    50,
    "Long VO2max efforts just above threshold. Hard to pace: start controlled.",
    { openers: true },
  ),
);
push({
  id: "ss-climb-sim",
  cat: "sweetspot",
  name: "Climb simulation 45",
  about: "A 45-minute climb: steady sweet spot with steeper sections at threshold every 10 minutes.",
  steps: [wu(45), X(4, [S(8, 88, "Climb"), S(2, 100, "Steep section")]), S(5, 88, "Climb"), S(5, 55), cd(45)],
});
push({
  id: "th-climb-sim",
  cat: "threshold",
  name: "Climb simulation 2×20",
  about: "Two 20-minute climbs with surges to 110% for 30 seconds every 5 minutes, like attacks on a climb.",
  steps: [
    ...WU_OPENERS(),
    X(2, [X(4, [S(sec(270), 95, "Climb"), S(sec(30), 110, "Surge")]), S(6, 55, "Easy")]),
    cd(40),
  ],
});
push({
  id: "an-6x45s",
  cat: "anaerobic",
  name: "Anaerobic 6×45s",
  about: "Six hard 45-second efforts with full recovery.",
  steps: [...WU_OPENERS(), X(6, [S(sec(45), 140, "Hard"), S(3, 50, "Easy")]), cd(30)],
});
push({
  id: "an-crit-sim",
  cat: "anaerobic",
  name: "Crit simulation",
  about: "20 minutes of tempo with a 10-second jump every minute, like accelerating out of corners. Then 2 sets more.",
  steps: [...WU_OPENERS(), X(2, [X(10, [S(sec(10), 160, "Jump"), S(sec(50), 85, "Tempo")]), S(6, 50, "Easy")]), cd(40)],
});

// Goal-specific sessions (added with the goal profiles in methods.js; structures from common coaching practice)
// Endurance with a twist, so endurance days can suit the goal
for (const m of [60, 90, 120])
  push({
    id: `end-${m}-sprints`,
    cat: "endurance",
    name: `Endurance ${m >= 120 ? "2h" : m} with sprints`,
    about:
      "Steady Z2 with a short all-out sprint every 10 minutes in the middle part. Keeps the jump sharp without a hard day.",
    steps: [
      R(10, 45, 65),
      S(10, 67),
      X(Math.floor((m - 35) / 10), [S(sec(10), 190, "Sprint"), S(sec(590), 66, "Endurance")]),
      S(10, 67),
      R(5, 60, 45),
    ],
  });
for (const m of [150, 180])
  push({
    id: `end-${m}-upper`,
    cat: "endurance",
    name: `Endurance ${m === 180 ? "3h" : "2h30"} upper Z2`,
    about:
      "Long steady riding at the top of Z2. Lots of aerobic work and energy use for the fatigue it costs. Fuel it.",
    steps: [R(10, 45, 70), S(m - 15, 71), R(5, 60, 45)],
  });
push({
  id: "end-60-lowcad",
  cat: "endurance",
  name: "Endurance 60 with low-cadence blocks",
  about: "Short Z2 ride with 4-minute blocks at 60-65 rpm for strength on the bike.",
  steps: [R(10, 45, 65), X(3, [S(4, 76, "Low cadence 60-65 rpm"), S(11, 67, "Endurance")]), R(5, 60, 45)],
});
push({
  id: "end-150-ssfinish",
  cat: "endurance",
  name: "Endurance 2h30 with sweet spot finish",
  about: "Long Z2 then 25 minutes of sweet spot on tired legs, like the last climb of a long event.",
  steps: [R(10, 45, 65), S(105, 68), S(25, 88, "Sweet spot"), S(5, 60), R(5, 60, 45)],
});
push({
  id: "end-75-tempo",
  cat: "endurance",
  name: "Endurance 75 with tempo",
  about: "Z2 with one 15-minute tempo block in the middle.",
  steps: [R(10, 45, 65), S(25, 68), S(15, 82, "Tempo"), S(20, 68), R(5, 60, 45)],
});

// Climbing
push({
  id: "th-climb-repeats-4x8",
  cat: "threshold",
  name: "Climbing repeats 4×8 low cadence",
  about: "Four 8-minute climbs at threshold and 60-70 rpm, seated. Builds the strength to hold power on steep roads.",
  steps: [...WU_OPENERS(), X(4, [S(8, 97, "Climb 60-70 rpm"), S(4, 55, "Easy")]), cd(32)],
});
push({
  id: "tempo-lowcad-3x15",
  cat: "tempo",
  name: "Low-cadence tempo 3×15",
  about: "Tempo at 60-65 rpm, seated and smooth: muscular endurance for long climbs.",
  steps: [wu(45), X(3, [S(15, 82, "Tempo 60-65 rpm"), S(5, 55, "Easy")]), cd(45)],
});
push({
  id: "vo2-climb-5x5",
  cat: "vo2max",
  name: "Hill VO2max 5×5 seated/standing",
  about: "Five 5-minute efforts alternating a minute seated and a minute standing, like a steep climb. Equal recovery.",
  steps: [
    ...WU_OPENERS(),
    X(5, [
      S(1, 108, "Seated"),
      S(1, 110, "Standing"),
      S(1, 108, "Seated"),
      S(1, 110, "Standing"),
      S(1, 108, "Seated"),
      S(5, 50, "Easy"),
    ]),
    cd(25),
  ],
});
push({
  id: "ss-climb-long-2x25",
  cat: "sweetspot",
  name: "Long climb 2×25",
  about:
    "Two 25-minute climbs at sweet spot that end with 3 minutes at threshold, as climbs often get steeper at the top.",
  steps: [wu(50), X(2, [S(22, 89, "Climb"), S(3, 100, "Steep finish"), S(6, 55, "Easy")]), cd(50)],
});

// VO2max classics
push({
  id: "vo2-30-15-3x13",
  cat: "vo2max",
  name: "30/15s 3×13",
  about: "Three sets of 13 × 30 seconds hard, 15 seconds easy. A well-studied way to rack up time near VO2max.",
  steps: [...WU_OPENERS(), X(3, [X(13, [S(sec(30), 120, "On"), S(sec(15), 50, "Off")]), S(3, 50, "Easy")]), cd(30)],
});

// Sprint and crit
push({
  id: "sp-overgeared-8x12s",
  cat: "sprint",
  name: "Over-geared sprints 8×12s",
  about: "Seated sprints from a slow roll (about 50 rpm) in a big gear: strength for the jump. ERG mode off.",
  steps: [...WU_OPENERS(), S(5, 65), X(8, [S(sec(12), 190, "Big-gear sprint"), S(4, 50, "Easy")]), S(10, 65), cd(40)],
});
push({
  id: "sp-leadout-6x",
  cat: "sprint",
  name: "Lead-out sprints 6×",
  about: "30 seconds hard to wind up the speed, straight into a 10-second all-out sprint. Full recovery between.",
  steps: [
    ...WU_OPENERS(),
    S(5, 65),
    X(6, [S(sec(30), 120, "Lead-out"), S(sec(10), 200, "Sprint"), S(5, 50, "Easy")]),
    S(5, 65),
    cd(40),
  ],
});
push({
  id: "sp-repeat-3x3",
  cat: "sprint",
  name: "Repeated sprints 3×(3×10s)",
  about:
    "Three sets of three 10-second sprints with 50 seconds between: sprinting again when already tired, like a crit finish.",
  steps: [
    ...WU_OPENERS(),
    S(5, 65),
    X(3, [X(3, [S(sec(10), 190, "Sprint"), S(sec(50), 55, "Easy")]), S(6, 50, "Easy")]),
    S(5, 65),
    cd(40),
  ],
});
push({
  id: "sp-tired-3x10",
  cat: "sprint",
  name: "Sprint on tired legs 3×10",
  about:
    "Three 10-minute sweet spot blocks, each finished with a 15-second sprint. Teaches you to sprint at the end of a hard race.",
  steps: [wu(30), X(3, [S(10, 89, "Sweet spot"), S(sec(15), 180, "Sprint"), S(5, 50, "Easy")]), cd(30)],
});
push({
  id: "an-bridge-6x",
  cat: "anaerobic",
  name: "Bridge and hold 6×",
  about: "45 seconds very hard to close a gap, then hold 3 minutes at sweet spot to stay in the move.",
  steps: [...WU_OPENERS(), X(6, [S(sec(45), 140, "Bridge"), S(3, 90, "Hold"), S(4, 50, "Easy")]), cd(40)],
});

// Time trial
push({
  id: "th-tt-pacing-60",
  cat: "threshold",
  name: "TT pacing 60",
  about:
    "Twenty minutes each at tempo, sweet spot and threshold without a break: practice for pacing a long time trial evenly.",
  aboutHr:
    "An hour without a break: 20 minutes at tempo, then 40 minutes at threshold. Practice for pacing a long time trial evenly.",
  steps: [wu(60), S(20, 85, "Tempo"), S(20, 91, "Sweet spot"), S(20, 97, "Threshold"), cd(60)],
});
push({
  id: "th-tt-2x20-race",
  cat: "threshold",
  name: "TT efforts 2×20 at FTP",
  about:
    "Two 20-minute efforts at 100% with a strong finish: the last 2 minutes of each at 105%. Ride your TT position.",
  aboutHr:
    "Two 20-minute efforts at threshold with a strong finish: push a little harder in the last 2 minutes of each. Ride your TT position.",
  steps: [...WU_OPENERS(), X(2, [S(18, 99, "TT pace"), S(2, 105, "Finish"), S(8, 55, "Easy")]), cd(40)],
});

// ---- library expansion (2026-12): short sessions, openers, durability, race simulations, published protocols, tests, cadence ----
// Structures from common coaching practice and published sports-science protocols, written for this library.

// Short sessions (under 45 min) for busy days
for (const m of [30, 40])
  push({
    id: `end-${m}`,
    cat: "endurance",
    name: `Endurance ${m}`,
    about: "A short steady Z2 ride. Better than skipping the day.",
    steps: [R(5, 45, 65), S(m - 8, 68), R(3, 60, 45)],
  });
push({
  id: "end-40-spinups",
  cat: "endurance",
  name: "Endurance 40 with spin-ups",
  about: "Short Z2 ride with 30-second spin-ups at 110+ rpm every 5 minutes. Smooth pedalling, not more power.",
  steps: [R(5, 45, 65), X(5, [S(sec(30), 68, "Fast cadence 110+"), S(4.5, 68, "Endurance")]), S(4, 66), R(3, 60, 45)],
});
EX("ss-x-20", "sweetspot", "Sweet spot 20", "One 20-minute sweet spot block in a short ride.", [
  S(20, 90, "Sweet spot"),
]);
EX("ss-x-4x6", "sweetspot", "Sweet spot 4×6", "Four short sweet spot blocks with 2-minute recoveries.", [
  X(4, [S(6, 92, "Sweet spot"), S(2, 55, "Easy")]),
]);
EX("th-x-2x8", "threshold", "Threshold 2×8", "Two 8-minute efforts at FTP.", [
  X(2, [S(8, 99, "Threshold"), S(4, 55, "Easy")]),
]);
EX("th-x-ou-2x6", "threshold", "Over-unders 2×6", "Two 6-minute blocks of 1 minute at 95% and 1 minute at 108%.", [
  X(2, [X(3, [S(1, 95, "Under"), S(1, 108, "Over")]), S(4, 55, "Easy")]),
]);
EX("th-x-20", "threshold", "Threshold 20", "One 20-minute effort just under FTP.", [S(20, 96, "Threshold")]);
EX("vo2-x-3x3", "vo2max", "VO2max 3×3", "Three 3-minute efforts: the shortest useful VO2max session.", [
  X(3, [S(3, 115, "VO2max"), S(3, 50, "Easy")]),
]);
EX("vo2-x-40-20", "vo2max", "40/20s 2×6", "Two sets of 40 seconds hard, 20 seconds easy.", [
  X(2, [X(6, [S(sec(40), 120, "On"), S(sec(20), 50, "Off")]), S(4, 50, "Easy")]),
]);
EX("vo2-x-8x1", "vo2max", "VO2max 8×1", "One minute hard, one minute easy, eight times.", [
  X(8, [S(1, 122, "VO2max"), S(1, 50, "Easy")]),
]);
EX("an-x-20-10", "anaerobic", "20/10s 2×8", "Two sets of 8 × 20 seconds very hard, 10 seconds easy.", [
  X(2, [X(8, [S(sec(20), 145, "On"), S(sec(10), 50, "Off")]), S(4, 50, "Easy")]),
]);
EX("sp-x-4x15s", "sprint", "Sprints 4×15s", "Four all-out sprints with full recovery. ERG mode off.", [
  S(4, 65),
  X(4, [S(sec(15), 200, "Sprint"), S(sec(225), 50, "Easy")]),
]);

// Recovery, and pre-race openers (own category: light, but not for a recovery day, and plans never pick them)
push({
  id: "rec-flush-25",
  cat: "recovery",
  name: "Flush 25",
  about: "Very easy spinning after a race or a hard group ride. Light gear, high cadence.",
  steps: [R(3, 40, 50), S(19, 48, "Easy, cadence 90-100 rpm"), R(3, 50, 40)],
});
push({
  id: "rec-40-highcad",
  cat: "recovery",
  name: "Easy spin 40 with high cadence",
  about: "Recovery ride with 1-minute pick-ups at 100-110 rpm. The power stays easy.",
  steps: [R(5, 40, 50), X(5, [S(1, 52, "Cadence 100-110 rpm"), S(4, 50, "Easy")]), S(5, 50), R(5, 50, 40)],
});
push({
  id: "rec-60-drills",
  cat: "recovery",
  name: "Pedalling drills 60",
  about: "Easy hour with single-leg drills and high-cadence spin-ups for a smoother pedal stroke.",
  steps: [
    R(8, 40, 52),
    X(3, [S(1, 50, "Left leg only"), S(1, 50, "Right leg only"), S(2, 50, "Both legs")]),
    S(10, 52),
    X(4, [S(1, 54, "Fast cadence 110+"), S(3, 50, "Normal cadence")]),
    S(12, 52),
    R(6, 52, 40),
  ],
});
push({
  id: "rec-75",
  cat: "recovery",
  name: "Easy spin 75",
  about: "A long, very easy ride for an active rest day. Well below endurance pace.",
  steps: [R(5, 40, 52), S(65, 52), R(5, 52, 40)],
});
push({
  id: "open-30",
  cat: "openers",
  name: "Pre-race openers 30",
  about:
    "The day before a race: easy riding with three short efforts to wake the legs. You should finish fresher than you started.",
  steps: [
    R(8, 45, 65),
    X(3, [S(1, 105, "Opener"), S(2, 50, "Easy")]),
    X(3, [S(sec(10), 160, "Jump"), S(sec(110), 50, "Easy")]),
    R(7, 55, 40),
  ],
});
push({
  id: "open-45",
  cat: "openers",
  name: "Pre-race openers 45",
  about: "Day before a race: a short tempo build, then a few hard 30-second efforts. Short and sharp, not tiring.",
  steps: [
    R(10, 45, 65),
    R(5, 70, 90, "Build to tempo"),
    S(5, 55, "Easy"),
    X(3, [S(sec(30), 120, "Opener"), S(2.5, 50, "Easy")]),
    S(9, 55),
    R(7, 55, 40),
  ],
});

// Durability: hard work at the end of a long ride, when you're already tired (what decides long races)
const DUR = (id: string, cat: string, name: string, about: string, z2: number, main: Step[]) =>
  push({ id, cat, name, about, steps: [R(10, 45, 65), S(z2, 68, "Endurance"), ...main, CD(8)] });
DUR(
  "dur-120-th-3x8",
  "threshold",
  "Long ride + threshold 3×8 (2h)",
  "75 minutes of Z2, then three 8-minute efforts at FTP on tired legs.",
  75,
  [X(3, [S(8, 97, "Threshold"), S(4, 55, "Easy")])],
);
DUR(
  "dur-150-th-2x15",
  "threshold",
  "Long ride + threshold 2×15 (2h30)",
  "Long Z2 then two 15-minute threshold efforts. Hold the power when the legs are heavy.",
  90,
  [X(2, [S(15, 95, "Threshold"), S(6, 55, "Easy")])],
);
DUR(
  "dur-120-vo2-5x3",
  "vo2max",
  "Long ride + VO2max 5×3 (2h)",
  "80 minutes of Z2 then five 3-minute VO2max efforts. Eat well before the hard part.",
  80,
  [X(5, [S(3, 112, "VO2max"), S(3, 50, "Easy")])],
);
DUR(
  "dur-180-vo2-4x4",
  "vo2max",
  "Long ride + VO2max 4×4 (3h)",
  "Two and a half hours of Z2 then four 4-minute efforts: the end of a long race.",
  130,
  [X(4, [S(4, 110, "VO2max"), S(4, 50, "Easy")])],
);
DUR(
  "dur-150-ss-3x12",
  "sweetspot",
  "Long ride + sweet spot 3×12 (2h30)",
  "Long Z2 then three sweet spot blocks. Fuel 60-90 g of carbs per hour.",
  87,
  [X(3, [S(12, 90, "Sweet spot"), S(5, 55, "Easy")])],
);
DUR(
  "dur-180-ss-2x20",
  "sweetspot",
  "Long ride + sweet spot 2×20 (3h)",
  "Two hours of Z2 then two 20-minute sweet spot blocks, like the last climbs of a long day.",
  115,
  [X(2, [S(20, 89, "Sweet spot"), S(6, 55, "Easy")])],
);
DUR(
  "dur-120-sp-6x10s",
  "sprint",
  "Long ride + sprints (2h)",
  "90 minutes of Z2, then six sprints: the finish of a long road race. ERG mode off.",
  90,
  [X(6, [S(sec(10), 190, "Sprint"), S(sec(170), 55, "Easy")])],
);
DUR(
  "dur-150-an-6x1",
  "anaerobic",
  "Long ride + anaerobic 6×1 (2h30)",
  "Long Z2 then six hard minutes: attacks late in a race.",
  105,
  [X(6, [S(1, 128, "Hard"), S(3, 50, "Easy")])],
);

// Mixed sessions and race simulations
push({
  id: "mix-th-vo2",
  cat: "threshold",
  name: "Threshold 2×10 + VO2max 4×2",
  about: "Two threshold blocks, then four 2-minute VO2max efforts on top. Two kinds of fitness in one ride.",
  steps: [
    ...WU_OPENERS(),
    X(2, [S(10, 98, "Threshold"), S(4, 55, "Easy")]),
    S(4, 55, "Easy"),
    X(4, [S(2, 118, "VO2max"), S(2, 50, "Easy")]),
    cd(60),
  ],
});
push({
  id: "mix-ss-vo2",
  cat: "sweetspot",
  name: "Sweet spot 2×15 + 5×1 hard",
  about: "Two sweet spot blocks, then five 1-minute efforts to finish. Hard efforts on tired legs.",
  steps: [
    wu(60),
    X(2, [S(15, 90, "Sweet spot"), S(5, 55, "Easy")]),
    X(5, [S(1, 120, "Hard"), S(2, 50, "Easy")]),
    cd(60),
  ],
});
push({
  id: "mix-vo2-sprint",
  cat: "vo2max",
  name: "VO2max 5×3 + sprints",
  about: "Five 3-minute VO2max efforts, then four short sprints. ERG mode off for the sprints.",
  steps: [
    ...WU_OPENERS(),
    X(5, [S(3, 115, "VO2max"), S(3, 50, "Easy")]),
    S(5, 55),
    X(4, [S(sec(10), 190, "Sprint"), S(sec(170), 50, "Easy")]),
    cd(45),
  ],
});
push({
  id: "race-road-90",
  cat: "threshold",
  name: "Road race simulation 90",
  about: "Tempo riding with surges, three 5-minute climbs above FTP and a hard finish: a road race in 90 minutes.",
  steps: [
    R(10, 45, 70),
    X(3, [
      S(10, 78, "Tempo"),
      X(3, [S(sec(20), 130, "Surge"), S(sec(40), 80, "Tempo")]),
      S(5, 104, "Climb"),
      S(3, 55, "Easy"),
    ]),
    S(10, 75, "Bunch"),
    S(1, 130, "Attack"),
    S(sec(15), 190, "Sprint"),
    S(4, 55, "Easy"),
    R(8, 60, 40, "Cool-down"),
  ],
});
push({
  id: "race-crit-60",
  cat: "anaerobic",
  name: "Crit simulation 3×8",
  about: "Three sets of 8 × 15 seconds hard out of the corners, 45 seconds at tempo. Then a sprint.",
  steps: [
    ...WU_OPENERS(),
    X(3, [X(8, [S(sec(15), 160, "Jump"), S(sec(45), 82, "Tempo")]), S(5, 50, "Easy")]),
    S(sec(15), 190, "Sprint"),
    S(4, 50, "Easy"),
    cd(45),
  ],
});
push({
  id: "race-gravel-120",
  cat: "tempo",
  name: "Gravel race simulation 2h",
  about:
    "Long tempo with punchy 1-minute rises every 10 minutes, like a rolling gravel course. Fuel as you would in the race.",
  steps: [
    R(10, 45, 70),
    X(6, [S(9, 78, "Tempo"), S(1, 115, "Punchy rise")]),
    S(30, 68, "Endurance"),
    X(2, [S(9, 80, "Tempo"), S(1, 118, "Punchy rise")]),
    R(10, 60, 40, "Cool-down"),
  ],
});
push({
  id: "race-group-90",
  cat: "tempo",
  name: "Fast group ride 90",
  about: "Z2 and tempo with 30-second surges, like taking pulls and closing gaps in a fast group.",
  steps: [
    R(10, 45, 70),
    S(15, 68),
    X(4, [X(4, [S(sec(30), 125, "Surge"), S(2.5, 80, "Tempo")]), S(3, 65, "Sit in")]),
    S(5, 68),
    R(8, 60, 40, "Cool-down"),
  ],
});
push({
  id: "race-hillclimb-sim",
  cat: "threshold",
  name: "Hill climb simulation",
  about:
    "A 16-minute climb paced the way you'd race it: 10 minutes at FTP, 5 just above and an all-out last minute. Twice.",
  aboutHr:
    "A 16-minute climb paced the way you'd race it: 15 minutes at threshold, a little harder towards the end, and an all-out last minute. Twice.",
  steps: [
    ...WU_OPENERS(),
    X(2, [S(10, 100, "Climb"), S(5, 105, "Steeper"), S(1, 120, "To the top"), S(8, 50, "Easy")]),
    cd(40),
  ],
});
push({
  id: "race-breakaway",
  cat: "threshold",
  name: "Breakaway simulation 3×10",
  about: "Attack for 2 minutes to get away, then hold just under FTP for 8 minutes to stay away.",
  steps: [...WU_OPENERS(), X(3, [S(2, 115, "Attack"), S(8, 93, "Hold the gap"), S(5, 55, "Easy")]), cd(40)],
});
push({
  id: "race-sprint-finish",
  cat: "sprint",
  name: "Sprint finish simulation",
  about: "Tempo, then three lead-outs: a minute fast, 20 seconds harder and a 10-second sprint. ERG mode off.",
  steps: [
    ...WU_OPENERS(),
    S(20, 78, "Tempo"),
    S(5, 55),
    X(3, [S(1, 105, "Lead-out"), S(sec(20), 125, "Wind up"), S(sec(10), 200, "Sprint"), S(5, 50, "Easy")]),
    cd(45),
  ],
});

// Published protocols (our own versions of well-studied interval structures)
push({
  id: "vo2-30-15-2x13",
  cat: "vo2max",
  name: "30/15s 2×13",
  about:
    "Two sets of 13 × 30 seconds hard, 15 seconds easy: the short-interval session studied by Rønnestad, in a shorter form.",
  steps: [...WU_OPENERS(), X(2, [X(13, [S(sec(30), 120, "On"), S(sec(15), 50, "Off")]), S(3, 50, "Easy")]), cd(40)],
});
push({
  id: "vo2-30-15-4x10",
  cat: "vo2max",
  name: "30/15s 4×10",
  about: "Four sets of 10 × 30 seconds hard, 15 seconds easy. Lots of time near VO2max in short bites.",
  steps: [...WU_OPENERS(), X(4, [X(10, [S(sec(30), 118, "On"), S(sec(15), 50, "Off")]), S(3, 50, "Easy")]), cd(50)],
});
push({
  id: "vo2-30-30-1x20",
  cat: "vo2max",
  name: "30/30s 20 min",
  about: "20 minutes of 30 seconds hard, 30 seconds easy without a break, as in Billat's 30-30 sessions.",
  steps: [...WU_OPENERS(), X(20, [S(sec(30), 120, "On"), S(sec(30), 55, "Off")]), S(5, 55), cd(40)],
});
push({
  id: "vo2-8x2-30",
  cat: "vo2max",
  name: "VO2max 8×2:30",
  about: "Eight 2½-minute efforts with 5 minutes easy, after the Laursen-style sessions at peak aerobic power.",
  steps: [...WU_OPENERS(), X(8, [S(2.5, 115, "VO2max"), S(5, 50, "Easy")]), cd(70)],
});
push({
  id: "th-4x16",
  cat: "threshold",
  name: "Threshold 4×16",
  about:
    "Four 16-minute efforts just under FTP with 3 minutes between, like Seiler's long-interval sessions. Even pacing.",
  steps: [...WU_OPENERS(), X(4, [S(16, 93, "Threshold"), S(3, 55, "Easy")]), cd(70)],
});
push(
  intervals(
    "th",
    "threshold",
    "Threshold",
    4,
    15,
    95,
    5,
    55,
    "Four 15-minute efforts at FTP. A big session: fuel it.",
    { openers: true },
  ),
);
push(
  intervals(
    "th",
    "threshold",
    "Threshold",
    2,
    30,
    94,
    8,
    55,
    "Two 30-minute efforts just under FTP. Builds the long sustained power of time trials.",
    { openers: true },
  ),
);
push({
  id: "th-norway-5x6",
  cat: "threshold",
  name: "Threshold 5×6, short rests",
  about:
    "Five 6-minute efforts just under FTP with only 1 minute between, the Norwegian way: lots of time at threshold, controlled.",
  steps: [...WU_OPENERS(), X(5, [S(6, 95, "Threshold"), S(1, 55, "Easy")]), cd(45)],
});
push({
  id: "th-norway-10x3",
  cat: "threshold",
  name: "Threshold 10×3, short rests",
  about: "Ten 3-minute efforts at FTP with 1 minute between. Short reps keep the effort controlled.",
  steps: [...WU_OPENERS(), X(10, [S(3, 98, "Threshold"), S(1, 55, "Easy")]), cd(45)],
});
push({
  id: "an-sit-4x30",
  cat: "anaerobic",
  name: "All-out 4×30s",
  about:
    "Four 30-second all-out efforts with 4 minutes of easy spinning, the sprint-interval protocol from Gibala's studies. ERG mode off.",
  steps: [...WU_OPENERS(), X(4, [S(sec(30), 170, "All out"), S(4, 45, "Easy")]), cd(30)],
});
push({
  id: "an-sit-6x30",
  cat: "anaerobic",
  name: "All-out 6×30s",
  about:
    "Six 30-second all-out efforts with 4 minutes easy. Very hard on the body for its length: keep it rare. ERG mode off.",
  steps: [...WU_OPENERS(), X(6, [S(sec(30), 165, "All out"), S(4, 45, "Easy")]), cd(40)],
});
push({
  id: "an-20-40-3x10",
  cat: "anaerobic",
  name: "20/40s 3×10",
  about: "Three sets of 10 × 20 seconds hard, 40 seconds easy. Repeated hard efforts like a hilly race.",
  steps: [...WU_OPENERS(), X(3, [X(10, [S(sec(20), 140, "On"), S(sec(40), 55, "Off")]), S(5, 50, "Easy")]), cd(50)],
});

// Tests
push({
  id: "test-cp-3-12",
  cat: "test",
  name: "Critical power test 3 + 12",
  about:
    "All out for 3 minutes, 30 minutes easy, then all out for 12 minutes. The two averages give your critical power (close to FTP) and your anaerobic reserve.",
  steps: [
    R(15, 45, 75, "Warm-up"),
    X(3, [S(sec(30), 110, "Opener"), S(sec(90), 55, "Easy")]),
    S(5, 55),
    S(3, 125, "Test: all out 3 min"),
    S(30, 50, "Easy"),
    S(12, 103, "Test: all out 12 min"),
    CD(10),
  ],
});
push({
  id: HR_TEST,
  cat: "test",
  name: "Heart rate test 30 min",
  about:
    "Thirty minutes as hard as you can hold evenly, on your own. Your average heart rate over the last 20 minutes is your threshold heart rate. No power meter needed.",
  steps: [
    R(15, 45, 75, "Warm-up"),
    S(5, 55, "Easy"),
    S(30, 100, "As hard as you can hold"),
    R(10, 55, 40, "Cool-down"),
  ],
});
push({
  id: FIRST_HR_TEST,
  cat: "test",
  first: true,
  name: "First zones test",
  about:
    "Four steps by feel, from easy to as hard as you can hold, with no targets to follow. Wear a heart rate strap or watch: the highest heart rate you reach sets your first zones. Best on a quiet road, a steady climb or a trainer. Stop if you feel unwell.",
  steps: [
    R(8, 45, 60, "Warm-up"),
    S(4, 65, "Easy: full sentences"),
    S(4, 82, "Steady: short sentences"),
    S(3, 98, "Hard: a few words"),
    S(3, 112, "As hard as you can hold"),
    CD(8),
  ],
});
push({
  id: ZONE_CHECK,
  cat: "test",
  first: true,
  name: "Zone check",
  about:
    "One block in each zone, from Z2 to Z6, with easy riding between. The harder the block, the shorter it is. Notice how each one feels. In Z2 you can talk in full sentences, in Z4 only a few words, in Z5 not at all. If that doesn't fit, your numbers are off. Best a few days after a test.",
  steps: [
    R(8, 45, 65, "Warm-up"),
    S(6, 65, "Z2: full sentences"),
    S(2, 50, "Easy"),
    S(4, 80, "Z3: short sentences"),
    S(2, 50, "Easy"),
    S(3, 93, "Z4: a few words"),
    S(3, 50, "Easy"),
    S(2, 108, "Z5: no talking"),
    S(3, 50, "Easy"),
    S(1, 125, "Z6: very hard, short"),
    CD(6),
  ],
});
push({
  id: "test-12min",
  cat: "test",
  name: "FTP test 12 min",
  about: "A single 12-minute effort as hard as you can hold evenly. FTP is about 92% of the average.",
  steps: [
    R(15, 45, 75, "Warm-up"),
    X(3, [S(sec(30), 110, "Opener"), S(sec(90), 55, "Easy")]),
    S(5, 55),
    S(12, 105, "Test: as hard as you can hold"),
    CD(10),
  ],
});
push({
  id: "test-sprint",
  cat: "test",
  name: "Sprint and 30-second test",
  about:
    "Two all-out 10-second sprints for peak power, then an all-out 30 seconds for anaerobic capacity. ERG mode off.",
  steps: [
    R(15, 45, 75, "Warm-up"),
    X(3, [S(sec(10), 150, "Opener"), S(sec(110), 55, "Easy")]),
    S(5, 55),
    X(2, [S(sec(10), 220, "Test: sprint"), S(5, 50, "Easy")]),
    S(sec(30), 170, "Test: all out 30s"),
    S(5, 50, "Easy"),
    CD(10),
  ],
});
push({
  id: "test-3min",
  cat: "test",
  name: "3-minute all-out test",
  about:
    "Three minutes all out from the start, holding nothing back. The power you can still push at the end is close to your critical power.",
  steps: [
    R(15, 45, 75, "Warm-up"),
    X(3, [S(sec(30), 110, "Opener"), S(sec(90), 55, "Easy")]),
    S(5, 55),
    S(3, 130, "Test: all out 3 min"),
    S(10, 50, "Easy"),
    CD(8),
  ],
});

// Cadence and torque
push({
  id: "tempo-torque-5x5",
  cat: "tempo",
  name: "Torque tempo 5×5",
  about:
    "Tempo at 55-60 rpm, seated, upper body still. Strength on the bike without the gym. Stop if your knees complain.",
  steps: [wu(25), X(5, [S(5, 82, "Low cadence 55-60 rpm"), S(3, 55, "Normal cadence")]), cd(25)],
});
push({
  id: "ss-highcad-3x10",
  cat: "sweetspot",
  name: "High-cadence sweet spot 3×10",
  about: "Sweet spot at 100-105 rpm. Teaches you to hold power with a fast, smooth pedal stroke.",
  steps: [wu(30), X(3, [S(10, 89, "Cadence 100-105 rpm"), S(4, 55, "Easy")]), cd(30)],
});
push({
  id: "end-75-spinups",
  cat: "endurance",
  name: "Endurance 75 with spin-ups",
  about: "Z2 with a 1-minute spin-up every 5 minutes, building cadence to 120 rpm without bouncing.",
  steps: [R(10, 45, 65), X(10, [S(1, 68, "Spin-up 100-120 rpm"), S(4, 68, "Normal cadence")]), S(10, 68), R(5, 60, 45)],
});
push({
  id: "an-torque-6x30",
  cat: "anaerobic",
  name: "Torque efforts 6×30s",
  about: "30 seconds hard in a big gear at 50-60 rpm, seated. Strength for steep ramps. ERG mode off.",
  steps: [...WU_OPENERS(), X(6, [S(sec(30), 125, "Low cadence 50-60 rpm"), S(4, 50, "Easy")]), cd(40)],
});
push({
  id: "th-cadence-3x9",
  cat: "threshold",
  name: "Threshold cadence ladder 3×9",
  about: "Threshold blocks of 3 minutes each at 70, 90 and 105 rpm. Same power, different cadence.",
  steps: [
    ...WU_OPENERS(),
    X(3, [S(3, 96, "Cadence 70 rpm"), S(3, 96, "Cadence 90 rpm"), S(3, 96, "Cadence 105 rpm"), S(5, 55, "Easy")]),
    cd(40),
  ],
});
push({
  id: "end-90-legs",
  cat: "endurance",
  name: "Endurance 90 with single-leg drills",
  about: "Steady Z2 with sets of single-leg pedalling in the middle (clip one foot out on the trainer).",
  steps: [
    R(10, 45, 65),
    S(25, 68),
    X(4, [S(1, 60, "Left leg only"), S(1, 60, "Right leg only"), S(4, 68, "Both legs")]),
    S(26, 68),
    R(5, 60, 45),
  ],
});

// ---- maths ----

// Expand repeats into a flat list of steady/ramp segments.
export function flatten(steps: any): any[] {
  const out = [];
  for (const s of steps) {
    if (s.reps) for (let i = 0; i < s.reps; i++) out.push(...flatten(s.steps));
    else out.push(s);
  }
  return out;
}

const pAt = (seg: any, t: number) => (seg.p != null ? seg.p : seg.from + ((seg.to - seg.from) * t) / seg.d);

// Duration, normalised intensity (IF), training load (TSS) and seconds in each zone.
export function metrics(steps: any, sport = "ride") {
  const segs = flatten(steps);
  const workP = workAbove(sport);
  let dur = 0,
    p4 = 0,
    work = 0;
  const zoneSecs = zonesFor(sport).map(() => 0);
  for (const s of segs) {
    for (let t = 0; t < s.d; t++) {
      const p = pAt(s, t + 0.5) / 100;
      p4 += p ** 4;
      zoneSecs[zoneIn(p * 100, sport) - 1]++;
    }
    dur += s.d;
    if (s.p != null && s.p > workP) work += s.d;
  }
  const IF = dur ? (p4 / dur) ** 0.25 : 0;
  return {
    duration: dur,
    if: Math.round(IF * 100) / 100,
    tss: Math.round((dur / 3600) * IF * IF * 100),
    work,
    zoneSecs,
  };
}

// Main zone of a workout: the highest zone it spends at least 5% of its time in (sprints: a minute is enough).
// Time in Z7 counts for Z6 too, so an effort that goes through both isn't missed.
// Runs need 5 minutes there, so a few strides don't make an easy run a speed session.
const mainZone = (m: any, sport = "ride") => {
  const need = sport === "run" ? Math.max(300, m.duration * 0.05) : Math.min(60, m.duration * 0.05);
  for (let z = m.zoneSecs.length; z >= 1; z--)
    if (m.zoneSecs[z - 1] + (z === 6 ? m.zoneSecs[6] || 0 : 0) >= need) return z;
  return 1;
};

// Level 1-10 within its category, from training load: lets a plan pick an easier or harder version.
function withLevels(list: any, cats = CATEGORIES) {
  for (const c of cats) {
    const ws = list.filter((w: any) => w.cat === c.id);
    const lo = Math.min(...ws.map((w: any) => w.tss)),
      hi = Math.max(...ws.map((w: any) => w.tss));
    for (const w of ws) w.level = hi > lo ? 1 + Math.round(((w.tss - lo) / (hi - lo)) * 9) : 5;
  }
  return list;
}

const ALL = [...RAW];
for (const w of GEN) if (!ALL.some((x) => x.id === w.id)) ALL.push(w);

const measured = (w: any) => {
  const m = metrics(w.steps, sportOf(w));
  return {
    ...w,
    duration: m.duration,
    tss: m.tss,
    if: m.if,
    work: m.work,
    zoneSecs: m.zoneSecs,
    zone: mainZone(m, sportOf(w)),
  };
};
// The cycling library. Plans, the coach and the AI pick rides from here.
export const WORKOUTS = withLevels(ALL.map(measured));
// The running library (runs.js), with the same numbers worked out.
export const RUN_WORKOUTS = withLevels(RUN_RAW.map(measured), RUN_CATEGORIES);
// A sport's library and categories.
// hr: only the rides that can be ridden by heart rate (goesByHr).
export const libraryFor = (sport: string, hr = false) => (sport === "run" ? RUN_WORKOUTS : hr ? HR_WORKOUTS : WORKOUTS);
// Whether a ride works without a power meter: its hard work is in efforts long enough for the heart rate to follow. A
// few short openers in the warm-up are fine (they go by feel), and so are the short ones of a recovery ride. Of the
// tests, only the ones that measure heart rate.
export function goesByHr(w: any): boolean {
  if (sportOf(w) === "run") return true;
  if (w.cat === "test") return [HR_TEST, FIRST_HR_TEST, ZONE_CHECK].includes(w.id);
  if (w.cat === "recovery" || w.cat === "openers") return true;
  if (w.cat === "sprint" || w.cat === "anaerobic") return false;
  const hard = flatten(w.steps).filter((s: any) => s.d > 0 && (s.p ?? 0) > 75);
  const short = hard.filter((s: any) => byFeel(s.p, s.d));
  const sum = (l: any[]) => l.reduce((t, s) => t + s.d, 0);
  return !short.length || (short.length <= 5 && sum(short) <= 0.25 * (sum(hard) - sum(short)));
}
const HR_WORKOUTS = WORKOUTS.filter(goesByHr);
export const categoriesFor = (sport: string) => (sport === "run" ? RUN_CATEGORIES : CATEGORIES);
// Workouts the coach built for you (plan.custom), registered when the plan is loaded (sync.js), so every page,
// check and sync finds them like library workouts.
const CUSTOM = new Map<string, any>();
// Ids are unique, so earlier ones are kept (a plan read before a save still finds its rides).
export function useCustom(defs: any) {
  for (const d of Object.values(defs || {}) as any[])
    if (d && d.id && Array.isArray(d.steps)) CUSTOM.set(d.id, describe(d));
}
// A workout definition { id, cat, name, about, steps } with its duration, load, zones and level worked out.
export function describe(def: any) {
  const m = metrics(def.steps, sportOf(def));
  const same = libraryFor(sportOf(def)).filter((w: any) => w.cat === def.cat);
  const lo = Math.min(...same.map((w: any) => w.tss)),
    hi = Math.max(...same.map((w: any) => w.tss));
  const level = same.length && hi > lo ? Math.max(1, Math.min(10, 1 + Math.round(((m.tss - lo) / (hi - lo)) * 9))) : 5;
  return {
    ...def,
    duration: m.duration,
    tss: m.tss,
    if: m.if,
    work: m.work,
    zoneSecs: m.zoneSecs,
    zone: mainZone(m, sportOf(def)),
    level,
    custom: true,
  };
}
export const workoutById = (id: any) =>
  WORKOUTS.find((w: any) => w.id === id) || RUN_WORKOUTS.find((w: any) => w.id === id) || CUSTOM.get(id) || null;

// ---- by heart rate ----

/** What a workout is, in words that fit what the rider goes by. u: its units (sport.ts unitsFor), or exportBy's opts. */
export const aboutFor = (w: any, u: any): string => {
  const about = String(w?.about || "");
  return u?.by === "hr" && sportOf(w) === "ride" ? w.aboutHr || about.replace(/\bFTP\b/g, "threshold") : about;
};

// Efforts that differ only within one heart rate zone (85% and 90% of FTP) have the same bpm to aim for, so by heart
// rate they are one longer step. Only efforts that build are joined: ones that go up and down, or are told apart by a
// cue (cadence, "Z4: a few words"), stay as they are, and so do short ones that go by feel or pace.
// u: the units the steps are shown in; without heart rate targets the steps come back unchanged.
export function joinSteps(steps: Step[], u: any): Step[] {
  if (u?.by !== "hr" || !steps) return steps;
  const long = (s: any) => u.sport !== "run" || s.d >= HR_MIN_SECS;
  const effort = (s: any) => s.p != null && s.p > u.work && long(s) && !byFeel(s.p, s.d);
  const cue = (s: any) => /:/.test(s.label || "") || !!cadenceOf(s.label);
  const same = (a: any, b: any) =>
    effort(a) &&
    effort(b) &&
    u.at(a.p, a.d) === u.at(b.p, b.d) &&
    (a.label === b.label || (b.p > a.p && !cue(a) && !cue(b)));
  const out: any[] = [];
  // The step so far, with its last and its longest part (which names it; the harder one when they are as long).
  let last: any = null,
    main: any = null,
    joined = false;
  for (const s of steps as any[]) {
    if (s.reps) {
      out.push({ ...s, steps: joinSteps(s.steps, u) });
      last = null;
    } else if (last && same(last, s)) {
      const a = out[out.length - 1],
        d = a.d + s.d;
      if (s.d >= main.d) main = s;
      const { label, ...rest } = a;
      out[out.length - 1] = {
        ...rest,
        d,
        p: (a.p * a.d + s.p * s.d) / d,
        ...(main.label ? { label: main.label } : {}),
      };
      last = s;
      joined = true;
    } else {
      out.push(s);
      last = main = s;
    }
  }
  if (!joined) return out;
  // "Step 1, 2, 3" are counted again; a single one left needs no number.
  const numbered = out.filter((s) => /^Step \d+$/.test(s.label || ""));
  return out.map((s) => {
    const n = numbered.indexOf(s);
    if (n < 0) return s;
    const { label, ...rest } = s;
    return numbered.length > 1 ? { ...rest, label: `Step ${n + 1}` } : rest;
  });
}
const rows = (steps: any[]): number => steps.reduce((n, s) => n + (s.reps ? rows(s.steps) : 1), 0);
/** How many rows the step list has. */
export const stepCount = (steps: Step[], u: any = null): number => rows(joinSteps(steps, u));
/** Whether a workout has steps that are joined for these targets (owner.ts thresholds). */
export const joinsSteps = (w: any, thr: any) => stepCount(w.steps, unitsFor(sportOf(w), thr)) < stepCount(w.steps);

// ---- Intervals.icu workout text ----

const dur = (s: number) =>
  s % 3600 === 0 ? `${s / 3600}h` : s % 60 === 0 ? `${s / 60}m` : s > 60 ? `${Math.floor(s / 60)}m${s % 60}s` : `${s}s`;
// Cadence target of a ride step, read from its label ("Low cadence 60-65 rpm", "Fast cadence 110+", "Climb 60-70 rpm",
// "Normal cadence"), as Intervals.icu text ("60-65rpm"). Intervals.icu carries it into the .zwo/.fit files that
// trainer apps and head units load. Labels that don't speak of cadence or rpm give none.
export function cadenceOf(label?: string): string | null {
  const l = String(label || "").toLowerCase();
  if (!/cadence|rpm/.test(l)) return null;
  const ok = (n: number) => n >= 40 && n <= 150;
  let m = /(\d{2,3})\s*[-–]\s*(\d{2,3})\s*(?:rpm)?/.exec(l);
  if (m && ok(+m[1]) && ok(+m[2]) && +m[1] < +m[2]) return `${m[1]}-${m[2]}rpm`;
  m = /(\d{2,3})\s*\+/.exec(l);
  if (m && ok(+m[1])) return `${m[1]}-${+m[1] + 10}rpm`;
  m = /(\d{2,3})\s*rpm/.exec(l) || /cadence\s*(?:of\s*)?(\d{2,3})\b/.exec(l);
  if (m && ok(+m[1])) return `${m[1]}rpm`;
  if (/normal cadence/.test(l)) return "85-95rpm";
  return null;
}
const rideLine = (s: any) => {
  const base = s.p != null ? `- ${dur(s.d)} ${s.p}%` : `- ${dur(s.d)} ramp ${s.from}-${s.to}%`;
  const cad = cadenceOf(s.label);
  return cad ? `${base} ${cad}` : base;
};
// Runs: with a known threshold pace (m/s), absolute paces (a small range around the target, slower first), which
// Garmin and other watches show as a pace target. Without one, % of the threshold pace set in Intervals.icu.
const runLine = (speed: any) => (s: any) => {
  const pc = (p: number) => fmtPace(paceAt(p, speed));
  if (!speed) return s.p != null ? `- ${dur(s.d)} ${s.p}% Pace` : `- ${dur(s.d)} ramp ${s.from}-${s.to}% Pace`;
  if (s.p != null) return `- ${dur(s.d)} ${pc(s.p - 2)}-${pc(s.p + 2)}/km Pace`;
  return `- ${dur(s.d)} ramp ${pc(s.from)}-${pc(s.to)}/km Pace`;
};

// Runs by heart rate: % of LTHR (Intervals.icu works out the bpm from the rider's LTHR), a small range around the
// target; ramps (warm-up, cool-down) as the range they cover. Reps under 2 minutes keep their pace target, since
// heart rate can't catch up with them.
const hrLine = (speed: any) => (s: any) => {
  if (s.d < HR_MIN_SECS && s.p != null) return runLine(speed)(s);
  if (s.p != null) return `- ${dur(s.d)} ${lthrPct(s.p) - 2}-${lthrPct(s.p) + 1}% LTHR`;
  const [a, b] = [lthrPct(s.from), lthrPct(s.to)].sort((x, y) => x - y);
  return `- ${dur(s.d)} ${a}-${b}% LTHR`;
};

// Runs by the rider's own heart rate zones: "Z2 HR", which Intervals.icu (and the watch) read as that zone's bpm
// range from the zones in its settings. A ramp goes by the zone of its middle. Short reps keep their pace.
// Rides by heart rate, the same way; a warm-up or cool-down covers the zones it goes through ("Z1-Z2 HR"), and a short
// hard step has no target (freeride), only its cue.
const rideHrLine = (zones: any) => (s: any) => {
  const cad = cadenceOf(s.label),
    end = cad ? ` ${cad}` : "";
  if (s.p != null && byFeel(s.p, s.d)) return `- Hard, by feel ${dur(s.d)} freeride${end}`;
  const z = (p: number) => hrZoneFor(p, zones || { max: [1, 2, 3, 4, 5] }, "ride")!;
  const a = z(s.p != null ? s.p : Math.min(s.from, s.to)),
    b = z(s.p != null ? s.p : Math.max(s.from, s.to));
  // Zones Intervals.icu doesn't have in its Ride settings: the bpm range as % of LTHR.
  if (zones && zones.from !== "ride" && zones.lthr) {
    const pc = (bpm: number) => Math.round((bpm / zones.lthr) * 100);
    return `- ${dur(s.d)} ${pc(a.lo || Math.round(a.hi * 0.8))}-${pc(b.hi)}% LTHR${end}`;
  }
  return `- ${dur(s.d)} ${a.n === b.n ? `Z${a.n}` : `Z${a.n}-Z${b.n}`} HR${end}`;
};
const hrZoneLine = (speed: any, zones: any) => (s: any) => {
  if (s.d < HR_MIN_SECS && s.p != null) return runLine(speed)(s);
  const z = hrZoneFor(s.p != null ? s.p : (s.from + s.to) / 2, zones);
  // Zones set in Watts Next: Intervals.icu doesn't know them, so the bpm range goes as % of LTHR.
  if (zones.from === "watts" && zones.lthr) {
    const pc = (bpm: number) => Math.round((bpm / zones.lthr) * 100);
    return `- ${dur(s.d)} ${pc(z!.lo || Math.round(z!.hi * 0.9))}-${pc(z!.hi)}% LTHR`;
  }
  return `- ${dur(s.d)} Z${z!.n} HR`;
};

// Intervals.icu has one level of repeats, so a repeat holding a repeat is written out set by set.
// opts: { sport: "ride" | "run", pace: threshold speed in m/s for runs, by: "pace" | "hr" (run targets),
//   hrZones: the rider's heart rate zones (owner.js), for "Z2 HR" targets; without them, % of LTHR }.
// A ride with by "hr" goes in heart rate zones too (rideHrLine). See exportBy for the opts of a workout's sport.
/** The opts for a workout, from the rider's thresholds (owner.ts thresholds). */
export const exportBy = (sport: string, thr: any) =>
  sport === "run"
    ? { sport, pace: thr?.pace, by: thr?.runBy, hrZones: thr?.hrZones }
    : thr?.rideBy === "hr"
      ? { sport, by: "hr", hrZones: thr.rideHr }
      : { sport };
// feel: no numbers to aim for yet, only how it should feel. watts: steps in watts, worked out from this FTP.
const feelCue = (p: number, run: boolean) =>
  p <= (run ? 87 : 75)
    ? "Easy, full sentences"
    : p <= (run ? 94 : 90)
      ? "Steady, short sentences"
      : p <= (run ? 101 : 105)
        ? "Hard, a few words"
        : "As hard as you can hold";
const feelLineOf = (run: boolean) => (s: any) =>
  `- ${feelCue(s.p ?? Math.max(s.from, s.to), run)} ${dur(s.d)}${run ? "" : " freeride"}`;
const wattLine = (ftp: number) => (s: any) =>
  `- ${dur(s.d)} ${Math.round(((s.p ?? (s.from + s.to) / 2) * ftp) / 100)}w`;
export function toIntervalsText(
  steps: Step[],
  { sport = "ride", pace = null, by = "pace", hrZones = null, feel = false, watts = null }: any = {},
) {
  const line = feel
    ? feelLineOf(sport === "run")
    : watts && sport !== "run"
      ? wattLine(watts)
      : sport === "run"
        ? by === "hr"
          ? hrZones?.max?.length
            ? hrZoneLine(pace, hrZones)
            : hrLine(pace)
          : runLine(pace)
        : by === "hr"
          ? rideHrLine(hrZones)
          : rideLine;
  // The same steps as the app shows. (Without zones a run's targets are % of LTHR, so any LTHR will do.)
  if (by === "hr" && !feel)
    steps = joinSteps(
      steps,
      unitsFor(
        sport,
        sport === "run"
          ? { runBy: "hr", hrZones, lthr: hrZones?.lthr || 100, pace }
          : { rideBy: "hr", rideHr: hrZones },
      ),
    );
  const blocks: string[] = [];
  let loose: string[] = [];
  const flush = () => {
    if (loose.length) blocks.push(loose.join("\n"));
    loose = [];
  };
  const emit = (s: any, name?: string) => {
    if (!s.reps) return loose.push(line(s));
    if (s.steps.some((x: any) => x.reps)) {
      for (let i = 0; i < s.reps; i++) for (const x of s.steps) emit(x, `Set ${i + 1}`);
      return;
    }
    flush();
    blocks.push([`${name || s.label || "Main set"} ${s.reps}x`, ...s.steps.map(line)].join("\n"));
  };
  for (const s of steps) emit(s);
  flush();
  return blocks.join("\n\n");
}
