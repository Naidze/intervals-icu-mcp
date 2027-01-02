// More Intervals.icu tools, added next to the original ones without changing them: calendar entries other than
// workouts (notes, races, sick / injured / holiday days), editing a finished activity, logging how you feel, and
// the workout library. The original create/update/delete_workout tools still handle planned workouts.
//
// OAuth members: since OAuth-only sign-in, the Intervals.icu token asks for ACTIVITY, WELLNESS, CALENDAR, SETTINGS
// and LIBRARY write (see SCOPES in oauth.ts). A member whose token is older (narrower) gets a 403 for activity
// edits, wellness and the library until they sign in with Intervals.icu again; a refused request says so plainly.

import { DATE_PROP, DATE_RE, READ_ONLY, hm, parts } from "../util.js";
import { intervals } from "./api.js";
import { eventLine } from "./format.js";

const ENTRY_CATEGORIES = ["NOTE", "RACE_A", "RACE_B", "RACE_C", "SICK", "INJURED", "HOLIDAY"];
const MULTI_DAY = new Set(["SICK", "INJURED", "HOLIDAY", "NOTE"]);
const SPORTS = ["Ride", "VirtualRide", "Run", "Swim", "WeightTraining"];

// 1-4 scales in Intervals.icu, 1 = best (low soreness, great mood, high motivation, great sleep).
const WELLNESS_SCALES: Record<string, string> = {
  soreness: "soreness",
  fatigue: "fatigue",
  stress: "stress",
  mood: "mood",
  motivation: "motivation",
  injury: "injury",
  sleep_quality: "sleepQuality",
};
const WELLNESS_NUMBERS: Record<string, string> = {
  kcal: "kcalConsumed",
  carbs: "carbohydrates",
  protein: "protein",
  fat: "fatTotal",
};

