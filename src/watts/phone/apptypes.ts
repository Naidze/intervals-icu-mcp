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
  /** Where the debrief's moments are, with their numbers. */
  pins?: { x: number; n: number; tone: Tone }[];
}
export type Tone = "good" | "ok" | "watch";

/** One line of the step list; `reps` holds the lines that repeat. zones: the colour, or a ramp's top and bottom. */
export type StepLine =
  { name: string; text: string; target: string; zones: number[] } | { reps: number; text: string; steps: StepLine[] };

/** What a tap posts back. wait: it takes long, so the loading screen says these lines meanwhile (the first is its title), one per
 *  line; the app keeps it to itself. */
export type Send = { do: string } & Record<string, string | number>;
/** A line with one button. open: it leads somewhere instead, a path of the website; the app has some of them itself. */
export interface Offer {
  text: string;
  button: string;
  send: Send;
  open?: string;
}
export type Sign = "ride" | "run" | "strength" | "mobility" | "rest" | null;

export interface WorkoutData {
  sport: Sign;
  line: string;
  name: string;
  text: string;
  summary: string;
  /** tone: the readiness band, for its colour. */
  stats: { value: string; name: string; tone?: string }[];
  /** Under them: whose data "Ready" is from. */
  credit?: string;
  graph: GraphData;
  steps: StepLine[];
  about: string;
  /** How hard it should feel, for riders who are new or have no numbers to go by. */
  feel: string;
  fuel: string[];
  /** What stands on the right of the rows that open: "9 steps", "60-80 g/h carbs". */
  hints?: { steps: string; fuel: string };
  done: {
    line: string;
    /** The device it was recorded with, when Garmin sent it. */
    credit?: string;
    text: string;
    score: string;
    note: string;
    numbers: { value: string; name: string }[];
    zones: ZonesData | null;
    /** The few figures under the graph. */
    figures?: { value: string; name: string }[];
    debrief?: DebriefLines | null;
    /** How the score was worked out, what Garmin says it trained, the rider's own rating. */
    result?: {
      title: string;
      hint: string;
      score: { title: string; text: string; detail: string } | null;
      effect: Effect | null;
      rated: string;
    } | null;
    also?: string;
  } | null;
}
export interface ZonesData {
  hint: string;
  parts: {
    title: string;
    rows: { name: string; range: string; time: string; share: string; bar: number; zone: number }[];
  }[];
}
/** Garmin's training effect; share: of 5, from 0 to 1. */
export interface Effect {
  title: string;
  text: string;
  rows: { name: string; value: string; word: string; share: number }[];
}
/** A finished ride looked back on: its moments (numbered like the graph's pins), the reps, the last ride like it, a tip. */
export interface DebriefLines {
  highlights?: string[];
  moments: { tone: Tone; title: string; text: string }[];
  /** mark: the target's place on the bars, 0 to 1 like `bar`. */
  reps: {
    target: string;
    hint: string;
    mark: number;
    /** set: on the first rep of each set, its name and averages. */
    rows: {
      name: string;
      bar: number;
      tone: Tone;
      power: string;
      more: string;
      set?: { name: string; power: string; more: string };
    }[];
  } | null;
  last: { title: string; text: string; rows: { name: string; value: string; better: boolean }[] } | null;
  tip: string;
  /** The question for the coach, ready to send. */
  ask: string;
}

