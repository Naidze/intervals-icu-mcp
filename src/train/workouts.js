// The workout library for /train: structured cycling workouts in % of FTP, plus the maths on them
// (duration, load, zones) and the conversion to Intervals.icu workout text.
//
// A workout is a list of steps. A step is one of:
//   { d, p }            steady: d seconds at p % FTP
//   { d, from, to }     ramp from one % FTP to another
//   { reps, steps }     repeat block
// Any step can carry a `label` shown in the step list.

// ---- step builders (durations in minutes, fractions allowed) ----
const S = (min, p, label) => ({ d: Math.round(min * 60), p, ...(label ? { label } : {}) });
const R = (min, from, to, label) => ({ d: Math.round(min * 60), from, to, ...(label ? { label } : {}) });
const X = (reps, steps, label) => ({ reps, steps, ...(label ? { label } : {}) });
const sec = (s) => s / 60;

const WU = (min = 10) => R(min, 45, 75, "Warm-up");
const WU_OPENERS = () => [R(10, 45, 75, "Warm-up"), X(3, [S(sec(30), 110, "Opener"), S(sec(90), 55, "Easy")], "Openers"), S(3, 55, "Easy")];
const CD = (min = 8) => R(min, 60, 40, "Cool-down");

// ---- zones (% FTP), colour classes z1..z6 ----
export const ZONES = [
  { id: 1, name: "Recovery", max: 55 },
  { id: 2, name: "Endurance", max: 75 },
  { id: 3, name: "Tempo", max: 90 },
  { id: 4, name: "Threshold", max: 105 },
  { id: 5, name: "VO2max", max: 120 },
  { id: 6, name: "Anaerobic", max: Infinity },
];
export const zoneOf = (p) => ZONES.find((z) => p <= z.max).id;

export const CATEGORIES = [
  { id: "recovery", name: "Recovery", blurb: "Very easy spinning that helps you absorb training." },
  { id: "endurance", name: "Endurance", blurb: "Long steady Z2 riding, the base of every plan." },
  { id: "tempo", name: "Tempo", blurb: "Comfortably hard Z3 work that builds muscular endurance." },
  { id: "sweetspot", name: "Sweet spot", blurb: "88-93% FTP: lots of fitness for the fatigue it costs." },
  { id: "threshold", name: "Threshold", blurb: "Work at and around FTP to raise it." },
  { id: "vo2max", name: "VO2max", blurb: "Hard 2-6 minute efforts that lift your aerobic ceiling." },
  { id: "anaerobic", name: "Anaerobic", blurb: "Short, very hard efforts for attacks and climbs." },
  { id: "sprint", name: "Sprint", blurb: "All-out sprints with full recovery." },
  { id: "test", name: "Test", blurb: "Find your current FTP." },
];