export const WRITE_TOOLS = [
  {
    name: "add_calendar_entry",
    description:
      'Add a calendar entry that is not a workout: a note (e.g. "travelling Friday"), a race (RACE_A = main goal, RACE_B, RACE_C), or a sick, injured or holiday day or period. Sick and injured days show on the fitness chart. For a planned workout use create_workout instead. BEFORE calling, tell the user what will be added (category, dates, title) and wait for their yes.',
    inputSchema: {
      type: "object",
      properties: {
        category: { type: "string", enum: ENTRY_CATEGORIES },
        date: { type: "string", description: "Local start date, YYYY-MM-DD" },
        end_date: {
          type: "string",
          description:
            "Last day, YYYY-MM-DD, for a note, sick, injured or holiday entry that covers several days. Leave out for one day.",
        },
        name: { type: "string", description: "Short title, e.g. 'Travelling' or 'Vilnius Gran Fondo'" },
        description: { type: "string", description: "Optional details" },
        type: { type: "string", enum: SPORTS, description: "Races only: the sport" },
      },
      required: ["category", "date", "name"],
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
  },
  {
    name: "update_calendar_entry",
    description:
      "Change a note, race, or sick / injured / holiday entry: its dates, title or text. Get the id from list_events. Planned workouts are changed with update_workout instead. Only pass the fields that change. BEFORE calling, show the user what will change (old -> new) and wait for their yes.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "Event id from list_events" },
        date: { type: "string", description: "New start date, YYYY-MM-DD" },
        end_date: { type: "string", description: "New last day, YYYY-MM-DD" },
        name: { type: "string" },
        description: { type: "string" },
      },
      required: ["id"],
    },
    annotations: { destructiveHint: true, idempotentHint: true },
  },
  {
    name: "delete_calendar_entry",
    description:
      "Delete a note, race, or sick / injured / holiday entry from the calendar. Get the id from list_events. Planned workouts are deleted with delete_workout instead. BEFORE calling, name the entry and date to the user and wait for their yes.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string", description: "Event id from list_events" } },
      required: ["id"],
    },
    annotations: { destructiveHint: true, idempotentHint: true },
  },
  {
    name: "update_activity",
    description:
      "Change a completed activity (find its id with list_activities): rename it, replace its description, set how it felt (feel 1-5: 1 strong, 2 good, 3 normal, 4 poor, 5 weak) or its perceived exertion (rpe 1-10), and/or add a comment to its notes. Only pass what changes. BEFORE calling, show the user what will change and wait for their yes.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "Activity id, e.g. i12345678" },
        name: { type: "string" },
        description: { type: "string", description: "Replaces the whole description" },
        feel: { type: "integer", minimum: 1, maximum: 5 },
        rpe: { type: "integer", minimum: 1, maximum: 10 },
        comment: { type: "string", description: "Text added as a new comment in the activity's notes" },
      },
      required: ["id"],
    },
    annotations: { destructiveHint: true },
  },
  {
    name: "log_wellness",
    description:
      "Save how the user feels on a day, plus what they ate, to Intervals.icu wellness. Scales are 1-4 with 1 = best: soreness, fatigue, stress and injury 1 = none/low, 4 = extreme; mood 1 = great, 4 = grumpy; motivation 1 = extreme, 4 = low; sleep_quality 1 = great, 4 = poor. Nutrition in kcal and grams. Only the fields given are saved; device data (HRV, sleep time, resting HR, weight) is never touched. For a sick or injured day use add_calendar_entry. BEFORE calling, tell the user what will be saved and wait for their yes.",
    inputSchema: {
      type: "object",
      properties: {
        date: DATE_PROP,
        soreness: { type: "integer", minimum: 1, maximum: 4 },
        fatigue: { type: "integer", minimum: 1, maximum: 4 },
        stress: { type: "integer", minimum: 1, maximum: 4 },
        mood: { type: "integer", minimum: 1, maximum: 4 },
        motivation: { type: "integer", minimum: 1, maximum: 4 },
        injury: { type: "integer", minimum: 1, maximum: 4 },
        sleep_quality: { type: "integer", minimum: 1, maximum: 4 },
        kcal: { type: "number", description: "Calories eaten" },
        carbs: { type: "number", description: "Carbohydrate, g" },
        protein: { type: "number", description: "Protein, g" },
        fat: { type: "number", description: "Fat, g" },
        comments: { type: "string", description: "Wellness note for the day (replaces the day's note)" },
      },
      required: ["date"],
    },
    annotations: { destructiveHint: true, idempotentHint: true },
  },
  {
    name: "get_workout_library",
    description:
      "The user's saved workouts in their Intervals.icu library, by folder (and training plans). Use it when the user says to use their library, e.g. for the hard days. Pass folder to see one folder only, and steps = true to get each workout's steps, which can be put on the calendar with create_workout (same text format).",
    inputSchema: {
      type: "object",
      properties: {
        folder: { type: "string", description: "Folder name (or part of it) to show only that folder" },
        steps: { type: "boolean", description: "Include each workout's steps. Default false.", default: false },
      },
    },
    annotations: READ_ONLY,
  },
  {
    name: "save_workout_to_library",
    description:
      "Save a workout to a folder of the user's Intervals.icu library (not to the calendar; use create_workout for that). Same workout text format and rules as create_workout, including heart rate or pace targets for runs. Get folder names from get_workout_library. BEFORE calling, show the user the workout text and the folder and wait for their yes.",
    inputSchema: {
      type: "object",
      properties: {
        folder: { type: "string", description: "Folder name or id from get_workout_library" },
        name: { type: "string", description: "Workout title" },
        description: { type: "string", description: "Workout text, same format as create_workout" },
        type: { type: "string", enum: SPORTS, default: "Ride" },
      },
      required: ["folder", "name", "description"],
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
  },
];

export const WRITE_TOOL_NAMES = new Set(WRITE_TOOLS.map((t) => t.name));

