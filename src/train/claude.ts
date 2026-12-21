// Claude (Anthropic API): the coach chat's first model when the ANTHROPIC_API_KEY secret is set. Paid per token
// (Claude Haiku 5.5: $0.10 / $0.50 per million tokens in / out, cache reads a tenth of that), so only the chat
// uses it; the daily jobs stay on the free models. Without the key nothing here runs and the chat works as before.

import Anthropic from "@anthropic-ai/sdk";
import { AI_CONFIG } from "./ai-config.js";
import { toTools } from "./workersai.js";
import type { Env } from "../types.js";

export const hasClaude = (env: Env) => !!env.ANTHROPIC_API_KEY;
export const claudeModel = (env: Env) => env.CLAUDE_MODEL || AI_CONFIG.claudeModel;

// Gemini-style declarations as Claude tools. The last one carries the cache mark, so the tools and the system
// prompt in front of the plan data are read from the cache on every turn after the first (a tenth of the price).
export function claudeTools(decls: any[]): Anthropic.Tool[] {
  const tools = toTools(decls).map((t: any) => ({ name: t.name, description: t.description, input_schema: { type: "object", ...(t.parameters || {}) } }) as Anthropic.Tool);
  if (tools.length) tools[tools.length - 1] = { ...tools[tools.length - 1], cache_control: { type: "ephemeral" } };
  return tools;
}

// One call. system: [the fixed coach prompt (cached), the plan data (changes daily)]. The whole conversation is
// cached too (top-level cache_control), so the second and later turns of one answer re-read it cheaply.
// No retries here: when Claude fails or is slow, the chat chain hands over to the next model.
export async function runClaude(env: Env, { prompt, context, messages, tools, maxTokens = 1500, timeoutMs }: { prompt: string; context: string; messages: Anthropic.MessageParam[]; tools: Anthropic.Tool[]; maxTokens?: number; timeoutMs: number }) {
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, baseURL: "https://api.anthropic.com", maxRetries: 0, timeout: Math.max(1000, timeoutMs) });
  try {
    return await client.messages.create({
      model: claudeModel(env),
      max_tokens: maxTokens,
      // Low effort: a chat answer, where the rider waits. Thinking stays on (with it off, models sometimes write
      // a tool call as text instead of making it).
      output_config: { effort: "low" },
      cache_control: { type: "ephemeral" },
      system: [
        { type: "text", text: prompt, cache_control: { type: "ephemeral" } },
        { type: "text", text: context },
      ],
      tools,
      messages,
    });
  } catch (e: any) {
    // The chain's error notes read .status and .timeout.
    if (e instanceof Anthropic.APIConnectionTimeoutError) throw Object.assign(new Error("Claude took too long"), { timeout: true });
    if (e instanceof Anthropic.APIError) throw Object.assign(new Error(`Claude: ${e.message}`.slice(0, 300)), { status: e.status });
    throw e;
  }
}

// The answer's text and tool calls ([{ id, name, args }]).
export const claudeText = (res: Anthropic.Message) => res.content.map((b) => (b.type === "text" ? b.text : "")).join("").trim();
export const claudeCalls = (res: Anthropic.Message) =>
  res.content.flatMap((b) => (b.type === "tool_use" ? [{ id: b.id, name: b.name, args: (b.input || {}) as any }] : []));
