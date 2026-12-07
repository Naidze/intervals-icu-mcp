// The running library: structured runs in % of threshold pace (as speed, so 80% is an easy jog and 105% is faster
// than threshold). Same step shapes as the rides in workouts.js. Reps are stored by time; the pages show the
// distance each one comes to at the rider's pace.
//
// Running plans (methods.js RUN_PROFILES) pick from it by category: easy and long runs by length, hard sessions
// by level within their category.
import type { Step } from "../types.js";

const S = (min: number, p: number, label?: string): Step => ({ d: Math.round(min * 60), p, ...(label ? { label } : {}) });
const R = (min: number, from: number, to: number, label?: string): Step => ({ d: Math.round(min * 60), from, to, ...(label ? { label } : {}) });
const X = (reps: number, steps: Step[], label?: string): Step => ({ reps, steps, ...(label ? { label } : {}) });
const sec = (s: number) => s / 60;

const WU = (min = 10) => R(min, 68, 78, "Warm-up jog");
const CD = (min = 8) => R(min, 76, 68, "Cool-down jog");
const STRIDES = (n = 4) => X(n, [S(sec(20), 115, "Stride"), S(sec(70), 70, "Walk or jog")], "Strides");
const JOG = 70; // recoveries between reps

export const RUN_CATEGORIES = [
  { id: "recovery", name: "Recovery", blurb: "Very easy, short runs that help you absorb training." },
  { id: "easy", name: "Easy", blurb: "Relaxed, conversational running: most of your running time." },
  { id: "long", name: "Long run", blurb: "The week's longest run, the base of every running plan." },
  { id: "steady", name: "Steady", blurb: "Marathon-pace and steady-state running: comfortably hard." },
  { id: "threshold", name: "Threshold", blurb: "Cruise intervals and tempo runs at and around threshold pace." },
  { id: "vo2max", name: "VO2max", blurb: "Hard 2-5 minute reps that lift your aerobic ceiling." },
  { id: "hills", name: "Hills", blurb: "Uphill reps: strength and power with less pounding than flat speed work." },
  { id: "race", name: "Race pace", blurb: "Reps and blocks at the pace of your goal race: 5 km, 10 km, half or marathon." },
  { id: "speed", name: "Speed", blurb: "Short fast reps and strides with full recovery, for form and leg speed." },
  { id: "test", name: "Test", blurb: "Find your current threshold pace." },
];

const W: any = [];
const push = (w: any) => W.push({ ...w, sport: "run" });

// Recovery
for (const m of [20, 30, 40]) push({ id: `run-rec-${m}`, cat: "recovery", name: `Recovery run ${m}`, about: "Very easy jogging. If you can't hold a full conversation, slow down. Walking breaks are fine.", steps: [R(5, 62, 70), S(m - 10, 72), R(5, 70, 62)] });

// Easy
for (const m of [30, 40, 50, 60, 75]) push({ id: `run-easy-${m}`, cat: "easy", name: `Easy run ${m}`, about: "Relaxed Z2 running at a pace you could chat at.", steps: [R(5, 68, 77), S(m - 8, 79), R(3, 77, 68)] });
for (const m of [40, 50, 60]) push({ id: `run-easy-${m}-strides`, cat: "easy", name: `Easy run ${m} with strides`, about: "Easy running, then a few relaxed 20-second strides: fast but smooth, not a sprint. Keeps your form sharp.", steps: [R(5, 70, 80), S(m - 15, 79), STRIDES(5), R(2.5, 76, 68)] });

