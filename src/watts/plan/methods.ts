// Training methods: the goal profiles every plan is built from, distilled from well-known cycling plans and
// coaching methods (see docs/training-plans.md). One source for both builders: plan.js (the rules) reads the
// numbers, and the AI coach gets the same rules as text from rulesPrompt(). Pure data and functions, no I/O.
import type { Goal, Plan, Week } from "../../types.js";

export const isHardCat = (cat: string) =>
  !["endurance", "recovery", "easy", "long", "walkrun", "openers"].includes(cat);

// Shared limits.
export const LIMITS = {
  recoveryEvery: 4, // 3 weeks of load, then 1 easier week (Friel, TrainerRoad, British Cycling, Zwift)
  strengthRideMax: 60, // minutes: rides on the rider's strength days stay short and easy
  crunchedMinutes: 360, // up to 6 h a week counts as time-crunched (Carmichael): more intensity per hour
  defaultWeeks: 12,
};

export const LEVEL_SHIFT: Record<string, number> = { beginner: -2, intermediate: 0, advanced: 2 };

// Profiles. Keys: goal type, or "event:<focus>" for events.
//   split: share of the non-taper weeks for base / build / peak (peak 0 = no peak phase)
//   quality: hard-session categories per phase, in priority order (rotated week to week)
//   prefer: id fragments of workouts that suit the goal best (picked first when they fit)
//   hard: hard sessions a normal (intermediate, 4+ riding days) week gets per phase
//   long / easy: endurance flavour for the long ride / one other endurance ride, per phase
//     (an id fragment, e.g. "tempo" picks "Endurance 2h with 2 tempo blocks")
//   longMax: longest ride in minutes by level
//   hardShare: most of the week's riding time that may be in hard workouts
//   test: the test that ends a non-event plan; testBuild: also test at the start of the build phase
//   intensity: how the week's intensity is spread, for the AI prompt
//   focus: what the plan is for, in one line, for the AI prompt
const P = (o: any) => ({
  split: [0.45, 0.35, 0.2],
  hard: { base: 1, build: 2, peak: 2 },
  long: {},
  easy: {},
  longMax: { beginner: 120, intermediate: 180, advanced: 180 },
  hardShare: 0.6,
  test: "test-20",
  testBuild: false,
  prefer: [],
  intensity: "pyramidal: mostly endurance, some tempo and sweet spot, a little above threshold",
  ...o,
});

