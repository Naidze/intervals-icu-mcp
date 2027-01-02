// Asking the AI models: the order they're asked in, which ones rest after a failure, what to tell the rider when none
// answers, and one-off JSON answers. Which models there are, and each job's chain, is in ai-config.ts.
// The plan logic never depends on the AI: it only explains, and acts through the same checked functions as the buttons.

import { hasWorkersAI, replyText, runWorkersAI } from "./workersai.js";
import { AI_CONFIG, AI_NAMES, CHAINS, MODEL_NAMES } from "./ai-config.js";
import { addUsage, claudeModel, claudeText, emptyUse, hasClaude, runClaude, saveClaudeUse } from "./claude.js";
import type { Env } from "../../types.js";
import { TooSlow, withTimeout } from "../timeout.js";

// Any AI for the coach: Workers AI, or Claude with the rider's key.
export const hasCoachAI = (env: Env) => hasWorkersAI(env) || hasClaude(env);
// Workers AI's free daily allowance (10,000 neurons for the whole Cloudflare account) is used up. Cloudflare
// answers with error 4006 (older: 3036) and the words "daily free allocation".
export const isWorkersQuota = (e: any) =>
  /\b(3036|4006)\b|neurons|daily free allocation/i.test(String(e?.message || e || ""));
// Once it is used up, Workers AI is skipped until the allowance resets at 00:00 UTC, so Claude (with
// the rider's key) gets the whole wait instead of what's left after Workers AI says no. Shared by all riders (rider.js SHARED).
const OUT_KEY = "watts:ai-out";
const untilMidnightUTC = () =>
  Math.max(
    60,
    Math.ceil(
      ((() => {
        const d = new Date();
        return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
      })() -
        Date.now()) /
        1000,
    ),
  );
// Models resting after a failure and why each failed ("took too long", so the note under a backup's answer can say
// it), in one record so a failure costs one KV write: { until: { step: time }, why: { step: text } }.
const COOL_KEY = "watts:ai-cool";
export async function readCool(env: Env): Promise<{ until: Record<string, number>; why: Record<string, string> }> {
  const v = (await kvGet(env, COOL_KEY, "json")) || {};
  // (Before 21 Dec the record was { step: time } and the reasons were kept under watts:ai-cool-why.)
  return v.until ? { until: v.until || {}, why: v.why || {} } : { until: v, why: {} };
}
export const stepKey = (st: any) => `${st.ai}:${st.model || "main"}`;
// The steps of a job's chain (ai-config.js CHAINS) with their models: only AIs set up, no model twice.
export function aiSteps(env: Env, job: string) {
  const wm: Record<string, string> = {
    chat: env.WORKERS_CHAT_MODEL || AI_CONFIG.chatModel,
    first: env.WORKERS_FIRST_MODEL || AI_CONFIG.firstModel,
    gemma: AI_CONFIG.chatModel,
    scout: AI_CONFIG.firstModel,
  };
  const seen = new Set();
  return (CHAINS[job] || CHAINS.background)
    .map((st: any) => ({ ...st, model: st.ai === "claude" ? claudeModel(env) : wm[st.use] }))
    .filter((st: any) => (st.ai === "claude" ? hasClaude(env) : hasWorkersAI(env)))
    .filter((st: any) => !seen.has(stepKey(st)) && seen.add(stepKey(st)));
}
// What to call a step's model for the rider.
export const stepName = (st: any) => MODEL_NAMES[st?.model] || AI_NAMES[st?.ai] || "the AI";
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
// The steps to try right now: without Workers AI while its daily allowance is used up (when Claude is there),
// and without models resting after a recent failure (unless that leaves nothing). skipped: [{ ai, e }] for the
// message to the rider.
export async function liveSteps(env: Env, job: string) {
  const all = aiSteps(env, job);
  const [out, cool] = await Promise.all([
    all.some((st: any) => st.ai === "claude") && all.some((st: any) => st.ai === "workers-ai")
      ? kvGet(env, OUT_KEY)
      : null,
    cooldown(env) ? readCool(env) : null,
  ]);
  const skipped = out ? [{ ai: "workers-ai", e: new Error(`daily free allocation used up (since ${out})`) }] : [];
  // Models resting after a recent failure are named in the message too ("Gemma 4 was resting after a
  // recent failure"), so a failure doesn't look like the model was never asked.
  // Claude never rests: it's the rider's own paid key, so every message tries it and says why when it fails.
  const usable = out ? all.filter((st: any) => st.ai !== "workers-ai") : all;
  const rested = usable.filter((st: any) => st.ai === "claude" || !(cool?.until[stepKey(st)]! > Date.now()));
  const whys = cool?.why || {};
  const restErr = (st: any) =>
    Object.assign(new Error("resting after a recent failure"), { rest: true, why: whys[stepKey(st)] || "" });
  if (rested.length < usable.length)
    console.log(
      `AI: resting after a failure: ${usable
        .filter((st: any) => !rested.includes(st))
        .map(stepKey)
        .join(", ")}`,
    );
  const resting = rested.length ? usable.filter((st: any) => !rested.includes(st)) : [];
  return {
    steps: rested.length ? rested : usable,
    skipped: [...skipped, ...resting.map((st: any) => ({ ai: st.ai, model: st.model, e: restErr(st) }))],
    resting,
  };
}
// After a failure: a used-up Workers AI allowance is remembered until midnight UTC; a model that was slow or
// broke rests for a while (cooldownMs).
export async function noteFail(env: Env, st: any, e: any) {
  if (st.ai === "workers-ai" && isWorkersQuota(e)) {
    await kvPut(env, OUT_KEY, new Date().toISOString(), { expirationTtl: untilMidnightUTC() });
    return;
  }
  const ms = cooldown(env);
  if (!ms || st.ai === "claude") return;
  const now = Date.now();
  const old = await readCool(env);
  const until: Record<string, number> = Object.fromEntries(
    Object.entries(old.until).filter(([, t]) => (t as number) > now),
  );
  until[stepKey(st)] = now + ms;
  const why: Record<string, string> = Object.fromEntries(Object.entries(old.why).filter(([k]) => until[k]));
  why[stepKey(st)] = whyFailed(st.ai, e, "\u0001").replace("\u0001 ", "").replace("\u0001", "it");
  await kvPut(env, COOL_KEY, JSON.stringify({ until, why }), {
    expirationTtl: Math.max(60, Math.ceil(ms / 1000) + 60),
  });
}
// Workers AI's allowance is for the whole account: once one model hits it, the others would too.
export const outOfNeurons = (st: any, fails: any) =>
  st.ai === "workers-ai" && fails.some((f: any) => f.ai === "workers-ai" && isWorkersQuota(f.e));
