// Heart rate zone models a rider can pick in Settings. The pick is written to Intervals.icu as well (hrsync.ts).
//
// Kept under train:hrzones as { model, max, ride }: `model` one of MODELS; `max` (runs and strength) and `ride`
// are the top bpm of each zone, only there when the rider changed the numbers by hand or copied them from Garmin. A model without numbers is
// worked out from today's LTHR and max heart rate, so it follows them. Records from before models have only { max },
// for runs.

export interface HrModel {
  id: string;
  /** The option in Settings, and a line on how it works. */
  label: string;
  about: string;
  of: "lthr" | "max";
  /** Where zone 2, 3... start, in % of LTHR or max heart rate. */
  run: number[];
  ride: number[];
  names: string[];
}

// Friel's zones (TrainingPeaks): cycling and running differ up to threshold.
const FRIEL_RUN = [85, 90, 95, 100, 103, 106], FRIEL_RIDE = [81, 90, 94, 100, 103, 106];
const GARMIN = [60, 70, 80, 90];
export const MODELS: HrModel[] = [
  { id: "3", label: "3 zones: easy, moderate, hard", about: "For polarized training. Moderate starts at 90% of your threshold heart rate, hard at 100%.", of: "lthr", run: [90, 100], ride: [90, 100], names: ["Easy", "Moderate", "Hard"] },
  { id: "5", label: "5 zones: % of threshold", about: "Joe Friel's zones from your threshold heart rate, with everything above it as Z5.", of: "lthr", run: FRIEL_RUN.slice(0, 4), ride: FRIEL_RIDE.slice(0, 4), names: ["Recovery", "Aerobic", "Tempo", "Threshold", "VO2max"] },
  { id: "5max", label: "5 zones: % of max heart rate", about: "Garmin's default: a new zone at 60, 70, 80 and 90% of your max heart rate.", of: "max", run: GARMIN, ride: GARMIN, names: ["Warm up", "Easy", "Aerobic", "Threshold", "Maximum"] },
  { id: "7", label: "7 zones: % of threshold", about: "Joe Friel's full set: like 5 zones, with the hard end split in three (5a, 5b and 5c are Z5, Z6 and Z7).", of: "lthr", run: FRIEL_RUN, ride: FRIEL_RIDE, names: ["Recovery", "Aerobic", "Tempo", "SubThreshold", "SuperThreshold", "Aerobic Capacity", "Anaerobic"] },
];
export const modelById = (id: any) => MODELS.find((m) => m.id === String(id)) || null;

const MIN_ZONES = 3, MAX_ZONES = 7;
export const validZones = (max: any): max is number[] =>
  Array.isArray(max) && max.length >= MIN_ZONES && max.length <= MAX_ZONES && max.every((x, i) => Number.isInteger(x) && x >= 80 && x <= 230 && (!i || x > max[i - 1]));

type Sport = "run" | "ride";
const lthrOf = (athlete: any, sport: Sport) => (sport === "ride" ? athlete?.rideLthr || athlete?.runLthr : athlete?.runLthr) || null;
const maxOf = (athlete: any, sport: Sport) => (sport === "ride" ? athlete?.rideMax || athlete?.runMax : athlete?.runMax || athlete?.rideMax) || null;

/** The top bpm of each of a model's zones for this rider, or null when their LTHR or max heart rate don't allow it. */
export function modelZones(m: HrModel, athlete: any, sport: Sport): number[] | null {
  const lthr = lthrOf(athlete, sport), max = maxOf(athlete, sport), ref = m.of === "max" ? max : lthr;
  // The top zone ends at the max heart rate (Intervals.icu takes its last limit as that), so it has to be known.
  if (!ref || !max) return null;
  // A zone ends 1 bpm under the start of the next, as Intervals.icu has it.
  const tops = m[sport].map((pct) => Math.floor((pct * ref) / 100) - 1);
  // Not valid when the max heart rate is under the start of the top zone.
  const out = [...tops, max];
  return validZones(out) ? out : null;
}

// Zones copied from Garmin Connect ("Sync from Garmin"): model "garmin", with Garmin's numbers and when they were read.
export const GARMIN_MODEL = "garmin";
const GARMIN_NAMES = modelById("5max")!.names;

export interface GarminZones { ride: number[]; run: number[] }
/** Garmin's heart rate zones (/biometric-service/heartRateZones/v2: where each of 5 zones starts, for the default and
 *  for sports with their own), as the top bpm of each for rides and runs. Null when there are none to use. */
export function garminZones(list: any): GarminZones | null {
  const all = Array.isArray(list) ? list : [];
  const tops = (sport: string) => {
    const z = all.find((x: any) => x?.sport === sport);
    const out = [2, 3, 4, 5].map((i) => Math.round(Number(z?.[`zone${i}Floor`])) - 1).concat(Math.round(Number(z?.maxHeartRateUsed)));
    return validZones(out) ? out : null;
  };
  const cycling = tops("CYCLING"), running = tops("RUNNING"), other = tops("DEFAULT");
  const ride = cycling || other || running, run = running || other || cycling;
  return ride && run ? { ride, run } : null;
}

/** Whether the zones in use are Garmin's. garmin: { zones, at } as last read (the day's snapshot); null: not known,
 *  so only zones that were copied count. A copy newer than that reading is up to date. */
export function garminSynced(athlete: any, garmin: { zones: GarminZones; at: string } | null): boolean {
  const my = athlete?.myHr, copied = my?.model === GARMIN_MODEL;
  if (!garmin || (copied && my.at && my.at >= garmin.at)) return copied;
  const same = (sport: Sport, there: any) => JSON.stringify(ownZones(athlete, sport)?.max || there?.max) === JSON.stringify(garmin.zones[sport]);
  return same("run", athlete?.runHr) && same("ride", athlete?.rideHr);
}

/** The saved setting (KV train:hrzones) as { model, max, ride, at }, or null when there's nothing usable in it. */
export function savedZones(rec: any): { model: string | null; max: number[] | null; ride: number[] | null; at?: string } | null {
  const max = validZones(rec?.max) ? rec.max : null;
  const model = modelById(rec?.model)?.id || (max && rec?.model === GARMIN_MODEL ? GARMIN_MODEL : null);
  return model || max ? { model, max, ride: max && validZones(rec?.ride) ? rec.ride : null, ...(rec?.at ? { at: rec.at } : {}) } : null;
}

/** The rider's own zones for a sport: { max, names }, or null when Intervals.icu's are used. */
export function ownZones(athlete: any, sport: Sport): { max: number[]; names: string[] } | null {
  const my = athlete?.myHr;
  if (!my) return null;
  const m = modelById(my.model);
  const max = my.max ? (sport === "ride" ? my.ride : my.max) : m && modelZones(m, athlete, sport);
  return max ? { max, names: m?.names || (my.model === GARMIN_MODEL ? GARMIN_NAMES : []) } : null;
}

/** Tops of the rider's own zones for "Time in zones" ({ ride, run }), or null when both are Intervals.icu's. */
export function ownTops(athlete: any): { ride: number[] | null; run: number[] | null } | null {
  const ride = ownZones(athlete, "ride")?.max || null, run = ownZones(athlete, "run")?.max || null;
  return ride || run ? { ride, run } : null;
}
