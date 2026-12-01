// Which AI the coach uses (daily review, daily note, chat, AI-built plans). Edit and deploy to switch.
// Without a deploy, Worker variables in Cloudflare override it: AI_FIRST ("workers-ai" or "gemini"),
// WORKERS_AI_MODEL and GEMINI_MODEL.
//
// The first AI answers; when it fails, is too slow or its answer can't be read, the other one gets a go.
// Both are free: Workers AI uses the account's daily allowance (10,000 neurons; a daily review with GLM 4.7 Flash
// costs about 30, so a few hundred answers a day), Gemini the free tier of the GEMINI_API_KEY.
export const AI_CONFIG = {
  first: "workers-ai",
  workersModel: "@cf/zai-org/glm-4.7-flash",
  // Empty: the "flash-latest" alias, or the newest Flash model when Google retires one (see gemini.js).
  geminiModel: "",
  // Workout photos in the coach chat (photo.js): GLM 4.7 Flash reads text only, so photos go to Gemini (free tier
  // takes images) first and to this Workers AI vision model when Gemini fails. Variable: WORKERS_VISION_MODEL.
  visionModel: "@cf/meta/llama-4-scout-17b-16e-instruct",
};

// How to talk to each Workers AI model. A model not listed here gets the plain options (max_tokens only).
//   openai: answers in the OpenAI shape (choices[0].message, tool calls with ids)
//   body: extra request fields, e.g. turning off a reasoning model's thinking (faster, and the token limit goes
//         to the answer)
//   json: takes response_format json_object
//   maxOut: most tokens it may write per answer
export const WORKERS_MODELS = {
  // Default: tool calling and JSON mode built in, 131k context, cheap on neurons, free on the Free plan.
  "@cf/zai-org/glm-4.7-flash": { openai: true, json: true, maxOut: 8000, body: { chat_template_kwargs: { enable_thinking: false } } },
  // The earlier default: works, but often writes tool calls as text (workersai.js textCalls handles that).
  "@cf/meta/llama-4-scout-17b-16e-instruct": { maxOut: 4000 },
};

export const AI_NAMES = { "workers-ai": "Workers AI", gemini: "Gemini" };
