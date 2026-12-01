// Gemini on top of the rule-based coach: a short daily note, and a chat that can look at and change the plan.
// Needs the GEMINI_API_KEY secret; without it (or when the free tier says no) everything else works as before.
// The plan logic never depends on Gemini: it only explains, and acts through the same checked functions as the buttons.

import { addDays } from "../util.js";
import { isStrengthDay } from "./adapt.js";
import { makeStrength, moveSession, setWorkout, skipSession, undoStrength } from "./manage.js";
import { customRide } from "./custom.js";
import { PHASES, allSessions, weekOf } from "./plan.js";
import { CATEGORIES, WORKOUTS, workoutById } from "./workouts.js";
import { hasWorkersAI, replyText, runWorkersAI, textCalls, toTools, toolCalls } from "./workersai.js";

const API = "https://generativelanguage.googleapis.com/v1beta/models";
// Google retires model versions, so the model isn't hard-wired: GEMINI_MODEL if set, else the last model
// that worked (KV), else the "flash-latest" alias. When a model is gone (404), we ask Google's own model
// list for the newest Flash model this key can use, remember it, and try again once.
const DEFAULT_MODEL = "gemini-flash-latest";
const MODEL_KEY = "train:gemini-model";
export const hasGemini = (env) => !!env.GEMINI_API_KEY;
// Any AI for the coach: Gemini first, Workers AI as the backup (or alone without a Gemini key).
export const hasCoachAI = (env) => hasGemini(env) || hasWorkersAI(env);
// Worth handing over to Workers AI: busy, out of quota, or a Gemini fault rather than a bad request.
const fallsBack = (e) => !!e && (e.busy || e.status === 429 || e.status >= 500 || e.status === 404 || !e.status);
export async function geminiModel(env) {
  return env.GEMINI_MODEL || (await env.USERS.get(MODEL_KEY).catch(() => null)) || DEFAULT_MODEL;
}

