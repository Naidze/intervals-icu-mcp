// A session's sets, reps and weights in words.

import { type Exercise, exerciseById } from "./exercises.js";

export const secsText = (n: number) =>
  n < 60 || n % 60
    ? n > 90
      ? `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")} min`
      : `${n} s`
    : `${n / 60} min`;

/** One exercise as it was done. s: [reps or seconds held, kg (0 = none)] per set. t: what was planned per set. */
export interface LogItem {
  id?: string;
  n?: string;
  side?: true;
  hold?: true;
  t: number;
  s: [number, number][];
}
export const dumbbells = (x: Exercise) => x.kit.includes("dumbbells");
/** One dumbbell, in both hands or one. */
const SINGLE = new Set(["goblet", "triext", "onerow"]);
/** Two weights at once, each counted alone: "20 kg each". */
export const inPairs = (x: Exercise) => dumbbells(x) && !SINGLE.has(x.id);
export const kgText = (kg: number) => `${Math.round(kg * 100) / 100}\u00a0kg`;
/** "3 × 8 · 20 kg", "8, 8, 6 · 20 kg" or "8 × 20 kg, 6 × 17.5 kg". */
export const setsText = (l: { s: [number, number][]; hold?: any }, each = false) => {
  const n = l.s.map((x) => (l.hold ? secsText(x[0]) : String(x[0]))),
    kgs = l.s.map((x) => x[1]),
    one = kgs.every((k) => k === kgs[0]),
    e = each ? " each" : "";
  if (one)
    return `${n.length > 1 && n.every((v) => v === n[0]) ? `${n.length} × ${n[0]}` : n.join(", ")}${kgs[0] ? ` · ${kgText(kgs[0])}${e}` : l.hold ? "" : " reps"}`;
  return l.s.map((x, i) => `${n[i]}${x[1] ? `\u00a0×\u00a0${kgText(x[1])}${e}` : ""}`).join(", ");
};
export const logName = (l: LogItem) => (l.id && exerciseById(l.id)?.n) || l.n || "Exercise";
export const logText = (l: LogItem) =>
  `${setsText(l, !!l.id && !!exerciseById(l.id) && inPairs(exerciseById(l.id)!))}${l.side ? ", each side" : ""}`;
