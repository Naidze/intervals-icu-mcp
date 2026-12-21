// The intervals.icu MCP connector's own tools (src/intervals/tools.ts, src/garmin/tools.ts), for the coach chat.
// The coach can then do what the connector does: read activities, wellness and Garmin data, and change calendar items
// that aren't part of the plan (a workout the rider added by hand, a note, a race).
//
// Free tier: every tool sent with a message costs input tokens (Workers AI neurons), on every turn. So the coach gets
// them short (one sentence each, short field notes) and in groups, only the groups a message is about. Other
// messages cost what they did before, plus one small more_tools tool that loads a group when the coach needs it.

import { buildTools, callTool } from "../intervals/tools.js";
import { GARMIN_TOOLS } from "../garmin/tools.js";
import { allSessions } from "./plan.js";
import type { Plan } from "../types.js";

export const MCP_GROUPS: Record<string, { tools: string[]; about: string; words: RegExp }> = {
  calendar: {
    tools: ["list_events", "delete_workout", "update_workout", "create_workout", "add_calendar_entry", "update_calendar_entry", "delete_calendar_entry"],
    about: "calendar items that aren't the plan's: list, delete or change workouts, notes, races, sick or holiday days",
    words: /\b(calendar|remove|delete|cancel|drop|note|event|race|holiday|vacation|sick|injur\w*|intervals\.icu)\b|kalendor|ištrink|pašalink/i,
  },
  activities: {
    tools: ["list_activities", "get_activity", "update_activity", "query_intervals"],
    about: "finished rides and runs: list, details (power, HR, intervals), rename, RPE, feel, comments",
    words: /\b(activit\w*|last (ride|run|week|month)|my (ride|run)s?\b|yesterday|compare|power curve|best|pb|pr\b|rpe|feel|comment|history|this (month|year)|last (month|year)|distance|km\b|interval data)/i,
  },
  wellness: {
    tools: ["get_training_overview", "get_athlete", "get_wellness", "log_wellness"],
    about: "fitness, fatigue and form trend, FTP and zones, wellness (HRV, sleep, weight, resting HR), logging how you feel",
    words: /\b(wellness|hrv|sleep\w*|weight|resting|fitness|fatigue|form|ctl|atl|tsb|ftp|zones?|lthr|threshold|soreness|mood|stress|tired|log)\b/i,
  },
  library: {
    tools: ["get_workout_library", "save_workout_to_library"],
    about: "the rider's own Intervals.icu workout library: read it, save a workout to it",
    words: /\b(library|folder|my workouts|save (it|this|the workout) to)\b|bibliotek/i,
  },
  garmin: {
    tools: ["garmin_daily", "garmin_sleep", "garmin_activities", "garmin_activity", "garmin_query"],
    about: "Garmin Connect data: Body Battery, stress, sleep detail, training effect, any Garmin daily figure",
    words: /\b(garmin|body ?battery|stress|sleep\w*|hrv|training effect|vo2\w*|spo2|respiration|steps)\b/i,
  },
};

// Writes: their result is a change, said in the reply. Deletes only when the rider asks to remove something.
export const MCP_WRITES = new Set(["create_workout", "update_workout", "delete_workout", "add_calendar_entry", "update_calendar_entry", "delete_calendar_entry", "update_activity", "log_wellness", "save_workout_to_library"]);
export const MCP_DELETES = new Set(["delete_workout", "delete_calendar_entry"]);

