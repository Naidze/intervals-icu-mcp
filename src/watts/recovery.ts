// Initial shadow-model assumptions, in hours. Local clock times are compared on
// the same wall-clock scale as Intervals start_date_local.
type Activity = {
  start_date_local?: string;
  type?: string;
  moving_time?: number;
  elapsed_time?: number;
  icu_training_load?: number;
  icu_intensity?: number;
};

export function recoveryDemand(activities: Activity[] | null, localMorningMs: number) {
  if (!Array.isArray(activities)) return null;
  let hours = 0;
  for (const a of activities) {
    const local = a?.start_date_local?.slice(0, 19);
    if (!local || !local.includes("T")) return null;
    const start = Date.parse(local + "Z");
    if (!Number.isFinite(start)) return null;
    if (start >= localMorningMs) continue;
    const duration = a.moving_time || a.elapsed_time || 0;
    const age = (localMorningMs - start) / 3600000 - (a.elapsed_time || duration) / 3600;
    if (age >= 72 || age < 0) continue;
    if (!(duration > 0)) return null; // Unfilled activity stub
    const strength = a.type === "WeightTraining";
    const load = Math.max(0, a.icu_training_load ?? 0);
    const intensity = a.icu_intensity || (load ? 100 * Math.sqrt((load * 36) / duration) : 65);
    const base = strength
      ? 36
      : intensity >= 95
        ? 42
        : intensity >= 85
          ? 32
          : intensity >= 75
            ? 23
            : intensity >= 55
              ? 13
              : 4;
    const window = Math.min(72, Math.max(base * Math.sqrt(duration / 3600), load * 0.32));
    hours += Math.max(0, window - age);
  }
  return Math.min(72, hours);
}
