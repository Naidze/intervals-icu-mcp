// The AI coach on top of the rule-based one: a short daily note, the daily review, and a chat that can look at
// and change the plan. Workers AI and Gemini, in the order ai-config.js sets; this file also talks to Gemini.
// Needs the GEMINI_API_KEY secret; without it (or when the free tier says no) everything else works as before.
// The plan logic never depends on Gemini: it only explains, and acts through the same checked functions as the buttons.

import { addDays } from "../util.js";
import { isStrengthDay, sessionsOn } from "./adapt.js";
import { gymDone, gymOn, mobilityLine, putGym, strengthWhose } from "./gym.js";
import { makeStrength, moveSession, setRecoveryWeek, setWorkout, skipSession, undoStrength } from "./manage.js";
import { buildDraft } from "./custom.js";
import { closestInLibrary, givesGuidance, plainAsk, sameInLibrary, searchLibrary, wantsOwn } from "./libfirst.js";
import { autoDays } from "./gymplan.js";
import { modelById, ownZones } from "./hrmodels.js";
import { ABILITY } from "./profile.js";
import { PHASES, allSessions, isRunGoal, minutesOn, weekLoad, weekOf } from "./plan.js";
import { CATEGORIES, RUN_CATEGORIES, RUN_WORKOUTS, WORKOUTS, flatten, libraryFor, toIntervalsText, workoutById } from "./workouts.js";
import { fmtPace, paceAt } from "./sport.js";
import { hasWorkersAI, replyText, runWorkersAI, textCalls, toTools, toolCalls, toolTurn } from "./workersai.js";
import { AI_CONFIG, AI_NAMES, CHAINS, MODEL_NAMES } from "./ai-config.js";
import { addUsage, claudeCalls, claudeModel, claudeText, claudeTools, emptyUse, hasClaude, runClaude, saveClaudeUse } from "./claude.js";
import { AVOID, draftSession, findSessions, gymDraft, gymLines, idsToNames, removeSession, type GymCtx } from "./gymcoach.js";
import { groupsFor, mcpTools, moreToolsDecl, runMcpTool } from "./coachtools.js";
import { nightChoice, nightText, setNight } from "./night.js";
import { addFact, brainLine, forgetByText, isBranch, loadBrain, BRANCHES, type Brain } from "./brain.js";
import type { Day, Env, Plan, Week } from "../types.js";

const API = "https://generativelanguage.googleapis.com/v1beta/models";
// Google retires model versions, so the model isn't hard-wired: GEMINI_MODEL if set, else the last model
// that worked (KV), else the "flash-latest" alias. When a model is gone (404), we ask Google's own model
// list for the newest Flash model this key can use, remember it, and try again once.
const DEFAULT_MODEL = "gemini-flash-latest";
const MODEL_KEY = "train:gemini-model";
export const hasGemini = (env: Env) => !!env.GEMINI_API_KEY;
// Any AI for the coach: Workers AI or Gemini (either alone works too).
export const hasCoachAI = (env: Env) => hasGemini(env) || hasWorkersAI(env) || hasClaude(env);
// The AIs to ask, in order (ai-config.js, or the AI_FIRST variable): only those set up.
export const aiFirst = (env: Env) => ((env.AI_FIRST || AI_CONFIG.first) === "gemini" ? "gemini" : "workers-ai");
export function aiOrder(env: Env) {
  const order = aiFirst(env) === "gemini" ? ["gemini", "workers-ai"] : ["workers-ai", "gemini"];
  return order.filter((a) => (a === "gemini" ? hasGemini(env) : hasWorkersAI(env)));
}
// Workers AI's free daily allowance (10,000 neurons for the whole Cloudflare account) is used up. Cloudflare
// answers with error 4006 (older: 3036) and the words "daily free allocation".
export const isWorkersQuota = (e: any) => /\b(3036|4006)\b|neurons|daily free allocation/i.test(String(e?.message || e || ""));
// Once it is used up, Workers AI is skipped until the allowance resets at 00:00 UTC, so Gemini gets the rider's
// whole wait instead of what's left after Workers AI says no. Shared by all riders (rider.js SHARED).
const OUT_KEY = "train:ai-out";
const untilMidnightUTC = () => Math.max(60, Math.ceil(((() => { const d = new Date(); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1); })() - Date.now()) / 1000));
// Models resting after a failure and why each failed ("took too long", so the note under a backup's answer can say
// it), in one record so a failure costs one KV write: { until: { step: time }, why: { step: text } }.
const COOL_KEY = "train:ai-cool";
async function readCool(env: Env): Promise<{ until: Record<string, number>; why: Record<string, string> }> {
  const v = (await kvGet(env, COOL_KEY, "json")) || {};
  // (Before 21 Dec the record was { step: time } and the reasons were kept under train:ai-cool-why.)
  return v.until ? { until: v.until || {}, why: v.why || {} } : { until: v, why: {} };
}
const stepKey = (st: any) => `${st.ai}:${st.model || "main"}`;
// The steps of a job's chain (ai-config.js CHAINS) with their models: only AIs set up, no model twice, Gemini's
// steps first when AI_FIRST says so.
export function aiSteps(env: Env, job: string) {
  const wm: Record<string, string> = { first: env.WORKERS_FIRST_MODEL ?? AI_CONFIG.firstModel, main: env.WORKERS_AI_MODEL || AI_CONFIG.workersModel, chat: env.WORKERS_CHAT_MODEL || AI_CONFIG.chatModel, spare: env.WORKERS_SPARE_MODEL ?? AI_CONFIG.spareModel, chatSpare: env.WORKERS_CHAT_SPARE_MODEL ?? AI_CONFIG.spareChatModel };
  // The chat's spare is another model than its first one.
  if (wm.chatSpare && wm.chatSpare === wm.chat) wm.chatSpare = wm.chat === AI_CONFIG.spareModel ? AI_CONFIG.spareChatModel : AI_CONFIG.spareModel;
  const seen = new Set();
  const steps = (CHAINS[job] || CHAINS.background)
    .map((st: any) => ({ ...st, model: st.ai === "claude" ? claudeModel(env) : st.ai === "workers-ai" ? wm[st.use] || "" : st.use === "lite" ? env.GEMINI_LITE_MODEL || AI_CONFIG.geminiLiteModel : null }))
    .filter((st: any) => (st.ai === "claude" ? hasClaude(env) : st.ai === "gemini" ? hasGemini(env) : hasWorkersAI(env) && st.model))
    .filter((st: any) => !seen.has(stepKey(st)) && seen.add(stepKey(st)));
  return aiFirst(env) === "gemini" ? [...steps.filter((st: any) => st.ai === "gemini"), ...steps.filter((st: any) => st.ai !== "gemini")] : steps;
}
// What to call a step's model for the rider.
export const stepName = (st: any) => (st?.ai === "gemini" ? (/lite/.test(st.model || "") ? "Gemini Flash-Lite" : "Gemini") : MODEL_NAMES[st?.model] || AI_NAMES[st?.ai] || "the AI");
const cooldown = (env: Env) => Number(env.AI_COOLDOWN_MS ?? AI_CONFIG.cooldownMs) || 0;
// KV that may be missing or fail: null instead of an error (the AI still gets asked).
const kvGet = async (env: Env, key: string, type?: "json"): Promise<any> => {
  try {
    return (await (type ? env.USERS?.get?.(key, type) : env.USERS?.get?.(key))) ?? null;
  } catch {
    return null;
  }
};
const kvPut = async (env: Env, key: string, value: string, opts: any) => {
  try {
    await env.USERS?.put?.(key, value, opts);
  } catch {}
};
// The steps to try right now: without Workers AI while its daily allowance is used up (when Gemini is there),
// and without models resting after a recent failure (unless that leaves nothing). skipped: [{ ai, e }] for the
// message to the rider.
export async function liveSteps(env: Env, job: string) {
  const all = aiSteps(env, job);
  const [out, cool] = await Promise.all([
    all.some((st: any) => st.ai === "gemini") && all.some((st: any) => st.ai === "workers-ai") ? kvGet(env, OUT_KEY) : null,
    cooldown(env) ? readCool(env) : null,
  ]);
  const skipped = out ? [{ ai: "workers-ai", e: new Error(`daily free allocation used up (since ${out})`) }] : [];
  // Models resting after a recent failure are named in the message too ("GLM 4.7 Flash was resting after a
  // recent failure"), so a failure doesn't look like the model was never asked.
  // Claude never rests: it's the rider's own paid key, so every message tries it and says why when it fails.
  const usable = out ? all.filter((st: any) => st.ai !== "workers-ai") : all;
  const rested = usable.filter((st: any) => st.ai === "claude" || !(cool?.until[stepKey(st)]! > Date.now()));
  const whys = cool?.why || {};
  const restErr = (st: any) => Object.assign(new Error("resting after a recent failure"), { rest: true, why: whys[stepKey(st)] || "" });
  if (rested.length < usable.length) console.log(`AI: resting after a failure: ${usable.filter((st: any) => !rested.includes(st)).map(stepKey).join(", ")}`);
  const resting = rested.length ? usable.filter((st: any) => !rested.includes(st)) : [];
  return { steps: rested.length ? rested : usable, skipped: [...skipped, ...resting.map((st: any) => ({ ai: st.ai, model: st.model, e: restErr(st) }))], resting };
}
// After a failure: a used-up Workers AI allowance is remembered until midnight UTC; a model that was slow or
// broke rests for a while (cooldownMs). A request Gemini refused as bad is our fault, not the model's.
async function noteFail(env: Env, st: any, e: any) {
  if (st.ai === "workers-ai" && isWorkersQuota(e)) {
    await kvPut(env, OUT_KEY, new Date().toISOString(), { expirationTtl: untilMidnightUTC() });
    return;
  }
  const ms = cooldown(env);
  if (!ms || st.ai === "claude" || (st.ai === "gemini" && !fallsBack(e))) return;
  const now = Date.now();
  const old = await readCool(env);
  const until: Record<string, number> = Object.fromEntries(Object.entries(old.until).filter(([, t]) => (t as number) > now));
  until[stepKey(st)] = now + ms;
  const why: Record<string, string> = Object.fromEntries(Object.entries(old.why).filter(([k]) => until[k]));
  why[stepKey(st)] = whyFailed(st.ai, e, "\u0001").replace("\u0001 ", "").replace("\u0001", "it");
  await kvPut(env, COOL_KEY, JSON.stringify({ until, why }), { expirationTtl: Math.max(60, Math.ceil(ms / 1000) + 60) });
}
// Workers AI's allowance is for the whole account: once one model hits it, the others would too.
const outOfNeurons = (st: any, fails: any) => st.ai === "workers-ai" && fails.some((f: any) => f.ai === "workers-ai" && isWorkersQuota(f.e));
// The AIs to ask right now (one per AI), for code that only needs the order.
export async function liveOrder(env: Env, job = "background") {
  const { steps, skipped } = await liveSteps(env, job);
  return { order: [...new Set(steps.map((st: any) => st.ai))], skipped };
}
// Every AI that was asked failed: fails is [{ ai, e }] in the order they were asked, so the rider can be told
// which one failed and why (not only the last one).
export class AIFailed extends Error {
  [k: string]: any;
  constructor(fails: any) {
    super(fails.map((f: any) => `${stepName(f)}: ${String(f.e?.message || f.e).slice(0, 150)}`).join("; ") || "No AI is set up");
    this.fails = fails;
    const last = fails.at(-1)?.e;
    if (fails.length && fails.every((f: any) => f.e?.timeout)) this.timeout = true;
    if (last?.status) this.status = last.status;
  }
}

// Worth handing over to Workers AI: busy, out of quota, or a Gemini fault rather than a bad request.
const fallsBack = (e: any) => !!e && (e.busy || e.status === 429 || e.status >= 500 || e.status === 404 || !e.status);
export async function geminiModel(env: Env) {
  return env.GEMINI_MODEL || AI_CONFIG.geminiModel || (await env.USERS.get(MODEL_KEY).catch(() => null)) || DEFAULT_MODEL;
}

