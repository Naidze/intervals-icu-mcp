// Intervals.icu MCP tools: definitions (buildTools) and calls (callTool).

import { callGarminTool } from "../garmin/tools.js";
import { ask } from "../request.js";
import { DATE_PROP, DATE_RE, READ_ONLY, addDays, checkRange, hm, isoDay, num, parts, r0, r1 } from "../util.js";
import { API_BASE, apiError, authHeader, intervals } from "./api.js";
import { WRITE_TOOLS, WRITE_TOOL_NAMES, callWriteTool } from "./writes.js";
import {
  ACTIVITY_USED,
  activityLine,
  athleteText,
  eventLine,
  ifOf,
  otherFields,
  typeMatches,
  weeklySummary,
  wellnessFull,
  wellnessLine,
  zoneTimes,
} from "./format.js";

const WORKOUT_FORMAT = `Intervals.icu workout text. One step per line starting with "- ", e.g. "- 10m ramp 45-70%", "- 3m 110%", "- 5m 50%". Durations: 30s, 3m, 1h (runs can also use distance: 400mtr, 1km). Rides: power in % of FTP. Optional cadence after the power: "- 5m 80% 60-65rpm" or "- 1m 60% 110rpm". A repeat block is a header line like "Main Set 4x" followed by its steps. Leave a blank line between blocks. Optional section headers: Warmup, Cooldown. Example:
Warmup
- 10m ramp 45-70%

Main Set 4x
- 3m 110%
- 3m 50%

Cooldown
- 10m ramp 55-40%

Runs (type Run): a bare "%" or "Z5" is POWER, which a watch without a running power meter ignores, so the run reaches Garmin with no targets. Give every run step a heart rate or pace target instead:
- heart rate zone: "- 2m Z5 HR", "- 10m Z2 HR", zone range "- 10m Z1-Z2 HR", % of max HR "- 2m 90-95% HR"
- % of threshold heart rate: "- 2m 95-100% LTHR"
- pace zone: "- 5m Z2 Pace"; % of threshold pace: "- 3m 95-100% Pace"; absolute pace: "- 1km 4:10-4:20/km Pace"
HR and pace zones are the athlete's own Run zones in Intervals.icu (get_athlete shows them). Example run:
Warmup
- 10m Z1-Z2 HR

Main Set 5x
- 2m Z5 HR
- 2m Z1 HR

Cooldown
- 10m Z1 HR`;

// Sports whose steps need a heart rate or pace target: a bare "110%" or "Z5" is read as power, which a watch
// without a power meter for that sport drops, so the workout reaches Garmin with no targets.
const HR_PACE_SPORTS = new Set(["Run", "VirtualRun", "TrailRun", "Swim"]);

// Step lines of a run/swim whose intensity is power ("- 2m 110%", "- 2m Z5") rather than HR or pace.
// Watts ("250w") and steps with no intensity at all (e.g. "- 2m" walk breaks) pass.
export function powerOnlySteps(text: string) {
  return String(text)
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.startsWith("-"))
    .filter((l) => /(\d\s*%|\bZ\d)/i.test(l) && !/\b(HR|LTHR|Pace)\b/i.test(l) && !/\d\s*w\b/i.test(l));
}

function checkTargets(type: string, text: string) {
  if (!HR_PACE_SPORTS.has(type)) return;
  const bad = powerOnlySteps(text);
  if (bad.length)
    throw new Error(
      `Not saved: in a ${type} workout these steps have a power target ("%" or "Z5" alone means power), which Garmin drops for runs without a power meter: ${bad.slice(0, 3).join(" | ")}. ` +
        `Use heart rate or pace instead, e.g. "- 2m Z5 HR", "- 2m 95-100% LTHR", "- 5m Z2 Pace" or "- 3m 95-100% Pace", or watts ("- 2m 300w") for a running power meter.`,
    );
}

