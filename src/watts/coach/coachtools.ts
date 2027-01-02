// The intervals.icu MCP's tools, for the coach chat. The coach is a client of the MCP: it asks for the tool list
// (tools/list) and runs tools (tools/call) with the same messages Claude or ChatGPT send, so a tool added or changed
// in the MCP is there for the coach too. No list of tools is kept here: groups, writes and deletes are worked out
// from what the MCP says about each tool.
//
// Free tier: every tool sent with a message costs input tokens (Workers AI neurons), on every turn. So the coach gets
// them short (one sentence each, short field notes) and in groups, only the groups a message is about. Other
// messages cost what they did before, plus one small more_tools tool that loads a group when the coach needs it.

import { allSessions } from "../plan/planweeks.js";
import type { Plan } from "../../types.js";

// One message to the MCP. mcp: { cred, env }, the rider's own access, so riders who never added the
// connector have the tools too. env.MCP is the connector, in its own Worker or in this one (src/bridge/links.ts).
async function askMcp(mcp: any, method: string, params: any = {}): Promise<any> {
  if (!mcp.env.MCP) throw new Error("The MCP isn't connected.");
  const res: any = await mcp.env.MCP.rpc({ jsonrpc: "2.0", id: 1, method, params }, { cred: mcp.cred, garmin: null });
  if (res?.error) throw new Error(res.error.message);
  return res.result;
}

// Which tools go together: the first group whose `match` fits the tool's name. A tool that fits none is in "other",
// so a new one is always within reach. `words`: a message about this gets the group at once.
const GROUPS: { name: string; match: RegExp; about: string; words?: RegExp }[] = [
  {
    name: "library",
    match: /library|folder/,
    about: "the rider's own Intervals.icu workout library: read it, save a workout to it",
    words: /\b(library|folder|my workouts|save (it|this|the workout) to)\b|bibliotek/i,
  },
  {
    name: "activities",
    match: /activit|query_intervals/,
    about: "finished rides and runs: list, details (power, HR, intervals), rename, RPE, feel, comments",
    words:
      /\b(activit\w*|last (ride|run|week|month)|my (ride|run)s?\b|yesterday|compare|power curve|best|pb|pr\b|rpe|feel|comment|history|this (month|year)|last (month|year)|distance|km\b|interval data)/i,
  },
  {
    name: "wellness",
    match: /wellness|athlete|overview|fitness/,
    about:
      "fitness, fatigue and form trend, FTP and zones, wellness (HRV, sleep, weight, resting HR), logging how you feel",
    words:
      /\b(wellness|hrv|sleep\w*|weight|resting|fitness|fatigue|form|ctl|atl|tsb|ftp|zones?|lthr|threshold|soreness|mood|stress|tired|log)\b/i,
  },
  {
    name: "calendar",
    match: /calendar|event|workout/,
    about: "calendar items that aren't the plan's: list, delete or change workouts, notes, races, sick or holiday days",
    words:
      /\b(calendar|remove|delete|cancel|drop|note|event|race|holiday|vacation|sick|injur\w*|intervals\.icu)\b|kalendor|ištrink|pašalink/i,
  },
  { name: "other", match: /./, about: "" },
];
const groupOf = (name: string) => GROUPS.find((g) => g.match.test(name))!.name;

// One sentence: the coach doesn't need the connector's long how-to (its rules are in the coach prompt).
const firstSentence = (t: any, max: number) => {
  const s = String(t || "").split("\n")[0];
  const m = /^.*?[.!?](\s|$)/.exec(s);
  return (m ? m[0] : s).trim().slice(0, max);
};
// JSON Schema (MCP) as one of the coach's tool declarations (upper-case types, few keys, to stay small).
function toDeclSchema(s: any): any {
  if (!s || typeof s !== "object") return s;
  const out: any = {};
  // Every field gets a type: anyOf (e.g. Garmin's samples, "none" or a number) is sent as a string.
  out.type = s.type ? String(Array.isArray(s.type) ? s.type[0] : s.type).toUpperCase() : "STRING";
  if (s.description) out.description = firstSentence(s.description, 120);
  if (Array.isArray(s.enum)) out.enum = s.enum.map(String);
  if (s.items) out.items = toDeclSchema(s.items);
  if (s.properties)
    out.properties = Object.fromEntries(Object.entries(s.properties).map(([k, v]) => [k, toDeclSchema(v)]));
  if (Array.isArray(s.required) && s.required.length) out.required = s.required;
  return out;
}
// A tool as the coach uses it. write: it changes something, unless the MCP marks it read-only. removes: it deletes
// something (MCP has no mark for that, "destructive" covers changes too), by its name or its description's first word.
export interface CoachTool {
  name: string;
  group: string;
  write: boolean;
  removes: boolean;
  decl: any;
}
function coachTool(t: any): CoachTool {
  const write = t.annotations?.readOnlyHint !== true;
  // A tool without arguments (get_athlete) has no parameters.
  const parameters = toDeclSchema(t.inputSchema);
  return {
    name: t.name,
    group: groupOf(t.name),
    write,
    removes:
      write &&
      (/(^|_)(delete|remove|clear)(_|$)/.test(t.name) || /^(delete|remove|clear)\b/i.test(t.description || "")),
    decl: {
      name: t.name,
      description: firstSentence(t.description, 220),
      ...(parameters?.properties && Object.keys(parameters.properties).length ? { parameters } : {}),
    },
  };
}
// The MCP's tools for this rider (not Garmin's: those work with a key in the connector). `own`: names of the coach's own tools, which win.
// Without an answer from the MCP the coach still has its own tools.
export async function mcpTools(mcp: any, own: string[] = []): Promise<CoachTool[]> {
  if (!mcp?.cred) return [];
  try {
    const { tools } = await askMcp(mcp, "tools/list");
    return tools.filter((t: any) => !own.includes(t.name)).map(coachTool);
  } catch (e: any) {
    console.log("chat: no tools from the MCP:", String(e?.message || e).slice(0, 200));
    return [];
  }
}