// ---- the library ----
const RAW = [
  // Recovery
  { id: "rec-30", cat: "recovery", name: "Easy spin 30", about: "Short, very easy ride. Keep the legs moving and your breathing relaxed.", steps: [R(5, 40, 50), S(20, 50), R(5, 50, 40)] },
  { id: "rec-45", cat: "recovery", name: "Easy spin 45", about: "Recovery ride. If it feels like training, go easier.", steps: [R(5, 40, 50), S(35, 52), R(5, 50, 40)] },
  { id: "rec-cadence", cat: "recovery", name: "Cadence spin 45", about: "Easy ride with short high-cadence pick-ups to keep the pedal stroke smooth.", steps: [R(8, 40, 52), X(6, [S(1, 55, "High cadence 105+ rpm"), S(3, 50, "Normal cadence")]), S(5, 50), R(8, 50, 40)] },

  // Endurance
  { id: "end-60", cat: "endurance", name: "Endurance 60", about: "One hour of steady Z2. Conversational pace.", steps: [R(10, 45, 65), S(45, 68), R(5, 60, 45)] },
  { id: "end-75", cat: "endurance", name: "Endurance 75", about: "Steady Z2. Eat and drink as you would outside.", steps: [R(10, 45, 65), S(60, 68), R(5, 60, 45)] },
  { id: "end-90", cat: "endurance", name: "Endurance 90", about: "A longer Z2 ride. Hold a steady effort rather than chasing a number.", steps: [R(10, 45, 65), S(75, 68), R(5, 60, 45)] },
  { id: "end-120", cat: "endurance", name: "Endurance 2h", about: "Two hours of Z2. The long ride that builds your aerobic engine.", steps: [R(10, 45, 65), S(105, 68), R(5, 60, 45)] },
  { id: "end-150", cat: "endurance", name: "Endurance 2h30", about: "Long Z2 ride. Fuel from the start, about 60 g of carbs per hour.", steps: [R(10, 45, 65), S(135, 67), R(5, 60, 45)] },
  { id: "end-180", cat: "endurance", name: "Endurance 3h", about: "Long Z2 ride, best outdoors. Fuel from the start.", steps: [R(10, 45, 65), S(165, 66), R(5, 60, 45)] },
  { id: "end-90-bursts", cat: "endurance", name: "Endurance 90 with bursts", about: "Z2 with short punchy bursts to keep some snap in the legs.", steps: [R(10, 45, 65), S(20, 68), X(6, [S(sec(15), 150, "Burst"), S(sec(285), 65, "Endurance")]), S(25, 68), R(5, 60, 45)] },
  { id: "end-120-tempo", cat: "endurance", name: "Endurance 2h with tempo", about: "Long Z2 ride with two tempo blocks in the middle.", steps: [R(10, 45, 65), S(30, 68), S(15, 82, "Tempo"), S(15, 68), S(15, 82, "Tempo"), S(30, 68), R(5, 60, 45)] },

  // Tempo
  { id: "tempo-2x15", cat: "tempo", name: "Tempo 2×15", about: "Two tempo blocks. You can talk in short sentences.", steps: [WU(), X(2, [S(15, 82, "Tempo"), S(5, 55, "Easy")]), S(10, 65), CD()] },
  { id: "tempo-3x15", cat: "tempo", name: "Tempo 3×15", about: "Three tempo blocks. Stay seated and smooth.", steps: [WU(), X(3, [S(15, 83, "Tempo"), S(5, 55, "Easy")]), CD()] },
  { id: "tempo-2x20", cat: "tempo", name: "Tempo 2×20", about: "Two long tempo blocks. Settle in and hold it steady.", steps: [WU(), X(2, [S(20, 84, "Tempo"), S(5, 55, "Easy")]), S(10, 65), CD()] },
  { id: "tempo-3x20", cat: "tempo", name: "Tempo 3×20", about: "An hour of tempo in three parts. Eat during the recoveries.", steps: [WU(), X(3, [S(20, 84, "Tempo"), S(5, 55, "Easy")]), CD()] },
  { id: "tempo-2x12", cat: "tempo", name: "Tempo 2×12 short", about: "A short tempo session for busy days.", steps: [WU(8), X(2, [S(12, 82, "Tempo"), S(4, 55, "Easy")]), CD(5)] },
  { id: "tempo-45", cat: "tempo", name: "Tempo 45 continuous", about: "One unbroken tempo block. Good practice for long climbs and breakaways.", steps: [WU(), S(45, 80, "Tempo"), S(5, 60), CD()] },

  // Sweet spot
  { id: "ss-2x12", cat: "sweetspot", name: "Sweet spot 2×12 short", about: "Sweet spot in under an hour.", steps: [WU(8), X(2, [S(12, 90, "Sweet spot"), S(4, 55, "Easy")]), CD(5)] },
  { id: "ss-3x10", cat: "sweetspot", name: "Sweet spot 3×10", about: "A first step into sweet spot: hard but sustainable.", steps: [WU(), X(3, [S(10, 89, "Sweet spot"), S(4, 55, "Easy")]), CD()] },
  { id: "ss-4x10", cat: "sweetspot", name: "Sweet spot 4×10", about: "Four sweet spot blocks with short recoveries.", steps: [WU(), X(4, [S(10, 90, "Sweet spot"), S(4, 55, "Easy")]), CD()] },
  { id: "ss-3x12", cat: "sweetspot", name: "Sweet spot 3×12", about: "Three 12-minute sweet spot blocks.", steps: [WU(), X(3, [S(12, 90, "Sweet spot"), S(4, 55, "Easy")]), CD()] },
  { id: "ss-3x15", cat: "sweetspot", name: "Sweet spot 3×15", about: "45 minutes of sweet spot. Focus on smooth, steady pedalling.", steps: [WU(), X(3, [S(15, 90, "Sweet spot"), S(5, 55, "Easy")]), CD()] },
  { id: "ss-2x20", cat: "sweetspot", name: "Sweet spot 2×20", about: "The classic. Two 20-minute blocks just under threshold.", steps: [WU(), X(2, [S(20, 90, "Sweet spot"), S(5, 55, "Easy")]), S(5, 60), CD()] },
  { id: "ss-3x20", cat: "sweetspot", name: "Sweet spot 3×20", about: "An hour of sweet spot. A big session: fuel it.", steps: [WU(), X(3, [S(20, 91, "Sweet spot"), S(5, 55, "Easy")]), CD()] },
  { id: "ss-2x30", cat: "sweetspot", name: "Sweet spot 2×30", about: "Two long sweet spot blocks. Builds durability at high power.", steps: [WU(), X(2, [S(30, 89, "Sweet spot"), S(6, 55, "Easy")]), CD()] },

  // Threshold
  { id: "th-4x5", cat: "threshold", name: "Threshold 4×5 short", about: "Short threshold efforts for a busy day.", steps: [WU(8), X(4, [S(5, 100, "Threshold"), S(3, 55, "Easy")]), CD(5)] },
  { id: "th-4x8", cat: "threshold", name: "Threshold 4×8", about: "Short threshold intervals. Controlled, not all-out.", steps: [WU_OPENERS(), X(4, [S(8, 98, "Threshold"), S(4, 55, "Easy")]), CD()].flat() },
  { id: "th-3x10", cat: "threshold", name: "Threshold 3×10", about: "Three 10-minute efforts at FTP.", steps: [WU_OPENERS(), X(3, [S(10, 98, "Threshold"), S(5, 55, "Easy")]), CD()].flat() },
  { id: "th-3x12", cat: "threshold", name: "Threshold 3×12", about: "Three 12-minute efforts at FTP. Pace the first one.", steps: [WU_OPENERS(), X(3, [S(12, 97, "Threshold"), S(5, 55, "Easy")]), CD()].flat() },
  { id: "th-2x15", cat: "threshold", name: "Threshold 2×15", about: "Two long FTP efforts. Mentally tough: break them into 5-minute chunks.", steps: [WU_OPENERS(), X(2, [S(15, 97, "Threshold"), S(6, 55, "Easy")]), S(5, 60), CD()].flat() },
  { id: "th-2x20", cat: "threshold", name: "Threshold 2×20", about: "Two 20-minute efforts just under FTP. A benchmark session.", steps: [WU_OPENERS(), X(2, [S(20, 95, "Threshold"), S(6, 55, "Easy")]), CD()].flat() },
  { id: "th-ou-3x9", cat: "threshold", name: "Over-unders 3×9", about: "Alternate just under and just over FTP. Teaches you to clear lactate while riding hard.", steps: [WU_OPENERS(), X(3, [X(3, [S(2, 95, "Under"), S(1, 105, "Over")]), S(5, 55, "Easy")]), CD()].flat() },
  { id: "th-ou-3x12", cat: "threshold", name: "Over-unders 3×12", about: "Longer over-under blocks.", steps: [WU_OPENERS(), X(3, [X(4, [S(2, 95, "Under"), S(1, 107, "Over")]), S(5, 55, "Easy")]), CD()].flat() },
  { id: "th-30", cat: "threshold", name: "Threshold 30 continuous", about: "One unbroken 30 minutes at threshold. Race simulation.", steps: [WU_OPENERS(), S(30, 95, "Threshold"), S(5, 55), CD()].flat() },

  // VO2max
  { id: "vo2-4x3", cat: "vo2max", name: "VO2max 4×3 short", about: "Four 3-minute efforts in under an hour.", steps: [WU(8), X(4, [S(3, 115, "VO2max"), S(3, 50, "Easy")]), CD(5)] },
  { id: "vo2-5x3", cat: "vo2max", name: "VO2max 5×3", about: "Five hard 3-minute efforts. Breathing should be heavy by the end of each.", steps: [WU_OPENERS(), X(5, [S(3, 115, "VO2max"), S(3, 50, "Easy")]), S(5, 55), CD()].flat() },
  { id: "vo2-6x3", cat: "vo2max", name: "VO2max 6×3", about: "Six 3-minute efforts. Keep the last one as strong as the first.", steps: [WU_OPENERS(), X(6, [S(3, 115, "VO2max"), S(3, 50, "Easy")]), CD()].flat() },
  { id: "vo2-4x4", cat: "vo2max", name: "VO2max 4×4", about: "Four 4-minute efforts. A classic for raising VO2max.", steps: [WU_OPENERS(), X(4, [S(4, 112, "VO2max"), S(4, 50, "Easy")]), S(5, 55), CD()].flat() },
  { id: "vo2-5x4", cat: "vo2max", name: "VO2max 5×4", about: "Five 4-minute efforts. Hard: only when you feel fresh.", steps: [WU_OPENERS(), X(5, [S(4, 112, "VO2max"), S(4, 50, "Easy")]), CD()].flat() },
  { id: "vo2-3x5", cat: "vo2max", name: "VO2max 3×5", about: "Three long VO2max efforts, a little lower in power.", steps: [WU_OPENERS(), X(3, [S(5, 108, "VO2max"), S(5, 50, "Easy")]), S(5, 55), CD()].flat() },
  { id: "vo2-30-30", cat: "vo2max", name: "30/30s 3×8", about: "Three sets of 8 × 30 seconds hard, 30 seconds easy. Lots of time near VO2max.", steps: [WU_OPENERS(), X(3, [X(8, [S(sec(30), 125, "On"), S(sec(30), 50, "Off")]), S(5, 50, "Easy")]), CD()].flat() },
  { id: "vo2-40-20", cat: "vo2max", name: "40/20s 3×6", about: "Three sets of 6 × 40 seconds hard, 20 seconds easy. Harder than it looks.", steps: [WU_OPENERS(), X(3, [X(6, [S(sec(40), 120, "On"), S(sec(20), 50, "Off")]), S(5, 50, "Easy")]), CD()].flat() },

  // Anaerobic
  { id: "an-6x1", cat: "anaerobic", name: "Anaerobic 6×1 short", about: "Six hard minutes for a short session.", steps: [WU(8), X(6, [S(1, 130, "Hard"), S(3, 50, "Easy")]), CD(5)] },
  { id: "an-8x1", cat: "anaerobic", name: "Anaerobic 8×1", about: "Eight 1-minute efforts well above FTP with full recovery.", steps: [WU_OPENERS(), X(8, [S(1, 130, "Hard"), S(3, 50, "Easy")]), CD()].flat() },
  { id: "an-10x1", cat: "anaerobic", name: "Anaerobic 10×1", about: "Ten 1-minute efforts. Go hard from the start of each.", steps: [WU_OPENERS(), X(10, [S(1, 130, "Hard"), S(3, 50, "Easy")]), CD()].flat() },
  { id: "an-6x2", cat: "anaerobic", name: "Anaerobic 6×2", about: "Six 2-minute efforts, like long attacks or short steep climbs.", steps: [WU_OPENERS(), X(6, [S(2, 122, "Hard"), S(4, 50, "Easy")]), CD()].flat() },

  // Sprint
  { id: "sp-6x15", cat: "sprint", name: "Sprints 6×15s", about: "Six all-out 15-second sprints with long recoveries. Turn ERG mode off.", steps: [WU_OPENERS(), S(5, 65), X(6, [S(sec(15), 200, "Sprint"), S(sec(285), 50, "Easy")]), S(10, 65), CD()].flat() },
  { id: "sp-10x10", cat: "sprint", name: "Sprints 10×10s", about: "Ten short sprints from a rolling start. Turn ERG mode off.", steps: [WU_OPENERS(), X(10, [S(sec(10), 200, "Sprint"), S(sec(170), 50, "Easy")]), S(10, 65), CD()].flat() },

  // Tests
  { id: "test-20", cat: "test", name: "FTP test 20 min", about: "A 5-minute effort to clear the legs, then 20 minutes as hard as you can hold. FTP is about 95% of the 20-minute average.", steps: [R(15, 45, 75, "Warm-up"), X(3, [S(1, 110, "Opener"), S(1, 55, "Easy")]), S(5, 55), S(5, 110, "Blow-out"), S(10, 50, "Easy"), S(20, 103, "Test: as hard as you can hold"), CD(10)] },
  { id: "test-ramp", cat: "test", name: "Ramp test", about: "Power rises every minute until you can't go on. FTP is about 75% of your best minute. Stop when you fail: the last steps are there in case you keep going.", steps: [S(5, 45, "Warm-up"), ...[50, 56, 62, 68, 74, 80, 86, 92, 98, 104, 110, 116, 122, 128, 134, 140, 146].map((p) => S(1, p, "Ramp")), CD(5)] },
];

