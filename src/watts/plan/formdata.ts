// The website's forms about the plan as data, for the phone app (api.ts): a new plan, the usual week, this week only,
// strength and mobility, daily suggestions. The fields, their names and their words are those of the pages (planpages.tsx,
// gymplanpage.tsx, suggestpage.tsx; test-app.mjs holds the two side by side), so what comes back goes through the same
// actions. Both sports' words are sent, each with `when`: the app switches between them as the page's script does.

import type { FormPage, FormPart, FormSent, When } from "../phone/apptypes.js";
import { isStrengthDay } from "./adapt.js";
import { dayLabel } from "../days.js";
import { KIT, KITS, type Kit } from "../strength/exercises.js";
import { longDur } from "../workouts/graph.js";
import { autoDays, gymStages, MOB_WEEK } from "../strength/gymplan.js";
import { FOCUS, GOAL_HINTS, GOAL_TYPES, isRunGoal, RUN_FOCUS, RUN_GOAL_HINTS, RUN_GOAL_TYPES } from "./methods.js";
import { firstEventDay, lastEventDay, LEVELS, maxPlanNote, WEEKDAYS } from "./plan.js";
import {
  AI_FLASH,
  BUSY_AI,
  BUSY_RULES,
  BUSY_THIS_WEEK,
  BUSY_THIS_WEEK_AI,
  BUSY_WEEK,
  BUSY_WEEK_AI,
  DAY_OPTIONS,
  DEFAULT_DAYS,
  DEFAULT_STRENGTH,
  RUN_EVENT_HINT,
} from "./planpages.js";
import { daysOfWeek, weekOf } from "./planweeks.js";
import { METER_ASKS, METER_NOTES, metersOn, targetsOf } from "../workouts/ridetargets.js";
import { type History, historyLine, historyPrev, MINUTE_CHOICES, type SuggestState } from "../today/suggest.js";
import { SYNC_DAYS } from "./sync.js";
import { CHOICES as WEARS } from "../readiness/wear.js";
import type { Wears } from "../account/owner.js";
import { addDays } from "../../util.js";
import type { Day, Plan } from "../../types.js";

type Of<K> = Extract<FormPart, { kind: K }>;
type One = Of<"one">;
const card = (of: FormPart[], when?: When): FormPart => ({ kind: "card", of, ...(when ? { when } : {}) });
const title = (text: string, small = false): FormPart => ({ kind: "title", text, ...(small ? { small: true } : {}) });
const note = (text: string, more: Partial<Of<"note">> = {}): FormPart => ({ kind: "note", text, ...more });
const one = (name: string, options: [value: string, title: string, text?: string][], more: Partial<One> = {}): One => ({
  kind: "one",
  name,
  options: options.map(([value, title, text]) => ({ value, title, ...(text ? { text } : {}) })),
  ...more,
});
const RUN: When = [{ sport: "run" }],
  ride = (sports: string[]): When => sports.map((sport) => ({ sport }));
/** The same part in each sport's words. */
const both = (part: (w: "ride" | "run") => FormPart, rides = ["ride"]): FormPart[] => [
  { ...part("ride"), when: ride(rides) },
  { ...part("run"), when: RUN },
];
const timeWord = (m: number, none = "Rest") => (m ? longDur(m * 60) : none);

// ---- questions more than one form has ----
function meter(sports: string[]): FormPart {
  const ask = (n: keyof typeof METER_ASKS, more: Partial<One> = {}) =>
    one(
      n,
      METER_ASKS[n].options.map((o) => [o.v, o.title, o.sub]),
      more,
    );
  const yes: When = [{ meter: "yes" }],
    inside: When = [{ meter: "in" }];
  return card(
    [
      title(METER_ASKS.meter.title, true),
      ask("meter"),
      { ...title(METER_ASKS.rideby.title, true), when: yes },
      ask("rideby", { across: true, when: yes }),
      { ...title(METER_ASKS.rideat.title, true), when: inside },
      ask("rideat", { across: true, when: inside }),
      note(METER_NOTES.in, { when: inside }),
      note(METER_NOTES.hr, { when: [{ meter: "no" }, { meter: "yes", rideby: "hr" }] }),
    ],
    ride(sports),
  );
}
const known = (plan: boolean, rides: string[]) =>
  card([
    ...both((w) => title(`Do you know your ${w === "run" ? "threshold pace" : "FTP"} and zones?`), rides),
    note("They say how hard is hard for you. Your workouts are set from them."),
    one("known", [
      [
        "new",
        "No, I'm new to this",
        `${plan ? "Your first workouts are easy and go by feel. Then a short test finds your zones. " : ""}Short lessons on Today explain the words.`,
      ],
      ...(plan
        ? [
            [
              "test",
              "Yes, but test me first",
              "A test in your first week, so the plan starts from fresh numbers. You can still skip it later.",
            ] as [string, string, string],
          ]
        : []),
      [
        "skip",
        plan ? "Yes, skip the test" : "Yes",
        plan ? "Start right away with the numbers you have now." : "No lessons.",
      ],
    ]),
  ]);
