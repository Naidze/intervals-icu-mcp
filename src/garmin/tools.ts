// Garmin MCP tools: definitions, output compaction and calls.

import { DATE_PROP, DATE_RE, READ_ONLY, checkRange, num } from "../util.js";
import { garminGet } from "./api.js";
import type { Env } from "../types.js";

// Drop empty values and round long decimals. Long arrays (time series such as stress, Body Battery, HR or sleep
// stages) follow the samples setting: "none" replaces them with a count, a number thins them evenly to that many
// points (first and last kept), "all" passes them through. A thinned array gets a sibling "<key>_sampling" note.
function parseSamples(v: string, dflt: string | number) {
  if (v === "all" || v === "none") return v;
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? Math.min(5000, Math.max(10, n)) : dflt;
}

function thin(arr: any, max: number) {
  if (arr.length <= max) return arr;
  const out = [];
  for (let i = 0; i < max; i++) out.push(arr[Math.round((i * (arr.length - 1)) / (max - 1))]);
  return out;
}

const LONG = 60;
function compact(v: any, samples: string | number = "none"): any {
  if (v == null || v === "") return undefined;
  if (Array.isArray(v)) {
    if (v.length > LONG && samples === "none")
      return `[${v.length} samples omitted; ask with samples = a number or "all" to get them]`;
    const src = v.length > LONG && typeof samples === "number" ? thin(v, samples) : v;
    const arr = src.map((x: any) => compact(x, samples)).filter((x: any) => x !== undefined);
    return arr.length ? arr : undefined;
  }
  if (typeof v === "object") {
    const o: Record<string, any> = {};
    for (const [k, x] of Object.entries(v)) {
      const c = compact(x, samples);
      if (c === undefined) continue;
      o[k] = c;
      if (
        Array.isArray(x) &&
        Array.isArray(c) &&
        typeof samples === "number" &&
        x.length > LONG &&
        x.length > samples
      ) {
        o[k + "_sampling"] = `thinned evenly from ${x.length} to ${c.length} points`;
      }
    }
    return Object.keys(o).length ? o : undefined;
  }
  if (typeof v === "number" && !Number.isInteger(v)) return Math.round(v * 100) / 100;
  return v;
}

const OUT_MAX = 60000;
const clip = (s: string) =>
  s.length > OUT_MAX
    ? s.slice(0, OUT_MAX) +
      `\n…(truncated: ${s.length} characters in total; narrow the date range or ask for fewer samples)`
    : s;
const garminText = (obj: any, samples: string | number = "none") =>
  clip(typeof obj === "string" ? obj : JSON.stringify(compact(obj, samples) ?? {}));

const SAMPLES_PROP = (dflt: string | number) => ({
  description: `Long time series (stress, Body Battery, HR, sleep stages, etc.): "none" = just a count, a number = thinned evenly to that many points, "all" = everything (can be cut off past ~60,000 characters). Default ${JSON.stringify(dflt)}.`,
  anyOf: [
    { type: "string", enum: ["none", "all"] },
    { type: "integer", minimum: 10, maximum: 5000 },
  ],
});

