// Claude (Anthropic API): the first model for everything a rider sees (chat, Today's note, morning review, plan
// builds, photos) when they have an Anthropic key: their own, or for the owner the key saved in Settings or the
// ANTHROPIC_API_KEY secret. Paid per token by the key's owner (Claude Haiku 5.5: $0.10 / $0.50 per million tokens
// in / out, cache reads a tenth of that). Without a key nothing here runs and the free models do everything.

import Anthropic from "@anthropic-ai/sdk";
import { AI_CONFIG } from "./ai-config.js";
import { toTools } from "./workersai.js";
import { openSecret, sealSecret } from "../../util.js";
import { updateRecord } from "../record.js";
import type { Env } from "../../types.js";

export const hasClaude = (env: Env) => !!env.ANTHROPIC_API_KEY;
export const claudeModel = (env: Env) => env.CLAUDE_MODEL || AI_CONFIG.claudeModel;

// The coach's tool declarations as Claude tools. The last one carries the cache mark, so the tools and the system
// prompt in front of the plan data are read from the cache on every turn after the first (a tenth of the price).
export function claudeTools(decls: any[]): Anthropic.Tool[] {
  const tools = toTools(decls).map(
    (t: any) =>
      ({
        name: t.name,
        description: t.description,
        input_schema: { type: "object", ...(t.parameters || {}) },
      }) as Anthropic.Tool,
  );
  if (tools.length) tools[tools.length - 1] = { ...tools[tools.length - 1], cache_control: { type: "ephemeral" } };
  return tools;
}

// One call. system: [the fixed coach prompt (cached), the plan data (changes daily)]. The whole conversation is
// cached too (top-level cache_control), so the second and later turns of one answer re-read it cheaply.
// No retries here: when Claude fails or is slow, the chat chain hands over to the next model.
export async function runClaude(
  env: Env,
  {
    prompt,
    context,
    messages,
    tools,
    maxTokens = 1500,
    timeoutMs,
  }: {
    prompt: string;
    context: string;
    messages: Anthropic.MessageParam[];
    tools: Anthropic.Tool[];
    maxTokens?: number;
    timeoutMs: number;
  },
) {
  const client = new Anthropic({
    apiKey: env.ANTHROPIC_API_KEY,
    baseURL: "https://api.anthropic.com",
    maxRetries: 0,
    timeout: Math.max(1000, Math.round(timeoutMs)),
  });
  try {
    const body: any = {
      model: claudeModel(env),
      max_tokens: maxTokens,
      // Low effort: a chat answer, where the rider waits. Thinking stays on (with it off, models sometimes write
      // a tool call as text instead of making it).
      output_config: { effort: "low" },
      // Haiku 5.5 binds each thinking block to the request that made it (system, tools, earlier messages). The chat
      // loads more tools mid-answer (more_tools), which changes the tool list, and Anthropic then refused the earlier
      // thinking with a 400 ("bound to a different conversation"). drop_block lets it drop such blocks instead.
      thinking: { type: "adaptive", block_binding: { prefix_mismatch_behavior: "drop_block" } },
      cache_control: { type: "ephemeral" },
      system: [
        { type: "text", text: prompt, cache_control: { type: "ephemeral" } },
        ...(context ? [{ type: "text" as const, text: context }] : []),
      ],
      ...(tools.length ? { tools } : {}),
      messages,
    };
    return (await client.messages.create(body, {
      headers: { "anthropic-beta": "thinking-binding-controls-2026-08-01" },
    })) as Anthropic.Message;
  } catch (e: any) {
    // The chain's error notes read .status and .timeout.
    if (e instanceof Anthropic.APIConnectionTimeoutError)
      throw Object.assign(new Error("Claude took too long"), { timeout: true });
    if (e instanceof Anthropic.APIError)
      throw Object.assign(new Error(`Claude: ${e.message}`.slice(0, 300)), { status: e.status });
    throw e;
  }
}

// The answer's text and tool calls ([{ id, name, args }]).
export const claudeText = (res: Anthropic.Message) =>
  res.content
    .map((b) => (b.type === "text" ? b.text : ""))
    .join("")
    .trim();
