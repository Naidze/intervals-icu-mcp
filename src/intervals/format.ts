// Turning Intervals.icu records (activities, wellness, events, zones) into compact text for the model.

import { DATE_RE, addDays, hm, num, parts, r0, r1, r2 } from "../util.js";
import { intervals } from "./api.js";

const isRide = (t: any) => /Ride$/.test(t || "");
export const typeMatches = (want: string, t: any) => !want || t === want || (want === "Ride" && isRide(t));

// Intensity factor: Intervals.icu reports icu_intensity as a percentage (e.g. 85.3); show it as IF 0.85.
export const ifOf = (a: any) =>
  num(a.icu_intensity) == null ? null : r2(a.icu_intensity > 3 ? a.icu_intensity / 100 : a.icu_intensity);

export function activityLine(a: any) {
  const km = num(a.distance) ? r1(a.distance / 1000) : null;
  return parts(
    ["", (a.start_date_local || "").slice(0, 10)],
    ["", a.type],
    ["", a.name ? `"${a.name}"` : null],
    ["", hm(a.moving_time)],
    ["", km ? `${km} km` : null],
    ["", r0(a.total_elevation_gain) ? `${r0(a.total_elevation_gain)} m up` : null],
    ["load", r0(a.icu_training_load)],
    ["IF", ifOf(a)],
    ["avg", r0(a.icu_average_watts) ? `${r0(a.icu_average_watts)} W` : null],
    ["NP", r0(a.icu_weighted_avg_watts) ? `${r0(a.icu_weighted_avg_watts)} W` : null],
    ["FTP", r0(a.icu_ftp)],
    ["HR", r0(a.average_heartrate) ? `${r0(a.average_heartrate)}/${r0(a.max_heartrate) ?? "?"}` : null],
    ["RPE", a.icu_rpe ?? a.rpe ?? null],
    ["", a.trainer ? "indoor" : null],
    ["", a.race ? "race" : null],
    ["id", a.id],
  );
}

export function weeklySummary(acts: any) {
  const weeks = new Map();
  for (const a of acts) {
    const day = (a.start_date_local || "").slice(0, 10);
    if (!DATE_RE.test(day)) continue;
    const dow = (new Date(day + "T00:00:00Z").getUTCDay() + 6) % 7; // Monday = 0
    const monday = addDays(day, -dow);
    const w = weeks.get(monday) || { n: 0, secs: 0, m: 0, load: 0, byType: {} };
    w.n++;
    w.secs += num(a.moving_time) || 0;
    w.m += num(a.distance) || 0;
    w.load += num(a.icu_training_load) || 0;
    const t = a.type || "Other";
    w.byType[t] = (w.byType[t] || 0) + (num(a.moving_time) || 0);
    weeks.set(monday, w);
  }
  return [...weeks.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([monday, w]) =>
      parts(
        ["week of", monday],
        ["", `${w.n} sessions`],
        ["", hm(w.secs)],
        ["", w.m ? `${r0(w.m / 1000)} km` : null],
        ["load", r0(w.load)],
        [
          "",
          Object.entries(w.byType as Record<string, number>)
            .sort((a, b) => b[1] - a[1])
            .map(([t, secs]) => `${t} ${hm(secs)}`)
            .join(", "),
        ],
      ),
    )
    .join("\n");
}

// Every other non-empty scalar field of a record, as "key value", for "show me everything" questions.
const NOISE_KEY =
  /(^id$|_id$|^updated$|^created$|sync|oauth|^file_|_url$|^timezone$|^analyzed$|^temp[A-Z]|^locked$|^deleted$|^source$|^external_id$|^strava_id$)/;
export function otherFields(obj: any, used: any) {
  return Object.entries(obj || {})
    .filter(
      ([k, v]) => !used.has(k) && !NOISE_KEY.test(k) && v != null && v !== "" && v !== false && typeof v !== "object",
    )
    .map(
      ([k, v]) =>
        `${k} ${typeof v === "number" ? (Number.isInteger(v) ? v : r2(v)) : typeof v === "string" ? v.slice(0, 80) : v}`,
    )
    .join(" · ");
}

const WELLNESS_USED = new Set([
  "id",
  "ctl",
  "atl",
  "rampRate",
  "hrv",
  "restingHR",
  "sleepSecs",
  "sleepScore",
  "readiness",
  "weight",
  "soreness",
  "fatigue",
  "stress",
  "mood",
  "motivation",
  "comments",
]);

// Per-sport power model estimates Intervals.icu keeps on each wellness day (eFTP, W', Pmax).
function sportInfoText(w: any) {
  if (!Array.isArray(w.sportInfo) || !w.sportInfo.length) return "";
  return w.sportInfo
    .map((si: any) =>
      parts(
        ["", si.type],
        ["eFTP", r0(si.eftp) ? `${r0(si.eftp)} W` : null],
        ["W'", num(si.wPrime) ? `${r1(si.wPrime / 1000)} kJ` : null],
        ["Pmax", r0(si.pMax) ? `${r0(si.pMax)} W` : null],
      ),
    )
    .filter((t: string | string[]) => t.includes(" "))
    .join(" · ");
}