export const GARMIN_TOOLS = [
  {
    name: "garmin_daily",
    description:
      "Garmin Connect daily health data for a date range (up to 28 days), straight from Garmin: daily summary (steps, calories, intensity minutes, resting HR, stress and Body Battery figures), stress, Body Battery, sleep totals and overnight HRV. Use it for what Intervals.icu doesn't have, above all stress and Body Battery. Returns Garmin's own JSON, trimmed. sections picks a subset. For one night's minute-by-minute detail use garmin_sleep.",
    inputSchema: {
      type: "object",
      properties: {
        oldest: DATE_PROP,
        newest: DATE_PROP,
        sections: {
          type: "array",
          items: { type: "string", enum: ["summary", "stress", "body_battery", "sleep", "hrv"] },
          description: "Default: all",
        },
        samples: SAMPLES_PROP("none"),
      },
      required: ["oldest", "newest"],
    },
    annotations: READ_ONLY,
  },
  {
    name: "garmin_sleep",
    description:
      "One night from Garmin (the date is the morning you woke up), combining: the night's totals and scores (deep/light/REM/awake minutes, sleep score and its parts, SpO2, respiration, average sleep stress, sleep need), heart rate across the sleep window ([timestamp ms, bpm], about every 2 minutes), and Body Battery across the night ([timestamp ms, level] points plus the sleep charge). Garmin's Personal API has no sleep-stage timeline and no stress timeline, so a true hypnogram or a stress curve isn't possible; chart heart rate and Body Battery over the night instead and use the stage totals.",
    inputSchema: { type: "object", properties: { date: DATE_PROP, samples: SAMPLES_PROP(500) }, required: ["date"] },
    annotations: READ_ONLY,
  },
  {
    name: "garmin_activities",
    description:
      "Activities from Garmin Connect between two dates (Garmin's own summaries: training effect, training load, HR zones, etc.). Each item has an activityId for garmin_activity.",
    inputSchema: {
      type: "object",
      properties: {
        oldest: DATE_PROP,
        newest: DATE_PROP,
        limit: { type: "integer", description: "1-100, default 20", default: 20 },
      },
      required: ["oldest", "newest"],
    },
    annotations: READ_ONLY,
  },
  {
    name: "garmin_activity",
    description: "One Garmin Connect activity in detail, by Garmin activityId.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string", description: "Garmin activityId (numbers)" }, samples: SAMPLES_PROP(200) },
      required: ["id"],
    },
    annotations: READ_ONLY,
  },
  {
    name: "garmin_query",
    description:
      "Read-only: GET any Garmin Connect Personal API path and return trimmed JSON. Paths look like /<name>-service/..., e.g. /wellness-service/wellness/dailyHeartRate?date=2026-11-05, /fitnessage-service/fitnessage/v2/2026-11-05, /biometric-service/heartRateZones/v2, /usersummary-service/stats/steps/daily/2026-11-01/2026-11-05, /wellness-service/wellness/daily/spo2acclimation/2026-11-05. File downloads are not allowed.",
    inputSchema: {
      type: "object",
      properties: { path: { type: "string" }, samples: SAMPLES_PROP(200) },
      required: ["path"],
    },
    annotations: READ_ONLY,
  },
];

