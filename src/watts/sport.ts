// Sports: cycling (steps in % of FTP, shown in watts) and running (steps in % of threshold pace, shown in min/km).
// A workout's step model is the same for both: { d, p } means d seconds at p % of the threshold. For a run, p is a
// percentage of threshold *speed* (as Intervals.icu reads "80% Pace"), so 80% is slower than threshold and 105%
// faster. Load (hours × IF² × 100), zones, repeats and graphs then work the same way for both sports.
// Pure functions, no I/O.

export const SPORTS = {
  ride: { id: "ride", name: "Cycling", noun: "ride", type: "Ride", ref: "FTP" },
  run: { id: "run", name: "Running", noun: "run", type: "Run", ref: "threshold pace" },
};
export const sportOf = (w: any) => (w?.sport === "run" ? "run" : "ride");

// Zones, colour classes z1..z7. Cycling: % FTP (Coggan's seven). Running: % of threshold speed, close to Intervals.icu's
// default pace zones (Friel): easy running sits around 75-87%, marathon pace about 90%, threshold 95-100%.
export const ZONE_SETS: Record<string, { id: number; name: string; max: number }[]> = {
  ride: [
    { id: 1, name: "Recovery", max: 55 },
    { id: 2, name: "Endurance", max: 75 },
    { id: 3, name: "Tempo", max: 90 },
    { id: 4, name: "Threshold", max: 105 },
    { id: 5, name: "VO2max", max: 120 },
    { id: 6, name: "Anaerobic", max: 150 },
    { id: 7, name: "Neuromuscular", max: Infinity },
  ],
  run: [
    { id: 1, name: "Recovery", max: 74 },
    { id: 2, name: "Easy", max: 87 },
    { id: 3, name: "Steady", max: 94 },
    { id: 4, name: "Threshold", max: 101 },
    { id: 5, name: "VO2max", max: 112 },
    { id: 6, name: "Speed", max: Infinity },
  ],
};
export const zonesFor = (sport: string) => ZONE_SETS[sport] || ZONE_SETS.ride;
export const zoneIn = (p: number, sport = "ride") => zonesFor(sport).find((z: any) => p <= z.max)!.id;
// Above this a step is "work" (Z3 and up): the time the header counts and the graph labels.
export const workAbove = (sport: string) => zonesFor(sport)[1].max;

// ---- pace ----
// Threshold pace is kept as speed in m/s, the way Intervals.icu stores it (sport settings threshold_pace).
// Seconds per km at p % of threshold speed.
export const paceAt = (p: number, speed: number) => (speed && p > 0 ? 1000 / ((speed * p) / 100) : null);
// "4:35" (or "1:02:10" for very slow paces, which don't happen in practice).
export function fmtPace(secPerKm: any) {
  if (!secPerKm || !Number.isFinite(secPerKm)) return "";
  let s = Math.round(secPerKm);
  const m = Math.floor(s / 60);
  s -= m * 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}
// "4:35" -> 275 s/km, null when it isn't a pace.
export function parsePace(text: any) {
  const m = String(text || "")
    .trim()
    .match(/^(\d{1,2}):([0-5]\d)$/);
  if (!m) return null;
  const s = Number(m[1]) * 60 + Number(m[2]);
  return s >= 150 && s <= 600 ? s : null; // 2:30 to 10:00 per km
}
// "22:30" or "1:45:00" -> seconds.
export function parseTime(text: any) {
  const parts = String(text || "")
    .trim()
    .split(":");
  if (parts.length < 2 || parts.length > 3 || parts.some((x) => !/^\d{1,2}$/.test(x))) return null;
  const n = parts.map(Number);
  if (n.slice(1).some((x) => x > 59)) return null;
  return n.length === 3 ? n[0] * 3600 + n[1] * 60 + n[2] : n[0] * 60 + n[1];
}
// Threshold pace from a race or time trial: the pace you could hold for about an hour, from Riegel's formula
// (time grows with distance to the power 1.06). Returns m/s, or null for a result that can't be right.
export function thresholdFromRace(meters: number, seconds: any) {
  if (!(meters >= 1000 && seconds >= 120)) return null;
  const speed = meters / seconds;
  if (speed < 1.5 || speed > 7) return null;
  const hourMeters = meters * (3600 / seconds) ** (1 / 1.06);
  return Math.round((hourMeters / 3600) * 10000) / 10000;
}
export const RACES = [
  ["5000", "5 km"],
  ["10000", "10 km"],
  ["21097.5", "Half marathon"],
  ["42195", "Marathon"],
];