/** Something else the day holds: strength, a commute, a run, physio. session: from the plan's own library, see GymCard. */
export interface Extra {
  sign: Sign;
  name: string;
  text: string;
  done: boolean;
  session?: true;
  tag?: string;
  /** As in WorkoutData.done. */
  credit?: string;
  line?: string;
  /** As in DebriefLines. */
  highlights?: string[];
  effect?: Effect | null;
  graph?: PulseData | null;
  zones?: ZonesData | null;
  /** Its page to share it from, on the website. */
  share?: string;
  offer?: Offer;
}
/** Heart rate, and a run's pace, over the time it took: x and y from 0 to 1. at: what stands beside the graph. */
export interface PulseData {
  hr: [number, number][];
  pace: [number, number][];
  beats: { y: number; text: string }[];
  paces: { y: number; text: string }[];
  minutes: { x: number; text: string }[];
}
/** A session of the library, with small pictures of its first exercises. */
export interface GymCard {
  id: string;
  sign: Sign;
  name: string;
  text: string;
  done: boolean;
  stills: string[];
  log: { name: string; text: string }[];
  open: string;
  offers: Offer[];
}
/** One of a few: how to ride, or what to do instead. */
export interface Choices {
  title: string;
  text: string;
  options: { name: string; on: boolean; send: Send }[];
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
  notesByMoment?: Partial<Record<Moment, NonNullable<TodayData["note"]>>>;
  ready: {
    title: string;
    text: string;
    /** Garmin asks for its name wherever its data shows, or a score worked out from it: by the title, never folded away. */
    credit?: string;
    score: number | null;
    /** The ring's colour, 1 (worn out) to 5 (fresh). */
    tier: number;
    /** line: its last two weeks, as in GraphData. stages: last night's deep, light, REM and awake time. open: its part of Readiness. */
    stats: {
      id: string;
      name: string;
      value: string;
      unit: string;
      tone: string;
      line?: [number, number][][];
      paint?: Paint;
      stages?: number[];
      open?: string;
    }[];
    /** Lines worth knowing: last night left out, the coach couldn't answer. */
    notes: string[];
    reasons: { text: string; good: boolean }[];
    updated: string;
    checkin: {
      feel: number | null;
      slept: number | null;
      sick: boolean;
      feelings: string[];
      sleeps: string[] | null;
      /** See Send. */ wait?: string;
    };
    /** For the refresh, see Send. */
    wait?: string;
  };
  /** The day's workout, or null on a day without one (see off). */
  workout: WorkoutData | null;
  off: { sign: Sign; title: string; text: string } | null;
  offers: Offer[];
  /** Finished workouts without a rating. */
  rate: { text: string; day: string; send: Send }[];
  note: { text: string; stale: boolean; waiting?: boolean } | null;
  /** Strength, commutes and everything else today. */
  others: Extra[];
  /** "Ride to work · 18 min"; open: there's something to do with it. */
  also?: { hint: string; open: boolean };
  gym?: GymCard[];
  /** Stretches that would do good today; nothing is planned until they're started. */
  tip?: GymCard | null;
  /** Garmin measured another threshold than Intervals.icu has. */
  thresholds?: {
    title: string;
    rows: { name: string; was: string; now: string; from: string }[];
    text: string;
    button: string;
    send: Send;
    skip: Send;
  } | null;
  choices?: Choices[];
  /** Under a finished workout: share it, take it off the plan. */
  after?: Offer[];
  /** What the row to the day itself says, and the other things to do today; null once it's done. */
  change?: string;
  instead?: { text: string; options: { sign: Sign; name: string; send: Send }[] } | null;
  story?: { line: string; title: string; text: string; button: string; open: string; no: Send } | null;
  asks?: Asks;
  week: {
    title: string;
    text: string;
    days: {
      date: string;
      day: string;
      number: number;
      name: string;
      text: string;
      sign: Sign;
      height: number;
      zone: number;
      done: boolean;
      missed: boolean;
      today: boolean;
      past: boolean;
      /** What else the day holds, how many. */ more?: number;
      score?: string;
      tone?: string;
    }[];
  } | null;
  goal: { name: string; text: string; left: string };
}

/** Signed out, waiting to be let in, terms to agree to, or no plan: what to say instead. */
export interface NoToday {
  state: "signedout" | "consent" | "waiting" | "none";
  text: string;
  /** Without a plan: the ways to start, as on the website's first page. */
  start?: {
    title: string;
    text: string;
    ways: { bold: string; text: string; button: string; open: string }[];
    /** A new rider: what to set up first. */ card?: AppCard;
  };
  tabs?: BarTabs;
  /** Not let in yet: what to agree to, or that they're on the list. Sent back to POST gate (gate.ts). */
  gate?: Gate;
}
export interface Gate {
  title: string;
  text: string;
  uses?: { name: string; text: string }[];
  question?: string;
  /** All of them have to be ticked. */
  boxes?: { id: string; text: string }[];
  button: string;
  note?: string;
  links?: { text: string; open: string }[];
  /** Where to tell them they're in; "" when there's none. */
  mail?: { title: string; email: string; note: string };
  remove: { title: string; text: string; button: string; ask: string };
}

// ---------- what Today asks or tells beside the day itself ----------

export interface CardAction {
  label: string;
  /** quiet: words only. */ kind: "main" | "plain" | "quiet";
  name?: string;
  /** With both: done first, then opened. */ send?: Send;
  open?: string;
}
/** A card on Today: the next step of the setup guide, news, a lesson, what a test found. */
export interface AppCard {
  /** On the cards' own colour, not the accent's. */
  plain: boolean;
  eyebrow?: string;
  title: string;
  /** Across from the title. */
  top?: CardAction;
  progress?: Progress;
  /** "Next: Connect your devices" */
  next?: string;
  big?: string;
  lines: (Marked & { bad?: boolean })[];
  link?: { text: string; open: string };
  rows?: { title: string; text: string; action: CardAction }[];
  actions: CardAction[];
}
export interface Progress {
  done: number;
  of: number;
  text: string;
}
/** top: first on the page, one at a time. test: after it. lesson, question: under the day's note. */
export interface Asks {
  top?: AppCard | null;
  test?: AppCard | null;
  lesson?: AppCard | null;
  question?: { quiz: Quiz; link: { text: string; open: string }; off: CardAction; done: Send } | null;
}
/** Questions, asked one after the other; the answers in the order they're shown. */
export interface Quiz {
  name: string;
  /** Short answers side by side. */ across?: boolean;
  of: { facts?: string; q: string; a: { text: string; say: string; right: boolean }[] }[];
}
export interface Seen {
  title: string;
  rows: { ok: boolean; title: string; text: string; button?: string; open?: string }[];
}

