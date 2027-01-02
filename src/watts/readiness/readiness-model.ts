import { isoDay } from "../../util.js";
import { icuSnapshot } from "./icuready.js";
import { readinessV2 } from "./readiness-v2.js";

// One calculation for the daily plan, suggestions and the interactive explainer.
export function readiness(
  days: any[],
  garmin: any = null,
  checkin: any = null,
  {
    older = [],
    date = days.at(-1)?.id ?? isoDay(Date.now()),
    snapshot = null,
    activities = null,
    manual = null,
  }: any = {},
) {
  const last = days.at(-1)?.id === date ? days.at(-1) : {};
  const icu = icuSnapshot(days, date, null, [], older);
  const source = snapshot ?? icu ?? { date };
  const snap = { ...source, fatigue: last.fatigue, soreness: last.soreness };
  // Garmin can arrive in pieces. Prefer current wellness readings to stale or absent inputs.
  if (!snap.sleep?.lastNight && icu?.sleep?.lastNight) snap.sleep = icu.sleep;
  for (const key of ["hrv", "rhr"]) {
    if (snap[key]?.d !== date && icu?.[key]?.d === date) snap[key] = icu[key];
  }
  if (garmin?.bodyBattery != null && !snap.bb) snap.bb = { wake: garmin.bodyBattery };
  if (garmin?.sleepScore != null && !snap.sleep?.lastNight)
    snap.sleep = { lastNight: true, score: garmin.sleepScore, nights: snap.sleep?.nights ?? [] };
  const fit = last.ctl != null && last.atl != null ? last : (icu?.form ?? source.form ?? {});
  const form = fit.ctl != null && fit.atl != null ? fit.ctl - fit.atl : null;
  const detail = readinessV2(snap, fit, activities, checkin, manual);
  const noBody = !garmin && !snap.sleep && !snap.hrv && !snap.rhr && !snap.bb && !icu?.sleep && !icu?.hrv;
  return { ...verdict(detail), form, noBody, detail, hasData: !noBody || !!checkin || form != null };
}

export function verdict(v2: ReturnType<typeof readinessV2>) {
  const { score, parts, caps, adjustment, signals } = v2;
  const reasons: { delta: number; text: string }[] = [];
  const warn = (text: string) => reasons.push({ delta: -1, text });
  if (caps.sick) warn("you’re sick or injured");
  if (parts.hrv != null && parts.hrv < 60)
    warn(`HRV ${signals.hrv} ms, ${signals.lowNights ? "" : "7-day average "}below your baseline`);
  if (parts.battery != null && parts.battery < 40) warn(`Body Battery only reached ${signals.wakeLevel}`);
  if (parts.sleep != null && parts.sleep < 70)
    warn(
      signals.sleepScore == null && signals.sleepMinutes != null
        ? `only ${Math.floor(signals.sleepMinutes / 60)} h ${String(signals.sleepMinutes % 60).padStart(2, "0")} of sleep`
        : "sleep score " + signals.sleepScore,
    );
  if (signals.debt && signals.debt >= 1) warn("recent sleep debt");
  if (parts.stress != null && parts.stress < 60) warn("elevated stress");
  if (v2.recoveryHours && v2.recoveryHours >= 16) warn("still recovering from recent workouts");
  if (parts.load != null && parts.load < 60) warn("high training load");
  if (adjustment) reasons.push({ delta: adjustment, text: adjustment < 0 ? "you feel below par" : "you feel good" });
  reasons.push(...v2.extras);
  const band = score >= 65 ? "go" : score >= 45 ? "ease" : "rest";
  return { score, band, reasons, model: "v2" };
}

// Descriptive bands only. The existing rest/ease/go decisions still change at 45 and 65.
export function readinessLevel(n: number) {
  return n < 25 ? "Very low" : n < 45 ? "Low" : n < 55 ? "Fair" : n < 65 ? "Moderate" : n < 85 ? "High" : "Very high";
}