// Long
for (const m of [75, 90, 105, 120, 150]) push({ id: `run-long-${m}`, cat: "long", name: `Long run ${m >= 120 ? (m % 60 ? `${Math.floor(m / 60)}h${m % 60}` : `${m / 60}h`) : m}`, about: m >= 120 ? "A long easy run. Take water and, past 90 minutes, some carbs." : "The long run of the week, at easy pace all the way.", steps: [R(10, 68, 77), S(m - 15, 79), R(5, 77, 68)] });
for (const m of [90, 120]) push({ id: `run-long-${m}-prog`, cat: "long", name: `Progression long run ${m === 120 ? "2h" : m}`, about: "Easy for most of it, then the last 20 minutes at steady pace. Teaches you to run well on tired legs.", steps: [R(10, 68, 77), S(m - 35, 79), S(10, 88, "Steady"), S(10, 91, "Steady"), R(5, 77, 68)] });

// Steady (marathon pace)
for (const [reps, len] of [[2, 15], [3, 15], [2, 20]]) push({ id: `run-steady-${reps}x${len}`, cat: "steady", name: `Steady ${reps}×${len}`, about: "Blocks at about marathon pace: comfortably hard, breathing deep but in control.", steps: [WU(), X(reps, [S(len, 90, "Steady"), S(3, JOG, "Jog")]), CD()] });
push({ id: "run-steady-40", cat: "steady", name: "Steady 40 continuous", about: "One unbroken block at marathon pace. Practise the rhythm you'd race at.", steps: [WU(), S(40, 89, "Steady"), CD()] });

// Threshold
for (const [reps, len] of [[4, 5], [5, 6], [3, 8], [4, 8], [3, 10], [2, 15]]) {
  const p = len <= 6 ? 101 : len <= 10 ? 99 : 97;
  push({ id: `run-th-${reps}x${len}`, cat: "threshold", name: `Cruise intervals ${reps}×${len}`, about: "Reps at threshold pace with short jogs. Even and controlled: the last rep as fast as the first.", steps: [WU(12), X(reps, [S(len, p, "Threshold"), S(len >= 10 ? 3 : 2, JOG, "Jog")]), CD()] });
}
push({ id: "run-th-tempo-20", cat: "threshold", name: "Tempo run 20", about: "20 minutes just under threshold: the classic tempo run.", steps: [WU(12), S(20, 96, "Tempo"), CD()] });
push({ id: "run-th-tempo-30", cat: "threshold", name: "Tempo run 30", about: "30 minutes just under threshold. Start controlled and hold it.", steps: [WU(12), S(30, 95, "Tempo"), CD()] });

// VO2max
for (const [reps, len, p] of [[6, 2, 108], [5, 3, 106], [4, 4, 105], [5, 4, 105], [4, 5, 103]]) {
  push({ id: `run-vo2-${reps}x${len}`, cat: "vo2max", name: `VO2max ${reps}×${len}`, about: "Hard reps at about 5 km race pace, with jog recoveries a little shorter than the reps.", steps: [WU(12), STRIDES(3), X(reps, [S(len, p, "Hard"), S(Math.max(1.5, len * 0.75), JOG, "Jog")]), CD()] });
}
push({ id: "run-vo2-30-30", cat: "vo2max", name: "30/30s 2×8", about: "30 seconds fast, 30 seconds easy jog. Short reps that pile up time near VO2max.", steps: [WU(12), X(2, [X(8, [S(sec(30), 112, "Fast"), S(sec(30), 75, "Jog")]), S(3, JOG, "Jog")]), CD()] });

// Speed
push({ id: "run-speed-10x200", cat: "speed", name: "Speed 10×45s", about: "About 200 m fast at mile pace, with a full jog between. Quick feet, relaxed shoulders.", steps: [WU(12), X(10, [S(sec(45), 115, "Fast"), S(sec(105), 65, "Jog")]), CD()] });
push({ id: "run-speed-8x400", cat: "speed", name: "Speed 8×90s", about: "About 400 m at 3 km race pace. Hard but smooth, with full recovery.", steps: [WU(12), X(8, [S(1.5, 112, "Fast"), S(2, 65, "Jog")]), CD()] });