// Every AI that was asked failed: fails is [{ ai, e }] in the order they were asked, so the rider can be told
// which one failed and why (not only the last one).
export class AIFailed extends Error {
  [k: string]: any;
  constructor(fails: any) {
    super(
      fails.map((f: any) => `${stepName(f)}: ${String(f.e?.message || f.e).slice(0, 150)}`).join("; ") ||
        "No AI is set up",
    );
    this.fails = fails;
    const last = fails.at(-1)?.e;
    if (fails.length && fails.every((f: any) => f.e?.timeout)) this.timeout = true;
    if (last?.status) this.status = last.status;
  }
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
// Why one AI failed, in a few plain words. name: the model's name (default: the AI's).
export function whyFailed(ai: string, e: any, name = AI_NAMES[ai] || "the AI") {
  if (ai === "workers-ai" && isWorkersQuota(e))
    return "Workers AI's free daily allowance is used up (it resets at midnight UTC)";
  if (e?.rest)
    return e.why ? `${name} was resting (it ${e.why} a few minutes ago)` : `${name} was resting after a recent failure`;
  if (e?.timeout) return `${name} took too long`;
  if (ai === "claude" && /credit balance/i.test(String(e?.message || ""))) return "Claude's API credit has run out";
  if (ai === "claude" && e?.status === 401) return "Claude's API key isn't valid";
  if (ai === "claude" && e?.status === 429) return "Claude's spend or rate limit was reached";
  if (ai === "claude" && (e?.status === 529 || e?.status >= 500)) return `${name} is busy`;
  if (e?.status) {
    // A bad request says what was wrong (an expired API key, a request it can't read): shown, so it can be fixed.
    const said =
      e.status >= 400 && e.status < 500
        ? /"message":\s*"([^"]{1,140})/.exec(String(e.message || ""))?.[1] ||
          String(e.message || "")
            .replace(/^Claude:\s*\d+\s*/, "")
            .replace(/\s*\(path:.*$/, "")
            .slice(0, 140)
        : "";
    return `${name} answered with error ${e.status}${said ? ` (${said.replace(/\.$/, "")})` : ""}`;
  }
  const msg = String(e?.message || e || "")
    .replace(/^(Ai)?Error:\s*/i, "")
    .slice(0, 80);
  return `${name} failed${msg ? ` (${msg})` : ""}`;
}
export const andList = (xs: any) =>
  xs.length < 2
    ? xs.join("")
    : xs.length === 2
      ? `${xs[0]} and ${xs[1]}`
      : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`;
const clauseList = (xs: any) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")}, and ${xs.at(-1)}`);
// Failures with the same reason, together: "Llama 4 Scout and Gemma 4 took too long".
export function failGroups(fails: any) {
  const groups: any = [];
  for (const f of fails) {
    const name = stepName(f);
    const tpl = whyFailed(f.ai, f.e, "\u0001");
    let g = groups.find((x: any) => x.ai === f.ai && x.tpl === tpl);
    if (!g) groups.push((g = { ai: f.ai, tpl, names: [], f }));
    if (!g.names.includes(name)) g.names.push(name);
  }
  return groups;
}

