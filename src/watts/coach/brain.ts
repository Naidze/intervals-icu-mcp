// "What your coach knows": a short profile of the rider that the AI coach reads before every chat answer, every
// daily note and every daily review. Facts come from three places: the rider (typed on the About you page), the
// coach (the remember tool, when the rider mentions something lasting in chat) and the plan itself (goal,
// strength days, riding time, thresholds), which are worked out every time and never stored.
// Kept per rider in KV (watts:brain, scoped like every other watts: key).

import { goalLabel } from "../plan/methods.js";
import { fmtPace, paceAt } from "../workouts/sport.js";
import type { Env } from "../../types.js";

export const BRAIN_KEY = "watts:brain";
export const MAX_FACTS = 40;
export const MAX_FACT_LEN = 160;

// The mind map's branches, in the order they go round the centre (clockwise from top left).
export const BRANCHES = [
  { id: "goals", name: "Goals", hint: "Races, targets, what you train for" },
  { id: "training", name: "Training", hint: "Schedule, strength, commutes, habits" },
  { id: "health", name: "Health", hint: "Injuries, niggles, sleep, illness" },
  { id: "life", name: "Life", hint: "Work, family, travel, busy weeks" },
  { id: "likes", name: "Likes", hint: "Workouts you love or hate, indoor or out" },
  { id: "gear", name: "Gear", hint: "Bikes, trainer, watch, power meter" },
] as const;
export type BranchId = (typeof BRANCHES)[number]["id"];
const BRANCH_IDS = new Set<string>(BRANCHES.map((b) => b.id));
export const isBranch = (b: any): b is BranchId => BRANCH_IDS.has(String(b));

export interface Fact {
  id: string;
  branch: BranchId;
  text: string;
  by: "you" | "coach";
  at: string; // ISO time it was added
}
export interface Brain {
  facts: Fact[];
}

const clean = (t: any) =>
  String(t || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_FACT_LEN);
const newId = () => Math.random().toString(36).slice(2, 10);

export async function loadBrain(env: Env): Promise<Brain> {
  const b: any = await env.USERS.get(BRAIN_KEY, "json").catch(() => null);
  return { facts: Array.isArray(b?.facts) ? b.facts.filter((f: any) => f && isBranch(f.branch) && f.text) : [] };
}
export const saveBrain = (env: Env, brain: Brain) =>
  env.USERS.put(BRAIN_KEY, JSON.stringify({ facts: brain.facts.slice(-MAX_FACTS) }));

// Adds a fact; the same text again (any case) is not added twice. Returns the fact, or an error.
export function addFact(brain: Brain, branch: any, text: any, by: Fact["by"]): { fact?: Fact; error?: string } {
  const t = clean(text);
  if (!t) return { error: "Write something to remember." };
  const b = isBranch(branch) ? branch : guessBranch(t);
  const same = brain.facts.find((f) => f.text.toLowerCase() === t.toLowerCase());
  if (same) return { fact: same };
  if (brain.facts.length >= MAX_FACTS)
    return { error: `That's ${MAX_FACTS} things already. Remove one you don't need first.` };
  const fact: Fact = { id: newId(), branch: b, text: t, by, at: new Date().toISOString() };
  brain.facts.push(fact);
  return { fact };
}
export function removeFact(brain: Brain, id: string) {
  const n = brain.facts.length;
  brain.facts = brain.facts.filter((f) => f.id !== id);
  return brain.facts.length < n;
}
// The coach's forget: by the fact's words (it never sees ids). The closest fact that shares most words.
export function forgetByText(brain: Brain, text: any): Fact | null {
  const words = (s: string) => new Set(s.toLowerCase().match(/[a-z0-9]{3,}/g) || []);
  const want = words(String(text || ""));
  if (!want.size) return null;
  let best: Fact | null = null,
    score = 0;
  for (const f of brain.facts) {
    const have = words(f.text);
    const common = [...want].filter((w) => have.has(w)).length / Math.max(want.size, 1);
    if (common > score) ((best = f), (score = common));
  }
  if (!best || score < 0.5) return null;
  removeFact(brain, best.id);
  return best;
}