// A refused write (403) for an OAuth member means their Intervals.icu connection lacks the scope for it.
async function call(cred: any, path: string, init: any = {}, what = "") {
  try {
    return await intervals(cred, path, init);
  } catch (e: any) {
    if (/Intervals\.icu 403/.test(e.message) && cred && typeof cred === "object") {
      throw new Error(
        `Intervals.icu didn't allow this${what ? ` (${what})` : ""}: this connection was set up before that permission was asked for. Reconnect the connector in Claude or ChatGPT (sign in with Intervals.icu again) to allow it.`,
      );
    }
    throw e;
  }
}

const checkDate = (d: any, field = "date") => {
  if (!DATE_RE.test(d || "")) throw new Error(`${field} must be YYYY-MM-DD`);
  return d;
};

async function getEvent(cred: any, id: string) {
  if (!/^\d{1,15}$/.test(id)) throw new Error("id must be a numeric event id from list_events");
  try {
    return await call(cred, `/athlete/0/events/${id}`);
  } catch (e: any) {
    if (/Intervals\.icu 404/.test(e.message))
      throw new Error(`No event with id ${id}. Call list_events to find the right id.`);
    throw e;
  }
}

const activityId = (raw: any) => {
  const id = String(raw ?? "").trim();
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(id)) throw new Error("id must be an activity id like i12345678");
  return id;
};

// Folders as returned by /athlete/0/folders: { id, name, type: FOLDER | PLAN, children: workouts }.
function libraryText(folders: any[], filter: string, steps: boolean) {
  const f = filter.trim().toLowerCase();
  const list = folders.filter(
    (x) =>
      !f ||
      String(x.name || "")
        .toLowerCase()
        .includes(f),
  );
  if (!list.length)
    return f
      ? `No folder matching "${filter}". Folders: ${folders.map((x) => x.name).join(", ") || "(none)"}`
      : "The library is empty.";
  const out: string[] = [];
  for (const folder of list) {
    const kids = Array.isArray(folder.children) ? folder.children : [];
    out.push(
      `${folder.type === "PLAN" ? "Plan" : "Folder"} "${folder.name}" (id ${folder.id}, ${kids.length} workouts)`,
    );
    for (const w of kids) {
      out.push(
        "- " +
          parts(
            ["", w.type],
            ["", w.name ? `"${w.name}"` : null],
            ["", hm(w.moving_time)],
            ["load", w.icu_training_load ?? null],
            ["day", folder.type === "PLAN" && w.day != null ? w.day + 1 : null],
            ["id", w.id],
          ),
      );
      if (steps && w.description) out.push(String(w.description).slice(0, 2000).replace(/^/gm, "    "));
    }
  }
  return out.join("\n");
}