const groupsIn = (tools: CoachTool[]) => GROUPS.filter((g) => tools.some((t) => t.group === g.name));
// The groups a message is about.
export function groupsFor(text: any, tools: CoachTool[], hasItems = false) {
  const t = String(text || "");
  return groupsIn(tools)
    .filter(
      (g) => g.words?.test(t) || (g.name === "calendar" && hasItems && /\b(remove|delete|cancel|drop)\b/i.test(t)),
    )
    .map((g) => g.name);
}
// The tool that loads a group on demand. Small, so it can go with every message. "other" has no words of its own:
// its tools are named.
export function moreToolsDecl(tools: CoachTool[]) {
  const groups = groupsIn(tools);
  const about = (g: any) =>
    g.about ||
    tools
      .filter((t) => t.group === g.name)
      .map((t) => `${t.name}: ${firstSentence(t.decl.description, 80)}`)
      .join(", ");
  return {
    name: "more_tools",
    description: "Load more tools for the next step: " + groups.map((g) => `${g.name} (${about(g)})`).join("; ") + ".",
    parameters: {
      type: "OBJECT",
      properties: { group: { type: "STRING", enum: groups.map((g) => g.name) } },
      required: ["group"],
    },
  };
}

// Calendar event ids that are the plan's own workouts: changed with the plan tools (skip_ride, set_ride, move_ride),
// never deleted or edited around the plan, which would then send them again.
const planEventIds = (plan: Plan) =>
  new Set(
    allSessions(plan)
      .filter((s) => s.eventId != null)
      .map((s) => String(s.eventId)),
  );
// The ids a call names: id, event_id, ids: [...].
const idsIn = (args: any) =>
  Object.entries(args || {})
    .filter(([k]) => /(^|_)ids?$/i.test(k))
    .flatMap(([, v]) => (Array.isArray(v) ? v : [v]))
    .map((v) => String(v).trim());

const MAX_RESULT = 6000;
// Returns { ok, result } or { error }, and { done } for a change (said in the reply).
export async function runMcpTool(
  plan: Plan,
  tool: CoachTool,
  args: any,
  mcp: any,
  lastUser: string | null,
  asksToRemove: (t: any) => boolean,
) {
  if (tool.removes && lastUser != null && !asksToRemove(lastUser))
    return { error: "The athlete didn't ask to remove anything. Leave the calendar as it is." };
  if (tool.write && idsIn(args).some((id) => planEventIds(plan).has(id))) {
    return {
      error:
        "That is the plan's own workout. Change it with skip_ride, set_ride or move_ride, and only if the athlete asked about that workout.",
    };
  }
  try {
    const res = await askMcp(mcp, "tools/call", { name: tool.name, arguments: args });
    const text = (res.content || []).map((c: any) => c.text || "").join("\n");
    if (res.isError) return { error: text.slice(0, 400) };
    const result = text.length > MAX_RESULT ? text.slice(0, MAX_RESULT) + "\n(cut here)" : text;
    return tool.write
      ? {
          ok: true,
          result,
          done: text
            .split("\n")[0]
            .replace(/\s*·\s*id \d+/g, "")
            .replace(/\s*\(event id [^)]*\)/, "")
            .slice(0, 200),
        }
      : { ok: true, result };
  } catch (e: any) {
    return { error: String(e?.message || e).slice(0, 400) };
  }
}
