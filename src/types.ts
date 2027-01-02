// Shared types: the Worker's environment and the data Watts Next keeps in KV.

import type { McpLink, WattsLink } from "./bridge/links.js";

/** Bindings, secrets and variables of the Worker (wrangler.toml + Cloudflare dashboard). */
export interface Env {
  USERS: KVNamespace;
  // The other side (src/bridge/links.ts): a service binding, or the same thing in one Worker.
  MCP?: McpLink;
  WATTS?: WattsLink;
  MCP_LIVE?: string; // "1" in the connector's own Worker once it answers for itself (src/workers/mcpfetch.ts)
  WATTS_DB?: D1Database; // Watts Next's data (src/db/); without it everything is in KV
  AI?: Ai;
  RATE?: RateLimit; // how often one address may try something (src/limits.ts)
  ASSETS?: Fetcher; // the files in public/ (src/video.ts)
  // Emails (src/watts/messages/mail.tsx): Cloudflare's to the owner's own address, Resend's to riders who left one.
  EMAIL?: SendEmail;
  OWNER_EMAIL?: string;
  RESEND_API_KEY?: string;
  INVITE_CODE?: string;
  ADMIN_TOKEN?: string;
  PATH_TOKEN?: string;
  INTERVALS_API_KEY?: string;
  INTERVALS_CLIENT_ID?: string;
  INTERVALS_CLIENT_SECRET?: string;
  INTERVALS_REDIRECT_URI?: string;
  INTERVALS_WEBHOOK_SECRET?: string;
  // The Garmin connection (src/garmin/connect.ts); without all three it isn't offered.
  GARMIN_CLIENT_ID?: string;
  GARMIN_CLIENT_SECRET?: string;
  GARMIN_PUSH_SECRET?: string;
  // Notifications to the phone app on iPhones (src/watts/messages/apns.ts); without all three it can't turn them on.
  APNS_KEY?: string;
  APNS_KEY_ID?: string;
  APNS_TEAM_ID?: string;
  // The same on Android (src/watts/messages/fcm.ts): the key file of the Firebase project's service account, as it is.
  FCM_KEY?: string;
  OWNER_ATHLETE_ID?: string;
  WATTS_MOVED?: string; // "1": naidzinavicius.dev/watts-next sends people to watts-next.cc (src/address.ts)
  CREDENTIALS_KEY?: string;
  ANTHROPIC_API_KEY?: string;
  CLAUDE_MODEL?: string;
  // Numbers below are strings when set in Cloudflare (the code converts them) and numbers in the tests.
  CF_API_TOKEN?: string;
  CF_ACCOUNT_ID?: string;
  WORKERS_CHAT_MODEL?: string;
  WORKERS_FIRST_MODEL?: string;
  WORKERS_VISION_MODEL?: string;
  WORKERS_AI_DAILY?: number;
  WATTS_MAX_RIDERS?: number;
  COACH_TIME_SCALE?: number;
  /** While the loading screen listens: shows the rider a line there (src/watts/ui/live.ts). */
  say?: (text: string) => void;
  AI_RETRY_MS?: number;
  AI_COOLDOWN_MS?: number;
}

/** A calendar day, YYYY-MM-DD. */
export type Day = string;

// ---- workouts (src/watts/workouts/workouts.ts) ----

/** One step: steady ({ d, p }: d seconds at p %), a ramp ({ d, from, to }), or a repeat block ({ reps, steps }). */
export interface Step {
  d?: number;
  p?: number;
  from?: number;
  to?: number;
  reps?: number;
  steps?: Step[];
  label?: string;
}

export interface Workout {
  id: string;
  name: string;
  cat: string;
  sport?: "ride" | "run";
  level: number;
  duration: number; // seconds
  tss: number;
  steps: Step[];
  [extra: string]: any;
}

// ---- the plan (KV watts:plan, see plan.ts) ----

export type SessionStatus = "planned" | "done" | "missed" | "skipped";

/** What was actually done for a planned session. */
export interface Actual {
  load?: number;
  time?: number;
  rpe?: number | null;
  ids?: string[];
  score?: number | null;
  also?: { n: number; commutes: number; time: number; load: number };
  [extra: string]: any;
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
  /** When the rider picked this ride instead, and their readiness and check-in that day. */
  picked?: { on: Day; score?: number; band?: string; feel?: number };
  /** Skipped for this ("Do this instead" on Today), and the session it put on the day. */
  instead?: { kind: "mobility"; added?: string };
  eventId?: number;
  synced?: string;
  [extra: string]: any;
}

export type Phase = "base" | "build" | "peak" | "taper";

export interface Week {
  n: number;
  start: Day;
  phase: Phase;
  recovery: boolean;
  sessions: Session[];
  [extra: string]: any;
}

export interface Goal {
  type: string;
  sport?: "ride" | "run";
  date?: Day;
  name?: string;
  focus?: string;
  [extra: string]: any;
}

export interface Plan {
  availabilityChecked?: Day;
  availabilityDraft?: { id: string; source: string; week: Week };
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
  note?: any;
  readiness?: any;
  runs?: Record<Day, { time: number; load?: number; [extra: string]: unknown }>;
  lifts?: Record<Day, any>;
  extras?: Record<Day, any[]>;
  liftMain?: Record<Day, any>;
  // Rides the rider took off a planned workout ("Don't count this ride"): never matched to one again.
  unmatched?: Record<Day, string[]>;
  // The ride the rider added to the day's workout ("Add to plan"): counts as it whatever its length.
  picked?: Record<Day, string>;
  /** Workouts the coach built (custom.ts): their definition; useCustom works out level, duration and TSS. */
  custom?: Record<string, Pick<Workout, "id" | "cat" | "name" | "about" | "steps"> & { sport?: string }>;
  log?: any[];
  pendingDeletes?: any[];
  strengthDates?: any;
  /** Power only indoors: days said (or, once done, seen) to be indoors or outdoors (watts/place.ts). */
  rideAt?: Record<Day, "in" | "out">;
  /** Weekly strength days skipped once ("Skip strength this time"): those dates are normal days. */
  strengthOff?: Record<Day, true>;
  /** Strength and mobility sessions from the library put on a day (gym.ts). */
  gym?: Record<
    Day,
    {
      id: string;
      min: number;
      x: string[];
      ev?: number;
      own?: any;
      auto?: true;
      done?: { min: number; sets: number; of: number; rpe?: number };
    }[]
  >;
  /** Who plans the strength days, and how much mobility (gymplan.ts GymAuto). */
  gymAuto?: any;
  /** Planned strength or mobility the rider took off a day: not put there again. */
  gymSkip?: Record<Day, string[]>;
  /** The day the rider hid Today's "If you like" card. */
  tipOff?: Day;
  /** Today, when readiness says rest: the strength day Watts Next planned is off. */
  gymRest?: Day;
  /** The weak spot from the athlete profile that some key sessions train (plan.ts applyFocus). */
  focus?: { id: string; cat: string; every: number; week: number; at: Day };
  /** The rider took the weak-spot rides off: a new plan doesn't add them by itself. */
  focusOff?: boolean;
  /** Days the rider is away (season simulator, season.ts); the weeks carry it in week.days too. */
  timeOff?: { from: Day; to: Day }[];
  /** What the last change applied from the season simulator replaced, for Undo (season.ts). */
  simUndo?: any;
  [extra: string]: any;
}