// Where a run's HR / pace targets would not resolve: the athlete's Run settings lack LTHR / HR zones / threshold pace.
async function runTargetWarning(key: string, type: string, text: string) {
  const usesHr = /\b(HR|LTHR)\b/i.test(text),
    usesPace = /\bPace\b/i.test(text) && !/\/km\s+Pace|\/mi\s+Pace/i.test(text);
  if (!usesHr && !usesPace) return "";
  const list = await intervals(key, "/athlete/0/sport-settings").catch(() => null);
  if (!Array.isArray(list)) return "";
  const s =
    list.find((x: any) => (x.types || []).includes(type)) || list.find((x: any) => (x.types || []).includes("Run"));
  const missing = [];
  if (usesHr && !(s?.lthr > 0) && !s?.hr_zones?.length) missing.push("LTHR / heart rate zones");
  if (usesPace && !(s?.threshold_pace > 0)) missing.push("threshold pace");
  return missing.length
    ? ` Warning: the athlete's ${type} settings in Intervals.icu have no ${missing.join(" or ")}, so those targets can't be worked out and the workout may reach the watch without them. Ask the user to set them in Intervals.icu (Settings, ${type}) and save the workout again.`
    : "";
}

export const buildTools = (guide: string, coach: string) => [
  {
    name: "create_workout",
    description:
      "Add (or replace) a planned workout on the user's Intervals.icu calendar. One workout per date and slot: calling again for the same date and slot replaces it. It then syncs to Zwift/Garmin/Wahoo if connected in Intervals.icu.\n\n" +
      guide,
    inputSchema: {
      type: "object",
      properties: {
        date: { type: "string", description: "Local date, YYYY-MM-DD" },
        name: { type: "string", description: "Short workout title, e.g. '4x3 Z5'" },
        description: { type: "string", description: WORKOUT_FORMAT },
        type: {
          type: "string",
          enum: ["Ride", "VirtualRide", "Run", "Swim", "WeightTraining"],
          default: "Ride",
        },
        slot: {
          type: "integer",
          description: "Use 2, 3... only to add a second workout on the same date. Default 1.",
          default: 1,
        },
      },
      required: ["date", "name", "description"],
    },
  },
  {
    name: "get_training_overview",
    description:
      "One-call snapshot for suggesting workouts: athlete FTP/zones, activities in the last N days, the fitness (CTL) / fatigue (ATL) / form trend over the last 6 weeks, and planned workouts for the next 7 days.\n\n" +
      coach,
    inputSchema: {
      type: "object",
      properties: {
        days: {
          type: "integer",
          description: "How many days of activities to include (1-90). Default 14.",
          default: 14,
        },
        today: {
          type: "string",
          description: "Today's date in the user's time zone, YYYY-MM-DD. Defaults to the server's UTC date.",
        },
      },
    },
    annotations: READ_ONLY,
  },
  {
    name: "get_athlete",
    description:
      "The athlete's profile and per-sport settings: FTP (indoor and outdoor), LTHR, max HR, power and HR zones, threshold pace.",
    inputSchema: { type: "object", properties: {} },
    annotations: READ_ONLY,
  },
  {
    name: "list_activities",
    description:
      'Completed activities between two dates (inclusive). summary = "list" gives one line per activity (date, type, name, time, distance, load, intensity, power, HR, RPE); use it for up to ~3 months. summary = "weekly" gives one line per week (sessions, hours, distance, load, hours by sport); use it for longer history, up to 3 years. Each list line ends with the activity id for get_activity.',
    inputSchema: {
      type: "object",
      properties: {
        oldest: DATE_PROP,
        newest: DATE_PROP,
        summary: { type: "string", enum: ["list", "weekly"], default: "list" },
        type: {
          type: "string",
          description: "Optional filter, e.g. Ride, VirtualRide, Run, WeightTraining. Rides include virtual rides.",
        },
      },
      required: ["oldest", "newest"],
    },
    annotations: READ_ONLY,
  },
  {
    name: "get_activity",
    description:
      "One activity in detail: summary, description and notes, time in each power and HR zone, its intervals (work/recovery laps with duration, power, HR, cadence, zone), and every other field Intervals.icu stores for it (device, training effect, calories, temperature, etc.).",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string", description: "Activity id from list_activities, e.g. i12345678" } },
      required: ["id"],
    },
    annotations: READ_ONLY,
  },
  {
    name: "get_wellness",
    description:
      "Daily wellness and load between two dates (inclusive, up to 1 year): fitness (CTL), fatigue (ATL), form (CTL - ATL), ramp rate, plus every other wellness value recorded that day, e.g. HRV, resting HR, sleep, weight, readiness, VO2max, SpO2, respiration, steps, body fat, blood pressure, stress, soreness, mood, motivation, notes. Values synced from Garmin appear here.",
    inputSchema: {
      type: "object",
      properties: { oldest: DATE_PROP, newest: DATE_PROP },
      required: ["oldest", "newest"],
    },
    annotations: READ_ONLY,
  },
  {
    name: "query_intervals",
    description:
      "Read-only escape hatch: GET any Intervals.icu API path for the user's own data and return the raw JSON (truncated to about 60,000 characters). Use it for data the other tools don't cover. Paths must start with /athlete/0 or /activity/<id>. Useful examples: /athlete/0/wellness/2026-11-05 (one day, all fields); /athlete/0/activities?oldest=2026-10-01&newest=2026-10-31 (all activity fields); /activity/i12345678 (all fields); /activity/i12345678/streams?types=watts,heartrate,cadence (second-by-second data, large: prefer short activities); /athlete/0/activity-power-curves?oldest=2026-01-01&newest=2026-11-05&type=Ride (best power per activity); /athlete/0/sport-settings; /athlete/0/gear. Prefer the specific tools when they cover the question.",
    inputSchema: {
      type: "object",
      properties: {
        path: {
          type: "string",
          description: "API path with optional query string, e.g. /athlete/0/wellness/2026-11-05",
        },
      },
      required: ["path"],
    },
    annotations: READ_ONLY,
  },
  {
    name: "list_events",
    description:
      "Planned events on the user's Intervals.icu calendar between two dates (inclusive): workouts, notes, races. Each line ends with the event id, used by update_workout and delete_workout. Use to verify a workout landed or to see what is already planned.",
    inputSchema: {
      type: "object",
      properties: { oldest: DATE_PROP, newest: DATE_PROP },
      required: ["oldest", "newest"],
    },
    annotations: READ_ONLY,
  },
  {
    name: "update_workout",
    description:
      "Change a planned workout on the user's calendar: move it to another date, rename it, change its steps, or change its type. Only planned workouts (category WORKOUT) can be changed, not notes or races. Get the id from list_events. Only pass the fields that change. BEFORE calling, show the user exactly what will change (old -> new) and wait for their yes. Changed steps use the same workout text format as create_workout.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "Event id from list_events, e.g. 12345678" },
        date: { type: "string", description: "New local date, YYYY-MM-DD" },
        name: { type: "string", description: "New title" },
        description: { type: "string", description: "New workout text (replaces all steps). " + WORKOUT_FORMAT },
        type: { type: "string", enum: ["Ride", "VirtualRide", "Run", "Swim", "WeightTraining"] },
      },
      required: ["id"],
    },
    annotations: { destructiveHint: true, idempotentHint: true },
  },
  {
    name: "delete_workout",
    description:
      "Delete a planned workout from the user's calendar (also removes it from Zwift/Garmin/Wahoo on the next sync). Only planned workouts (category WORKOUT) can be deleted, not notes, races or completed activities. Get the id from list_events. BEFORE calling, name the workout and date to the user and wait for their yes.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string", description: "Event id from list_events, e.g. 12345678" } },
      required: ["id"],
    },
    annotations: { destructiveHint: true, idempotentHint: true },
  },
  ...WRITE_TOOLS,
];

