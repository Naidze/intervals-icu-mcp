// Cloudflare Workers AI (the AI binding in wrangler.toml): the coach's free models (see ai-config.ts).
// Free allowance per day on Cloudflare's side; what's sent isn't used for training.

import { WORKERS_MODELS } from "./ai-config.js";
import type { Env } from "../../types.js";

const profile = (model: string) => WORKERS_MODELS[model] || {};
export const hasWorkersAI = (env: Env) => !!env.AI && typeof env.AI.run === "function";

// The coach's tool declarations (types in capitals) to JSON Schema.
function schema(s: any) {
  if (!s || typeof s !== "object") return s;
  const out = { ...s };
  if (out.type) out.type = String(out.type).toLowerCase();
  if (out.properties)
    out.properties = Object.fromEntries(Object.entries(out.properties).map(([k, v]) => [k, schema(v)]));
  if (out.items) out.items = schema(out.items);
  return out;
}
export const toTools = (decls: any) =>
  decls.map((d: any) => ({ name: d.name, description: d.description, parameters: schema(d.parameters) }));

// Tool calls come back as [{ name, arguments }] or, on some models, OpenAI-style
// [{ function: { name, arguments: "<json>" } }]. Returns [{ name, args }].
export function toolCalls(res: any) {
  const raw = res?.tool_calls || res?.choices?.[0]?.message?.tool_calls || [];
  return raw
    .map((c: any) => {
      const f = c.function || c;
      let args = f.arguments ?? f.parameters ?? {};
      if (typeof args === "string") {
        try {
          args = JSON.parse(args);
        } catch {
          args = {};
        }
      }
      return f.name ? { name: f.name, args, ...(c.id ? { id: c.id } : {}) } : null;
    })
    .filter(Boolean);
}
// Workers AI answers as { response } or in the OpenAI shape ({ choices }); when the model's answer is JSON,
// response can come back already parsed as an object, so it's turned back into text.
// A reasoning model's thinking, if it shows up in the text, is left out.
export const replyText = (res: any) => {
  const r = res?.response ?? res?.choices?.[0]?.message?.content ?? "";
  return (r && typeof r === "object" ? JSON.stringify(r) : String(r))
    .replace(/<think>[\s\S]*?(<\/think>|$)/g, "")
    .trim();
};

// Llama sometimes writes its tool calls into the reply text instead of returning them, either Python-style,
// [set_ride(date="2026-11-28", workout_id="rec-30")], or as JSON, {"name": "skip_ride", "parameters": {...}}.
// Pulls out calls to the known tools and returns { calls: [{ name, args }], text } with the calls removed.
export function textCalls(text: string, names: any) {
  let s = String(text || "").replace(/<\|python_(start|end)\|>|<\|eom\|>|<\|eot\|>/g, "");
  const calls = [];
  const cut = [];
  // Python-style: name(key=value, ...)
  const re = new RegExp(`\\b(${names.map((n: string) => n.replace(/[^\w]/g, "")).join("|")})\\s*\\(`, "g");
  for (let m; (m = re.exec(s));) {
    const parsed = pyArgs(s, m.index + m[0].length);
    if (!parsed) continue;
    calls.push({ name: m[1], args: parsed.args });
    cut.push([m.index, parsed.end]);
    re.lastIndex = parsed.end;
  }
  // JSON objects that name a known tool
  for (let i = s.indexOf("{"); i !== -1; i = s.indexOf("{", i + 1)) {
    if (cut.some(([a, b]) => i >= a && i < b)) continue;
    const end = jsonEnd(s, i);
    if (end < 0) continue;
    try {
      const o = JSON.parse(s.slice(i, end));
      const name = o?.name || o?.function?.name;
      if (!names.includes(name)) continue;
      let args = o.parameters ?? o.arguments ?? o.function?.arguments ?? {};
      if (typeof args === "string") args = JSON.parse(args);
      calls.push({ name, args });
      cut.push([i, end]);
      i = end - 1;
    } catch {}
  }
  if (!calls.length) return { calls, text: s.trim() };
  cut.sort((a, b) => b[0] - a[0]);
  for (const [a, b] of cut) s = s.slice(0, a) + s.slice(b);
  // drop the list brackets, commas and code fences that held the calls
  s = s
    .replace(/```\w*\s*```/g, "")
    .replace(/\[[\s,;]*\]/g, "")
    .replace(/^[\s,;\[\]]+$/gm, "");
  return { calls, text: s.replace(/\n{3,}/g, "\n\n").trim() };
}