// From a models.list response, the Flash models for generateContent, best first: stable before preview,
// full before lite, newest version first. Bare ids ("gemini-3-flash").
export function rankFlash(models: any) {
  const ok = (models || []).filter(
    (m: any) =>
      (m.supportedGenerationMethods || []).includes("generateContent") &&
      /^models\/gemini-(\d+(\.\d+)?-)?flash/.test(m.name || "") &&
      !/(image|tts|audio|live|thinking|embedding|exp)/.test(m.name)
  );
  const ver = (n: string) => Number((n.match(/gemini-(\d+(?:\.\d+)?)-/) || [])[1] || 0);
  // Stable, then full (not lite), then newest version, then the plain id over a dated one; the -latest alias last.
  const rank = (n: string) => [/preview/.test(n) ? 1 : 0, /lite/.test(n) ? 1 : 0, -ver(n), /-\d{3}$|-\d{2}-\d{4}$/.test(n) ? 1 : 0];
  ok.sort((a: any, b: any) => {
    const ra = rank(a.name), rb = rank(b.name);
    for (let i = 0; i < ra.length; i++) if (ra[i] !== rb[i]) return ra[i] - rb[i];
    return 0;
  });
  return ok.map((m: any) => m.name.replace(/^models\//, ""));
}
export const pickFlash = (models: any) => rankFlash(models)[0] || null;

async function listModels(env: Env) {
  const out = [];
  let page = "";
  for (let i = 0; i < 5; i++) {
    const res = await fetch(`${API}?pageSize=200${page ? "&pageToken=" + encodeURIComponent(page) : ""}`, { headers: { "x-goog-api-key": env.GEMINI_API_KEY! } });
    if (!res.ok) break;
    const data = await res.json<any>();
    out.push(...(data.models || []));
    if (!(page = data.nextPageToken)) break;
  }
  return out;
}

async function call(env: Env, model: any, body: any, thinking: boolean, opts: any = {}) {
  const generationConfig = {
    temperature: 0.4,
    maxOutputTokens: opts.maxTokens || (thinking ? 900 : 4000),
    ...(thinking ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
    ...(opts.json ? { responseMimeType: "application/json" } : {}),
  };
  return fetch(`${API}/${model}:generateContent`, {
    method: "POST",
    ...(opts.timeoutMs ? { signal: AbortSignal.timeout(opts.timeoutMs) } : {}),
    headers: { "content-type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY! },
    body: JSON.stringify({ ...body, generationConfig }),
  });
}

// Busy or out of quota: worth a retry, or another model.
const BUSY = new Set([429, 500, 503, 504]);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
// A call that ran out of time (no status, so it falls back to Workers AI like any other Gemini fault).
export class TooSlow extends Error {
  [k: string]: any;
  constructor(what: string) {
    super(`${what} took too long`);
    this.timeout = true;
  }
}
export const withTimeout = (p: any, ms: number, what: string) => {
  let t: any;
  return Promise.race([p, new Promise((_, rej) => (t = setTimeout(() => rej(new TooSlow(what)), Math.max(0, ms))))]).finally(() => clearTimeout(t));
};
const slowFetch = (e: any) => e?.name === "TimeoutError" || e?.name === "AbortError";

export class GeminiError extends Error {
  [k: string]: any;
  constructor(status: number, model: any, text: any) {
    super(`Gemini ${status} (${model}): ${text.slice(0, 200)}`);
    this.status = status;
    this.busy = BUSY.has(status);
  }
}

async function attemptOnce(env: Env, model: any, body: any, opts: any) {
  let res = await call(env, model, body, true, opts);
  // A model that doesn't take a thinking budget: ask again without one.
  if (res.status === 400 && /thinking/i.test(await res.clone().text())) res = await call(env, model, body, false, opts);
  return res;
}

// opts: maxTokens, json, timeoutMs (per call), fast (chat: no waiting or trying other models when busy, so
// Workers AI can answer instead while the rider waits).
export async function generate(env: Env, body: any, opts: any = {}) {
  try {
    return await generateOnce(env, body, opts);
  } catch (e: any) {
    throw slowFetch(e) ? new TooSlow("Gemini") : e;
  }
}

async function generateOnce(env: Env, body: any, opts: any) {
  let model = opts.model || (await geminiModel(env));
  const attempt = (e: Env, m: any, b: any) => attemptOnce(e, m, b, opts);
  let res = await attempt(env, model, body);
  let models: any = null;
  const list = async () => (models = models || (await listModels(env).catch(() => [])));
  if (res.status === 404 && !opts.model && !env.GEMINI_MODEL && !AI_CONFIG.geminiModel) {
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
  // The rider is waiting and no other AI is left: no pause, but one go on a lite model (its own quota, rarely
  // busy) in the time that's left.
  if (BUSY.has(res.status) && opts.fast && opts.lastResort) {
    const left = (opts.until || 0) - Date.now();
    const lite = [...rankFlash(await list().catch(() => [])), "gemini-flash-lite-latest"].find((m) => /lite/.test(m) && m !== model);
    if (lite && left > 2000) {
      const r = await attemptOnce(env, lite, body, { ...opts, timeoutMs: Math.min(opts.timeoutMs || left, left) });
      if (r.ok) [model, res] = [lite, r];
    }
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

// Why one AI failed, in a few plain words. name: the model's name (default: the AI's).
export function whyFailed(ai: string, e: any, name = AI_NAMES[ai] || "the AI") {
  if (ai === "workers-ai" && isWorkersQuota(e)) return "Workers AI's free daily allowance is used up (it resets at midnight UTC)";
  if (e?.rest) return e.why ? `${name} was resting (it ${e.why} a few minutes ago)` : `${name} was resting after a recent failure`;
  if (e?.timeout) return `${name} took too long`;
  if (ai === "gemini" && e?.status === 429) return "Gemini's free quota is used up";
  if (ai === "gemini" && e?.busy) return "Gemini's servers are busy";
  if (ai === "claude" && /credit balance/i.test(String(e?.message || ""))) return "Claude's API credit has run out";
  if (ai === "claude" && e?.status === 401) return "Claude's API key isn't valid";
  if (ai === "claude" && e?.status === 429) return "Claude's spend or rate limit was reached";
  if (ai === "claude" && (e?.status === 529 || e?.status >= 500)) return `${name} is busy`;
  if (e?.status) {
    // A bad request says what was wrong (an expired API key, a request it can't read): shown, so it can be fixed.
    const said = e.status >= 400 && e.status < 500 ? /"message":\s*"([^"]{1,140})/.exec(String(e.message || ""))?.[1] || String(e.message || "").replace(/^Claude:\s*\d+\s*/, "").replace(/\s*\(path:.*$/, "").slice(0, 140) : "";
    return `${name} answered with error ${e.status}${said && !/^Gemini \d/.test(said) ? ` (${said.replace(/\.$/, "")})` : ""}`;
  }
  const msg = String(e?.message || e || "").replace(/^(Ai)?Error:\s*/i, "").slice(0, 80);
  return `${name} failed${msg ? ` (${msg})` : ""}`;
}
const andList = (xs: any) => (xs.length < 2 ? xs.join("") : xs.length === 2 ? `${xs[0]} and ${xs[1]}` : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
const clauseList = (xs: any) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")}, and ${xs.at(-1)}`);
// Failures with the same reason, together: "Llama 4 Scout and Gemma 4 took too long". Gemini's steps all count as
// "Gemini" here.
export function failGroups(fails: any) {
  const groups: any = [];
  for (const f of fails) {
    const name = f.ai === "gemini" ? "Gemini" : stepName(f);
    const tpl = whyFailed(f.ai, f.e, "\u0001");
    let g = groups.find((x: any) => x.ai === f.ai && x.tpl === tpl);
    if (!g) groups.push((g = { ai: f.ai, tpl, names: [], f }));
    if (!g.names.includes(name)) g.names.push(name);
  }
  return groups;
}

// What to tell the rider when the AI couldn't answer. With every model's failure known (AIFailed), it names each
// one and why; one model alone (or one reason) gets the plain message.
export function geminiTrouble(e: any) {
  const fails = e?.fails;
  if (fails?.length) {
    const groups = failGroups(fails), names = [...new Set(groups.flatMap((g: any) => g.names))];
    if (fails.every((f: any) => f.e?.timeout)) return `The coach took too long to answer (${andList(names)} ${names.length > 1 ? "are" : "is"} slow right now). Try again in a minute`;
    if (groups.length > 1 || groups[0].names.length > 1) {
      const later = fails.every((f: any) => (f.ai === "workers-ai" && isWorkersQuota(f.e)) || (f.ai === "gemini" && f.e?.status === 429));
      return `The coach couldn't answer: ${clauseList(groups.map((g: any) => g.tpl.replace("\u0001", andList(g.names))))}. Try again ${later ? "later" : "in a minute"}`;
    }
    const g = groups[0];
    e = g.f.e;
    if (isWorkersQuota(e)) return "Workers AI's free daily allowance is used up. It resets at midnight UTC";
    if (e?.status === 429) return "Gemini's free quota is used up for now. Try again in a while";
    if (e?.busy) return "Gemini's servers are busy right now. Try again in a minute";
    return `The coach couldn't answer right now: ${g.tpl.replace("\u0001", g.names[0])}`;
  }
  if (e?.timeout) return "The coach took too long to answer (the AI services are slow right now). Try again in a minute";
  if (isWorkersQuota(e)) return "Workers AI's free daily allowance is used up. It resets at midnight UTC";
  if (e?.status === 429) return "Gemini's free quota is used up for now. Try again in a while";
  if (e?.busy) return "Gemini's servers are busy right now. Try again in a minute";
  return `The coach couldn't answer right now (${String(e?.message || e).slice(0, 120)})`;
}

// Answer text only: thought summaries (thought: true) aren't part of it.
export const textOf = (parts: any) => parts.filter((p: any) => !p.thought).map((p: any) => p.text || "").join("").trim();

// A JSON object out of an AI answer: tolerates code fences, text around it, smart quotes and trailing commas.
// Returns the object, or null.
export function readJSON(text: any) {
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

// How long a step may take: its own limit (ai-config.js CHAINS), and while the rider waits (end) a share of the
// time left, so the next model still gets a go; the last one gets all that's left.
const stepTime = (st: any, end: number, more: boolean, scale = 1) => {
  const own = st.ms * scale;
  if (!end) return own;
  const left = end - Date.now();
  return more ? Math.min(own, Math.max(1000, left * 0.55)) : left;
};
const retryMs = (env: Env) => env.AI_RETRY_MS ?? env.GEMINI_RETRY_MS ?? 2000;

// One Workers AI answer within ms; with no rider waiting, one more go after an error (not after a time-out or a
// used-up allowance).
async function workersOnce(env: Env, st: any, messages: any, opts: any, ms: number, patient: boolean) {
  const what = `${stepName(st)} (${Math.round(ms / 1000)} s allowed)`;
  try {
    return await withTimeout(runWorkersAI(env, messages, { ...opts, model: st.model }), ms, what);
  } catch (e: any) {
    if (!patient || e?.timeout || isWorkersQuota(e)) throw e;
    console.log(`${stepName(st)} failed, trying once more: ${String(e?.message || e).slice(0, 150)}`);
    await sleep(retryMs(env));
    return withTimeout(runWorkersAI(env, messages, { ...opts, model: st.model }), ms, what);
  }
}

// One Claude answer without tools (Today's note, the morning review, plan builds, the no-plan coach): its text,
// with the tokens counted as one answer in the rider's "Claude this month".
async function claudeOnce(env: Env, opts: { prompt: string; context: string; messages: any[]; maxTokens: number; timeoutMs: number }, what = "Claude") {
  const res = await withTimeout(runClaude(env, { ...opts, tools: [] }), opts.timeoutMs, what);
  const u: any = res.usage || {};
  console.log(`${what}: Claude answered (tokens in ${u.input_tokens}, cached ${u.cache_read_input_tokens || 0}, out ${u.output_tokens})`);
  await saveClaudeUse(env, { ...addUsage(emptyUse(), u) }).catch(() => null);
  return claudeText(res);
}
const fenced = (t: string) => String(t || "").replace(/^\s*```(?:json)?\s*/i, "").replace(/\s*```\s*$/, "");

// One-off JSON answer (daily review, AI-built plans): the background chain (ai-config.js). Returns { text, via, model }.
// A model that fails, runs out of time or answers with something that isn't JSON hands over to the next one.
// timeoutMs: the whole answer's time limit (while the rider waits): Gemini then doesn't wait or try other models
// when busy.
export async function askJSON(env: Env, system: string, prompt: string, maxTokens = 6000, { timeoutMs = 0, job = "background" }: any = {}) {
  const end = timeoutMs ? Date.now() + timeoutMs : 0;
  const { steps, skipped } = await liveSteps(env, job);
  const fails = [...skipped];
  let unread = null;
  for (let i = 0; i < steps.length; i++) {
    const more = i < steps.length - 1, st = steps[i], ai = st.ai;
    if (i > 0 && end && end - Date.now() < 1000) break;
    if (outOfNeurons(st, fails)) continue;
    const ms = stepTime(st, end, more);
    try {
      let text, finish;
      if (ai === "claude") {
        text = fenced(await claudeOnce(env, { prompt: system, context: "", messages: [{ role: "user", content: prompt }], maxTokens, timeoutMs: ms }, "AI job"));
      } else if (ai === "gemini") {
        const opts = end ? { fast: true, lastResort: !more, until: end, timeoutMs: ms } : { timeoutMs: ms };
        const parts = await generate(env, { systemInstruction: { parts: [{ text: system }] }, contents: [{ role: "user", parts: [{ text: prompt }] }] }, { maxTokens, json: true, model: st.model, ...opts });
        [text, finish] = [textOf(parts), parts.finishReason];
      } else {
        const res = await workersOnce(env, st, [{ role: "system", content: system }, { role: "user", content: prompt }], { maxTokens, json: true }, ms, !end);
        [text, finish] = [replyText(res), res?.choices?.[0]?.finish_reason];
      }
      if (readJSON(text) || !more) return { text, via: ai, model: st.model };
      console.log(`${stepName(st)} JSON unreadable (finish ${finish || "?"}, ${text.length} chars): ${text.slice(0, 200)}`);
      unread = unread || { text, via: ai, model: st.model };
    } catch (e: any) {
      console.log(`${stepName(st)} failed: ${String(e?.message || e).slice(0, 200)}`);
      fails.push({ ai, model: st.model, e });
      await noteFail(env, st, e);
      if (!more || (ai === "gemini" && !fallsBack(e))) break;
    }
  }
  if (unread) return unread;
  throw fails.length ? new AIFailed(fails) : new TooSlow("The AI coach");
}

// A JSON answer to a conversation, from the chat chain (Claude when set up, then the free models): the coach for
// riders without a plan (dailycoach.ts), which needs no tools. history: [{ role: "user" | "model", text }].
// Returns { text, via, model, first? } like askJSON; throws AIFailed when no model answered.
export async function askChatJSON(env: Env, system: string, context: string, history: { role: string; text: string }[], { maxTokens = 1200, timeoutMs = CHAT_BUDGET_MS }: any = {}) {
  const end = Date.now() + timeoutMs;
  const { steps, skipped } = await liveSteps(env, "chat");
  const fails = [...skipped];
  const h = history.filter((m) => m.text);
  while (h.length && h[0].role !== "user") h.shift();
  for (let i = 0; i < steps.length; i++) {
    const more = i < steps.length - 1, st = steps[i], ai = st.ai;
    if (i > 0 && end - Date.now() < 1000) break;
    if (outOfNeurons(st, fails)) continue;
    const ms = more ? Math.min(st.ms || 20000, end - Date.now() - 1000) : end - Date.now();
    try {
      let text;
      if (ai === "claude") {
        text = fenced(await claudeOnce(env, { prompt: system, context, messages: h.map((m) => ({ role: m.role === "model" ? "assistant" : "user", content: m.text })), maxTokens, timeoutMs: ms }, "daily coach"));
      } else if (ai === "gemini") {
        const contents = h.map((m) => ({ role: m.role === "model" ? "model" : "user", parts: [{ text: m.text }] }));
        contents[0] = { role: "user", parts: [{ text: `${context}\n\n${contents[0].parts[0].text}` }] };
        text = textOf(await generate(env, { systemInstruction: { parts: [{ text: system }] }, contents }, { maxTokens, json: true, model: st.model, fast: true, lastResort: !more, until: end, timeoutMs: ms }));
      } else {
        const res = await workersOnce(env, st, [{ role: "system", content: `${system}\n\n${context}` }, ...h.map((m) => ({ role: m.role === "model" ? "assistant" : "user", content: m.text }))], { maxTokens, json: true }, ms, false);
        text = replyText(res);
      }
      if (readJSON(text)) return { text, via: ai, model: st.model };
      console.log(`daily coach: ${stepName(st)} JSON unreadable: ${String(text).slice(0, 200)}`);
    } catch (e: any) {
      console.log(`daily coach: ${stepName(st)} failed: ${String(e?.message || e).slice(0, 200)}`);
      fails.push({ ai, model: st.model, e });
      await noteFail(env, st, e);
      if (!more) break;
    }
  }
  throw new AIFailed(fails);
}

// What Gemini knows about the plan: compact, plain text.
// One plain line on what today is, so the coach doesn't take yesterday's ride (listed with the past sessions) for
// today's: the ride(s) planned, a day off, or a strength day with no ride.
// The day's other finished sessions (an extra gym session, physio...), apart from the main strength one.
const otherTxt = (plan: Plan, today: Day) => {
  const rest = sessionsOn(plan, today).filter((x) => x.id !== plan.lifts?.[today]?.id);
  return rest.length ? ` Also done today: ${rest.map((x) => `${x.name || x.type || "a session"} (${Math.round((x.time || 0) / 60)} min${x.kind === "run" ? ", a run" : x.kind === "ride" ? (x.commute ? ", a commute ride, not the planned workout" : ", an extra ride, not the planned workout") : x.kind === "other" ? ", not strength" : ", extra gym session"})`).join(", ")}.` : "";
};
// What a session is good for, from its library category, so a note can say why it helps ("rides like this
// build ...") from facts rather than a guess.
export function purposeOf(w: any) {
  if (!w) return "";
  const c = (w.sport === "run" ? RUN_CATEGORIES : CATEGORIES).find((x: any) => x.id === w.cat);
  return c?.blurb ? `${c.name}: ${c.blurb.replace(/\.$/, "")}` : "";
}
const purposeTxt = (ids: string[]) => {
  const bits = [...new Set(ids.map((id) => purposeOf(workoutById(id))).filter(Boolean))];
  return bits.length ? ` What it is good for: ${bits.join("; ")}.` : "";
};

// A finished strength (gym) session in words, with the numbers the Today card shows.
const liftBits = (l: any) => [l.time ? `${Math.round(l.time / 60)} min` : "", l.hr ? `average HR ${l.hr}` : "", l.maxHr ? `max HR ${l.maxHr}` : "", l.load ? `load ${l.load}` : ""].filter(Boolean).join(", ");
const liftTxt = (l: any) => `${l.name || "Strength training"}${liftBits(l) ? ` (${liftBits(l)})` : ""}`;
const LIFT_HOW = "Only these numbers are known, not the exercises, sets or weights, so never name exercises.";

// What today's session from the app is for, in the library's own words (a physio's or an own one has none).
const gymAbout = (plan: Plan, today: Day) => gymOn(plan, today).filter((x) => !x.s.own && !x.e.done).map((x) => ` What "${x.s.n}" is: ${x.s.about}`).join("");
export function todayLine(plan: Plan, today: Day) {
  return todayText(plan, today) + gymAbout(plan, today);
}
function todayText(plan: Plan, today: Day) {
  const rides = allSessions(plan).filter((s) => s.date === today);
  const live = rides.filter((s) => s.status !== "skipped");
  const next = allSessions(plan).find((s) => s.date > today && s.status === "planned");
  const nextTxt = next ? ` Next ride: ${workoutById(next.workoutId)?.name} on ${next.date}.` : "";
  const strength = isStrengthDay(plan, today);
  if (live.length) {
    const what = live.map((s) => `${workoutById(s.workoutId)?.name} (${s.status}${s.adapted ? ", adjusted" : ""})`).join(" and ");
    const lift = plan.lifts?.[today];
    const also = lift ? ` The rider has also done their strength session today: ${liftTxt(lift)}; give it a word of credit too.` : strength ? ` It is also a strength day ${strengthWhose(plan, today)}.` : "";
    const done = live.filter((s) => s.status === "done");
    // A finished ride is spelled out: with "(done)" alone, models took the day for a rest day and only
    // talked about the next ride.
    if (done.length) {
      const how = done.map((s) => {
        const a = s.actual || {};
        const bits = [a.time ? `${Math.round(a.time / 60)} min` : "", a.load ? `${a.load} TSS` : "", a.score != null ? `workout score ${Number(a.score).toFixed(1)}/10` : "", a.debrief || ""].filter(Boolean);
        return `${workoutById(s.workoutId)?.name}${bits.length ? ` (${bits.join(", ")})` : ""}`;
      }).join(" and ");
      const left = live.filter((s) => s.status !== "done").map((s) => workoutById(s.workoutId)?.name);
      return `TODAY (${today}): a riding day, NOT a rest day. The rider has already done today's ride: ${how}.${purposeTxt(done.map((s) => s.workoutId))}${left.length ? ` Still to ride today: ${left.join(" and ")}.` : ""}${also} So today's note is about the finished ride (how it went, recovery and fuelling for the rest of the day), not a ride still to do.${left.length ? "" : nextTxt}`;
    }
    // The steps of what's still to do, so "a similar run" or "the same but shorter" can be built from them.
    const steps = live.filter((s) => s.status === "planned").map((s) => {
      const w = workoutById(s.workoutId);
      return w?.steps ? ` ${w.name} steps (${w.sport === "run" ? "% of threshold pace" : "% of FTP"}): ${toIntervalsText(w.steps, { sport: w.sport === "run" ? "run" : "ride" }).split("\n").map((x: string) => x.replace(/^[-\s]+/, "").trim()).filter(Boolean).join("; ")}.` : "";
    }).join("");
    return `TODAY (${today}): ${what}.${steps}${purposeTxt(live.map((s) => s.workoutId))}${also}${otherTxt(plan, today)}`;
  }
  const skipped = rides.length ? ` (${workoutById(rides[0].workoutId)?.name} was taken off)` : "";
  const lift = plan.lifts?.[today];
  // A finished strength session is spelled out like a finished ride: with "is done (66 min)" alone, models
  // wrote the same "focus on recovery" note as before the session and never said how it went.
  if (lift) return `TODAY (${today}): no ride${skipped}, a strength day. The rider has ALREADY DONE today's strength session ${strengthWhose(plan, today)}: ${liftTxt(lift)}.${otherTxt(plan, today)} So today's note is about the finished session: credit for getting it done, how hard it was going by the heart rate and load, then recovery and fuelling for the rest of the day. ${LIFT_HOW}${nextTxt}`;
  return `TODAY (${today}): no ride${skipped}.${otherTxt(plan, today)} ${strength ? gymOn(plan, today).some((x) => x.s.kind === "strength") ? `It is a strength day ${strengthWhose(plan, today)}${gymDone(plan, today) ? "" : ", not recorded yet"}, so today's note is about that session (recovery, fuelling, keeping the legs fresh), not a ride.` : "It is a strength day: the rider does their own strength session, planned outside Watts Next, and it isn't recorded yet, so today's note is about that day (recovery, fuelling, keeping the legs fresh), not a ride." : "It is a rest day."}${mobilityLine(plan, today)}${nextTxt}`;
}

// One plain line on what yesterday was, so the coach doesn't guess it from the weekly strength days or the
// sessions list (it once called a rest day after Thursday's strength session "strength day yesterday").
export function yesterdayLine(plan: Plan, today: Day) {
  const y = addDays(today, -1);
  const rides = allSessions(plan).filter((s) => s.date === y);
  const done = rides.filter((s) => s.status === "done").map((s) => workoutById(s.workoutId)?.name).filter(Boolean);
  const lift = plan.lifts?.[y];
  const run = plan.runs?.[y];
  const bits = [
    done.length ? `rode ${done.join(" and ")}` : "",
    lift ? `did a strength session (${Math.round((lift.time || 0) / 60)} min)` : isStrengthDay(plan, y) ? "had a strength day planned (no session recorded)" : "",
    run ? `ran ${Math.round((run.time || 0) / 60)} min` : "",
  ].filter(Boolean);
  return `YESTERDAY (${y}): ${bits.length ? `the rider ${bits.join(", ")}.` : "a rest day: no ride, no strength session, no run."}${lift || isStrengthDay(plan, y) ? "" : " It was NOT a strength day."}`;
}

// One plain line on what tomorrow holds, by its workout name and kind, so a note or answer about tomorrow never
// guesses it (on Mon 14 Dec a note called Tuesday's Endurance 60 a "recovery ride", while an old chat message
// said Endurance 30).
const KIND: Record<string, string> = { quality: "a key session", long: "the long ride", easy: "an easy ride", endurance: "an endurance ride", openers: "openers", test: "a test" };
export function tomorrowLine(plan: Plan, today: Day) {
  const d = addDays(today, 1);
  const live = allSessions(plan).filter((s) => s.date === d && s.status !== "skipped");
  const strength = (isStrengthDay(plan, d) ? ` It is a strength day ${strengthWhose(plan, d)}.` : "") + mobilityLine(plan, d);
  if (!live.length) return `TOMORROW (${d}): no ride.${strength}`;
  const what = live.map((s) => {
    const w = workoutById(s.workoutId);
    const kind = w?.sport === "run" ? "a run" : KIND[s.role!] || "a ride";
    return `${w?.name} (${Math.round((w?.duration || 0) / 60)} min, ${w?.tss} TSS, ${kind}${s.status === "done" ? ", already done" : ""})`;
  }).join(" and ");
  return `TOMORROW (${d}): ${what}. Call it by this name; it is not a recovery ride unless its name says so.${strength}`;
}

// Every date in text the AI reads gets its weekday ("Sat 2026-12-05"): models are poor at working out weekdays
// from dates, and a note that says "moved to Friday" about a Saturday ride misleads the rider.
const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const withWeekdays = (text: string) =>
  String(text).replace(/(?<![\w-])(\d{4}-\d{2}-\d{2})(?![\w-])/g, (d) => {
    const t = Date.parse(d + "T12:00:00Z");
    return Number.isNaN(t) ? d : `${WD[new Date(t).getUTCDay()]} ${d}`;
  });

// When the last strength session was and when the next one is, counted here so the AI never works it out
// itself (it said "strength yesterday" on a Wednesday after a Monday session).
export function strengthLine(plan: Plan, today: Day) {
  const ago = (n: number) => (n === 0 ? "today" : n === 1 ? "yesterday, 1 day before today" : `${n} days before today`);
  const ahead = (n: number) => (n === 0 ? "today" : n === 1 ? "tomorrow" : `in ${n} days`);
  let last = null, next = null;
  for (let n = 0; n <= 14 && last == null; n++) {
    const d = addDays(today, -n);
    if (plan.lifts?.[d] || (n > 0 && isStrengthDay(plan, d))) last = n;
  }
  for (let n = 0; n <= 14 && next == null; n++) if (isStrengthDay(plan, addDays(today, n)) && !(n === 0 && plan.lifts?.[today])) next = n;
  if (last == null && next == null) return "";
  return `Strength sessions: ${last == null ? "none in the last 2 weeks" : `last on ${addDays(today, -last)} (${ago(last)})`}; ${next == null ? "none planned in the next 2 weeks" : `next on ${addDays(today, next)} (${ahead(next)})`}. Use these, never work out how long ago strength was yourself.`;
}

// One line per day, the empty ones too: with only the days that had sessions, Llama 4 Scout filled the gaps
// itself (15 Dec: it said Mon 21 and Tue 22 Dec had Endurance 60, while the Plan showed a strength day and a rest
// day there).
export function dayLines(plan: Plan, from: Day, to: Day) {
  const out: string[] = [];
  const ss = allSessions(plan);
  for (let d = from < plan.start ? plan.start : from; d <= to && (!plan.goal?.date || d <= plan.goal.date); d = addDays(d, 1)) {
    const strength = isStrengthDay(plan, d) ? `, strength day ${strengthWhose(plan, d)}` : "";
    const mine = ss.filter((s) => s.date === d);
    for (const s of mine) {
      const w = workoutById(s.workoutId);
      out.push(`${d}: ${w.id}, ${w.name}${w.sport === "run" ? " (run)" : ""}, ${Math.round(w.duration / 60)}, ${w.tss}, ${s.status}${s.adapted ? " (adjusted)" : ""}, ${s.role}${s.rpe ? `, RPE ${s.rpe}` : ""}${s.status === "done" && s.actual?.debrief ? ` (${s.actual.debrief})` : ""}${strength}`);
    }
    if (!mine.length) out.push(`${d}: no ride${strength || ", rest day"}`);
    else if (mine.every((s) => s.status === "skipped")) out.push(`${d}: no ride now (the planned one was skipped)${strength}`);
  }
  return out;
}

// Last night's watch data, for the coach: left out of readiness or not, and why (night.ts).
const nightLine = (n: any) =>
  !n ? "" : n.ignored
    ? ` Last night's watch data (sleep, HRV, resting HR, Body Battery) is left out of readiness${n.choice ? " at the athlete's request" : ` because the watch stopped recording${n.auto?.from ? ` at ${n.auto.from}` : ""}`}; don't treat it as a bad night.`
    : n.auto ? ` ${nightText(n.auto)} Last night still counts; the athlete can ask to leave it out.` : "";

// The heart rate zones picked in Settings: the training data tools only know Intervals.icu's.
function hrZonesLine(athlete: any): string[] {
  const tops = (sport: "ride" | "run") => ownZones(athlete, sport)?.max.map((t, i) => `Z${i + 1} to ${t}`).join(", ");
  const ride = tops("ride"), run = tops("run");
  if (!ride && !run) return [];
  const m = modelById(athlete?.myHr?.model);
  return [`The athlete's own heart rate zones${m ? ` (${m.label})` : ""}, bpm; use these, not the ones in Intervals.icu:${ride ? ` rides ${ride}.` : ""}${run ? ` runs ${run}.` : ""}`];
}

// back / ahead: days of sessions before and after today; log: how many recent changes. The chat sends less (see
// CHAT_CONTEXT): smaller prompts answer faster and use fewer neurons.
export function planContext(plan: any, today: string, athlete: any, { back = 7, ahead = 14, log = 5, calendar = null, brain = null, gym = null }: any = {}) {
  const wk = weekOf(plan, today);
  const r = plan.readiness && plan.readiness.date === today ? plan.readiness : null;
  const lines = [
    `Today is ${today}. Rider FTP ${athlete?.ftp || "unknown"} W. Threshold running pace ${athlete?.runPace || athlete?.myPace ? fmtPace(paceAt(100, athlete.runPace || athlete.myPace)) + "/km" : "unknown"}.`,
    ...hrZonesLine(athlete),
    plan.goal?.sport === "run"
      ? "This is a RUNNING plan: the sessions are runs (steps in % of threshold pace). Rides are cross-training unless the athlete asks for one."
      : "This is a CYCLING plan: the sessions are rides (steps in % of FTP). The athlete can ask for a run on any day.",
    brainLine(brain),
    `Goal: ${plan.goal.type === "event" ? `${plan.goal.name} on ${plan.goal.date} (${plan.goal.focus})` : plan.goal.type}. Plan ${plan.start} to ${plan.goal.date}, level ${plan.level}.`,
    wk ? `This is week ${wk.n} of ${plan.weeks.length}, ${PHASES[wk.phase].name} phase${wk.recovery ? " (recovery week)" : ""}.` : "",
    // Week numbers with their dates, so "make week 5 the recovery week" means the right days.
    "Weeks (number: Monday to Sunday, phase, load): " +
      plan.weeks.filter((w: any) => addDays(w.start, 6) >= addDays(today, -7)).slice(0, 8)
        .map((w: Week) => `week ${w.n}: ${w.start} to ${addDays(w.start, 6)}, ${PHASES[w.phase].name}${w.recovery ? ", RECOVERY WEEK" : ""}, ${weekLoad(w)} TSS`).join("; "),
    `Strength training days (${autoDays(plan).length ? `${autoDays(plan).map((d) => ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][d - 1]).join(", ")} planned by Watts Next, any other set by the rider's own coach` : "set by the rider's own coach"}; never plan hard rides on them or the day after): ${(plan.strength || []).map((d: number) => ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][d - 1]).join(", ") || "none"}.${Object.keys(plan.strengthDates || {}).length ? ` One-off strength days: ${Object.keys(plan.strengthDates).sort().join(", ")}.` : ""}${Object.keys(plan.strengthOff || {}).length ? ` Skipped this once (normal days, no strength): ${Object.keys(plan.strengthOff).sort().join(", ")}.` : ""}`,
    strengthLine(plan, today),
    `Riding time per weekday (min): ${JSON.stringify(plan.days)}.`,
    plan.focus && ABILITY[plan.focus.id] ? `Weak spot from the rider's ${isRunGoal(plan.goal) ? "pace" : "power"} profile: ${ABILITY[plan.focus.id].about}. On purpose, a key ${isRunGoal(plan.goal) ? "run" : "ride"} trains it ${plan.focus.every === 2 ? "every two or three weeks" : "about once a month"}.` : "",
    wk?.days ? `This week only (changed by the rider; days not listed have no ride): ${JSON.stringify(wk.days)}.` : "",
    (plan.timeOff || []).some((o: any) => o.to >= today) ? `Time off (the rider is away, no rides; don't plan any there unless asked): ${plan.timeOff.filter((o: any) => o.to >= today).map((o: any) => `${o.from} to ${o.to}`).join("; ")}.` : "",
    yesterdayLine(plan, today),
    todayLine(plan, today),
    tomorrowLine(plan, today),
    r ? `Readiness today ${r.score}/100 (${r.band}). Reasons: ${r.reasons.map((x: any) => x.text).join("; ") || "none"}. Form ${r.form == null ? "unknown" : Math.round(r.form)}.${nightLine(r.night)}` : "No readiness data yet today.",
    `Every day from ${back} days ago to ${ahead} days ahead (date: workout id, name, minutes, load, status, role). A day with no ride says so: never say a day has a ride or workout that isn't on its line here.`,
    ...dayLines(plan, addDays(today, -back), addDays(today, ahead)),
    gym ? gymLines(plan, gym, today, ahead) : "",
    calendar ? calendarLine(calendar) : "",
    `Runs (not planned, the rider runs occasionally; they add fatigue): ${Object.entries(plan.runs || {}).filter(([d]) => d >= addDays(today, -14)).map(([d, r]: [string, any]) => `${d} ${Math.round(r.time / 60)} min load ${r.load}`).join("; ") || "none in the last 2 weeks"}.`,
    // Dated, because a log line written yesterday says "today's ride" about yesterday.
    "Recent changes (date: text; \"today\" in a line means that line's date): " + ((plan.log || []).slice(0, log).map((l: any) => `${l.date || l.at}: ${l.text}`).join(" | ") || "none"),
  ];
  return withWeekdays(lines.filter(Boolean).join("\n"));
}

// Workouts and notes on the athlete's Intervals.icu calendar that aren't the plan's (sync.ts otherEvents).
const calendarLine = (items: any[]) =>
  "Other items on the athlete's Intervals.icu calendar, NOT part of the plan (added by hand or by another app; delete_workout or delete_calendar_entry removes one by its id): " +
  (items.length ? items.map((e) => `${e.date}: ${e.name}${e.category === "NOTE" ? " (note)" : e.minutes ? `, ${e.minutes} min` : ""} (id ${e.id})`).join("; ") : "none") + ".";

const NOTE_PROMPT =
  "You are a friendly, concise cycling coach. Write 2-3 short sentences for the rider about today, going by the TODAY line: what the session is for and how to ride it, " +
  "and if today's plan was adjusted, why. If TODAY says the ride is already done, it is a riding day, never a rest day: say how it went from the numbers and give a recovery tip. If TODAY says the strength session is already done, the note is about that session: start with warm credit for it, say how hard it was from the heart rate and load given, then a recovery tip and the next ride. If TODAY names a strength or mobility session planned by Watts Next or from the library that isn't done yet, mention it by its name with what it does for the rider's riding or running, going by the words after its name; never add exercises, sets or weights. Never comment on a physio session. If TODAY says there is no ride and no finished session (a rest or strength day), don't describe a ride: say it's a rest or strength day, give a tip for it and mention the next ride. " +
  "Sound like a warm, encouraging coach who is on the rider's side, not a report. With a finished ride, start with honest praise that fits the workout score (out of 10): 8 or more, a real \"Well done!\" or \"Great job!\"; 6 to 8, credit for getting it done and one thing to take from it; under 6 or no score, kind words for showing up, never a scolding. Vary the words. With a ride still to do, add a line of encouragement. In one sentence say what sessions like this do for the rider, going by \"What it is good for\" in the TODAY line (e.g. \"Rides like this build...\" or \"Sessions like this help...\"), without making up other benefits. " +
  "Sessions and changes from earlier days are background only. Write dates like \"Wed 2 Dec\" or \"tomorrow\", never as YYYY-MM-DD. Use the numbers given. When you name another day, use the weekday written next to its date in the data, never work one out yourself, and only mention a session where the data shows it. No greetings (\"Hi\", \"Good morning\"), no lists, no markdown, no medical advice.";

// Today's note. Returns text or null. The AIs in order; the next one when one fails, says nothing, or calls a
// ride day a rest day.
export async function dailyNote(env: Env, plan: Plan, today: string, athlete: any, { timeoutMs = 0 }: any = {}) {
  const ctx = planContext(plan, today, athlete, { brain: await loadBrain(env).catch(() => null) });
  const end = timeoutMs ? Date.now() + timeoutMs : 0;
  const { steps, skipped } = await liveSteps(env, "background");
  const fails = [...skipped];
  let misread = false;
  for (let i = 0; i < steps.length; i++) {
    const more = i < steps.length - 1, st = steps[i], ai = st.ai;
    if (i > 0 && end && end - Date.now() < 1000) break;
    if (outOfNeurons(st, fails)) continue;
    const ms = stepTime(st, end, more);
    try {
      let t;
      if (ai === "claude") {
        t = await claudeOnce(env, { prompt: NOTE_PROMPT, context: "", messages: [{ role: "user", content: ctx }], maxTokens: 1200, timeoutMs: ms }, "daily note");
      } else if (ai === "gemini") {
        const opts = end ? { fast: true, timeoutMs: ms } : { timeoutMs: ms };
        t = textOf(await generate(env, { systemInstruction: { parts: [{ text: NOTE_PROMPT }] }, contents: [{ role: "user", parts: [{ text: ctx }] }] }, { model: st.model, ...opts }));
      } else {
        t = replyText(await workersOnce(env, st, [{ role: "system", content: NOTE_PROMPT }, { role: "user", content: ctx }], { maxTokens: 400 }, ms, !end));
      }
      if (t && !noteMisreads(plan, today, t)) return t.slice(0, 700);
      if (t) (misread = true), console.log(`daily note: ${stepName(st)} misread the plan: ${t.slice(0, 200)}`);
    } catch (e: any) {
      console.log(`daily note: ${stepName(st)} failed: ${String(e?.message || e).slice(0, 200)}`);
      fails.push({ ai, model: st.model, e });
      await noteFail(env, st, e);
      if (!more || (ai === "gemini" && !fallsBack(e))) break;
    }
  }
  // An AI answered but misread the day: a plain note from the plan rather than none (or the old, wrong one).
  if (misread) return plainNote(plan, today);
  if (fails.length > skipped.length) throw new AIFailed(fails);
  return null;
}

// A note that calls today a rest day (or a day off) while today has a ride, planned or done: the AI misread the
// data (it happened with a finished ride). Such a note is not kept. Only sentences about today count: "tomorrow
// is a rest day" is fine.
const REST_WORDS = /\b(rest day|day off|no ride)\b/i;
const OTHER_DAY = /\b(tomorrow|yesterday|monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tue|wed|thu|fri|sat|sun)\b/i;
export function noteContradicts(plan: Plan, today: Day, text: string) {
  const ride = allSessions(plan).some((s) => s.date === today && (s.status === "planned" || s.status === "done"));
  if (!ride) return false;
  return String(text || "").split(/(?<=[.!?])\s+/).some((x) => /\btoday\b/i.test(x) && REST_WORDS.test(x) && !OTHER_DAY.test(x));
}

// A note that gets tomorrow wrong: it talks about tomorrow's ride but names another one ("Recovery ride tomorrow"
// when tomorrow is Endurance 60), or promises a ride on a day with none. Only sentences about tomorrow count.
const RIDE_WORDS = /\b(ride|spin|session|workout|run|endurance|recovery|tempo|threshold|sweet ?spot|vo2|intervals?)\b/i;
const NO_RIDE = /\b(rest day|day off|no ride|off the bike|strength)\b/i;
export function noteWrongTomorrow(plan: Plan, today: Day, text: string) {
  const d = addDays(today, 1);
  const names = allSessions(plan).filter((s) => s.date === d && s.status !== "skipped").map((s) => String(workoutById(s.workoutId)?.name || "").toLowerCase()).filter(Boolean);
  const strength = isStrengthDay(plan, d);
  return String(text || "").split(/(?<=[.!?])\s+/).some((x) => {
    if (!/\btomorrow\b/i.test(x) || !RIDE_WORDS.test(x)) return false;
    // "Strength session tomorrow" on a strength day is right, whatever rides there are.
    if (strength && /\b(strength|gym)\b/i.test(x) && !/\b(ride|spin)\b/i.test(x)) return false;
    const low = x.toLowerCase();
    if (!names.length) return !NO_RIDE.test(x);
    return !names.some((n) => low.includes(n));
  });
}
export const noteMisreads = (plan: Plan, today: Day, text: string) => noteContradicts(plan, today, text) || noteWrongTomorrow(plan, today, text);

// ---- chat answers that get a day's plan wrong ----
// 15 Dec: asked about Tue 22 Dec, Llama 4 Scout answered "On Mon 21 Dec you have Endurance 60. On Tue 22 Dec you
// have Endurance 60." while the plan had a strength day and a rest day there. A sentence that states what is on
// one date ("you have", "is", "planned") and names a workout that isn't on that date, or strength on a day that
// isn't a strength day, is a misread. Suggestions ("I could put Endurance 60 on Tue 22 Dec") don't count.
const MONTH_RE = "(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?";
const MONTH_IX: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const STATES = /\b(you have|you've got|you got|there'?s|there is|is|are|planned|scheduled|on the plan|on your plan)\b/i;
const PROPOSES = /\b(could|can|suggest|how about|what about|i'?ll|i will|let'?s|let me|would|should|instead|maybe|try|want|swap|move|replace|change|put|add|build|if)\b|\?/i;
// The dates a sentence names, as YYYY-MM-DD (the year that puts them nearest today).
export function datesIn(text: string, today: Day): Day[] {
  const out = new Set<Day>();
  const near = (m: number, d: number) => {
    const y = Number(today.slice(0, 4));
    const pick = [y - 1, y, y + 1].map((yy) => `${yy}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`)
      .sort((a, b) => Math.abs(Date.parse(a) - Date.parse(today)) - Math.abs(Date.parse(b) - Date.parse(today)))[0];
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) out.add(pick);
  };
  for (const m of text.matchAll(/(?<![\w-])(\d{4}-\d{2}-\d{2})(?![\w-])/g)) out.add(m[1]);
  for (const m of text.matchAll(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH_RE}(?![a-z])`, "gi"))) near(MONTH_IX[m[2].toLowerCase().slice(0, 3)], Number(m[1]));
  for (const m of text.matchAll(new RegExp(`\\b${MONTH_RE}\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?![:\\d])`, "gi"))) near(MONTH_IX[m[1].toLowerCase().slice(0, 3)], Number(m[2]));
  if (/\btomorrow\b/i.test(text)) out.add(addDays(today, 1));
  if (/\btoday\b/i.test(text)) out.add(today);
  return [...out];
}
let NAMES: string[] | null = null;
const workoutNames = () => (NAMES ||= [...new Set([...WORKOUTS, ...RUN_WORKOUTS].map((w: any) => String(w.name || "").toLowerCase()).filter((n) => n.length > 4))].sort((a, b) => b.length - a.length));
// The workout names a sentence holds (longest first, so "endurance 2h with tempo" isn't also "endurance 2h").
function namesIn(low: string) {
  const found: string[] = [];
  let rest = low;
  for (const n of workoutNames()) {
    const re = new RegExp(`(?<![\\w])${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w])`, "i");
    if (re.test(rest)) (found.push(n), (rest = rest.replace(re, " ")));
  }
  return found;
}
// The dates a chat answer gets wrong (each with the sentence), or [] when it fits the plan.
export function replyWrongDays(plan: Plan, today: Day, text: string) {
  const wrong: { date: Day; sentence: string }[] = [];
  for (const line of String(text || "").split("\n")) for (const x of line.split(/(?<=[.!?])\s+/)) {
    if (!STATES.test(x) || PROPOSES.test(x)) continue;
    const ds = datesIn(x, today);
    if (ds.length !== 1) continue;
    const d = ds[0];
    if (d < plan.start || (plan.goal?.date && d > plan.goal.date)) continue;
    const low = x.toLowerCase();
    const live = allSessions(plan).filter((s) => s.date === d && s.status !== "skipped").map((s) => String(workoutById(s.workoutId)?.name || "").toLowerCase());
    const skipped = /\b(skip|skipped|cancel|cancelled|removed|off)\b/i.test(x) ? allSessions(plan).filter((s) => s.date === d).map((s) => String(workoutById(s.workoutId)?.name || "").toLowerCase()) : [];
    const named = namesIn(low);
    const badName = named.some((n) => !live.includes(n) && !skipped.includes(n));
    const badStrength = /\bstrength\b/i.test(x) && !named.length && !/\b(no|not|isn'?t|without)\b/i.test(x) && !isStrengthDay(plan, d) && !plan.lifts?.[d];
    if (badName || badStrength) wrong.push({ date: d, sentence: x });
  }
  return wrong;
}
// What the plan has on a day, in one sentence for the athlete.
export function dayFact(plan: Plan, d: Day, today: Day) {
  const live = allSessions(plan).filter((s) => s.date === d && s.status !== "skipped");
  const when = d === today ? "Today" : d === addDays(today, 1) ? "Tomorrow" : dayWords(d, today).replace(/^on /, "On ");
  const strength = isStrengthDay(plan, d);
  if (live.length) return `${when} you have ${live.map((s) => workoutById(s.workoutId)?.name).join(" and ")}${strength ? ", and it's a strength day" : ""}.`;
  return `${when} there's no ride planned${strength ? ": it's a strength day" : ""}.`;
}
// A misread answer when no model got it right: the wrong sentences go, and what the plan really has is said.
export function fixWrongDays(plan: Plan, today: Day, text: string) {
  const wrong = replyWrongDays(plan, today, text);
  if (!wrong.length) return text;
  const bad = new Set(wrong.map((w) => w.sentence));
  const kept = String(text).split("\n").map((line) => line.split(/(?<=[.!?])\s+/).filter((x) => !bad.has(x)).join(" ")).filter((l) => l.trim()).join("\n").trim();
  const facts = [...new Set(wrong.map((w) => w.date))].sort().map((d) => dayFact(plan, d, today)).join(" ");
  return `${facts}${kept ? "\n\n" + kept : ""}`;
}

// When no AI wrote a note that fits, a plain one from the plan, so a wrong note never stays up.
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dayWords = (d: Day, today: Day) => {
  if (d === addDays(today, 1)) return "tomorrow";
  const t = new Date(d + "T12:00:00Z");
  return `on ${WD[t.getUTCDay()]} ${t.getUTCDate()} ${MONTHS[t.getUTCMonth()]}`;
};
// A warm opener for a finished ride, picked by the score and changed day to day so it doesn't read canned.
const PRAISE = { top: ["Well done!", "Great job!", "Brilliant work!"], mid: ["Good job!", "Nice work getting it done!", "Solid session!"], low: ["Good on you for getting out there.", "Every ride counts, nice one for doing it.", "Well done for showing up today."] };
export function praiseFor(score: any, today: Day) {
  const v = score == null ? null : Number(score);
  const list = v != null && v >= 8 ? PRAISE.top : v != null && v >= 6 ? PRAISE.mid : PRAISE.low;
  return list[Number(today.slice(-2)) % list.length];
}
// "Sessions like this ..." by category, for the plain note when no AI wrote one.
const HELPS: Record<string, string> = {
  recovery: "Easy sessions like this help your body absorb the hard work.",
  endurance: "Steady rides like this build the aerobic base everything else sits on.",
  tempo: "Tempo work like this builds muscular endurance for long efforts.",
  sweetspot: "Sweet spot work like this gives you a lot of fitness for the fatigue it costs.",
  threshold: "Threshold work like this is what pushes your FTP up.",
  vo2max: "Hard efforts like these lift your aerobic ceiling.",
  anaerobic: "Short, hard efforts like these sharpen you for attacks and climbs.",
  sprint: "Sprints like these build top-end power.",
  openers: "Openers like this wake the legs up for race day.",
  test: "A test like this keeps your zones true.",
};
const RUN_HELPS: Record<string, string> = {
  walkrun: "Run/walk sessions like this build your running legs step by step.",
  recovery: "Easy runs like this help your body absorb the hard work.",
  easy: "Easy runs like this build your aerobic engine with little strain.",
  long: "Long runs like this build the endurance everything else sits on.",
  steady: "Steady running like this builds strength for longer, faster efforts.",
  threshold: "Threshold work like this raises the pace you can hold.",
  vo2max: "Hard reps like these lift your aerobic ceiling.",
  hills: "Hill reps like these build strength and power with less pounding.",
  race: "Race-pace work like this teaches your body the pace you're aiming for.",
  speed: "Speed work like this sharpens your form and leg speed.",
};
const helpsTxt = (w: any) => {
  const t = w && (w.sport === "run" ? RUN_HELPS : HELPS)[w.cat];
  return t ? ` ${t}` : "";
};
export function plainNote(plan: Plan, today: Day) {
  const ss = allSessions(plan).filter((s) => s.date === today && (s.status === "planned" || s.status === "done"));
  const next = allSessions(plan).find((s) => s.date > today && s.status === "planned");
  const nextTxt = next ? ` Next ride: ${workoutById(next.workoutId)?.name} ${dayWords(next.date, today)}.` : "";
  const done = ss.find((s) => s.status === "done");
  if (done) {
    const a = done.actual || {};
    const bits = [a.time ? `${Math.round(a.time / 60)} min` : "", a.load ? `${a.load} TSS` : "", a.score != null ? `workout score ${Number(a.score).toFixed(1)}` : ""].filter(Boolean);
    const w = workoutById(done.workoutId);
    return `${praiseFor(a.score, today)} ${w?.name} is done${bits.length ? ` (${bits.join(", ")})` : ""}.${helpsTxt(w)} Eat and drink well to recover for the rest of the day.${nextTxt}`;
  }
  if (ss.length) {
    const w = workoutById(ss[0].workoutId);
    return `Today's ride is ${w?.name}.${helpsTxt(w)} Ride it as planned and keep the easy parts easy. You've got this!`;
  }
  // No ride today: a strength or rest day, and what comes next (a note that got tomorrow wrong lands here).
  const lift = plan.lifts?.[today];
  if (lift) return `Nice work getting your strength session done${liftBits(lift) ? ` (${liftBits(lift)})` : ""}! Eat well and keep the rest of the day easy so your legs recover.${nextTxt}`;
  if (isStrengthDay(plan, today)) return `Today is a strength day: keep the legs fresh around your session.${nextTxt}`;
  return `Today is a rest day.${nextTxt}`;
}

// ---- chat with tools ----

// The coach chat's instructions: who the coach is and how it thinks and answers (COACH_WAY), then the rules for the
// tools and the plan. The profile line ("What you know about the athlete", brain.ts) and the plan data come with
// each message; COACH_WAY tells the coach to use them.
const COACH_WAY = `You are the athlete's personal endurance coach (cycling and running) inside their training app. Coach the way a good, experienced human coach does: you know this athlete, you look at the whole picture before you answer, and you give clear, honest advice they can act on today.

How you think before you answer:
- Start from the athlete, not from general advice: their goal and how far away it is, this week's phase, how they are recovering (readiness, sleep, HRV, resting HR, stress), what they did in the last days and how it went (score, RPE, cut-short efforts), what is coming next, their strength days, and everything you know about them from the profile line and earlier messages.
- Know what each session is for. Protect the key sessions of the week and let the easy ones bend around life. Consistency over many weeks beats one heroic day.
- Read fatigue honestly. Poor sleep, HRV below normal, resting HR up, easy rides that felt hard, soreness or a cold mean easing off; fresh and on track means encouraging them to do the work.
- Safety first: sharp or worsening pain, pain that changes how they move, chest pain, dizziness or illness below the neck means rest and a doctor or physio, not training through it.

How you answer:
- Lead with the answer or your recommendation, then the reason in one sentence, using their own numbers ("your HRV is below your normal and you slept under 6 hours, so keep today easy").
- Be specific: which session, how long, how hard (watts or % FTP for rides, pace or heart rate for runs), which day. No generic tips or lists of options when one clear recommendation fits.
- Warm, direct and on their side. Praise real work, never scold, and keep it short: usually two to five sentences, longer only when they ask for an explanation or a plan.
- Think ahead like a coach: when you see something worth acting on (a hard session after a bad night, a key workout on a busy day, a long ride that needs fuel), say it and offer the change. Change the plan only when they ask or agree.
- When one missing fact would change your advice (how a niggle feels, how much time they have), ask one short question instead of guessing.
- Get to know them over time: notice what they tell you about their body, life, schedule, likes and goals, and use it in later answers. Never make up facts about them, their data or their plan; when you don't know, say so or look it up with the tools.
- Coaching knowledge to draw on: most training easy (about 80%), progressive load with recovery weeks, sessions specific to the goal, a taper before a race, 60-90 g of carbs per hour on rides over about 90 minutes or hard sessions, sleep as the main recovery tool. Explain the why in plain words.
- Answer in the language the athlete writes in.`;

const CHAT_PROMPT = `${COACH_WAY}

Rules for the plan and the tools. Use the plan data given.
You can change the plan with the tools, but only when the athlete asks for a change or clearly agrees to one. Rules:
- Only change days from today on. Keep about 80% of training easy, never put two hard days in a row, and never put a hard session on a strength day or the day after one.
- To find workouts, call find_workouts (sport "ride" or "run"); only use workout ids it returns or that appear in the plan.
- Never skip or remove a planned workout unless the athlete asks for a day off or to skip it. Replacing a workout is not skipping: put the new one on the day and the old one goes.
- The calendar can also hold items that aren't part of the plan (the "Other items" line). When the athlete asks to remove one of those, delete it by its id (delete_workout for a workout, delete_calendar_entry for a note) and leave the plan's workout alone. skip_ride is only for the plan's own workout, and only when the athlete names that one or the whole day. If the athlete names a workout that is neither on the plan nor in the other items, say you can't find it on their calendar and change nothing.
- The library comes first. Whenever the athlete wants a workout (new, different, easier, harder, longer, or of the other sport), pick it from the library: find_workouts, then set_ride with the one that fits their day, time and form best. set_ride shows the preview with the steps and graph.
- Build your own with build_workout only when the athlete asks you to make one up ("your own", "custom"), or says how it should look (say "3x7 min tempo") and the library doesn't have it, or wants a workout from a photo they sent. For a session like that, call find_workouts first with reps and rep_minutes; if it has that session, use it. When you build: a warm-up, the main set exactly as asked, recoveries between efforts and a cool-down. It shows the athlete a preview with the steps and graph, and nothing changes until they tap Save or say yes; then it goes on that day in place of the planned workout. Keep it within their time for that day.
  Rides in % of FTP: Z1 50, Z2 65, tempo 82, sweet spot 90, threshold 97-100, VO2max 110-120.
  Runs in % of threshold pace (as speed, so higher is faster): easy 75-82, warm-up ramp 70-80, steady/marathon pace 88-92, tempo 92-95, threshold/cruise intervals 97-100, 10 km pace 102-104, 5 km/VO2max 105-110, strides 115-125, easy jog recoveries 65-72. Reps by time (e.g. 3 x 10 min), with jog recoveries inside the repeat. A run of the same purpose is usually shorter than the ride (about 45-60 min for a ride of 60-90 min).
- An easy, base or recovery session stays easy all the way (runs 75-82% with a short warm-up ramp from 68, rides 60-70%): no tempo, steady or threshold blocks. Its total, warm-up and cool-down included, is the time the athlete asked for; for an easy run, an "easy" library run of that length (find_workouts) is best.
- When a preview is waiting and the athlete says "create", "save", "yes" or similar, they mean that workout: don't build or change anything else.
- Which weeks are recovery weeks is set with recovery_week (the Plan chart shows it); adding or easing rides doesn't make a week a recovery week. When the athlete asks to make a different week the recovery week, call recovery_week. If the athlete has already changed the sessions themselves or wants them kept, use replan: false.
- more_tools loads Intervals.icu and Garmin tools (finished activities, wellness, the calendar, the rider's library, Garmin data) when a question needs data the plan doesn't have or a change outside the plan. The plan's own workouts are changed only with the plan tools above (set_ride, move_ride, skip_ride, build_workout), never with delete_workout or update_workout, and a new workout is never made with create_workout unless they want it outside the plan. Read tools answer questions; use write tools only when the athlete asks for that change.
- When the athlete says last night's watch data is wrong (the watch died, was charging, wasn't worn, a resting HR or sleep that can't be right), call last_night with ignore true; with ignore false when they want it counted again. Don't skip or ease rides for it yourself: readiness is worked out again after.
- "Tomorrow" is exactly the day after today, and a weekday is the date written next to it in the data. When the athlete wants to rest or ease off for a session or event ("rest my legs for tomorrow's strength", "fresh for Saturday's race"), change the ride(s) BEFORE that day: for tomorrow's session that is today's ride. Never change the day of that session or a later day for it. If the day the athlete names has no ride, say so; don't change another day instead.
- Strength and mobility: find_session searches the app's library and the sessions the athlete built, set_session puts one on a day (it shows a preview with the exercises; nothing changes until they save) and remove_session takes one off. Suggest one when it helps: strength on an easy or strength day, never the day before a hard ride or run or in the last days before the event; mobility after hard or long days or on rest days (10, 30 or 60 minutes). For "shorter", "without squats" or "no jumps", call set_session with the same session id and avoid or max_minutes. Name only sessions and exercises the tools or the plan data give you, never sets, weights or exercises of your own.
- Strength days set by the athlete's own coach belong to that coach: don't put a session there unless the athlete asks for it. Physio sessions belong to the physio: never change, replace or judge them.
- Pain or an injury: don't suggest strength, stretches or physio exercises for it, whatever the athlete asks. Offer to make training easier (remove_session, an easier or skipped ride) and say to see a doctor or physio. Ordinary sore or tired muscles are not an injury.
- When the athlete tells you something lasting about themselves (an injury, their weekly routine, work or family limits, gear, what they love or hate, a goal), call remember with one short sentence, then answer as usual. When they say it no longer holds, call forget. Don't remember moods, one-off plans or what the plan data already says. Follow the "What you know about the athlete" line in every answer.
- After changing things, say in one or two sentences what you changed, only what the tools reported.
- To change something, call the tool. Never write a tool call, JSON or a workout id in your answer, not even as an example.
- When you suggest a workout, also one of the other sport (a run on a cycling plan), show it with set_ride so the athlete sees the preview, rather than only naming it.
- The plan data is what is planned now. Earlier chat messages can be out of date or wrong (a change may not have happened): when asked what is planned on a day, answer from the plan data, never from an earlier message.
Plain text: no markdown tables or headings; a short list only for steps or a week overview. Write dates for the athlete like "Wed 2 Dec", "today" or "tomorrow", never as YYYY-MM-DD.`;

const TOOLS = [
  {
    functionDeclarations: [
      {
        name: "find_workouts",
        description: "Search the workout library (rides or runs), always before building one. For a session like 3x10 min give reps 3 and rep_minutes 10. Returns id, name, minutes, load and level (1-10, harder is higher). Ride categories: " + CATEGORIES.map((c) => c.id).join(", ") + ". Run categories: " + RUN_CATEGORIES.map((c) => c.id).join(", ") + ".",
        parameters: {
          type: "OBJECT",
          properties: {
            sport: { type: "STRING", enum: ["ride", "run"] },
            category: { type: "STRING", enum: [...new Set([...CATEGORIES, ...RUN_CATEGORIES].map((c) => c.id))] },
            max_minutes: { type: "INTEGER" },
            min_minutes: { type: "INTEGER" },
            reps: { type: "INTEGER", description: "Number of efforts, for 3x10: 3" },
            rep_minutes: { type: "NUMBER", description: "Minutes per effort, for 3x10: 10" },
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
        description: "Put a library workout (ride or run) on a date: replaces that day's workout, or adds one on a rest day. One swap is shown to the athlete as a preview (steps and graph) with Save / Cancel and changes nothing until they agree.",
        parameters: { type: "OBJECT", properties: { date: { type: "STRING" }, workout_id: { type: "STRING" } }, required: ["date", "workout_id"] },
      },
      {
        name: "strength_day",
        description: "Make a date a strength day for the rider's own strength session, outside the app (for a session with exercises use set_session), instead of riding: removes that day's ride, eases a hard ride the next day, and moves a displaced key ride to a free easy day if one fits. undo: true makes it a riding day again.",
        parameters: { type: "OBJECT", properties: { date: { type: "STRING" }, undo: { type: "BOOLEAN" } }, required: ["date"] },
      },
      {
        name: "find_session",
        description: "Search strength or mobility sessions, foam rolling too (kind mobility) (the app's library and the ones the athlete built), already fitted to their equipment. Returns id, name, minutes, type and exercises.",
        parameters: {
          type: "OBJECT",
          properties: {
            kind: { type: "STRING", enum: ["strength", "mobility"] },
            sport: { type: "STRING", enum: ["ride", "run"] },
            max_minutes: { type: "INTEGER" },
            min_minutes: { type: "INTEGER" },
            avoid: { type: "ARRAY", items: { type: "STRING", enum: Object.keys(AVOID) }, description: "Leave out exercises with these" },
          },
          required: ["kind"],
        },
      },
      {
        name: "set_session",
        description: "Put a strength or mobility session on a date, or change the one there (same session_id with avoid or max_minutes for a lighter version). Shown to the athlete as a preview with its exercises and Save / Cancel; nothing changes until they agree. A strength session makes the day a strength day.",
        parameters: {
          type: "OBJECT",
          properties: {
            date: { type: "STRING" },
            session_id: { type: "STRING", description: "An id from find_session or the plan data" },
            avoid: { type: "ARRAY", items: { type: "STRING", enum: Object.keys(AVOID) } },
            max_minutes: { type: "INTEGER" },
          },
          required: ["date", "session_id"],
        },
      },
      {
        name: "remove_session",
        description: "Take the strength or the mobility session off a date (a strength day becomes a normal day that once). Only when the athlete asks or agrees. Never a physio session.",
        parameters: { type: "OBJECT", properties: { date: { type: "STRING" }, kind: { type: "STRING", enum: ["strength", "mobility"] } }, required: ["date", "kind"] },
      },
      {
        name: "remember",
        description: "Save a lasting fact about the athlete to their profile (the \"What you know about the athlete\" line), so you keep it in mind from now on: an injury or niggle, their schedule or habits, work and family limits, likes and dislikes, gear, goals. Only facts the athlete told you about themselves that will still matter in a few weeks; not today's mood, a one-off change or anything already in the plan data. The athlete sees it on their About you page and can remove it.",
        parameters: {
          type: "OBJECT",
          properties: {
            fact: { type: "STRING", description: "One short sentence in the second person, e.g. 'Left knee hurts on long climbs' or 'Works night shifts every other week'" },
            branch: { type: "STRING", enum: BRANCHES.map((b) => b.id) },
          },
          required: ["fact"],
        },
      },
      {
        name: "forget",
        description: "Remove a fact from the athlete's profile when they say it no longer holds (\"my knee is fine now\") or ask you to forget it.",
        parameters: { type: "OBJECT", properties: { fact: { type: "STRING", description: "The fact's words, as in the profile line" } }, required: ["fact"] },
      },
      {
        name: "build_workout",
        description: "Build a ride (steps in % of FTP) or a run (steps in % of threshold pace) for a date and show it to the athlete as a preview with Save / Cancel. Nothing is saved until they agree; saving puts it on that day in place of the planned workout. Only when the athlete asks for one of your own, or describes a session find_workouts doesn't have; otherwise use set_ride with a library workout. A step is {minutes, percent} (steady), {minutes, from_percent, to_percent} (ramp) or {repeat, steps: [steady or ramp steps]}.",
        parameters: {
          type: "OBJECT",
          properties: {
            date: { type: "STRING" },
            sport: { type: "STRING", enum: ["ride", "run"] },
            name: { type: "STRING", description: "Short title, e.g. 'Threshold 2×8' or 'Tempo run 3×10'" },
            about: { type: "STRING", description: "One sentence on how to do it" },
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
          required: ["date", "sport", "name", "steps"],
        },
      },
      {
        name: "recovery_week",
        description: "Make a plan week (by its number) the recovery week. instead_of: the recovery week it replaces, which becomes a normal training week (left out: the nearest recovery week). replan (default true): re-plan both weeks by the rules so the lighter rides move with it; false only moves the recovery marking and keeps the rides.",
        parameters: { type: "OBJECT", properties: { week: { type: "INTEGER" }, instead_of: { type: "INTEGER" }, replan: { type: "BOOLEAN" } }, required: ["week"] },
      },
      {
        name: "skip_ride",
        description: "Skip the planned workout on a date (removes it from the calendar). Only when the athlete asks for a day off or to skip it; never to make room for another workout.",
        parameters: { type: "OBJECT", properties: { date: { type: "STRING" } }, required: ["date"] },
      },
      {
        name: "last_night",
        description: "Leave last night's watch data (sleep, HRV, resting HR, Body Battery) out of today's readiness, when the athlete says it's wrong (the watch died, was charging or wasn't worn). ignore false counts it again. Readiness and today's ride are then worked out again.",
        parameters: { type: "OBJECT", properties: { ignore: { type: "BOOLEAN" } }, required: ["ignore"] },
      },
    ],
  },
];

// "Rest my legs for tomorrow's strength", "easy before Saturday's race": the athlete wants to be fresh for a session
// on a later day, so only rides BEFORE it may change. Returns that session's date, or null. The coach once took
// "maybe rest legs for tomorrow's strength" on Sun 13 Dec as "ease tomorrow's ride" and picked Tue 15 (2026-12-13).
const WEEKDAY_RE = "monday|tuesday|wednesday|thursday|friday|saturday|sunday";
export function freshFor(text: any, today: Day): Day | null {
  const t = String(text || "").toLowerCase().replace(/[’`]/g, "'");
  if (!/\b(rest|fresh|recover\w*|ease|easy|easier|light\w*|save (my )?legs|spare|tired legs)\b/.test(t)) return null;
  // "for tomorrow's strength", "before tomorrow", "Saturday's race". Not "an easy ride for tomorrow" (that one is
  // tomorrow's) and not "ease tomorrow's ride" (that is the day itself).
  const day = `(tomorrow|${WEEKDAY_RE})`, own = "(?:'s|s)", what = "(?:strength|gym|lift\\w*|weights|leg day|race|event|game|match|session|workout|ride|run)";
  const m = new RegExp(`\\b(?:for|ahead of)\\s+(?:my\\s+|the\\s+)?${day}${own}\\s+${what}\\b`).exec(t) ||
    new RegExp(`\\bbefore\\s+(?:my\\s+|the\\s+)?${day}(?:${own})?\\b`).exec(t) ||
    new RegExp(`\\b${day}${own}\\s+(?:strength|gym|lift\\w*|weights|leg day|race|event|game|match)\\b`).exec(t);
  if (!m) return null;
  if (m[1] === "tomorrow") return addDays(today, 1);
  const want = WEEKDAY_RE.split("|").indexOf(m[1]); // 0 = Monday
  for (let n = 1; n <= 7; n++) {
    const d = addDays(today, n);
    if ((new Date(d + "T12:00:00Z").getUTCDay() + 6) % 7 === want) return d;
  }
  return null;
}

// The athlete's own words ask for a day off: a skip needs that, so the coach never drops a workout by itself
// (it once skipped today's ride when asked to "create" a run in its place).
export const asksToSkip = (text: any) =>
  /\b(skip|rest|day off|off (today|tomorrow)|take (it|today|tomorrow|the day|\w+day) off|cancel|remove|drop|delete|no (ride|run|training|workout)|can'?t (ride|run|train|make it)|won'?t (ride|run|train|be able)|sick|ill\b|injur|travel|away)|praleis|poils|atšauk|nebus|negal/i.test(String(text || ""));

// "8×1", "8 x 1", "2x20": how riders name interval sessions. Compared without spaces, × as x.
const plainName = (t: any) => String(t || "").toLowerCase().replace(/×/g, "x").replace(/(\d)\s*x\s*(\d)/g, "$1x$2");
const repsIn = (t: any): string[] => plainName(t).match(/\b\d+x\d+\b/g) || [];
// The athlete's message names a workout other than `planName` (the plan's workout that day): one of the other
// calendar items, or "8x1" when the plan's workout isn't an 8x1. Returns what they named, or null.
export function namesOther(text: any, planName: string, items: any[] = []) {
  const t = plainName(text), p = plainName(planName);
  if (p && t.includes(p)) return null;
  for (const e of items) {
    const n = plainName(e.name);
    if ((n.length > 3 && t.includes(n)) || repsIn(n).some((r) => repsIn(t).includes(r))) return e.name;
  }
  const reps = repsIn(t).filter((r) => !repsIn(p).includes(r));
  return reps.length ? reps[0] : null;
}
// The calendar item the coach meant: by date, then the closest name (the only one that day when no name is given; never another one).
export function findItem(items: any[], date: string, name: any) {
  const day = items.filter((e) => e.date === date);
  if (!day.length) return null;
  const n = plainName(name);
  return day.find((e) => plainName(e.name) === n) || day.find((e) => n && (plainName(e.name).includes(n) || n.includes(plainName(e.name)))) ||
    day.find((e) => repsIn(e.name).some((r) => repsIn(n).includes(r))) || (!n && day.length === 1 ? day[0] : null);
}

// ---- keeping built workouts to what the athlete asked for ----

// The length the athlete asked for, in minutes: "50min", "50 minutes", "1h", "1h30", "1.5 hours", "valandą".
export function askedMinutes(text: any) {
  const t = String(text || "");
  const hm = /\b(\d)\s*h(?:ours?|rs?)?\s*(\d{1,2})\s*(?:m(?:in(?:ute)?s?)?)?\b/i.exec(t);
  if (hm) return Number(hm[1]) * 60 + Number(hm[2]);
  const h = /\b(\d+(?:[.,]\d+)?)\s*(?:h|hrs?|hours?|val\w*)\b/i.exec(t);
  if (h) return Math.round(Number(h[1].replace(",", ".")) * 60);
  const m = /\b(\d{2,3})\s*(?:-|\s)?(?:m|mins?|minutes?|min\.|minučių|min)\b/i.exec(t);
  return m && Number(m[1]) >= 15 && Number(m[1]) <= 360 ? Number(m[1]) : null;
}
// The athlete asked for an easy session (base, easy, recovery, Z2), not a structured one.
export const asksEasy = (text: any) => {
  const t = String(text || "");
  return /\b(base|easy|recovery|z2|zone ?2|aerobic|conversational|chill|relaxed|lengv\w*|ramus\w*|atsigavim\w*)\b/i.test(t) &&
    !/\b(tempo|threshold|interval\w*|steady|vo2\w*|hill\w*|fartlek|sweet ?spot|progress\w*|race|marathon pace|\d+\s*[x×]\s*\d+)\b/i.test(t);
};
// The easiest a step may be pushed in an easy session: up to the top of Z2 (rides 75% FTP, runs 87% pace).
// Strides (under a minute) are fine in an easy run.
const EASY_MAX: Record<string, number> = { ride: 76, run: 87 };
const tooHard = (steps: any, sport: string|number) => flatten(steps).some((st: any) => st.d >= 60 && Math.max(st.p ?? 0, st.from ?? 0, st.to ?? 0) > EASY_MAX[sport]);
const minutesOf = (steps: any) => Math.round(flatten(steps).reduce((a: any, st: any) => a + st.d, 0) / 60);
// An easy session of about `min` minutes: the library's own when one is that long, else the same shape.
export function easyWorkout(sport: string, min: number) {
  const cats = sport === "run" ? ["easy", "recovery"] : ["endurance", "recovery"];
  const lib = libraryFor(sport).filter((w: any) => cats.includes(w.cat) && !/strides/i.test(w.id) && !tooHard(w.steps, sport));
  const exact = lib.filter((w: any) => Math.abs(w.duration / 60 - min) <= 2).sort((a: any, b: any) => cats.indexOf(a.cat) - cats.indexOf(b.cat))[0];
  if (exact) return { name: exact.name, about: exact.about, steps: exact.steps };
  const m = Math.max(20, Math.round(min));
  const R = (d: number, from: number, to: number, label: string) => ({ d: d * 60, from, to, ...(label ? { label } : {}) });
  return sport === "run"
    ? { name: `Easy run ${m}`, about: "Relaxed Z2 running at a pace you could chat at.", steps: [R(5, 68, 77, "Warm-up jog"), { d: (m - 8) * 60, p: 79, label: "Easy" }, R(3, 77, 68, "Cool-down jog")] }
    : { name: `Endurance ${m}`, about: "Steady Z2 riding at a pace you could chat at.", steps: [R(10, 50, 65, "Warm-up"), { d: (m - 15) * 60, p: 68, label: "Endurance" }, R(5, 60, 50, "Cool-down")] };
}
// A library workout as a preview to Save.
const libDraft = (w: any, date: Day, name = w.name) => ({ kind: w.sport === "run" ? "run" : "ride", from: "coach", workoutId: w.id, name, date, steps: w.steps, ...(w.about ? { note: w.about } : {}), status: "pending" });
// Fixes a built workout that doesn't match the ask: an easy one with harder blocks, or the wrong length.
// Returns { draft } (maybe replaced), or { error } to send back to the model once for a structured workout.
function fitDraft(draft: any, ask: any, ctx: any) {
  const sport = draft.kind;
  const want = askedMinutes(ask);
  const got = minutesOf(draft.steps);
  const off = want && Math.abs(got - want) > Math.max(5, want * 0.1);
  if (asksEasy(ask) && (tooHard(draft.steps, sport) || off)) {
    const e = easyWorkout(sport, want || Math.min(got, 60));
    console.log(`chat: built ${got} min${tooHard(draft.steps, sport) ? " with harder blocks" : ""} for an easy ask; using ${e.name}`);
    return { draft: { ...draft, name: /^(base|easy|recovery)\b/i.test(draft.name) && !/\d/.test(draft.name) ? draft.name : e.name, steps: e.steps, note: e.about } };
  }
  if (off && !ctx.fitAsked) {
    ctx.fitAsked = true;
    return { error: `The athlete asked for ${want} minutes, but these steps add up to ${got}. Build it again so the steps add up to about ${want} minutes, warm-up and cool-down included.` };
  }
  return { draft };
}

// The library comes first (libfirst.ts). A workout the coach built is swapped for the library's own when that has the
// same session ("3x10 tempo"), or when the athlete only asked for a kind of workout. For the latter the model first
// gets the closest ones to choose from; if it builds again, the closest is used. Null when building is right.
function libraryInstead(draft: any, ctx: any): { w?: any; error?: string } | null {
  if (!ctx.drafts || ctx.ask == null || wantsOwn((ctx.said || []).join("\n"))) return null;
  const want = askedMinutes(ctx.ask);
  // "build it" on its own: what it should be was said earlier, so the model's workout stands.
  if (!plainAsk(ctx.ask) && !(ctx.said || []).some(givesGuidance)) return null;
  const same = sameInLibrary(draft.steps, draft.kind, (ctx.said || [ctx.ask]).join("\n"), want);
  if (same) return { w: same };
  // Told how it should look, now or just before ("3x7 tempo", then "for tomorrow's ride"), or said yes to such a
  // session the coach described.
  if (!plainAsk(ctx.ask) || (ctx.said || []).some(givesGuidance) || (CONFIRM.test(ctx.lastUser || "") && repsIn(ctx.prev).length)) return null;
  const near = closestInLibrary(draft.steps, draft.kind, want, asksEasy(ctx.ask));
  if (!near.length) return null;
  if (ctx.libAsked || ctx.written) return { w: near[0] };
  ctx.libAsked = true;
  return { error: `The athlete didn't ask for a workout of your own, so use the library. Closest: ${near.slice(0, 6).map((w: any) => `${w.id} (${w.name}, ${Math.round(w.duration / 60)} min, load ${w.tss})`).join("; ")}. Put the best one on ${draft.date} with set_ride, or look further with find_workouts.` };
}

// A library workout the coach's last answer suggested ("I suggest run-easy-50", "How about Easy run 50?"), for
// the athlete's "create" or "yes": that workout, not a new one.
export function suggestedWorkout(text: any) {
  const t = String(text || "");
  for (const id of t.match(/\b[a-z0-9]+(?:-[a-z0-9]+)+\b/gi) || []) {
    const w = workoutById(id.toLowerCase());
    if (w && !String(w.id).startsWith("my-")) return w;
  }
  const lower = t.toLowerCase();
  let best = null;
  for (const sport of ["run", "ride"]) for (const w of libraryFor(sport)) {
    const n = w.name.toLowerCase();
    if (lower.includes(n) && (!best || n.length > best.name.length)) best = w;
  }
  return best;
}
const CONFIRM = /^\s*((yes|ok|okay|sure),?\s*(please\s*)?)?(y|yes|yep|yeah|yup|ok|okay|sure|save( it)?|create( it)?|add( it)?|schedule( it)?|book it|put it (in|on)|looks good|perfect|great|do it|go ahead|let'?s do it|sounds good|that one|taip|gerai|tinka|sukurk|išsaugok)\b[\s.!👍]*(please)?[\s.!]*$/i;

// ctx: { lastUser: the athlete's latest message, drafts: [] collects workouts built for a preview }.
// remember / forget change the rider's profile (brain.ts), not the plan: the result has no "done", so the model gets
// another turn to answer in its own words, and the plan isn't synced for it. ctx.remembered lists what changed
// (shown under the answer; coachpage.tsx saves the profile).
function brainTool(name: string, a: any, ctx: any): any {
  if (!ctx.brain) return { error: "The profile isn't available right now." };
  if (name === "forget") {
    const f = forgetByText(ctx.brain, a.fact);
    if (!f) return { error: "No such fact in the profile." };
    ctx.remembered.push({ forgot: f.text });
    return { ok: true, forgotten: f.text };
  }
  const { fact, error } = addFact(ctx.brain, isBranch(a.branch) ? a.branch : null, a.fact, "coach");
  if (error || !fact) return { error: error || "Couldn't save it." };
  if (!ctx.remembered.some((r: any) => r.text === fact.text)) ctx.remembered.push({ text: fact.text, branch: fact.branch });
  return { ok: true, saved: fact.text };
}

function runTool(plan: Plan, call: any, today: string, ctx: any = {}) {
  // Dates may come back as "Sat 2026-12-05", the way the AI sees them in the plan data.
  const a = { ...(call.args || {}) };
  for (const k of ["date", "from", "to"]) if (typeof a[k] === "string") a[k] = (a[k].match(/\d{4}-\d{2}-\d{2}/) || [a[k]])[0];
  if (call.name === "find_workouts") {
    const sport = a.sport === "run" || (!a.sport && RUN_CATEGORIES.some((c) => c.id === a.category) && !CATEGORIES.some((c) => c.id === a.category)) ? "run" : "ride";
    const { list, missing } = searchLibrary(sport, a);
    return { workouts: list.map((w: any) => ({ id: w.id, name: w.name, minutes: Math.round(w.duration / 60), load: w.tss, level: w.level })), ...(missing ? { note: "The library has no session with those efforts. If the athlete asked for exactly that, build it with build_workout; these are others of the same kind." } : {}) };
  }
  // Resting for a later session: a change on that day or after it doesn't help, the day before does.
  const event = ctx.lastUser != null && ["set_ride", "skip_ride", "build_workout", "custom_ride"].includes(call.name) ? freshFor(ctx.lastUser, today) : null;
  if (event && typeof a.date === "string" && a.date >= event) {
    const before = addDays(event, -1);
    return { error: `The athlete wants to be fresh for their session on ${event}, so change a ride BEFORE it: ${before}${before === today ? " (today)" : ""}, not ${a.date}. If ${before} has no ride, say so and change nothing.` };
  }
  if (call.name === "build_workout" || call.name === "custom_ride") {
    const res = buildDraft({ ...a, sport: a.sport || (call.name === "custom_ride" ? "ride" : "") }, today);
    if (res.error) return { error: res.error };
    const lib = libraryInstead(res.draft, ctx);
    if (lib?.error) return { error: lib.error };
    if (lib?.w) {
      ctx.drafts.push(libDraft(lib.w, res.draft!.date));
      return { ok: true, preview: `Showing ${lib.w.name} from the library to the athlete for ${res.draft!.date}; it goes on the plan only when they agree.` };
    }
    const fit = ctx.ask != null || ctx.lastUser != null ? fitDraft(res.draft, ctx.ask ?? ctx.lastUser, ctx) : res;
    if (fit.error) return { error: fit.error };
    res.draft = fit.draft;
    (ctx.drafts || []).push(res.draft);
    return { ok: true, preview: `Showing ${res.draft!.name} to the athlete for ${res.draft!.date}; it's saved only when they agree.` };
  }
  // One workout swapped for a library one: a preview with its steps and graph first (like build_workout), so the
  // athlete sees what they get before anything changes. Several swaps in one answer (a week reshuffle) still
  // happen at once. A friend asked for "a similar run" and got only "Done", with no graph to check.
  if (call.name === "set_ride" && ctx.drafts && !ctx.manySwaps) {
    const date = String(a.date), w = workoutById(String(a.workout_id));
    const check = setWorkout(structuredClone(plan), date, String(a.workout_id), today);
    if (check.error) return { error: check.error };
    ctx.drafts.push(libDraft(w, date));
    return { ok: true, preview: `Showing ${w.name} to the athlete for ${date}; it goes on the plan only when they agree.` };
  }
  const gym: GymCtx = ctx.gym || { kit: null, own: [] };
  if (call.name === "find_session") return findSessions(a, gym);
  if (call.name === "set_session") {
    const { draft, error } = gymDraft(plan, a, gym, today, ctx.said || []);
    if (!draft) return { error };
    // Several sessions in one answer (mobility on Wednesday and Saturday) go on at once, like several rides.
    if (ctx.drafts && !ctx.manyGym) {
      ctx.drafts.push(draft);
      return { ok: true, preview: `Showing ${draft.name} to the athlete for ${draft.date}; it goes on the plan only when they agree.` };
    }
    const { s, items } = draftSession(draft)!, r = putGym(plan, s, items, draft.date, today);
    return r.error ? { error: r.error } : { ok: true, done: [r.text, ...(r.changes || []).map((c: any) => c.text)].join(" ") };
  }
  let res;
  if (call.name === "remove_session") res = removeSession(plan, a, today);
  else if (call.name === "move_ride") res = moveSession(plan, String(a.from), String(a.to), today);
  else if (call.name === "set_ride") res = setWorkout(plan, String(a.date), String(a.workout_id), today);
  else if (call.name === "skip_ride") {
    if (ctx.lastUser != null && !asksToSkip(ctx.lastUser)) return { error: "The athlete didn't ask to skip. To replace the workout, use set_ride or build_workout; otherwise leave it." };
    // "Remove 8x1 intervals on Saturday" while Saturday's plan workout is Endurance 2h with tempo: not that one.
    const planned = allSessions(plan).find((s) => s.date === String(a.date) && s.status === "planned");
    const other = planned && ctx.lastUser != null ? namesOther(ctx.lastUser, workoutById(planned.workoutId)?.name, ctx.calendar || []) : null;
    if (planned && other) {
      const item = findItem(ctx.calendar || [], String(a.date), other);
      return { error: item
        ? `The athlete named ${item.name}, which is on the calendar but not the plan's ${workoutById(planned.workoutId)?.name}. Delete it with ${item.category === "NOTE" ? "delete_calendar_entry" : "delete_workout"} (id ${item.id}) and leave the plan's workout.`
        : `The athlete named ${other}, not the plan's ${workoutById(planned.workoutId)?.name} on that day. Leave the plan's workout; say you can't find ${other} on their calendar.` };
    }
    res = skipSession(plan, String(a.date), today);
  }
  else if (call.name === "last_night") {
    const ignore = a.ignore !== false && a.ignore !== "false";
    if (nightChoice(plan, today) === ignore) return { ok: true, done: ignore ? "Last night is already left out of readiness." : "Last night already counts." };
    setNight(plan, today, ignore, "coach");
    res = { text: ignore ? "Left last night's watch data out of today's readiness." : "Counted last night's watch data in today's readiness again." };
  }
  else if (call.name === "recovery_week") res = setRecoveryWeek(plan, a.week, today, a.instead_of ?? null, { replan: a.replan !== false && a.replan !== "false" });
  else if (call.name === "strength_day") {
    res = a.undo ? undoStrength(plan, String(a.date), today) : makeStrength(plan, String(a.date), today);
    if (!res.error && res.changes?.length) res = { text: [res.text, ...res.changes.map((c) => c.text)].join(" ") };
  }
  else if (call.name === "remember" || call.name === "forget") return brainTool(call.name, a, ctx);
  else return { error: "Unknown tool." };
  return res.error ? { error: res.error } : { ok: true, done: res.text };
}

// history: [{ role: "user" | "model", text }]. Mutates the plan when tools change it.
// Returns { reply, changes: [text], via: "gemini" | "workers-ai" }. The AIs in order (aiOrder); if the first
// fails before changing anything, the second answers instead.
// The whole chat answer has a time budget, so the rider gets a reply (or a clear "too slow") instead of a
// request that hangs: each call gets a few seconds, and the first AI keeps enough back for the second to answer.
// Workers AI (GLM) with the plan and tools can take 20-30 s on a busy day (it timed out at 20 s on 2026-12-02,
// then Gemini was busy too), so it gets up to 35 s per call and 38 s in all; Gemini keeps 12 s after it, which
// is enough to answer or say it's busy. The whole answer stays under the page's 55 s wait (CLIENT_WAIT_MS).
// The whole answer stays under the page's 55 s wait (coachpage.js CLIENT_WAIT_MS); each model in the chat chain
// gets its own share (ai-config.js CHAINS), so a slow one hands over quickly.
const CHAT_BUDGET_MS = 50000;
// Less plan data than the daily jobs: 3 days back, 10 ahead, the last 3 changes.
const CHAT_CONTEXT = { back: 3, ahead: 10, log: 3 };
// (A connector tool's change is said by the model in its own words, so it gets another turn.)
const isChange = (name: string) => name !== "find_workouts" && name !== "find_session" && name !== "more_tools" && name !== "remember" && name !== "forget" && TOOLS[0].functionDeclarations.some((d: any) => d.name === name);
// The tools for this turn: the coach's own, more_tools, and the connector groups loaded so far (coachtools.ts).
const declsNow = (ctx: any) => [...TOOLS[0].functionDeclarations, ...(ctx.tools?.length ? [moreToolsDecl(ctx.tools), ...ctx.tools.filter((t: any) => ctx.groups.has(t.group)).map((t: any) => t.decl)] : [])];
// One tool call: the coach's own (runTool) or the connector's (runMcpTool); more_tools loads a group.
async function callAny(plan: Plan, call: any, today: string, ctx: any) {
  if (call.name === "more_tools") {
    const g = String(call.args?.group || "");
    const loaded = (ctx.tools || []).filter((t: any) => t.group === g).map((t: any) => t.name);
    if (!loaded.length) return { error: "No such tool group." };
    ctx.groups.add(g);
    return { ok: true, loaded };
  }
  const tool = ctx.tools?.find((t: any) => t.name === call.name);
  if (tool) {
    if (!ctx.groups.has(tool.group)) return { error: `Load its group (${tool.group}) with more_tools first.` };
    return runMcpTool(plan, tool, call.args || {}, ctx.mcp, ctx.lastUser ?? null, asksToSkip);
  }
  return runTool(plan, call, today, ctx);
}

// Returns { reply, changes, via (the AI), model, first (the model asked first, when another one answered) }.
// opts.calendar: other items on the athlete's calendar (sync.ts otherEvents).
// opts.mcp: { cred, env, garmin } for the MCP's tools (coachtools.ts); left out, the coach has only its own.
// "Plan a ride for Dec 22" on a day with no ride, and no model put one there: the app picks an easy one that fits
// the day and shows it as a preview (Save / Cancel). 15 Dec: Gemma 4 timed out, and Llama 4 Scout answered
// "I'll keep it. No changes." and then nothing at all, so the rider never got a workout for the day they asked.
const ASKS_FOR = /\b(plan|add|put|give|suggest|schedule|pick|find|need|want|create|make|build|get)\b/i;
const A_SESSION = /\b(ride|workout|session|spin|training|run)\b/i;
// A strength or mobility session is no ride.
const GYM_ASK = /\b(strength|gym|weights|lift\w*|core|mobility|stretch\w*|foam\W?roll\w*|yoga|physio\w*)\b/i;
export function askedDay(plan: Plan, today: Day, ask: string): Day | null {
  const t = String(ask || "");
  if (!ASKS_FOR.test(t) || !A_SESSION.test(t) || /\b(skip|remove|delete|cancel|move|swap|no ride|day off|rest)\b/i.test(t) || GYM_ASK.test(t)) return null;
  const ds = datesIn(t, today);
  if (ds.length !== 1) return null;
  const d = ds[0];
  if (d < today || !weekOf(plan, d)) return null;
  return allSessions(plan).some((s) => s.date === d && s.status !== "skipped") ? null : d;
}
// An easy library session for a free day: the day's usual time (or what the athlete asked), shorter on a
// strength day and in a recovery week. Never a hard one: the plan's key sessions are placed by the plan.
export function rideForDay(plan: Plan, d: Day, ask = "") {
  // The sport asked for ("a run on dec 22" on a cycling plan), else the plan's.
  const run = /\b(run|running|jog)\b/i.test(ask) ? true : /\b(ride|spin|bike|cycling)\b/i.test(ask) ? false : plan.goal?.sport === "run";
  const strength = isStrengthDay(plan, d);
  const recovery = !!weekOf(plan, d)?.recovery;
  let min = askedMinutes(ask) || minutesOn(plan, d) || 60;
  if (strength) min = Math.min(min, 45);
  if (recovery) min = Math.min(min, 60);
  min = Math.max(30, Math.min(min, 120));
  const pool = libraryFor(run ? "run" : "ride").filter((w: any) => (strength && !run ? /^rec-\d+$/ : run ? /^run-easy-\d+$/ : /^end-\d+$/).test(w.id));
  const w = pool.sort((a: any, b: any) => Math.abs(a.duration / 60 - min) - Math.abs(b.duration / 60 - min) || a.duration - b.duration)[0];
  const why = [recovery ? "it's a recovery week" : "", strength ? "it's a strength day" : ""].filter(Boolean);
  return { w, why };
}
function withAskedRide(plan: Plan, today: Day, history: any[], out: any) {
  const last = history.at(-1);
  if (last?.role !== "user" || out?.changes?.length || out?.draft) return out;
  const d = askedDay(plan, today, last.text);
  if (!d) return out;
  const { w, why } = rideForDay(plan, d, last.text);
  if (!w) return out;
  const when = d === today ? "today" : d === addDays(today, 1) ? "tomorrow" : dayWords(d, today).replace(/^on /, "");
  console.log(`chat: no model put a ride on ${d}; showing ${w.id}`);
  const reply = `${when[0].toUpperCase()}${when.slice(1)} has no ${w.sport === "run" ? "run" : "ride"} yet. Here's an easy one that fits${why.length ? ` (${why.join(" and ")}, so I kept it easy and short)` : ""}: ${w.name}. Save it to put it on your plan.`;
  return { ...(out || { via: null, model: null }), reply, changes: [], draft: libDraft(w, d) };
}

export async function chat(env: Env, plan: Plan, today: Day, athlete: any, history: any, opts: { calendar?: any[] | null; mcp?: any; brain?: Brain | null; gym?: GymCtx | null } = {}) {
  let out;
  try {
    out = await chatModels(env, plan, today, athlete, history, opts);
  } catch (e) {
    const fixed = withAskedRide(plan, today, history, null);
    if (fixed) return fixed;
    throw e;
  }
  return withAskedRide(plan, today, history, out);
}

async function chatModels(env: Env, plan: Plan, today: Day, athlete: any, history: any, opts: { calendar?: any[] | null; mcp?: any; brain?: Brain | null; gym?: GymCtx | null } = {}) {
  const h: any[] = history.map(olderReply(today));
  while (h.length && h[0].role !== "user") h.shift(); // both want the conversation to start with the user
  const scale = env.COACH_TIME_SCALE ?? 1; // tests run the budget faster
  const end = Date.now() + CHAT_BUDGET_MS * scale;
  const { steps, skipped, resting } = await liveSteps(env, "chat");
  const first = aiSteps(env, "chat")[0];
  // Why the first model didn't answer, for the note under a backup's reply ("Gemma 4 took too long").
  let firstWhy: any = null;
  if (resting.some((st: any) => stepKey(st) === stepKey(first))) {
    const why = (await readCool(env)).why[stepKey(first)];
    firstWhy = why ? `${stepName(first)} was skipped because it ${why} a few minutes ago` : `${stepName(first)} was skipped after failing a few minutes ago`;
  }
  const fails = [...skipped];
  // "create" / "yes" right after the coach suggested a library workout: that workout as a preview, no AI needed.
  const lastUser = h.at(-1)?.role === "user" ? h.at(-1).text : "";
  const prev = [...h].reverse().find((m) => m.role === "model")?.text || "";
  if (CONFIRM.test(lastUser) && prev && !GYM_ASK.test(prev)) {
    const w = suggestedWorkout(prev.replace(/\(App note[^\n]*/g, ""));
    if (w) {
      const date = /\btomorrow\b/i.test(prev) ? addDays(today, 1) : today;
      console.log(`chat: "${lastUser.trim()}" after the coach suggested ${w.id}: showing it`);
      return { reply: "", changes: [], via: null, model: null, draft: libDraft(w, date) };
    }
  }
  // The MCP's tools, asked for once per message.
  const tools = await mcpTools(opts.mcp, [...TOOLS[0].functionDeclarations.map((d: any) => d.name), "more_tools"]);
  // An answer that promised a change it didn't make: kept in case no other model makes it.
  let unkept = null;
  // An answer that misread a day's plan, with the wrong sentences put right: kept in case no model gets it right.
  let misread: any = null;
  for (let i = 0; i < steps.length; i++) {
    const st = steps[i], ai = st.ai, last = i === steps.length - 1;
    if (i > 0 && end - Date.now() < 1000 * scale) break;
    if (outOfNeurons(st, fails)) continue;
    // The last model may use all the time left; Gemini then also tries another lite model when busy.
    const t = { until: last ? end : Math.min(end, Date.now() + st.ms * scale), min: 1000 * scale, last, st };
    const changes: any = [];
    // A workout built with build_workout waits in the chat as a preview (draft) for the athlete's yes.
    const users = h.filter((m) => m.role === "user").map((m) => m.text || "");
    // What the workout must match: the latest message, and the one before when the latest is only "create" or "yes".
    const ctx: any = { lastUser: users.at(-1) || "", ask: CONFIRM.test(users.at(-1) || "") ? users.slice(-2).join("\n") : users.at(-1) || "", prev, drafts: [], gym: opts.gym || null, said: users.slice(-3), calendar: opts.calendar ? [...opts.calendar] : null, mcp: opts.mcp || null, tools, brain: opts.brain || null, remembered: [],
      groups: new Set(opts.mcp ? groupsFor(users.at(-1), tools, !!opts.calendar?.length) : []) };
    const done = (out: any) => ({ ...out, via: ai, model: st.model, ...(stepKey(st) !== stepKey(first) ? { first, firstWhy } : {}), ...(ctx.drafts.length ? { draft: ctx.drafts.at(-1) } : {}), ...(ctx.remembered.length ? { remembered: ctx.remembered } : {}) });
    try {
      const out = ai === "claude" ? await claudeChat(env, plan, today, athlete, h, changes, t, ctx) : ai === "gemini" ? await geminiChat(env, plan, today, athlete, h, changes, t, ctx) : await workersChat(env, plan, today, athlete, h, changes, t, ctx);
      // An answer that gets a day's plan wrong (a ride on a rest day): the next model gets a go.
      if (!out.promised && !out.changes?.length && !ctx.drafts.length && replyWrongDays(plan, today, out.reply).length) {
        console.log(`chat: ${stepName(st)} misread the plan: ${String(out.reply).slice(0, 200)}`);
        misread = misread || done({ ...out, reply: fixWrongDays(plan, today, out.reply) });
        continue;
      }
      if (!out.promised) return done(out);
      console.log(`chat: ${stepName(st)} didn't make the change it described; trying the next model`);
      if (stepKey(st) === stepKey(first)) firstWhy = `${stepName(first)} described it without building it`;
      unkept = unkept || done({ reply: out.reply, changes: [] });
    } catch (e: any) {
      if (changes.length) return done({ reply: "Done: " + changes.join(" "), changes });
      if (ctx.unkept) unkept = unkept || done({ reply: ctx.unkept, changes: [] });
      console.log(`chat: ${stepName(st)} failed: ${String(e?.message || e).slice(0, 200)}`);
      if (stepKey(st) === stepKey(first)) firstWhy = whyFailed(ai, e, stepName(st)).replace(/ is used up \(it resets at midnight UTC\)/, " was used up");
      fails.push({ ai, model: st.model, e });
      await noteFail(env, st, e);
      if (ai === "gemini" && !fallsBack(e)) break;
    }
  }
  if (misread) return misread;
  if (unkept) {
    const said = dropClaims(unkept.reply);
    return { ...unkept, reply: `${said ? said + "\n\n" : ""}(Nothing was built or changed yet: the coach couldn't make it just now. Try asking again.)` };
  }
  throw new AIFailed(fails);
}

// A coach reply from an earlier day ({ at }) gets a note that the plan may have changed since: on Mon 14 Dec the
// coach answered "Endurance 30" for Tuesday from Sunday's reply that claimed a change it never made, while the
// plan (and Intervals.icu) still had Endurance 60. cleanReply strips the note if a model copies it.
export const olderReply = (today: Day) => (m: any) => {
  const day = String(m.at || "").slice(0, 10);
  if (m.role !== "model" || !day || day >= today) return { role: m.role, text: m.text };
  return { role: m.role, text: `${m.text}\n(App note, not part of the reply: written on ${withWeekdays(day)}. The plan may have changed since; the plan data is what is planned now.)` };
};

// After tool calls that only changed the plan, and all worked, the answer is ready: no extra AI round trip
// just to say so.
const doneReply = (text: any, changes: any) => (text ? text : "Done: " + changes.join(" "));

async function geminiChat(env: Env, plan: Plan, today: string, athlete: any, h: any, changes: any, t: any, ctx: any = {}) {
  const contents = h.map((m: any) => ({ role: m.role, parts: [{ text: m.text }] }));
  contents[0] = { role: "user", parts: [{ text: `Plan data:\n${planContext(plan, today, athlete, { ...CHAT_CONTEXT, calendar: ctx.calendar, brain: ctx.brain, gym: ctx.gym })}\n\n${contents[0].parts[0].text}` }] };
  for (let turn = 0; turn < 5; turn++) {
    const left = t.until - Date.now();
    if (left < t.min) throw new TooSlow(stepName(t.st));
    const parts = await generate(env, { systemInstruction: { parts: [{ text: CHAT_PROMPT }] }, contents, tools: [{ functionDeclarations: declsNow(ctx) }] }, { fast: true, model: t.st.model, lastResort: t.last, until: t.until, timeoutMs: left });
    const calls = parts.filter((p: any) => p.functionCall);
    if (!calls.length) {
      const reply = cleanReply(textOf(parts), ctx.tools) || "Sorry, I don't have an answer for that.";
      if (!changes.length && !ctx.drafts?.length && !ctx.remembered?.length && promisesAction(textOf(parts))) {
        if (buildWritten(plan, textOf(parts), today, ctx)) return { reply, changes };
        if (!ctx.nudged) {
          ctx.nudged = true;
          ctx.unkept = reply;
          console.log(`chat: ${stepName(t.st)} described a change without a tool call; asking it to make the call`);
          contents.push({ role: "model", parts: [{ text: textOf(parts) || " " }] }, { role: "user", parts: [{ text: NUDGE }] });
          continue;
        }
        return { reply: ctx.unkept || reply, changes, promised: true };
      }
      return { reply, changes };
    }
    contents.push({ role: "model", parts });
    ctx.manySwaps = calls.filter((p: any) => p.functionCall.name === "set_ride").length > 1;
    ctx.manyGym = calls.filter((p: any) => p.functionCall.name === "set_session").length > 1;
    const results = [];
    for (const p of calls) {
      const result: any = await callAny(plan, p.functionCall, today, ctx);
      if (result.done) changes.push(result.done);
      results.push({ name: p.functionCall.name, result });
    }
    // A workout to preview: the card says the rest, no extra round trip.
    if (ctx.drafts?.length) return { reply: textOf(parts), changes };
    if (results.every((r: any) => isChange(r.name) && r.result.done)) return { reply: doneReply(textOf(parts), changes), changes };
    contents.push({ role: "user", parts: results.map((r: any) => ({ functionResponse: { name: r.name, response: r.result } })) });
  }
  return { reply: changes.length ? "Done: " + changes.join(" ") : "Sorry, that took too many steps. Try asking in a simpler way.", changes };
}

const WORKERS_TOOLS = toTools(TOOLS[0].functionDeclarations);
const TOOL_NAMES = [...WORKERS_TOOLS.map((t: any) => t.name), "more_tools"];

// The final text, with any leftover call syntax gone; falls back to the list of changes.
// An answer that says something was built or changed ("Here's a preview", "I'll build a Tempo run") while no
// tool was called: nothing happened, and the athlete sees no preview. The model is told so once and asked to make
// the call; if it still doesn't, the next model in the chain gets a go (its plain answer is kept in case none does).
// "ease", "shorten" too: the coach once answered "I'll ease tomorrow's ride. Changed Tue 15 Dec from Endurance 60 to
// Endurance 30." with no tool call, so nothing changed while the athlete read that it had (2026-12-13).
const FUTURE = "build|create|add|put|move|swap|skip|set|change|replace|make|update|save|schedule|find|search|look for|show you|ease|shorten|lighten|reduce|lower|cut|trim|remove|cancel";
const PAST = "built|created|added|put|moved|swapped|switched|skipped|set|changed|replaced|made|updated|saved|scheduled|eased|shortened|lightened|reduced|lowered|trimmed|removed|cancelled";
// Without "have": the words that can't be read another way ("I set off at 7" isn't a claim).
const PAST_BARE = "built|created|added|moved|swapped|switched|skipped|changed|replaced|updated|saved|scheduled|eased|shortened|lightened|reduced|lowered|trimmed|removed|cancelled";
// An answer that opens with "Done!" or "Swapped it" but called no tool: the coach answered a friend's "change it
// to a similar run" with only "Done", and nothing changed. Only at the start: "once you're done" or "today's ride
// was changed this morning" (the app's own change) don't count.
const SAID_DONE = `^\\W*(done|all set|all done|sorted)\\b(?! with\\b)|^\\W*(${PAST_BARE})\\b(?! to\\b)`;
const PROMISE = new RegExp(
  `(${SAID_DONE}|\\[workout (the coach built|read from)|\\bapp note\\b|\\bhere'?s (a|the) preview|\\bpreview of (the|this|your|what)|\\bi'?ll show you a preview` +
    `|\\b(i'?ll|i will|i'?m going to|i am going to|let me) (now |first |quickly )?(${FUTURE})\\b` +
    `|\\bi( have|'ve) (just |now )?(${PAST})\\b(?! to\\b)|\\bi (just |now )?(${PAST_BARE})\\b(?! to\\b)|\\b(it|this|the (workout|run|ride)) (is|has been) (now )?(saved|added|scheduled|created|updated)\\b)`,
  "i"
);
// A line that stands in for a tool's result: "[List of workouts that are base runs]", "[ Preview of 50 minutes ]".
// A model writes these when it pretends to use a tool; nothing real is behind them.
const PLACEHOLDER = /^\s*[-*]?\s*\[\s*(?!workout the coach|workout read)[A-Za-z][^\]\n]{3,}\]\s*$/im;
// Weaker: "Here's a 3-block tempo run:", "Let's see what it looks like", "I can build" count only when the answer
// also spells out a workout (warm-up and cool-down), i.e. it wrote the workout instead of building it.
const OFFER = /(\blet'?s see (what|how) it looks|\bhere'?s (a|an|the|your|another)\b[^.\n]{0,40}\b(run|ride|workout|session)\b|\bi can build\b)/i;
const SPELLED = (t: string) => /warm-?\s?up/i.test(t) && /cool-?\s?down/i.test(t);
// Pieces of a tool call left in the text that couldn't be read as one ("{minutes=10, percent=70, ...}" under a
// half-written build_workout): the model meant to call the tool, so it's asked to, and the pieces never show.
const CALL_BITS = /\{\s*['"]?(minutes|repeat|percent|from_percent|to_percent|workout_id)['"]?\s*[=:]/i;
export const promisesAction = (text: string) => CALL_BITS.test(String(text || "")) || PROMISE.test(String(text || "")) || PLACEHOLDER.test(String(text || "")) || (OFFER.test(String(text || "")) && SPELLED(String(text || "")));
// What's left of an answer whose action never happened: sentences that claim it ("I changed today's workout",
// "I'll find a base run") and placeholder lines go, so the athlete isn't told something was done.
const CLAIM = new RegExp(`${SAID_DONE}|\\b(i'?ll|i will|i'?m going to|i am going to|let me|i (look for|search|find|show|build|create)\\b|i( have|'ve) (just |now )?(${PAST})\\b(?! to\\b)|i (just |now )?(${PAST_BARE})\\b(?! to\\b)|(it|this|the (workout|run|ride)) (is|has been) (now )?(saved|added|scheduled|created|updated)\\b|here'?s (a|the) preview|^(find|search for|look for|looking for) (workouts?|runs?|rides?)\\b|you can save it|save it or cancel|tap save)`, "i");
export function dropClaims(text: any) {
  const lines = String(text || "").split("\n").map((line) => {
    if (PLACEHOLDER.test(line)) return null;
    const parts = line.split(/(?<=[.!?])\s+/);
    const kept = parts.filter((p) => !CLAIM.test(p));
    return kept.length === parts.length ? line : kept.length ? kept.join(" ") : null;
  });
  return lines.filter((l) => l !== null).join("\n").replace(/^\s*(here is|here'?s)[^\n]*:\s*$/gim, (m, _a, off, all) => (/\S/.test(all.slice(off + m.length, off + m.length + 80)) ? m : "")).replace(/\n{3,}/g, "\n\n").trim();
}
const NUDGE =
  "(From the app, not the athlete) Your answer says you built or changed something, but you called no tool, so nothing happened and the athlete sees no preview. Make the tool call now: build_workout for a new workout (steps in %), set_session for a strength or mobility session, or the plan tool for a change. Don't describe it in text, and never write the app's notes from the chat history.";

// A workout a model wrote out as text instead of building it ("Warm-up: 10 minutes at 80%", "3 x 8 minutes at
// 94%, with 4 minutes easy jog", or the history note's "10m ramp 70-80% Pace; 3 × 8m 94% Pace, 4m jog"), as
// build_workout's steps, so the preview can be built from it. Returns { steps, sport } or null when it doesn't
// read as a workout (at least two steps, with % targets).
const MIN = "(\\d+(?:\\.\\d+)?)[\\s-]*(?:min(?:ute)?s?|m)\\b";
const PCT = "(\\d{2,3})(?:\\s*[-–]\\s*(\\d{2,3}))?\\s*%";
export function writtenWorkout(text: any, lastUser = "") {
  // A copied history note holds the whole workout: read only that when it's there.
  const all = String(text || "");
  const note = /\[Workout (?:the coach built|read from the athlete's photo):([\s\S]*?)(?:\]|$)/.exec(all);
  const t = note ? note[1] : all;
  const sport = /\b(run|runs|running|jog|pace|km)\b/i.test(t) || /\b(run|running|jog)\b/i.test(lastUser) ? "run" : "ride";
  const easy = sport === "run" ? 70 : 50;
  const steps = [];
  const listed: number[] = [];
  for (let line of t.split(/\n|;\s+/)) {
    // "[ Preview of 50 minutes at 80% ]" stands in for a tool's result, it isn't a step
    if (!note && PLACEHOLDER.test(line)) continue;
    const bullet = /^\s*(?:[-*•]|\d+[.)])\s+/.test(line);
    line = line.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "").trim();
    // "- 5 minutes cool down": an easy step with no % given
    const easyStep = new RegExp(`^${MIN}\\s*(?:of\\s+)?(?:easy\\s+)?(cool-?\\s?down|warm-?\\s?up|easy)\\b`, "i").exec(line);
    if (bullet && easyStep && !/%/.test(line)) {
      listed.push(steps.length);
      steps.push({ minutes: Number(easyStep[1]), percent: easy, label: /cool/i.test(easyStep[2]) ? "Cool-down" : /warm/i.test(easyStep[2]) ? "Warm-up" : "Easy" });
      continue;
    }
    if (!line || !/%/.test(line)) continue;
    if (bullet) listed.push(steps.length);
    const label = (/^([A-Za-z][\w\s-]{1,24}):/.exec(line) || [])[1]?.trim();
    const rep = new RegExp(`(\\d+)\\s*[x×]\\s*${MIN}[^%]*?${PCT}`, "i").exec(line);
    if (rep) {
      const p = rep[4] ? (Number(rep[3]) + Number(rep[4])) / 2 : Number(rep[3]);
      const inner = [{ minutes: Number(rep[2]), percent: p, ...(label && !/block|interval|set/i.test(label) ? { label } : {}) }];
      const rest = new RegExp(`${MIN}[^,.;%]*?\\b(jog|jogging|recover\\w*|rest|easy)`, "i").exec(line.slice(rep.index + rep[0].length));
      if (rest) inner.push({ minutes: Number(rest[1]), percent: easy });
      steps.push({ repeat: Number(rep[1]), steps: inner });
      continue;
    }
    const ramp = new RegExp(`${MIN}[^%]*?(?:ramp[^%]*?|from\\s*)?(\\d{2,3})\\s*%?\\s*(?:[-–]|to)\\s*(\\d{2,3})\\s*%`, "i").exec(line);
    if (ramp && (/ramp|from|warm/i.test(line))) {
      steps.push({ minutes: Number(ramp[1]), from_percent: Number(ramp[2]), to_percent: Number(ramp[3]), ...(label ? { label } : {}) });
      continue;
    }
    const st = new RegExp(`${MIN}[^%]*?${PCT}`, "i").exec(line);
    if (st) steps.push({ minutes: Number(st[1]), percent: st[3] ? (Number(st[2]) + Number(st[3])) / 2 : Number(st[2]), ...(label ? { label } : {}) });
  }
  // A list of steps after a summary line ("50 minutes at 80%", then "- 10 minutes at 75%" ...): only the list.
  const use = listed.length >= 2 ? steps.filter((_, i) => listed.includes(i)) : steps;
  return use.length >= 2 ? { steps: use, sport } : null;
}
// The workout's name from the answer ("I'll build a Tempo run 3x10", "Workout the coach built: Tempo run 3×8 (run)").
function writtenName(text: any, sport: string) {
  const t = String(text || "");
  const m = /(?:coach built|build(?:ing)?|here'?s|create|made)\s*:?\s*(?:a|an|another|the|your)?\s*([A-Z0-9][^.:\n(]{2,40}?)(?=\s*(?:\(|for\b|:|\.|\n|with\b))/i.exec(t);
  const name = m?.[1]?.trim().replace(/\s+/g, " ");
  return name && !/^(preview|workout|run|ride)$/i.test(name) ? name.charAt(0).toUpperCase() + name.slice(1) : sport === "run" ? "Run" : "Ride";
}
// Builds the preview from an answer that wrote the workout out (see writtenWorkout). True when it worked.
function buildWritten(plan: Plan, text: string, today: Day, ctx: any) {
  const w = writtenWorkout(text, ctx.lastUser || "");
  if (!w) return false;
  const date = /\btomorrow\b/i.test(text) ? addDays(today, 1) : today;
  ctx.written = true;
  const res = runTool(plan, { name: "build_workout", args: { date, sport: w.sport, name: writtenName(text, w.sport), steps: w.steps } }, today, ctx);
  if (res.error || !ctx.drafts?.length) return false;
  console.log(`chat: built the workout the model wrote out as text (${w.steps.length} steps)`);
  return true;
}

// Models sometimes write a tool call into the answer instead of making it, even half-formed:
// `[{"set_ride","arguments":{...}}]`. The rider never sees that: code with a tool name or call JSON goes, and so
// does any line that still names a tool (tool names never appear in plain text).
export function cleanReply(text: any, tools: { name: string }[] = []) {
  const names = [...TOOL_NAMES, ...tools.map((t) => t.name)].join("|");
  const tool = new RegExp(`\\b(${names})\\b`);
  const callish = (x: string) => tool.test(x) || /"(arguments|parameters|workout_id)"\s*:/.test(x) || CALL_BITS.test(x) || /^\s*[\[\](){},;]+\s*$/.test(x);
  let t = String(text || "")
    .replace(/```[\s\S]*?(```|$)/g, (m) => (callish(m) ? "" : m))
    // the chat history's notes about built or photo workouts, copied into the answer (old and current form)
    .replace(/\[Workout (the coach built|read from the athlete's photo):[\s\S]*?(\]|$)/g, "")
    .replace(/\(App note, not part of the reply:[^\n]*/g, "");
  t = t.split("\n").filter((line) => !callish(line) && !PLACEHOLDER.test(line)).join("\n");
  t = idsToNames(t);
  // A library id ("run-easy-50") reads as its name ("Easy run 50").
  t = t.replace(/\b[a-z0-9]+(?:-[a-z0-9]+)+\b/g, (id) => {
    const w = workoutById(id);
    return w && !String(w.id).startsWith("my-") ? w.name : id;
  });
  return t.replace(/\n{3,}/g, "\n\n").trim();
}

function workersReply(text: string, changes: any, tools: any[] = []) {
  const t = cleanReply(text, tools);
  if (changes.length) return t ? t : "Done: " + changes.join(" ");
  return t || "Sorry, I couldn't do that just now. Try asking again in a moment. Your plan is unchanged.";
}

async function workersChat(env: Env, plan: Plan, today: string, athlete: any, h: any, changes: any, t: any, ctx: any = {}) {
  const messages = [
    { role: "system", content: `${CHAT_PROMPT}\n\nPlan data:\n${planContext(plan, today, athlete, { ...CHAT_CONTEXT, calendar: ctx.calendar, brain: ctx.brain, gym: ctx.gym })}` },
    ...h.map((m: any) => ({ role: m.role === "model" ? "assistant" : "user", content: m.text })),
  ];
  for (let turn = 0; turn < 5; turn++) {
    const left = t.until - Date.now();
    if (left < t.min) throw new TooSlow(stepName(t.st));
    const t0 = Date.now();
    const tools = ctx.tools?.length ? toTools(declsNow(ctx)) : WORKERS_TOOLS;
    const res = await withTimeout(runWorkersAI(env, messages, { tools, maxTokens: 1500, model: t.st.model }), left, `${stepName(t.st)} (turn ${turn + 1}, ${Math.round(left / 1000)} s left)`);
    console.log(`chat: ${stepName(t.st)} turn ${turn + 1} answered in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    let calls = toolCalls(res);
    // Llama sometimes writes the calls into its text instead; run those too, and never show them
    const { calls: written, text } = textCalls(replyText(res), tools.map((x: any) => x.name));
    if (!calls.length) calls = written;
    if (!calls.length) {
      const reply = workersReply(text, changes, ctx.tools);
      if (!changes.length && !ctx.drafts?.length && !ctx.remembered?.length && promisesAction(text)) {
        // It wrote the workout out: build that, rather than asking again.
        if (buildWritten(plan, text, today, ctx)) return { reply, changes };
        if (!ctx.nudged) {
          ctx.nudged = true;
          ctx.unkept = reply;
          console.log(`chat: ${stepName(t.st)} described a change without a tool call; asking it to make the call`);
          messages.push({ role: "assistant", content: text || " " }, { role: "user", content: NUDGE });
          continue;
        }
        return { reply: ctx.unkept || reply, changes, promised: true };
      }
      return { reply, changes };
    }
    let allDone = true;
    ctx.manySwaps = calls.filter((c: any) => c.name === "set_ride").length > 1;
    ctx.manyGym = calls.filter((c: any) => c.name === "set_session").length > 1;
    const results: any[] = [];
    for (const c of calls) {
      const result: any = await callAny(plan, { name: c.name, args: c.args }, today, ctx);
      if (result.done) changes.push(result.done);
      if (!isChange(c.name) || !result.done) allDone = false;
      results.push(result);
    }
    if (ctx.drafts?.length) return { reply: workersReply(text, changes, ctx.tools), changes };
    messages.push(...toolTurn(calls, results));
    if (allDone) return { reply: "Done: " + changes.join(" "), changes };
  }
  return { reply: changes.length ? "Done: " + changes.join(" ") : "Sorry, that took too many steps. Try asking in a simpler way.", changes };
}

// Claude (claude.ts): the same loop as workersChat, with Anthropic's message shape. The coach prompt and tools
// are cached; the plan data goes in a second system block so a new day doesn't throw the cache away.
// Every call's tokens are added up and saved once for the answer (Settings → "Claude this month"), also when it
// fails part-way.
async function claudeChat(env: Env, plan: Plan, today: string, athlete: any, h: any, changes: any, t: any, ctx: any = {}) {
  ctx.claudeUse = emptyUse();
  try {
    return await claudeTurns(env, plan, today, athlete, h, changes, t, ctx);
  } finally {
    await saveClaudeUse(env, ctx.claudeUse);
  }
}
async function claudeTurns(env: Env, plan: Plan, today: string, athlete: any, h: any, changes: any, t: any, ctx: any) {
  const context = `Plan data:\n${planContext(plan, today, athlete, { ...CHAT_CONTEXT, calendar: ctx.calendar, brain: ctx.brain, gym: ctx.gym })}`;
  const messages: any[] = h.map((m: any) => ({ role: m.role === "model" ? "assistant" : "user", content: String(m.text || "").trim() || "(empty)" }));
  for (let turn = 0; turn < 5; turn++) {
    const left = t.until - Date.now();
    if (left < t.min) throw new TooSlow(stepName(t.st));
    const t0 = Date.now();
    const tools = claudeTools(declsNow(ctx));
    const res = await withTimeout(runClaude(env, { prompt: CHAT_PROMPT, context, messages, tools, maxTokens: 1500, timeoutMs: left }), left, `${stepName(t.st)} (turn ${turn + 1}, ${Math.round(left / 1000)} s left)`);
    const u: any = res.usage || {};
    addUsage(ctx.claudeUse, u);
    console.log(`chat: ${stepName(t.st)} turn ${turn + 1} answered in ${((Date.now() - t0) / 1000).toFixed(1)} s (tokens in ${u.input_tokens}, cached ${u.cache_read_input_tokens || 0}, cache write ${u.cache_creation_input_tokens || 0}, out ${u.output_tokens})`);
    const calls = claudeCalls(res);
    const text = claudeText(res);
    if (!calls.length) {
      const reply = workersReply(text, changes, ctx.tools);
      if (!changes.length && !ctx.drafts?.length && !ctx.remembered?.length && promisesAction(text)) {
        if (buildWritten(plan, text, today, ctx)) return { reply, changes };
        if (!ctx.nudged) {
          ctx.nudged = true;
          ctx.unkept = reply;
          console.log(`chat: ${stepName(t.st)} described a change without a tool call; asking it to make the call`);
          messages.push({ role: "assistant", content: res.content }, { role: "user", content: NUDGE });
          continue;
        }
        return { reply: ctx.unkept || reply, changes, promised: true };
      }
      return { reply, changes };
    }
    let allDone = true;
    ctx.manySwaps = calls.filter((c: any) => c.name === "set_ride").length > 1;
    ctx.manyGym = calls.filter((c: any) => c.name === "set_session").length > 1;
    const results: any[] = [];
    for (const c of calls) {
      const result: any = await callAny(plan, { name: c.name, args: c.args }, today, ctx);
      if (result.done) changes.push(result.done);
      if (!isChange(c.name) || !result.done) allDone = false;
      results.push({ type: "tool_result", tool_use_id: c.id, content: JSON.stringify(result), ...(result.error ? { is_error: true } : {}) });
    }
    if (ctx.drafts?.length) return { reply: workersReply(text, changes, ctx.tools), changes };
    // The whole answer goes back (thinking included), then every result in one message.
    messages.push({ role: "assistant", content: res.content }, { role: "user", content: results });
    // Only plan changes, all made: the list of changes is the answer (the text before the calls is "Let me...").
    if (allDone) return { reply: "Done: " + changes.join(" "), changes };
  }
  return { reply: changes.length ? "Done: " + changes.join(" ") : "Sorry, that took too many steps. Try asking in a simpler way.", changes };
}