// ---- maths ----

// Expand repeats into a flat list of steady/ramp segments.
export function flatten(steps) {
  const out = [];
  for (const s of steps) {
    if (s.reps) for (let i = 0; i < s.reps; i++) out.push(...flatten(s.steps));
    else out.push(s);
  }
  return out;
}

const pAt = (seg, t) => (seg.p != null ? seg.p : seg.from + ((seg.to - seg.from) * t) / seg.d);

// Duration, normalised intensity (IF), training load (TSS) and seconds in each zone.
export function metrics(steps) {
  const segs = flatten(steps);
  let dur = 0, p4 = 0, work = 0;
  const zoneSecs = [0, 0, 0, 0, 0, 0];
  for (const s of segs) {
    for (let t = 0; t < s.d; t++) {
      const p = pAt(s, t + 0.5) / 100;
      p4 += p ** 4;
      zoneSecs[zoneOf(p * 100) - 1]++;
    }
    dur += s.d;
    if (s.p != null && s.p > 75) work += s.d;
  }
  const IF = dur ? (p4 / dur) ** 0.25 : 0;
  return { duration: dur, if: Math.round(IF * 100) / 100, tss: Math.round((dur / 3600) * IF * IF * 100), work, zoneSecs };
}

// Main zone of a workout: the highest zone it spends at least 5% of its time in (sprints: any time in Z6).
const mainZone = (m) => {
  for (let z = 6; z >= 1; z--) if (m.zoneSecs[z - 1] >= Math.min(60, m.duration * 0.05)) return z;
  return 1;
};