// key=value, ... up to the closing ")". Values: quoted strings, numbers, True/False/None, or JSON.
function pyArgs(s: any, i: number) {
  const args: Record<string, any> = {};
  const ws = () => {
    while (/\s/.test(s[i] || "")) i++;
  };
  for (;;) {
    ws();
    if (s[i] === ")") return { args, end: i + 1 };
    const k = /^[A-Za-z_]\w*/.exec(s.slice(i));
    if (!k) return null;
    i += k[0].length;
    ws();
    if (s[i] !== "=" && s[i] !== ":") return null;
    i++;
    ws();
    let v;
    if (s[i] === '"' || s[i] === "'") {
      const q = s[i];
      let j = i + 1,
        out = "";
      for (; j < s.length && s[j] !== q; j++) out += s[j] === "\\" ? s[++j] : s[j];
      if (j >= s.length) return null;
      v = out;
      i = j + 1;
    } else if (s[i] === "{" || s[i] === "[") {
      const end = jsonEnd(s, i);
      if (end < 0) return null;
      v = looseJSON(s.slice(i, end));
      if (v === undefined) return null;
      i = end;
    } else {
      const t = /^[^,)\s]+/.exec(s.slice(i));
      if (!t) return null;
      i += t[0].length;
      v =
        t[0] === "True" || t[0] === "true"
          ? true
          : t[0] === "False" || t[0] === "false"
            ? false
            : t[0] === "None" || t[0] === "null"
              ? null
              : Number.isFinite(Number(t[0]))
                ? Number(t[0])
                : t[0];
    }
    if (v !== null) args[k[0]] = v;
    ws();
    if (s[i] === ",") i++;
    else if (s[i] !== ")") return null;
  }
}

// JSON, or the Python-ish form Llama 4 Scout writes inside a text call (seen live 2026-12-09):
// [{minutes=10, percent=70, label="Warm-up"}, {repeat=3, steps=[...]}] or {'minutes': 10, 'x': True}.
// Returns the value, or undefined when it can't be read either way.
export function looseJSON(t: string) {
  try {
    return JSON.parse(t);
  } catch {}
  // Rewrite outside strings only: bare keys get quotes, = and ' become JSON, Python literals become JSON ones.
  let out = "",
    str: string | null = null;
  for (let j = 0; j < t.length; j++) {
    const c = t[j];
    if (str) {
      if (c === "\\") {
        out += c + (t[++j] ?? "");
        continue;
      }
      if (c === str) {
        out += '"';
        str = null;
        continue;
      }
      out += c === '"' ? '\\"' : c;
      continue;
    }
    if (c === '"' || c === "'") {
      str = c;
      out += '"';
      continue;
    }
    const key = /^([A-Za-z_]\w*)\s*[=:]/.exec(t.slice(j));
    if (key && /[{,]\s*$/.test(out)) {
      out += `"${key[1]}":`;
      j += key[0].length - 1;
      continue;
    }
    const lit = /^(True|False|None)\b/.exec(t.slice(j));
    if (lit) {
      out += lit[1] === "True" ? "true" : lit[1] === "False" ? "false" : "null";
      j += lit[0].length - 1;
      continue;
    }
    out += c;
  }
  try {
    return JSON.parse(out.replace(/,\s*([}\]])/g, "$1"));
  } catch {
    return undefined;
  }
}

// Index just past the bracketed JSON value starting at i, or -1.
function jsonEnd(s: any, i: number) {
  let depth = 0,
    str = false;
  for (let j = i; j < s.length; j++) {
    const c = s[j];
    if (str) {
      if (c === "\\") j++;
      else if (c === '"') str = false;
    } else if (c === '"') str = true;
    else if (c === "{" || c === "[") depth++;
    else if (c === "}" || c === "]") {
      if (--depth === 0) return j + 1;
    }
  }
  return -1;
}

// OpenAI-shaped models want tools as { type: "function", function: {...} }; others take them plain.
export async function runWorkersAI(env: Env, messages: any, { tools = null, maxTokens = 700, model }: any) {
  const p = profile(model);
  const max = Math.min(maxTokens, p.maxOut || maxTokens);
  return env.AI!.run(model, {
    messages,
    max_tokens: max,
    temperature: 0.4,
    ...(tools ? { tools: p.openai ? tools.map((t: any) => ({ type: "function", function: t })) : tools } : {}),
  });
}

// The assistant's tool calls and their results, as the next request's messages: with ids in the OpenAI shape
// when the model gave ids, else the plain form Llama understands.
export function toolTurn(calls: any, results: any) {
  if (calls.every((c: any) => c.id)) {
    return [
      {
        role: "assistant",
        content: "",
        tool_calls: calls.map((c: any) => ({
          id: c.id,
          type: "function",
          function: { name: c.name, arguments: JSON.stringify(c.args) },
        })),
      },
      ...calls.map((c: any, i: string | number) => ({
        role: "tool",
        tool_call_id: c.id,
        name: c.name,
        content: JSON.stringify(results[i]),
      })),
    ];
  }
  return [
    { role: "assistant", content: JSON.stringify(calls.map((c: any) => ({ name: c.name, arguments: c.args }))) },
    ...calls.map((c: any, i: string | number) => ({ role: "tool", name: c.name, content: JSON.stringify(results[i]) })),
  ];
}
