// The shape of what the phone app gets (api.ts). By themselves, because the app (app/) reads this file too and nothing of
// the server's code. Versions of the app stay in use for months: add to these, don't rename or take away.

export type Moment = "morning" | "before" | "after";

export interface GraphData {
  /** One step: from x0 to x1, its height at both ends, its zone (1-7). skip: planned, not ridden. */
  blocks: { x0: number; x1: number; y0: number; y1: number; zone: number; skip?: true }[];
  tags: { x: number; y: number; text: string }[];
  /** The threshold line's height. */
  ref: number;
  minutes: number;
  /** What was ridden (power, or a run's pace) and the heart rate: pieces of a line, [x, y] each. */
  ride?: [number, number][][];
  hr?: [number, number][][];
}

/** One line of the step list; `reps` holds the lines that repeat. zones: the colour, or a ramp's top and bottom. */
export type StepLine = { name: string; text: string; target: string; zones: number[] } | { reps: number; text: string; steps: StepLine[] };

/** What a tap posts back. */
export type Send = { do: string } & Record<string, string | number>;
/** A line with one button. */
export interface Offer { text: string; button: string; send: Send }
export type Sign = "ride" | "run" | "strength" | "mobility" | "rest" | null;

export interface TodayData {
  state: "plan";
  date: string;
  day: string;
  /** The day's first update is still running: ask /api/v1/status until it's done. */
  updating: number;
  /** New rides or sleep may have come in: ask /api/v1/check once. */
  check: boolean;
  moment: Moment | null;
  ready: {
    title: string;
    text: string;
    score: number | null;
    /** The ring's colour, 1 (worn out) to 5 (fresh). */
    tier: number;
    stats: { id: string; name: string; value: string; unit: string; tone: string }[];
    reasons: { text: string; good: boolean }[];
    updated: string;
    checkin: { feel: number | null; slept: number | null; sick: boolean; feelings: string[]; sleeps: string[] | null };
  };
  /** The day's workout, or null on a day without one (see off). */
  workout: {
    sport: Sign;
    line: string;
    name: string;
    text: string;
    summary: string;
    stats: { value: string; name: string }[];
    graph: GraphData;
    steps: StepLine[];
    about: string;
    fuel: string[];
    done: { line: string; text: string; score: string; note: string } | null;
  } | null;
  off: { sign: Sign; title: string; text: string } | null;
  offers: Offer[];
  /** Finished workouts without a rating. */
  rate: { text: string; day: string; send: Send }[];
  note: { text: string; stale: boolean } | null;
  /** Strength, commutes and everything else today. */
  others: { sign: Sign; name: string; text: string; done: boolean }[];
  week: { title: string; text: string; days: { date: string; day: string; number: number; name: string; text: string; sign: Sign; height: number; zone: number; done: boolean; missed: boolean; today: boolean; past: boolean }[] } | null;
  goal: { name: string; text: string; left: string };
}

/** Signed out, waiting to be let in, terms to agree to, or no plan: what to say instead. */
export interface NoToday { state: "signedout" | "consent" | "waiting" | "none"; text: string }