// What to tell the rider when the AI couldn't answer. With every model's failure known (AIFailed), it names each
// one and why; one model alone (or one reason) gets the plain message.
export function aiTrouble(e: any) {
  const fails = e?.fails;
  if (fails?.length) {
    const groups = failGroups(fails),
      names = [...new Set(groups.flatMap((g: any) => g.names))];
    if (fails.every((f: any) => f.e?.timeout))
      return `The coach took too long to answer (${andList(names)} ${names.length > 1 ? "are" : "is"} slow right now). Try again in a minute`;
    if (groups.length > 1 || groups[0].names.length > 1) {
      const later = fails.every((f: any) => f.ai === "workers-ai" && isWorkersQuota(f.e));
      return `The coach couldn't answer: ${clauseList(groups.map((g: any) => g.tpl.replace("\u0001", andList(g.names))))}. Try again ${later ? "later" : "in a minute"}`;
    }
    const g = groups[0];
    e = g.f.e;
    if (isWorkersQuota(e)) return "Workers AI's free daily allowance is used up. It resets at midnight UTC";
    return `The coach couldn't answer right now: ${g.tpl.replace("\u0001", g.names[0])}`;
  }
  if (e?.timeout)
    return "The coach took too long to answer (the AI services are slow right now). Try again in a minute";
  if (isWorkersQuota(e)) return "Workers AI's free daily allowance is used up. It resets at midnight UTC";
  return `The coach couldn't answer right now (${String(e?.message || e).slice(0, 120)})`;
}