export const claudeCalls = (res: Anthropic.Message) =>
  res.content.flatMap((b) => (b.type === "tool_use" ? [{ id: b.id, name: b.name, args: (b.input || {}) as any }] : []));

// Is this a working Anthropic key? Asks for the coach's model (free, no tokens). Returns null when it works, else
// what to tell the rider.
export async function checkClaudeKey(env: Env, key: string) {
  const client = new Anthropic({ apiKey: key, baseURL: "https://api.anthropic.com", maxRetries: 0, timeout: 10000 });
  try {
    await client.models.retrieve(claudeModel(env));
    return null;
  } catch (e: any) {
    if (e instanceof Anthropic.AuthenticationError)
      return "Anthropic didn't accept that key. Check that you copied all of it.";
    if (e instanceof Anthropic.PermissionDeniedError)
      return "That key can't use Claude Haiku. Check the key's workspace in the Anthropic Console.";
    return `Couldn't check the key with Anthropic just now (${String(e?.message || e).slice(0, 120)}). Try again in a minute.`;
  }
}

// "Claude this month" in Settings: tokens per month in the rider's own space (env is the rider's), one KV write
// per chat answer. { msgs, input, cacheRead, cacheWrite, output }.
const useKey = (month: string) => `watts:claude-use:${month}`;
export const thisMonth = () => new Date().toISOString().slice(0, 7);
export function addUsage(sum: any, u: any) {
  sum.input += u?.input_tokens || 0;
  sum.cacheRead += u?.cache_read_input_tokens || 0;
  sum.cacheWrite += u?.cache_creation_input_tokens || 0;
  sum.output += u?.output_tokens || 0;
  return sum;
}
export const emptyUse = () => ({ msgs: 0, input: 0, cacheRead: 0, cacheWrite: 0, output: 0 });
export async function saveClaudeUse(env: Env, turn: any) {
  if (!env.USERS || !(turn.input || turn.output || turn.cacheRead || turn.cacheWrite)) return;
  const k = useKey(thisMonth());
  const add = (was: any) => {
    const cur: any = { ...emptyUse(), ...was };
    for (const f of ["input", "cacheRead", "cacheWrite", "output"]) cur[f] += turn[f] || 0;
    cur.msgs += 1;
    return cur;
  };
  // kept a little over a year
  await updateRecord(env, k, add, { expirationTtl: 400 * 86400 }).catch((e: any) =>
    console.log("Claude use not counted:", String(e?.message || e)),
  );
}
export async function claudeUse(env: Env, month = thisMonth()) {
  const u = await env.USERS?.get?.(useKey(month), "json").catch(() => null);
  return u ? { ...emptyUse(), ...u } : null;
}
// Estimated cost in $ at the model's list price (AI_CONFIG.claudePrice).
export function claudeCost(u: any) {
  const p = AI_CONFIG.claudePrice;
  return (u.input * p.input + u.cacheRead * p.cacheRead + u.cacheWrite * p.cacheWrite + u.output * p.output) / 1e6;
}

// The owner's own Anthropic key, saved in Settings (KV watts:claude-key in the owner's space, encrypted with
// CREDENTIALS_KEY): wins over the ANTHROPIC_API_KEY secret, so the secret can be deleted. Riders' scoped KV can't
// reach it. Returns { key, savedAt } or null.
const OWNER_KEY = "watts:claude-key";
export async function ownerClaudeKey(env: Env) {
  const rec = await env.USERS?.get<any>(OWNER_KEY, "json").catch(() => null);
  const key = rec?.key ? await openSecret(env, rec.key).catch(() => null) : null;
  return key ? { key, savedAt: rec.savedAt || null } : null;
}
export async function setOwnerClaudeKey(env: Env, key: string | null) {
  if (key)
    await env.USERS.put(
      OWNER_KEY,
      JSON.stringify({ key: await sealSecret(env, key), savedAt: new Date().toISOString() }),
    );
  else await env.USERS.delete(OWNER_KEY);
}