// When the AI or the form gives no branch: a guess from the words.
const GUESS: [BranchId, RegExp][] = [
  [
    "health",
    /\b(injur|knee|back|hip|ankle|achilles|shoulder|pain|sore|niggle|ill|sick|asthma|sleep|surgery|physio|doctor|heart|blood)/i,
  ],
  [
    "gear",
    /\b(bike|trainer|zwift|wahoo|garmin|watch|power ?meter|pedals?|shoes|treadmill|wheel|turbo|kickr|tacx|edge|forerunner|fenix)/i,
  ],
  [
    "goals",
    /\b(race|event|goal|target|ftp of|marathon|gran fondo|ironman|70\.3|triathlon|sportive|podium|pb|personal best|lose weight|kg)/i,
  ],
  ["likes", /\b(love|like|hate|enjoy|prefer|boring|fun|favou?rite|can'?t stand|dislike)/i],
  ["life", /\b(work|job|shift|kids?|child|family|wife|husband|partner|travel|trip|holiday|vacation|exam|baby|office)/i],
];
export const guessBranch = (t: string): BranchId => GUESS.find(([, re]) => re.test(t))?.[0] || "training";

// What the plan and Intervals.icu already say: shown on the map (marked "from your plan") and given to the coach.
const WD = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export function planFacts(plan: any, athlete: any): { branch: BranchId; text: string }[] {
  const out: { branch: BranchId; text: string }[] = [];
  const g = plan?.goal;
  if (g) {
    const when = g.date
      ? new Date(g.date + "T12:00:00Z").toLocaleDateString("en-GB", {
          weekday: "short",
          day: "numeric",
          month: "short",
          year: "numeric",
          timeZone: "UTC",
        })
      : "";
    const what =
      g.type === "event"
        ? `${g.name || "Event"} on ${when}`
        : goalLabel(g).replace(/^./, (c: string) => c.toUpperCase());
    out.push({ branch: "goals", text: `${g.sport === "run" ? "Running" : "Cycling"} plan: ${what}` });
  }
  const strength = (plan?.strength || []).map((d: number) => WD[d - 1]).filter(Boolean);
  const app = (plan?.gymAuto?.days || [])
      .filter((d: number) => (plan.strength || []).includes(d))
      .map((d: number) => WD[d - 1]),
    coach = strength.filter((d: string) => !app.includes(d));
  if (coach.length)
    out.push({ branch: "training", text: `Strength on ${coach.join(" and ")} (set by your own coach)` });
  if (app.length) out.push({ branch: "training", text: `Strength on ${app.join(" and ")} (planned by Watts Next)` });
  const days = Object.entries(plan?.days || {})
    .filter(([, m]: any) => m >= 30)
    .map(([d]) => WD[Number(d) - 1]);
  const total = Object.values(plan?.days || {}).reduce((a: number, m: any) => a + (m >= 30 ? m : 0), 0);
  if (days.length)
    out.push({
      branch: "training",
      text: `${plan?.goal?.sport === "run" ? "Runs" : "Rides"} on ${days.join(", ")}, about ${Math.round(total / 60)} h a week`,
    });
  if (athlete?.ftp) out.push({ branch: "training", text: `FTP ${athlete.ftp} W` });
  const pace = athlete?.runPace || athlete?.myPace;
  if (pace) out.push({ branch: "training", text: `Threshold pace ${fmtPace(paceAt(100, pace))}/km` });
  return out;
}

// The line the AI coach reads (planContext). Nothing when the rider hasn't told it anything.
export function brainLine(brain: Brain | null | undefined) {
  const facts = brain?.facts || [];
  if (!facts.length) return "";
  const parts = BRANCHES.map((b) => {
    const fs = facts.filter((f) => f.branch === b.id);
    return fs.length ? `${b.name}: ${fs.map((f) => f.text).join("; ")}` : "";
  }).filter(Boolean);
  return `What you know about the athlete (they told you; keep it in mind in every answer and plan change, and never contradict it): ${parts.join(". ")}.`;
}