export async function callGarminTool(name: string, args: any, env: Env, g: any) {
  if (name === "garmin_daily") {
    const { oldest, newest } = args;
    checkRange(oldest, newest, 27);
    const want =
      Array.isArray(args.sections) && args.sections.length
        ? args.sections
        : ["summary", "stress", "body_battery", "sleep", "hrv"];
    const paths: Record<string, string> = {
      summary: `/usersummary-service/v2/dailysummaries?startDate=${oldest}&endDate=${newest}`,
      stress: `/usersummary-service/stats/stress/daily/${oldest}/${newest}`,
      body_battery: `/wellness-service/wellness/bodyBattery/reports/daily?startDate=${oldest}&endDate=${newest}`,
      sleep: `/sleep-service/sleep/dailySleepSummariesByDate?startDate=${oldest}&endDate=${newest}`,
      hrv: `/hrv-service/hrv/daily/${oldest}/${newest}`,
    };
    const out: Record<string, any> = {};
    await Promise.all(
      want
        .filter((k: string | number) => paths[k])
        .map(async (k: string | number) => {
          try {
            out[k] = await garminGet(env, g, paths[k]);
          } catch (e: any) {
            if (/rejected the API key/.test(e.message)) throw e;
            out[k] = { error: e.message };
          }
        }),
    );
    return garminText(out, parseSamples(args.samples, "none"));
  }
  if (name === "garmin_sleep") {
    const date = String(args.date || "");
    if (!DATE_RE.test(date)) throw new Error("date must be YYYY-MM-DD (the morning you woke up)");
    const soft = (p: string) =>
      garminGet(env, g, p).catch((e) => {
        if (/rejected the API key/.test(e.message)) throw e;
        return { error: e.message };
      });
    const [sleep, hr, bb] = await Promise.all([
      soft(`/sleep-service/sleep/dailySleep?date=${date}`),
      soft(`/wellness-service/wellness/dailyHeartRate?date=${date}`),
      soft(`/wellness-service/wellness/bodyBattery/reports/daily?startDate=${date}&endDate=${date}`),
    ]);
    const s0 = num(sleep?.sleepStartTimestampGMT),
      s1 = num(sleep?.sleepEndTimestampGMT);
    const inNight = (row: number[]) =>
      Array.isArray(row) && (s0 == null || s1 == null || (row[0] >= s0 && row[0] <= s1));
    const hrValues = Array.isArray(hr?.heartRateValues) ? hr.heartRateValues.filter(inNight) : null;
    const bbDay = Array.isArray(bb) ? bb[0] : bb;
    const out = {
      sleep,
      sleep_window:
        s0 != null && s1 != null
          ? { startGMT: new Date(s0).toISOString(), endGMT: new Date(s1).toISOString() }
          : undefined,
      heart_rate: hr?.error
        ? hr
        : {
            values: hrValues,
            columns: ["timestamp_ms", "bpm"],
            min: hr?.minHeartRate,
            max: hr?.maxHeartRate,
            resting: hr?.restingHeartRate,
          },
      body_battery: bbDay?.error
        ? bbDay
        : {
            values: Array.isArray(bbDay?.bodyBatteryValuesArray)
              ? bbDay.bodyBatteryValuesArray.filter(inNight)
              : undefined,
            columns: ["timestamp_ms", "level"],
            charged: bbDay?.charged,
            drained: bbDay?.drained,
            sleep_event: Array.isArray(bbDay?.bodyBatteryActivityEvent)
              ? bbDay.bodyBatteryActivityEvent.find((e: any) => e.eventType === "SLEEP")
              : undefined,
          },
      not_available:
        "Garmin's Personal API has no sleep-stage timeline or stress timeline; use the stage totals and avgSleepStress in sleep.",
    };
    return garminText(out, parseSamples(args.samples, 500));
  }
  if (name === "garmin_activities") {
    const { oldest, newest } = args;
    checkRange(oldest, newest, 366);
    const limit = Math.min(100, Math.max(1, parseInt(args.limit ?? 20, 10) || 20));
    return garminText(
      await garminGet(
        env,
        g,
        `/activitylist-service/activities/search/activities?start=0&limit=${limit}&startDate=${oldest}&endDate=${newest}`,
      ),
    );
  }
  if (name === "garmin_activity") {
    const id = String(args.id ?? "").trim();
    if (!/^\d{1,20}$/.test(id)) throw new Error("id must be a numeric Garmin activityId");
    return garminText(await garminGet(env, g, `/activity-service/activity/${id}`), parseSamples(args.samples, 200));
  }
  if (name === "garmin_query") {
    let path = String(args.path || "")
      .trim()
      .replace(/^https?:\/\/personal\.connectapi\.garmin\.com/, "");
    if (!path.startsWith("/")) path = "/" + path;
    const SAFE = /^\/[a-z0-9]+(-[a-z0-9]+)*-service(\/[A-Za-z0-9_.-]+)+\/?(\?[A-Za-z0-9_.,:%=&+-]*)?$/;
    if (!SAFE.test(path) || path.includes("..") || /^\/(download|upload|personalapitoken)-service/.test(path)) {
      throw new Error(
        "path must be a Garmin API path like /wellness-service/wellness/dailyHeartRate?date=2026-11-05 (no file downloads)",
      );
    }
    return garminText(await garminGet(env, g, path), parseSamples(args.samples, 200));
  }
  throw Object.assign(new Error(`Unknown tool: ${name}`), { code: -32602 });
}