// Level 1-10 within its category, from training load: lets a plan pick an easier or harder version.
function withLevels(list) {
  for (const c of CATEGORIES) {
    const ws = list.filter((w) => w.cat === c.id);
    const lo = Math.min(...ws.map((w) => w.tss)), hi = Math.max(...ws.map((w) => w.tss));
    for (const w of ws) w.level = hi > lo ? 1 + Math.round(((w.tss - lo) / (hi - lo)) * 9) : 5;
  }
  return list;
}

export const WORKOUTS = withLevels(
  RAW.map((w) => {
    const m = metrics(w.steps);
    return { ...w, duration: m.duration, tss: m.tss, if: m.if, work: m.work, zoneSecs: m.zoneSecs, zone: mainZone(m) };
  })
);
export const workoutById = (id) => WORKOUTS.find((w) => w.id === id) || null;

// ---- Intervals.icu workout text ----

const dur = (s) => (s % 3600 === 0 ? `${s / 3600}h` : s % 60 === 0 ? `${s / 60}m` : s > 60 ? `${Math.floor(s / 60)}m${s % 60}s` : `${s}s`);
const line = (s) => (s.p != null ? `- ${dur(s.d)} ${s.p}%` : `- ${dur(s.d)} ramp ${s.from}-${s.to}%`);

// Intervals.icu has one level of repeats, so a repeat holding a repeat is written out set by set.
export function toIntervalsText(steps) {
  const blocks = [];
  let loose = [];
  const flush = () => { if (loose.length) blocks.push(loose.join("\n")); loose = []; };
  const emit = (s, name) => {
    if (!s.reps) return loose.push(line(s));
    if (s.steps.some((x) => x.reps)) {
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
