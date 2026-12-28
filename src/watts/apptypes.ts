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

export interface WorkoutData {
  sport: Sign;
  line: string;
  name: string;
  text: string;
  summary: string;
  stats: { value: string; name: string }[];
  graph: GraphData;
  steps: StepLine[];
  about: string;
  /** How hard it should feel, for riders who are new or have no numbers to go by. */
  feel: string;
  fuel: string[];
  done: {
    line: string;
    text: string;
    score: string;
    note: string;
    numbers: { value: string; name: string }[];
    zones: { hint: string; parts: { title: string; rows: { name: string; range: string; time: string; share: string; bar: number; zone: number }[] }[] } | null;
  } | null;
}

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
    /** line: its last two weeks, as in GraphData. stages: last night's deep, light, REM and awake time. */
    stats: { id: string; name: string; value: string; unit: string; tone: string; line?: [number, number][][]; stages?: number[] }[];
    /** Lines worth knowing: last night left out, the coach couldn't answer. */
    notes: string[];
    reasons: { text: string; good: boolean }[];
    updated: string;
    checkin: { feel: number | null; slept: number | null; sick: boolean; feelings: string[]; sleeps: string[] | null };
  };
  /** The day's workout, or null on a day without one (see off). */
  workout: WorkoutData | null;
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

/** One line of a week. kind says how to draw it; "rest" and "off" are days with nothing in them. */
export interface PlanLine {
  date: string;
  /** "Mon 28 Dec"; empty when the line above is the same day. */
  day: string;
  kind: "ride" | "skipped" | "strength" | "mobility" | "rest" | "off";
  sign: Sign;
  name: string;
  /** "Key session · 1 h 14 · 78 TSS" */
  text: string;
  mark: "done" | "missed" | "changed" | "";
  /** A finished workout's score. */
  score: string;
  today: boolean;
  past: boolean;
}
export interface PlanWeek {
  n: number;
  title: string;
  /** "28 Dec · Base" */
  text: string;
  /** "6 h · 320 TSS" */
  total: string;
  phase: string;
  /** Of the biggest week, 0 to 100. */
  height: number;
  current: boolean;
  past: boolean;
  lines: PlanLine[];
}

/** GET /api/v1/plan */
export interface PlanData {
  state: "plan";
  date: string;
  /** New rides may have come in: ask /api/v1/check once. */
  check: boolean;
  goal: { line: string; name: string; text: string };
  stats: { value: string; name: string }[];
  weeks: PlanWeek[];
  /** The last bar is a race. */
  race: boolean;
  phases: { id: string; name: string; text: string }[];
  about: { hint: string; text: string[] };
  changes: { day: string; text: string }[];
  /** Send it to the calendar again, take back a change to the season. */
  offers: Offer[];
}

/** Something to do with a day. sure: ask first, in these words. */
export interface Action { title: string; text: string; button: string; send: Send; sure?: string }

/** GET /api/v1/day/2026-12-28, and the answer to a tap there: the day it's about now (a moved workout's new one). */
export interface DayData {
  state: "plan";
  date: string;
  /** What the tap did. */
  message: string;
  head: { sign: Sign; line: string; title: string; text: string };
  workout: WorkoutData | null;
  notes: string[];
  offers: Offer[];
  others: (TodayData["others"][number] & { offer?: Offer })[];
  /** One of these at a time: indoors or outdoors, watts or heart rate. */
  choices: { title: string; text: string; options: { name: string; on: boolean; send: Send }[] }[];
  swap: { title: string; list: { id: string; name: string; text: string; graph: GraphData; send: Send }[] }[];
  move: { day: string; text: string; send: Send }[];
  actions: Action[];
}

/** GET /api/v1/season?do=off&from=2027-01-04&days=7: what a change to the plan would do. Nothing is saved by asking. */
export interface SeasonData {
  state: "plan";
  date: string;
  message: string;
  title: string;
  text: string;
  /** Null when fitness hasn't come in yet; `text` then says so. */
  sim: {
    /** Each change to try, as the question to ask for it. */
    changes: { name: string; on: boolean; ask: Record<string, string> }[];
    fields: { name: string; options: { name: string; on: boolean; ask: Record<string, string> }[] }[];
    note: string;
    chart: { title: string; from: string; to: string; plan: number[]; change: number[]; low: number; high: number; band: { from: number; to: number; label: string } | null; label: string };
    at: string;
    stats: { value: string; name: string }[];
    say: string;
    weeks: { name: string; day: string; rides: string; time: string }[];
    apply: Action | null;
  } | null;
  /** On the plan now: time off to come, the last change. */
  now: Action[];
  counts: string;
}

/** A paragraph of an answer, or an item of a list (mark "•" or "2."). */
export interface ChatLine { mark: string; words: { text: string; bold?: true; italic?: true; code?: true }[] }

/** A workout the coach made or read from a photo, to save or not. */
export interface DraftData {
  id: string;
  /** pending: it can still be saved, unless the coach asked something first (days is empty then). */
  status: "pending" | "saved" | "cancelled" | "replaced";
  sign: Sign;
  name: string;
  /** "1 h 5 · 78 TSS" */
  text: string;
  /** Saved: "Wed 16 Dec · 1 h · On your plan", and what else there was to say. */
  saved: string;
  more: string;
  graph: GraphData | null;
  steps: StepLine[];
  /** id: the exercise in the app's own list, or "". said: how the photo had it. */
  exercises: { id: string; name: string; text: string; said: string }[];
  /** What saving does. */
  say: string;
  /** Why it wasn't saved. */
  error: string;
  /** The day it's for, and the ones it can go on. */
  date: string;
  days: { date: string; day: string }[];
}

export interface ChatMessage {
  /** The id the app gave the message; an answer has the same one as its question. "" on old ones. */
  cid: string;
  mine: boolean;
  lines: ChatLine[];
  /** A small copy of a photo you sent, as a data: address. "" when only the photo was sent and no copy was kept. */
  photo?: string;
  error: boolean;
  /** Set when it can be asked again: send this text with the same cid and retry. */
  retry?: string;
  /** What was changed or remembered, who answered. */
  notes: string[];
  card: DraftData | null;
}

/** GET /api/v1/coach, and the answer to {do: "ask" | "save" | "cancel" | "clear"}. */
export interface ChatData {
  state: "plan";
  date: string;
  about: string[];
  /** What to say while there are no messages. */
  empty: string;
  suggestions: string[];
  messages: ChatMessage[];
  /** The cid of a message the coach is still answering: ask /api/v1/coach/reply?cid= until it's done. */
  waiting: string;
  /** The message just sent wasn't taken (today's messages are used up); it isn't in the chat. */
  problem: string;
}