// Test
push({ id: "run-test-30", cat: "test", name: "Threshold test 30 min", about: "Run 30 minutes as hard as you can hold evenly, on a flat route or a track. Your average pace for the last 20 minutes is about your threshold pace.", steps: [WU(15), STRIDES(3), S(3, 75, "Easy"), S(30, 100, "30 minutes all-out, even"), CD(10)] });


// ---- more sizes and kinds (running plans) ----
const lname = (m: number) => (m >= 120 ? (m % 60 ? `${Math.floor(m / 60)}h${m % 60}` : `${m / 60}h`) : `${m}`);
// Recovery and easy
for (const m of [25]) push({ id: `run-rec-${m}`, cat: "recovery", name: `Recovery run ${m}`, about: "Very easy jogging. If you can't hold a full conversation, slow down. Walking breaks are fine.", steps: [R(5, 62, 70), S(m - 10, 72), R(5, 70, 62)] });
for (const m of [35, 45, 55, 90]) push({ id: `run-easy-${m}`, cat: "easy", name: `Easy run ${m}`, about: "Relaxed Z2 running at a pace you could chat at.", steps: [R(5, 68, 77), S(m - 8, 79), R(3, 77, 68)] });
for (const m of [30, 75]) push({ id: `run-easy-${m}-strides`, cat: "easy", name: `Easy run ${m} with strides`, about: "Easy running, then a few relaxed 20-second strides: fast but smooth, not a sprint. Keeps your form sharp.", steps: [R(5, 68, 77), S(m - 15, 79), STRIDES(5), R(2.5, 76, 68)] });
push({ id: "run-shakeout-20", cat: "recovery", name: "Shakeout 20 with strides", about: "The day before a race: 15 minutes very easy and a few strides to wake the legs. Nothing more.", steps: [R(5, 62, 72), S(9, 74), STRIDES(4), R(2, 72, 62)] });
// Long
for (const m of [60, 135, 165, 180]) push({ id: `run-long-${m}`, cat: "long", name: `Long run ${lname(m)}`, about: m >= 150 ? "A long easy run. Take water and carbs from the first hour, as you would in a race." : m >= 120 ? "A long easy run. Take water and, past 90 minutes, some carbs." : "The long run of the week, at easy pace all the way.", steps: [R(10, 68, 77), S(m - 15, 79), R(5, 77, 68)] });
for (const m of [75, 105, 135, 150]) push({ id: `run-long-${m}-prog`, cat: "long", name: `Progression long run ${lname(m)}`, about: "Easy for most of it, then the last 20 minutes at steady pace. Teaches you to run well on tired legs.", steps: [R(10, 68, 77), S(m - 35, 79), S(10, 88, "Steady"), S(10, 91, "Steady"), R(5, 77, 68)] });
for (const [m, blocks, len] of [[105, 2, 15], [120, 2, 20], [135, 3, 15], [150, 3, 20], [165, 2, 30], [180, 3, 25]]) {
  const easy = (m - 15 - blocks * len) / (blocks + 1);
  push({ id: `run-long-${m}-mp`, cat: "long", name: `Long run ${lname(m)} with marathon pace`, about: `A long easy run with ${blocks} blocks of ${len} minutes at marathon pace. Practise your race fuelling in it.`, steps: [R(10, 68, 77), ...Array.from({ length: blocks }, () => [S(easy, 79), S(len, 90, "Marathon pace")]).flat(), S(easy, 79), R(5, 77, 68)] });
}
// Steady
for (const [reps, len] of [[3, 10], [4, 10], [3, 20], [2, 25], [2, 30]]) push({ id: `run-steady-${reps}x${len}`, cat: "steady", name: `Steady ${reps}×${len}`, about: "Blocks at about marathon pace: comfortably hard, breathing deep but in control.", steps: [WU(), X(reps, [S(len, 90, "Steady"), S(3, JOG, "Jog")]), CD()] });
for (const m of [30, 50, 60]) push({ id: `run-steady-${m}`, cat: "steady", name: `Steady ${m} continuous`, about: "One unbroken block at marathon pace. Practise the rhythm you'd race at.", steps: [WU(), S(m, 89, "Steady"), CD()] });
// Threshold
for (const [reps, len] of [[6, 5], [5, 8], [4, 10], [3, 12], [2, 20], [6, 3]]) {
  const p = len <= 6 ? 101 : len <= 10 ? 99 : 97;
  push({ id: `run-th-${reps}x${len}`, cat: "threshold", name: `Cruise intervals ${reps}×${len}`, about: "Reps at threshold pace with short jogs. Even and controlled: the last rep as fast as the first.", steps: [WU(12), X(reps, [S(len, p, "Threshold"), S(len >= 10 ? 3 : len <= 3 ? 1 : 2, JOG, "Jog")]), CD()] });
}
for (const m of [15, 25, 40]) push({ id: `run-th-tempo-${m}`, cat: "threshold", name: `Tempo run ${m}`, about: "Continuous running just under threshold: the classic tempo run.", steps: [WU(12), S(m, m >= 30 ? 94 : 96, "Tempo"), CD()] });
push({ id: "run-th-ladder", cat: "threshold", name: "Threshold ladder 4-6-8-6-4", about: "Threshold reps that grow and shrink. Pace stays the same throughout.", steps: [WU(12), ...[4, 6, 8, 6, 4].flatMap((m) => [S(m, 99, "Threshold"), S(2, JOG, "Jog")]), CD()] });
// VO2max
for (const [reps, len, p] of [[8, 2, 108], [6, 3, 106], [3, 5, 103], [6, 4, 105]]) {
  push({ id: `run-vo2-${reps}x${len}`, cat: "vo2max", name: `VO2max ${reps}×${len}`, about: "Hard reps at about 5 km race pace, with jog recoveries a little shorter than the reps.", steps: [WU(12), STRIDES(3), X(reps, [S(len, p, "Hard"), S(Math.max(1.5, len * 0.75), JOG, "Jog")]), CD()] });
}
push({ id: "run-vo2-pyramid", cat: "vo2max", name: "VO2max pyramid 1-2-3-4-3-2-1", about: "Reps of 1 to 4 minutes and back down at about 5 km pace, half as long easy between.", steps: [WU(12), ...[1, 2, 3, 4, 3, 2, 1].flatMap((m) => [S(m, m <= 2 ? 108 : 105, "Hard"), S(Math.max(1, m / 2), JOG, "Jog")]), CD()] });
push({ id: "run-vo2-fartlek", cat: "vo2max", name: "Fartlek 10×1", about: "One minute fast, one minute easy, ten times. Run it by feel on any route.", steps: [WU(12), X(10, [S(1, 108, "Fast"), S(1, 75, "Easy")]), CD()] });
push({ id: "run-vo2-fartlek-mixed", cat: "vo2max", name: "Fartlek 3-2-1 ×3", about: "Three sets of 3, 2 and 1 minute, each faster than the last, with equal easy running between.", steps: [WU(12), X(3, [S(3, 103, "Hard"), S(2, 75, "Easy"), S(2, 106, "Harder"), S(1.5, 75, "Easy"), S(1, 110, "Fast"), S(2, 70, "Jog")]), CD()] });
// Hills (effort, not pace: the pace target is only a guide uphill)
for (const [reps, secs] of [[6, 60], [8, 60], [6, 90], [8, 45], [10, 30], [5, 120]]) {
  push({ id: `run-hills-${reps}x${secs}s`, cat: "hills", name: `Hill reps ${reps}×${secs >= 60 ? `${secs / 60 === 1 ? "1" : secs / 60} min` : `${secs}s`}`, about: "Run up a steady hill hard but in control, tall and driving the arms; jog or walk back down as the recovery. Go by effort, not pace.", steps: [WU(12), X(reps, [S(sec(secs), secs <= 45 ? 110 : 106, "Uphill, hard effort"), S(sec(Math.round(secs * 1.5)), 65, "Jog down")]), CD()] });
}
push({ id: "run-hills-long", cat: "hills", name: "Long hill reps 4×3 min", about: "Longer climbs at threshold effort. Builds strength and pacing on hills.", steps: [WU(12), X(4, [S(3, 100, "Uphill, threshold effort"), S(4, 65, "Jog down")]), CD()] });
push({ id: "run-hills-rolling-60", cat: "hills", name: "Rolling hills 60", about: "An hour on a hilly route: push the climbs at steady effort, run the rest easy.", steps: [R(10, 68, 77), X(6, [S(2, 95, "Climb"), S(5, 79, "Easy")]), S(3, 79), R(5, 77, 68)] });
// Race pace
for (const [reps, len] of [[5, 3], [4, 4], [3, 5]]) push({ id: `run-race-5k-${reps}x${len}`, cat: "race", name: `5 km pace ${reps}×${len}`, about: "Reps at your goal 5 km pace: learn the rhythm you'll race at.", steps: [WU(12), STRIDES(3), X(reps, [S(len, 105, "5 km pace"), S(2, JOG, "Jog")]), CD()] });
for (const [reps, len] of [[4, 6], [3, 8], [3, 10]]) push({ id: `run-race-10k-${reps}x${len}`, cat: "race", name: `10 km pace ${reps}×${len}`, about: "Reps at your goal 10 km pace, just faster than threshold.", steps: [WU(12), X(reps, [S(len, 101, "10 km pace"), S(2, JOG, "Jog")]), CD()] });
for (const [reps, len] of [[3, 10], [2, 15], [3, 15]]) push({ id: `run-race-hm-${reps}x${len}`, cat: "race", name: `Half marathon pace ${reps}×${len}`, about: "Blocks at your goal half marathon pace: a touch slower than threshold.", steps: [WU(12), X(reps, [S(len, 96, "Half marathon pace"), S(3, JOG, "Jog")]), CD()] });
for (const [reps, len] of [[2, 20], [3, 15], [2, 30]]) push({ id: `run-race-mp-${reps}x${len}`, cat: "race", name: `Marathon pace ${reps}×${len}`, about: "Blocks at your goal marathon pace. Practise drinking at race pace.", steps: [WU(), X(reps, [S(len, 90, "Marathon pace"), S(3, JOG, "Jog")]), CD()] });
// Speed
push({ id: "run-speed-12x30s", cat: "speed", name: "Speed 12×30s", about: "30 seconds quick and relaxed, 90 seconds jog. Leg speed without much fatigue.", steps: [WU(12), X(12, [S(sec(30), 115, "Fast"), S(1.5, 65, "Jog")]), CD()] });
push({ id: "run-speed-6x400", cat: "speed", name: "Speed 6×90s", about: "About 400 m at 3 km race pace. Hard but smooth, with full recovery.", steps: [WU(12), X(6, [S(1.5, 112, "Fast"), S(2, 65, "Jog")]), CD()] });
push({ id: "run-speed-easy-strides-45", cat: "speed", name: "Easy 45 with 10 strides", about: "An easy run that ends with ten strides. The gentlest kind of speed work.", steps: [R(5, 68, 77), S(25, 79), X(10, [S(sec(20), 115, "Stride"), S(sec(70), 70, "Walk or jog")]), R(2, 76, 68)] });
// Test
push({ id: "run-test-5k", cat: "test", name: "5 km time trial", about: "A 5 km all-out effort on a flat route or a track (about 20-30 minutes). Watts Next can work out your threshold pace from the time.", steps: [WU(15), STRIDES(3), S(3, 75, "Easy"), S(22, 105, "5 km all-out, even"), CD(10)] });

export const RUN_RAW = W;
