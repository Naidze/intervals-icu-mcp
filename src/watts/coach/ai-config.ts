// Which AIs the coach uses. Edit and deploy to switch. Without a deploy, Worker variables in Cloudflare override
// the first models: WORKERS_CHAT_MODEL (chat), WORKERS_FIRST_MODEL (background jobs), WORKERS_VISION_MODEL (photos).
// The privacy policy (src/pages/privacy.tsx) says who gets the riders' data: keep it in step.
//
// Claude (paid, the rider's own Anthropic key): first in the coach chat and for workout photos when they have a key;
// for Today's note, the morning review and plan builds Llama 4 Scout goes first and Claude takes over when it
// fails. Left out without a key. Variable: CLAUDE_MODEL.
//
// The free models are Gemma 4 and Llama 4 Scout, both on Cloudflare Workers AI, and they share the account's 10,000
// neurons a day. (Google Gemini and GLM 4.7 Flash were backups until 23 Dec 2026; the owner wanted only these two.)
// Each job has a chain (CHAINS): when one model fails, is too slow, or its answer can't be read, the next one gets
// a go. Neurons per million tokens sent / written (Cloudflare, Nov 2026): Gemma 4 26B 9,091 / 27,273,
// Llama 4 Scout 24,545 / 77,273. A chat message is about 6,000 tokens sent.
export const AI_CONFIG = {
  // First in the chat and for photos when the rider has an Anthropic key: reliable tool calls and JSON, well under $1
  // a month per rider ($0.10 / $0.50 per million tokens in / out). The free models stay behind it.
  claudeModel: "claude-haiku-5-5",
  // Its price in $ per million tokens (Dec 2026, prompts up to 100k tokens), for the "Claude this month" estimate
  // in Settings: sent, read from the cache, written to the cache, written by the model (thinking included).
  claudePrice: { input: 0.1, cacheRead: 0.01, cacheWrite: 0.125, output: 0.5 },
  // Coach chat, where the rider waits: Gemma 4 has tool calling built in (Llama 4 Scout often described a change
  // or wrote the call as text instead of making it; the chat catches that, see replycheck.ts promisesAction,
  // writtenWorkout, cleanReply) and costs about a third of Scout's neurons. Also the background jobs' last backup.
  chatModel: "@cf/google/gemma-4-26b-a4b-it",
  // The first model for background jobs (Today's note, the morning review, plan builds): the owner is happy with its
  // notes. Claude (with a key) takes over when it fails. Also the chat's backup.
  firstModel: "@cf/meta/llama-4-scout-17b-16e-instruct",
  // Workout photos in the coach chat (photo.ts): Claude first (with a key), then this one.
  visionModel: "@cf/meta/llama-4-scout-17b-16e-instruct",
  // A model that timed out or failed is skipped for this long (for every rider), so the next message goes straight to
  // one that works. 5 min: one slow answer shouldn't keep the best model out for long. Variable: AI_COOLDOWN_MS (0
  // turns it off).
  cooldownMs: 5 * 60 * 1000,
};

// The order models are asked in, and the most time each may take (ms). chat: the rider is waiting, so a slow
// model hands over quickly (50 s in all, under the page's 55 s wait; the last one gets all that's left).
// background: nobody waits, so each model gets longer, and Workers AI one retry after an error.
//   ai "claude": only with an Anthropic key (the rider's own; the owner's saved key or secret).
//   wait: the most time while the rider waits for a background job (ai.ts stepTime): the first model hands over
//     sooner, so Claude or Gemma 4 has time for a whole answer. Default: ms.
//   use: chat / first (the job's first model, which a variable can change), gemma / scout (the backups).
export const CHAINS: Record<string, any[]> = {
  chat: [
    { ai: "claude", ms: 20000 },
    { ai: "workers-ai", use: "chat", ms: 20000 },
    { ai: "workers-ai", use: "scout", ms: 10000 },
    { ai: "workers-ai", use: "gemma", ms: 10000 }, // only when WORKERS_CHAT_MODEL puts another model first
  ],
  // Today's note, the morning review, plan builds: Llama 4 Scout first (30 s, so Claude still has time when it
  // hangs), Claude when Scout fails or its answer can't be read, then Gemma 4.
  background: [
    { ai: "workers-ai", use: "first", ms: 30000, wait: 15000 },
    { ai: "claude", ms: 60000, wait: 20000 },
    { ai: "workers-ai", use: "gemma", ms: 60000 },
  ],
  // Fixing a workout read from a photo (the rider's "make it Friday"): Claude first, like reading the photo.
  photo: [
    { ai: "claude", ms: 30000 },
    { ai: "workers-ai", use: "scout", ms: 60000 },
    { ai: "workers-ai", use: "gemma", ms: 60000 },
  ],
};

// Who runs each AI in the chains, as riders are asked to agree to it (consent.tsx). When one is added, or gets data for
// something new, raise CONSENT_V there so everyone is asked again, and update src/pages/privacy.tsx.
export const AI_COMPANIES: Record<string, { name: string; note?: string }> = {
  "workers-ai": { name: "Cloudflare" },
  claude: { name: "Anthropic", note: "Anthropic gets it only if you add your own key." },
};
export const aiCompanies = () =>
  Object.keys(AI_COMPANIES)
    .filter((ai) => Object.values(CHAINS).some((c) => c.some((x) => x.ai === ai)))
    .map((ai) => AI_COMPANIES[ai]);

// Names the rider sees ("Answered by Gemma 4").
export const MODEL_NAMES: Record<string, string> = {
  "claude-haiku-5-5": "Claude Haiku 5.5",
  "@cf/meta/llama-4-scout-17b-16e-instruct": "Llama 4 Scout",
  "@cf/google/gemma-4-26b-a4b-it": "Gemma 4",
};

// How to talk to each Workers AI model. A model not listed here gets the plain options (max_tokens only).
//   openai: answers in the OpenAI shape (choices[0].message, tool calls with ids)
//   maxOut: most tokens it may write per answer
export const WORKERS_MODELS: Record<string, any> = {
  // Tool calling built in, cheap on neurons, free on the Free plan.
  "@cf/google/gemma-4-26b-a4b-it": { openai: true, maxOut: 4000 },
  // Quick; sometimes writes tool calls as text (workersai.ts textCalls handles that).
  "@cf/meta/llama-4-scout-17b-16e-instruct": { maxOut: 4000 },
};

export const AI_NAMES: Record<string, string> = { "workers-ai": "Workers AI", claude: "Claude" };