export const PROFILES: Record<string, any> = {
  fitness: P({
    label: "Get fitter and ride more",
    hint: "A balanced 12 weeks: endurance, sweet spot, then some threshold and VO2max. Ends with an FTP test.",
    quality: {
      base: ["sweetspot", "tempo"],
      build: ["sweetspot", "threshold", "vo2max"],
      peak: ["threshold", "vo2max", "sweetspot"],
      taper: ["vo2max"],
    },
    long: { build: "tempo" },
    focus: "general fitness: steady aerobic gains with a mix of sweet spot, threshold and VO2max",
  }),
  base: P({
    label: "Build my aerobic base",
    hint: "Polarised: lots of easy endurance, long rides that grow, and a few short sharp sessions.",
    split: [0.65, 0.35, 0],
    quality: { base: ["tempo", "sweetspot"], build: ["vo2max", "threshold"], peak: ["vo2max"], taper: ["vo2max"] },
    hard: { base: 1, build: 2, peak: 2 },
    prefer: ["4x8", "4x6", "3x6", "30-15", "tempo-60", "2x30", "3x20"],
    easy: { base: "cadence", build: "cadence" },
    longMax: { beginner: 150, intermediate: 210, advanced: 240 },
    hardShare: 0.5,
    intensity:
      "polarised (Seiler 80/20): about 80% of sessions pure Z1-Z2, the hard ones long VO2max or threshold efforts, little in between",
    focus: "aerobic base: more easy volume, a long ride that grows, few hard sessions",
  }),
  weight: P({
    label: "Lose weight",
    hint: "More regular, mostly steady riding with one or two interval days that lift your fitness.",
    split: [0.5, 0.5, 0],
    quality: {
      base: ["tempo", "sweetspot"],
      build: ["sweetspot", "vo2max", "tempo"],
      peak: ["sweetspot"],
      taper: ["sweetspot"],
    },
    hard: { base: 1, build: 2, peak: 2 },
    easy: { base: "upper", build: "upper", peak: "upper" },
    long: { build: "tempo" },
    longMax: { beginner: 150, intermediate: 180, advanced: 210 },
    hardShare: 0.5,
    intensity:
      "mostly upper Z2 for lots of steady time, one or two interval days (sweet spot, short VO2max) to raise fitness",
    focus:
      "weight loss: consistency and riding time first, steady endurance, intervals to lift fitness. Hard days are never fasted",
  }),
  ftp: P({
    label: "Raise my FTP",
    hint: "Sweet spot base, then threshold and VO2max. Tests at the start of the build and at the end.",
    split: [0.4, 0.4, 0.2],
    quality: {
      base: ["sweetspot", "tempo"],
      build: ["threshold", "sweetspot", "vo2max"],
      peak: ["threshold", "vo2max", "sweetspot"],
      taper: ["threshold"],
    },
    prefer: ["ou", "2x20", "3x15", "3x12", "progressive", "2x30", "3x20"],
    testBuild: true,
    focus: "raise FTP: lots of time at sweet spot and threshold, over-unders, with VO2max to lift the ceiling",
  }),
  climb: P({
    label: "Climb better",
    hint: "Long sweet spot and threshold efforts, low-cadence strength and climb simulations.",
    split: [0.4, 0.4, 0.2],
    quality: {
      base: ["tempo", "sweetspot"],
      build: ["sweetspot", "threshold", "vo2max"],
      peak: ["threshold", "vo2max", "sweetspot"],
      taper: ["threshold"],
    },
    prefer: ["climb", "cadence", "lowcad", "ladder", "ou", "2x20", "3x20", "5x5", "4x5", "4x8"],
    easy: { base: "lowcad", build: "lowcad" },
    long: { build: "tempo", peak: "ssfinish" },
    focus: "climbing: sustained power for 10-40 minute climbs, low-cadence strength, surges on the climb",
  }),
  sprint: P({
    label: "Sprint faster",
    hint: "Short all-out sprints and anaerobic efforts on fresh legs, on top of a solid base.",
    split: [0.35, 0.4, 0.25],
    quality: {
      base: ["sweetspot", "sprint", "tempo"],
      build: ["sprint", "anaerobic", "vo2max"],
      peak: ["sprint", "anaerobic", "vo2max"],
      taper: ["sprint"],
    },
    prefer: ["standing", "overgeared", "leadout", "sp-", "an-", "repeat"],
    easy: { base: "bursts", build: "sprints", peak: "sprints" },
    test: "test-profile",
    intensity:
      "endurance most days, short neuromuscular and anaerobic work on fresh legs, full recovery between sprints",
    focus: "sprinting: peak power and the jump, repeatable sprints, anaerobic capacity",
  }),
  "event:endurance": P({
    label: "Long ride or gran fondo",
    split: [0.45, 0.35, 0.2],
    quality: {
      base: ["sweetspot", "tempo"],
      build: ["sweetspot", "tempo", "threshold"],
      peak: ["threshold", "sweetspot", "vo2max"],
      taper: ["sweetspot"],
    },
    prefer: ["2x30", "3x20", "2x40", "tempo-60", "1x60", "3x25"],
    long: { base: "", build: "tempo", peak: "ssfinish" },
    longMax: { beginner: 150, intermediate: 210, advanced: 240 },
    focus:
      "a long event: a long ride that grows toward most of the event's duration, sweet spot and tempo for steady power, fuelling practice",
  }),
  "event:race": P({
    label: "Road race",
    split: [0.4, 0.35, 0.25],
    quality: {
      base: ["sweetspot", "tempo"],
      build: ["threshold", "vo2max", "sweetspot"],
      peak: ["vo2max", "anaerobic", "threshold"],
      taper: ["vo2max"],
    },
    prefer: ["attacks", "surge", "ou", "30-15", "40-20", "hardstart"],
    easy: { build: "bursts", peak: "bursts" },
    long: { build: "tempo" },
    focus: "a road race: threshold, repeated VO2max and anaerobic efforts for attacks and surges",
  }),
  "event:crit": P({
    label: "Criterium or short race",
    split: [0.35, 0.4, 0.25],
    quality: {
      base: ["sweetspot", "tempo"],
      build: ["vo2max", "anaerobic", "threshold"],
      peak: ["anaerobic", "sprint", "vo2max"],
      taper: ["anaerobic"],
    },
    prefer: ["crit", "attacks", "bridge", "repeat", "30-15", "40-20", "tabata", "30-30"],
    easy: { build: "bursts", peak: "sprints" },
    focus: "a criterium: repeated hard accelerations, short anaerobic efforts and a finishing sprint",
  }),
  "event:climb": P({
    label: "Hill climb or mountain event",
    split: [0.4, 0.35, 0.25],
    quality: {
      base: ["tempo", "sweetspot"],
      build: ["sweetspot", "threshold", "vo2max"],
      peak: ["threshold", "vo2max", "sweetspot"],
      taper: ["threshold"],
    },
    prefer: ["climb", "cadence", "lowcad", "ladder", "ou", "2x20", "3x20", "5x5", "4x8"],
    easy: { base: "lowcad", build: "lowcad" },
    long: { build: "tempo", peak: "ssfinish" },
    focus: "long climbs: sustained threshold power, low-cadence strength, surges on the climb",
  }),
  "event:tt": P({
    label: "Time trial",
    split: [0.4, 0.35, 0.25],
    quality: {
      base: ["sweetspot", "tempo"],
      build: ["sweetspot", "threshold", "vo2max"],
      peak: ["threshold", "vo2max", "sweetspot"],
      taper: ["threshold"],
    },
    prefer: ["tt-", "th-30", "th-40", "2x20", "3x15", "2x25", "2x30", "1x45", "1x60", "tempo-60"],
    focus: "a time trial: long steady efforts at and just under FTP, even pacing",
  }),
};