const wear = (ask: { now: Wears | null } | null): FormPart[] =>
  ask
    ? [
        card([
          title("Do you wear a watch or ring?"),
          note("A sports watch, smart ring or band that tracks your sleep and heart rate. You don't need one."),
          one("wear", WEARS),
        ]),
      ]
    : [];
const levels = (name: string) =>
  card([
    title(name),
    one(
      "level",
      Object.entries(LEVELS).map(([k, l]) => [k, l[0], l[1]]),
    ),
  ]);

const weekValues = (days: Record<string, any>, strength: number[]) => ({
  ...Object.fromEntries(WEEKDAYS.map((_, i) => ["day" + (i + 1), String(days[i + 1] || 0)])),
  strength: strength.join(),
});
const dayPicks = (options: number[], word?: string): FormPart => ({
  kind: "days",
  rows: WEEKDAYS.map((label, i) => ({
    name: "day" + (i + 1),
    label,
    options: options.map((m) => ({ value: String(m), title: timeWord(m, word) })),
  })),
});
/** chosen: the plan is there, so who plans each strength day can be picked at once. */
const week = (chosen: boolean, only?: "ride" | "run"): FormPart[] => {
  const say = (part: (w: "ride" | "run") => FormPart) => (only ? [part(only)] : both(part)),
    choose = chosen ? "choose for each day" : "";
  return [
    card([
      ...say((w) => title(`When can you ${w}?`)),
      note("The most time you have on each day. Pick at least 2 days."),
      dayPicks(DAY_OPTIONS),
    ]),
    card([
      title("Strength training days"),
      ...say((w) =>
        note(
          `No key ${w} goes on them or the day after, and ${w}s on those days stay short and easy. You do your own or your coach's sessions, or let Watts Next plan them: ${choose || "you choose that on the Plan page afterwards"}.`,
          choose ? { links: [{ text: choose, open: "/plan/strength" }] } : {},
        ),
      ),
      { kind: "ticks", name: "strength", options: WEEKDAYS.map((name, i) => ({ value: String(i + 1), title: name })) },
    ]),
  ];
};