export async function callTool(name: string, args: any, user: any, ctx: any = {}) {
  args = args || {};
  const key = user.cred;

  if (String(name).startsWith("garmin_")) {
    if (!ctx.garmin)
      throw new Error(
        ctx.garminOff
          ? "Garmin data is turned off for this connector for now. Use the Intervals.icu tools instead."
          : "Garmin isn't set up for this connector.",
      );
    return callGarminTool(name, args, ctx.env, ctx.garmin);
  }

  if (name === "create_workout") {
    const { date, name: title, description, type = "Ride", slot = 1 } = args;
    if (!DATE_RE.test(date || "")) throw new Error("date must be YYYY-MM-DD");
    if (!title || !description) throw new Error("name and description are required");
    checkTargets(type, description);
    const event = {
      category: "WORKOUT",
      start_date_local: `${date}T00:00:00`,
      type,
      name: title,
      description,
      external_id: `claude-${date}-${slot}`,
    };
    const out = await intervals(key, "/athlete/0/events/bulk?upsert=true", {
      method: "POST",
      body: JSON.stringify([event]),
    });
    const e = Array.isArray(out) ? out[0] : out;
    const mins = e && e.moving_time ? Math.round(e.moving_time / 60) : null;
    const warn = HR_PACE_SPORTS.has(type) ? await runTargetWarning(key, type, description) : "";
    return `Saved "${title}" on ${date} (event id ${e?.id ?? "?"}${mins ? `, ${mins} min` : ""}).${warn}`;
  }

  if (name === "list_events") {
    const { oldest, newest } = args;
    checkRange(oldest, newest, 366);
    const out = await intervals(key, `/athlete/0/events?oldest=${oldest}&newest=${newest}`);
    if (!out || !out.length) return "No events in that range.";
    return out.map(eventLine).join("\n");
  }

  if (name === "get_athlete") return athleteText(key);

  if (name === "list_activities") {
    const { oldest, newest, summary = "list", type } = args;
    const weekly = summary === "weekly";
    checkRange(oldest, newest, weekly ? 1100 : 120);
    const out = await intervals(key, `/athlete/0/activities?oldest=${oldest}&newest=${newest}`);
    const acts = (Array.isArray(out) ? out : [])
      .filter((a) => typeMatches(type, a.type))
      .sort((a, b) => String(a.start_date_local).localeCompare(String(b.start_date_local)));
    if (!acts.length) return "No activities in that range.";
    if (weekly) return weeklySummary(acts);
    const MAX = 200;
    const lines = acts.slice(-MAX).map(activityLine);
    if (acts.length > MAX)
      lines.unshift(
        `(${acts.length} activities; showing the latest ${MAX}. Use summary = "weekly" for the whole range.)`,
      );
    return lines.join("\n");
  }

  if (name === "get_activity") {
    const id = String(args.id || "").trim();
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(id)) throw new Error("id must be an activity id like i12345678");
    const [a, iv] = await Promise.all([
      intervals(key, `/activity/${id}`),
      intervals(key, `/activity/${id}/intervals`).catch(() => null),
    ]);
    const lines = [activityLine(a)];
    const extra = parts(
      ["elapsed", hm(a.elapsed_time)],
      ["eFTP", r0(a.icu_eftp)],
      ["kJ", num(a.icu_joules) ? r0(a.icu_joules / 1000) : null],
      ["power load", r0(a.power_load)],
      ["HR load", r0(a.hr_load)],
      ["feel", a.feel],
      ["compliance", r0(a.compliance) != null ? `${r0(a.compliance)}%` : null],
    );
    if (extra) lines.push(extra);
    if (a.description) lines.push("Description: " + String(a.description).slice(0, 1000));
    if (Array.isArray(a.interval_summary) && a.interval_summary.length)
      lines.push("Interval summary: " + a.interval_summary.join("; "));
    lines.push(...zoneTimes(a));
    const more = otherFields(a, ACTIVITY_USED);
    if (more) lines.push("Other fields: " + more);
    const ivs = (iv && iv.icu_intervals) || a.icu_intervals || [];
    if (ivs.length) {
      lines.push(`Intervals (${ivs.length}):`);
      for (const x of ivs.slice(0, 80)) {
        lines.push(
          "- " +
            parts(
              ["", x.type],
              ["", x.label],
              [
                "",
                hm(
                  x.moving_time ??
                    (num(x.end_time) != null && num(x.start_time) != null ? x.end_time - x.start_time : null),
                ),
              ],
              ["avg", r0(x.average_watts) ? `${r0(x.average_watts)} W` : null],
              ["NP", r0(x.weighted_average_watts) ? `${r0(x.weighted_average_watts)} W` : null],
              ["max", r0(x.max_watts) ? `${r0(x.max_watts)} W` : null],
              ["Z", x.zone],
              ["HR", r0(x.average_heartrate) ? `${r0(x.average_heartrate)}/${r0(x.max_heartrate) ?? "?"}` : null],
              ["cad", r0(x.average_cadence)],
              ["decoupling", num(x.decoupling) != null ? `${r1(x.decoupling)}%` : null],
            ),
        );
      }
      if (ivs.length > 80) lines.push(`(+${ivs.length - 80} more)`);
    }
    return lines.join("\n");
  }

  if (name === "query_intervals") {
    let path = String(args.path || "")
      .trim()
      .replace(/^https?:\/\/intervals\.icu\/api\/v1/, "");
    if (!path.startsWith("/")) path = "/" + path;
    const SAFE = /^\/(athlete\/0|activity\/[A-Za-z0-9_-]{1,40})(\/[A-Za-z0-9_.-]+)*\/?(\?[A-Za-z0-9_.,:%=&+-]*)?$/;
    if (!SAFE.test(path) || path.includes("..")) {
      throw new Error("path must start with /athlete/0 or /activity/<id>, e.g. /athlete/0/wellness/2026-11-05");
    }
    const { ok, status, text, headers } = await ask("Intervals.icu", API_BASE + path, {
      headers: { Authorization: authHeader(key), Accept: "application/json" },
    });
    if (!ok) throw apiError(key, status, text.slice(0, 300));
    const ct = headers?.get("content-type") || "";
    if (!/json|text/.test(ct) && text && !/^[\[{]/.test(text.trim()))
      throw new Error(`That path returns a file (${ct || "binary"}), not data.`);
    const MAX = 60000;
    return text.length > MAX
      ? text.slice(0, MAX) +
          `\n…(truncated: ${text.length} characters in total; narrow the date range or ask for fewer stream types)`
      : text || "(empty response)";
  }

  if (name === "get_wellness") {
    const { oldest, newest } = args;
    checkRange(oldest, newest, 366);
    const out = await intervals(key, `/athlete/0/wellness?oldest=${oldest}&newest=${newest}`);
    const rows = (Array.isArray(out) ? out : []).sort((a, b) => String(a.id).localeCompare(String(b.id)));
    if (!rows.length) return "No wellness data in that range.";
    return rows.map(wellnessFull).join("\n");
  }

  if (name === "get_training_overview") {
    const days = Math.min(90, Math.max(1, parseInt(args.days ?? 14, 10) || 14));
    const today = DATE_RE.test(args.today || "") ? args.today : isoDay(Date.now());
    const from = addDays(today, -(days - 1));
    const [athlete, acts, well, planned] = await Promise.all([
      athleteText(key).catch((e) => "Athlete: unavailable (" + e.message + ")"),
      intervals(key, `/athlete/0/activities?oldest=${from}&newest=${today}`).catch(() => []),
      intervals(key, `/athlete/0/wellness?oldest=${addDays(today, -41)}&newest=${today}`).catch(() => []),
      intervals(key, `/athlete/0/events?oldest=${addDays(today, 1)}&newest=${addDays(today, 7)}`).catch(() => []),
    ]);
    const actList = (Array.isArray(acts) ? acts : []).sort((a, b) =>
      String(a.start_date_local).localeCompare(String(b.start_date_local)),
    );
    const wellRows = (Array.isArray(well) ? well : []).sort((a, b) => String(a.id).localeCompare(String(b.id)));
    // Six weeks of load trend: one line per week (the last day of each 7-day block) plus the last 7 days in full.
    const lastWeek = wellRows.slice(-7);
    const earlier = wellRows.slice(0, -7).filter((_, i, arr) => (arr.length - 1 - i) % 7 === 0);
    const totals = actList.reduce(
      (t, a) => ({
        secs: t.secs + (num(a.moving_time) || 0),
        load: t.load + (num(a.icu_training_load) || 0),
        hard: t.hard + ((ifOf(a) ?? 0) >= 0.85 ? 1 : 0),
      }),
      { secs: 0, load: 0, hard: 0 },
    );
    return [
      `Today: ${today}`,
      "",
      "ATHLETE",
      athlete,
      "",
      `LAST ${days} DAYS: ${actList.length} activities · ${hm(totals.secs) || "0m"} · load ${r0(totals.load)} · ${totals.hard} with IF >= 0.85`,
      actList.length ? actList.map(activityLine).join("\n") : "(no activities)",
      "",
      "FITNESS / FATIGUE / FORM (weekly, then last 7 days)",
      wellRows.length ? [...earlier, ...lastWeek].map(wellnessLine).join("\n") : "(no wellness data)",
      "",
      "PLANNED, NEXT 7 DAYS",
      Array.isArray(planned) && planned.length ? planned.map(eventLine).join("\n") : "(nothing planned)",
    ].join("\n");
  }

  if (name === "update_workout" || name === "delete_workout") {
    const id = String(args.id ?? "").trim();
    if (!/^\d{1,15}$/.test(id)) throw new Error("id must be a numeric event id from list_events");
    let ev;
    try {
      ev = await intervals(key, `/athlete/0/events/${id}`);
    } catch (e: any) {
      if (/Intervals\.icu 404/.test(e.message))
        throw new Error(`No event with id ${id}. Call list_events to find the right id.`);
      throw e;
    }
    if (!ev || ev.category !== "WORKOUT") {
      throw new Error(
        `Event ${id} is ${ev?.category ? "a " + ev.category : "not a planned workout"}; only planned workouts can be changed or deleted here.`,
      );
    }
    const was = eventLine(ev);

    if (name === "delete_workout") {
      await intervals(key, `/athlete/0/events/${id}`, { method: "DELETE" });
      return `Deleted: ${was}`;
    }

    const { date, name: title, description, type } = args;
    const change: any = {};
    if (date != null) {
      if (!DATE_RE.test(date)) throw new Error("date must be YYYY-MM-DD");
      change.start_date_local = `${date}T00:00:00`;
    }
    if (title != null) {
      if (!String(title).trim()) throw new Error("name can't be empty");
      change.name = String(title);
    }
    if (description != null) {
      if (!String(description).trim()) throw new Error("description can't be empty");
      change.description = String(description);
      checkTargets(type ?? ev.type, change.description);
    }
    if (type != null) change.type = type;
    if (!Object.keys(change).length) throw new Error("nothing to change: pass date, name, description or type");
    // Workouts saved by create_workout carry external_id "claude-<date>-<slot>", which makes a later
    // create_workout for that date replace them. A moved workout must not keep its old date's id, or a new
    // workout for the old date would overwrite it, so give it an id of its own.
    if (change.start_date_local && /^claude-\d{4}-\d{2}-\d{2}-\d+$/.test(ev.external_id || "")) {
      change.external_id = `claude-moved-${id}`;
    }
    const out = await intervals(key, `/athlete/0/events/${id}`, {
      method: "PUT",
      body: JSON.stringify({ category: "WORKOUT", ...change }),
    });
    return `Updated.\nWas: ${was}\nNow: ${eventLine(out && out.id ? out : { ...ev, ...change })}`;
  }

  if (WRITE_TOOL_NAMES.has(name)) return callWriteTool(name, args, key, checkTargets);

  throw Object.assign(new Error(`Unknown tool: ${name}`), { code: -32602 });
}
