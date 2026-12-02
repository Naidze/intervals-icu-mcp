// The running library: structured runs in % of threshold pace (as speed, so 80% is an easy jog and 105% is faster
// than threshold). Same step shapes as the rides in workouts.js. Reps are stored by time; the pages show the
// distance each one comes to at the rider's pace.
//
// A starter set: easy, long, steady, threshold, VO2max and speed sessions, plus a test. The running plans (goal
// profiles, more workouts) build on it.

const S = (min, p, label) => ({ d: Math.round(min * 60), p, ...(label ? { label } : {}) });
const R = (min, from, to, label) => ({ d: Math.round(min * 60), from, to, ...(label ? { label } : {}) });
const X = (reps, steps, label) => ({ reps, steps, ...(label ? { label } : {}) });
const sec = (s) => s / 60;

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
  { id: "speed", name: "Speed", blurb: "Short fast reps and strides with full recovery, for form and leg speed." },
  { id: "test", name: "Test", blurb: "Find your current threshold pace." },
];

const W = [];
const push = (w) => W.push({ ...w, sport: "run" });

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

export const RUN_RAW = W;
