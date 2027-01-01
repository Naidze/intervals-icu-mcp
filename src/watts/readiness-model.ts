import type { Env } from "../types.js";
import type { readinessV2 } from "./readiness-v2.js";

export const MODEL_KEY = "watts:readiness-model";
export const READINESS_MODELS = [
  { id: "v1", name: "V1 · Classic", text: "Use the previous readiness model." },
  { id: "v2", name: "V2 · Default", text: "Include recovery time, sleep debt and recent trends. V1 takes over when confidence is low." },
] as const;
export const MODEL_NOTE = "This setting changes only your own score. Your next training review uses this choice. Existing calendar entries stay in place.";

// The owner has the original unprefixed store. Rider requests and scheduled
// jobs use scopedKV. The owner's personal override never applies to other riders.
export async function activeModel(env: Env) {
  if ((env.USERS as any).scope) return "v2";
  return (await env.USERS.get(MODEL_KEY).catch(() => null)) === "v1" ? "v1" : "v2";
}

type Result = ReturnType<typeof readinessV2>;
export function selectReadiness<T extends { score: number; band: string; reasons: any[] }>(model: string, standard: T, v2: Result) {
  if (model !== "v2") return standard;
  if (!v2 || v2.confidence === "low") return { ...standard, model: "fallback" };
  const { score, parts, caps, adjustment } = v2;
  const reasons: { delta: number; text: string }[] = [];
  const warn = (text: string) => reasons.push({ delta: -1, text });
  if (caps.sick) warn("you’re sick or injured");
  if (parts.hrv != null && parts.hrv < 60) warn("HRV below baseline");
  if (parts.battery != null && parts.battery < 40) warn("low Body Battery after sleep");
  if (parts.sleep != null && parts.sleep < 65) warn("poor sleep last night");
  if (v2.signals.debt && v2.signals.debt >= 1) warn("recent sleep debt");
  if (parts.stress != null && parts.stress < 60) warn("elevated stress");
  if (v2.recoveryHours && v2.recoveryHours >= 16) warn("still recovering from recent workouts");
  if (parts.load != null && parts.load < 60) warn("high training load");
  if (adjustment) reasons.push({ delta: adjustment, text: adjustment < 0 ? "you feel below par" : "you feel good" });
  // Keep the existing app, calendar and notification thresholds in sync.
  const band = caps.sick ? "rest" : score >= 65 ? "go" : score >= 45 ? "ease" : "rest";
  return { ...standard, score, band, reasons, model: "v2", hasData: true };
}