export async function callWriteTool(
  name: string,
  args: any,
  cred: any,
  checkTargets: (type: string, text: string) => void,
) {
  if (name === "add_calendar_entry") {
    const { category, name: title, description, type } = args;
    if (!ENTRY_CATEGORIES.includes(category)) throw new Error(`category must be one of ${ENTRY_CATEGORIES.join(", ")}`);
    const date = checkDate(args.date);
    if (!String(title || "").trim()) throw new Error("name is required");
    const ev: any = { category, start_date_local: `${date}T00:00:00`, name: String(title) };
    if (description) ev.description = String(description);
    if (args.end_date != null) {
      if (!MULTI_DAY.has(category)) throw new Error("end_date is only for notes and sick, injured or holiday entries");
      const end = checkDate(args.end_date, "end_date");
      if (end < date) throw new Error("end_date is before date");
      ev.end_date_local = `${end}T00:00:00`;
    }
    if (type != null) {
      if (!category.startsWith("RACE_")) throw new Error("type is only for races");
      if (!SPORTS.includes(type)) throw new Error(`type must be one of ${SPORTS.join(", ")}`);
      ev.type = type;
    }
    const out = await call(cred, "/athlete/0/events", { method: "POST", body: JSON.stringify(ev) }, "calendar");
    return `Added: ${eventLine(out && out.id ? out : ev)}${ev.end_date_local ? ` to ${args.end_date}` : ""}`;
  }

  if (name === "update_calendar_entry" || name === "delete_calendar_entry") {
    const id = String(args.id ?? "").trim();
    const ev = await getEvent(cred, id);
    if (!ev || ev.category === "WORKOUT") {
      throw new Error(
        `Event ${id} is a planned workout; use ${name === "delete_calendar_entry" ? "delete_workout" : "update_workout"} for it.`,
      );
    }
    if (!ENTRY_CATEGORIES.includes(ev.category))
      throw new Error(`Event ${id} is a ${ev.category}, which can't be changed here.`);
    const was = eventLine(ev);
    if (name === "delete_calendar_entry") {
      await call(cred, `/athlete/0/events/${id}`, { method: "DELETE" }, "calendar");
      return `Deleted: ${was}`;
    }
    const change: any = {};
    if (args.date != null) change.start_date_local = `${checkDate(args.date)}T00:00:00`;
    if (args.end_date != null) change.end_date_local = `${checkDate(args.end_date, "end_date")}T00:00:00`;
    if (args.name != null) {
      if (!String(args.name).trim()) throw new Error("name can't be empty");
      change.name = String(args.name);
    }
    if (args.description != null) change.description = String(args.description);
    if (!Object.keys(change).length) throw new Error("nothing to change: pass date, end_date, name or description");
    const start = change.start_date_local || ev.start_date_local,
      end = change.end_date_local || ev.end_date_local;
    if (end && start && String(end).slice(0, 10) < String(start).slice(0, 10) && change.end_date_local)
      throw new Error("end_date is before the start date");
    const out = await call(
      cred,
      `/athlete/0/events/${id}`,
      { method: "PUT", body: JSON.stringify({ category: ev.category, ...change }) },
      "calendar",
    );
    return `Updated.\nWas: ${was}\nNow: ${eventLine(out && out.id ? out : { ...ev, ...change })}`;
  }

  if (name === "update_activity") {
    const id = activityId(args.id);
    const change: any = {};
    if (args.name != null) {
      if (!String(args.name).trim()) throw new Error("name can't be empty");
      change.name = String(args.name);
    }
    if (args.description != null) change.description = String(args.description);
    if (args.feel != null) {
      const f = Number(args.feel);
      if (!Number.isInteger(f) || f < 1 || f > 5) throw new Error("feel must be 1-5");
      change.feel = f;
    }
    if (args.rpe != null) {
      const r = Number(args.rpe);
      if (!Number.isInteger(r) || r < 1 || r > 10) throw new Error("rpe must be 1-10");
      change.icu_rpe = r;
    }
    const comment = args.comment != null ? String(args.comment).trim() : "";
    if (args.comment != null && !comment) throw new Error("comment can't be empty");
    if (!Object.keys(change).length && !comment)
      throw new Error("nothing to change: pass name, description, feel, rpe or comment");
    let before: any;
    try {
      before = await call(cred, `/activity/${id}`);
    } catch (e: any) {
      if (/Intervals\.icu 404/.test(e.message))
        throw new Error(`No activity with id ${id}. Call list_activities to find the right id.`);
      throw e;
    }
    const done: string[] = [];
    if (Object.keys(change).length) {
      await call(cred, `/activity/${id}`, { method: "PUT", body: JSON.stringify(change) }, "editing activities");
      const show = (k: string, label: string) =>
        k in change ? `${label}: ${before?.[k] ?? "(none)"} -> ${change[k]}` : null;
      done.push(
        ...([
          show("name", "name"),
          show("feel", "feel"),
          show("icu_rpe", "RPE"),
          "description" in change ? "description replaced" : null,
        ].filter(Boolean) as string[]),
      );
    }
    if (comment) {
      await call(
        cred,
        `/activity/${id}/messages`,
        { method: "POST", body: JSON.stringify({ content: comment }) },
        "commenting on activities",
      );
      done.push(`comment added: "${comment.slice(0, 200)}"`);
    }
    return `Updated ${before?.name ? `"${before.name}" ` : ""}(${String(before?.start_date_local || "").slice(0, 10)} ${id}): ${done.join("; ")}`;
  }

  if (name === "log_wellness") {
    const date = checkDate(args.date);
    const change: any = {};
    for (const [arg, field] of Object.entries(WELLNESS_SCALES)) {
      if (args[arg] == null) continue;
      const v = Number(args[arg]);
      if (!Number.isInteger(v) || v < 1 || v > 4) throw new Error(`${arg} must be 1-4 (1 = best)`);
      change[field] = v;
    }
    for (const [arg, field] of Object.entries(WELLNESS_NUMBERS)) {
      if (args[arg] == null) continue;
      const v = Number(args[arg]);
      if (!Number.isFinite(v) || v < 0 || v > 20000) throw new Error(`${arg} must be a positive number`);
      change[field] = Math.round(v);
    }
    if (args.comments != null) change.comments = String(args.comments).slice(0, 2000);
    if (!Object.keys(change).length)
      throw new Error(
        "nothing to save: pass at least one of soreness, fatigue, stress, mood, motivation, injury, sleep_quality, kcal, carbs, protein, fat, comments",
      );
    const before = await call(cred, `/athlete/0/wellness/${date}`).catch(() => null);
    await call(
      cred,
      `/athlete/0/wellness/${date}`,
      { method: "PUT", body: JSON.stringify({ id: date, ...change }) },
      "saving wellness",
    );
    const lines = Object.entries(change).map(([k, v]) => `${k}: ${before?.[k] ?? "(none)"} -> ${v}`);
    return `Saved wellness for ${date}: ${lines.join("; ")}`;
  }

  if (name === "get_workout_library") {
    const folders = await call(cred, "/athlete/0/folders", {}, "reading the workout library");
    return libraryText(Array.isArray(folders) ? folders : [], String(args.folder || ""), args.steps === true);
  }

  if (name === "save_workout_to_library") {
    const { name: title, description, type = "Ride" } = args;
    if (!String(title || "").trim() || !String(description || "").trim())
      throw new Error("name and description are required");
    if (!SPORTS.includes(type)) throw new Error(`type must be one of ${SPORTS.join(", ")}`);
    checkTargets(type, description);
    const folders = await call(cred, "/athlete/0/folders", {}, "reading the workout library");
    const list = (Array.isArray(folders) ? folders : []).filter((f: any) => f.type !== "PLAN");
    const want = String(args.folder || "")
      .trim()
      .toLowerCase();
    if (!want) throw new Error("folder is required");
    const folder =
      list.find((f: any) => String(f.id) === want) ||
      list.find((f: any) => String(f.name || "").toLowerCase() === want) ||
      (list.filter((f: any) =>
        String(f.name || "")
          .toLowerCase()
          .includes(want),
      ).length === 1
        ? list.find((f: any) =>
            String(f.name || "")
              .toLowerCase()
              .includes(want),
          )
        : null);
    if (!folder)
      throw new Error(
        `No single folder matches "${args.folder}". Folders: ${list.map((f: any) => f.name).join(", ") || "(none; create one in Intervals.icu first)"}`,
      );
    const out = await call(
      cred,
      "/athlete/0/workouts",
      {
        method: "POST",
        body: JSON.stringify({ folder_id: folder.id, name: String(title), description: String(description), type }),
      },
      "saving to the workout library",
    );
    const w = Array.isArray(out) ? out[0] : out;
    const mins = w && w.moving_time ? Math.round(w.moving_time / 60) : null;
    return `Saved "${title}" to folder "${folder.name}" (workout id ${w?.id ?? "?"}${mins ? `, ${mins} min` : ""}).`;
  }

  throw Object.assign(new Error(`Unknown tool: ${name}`), { code: -32602 });
}