// ---- heart rate ----
// Runs can also be set by heart rate, in % of lactate threshold heart rate (LTHR), as Intervals.icu reads "95% LTHR".
// A step's % of threshold pace maps onto % of LTHR along Friel's running zones (pace and heart rate zones line up):
// easy running (75-87% pace) sits at about 84-89% LTHR, threshold (94-101%) at 94-100%, VO2max at 100-104%.
const HR_MAP = [
  [60, 74],
  [70, 80],
  [75, 84],
  [87, 89],
  [94, 94],
  [101, 100],
  [112, 104],
  [130, 106],
];
export function lthrPct(p: number) {
  if (p <= HR_MAP[0][0]) return HR_MAP[0][1];
  for (let i = 1; i < HR_MAP.length; i++) {
    const [x1, y1] = HR_MAP[i],
      [x0, y0] = HR_MAP[i - 1];
    if (p <= x1) return Math.round(y0 + ((p - x0) * (y1 - y0)) / (x1 - x0));
  }
  return HR_MAP.at(-1)![1];
}
// Heart rate needs a couple of minutes to catch up, so reps shorter than this keep their pace target.
export const HR_MIN_SECS = 120;

// The rider's own heart rate zones (Intervals.icu Run settings, see owner.js): a run step goes to the zone that
// matches its pace zone, so an easy run (pace Z2) is the rider's Z2 (Aerobic) exactly, a threshold rep their Z4
// (SubThreshold, up to LTHR), a VO2max rep their Z5. With 3 zones: easy runs Z1, steady and threshold Z2, faster Z3. zones: { max: [top bpm of each zone], names }.
// Returns { n (1-based), name, lo, hi } or null.
export const hrZoneNo = (z: number, count: number) =>
  count === 3 ? Math.min(Math.ceil(z / 2), 3) : Math.min(z, count, 5);
export function hrZoneFor(p: number, zones: any, sport = "run") {
  if (!zones?.max?.length) return null;
  const n =
    sport === "run" && zones.max.length !== 3
      ? Math.min(zoneIn(p, "run"), zones.max.length)
      : hrZoneNo(zoneIn(p, sport), zones.max.length);
  const hi = zones.max[n - 1],
    lo = n > 1 ? zones.max[n - 2] + 1 : null;
  return { n, name: zones.names?.[n - 1] || "", lo, hi };
}
// "158-166 bpm" (or "up to 157 bpm" for zone 1).
export const bpmRange = (z: any) => (z.lo ? `${z.lo}-${z.hi} bpm` : `up to ${z.hi} bpm`);