// From a models.list response, the Flash models for generateContent, best first: stable before preview,
// full before lite, newest version first. Bare ids ("gemini-3-flash").
export function rankFlash(models) {
  const ok = (models || []).filter(
    (m) =>
      (m.supportedGenerationMethods || []).includes("generateContent") &&
      /^models\/gemini-(\d+(\.\d+)?-)?flash/.test(m.name || "") &&
      !/(image|tts|audio|live|thinking|embedding|exp)/.test(m.name)
  );
  const ver = (n) => Number((n.match(/gemini-(\d+(?:\.\d+)?)-/) || [])[1] || 0);
  // Stable, then full (not lite), then newest version, then the plain id over a dated one; the -latest alias last.
  const rank = (n) => [/preview/.test(n) ? 1 : 0, /lite/.test(n) ? 1 : 0, -ver(n), /-\d{3}$|-\d{2}-\d{4}$/.test(n) ? 1 : 0];
  ok.sort((a, b) => {
    const ra = rank(a.name), rb = rank(b.name);
    for (let i = 0; i < ra.length; i++) if (ra[i] !== rb[i]) return ra[i] - rb[i];
    return 0;
  });
  return ok.map((m) => m.name.replace(/^models\//, ""));
}
export const pickFlash = (models) => rankFlash(models)[0] || null;

async function listModels(env) {
  const out = [];
  let page = "";
  for (let i = 0; i < 5; i++) {
    const res = await fetch(`${API}?pageSize=200${page ? "&pageToken=" + encodeURIComponent(page) : ""}`, { headers: { "x-goog-api-key": env.GEMINI_API_KEY } });
    if (!res.ok) break;
    const data = await res.json();
    out.push(...(data.models || []));
    if (!(page = data.nextPageToken)) break;
  }
  return out;
}

async function call(env, model, body, thinking, opts = {}) {
  const generationConfig = {
    temperature: 0.4,
    maxOutputTokens: opts.maxTokens || (thinking ? 900 : 4000),
    ...(thinking ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
    ...(opts.json ? { responseMimeType: "application/json" } : {}),
  };
  return fetch(`${API}/${model}:generateContent`, {
    method: "POST",
    ...(opts.timeoutMs ? { signal: AbortSignal.timeout(opts.timeoutMs) } : {}),
    headers: { "content-type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
    body: JSON.stringify({ ...body, generationConfig }),
  });
}

// Busy or out of quota: worth a retry, or another model.
const BUSY = new Set([429, 500, 503, 504]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// A call that ran out of time (no status, so it falls back to Workers AI like any other Gemini fault).
export class TooSlow extends Error {
  constructor(what) {
    super(`${what} took too long`);
    this.timeout = true;
  }
}
export const withTimeout = (p, ms, what) => {
  let t;
  return Promise.race([p, new Promise((_, rej) => (t = setTimeout(() => rej(new TooSlow(what)), Math.max(0, ms))))]).finally(() => clearTimeout(t));
};
const slowFetch = (e) => e?.name === "TimeoutError" || e?.name === "AbortError";

export class GeminiError extends Error {
  constructor(status, model, text) {
    super(`Gemini ${status} (${model}): ${text.slice(0, 200)}`);
    this.status = status;
    this.busy = BUSY.has(status);
  }
}

async function attemptOnce(env, model, body, opts) {
  let res = await call(env, model, body, true, opts);
  // A model that doesn't take a thinking budget: ask again without one.
  if (res.status === 400 && /thinking/i.test(await res.clone().text())) res = await call(env, model, body, false, opts);
  return res;
}

// opts: maxTokens, json, timeoutMs (per call), fast (chat: no waiting or trying other models when busy, so
// Workers AI can answer instead while the rider waits).
async function generate(env, body, opts = {}) {
  try {
    return await generateOnce(env, body, opts);
  } catch (e) {
    throw slowFetch(e) ? new TooSlow("Gemini") : e;
  }
}

async function generateOnce(env, body, opts) {
  let model = await geminiModel(env);
  const attempt = (e, m, b) => attemptOnce(e, m, b, opts);
  let res = await attempt(env, model, body);
  let models = null;
  const list = async () => (models = models || (await listModels(env).catch(() => [])));
  if (res.status === 404 && !env.GEMINI_MODEL) {
    const next = pickFlash(await list());
    if (next && next !== model) {
      model = next;
      res = await attempt(env, model, body);
      if (res.ok) await env.USERS.put(MODEL_KEY, model).catch(() => null);
    }
  }
  // Overloaded or over quota: wait a moment and try once more, then up to two other Flash models
  // (a lite one has its own quota and is rarely busy). The fallback isn't remembered: busy is temporary.
  if (BUSY.has(res.status) && !opts.fast) {
    await sleep(env.GEMINI_RETRY_MS ?? 1200);
    res = await attempt(env, model, body);
  }
  if (BUSY.has(res.status) && !opts.fast) {
    const tried = new Set([model]);
    const others = [...rankFlash(await list()), "gemini-flash-lite-latest"].filter((m) => !tried.has(m));
    const picks = [...new Set([others.find((m) => !/lite/.test(m)), others.find((m) => /lite/.test(m))].filter(Boolean))];
    for (const m of picks) {
      const r = await attempt(env, m, body);
      if (r.ok) {
        [model, res] = [m, r];
        break;
      }
    }
  }
  const text = await res.text();
  if (!res.ok) throw new GeminiError(res.status, model, text);
  const data = JSON.parse(text);
  const parts = data?.candidates?.[0]?.content?.parts || [];
  // MAX_TOKENS: the answer was cut off (thinking counts against the limit too), so JSON in it won't parse.
  parts.finishReason = data?.candidates?.[0]?.finishReason || null;
  return parts;
}

// What to tell the rider when Gemini fails.
export function geminiTrouble(e) {
  if (e?.timeout) return "The coach took too long to answer (the AI services are slow right now). Try again in a minute";
  if (e?.status === 429) return "Gemini's free quota is used up for now. Try again in a while";
  if (e?.busy) return "Gemini's servers are busy right now. Try again in a minute";
  return `The coach couldn't answer right now (${String(e?.message || e).slice(0, 120)})`;
}

// Answer text only: thought summaries (thought: true) aren't part of it.
const textOf = (parts) => parts.filter((p) => !p.thought).map((p) => p.text || "").join("").trim();

// A JSON object out of an AI answer: tolerates code fences, text around it, smart quotes and trailing commas.
// Returns the object, or null.
export function readJSON(text) {
  if (text && typeof text === "object") return Array.isArray(text) ? null : text;
  const s = String(text || "").replace(/```(?:json)?/gi, "");
  const a = s.indexOf("{"), b = s.lastIndexOf("}");
  if (a < 0 || b < a) return null;
  const body = s.slice(a, b + 1);
  for (const t of [body, body.replace(/[\u201c\u201d]/g, '"').replace(/,\s*([}\]])/g, "$1")]) {
    try {
      const o = JSON.parse(t);
      if (o && typeof o === "object" && !Array.isArray(o)) return o;
    } catch {
      // try the repaired text next
    }
  }
  return null;
}

// One-off JSON answer (used to build plans): Gemini, else Workers AI. Returns { text, via }.
// timeoutMs: the whole answer's time limit (while the rider waits): Gemini gets a share of it without waiting
// or trying other models when busy, and Workers AI the rest.
export async function askJSON(env, system, prompt, maxTokens = 6000, { timeoutMs = 0 } = {}) {
  const end = timeoutMs ? Date.now() + timeoutMs : 0;
  if (hasGemini(env)) {
    try {
      const opts = end ? { fast: true, timeoutMs: Math.max(1000, (end - Date.now()) * (hasWorkersAI(env) ? 0.55 : 1)) } : {};
      const parts = await generate(env, { systemInstruction: { parts: [{ text: system }] }, contents: [{ role: "user", parts: [{ text: prompt }] }] }, { maxTokens, json: true, ...opts });
      const text = textOf(parts);
      // An answer cut short or not JSON: Workers AI gets a go too (when there is one), else it's returned as is.
      if (readJSON(text) || !hasWorkersAI(env)) return { text, via: "gemini" };
      console.log(`Gemini JSON unreadable (finish ${parts.finishReason || "?"}, ${text.length} chars): ${text.slice(0, 200)}`);
      if (end && end - Date.now() < 2000) return { text, via: "gemini" };
    } catch (e) {
      if (!hasWorkersAI(env) || !fallsBack(e)) throw e;
    }
  }
  const run = runWorkersAI(env, [{ role: "system", content: system }, { role: "user", content: prompt }], { maxTokens: Math.min(maxTokens, 4000) });
  const res = end ? await withTimeout(run, end - Date.now(), "Workers AI") : await run;
  return { text: replyText(res), via: "workers-ai" };
}

// What Gemini knows about the plan: compact, plain text.
// One plain line on what today is, so the coach doesn't take yesterday's ride (listed with the past sessions) for
// today's: the ride(s) planned, a day off, or a strength day with no ride.
export function todayLine(plan, today) {
  const rides = allSessions(plan).filter((s) => s.date === today);
  const live = rides.filter((s) => s.status !== "skipped");
  const next = allSessions(plan).find((s) => s.date > today && s.status === "planned");
  const nextTxt = next ? ` Next ride: ${workoutById(next.workoutId)?.name} on ${next.date}.` : "";
  const strength = isStrengthDay(plan, today);
  if (live.length) {
    const what = live.map((s) => `${workoutById(s.workoutId)?.name} (${s.status}${s.adapted ? ", adjusted" : ""})`).join(" and ");
    return `TODAY (${today}): ${what}.${strength ? " It is also a strength day with the rider's own coach." : ""}`;
  }
  const skipped = rides.length ? ` (${workoutById(rides[0].workoutId)?.name} was taken off)` : "";
  const lifted = plan.lifts?.[today] ? ` The strength session is done (${Math.round((plan.lifts[today].time || 0) / 60)} min).` : "";
  return `TODAY (${today}): no ride${skipped}.${lifted} ${strength ? "It is a strength day: the rider does a session set by their own strength coach, so today's note is about that day (recovery, fuelling, keeping the legs fresh), not a ride." : "It is a rest day."}${nextTxt}`;
}

export function planContext(plan, today, athlete) {
  const wk = weekOf(plan, today);
  const r = plan.readiness && plan.readiness.date === today ? plan.readiness : null;
  const lines = [
    `Today is ${today}. Rider FTP ${athlete?.ftp || "unknown"} W.`,
    `Goal: ${plan.goal.type === "event" ? `${plan.goal.name} on ${plan.goal.date} (${plan.goal.focus})` : plan.goal.type}. Plan ${plan.start} to ${plan.goal.date}, level ${plan.level}.`,
    wk ? `This is week ${wk.n} of ${plan.weeks.length}, ${PHASES[wk.phase].name} phase${wk.recovery ? " (recovery week)" : ""}.` : "",
    `Strength training days (set by the rider's own coach; never plan hard rides on them or the day after): ${(plan.strength || []).map((d) => ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][d - 1]).join(", ") || "none"}.${Object.keys(plan.strengthDates || {}).length ? ` One-off strength days: ${Object.keys(plan.strengthDates).sort().join(", ")}.` : ""}`,
    `Riding time per weekday (min): ${JSON.stringify(plan.days)}.`,
    wk?.days ? `This week only (changed by the rider; days not listed have no ride): ${JSON.stringify(wk.days)}.` : "",
    todayLine(plan, today),
    r ? `Readiness today ${r.score}/100 (${r.band}). Reasons: ${r.reasons.map((x) => x.text).join("; ") || "none"}. Form ${r.form == null ? "unknown" : Math.round(r.form)}.` : "No readiness data yet today.",
    "Sessions from 7 days ago to 14 days ahead (date: workout id, name, minutes, load, status, role):",
    ...allSessions(plan)
      .filter((s) => s.date >= addDays(today, -7) && s.date <= addDays(today, 14))
      .map((s) => {
        const w = workoutById(s.workoutId);
        return `${s.date}: ${w.id}, ${w.name}, ${Math.round(w.duration / 60)}, ${w.tss}, ${s.status}${s.adapted ? " (adjusted)" : ""}, ${s.role}${s.rpe ? `, RPE ${s.rpe}` : ""}`;
      }),
    `Runs (not planned, the rider runs occasionally; they add fatigue): ${Object.entries(plan.runs || {}).filter(([d]) => d >= addDays(today, -14)).map(([d, r]) => `${d} ${Math.round(r.time / 60)} min load ${r.load}`).join("; ") || "none in the last 2 weeks"}.`,
    // Dated, because a log line written yesterday says "today's ride" about yesterday.
    "Recent changes (date: text; \"today\" in a line means that line's date): " + ((plan.log || []).slice(0, 5).map((l) => `${l.date || l.at}: ${l.text}`).join(" | ") || "none"),
  ];
  return lines.filter(Boolean).join("\n");
}

const NOTE_PROMPT =
  "You are a friendly, concise cycling coach. Write 2-3 short sentences for the rider about today, going by the TODAY line: what the session is for and how to ride it, " +
  "and if today's plan was adjusted, why. If TODAY says there is no ride (a rest or strength day), don't describe a ride: say it's a rest or strength day, give a tip for it and mention the next ride. " +
  "Sessions and changes from earlier days are background only. Use the numbers given. No greetings, no lists, no markdown, no medical advice.";

// Today's note. Returns text or null. Gemini first; Workers AI when Gemini fails or there's no key.
export async function dailyNote(env, plan, today, athlete, { timeoutMs = 0 } = {}) {
  const ctx = planContext(plan, today, athlete);
  const end = timeoutMs ? Date.now() + timeoutMs : 0;
  if (hasGemini(env)) {
    try {
      const opts = end ? { fast: true, timeoutMs: Math.max(1000, (end - Date.now()) * (hasWorkersAI(env) ? 0.55 : 1)) } : {};
      const t = textOf(
        await generate(env, {
          systemInstruction: { parts: [{ text: NOTE_PROMPT }] },
          contents: [{ role: "user", parts: [{ text: ctx }] }],
        }, opts)
      );
      if (t) return t.slice(0, 700);
    } catch (e) {
      if (!hasWorkersAI(env) || !fallsBack(e)) throw e;
    }
  }
  if (!hasWorkersAI(env)) return null;
  const run = runWorkersAI(env, [{ role: "system", content: NOTE_PROMPT }, { role: "user", content: ctx }], { maxTokens: 300 });
  const t = replyText(end ? await withTimeout(run, end - Date.now(), "Workers AI") : await run);
  return t ? t.slice(0, 700) : null;
}

// ---- chat with tools ----

const CHAT_PROMPT = `You are the rider's cycling coach inside their training app. Answer briefly and concretely, using the plan data given.
You can change the plan with the tools, but only when the rider asks for a change or clearly agrees to one. Rules:
- Only change days from today on. Keep about 80% of riding easy, never put two hard days in a row, and never put a hard ride on a strength day or the day after one.
- To find workouts, call find_workouts; only use workout ids it returns or that appear in the plan.
- When the rider asks for a specific session the library doesn't have (say "2x8 threshold"), build it with custom_ride instead of picking something else: a warm-up, the main set exactly as asked, recoveries between efforts and a cool-down, in % of FTP (Z1 50, Z2 65, tempo 82, sweet spot 90, threshold 97-100, VO2max 110-120). Keep it within the rider's time for that day.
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
        name: "strength_day",
        description: "Make a date a strength day (the rider's strength coach's session) instead of riding: removes that day's ride, eases a hard ride the next day, and moves a displaced key ride to a free easy day if one fits. undo: true makes it a riding day again.",
        parameters: { type: "OBJECT", properties: { date: { type: "STRING" }, undo: { type: "BOOLEAN" } }, required: ["date"] },
      },
      {
        name: "custom_ride",
        description: "Build a ride from steps (in % of FTP) and put it on a date, replacing that day's ride. Use it when the rider asks for a workout the library doesn't have. A step is {minutes, percent} (steady), {minutes, from_percent, to_percent} (ramp) or {repeat, steps: [steady or ramp steps]}.",
        parameters: {
          type: "OBJECT",
          properties: {
            date: { type: "STRING" },
            name: { type: "STRING", description: "Short title, e.g. 'Threshold 2×8'" },
            about: { type: "STRING", description: "One sentence on how to ride it" },
            steps: {
              type: "ARRAY",
              items: {
                type: "OBJECT",
                properties: {
                  minutes: { type: "NUMBER" },
                  percent: { type: "NUMBER" },
                  from_percent: { type: "NUMBER" },
                  to_percent: { type: "NUMBER" },
                  label: { type: "STRING" },
                  repeat: { type: "INTEGER" },
                  steps: {
                    type: "ARRAY",
                    items: { type: "OBJECT", properties: { minutes: { type: "NUMBER" }, percent: { type: "NUMBER" }, from_percent: { type: "NUMBER" }, to_percent: { type: "NUMBER" }, label: { type: "STRING" } }, required: ["minutes"] },
                  },
                },
              },
            },
          },
          required: ["date", "name", "steps"],
        },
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
  else if (call.name === "custom_ride") res = customRide(plan, a, today);
  else if (call.name === "strength_day") {
    res = a.undo ? undoStrength(plan, String(a.date), today) : makeStrength(plan, String(a.date), today);
    if (!res.error && res.changes?.length) res = { text: [res.text, ...res.changes.map((c) => c.text)].join(" ") };
  }
  else return { error: "Unknown tool." };
  return res.error ? { error: res.error } : { ok: true, done: res.text };
}

// history: [{ role: "user" | "model", text }]. Mutates the plan when tools change it.
// Returns { reply, changes: [text], via: "gemini" | "workers-ai" }. Gemini first; if it fails before
// changing anything, Workers AI answers instead (and alone when there's no Gemini key).
// The whole chat answer has a time budget, so the rider gets a reply (or a clear "too slow") instead of a
// request that hangs: each Gemini call gets a few seconds, keeping enough back for Workers AI to answer.
const CHAT_BUDGET_MS = 40000, GEMINI_CALL_MS = 15000, WORKERS_RESERVE_MS = 15000, WORKERS_CALL_MS = 20000;
const isChange = (name) => name !== "find_workouts";

export async function chat(env, plan, today, athlete, history) {
  const h = [...history];
  while (h.length && h[0].role !== "user") h.shift(); // both want the conversation to start with the user
  const scale = env.COACH_TIME_SCALE ?? 1; // tests run the budget faster
  const t = { end: Date.now() + CHAT_BUDGET_MS * scale, gemini: GEMINI_CALL_MS * scale, reserve: hasWorkersAI(env) ? WORKERS_RESERVE_MS * scale : 0, workers: WORKERS_CALL_MS * scale, min: 2000 * scale };
  if (hasGemini(env)) {
    const changes = [];
    try {
      return { ...(await geminiChat(env, plan, today, athlete, h, changes, t)), via: "gemini" };
    } catch (e) {
      if (changes.length) return { reply: "Done: " + changes.join(" "), changes, via: "gemini" };
      if (!hasWorkersAI(env) || !fallsBack(e)) throw e;
    }
  }
  return { ...(await workersChat(env, plan, today, athlete, h, t)), via: "workers-ai" };
}

// After tool calls that only changed the plan, and all worked, the answer is ready: no extra AI round trip
// just to say so.
const doneReply = (text, changes) => (text ? text : "Done: " + changes.join(" "));

async function geminiChat(env, plan, today, athlete, h, changes, t) {
  const contents = h.map((m) => ({ role: m.role, parts: [{ text: m.text }] }));
  contents[0] = { role: "user", parts: [{ text: `Plan data:\n${planContext(plan, today, athlete)}\n\n${contents[0].parts[0].text}` }] };
  for (let turn = 0; turn < 5; turn++) {
    const left = t.end - t.reserve - Date.now();
    if (left < t.min) throw new TooSlow("Gemini");
    const parts = await generate(env, { systemInstruction: { parts: [{ text: CHAT_PROMPT }] }, contents, tools: TOOLS }, { fast: true, timeoutMs: Math.min(t.gemini, left) });
    const calls = parts.filter((p) => p.functionCall);
    if (!calls.length) return { reply: textOf(parts) || "Sorry, I don't have an answer for that.", changes };
    contents.push({ role: "model", parts });
    const results = calls.map((p) => {
      const result = runTool(plan, p.functionCall, today);
      if (result.done) changes.push(result.done);
      return { name: p.functionCall.name, result };
    });
    if (results.every((r) => isChange(r.name) && r.result.done)) return { reply: doneReply(textOf(parts), changes), changes };
    contents.push({ role: "user", parts: results.map((r) => ({ functionResponse: { name: r.name, response: r.result } })) });
  }
  return { reply: changes.length ? "Done: " + changes.join(" ") : "Sorry, that took too many steps. Try asking in a simpler way.", changes };
}

const WORKERS_TOOLS = toTools(TOOLS[0].functionDeclarations);
const TOOL_NAMES = WORKERS_TOOLS.map((t) => t.name);

// The final text, with any leftover call syntax gone; falls back to the list of changes.
function workersReply(text, changes) {
  const bad = new RegExp(`\\b(${TOOL_NAMES.join("|")})\\s*\\(`);
  const t = bad.test(text) ? "" : text;
  if (changes.length) return t ? t : "Done: " + changes.join(" ");
  return t || "Sorry, I couldn't do that just now. Try asking again in a moment. Your plan is unchanged.";
}

async function workersChat(env, plan, today, athlete, h, t) {
  const messages = [
    { role: "system", content: `${CHAT_PROMPT}\n\nPlan data:\n${planContext(plan, today, athlete)}` },
    ...h.map((m) => ({ role: m.role === "model" ? "assistant" : "user", content: m.text })),
  ];
  const changes = [];
  for (let turn = 0; turn < 5; turn++) {
    const left = t.end - Date.now();
    if (left < t.min) {
      if (changes.length) return { reply: "Done: " + changes.join(" "), changes };
      throw new TooSlow("Workers AI");
    }
    let res;
    try {
      res = await withTimeout(runWorkersAI(env, messages, { tools: WORKERS_TOOLS }), Math.min(t.workers, left), "Workers AI");
    } catch (e) {
      if (changes.length) return { reply: "Done: " + changes.join(" "), changes };
      throw e;
    }
    let calls = toolCalls(res);
    // Llama sometimes writes the calls into its text instead; run those too, and never show them
    const { calls: written, text } = textCalls(replyText(res), TOOL_NAMES);
    if (!calls.length) calls = written;
    if (!calls.length) return { reply: workersReply(text, changes), changes };
    messages.push({ role: "assistant", content: JSON.stringify(calls.map((c) => ({ name: c.name, arguments: c.args }))) });
    let allDone = true;
    for (const c of calls) {
      const result = runTool(plan, { name: c.name, args: c.args }, today);
      if (result.done) changes.push(result.done);
      if (!isChange(c.name) || !result.done) allDone = false;
      messages.push({ role: "tool", name: c.name, content: JSON.stringify(result) });
    }
    if (allDone) return { reply: "Done: " + changes.join(" "), changes };
  }
  return { reply: changes.length ? "Done: " + changes.join(" ") : "Sorry, that took too many steps. Try asking in a simpler way.", changes };
}