// One sentence: the coach doesn't need the connector's long how-to (its rules are in the coach prompt).
const firstSentence = (t: any, max: number) => {
  const s = String(t || "").split("\n")[0];
  const m = /^.*?[.!?](\s|$)/.exec(s);
  return (m ? m[0] : s).trim().slice(0, max);
};
// JSON Schema (MCP) as a Gemini function declaration: upper-case types, only the keys Gemini takes.
function toGeminiSchema(s: any): any {
  if (!s || typeof s !== "object") return s;
  const out: any = {};
  // Gemini refuses a field without a type (with "Request contains an invalid argument"): anyOf (e.g. Garmin's
  // samples, "none" or a number) is sent as a string.
  out.type = s.type ? String(Array.isArray(s.type) ? s.type[0] : s.type).toUpperCase() : "STRING";
  if (s.description) out.description = firstSentence(s.description, 120);
  if (Array.isArray(s.enum)) out.enum = s.enum.map(String);
  if (s.items) out.items = toGeminiSchema(s.items);
  if (s.properties) out.properties = Object.fromEntries(Object.entries(s.properties).map(([k, v]) => [k, toGeminiSchema(v)]));
  if (Array.isArray(s.required) && s.required.length) out.required = s.required;
  return out;
}
let DECLS: Record<string, any> | null = null;
export function mcpDecls(): Record<string, any> {
  if (DECLS) return DECLS;
  DECLS = {};
  for (const t of [...buildTools("", ""), ...GARMIN_TOOLS] as any[]) {
    // A tool without arguments (get_athlete) has no parameters: Gemini refuses an OBJECT without properties.
    const parameters = toGeminiSchema(t.inputSchema);
    DECLS[t.name] = { name: t.name, description: firstSentence(t.description, 220), ...(parameters?.properties && Object.keys(parameters.properties).length ? { parameters } : {}) };
  }
  return DECLS;
}
export const MCP_NAMES = new Set(Object.values(MCP_GROUPS).flatMap((g) => g.tools));

// The groups a message is about (Garmin only for a rider with a Garmin key).
export function groupsFor(text: any, hasGarmin: boolean, hasItems = false) {
  const t = String(text || "");
  return Object.keys(MCP_GROUPS).filter((g) => (g !== "garmin" || hasGarmin) && (MCP_GROUPS[g].words.test(t) || (g === "calendar" && hasItems && /\b(remove|delete|cancel|drop)\b/i.test(t))));
}
// The tool that loads a group on demand. Small, so it can go with every message.
export const moreToolsDecl = (hasGarmin: boolean) => {
  const groups = Object.keys(MCP_GROUPS).filter((g) => g !== "garmin" || hasGarmin);
  return {
    name: "more_tools",
    description: "Load more tools for the next step: " + groups.map((g) => `${g} (${MCP_GROUPS[g].about})`).join("; ") + ".",
    parameters: { type: "OBJECT", properties: { group: { type: "STRING", enum: groups } }, required: ["group"] },
  };
};
export const declsFor = (groups: string[]) => groups.flatMap((g) => MCP_GROUPS[g].tools).map((n) => mcpDecls()[n]).filter(Boolean);

// Calendar event ids that are the plan's own workouts: changed with the plan tools (skip_ride, set_ride, move_ride),
// never deleted or edited around the plan, which would then send them again.
const planEventIds = (plan: Plan) => new Set(allSessions(plan).filter((s) => s.eventId != null).map((s) => String(s.eventId)));

const MAX_RESULT = 6000;
// mcp: { cred, env, garmin }. Returns { ok, result } or { error }, and { done } for a change.
export async function runMcpTool(plan: Plan, name: string, args: any, mcp: any, lastUser: string | null, asksToRemove: (t: any) => boolean) {
  if (!mcp?.cred) return { error: "Intervals.icu isn't connected for this rider." };
  if (name.startsWith("garmin_") && !mcp.garmin) return { error: "Garmin isn't set up for this rider." };
  if (MCP_DELETES.has(name) && lastUser != null && !asksToRemove(lastUser)) return { error: "The athlete didn't ask to remove anything. Leave the calendar as it is." };
  if ((name === "delete_workout" || name === "update_workout") && planEventIds(plan).has(String(args?.id))) {
    return { error: "That is the plan's own workout. Change it with skip_ride, set_ride or move_ride, and only if the athlete asked about that workout." };
  }
  if (name === "query_intervals" && !/^\/(athlete\/0|activity)\b/.test(String(args?.path || ""))) return { error: "Paths must start with /athlete/0 or /activity/." };
  try {
    const text = String(await callTool(name, args, { cred: mcp.cred }, { env: mcp.env, garmin: mcp.garmin }));
    const result = text.length > MAX_RESULT ? text.slice(0, MAX_RESULT) + "\n(cut here)" : text;
    return MCP_WRITES.has(name) ? { ok: true, result, done: text.split("\n")[0].replace(/\s*·\s*id \d+/g, "").replace(/\s*\(event id [^)]*\)/, "").slice(0, 200) } : { ok: true, result };
  } catch (e: any) {
    return { error: String(e?.message || e).slice(0, 400) };
  }
}
