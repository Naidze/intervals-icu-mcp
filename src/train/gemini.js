// Gemini on top of the rule-based coach: a short daily note, and a chat that can look at and change the plan.
// Needs the GEMINI_API_KEY secret; without it (or when the free tier says no) everything else works as before.
// The plan logic never depends on Gemini: it only explains, and acts through the same checked functions as the buttons.

import { addDays } from "../util.js";
import { moveSession, setWorkout, skipSession } from "./manage.js";
import { PHASES, allSessions, weekOf } from "./plan.js";
import { CATEGORIES, WORKOUTS, workoutById } from "./workouts.js";

const API = "https://generativelanguage.googleapis.com/v1beta/models/";
export const geminiModel = (env) => env.GEMINI_MODEL || "gemini-2.5-flash";
export const hasGemini = (env) => !!env.GEMINI_API_KEY;

async function generate(env, body) {
  const res = await fetch(API + geminiModel(env) + ":generateContent", {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
    body: JSON.stringify({ ...body, generationConfig: { temperature: 0.4, maxOutputTokens: 900, thinkingConfig: { thinkingBudget: 0 } } }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${text.slice(0, 200)}`);
  const data = JSON.parse(text);
  return data?.candidates?.[0]?.content?.parts || [];
}
const textOf = (parts) => parts.map((p) => p.text || "").join("").trim();

// What Gemini knows about the plan: compact, plain text.
export function planContext(plan, today, athlete) {
  const wk = weekOf(plan, today);
  const r = plan.readiness && plan.readiness.date === today ? plan.readiness : null;
  const lines = [
    `Today is ${today}. Rider FTP ${athlete?.ftp || "unknown"} W.`,
    `Goal: ${plan.goal.type === "event" ? `${plan.goal.name} on ${plan.goal.date} (${plan.goal.focus})` : plan.goal.type}. Plan ${plan.start} to ${plan.goal.date}, level ${plan.level}.`,
    wk ? `This is week ${wk.n} of ${plan.weeks.length}, ${PHASES[wk.phase].name} phase${wk.recovery ? " (recovery week)" : ""}.` : "",
    `Strength training days (set by the rider's own coach; never plan hard rides on them or the day after): ${(plan.strength || []).map((d) => ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][d - 1]).join(", ") || "none"}.`,
    `Riding time per weekday (min): ${JSON.stringify(plan.days)}.`,
    r ? `Readiness today ${r.score}/100 (${r.band}). Reasons: ${r.reasons.map((x) => x.text).join("; ") || "none"}. Form ${r.form == null ? "unknown" : Math.round(r.form)}.` : "No readiness data yet today.",
    "Sessions from 7 days ago to 14 days ahead (date: workout id, name, minutes, load, status, role):",
    ...allSessions(plan)
      .filter((s) => s.date >= addDays(today, -7) && s.date <= addDays(today, 14))
      .map((s) => {
        const w = workoutById(s.workoutId);
        return `${s.date}: ${w.id}, ${w.name}, ${Math.round(w.duration / 60)}, ${w.tss}, ${s.status}${s.adapted ? " (adjusted)" : ""}, ${s.role}${s.rpe ? `, RPE ${s.rpe}` : ""}`;
      }),
    `Runs (not planned, the rider runs occasionally; they add fatigue): ${Object.entries(plan.runs || {}).filter(([d]) => d >= addDays(today, -14)).map(([d, r]) => `${d} ${Math.round(r.time / 60)} min load ${r.load}`).join("; ") || "none in the last 2 weeks"}.`,
    "Recent changes: " + ((plan.log || []).slice(0, 5).map((l) => l.text).join(" | ") || "none"),
  ];
  return lines.filter(Boolean).join("\n");
}

const NOTE_PROMPT =
  "You are a friendly, concise cycling coach. Write 2-3 short sentences for the rider about today: what the session is for and how to ride it, " +
  "and if the plan was adjusted, why. Use the numbers given. No greetings, no lists, no markdown, no medical advice.";

// Today's note. Returns text or null.
export async function dailyNote(env, plan, today, athlete) {
  if (!hasGemini(env)) return null;
  const parts = await generate(env, {
    systemInstruction: { parts: [{ text: NOTE_PROMPT }] },
    contents: [{ role: "user", parts: [{ text: planContext(plan, today, athlete) }] }],
  });
  const t = textOf(parts);
  return t ? t.slice(0, 700) : null;
}

// ---- chat with tools ----

const CHAT_PROMPT = `You are the rider's cycling coach inside their training app. Answer briefly and concretely, using the plan data given.
You can change the plan with the tools, but only when the rider asks for a change or clearly agrees to one. Rules:
- Only change days from today on. Keep about 80% of riding easy, never put two hard days in a row, and never put a hard ride on a strength day or the day after one.
- To find workouts, call find_workouts; only use workout ids it returns or that appear in the plan.
- After changing things, say in one or two sentences what you changed.
Plain text, no markdown tables.`;

const TOOLS = [
  {
    functionDeclarations: [
      {
        name: "find_workouts",
        description: "Search the workout library. Returns id, name, minutes, load and level (1-10, harder is higher).",
        parameters: {
          type: "OBJECT",
          properties: {
            category: { type: "STRING", enum: CATEGORIES.map((c) => c.id) },
            max_minutes: { type: "INTEGER" },
            min_minutes: { type: "INTEGER" },
          },
          required: ["category"],
        },
      },
      {
        name: "move_ride",
        description: "Move the planned ride on one date to another date (YYYY-MM-DD). If the other date has a planned ride, they swap.",
        parameters: { type: "OBJECT", properties: { from: { type: "STRING" }, to: { type: "STRING" } }, required: ["from", "to"] },
      },
      {
        name: "set_ride",
        description: "Put a library workout on a date: replaces that day's ride, or adds one on a rest day.",
        parameters: { type: "OBJECT", properties: { date: { type: "STRING" }, workout_id: { type: "STRING" } }, required: ["date", "workout_id"] },
      },
      {
        name: "skip_ride",
        description: "Skip the planned ride on a date (removes it from the calendar).",
        parameters: { type: "OBJECT", properties: { date: { type: "STRING" } }, required: ["date"] },
      },
    ],
  },
];

function runTool(plan, call, today) {
  const a = call.args || {};
  if (call.name === "find_workouts") {
    const list = WORKOUTS.filter(
      (w) => w.cat === a.category && (!a.max_minutes || w.duration <= a.max_minutes * 60) && (!a.min_minutes || w.duration >= a.min_minutes * 60)
    ).slice(0, 25);
    return { workouts: list.map((w) => ({ id: w.id, name: w.name, minutes: Math.round(w.duration / 60), load: w.tss, level: w.level })) };
  }
  let res;
  if (call.name === "move_ride") res = moveSession(plan, String(a.from), String(a.to), today);
  else if (call.name === "set_ride") res = setWorkout(plan, String(a.date), String(a.workout_id), today);
  else if (call.name === "skip_ride") res = skipSession(plan, String(a.date), today);
  else return { error: "Unknown tool." };
  return res.error ? { error: res.error } : { ok: true, done: res.text };
}

// history: [{ role: "user" | "model", text }]. Mutates the plan when tools change it.
// Returns { reply, changes: [text] }.
export async function chat(env, plan, today, athlete, history) {
  const h = [...history];
  while (h.length && h[0].role !== "user") h.shift(); // Gemini wants the conversation to start with the user
  const contents = h.map((m) => ({ role: m.role, parts: [{ text: m.text }] }));
  contents[0] = { role: "user", parts: [{ text: `Plan data:\n${planContext(plan, today, athlete)}\n\n${contents[0].parts[0].text}` }] };
  const changes = [];
  for (let turn = 0; turn < 5; turn++) {
    const parts = await generate(env, { systemInstruction: { parts: [{ text: CHAT_PROMPT }] }, contents, tools: TOOLS });
    const calls = parts.filter((p) => p.functionCall);
    if (!calls.length) return { reply: textOf(parts) || "Sorry, I don't have an answer for that.", changes };
    contents.push({ role: "model", parts });
    contents.push({
      role: "user",
      parts: calls.map((p) => {
        const result = runTool(plan, p.functionCall, today);
        if (result.done) changes.push(result.done);
        return { functionResponse: { name: p.functionCall.name, response: result } };
      }),
    });
  }
  return { reply: changes.length ? "Done: " + changes.join(" ") : "Sorry, that took too many steps. Try asking in a simpler way.", changes };
}