export function wellnessFull(w: any) {
  const extra = [otherFields(w, WELLNESS_USED), sportInfoText(w)].filter(Boolean).join(" · ");
  return extra ? `${wellnessLine(w)} · ${extra}` : wellnessLine(w);
}

export function zoneTimes(a: any) {
  const out = [];
  const pz = Array.isArray(a.icu_zone_times) ? a.icu_zone_times : null;
  if (pz && pz.length) {
    const txt = pz
      .map((z: any, i: number) => (typeof z === "object" ? [z.id || `Z${i + 1}`, z.secs] : [`Z${i + 1}`, z]))
      .filter(([, secs]: any[]) => num(secs))
      .map(([id, secs]: any[]) => `${id} ${hm(secs)}`)
      .join(", ");
    if (txt) out.push("Time in power zones: " + txt);
  }
  const hz = Array.isArray(a.icu_hr_zone_times) ? a.icu_hr_zone_times : null;
  if (hz && hz.length) {
    const txt = hz
      .map((secs: any, i: number) => [`Z${i + 1}`, secs])
      .filter(([, secs]: any[]) => num(secs))
      .map(([id, secs]: any[]) => `${id} ${hm(secs)}`)
      .join(", ");
    if (txt) out.push("Time in HR zones: " + txt);
  }
  return out;
}

export const ACTIVITY_USED = new Set([
  "id",
  "start_date_local",
  "start_date",
  "type",
  "name",
  "description",
  "moving_time",
  "distance",
  "total_elevation_gain",
  "icu_training_load",
  "icu_intensity",
  "icu_average_watts",
  "icu_weighted_avg_watts",
  "icu_ftp",
  "average_heartrate",
  "max_heartrate",
  "icu_rpe",
  "rpe",
  "trainer",
  "race",
  "elapsed_time",
  "icu_eftp",
  "icu_joules",
  "power_load",
  "hr_load",
  "feel",
  "compliance",
  "interval_summary",
  "icu_zone_times",
  "icu_hr_zone_times",
]);

export function wellnessLine(w: any) {
  const ctl = num(w.ctl),
    atl = num(w.atl);
  return parts(
    ["", w.id],
    ["fitness", r1(ctl)],
    ["fatigue", r1(atl)],
    ["form", ctl != null && atl != null ? r1(ctl - atl) : null],
    ["ramp", r1(w.rampRate)],
    ["HRV", r0(w.hrv)],
    ["RHR", r0(w.restingHR)],
    ["sleep", num(w.sleepSecs) ? `${r1(w.sleepSecs / 3600)}h` : null],
    ["sleep score", r0(w.sleepScore)],
    ["readiness", r0(w.readiness)],
    ["weight", r1(w.weight)],
    ["soreness", w.soreness],
    ["fatigue (felt)", w.fatigue],
    ["stress", w.stress],
    ["mood", w.mood],
    ["motivation", w.motivation],
    ["note", w.comments ? String(w.comments).slice(0, 120) : null],
  );
}

export function eventLine(e: any) {
  return parts(
    ["", (e.start_date_local || "").slice(0, 10)],
    ["", e.category],
    ["", e.type],
    ["", e.name ? `"${e.name}"` : null],
    ["", hm(e.moving_time)],
    ["load", r0(e.icu_training_load)],
    ["id", e.id],
  );
}

function zonesText(z: any, names: any, unit: string) {
  if (!Array.isArray(z) || !z.length) return null;
  let lo = 0;
  return z
    .map((hi, i) => {
      const label = (names && names[i]) || `Z${i + 1}`;
      const txt = i === z.length - 1 && hi >= 900 ? `${label} >${lo - 1}${unit}` : `${label} ${lo}-${hi}${unit}`;
      lo = hi + 1;
      return txt;
    })
    .join(", ");
}

// m/s -> "4:05/km".
const paceKm = (speed: number) => {
  const secs = Math.round(1000 / speed);
  return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}/km`;
};

function sportLine(s: any) {
  return parts(
    ["", (s.types || []).join("/") || "Sport"],
    ["FTP", r0(s.ftp) ? `${r0(s.ftp)} W` : null],
    ["indoor FTP", r0(s.indoor_ftp) ? `${r0(s.indoor_ftp)} W` : null],
    ["LTHR", r0(s.lthr)],
    ["max HR", r0(s.max_hr)],
    ["power zones (% FTP)", zonesText(s.power_zones, s.power_zone_names, "%")],
    ["HR zones", zonesText(s.hr_zones, s.hr_zone_names, "")],
    ["threshold pace", s.threshold_pace > 0 ? paceKm(s.threshold_pace) : null],
    ["pace zones (% threshold pace)", zonesText(s.pace_zones, s.pace_zone_names, "%")],
  );
}

export async function athleteText(apiKey: string) {
  const [a, sports] = await Promise.all([
    intervals(apiKey, "/athlete/0"),
    intervals(apiKey, "/athlete/0/sport-settings").catch(() => null),
  ]);
  const head = parts(
    ["", a?.name],
    ["", a?.sex],
    ["weight", r1(a?.icu_weight ?? a?.weight)],
    ["time zone", a?.timezone],
  );
  const list = Array.isArray(sports) ? sports : a?.sportSettings || [];
  return [head || "Athlete", ...list.map(sportLine)].join("\n");
}