/** GET /api/v1/setup: the setup guide (setup.tsx). */
export interface SetupData {
  state: "plan";
  title: string;
  text: string;
  progress: Progress;
  /** at: what a link to it is called ("/setup#history"). open: the one to start with. */
  steps: {
    id: string;
    at: string;
    title: string;
    text: string;
    done: boolean;
    open: boolean;
    inside: Setting[];
    skip?: { label: string; send: Send };
  }[];
  seen: Seen | null;
  said?: { id: string; text: string; bad?: boolean };
}

// ---------- lessons ----------

export interface LearnZone {
  name: string;
  feel: string;
  trains: string;
  range: string;
  /** Its colour, 1 to 7. */ c: number;
}
/** A part of a lesson: a sentence, something to try, questions. An app that doesn't know a kind leaves it out. */
export type LearnPart =
  | ({ kind: "text" } & Marked)
  | {
      kind: "wellness";
      title: string;
      at: number;
      toggles?: string[];
      scenes: {
        name: string;
        legend: string;
        ticks?: number[];
        layers: { d: string; color: "accent" | "warm" | "muted" | "ink"; fill?: boolean; opacity?: number }[];
        points: { label: string; value: string; detail: string; note: string; y?: number }[];
      }[];
    }
  | {
      kind: "talk";
      label?: string;
      title: string;
      steps: { say: string; name: string; text: string; ok: boolean }[];
      at: number;
    }
  | {
      kind: "zones";
      title: string;
      tabs: { name: string; sets: { name: string; zones: LearnZone[] }[]; at: number; notes: Marked[] }[];
    }
  | { kind: "test"; title: string; parts: { name: string; text: string; bars: { secs: number; high: number }[] }[] }
  /** tops: where each zone ends, as a share of the number; null for the last. For pace they are speeds, and the number is seconds per km. */
  | {
      kind: "threshold";
      title: string;
      name: string;
      by: "power" | "hr" | "pace";
      unit: string;
      now: number;
      min: number;
      max: number;
      tops: (number | null)[];
      colours: number[];
      note: string;
    }
  /** of: how hard easy, steady and hard are, as a share of threshold. */
  | { kind: "tss"; title: string; of: number[] }
  | { kind: "rest"; title: string; note: string }
  | ({ kind: "quiz" } & Quiz)
  /** line: from 0 to 1; dash: where the threshold is. parts: from and how wide, 0 to 1. */
  | {
      kind: "ride";
      tag: string;
      title: string;
      label: string;
      line: number[];
      dash: number;
      parts: { x: number; wide: number }[];
      foot: string[];
    }
  /** start: each day 0 rest, 1 easy, 2 hard. tss: of each. fit: where fitness and tiredness start. */
  | { kind: "week"; title: string; start: number[]; tss: number[]; fit: number; note: string }
  | { kind: "guess"; title: string; clues: { text: string; zone: number }[]; zones: LearnZone[] };

/** GET /api/v1/learn?s=ride | run: the lessons and practice (learn.tsx). */
export interface LearnData {
  state: "plan";
  title: string;
  text: string;
  allDone: string;
  sport: "ride" | "run";
  groups: { title: string; lessons: { id: string; title: string; done: boolean; parts: LearnPart[] }[] }[];
  /** icon: the path of a drawing, 16 wide. */
  practice: { title: string; text: string; of: { id: string; title: string; icon: string; parts: LearnPart[] }[] };
  today: { title: string; text: string; button: string; send: Send };
}

/** Today for a rider without a plan, on daily suggestions (suggestdata.ts). */
export interface DailyData {
  state: "daily";
  /** Your year's story, as on Today with a plan. */
  story?: TodayData["story"];
  asks?: Asks;
  /** For an app that doesn't know this screen yet. */
  text: string;
  date: string;
  /** What the last tap did, or what went wrong with the calendar. */
  message?: { text: string; bad: boolean };
  head: { sign: Sign; line: string; title: string; text: string; open?: string };
  /** The suggested ride or run; null on a rest day, once it's done, and with strength or mobility in its place. */
  workout:
    | (Pick<WorkoutData, "sport" | "summary" | "graph" | "steps" | "about" | "fuel" | "hints" | "stats" | "feel"> & {
        why: string;
      })
    | null;
  /** The session in the workout's place. */
  session: GymCard | null;
  choices: Choices[];
  /** It's on the calendar. */
  sent?: string;
  /** What to do with the suggestion. */
  offers: Offer[];
  instead: TodayData["instead"];
  tip: { title: string; card: GymCard } | null;
  done: { sign: Sign; name: string; text: string }[];
  ready: TodayData["ready"] | null;
  /** The check-in comes first: today's suggestion still follows it. */
  ask: boolean;
  /** Without watch data the check-in stands on this page. */
  checkin: boolean;
  /** bold: what stands before the text. */
  last: (Offer & { bold?: string })[];
}

