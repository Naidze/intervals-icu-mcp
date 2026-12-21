// Which AIs the coach uses. Edit and deploy to switch. Without a deploy, Worker variables in Cloudflare override
// the models: WORKERS_CHAT_MODEL (chat), WORKERS_AI_MODEL (background jobs), WORKERS_SPARE_MODEL (second Workers AI
// try in both; empty turns it off), GEMINI_MODEL, GEMINI_LITE_MODEL. AI_FIRST="gemini" asks Gemini before
// Workers AI.
//
// Claude (paid, the rider's own Anthropic key): first in everything the rider sees (coach chat, Today's note,
// the morning review, plan builds, photos) when they have a key; left out without one. Variable: CLAUDE_MODEL.
//
// Each job has a chain (CHAINS): when one model fails, is too slow, or its answer can't be read, the next one gets
// a go. All but Claude are free: Workers AI shares the account's 10,000 neurons a day, Gemini uses the GEMINI_API_KEY free tier.
// Neurons per million tokens sent / written (Cloudflare, Nov 2026): GLM 4.7 Flash 5,500 / 36,400,
// Gemma 4 26B 9,091 / 27,273, Llama 4 Scout 24,545 / 77,273. A chat message is about 6,000 tokens sent.
export const AI_CONFIG = {
  first: "workers-ai",
  // First model in every chain when the rider has an Anthropic key: reliable tool calls and JSON, well under $1 a
  // month per rider ($0.10 / $0.50 per million tokens in / out). The free models stay behind it.
  claudeModel: "claude-haiku-5-5",
  // Its price in $ per million tokens (Dec 2026, prompts up to 100k tokens), for the "Claude this month" estimate
  // in Settings: sent, read from the cache, written to the cache, written by the model (thinking included).
  claudePrice: { input: 0.1, cacheRead: 0.01, cacheWrite: 0.125, output: 0.5 },
  // Coach chat, where the rider waits: Gemma 4 has tool calling built in (Llama 4 Scout often described a change
  // or wrote the call as text instead of making it) and costs about a third of Scout's neurons.
  chatModel: "@cf/google/gemma-4-26b-a4b-it",
  // Daily review, daily note, AI-built plans (nobody waits): GLM 4.7 Flash, the cheapest on neurons.
  workersModel: "@cf/zai-org/glm-4.7-flash",
  // The second Workers AI model to try in the background chain.
  spareModel: "@cf/google/gemma-4-26b-a4b-it",
  // The chat's second Workers AI model: quick. It sometimes describes a workout or writes a call as text instead
  // of calling the tool; the chat catches that (gemini.js promisesAction, writtenWorkout, cleanReply).
  // Variable: WORKERS_CHAT_SPARE_MODEL.
  spareChatModel: "@cf/meta/llama-4-scout-17b-16e-instruct",
  // Empty: the "flash-latest" alias, or the newest Flash model when Google retires one (see gemini.js).
  geminiModel: "",
  // Gemini's lite model has its own free quota and is rarely busy: the chat's last try.
  geminiLiteModel: "gemini-flash-lite-latest",
  // Workout photos in the coach chat (photo.js): GLM 4.7 Flash reads text only, so photos go to Gemini (free tier
  // takes images) first and to this Workers AI vision model when Gemini fails. Variable: WORKERS_VISION_MODEL.
  visionModel: "@cf/meta/llama-4-scout-17b-16e-instruct",
  // A model that timed out or failed is skipped for this long (5 min: one slow answer shouldn't keep the best model out for long) (for every rider), so the next message goes
  // straight to one that works. Variable: AI_COOLDOWN_MS (0 turns it off).
  cooldownMs: 5 * 60 * 1000,
};

// The order models are asked in, and the most time each may take (ms). chat: the rider is waiting, so a slow
// model hands over quickly (50 s in all, under the page's 55 s wait). background: nobody waits, so each model
// gets a minute, Workers AI one retry after an error, and Gemini its usual retries.
//   ai "claude": only with an Anthropic key (the rider's own; the owner's saved key or secret).
//   use: chat / chatSpare / main / spare (the Workers AI models above), lite (Gemini's lite model); no use: Gemini's main model.
export const CHAINS: Record<string, any[]> = {
  chat: [
    { ai: "claude", ms: 20000 },
    { ai: "workers-ai", use: "chat", ms: 20000 },
    { ai: "workers-ai", use: "chatSpare", ms: 12000 },
    { ai: "gemini", ms: 8000 },
    { ai: "gemini", use: "lite", ms: 10000 },
  ],
  background: [
    { ai: "claude", ms: 60000 },
    { ai: "workers-ai", use: "main", ms: 60000 },
    { ai: "workers-ai", use: "chatSpare", ms: 60000 },
    { ai: "workers-ai", use: "spare", ms: 60000 },
    { ai: "gemini", ms: 60000 },
  ],
};

// Names the rider sees ("Answered by Gemma 4").
export const MODEL_NAMES: Record<string, string> = {
  "claude-haiku-5-5": "Claude Haiku 5.5",
  "@cf/meta/llama-4-scout-17b-16e-instruct": "Llama 4 Scout",
  "@cf/zai-org/glm-4.7-flash": "GLM 4.7 Flash",
  "@cf/google/gemma-4-26b-a4b-it": "Gemma 4",
};

// How to talk to each Workers AI model. A model not listed here gets the plain options (max_tokens only).
//   openai: answers in the OpenAI shape (choices[0].message, tool calls with ids)
//   body: extra request fields, e.g. turning off a reasoning model's thinking (faster, and the token limit goes
//         to the answer)
//   json: takes response_format json_object
//   maxOut: most tokens it may write per answer
export const WORKERS_MODELS: Record<string, any> = {
  // Background jobs: tool calling and JSON mode built in, 131k context, cheap on neurons, free on the Free plan.
  "@cf/zai-org/glm-4.7-flash": { openai: true, json: true, maxOut: 8000, body: { chat_template_kwargs: { enable_thinking: false } } },
  // Chat: quick; sometimes writes tool calls as text (workersai.js textCalls handles that).
  "@cf/meta/llama-4-scout-17b-16e-instruct": { maxOut: 4000 },
  // Spare: tool calling built in, cheap on neurons, free on the Free plan. JSON mode not relied on (readJSON copes).
  "@cf/google/gemma-4-26b-a4b-it": { openai: true, maxOut: 4000 },
};

export const AI_NAMES: Record<string, string> = { "workers-ai": "Workers AI", gemini: "Gemini", claude: "Claude" };