// ---- running ----
// Running goals, from well-known running plans and coaches (Daniels, Pfitzinger, Hanson, Higdon, Friel, Seiler's
// 80/20). Running loads tendons and bones far more than riding, so the rules are stricter: at most two hard runs
// a week (one for beginners, and one in the base phase), most running easy, a long run of at most about a third of
// the week, and long runs that grow gradually. Keys: "run:<type>" or "run:event:<focus>".
//   quality: run categories (runs.js) per phase; long / easy: id fragments for the long run and one easy run
//   longMax: longest run (min) by level; easyMax: longest other easy run (min) by level
const RP = (o: any) => ({
  split: [0.45, 0.35, 0.2],
  hard: { base: 1, build: 2, peak: 2 },
  long: {},
  easy: { base: "strides", build: "strides" },
  longMax: { beginner: 75, intermediate: 105, advanced: 120 },
  easyMax: { beginner: 40, intermediate: 50, advanced: 60 },
  hardShare: 0.35,
  test: "run-test-30",
  testBuild: false,
  prefer: [],
  intensity: "80/20: about 80% of running time easy, the rest threshold and faster",
  ...o,
});
export const RUN_PROFILES: Record<string, any> = {
  "run:fitness": RP({
    label: "Run fitter",
    hint: "A balanced 12 weeks: easy running, a growing long run, then threshold and VO2max sessions. Ends with a threshold test.",
    quality: {
      base: ["steady", "hills"],
      build: ["threshold", "vo2max"],
      peak: ["vo2max", "threshold"],
      taper: ["threshold"],
    },
    focus: "general running fitness: easy volume, a growing long run, threshold and VO2max sessions",
  }),
  "run:base": RP({
    label: "Build my running base",
    hint: "Mostly easy running with strides, a long run that grows, and a few hill and speed sessions.",
    split: [0.65, 0.35, 0],
    quality: { base: ["hills", "speed"], build: ["threshold", "vo2max"], peak: ["vo2max"], taper: ["speed"] },
    hard: { base: 1, build: 1, peak: 1 },
    longMax: { beginner: 90, intermediate: 120, advanced: 135 },
    hardShare: 0.25,
    intensity: "polarised: almost all running easy, with strides, short hills and a little speed",
    focus: "a running base: easy volume and a long run that grows, few hard sessions",
  }),
  "run:event:5k": RP({
    label: "5 km",
    split: [0.4, 0.35, 0.25],
    quality: {
      base: ["hills", "threshold"],
      build: ["vo2max", "threshold"],
      peak: ["vo2max", "speed", "threshold"],
      taper: ["vo2max"],
    },
    prefer: ["5k", "vo2", "fartlek"],
    longMax: { beginner: 60, intermediate: 75, advanced: 90 },
    focus: "a 5 km race: VO2max reps at 5 km pace, threshold, and speed for the finish",
  }),
  "run:event:10k": RP({
    label: "10 km",
    split: [0.4, 0.35, 0.25],
    quality: {
      base: ["hills", "threshold"],
      build: ["threshold", "vo2max"],
      peak: ["vo2max", "threshold", "race"],
      taper: ["threshold"],
    },
    prefer: ["10k", "th-", "cruise"],
    longMax: { beginner: 75, intermediate: 90, advanced: 105 },
    focus: "a 10 km race: threshold and cruise intervals, VO2max reps, some 10 km race pace",
  }),
  "run:event:half": RP({
    label: "Half marathon",
    split: [0.45, 0.35, 0.2],
    quality: {
      base: ["steady", "hills"],
      build: ["threshold", "steady"],
      peak: ["race", "threshold", "vo2max"],
      taper: ["threshold"],
    },
    long: { build: "prog", peak: "prog" },
    prefer: ["hm", "tempo", "th-"],
    longMax: { beginner: 105, intermediate: 120, advanced: 135 },
    focus: "a half marathon: threshold and half marathon pace, a long run up to about two hours",
  }),
  "run:event:marathon": RP({
    label: "Marathon",
    split: [0.45, 0.35, 0.2],
    quality: {
      base: ["steady", "hills"],
      build: ["steady", "threshold"],
      peak: ["race", "steady", "threshold"],
      taper: ["steady"],
    },
    long: { build: "mp", peak: "mp" },
    prefer: ["mp", "steady"],
    longMax: { beginner: 150, intermediate: 165, advanced: 180 },
    easyMax: { beginner: 45, intermediate: 60, advanced: 75 },
    focus:
      "a marathon: a long run that grows to about three hours with marathon-pace blocks, steady running, threshold",
  }),
};
export const RUN_GOAL_TYPES: Record<string, any> = {
  event: "Get ready for a race",
  fitness: RUN_PROFILES["run:fitness"].label,
  base: RUN_PROFILES["run:base"].label,
};
export const RUN_GOAL_HINTS = { fitness: RUN_PROFILES["run:fitness"].hint, base: RUN_PROFILES["run:base"].hint };
export const RUN_FOCUS = Object.fromEntries(
  ["5k", "10k", "half", "marathon"].map((k) => [k, RUN_PROFILES["run:event:" + k].label]),
);
export const isRunGoal = (goal: any) => goal?.sport === "run";