/** A part of a form is there when the answers match one of these. */
export type When = Record<string, string>[];
export type FormPart = { when?: When } & (
  | { kind: "card"; of: FormPart[] }
  | { kind: "title"; text: string; small?: true }
  | ({ kind: "note" } & Marked)
  /** One answer of a few. across: two beside each other. */
  | { kind: "one"; name: string; options: { value: string; title: string; text?: string }[]; across?: true }
  /** Something to pick for each day. fixed: a day that's over. wide: one below the other. */
  | {
      kind: "days";
      rows: {
        name: string;
        label: string;
        note?: string;
        options: { value: string; title: string }[];
        fixed?: string;
      }[];
      wide?: true;
    }
  /** Any of these; the answer has commas between. */
  | { kind: "ticks"; name: string; options: { value: string; title: string }[] }
  | { kind: "text"; name: string; label: string; hint: string; most: number }
  | { kind: "date"; name: string; label: string; min: string; max: string }
  /** How many of a hundred, in tens. words: "% runs", "% rides" for the rest. */
  | { kind: "share"; name: string; label: string; min: number; max: number; words: [string, string] }
  /** A row with one of two on its right. */
  | { kind: "either"; name: string; title: string; options: { value: string; title: string }[] }
  | { kind: "switch"; name: string; title: string; text: string }
  | { kind: "row"; title: string; text: string; button: string; open: string }
  | { kind: "stages"; rows: { when: string; title: string; text: string }[] }
);
/** One of the website's forms: a new plan, the usual week (formdata.ts). What's posted back is `values` as they are then. */
export interface FormPage {
  state: "plan";
  id: string;
  line?: string;
  title: string;
  text: string;
  /** What the last months on Intervals.icu held, when the form is filled in from that. */
  news?: string;
  values: Record<string, string>;
  parts: FormPart[];
  button: string;
  /** What stands beside the button, when it's a row. */
  foot?: { title: string; text: string };
  /** What to say while it works: a title, then lines that take turns; and other ones for some answers. */
  busy: string[];
  busyFor?: { when: When; busy: string[] };
  /** Another way to send it. */
  other?: { button: string; send: Record<string, string> };
}
/** The form is taken: what was done, and the page that shows it. */
export interface FormSent {
  state: "sent";
  text: string;
  bad?: true;
  open: string;
  tabs?: BarTabs;
}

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
  /** A finished workout's score; tone: hi, mid or lo. */
  score: string;
  tone?: string;
  /** "1 h 14 · 78 TSS" */
  total?: string;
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
  /** This week, as on Today. */
  now?: TodayData["week"];
  daily?: { hint: string; text: string; button: string; send: Send } | null;
  /** The calendar and ending the plan. */
  actions?: Action[];
  /** What the pencil opens. */
  menu?: { name: string; text: string; open: string }[];
}

/** Something to do with a day. sure: ask first, in these words. */
export interface Action {
  title: string;
  text: string;
  button: string;
  send: Send;
  sure?: string;
  open?: string;
}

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
  others: Extra[];
  also?: { hint: string; open: boolean };
  gym?: GymCard[];
  /** One of these at a time: indoors or outdoors, watts or heart rate. */
  choices: Choices[];
  /** Where to pick any other workout. */
  library?: string;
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
    chart: {
      title: string;
      /** What the plan is for. */ goal?: string;
      from: string;
      to: string;
      plan: number[];
      change: number[];
      low: number;
      high: number;
      band: { from: number; to: number; label: string } | null;
      label: string;
    };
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
export interface ChatLine {
  mark: string;
  words: { text: string; bold?: true; italic?: true; code?: true }[];
}

