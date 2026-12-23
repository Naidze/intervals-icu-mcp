// The sets of a followed session: reps (or seconds) and weights. Kept on the day (plan.gym[date][].done.log), per
// exercise for next time (KV train:weights, one write per saved session), and sent to Intervals.icu, onto the
// watch's recording of the same session.

import { intervals } from "../intervals/api.js";
import { addDays } from "../util.js";
import { isLift } from "./adapt.js";
import { exerciseById, type Exercise } from "./exercises.js";
import { MOVES, type Muscle } from "./figure/poses.js";
import { gymOn, secsText, type GymEntry, type GymItem, type GymSession } from "./gym.js";
import type { Day, Env, Plan } from "../types.js";

/** One exercise as it was done. s: [reps or seconds held, kg (0 = none)] per set. t: what was planned per set. */
export interface LogItem {
  id?: string;
  n?: string;
  side?: true;
  hold?: true;
  t: number;
  s: [number, number][];
}

// ---------- what takes a weight ----------
// Bodyweight moves that are often done holding one.
const CAN_LOAD = new Set(["splitsquat", "lunge", "sidelunge", "stepup", "stepdown", "boxsquat1", "slrdl", "gluteb", "bridge", "calf", "calf2", "soleus", "pullup", "chinup", "dips", "walklunge", "russian"]);
/** The weight comes on top of the body's own. */
const ADDED = new Set(["pullup", "chinup", "dips"]);
const barbell = (x: Exercise) => x.kit.includes("barbell");
const dumbbells = (x: Exercise) => x.kit.includes("dumbbells");
const plates = (x: Exercise) => barbell(x) || x.kit.includes("machines");
/** One dumbbell, in both hands or one. */
const SINGLE = new Set(["goblet", "triext", "onerow"]);
export const takesWeight = (x: Exercise, s: Pick<GymSession, "kind" | "physio">) => (x.id ? !x.mob && (plates(x) || dumbbells(x) || x.kit.includes("kettlebell") || (x.kit.includes("medball") && x.id !== "mbpush") || CAN_LOAD.has(x.id)) : s.kind === "strength" || !!s.physio);
/** Two weights at once, each counted alone: "20 kg each". */
export const inPairs = (x: Exercise) => dumbbells(x) && !SINGLE.has(x.id);
/** The next weight up that a gym has. */
export const stepAt = (x: Exercise, kg: number) => (plates(x) || kg >= 10 ? 2.5 : 1);
export const kgText = (kg: number) => `${Math.round(kg * 100) / 100}\u00a0kg`;

// ---------- last time ----------
const KEY = "train:weights", KEEP = 12, MAX_KEYS = 200, MAX_KG = 500;
/** Newest first. e: how hard the session was, 1-10. */
export interface Past { d: Day; t: number; s: [number, number][]; e?: number }
export type Weights = Record<string, Past[]>;
export const keyOf = (x: { id?: string; n?: string }) => x.id || "n:" + String(x.n || "").toLowerCase().slice(0, 60);
export async function loadWeights(env: Env): Promise<Weights> {
  const v = await env.USERS.get<any>(KEY, "json").catch(() => null);
  return v && typeof v === "object" && !Array.isArray(v) ? v : {};
}
export async function saveWeights(env: Env, log: LogItem[], date: Day, effort?: number) {
  if (!log.length) return;
  // Read again without a fallback: a failed read must not wipe what was there.
  const all: Weights = (await env.USERS.get<any>(KEY, "json")) || {}, was = JSON.stringify(all);
  for (const l of log) {
    const k = keyOf(l), old = (all[k] || []).filter((p) => p.d !== date);
    delete all[k]; // to the end: the longest unused go first
    all[k] = [{ d: date, t: l.t, s: l.s, ...(effort ? { e: effort } : {}) }, ...old].sort((a, b) => b.d.localeCompare(a.d)).slice(0, KEEP);
  }
  for (const k of Object.keys(all).slice(0, Math.max(0, Object.keys(all).length - MAX_KEYS))) delete all[k];
  if (JSON.stringify(all) !== was) await env.USERS.put(KEY, JSON.stringify(all));
}

