// A member's last days at Garmin, read once with their own key, for Watts Next (src/watts/garmin/garminpast.ts).

import type { Day, Env } from "../types.js";
import { garminGet } from "./api.js";

const num = (v: any) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : undefined);
const list = (x: any, key = ""): any[] => (Array.isArray(x) ? x : Array.isArray(x?.[key]) ? x[key] : []);

/** In the shape Watts Next keeps a day in (src/watts/garmin/garminpush.ts), as far as the key can read it. */
export async function garminPast(env: Env, garmin: any, oldest: Day, newest: Day): Promise<Record<Day, any>> {
  // Nothing there (404) is an answer; anything else that fails is tried again another time.
  const get = (path: string) =>
    garminGet(env, garmin, path).catch((e) => (/\(404\)/.test(String(e?.message)) ? null : Promise.reject(e)));
  const [sleeps, hrvs, stress, sums] = await Promise.all([
    get(`/sleep-service/sleep/dailySleepSummariesByDate?startDate=${oldest}&endDate=${newest}`),
    get(`/hrv-service/hrv/daily/${oldest}/${newest}`),
    get(`/usersummary-service/stats/stress/daily/${oldest}/${newest}`),
    get(`/usersummary-service/v2/dailysummaries?startDate=${oldest}&endDate=${newest}`),
  ]);
  const out: Record<Day, any> = {};
  const put = (x: any, part: string, value: any) => {
    const d = String(x?.calendarDate || "").slice(0, 10);
    if (d >= oldest && d <= newest && Object.values(value).some((v) => v))
      (out[d] ||= {})[part] = { ...out[d][part], ...value };
  };
  for (const s of list(sleeps)) {
    if (!num(s.sleepTimeSeconds)) continue;
    const start = num(s.sleepStartTimestampGMT);
    put(s, "sleep", {
      start: start && Math.round(start / 1000),
      secs: s.sleepTimeSeconds,
      deep: num(s.deepSleepSeconds),
      light: num(s.lightSleepSeconds),
      rem: num(s.remSleepSeconds),
      awake: num(s.awakeSleepSeconds),
      score: num(s.sleepScores?.overall?.value),
    });
  }
  for (const h of list(hrvs, "hrvSummaries")) put(h, "hrv", { avg: num(h.lastNightAvg) || undefined });
  for (const s of list(stress)) put(s, "daily", { stressAvg: num(s.values?.overallStressLevel) });
  for (const s of list(sums, "data")) put(s, "daily", { restingHR: num(s.heartRate?.restingValue) || undefined });
  return out;
}