// Goal types and event kinds, as shown on the goal form.
export const GOAL_TYPES: Record<string, any> = Object.fromEntries(
  ["event", "ftp", "fitness", "base", "weight", "climb", "sprint"].map((k) => [
    k,
    k === "event" ? "Get ready for an event" : PROFILES[k].label,
  ]),
);
export const GOAL_HINTS = Object.fromEntries(
  Object.keys(GOAL_TYPES)
    .filter((k) => PROFILES[k])
    .map((k) => [k, PROFILES[k].hint]),
);
export const FOCUS = Object.fromEntries(
  ["endurance", "race", "crit", "climb", "tt"].map((k) => [k, PROFILES["event:" + k].label]),
);

export function profileFor(goal: Goal) {
  if (isRunGoal(goal))
    return goal.type === "event"
      ? RUN_PROFILES["run:event:" + goal.focus] || RUN_PROFILES["run:event:10k"]
      : RUN_PROFILES["run:" + goal.type] || RUN_PROFILES["run:fitness"];
  if (goal?.type === "event") return PROFILES["event:" + goal.focus] || PROFILES["event:endurance"];
  return PROFILES[goal?.type] || PROFILES.fitness;
}

export const goalLabel = (goal: Goal) =>
  goal?.type === "event"
    ? `${goal.name || "event"} on ${goal.date} (${profileFor(goal).label.toLowerCase()}${isRunGoal(goal) ? " run" : ""})`
    : profileFor(goal).label.toLowerCase();

const weekMinutes = (days: Record<string, number>): number =>
  Object.values(days || {}).reduce((a: number, m: number) => a + (m >= 30 ? m : 0), 0);
export const isCrunched = (days: any) => weekMinutes(days) <= LIMITS.crunchedMinutes;

// Most hard rides in a week. `n` = riding days that week. Beginners get at most 2; time-crunched riders
// (Carmichael) get 2 even in base and even on 3 days; advanced riders 3 in build/peak with 5+ days.
export function hardCapFor({ phase, recovery }: Week, n: number, level: string, goal: Goal, days: any) {
  if (n <= 1) return 0;
  if (phase === "taper" || recovery) return 1;
  const prof = profileFor(goal);
  let cap = prof.hard[phase] ?? 1;
  const crunched = isCrunched(days);
  if (phase === "base" && crunched && level !== "beginner") cap = Math.max(cap, 2);
  if (n < 4 && !(crunched && n >= 3 && level !== "beginner")) cap = Math.min(cap, 1);
  if (level === "advanced" && phase !== "base" && n >= 5) cap += 1;
  if (level === "beginner") cap = Math.min(cap, 2);
  // Running: two hard runs a week at most, one for beginners and in the base phase (injury risk).
  if (isRunGoal(goal)) cap = Math.min(cap, level === "beginner" || phase === "base" ? 1 : 2);
  return Math.max(1, Math.min(cap, 3, n - 1));
}