const daysApart = (a: Day, b: Day) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
const topKg = (p: Past) => Math.max(0, ...p.s.map((x) => x[1]));
/** "3 × 8 · 20 kg", "8, 8, 6 · 20 kg" or "8 × 20 kg, 6 × 17.5 kg". */
export const setsText = (l: { s: [number, number][]; hold?: any }, each = false) => {
  const n = l.s.map((x) => (l.hold ? secsText(x[0]) : String(x[0]))), kgs = l.s.map((x) => x[1]), one = kgs.every((k) => k === kgs[0]), e = each ? " each" : "";
  if (one) return `${n.length > 1 && n.every((v) => v === n[0]) ? `${n.length} × ${n[0]}` : n.join(", ")}${kgs[0] ? ` · ${kgText(kgs[0])}${e}` : l.hold ? "" : " reps"}`;
  return l.s.map((x, i) => `${n[i]}${x[1] ? `\u00a0×\u00a0${kgText(x[1])}${e}` : ""}`).join(", ");
};
/**
 * The weight to start with today, and why. Up one step once every set got its reps and it wasn't close to all they
 * had; twice in a row when the step is a big one. A physio's exercise only ever shows last time.
 */
export function nextWeight(x: Exercise, reps: number, past: Past[] | undefined, today: Day, physio = false): { kg: number; text: string } {
  const p = past?.find((v) => topKg(v) > 0), each = inPairs(x);
  if (!p) return { kg: 0, text: past?.[0] ? `Last time: ${setsText({ s: past[0].s, hold: x.hold }, each)}.` : "" };
  const kg = topKg(p), last = `Last time: ${setsText({ s: p.s, hold: x.hold }, each)}.`, step = stepAt(x, kg), down = (v: number) => Math.max(Math.min(kg, step), Math.floor(v / step + 1e-6) * step);
  if (physio) return { kg, text: last };
  const gap = daysApart(p.d, today);
  if (gap > 42) return { kg: down(kg * 0.9), text: `${last} That was ${Math.round(gap / 7)} weeks ago, so start a little lighter.` };
  // More reps than last time's plan: about the weight that takes the same effort (Epley).
  if (!x.hold && reps > p.t + 2) return { kg: down((kg * (1 + p.t / 30)) / (1 + reps / 30)), text: `${last} More reps today, so go lighter.` };
  const full = (v?: Past) => !!v && v.s.length > 1 && v.s.every((s) => s[0] >= Math.max(reps, v.t) && s[1] === kg) && !(v.e && v.e >= 9);
  const before = past!.find((v) => v.d < p.d);
  if (gap <= 28 && full(p) && (step <= kg * 0.1 || full(before))) return { kg: kg + step, text: `${last} You got every rep, so try ${kgText(kg + step)}.` };
  return { kg, text: last };
}

// ---------- what the follow screen sent ----------
const num = (v: any, lo: number, hi: number) => (typeof v === "number" && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : null);
/** raw: [[exercise's place, [[reps or seconds, kg], ...]], ...], checked against the session itself. */
export function cleanLog(s: GymSession, items: GymItem[], raw: any): LogItem[] {
  let v: any = null;
  try {
    v = JSON.parse(String(raw || "null"));
  } catch {}
  if (!Array.isArray(v)) return [];
  const out = new Map<number, LogItem>();
  for (const e of v.slice(0, items.length)) {
    const i = items[e?.[0]];
    if (!i || !Array.isArray(e[1])) continue;
    const load = takesWeight(i.x, s);
    const sets = e[1].slice(0, i.sets).flatMap((q: any): [number, number][] => {
      const n = num(q?.[0], 1, i.x.hold ? 3600 : 500), kg = load ? num(q?.[1], 0, MAX_KG) || 0 : 0;
      return n == null ? [] : [[Math.round(n), Math.round(kg * 100) / 100]];
    });
    if (sets.length) out.set(e[0], { ...(i.x.id ? { id: i.x.id } : { n: i.x.n }), ...(i.x.side ? { side: true as const } : {}), ...(i.x.hold ? { hold: true as const } : {}), t: i.reps, s: sets });
  }
  return [...out.entries()].sort((a, b) => a[0] - b[0]).map((x) => x[1]);
}
export const logName = (l: LogItem) => (l.id && exerciseById(l.id)?.n) || l.n || "Exercise";
export const logText = (l: LogItem) => `${setsText(l, !!l.id && !!exerciseById(l.id) && inPairs(exerciseById(l.id)!))}${l.side ? ", each side" : ""}`;