// ---- the forms ----
export function planForm(
  athlete: any,
  plan: Plan | null,
  hist: History | null,
  ask: { now: Wears | null } | null,
  { ai, starting }: { ai: boolean; starting: boolean },
  today: Day,
): FormPage {
  const prev = hist && historyPrev(hist),
    run = prev ? prev.get("sport") === "run" : !!plan && isRunGoal(plan.goal);
  const days = Object.fromEntries(
    WEEKDAYS.map((_, i) => [i + 1, prev ? Number(prev.get("day" + (i + 1))) : (plan?.days || DEFAULT_DAYS)[i + 1]]),
  );
  const event: When = [
    { sport: "ride", type: "event" },
    { sport: "run", rtype: "event" },
  ];
  const goals = (types: Record<string, any>, hints: Record<string, string>, first = "") =>
    Object.entries(types).map(([k, l]): [string, string, string] => [k, l, k === "event" ? first : hints[k] || ""]);
  return {
    state: "plan",
    id: "plan",
    title: "Set your goal",
    text: "Your plan starts this week. You can change days and workouts later.",
    ...(hist ? { news: `${historyLine(hist)} Your days, level and strength days below are filled in from that.` } : {}),
    values: {
      sport: run ? "run" : "ride",
      ...metersOn(targetsOf(athlete)),
      known: !starting || (run ? athlete?.runPace || athlete?.myPace : athlete?.ftp) ? "test" : "new",
      ...(ask?.now ? { wear: ask.now } : {}),
      type: "event",
      rtype: "event",
      name: "",
      date: "",
      focus: "endurance",
      rfocus: "10k",
      ...weekValues(days, prev ? prev.getAll("strength").map(Number) : plan ? plan.strength || [] : DEFAULT_STRENGTH),
      level: String(prev?.get("level") || (starting ? "beginner" : "intermediate")),
      ...(ai ? { builder: plan?.builder === "ai" ? "ai" : "rules" } : {}),
    },
    parts: [
      card([
        title("Cycling or running?"),
        one(
          "sport",
          [
            ["ride", "Cycling", "Workouts in watts or heart rate."],
            ["run", "Running", "Workouts in pace, from your threshold pace."],
          ],
          { across: true },
        ),
        note("One sport per plan. You can still put a single workout of the other sport on any day."),
      ]),
      meter(["ride"]),
      known(true, ["ride"]),
      ...wear(ask),
      card([
        title("What are you training for?"),
        one("type", goals(GOAL_TYPES, GOAL_HINTS, GOAL_HINTS.event), { when: ride(["ride"]) }),
        one("rtype", goals(RUN_GOAL_TYPES, RUN_GOAL_HINTS, RUN_EVENT_HINT), { when: RUN }),
        { kind: "text", name: "name", label: "Event", hint: "e.g. Spring gran fondo", most: 80, when: [event[0]] },
        { kind: "text", name: "name", label: "Race", hint: "e.g. Vilnius half marathon", most: 80, when: [event[1]] },
        { kind: "date", name: "date", label: "Date", min: firstEventDay(today), max: lastEventDay(today), when: event },
        note(maxPlanNote(today), { when: event }),
        { ...title("Kind of event", true), when: [event[0]] },
        one(
          "focus",
          Object.entries(FOCUS).map(([k, l]) => [k, l]),
          { when: [event[0]] },
        ),
        { ...title("Distance", true), when: [event[1]] },
        one(
          "rfocus",
          Object.entries(RUN_FOCUS).map(([k, l]) => [k, l]),
          { when: [event[1]] },
        ),
        note("A 12-week plan that ends with a test, so you can see the progress.", {
          when: [
            ...Object.keys(GOAL_TYPES)
              .filter((k) => k !== "event")
              .map((type) => ({ sport: "ride", type })),
            ...Object.keys(RUN_GOAL_TYPES)
              .filter((k) => k !== "event")
              .map((rtype) => ({ sport: "run", rtype })),
          ],
        }),
      ]),
      ...week(!!plan),
      levels("Your experience"),
      ...(ai
        ? [
            card(
              [
                title("Who builds the plan"),
                one("builder", [
                  ["rules", "Training rules", "A proven structure, built instantly."],
                  [
                    "ai",
                    "AI coach",
                    "Picks every workout from the library for your goal, following the same rules. Each week is checked, and any week that breaks a rule keeps the rules' workouts. Takes up to a minute.",
                  ],
                ]),
              ],
              ride(["ride"]),
            ),
          ]
        : []),
      note(
        "Running plans are built by the training rules: at most two hard runs a week (one in the base phase and for beginners), most running easy, and a long run that grows a little each week.",
        { when: RUN },
      ),
    ],
    button: "Build my plan",
    busy: BUSY_RULES,
    busyFor: { when: [{ sport: "ride", builder: "ai" }], busy: BUSY_AI },
  };
}

export function weekForm(plan: Plan): FormPage {
  const w = isRunGoal(plan.goal) ? "run" : "ride";
  return {
    state: "plan",
    id: "week",
    title: "Change your usual week",
    text: `Your plan is rebuilt from today with the same goal and phases. Past ${w}s stay as they are. This also replaces a change you made for this week only.`,
    values: weekValues(plan.days, plan.strength || []),
    parts: week(true, w),
    button: "Update my plan",
    busy: plan.builder === "ai" ? BUSY_WEEK_AI : BUSY_WEEK,
  };
}

/** Null: today is outside the plan. */
export function thisWeekForm(plan: Plan, today: Day): FormPage | null {
  const wk = weekOf(plan, today);
  if (!wk) return null;
  const w = isRunGoal(plan.goal) ? "run" : "ride",
    days = daysOfWeek(plan, wk),
    short = { day: "numeric", month: "short" } as const,
    values: Record<string, string> = {};
  const rows = WEEKDAYS.map((name, i): Of<"days">["rows"][number] => {
    const d = i + 1,
      date = addDays(wk.start, i),
      now = Number(days[d] || 0),
      over = date < today || date < plan.start;
    if (!over) values["day" + d] = String(now);
    return {
      name: "day" + d,
      label: `${name} ${dayLabel(date, { day: "numeric" })}`,
      ...(isStrengthDay(plan, date) ? { note: "Strength" } : {}),
      ...(over
        ? { fixed: timeWord(now), options: [] }
        : {
            options: DAY_OPTIONS.map((m) => ({
              value: String(m),
              title: timeWord(m, "No ride") + (m === Number(plan.days[d] || 0) ? " (usual)" : ""),
            })),
          }),
    };
  });
  return {
    state: "plan",
    id: "thisweek",
    title: "This week only",
    text: `Week ${wk.n}, ${dayLabel(wk.start, short)} to ${dayLabel(addDays(wk.start, 6), short)}. Set the time you have on each day left this week, or "No ${w}" for days you can't ${w}. The rest of this week is re-planned. Your usual week, strength days and ${w}s you've done stay as they are.`,
    values,
    parts: [card([title("Your time this week"), { kind: "days", rows }])],
    button: "Update this week",
    busy: plan.builder === "ai" ? BUSY_THIS_WEEK_AI : BUSY_THIS_WEEK,
    ...(wk.days ? { other: { button: "Back to my usual week", send: { reset: "1" } } } : {}),
  };
}

