// Cloudflare Workers AI (the AI binding in wrangler.toml): the backup when Gemini is busy, out of quota or
// down, and the only AI when there's no Gemini key. Free allowance per day on Cloudflare's side; what's sent
// isn't used for training. Model: WORKERS_AI_MODEL, or a Llama 4 model with function calling.

export const workersModel = (env) => env.WORKERS_AI_MODEL || "@cf/meta/llama-4-scout-17b-16e-instruct";
export const hasWorkersAI = (env) => !!env.AI && typeof env.AI.run === "function";

// Gemini's schema (types in capitals) to JSON Schema.
function schema(s) {
  if (!s || typeof s !== "object") return s;
  const out = { ...s };
  if (out.type) out.type = String(out.type).toLowerCase();
  if (out.properties) out.properties = Object.fromEntries(Object.entries(out.properties).map(([k, v]) => [k, schema(v)]));
  if (out.items) out.items = schema(out.items);
  return out;
}
export const toTools = (decls) => decls.map((d) => ({ name: d.name, description: d.description, parameters: schema(d.parameters) }));

// Tool calls come back as [{ name, arguments }] or, on some models, OpenAI-style
// [{ function: { name, arguments: "<json>" } }]. Returns [{ name, args }].
export function toolCalls(res) {
  const raw = res?.tool_calls || res?.choices?.[0]?.message?.tool_calls || [];
  return raw
    .map((c) => {
      const f = c.function || c;
      let args = f.arguments ?? f.parameters ?? {};
      if (typeof args === "string") {
        try {
          args = JSON.parse(args);
        } catch {
          args = {};
        }
      }
      return f.name ? { name: f.name, args } : null;
    })
    .filter(Boolean);
}
export const replyText = (res) => String(res?.response ?? res?.choices?.[0]?.message?.content ?? "").trim();

export async function runWorkersAI(env, messages, { tools = null, maxTokens = 700 } = {}) {
  return env.AI.run(workersModel(env), { messages, max_tokens: maxTokens, temperature: 0.4, ...(tools ? { tools } : {}) });
}