/** A workout the coach made or read from a photo, to save or not. */
export interface DraftData {
  id: string;
  /** pending: it can still be saved, unless the coach asked something first (days is empty then). */
  status: "pending" | "saved" | "cancelled" | "replaced";
  /** The selected workout ID when the athlete can return to the other options. */
  optionId?: string;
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

export interface WorkoutOption {
  id: string;
  sign: Sign;
  name: string;
  duration: string;
  note: string;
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
  choices?: WorkoutOption[];
}

/** GET /api/v1/coach, and the answer to {do: "ask" | "choose" | "options" | "save" | "cancel" | "clear"}. */
export interface ChatData {
  state: "plan";
  date: string;
  about: string[];
  credit?: string;
  /** What to say while there are no messages. */
  empty: string;
  /** false: the coach takes no photos here. */
  photos?: boolean;
  suggestions: string[];
  messages: ChatMessage[];
  /** The cid of a message the coach is still answering: ask /api/v1/coach/reply?cid= until it's done. */
  waiting: string;
  /** The message just sent wasn't taken (today's messages are used up); it isn't in the chat. */
  problem: string;
}

/** GET /api/v1/settings: what is set. Each row is changed on the website, at `open`. A row with a button has `text`, the others a value. */
export interface SettingsData {
  state: "plan";
  who: string;
  /** send: what its button does, in an app that knows it. inside: what the row opens to in the app; an app that doesn't know it opens `open`. id: open: "/settings#id" comes here. */
  groups: {
    title: string;
    sub?: string;
    rows: {
      name: string;
      value?: string;
      tone?: "good" | "warn";
      text?: string;
      button?: string;
      send?: Send;
      open: string;
      id?: string;
      inside?: Setting[];
    }[];
  }[];
  /** Under Account, below signing out on this phone. */
  account?: Setting[];
  /** What came of a change, for the row with this id ("account": the account). */
  said?: { id: string; text: string; bad?: boolean };
  tabs?: BarTabs;
  /** The rider's pick for the moving athlete. */
  athlete?: Look;
}
export type Look = "athlete" | "muscles" | "glow";
/** The pages with a tab at the bottom, in order, and what More lists: as paths of the website, "/plan". An app leaves out what it doesn't know. */
export interface BarTabs {
  bar: string[];
  more: string[];
}
/** What the app asks for as it opens. */
export interface TabsData {
  state: "plan";
  tabs: BarTabs;
  athlete?: Look;
}
/** After "delete": there's nothing left to show, and this phone is signed out. */
export interface Left {
  state: "left";
  text: string;
}

/** A field of a form. secret: not shown while typing, never sent to the app. */
export interface Field {
  name: string;
  label: string;
  kind: "number" | "text" | "secret" | "pick";
  value?: string;
  hint?: string;
  options?: { value: string; name: string }[];
}
/** A line of text; bold and links: words in it that stand out or lead somewhere. */
export interface Marked {
  text: string;
  bold?: string[];
  links?: { text: string; open: string }[];
}
/** A part of an opened setting. `send` goes back as it is, with a form's fields added. An app that doesn't know a kind
 *  leaves it out. */
export type Setting =
  | ({ kind: "note"; ink?: boolean; tone?: "good" | "bad" } & Marked)
  | {
      kind: "choice";
      title?: string;
      options: {
        name: string;
        text?: string;
        on: boolean;
        off?: boolean;
        send: Send;
        /** Drawn as the athlete, "man". */ body?: "man" | "woman";
        /** In this look. */ look?: Look;
      }[];
      /** Side by side. */ across?: boolean;
    }
  | {
      kind: "pick";
      label: string;
      /** The answer stands beside its label. */ beside?: boolean;
      options: { name: string; on: boolean; off?: boolean; send: Send }[];
    }
  /** note: between the fields and the foot. foot: beside the button; without it the button stands beside the fields. folded: opens with this button. */
  | { kind: "form"; fields: Field[]; note?: string; foot?: string; button: string; send: Send; folded?: string }
  | {
      kind: "zones";
      heads: string[];
      rows: { name: string; title: string; text?: string; of: { name: string; value: number; label: string }[] }[];
      foot: string;
      button: string;
      send: Send;
    }
  /** ask: what to confirm first. form: what its folded button, beside this one, opens below. inside: what its own button opens. */
  | {
      kind: "row";
      inside?: Setting[];
      title: string;
      text?: string;
      button: string;
      label?: string;
      send?: Send;
      open?: string;
      main?: boolean;
      ask?: { title: string; text?: string };
      form?: Extract<Setting, { kind: "form" }>;
    }
  /** connect: starts at Garmin (/garmin/app). */
  | { kind: "garmin"; title: string; text: string; connect?: string }
  | {
      kind: "devices";
      of: { name: string; /** An SVG drawing in the text's colour. */ icon?: string; when?: string; text: string }[];
    }
  | { kind: "steps"; of: Marked[] }
  /** The tab bar in small, as it is now; the app adds More. */
  | { kind: "tabs"; of: { page: string; name: string }[] }
  /** Opens a page; send: what the server should know about that. */
  | { kind: "button"; label: string; open: string; send?: Send }
  /** The device guide: a brand opens to its steps, one at a time. */
  | { kind: "guide"; of: { id: string; name: string; text: string; on: boolean; inside: Setting[] }[] };

/** GET /api/v1/push: the coach's messages, on this phone and which ones. */
export interface PushData {
  state: "plan";
  /** This phone gets them. */
  on: boolean;
  /** false: the server can't send to phones yet. */
  ready: boolean;
  message: string;
  /** timed: the hour is its. */
  groups: { title: string; rows: { id: string; name: string; text: string; on: boolean; timed?: true }[] }[];
  hour: number;
  hours: number[];
  limit: string;
  twice: string;
}

/** GET /api/v1/health: Apple Health (apple.ts). The app reads it and posts {do: "nights", nights: {"2026-12-28": {s, h, r}}}
 *  (seconds asleep, HRV, resting heart rate; all of the last 28 days), or {do: "off"}. */
export interface HealthData {
  state: "plan";
  on: boolean;
  message: string;
  title: string;
  text: string;
  /** value: the newest. */
  rows: { name: string; text: string; value?: string }[];
  /** Shown before connecting: what is read and who handles it. */
  agree: string;
  empty?: string;
  when: string;
  off: string;
}

/** GET /api/v1/calendar?m=2026-11: the workouts from this month on, a year of them, and that earlier month. POST {do: "save", id,
 *  date, name, text} | {do: "delete", id} | {do: "move", what, date}, with m → the same, as it is then. */
export interface CalendarData {
  state: "plan";
  /** What the tap did. */
  message: string;
  today: string;
  /** The month asked for, or this one. Earlier ones aren't here. */
  month: string;
  /** The first and the last month there is, "2027-12". */
  first: string;
  last: string;
  views: { id: "month" | "two" | "week" | "day"; name: string }[];
  /** own: not in the plan. With an id it's in the list below; the others have what they open, if anything. move: what to
   *  send to move it, with the new `date`. */
  items: {
    date: string;
    sign: Sign;
    name: string;
    /** "1h05", and "1h05 · 60 TSS". */
    time: string;
    sub: string;
    /** The plan's ride or run: which of `workouts`. about: what a strength or mobility session is for. */
    workout?: string;
    about?: string;
    mark?: "done" | "missed";
    own?: boolean;
    id?: string;
    open?: string;
    move?: Send;
  }[];
  /** Hours and TSS by the week's Monday. */
  weeks: Record<string, string[]>;
  /** What the plan's rides and runs are, by id. */
  workouts: Record<string, { text: string; graph: GraphData }>;
  /** On a day without a workout. */
  none: { past: string; ahead: string };
  /** Under a week or a day: how to add one. */
  plus: string;
  /** Under the month and the two weeks. */
  hint: string;
  /** Picking a workout for a day: this, and "for=" with the day. */
  library: string;
  legend?: { plan: string; own: string };
  /** Intervals.icu didn't answer. */
  trouble?: string;
  /** What can be changed. locked: why this one can't. */
  list: { id: string; date: string; sign: Sign; name: string; sub: string; text: string; locked?: string }[];
  /** Under the steps: how they're written. */
  steps: string;
  add: { title: string; text: string; button: string; open: string };
}

/** GET /api/v1/about: what the coach knows about the rider. POST {do: "add", fact, branch} ("" lets the server pick one), or a fact's own `remove`. */
export interface AboutData {
  state: "plan";
  title: string;
  text: string;
  /** Over the map. */
  tip: string;
  count: number;
  /** The map's six branches, clockwise from the top left. tag: beside a fact, where it's from. */
  branches: {
    id: string;
    name: string;
    hint: string;
    color: Paint;
    facts: { text: string; tag?: string; plan?: true; by?: "you" | "coach"; remove?: Send }[];
  }[];
  heading: string;
  /** The form: its label, an example, its longest answer, no branch picked, a note. */
  ask: string;
  hint: string;
  most: number;
  pick: string;
  note: string;
}

/** GET /api/v1/exercise/goblet: what the app doesn't know by itself about an exercise. */
export interface ExerciseData {
  state: "plan";
  who: "man" | "woman" | null;
  /** What you lifted the last times. */
  last: { day: string; text: string }[];
  sessions: { name: string; text: string; open: string }[];
}

// ---------- the workout library ----------

/** What a rider has at home or in the gym; sessions only use what's ticked. */
export interface KitData {
  text: string;
  options: { id: string; name: string; on: boolean }[];
}
/** A workout as a card. blocks: [where it ends, its height at both ends, zone], each 0 to 1 (x from the one before). */
export interface LibraryItem {
  id: string;
  name: string;
  /** "1 h · 60 TSS"; more: what a small grid leaves out. */
  text: string;
  more: string;
  /** "foam roller", when the rider hasn't ticked it. */
  needs?: string;
  /** The types and the length it's found under. */
  in: string[];
  length: string;
  /** What a search looks through, already plain (fold in workoutpages.tsx). */
  find: string;
  blocks?: [number, number, number, number][];
  stills?: string[];
  open: string;
}
/** GET /api/v1/library?s=ride | run | strength | mobility */
export interface LibraryData {
  state: "plan";
  date: string;
  sport: "ride" | "run" | "strength" | "mobility";
  /** Said once, over the list: no threshold pace yet. */
  notice: { text: string; button: string; open: string } | null;
  search: string;
  /** "workout" or "session", for the count; note: what follows it, a type can have its own. */
  unit: string;
  note: string;
  types: { id: string; name: string; zone?: number; about?: string; note?: string }[];
  /** short: on the button once it's picked. */
  lengths: { id: string; name: string; short: string }[];
  /** A type's workouts go from easy to hard: their ids in that order. */
  order?: string[];
  list: LibraryItem[];
  kit?: KitData;
  build?: { title: string; text: string; open: string };
}

/** The bottom of a workout or session: a day, and what to do with it. from: the first one it can be. */
export interface UseData {
  title: string;
  from: string;
  rows: { title: string; text: string; button: string; do: string }[];
}
export interface Where {
  button: string;
  open: string;
}
/** GET /api/v1/workout/<id>. An answer to a tap has `message`, and `to`: the day it's on now. */
export interface WorkoutPageData {
  state: "plan";
  date: string;
  message: string;
  /** It's only on the calendar: where to see it. */
  see?: Where;
  to?: string;
  sport: "ride" | "run";
  head: { line: string; title: string; text: string };
  workout: Pick<WorkoutData, "graph" | "steps" | "about" | "fuel" | "hints">;
  stats: { value: string; name: string }[];
  use: UseData;
}

/** GET /api/v1/session/<id>: a strength or mobility session. */
export interface SessionData {
  state: "plan";
  date: string;
  message: string;
  see?: Where;
  to?: string;
  sign: "strength" | "mobility";
  who: "man" | "woman" | null;
  head: { line: string; title: string; text: string };
  /** The exercises the athlete shows in turn. */
  show: string[];
  stats: { value: string; name: string }[];
  start: { title: string; text: string; button: string } | null;
  /** The days ahead that have it. */
  days: { date: string; day: string }[];
  how: string;
  /** id: "" for one the rider typed in. */
  items: { id: string; name: string; text: string; note?: string }[];
  kit: (KitData & { line: string }) | null;
  /** Copying it, changing it. */
  actions: Action[];
  /** The rider's own one: off their list. */
  remove?: { title: string; text: string; button: string; sure: string; confirm: string; send: Send };
  use: UseData;
  follow: FollowData;
  /** Under Save at the end of it. */
  save: string;
}
/** A session to follow set by set (gymfollow.tsx). */
export interface FollowData {
  id: string;
  /** Its name. */
  n: string;
  date: string;
  kind: "strength" | "mobility";
  min: number;
  how: string;
  /** hold: reps are seconds. load: it takes a weight; each: one in each hand; bar: 2.5 kg steps. The switches are 0 or 1. */
  x: {
    id: string;
    n: string;
    sets: number;
    reps: number;
    rest: number;
    note?: string;
    hold: number;
    side: number;
    cue: string[];
    load: number;
    each: number;
    bar: number;
  }[];
  /** Last time, in words, and the weight to start with. */
  last: ({ kg: number; text: string } | null)[];
}

/** A colour by its name in the theme: the zones, or what it stands for. */
export type Paint =
  | "z1"
  | "z2"
  | "z3"
  | "z4"
  | "z5"
  | "z6"
  | "z7"
  | "accent"
  | "muted"
  | "ink"
  | "err"
  | "line"
  | "soft"
  | "deep"
  | "light"
  | "rem"
  | "awake";
/** A graph with its values worked out: places are from 0 to 1, from the left and from the bottom. Drawn in this order. */
export interface ChartData {
  /** What it shows, for a screen reader. */
  label: string;
  height: number;
  /** From edge to edge of the screen. */
  wide?: boolean;
  /** A line above it; paint: a swatch before it. */
  head?: { text: string; paint?: Paint };
  /** Boxes: bands, bars and parts of bars. round: how much its corners are. */
  boxes?: { x0: number; x1: number; y0: number; y1: number; paint: Paint; alpha?: number; round?: number }[];
  /** Lines across: the axis' own, dashed in between. */
  rules?: { y: number; dash?: boolean; paint?: Paint }[];
  /** Pieces of a line. fill: the area under it, as strong as this at the top. */
  lines?: { pieces: [number, number][][]; paint: Paint; width: number; dash?: boolean; fill?: number }[];
  /** ring: in the page's colour around it, or its card's. hollow: an outline only. */
  dots?: {
    x: number;
    y: number;
    paint: Paint;
    size: number;
    ring?: boolean | "card";
    hollow?: boolean;
    alpha?: number;
  }[];
  /** Words over the drawing; `edge`: x is where it starts (or ends), not its middle. */
  tags?: { x: number; y: number; text: string; paint?: Paint; edge?: "start" | "end" }[];
  /** The numbers left of it. */
  scale?: { y: number; text: string }[];
  /** Under it. strong and more: a line above and below the text. */
  under?: { x: number; text: string; strong?: string; more?: string }[];
  legend?: { text: string; paint: Paint; hollow?: boolean }[];
  /** With until, each tooltip covers the interval from the preceding end to this one. */
  points?: { x: number; until?: number; title: string; rows: { name: string; value: string; paint?: Paint }[] }[];
}
/** One of the rider's numbers; it opens to `inside`. */
export interface MetricData {
  id: string;
  name: string;
  text: string;
  value: string;
  unit: string;
  /** Its dot: "" is a grey one, left out is none. */
  tone?: "good" | "bad" | "";
  line?: [number, number][][];
  paint?: Paint;
  /** A bar of parts instead of the tiny line. */
  parts?: { share: number; paint: Paint }[];
  inside: Block[];
}
/** A part of a page. An app that doesn't know a kind leaves it out. */
export type Block =
  | { kind: "chart"; chart: ChartData }
  | { kind: "stats"; of: { value: string; name: string; tone?: string }[]; line?: boolean }
  /** about: what the i beside it explains. */
  | { kind: "heading"; title: string; more?: string; about?: { title: string; text: string[] } }
  /** A sentence: plain, quiet, quiet and small, or a small title over a graph. */
  | { kind: "text" | "note" | "small" | "label"; text: string }
  | { kind: "credit"; text: string }
  | { kind: "reasons"; of: { text: string; good: boolean }[] }
  | { kind: "metric"; of: MetricData }
  | { kind: "parts"; of: { name: string; value: string; share: number; paint: Paint }[] }
  /** main: the one thing the page offers. */
  | { kind: "row"; text: string; button: string; main?: boolean; send?: Send; open?: string }
  | { kind: "action"; title: string; text: string; button: string; open: string }
  | { kind: "fold"; name: string; hint: string; card?: boolean; inside: Block[] }
  | { kind: "card"; title?: string; text?: string; inside: Block[] }
  | {
      kind: "lines";
      of: {
        name: string;
        beside?: string;
        text: string;
        big?: string;
        small?: string;
        mark?: { text: string; paint: Paint; hollow?: boolean };
      }[];
    }
  | { kind: "swaps"; of: { day: string; name: string; text: string; open: string }[] };

/** A page of the rider's numbers: GET /api/v1/readiness, /progress and /profile?s=run, and the answers to a tap there. */
export interface PageData {
  transient?: boolean;
  state: "plan";
  message: string;
  head: {
    line: string;
    title: string;
    text: string;
    credit?: string;
    ring?: { score: number; tier: number };
    score?: { value: string; name: string };
  };
  /** Its other sides; ask: what to ask for them. */
  sides?: { name: string; on: boolean; ask: Record<string, string> }[];
  blocks: Block[];
  /** Newer data may be there (POST /api/v1/check). none: what to say in place of `wait` when there isn't. */
  check: boolean;
  wait?: { text: string; none: string };
}

/** What the card shows. bars: heights 0-1; zones: 1-7 (zone colour) or 0 (heart rate colour). */
export interface ShareCard {
  sport: "ride" | "run" | "session";
  kicker: string;
  title: string;
  /** Every number there is: [label, value, on the card by default]. Four are on to start with; the page picks. */
  stats: [string, string, boolean][];
  bars: number[];
  zones: number[];
  graph: "power" | "hr" | "plan" | "";
  file: string;
  /** Garmin's name, and its device's, when the numbers came from it: always on the card. */
  credit?: string;
}

/** A card of the year's story (yearcards.ts). */
export interface YearCard {
  id: "weeks" | "distance" | "days" | "clock" | "steady" | "best" | "fitness" | "before" | "type" | "summary";
  /** Its colours (LOOK in yearstory.ts). */
  look: "night" | "blue" | "yellow" | "violet" | "teal" | "orange" | "plum" | "green";
  kicker: string;
  /** A number counts up from 0 as the card opens; words fade in. */
  big: number | string;
  /** In front of the number. */
  plus?: boolean;
  /** Follows the big number. */
  unit: string;
  head: string;
  /** At most two lines (three on the rider type). */
  rows: [string, string][];
  /** A line under the picture on how to read it. */
  note?: string;
  /** What its picture is drawn from; its shape depends on the card. */
  data: any;
}
/** Sharing a done session (share.tsx): the app draws the card itself (app/lib/drawn.js). */
export interface ShareData {
  state: "plan";
  title: string;
  card: ShareCard;
  /** At most this many numbers on it. */
  most: number;
}
/** The past years (year.tsx). */
export interface YearsData {
  state: "plan";
  title: string;
  list: { title: string; text: string; button: string; open: string }[];
  /** Why there are none. */
  text: string;
}
/** A year's story: its cards, each with what it says for who can't see it. */
export interface YearData {
  state: "plan";
  year: number;
  cards: (YearCard & { say: string })[];
}

/** One exercise of the rider's own session: from the library (id) or typed in (n, and how it's counted). */
export interface OwnItem {
  id?: string;
  n?: string;
  side?: boolean;
  hold?: boolean;
  sets: number;
  reps: number;
  rest: number;
  note?: string;
}
export type BuildKind = "strength" | "mobility" | "physio";
export interface BuildDef {
  id: string;
  kind: BuildKind;
  n: string;
  about: string;
  own: OwnItem[];
}
/** Building a session, copying one, changing an own one (buildPage in gympages.tsx). */
export interface BuildData {
  state: "plan";
  line: string;
  title: string;
  def: BuildDef;
  /** What it can be; null once it's saved. */
  kinds: { id: BuildKind; name: string }[] | null;
  physio: string;
  save: { title: string; text: string };
  /** At most this many exercises. */
  most: number;
  who: "man" | "woman" | null;
  /** The library. side, hold, kit: 1 when it's done on each side, held for time, needs equipment. rep: seconds for one. q: what it's found by. */
  library: {
    name: string;
    list: {
      id: string;
      name: string;
      text: string;
      side: number;
      hold: number;
      kit: number;
      mob: number;
      rep: number;
      q: string;
    }[];
  }[];
}
/** Saved: its id. */
export interface Built {
  state: "sent";
  to: string;
  message: string;
}