const FULL_DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export function strengthForm(plan: Plan, kit: Kit[] | null, today: Day): FormPage {
  const g = plan.gymAuto as { fresh?: boolean; mob?: number } | undefined,
    days = plan.strength || [],
    mine = autoDays(plan),
    stages = mine.length ? gymStages(plan, today) : [];
  return {
    state: "plan",
    id: "strength",
    line: "Optional",
    title: "Strength and mobility",
    text: "Your rides and runs stay as they are.",
    values: {
      ...Object.fromEntries(days.map((d) => ["who" + d, mine.includes(d) ? "app" : "coach"])),
      fresh: g?.fresh ? "1" : "",
      mob: String(g?.mob || 0),
      kit: (kit || []).join(),
    },
    parts: [
      title("Who plans your strength days?"),
      ...days.map((d): FormPart => ({
        kind: "either",
        name: "who" + d,
        title: FULL_DAYS[d - 1],
        options: [
          { value: "coach", title: "My coach" },
          { value: "app", title: "Watts Next" },
        ],
      })),
      note(
        days.length
          ? "On a “My coach” day nothing is added: you do your own session. On a “Watts Next” day you get one from the library that fits the week, and you can swap it any time."
          : "Your week has no strength days yet.",
      ),
      {
        kind: "row",
        title: "Other days?",
        text: "Strength days are part of your usual week.",
        button: "Change",
        open: "/plan/week",
      },
      ...(stages.length
        ? [
            title("What Watts Next plans"),
            { kind: "stages" as const, rows: stages.map(([title, text, when]) => ({ when, title, text })) },
          ]
        : []),
      ...(days.length
        ? [
            {
              kind: "switch" as const,
              name: "fresh",
              title: "I'm new to lifting",
              text: "Starts Watts Next's sessions with three lighter weeks.",
            },
          ]
        : []),
      title("Mobility"),
      note("On easy and rest days, never on a hard day. It adds no training load."),
      one(
        "mob",
        [
          ["0", "None", "Add one yourself any day"],
          ["10", "10 minutes", `${MOB_WEEK[10]} times a week`],
          ["30", "Half an hour", "Twice a week"],
          ["60", "An hour", "Once a week, best on a rest day"],
        ],
        { across: true },
      ),
      title("Your equipment"),
      note("Sessions only use what you tick. Nothing ticked means no equipment."),
      { kind: "ticks", name: "kit", options: KITS.map((k) => ({ value: k, title: KIT[k] })) },
    ],
    button: "Save",
    foot: { title: "Save", text: "The next two weeks go to your Intervals.icu calendar." },
    busy: ["Saving", "Fitting the sessions to your weeks…", "Updating your Intervals.icu calendar…"],
  };
}