// ---------- Intervals.icu ----------
const ICU: Record<Muscle, string> = {
  quads: "quads", hams: "hamstrings", glutes: "glutes", adductors: "adductors", flexors: "hip-flexors", calves: "calves", shins: "tibialis", biceps: "biceps", triceps: "triceps",
  forearms: "forearms", shoulders: "shoulders", lats: "lats", traps: "traps", lowerback: "lower-back", chest: "chest", obliques: "obliques", abs: "abs",
};
/** The sets as Intervals.icu keeps them (Activity.strength). */
export const icuStrength = (log: LogItem[]) => ({
  exercises: log.map((l) => {
    const x = l.id ? exerciseById(l.id) : null, m = l.id ? MOVES[l.id] : null, kg = l.s.some((q) => q[1] > 0);
    return {
      external_id: keyOf(l), name: logName(l), measure: l.hold ? (kg ? "weight_time" : "time") : kg ? (ADDED.has(l.id || "") ? "weighted_reps" : "weight_reps") : "reps",
      ...(m ? { muscles: m.m.map((k) => ICU[k]), secondary: m.s.map((k) => ICU[k]) } : {}),
      ...(l.side ? { per_side: true } : {}), ...(x && kg && inPairs(x) ? { implements: 2 } : {}),
      sets: l.s.map(([n, w]) => ({ type: "normal", ...(l.hold ? { seconds: n } : { reps: n }), ...(w ? { kg: w } : {}) })),
    };
  }),
});

const TRIES = 4;
/** The watch's recording of this session: a gym activity over at least half of the same time. */
export function recordingOf(plan: Plan, acts: any[], done: NonNullable<GymEntry["done"]>) {
  if (!done.from || !done.at) return null;
  let best: any = null, most = 0;
  for (const a of acts) {
    const from = Date.parse(a?.start_date || ""), secs = +a?.elapsed_time || +a?.moving_time || 0;
    // Strava's can't be changed, and one filled in from Garmin isn't on Intervals.icu.
    if (!Number.isFinite(from) || !secs || !/^i\d+$/.test(a.id) || a.source === "STRAVA" || !isLift(plan, a)) continue;
    const both = Math.min(done.at, from + secs * 1000) - Math.max(done.from, from), share = both / Math.min(done.at - done.from, secs * 1000);
    if (share >= 0.5 && both > most) [best, most] = [a, both];
  }
  return best;
}
/** Puts finished sets on the watch's recordings. The caller saves the plan. */
export async function sendSets(cred: any, plan: Plan, acts: any[], today: Day) {
  let n = 0;
  for (const date of Object.keys(plan.gym || {}).filter((d) => d <= today && d >= addDays(today, -7))) {
    for (const { s, e } of gymOn(plan, date)) {
      const done = e.done;
      if (s.kind !== "strength" || !done?.log?.length || done.sent || (done.tries || 0) >= TRIES) continue;
      const a = recordingOf(plan, acts, done);
      if (!a) continue;
      // Another app's sets are there already: leave them.
      const there = (a.strength?.exercises || []).map((x: any) => x?.name).join("|"), body = icuStrength(done.log);
      if (there && a.id !== done.was) {
        done.sent = a.id;
        // Ours after all, when an earlier try got through but its answer didn't.
        if (there !== body.exercises.map((x) => x.name).join("|")) done.kept = true;
        continue;
      }
      try {
        await intervals(cred, `/activity/${a.id}`, { method: "PUT", body: JSON.stringify({ strength: body }) });
        done.sent = a.id;
        delete done.tries;
        n++;
      } catch (err: any) {
        done.tries = (done.tries || 0) + 1;
        console.log("sending sets failed:", String(err?.message || err).slice(0, 200));
      }
    }
  }
  return n;
}
/** The day has no recording to put the sets on, and they can still be sent as a session of their own. */
export const canRecord = (plan: Plan, date: Day, s: GymSession, e: GymEntry, today: Day) =>
  s.kind === "strength" && !!e.done?.log?.length && !!e.done.from && !e.done.sent && date <= today && date >= addDays(today, -7) && !(plan.extras?.[date] || []).some((x: any) => x.kind === "gym");
/** Adds the session to Intervals.icu as an activity with its sets. */
export async function recordGym(cred: any, s: GymSession, e: GymEntry, date: Day, timezone?: string) {
  const d = e.done!, p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: timezone || "UTC", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(new Date(d.from!)).map((x) => [x.type, x.value]));
  const out: any = await intervals(cred, "/athlete/0/activities/manual", {
    method: "POST",
    body: JSON.stringify({
      type: "WeightTraining", name: s.n, start_date_local: `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}`, moving_time: d.min * 60, elapsed_time: Math.max(d.min * 60, Math.round((d.at! - d.from!) / 1000)),
      ...(d.rpe ? { icu_rpe: d.rpe } : {}), external_id: `train-done-${date}-${s.id}`, strength: icuStrength(d.log!),
    }),
  });
  if (!out?.id) throw new Error("no activity came back");
  d.sent = String(out.id);
}