// A JSON object out of an AI answer: tolerates code fences, text around it, smart quotes and trailing commas.
// Returns the object, or null.
export function readJSON(text: any) {
  if (text && typeof text === "object") return Array.isArray(text) ? null : text;
  const s = String(text || "").replace(/```(?:json)?/gi, "");
  const a = s.indexOf("{"),
    b = s.lastIndexOf("}");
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
// time left, so the next model still gets a go; the last one gets all that's left. A free model leaves half to the
// backups; Claude leaves a fifth, because it seldom fails and a model after it can only be a last try.
export const stepTime = (st: any, end: number, more: boolean) => {
  if (!end) return st.ms;
  const left = end - Date.now();
  return more ? Math.min(st.wait || st.ms, Math.max(1000, left * (st.ai === "claude" ? 0.8 : 0.5))) : left;
};
// The loading screen says when a backup takes over: "Llama 4 Scout took too long. Asking Claude Haiku 5.5…".
function saySwitch(env: Env, st: any, fails: any[]) {
  const was = fails.at(-1);
  if (!env.say || !was) return;
  const why = was.e?.rest
    ? "failed a few minutes ago"
    : was.e?.timeout
      ? "took too long"
      : isWorkersQuota(was.e)
        ? "has used up today's free allowance"
        : was.e?.unread
          ? "gave an answer the app can't use"
          : "couldn't answer";
  env.say(`${stepName(was)} ${why}. Asking ${stepName(st)}…`);
}
const retryMs = (env: Env) => env.AI_RETRY_MS ?? 2000;

// One Workers AI answer within ms; with no rider waiting, one more go after an error (not after a time-out or a
// used-up allowance).
export async function workersOnce(env: Env, st: any, messages: any, opts: any, ms: number, patient: boolean) {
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
export async function claudeOnce(
  env: Env,
  opts: { prompt: string; context: string; messages: any[]; maxTokens: number; timeoutMs: number },
  what = "Claude",
) {
  const res = await withTimeout(runClaude(env, { ...opts, tools: [] }), opts.timeoutMs, what);
  const u: any = res.usage || {};
  console.log(
    `${what}: Claude answered (tokens in ${u.input_tokens}, cached ${u.cache_read_input_tokens || 0}, out ${u.output_tokens})`,
  );
  await saveClaudeUse(env, { ...addUsage(emptyUse(), u) }).catch(() => null);
  return claudeText(res);
}
const fenced = (t: string) =>
  String(t || "")
    .replace(/^\s*```(?:json)?\s*/i, "")
    .replace(/\s*```\s*$/, "");

// One-off JSON answer (daily review, AI-built plans): the background chain (ai-config.js). Returns { text, via, model }.
// A model that fails, runs out of time or answers with something that isn't JSON hands over to the next one.
// timeoutMs: the whole answer's time limit (while the rider waits).
export async function askJSON(
  env: Env,
  system: string,
  prompt: string,
  maxTokens = 6000,
  { timeoutMs = 0, job = "background" }: any = {},
) {
  const end = timeoutMs ? Date.now() + timeoutMs : 0;
  const { steps, skipped } = await liveSteps(env, job);
  // For the loading screen: what went wrong before the model being asked. It starts with the job's first model when
  // that one is skipped, and counts unreadable answers too.
  const first = aiSteps(env, job)[0],
    fails = [...skipped];
  const tried: any[] =
    first && steps[0] && stepKey(steps[0]) !== stepKey(first)
      ? skipped.filter((f: any) => f.ai === first.ai && (!f.model || f.model === first.model)).slice(0, 1)
      : [];
  let unread = null;
  for (let i = 0; i < steps.length; i++) {
    const more = i < steps.length - 1,
      st = steps[i],
      ai = st.ai;
    if (i > 0 && end && end - Date.now() < 1000) break;
    if (outOfNeurons(st, fails)) continue;
    const ms = stepTime(st, end, more);
    saySwitch(env, st, tried);
    try {
      let text, finish;
      if (ai === "claude") {
        text = fenced(
          await claudeOnce(
            env,
            { prompt: system, context: "", messages: [{ role: "user", content: prompt }], maxTokens, timeoutMs: ms },
            "AI job",
          ),
        );
      } else {
        const res = await workersOnce(
          env,
          st,
          [
            { role: "system", content: system },
            { role: "user", content: prompt },
          ],
          { maxTokens },
          ms,
          !end,
        );
        [text, finish] = [replyText(res), res?.choices?.[0]?.finish_reason];
      }
      if (readJSON(text) || !more) return { text, via: ai, model: st.model };
      console.log(
        `${stepName(st)} JSON unreadable (finish ${finish || "?"}, ${text.length} chars): ${text.slice(0, 200)}`,
      );
      unread = unread || { text, via: ai, model: st.model };
      tried.push({ ai, model: st.model, e: { unread: true } });
    } catch (e: any) {
      console.log(`${stepName(st)} failed: ${String(e?.message || e).slice(0, 200)}`);
      fails.push({ ai, model: st.model, e });
      tried.push(fails.at(-1));
      await noteFail(env, st, e);
      if (!more) break;
    }
  }
  if (unread) return unread;
  throw fails.length ? new AIFailed(fails) : new TooSlow("The AI coach");
}

// A JSON answer to a conversation, from the chat chain (Claude when set up, then the free models): the coach for
// riders without a plan (dailycoach.ts), which needs no tools. history: [{ role: "user" | "model", text }].
// Returns { text, via, model, first? } like askJSON; throws AIFailed when no model answered.
export async function askChatJSON(
  env: Env,
  system: string,
  context: string,
  history: { role: string; text: string }[],
  { maxTokens = 1200, timeoutMs = CHAT_BUDGET_MS }: any = {},
) {
  const end = Date.now() + timeoutMs;
  const { steps, skipped } = await liveSteps(env, "chat");
  const fails = [...skipped];
  const h = history.filter((m) => m.text);
  while (h.length && h[0].role !== "user") h.shift();
  for (let i = 0; i < steps.length; i++) {
    const more = i < steps.length - 1,
      st = steps[i],
      ai = st.ai;
    if (i > 0 && end - Date.now() < 1000) break;
    if (outOfNeurons(st, fails)) continue;
    const ms = more ? Math.min(st.ms || 20000, end - Date.now() - 1000) : end - Date.now();
    try {
      let text;
      if (ai === "claude") {
        text = fenced(
          await claudeOnce(
            env,
            {
              prompt: system,
              context,
              messages: h.map((m) => ({ role: m.role === "model" ? "assistant" : "user", content: m.text })),
              maxTokens,
              timeoutMs: ms,
            },
            "daily coach",
          ),
        );
      } else {
        const res = await workersOnce(
          env,
          st,
          [
            { role: "system", content: `${system}\n\n${context}` },
            ...h.map((m) => ({ role: m.role === "model" ? "assistant" : "user", content: m.text })),
          ],
          { maxTokens },
          ms,
          false,
        );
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

// history: [{ role: "user" | "model", text }]. Mutates the plan when tools change it.
// Returns { reply, changes: [text], via: "claude" | "workers-ai" }. The models in the order of the chat chain; if
// one fails before changing anything, the next answers instead.
// The whole answer has a time budget, so the rider gets a reply (or a clear "too slow") instead of a request that
// hangs. It stays under the page's 55 s wait (coachpage.tsx CLIENT_WAIT_MS); each model in the chain gets its own
// share (ai-config.ts CHAINS), so a slow one hands over quickly.
export const CHAT_BUDGET_MS = 50000;