export function dailyForm(
  athlete: any,
  state: SuggestState,
  hist: History | null,
  ask: { now: Wears | null } | null,
  starting: boolean,
): FormPage {
  const p = state.prefs,
    sport = p?.sport || hist?.sport || "ride",
    old = !!p;
  const number = sport === "run" ? athlete?.runPace || athlete?.myPace : athlete?.ftp;
  return {
    state: "plan",
    id: "daily",
    title: "Daily suggestions",
    text: "No plan, no goal date: each day you get one workout that fits how you feel, what you did lately and the time you have. Send it to your Intervals.icu calendar, or ask for another.",
    ...(hist && !old ? { news: `${historyLine(hist)} The form below is filled in from that.` } : {}),
    values: {
      sport,
      share: String(
        p?.sport === "both"
          ? p.runShare
          : !p && hist?.sport === "both"
            ? Math.max(10, Math.min(90, hist.runShare))
            : 30,
      ),
      ...metersOn(targetsOf(athlete)),
      ...(old ? {} : { known: starting && !number ? "new" : "skip" }),
      ...(ask?.now ? { wear: ask.now } : {}),
      ...Object.fromEntries(
        WEEKDAYS.map((_, i) => [
          "day" + (i + 1),
          String((p?.minutes || hist?.minutes || { 2: 60, 4: 60, 6: 90, 7: 60 })[i + 1] || 0),
        ]),
      ),
      level: p?.level || hist?.level || (starting ? "beginner" : "intermediate"),
      strength: String(p?.gym?.strength || 0),
      mob: String(p?.gym?.mob || 0),
    },
    parts: [
      card([
        title("What do you train?"),
        one("sport", [
          ["ride", "Cycling", "Rides only."],
          ["run", "Running", "Runs only."],
          ["both", "Both", "You choose how many are runs."],
        ]),
        {
          kind: "share",
          name: "share",
          label: "How many suggestions should be runs?",
          min: 10,
          max: 90,
          words: ["% runs", "% rides"],
          when: [{ sport: "both" }],
        },
      ]),
      meter(["ride", "both"]),
      ...(old ? [] : [known(false, ["ride", "both"])]),
      ...wear(ask),
      card([
        title("When can you train?"),
        note("The most time you have on each day. Rest days get no suggestion."),
        dayPicks(MINUTE_CHOICES),
      ]),
      levels("Your level"),
      card([
        title("Strength and mobility"),
        note("Optional, beside your ride or run on easy and rest days."),
        {
          kind: "days",
          wide: true,
          rows: [
            {
              name: "strength",
              label: "Strength",
              options: [
                ["0", "None, or my own coach's"],
                ["1", "Once a week"],
                ["2", "Twice a week"],
              ].map(([value, title]) => ({ value, title })),
            },
            {
              name: "mob",
              label: "Mobility",
              options: [
                ["0", "None"],
                ["10", "10 min, every other day"],
                ["30", "Half an hour, twice a week"],
                ["60", "An hour, once a week"],
              ].map(([value, title]) => ({ value, title })),
            },
          ],
        },
      ]),
    ],
    button: old ? "Save" : "Start daily suggestions",
    busy: old ? ["Saving"] : ["Setting up your suggestions"],
  };
}

// ---- what comes back ----
/** Where each form goes on the website. */
export const FORM_PATH: Record<string, string> = {
  nextweek: "/plan/nextweek",
  plan: "/plan",
  week: "/plan/week",
  thisweek: "/plan/thisweek",
  strength: "/plan/strength",
  daily: "/suggest/setup",
};
/** The app's answers as the page's fields: what can have several values comes with commas between. */
export const formFields = (o: Record<string, unknown>): [string, string][] =>
  Object.entries(o).flatMap(([k, x]) =>
    typeof x !== "string"
      ? []
      : k === "kit" || (k === "strength" && x.includes(","))
        ? x
            .split(",")
            .filter(Boolean)
            .map((v): [string, string] => [k, v])
        : [[k, x]],
  );

const LATE = "Intervals.icu couldn't be reached. Use Sync now on the Plan page in a moment.";
/** What the website would say after it, by the address it goes to. */
export function sentOf(id: string, q: URLSearchParams, plan: Plan | null, today: Day): FormSent {
  const ai = q.get("ai") || "",
    how = AI_FLASH[ai] ? " " + AI_FLASH[ai] : "",
    sent = (open: string, text: string, bad = false): FormSent => ({
      state: "sent",
      text,
      open,
      ...(bad ? { bad: true } : {}),
    });
  if (id === "daily") return sent("/", "Saved. Here's your suggestion for today.");
  if (id === "plan")
    return q.has("syncerr")
      ? sent("/", `Your plan is ready, but ${LATE}${how}`, true)
      : sent(
          "/",
          `Your plan is ready. The next ${SYNC_DAYS} days are on your Intervals.icu calendar.${how}`,
          ai === "none" || ai === "limit",
        );
  if (id === "strength")
    return q.has("gymlate")
      ? sent("/plan", `Saved, but ${LATE}`, true)
      : sent("/plan", "Strength and mobility saved. You'll find the sessions in the weeks below.");
  if (q.has("syncerr")) return sent("/plan", `Plan updated, but ${LATE}`, true);
  if (id === "nextweek") return sent("/plan", q.has("nextweek") ? "Next week updated." : "Next week left unchanged.");
  if (id === "week") return sent("/plan", `Plan updated for your new week.${how}`);
  return sent(
    "/plan",
    (plan && weekOf(plan, today)?.days
      ? "This week now uses the time you set for it. Your usual week stays the same."
      : "This week is back to your usual days.") + how,
  );
}