// How a workout's numbers are shown: units for its sport and the rider's thresholds.
// thr: { ftp (W), pace (m/s) }, or a number (an FTP, as older code passes it), or null.
export function unitsFor(sport: string, thr: any): any {
  const t = typeof thr === "number" ? { ftp: thr } : thr || {};
  if (sport === "run" && t.runBy === "hr" && (t.lthr || t.hrZones?.max?.length)) {
    // Heart rate targets: bpm from LTHR; short reps (see HR_MIN_SECS) keep their pace.
    const speed = t.pace || null,
      lthr = t.lthr;
    const bpm = (p: any) => Math.round((lthrPct(p) * lthr) / 100);
    const pace = (p: any) => (speed ? `${fmtPace(paceAt(p, speed))}/km` : null);
    const zones = t.hrZones?.max?.length ? t.hrZones : null;
    if (zones) {
      // By the rider's own zones: "Z2 · 158-166 bpm"; the graph labels each block with its bpm range.
      const z = (p: number) => hrZoneFor(p, zones);
      const short = (p: any) => {
        const x = z(p);
        return x!.lo ? `${x!.lo}-${x!.hi}` : `<${x!.hi + 1}`;
      };
      return {
        sport: "run",
        by: "hr",
        hrZones: zones,
        zones: zonesFor("run"),
        zoneOf: (p: any) => zoneIn(p, "run"),
        work: workAbove("run"),
        at: (p: any, d: any) => (d != null && d < HR_MIN_SECS ? pace(p) : `Z${z(p)!.n} · ${bpmRange(z(p))}`),
        tag: (p: any, d: any) => (d != null && d < HR_MIN_SECS ? (speed ? fmtPace(paceAt(p, speed)) : null) : short(p)),
        ramp: (a: number, b: number) => {
          const x = z(Math.min(a, b)),
            y = z(Math.max(a, b));
          return x!.n === y!.n
            ? `Z${x!.n} · ${bpmRange(x)}`
            : `Z${x!.n}-Z${y!.n} · ${x!.lo ? x!.lo + "-" : "up to "}${y!.hi} bpm`;
        },
        ref: `LTHR ${lthr} bpm`,
        meters: (d: number, p: number) => (speed ? (d * speed * p) / 100 : null),
        unitName: "heart rate",
        pctOf: "% of threshold pace",
      };
    }
    return {
      sport: "run",
      by: "hr",
      zones: zonesFor("run"),
      zoneOf: (p: any) => zoneIn(p, "run"),
      work: workAbove("run"),
      at: (p: any, d: any) => (d != null && d < HR_MIN_SECS ? pace(p) : `${bpm(p)} bpm`),
      tag: (p: any, d: any) =>
        d != null && d < HR_MIN_SECS ? (speed ? fmtPace(paceAt(p, speed)) : null) : String(bpm(p)),
      ramp: (a: any, b: any) => `${bpm(a)} → ${bpm(b)} bpm`,
      ref: `LTHR ${lthr} bpm`,
      meters: (d: number, p: number) => (speed ? (d * speed * p) / 100 : null),
      unitName: "heart rate",
      pctOf: "% of threshold pace",
    };
  }
  if (sport === "run") {
    const speed = t.pace || null;
    return {
      sport: "run",
      zones: zonesFor("run"),
      zoneOf: (p: any) => zoneIn(p, "run"),
      work: workAbove("run"),
      // Value at p %: "4:35/km", or null without a threshold pace.
      at: (p: any) => (speed ? `${fmtPace(paceAt(p, speed))}/km` : null),
      // Short label on graph blocks.
      tag: (p: any) => (speed ? fmtPace(paceAt(p, speed)) : null),
      ramp: (a: any, b: any) => (speed ? `${fmtPace(paceAt(a, speed))} → ${fmtPace(paceAt(b, speed))}/km` : null),
      ref: speed ? `Threshold ${fmtPace(paceAt(100, speed))}/km` : null,
      // Distance of d seconds at p % (m), for "≈ 800 m" on reps.
      meters: (d: number, p: number) => (speed ? (d * speed * p) / 100 : null),
      unitName: "pace",
      pctOf: "% of threshold pace",
    };
  }
  if (t.rideBy === "hr") return rideHrUnits(t.rideHr, t.rideLthr);
  const ftp = t.ftp || null;
  const w = (p: number) => Math.round((p * ftp) / 100);
  return {
    sport: "ride",
    zones: zonesFor("ride"),
    zoneOf: (p: any) => zoneIn(p, "ride"),
    work: workAbove("ride"),
    at: (p: any) => (ftp ? `${w(p)} W` : null),
    tag: (p: any) => (ftp ? `${w(p)} W` : null),
    ramp: (a: any, b: any) => (ftp ? `${w(a)} → ${w(b)} W` : null),
    ref: ftp ? `FTP ${ftp} W` : null,
    unitName: "power",
    pctOf: "% of FTP",
  };
}
// Rides by heart rate: a step goes to the heart rate zone that matches its power zone (hrZoneFor). Hard steps under 2
// minutes are by feel, since heart rate can't catch up with them. zones: { max: [top bpm of each zone] }, or null when
// the rider has none yet: then a step says its zone without the bpm.
export const byFeel = (p: number, d?: number) => d != null && d < HR_MIN_SECS && p > 90;
// The top of each heart rate zone on the graph's % scale, by how many zones there are.
const hrTopsOnGraph = (n: number) => (n === 3 ? [75, 105, 120] : n === 4 ? [55, 75, 90, 120] : [55, 75, 90, 105, 120]);
function rideHrUnits(zones: any, lthr: number | null) {
  const max: number[] | null = zones?.max?.length >= 3 ? zones.max : null;
  const tops = hrTopsOnGraph(max?.length || 5);
  const n = (p: number) => hrZoneNo(zoneIn(p, "ride"), max?.length || 5);
  const range = (k: number) => (k > 1 ? `${max![k - 2] + 1}-${max![k - 1]}` : `<${max![0] + 1}`);
  const bpm = (k: number) => (k > 1 ? `${range(k)} bpm` : `up to ${max![0]} bpm`);
  return {
    sport: "ride",
    by: "hr",
    zones: zonesFor("ride"),
    zoneOf: (p: any) => zoneIn(p, "ride"),
    work: workAbove("ride"),
    at: (p: any, d?: any): string | null => (byFeel(p, d) ? "By feel" : max ? bpm(n(p)) : `Z${n(p)}`),
    tag: (p: any, d?: any): string | null => (byFeel(p, d) ? null : max ? range(n(p)) : `Z${n(p)}`),
    ramp: (a: any, b: any): string | null => (max ? `up to ${max[n(Math.max(a, b)) - 1]} bpm` : null),
    // What stands in for "65%": the heart rate zone.
    pct: (p: number, d?: number) => (byFeel(p, d) ? "Hard" : `Z${n(p)}`),
    // The legend's range for one of the zone colours.
    rangeOf: (z: number) => (z > 5 ? "by feel" : max ? bpm(hrZoneNo(z, max.length)) : ""),
    // A block is as tall as the top of its zone, and a heart rate sits where it is in its zone, so a line that stays
    // just under the block is on target.
    zoneTop: (p: number, d?: number) => (byFeel(p, d) ? p : tops[n(p) - 1]),
    zoneMarks: tops.map((t, i) => ({ name: `Z${i + 1}`, p: ((tops[i - 1] || 0) + t) / 2 })),
    hrP: max
      ? (v: number) => {
          if (v <= max[0]) return Math.max(0, tops[0] - (max[0] - v) * 0.9);
          for (let i = 1; i < tops.length; i++)
            if (v <= max[i]) return tops[i - 1] + ((v - max[i - 1]) / (max[i] - max[i - 1])) * (tops[i] - tops[i - 1]);
          return Math.min(135, 120 + (v - max[tops.length - 1]));
        }
      : null,
    ref: lthr ? `Threshold ${lthr} bpm` : null,
    unitName: "heart rate",
    pctOf: "heart rate zone",
  };
}
export const asUnits = (u: any, sport = "ride") => (u && typeof u === "object" && u.zoneOf ? u : unitsFor(sport, u));

// Which activities are which sport.
export const isRideActivity = (a: any) => /Ride/.test(a?.type || "");
export const isRunActivity = (a: any) => /Run/.test(a?.type || "");
export const activityIs = (sport: string) => (sport === "run" ? isRunActivity : isRideActivity);
/** The rider's numbers for a session: a done ride keeps the FTP it was ridden with, as its score and debrief do. */
export const thrFor = (thr: any, s: any, trace: any = null) => {
  const ftp = s?.status === "done" && (s.actual?.ride?.ftp || trace?.ftp);
  return ftp ? { ...(thr && typeof thr === "object" ? thr : {}), ftp } : thr;
};
// unitsOf(thr)(w): the units for a workout's sport.
// The ramp test without an FTP shows the watts it is sent with (workouts.ts RAMP_FTP).
export const unitsOf = (thr: any) => (w: any) => {
  const t = typeof thr === "number" ? { ftp: thr } : thr || {};
  return w?.id === "test-ramp" && !t.ftp && t.rideBy !== "hr"
    ? { ...unitsFor("ride", { ...t, ftp: 200 }), ref: null }
    : unitsFor(sportOf(w), thr);
};