// Difficulty 1-10 for a week's workouts: rises through each phase, drops in recovery weeks and the taper.
export const targetLevel = (phase: string, weekInPhase: number, recovery: boolean, level: string) =>
  Math.max(
    1,
    Math.min(10, 3 + weekInPhase * 2 + (LEVEL_SHIFT[level] || 0) - (recovery ? 3 : 0) - (phase === "taper" ? 3 : 0)),
  );

// Which weeks may hold a test: the last week of a non-event plan, and for FTP plans the first build week.
export function testWeeks(plan: { goal: Goal; weeks: Pick<Week, "n" | "phase">[] }) {
  const weeks = plan.weeks || [];
  if (plan.goal?.type === "event" || !weeks.length) return new Set();
  const out = new Set([weeks.length]);
  if (profileFor(plan.goal).testBuild) {
    const fb = weeks.find((w) => w.phase === "build");
    if (fb) out.add(fb.n);
  }
  return out;
}

const PHASE_TEXT: Record<string, string> = {
  base: "aerobic foundation: endurance riding, the long ride grows week by week",
  build: "more intensity at the goal's key efforts",
  peak: "the most goal-specific hard sessions, volume eases a little",
  taper: "shorter rides, a little sharp work so the rider arrives fresh",
};

// The rules as text for the AI coach, specific to this plan's goal.
export function rulesPrompt(plan: Plan) {
  const prof = profileFor(plan.goal);
  const crunched = isCrunched(plan.days);
  const phases = ["base", "build", "peak", "taper"].filter((p) => plan.weeks.some((w) => w.phase === p));
  const longMax = prof.longMax[plan.level] || 180;
  const lines = [
    `Goal: ${prof.focus}.`,
    `Intensity spread: ${prof.intensity}.${crunched ? " The rider is time-crunched (6 h a week or less), so most rides carry some structure and sweet spot does a lot of the work (Carmichael), but recovery rules still apply." : ""}`,
    `Phases (from proven plans like TrainerRoad, Friel and British Cycling):`,
    ...phases.map(
      (p) =>
        `- ${p[0].toUpperCase() + p.slice(1)}: ${PHASE_TEXT[p]}. Hard categories, most important first: ${(prof.quality[p] || []).join(", ")}.`,
    ),
    `Every ${LIMITS.recoveryEvery}th week is a recovery week: shorter rides, at most one hard ride and an easier one.`,
    `Hard rides are every category except endurance and recovery. Each week has a most-hard-rides limit; never two hard rides on consecutive days, also across weeks (Sunday then Monday). The day after a hard ride is easy.`,
    `Keep hard workouts to at most ${Math.round(prof.hardShare * 100)}% of the week's riding time. Put the long endurance ride on the day with the most time, at most ${longMax} min for this rider.`,
    `Strength days (the rider's own sessions, planned outside Watts Next): no hard ride on them or the day after, and rides on them are easy and at most ${LIMITS.strengthRideMax} min.`,
    prof.prefer.length
      ? `Workouts that suit this goal best have these in their id: ${prof.prefer.join(", ")}. Prefer them when they fit.`
      : "",
    Object.keys(prof.long).length || Object.keys(prof.easy).length
      ? `Endurance variety: ${[
          ...Object.entries(prof.long)
            .filter(([, v]) => v)
            .map(([p, v]) => `long ride in ${p} can be an endurance ride with "${v}" in its id`),
          ...Object.entries(prof.easy).map(([p, v]) => `one other endurance ride in ${p} can have "${v}" in its id`),
        ].join("; ")}.`
      : "",
    `Difficulty (level 1-10) rises through each phase and drops in recovery weeks; follow the suggested difficulty per week. Vary the workouts from week to week.`,
    plan.goal.type === "event"
      ? `No tests. Before the event: easy openers the day before.`
      : `A test (category test${prof.test !== "test-20" ? `, ideally ${prof.test}` : ""}) goes only in the last week${prof.testBuild ? " and the first build week" : ""}.`,
  ];
  return lines.filter(Boolean).join("\n");
}
