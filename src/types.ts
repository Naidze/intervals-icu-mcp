// Shared types: the Worker's environment and the data Watts Next keeps in KV.

/** Bindings, secrets and variables of the Worker (wrangler.toml + Cloudflare dashboard). */
export interface Env {
  USERS: KVNamespace;
  AI?: Ai;
  INVITE_CODE?: string;
  ADMIN_TOKEN?: string;
  PATH_TOKEN?: string;
  INTERVALS_API_KEY?: string;
  INTERVALS_CLIENT_ID?: string;
  INTERVALS_CLIENT_SECRET?: string;
  INTERVALS_REDIRECT_URI?: string;
  INTERVALS_WEBHOOK_SECRET?: string;
  OWNER_ATHLETE_ID?: string;
  CREDENTIALS_KEY?: string;
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  GEMINI_LITE_MODEL?: string;
  GEMINI_RETRY_MS?: string | number;
  CF_API_TOKEN?: string;
  CF_ACCOUNT_ID?: string;
  WORKERS_AI_MODEL?: string;
  WORKERS_CHAT_MODEL?: string;
  WORKERS_SPARE_MODEL?: string;
  WORKERS_CHAT_SPARE_MODEL?: string;
  WORKERS_VISION_MODEL?: string;
  WORKERS_AI_DAILY?: string | number;
  WATTS_MAX_RIDERS?: string | number;
  COACH_TIME_SCALE?: string | number;
  AI_FIRST?: string;
  AI_RETRY_MS?: string | number;
  AI_COOLDOWN_MS?: string | number;
}

/** A calendar day, YYYY-MM-DD. */
export type Day = string;

// ---- workouts (src/train/workouts.ts) ----

/** One step: steady (d seconds at p %), a ramp (from → to %), or a repeat block. */
export type Step =
  | { d: number; p: number; label?: string }
  | { d: number; from: number; to: number; label?: string }
  | { reps: number; steps: Step[]; label?: string };

export interface Workout {
  id: string;
  name: string;
  cat: string;
  sport?: "ride" | "run";
  level: number;
  duration: number; // seconds
  tss: number;
  steps: Step[];
  [extra: string]: unknown;
}

// ---- the plan (KV train:plan, see plan.ts) ----

export type SessionStatus = "planned" | "done" | "missed" | "skipped";

/** What was actually done for a planned session. */
export interface Actual {
  load?: number;
  time?: number;
  rpe?: number | null;
  ids?: string[];
  score?: number | null;
  also?: { n: number; commutes: number; time: number; load: number };
  [extra: string]: unknown;
}

export interface Session {
  date: Day;
  workoutId: string;
  role?: string;
  status: SessionStatus;
  actual?: Actual;
  /** Why the coach changed it (e.g. "rest-day", "ease"). */
  adapted?: string;
  /** The workout before the coach or the rider changed it. */
  original?: string;
  eventId?: string | number;
  synced?: string;
  [extra: string]: unknown;
}

export type Phase = "base" | "build" | "peak" | "taper";

export interface Week {
  n: number;
  start: Day;
  phase: Phase;
  recovery: boolean;
  sessions: Session[];
  [extra: string]: unknown;
}

export interface Goal {
  type: string;
  sport?: "ride" | "run";
  date?: Day;
  name?: string;
  focus?: string;
  [extra: string]: unknown;
}

export interface Plan {
  id: string;
  created: Day;
  goal: Goal;
  level: string;
  /** Minutes available per ISO weekday ("1" = Monday). */
  days: Record<string, number>;
  /** ISO weekdays with the rider's own strength training. */
  strength?: number[];
  start: Day;
  weeks: Week[];
  aiDaily?: boolean;
  ftpStart?: number;
  note?: unknown;
  readiness?: unknown;
  runs?: Record<Day, { time: number; load?: number; [extra: string]: unknown }>;
  lifts?: Record<Day, unknown>;
  extras?: Record<Day, unknown>;
  liftMain?: Record<Day, unknown>;
  custom?: Record<string, Workout>;
  log?: unknown[];
  pendingDeletes?: unknown[];
  strengthDates?: unknown;
  [extra: string]: unknown;
}
