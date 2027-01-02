// Tests for /watts-next (owner-only training coach): mock KV + Intervals.icu, drive the worker end to end.
import { existsSync, readFileSync } from "node:fs";
import app from "../src/index.js";
import { browser } from "./test-browser.mjs";
import { withFakeD1 } from "./test-d1.mjs";
import { mdHtml } from "../src/watts/ui/markdown.js";
import {
  WORKOUTS,
  CATEGORIES,
  cadenceOf,
  flatten,
  metrics,
  toIntervalsText,
  workoutById,
} from "../src/watts/workouts/workouts.js";
import { hrGraph, powerGraph, stepRows, summaryLine } from "../src/watts/workouts/graph.js";
import {
  adaptToday,
  isWeeklyStrength,
  applyLifts,
  applyRpe,
  greatRestore,
  freshOffer,
  longerOption,
  chooseMain,
  applyRuns,
  isCommute,
  rematchRide,
  unmatchRide,
  isLift,
  markCompletion,
  matchRide,
  readiness,
  isHard as isHardW,
} from "../src/watts/plan/adapt.js";
import { askedDay } from "../src/watts/coach/chatasks.js";
import { rideForDay, olderReply, chat as coachChat } from "../src/watts/coach/chat.js";
import { dailyNote, noteContradicts, noteWrongTomorrow, plainNote } from "../src/watts/coach/coachnote.js";
import {
  dayLines,
  planContext,
  todayLine,
  tomorrowLine,
  strengthLine,
  withWeekdays,
} from "../src/watts/coach/aicontext.js";
import { datesIn, fixWrongDays, replyWrongDays } from "../src/watts/coach/replycheck.js";
import { textCalls, toTools, toolCalls, replyText } from "../src/watts/coach/workersai.js";
import { checkWeek, keyTarget, parseReply, polishWeek, repairWeek, softProblem } from "../src/watts/coach/aiplan.js";
import { absDays, aiAdapt, windowProblems } from "../src/watts/coach/aidaily.js";
import { changeText, raceOutlook } from "../src/watts/plan/planpages.js";
import { easedOffer, momentOf } from "../src/watts/today/todayrules.js";
import { dayPage } from "../src/watts/today/daypages.js";
import { fuelFor } from "../src/watts/workouts/fuel.js";
import {
  historyScan,
  isHardActivity,
  pickKind,
  pickSport,
  pickWorkout,
  recentFrom,
  suggestToday,
} from "../src/watts/today/suggest.js";
import { addFact, brainLine, forgetByText, guessBranch, planFacts, removeFact } from "../src/watts/coach/brain.js";
import { aiRetryDue, traceOf, noteDue } from "../src/watts/today/daily.js";
import { AIFailed, aiTrouble, askJSON, liveSteps, readJSON } from "../src/watts/coach/ai.js";
import { TooSlow } from "../src/watts/timeout.js";
import { AI_CONFIG } from "../src/watts/coach/ai-config.js";
import {
  alternatives,
  makeStrength,
  moveSession,
  setRecoveryWeek,
  setWorkout,
  skipSession,
  skipStrength,
  undoStrength,
  unskipSession,
  unskipStrength,
} from "../src/watts/plan/manage.js";
import { allSessions } from "../src/watts/plan/planweeks.js";
import { generatePlan, replanFuture, mondayOf, parseGoalForm, phaseLayout, weekLoad } from "../src/watts/plan/plan.js";
import { perSecond, scoreRide, zoneExec, matchSteps, alignRide } from "../src/watts/workouts/score.js";
import { liftCards, draftCard, savedNote } from "../src/watts/ui/cards.js";
import { NOT_A_WORKOUT, isNo, isYes, restInside, toDraft } from "../src/watts/workouts/photo.js";
import {
  compareRides,
  debriefFromTrace,
  debriefLine,
  debriefOf,
  setSizes,
  earlierLike,
  likeness,
  pastRides,
} from "../src/watts/workouts/debrief.js";
import {
  YearRow,
  checkYears,
  newYear,
  pastYears,
  pastYearsPage,
  sawYear,
  yearPage,
  yearStory,
} from "../src/watts/progress/year.js";
import { dayGraph, recapYear, yearStats } from "../src/watts/progress/yearstats.js";
import { cardText, yearCards } from "../src/watts/progress/yearcards.js";
import { yearType } from "../src/watts/progress/yeartype.js";
import { YEAR_JS } from "../src/watts/progress/yearstory.js";
import { powerBests } from "../src/watts/progress/powerbests.js";
import { debriefLines, loadDebrief } from "../src/watts/workouts/debriefcard.js";
import { shareBars, shareCard, sharePage } from "../src/watts/workouts/share.js";
import { putQuiet, getQuiet, resetQuiet } from "../src/watts/kvquiet.js";
import { loadPlan, savePlan } from "../src/watts/plan/sync.js";
import { riderEnv, scopedKV } from "../src/watts/account/rider.js";
import {
  applyWhatIf,
  cancelTimeOff,
  commitWhatIf,
  isTimeOff,
  keepTimeOff,
  parseWhatIf,
  projectFitness,
  scaleDays,
  simulate,
  undoWhatIf,
  usualHours,
  verdict,
  worthApplying,
} from "../src/watts/plan/season.js";
import { prefetch, readCache } from "../src/watts/kvread.js";

const store = new Map();
const B = browser(),
  worker = { ...app, fetch: B.over(app.fetch) };
const D1 = withFakeD1(store, worker); // WATTS_D1=1 runs all of this with the database
// The year's story was seen: its card on Today (December and January only) would stand in for the ones tested here.
// And which years have training was just looked up, so no page asks for that in the background.
for (const rider of ["", "u:i2:", "u:i9:"])
  (store.set(`watts:${rider}year`, "2999"),
    store.set(`watts:${rider}years`, JSON.stringify({ list: [], at: "2999-01-01" })));
const USERS = {
  async get(k, type) {
    const v = D1.get(k);
    return v == null ? null : type === "json" ? JSON.parse(v) : v;
  },
  async put(k, v) {
    D1.put(k, v);
  },
  async delete(k) {
    D1.del(k);
  },
  async list({ prefix }) {
    return { keys: [...D1.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true };
  },
};
const env = {
  ...D1.env,
  USERS,
  ADMIN_TOKEN: "admintok",
  PATH_TOKEN: "legacy",
  INTERVALS_API_KEY: "ownerkey",
  CREDENTIALS_KEY: "",
  AI_COOLDOWN_MS: 0,
};
// a member record, as /join creates it
store.set("user:h1", JSON.stringify({ name: "Naidze", athleteId: "i1", apiKey: "memberkey" }));
store.set("athlete:i1", "h1");

const AGREE = { health: "1", ai: "1", terms: "1" };
const calls = [];
let MOCKW = [],
  MOCKA = [],
  MOCKS = null,
  MOCKRUN = null;
// The coach's AI for most tests below: a Workers AI stand-in. It keeps each request in a simpler shape (G.calls):
// the prompt apart from the plan data, tool calls and their results as functionCall / functionResponse parts.
const G = { calls: [] };
const PLAN_AT = "\n\nPlan data:\n";
function simpler(input) {
  const [first, ...rest] = input.messages;
  const at = first.content.indexOf(PLAN_AT);
  const contents = [];
  for (const m of rest) {
    const parts =
      m.role === "tool"
        ? [{ functionResponse: { name: m.name, response: JSON.parse(m.content) } }]
        : Array.isArray(m.content)
          ? m.content
              .map((c) =>
                c.image_url
                  ? { inline_data: { mime_type: c.image_url.url.slice(5, c.image_url.url.indexOf(";")) } }
                  : { text: c.text },
              )
              .sort((a) => (a.inline_data ? -1 : 1))
          : [{ text: m.content }];
    const prev = contents.at(-1);
    if (m.role === "tool" && prev?.parts[0].functionResponse) prev.parts.push(...parts);
    else contents.push({ role: m.role === "assistant" ? "model" : "user", parts });
  }
  if (at >= 0)
    contents[0] = { role: "user", parts: [{ text: `${first.content.slice(at + 2)}\n\n${contents[0].parts[0].text}` }] };
  return {
    systemInstruction: { parts: [{ text: at >= 0 ? first.content.slice(0, at) : first.content }] },
    contents,
    ...(input.tools ? { tools: [{ functionDeclarations: input.tools.map((t) => t.function || t) }] } : {}),
  };
}
G.ai = {
  async run(model, input) {
    if (G.hang) return new Promise(() => {});
    const body = simpler(input);
    G.calls.push({ model, body });
    if (G.fail) throw new Error("5000: upstream error");
    const last = body.contents.at(-1).parts[0],
      prompt = body.systemInstruction.parts[0].text;
    const say = (response) => ({ response }),
      call = (name, args) => ({ response: "", tool_calls: [{ name, arguments: args }] });
    if (!body.tools)
      return say(
        prompt.startsWith("You are a friendly, concise cycling coach")
          ? "Easy day today: keep it relaxed."
          : (prompt.includes("Each morning") ? G.dailyFn || (() => "{}") : G.planFn)(
              last.inline_data ? undefined : last.text,
              body,
            ),
      );
    if (last.functionResponse) return say("Moved it for you.");
    if (/custom/i.test(last.text || "") && G.custom) return call("build_workout", G.custom);
    if (/xmcpx/i.test(last.text || "") && G.mcpCall) return call(G.mcpCall.name, G.mcpCall.args);
    if (/xskipx/i.test(last.text || "") && G.skipCall) return call("skip_ride", G.skipCall);
    if (/recovery week/i.test(last.text || "") && G.recovery) return call("recovery_week", G.recovery);
    if (/move/i.test(last.text)) return call("move_ride", G.move);
    return say("Your week looks good.");
  },
};
const HOLD = {}; // wellness: a promise Intervals.icu's wellness answers wait for
let personalGarmin = 0; // calls to the API behind Garmin keys: Watts Next makes none
const EVENT_IDS = new Map();
globalThis.fetch = async (url, init = {}) => {
  if (String(url).startsWith("https://personal.connectapi.garmin.com/"))
    return (personalGarmin++, new Response("no", { status: 401 }));
  if (String(url) === "https://intervals.icu/api/oauth/token") {
    const f = new URLSearchParams(init.body);
    calls.push({ url: String(url), init, form: Object.fromEntries(f) });
    return f.get("code") === "good"
      ? Response.json({ access_token: "tok", athlete: { id: "i77", name: "N" } })
      : new Response("{}", { status: 400 });
  }
  const auth = init.headers.Authorization;
  const key = auth.startsWith("Bearer ") ? auth.slice(7) : atob(auth.slice(6)).split(":")[1];
  calls.push({ url: String(url), key, init });
  if (url.endsWith("/athlete/0"))
    return Response.json({
      id: key === "tok" ? "i77" : "i1",
      name: key === "memberkey" ? "Naidze Member" : "Naidze Owner",
      timezone: "Europe/Vilnius",
    });
  if (/\/athlete\/0\/sport-settings\/\d+$/.test(url) && init.method === "PUT") return Response.json({});
  if (url.endsWith("/athlete/0/sport-settings"))
    return Response.json([
      { id: 11, types: ["Ride", "VirtualRide"], ftp: key === "memberkey" ? 250 : 230 },
      { types: ["Run", "VirtualRun", "TrailRun"], threshold_pace: MOCKRUN, lthr: MOCKRUN ? 180 : null },
    ]);
  if (/\/athlete\/0\/events\/\d+$/.test(url) && init.method === "DELETE") return new Response("", { status: 200 });
  // Upsert as Intervals.icu does it: the same external_id keeps its event id.
  if (url.includes("/events/bulk"))
    return Response.json(
      JSON.parse(init.body).map((e) => ({
        id:
          EVENT_IDS.get(e.external_id) ??
          (EVENT_IDS.set(e.external_id, 900 + EVENT_IDS.size), EVENT_IDS.get(e.external_id)),
        ...e,
      })),
    );
  if (url.includes("/athlete/0/wellness?")) {
    if (HOLD.wellness) await HOLD.wellness;
    // Like Intervals.icu: only the days asked for.
    const q = new URL(url, "https://x").searchParams,
      lo = q.get("oldest") || "",
      hi = q.get("newest") || "9999";
    return Response.json(MOCKW.filter((w) => !w.id || (w.id >= lo && w.id <= hi)));
  }
  if (url.includes("/athlete/0/activities?")) return Response.json(MOCKA);
  if (/\/activity\/[^/]+\/streams\?/.test(url))
    return MOCKS ? Response.json(MOCKS) : new Response("no", { status: 500 });
  if (url.includes("/athlete/0/events?") && G.events) return Response.json(G.events);
  if (/\/athlete\/0\/events\/\d+$/.test(url) && !init.method && G.events) {
    const ev = G.events.find((e) => url.endsWith("/" + e.id));
    return ev ? Response.json(ev) : new Response("no", { status: 404 });
  }
  if (url.includes("/athlete/0/events?"))
    return Response.json([
      { category: "WORKOUT", name: "Sweet spot 2×20", start_date_local: "2026-11-28T00:00:00", moving_time: 4380 },
      { category: "NOTE", name: "Travel", start_date_local: "2026-11-29T00:00:00" },
    ]);
  return new Response("?", { status: 404 });
};

let n = 0;
const assert = (c, m) => {
  if (!c) {
    console.error("FAIL:", m);
    process.exit(1);
  }
  n++;
  console.log("ok -", m);
};
const O = "https://naidzinavicius.dev";
let cookie = "";
const req = (path, init = {}) =>
  worker.fetch(
    new Request(O + path, { ...init, headers: { ...(cookie ? { cookie } : {}), ...(init.headers || {}) } }),
    env,
  );
const post = (path, fields, headers = {}) =>
  req(path, { method: "POST", body: new URLSearchParams(fields), headers: { origin: O, ...headers } });

// --- library maths ---
assert(WORKOUTS.length >= 180, `library has ${WORKOUTS.length} workouts`);
assert(
  CATEGORIES.filter((c) => !["test", "recovery", "openers"].includes(c.id)).every(
    (c) => WORKOUTS.filter((w) => w.cat === c.id).length >= 10,
  ),
  "at least 10 of each training type",
);
assert(
  WORKOUTS.every((w) => flatten(w.steps).every((s) => s.d > 0)),
  "every step has a positive length",
);
assert(
  WORKOUTS.every(
    (w) =>
      !/\d+x\n\S.* \d+x/.test(toIntervalsText(w.steps)) &&
      toIntervalsText(w.steps)
        .split("\n")
        .every(
          (l) => !l || /^- (\d+h|\d+m(\d+s)?|\d+s) (ramp \d+-\d+%|\d+%)( \d+(-\d+)?rpm)?$/.test(l) || / \d+x$/.test(l),
        ),
  ),
  "every workout converts to valid Intervals.icu text",
);
for (const c of ["tempo", "sweetspot", "threshold", "vo2max", "anaerobic"])
  assert(
    WORKOUTS.some((w) => w.cat === c && w.duration <= 50 * 60),
    `a ${c} workout fits in 50 min`,
  );
assert(new Set(WORKOUTS.map((w) => w.id)).size === WORKOUTS.length, "workout ids are unique");
assert(
  CATEGORIES.every((c) => WORKOUTS.some((w) => w.cat === c.id)),
  "every category has workouts",
);
assert(
  WORKOUTS.every((w) => w.level >= 1 && w.level <= 10 && w.tss > 0 && w.duration > 0),
  "every workout has level, load and duration",
);
const m = metrics([{ d: 3600, p: 100 }]);
assert(m.tss === 100 && m.if === 1 && m.duration === 3600, "1 h at FTP = 100 TSS, IF 1.00");
assert(metrics([{ d: 600, from: 50, to: 100 }]).zoneSecs.reduce((a, b) => a + b) === 600, "ramp seconds land in zones");
const ss = workoutById("ss-2x20");
assert(toIntervalsText(ss.steps).includes("Main set 2x\n- 20m 90%\n- 5m 55%"), "repeat block in Intervals.icu text");
assert(toIntervalsText(ss.steps).startsWith("- 10m ramp 45-75%"), "ramp step in Intervals.icu text");
// Cadence targets from step labels go into the Intervals.icu text, so trainer apps get them.
assert(
  toIntervalsText(workoutById("end-60-lowcad").steps).includes("- 4m 76% 60-65rpm\n- 11m 67%"),
  "low-cadence block carries 60-65rpm",
);
assert(
  cadenceOf("Fast cadence 110+") === "110-120rpm" &&
    cadenceOf("Low cadence 60") === "60rpm" &&
    cadenceOf("Low cadence 65 rpm") === "65rpm" &&
    cadenceOf("Climb 60-70 rpm") === "60-70rpm" &&
    cadenceOf("Normal cadence") === "85-95rpm",
  "cadence read from labels",
);
assert(
  cadenceOf("Endurance") === null && cadenceOf("Tempo 3x10") === null && cadenceOf(undefined) === null,
  "no cadence without cadence or rpm in the label",
);
assert(!toIntervalsText(workoutById("end-60-lowcad").steps, { sport: "run" }).includes("rpm"), "runs never get rpm");
const t3030 = toIntervalsText(workoutById("vo2-30-30").steps);
assert(
  t3030.includes("Set 1 8x\n- 30s 125%\n- 30s 50%") && t3030.includes("Set 3 8x") && !/\d+x\n\S+ \d+x/.test(t3030),
  "nested repeats are written out set by set",
);
assert(toIntervalsText(workoutById("sp-6x15").steps).includes("- 4m45s 50%"), "mixed minute/second durations");
const g = powerGraph(ss.steps, 230);
assert(
  g.includes("FTP 230 W") && g.includes(">207 W<") && g.includes(">20&#39;<"),
  "graph has FTP line, watts and duration labels",
);
assert(g.includes('class="z2"') && g.includes("<polygon"), "graph colours by zone and draws ramps as slopes");
assert(!powerGraph(ss.steps, 230, { compact: true }).includes("<text"), "compact graph has no labels");
assert(summaryLine(ss, 230) === "1 h 13 · 40 min at 207 W", "summary line: " + summaryLine(ss, 230));
const rows = stepRows(ss.steps, 230);
assert(
  /<li class="rep"><div class="repn"><b>2×<\/b><span>Repeat 2 times · [^<]*<\/span><\/div><ul class="steps"><li>.*?<b>Sweet spot<\/b><span>20 min · 90%<\/span>/.test(
    rows,
  ) && rows.includes("104 → 173 W"),
  "a repeat is a block: its count beside the steps inside it; ramps in watts",
);
const nestedRows = stepRows(workoutById("vo2-30-30").steps, 230);
assert(
  stepRows(workoutById("end-60-cadence").steps, 230).includes("1 min · 68% · 110-120 rpm") &&
    !stepRows(workoutById("rec-30").steps, 230).includes("rpm"),
  "step list shows the cadence target",
);
assert(
  /<b>3×<\/b><span>[^<]*<\/span><\/div><ul class="steps">(<li>.*?<\/li>)*<li class="rep"><div class="repn"><b>8×<\/b>/.test(
    nestedRows,
  ),
  "sets of reps: a block inside the block",
);

// --- plan generator ---
const TODAY = "2026-11-27"; // a Friday
const form = (o) =>
  new URLSearchParams(Object.entries(o).flatMap(([k, v]) => (Array.isArray(v) ? v.map((x) => [k, x]) : [[k, v]])));
assert(mondayOf(TODAY) === "2026-11-23" && mondayOf("2026-11-23") === "2026-11-23", "weeks start on Monday");
assert(
  JSON.stringify(phaseLayout(12, false)) ===
    JSON.stringify([...Array(6).fill("base"), ...Array(4).fill("build"), ...Array(2).fill("peak")]),
  "12-week layout: base, build, peak",
);
assert(
  phaseLayout(8, true).at(-1) === "taper" &&
    phaseLayout(16, true)
      .slice(-2)
      .every((p) => p === "taper"),
  "event plans end with a taper",
);
assert(
  parseGoalForm(form({ type: "event", date: "2026-12-01", day2: "60", day4: "60" }), TODAY).error.includes(
    "weeks away",
  ),
  "event too close is refused",
);
{
  // The longest plan is 24 weeks: Mon 23 Nov 2026 to Sun 9 May 2027.
  const ev = (date) => parseGoalForm(form({ type: "event", date, day2: "60", day4: "60" }), TODAY);
  const last = generatePlan(ev("2027-05-09"), TODAY);
  assert(
    last.weeks.length === 24 && last.weeks.at(-1).start === "2027-05-03",
    "an event on the last allowed day gets a 24-week plan that ends that week",
  );
  assert(
    ev("2027-05-10").error.includes("up to 24 weeks") && ev("2027-05-10").error.includes("from 30 November 2026"),
    "a day later is refused, with the day its plan can be made",
  );
  assert(
    !parseGoalForm(form({ type: "event", date: "2027-05-10", day2: "60", day4: "60" }), "2026-11-30").error,
    "and that day does accept it",
  );
  assert(ev("2026-12-14").goal && ev("2026-12-13").error.includes("weeks away"), "the first allowed event day");
}
assert(parseGoalForm(form({ type: "ftp", day2: "60" }), TODAY).error.includes("2 days"), "needs 2 riding days");
assert(parseGoalForm(form({ type: "bogus" }), TODAY).error, "unknown goal refused");
const evForm = {
  type: "event",
  date: "2027-04-18",
  name: "Fondo",
  focus: "race",
  level: "intermediate",
  day2: "75",
  day3: "60",
  day4: "75",
  day6: "180",
  day7: "120",
};
const plan = generatePlan(parseGoalForm(form(evForm), TODAY), TODAY);
const ps = allSessions(plan);
assert(
  plan.weeks.length === 21 && plan.weeks[0].start === "2026-11-23",
  "event plan runs from this week to the event week",
);
assert(
  ps.every((s) => s.date >= TODAY && s.date < "2027-04-18"),
  "no sessions in the past or on/after the event day",
);
assert(
  ps.every((s) => [2, 3, 4, 6, 0].includes(new Date(s.date + "T12:00:00Z").getUTCDay())),
  "only on the chosen days",
);
assert(
  ps.every(
    (s) =>
      workoutById(s.workoutId).duration <=
      { 2: 75, 3: 60, 4: 75, 6: 180, 0: 120 }[new Date(s.date + "T12:00:00Z").getUTCDay()] * 60,
  ),
  "every workout fits the time that day",
);
const isHardId = (id) => !["endurance", "recovery"].includes(workoutById(id).cat);
const hard = (s) => !["endurance", "recovery"].includes(workoutById(s.workoutId).cat);
assert(
  !ps.some((s, i) => i && hard(s) && hard(ps[i - 1]) && Date.parse(s.date) - Date.parse(ps[i - 1].date) === 864e5),
  "never two hard days in a row",
);
assert(
  plan.weeks.filter((w) => w.recovery).every((w, i, a) => weekLoad(w) < weekLoad(plan.weeks[w.n - 2])),
  "recovery weeks are lighter than the week before",
);
assert(plan.weeks.filter((w) => w.recovery).length === 4, "a recovery week every 4th week");
const peakCats = plan.weeks
  .filter((w) => w.phase === "peak")
  .flatMap((w) => w.sessions)
  .map((s) => workoutById(s.workoutId).cat);
assert(peakCats.includes("vo2max") && peakCats.includes("anaerobic"), "race focus: peak has VO2max and anaerobic work");
assert(
  plan.weeks
    .find((w) => w.phase === "base" && !w.recovery && w.n > 1)
    .sessions.every((s) => ["endurance", "recovery", "sweetspot", "tempo"].includes(workoutById(s.workoutId).cat)),
  "base phase: endurance plus tempo or sweet spot",
);
const eve = ps.find((s) => s.date === "2027-04-17");
assert(eve && eve.role === "openers", "day before the event: openers");
const qIds = plan.weeks.slice(1, 4).map((w) => w.sessions.find((s) => s.role === "quality")?.workoutId);
assert(new Set(qIds).size > 1, "key sessions vary week to week");
const ftpPlan = generatePlan(
  parseGoalForm(form({ type: "ftp", level: "beginner", day2: "60", day4: "60", day6: "120" }), TODAY),
  TODAY,
);
assert(
  ftpPlan.weeks.length === 12 &&
    allSessions(ftpPlan).some((s) => s.role === "test" && s.date >= ftpPlan.weeks[11].start),
  "FTP plan: 12 weeks, ends with a test",
);
assert(
  ftpPlan.weeks.slice(1).every((w) => w.sessions.some((s) => s.role === "quality" || s.role === "test")),
  "short days still get a key session",
);

// --- goal profiles (methods.js) ---
{
  const M = await import("../src/watts/plan/methods.js");
  const goals = [
    ["fitness"],
    ["base"],
    ["weight"],
    ["ftp"],
    ["climb"],
    ["sprint"],
    ["event", "endurance"],
    ["event", "race"],
    ["event", "crit"],
    ["event", "climb"],
    ["event", "tt"],
  ];
  // 5 riding days + 2 strength days: one riding day comes off for the weekly day off.
  const wd = { day2: "60", day3: "60", day5: "60", day6: "180", day7: "120", strength: ["1", "4"] };
  const dowG = (d) => ((new Date(d + "T12:00:00Z").getUTCDay() + 6) % 7) + 1;
  const isH = (s) => M.isHardCat(workoutById(s.workoutId).cat);
  const byGoal = {};
  for (const [type, focus] of goals) {
    const key = type + (focus ? ":" + focus : "");
    const p = generatePlan(
      parseGoalForm(form({ type, focus, date: "2027-03-28", level: "intermediate", ...wd }), "2026-11-30"),
      "2026-11-30",
    );
    byGoal[key] = p;
    const ss = allSessions(p);
    assert(
      !ss.some((s, i) => i && isH(s) && isH(ss[i - 1]) && Date.parse(s.date) - Date.parse(ss[i - 1].date) === 864e5),
      `${key}: never two hard days in a row`,
    );
    assert(
      ss.filter(isH).every((s) => ![1, 2, 4, 5].includes(dowG(s.date))),
      `${key}: no hard ride on or after a strength day`,
    );
    assert(
      p.weeks.every(
        (w) =>
          w.sessions.filter(isH).length <= M.hardCapFor(w, w.sessions.length, p.level, p.goal, p.days) ||
          w.sessions.some((s) => s.role === "test"),
      ),
      `${key}: hard rides within the week's limit`,
    );
    assert(
      p.weeks.every((w) => {
        const t = w.sessions.reduce((a, s) => a + workoutById(s.workoutId).duration, 0),
          h = w.sessions.filter(isH).reduce((a, s) => a + workoutById(s.workoutId).duration, 0);
        return !t || h / t <= M.profileFor(p.goal).hardShare;
      }),
      `${key}: hard time within the goal's share`,
    );
    assert(M.rulesPrompt(p).includes(M.profileFor(p.goal).focus), `${key}: AI rules carry the goal`);
    assert(
      p.weeks.every((w) => {
        if (w.sessions.length && w.sessions[0].date > w.start) return true;
        const busy = new Set([...w.sessions.map((s) => dowG(s.date)), 1, 4]);
        return 7 - busy.size >= (w.recovery ? 2 : 1);
      }),
      `${key}: a full day off every week, two in recovery weeks`,
    );
  }
  const cats = (p, phase) =>
    p.weeks
      .filter((w) => w.phase === phase)
      .flatMap((w) => w.sessions)
      .map((s) => workoutById(s.workoutId));
  assert(
    cats(byGoal.sprint, "build").some((w) => w.cat === "sprint") &&
      cats(byGoal.sprint, "peak").some((w) => w.cat === "anaerobic"),
    "sprint: sprints and anaerobic work in build and peak",
  );
  assert(
    cats(byGoal.sprint, "build").some((w) => w.id.includes("-sprints")),
    "sprint: an endurance day keeps sprints in it",
  );
  assert(
    !byGoal.base.weeks.some((w) => w.phase === "peak") &&
      cats(byGoal.base, "build")
        .filter((w) => M.isHardCat(w.cat))
        .every((w) => ["vo2max", "threshold", "test"].includes(w.cat)),
    "base: polarised, no peak, hard days are VO2max or threshold",
  );
  assert(
    cats(byGoal.weight, "base").some((w) => w.id.includes("upper")),
    "weight loss: upper Z2 endurance",
  );
  assert(
    cats(byGoal.climb, "base").some((w) => w.id.includes("lowcad")),
    "climbing: low-cadence endurance",
  );
  assert(
    cats(byGoal["event:endurance"], "peak").some((w) => w.id.includes("ssfinish")),
    "gran fondo: long rides end with sweet spot in the peak",
  );
  assert(
    cats(byGoal["event:crit"], "peak").some((w) => ["anaerobic", "sprint"].includes(w.cat)),
    "crit: anaerobic and sprint work in the peak",
  );
  const ftpP = byGoal.ftp,
    fb = ftpP.weeks.find((w) => w.phase === "build");
  assert(
    fb.sessions.some((s) => s.role === "test") && ftpP.weeks.at(-1).sessions.some((s) => s.role === "test"),
    "FTP: tests at the start of the build and at the end",
  );
  assert(
    JSON.stringify([...M.testWeeks(ftpP)].sort((a, b) => a - b)) === JSON.stringify([fb.n, ftpP.weeks.length]),
    "test weeks for the AI checks",
  );
  // Time-crunched (Carmichael): 3 short days still get 2 key sessions in base, beginners don't.
  const tc = generatePlan(
    parseGoalForm(form({ type: "ftp", level: "intermediate", day2: "60", day4: "60", day6: "90" }), "2026-11-30"),
    "2026-11-30",
  );
  assert(tc.weeks[1].sessions.filter(isH).length === 2, "time-crunched: 2 key sessions on 3 days");
  const tcb = generatePlan(
    parseGoalForm(form({ type: "ftp", level: "beginner", day2: "60", day4: "60", day6: "90" }), "2026-11-30"),
    "2026-11-30",
  );
  assert(tcb.weeks[1].sessions.filter(isH).length === 1, "time-crunched beginner: 1 key session");
  assert(
    M.rulesPrompt(tc).includes("time-crunched") && !M.rulesPrompt(byGoal.fitness).includes("time-crunched"),
    "AI rules mention time-crunched only when it is",
  );
  assert(
    M.hardCapFor(
      { phase: "build" },
      6,
      "advanced",
      { type: "fitness" },
      { 1: 90, 2: 90, 3: 90, 4: 90, 6: 240, 7: 120 },
    ) === 3 && M.hardCapFor({ phase: "build", recovery: true }, 6, "advanced", { type: "fitness" }, {}) === 1,
    "hard-ride limits by level and recovery",
  );
  assert(
    parseGoalForm(form({ type: "event", date: "2027-03-28", focus: "crit", day2: "60", day4: "60" }), TODAY).goal
      .focus === "crit" &&
      parseGoalForm(form({ type: "weight", day2: "60", day4: "60" }), TODAY).goal.type === "weight",
    "new goals and event kinds are accepted",
  );
}

// --- adaptation ---
const addD28 = (n) => new Date(Date.parse("2026-11-30") + n * 864e5).toISOString().slice(0, 10);
const base28 = Array.from({ length: 28 }, (_, i) => ({ id: addD28(i - 28), hrv: 60, restingHR: 48, ctl: 60, atl: 62 }));
let rd = readiness([...base28, { id: "2026-11-30", hrv: 61, restingHR: 48, sleepSecs: 8 * 3600, ctl: 60, atl: 62 }]);
assert(rd.band === "go" && rd.score >= 65, "normal numbers: ready to train");
rd = readiness([...base28, { id: "2026-11-30", hrv: 48, restingHR: 56, sleepSecs: 5 * 3600, ctl: 60, atl: 95 }]);
assert(
  rd.band === "rest" &&
    rd.reasons.some((r) => r.text === "HRV 48 ms, below your baseline") &&
    rd.reasons.some((r) => r.text.includes("resting HR 56")),
  "low HRV, high resting HR, short sleep, deep fatigue: recover",
);
rd = readiness([...base28, { id: "2026-11-30", hrv: 55, ctl: 60, atl: 62 }]);
assert(rd.band === "ease" && rd.reasons[0].delta < 0, "slightly low HRV: at most ease");
{
  // A rider whose nights vary a lot has a wide range (mean 60, spread about 15), whatever measured them.
  const nights = [75, 62, 48, 80, 38, 66, 51],
    varied = Array.from({ length: 59 }, (_, i) => ({ id: addD28(i - 59), hrv: nights[(59 - i) % 7] })),
    days = varied.slice(-28),
    older = varied.slice(0, -28).map((d) => [d.id, d.hrv]);
  const at = (hrv, more = days, o = older) =>
    readiness([...more, { id: "2026-11-30", hrv }], null, null, { older: o }).reasons.filter((r) => /HRV/.test(r.text));
  assert(
    !at(53).length && !at(75).length && at(45)[0].delta < 0 && at(25)[0].delta < 0,
    "HRV is held against how much the rider's own nights vary",
  );
  assert(
    at(
      60,
      days.map((d, i) => (i > 21 ? { ...d, hrv: 40 } : d)),
    )[0].text === "HRV 60 ms, 7-day average below your baseline",
    "a good night doesn't hide a low week",
  );
  assert(
    !at(20, days.slice(-20), []).length && at(20, days.slice(-20))[0].delta < 0,
    "under three weeks of nights: no verdict, unless older nights make up for it",
  );
}
assert(
  readiness([...base28, { id: "2026-11-30", hrv: 54, ctl: 60, atl: 62 }], { bodyBattery: 30 }).band !== "go",
  "low Body Battery from Garmin counts",
);
assert(
  readiness([...base28, { id: "2026-11-30" }], null, { feel: 5, sick: true }).band === "rest",
  "sick or injured: rest whatever the numbers",
);
assert(
  readiness([...base28, { id: "2026-11-30" }], null, { feel: 1 }).band !== "go",
  "feeling wrecked lowers readiness",
);
assert(readiness([], null, null).band === "go", "no data: keep the plan");

const ap = generatePlan(
  parseGoalForm(
    form({ type: "fitness", level: "intermediate", day2: "75", day3: "60", day4: "75", day6: "150", day7: "90" }),
    "2026-11-30",
  ),
  "2026-11-30",
);
const wk = ap.weeks[1];
const q = wk.sessions.find((s) => s.role === "quality");
const qName = workoutById(q.workoutId).id;
let ch = adaptToday(ap, q.date, readiness([...base28, { id: "2026-11-30", hrv: 45, restingHR: 57, ctl: 60, atl: 62 }]));
assert(
  q.status === "skipped" &&
    q.workoutId === qName &&
    q.adapted === "rest-day" &&
    ch[0].kind === "rest" &&
    ch[0].text.includes("rest day") &&
    ch[0].text.includes("HRV 45"),
  "low readiness: today becomes a day off, with the reason",
);
const moved = wk.sessions.find((s) => s.adapted === "moved");
assert(
  moved && moved.workoutId === qName && moved.date > q.date && ch.some((c) => c.kind === "moved"),
  "the key session moves later in the week",
);
const all2 = allSessions(ap);
assert(
  !all2.some(
    (s, i) =>
      i &&
      isHardId(s.workoutId) &&
      isHardId(all2[i - 1].workoutId) &&
      Date.parse(s.date) - Date.parse(all2[i - 1].date) === 864e5,
  ),
  "moving it doesn't put two hard days together",
);
ch = adaptToday(ap, q.date, readiness([...base28, { id: "2026-11-30", hrv: 45, ctl: 60, atl: 62 }]));
assert(ch.length === 0, "adapting twice changes nothing");
{
  const back = JSON.parse(JSON.stringify(ap));
  const bq = allSessions(back).find((s) => s.date === q.date);
  const ch2 = adaptToday(back, q.date, { band: "go", reasons: [], score: 80 });
  assert(
    bq.status === "planned" &&
      !bq.adapted &&
      !allSessions(back).some((s) => s.adapted === "moved") &&
      ch2[0].kind === "restored",
    "feeling good again the same day: the ride is back and the moved key session goes back",
  );
  const sick = generatePlan(
    parseGoalForm(
      form({ type: "fitness", level: "intermediate", day2: "75", day3: "60", day4: "75", day6: "150", day7: "90" }),
      "2026-11-30",
    ),
    "2026-11-30",
  );
  const e1 = sick.weeks[1].sessions.find((s) => s.role !== "quality");
  adaptToday(sick, e1.date, readiness([...base28, { id: "2026-11-30" }], null, { sick: true }));
  assert(e1.status === "skipped" && e1.adapted === "rest-day", "sick or injured: an easy ride becomes a day off too");
}
const q2 = ap.weeks[2].sessions.find((s) => s.role === "quality");
const q2Was = workoutById(q2.workoutId);
ch = adaptToday(ap, q2.date, { band: "ease", reasons: [{ delta: -12, text: "HRV low" }], score: 55 });
assert(q2.adapted === "ease" && workoutById(q2.workoutId).level < q2Was.level, "middling readiness: an easier version");
ch = adaptToday(ap, q2.date, { band: "go", reasons: [], score: 80 });
assert(
  q2.workoutId === q2Was.id && !q2.adapted && ch[0].kind === "restored",
  "feeling better again restores the planned session",
);
{
  // A Great check-in puts back an eased ride even when readiness is only "ease", and it stays put.
  const gp = generatePlan(
    parseGoalForm(
      form({ type: "fitness", level: "intermediate", day2: "75", day3: "60", day4: "75", day6: "150", day7: "90" }),
      "2026-11-30",
    ),
    "2026-11-30",
  );
  const gq = gp.weeks[2].sessions.find((s) => s.role === "quality");
  const gWas = gq.workoutId;
  adaptToday(gp, gq.date, { band: "ease", reasons: [{ delta: -12, text: "HRV low" }], score: 55 });
  assert(gq.adapted === "ease" && gq.workoutId !== gWas, "set-up: eased");
  const eRdy = { band: "ease", reasons: [{ delta: -12, text: "HRV low" }], score: 58 };
  assert(greatRestore(gp, gq.date, eRdy).length === 0 && gq.adapted === "ease", "Good/OK check-in: no Great put-back");
  let gch = greatRestore(gp, gq.date, { ...eRdy, great: true });
  assert(
    gq.workoutId === gWas &&
      gq.adapted === "great" &&
      !gq.original &&
      gch[0].kind === "restored" &&
      gch[0].text.includes("you feel great"),
    "Great: the eased ride is back",
  );
  assert(
    adaptToday(gp, gq.date, { ...eRdy, great: true }).length === 0 && gq.workoutId === gWas,
    "the rules don't ease it again while the check-in is Great",
  );
  adaptToday(gp, gq.date, { band: "ease", reasons: [{ delta: -15, text: "you feel tired" }], score: 50 });
  assert(gq.adapted === "ease" && gq.workoutId !== gWas, "a later Tired check-in can ease it again");
  assert(
    greatRestore(gp, gq.date, { band: "rest", reasons: [], score: 30, great: true }).length === 0 &&
      gq.adapted === "ease",
    "Great doesn't override a rest reading",
  );
  // Rpe-eased rides come back too; a run-eased one doesn't.
  gq.adapted = "rpe-easier";
  assert(
    greatRestore(gp, gq.date, { band: "go", reasons: [], score: 80, great: true }).length === 1 &&
      gq.workoutId === gWas,
    "Great puts back an RPE-eased ride",
  );
  const gq2 = gp.weeks[3].sessions.find((s) => s.role === "quality");
  const was2 = gq2.workoutId;
  adaptToday(gp, gq2.date, { band: "ease", reasons: [], score: 55 });
  gq2.adapted = "run";
  assert(
    greatRestore(gp, gq2.date, { band: "go", reasons: [], score: 80, great: true }).length === 0 &&
      gq2.workoutId !== was2,
    "a ride eased after a run stays eased",
  );
  // A rest day the coach made comes back on Great, and the rule check can veto a put-back.
  const rp = generatePlan(
    parseGoalForm(
      form({ type: "fitness", level: "intermediate", day2: "75", day3: "60", day4: "75", day6: "150", day7: "90" }),
      "2026-11-30",
    ),
    "2026-11-30",
  );
  const rq = rp.weeks[1].sessions.find((s) => s.role === "quality");
  adaptToday(rp, rq.date, { band: "rest", reasons: [{ delta: -30, text: "HRV low" }], score: 30 });
  assert(rq.status === "skipped", "set-up: rest day");
  const veto = JSON.parse(JSON.stringify(rp));
  assert(
    greatRestore(
      veto,
      rq.date,
      { band: "ease", reasons: [], score: 50, great: true },
      () => new Set(["x" + Math.random()]),
    ).length === 0 && allSessions(veto).find((s) => s.date === rq.date).status === "skipped",
    "a put-back that breaks a rule is undone",
  );
  gch = greatRestore(rp, rq.date, { band: "ease", reasons: [], score: 50, great: true });
  assert(
    rq.status === "planned" &&
      rq.adapted === "great" &&
      !allSessions(rp).some((s) => s.adapted === "moved") &&
      gch[0].text.includes("back on today"),
    "Great: the coach's rest day is a riding day again",
  );
  // Longer option: same kind, about 15 min more, fits the day.
  const ls = { date: "2026-12-09", workoutId: "end-60", status: "planned" };
  const lp = { weeks: [{ start: "2026-12-07", sessions: [ls] }], days: { 3: 120 } };
  const lo = longerOption(lp, ls);
  assert(lo && lo.cat === "endurance" && lo.duration === 75 * 60, "longer endurance: " + lo?.id);
  ls.workoutId = "ss-3x10";
  const lo2 = longerOption(lp, ls);
  assert(
    lo2 &&
      lo2.cat === "sweetspot" &&
      lo2.duration > 60 * 60 &&
      lo2.duration <= 85 * 60 &&
      lo2.level <= workoutById("ss-3x10").level + 2,
    "longer sweet spot: " + lo2?.id,
  );
  lp.days = { 3: 60 };
  ls.workoutId = "end-60";
  assert(longerOption(lp, ls) === null, "no longer option when the day has no more time");
}

const past = ap.weeks[1].sessions.filter((s) => s.date < ap.weeks[2].start && s.status !== "skipped"); // the rest day stays a rest day
const acts = [
  { type: "Ride", start_date_local: past[0].date + "T17:00:00", icu_training_load: 80, moving_time: 4000, icu_rpe: 7 },
];
ch = markCompletion(ap, acts, ap.weeks[2].start);
assert(
  past[0].status === "done" &&
    past[0].actual.load === 80 &&
    past.slice(1).every((s) => s.status === "missed") &&
    ch.filter((c) => c.kind === "missed" && past.some((s) => s.date === c.date)).length === past.length - 1,
  "rides mark sessions done, the rest missed",
);
{
  const tdS = ap.weeks[2].sessions[0];
  markCompletion(ap, [], tdS.date);
  assert(tdS.status === "planned", "today's ride isn't marked missed before the day is over");
}
const nextQ = ap.weeks[2].sessions.find((s) => isHardId(s.workoutId) && !s.adapted);
const before = workoutById(nextQ.workoutId);
ch = applyRpe(ap, past[0].date, 10, ap.weeks[2].start);
assert(
  ch.length && workoutById(nextQ.workoutId).level < before.level,
  "a ride that felt much harder than expected eases the next key sessions",
);

// --- strength days ---
const sp = generatePlan(
  parseGoalForm(
    form({
      type: "event",
      date: "2027-03-14",
      focus: "climb",
      level: "intermediate",
      day1: "60",
      day2: "75",
      day3: "75",
      day4: "60",
      day5: "60",
      day6: "180",
      day7: "120",
      strength: ["1", "4"],
    }),
    "2026-11-30",
  ),
  "2026-11-30",
);
const addDays0 = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const dow = (d) => ((new Date(d + "T12:00:00Z").getUTCDay() + 6) % 7) + 1;
const spS = allSessions(sp);
assert(JSON.stringify(sp.strength) === "[1,4]", "strength days saved on the plan");
assert(
  spS.filter((x) => isHardId(x.workoutId)).every((x) => ![1, 2, 4, 5].includes(dow(x.date)) || x.role === "openers"),
  "no key ride on a strength day or the day after",
);
assert(
  spS
    .filter((x) => [1, 4].includes(dow(x.date)))
    .every((x) => !isHardId(x.workoutId) && workoutById(x.workoutId).duration <= 3600),
  "rides on strength days are easy and at most an hour",
);
assert(
  readiness([...base28, { id: "2026-11-30" }], null, null, {
    activities: [{ type: "WeightTraining", moving_time: 3600, start_date_local: "2026-11-29T20:00:00" }],
  }).detail.recoveryHours > 0,
  "strength recovery counts",
);
const sq = sp.weeks[2].sessions.find((x) => x.role === "quality");
adaptToday(sp, sq.date, { band: "rest", reasons: [{ delta: -30, text: "x" }], score: 30 });
const mv = sp.weeks[2].sessions.find((x) => x.adapted === "moved");
assert(!mv || ![1, 2, 4, 5].includes(dow(mv.date)), "a key session is never moved onto or after a strength day");
// --- runs (not planned; they come from the activities) ---
const rn = generatePlan(
  parseGoalForm(
    form({ type: "fitness", level: "intermediate", day2: "75", day3: "60", day4: "75", day6: "150", day7: "90" }),
    "2026-11-30",
  ),
  "2026-11-30",
);
const rnH = rn.weeks[2].sessions.find((x) => isHardId(x.workoutId));
const rnWas = workoutById(rnH.workoutId);
const runDay = addDays0(rnH.date, -1);
ch = applyRuns(
  rn,
  [{ type: "Run", start_date_local: addDays0(runDay, -1) + "T07:00:00", icu_training_load: 20, moving_time: 1800 }],
  rnH.date,
);
assert(
  ch.length === 0 && rn.runs[addDays0(runDay, -1)].time === 1800 && rnH.workoutId === rnWas.id,
  "an easy run is recorded but changes nothing",
);
ch = applyRuns(
  rn,
  [
    { type: "Run", start_date_local: addDays0(runDay, -1) + "T07:00:00", icu_training_load: 20, moving_time: 1800 },
    { type: "Ride", start_date_local: runDay + "T07:00:00", icu_training_load: 90, moving_time: 5400 },
    { type: "TrailRun", start_date_local: runDay + "T07:00:00", icu_training_load: 70, moving_time: 4200 },
  ],
  rnH.date,
);
assert(
  ch.length === 1 &&
    rnH.adapted === "run" &&
    workoutById(rnH.workoutId).level < rnWas.level &&
    ch[0].text.includes("after your run (70 min, load 70)"),
  "a hard run eases the next day's key ride",
);
assert(
  JSON.stringify(Object.keys(rn.runs)) === JSON.stringify([addDays0(runDay, -1), runDay]) &&
    rn.runs[runDay].load === 70,
  "runs are kept on the plan, rides are not",
);
adaptToday(rn, rnH.date, { band: "go", reasons: [], score: 85 });
assert(rnH.adapted === "run" && rnH.workoutId !== rnWas.id, "a good readiness score doesn't undo the run easing");
assert(
  applyRuns(
    rn,
    [{ type: "Run", start_date_local: runDay + "T07:00:00", icu_training_load: 70, moving_time: 4200 }],
    rnH.date,
  ).length === 0,
  "running it again changes nothing more",
);
const rn2 = rn.weeks[3].sessions.find((x) => !isHardId(x.workoutId));
const rn2Next = allSessions(rn).find((x) => x.date === addDays0(rn2.date, 1));
if (!rn2Next || !isHardId(rn2Next.workoutId))
  assert(
    applyRuns(
      rn,
      [{ type: "Run", start_date_local: rn2.date + "T07:00:00", icu_training_load: 100, moving_time: 6000 }],
      addDays0(rn2.date, 1),
    ).length === 0,
    "a run before an easy day changes nothing",
  );
const afterRun = (time, load) =>
  readiness([...base28, { id: "2026-11-30" }], null, null, {
    activities: [{ type: "Run", moving_time: time, icu_training_load: load, start_date_local: "2026-11-29T20:00:00" }],
  });
assert(
  afterRun(3600, 55).score < afterRun(1500, 15).score,
  "a long run requires more recovery than a short easy run doesn't",
);
// --- one-off strength day ---
{
  const op = generatePlan(
    parseGoalForm(
      form({
        type: "fitness",
        level: "intermediate",
        day2: "75",
        day3: "60",
        day4: "75",
        day5: "60",
        day6: "150",
        day7: "90",
      }),
      "2026-11-30",
    ),
    "2026-11-30",
  );
  const wk3 = op.weeks[2];
  const key = wk3.sessions.find((x) => isHardId(x.workoutId) && x.date < addDays0(wk3.start, 5));
  key.eventId = 77;
  const keyWas = key.workoutId;
  const nextDay = addDays0(key.date, 1);
  let res = makeStrength(op, key.date, op.weeks[1].start);
  assert(
    !res.error &&
      op.strengthDates[key.date].ride.workoutId === keyWas &&
      !allSessions(op).some((x) => x.date === key.date) &&
      op.pendingDeletes.includes(77),
    "a ride day becomes a strength day: the ride comes off the plan and the calendar",
  );
  const nx = allSessions(op).find((x) => x.date === nextDay);
  assert(!nx || !isHardId(nx.workoutId), "no hard ride the day after the one-off strength day");
  const movedKey = allSessions(op).find((x) => x.adapted === "moved" && x.workoutId === keyWas);
  assert(
    !movedKey || (movedKey.date !== nextDay && movedKey.date >= op.weeks[1].start),
    "the displaced key ride moves to a free easy day when one fits",
  );
  assert(
    makeStrength(op, key.date, op.weeks[1].start).error && makeStrength(op, "2020-01-01", op.weeks[1].start).error,
    "can't do it twice or in the past",
  );
  res = undoStrength(op, key.date, op.weeks[1].start);
  assert(
    !res.error &&
      !op.strengthDates[key.date] &&
      allSessions(op).find((x) => x.date === key.date).workoutId === keyWas &&
      res.text.includes("is back"),
    "undo brings the ride back",
  );
  const rest = [0, 1, 2, 3, 4, 5, 6]
    .map((i) => addDays0(wk3.start, i))
    .find((d) => !allSessions(op).some((x) => x.date === d));
  if (rest) {
    res = makeStrength(op, rest, op.weeks[1].start);
    assert(
      !res.error && op.strengthDates[rest].ride === null && res.text === `Made ${rest} a strength day.`,
      "a rest day can be a strength day too",
    );
  }
  const sp2 = generatePlan(
    parseGoalForm(
      form({
        type: "fitness",
        level: "intermediate",
        day2: "75",
        day3: "60",
        day4: "75",
        day6: "150",
        day7: "90",
        strength: ["1"],
      }),
      "2026-11-30",
    ),
    "2026-11-30",
  );
  assert(
    makeStrength(sp2, sp2.weeks[2].start, sp2.weeks[1].start).error === "That's already a strength day.",
    "a weekly strength day is already one",
  );
  // skipping one weekly strength day this once
  const mon = sp2.weeks[2].start,
    now2 = sp2.weeks[1].start;
  res = skipStrength(sp2, mon, now2);
  assert(
    !res.error && !isWeeklyStrength(sp2, mon) && isWeeklyStrength(sp2, addDays0(mon, 7)) && sp2.strength.includes(1),
    "skipping strength once makes only that date a normal day",
  );
  assert(
    skipStrength(sp2, mon, now2).error &&
      skipStrength(sp2, addDays0(mon, 1), now2).error &&
      skipStrength(sp2, addDays0(mon, -14), now2).error,
    "can't skip twice, a non-strength day, or in the past",
  );
  res = unskipStrength(sp2, mon, now2);
  assert(!res.error && isWeeklyStrength(sp2, mon) && !sp2.strengthOff[mon], "undo makes it a strength day again");
  assert(unskipStrength(sp2, mon, now2).error, "nothing to undo twice");
}
// --- moving the recovery week ---
{
  const mk = () =>
    generatePlan(
      parseGoalForm(
        form({
          type: "fitness",
          level: "intermediate",
          day1: "60",
          day2: "75",
          day3: "60",
          day4: "75",
          day5: "60",
          day6: "150",
          day7: "90",
          strength: ["1", "4"],
        }),
        "2026-11-23",
      ),
      "2026-11-23",
    );
  const op = mk();
  const today = "2026-12-01";
  assert(op.weeks[3].recovery && !op.weeks[4].recovery, "week 4 is the recovery week to start with");
  // marking only: the rides stay exactly as they are
  const before = JSON.stringify(op.weeks.map((w) => w.sessions));
  let res = setRecoveryWeek(op, 5, today, null, { replan: false });
  assert(
    !res.error &&
      op.weeks[4].recovery &&
      !op.weeks[3].recovery &&
      JSON.stringify(op.weeks.map((w) => w.sessions)) === before,
    "marking only moves the recovery flag, not the rides",
  );
  assert(
    res.text.startsWith("Week 5 (2026-12-21 to 2026-12-27) is now the recovery week (rides unchanged") &&
      res.text.includes("Week 4 (2026-12-14 to 2026-12-20) is a normal training week again"),
    "the reply says what moved",
  );
  // re-planned: the lighter rides move with the flag, your skips stay
  const rp2 = mk();
  const w4 = rp2.weeks[3],
    w5 = rp2.weeks[4];
  const load4 = weekLoad(w4),
    load5 = weekLoad(w5);
  const skipped = w5.sessions.find((x) => x.date >= "2026-12-25");
  skipped.status = "skipped";
  const gone = w4.sessions[0];
  gone.eventId = 501;
  res = setRecoveryWeek(rp2, 5, today, 4);
  assert(
    !res.error &&
      w5.recovery &&
      !w4.recovery &&
      weekLoad(w4) > load4 &&
      weekLoad(w5) < load5 &&
      weekLoad(w5) < weekLoad(w4),
    "re-planned: week 4 trains normally, week 5 is the lighter one",
  );
  assert(w5.sessions.find((x) => x.date === skipped.date)?.status === "skipped", "rides you skipped stay skipped");
  assert(
    w4.sessions.some((x) => x.date === gone.date) || rp2.pendingDeletes?.includes(501),
    "a day that loses its ride loses the calendar workout",
  );
  assert(
    setRecoveryWeek(rp2, 5, today).error &&
      setRecoveryWeek(rp2, 1, today).error &&
      setRecoveryWeek(rp2, 99, today).error &&
      setRecoveryWeek(rp2, 6, today, 3).error,
    "refuses: already recovery, week over, no such week, not a recovery week",
  );
  const ctx = planContext(rp2, today, { ftp: 250 });
  assert(
    /week 5: Mon 2026-12-21 to Sun 2026-12-27, \w+, RECOVERY WEEK/.test(ctx) && !/week 4: [^;]*RECOVERY/.test(ctx),
    "the coach sees week numbers with their dates and which are recovery weeks",
  );
}
const rp = generatePlan(
  parseGoalForm(
    form({ type: "fitness", level: "intermediate", day2: "60", day4: "60", day6: "120", day7: "90" }),
    "2026-11-30",
  ),
  "2026-11-30",
);
const firstDone = allSessions(rp)[0];
firstDone.status = "done";
replanFuture(rp, { days: { 3: 75, 5: 60, 6: 150, 7: 90 }, strength: [2] }, "2026-12-07");
const rpS = allSessions(rp);
assert(
  rpS[0] === firstDone &&
    rpS.filter((x) => x.date >= "2026-12-07").every((x) => [3, 5, 6, 7].includes(dow(x.date))) &&
    rp.weeks.length === 12,
  "changing your week rebuilds from today, keeps the past and the plan length",
);

// --- your own changes ---
const mp = generatePlan(
  parseGoalForm(form({ type: "fitness", level: "intermediate", day2: "75", day4: "75", day6: "150" }), "2026-11-30"),
  "2026-11-30",
);
const tue = mp.weeks[1].sessions.find((x) => dow(x.date) === 2);
tue.eventId = 777;
let mr = moveSession(mp, tue.date, addDays0(tue.date, 1), "2026-12-01");
assert(
  !mr.error &&
    tue.date === addDays0("2026-12-08", 1) &&
    mp.pendingDeletes.includes(777) &&
    tue.eventId == null &&
    mp.weeks[1].sessions.includes(tue),
  "move to a rest day: the old day's calendar workout gets deleted",
);
const sat = mp.weeks[1].sessions.find((x) => dow(x.date) === 6);
const satId = sat.workoutId;
mr = moveSession(mp, tue.date, sat.date, "2026-12-01");
assert(
  !mr.error && sat.date === "2026-12-09" && tue.date === "2026-12-12" && mr.text.includes("Swapped"),
  "move onto another ride: they swap days",
);
assert(moveSession(mp, tue.date, "2026-11-01", "2026-12-01").error, "can't move into the past");
mr = setWorkout(mp, sat.date, "vo2-4x4", "2026-12-01");
assert(
  !mr.error && sat.workoutId === "vo2-4x4" && sat.original === satId && sat.synced == null,
  "swap in any library workout",
);
mr = setWorkout(mp, "2026-12-10", "end-60", "2026-12-01");
assert(
  !mr.error && mp.weeks[1].sessions.some((x) => x.date === "2026-12-10" && x.workoutId === "end-60"),
  "add a ride on a rest day",
);
assert(
  !skipSession(mp, "2026-12-10", "2026-12-01").error &&
    mp.weeks[1].sessions.find((x) => x.date === "2026-12-10").status === "skipped",
  "skip",
);
assert(!unskipSession(mp, "2026-12-10", "2026-12-01").error, "bring a skipped ride back");
{
  const ms = mp.weeks[1].sessions.find((x) => x.date === "2026-12-10");
  ms.adapted = "rest-day";
  skipSession(mp, "2026-12-10", "2026-12-01");
  assert(ms.status === "skipped" && ms.adapted !== "rest-day", "your own skip isn't marked as the coach's rest day");
  unskipSession(mp, "2026-12-10", "2026-12-01");
}
const alts = alternatives({ workoutId: "ss-2x20" });
assert(
  alts.similar.length >= 3 &&
    alts.similar.every((x) => x.cat === "sweetspot") &&
    alts.shorter.every((x) => x.duration < workoutById("ss-2x20").duration) &&
    alts.easier.every((x) => x.level < workoutById("ss-2x20").level) &&
    alts.easy.every((x) => ["endurance", "recovery"].includes(x.cat)),
  "alternatives: similar, shorter, easier, easy",
);

// --- privacy policy: public ---
for (const pth of ["/watts-next/privacy", "/intervals-mcp/privacy"]) {
  const pr = await req(pth);
  const ph = await pr.text();
  assert(
    pr.status === 200 &&
      ph.includes("Privacy policy") &&
      ph.includes("Cloudflare") &&
      !ph.includes("Gemini") &&
      ph.includes("Anthropic") &&
      ph.includes('href="mailto:privacy@watts-next.cc"') &&
      ph.includes("Delete my Watts Next data") &&
      ph.includes(
        pth.startsWith("/watts-next")
          ? 'class="brand" href="/watts-next/"'
          : 'class="brand" href="/intervals-mcp/join"',
      ) &&
      ph.includes('href="/intervals-mcp/garmin"') &&
      ph.includes("If you connect Garmin directly"),
    `privacy policy is public at ${pth}`,
  );
}
// --- terms of use: public ---
{
  const tr = await req("/watts-next/terms"),
    th = await tr.text();
  assert(
    tr.status === 200 &&
      th.includes("Terms of use") &&
      th.includes("isn&#39;t a doctor") &&
      th.includes('href="/watts-next/privacy"') &&
      th.includes('class="brand" href="/watts-next/"'),
    "terms of use are public",
  );
}
// --- access: owner only ---
let r = await req("/watts-next");
let html = await r.text();
assert(
  r.status === 200 && html.includes('action="/watts-next/login"') && !html.includes("Workouts</a>"),
  "signed out: sign-in page only",
);
r = await req("/watts-next/workouts");
assert((await r.text()).includes('action="/watts-next/login"'), "workouts need sign-in");
r = await post("/watts-next/settings", { owner: "i1" });
assert(r.status === 401 && store.get("watts:owner") == null, "posts need sign-in");
// --- home-screen app files: public, no private data ---
assert(
  html.includes('rel="manifest" href="/watts-next/manifest.webmanifest"') &&
    html.includes('rel="apple-touch-icon"') &&
    html.includes("apple-mobile-web-app-capable") &&
    html.includes('register("/watts-next/sw.js"'),
  "pages link the manifest, icons and service worker",
);
assert(
  html.includes('property="og:image" content="https://watts-next.cc/watts-next/link-preview.jpg?v=2"') &&
    html.includes('property="og:url" content="https://watts-next.cc/"') &&
    html.includes('property="og:title" content="Watts Next"'),
  "the sign-in page carries the link preview for chats",
);
r = await req("/watts-next/manifest.webmanifest");
const mf = await r.json();
assert(
  r.status === 200 &&
    /manifest\+json/.test(r.headers.get("content-type")) &&
    mf.start_url === "/watts-next/" &&
    mf.scope === "/watts-next/" &&
    mf.display === "standalone" &&
    mf.icons.some((i) => i.sizes === "512x512" && i.purpose === "maskable"),
  "manifest: standalone app scoped to /watts-next",
);
for (const [p, n] of [
  ["icon-192.png", 192],
  ["icon-512.png", 512],
  ["apple-touch-icon.png", 180],
]) {
  r = await req("/watts-next/" + p);
  const b = new Uint8Array(await r.arrayBuffer());
  const dv = new DataView(b.buffer);
  assert(
    r.status === 200 &&
      r.headers.get("content-type") === "image/png" &&
      b[1] === 0x50 &&
      dv.getUint32(16) === n &&
      dv.getUint32(20) === n,
    `${p} is a ${n}px PNG`,
  );
}
r = await req("/watts-next/sw.js");
const sw = await r.text();
assert(
  r.status === 200 &&
    /javascript/.test(r.headers.get("content-type")) &&
    sw.includes('"/watts-next/offline"') &&
    sw.includes('mode === "navigate"'),
  "service worker handles page loads, with an offline fallback",
);
r = await req("/watts-next/offline");
assert(r.status === 200 && (await r.text()).includes("You&#39;re offline"), "offline page");
r = await req("/intervals-mcp/watts-next/manifest.webmanifest");
assert((await r.json()).start_url === "/intervals-mcp/watts-next/", "manifest follows the base path");
r = await post("/watts-next/login", { token: "wrong" });
assert(r.status === 401 && !r.headers.get("set-cookie"), "wrong token is refused");
r = await post("/watts-next/login", { token: "admintok" }, { origin: "https://evil.example" });
assert(r.status === 403, "cross-site sign-in post is refused");
r = await post("/watts-next/login", { token: "admintok" });
const sc = r.headers.get("set-cookie") || "";
assert(
  r.status === 303 && /watts_sid=[a-f0-9]{48}; Path=\/watts-next;.*HttpOnly; Secure; SameSite=Lax/.test(sc),
  "sign-in sets an HttpOnly session cookie scoped to /watts-next",
);
assert(
  [...store.keys()].some((k) => k.startsWith("watts:sid:") && !k.includes(sc.slice(10, 58))),
  "KV keeps only the session hash",
);
cookie = sc.split(";")[0];

// --- home + legacy owner by default ---
html = await (await req("/watts-next")).text();
assert(
  html.includes("Hi, Naidze") && html.includes("FTP 230 W") && html.includes('href="/watts-next/plan/new"'),
  "home without a plan: name, FTP and a link to set a goal",
);
assert(
  calls.some((c) => c.key === "ownerkey" && c.url.endsWith("/sport-settings")),
  "without a pick, the original setup's key is used",
);

// --- library ---
html = await (await req("/watts-next/workouts")).text();
assert((html.match(/class="wk[ "]/g) || []).length === WORKOUTS.length, "library lists every workout");
assert(
  html.indexOf("a[data-chip]") > html.indexOf('id="wkgrid"') && html.includes("wn-list"),
  "library: another type changes the list in place",
);
html = await (await req("/watts-next/workouts?c=vo2max")).text();
assert(
  (html.match(/class="wk[ "]/g) || []).length === WORKOUTS.filter((w) => w.cat === "vo2max").length &&
    html.includes('aria-current="page">VO2max'),
  "category filter",
);
html = await (await req("/watts-next/workouts?c=threshold&d=short")).text();
assert(
  (html.match(/class="wk[ "]/g) || []).length ===
    WORKOUTS.filter((w) => w.cat === "threshold" && w.duration < 50 * 60).length &&
    html.includes('aria-current="page">Under 50 min'),
  "length filter combines with type",
);
html = await (await req("/watts-next/workouts?c=sweetspot&q=2x20")).text();
{
  const shown = (html.match(/<a data-q="[^"]*" class="wk[ "]/g) || []).length;
  const want = WORKOUTS.filter((w) => w.cat === "sweetspot" && /2×20/.test(w.name)).length;
  assert(
    want > 0 &&
      shown === want &&
      html.includes('name="q" value="2x20"') &&
      html.includes("c=threshold&amp;q=2x20") &&
      html.includes('name="c" value="sweetspot"'),
    "search: 2x20 finds the 2×20 cards, chips and form keep both filters",
  );
}
html = await (await req("/watts-next/workouts?q=zzzz")).text();
assert(
  !/<a data-q="[^"]*" class="wk/.test(html) &&
    html.includes("Nothing matches \u201czzzz\u201d") &&
    html.includes(">0 workouts<"),
  "search with no match says so",
);
html = await (await req("/watts-next/workouts?d=long&s=run")).text();
assert(
  /<summary class="on">75-120 min<\/summary>/.test(html) && /aria-current="page">(<svg.*?<\/svg>)?Running/.test(html),
  "the length menu shows the picked length, the switch the sport",
);
html = await (await req("/watts-next/workouts/ss-2x20")).text();
assert(
  html.includes("<svg") && html.includes("207 W") && html.includes('name="date"') && html.includes('value="20'),
  "workout page: graph in watts and a date to send",
);
r = await req("/watts-next/workouts/nope");
assert(r.status === 404, "unknown workout 404");

// --- send to Intervals.icu ---
r = await post("/watts-next/workouts/ss-2x20/send", { date: "2026-11-30" });
assert(
  r.status === 303 && r.headers.get("location") === "/watts-next/workouts/ss-2x20?sent=2026-11-30",
  "send redirects back with a confirmation",
);
const sent = calls.findLast((c) => c.url.includes("/events/bulk?upsert=true"));
const ev = JSON.parse(sent.init.body)[0];
assert(
  ev.external_id === "watts-2026-11-30-ss-2x20" &&
    ev.start_date_local === "2026-11-30T00:00:00" &&
    ev.description.includes("Main set 2x"),
  "upserts a planned workout with a stable external id",
);
r = await post("/watts-next/workouts/ss-2x20/send", { date: "tomorrow" });
assert(r.status === 502 && (await r.text()).includes("Pick a date"), "bad date is refused");
html = await (await req("/watts-next/workouts/ss-2x20?sent=2026-11-30")).text();
assert(html.includes("Added to your Intervals.icu calendar on Mon 30 Nov"), "confirmation message");

// --- settings: pick the member account ---
html = await (await req("/watts-next/settings")).text();
assert(
  html.includes('value="owner" selected') && html.includes('value="i1"'),
  "settings lists the original setup and members",
);
r = await post("/watts-next/settings", { owner: "i9" });
assert(r.headers.get("location").endsWith("err=1") && store.get("watts:owner") == null, "unknown member refused");
r = await post("/watts-next/settings", { owner: "i1" });
assert(r.headers.get("location").endsWith("saved=1") && store.get("watts:owner") === "i1", "member picked");
html = await (await req("/watts-next/workouts/ss-2x20")).text();
assert(html.includes("at 225 W") && html.includes("<dt>TSS"), "FTP now comes from the picked member's account");
// --- settings: change FTP (written to the Intervals.icu Ride settings) ---
html = await (await req("/watts-next/settings")).text();
assert(
  html.includes('id="ftp"') &&
    html.includes('name="ftp"') &&
    html.includes('value="250"') &&
    html.includes("Now 250 W in Intervals.icu."),
  "settings has an FTP field with the current FTP",
);
r = await post("/watts-next/thresholds", { back: "settings", ftp: "262" });
const ftpPut = calls.find((c) => c.url.endsWith("/sport-settings/11") && c.init.method === "PUT");
assert(
  r.headers.get("location") === "/watts-next/settings?thr=ftp#ftp" &&
    ftpPut &&
    JSON.parse(ftpPut.init.body).ftp === 262 &&
    store.get("watts:athlete") == null,
  "saving FTP writes the Ride settings and comes back to Settings",
);
html = await (await req("/watts-next/settings?thr=ftp")).text();
assert(html.includes("Saved. Intervals.icu now has"), "Settings confirms the new FTP");
r = await post("/watts-next/thresholds", { back: "settings", ftp: "9999" });
assert(r.headers.get("location") === "/watts-next/settings", "an FTP out of range changes nothing");

// --- plan pages ---
r = await req("/watts-next/plan");
assert(
  r.status === 303 && r.headers.get("location") === "/watts-next/plan/new",
  "no plan yet: /plan goes to the goal form",
);
html = await (await req("/watts-next/plan/new")).text();
assert(
  html.includes('name="type" value="event" checked') &&
    html.includes('name="day6"') &&
    html.includes('<option value="120" selected="">'),
  "goal form with sensible default days",
);
assert(
  html.includes('name="strength" value="1" checked') && html.includes('name="strength" value="4" checked'),
  "strength days default to Monday and Thursday",
);
r = await post("/watts-next/plan", { type: "event", date: "2026-12-02", name: "Too soon", day2: "60", day4: "60" });
assert(r.status === 400 && (await r.text()).includes("weeks away"), "form errors are shown");
r = await post("/watts-next/plan", {
  type: "event",
  date: new Date(Date.now() + 240 * 864e5).toISOString().slice(0, 10),
  name: "Too far",
  day2: "60",
  day4: "60",
});
assert(r.status === 400 && (await r.text()).includes("too far away"), "an event past the longest plan is refused");
assert(
  /<input id="ed"[^>]* max="\d{4}-\d\d-\d\d"/.test(html) && html.includes("up to 24 weeks long, so the latest date"),
  "the goal form says how far ahead the event can be",
);
const nBulk = calls.filter((c) => c.url.includes("/events/bulk")).length;
// The web pages run on the real date: the event ~22 weeks from now (a Sunday; 24 weeks is the longest plan), so the plan keeps 20+ weeks.
const webEv = (() => {
  const t = new Date(Date.now() + 150 * 864e5);
  t.setUTCDate(t.getUTCDate() + ((7 - t.getUTCDay()) % 7));
  return t.toISOString().slice(0, 10);
})();
r = await post("/watts-next/plan", { ...evForm, date: webEv });
assert(r.status === 303 && r.headers.get("location") === "/watts-next/?made=1", "plan created");
let stored = JSON.parse(store.get("watts:plan"));
const bulk = calls.filter((c) => c.url.includes("/events/bulk"));
assert(bulk.length === nBulk + 1, "one bulk call to sync");
const evs = JSON.parse(bulk.at(-1).init.body);
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Vilnius" }).format(new Date());
const horizon = new Date(Date.parse(today + "T12:00:00Z") + 13 * 864e5).toISOString().slice(0, 10);
assert(
  evs.length > 0 &&
    evs.every(
      (e) =>
        e.external_id === "watts-plan-" + e.start_date_local.slice(0, 10) && e.start_date_local.slice(0, 10) <= horizon,
    ),
  "syncs the next 14 days with one external id per day",
);
assert(
  evs.every((e) => e.description.includes("- ") && e.category === "WORKOUT"),
  "synced workouts carry their steps",
);
assert(
  allSessions(stored).filter((s) => s.eventId != null).length === evs.length && stored.syncedThrough === horizon,
  "event ids and sync window are saved",
);
html = await (await req("/watts-next/?made=1")).text();
assert(
  html.includes("Your plan is ready") && html.includes("Fondo") && /class="goalrow"[^]*Week \d+ of \d+/.test(html),
  "home shows the goal and the week",
);
assert(
  (html.split('class="wbars"')[1].split("</div>")[0].match(/<a /g) || []).length === 7,
  "home shows this week day by day",
);
html = await (await req("/watts-next/plan")).text();
assert((html.match(/class="wkrow"/g) || []).length === stored.weeks.length, "plan page lists every week");
assert(
  html.includes("Taper") &&
    html.includes("Peak") &&
    (html.match(/<i class="ph-/g) || []).length === stored.weeks.length &&
    />Race</.test(html) &&
    html.includes("to go") &&
    html.includes("Taper starts"),
  "plan page shows a bar per week in phase colours and the race outlook",
);

// re-plan: old future workouts on days the new plan doesn't use are deleted
const oldIds = allSessions(stored)
  .filter((s) => s.eventId != null)
  .map((s) => s.date);
r = await post("/watts-next/plan", { type: "fitness", level: "beginner", day1: "60", day5: "90" });
const dels = calls.filter((c) => c.init.method === "DELETE").length;
assert(
  r.status === 303 && dels === oldIds.length,
  "new plan removes the old plan's upcoming workouts on days it doesn't use",
);
stored = JSON.parse(store.get("watts:plan"));
assert(stored.goal.type === "fitness" && stored.weeks.length === 12, "new plan saved");
r = await post("/watts-next/plan/sync", {});
assert(r.headers.get("location") === "/watts-next/?synced=1", "sync now");
r = await post("/watts-next/plan/end", {});
assert(
  r.status === 303 && store.get("watts:plan") == null && calls.filter((c) => c.init.method === "DELETE").length > dels,
  "end plan deletes it and its upcoming workouts",
);

// --- change your week ---
r = await post("/watts-next/plan", {
  type: "fitness",
  level: "intermediate",
  day2: "60",
  day4: "60",
  day6: "120",
  day7: "90",
  strength: "1",
});
html = await (await req("/watts-next/plan/week")).text();
assert(
  html.includes('name="strength" value="1" checked') && html.includes('name="day6"'),
  "week form shows current days and strength days",
);
r = await req("/watts-next/plan/week", {
  method: "POST",
  body: form({ day3: "75", day5: "60", day6: "150", strength: ["2", "4"] }),
  headers: { origin: O },
});
let wp = JSON.parse(store.get("watts:plan"));
assert(
  r.headers.get("location").startsWith("/watts-next/plan?") &&
    JSON.stringify(wp.strength) === "[2,4]" &&
    wp.days[3] === 75 &&
    !wp.days[2],
  "change your week saves days and strength days",
);
html = await (await req("/watts-next/plan?week=1")).text();
assert(
  html.includes("Plan updated for your new week") &&
    html.includes('<li class="strength') &&
    html.includes(">Strength training</a>"),
  "plan page confirms and lists strength days",
);
{
  const wkHtml = html
    .split('<details class="wkrow"')
    .slice(1)
    .find(
      (x) =>
        x.split("</details>")[0].includes('<li class="strength') && x.split("</details>")[0].includes("st-planned"),
    );
  const order = [...wkHtml.split("</details>")[0].matchAll(/href="[^"]*\/day\/(\d{4}-\d{2}-\d{2})"/g)].map((m) => m[1]);
  assert(
    order.length > 2 && order.every((d, k) => k === 0 || d >= order[k - 1]),
    "strength days are their own rows, in date order with the rides",
  );
  const full = html.split('<details class="wkrow"').slice(2, 3)[0].split("</details>")[0];
  assert(
    (full.match(/<li/g) || []).length >= 7 && full.includes('<li class="restday') && full.includes("Rest day"),
    "a full week shows all 7 days, rest days included",
  );
}
r = await post("/watts-next/plan/week", { day3: "60" });
assert(r.status === 400, "week form needs 2 riding days");
await post("/watts-next/plan/end", {});

// --- day page, put on plan, progress ---
r = await post("/watts-next/plan", {
  type: "fitness",
  level: "intermediate",
  day1: "60",
  day2: "60",
  day3: "60",
  day4: "60",
  day5: "60",
  day6: "120",
  day7: "90",
});
let dp = JSON.parse(store.get("watts:plan"));
const tdy = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Vilnius" }).format(new Date());
const fut = allSessions(dp).filter((x) => x.date >= tdy && x.eventId != null);
html = await (await req("/watts-next/day/" + fut[0].date)).text();
assert(
  html.includes("Move to") && html.includes("Similar") && html.includes("Skip this ride"),
  "day page offers move, swap and skip",
);
const restDay = (() => {
  for (let i = 0; i < 14; i++) {
    const d = addDays0(tdy, i);
    if (!allSessions(dp).some((x) => x.date === d) && dp.weeks.some((w) => d >= w.start && d <= addDays0(w.start, 6)))
      return d;
  }
  return null;
})();
const nDel = calls.filter((c) => c.init.method === "DELETE").length;
if (restDay) {
  r = await post("/watts-next/day/" + fut[0].date, { action: "move", to: restDay });
  dp = JSON.parse(store.get("watts:plan"));
  assert(
    r.headers.get("location").startsWith("/watts-next/day/" + restDay) &&
      allSessions(dp).some((x) => x.date === restDay) &&
      calls.filter((c) => c.init.method === "DELETE").length === nDel + 1,
    "moving to a rest day deletes the old calendar workout and sends the new one",
  );
}
const target = allSessions(dp).find((x) => x.date > tdy && x.status === "planned");
r = await post("/watts-next/plan/put", { action: "set", workout: "th-2x20", date: target.date });
dp = JSON.parse(store.get("watts:plan"));
assert(
  allSessions(dp).find((x) => x.date === target.date).workoutId === "th-2x20" &&
    JSON.parse(calls.findLast((c) => c.url.includes("/events/bulk")).init.body).some(
      (e) => e.name === "Threshold 2×20",
    ),
  "put a library workout on the plan and sync it",
);
html = await (await req("/watts-next/workouts/th-2x20?for=" + target.date)).text();
assert(
  html.includes("Put on my plan") && html.includes(`value="${target.date}"`),
  "workout page offers putting it on the plan",
);
r = await post("/watts-next/day/" + target.date, { action: "skip" });
dp = JSON.parse(store.get("watts:plan"));
assert(allSessions(dp).find((x) => x.date === target.date).status === "skipped", "skip from the day page");
{
  const sd = allSessions(dp).find((x) => x.date > tdy && x.status === "planned" && x.eventId != null);
  html = await (await req("/watts-next/day/" + sd.date)).text();
  assert(
    html.includes('value="strength"') &&
      html.includes("Strength instead") &&
      html.includes("Mobility instead") &&
      html.includes("Add mobility after this ride"),
    "day page offers making it a strength day",
  );
  const nDel2 = calls.filter((c) => c.init.method === "DELETE").length;
  r = await post("/watts-next/day/" + sd.date, { action: "strength" });
  dp = JSON.parse(store.get("watts:plan"));
  assert(
    r.status === 303 &&
      dp.strengthDates[sd.date] &&
      !allSessions(dp).some((x) => x.date === sd.date) &&
      calls.filter((c) => c.init.method === "DELETE").length === nDel2 + 1 &&
      dp.log[0].text.startsWith("Made " + sd.date),
    "making it a strength day removes the ride from Intervals.icu and logs it",
  );
  html = await (await req("/watts-next/day/" + sd.date)).text();
  assert(
    html.includes("<h1>Strength day</h1>") &&
      html.includes("Your strength session instead of") &&
      html.includes('value="unstrength"'),
    "the strength day page offers undo",
  );
  html = await (await req("/watts-next/plan")).text();
  assert(html.includes(">Strength training</a>"), "the plan page lists the one-off strength day");
  r = await post("/watts-next/day/" + sd.date, { action: "unstrength" });
  dp = JSON.parse(store.get("watts:plan"));
  assert(
    !dp.strengthDates[sd.date] && allSessions(dp).some((x) => x.date === sd.date && x.status === "planned"),
    "undo from the day page brings the ride back",
  );
}
// Mobility instead, on a plan day: the workout is off, not missed, and comes back with one tap.
{
  const { mobilityInstead, undoMobility, fillGym } = await import("../src/watts/strength/gymplan.js"),
    { gymOn } = await import("../src/watts/strength/gym.js"),
    { notDue } = await import("../src/watts/plan/adapt.js");
  const p = JSON.parse(store.get("watts:plan")),
    s = allSessions(p).find((x) => x.date > tdy && x.status === "planned"),
    was = JSON.stringify(gymOn(p, s.date));
  if (!gymOn(p, s.date).length) {
    let r = mobilityInstead(p, s.date, tdy, []);
    const on = gymOn(p, s.date);
    assert(
      !r.error &&
        s.status === "skipped" &&
        notDue(s) &&
        on.length === 1 &&
        on[0].s.kind === "mobility" &&
        on[0].e.min >= 20 &&
        r.text.includes(on[0].s.n),
      "mobility instead: the workout is off without counting as missed, a session is on",
    );
    fillGym(p, tdy);
    assert(
      gymOn(p, s.date).some((x) => x.s.id === on[0].s.id) && mobilityInstead(p, s.date, tdy, []).error,
      "it stays on the next sync, and there's nothing left to change",
    );
    r = undoMobility(p, s.date, tdy);
    assert(
      !r.error && s.status === "planned" && !s.instead && JSON.stringify(gymOn(p, s.date)) === was,
      "Undo brings the workout back and takes the mobility session off",
    );
    mobilityInstead(p, s.date, tdy, []);
    p.gym[s.date][0].done = { min: 30, sets: 1, of: 1 };
    undoMobility(p, s.date, tdy);
    assert(gymOn(p, s.date).length === 1, "a mobility session already done stays");
  } else assert(false, "mobility instead: the test's plan day already has a session");
  const keep = store.get("watts:plan"),
    q = JSON.parse(keep);
  let now = allSessions(q).find((x) => x.date === tdy);
  if (now?.status !== "planned") {
    // Nothing open today in this plan: the next workout is today's.
    for (const wk of q.weeks) wk.sessions = wk.sessions.filter((x) => x.date !== tdy);
    now = allSessions(q).find((x) => x.date > tdy && x.status === "planned");
    now.date = tdy;
    // In the week that holds today, or, before the plan starts, its week starts today.
    const from = q.weeks.find((wk) => wk.sessions.includes(now)),
      into = q.weeks.find((wk) => wk.start <= tdy && (Date.parse(tdy) - Date.parse(wk.start)) / 864e5 < 7);
    if (into) ((from.sessions = from.sessions.filter((x) => x !== now)), into.sessions.push(now));
    else ((from.start = tdy), (q.start = tdy));
    delete q.strengthDates;
    delete q.gym;
    store.set("watts:plan", JSON.stringify(q));
  }
  {
    html = await (await req("/watts-next/")).text();
    assert(html.includes('aria-label="Mobility instead"'), "Today offers mobility instead");
    await post("/watts-next/day/" + tdy, { action: "mobility", back: "today" });
    html = await (await req("/watts-next/")).text();
    assert(
      /Mobility day/.test(html) &&
        html.includes(`instead of ${workoutById(now.workoutId).name}`) &&
        html.includes("comes back.") &&
        !html.includes("You&#39;re taking today off"),
      "Today is a mobility day, with the way back",
    );
    await post("/watts-next/day/" + tdy, { action: "unskip", back: "today" });
    assert(
      allSessions(JSON.parse(store.get("watts:plan"))).find((x) => x.date === tdy).status === "planned",
      "and back again",
    );
  }
  store.set("watts:plan", keep);
}
// Another sport instead, on a plan day.
{
  const { sportInstead, canSwitchSport } = await import("../src/watts/plan/manage.js");
  const p = JSON.parse(store.get("watts:plan")),
    wk = (s) => workoutById(s.workoutId),
    all = allSessions(p).filter((x) => x.date > tdy && canSwitchSport(x) && !x.original);
  for (const role of ["quality", "endurance", "long"]) {
    const s = all.find((x) => x.role === role && wk(x).sport !== "run");
    if (!s) continue;
    const was = s.workoutId,
      r = sportInstead(p, s.date, "run", tdy);
    assert(
      !r.error && wk(s).sport === "run" && (s.role === "quality") === (role === "quality"),
      `a run instead of a ${role} ride`,
    );
    assert(
      sportInstead(p, s.date, "run", tdy).error && !sportInstead(p, s.date, "ride", tdy).error && s.workoutId === was,
      "and the ride back again",
    );
  }
  const s = all.find((x) => wk(x).sport !== "run");
  html = await (await req("/watts-next/day/" + s.date)).text();
  assert(
    html.includes('name="action" value="run"') &&
      html.includes("Run instead") &&
      /class="eyebrow"><svg class="sport" data-sport="ride"/.test(html),
    "the day page offers a run instead and shows the ride's sign",
  );
  const keep = store.get("watts:plan");
  r = await post("/watts-next/day/" + s.date, { action: "run", back: "today" });
  dp = JSON.parse(store.get("watts:plan"));
  assert(
    r.headers.get("location").endsWith("/watts-next/") &&
      wk(allSessions(dp).find((x) => x.date === s.date)).sport === "run",
    "the button puts the run on the plan",
  );
  html = await (await req("/watts-next/day/" + s.date)).text();
  assert(
    html.includes("Ride instead") &&
      html.includes("Mobility instead") &&
      html.includes("Add mobility after this run") &&
      html.includes("s=mobility&amp;for=" + s.date),
    "a run offers both replacement and same-day mobility",
  );
  store.set("watts:plan", keep);
  dp = JSON.parse(keep);
}
// ---------- the strength and mobility library ----------
{
  const { MOVES } = await import("../src/watts/figure/poses.ts");
  const { build, bounds, jointsAt, poseAt } = await import("../src/watts/figure/body.ts");
  const { finer } = await import("../src/watts/figure/real/finer.js");
  const { EXERCISES, KITS, exerciseById, hasKit } = await import("../src/watts/strength/exercises.js");
  const G2 = await import("../src/watts/strength/gym.js");
  const ids = EXERCISES.map((x) => x.id);
  assert(
    new Set(ids).size === ids.length &&
      ids.every((id) => MOVES[id]) &&
      Object.keys(MOVES).every((id) => ids.includes(id)),
    "gym: every exercise has its 3D movement, and every movement its exercise",
  );
  const colors = new Proxy({}, { get: () => [0.5, 0.5, 0.5] });
  const finite = (v) =>
    typeof v === "number"
      ? Number.isFinite(v)
      : v && typeof v === "object"
        ? (ArrayBuffer.isView(v) || Array.isArray(v) ? Array.from(v) : Object.values(v)).every(finite)
        : true;
  assert(
    ids.every(
      (id) =>
        finite(bounds(MOVES[id])) &&
        [0, 0.25, 0.5, 0.9].every((ph) =>
          finite(build(MOVES[id], ph, colors, 0.5, { muscles: false, woman: ph > 0.4 })),
        ),
    ),
    "gym: every movement can be drawn, man and woman, all the way round",
  );
  // The movement itself: 60 moments of every round.
  const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const odd = [];
  // A foot that lands somewhere else on the floor gets there through the air.
  const slides = Object.keys(MOVES)
    .filter((id) => MOVES[id].step)
    .filter((id) => {
      const x = MOVES[id],
        n = x.fr.length,
        up = (s, i, u) => jointsAt(x, (i + u) / n)[s].ankle;
      return x.fr.some((_, i) =>
        ["near", "far"].some((s) => {
          const a = up(s, i, 0),
            b = up(s, i, 1),
            far = Math.hypot(a[0] - b[0], a[2] - b[2]);
          return (
            far > 10 &&
            !(x.walk && b[0] < a[0]) &&
            Math.max(...Array.from({ length: 20 }, (_, k) => up(s, i, k / 20)[1])) < Math.max(a[1], b[1]) + 4
          );
        }),
      );
    });
  assert(!slides.length, `gym: feet step instead of sliding (${slides.join(", ")})`);
  // Shins, ankles and toes stay out of what a move stands on: its back and front edge, and the top (2 cm in is still the skin).
  const TOPS = { bench: [-82, -42, 37.5], box: [8, 56, 26] };
  const inside = ids
    .filter((id) => TOPS[MOVES[id].prop])
    .filter((id) =>
      Array.from({ length: 60 }, (_, i) => jointsAt(MOVES[id], i / 60)).some((j) =>
        [j.near, j.far].some(({ ankle: [x, y], knee, a }) => {
          const [from, to, top] = TOPS[MOVES[id].prop],
            g = ((a - 20) * Math.PI) / 180;
          return [
            [x, y],
            [x + 14 * Math.cos(g), y - 14 * Math.sin(g)],
            ...[0.2, 0.4, 0.6].map((k) => [x + (knee[0] - x) * k, y + (knee[1] - y) * k]),
          ].some(([px, py]) => px > from + 2 && px < to - 2 && py < top - 2);
        }),
      ),
    );
  assert(!inside.length, `gym: no foot or shin goes into a bench or a box (${inside.join(", ")})`);
  for (const id of ids) {
    const x = MOVES[id],
      J = Array.from({ length: 60 }, (_, i) => jointsAt(x, i / 60));
    for (const s of ["near", "far"]) {
      const reach = J.map((j) => gap(j[s].wrist, j[s].shoulder));
      const keys = x.fr.map((_, i) => {
        const j = jointsAt(x, i / x.fr.length);
        return gap(j[s].wrist, j[s].shoulder);
      });
      if (Math.min(...reach) < Math.min(...keys) - 6) odd.push(`${id}: ${s} arm folds on the way`);
      if (!x.axis && J.some((j) => j[s].elbow[1] < 0 || j[s].knee[1] < 0))
        odd.push(`${id}: ${s} side goes through the floor`);
      for (const [k, end] of [
        ["elbow", "wrist"],
        ["knee", "ankle"],
      ]) {
        const step = (part) => Math.max(...J.map((j, i) => gap(j[s][part], J[(i + 1) % 60][s][part])));
        if (step(k) > 4.4 && step(k) > 1.8 * Math.max(step(end), step("shoulder"), step("hip")))
          odd.push(`${id}: ${s} ${k} snaps`);
      }
    }
  }
  assert(!odd.length, `gym: no arm folds through the body, no joint snaps or sinks into the floor (${odd.join(", ")})`);
  const opening = Array.from({ length: 31 }, (_, i) => jointsAt(MOVES.openrot, i / 60));
  assert(
    opening.every((j) => gap(j.far.wrist, opening[0].far.wrist) < 3) &&
      opening[30].near.wrist[1] > opening[30].near.shoulder[1] + 40 &&
      opening[30].near.shoulder[1] > opening[30].far.shoulder[1],
    "gym: the open-up rotation keeps one hand on the floor and turns the raised arm's shoulder up",
  );
  assert(
    EXERCISES.every((x) => x.n && x.cue.length >= 2 && x.why),
    "gym: every exercise says how and why",
  );
  const slots = G2.GYM.flatMap((s) => s.x.flatMap(([o]) => o));
  assert(
    slots.every((id) => exerciseById(id)) && new Set(G2.GYM.map((s) => s.id)).size === G2.GYM.length,
    "gym: sessions only use exercises from the library",
  );
  // Every mix of the equipment sessions choose by; the roller is only ever needed, never chosen.
  const chosen = KITS.filter((k) => k !== "roller"),
    kits = Array.from({ length: 2 ** chosen.length }, (_, m) => chosen.filter((_, i) => m & (1 << i)));
  assert(
    kits.every((k) =>
      G2.GYM.every((s) => {
        const it = G2.gymItems(s, k);
        return (
          it.length >= 3 &&
          it.every((i) => hasKit(i.x, [...k, ...(s.needs || [])])) &&
          new Set(it.map((i) => i.x.id)).size === it.length
        );
      }),
    ),
    "gym: with any equipment a session keeps at least three exercises, no repeats, nothing the rider lacks",
  );
  const mins = (kind) => G2.GYM.filter((s) => s.kind === kind).map((s) => G2.gymMinutes(s, G2.gymItems(s, KITS)));
  assert(
    mins("mobility").some((m) => m >= 25 && m <= 35) &&
      mins("mobility").some((m) => m >= 55 && m <= 65) &&
      mins("mobility").some((m) => m <= 12),
    "gym: mobility comes short, for half an hour and for an hour",
  );
  const inGym = new Set(G2.GYM.flatMap((s) => G2.gymItems(s, KITS).map((i) => i.x.id))),
    added =
      "frontsquat walklunge boxjump legpress legext sumo kbswing legcurl nordic crunch situp russian pallof abwheel hangleg copenhagen benchpress dips curl triext latraise latpull cablerow facepull farmer burpee pullup chinup".split(
        " ",
      );
  assert(
    added.every((id) => inGym.has(id)),
    `gym: every one of the newer exercises is in a ready-made session (${added.filter((id) => !inGym.has(id)).join(", ")})`,
  );
  assert(
    G2.gymItems(G2.gymById("s-pull"), ["pullbar"])[0].x.id === "pullup" &&
      G2.gymItems(G2.gymById("s-pull"), [])[0].instead?.id === "pullup",
    "gym: pull-ups with a bar, something else without one",
  );
  // Foam rolling: the body goes twice as far as the roller, and nobody is told they have no use for it.
  const rolls = EXERCISES.filter((x) => x.area === "roll"),
    rolling = G2.GYM.filter((s) => s.cat === "roll");
  assert(
    rolls.length === 12 &&
      rolls.every((x) => x.mob && x.kit.join() === "roller" && MOVES[x.id].fr.every((p) => p.o)) &&
      rolls.every((x) => rolling.some((s) => s.x.some(([o]) => o.includes(x.id)))),
    "gym: every rolling move has a roller and a session",
  );
  assert(
    rolls
      .filter((x) => MOVES[x.id].roll)
      .every((x) => {
        const [a, b] = MOVES[x.id].fr,
          went = (p) => (x.id === "rollshin" ? p.f[0] : p.h[0]) + (p.z || 0);
        return x.hold && Math.abs(went(a) - went(b) - 2 * (a.o[0] - b.o[0] + a.o[1] - b.o[1])) < 1e-6;
      }),
    "gym: the body rolls over the roller without slipping, and it's counted in seconds",
  );
  // The hands stay where they are on the floor while the body goes over them.
  assert(
    ["rollcalf", "rollham", "rollglute", "rollshin"].every((id) => {
      const [a, b] = MOVES[id].fr,
        at = (p) => String(p.H || [p.W, p.W2]);
      return at(a) === at(b) && finer({ id }, 0, 0).point;
    }),
    "figure: planted hands on the roller moves don't slide or turn",
  );
  assert(
    rolling.length === 8 &&
      rolling.every(
        (s) =>
          G2.gymItems(s, []).every((i) => !i.instead || i.instead.id === "couch") &&
          G2.lacks(s, []) === "foam roller" &&
          !G2.lacks(s, ["roller"]),
      ),
    "gym: a rolling session stays one without the roller ticked, and says it's needed",
  );
  assert(
    /lower back/.test(G2.mobilityHow(G2.gymItems(rolling[0], []))) &&
      !/Roll/.test(G2.mobilityHow(G2.gymItems(G2.gymById("m-hips"), []))),
    "gym: how to roll is only on the rolling sessions",
  );
  // Gym ball and medicine ball.
  const onBall = EXERCISES.filter((x) => x.kit.includes("gymball") || x.kit.includes("medball")),
    ballOnes = G2.GYM.filter((s) => s.needs?.some((k) => k !== "roller"));
  assert(
    onBall.length === 20 &&
      onBall.every((x) => MOVES[x.id].fr.every((p) => p.o || p.b)) &&
      onBall.every((x) => ballOnes.some((s) => s.x.some(([o]) => o.includes(x.id)))),
    "gym: every ball exercise has its ball and a session",
  );
  // The dead bug with a ball: the free arm goes straight back past the head, not round the side.
  for (const [ph, i] of [
    [0.25, "far"],
    [0.75, "near"],
  ])
    for (let k = -0.2; k <= 0.2; k += 0.02) {
      const w = jointsAt(MOVES.balldead, ph + k)[i].wrist;
      assert(Math.abs(w[2]) < 20, `figure: the free arm swings straight back (${i}, ${w[2].toFixed(0)})`);
    }
  // The inchworm on the ball: the hands stay where they are, the hips go up and the ball comes in.
  {
    const fr = MOVES.ballinch.fr,
      a = fr[0],
      top = poseAt(MOVES.ballinch, 0.5);
    assert(
      fr.every((p) => String([p.H, p.H2]) === String([a.H, a.H])) && top.h[1] < a.h[1] - 30 && top.o[0] > a.o[0] + 30,
      "figure: the inchworm on the ball goes up and down on planted hands",
    );
    assert(
      fr.every((p, i) => !i || Math.abs(p.t - fr[i - 1].t) < 40),
      "figure: the trunk never jumps on the way up",
    );
  }
  assert(
    ballOnes.length === 6 &&
      ballOnes.every((s) => G2.gymItems(s, []).length === s.x.length && G2.gymItems(s, []).every((i) => !i.instead)) &&
      G2.lacks(G2.gymById("s-two-balls"), ["gymball"]) === "medicine ball",
    "gym: a ball session stays one without the ball ticked, and says what's missing",
  );
  assert(
    G2.gymItems(G2.gymById("s-core-gym"), ["gymball"])[0].x.id === "ballroll" &&
      G2.gymItems(G2.gymById("s-hams"), ["gymball"]).some((i) => i.x.id === "ballcurl") &&
      G2.gymItems(G2.gymById("s-swing"), ["medball"]).some((i) => i.x.id === "mbslam"),
    "gym: other sessions use the ball the rider has",
  );
  assert(
    ["ballstir", "mbslam", "mbtwist"].every((id) => {
      const a = poseAt(MOVES[id], 0.9999),
        b = poseAt(MOVES[id], 0);
      return gap([...a.h, 0], [...b.h, 0]) < 0.1;
    }) && MOVES.mbslam.fr.every((p) => p.b[1] <= 160.001),
    "figure: a flowing movement joins up, the ball never under the floor",
  );
  const heavy = G2.gymById("s-heavy"),
    swapped = G2.gymItems(heavy, ["dumbbells"]);
  assert(
    swapped[0].instead && G2.gymItems(heavy, KITS).every((i) => !i.instead),
    "gym: says what was swapped for the equipment",
  );
  assert(
    G2.gymItems(
      heavy,
      [],
      swapped.map((i) => i.x.id),
    )
      .map((i) => i.x.id)
      .join() === swapped.map((i) => i.x.id).join(),
    "gym: a planned session keeps the exercises it was put there with",
  );

  // The pages.
  let h = await (await req("/watts-next/workouts?s=strength")).text();
  assert(
    h.includes("Strong legs") &&
      h.includes("no equipment needed") &&
      h.includes("/figure.js?v=") &&
      h.includes(">Mobility<"),
    "gym: the strength library, bodyweight until the rider says what they have",
  );
  h = await (await req("/watts-next/workouts")).text();
  assert(
    h.includes(">Strength<") && !h.includes("/figure.js"),
    "gym: the ride library links to it and doesn't load the 3D athlete",
  );
  h = await (await req("/watts-next/workouts/exercises?s=mobility")).text();
  assert(
    h.includes(">Moves <") &&
      h.includes("Foam rolling") &&
      (h.split('id="bodyask"')[0].match(/<canvas data-still=/g) || []).length === EXERCISES.filter((x) => x.mob).length,
    "gym: the stretches",
  );
  h = await (await req("/watts-next/workouts/exercise/goblet")).text();
  assert(
    h.includes("<h1>Goblet squat</h1>") && h.includes("data-stage=") && h.includes("Hold the weight close"),
    "gym: an exercise page",
  );
  {
    // Back from an item goes to its list as it was left (All stays All), not to the item's own type.
    const pageOf = async (p) => (await req("/watts-next" + p)).text(),
      key = (l) => `"wn-list:"+"/watts-next"+":${l}"`;
    for (const [list, item, l] of [
      [
        "/workouts?s=strength",
        "/workouts/session/" + G2.GYM.find((x) => x.kind === "strength").id,
        "strength-sessions",
      ],
      ["/workouts/exercises?s=strength", "/workouts/exercise/goblet", "strength-exercises"],
      ["/workouts", "/workouts/" + WORKOUTS[0].id, "ride"],
    ]) {
      const a = await pageOf(list),
        b = await pageOf(item);
      assert(
        a.includes(`sessionStorage.setItem(${key(l)}`) &&
          b.includes(`sessionStorage.getItem(${key(l)})`) &&
          b.includes('id="lback"'),
        `library: back keeps the filter (${l})`,
      );
    }
  }
  assert(
    (await req("/watts-next/workouts/exercise/nope")).status === 404 &&
      (await req("/watts-next/workouts/session/nope")).status === 404,
    "gym: unknown ones aren't found",
  );
  const fig = await worker.fetch(new Request("https://x.dev/watts-next/figure.js"), env, {});
  assert(
    fig.status === 200 &&
      /javascript/.test(fig.headers.get("content-type")) &&
      /immutable/.test(fig.headers.get("cache-control")),
    "gym: the 3D athlete's script, kept by the browser",
  );

  // The realistic athlete's files, served by Cloudflare from public/ (scripts/athlete/README.md).
  const { readdirSync, statSync, readFileSync: readF } = await import("node:fs"),
    dirA = new URL("../public/watts-next/athlete/", import.meta.url);
  const bare = ["man", "woman"].flatMap((w) =>
    ids.filter((id) => !existsSync(new URL(`stills/${w}/${id}.webp`, dirA))).map((id) => `${w}/${id}`),
  );
  assert(
    !bare.length,
    `gym: every exercise has its picture, man and woman; make them with scripts/athlete/stills.mjs (${bare.join(", ")})`,
  );
  assert(
    ["man", "woman"].every((w) => readdirSync(new URL(`stills/${w}/`, dirA)).length === ids.length),
    "gym: no pictures of exercises that are gone",
  );
  const files = [
    "athlete.js",
    "licence.txt",
    "woman-hair.webp",
    ...["man", "woman"].flatMap((w) => [
      `${w}.bin.gz`,
      ...["body", "head"].flatMap((p) => ["", "-muscles", "-relief", "-shine"].map((f) => `${w}-${p}${f}.webp`)),
    ]),
  ];
  assert(
    files.every((f) => existsSync(new URL(f, dirA)) && statSync(new URL(f, dirA)).size < 1e6),
    "gym: the realistic athlete's files are there, and small",
  );
  assert(
    /athlete\//.test(await fig.clone().text()) &&
      /watts-next\/athlete\/\*/.test(readF(new URL("../public/_headers", import.meta.url), "utf8")) &&
      /\[assets\]\s*directory = "\.\/public"/.test(readF(new URL("../wrangler.toml", import.meta.url), "utf8")),
    "gym: the figure's script finds them, and browsers keep them",
  );

  // Equipment: saved once, not written again when it's the same.
  const kitForm = async (kit, back = "/workouts?s=strength") => {
    const f = new URLSearchParams([...kit.map((k) => ["kit", k]), ["back", back]]);
    return req("/watts-next/workouts/kit", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", origin: O },
      body: f,
    });
  };
  r = await kitForm(["dumbbells", "spaceship"]);
  assert(r.status === 303 && store.get("watts:kit") === '["dumbbells"]', "gym: equipment is saved, only what we know");
  let kitPuts = 0;
  let unwatch = D1.saves(env.USERS, (k) => {
    if (k === "watts:kit") kitPuts++;
  });
  await kitForm(["dumbbells"]);
  await req("/watts-next/workouts?s=strength");
  unwatch();
  assert(kitPuts === 0, "gym: the same equipment again writes nothing");
  assert(
    !/^(https?:)?\/\//.test(
      (await kitForm(["dumbbells"], "//evil.example")).headers.get("location").replace(/^https:\/\/x\.dev\//, "/"),
    ),
    "gym: saving equipment never leaves the app",
  );

  // On a day.
  const load = () => JSON.parse(store.get("watts:plan")),
    sent = () => calls.filter((c) => c.url.includes("/events/bulk")).flatMap((c) => JSON.parse(c.init.body)),
    dels = () => calls.filter((c) => c.init?.method === "DELETE").map((c) => +c.url.split("/").pop());
  let gp = load();
  const day = allSessions(gp).find((x) => x.date > tdy && x.status === "planned" && x.eventId != null).date;
  const rides = () => allSessions(load()).filter((x) => x.date === day && x.status === "planned").length;
  r = await post(`/watts-next/workouts/session/${G2.GYM.find((s) => s.kind === "mobility").id}/put`, { date: day });
  gp = load();
  assert(
    r.status === 303 &&
      gp.gym[day].length === 1 &&
      rides() === 1 &&
      !gp.strengthDates?.[day] &&
      sent().at(-1).external_id === "watts-mobility-" + day &&
      sent().at(-1).type === "Workout",
    "gym: mobility goes beside the ride",
  );
  r = await post("/watts-next/workouts/session/s-heavy/put", { date: day });
  gp = load();
  const ev = sent().findLast((e) => e.external_id === "watts-gym-" + day);
  assert(
    gp.gym[day].length === 2 &&
      gp.strengthDates[day] &&
      rides() === 0 &&
      ev.type === "WeightTraining" &&
      /Goblet squat: 4 × 5, rest 2:30 min/.test(ev.description),
    "gym: a strength session makes it a strength day and goes to the calendar with its exercises",
  );
  h = await (await req("/watts-next/day/" + day)).text();
  assert(h.includes("Strong legs") && h.includes('value="ungym"'), "gym: the day page shows both");
  const n0 = sent().length;
  await post("/watts-next/plan/sync", {});
  assert(
    sent()
      .slice(n0)
      .every((e) => !/watts-(gym|mobility)/.test(e.external_id)),
    "gym: Sync now doesn't send them again",
  );
  const strengthEv = gp.gym[day].find((e) => e.id === "s-heavy").ev;
  await post("/watts-next/day/" + day, { action: "unstrength" });
  gp = load();
  assert(
    gp.gym[day].length === 1 && rides() === 1 && dels().includes(strengthEv),
    "gym: undoing the strength day takes the session off the calendar too, mobility stays",
  );
  await post("/watts-next/day/" + day, { action: "ungym", id: gp.gym[day][0].id });
  assert(!load().gym && rides() === 1, "gym: taking mobility off leaves the ride");

  // Intervals.icu down: kept on the plan, sent by the next sync.
  const f0 = globalThis.fetch;
  globalThis.fetch = async (u, i) =>
    String(u).includes("/events/bulk") ? new Response("down", { status: 503 }) : f0(u, i);
  r = await post("/watts-next/workouts/session/s-heavy/put", { date: day });
  globalThis.fetch = f0;
  assert(
    /Sync%20now/.test(r.headers.get("location")) && load().gym[day][0].ev == null,
    "gym: Intervals.icu down, the day keeps the session and says so",
  );
  await post("/watts-next/plan/sync", {});
  assert(
    load().gym[day][0].ev != null && sent().some((e) => e.external_id === "watts-gym-" + day),
    "gym: Sync now sends it then",
  );

  // A new plan keeps it; the coach is told whose session it is.
  const np = generatePlan(
    parseGoalForm(form({ type: "ftp", level: "beginner", day2: "60", day4: "60", day6: "120" }), tdy),
    tdy,
  );
  G2.carryGym(np, load(), tdy);
  assert(
    np.gym[day][0].id === "s-heavy" && !allSessions(np).some((x) => x.date === day && x.status === "planned"),
    "gym: a new plan keeps the sessions ahead",
  );
  assert(
    G2.strengthWhose(np, day).includes("Strong legs") &&
      G2.strengthWhose(np, addDays0(day, 1)) === "with the rider's own coach",
    "gym: other strength days are still the rider's own coach's",
  );
  r = await post("/watts-next/workouts/session/s-heavy/put", { date: "2020-01-01" });
  assert(r.status !== 303 && (await r.text()).includes("Pick today or a later day"), "gym: not on a past day");
  await post("/watts-next/day/" + day, { action: "unstrength" });

  // Sessions of the rider's own.
  const saveMine = (def) => post("/watts-next/workouts/build", { def: JSON.stringify(def) }),
    mine = () => JSON.parse(store.get("watts:gym") || "[]");
  h = await (await req("/watts-next/workouts/build")).text();
  assert(
    h.includes("New session") && h.includes('data-x="goblet"') && h.includes('id="bodyask"'),
    "own: the builder, with man or woman asked while it's not chosen",
  );
  h = await (await req("/watts-next/workouts/build/s-heavy")).text();
  assert(
    h.includes("Copied from Strong legs") && /"own":\[\{"id":"goblet"/.test(h),
    "own: a copy of a library session starts with the rider's equipment",
  );
  assert((await req("/watts-next/workouts/build/nope")).status === 404, "own: nothing to copy");
  r = await saveMine({ kind: "strength", n: "", own: [{ id: "plank" }] });
  assert(
    r.status === 400 && (await r.text()).includes("Give your session a name") && !store.has("watts:gym"),
    "own: needs a name",
  );
  r = await saveMine({
    kind: "strength",
    n: "</script><b>Legs",
    own: [
      { id: "goblet", sets: 99, reps: 8, rest: -4, note: "20 kg" },
      { id: "spaceship" },
      { n: "Ankle pulls", side: true, sets: 2, reps: 12, rest: 30 },
    ],
  });
  const mid = mine()[0].id;
  assert(
    r.status === 303 &&
      r.headers.get("location").includes(mid) &&
      mine()[0].own.length === 2 &&
      mine()[0].own[0].sets === 10 &&
      mine()[0].own[0].rest === 0,
    "own: saved, with what makes no sense put right",
  );
  h =
    (await (await req("/watts-next/workouts/session/" + mid)).text()) +
    (await (await req("/watts-next/workouts/build/" + mid)).text());
  assert(
    !h.includes("<b>Legs") && h.includes("Ankle pulls") && h.includes("20 kg") && h.includes("/delete"),
    "own: its page and its builder, the name only as text",
  );
  h = await (await req("/watts-next/workouts?s=strength&c=own")).text();
  assert(h.includes(mid) && !h.includes("session/s-heavy"), "own: under Yours");
  await post(`/watts-next/workouts/session/${mid}/put`, { date: day });
  assert(
    load().gym[day][0].own.n.includes("Legs") &&
      /Ankle pulls: 2 × 12 each side/.test(sent().at(-1).description) &&
      sent().at(-1).description.includes("(20 kg)"),
    "own: on a day and on the calendar, notes too",
  );
  const n1 = sent().length;
  await saveMine({ id: mid, kind: "mobility", n: "Legs", own: [{ id: "goblet", sets: 4, reps: 8, rest: 60 }] });
  assert(
    mine().length === 1 &&
      mine()[0].kind === "strength" &&
      load().gym[day][0].own.n === "Legs" &&
      sent().length === n1 + 1 &&
      sent().at(-1).name.includes("Legs"),
    "own: a change reaches the day and the calendar, its kind stays",
  );
  const puts = [];
  unwatch = D1.saves(env.USERS, (k) => puts.push(k));
  await saveMine({ id: mid, kind: "strength", n: "Legs", own: [{ id: "goblet", sets: 4, reps: 8, rest: 60 }] });
  unwatch();
  assert(!puts.includes("watts:gym") && !puts.includes("watts:plan"), "own: saved unchanged writes nothing");
  await post(`/watts-next/workouts/session/${mid}/delete`, {});
  assert(
    !mine().length &&
      load().gym[day][0].own.n === "Legs" &&
      (await req("/watts-next/workouts/session/" + mid)).status === 200,
    "own: deleted from the list, the day keeps it",
  );
  await post("/watts-next/day/" + day, { action: "unstrength" });
  await saveMine({ kind: "physio", n: "Knee", own: [{ n: "Wall slides", hold: true, reps: 40 }] });
  const pid = mine()[0].id;
  await post("/watts-next/workouts/session/m-hips/put", { date: day });
  await post(`/watts-next/workouts/session/${pid}/put`, { date: day });
  assert(
    rides() === 1 && load().gym[day].length >= 1 && sent().at(-1).external_id === "watts-physio-" + day,
    "own: physio goes beside the ride, with its own place on the calendar",
  );
  await post("/watts-next/day/" + day, { action: "ungym", id: pid });
  assert(!(load().gym?.[day] || []).some((e) => e.id === pid) && rides() === 1, "own: physio comes off again");
  for (const e of load().gym?.[day] || []) await post("/watts-next/day/" + day, { action: "ungym", id: e.id });
  await post(`/watts-next/workouts/session/${pid}/delete`, {});

  // The follow-along screen.
  h = await (await req("/watts-next/workouts/session/s-whole/go")).text();
  const fd = JSON.parse(h.match(/id="f-data">(.*?)<\/script>/s)[1]),
    fjs = h.match(/<script>\s*(\(function \(\) \{\s+var D = .*?)<\/script>/s)[1];
  assert(
    fd.x.length > 3 && fd.x.every((x) => x.id && x.sets > 0 && x.reps > 0) && fd.date === tdy && fd.save,
    "follow: every exercise with its sets",
  );
  new Function(fjs);
  assert(
    /id="f-awake"/.test(h) && fjs.includes('wakeLock.request("screen")') && fjs.includes("awake: true"),
    "follow: keeps the screen on unless switched off",
  );
  assert(
    !/classList\.toggle\("muscles"/.test(await (await req("/figure.js")).text()),
    "figure: the look never borrows the muscle list's styles",
  );
  const fin = (id, f) => post(`/watts-next/workouts/session/${id}/done`, f),
    before = allSessions(load())
      .filter((x) => x.date === tdy)
      .map((x) => x.status)
      .join(),
    nf = sent().length;
  assert(
    (await fin("s-whole", { date: addDays0(tdy, 1), min: 30, sets: 17, of: 17 })).status === 400 &&
      (await fin("s-whole", { date: "2020-01-01", min: 30, sets: 17, of: 17 })).status === 400 &&
      !load().gym?.[tdy],
    "follow: only for today (or just past midnight)",
  );
  r = await fin("s-whole", { date: tdy, min: 31, sets: 99, of: 17, rpe: 7 });
  const fe = load().gym[tdy].find((e) => e.id === "s-whole");
  assert(
    r.status === 200 &&
      (await r.json()).to === "/watts-next/" &&
      JSON.stringify(fe.done) === '{"min":31,"sets":17,"of":17,"rpe":7}',
    "follow: done, with minutes, sets and effort",
  );
  assert(
    allSessions(load())
      .filter((x) => x.date === tdy)
      .map((x) => x.status)
      .join() === before && !load().strengthDates?.[tdy],
    "follow: an extra session leaves the day's ride alone",
  );
  await post("/watts-next/plan/sync", {});
  assert(
    sent()
      .slice(nf)
      .every((e) => !/watts-gym/.test(e.external_id)),
    "follow: what's already done isn't sent as planned",
  );
  h = await (await req("/watts-next/")).text();
  assert(h.includes("effort 7/10") && !h.includes("s-whole/go"), "follow: Today shows it done, nothing left to start");
  assert(G2.strengthWhose(load(), tdy).includes("17 of 17 sets in 31 min, effort 7/10"), "follow: the coach knows");
  await fin("s-whole", { date: tdy, min: 12, sets: 5, of: 17, rpe: "" });
  assert(
    load().gym[tdy].length === 1 && load().gym[tdy][0].done.sets === 5 && !("rpe" in load().gym[tdy][0].done),
    "follow: done again replaces it",
  );
  await post("/watts-next/day/" + tdy, { action: "ungym", id: "s-whole" });

  // Weights: logged while following, remembered per exercise, sent to Intervals.icu.
  {
    const GL = await import("../src/watts/strength/gymlog.ts"),
      { exerciseById: ex } = await import("../src/watts/strength/exercises.ts"),
      kv = () => JSON.parse(store.get("watts:weights") || "{}");
    const past = (d, kg, reps, t = 8, e) => ({
        d: addDays0(tdy, -d),
        t,
        s: reps.map((r) => [r, kg]),
        ...(e ? { e } : {}),
      }),
      next = (id, reps, list, physio) => GL.nextWeight(ex(id), reps, list, tdy, physio);
    assert(
      next("goblet", 8, undefined).kg === 0 && next("goblet", 8, undefined).text === "",
      "weights: nothing to say the first time",
    );
    assert(next("backsquat", 5, [past(4, 60, [5, 5, 5], 5, 7)]).kg === 62.5, "weights: every rep done goes up a step");
    assert(
      next("backsquat", 5, [past(4, 60, [5, 5, 4], 5)]).kg === 60 &&
        next("backsquat", 5, [past(4, 60, [5, 5, 5], 5, 9)]).kg === 60,
      "weights: a missed rep or a very hard session stays",
    );
    assert(
      next("goblet", 8, [past(4, 12.5, [8, 8, 8])]).kg === 12.5 &&
        next("goblet", 8, [past(4, 12.5, [8, 8, 8]), past(8, 12.5, [8, 8, 8])]).kg === 15,
      "weights: a big step only after two good sessions",
    );
    assert(next("backsquat", 12, [past(4, 60, [5, 5, 5], 5)]).kg === 50, "weights: more reps, less weight");
    assert(
      next("backsquat", 5, [past(50, 60, [5, 5, 5], 5)]).kg === 52.5 &&
        next("backsquat", 5, [past(35, 60, [5, 5, 5], 5)]).kg === 60,
      "weights: lighter after weeks off, never up",
    );
    assert(
      next("backsquat", 5, [past(4, 60, [5, 5, 5], 5)], true).kg === 60,
      "weights: physio exercises only show last time",
    );
    const it = G2.gymItems(G2.gymById("s-whole"), ["dumbbells"]),
      S0 = G2.gymById("s-whole");
    assert(
      GL.cleanLog(S0, it, "nope").length === 0 && GL.cleanLog(S0, it, '[[99,[[1,1]]],[0,"x"]]').length === 0,
      "weights: rubbish is dropped",
    );
    const cl = GL.cleanLog(
      S0,
      it,
      JSON.stringify([
        [
          0,
          [
            [8, 20],
            [8, 9999],
            [0, -5],
            [8, 20],
          ],
        ],
        [5, [[10, 30]]],
      ]),
    );
    assert(
      cl[0].id === "goblet" && JSON.stringify(cl[0].s) === "[[8,20],[8,500],[1,0]]" && cl[1].s[0][1] === 0,
      "weights: out of range is put right, and a floor exercise has none",
    );

    await post("/watts-next/workouts/kit", { kit: "dumbbells" });
    const at = Date.now(),
      from = at - 40 * 60e3,
      log = JSON.stringify([
        [
          0,
          [
            [8, 20],
            [8, 20],
            [8, 20],
          ],
        ],
        [
          1,
          [
            [8, 22.5],
            [8, 22.5],
            [6, 22.5],
          ],
        ],
        [
          4,
          [
            [8, 0],
            [8, 0],
          ],
        ],
      ]);
    r = await fin("s-whole", { date: tdy, min: 38, sets: 8, of: 17, rpe: 7, log, from, at });
    const d1 = load().gym[tdy].find((e) => e.id === "s-whole").done;
    assert(
      r.status === 200 &&
        d1.log.length === 3 &&
        d1.from === from &&
        d1.at === at &&
        kv().goblet[0].s[0][1] === 20 &&
        kv().goblet[0].e === 7,
      "weights: kept on the day and per exercise",
    );
    h = await (await req("/watts-next/workouts/session/s-whole/go")).text();
    const f2 = JSON.parse(h.match(/id="f-data">(.*?)<\/script>/s)[1]);
    assert(
      f2.x[0].load === 1 && f2.x[5].load === 0 && f2.last[0].text.includes("Last time") && f2.last[0].kg >= 20,
      "weights: next time starts from last time",
    );
    assert(
      (await (await req("/watts-next/workouts/exercise/goblet")).text()).includes("Your last times"),
      "weights: the exercise page has the history",
    );
    assert(G2.strengthWhose(load(), tdy).includes("Goblet squat 3 × 8 · 20"), "weights: the coach knows them");

    // Onto the watch's recording: the same time, on Intervals.icu, without another app's sets.
    const real = globalThis.fetch,
      puts = [];
    let status = 200;
    globalThis.fetch = async (u, o) => (
      puts.push([String(u), o.method, JSON.parse(o.body)]),
      new Response(status === 200 ? '{"id":"i77"}' : "no", { status })
    );
    try {
      const act = (x = {}) => ({
        id: "i55",
        type: "WeightTraining",
        source: "GARMIN_CONNECT",
        start_date: new Date(from - 60e3).toISOString(),
        elapsed_time: 41 * 60,
        ...x,
      });
      let p = load();
      await GL.sendSets(
        { apiKey: "k" },
        p,
        [
          act({ start_date: new Date(from - 5 * 3600e3).toISOString() }),
          act({ source: "STRAVA" }),
          act({ type: "Ride" }),
          act({ id: "g12" }),
        ],
        tdy,
      );
      assert(!puts.length && !p.gym[tdy][0].done.sent, "sets: not onto another session, a Strava one or a ride");
      await GL.sendSets({ apiKey: "k" }, p, [act()], tdy);
      const b = puts[0]?.[2].strength.exercises;
      assert(
        puts.length === 1 &&
          puts[0][0].endsWith("/activity/i55") &&
          puts[0][1] === "PUT" &&
          Object.keys(puts[0][2]).join() === "strength" &&
          p.gym[tdy][0].done.sent === "i55",
        "sets: onto the watch's recording, nothing else changed there",
      );
      assert(
        b[0].measure === "weight_reps" &&
          b[0].sets[0].kg === 20 &&
          b[0].sets[0].reps === 8 &&
          !b[0].implements &&
          b[0].muscles.includes("quads") &&
          b[1].implements === 2 &&
          b[2].measure === "reps" &&
          b[2].per_side,
        "sets: in Intervals.icu's words",
      );
      await GL.sendSets({ apiKey: "k" }, p, [act()], tdy);
      assert(puts.length === 1, "sets: sent once");
      p = load();
      await GL.sendSets({ apiKey: "k" }, p, [act({ strength: { exercises: [{ name: "Bench" }] } })], tdy);
      assert(puts.length === 1 && p.gym[tdy][0].done.kept, "sets: another app's sets stay");
      p = load();
      status = 500;
      for (let i = 0; i < 6; i++) await GL.sendSets({ apiKey: "k" }, p, [act()], tdy);
      assert(puts.length === 5 && !p.gym[tdy][0].done.sent, "sets: gives up after four tries");
      status = 200;
      p = load();
      const e = p.gym[tdy][0];
      assert(
        !GL.canRecord({ ...p, extras: { [tdy]: [{ kind: "gym" }] } }, tdy, S0, e, tdy) &&
          GL.canRecord({ ...p, extras: {} }, tdy, S0, e, tdy),
        "sets: a session of its own only when nothing was recorded that day",
      );
      await GL.recordGym({ apiKey: "k" }, S0, e, tdy, "UTC");
      const m = puts.at(-1);
      assert(
        m[0].endsWith("/activities/manual") &&
          m[2].start_date_local === new Date(from).toISOString().slice(0, 19) &&
          m[2].strength.exercises.length === 3 &&
          e.done.sent === "i77",
        "sets: added as a session of its own",
      );
    } finally {
      globalThis.fetch = real;
    }
    await post("/watts-next/day/" + tdy, { action: "ungym", id: "s-whole" });
    store.delete("watts:weights");
    await post("/watts-next/workouts/kit", {});
  }

  // Strength and mobility in the plan.
  {
    const GP = await import("../src/watts/strength/gymplan.ts"),
      AD = await import("../src/watts/plan/adapt.ts");
    const evDay = addDays0(tdy, 83),
      mk = (extra = {}) => {
        const p = generatePlan(
          parseGoalForm(
            form({
              type: "event",
              date: evDay,
              focus: "endurance",
              level: "intermediate",
              day2: "60",
              day3: "60",
              day4: "45",
              day6: "150",
              day7: "90",
              strength: ["1", "4"],
            }),
            tdy,
          ),
          tdy,
        );
        p.gymAuto = { days: [1, 4], mob: 30, fresh: true, kit: ["dumbbells"], from: tdy, ...extra };
        return p;
      };
    let p = mk();
    const rides0 = JSON.stringify(p.weeks);
    GP.fillGym(p, tdy);
    const once = JSON.stringify(p),
      all = () => Object.entries(p.gym || {}).flatMap(([d, l]) => l.map((e) => ({ d, ...e })));
    GP.fillGym(p, tdy);
    assert(
      JSON.stringify(p) === once && JSON.stringify(p.weeks) === rides0,
      "gymplan: filling again changes nothing, and never a ride",
    );
    const strong = all().filter((e) => e.id.startsWith("s-")),
      wk = (d) => p.weeks.find((w) => d >= w.start && d <= addDays0(w.start, 6));
    assert(
      strong.length > 15 && strong.every((e) => [1, 4].includes(((new Date(e.d + "T12:00Z").getUTCDay() + 6) % 7) + 1)),
      "gymplan: strength only on its days",
    );
    assert(
      strong.some((e) => e.id === "s-learn") &&
        strong.filter((e) => wk(e.d).phase === "build" && !wk(e.d).recovery).some((e) => /heavy/.test(e.id)),
      "gymplan: light weeks first, heavy in the build",
    );
    assert(
      strong
        .filter((e) => wk(e.d).phase === "peak" || wk(e.d).phase === "taper")
        .every((e) => /keep|core/.test(e.id)) && strong.every((e) => e.d < addDays0(evDay, -2)),
      "gymplan: only holding on near the event, nothing in the last two days",
    );
    const mob = all().filter((e) => e.id.startsWith("m-")),
      rideAt = (d) => allSessions(p).find((x) => x.date === d);
    assert(
      mob.length > 15 &&
        mob.every((e) => !(rideAt(e.d) && AD.isHard(rideAt(e.d))) && !AD.isStrengthDay(p, e.d)) &&
        p.weeks.every((w) => mob.filter((e) => wk(e.d) === w).length <= 2),
      "gymplan: half an hour of mobility at most twice a week, not on hard or strength days",
    );
    // Whatever weekday it starts on, neither another sync nor the next days add mobility to that week.
    for (let i = 0; i < 7; i++)
      for (const mobMin of [10, 30, 60]) {
        const t = addDays0("2026-12-21", i),
          q = generatePlan(
            parseGoalForm(
              form({
                type: "event",
                date: addDays0(t, 83),
                focus: "endurance",
                level: "intermediate",
                day2: "60",
                day3: "60",
                day4: "45",
                day6: "150",
                day7: "90",
                strength: ["1", "4"],
              }),
              t,
            ),
            t,
          );
        q.gymAuto = { days: [1, 4], mob: mobMin, fresh: true, kit: ["dumbbells"], from: t };
        const week = () =>
          JSON.stringify(
            Object.entries(q.gym || {})
              .filter(([d, l]) => d <= "2026-12-27" && l.some((e) => e.id.startsWith("m-")))
              .map(([d]) => d)
              .sort(),
          );
        GP.fillGym(q, t);
        const first = JSON.stringify(q),
          days = week();
        assert(days !== "[]", `gymplan: mobility in the first week (${mobMin} min from ${t})`);
        GP.fillGym(q, t);
        assert(JSON.stringify(q) === first, `gymplan: a second sync changes nothing (${mobMin} min from ${t})`);
        for (let d = t; d <= "2026-12-27"; d = addDays0(d, 1)) GP.fillGym(q, d);
        assert(week() === days, `gymplan: the next days add no mobility (${mobMin} min from ${t})`);
      }
    // One day the coach's, one Watts Next's.
    p = mk({ days: [4], mob: 0, fresh: false });
    GP.fillGym(p, tdy);
    assert(
      all().length > 6 && all().every((e) => new Date(e.d + "T12:00Z").getUTCDay() === 4),
      "gymplan: the coach's day stays empty",
    );
    // What the rider put there, did or took off stays that way.
    const [a, b, c] = all().map((e) => e.d);
    G2.putGym(p, G2.gymById("s-hotel"), G2.gymItems(G2.gymById("s-hotel"), []), a, tdy);
    G2.takeGymOff(p, b, p.gym[b][0].id, tdy);
    G2.finishGym(p, G2.gymById(p.gym[c][0].id), [], c, { min: 30, sets: 5, of: 9, rpe: 6 });
    const did = p.gym[c][0].id;
    GP.fillGym(p, tdy);
    assert(
      p.gym[a][0].id === "s-hotel" && !p.gym[b] && p.gym[c][0].id === did && p.gym[c][0].done,
      "gymplan: the rider's own choice stays",
    );
    // Readiness: today's session gets light, then goes; tomorrow's doesn't change.
    p = mk({ mob: 0, fresh: false });
    const sd2 = [0, 1, 2, 3, 4, 5, 6].map((i) => addDays0(tdy, i)).find((d) => AD.isWeeklyStrength(p, d));
    GP.fillGym(p, sd2);
    const full = p.gym[sd2][0].id;
    p.readiness = { date: sd2, band: "ease" };
    GP.fillGym(p, sd2);
    assert(p.gym[sd2][0].id === "s-core-10", "gymplan: a tired day gets ten minutes of core");
    p.readiness.band = "rest";
    GP.fillGym(p, sd2);
    assert(!p.gym[sd2] && !AD.isStrengthDay(p, sd2), "gymplan: a day to rest has no strength");
    p.readiness.band = "go";
    GP.fillGym(p, sd2);
    assert(p.gym[sd2][0].id === full && AD.isStrengthDay(p, sd2), "gymplan: and it comes back when you're fine");
    // Switched off: everything it put ahead goes, off the calendar too.
    p.gym[sd2][0].ev = 77;
    delete p.gymAuto;
    GP.fillGym(p, sd2);
    assert(!p.gym && p.pendingDeletes.includes(77), "gymplan: switched off, its sessions go");

    // The page.
    const was = store.get("watts:plan"),
      kept = store.get("watts:kit"),
      pl = load();
    if (!pl.strength?.length) store.set("watts:plan", JSON.stringify({ ...pl, strength: [1] }));
    const keep = store.get("watts:plan"),
      wd = load().strength[0];
    h = await (await req("/watts-next/plan/strength")).text();
    assert(
      wd && h.includes(`name="who${wd}" value="coach" checked`) && !h.includes('value="app" checked'),
      "gymplan: every strength day starts as the coach's",
    );
    r = await post("/watts-next/plan/strength", { mob: "0", kit: "dumbbells" });
    assert(r.status === 303 && store.get("watts:plan") === keep, "gymplan: saved with nothing chosen writes no plan");
    const n2 = sent().length;
    r = await post("/watts-next/plan/strength", { ["who" + wd]: "app", mob: "10", kit: "dumbbells" });
    let q = load();
    const out = sent().slice(n2),
      last = addDays0(tdy, 13);
    assert(
      r.headers.get("location").endsWith("/plan?gym=1") &&
        JSON.stringify(q.gymAuto.days) === JSON.stringify([wd]) &&
        Object.values(q.gym)
          .flat()
          .every((e) => e.auto),
      "gymplan: saved, the plan has its sessions",
    );
    assert(
      out.length > 1 &&
        out.every((e) => e.start_date_local.slice(0, 10) <= last) &&
        Object.keys(q.gym).some((d) => d > last),
      "gymplan: two weeks of them on the calendar",
    );
    assert(
      calls
        .filter((c) => c.url.includes("/events/bulk"))
        .at(-1)
        .init.body.includes("watts-mobility-"),
      "gymplan: sent in one request",
    );
    h = await (await req("/watts-next/plan?gym=1")).text();
    assert(h.includes("mobrow") && h.includes("Strength and mobility saved"), "gymplan: the weeks show them");
    await post("/watts-next/workouts/kit", { kit: "band" });
    assert(
      load().gymAuto.kit.join() === "band" &&
        !Object.values(load().gym)
          .flat()
          .some((e) => e.x.includes("goblet")),
      "gymplan: other equipment, other exercises",
    );
    const fresh2 = generatePlan(
      parseGoalForm(
        form({ type: "ftp", level: "beginner", day2: "60", day4: "60", day6: "120", strength: String(wd) }),
        tdy,
      ),
      tdy,
    );
    G2.carryGym(fresh2, load(), tdy);
    GP.carryAuto(fresh2, load());
    GP.fillGym(fresh2, tdy);
    assert(
      fresh2.gymAuto.days.includes(wd) &&
        Object.values(fresh2.gym)
          .flat()
          .every((e) => e.auto) &&
        !Object.keys(fresh2.strengthDates || {}).length,
      "gymplan: a new plan keeps the choice and plans its own",
    );
    store.set("watts:plan", was);
    kept == null ? store.delete("watts:kit") : store.set("watts:kit", kept);
  }

  // Man or woman: a setting.
  h = await (await req("/watts-next/workouts/exercise/goblet")).text();
  assert(
    /id="bodyask"[\s\S]*name="body" value="man"[\s\S]*<div hidden[\s\S]*name="look" value="glow"/.test(h),
    "figure: asked once, man or woman and then the look",
  );
  await post("/watts-next/settings/figure", { body: "robot" });
  assert(!store.has("watts:figure"), "figure: only man or woman");
  await post("/watts-next/settings/figure", { body: "woman" });
  h = await (await req("/watts-next/workouts/exercise/goblet")).text();
  assert(h.includes('WN_BODY="woman"') && !h.includes('id="bodyask"'), "figure: chosen once, not asked again");
  h = await (await req("/watts-next/settings")).text();
  assert(h.includes("3D athlete") && /value="woman" aria-pressed="true"/.test(h), "figure: changed in Settings");
  // The look: a setting too, on every page with the athlete.
  assert(
    h.includes('window.WN_LOOK=""') && /value="athlete" aria-pressed="true"/.test(h) && !h.includes('id="bodyask"'),
    "figure: no look chosen yet is Athlete",
  );
  await post("/watts-next/settings/figure", { look: "robot" });
  assert(!store.has("watts:look"), "figure: only looks there are");
  r = await post("/watts-next/settings/figure", { look: "muscles", ask: "1", first: "1" });
  assert(
    r.status === 204 && store.get("watts:look") === "muscles",
    "figure: a look kept in a browser becomes the setting",
  );
  await post("/watts-next/settings/figure", { look: "glow" });
  await post("/watts-next/settings/figure", { look: "muscles", ask: "1", first: "1" });
  assert(
    store.get("watts:look") === "glow" && store.get("watts:figure") === "woman",
    "figure: but never replaces a chosen one",
  );
  h = await (await req("/watts-next/settings")).text();
  assert(/value="glow" aria-pressed="true"/.test(h) && h.includes(", glow<"), "figure: the look in Settings");
  for (const p of ["/exercise/goblet", "/session/s-core", "/session/s-core/go"]) {
    h = await (await req("/watts-next/workouts" + p)).text();
    assert(
      h.includes('window.WN_LOOK="glow"') && h.includes('data-look="glow"'),
      `figure: the look and its buttons on ${p}`,
    );
  }
  assert(
    ["man", "woman"].every((w) =>
      ["muscles", "glow"].every((l) =>
        existsSync(new URL(`../public/watts-next/athlete/looks/${w}-${l}.webp`, import.meta.url)),
      ),
    ),
    "figure: a picture of each look",
  );
  store.delete("watts:look");
  store.delete("watts:figure");
  store.delete("watts:kit");
}
r = await post("/watts-next/day/2020-01-01", { action: "skip" });
assert(r.headers.get("location").includes("err="), "can't change the past");
MOCKW = Array.from({ length: 20 }, (_, i) => ({ id: addDays0(tdy, i - 19), ctl: 40 + i, atl: 45 + (i % 5) }));
html = await (await req("/watts-next/progress")).text();
assert(
  html.includes("Fitness is rising") &&
    html.includes('aria-label="Fitness and fatigue"') &&
    html.includes('aria-label="Planned and actual weekly load"'),
  "progress page with fitness chart and weekly load",
);
{
  const hv = [...html.matchAll(/class="hov" data-pts="([^"]*)"/g)].map((m) =>
    JSON.parse(
      m[1]
        .replace(/&quot;/g, '"')
        .replace(/&amp;/g, "&")
        .replace(/&#39;/g, "'")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">"),
    ),
  );
  // The chart starts two weeks before the plan's Monday, so it has 14 points plus one per day of this week (20 days mocked).
  const n = Math.min(20, 14 + (((new Date(tdy + "T12:00:00Z").getUTCDay() + 6) % 7) + 1));
  assert(
    hv.length === 3 &&
      hv[0].length === n &&
      hv[0][n - 1].r.map((r) => r[0]).join() === "Fitness (CTL),Fatigue (ATL),Form" &&
      hv[0][n - 1].r[0][1] === "59" &&
      hv[1][0].r[0][0] === "Planned" &&
      html.includes('querySelectorAll(".hov")'),
    "progress charts carry their values for the hover tooltip",
  );
}
{
  // Weight: weigh-ins over 90 days even on a young plan, carried-over repeats dropped, trend + W/kg.
  assert(!html.includes('id="weight"'), "no weight row without weigh-ins");
  MOCKW = [
    { id: addDays0(tdy, -80), weight: 80, bodyFat: 20 },
    { id: addDays0(tdy, -40), weight: 79, bodyFat: 19.5 },
    { id: addDays0(tdy, -39), weight: 79 },
    { id: addDays0(tdy, -10), weight: 78.4, bodyFat: 19 },
    { id: addDays0(tdy, -2), weight: 78.6 },
    { id: addDays0(tdy, -1), weight: 78.6 },
    ...Array.from({ length: 5 }, (_, i) => ({ id: addDays0(tdy, i - 4), ctl: 40, atl: 45 })),
  ];
  const { weighIns } = await import("../src/watts/progress/weight.tsx");
  const wi = weighIns(MOCKW);
  assert(
    wi.length === 4 && wi[1].restart && !wi[3].restart && wi[3].trend > 78.4 && wi[3].trend < 78.6,
    "weigh-ins drop carried-over days, trend breaks after a long gap",
  );
  html = await (await req("/watts-next/progress")).text();
  const hv = [...html.matchAll(/class="hov" data-pts="([^"]*)"/g)].map((m) =>
    JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, "&")),
  );
  const w = hv.find((h) => h[0]?.r?.[0]?.[0] === "Weight");
  assert(
    html.includes('<details class="mrow" id="weight"') &&
      html.includes("78.6<small> kg") &&
      html.includes("W/kg") &&
      w &&
      w.length === 4 &&
      w[0].r[2][1] === "20.0%",
    "progress page shows the weight graph with W/kg and body fat",
  );
}
{
  // A rest day the coach gave you isn't a ride you owed; a ride you skipped yourself is missed.
  const sp = JSON.parse(store.get("watts:plan"));
  const [a, b, c] = allSessions(sp);
  Object.assign(a, { date: addDays0(tdy, -4), status: "done" });
  Object.assign(b, { date: addDays0(tdy, -3), status: "skipped", adapted: "rest-day" });
  Object.assign(c, { date: addDays0(tdy, -2), status: "skipped" });
  delete c.adapted;
  for (const s of allSessions(sp)) if (![a, b, c].includes(s) && s.date < tdy) s.status = "done";
  store.set("watts:plan", JSON.stringify(sp));
  const ph = await (await req("/watts-next/progress")).text();
  const done = allSessions(sp).filter((s) => s.date < tdy && s.status === "done").length;
  assert(
    ph.includes(`>${done} of ${done + 1}<`) && ph.includes("1 rest day from your coach doesn"),
    "your own skip counts as missed, the coach's rest day doesn't",
  );
}
MOCKW = [];
await post("/watts-next/plan/end", {});

// --- AI coach ---
html = await (await req("/watts-next/coach")).text();
assert(
  html.includes("It needs Cloudflare Workers AI") && !html.includes('name="q"'),
  "coach page explains what it needs when no AI is set up",
);
env.AI = G.ai;
env.AI_RETRY_MS = 0;
r = await post("/watts-next/plan", {
  type: "fitness",
  level: "intermediate",
  day1: "60",
  day2: "60",
  day3: "60",
  day4: "60",
  day5: "60",
  day6: "120",
  day7: "90",
});
let gp = JSON.parse(store.get("watts:plan"));
const gToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Vilnius" }).format(new Date());
html = await (await req("/watts-next/")).text();
assert(
  html.includes("Easy day today: keep it relaxed.") && G.calls[0].model === AI_CONFIG.firstModel,
  "Today shows the AI's daily note",
);
assert(G.calls[0].body.contents[0].parts[0].text.includes("Strength training days"), "the note gets the plan context");
const nNote = G.calls.length;
await req("/watts-next/");
assert(G.calls.length === nNote, "the note is made once a day");
r = await post("/watts-next/coach", { q: "How is my week?" });
let chatLog = JSON.parse(store.get("watts:chat"));
assert(
  r.status === 303 && chatLog.at(-1).text === "Your week looks good." && G.calls.at(-1).body.tools,
  "chat answers with tools available",
);
const gFut = allSessions(gp).filter((x) => x.date > gToday && x.status === "planned");
G.move = { from: gFut[0].date, to: gFut[1].date };
const nMove = G.calls.length;
r = await post("/watts-next/coach", { q: "Please move my next ride" });
gp = JSON.parse(store.get("watts:plan"));
chatLog = JSON.parse(store.get("watts:chat"));
assert(
  chatLog.at(-1).changes[0].includes("Swapped") &&
    allSessions(gp).find((x) => x.date === gFut[1].date).workoutId === gFut[0].workoutId &&
    gp.log[0].text.startsWith("Coach:"),
  "the coach can change the plan through the same checked moves",
);
assert(
  G.calls.length === nMove + 1 && chatLog.at(-1).text.startsWith("Done: Swapped"),
  "a change that worked is the answer: no extra AI round trip to say so",
);
G.move = { from: "2020-01-01", to: gFut[1].date };
const nPast = G.calls.length;
await post("/watts-next/coach", { q: "move something into the past" });
assert(
  G.calls.slice(nPast).some((c) => c.body.contents.at(-1).parts[0].functionResponse?.response.error),
  "invalid changes are refused and reported to the AI",
);
// The mock then answers "Moved it for you." although the move failed: it's asked to make the call instead, and
// that claim is never passed on.
chatLog = JSON.parse(store.get("watts:chat"));
assert(
  !chatLog.at(-1).text.includes("Moved it") && !chatLog.at(-1).changes.length,
  "a reply that claims a change after the tool refused it isn't shown as done",
);
// the coach moves the recovery marking; the Plan chart stripes the new week
{
  const recNow = gp.weeks.find((w) => w.recovery && w.start > gToday);
  const target = gp.weeks[recNow.n]; // the week after
  const ridesBefore = JSON.stringify(target.sessions);
  G.recovery = { week: target.n, replan: false };
  await post("/watts-next/coach", { q: "make the next week the recovery week instead, keep my rides" });
  gp = JSON.parse(store.get("watts:plan"));
  chatLog = JSON.parse(store.get("watts:chat"));
  assert(
    gp.weeks[target.n - 1].recovery &&
      !gp.weeks[recNow.n - 1].recovery &&
      JSON.stringify(gp.weeks[target.n - 1].sessions) === ridesBefore &&
      chatLog.at(-1).text.includes(`Week ${target.n} (`) &&
      chatLog.at(-1).text.includes("is now the recovery week"),
    "the coach can move the recovery week, and says exactly that",
  );
  const planHtml = await (await req("/watts-next/plan")).text();
  assert(
    planHtml.includes(`Week ${target.n} (recovery)`) && !planHtml.includes(`Week ${recNow.n} (recovery)`),
    "the plan graph follows the moved recovery week",
  );
  assert(
    G.calls.at(-1).body.systemInstruction.parts[0].text.includes("recovery_week"),
    "the coach is told how to move a recovery week",
  );
  G.recovery = null;
}
// Leaving the page while the coach types: your message is saved before the answer, the answer runs in waitUntil
// (so a dropped request doesn't stop it), and coming back shows typing dots until the answer lands.
{
  const waits = [];
  let savedFirst = null;
  const unwatch = D1.saves(env.USERS, (k, v) => {
    if (k === "watts:chat" && savedFirst === null) savedFirst = JSON.parse(v);
  });
  r = await worker.fetch(
    new Request(O + "/watts-next/coach", {
      method: "POST",
      body: new URLSearchParams({ q: "How is my week?", cid: "leave01" }),
      headers: { origin: O, cookie, accept: "application/json" },
    }),
    env,
    { waitUntil: (p) => waits.push(p) },
  );
  unwatch();
  const lj = await r.json();
  assert(
    savedFirst?.at(-1).role === "user" &&
      savedFirst.at(-1).cid === "leave01" &&
      waits.length >= 1 &&
      lj.reply === "Your week looks good.",
    "your message is saved before the coach answers, and the answer runs in waitUntil",
  );
  r = await post("/watts-next/coach", { q: "How is my week?", cid: "leave01" }, { accept: "application/json" });
  assert(
    (await r.json()).reply === "Your week looks good.",
    "the same message again gets the saved answer, not a second one",
  );
  // still being answered: a resend waits for it instead of asking twice, and the page shows typing dots
  const log0 = JSON.parse(store.get("watts:chat"));
  store.set(
    "watts:chat",
    JSON.stringify([...log0, { role: "user", text: "Still typing?", cid: "leave02", at: new Date().toISOString() }]),
  );
  const nCalls = G.calls.length;
  r = await post("/watts-next/coach", { q: "Still typing?", cid: "leave02" }, { accept: "application/json" });
  assert((await r.json()).pending && G.calls.length === nCalls, "a message still being answered isn't asked twice");
  html = await (await req("/watts-next/coach")).text();
  assert(
    html.includes('class="msg model typing" data-cid="leave02"') &&
      html.includes("Still typing?") &&
      (await (await req("/watts-next/coach/reply?cid=leave02")).json()).pending,
    "back on the page, your message shows with the coach typing",
  );
  // never answered (cut off): an error with Retry, and Retry asks again
  store.set(
    "watts:chat",
    JSON.stringify([
      ...log0,
      { role: "user", text: "Lost one", cid: "leave03", at: new Date(Date.now() - 600000).toISOString() },
    ]),
  );
  html = await (await req("/watts-next/coach")).text();
  assert(
    html.includes('class="msg model err" data-cid="leave03"') &&
      html.includes("No answer came back") &&
      html.includes('class="retry"') &&
      !html.includes('typing" data-cid'),
    "a message that never got an answer says so, with Retry",
  );
  r = await post("/watts-next/coach", { q: "Lost one", cid: "leave03", retry: "1" }, { accept: "application/json" });
  chatLog = JSON.parse(store.get("watts:chat"));
  assert(
    (await r.json()).reply &&
      chatLog.filter((m) => m.cid === "leave03").length === 2 &&
      chatLog.at(-2).text === "Lost one",
    "Retry answers the lost message once",
  );
  // cleared while the coach was typing: the answer doesn't bring the old chat back
  const ai = env.AI;
  let cleared = false;
  env.AI = {
    run: async (...args) => {
      if (!cleared && JSON.parse(store.get("watts:chat") || "[]").at(-1)?.cid === "leave04") {
        cleared = true;
        await post("/watts-next/coach", { clear: "1" });
      }
      return ai.run(...args);
    },
  };
  await post("/watts-next/coach", { q: "How is my week?", cid: "leave04" }, { accept: "application/json" });
  env.AI = ai;
  assert(cleared && !store.get("watts:chat"), "clearing the chat while the coach types keeps it cleared");
}

// a workout the library doesn't have: the coach builds it from the rider's words
G.custom = {
  date: gToday,
  name: "Threshold 2×8",
  about: "Two 8-minute efforts at threshold.",
  steps: [
    { minutes: 10, from_percent: 50, to_percent: 75, label: "Warm-up" },
    {
      repeat: 2,
      steps: [
        { minutes: 8, percent: 98, label: "Threshold" },
        { minutes: 4, percent: 55 },
      ],
    },
    { minutes: 10, percent: 50 },
  ],
};
const beforeBuild = allSessions(JSON.parse(store.get("watts:plan"))).find((x) => x.date === gToday)?.workoutId;
r = await post(
  "/watts-next/coach",
  { q: "custom: I want 2x8 threshold today", cid: "build01" },
  { accept: "application/json" },
);
let bj = await r.json();
chatLog = JSON.parse(store.get("watts:chat"));
assert(
  chatLog.at(-1).draft?.status === "pending" &&
    chatLog.at(-1).draft.from === "coach" &&
    bj.card.includes("Threshold 2×8") &&
    bj.card.includes('value="save"') &&
    bj.card.includes("<svg") &&
    bj.reply.includes("tap Save"),
  "the coach shows a workout it built as a preview card with Save and Cancel",
);
assert(
  allSessions(JSON.parse(store.get("watts:plan"))).find((x) => x.date === gToday)?.workoutId === beforeBuild &&
    !G.calls.at(-1).body.contents.at(-1).parts[0].functionResponse,
  "nothing changes on the plan until it's saved, and no extra AI round trip",
);
r = await post("/watts-next/coach", { q: "create" });
gp = JSON.parse(store.get("watts:plan"));
chatLog = JSON.parse(store.get("watts:chat"));
const cs = allSessions(gp).find((x) => x.date === gToday);
const cdef = gp.custom?.[cs?.workoutId];
assert(
  cs &&
    cs.workoutId.startsWith("my-") &&
    cdef &&
    cdef.cat === "threshold" &&
    cs.role === "quality" &&
    cs.status === "planned" &&
    chatLog.at(-1).text.includes("Threshold 2×8") &&
    chatLog.at(-1).text.includes("44 min") &&
    chatLog.find((m) => m.cid === "build01" && m.role === "model").draft.status === "saved",
  '"create" saves the previewed workout and puts it on the day',
);
assert(
  G.calls.find((c) => c.body?.tools)?.body.tools[0].functionDeclarations.some((f) => f.name === "build_workout") &&
    G.calls.find((c) => c.body?.tools)?.body.systemInstruction.parts[0].text.includes("build_workout"),
  "the coach is told it can build workouts",
);
const csent = JSON.parse(calls.findLast((c) => c.url.includes("/events/bulk")).init.body).find((e) =>
  e.start_date_local.startsWith(gToday),
);
assert(
  csent &&
    csent.name === "Threshold 2×8" &&
    csent.description.includes("2x\n- 8m 98%") &&
    csent.description.includes("- 10m ramp 50-75%"),
  "the built ride goes to Intervals.icu with its steps",
);
html = await (await req("/watts-next/")).text();
assert(
  html.includes("Threshold 2×8") && html.includes("· Key ride<") && html.includes("Two 8-minute efforts at threshold."),
  "Today shows the built ride (after the plan is loaded again)",
);
html = await (await req(`/watts-next/day/${gToday}`)).text();
assert(r.status === 303 && html.includes("Threshold 2×8"), "and so does its day page");
G.custom = { date: gToday, name: "Nonsense", steps: [{ minutes: 2, percent: 900 }] };
const nNonsense = G.calls.length;
await post("/watts-next/coach", { q: "custom nonsense" });
assert(
  G.calls.slice(nNonsense).some((c) => c.body.contents.at(-1).parts[0].functionResponse?.response.error) &&
    allSessions(JSON.parse(store.get("watts:plan"))).find((x) => x.date === gToday).workoutId === cs.workoutId,
  "steps that make no sense are refused",
);
delete G.custom;
{
  // swapping it for a library ride drops the built one from the plan, unless the day was empty before it was
  // built: then the session was made for it, so the built ride is the session's original ("Adjusted from …") and
  // stays. Which of the two happens depends on the weekday the tests run (gToday), so both are checked.
  await post(`/watts-next/day/${gToday}`, { action: "set", workout: "end-60" });
  const gq = JSON.parse(store.get("watts:plan"));
  const sq = allSessions(gq).find((x) => x.date === gToday);
  const keptAsOriginal = sq.original === cs.workoutId;
  assert(
    sq.workoutId === "end-60" && (keptAsOriginal ? !!gq.custom?.[cs.workoutId] : !gq.custom?.[cs.workoutId]),
    "a built ride no session uses any more is dropped from the plan (kept only as the session's original)",
  );
  if (keptAsOriginal) {
    sq.original = "end-60";
    const { savePlan } = await import("../src/watts/plan/sync.js");
    await savePlan(D1.wrap(env), gq);
    assert(!JSON.parse(store.get("watts:plan")).custom?.[cs.workoutId], "and dropped once nothing refers to it");
  }
}
{
  // A run on a cycling plan, the way it was asked live: "a running version of today's tempo", "show me", "create".
  const { isYes } = await import("../src/watts/workouts/photo.js");
  const { asksToSkip } = await import("../src/watts/coach/chatasks.js");
  assert(
    ["create", "Create it", "yes please", "save it", "add it", "ok, create it", "Sukurk", "looks good!"].every(isYes) &&
      !["create a run for friday", "no", "what about tomorrow?"].some(isYes),
    '"create" and similar answers save the preview',
  );
  const { toDraft } = await import("../src/watts/workouts/photo.js");
  const pd = toDraft(
    {
      kind: "run",
      name: "Track 5×1 km",
      date: gToday,
      lines: ["5 x 1 km"],
      steps: [
        { minutes: 10, from_percent: 70, to_percent: 80 },
        {
          repeat: 5,
          steps: [
            { minutes: 4, percent: 105 },
            { minutes: 2, percent: 68 },
          ],
        },
        { minutes: 10, percent: 72 },
      ],
    },
    gToday,
    230,
  );
  const pcard = draftCard("/watts-next", { ...pd, pace: 1000 / 270 }, "x1", gToday);
  assert(
    pd.kind === "run" &&
      pd.steps.length === 3 &&
      pcard.includes("Pace graph") &&
      pcard.includes("/km") &&
      !pcard.includes(" W<"),
    "a run read from a photo previews in pace",
  );
  assert(
    asksToSkip("skip today") &&
      asksToSkip("I can't ride today") &&
      asksToSkip("I'm sick") &&
      !asksToSkip("create") &&
      !asksToSkip("show me how it would look like"),
    "only real day-off asks count as asking to skip",
  );
  const rideBefore = allSessions(JSON.parse(store.get("watts:plan"))).find((x) => x.date === gToday);
  G.custom = {
    date: gToday,
    sport: "run",
    name: "Tempo run 3×10",
    about: "Three 10-minute tempo blocks.",
    steps: [
      { minutes: 10, from_percent: 70, to_percent: 80, label: "Warm-up" },
      {
        repeat: 3,
        steps: [
          { minutes: 10, percent: 93, label: "Tempo" },
          { minutes: 3, percent: 70, label: "Jog" },
        ],
      },
      { minutes: 5, percent: 72, label: "Cool-down" },
    ],
  };
  r = await post(
    "/watts-next/coach",
    { q: "custom: show me a running version of today's workout", cid: "runb01" },
    { accept: "application/json" },
  );
  const rj = await r.json();
  assert(
    rj.card.includes("Tempo run 3×10") &&
      rj.card.includes("Pace graph") &&
      !rj.card.includes(" W<") &&
      rj.card.includes("93%"),
    "a run the coach builds shows as a run preview (pace graph, % of threshold pace without one set)",
  );
  assert(
    allSessions(JSON.parse(store.get("watts:plan"))).find((x) => x.date === gToday).workoutId === rideBefore.workoutId,
    "the planned ride stays until the run is saved",
  );
  delete G.custom;
  calls.length = 0;
  r = await post("/watts-next/coach", { q: "create" });
  const gr = JSON.parse(store.get("watts:plan"));
  const rs = allSessions(gr).find((x) => x.date === gToday);
  assert(
    rs.status === "planned" && gr.custom[rs.workoutId]?.sport === "run" && gr.custom[rs.workoutId].cat === "steady",
    '"create" puts the run on today in place of the ride, not a rest day',
  );
  const rsent = calls
    .filter((c) => c.url.includes("/events/bulk"))
    .flatMap((c) => JSON.parse(c.init.body))
    .find((e) => e.start_date_local.startsWith(gToday));
  assert(
    rsent?.type === "Run" && rsent.name === "Tempo run 3×10" && rsent.description.includes("% Pace"),
    "and it goes to Intervals.icu as a Run",
  );
  // The coach can't skip a workout the athlete didn't ask to skip.
  G.skipCall = { date: gToday };
  const nSkip = G.calls.length;
  await post("/watts-next/coach", { q: "xskipx: create" });
  assert(
    allSessions(JSON.parse(store.get("watts:plan"))).find((x) => x.date === gToday).status === "planned" &&
      G.calls
        .slice(nSkip)
        .some((c) => c.body.contents.at(-1).parts[0].functionResponse?.response.error?.includes("didn't ask to skip")),
    "a skip the athlete didn't ask for is refused",
  );
  await post("/watts-next/coach", { q: "xskipx: skip today please" });
  assert(
    allSessions(JSON.parse(store.get("watts:plan"))).find((x) => x.date === gToday).status === "skipped",
    "a skip the athlete asked for works",
  );
  delete G.skipCall;
  await post(`/watts-next/day/${gToday}`, { action: "unskip" });
  // "Maybe rest legs for tomorrow's strength?" (2026-12-13) means today's ride. The coach eased the ride two days
  // later instead. A change on the strength day or after it is refused and the model is told which day to change.
  G.skipCall = { date: addDays0(gToday, 2) };
  const nFresh = G.calls.length;
  await post("/watts-next/coach", { q: "xskipx: maybe rest legs for tomorrows strength?" });
  assert(
    G.calls
      .slice(nFresh)
      .some((c) =>
        c.body.contents.at(-1).parts[0].functionResponse?.response.error?.includes(`BEFORE it: ${gToday} (today)`),
      ) &&
      allSessions(JSON.parse(store.get("watts:plan"))).every(
        (x) => x.date !== addDays0(gToday, 2) || x.status !== "skipped",
      ),
    "resting for tomorrow's strength can't change a later day; the coach is pointed at today",
  );
  const { freshFor } = await import("../src/watts/coach/chatasks.js");
  assert(
    freshFor("maybe rest legs for tomorrows strength?", "2026-12-13") === "2026-12-14" &&
      freshFor("easy before Saturday's race", "2026-12-13") === "2026-12-19" &&
      freshFor("ease tomorrow's ride", "2026-12-13") === null &&
      freshFor("build an easy ride for tomorrow", "2026-12-13") === null &&
      freshFor("skip tomorrow", "2026-12-13") === null,
    "resting for a later session is told apart from changing that day",
  );
  delete G.skipCall;
  await post(`/watts-next/day/${gToday}`, { action: "unskip" });
  // "Remove 8x1 intervals this Saturday": an 8×1 the rider added to the calendar themselves, next to the plan's
  // Endurance ride. The coach once skipped the Endurance ride instead.
  const { namesOther } = await import("../src/watts/coach/chatasks.js");
  const own = { id: 4242, date: gToday, name: "Anaerobic 8×1", category: "WORKOUT", minutes: 59 };
  assert(
    namesOther("remove 8x1 intervals from my calendar this saturday", "Endurance 2h with tempo", [own]) ===
      "Anaerobic 8×1" &&
      namesOther("remove 8x1 intervals", "Endurance 2h with tempo") === "8x1" &&
      namesOther("skip the 2x20 tomorrow", "Threshold 2×20") === null &&
      namesOther("skip saturday", "Endurance 2h with tempo", [own]) === null &&
      namesOther("skip endurance 2h with tempo", "Endurance 2h with tempo", [own]) === null,
    "a message naming another workout than the plan's is told apart",
  );
  const planName = workoutById(
    allSessions(JSON.parse(store.get("watts:plan"))).find((x) => x.date === gToday).workoutId,
  ).name;
  G.events = [
    own,
    {
      id: 7,
      date: gToday,
      start_date_local: gToday + "T00:00:00",
      name: planName,
      category: "WORKOUT",
      external_id: "watts-plan-" + gToday,
    },
  ].map((e) => ({ start_date_local: gToday + "T00:00:00", moving_time: 3540, ...e }));
  G.skipCall = { date: gToday };
  let nG = G.calls.length;
  await post("/watts-next/coach", { q: "xskipx: remove 8x1 intervals from my calendar today" });
  const sawItem = G.calls
    .slice(nG)
    .some(
      (c) =>
        c.body.contents[0].parts[0].text.includes("Other items on the athlete's Intervals.icu calendar") &&
        c.body.contents[0].parts[0].text.includes("Anaerobic 8×1, 59 min") &&
        !c.body.contents[0].parts[0].text.includes(`${planName}, 59 min`),
    );
  assert(sawItem, "the coach sees the rider's own calendar workouts, not the plan's");
  const toolsOf = (c) => c.body.tools[0].functionDeclarations.map((d) => d.name);
  assert(
    allSessions(JSON.parse(store.get("watts:plan"))).find((x) => x.date === gToday).status === "planned" &&
      G.calls
        .slice(nG)
        .some((c) =>
          c.body.contents.at(-1).parts[0].functionResponse?.response.error?.includes("delete_workout (id 4242)"),
        ),
    "asked to remove the 8x1, the coach can't skip the plan's other workout and is told the 8x1's id",
  );
  assert(
    G.calls
      .slice(nG)
      .every(
        (c) =>
          toolsOf(c).includes("delete_workout") &&
          toolsOf(c).includes("list_events") &&
          !toolsOf(c).includes("get_wellness"),
      ),
    "a message about removing something comes with the connector's calendar tools only",
  );
  delete G.skipCall;
  // The connector's own delete_workout removes the 8x1, the plan stays.
  G.mcpCall = { name: "delete_workout", args: { id: "4242" } };
  const nDel = calls.length;
  nG = G.calls.length;
  r = await post(
    "/watts-next/coach",
    { q: "xmcpx: remove 8x1 intervals from my calendar today", cid: "rm8x1a" },
    { accept: "application/json" },
  );
  await r.json();
  assert(
    calls.slice(nDel).some((c) => c.url.endsWith("/athlete/0/events/4242") && c.init.method === "DELETE") &&
      allSessions(JSON.parse(store.get("watts:plan"))).find((x) => x.date === gToday).status === "planned",
    "delete_workout (the connector's tool) deletes that calendar workout and leaves the plan alone",
  );
  assert(
    G.calls
      .slice(nG)
      .some((c) => c.body.contents.at(-1).parts[0].functionResponse?.response.result?.includes("Anaerobic 8×1")) &&
      JSON.parse(store.get("watts:plan")).log.some(
        (l) => l.text.includes("Deleted") && l.text.includes("Anaerobic 8×1") && !l.text.includes("4242"),
      ),
    "the model gets the tool's answer to word its reply, and the change is logged",
  );
  // Never the plan's own calendar workout.
  const planEv = allSessions(JSON.parse(store.get("watts:plan"))).find((x) => x.date === gToday).eventId;
  G.mcpCall = { name: "delete_workout", args: { id: String(planEv) } };
  const nDel2 = calls.length;
  nG = G.calls.length;
  await post("/watts-next/coach", { q: "xmcpx: delete today's workout from the calendar" });
  assert(
    planEv != null &&
      !calls.slice(nDel2).some((c) => c.init.method === "DELETE") &&
      G.calls
        .slice(nG)
        .some((c) => c.body.contents.at(-1).parts[0].functionResponse?.response.error?.includes("plan's own workout")),
    "the connector's delete can't take the plan's own workout",
  );
  // Nothing is deleted unless the rider asks, and a tool from a group not loaded is refused.
  G.mcpCall = { name: "delete_workout", args: { id: "4242" } };
  const nDel3 = calls.length;
  await post("/watts-next/coach", { q: "xmcpx: what's on the calendar today?" });
  assert(!calls.slice(nDel3).some((c) => c.init.method === "DELETE"), "nothing is deleted unless the rider asks");
  G.mcpCall = { name: "get_wellness", args: { oldest: gToday, newest: gToday } };
  nG = G.calls.length;
  await post("/watts-next/coach", { q: "xmcpx: why is today's workout what it is?" });
  assert(
    G.calls
      .slice(nG)
      .every(
        (c) =>
          !toolsOf(c).includes("list_events") && toolsOf(c).includes("more_tools") && toolsOf(c).includes("set_ride"),
      ) &&
      G.calls
        .slice(nG)
        .some((c) => c.body.contents.at(-1).parts[0].functionResponse?.response.error?.includes("more_tools first")),
    "an ordinary message gets only the coach's tools and more_tools",
  );
  // more_tools loads a group for the next turn.
  G.mcpCall = { name: "more_tools", args: { group: "wellness" } };
  nG = G.calls.length;
  await post("/watts-next/coach", { q: "xmcpx: how has my week been?" });
  assert(
    G.calls.slice(nG).length >= 2 &&
      !toolsOf(G.calls[nG]).includes("get_wellness") &&
      toolsOf(G.calls.at(-1)).includes("get_wellness") &&
      !toolsOf(G.calls.at(-1)).includes("garmin_daily"),
    "more_tools loads that group's tools for the next turn (and no Garmin look-ups)",
  );
  delete G.mcpCall;
  delete G.events;
  store.delete("watts:chat"); // a fresh chat for the tests below (it keeps the last 20 messages)
}
G.fail = true;
r = await post("/watts-next/coach", { q: "hello", cid: "retry01" }, { accept: "application/json" });
chatLog = JSON.parse(store.get("watts:chat"));
assert(
  chatLog.at(-1).text.includes("upstream error") && chatLog.at(-1).text.includes("unchanged") && (await r.json()).error,
  "AI errors are shown, plan untouched",
);
G.fail = false;
{
  const n = chatLog.length;
  r = await post("/watts-next/coach", { q: "hello", cid: "retry01" }, { accept: "application/json" });
  assert(
    (await r.json()).error && JSON.parse(store.get("watts:chat")).length === n,
    "the same message sent again (checking back) gets the answer it already had",
  );
  r = await post("/watts-next/coach", { q: "hello", cid: "retry01", retry: "1" }, { accept: "application/json" });
  const rj = await r.json(),
    log = JSON.parse(store.get("watts:chat"));
  assert(
    !rj.error &&
      rj.reply === "Your week looks good." &&
      log.length === n &&
      log.filter((m) => m.cid === "retry01").length === 2 &&
      !log.some((m) => m.error && m.cid === "retry01"),
    "Retry after an error asks again and replaces the failed try",
  );
}
const coachHtml = await (await req("/watts-next/coach")).text();
assert(
  coachHtml.includes('class="composer"') &&
    coachHtml.includes('id="go"') &&
    coachHtml.includes('class="clearchat"') &&
    coachHtml.includes("(hover:hover) and (pointer:fine)"),
  "the coach page has the messenger-style composer",
);
// --- workout photos in the chat ---
{
  const PHOTO = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDA==";
  const THUMB = "data:image/jpeg;base64,/9j/4AAQ";
  const tomorrow = new Date(Date.parse(gToday + "T12:00:00Z") + 864e5).toISOString().slice(0, 10);
  const keepPlanFn = G.planFn;
  let photoAnswer = null;
  G.planFn = (text, body) =>
    body.systemInstruction.parts[0].text.includes("You read photos") ||
    body.systemInstruction.parts[0].text.includes("You fix a workout")
      ? JSON.stringify(photoAnswer(body))
      : keepPlanFn(text, body);
  assert(
    coachHtml.includes('type="file"') &&
      coachHtml.includes('accept="image/*"') &&
      coachHtml.includes('enctype="multipart/form-data"'),
    "the composer has a photo button",
  );
  photoAnswer = () => ({
    kind: "ride",
    name: "Whiteboard 4×3 Z5",
    date: tomorrow,
    lines: ["WU 10 min", "4 x 3 min Z5, T 3 min", "lengvai 10 min"],
    steps: [
      { minutes: 10, from_percent: 45, to_percent: 70, label: "Warm-up" },
      {
        repeat: 4,
        steps: [
          { minutes: 3, percent: 110, label: "Z5" },
          { minutes: 3, percent: 50, label: "Easy" },
        ],
      },
      { minutes: 10, from_percent: 55, to_percent: 40, label: "Cool-down" },
    ],
    question: "",
    note: "",
  });
  const nG = G.calls.length;
  r = await post(
    "/watts-next/coach",
    { q: "for tomorrow", photo: PHOTO, thumb: THUMB, cid: "photo01" },
    { accept: "application/json" },
  );
  let pj = await r.json();
  const pcall = G.calls.slice(nG).find((c) => c.body.contents?.[0]?.parts?.[0]?.inline_data);
  assert(
    pcall &&
      pcall.body.contents[0].parts[0].inline_data.mime_type === "image/jpeg" &&
      pcall.body.systemInstruction.parts[0].text.includes("lengvai = easy") &&
      pcall.body.contents[0].parts[1].text.includes("for tomorrow"),
    "the photo goes to the AI with the photo guide and the caption",
  );
  assert(
    pj.card &&
      pj.card.includes("Whiteboard 4×3 Z5") &&
      pj.card.includes('class="graph"') &&
      pj.card.includes('class="steps"') &&
      pj.card.includes(`value="${tomorrow}"`) &&
      pj.card.includes('value="save"') &&
      pj.reply.includes("tomorrow"),
    "the preview shows the workout, its power graph, steps and the day, with Save",
  );
  chatLog = JSON.parse(store.get("watts:chat"));
  assert(
    chatLog.at(-2).photo === THUMB &&
      chatLog.at(-1).draft.status === "pending" &&
      !store.get("watts:plan").includes("Whiteboard"),
    "nothing is saved before the yes; the chat keeps a small copy of the photo",
  );
  html = await (await req("/watts-next/coach")).text();
  assert(
    html.includes('class="pthumb"') && html.includes('id="pc-photo01"') && html.includes("window.wnHover"),
    "the chat page shows the photo and the preview",
  );
  // a change in words while the preview waits
  photoAnswer = (body) => ({
    ...photoAnswer0,
    intent: "change",
    name: "Whiteboard 5×3 Z5",
    steps: [
      { minutes: 10, from_percent: 45, to_percent: 70 },
      {
        repeat: 5,
        steps: [
          { minutes: 3, percent: 110 },
          { minutes: 3, percent: 50 },
        ],
      },
      { minutes: 10, from_percent: 55, to_percent: 40 },
    ],
  });
  const photoAnswer0 = { kind: "ride", date: tomorrow, lines: ["WU 10 min"] };
  r = await post("/watts-next/coach", { q: "it's 5 reps, not 4", cid: "photo02" }, { accept: "application/json" });
  pj = await r.json();
  assert(
    pj.card.includes("Whiteboard 5×3 Z5") &&
      pj.updates?.[0]?.id === "photo01" &&
      pj.updates[0].html.includes("updated version"),
    "a correction makes a new preview and retires the old one",
  );
  // Save on the card
  const nBulk = calls.filter((c) => c.url.includes("/events/bulk")).length;
  r = await post("/watts-next/coach", { pact: "save", did: "photo02", date: tomorrow }, { accept: "application/json" });
  pj = await r.json();
  let pplan = JSON.parse(store.get("watts:plan"));
  const ps = allSessions(pplan).find((x) => x.date === tomorrow);
  assert(
    /<details class="pcard saved" id="pc-photo02"><summary>/.test(pj.card) &&
      pj.card.includes("On your plan</em>") &&
      pj.card.includes("<svg") &&
      !pj.card.includes("<form") &&
      ps &&
      pplan.custom?.[ps.workoutId]?.name === "Whiteboard 5×3 Z5" &&
      calls.filter((c) => c.url.includes("/events/bulk")).length > nBulk,
    "Save puts the ride on the plan for that day and syncs it to Intervals.icu",
  );
  // a strength session, saved by saying yes
  photoAnswer = () => ({
    kind: "strength",
    name: "Gym",
    date: "",
    lines: ["Rogių stūmimas 4x8", "Pritūpimai 3x10"],
    exercises: [
      { text: "Rogių stūmimas 4x8", name: "Sled push", sets: 4, reps: 8 },
      { text: "Pritūpimai 3x10", name: "Squat", sets: 3, reps: 10 },
    ],
    question: "",
    note: "",
  });
  r = await post(
    "/watts-next/coach",
    { q: "", photo: PHOTO, thumb: THUMB, cid: "photo03" },
    { accept: "application/json" },
  );
  pj = await r.json();
  assert(
    pj.card.includes("<b>Rogių stūmimas</b>") &&
      pj.card.includes("4 × 8") &&
      pj.card.includes('data-still="airsquat"') &&
      pj.reply.includes("no picture for Rogių stūmimas, so it stays") &&
      !pj.card.includes('class="graph"') &&
      pj.card.includes(`value="${gToday}"`),
    "a strength photo lists the exercises, no graph, and defaults to today",
  );
  r = await post("/watts-next/coach", { q: "yes", cid: "photo04" }, { accept: "application/json" });
  pj = await r.json();
  const liftCall = calls
    .filter((c) => c.url.includes("/events/bulk"))
    .map((c) => JSON.parse(c.init.body))
    .flat()
    .find((e) => e.type === "WeightTraining");
  pplan = JSON.parse(store.get("watts:plan"));
  assert(
    pj.reply.startsWith("Saved Gym for today") &&
      liftCall &&
      liftCall.description.includes("Rogių stūmimas: 4 × 8, rest 1 min\nBodyweight squat: 3 × 10") &&
      liftCall.external_id === `watts-gym-${gToday}` &&
      pplan.gym[gToday][0].own.n === "Gym" &&
      JSON.parse(store.get("watts:gym"))[0].id === pplan.gym[gToday][0].id &&
      pj.updates[0].html.includes('class="pcard saved"'),
    "yes saves the strength session to Intervals.icu as WeightTraining",
  );
  // Later tests want a plain day today.
  delete pplan.gym;
  store.set("watts:plan", JSON.stringify(pplan));
  store.delete("watts:gym");
  // no thanks
  r = await post("/watts-next/coach", { q: "", photo: PHOTO, cid: "photo05" }, { accept: "application/json" });
  r = await post("/watts-next/coach", { q: "no", cid: "photo06" }, { accept: "application/json" });
  pj = await r.json();
  assert(
    pj.updates[0].html.includes("Not saved") &&
      JSON.parse(store.get("watts:chat")).find((m) => m.cid === "photo05" && m.draft).draft.status === "cancelled",
    "no drops the preview",
  );
  const offCard = pj.updates[0].html;
  // A saved card's row says where the workout went, and keeps what else the save had to say.
  const note = (name, savedText) => JSON.stringify(savedNote({ name, savedText }));
  assert(
    note(
      "Easy 60 (a. b)",
      "Saved Easy 60 (a. b) for tomorrow (Sun 27 Dec) (1 h). It's on your plan and in Intervals.icu.",
    ) === '{"where":"On your plan","more":""}',
    "saved to the plan: nothing more to say",
  );
  assert(
    note("Run", "Saved Run for Mon 28 Dec (45 min) in Intervals.icu.") === '{"where":"In Intervals.icu","more":""}',
    "saved to the calendar only",
  );
  assert(
    note("Gym", "Saved Gym for today (Sat 26 Dec). It goes to Intervals.icu on the next sync.") ===
      '{"where":"On your plan","more":"It goes to Intervals.icu on the next sync."}',
    "a sync still to come stays on the row",
  );
  assert(note("Gym", "") === '{"where":"Saved","more":""}', "an old card without the sentence");
  assert(
    offCard.includes("pcard off") && !offCard.includes("<svg") && !offCard.includes("<form"),
    "a cancelled preview folds into one line",
  );
  assert(
    /value="cancel"[^>]*formnovalidate/.test(
      draftCard(
        "/watts-next",
        {
          ...JSON.parse(store.get("watts:chat")).find((m) => m.cid === "photo05" && m.draft).draft,
          status: "pending",
          question: "",
        },
        "x2",
        gToday,
      ),
    ),
    "Cancel skips the date check",
  );
  // not a workout
  photoAnswer = () => ({ kind: "none", question: "" });
  r = await post("/watts-next/coach", { q: "", photo: PHOTO, cid: "photo07" }, { accept: "application/json" });
  pj = await r.json();
  assert(!pj.card && pj.reply === NOT_A_WORKOUT, "a photo that isn't a workout gets the fixed answer");
  // later questions see what the photo held
  r = await post("/watts-next/coach", { q: "what did I send?" });
  const hist = G.calls
    .at(-1)
    .body.contents.map((c) => c.parts[0].text)
    .join("\n");
  assert(
    hist.includes("[Photo of a workout]") &&
      hist.includes('read_photo found "Gym" (strength)') &&
      !hist.includes("base64"),
    "the text AIs see the photo's workout, not the image",
  );
  photoAnswer = () => ({ kind: "none", question: "Is this a cat?" });
  r = await post("/watts-next/coach", { q: "", photo: PHOTO, cid: "photo07b" }, { accept: "application/json" });
  pj = await r.json();
  assert(!pj.card && pj.reply === NOT_A_WORKOUT, "the AI's own words about a non-workout are never shown");
  photoAnswer = () => "not json at all";
  r = await post("/watts-next/coach", { q: "", photo: PHOTO, cid: "photo07c" }, { accept: "application/json" });
  pj = await r.json();
  assert(!pj.card && pj.reply === NOT_A_WORKOUT, "an answer that can't be read as a workout gets the fixed answer too");
  G.planFn = keepPlanFn;
}
// Gemma 4, the chat's first model, down: Llama 4 Scout answers
const W = { calls: [] };
const GEMMA_ID = "@cf/google/gemma-4-26b-a4b-it";
env.AI = {
  async run(model, input) {
    if (model === GEMMA_ID && W.gemma === "down") throw new Error("5000: upstream error");
    if (model === GEMMA_ID && W.gemma === "slow") return new Promise(() => {});
    W.calls.push({ model, input });
    if (W.fail) throw new Error("AI down");
    if (W.hang) return new Promise(() => {});
    if (Array.isArray(input.messages?.[1]?.content))
      return {
        response: JSON.stringify({
          kind: "ride",
          name: "Read by Llama",
          date: "",
          lines: ["60 min Z2"],
          steps: [{ minutes: 60, percent: 65 }],
        }),
      };
    if (input.tools && W.move && !input.messages.some((m) => m.role === "tool"))
      return { response: "", tool_calls: [{ name: "move_ride", arguments: W.move }] };
    if (input.tools && W.text) return { response: W.text.shift() ?? "" };
    return { response: input.tools ? "Backup coach here: your week looks fine." : "Backup note: ride easy today." };
  },
};
W.gemma = "down";
await post("/watts-next/coach", { q: "busy everywhere" });
chatLog = JSON.parse(store.get("watts:chat"));
assert(
  chatLog.at(-1).text === "Backup coach here: your week looks fine." &&
    chatLog.at(-1).via === "workers-ai" &&
    W.calls[0].model === "@cf/meta/llama-4-scout-17b-16e-instruct" &&
    W.calls[0].input.messages[0].content.includes("Plan data:"),
  "Gemma 4 down: Llama 4 Scout answers with the plan context",
);
assert(
  W.calls[0].input.tools.find((t) => t.name === "move_ride").parameters.type === "object" &&
    W.calls[0].input.messages.at(-1).content === "busy everywhere",
  "Workers AI gets the same tools and the conversation",
);
W.fail = true;
await post("/watts-next/coach", { q: "both down" });
chatLog = JSON.parse(store.get("watts:chat"));
assert(
  chatLog.at(-1).text ===
    "The coach couldn't answer: Gemma 4 failed (5000: upstream error), and Llama 4 Scout failed (AI down). Try again in a minute. Your plan is unchanged." &&
    chatLog.at(-1).error,
  "both AIs fail in the chat: the message names each one and why",
);
delete W.fail;
{
  const nW0 = W.calls.length;
  const r2 = await post(
    "/watts-next/coach",
    { q: "", photo: "data:image/jpeg;base64,/9j/4AAQ", cid: "photow1" },
    { accept: "application/json" },
  );
  const j2 = await r2.json(),
    vc = W.calls.slice(nW0).find((c) => Array.isArray(c.input.messages[1]?.content));
  assert(
    j2.card?.includes("Read by Llama") &&
      vc.model === "@cf/meta/llama-4-scout-17b-16e-instruct" &&
      vc.input.messages[1].content[1].image_url.url.startsWith("data:image/jpeg;base64,") &&
      !j2.viaNote,
    "without an Anthropic key, Llama 4 Scout reads the photo, with no note about a backup",
  );
  assert(
    isYes("yes") &&
      isYes("Taip!") &&
      isYes("ok 👍") &&
      !isYes("yes but make it Friday") &&
      isNo("no") &&
      isNo("cancel") &&
      !isNo("not 4, 5 reps"),
    "yes and no are told apart from changes",
  );
  assert(
    toDraft({ kind: "ride", steps: [{ minutes: 1, percent: 300 }] }, "2026-12-01").error &&
      toDraft({ kind: "ride", date: "2020-01-01", steps: [{ minutes: 30, percent: 65 }] }, "2026-12-01").date ===
        "2026-12-01",
    "unreadable steps are refused, a past date becomes today",
  );
  await post("/watts-next/coach", { q: "no", cid: "photow2" });
}
{
  // the rest between reps belongs inside the repeat, and the preview shows the repeat as one row
  const d = toDraft(
    {
      kind: "ride",
      name: "Z4 30/15",
      steps: [
        { minutes: 10, from_percent: 45, to_percent: 70 },
        { repeat: 13, steps: [{ minutes: 0.5, percent: 97, label: "Z4" }] },
        { minutes: 0.25, percent: 50, label: "Easy" },
        { minutes: 5, percent: 50 },
      ],
    },
    "2026-12-01",
    230,
  );
  assert(
    d.steps.length === 3 &&
      d.steps[1].reps === 13 &&
      d.steps[1].steps.length === 2 &&
      d.steps[1].steps[1].d === 15 &&
      d.steps[2].d === 300,
    "rest written after a repeat goes inside it; a long easy block stays on its own",
  );
  assert(
    restInside([
      { reps: 4, steps: [{ d: 180, p: 110 }] },
      { d: 600, p: 50 },
    ])[1]?.d === 600,
    "a long easy block after a repeat isn't taken for the rest",
  );
  const card = draftCard("/watts-next", { ...d, status: "pending" }, "c1", "2026-12-01");
  assert(
    /<b>13×<\/b><span>Repeat 13 times · [^<]*<\/span><\/div><ul class="steps"><li>.*?<b>Z4<\/b><span>30 s · 97%<\/span><\/div><em>223 W<\/em><\/li><li>.*?<b>Easy<\/b><span>15 s · 50%<\/span><\/div><em>115 W<\/em>/.test(
      card,
    ),
    "the preview shows a repeat as a 13× block over its work and rest rows",
  );
  const q = draftCard(
    "/watts-next",
    { ...d, status: "pending", question: "Is the last line 5 or 15 min?" },
    "c1",
    "2026-12-01",
  );
  assert(
    !q.includes('value="save"') && q.includes('value="cancel"') && q.includes("Answer the question above"),
    "while the coach asks about a line, there's no Save",
  );
}
html = await (await req("/watts-next/coach")).text();
assert(
  html.includes("Answered by Llama 4 Scout (Gemma 4 failed (5000: upstream error))"),
  "the chat says which model answered",
);
r = await post("/watts-next/coach", { q: "json busy" }, { accept: "application/json" });
assert((await r.json()).via === "workers-ai", "and so does the JSON reply");
gp = JSON.parse(store.get("watts:plan"));
const wFut = allSessions(gp).filter((x) => x.date > gToday && x.status === "planned");
W.move = { from: wFut[0].date, to: wFut[1].date };
await post("/watts-next/coach", { q: "move it please" });
gp = JSON.parse(store.get("watts:plan"));
chatLog = JSON.parse(store.get("watts:chat"));
assert(
  chatLog.at(-1).changes.length === 1 &&
    allSessions(gp).find((x) => x.date === wFut[1].date).workoutId === wFut[0].workoutId &&
    W.calls.at(-1).input.messages.at(-1).role === "tool" &&
    JSON.parse(W.calls.at(-1).input.messages.at(-1).content).ok,
  "Workers AI can change the plan through the same checked tools",
);
delete W.move;
// Llama writing its calls as text (seen live): they run, and the syntax never reaches the rider
W.text = [
  `I'll adjust today's ride. I will swap it with an easier ride.\n[set_ride(date="${wFut[2].date}", workout_id="rec-30"), find_workouts(category="recovery", max_minutes=66, min_minutes=30)]`,
  "Swapped it for Easy spin 30 so your legs can recover.",
];
const wasW2 = allSessions(gp).find((x) => x.date === wFut[2].date).workoutId;
r = await post("/watts-next/coach", { q: "my legs are still sore today" }, { accept: "application/json" });
let wj = await r.json();
gp = JSON.parse(store.get("watts:plan"));
chatLog = JSON.parse(store.get("watts:chat"));
// One swap is a preview first (steps and graph), then "yes" puts that library workout itself on the day.
assert(
  allSessions(gp).find((x) => x.date === wFut[2].date).workoutId === wasW2 &&
    chatLog.at(-1).draft?.workoutId === "rec-30" &&
    chatLog.at(-1).draft.status === "pending" &&
    wj.card.includes("<svg") &&
    wj.card.includes('value="save"') &&
    !chatLog.at(-1).changes.length,
  "text-form tool calls from Workers AI are run, and a swap shows a preview first",
);
await post("/watts-next/coach", { q: "yes" });
gp = JSON.parse(store.get("watts:plan"));
chatLog = JSON.parse(store.get("watts:chat"));
assert(
  allSessions(gp).find((x) => x.date === wFut[2].date).workoutId === "rec-30" &&
    chatLog.at(-1).text.includes("Saved Easy spin 30") &&
    !Object.keys(gp.custom || {}).some((k) => gp.custom[k].name === "Easy spin 30"),
  '"yes" puts the library workout on the day (not a copy)',
);
// Two swaps in one answer (a reshuffle) still happen at once, and both results go back to the model.
W.text = [
  `[set_ride(date="${wFut[2].date}", workout_id="end-60"), set_ride(date="${wFut[3].date}", workout_id="rec-30")]`,
  "Swapped both.",
];
await post("/watts-next/coach", { q: "swap both please" });
gp = JSON.parse(store.get("watts:plan"));
chatLog = JSON.parse(store.get("watts:chat"));
assert(
  allSessions(gp).find((x) => x.date === wFut[2].date).workoutId === "end-60" &&
    allSessions(gp).find((x) => x.date === wFut[3].date).workoutId === "rec-30" &&
    chatLog.at(-1).changes.length === 2 &&
    !chatLog.at(-1).draft,
  "several swaps in one answer happen at once",
);
W.text = [`{"name": "skip_ride", "parameters": {"date": "${wFut[3].date}"}}`, ""];
await post("/watts-next/coach", { q: "skip it" });
gp = JSON.parse(store.get("watts:plan"));
chatLog = JSON.parse(store.get("watts:chat"));
assert(
  chatLog.at(-1).text.startsWith("Done: ") && !chatLog.at(-1).text.includes("{") && chatLog.at(-1).changes.length === 1,
  "JSON-form calls run too; an empty final answer lists the changes",
);
W.text = ['Sure: set_ride(date="tomorrow"'];
await post("/watts-next/coach", { q: "broken" });
chatLog = JSON.parse(store.get("watts:chat"));
assert(
  !chatLog.at(-1).text.includes("set_ride") && chatLog.at(-1).text.includes("Your plan is unchanged"),
  "unparseable call syntax is never shown",
);
delete W.text;
// slow AI: the answer has a time budget (scaled down here), Gemma 4 hanging hands over to Llama 4 Scout
env.COACH_TIME_SCALE = 0.01;
W.gemma = "slow";
let t0 = Date.now();
r = await post("/watts-next/coach", { q: "slow gemma", cid: "slow1abc" }, { accept: "application/json" });
let rj = await r.json();
assert(
  rj.via === "workers-ai" && rj.reply === "Backup coach here: your week looks fine." && Date.now() - t0 < 2000,
  "Gemma 4 too slow: Llama 4 Scout answers within the time budget",
);
W.hang = true;
t0 = Date.now();
r = await post("/watts-next/coach", { q: "all slow", cid: "slow2abc" }, { accept: "application/json" });
rj = await r.json();
assert(
  r.status === 200 &&
    rj.error &&
    rj.reply.startsWith("The coach took too long to answer") &&
    rj.reply.includes("Your plan is unchanged") &&
    Date.now() - t0 < 2000,
  "both too slow: a real message, not a dropped request",
);
{
  // the daily note and the AI daily review have a time limit too when the rider waits for them
  let t1 = Date.now(),
    noteErr = null;
  await dailyNote(D1.wrap(env), JSON.parse(store.get("watts:plan")), gToday, null, { timeoutMs: 300 }).catch(
    (e) => (noteErr = e),
  );
  assert(noteErr?.timeout && Date.now() - t1 < 1500, "a slow daily note gives up within its time limit");
  t1 = Date.now();
  let slowWhy = null;
  const slowAdapt = await aiAdapt(
    D1.wrap(env),
    JSON.parse(store.get("watts:plan")),
    gToday,
    { band: "go" },
    null,
    null,
    { timeoutMs: 300, onFail: (w) => (slowWhy = w) },
  );
  assert(slowAdapt === null && Date.now() - t1 < 1500, "a slow AI review gives up in time, so the rules adapt instead");
  assert(slowWhy === "it took too long", "and says why");
}
W.gemma = "down";
delete W.hang;
delete env.COACH_TIME_SCALE;
// the page can check back for a reply it didn't receive, and a resent message isn't answered twice
rj = await (await req("/watts-next/coach/reply?cid=slow1abc")).json();
assert(
  rj.reply === "Backup coach here: your week looks fine." && rj.via === "workers-ai",
  "a reply can be fetched by its message id",
);
assert((await (await req("/watts-next/coach/reply?cid=nothere1")).json()).pending === true, "no reply yet: pending");
const nW = W.calls.length,
  nLog = JSON.parse(store.get("watts:chat")).length;
rj = await (
  await post("/watts-next/coach", { q: "slow gemma", cid: "slow1abc" }, { accept: "application/json" })
).json();
assert(
  rj.reply === "Backup coach here: your week looks fine." &&
    W.calls.length === nW &&
    JSON.parse(store.get("watts:chat")).length === nLog,
  "the same message sent again gets the saved answer, nothing runs twice",
);
html = await (await req("/watts-next/coach")).text();
assert(
  html.includes("/reply?cid=") && html.includes("AbortController") && html.includes('class="msg model err"'),
  "the page checks back when a reply doesn't arrive, and failed answers look like errors",
);
W.fail = true;
await post("/watts-next/coach", { q: "both down" });
assert(
  JSON.parse(store.get("watts:chat")).at(-1).text.includes("Your plan is unchanged"),
  "both down: a plain error, plan unchanged",
);
W.fail = false;
env.AI = G.ai;
assert(
  JSON.stringify(
    toolCalls({
      choices: [{ message: { tool_calls: [{ function: { name: "skip_ride", arguments: '{"date":"2026-12-01"}' } }] } }],
    }),
  ) === '[{"name":"skip_ride","args":{"date":"2026-12-01"}}]' &&
    toolCalls({ tool_calls: [{ name: "x", arguments: { a: 1 } }] })[0].args.a === 1 &&
    toolCalls({ response: "hi" }).length === 0,
  "tool calls: both reply shapes",
);
{
  const N = ["set_ride", "find_workouts", "skip_ride", "strength_day"];
  const t = textCalls(
    `OK.\n[set_ride(date="2026-11-28", workout_id="rec-30"), find_workouts(category="recovery", max_minutes=66)]`,
    N,
  );
  assert(
    JSON.stringify(t.calls) ===
      '[{"name":"set_ride","args":{"date":"2026-11-28","workout_id":"rec-30"}},{"name":"find_workouts","args":{"category":"recovery","max_minutes":66}}]' &&
      t.text === "OK.",
    "Python-style calls in text are parsed and removed",
  );
  assert(
    textCalls('<|python_start|>strength_day(date="2026-12-02", undo=False)<|python_end|>', N).calls[0].args.undo ===
      false &&
      textCalls("No set_ride needed (rest instead).", N).calls.length === 0 &&
      textCalls('{"name":"other","parameters":{}}', N).calls.length === 0,
    "special tokens, booleans, prose and unknown tools",
  );
}
{
  const notePlan = JSON.parse(store.get("watts:plan"));
  const n1 = await dailyNote(
    { USERS, AI: { run: async (m, i) => ({ response: i.tools ? "x" : "Backup note: ride easy today." }) } },
    notePlan,
    gToday,
    { ftp: 230 },
  );
  assert(n1 === "Backup note: ride easy today.", "the daily note comes from Workers AI");
}
assert(
  toTools([{ name: "t", description: "d", parameters: { type: "OBJECT", properties: { n: { type: "INTEGER" } } } }])[0]
    .parameters.properties.n.type === "integer",
  "tool schemas are converted to JSON Schema",
);
r = await post("/watts-next/coach", { q: "How is my week?" }, { accept: "application/json" });
const cj = await r.json();
assert(
  r.status === 200 && cj.reply === "Your week looks good." && Array.isArray(cj.changes),
  "the page's script gets the reply as JSON",
);
html = await (await req("/watts-next/coach")).text();
assert(
  html.includes('id="chat"') && html.includes("Coach is typing") && html.includes('accept: "application/json"'),
  "coach page shows your message and a typing indicator while waiting",
);
r = await post("/watts-next/coach", { clear: "1" });
assert(store.get("watts:chat") == null, "clear chat");

// --- AI-built plan ---
html = await (await req("/watts-next/plan/new")).text();
assert(
  html.includes('name="builder" value="ai"') && html.includes("Training rules"),
  "with an AI available, the plan form offers the AI coach",
);
assert(
  html.includes('data-busy-ai="[&quot;The AI coach is building your plan&quot;') &&
    html.includes("Checking every week against the training rules") &&
    html.includes('document.addEventListener("submit"'),
  "building a plan shows a loading screen with changing texts",
);
// A stand-in coach: easy rides everywhere, one sweet spot on the first free day of each week.
// Week 2 deliberately puts a hard ride on the strength day (fixed in place), week 3 has no rides at all, even
// when asked again (so it keeps the rules' workouts), and week 5 has none the first time but is fine on the retry.
const addDaysT = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const aiPick = (prompt) => {
  const picks = {};
  for (const line of prompt.split("\n").filter((l) => l.startsWith("Week "))) {
    const wn = Number(line.match(/^Week (\d+)/)[1]);
    const retry = prompt.includes("Your previous answer for these weeks broke rules");
    if (wn === 3 || (wn === 5 && !retry)) continue;
    const slots = [...line.matchAll(/(\d{4}-\d{2}-\d{2}) up to (\d+) min( \(strength day)?/g)].map((m) => ({
      date: m[1],
      min: Number(m[2]),
      strength: !!m[3],
    }));
    let hardDone = false;
    slots.forEach((sl, i) => {
      const prevStrength = i > 0 && slots[i - 1].strength && slots[i - 1].date === addDaysT(sl.date, -1);
      const canHard = !hardDone && !sl.strength && !prevStrength && i > 0 && i < slots.length - 1;
      const forceBad = wn === 2 && sl.strength;
      const pool = WORKOUTS.filter(
        (w) =>
          w.duration <= Math.min(sl.min, sl.strength ? 60 : 999) * 60 &&
          (canHard || forceBad ? w.cat === "sweetspot" : w.cat === "endurance"),
      );
      const w = pool[0];
      if (!w) return;
      if (canHard) hardDone = true;
      picks[sl.date] = w.id;
    });
  }
  return (
    "```json\n" +
    JSON.stringify({ summary: "Mostly steady endurance with one sweet spot a week.", plan: picks }) +
    "\n```"
  );
};
G.planFn = aiPick;
const aiForm = {
  type: "fitness",
  level: "intermediate",
  day1: "60",
  day2: "60",
  day3: "60",
  day4: "60",
  day6: "120",
  day7: "90",
  strength: "4",
  builder: "ai",
};
r = await post("/watts-next/plan", aiForm);
let aip = JSON.parse(store.get("watts:plan"));
const buildCalls = G.calls
  .filter((c) => c.body.systemInstruction.parts[0].text.includes("building a structured training plan"))
  .slice(-2);
const aiCall = buildCalls[0];
assert(
  buildCalls.length === 2 &&
    buildCalls[1].body.contents[0].parts[0].text.includes("Your previous answer for these weeks broke rules:\n") &&
    buildCalls[1].body.contents[0].parts[0].text.includes("\nWeek 2: hard ride on strength day") &&
    buildCalls[1].body.contents[0].parts[0].text.includes("\nWeek 3: no rides\nWeek 5: no rides") &&
    !/^Week 4:/m.test(buildCalls[1].body.contents[0].parts[0].text),
  "weeks that broke a rule are asked for again, with the rule named",
);
assert(
  aiCall.body.contents[0].parts[0].text.includes("Rest days (no ride): ") &&
    aiCall.body.systemInstruction.parts[0].text.includes("at least one full day off every week"),
  "the AI is told the rest days",
);
assert(
  !aiCall.body.tools &&
    aiCall.body.systemInstruction.parts[0].text.includes("never two hard rides on consecutive days") &&
    aiCall.body.contents[0].parts[0].text.includes("ss-") &&
    aiCall.body.contents[0].parts[0].text.includes("(strength day: easy only"),
  "the AI gets the rules, the weeks with strength days and the library",
);
assert(
  aip.builder === "ai" &&
    aip.aiSummary === "Mostly steady endurance with one sweet spot a week." &&
    aip.weeks[2].ai === false &&
    aip.weeks[2].aiIssue === "no rides" &&
    aip.weeks[4].ai === true &&
    !aip.weeks[4].aiFixed &&
    aip.weeks.filter((w) => w.ai).length >= 10,
  "AI plan: good weeks use its picks, a week fixed on the retry too, the week that still broke a rule doesn't",
);
assert(
  aip.weeks[1].ai === true &&
    aip.weeks[1].aiFixed[0].includes("hard ride on strength day") &&
    aip.weeks[1].sessions.every(
      (x) =>
        !(
          workoutById(x.workoutId).cat === "sweetspot" &&
          aip.strength.includes(((new Date(x.date + "T12:00:00Z").getUTCDay() + 6) % 7) + 1)
        ),
    ),
  "a small slip (hard ride on a strength day) is fixed in place",
);
{
  const t2 = buildCalls[1].body.contents[0].parts[0].text;
  assert(
    /only 1 key session in a (Build|Peak) week \(use 2\)/.test(t2) &&
      t2.includes("unused (easy days use their time)") &&
      t2.includes("three weeks running (vary it)"),
    "weaker weeks (too few key sessions, short easy days, repeats) are asked for again too",
  );
  assert(
    /Build\. Key sessions: 2/.test(aiCall.body.contents[0].parts[0].text) &&
      aiCall.body.systemInstruction.parts[0].text.includes("Vary the weeks") &&
      aiCall.body.systemInstruction.parts[0].text.includes("An easy day still uses its time"),
    "the AI is told the key sessions, to use easy days' time and to vary the weeks",
  );
  const wdOf = (d) => ((new Date(d + "T12:00:00Z").getUTCDay() + 6) % 7) + 1;
  const aiWeeks = aip.weeks.filter((w) => w.ai && !w.recovery && w.phase !== "taper");
  const satShort = aiWeeks
    .flatMap((w) => w.sessions)
    .filter(
      (x) =>
        x.status === "planned" &&
        wdOf(x.date) === 6 &&
        !isHardId(x.workoutId) &&
        workoutById(x.workoutId).duration < 3600 * 0.9,
    );
  assert(!satShort.length, "short easy rides on days with more time are lengthened");
  const byWd = (w) => Object.fromEntries(w.sessions.map((x) => [wdOf(x.date), x.workoutId]));
  let rep3 = 0;
  for (let i = 2; i < aip.weeks.length; i++) {
    const [a, b, c] = [aip.weeks[i - 2], aip.weeks[i - 1], aip.weeks[i]].map(byWd);
    if (aip.weeks[i].ai) rep3 += Object.keys(c).filter((d) => a[d] && a[d] === b[d] && b[d] === c[d]).length;
  }
  assert(rep3 === 0, "no AI week repeats a workout on the same weekday three weeks running");
}
const rulesPlan = generatePlan(
  { goal: { type: "fitness" }, level: "intermediate", days: aip.days, strength: aip.strength },
  aip.created,
);
assert(
  JSON.stringify(aip.weeks[2].sessions.map((x) => x.workoutId)) ===
    JSON.stringify(rulesPlan.weeks[2].sessions.map((x) => x.workoutId)),
  "the broken week keeps the rules' workouts",
);
const aw = aip.weeks.find((w) => w.ai && w.sessions.length >= 4);
assert(
  aw.sessions.filter((x) => workoutById(x.workoutId).cat === "sweetspot").length === 1 &&
    aw.sessions.find((x) => workoutById(x.workoutId).cat === "sweetspot").role === "quality" &&
    aw.sessions.some((x) => x.role === "long"),
  "AI picks get roles like the rules' sessions",
);
assert(r.headers.get("location").includes("ai=some"), "the result is passed on");
html = await (await req("/watts-next/?made=1&ai=some")).text();
assert(html.includes("The AI coach picked most workouts"), "Today says how the AI build went");
html = await (await req("/watts-next/plan")).text();
assert(
  html.includes("Built by the AI coach") &&
    html.includes("Mostly steady endurance") &&
    html.includes("Week 3 uses the rules&#39; workouts (no rides)") &&
    html.includes("Week 2: adjusted to fit the rules (hard ride on strength day"),
  "the plan page says which weeks didn't pass and why, and what was adjusted",
);
html = await (await req("/watts-next/plan/new")).text();
assert(html.includes('name="builder" value="ai" checked'), "the form remembers the AI choice");
// changing the week asks the AI again for the weeks from today
const nAi = G.calls.length;
r = await post("/watts-next/plan/week", {
  day1: "60",
  day2: "60",
  day3: "60",
  day4: "60",
  day6: "120",
  day7: "90",
  strength: "4",
});
assert(
  G.calls.length >= nAi + 1 &&
    G.calls.length <= nAi + 2 &&
    G.calls.slice(nAi).every((c) => !c.body.tools) &&
    r.headers.get("location").includes("ai="),
  "changing the week re-asks the AI for an AI-built plan",
);
{
  // this week only, on an AI-built plan: the AI is asked again for this week alone
  const nT = G.calls.length;
  const wdA =
    ((new Date(
      new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Vilnius" }).format(new Date()) + "T12:00:00Z",
    ).getUTCDay() +
      6) %
      7) +
    1;
  r = await post(
    "/watts-next/plan/thisweek",
    Object.fromEntries(Array.from({ length: 7 }, (_, i) => ["day" + (i + 1), "75"])),
  );
  const tCall = G.calls
    .slice(nT)
    .find((c) => c.body?.systemInstruction?.parts[0].text.includes("building a structured training plan"));
  const wl = tCall ? tCall.body.contents[0].parts[0].text.split("\n").filter((l) => /^Week \d+:/.test(l)) : [];
  assert(
    r.headers.get("location").includes("thisweek=1") &&
      (wdA >= 6 || (tCall && wl.length === 1 && wl[0].includes("up to 75 min"))),
    "this week only on an AI plan: the AI picks this week's rides with the new time",
  );
  await post("/watts-next/plan/thisweek", { reset: "1" });
}
// --- AI daily adjustments (on with an AI-built plan) ---
aip = JSON.parse(store.get("watts:plan"));
assert(aip.aiDaily === true, "an AI-built plan has AI daily adjustments on");
html = await (await req("/watts-next/plan")).text();
assert(html.includes("Daily adjustments") && html.includes("Use the training rules"), "the Plan page shows the switch");
const tdA = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Vilnius" }).format(new Date());
const upA = allSessions(aip).filter((x) => x.date >= tdA && x.status === "planned");
const easyA = upA.find((x) => !["endurance", "recovery"].includes(workoutById(x.workoutId).cat)) || upA[0];
const recA = WORKOUTS.find((w) => w.cat === "recovery" && w.duration <= 30 * 60);
// a hard ride the day before or after an existing hard ride breaks a rule
const nextToHard = upA.find(
  (x) =>
    !["endurance", "recovery"].includes(workoutById(x.workoutId).cat) === false &&
    upA.some(
      (y) =>
        y !== easyA &&
        !["endurance", "recovery"].includes(workoutById(y.workoutId).cat) &&
        (y.date === addDaysT(x.date, 1) || y.date === addDaysT(x.date, -1)),
    ),
);
const vo2 = WORKOUTS.find((w) => w.cat === "vo2max" && w.duration <= 45 * 60);
let dailyPrompt = "";
G.dailyFn = (p) => {
  dailyPrompt = p;
  return JSON.stringify({
    note: "Legs are tired, so keep today light.",
    changes: [
      { action: "swap", date: easyA.date, workout_id: recA.id, why: "sore legs from the last hard day" },
      ...(nextToHard ? [{ action: "swap", date: nextToHard.date, workout_id: vo2.id, why: "more intensity" }] : []),
      { action: "swap", date: "2020-01-01", workout_id: recA.id, why: "the past" },
    ],
  });
};
r = await post("/watts-next/checkin", { feel: "2" });
aip = JSON.parse(store.get("watts:plan"));
const swappedA = allSessions(aip).find((x) => x.date === easyA.date);
assert(
  dailyPrompt.includes("Readiness today") &&
    dailyPrompt.includes("Check-in today: feels 2/5") &&
    dailyPrompt.includes("Library (id|category"),
  "the AI gets readiness, the check-in and the library",
);
assert(
  swappedA.workoutId === recA.id &&
    swappedA.adapted === "ai" &&
    aip.log.some((l) => l.kind === "ai" && l.text.includes("Sore legs from the last hard day.")),
  "the AI's change is applied and explained",
);
assert(nextToHard, "test setup: an easy day next to a hard one");
assert(
  workoutById(allSessions(aip).find((x) => x.date === nextToHard.date).workoutId).id !== vo2.id,
  "a change that breaks a rule is undone",
);
assert(
  aip.note.text === "Easy day today: keep it relaxed." && aip.readiness.by === "ai",
  "a change was undone: the AI's note may not match the plan, so the note is written afresh",
);
assert(
  /\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d{4}-\d{2}-\d{2}: /.test(dailyPrompt) &&
    /Today is (Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d{4}/.test(dailyPrompt),
  "the AI sees the weekday of every date",
);
html = await (await req("/watts-next/")).text();
assert(html.includes("The AI coach reviewed today"), "Today says the AI coach decided");
// restore puts the ride back
G.dailyFn = () =>
  JSON.stringify({ note: "Feeling better.", changes: [{ action: "restore", date: easyA.date, why: "recovered" }] });
await post("/watts-next/checkin", { feel: "5" });
aip = JSON.parse(store.get("watts:plan"));
assert(
  allSessions(aip).find((x) => x.date === easyA.date).workoutId === easyA.workoutId,
  "restore brings back the planned ride",
);
assert(aip.note.text === "Feeling better.", "every change kept: the AI's note is today's note");
// the AI can't answer: the rules adapt
G.dailyFn = () => "no";
await post("/watts-next/checkin", { feel: "3" });
aip = JSON.parse(store.get("watts:plan"));
assert(aip.readiness.by === "rules-fallback", "AI unavailable: the rules adapt instead");
html = await (await req("/watts-next/")).text();
assert(html.includes("the training rules adjusted today"), "and Today says so");
assert(
  aip.readiness.aiError === "Gemma 4's answer couldn't be read" &&
    /\(Gemma 4(&#39;|')s answer couldn(&#39;|')t be read\)/.test(html),
  "Today says why the AI coach couldn't answer, behind a small warning sign",
);
assert(
  html.includes('class="warnbtn"') &&
    html.includes('id="aiwarn-pop"') &&
    !/<p class="note[^"]*">\s*The AI coach couldn/.test(html),
  "the reason sits in the warning sign's popover, not as a line on the card",
);
{
  // The loading screen's news (live.ts): the same check-in, sent with fetch, streams what happens and ends with the page to open.
  const LIVE = { accept: "application/x-ndjson" };
  const lines = async (res) =>
    (await res.text())
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l));
  r = await post("/watts-next/checkin", { feel: "3" }, LIVE);
  let news = await lines(r);
  assert(
    r.status === 200 &&
      r.headers.get("content-type") === "application/x-ndjson" &&
      news[0].home === "/watts-next/" &&
      news.at(-1).go === "/watts-next/",
    "live: a check-in answers with news, then the page to open",
  );
  assert(
    news
      .filter((x) => x.say)
      .map((x) => x.say)
      .join() === "Llama 4 Scout gave an answer the app can't use. Asking Gemma 4…",
    "live: the rider hears when a backup takes over",
  );
  r = await post("/watts-next/plan", { builder: "rules" }, LIVE);
  news = await lines(r);
  assert(
    news.at(-1).html?.startsWith("<!") && news.at(-1).html.includes('class="flash err"'),
    "live: a form with an error is shown in place",
  );
  r = await post("/watts-next/checkin", { feel: "3" }, { ...LIVE, origin: "https://evil.example" });
  assert(
    (await lines(r)).every((x) => !x.say),
    "live: another site's form does nothing",
  );
  const said = [],
    at = [],
    t = Date.now(),
    env3 = { ...env, say: (x) => said.push(x), AI: { run: (m) => (at.push(m), new Promise(() => {})) } };
  let why = "";
  await aiAdapt(env3, JSON.parse(store.get("watts:plan")), aip.readiness.date, { band: "go" }, null, null, {
    timeoutMs: 2400,
    onFail: (w) => (why = w),
  });
  assert(
    at.length === 2 &&
      Date.now() - t < 4000 &&
      said.join() === "Llama 4 Scout took too long. Asking Gemma 4…" &&
      why === "Llama 4 Scout and Gemma 4 took too long",
    "live: a slow model hands over, and Today names every AI that was asked",
  );
}
{
  // The first model's answer unreadable: the backup AI answers instead, even when it hands back an already parsed object
  const env2 = {
    ...env,
    AI: {
      run: async (m) => ({
        response: m === AI_CONFIG.firstModel ? "no" : { note: "Backup says ride easy.", changes: [] },
      }),
    },
  };
  const res = await aiAdapt(env2, JSON.parse(store.get("watts:plan")), aip.readiness.date, { band: "go" }, null, null, {
    timeoutMs: 5000,
  });
  assert(
    res?.via === "workers-ai" && res.note === "Backup says ride easy.",
    "unreadable JSON: the backup AI answers instead",
  );
}
assert(
  aip.readiness.aiTries === 1 && html.includes("It will try again in a few minutes"),
  "and that it will try again",
);
{
  const r0 = aip.readiness,
    at = Date.parse(r0.at);
  assert(!aiRetryDue(aip, r0.date, at + 60000), "no retry within 10 minutes");
  assert(aiRetryDue(aip, r0.date, at + 11 * 60000), "a retry is due after 10 minutes");
  assert(!aiRetryDue({ ...aip, readiness: { ...r0, aiTries: 3 } }, r0.date, at + 11 * 60000), "at most 3 tries a day");
  assert(
    !aiRetryDue({ ...aip, readiness: { ...r0, by: "ai" } }, r0.date, at + 11 * 60000),
    "no retry once the AI answered",
  );
  // the background retry on a Today visit
  aip.readiness.at = new Date(Date.now() - 11 * 60000).toISOString();
  store.set("watts:plan", JSON.stringify(aip));
  G.dailyFn = () => JSON.stringify({ note: "Back again.", changes: [] });
  const waits = [];
  await worker.fetch(new Request(O + "/watts-next/", { headers: { cookie } }), env, {
    waitUntil: (p) => waits.push(p),
  });
  await Promise.all(waits);
  aip = JSON.parse(store.get("watts:plan"));
  assert(
    waits.length === 1 && aip.readiness.by === "ai" && !aip.readiness.aiError,
    "a Today visit retries the AI review in the background",
  );
}
{
  // a change on a day page after today's note: the note is written again in the background
  let pn = JSON.parse(store.get("watts:plan"));
  const tdN = pn.readiness.date;
  const { noteSig, noteStale, noteFor, phaseNotes } = await import("../src/watts/today/daily.js");
  const session = { date: tdN, workoutId: "test", status: "planned" };
  const phases = { weeks: [{ sessions: [session] }], readiness: { date: tdN } };
  phases.note = noteFor(phases, tdN, "Morning advice");
  phases.readiness.checkin = { feel: 4 };
  const { noteDue, renewNote } = await import("../src/watts/today/daily.js");
  {
    const p = {
      goal: { type: "fitness" },
      start: tdN,
      days: {},
      log: [],
      strength: [],
      weeks: [
        {
          n: 1,
          start: tdN,
          phase: "base",
          sessions: [{ date: tdN, workoutId: "vo2-5x3", status: "planned", role: "quality" }],
        },
      ],
      readiness: { date: tdN, score: 80, band: "go", reasons: [], at: new Date().toISOString() },
    };
    p.note = noteFor(p, tdN, "Morning advice");
    assert(!noteDue(p, tdN), "before the check-in the morning's note is enough");
    const own = phaseNotes(p, tdN).before.text;
    assert(
      own !== "Morning advice" && /Today's ride is /.test(own),
      "Before never repeats the morning's note: it's about the workout until it has its own",
    );
    assert(
      phaseNotes({ ...p, note: { ...p.note, sig: "old" } }, tdN).before.stale,
      "a changed workout says the coach is at it on Before too, also without a check-in",
    );
    p.readiness.checkin = { feel: 4 };
    assert(noteDue(p, tdN), "after the check-in, Before's own note is due");
    const kv = new Map([["watts:plan", JSON.stringify(p)]]),
      asked = [];
    const USERS = {
      get: async (k, t) => (kv.has(k) ? (t === "json" ? JSON.parse(kv.get(k)) : kv.get(k)) : null),
      put: async (k, v) => void kv.set(k, v),
      delete: async (k) => void kv.delete(k),
    };
    await renewNote(
      {
        USERS,
        AI: {
          run: async (_, q) => (
            asked.push(JSON.stringify(q)),
            { response: "Start the first rep a touch easy. Have a banana before." }
          ),
        },
      },
      tdN,
      null,
    );
    const after = JSON.parse(kv.get("watts:plan")),
      two = phaseNotes(after, tdN);
    assert(
      two.before.text.startsWith("Start the first rep") &&
        two.morning.text === "Morning advice" &&
        !noteDue(after, tdN),
      "Before gets its own note and the morning's stays",
    );
    assert(
      asked[0].includes("NOTE MOMENT: after the check-in") &&
        asked[0].includes("fuelling") &&
        asked[0].includes("Morning advice"),
      "the AI knows which note it writes, how to fuel, and what it said before",
    );
    kv.set("watts:plan", JSON.stringify(p));
    await renewNote(
      {
        USERS,
        AI: {
          run: async () => {
            throw new Error("busy");
          },
        },
      },
      tdN,
      null,
    );
    assert(!noteDue(JSON.parse(kv.get("watts:plan")), tdN), "no AI answer: not asked again on every visit");
  }
  phases.note = noteFor(phases, tdN, "Ride advice");
  session.status = "done";
  phases.note = noteFor(phases, tdN, "Recap");
  const notes = phaseNotes(phases, tdN);
  const credited = phaseNotes(phases, tdN, "Completed for short attacks.");
  assert(
    credited.after.text === "Recap Completed for short attacks." &&
      credited.before.text === notes.before.text &&
      credited.morning.text === notes.morning.text,
    "only the post-workout tab credits the completed suggestion",
  );
  assert(
    notes.morning.text === "Morning advice" && notes.before.text === "Ride advice" && notes.after.text === "Recap",
    "each Today tab keeps its own coach note",
  );
  assert(!Object.keys(phaseNotes(phases, addDaysT(tdN, 1))).length, "yesterday's notes stay off Today");
  pn.note = { date: tdN, text: "Old note about the old plan.", v: 3, sig: noteSig(pn, tdN) };
  store.set("watts:plan", JSON.stringify(pn));
  const skipDay = allSessions(pn).find((x) => x.date > tdN && x.date < addDaysT(tdN, 7) && x.status === "planned");
  const waits = [];
  const fd = new URLSearchParams({ action: "skip" });
  await worker.fetch(
    new Request(O + "/watts-next/day/" + skipDay.date, {
      method: "POST",
      body: fd,
      headers: { cookie, origin: O, "content-type": "application/x-www-form-urlencoded" },
    }),
    env,
    { waitUntil: (p) => waits.push(p) },
  );
  pn = JSON.parse(store.get("watts:plan"));
  assert(
    allSessions(pn).find((x) => x.date === skipDay.date).status === "skipped" &&
      noteStale(pn, tdN) &&
      waits.length === 1,
    "a plan change makes today's note out of date and starts a rewrite",
  );
  await Promise.all(waits);
  pn = JSON.parse(store.get("watts:plan"));
  assert(
    pn.note.text !== "Old note about the old plan." && !noteStale(pn, tdN),
    "the note is written again for the changed plan",
  );
  // until it's rewritten, Today says so
  pn.note = { ...pn.note, text: "Obsolete workout advice", sig: "something else" };
  store.set("watts:plan", JSON.stringify(pn));
  const htmlN = await (await req("/watts-next/")).text();
  {
    // changed twice in a row: the page that waits for the note starts the next one itself
    const kept = store.get("watts:plan"),
      jobs = [],
      ask = () =>
        worker.fetch(new Request(O + "/watts-next/refresh/status?note=1", { headers: { cookie } }), env, {
          waitUntil: (p) => jobs.push(p),
        });
    const first = await (await ask()).json();
    await Promise.all(jobs);
    assert(
      !first.done &&
        jobs.length &&
        (await (await ask()).json()).done &&
        !/Obsolete/.test(JSON.parse(store.get("watts:plan")).note.text),
      "waiting for the note also gets it written",
    );
    store.set("watts:plan", kept);
  }
  assert(
    htmlN.includes("Coach is reviewing your updated plan") && !htmlN.includes("Obsolete workout advice"),
    "Today says the note is being updated",
  );
}
// switch it off
const nD = G.calls.length;
r = await post("/watts-next/plan/daily", { ai: "0" });
aip = JSON.parse(store.get("watts:plan"));
assert(
  r.headers.get("location").endsWith("/plan?daily=1") &&
    aip.aiDaily === false &&
    aip.readiness.by === "rules" &&
    !G.calls.slice(nD).some((c) => c.body.systemInstruction?.parts[0].text.includes("Each morning")),
  "switching to the rules: no AI review",
);
html = await (await req("/watts-next/plan?daily=1")).text();
assert(
  html.includes("The training rules now make the daily adjustments") && html.includes("Let the AI coach decide"),
  "the Plan page confirms the switch",
);
r = await post("/watts-next/plan/daily", { ai: "1" });
assert(
  JSON.parse(store.get("watts:plan")).aiDaily === true &&
    G.calls.at(-1).body.systemInstruction.parts[0].text.includes("Each morning"),
  "switching on runs the AI review right away",
);
{
  const plan = { days: { 1: 60, 2: 60, 3: 60, 4: 60 }, strength: [3], weeks: [{ start: "2026-12-07", sessions: [] }] };
  const ss = WORKOUTS.find((w) => w.cat === "sweetspot" && w.duration <= 3600).id,
    en = WORKOUTS.find((w) => w.cat === "endurance" && w.duration <= 3600).id;
  const mk = (pairs) =>
    (plan.weeks[0].sessions = pairs.map(([date, workoutId]) => ({ date, workoutId, status: "planned" })));
  mk([
    ["2026-12-07", ss],
    ["2026-12-08", en],
  ]);
  assert(windowProblems(plan, "2026-12-07", "2026-12-13").size === 0, "window check: fine week");
  mk([
    ["2026-12-07", ss],
    ["2026-12-08", ss],
  ]);
  assert(
    [...windowProblems(plan, "2026-12-07", "2026-12-13")].some((p) => p.startsWith("back to back")),
    "window check: back to back",
  );
  mk([["2026-12-10", ss]]);
  assert(
    [...windowProblems(plan, "2026-12-07", "2026-12-13")].some((p) => p.startsWith("after strength")),
    "window check: day after strength",
  );
}
{
  // the AI's daily review leaves rides you chose yourself alone, even on a rest-readiness day
  const ap2 = JSON.parse(store.get("watts:plan"));
  const up2 = allSessions(ap2).filter((x) => x.date >= tdA && x.status === "planned");
  const mineS = up2[0];
  mineS.adapted = "manual";
  const keepId = mineS.workoutId;
  const was = G.dailyFn;
  G.dailyFn = () =>
    JSON.stringify({
      note: "x",
      changes: [
        { action: "swap", date: mineS.date, workout_id: recA.id, why: "easier" },
        { action: "skip", date: mineS.date, why: "rest" },
      ],
    });
  const res = await aiAdapt(D1.wrap(env), ap2, mineS.date, { band: "rest" }, null, null);
  G.dailyFn = was;
  assert(
    res && res.rejected === 2 && mineS.workoutId === keepId && mineS.status === "planned",
    "AI daily: a ride you set yourself isn't swapped, skipped or rested away",
  );
}
{
  // a ride the AI coach takes off is the coach's rest day (Progress doesn't count it as missed)
  const ap3 = JSON.parse(store.get("watts:plan"));
  const s3 = allSessions(ap3).find((x) => x.date >= tdA && x.status === "planned" && x.adapted !== "manual");
  const was = G.dailyFn;
  G.dailyFn = () => JSON.stringify({ note: "x", changes: [{ action: "skip", date: s3.date, why: "tired" }] });
  await aiAdapt(D1.wrap(env), ap3, s3.date, { band: "ready" }, null, null);
  G.dailyFn = was;
  assert(s3.status === "skipped" && s3.adapted === "rest-day", "AI daily: a skip is marked as the coach's rest day");
}
// an unreadable answer: the rules plan, and it says so
G.planFn = () => "Sorry, I can't.";
r = await post("/watts-next/plan", aiForm);
aip = JSON.parse(store.get("watts:plan"));
assert(
  r.headers.get("location").includes("ai=none") &&
    aip.weeks.every((w) => w.ai === undefined) &&
    allSessions(aip).length > 20,
  "unreadable AI answer: the rules' plan is kept",
);
// --- this week only ---
{
  r = await post("/watts-next/plan", {
    type: "fitness",
    level: "intermediate",
    day1: "60",
    day2: "60",
    day3: "60",
    day4: "60",
    day5: "60",
    day6: "120",
    day7: "90",
    strength: "4",
  });
  const tw = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Vilnius" }).format(new Date());
  const wdT = ((new Date(tw + "T12:00:00Z").getUTCDay() + 6) % 7) + 1;
  let pw = JSON.parse(store.get("watts:plan"));
  const usual = JSON.stringify(pw.days);
  html = await (await req("/watts-next/plan")).text();
  assert(
    html.includes("/plan/thisweek") && html.includes("Your usual week") && html.includes("planmenu"),
    "the Plan page links to changing this week only",
  );
  html = await (await req("/watts-next/plan/thisweek")).text();
  assert(
    html.includes("This week only") && html.includes(`name="day${wdT}"`) && (wdT === 1 || html.includes("dayopt past")),
    "the page has a time for each day left this week; past days are locked",
  );
  const curW = pw.weeks.find((w) => tw >= w.start && tw <= addDaysT(w.start, 6));
  const hadEvents = curW.sessions.filter((x) => x.date >= tw && x.eventId != null).length;
  const nDelW = calls.filter((c) => c.init.method === "DELETE").length;
  const none = Object.fromEntries(Array.from({ length: 7 }, (_, i) => ["day" + (i + 1), "0"]));
  r = await post("/watts-next/plan/thisweek", none);
  pw = JSON.parse(store.get("watts:plan"));
  const cw = pw.weeks.find((w) => w.n === curW.n);
  assert(
    r.headers.get("location").includes("/plan?thisweek=1") &&
      JSON.stringify(pw.days) === usual &&
      !cw.sessions.some((x) => x.date >= tw && x.status === "planned"),
    "no time left this week: no rides from today, the usual week stays",
  );
  assert(
    calls.filter((c) => c.init.method === "DELETE").length === nDelW + hadEvents,
    "the removed rides leave the Intervals.icu calendar",
  );
  assert(
    pw.weeks.filter((w) => w.n !== cw.n).every((w) => !w.days),
    "only this week changes",
  );
  html = await (await req("/watts-next/plan?thisweek=1")).text();
  assert(
    html.includes("This week now uses the time you set for it") && html.includes('class="oneoff"'),
    "the Plan page confirms it and marks the week",
  );
  const more = Object.fromEntries(Array.from({ length: 7 }, (_, i) => ["day" + (i + 1), "75"]));
  r = await post("/watts-next/plan/thisweek", more);
  pw = JSON.parse(store.get("watts:plan"));
  const cw2 = pw.weeks.find((w) => w.n === curW.n);
  const left = cw2.sessions.filter((x) => x.date >= tw && x.status === "planned");
  assert(
    cw2.days[wdT] === 75 &&
      left.every((x) => workoutById(x.workoutId).duration <= 75 * 60) &&
      (wdT === 7 || left.length >= 1),
    "more time this week: the rest of the week is re-planned to fit it",
  );
  r = await post("/watts-next/plan/thisweek", { day1: "45" });
  assert(
    r.status === 400 || JSON.parse(store.get("watts:plan")).weeks.find((w) => w.n === curW.n).days,
    "times outside the list are refused, or past days ignored",
  );
  r = await post("/watts-next/plan/thisweek", { reset: "1" });
  pw = JSON.parse(store.get("watts:plan"));
  assert(!pw.weeks.find((w) => w.n === curW.n).days && JSON.stringify(pw.days) === usual, "back to the usual week");
  // a new usual week clears the one-off change
  await post("/watts-next/plan/thisweek", none);
  await post("/watts-next/plan/week", {
    day1: "60",
    day2: "60",
    day3: "60",
    day4: "60",
    day6: "120",
    day7: "90",
    strength: "4",
  });
  assert(
    !JSON.parse(store.get("watts:plan")).weeks.some((w) => w.days),
    "changing the usual week replaces a this-week change",
  );
  // Events sent under an older external id (the upsert then makes new ones): no second ride may stay on a day.
  const deleted = (from) =>
    calls
      .slice(from)
      .filter((c) => c.init?.method === "DELETE")
      .map((c) => +c.url.split("/").pop());
  const ahead = (p) => allSessions(p).filter((x) => x.status === "planned" && x.date >= tw && x.eventId != null);
  for (const [path, body] of [
    ["thisweek", more],
    ["week", { day1: "75", day2: "75", day3: "75", day4: "75", day5: "75", day6: "75", day7: "75" }],
  ]) {
    pw = JSON.parse(store.get("watts:plan"));
    const wkEnd = addDaysT(curW.start, 6),
      old = ahead(pw).filter((x) => path === "week" || x.date <= wkEnd);
    old.forEach((x, i) => (x.eventId = 70000 + i));
    store.set("watts:plan", JSON.stringify(pw));
    const from = calls.length;
    await post("/watts-next/plan/" + path, body);
    const gone = deleted(from),
      now = ahead(JSON.parse(store.get("watts:plan")));
    assert(
      old.length && old.every((x) => gone.includes(x.eventId)) && now.every((x) => !gone.includes(x.eventId)),
      `plan/${path}: the replaced rides leave the calendar even when their event isn't updated`,
    );
  }
  // Sync now also removes our own leftovers, and nothing else.
  {
    const s = ahead(JSON.parse(store.get("watts:plan")))[0],
      at = s.date + "T00:00:00";
    G.events = [
      { id: 71001, category: "WORKOUT", start_date_local: at, external_id: "train-plan-" + s.date },
      { id: s.eventId, category: "WORKOUT", start_date_local: at, external_id: "watts-plan-" + s.date },
      { id: 71002, category: "WORKOUT", start_date_local: at, name: workoutById(s.workoutId).name },
      { id: 71003, category: "WORKOUT", start_date_local: at, external_id: "watts-gym-" + s.date },
    ];
    const from = calls.length;
    await post("/watts-next/plan/sync", {});
    assert(JSON.stringify(deleted(from)) === "[71001]", "Sync now deletes our leftover twin only: " + deleted(from));
    delete G.events;
  }
  const nextPath = "/watts-next/plan/nextweek";
  const start = addDaysT(curW.start, 7);
  const fields = Object.fromEntries(Array.from({ length: 7 }, (_, i) => ["day" + (i + 1), "0"]));
  const currentPlan = () => JSON.parse(store.get("watts:plan"));
  html = await (await req(nextPath)).text();
  assert(html.includes("Review next week") && html.includes("Leave unchanged"), "next week availability editor");
  await post(nextPath, { start, keep: "1" });
  assert(currentPlan().availabilityChecked === start && !currentPlan().availabilityDraft, "quick keep skips planning");
  const original = JSON.stringify(currentPlan().weeks);
  const usualBeforeReview = JSON.stringify(currentPlan().days);
  html = await (await post(nextPath, { start, ...fields })).text();
  const draft = currentPlan().availabilityDraft;
  assert(
    html.includes("Confirm next week") && draft && original === JSON.stringify(currentPlan().weeks),
    "preview keeps active weeks intact",
  );
  r = await post(nextPath, { start, confirm: "expired" });
  assert(r.status === 400 && original === JSON.stringify(currentPlan().weeks), "reject stale confirmation");
  r = await post(nextPath, { start, confirm: draft.id });
  assert(
    r.headers.get("location")?.includes("nextweek=1") &&
      !currentPlan().availabilityDraft &&
      !currentPlan().weeks.find((w) => w.start === start).sessions.length &&
      JSON.stringify(currentPlan().days) === usualBeforeReview,
    "confirmed week off preserves usual days",
  );
}
// a skipped ride today (from the day page or the coach): Today, the week strip and the Plan page show a rest day
{
  const tw = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Vilnius" }).format(new Date());
  const pk = JSON.parse(store.get("watts:plan"));
  const wk = pk.weeks.find((w) => tw >= w.start && tw <= addDaysT(w.start, 6));
  // A ride on a weekly strength day shows as Strength in the week strip, so make today an ordinary riding day
  // (otherwise this fails whenever the tests run on the strength day set above).
  if (isWeeklyStrength(pk, tw)) {
    pk.strength = pk.strength.filter((d) => !isWeeklyStrength({ strength: [d] }, tw));
    store.set("watts:plan", JSON.stringify(pk));
  }
  if (!wk.sessions.some((x) => x.date === tw && x.status === "planned")) {
    wk.sessions = wk.sessions.filter((x) => x.date !== tw);
    wk.sessions.push({
      date: tw,
      workoutId:
        "ss-2x10-express" in Object.fromEntries(WORKOUTS.map((w) => [w.id, 1]))
          ? "ss-2x10-express"
          : WORKOUTS.find((w) => w.cat === "sweetspot").id,
      role: "quality",
      status: "planned",
    });
    wk.sessions.sort((a, b) => a.date.localeCompare(b.date));
    store.set("watts:plan", JSON.stringify(pk));
  }
  const ride = JSON.parse(store.get("watts:plan"))
    .weeks.find((w) => w.n === wk.n)
    .sessions.find((x) => x.date === tw);
  const name = workoutById(ride.workoutId).name;
  const loadBefore = weekLoad(JSON.parse(store.get("watts:plan")).weeks.find((w) => w.n === wk.n));
  await post(`/watts-next/day/${tw}`, { action: "skip" });
  const pk2 = JSON.parse(store.get("watts:plan"));
  html = await (await req("/watts-next/")).text();
  const todayPart = html.slice(html.indexOf('class="hero"'), html.indexOf('<section class="rsec"'));
  assert(
    todayPart.includes("Rest day") &&
      todayPart.includes("You&#39;re taking today off") &&
      todayPart.includes('value="unskip"') &&
      !todayPart.includes(`#move"`) &&
      !todayPart.includes('<svg class="graph'),
    "a skipped ride today: Today shows a rest day with a way back, not the workout",
  );
  assert(
    html.includes(`: Rest. Skipped ${name.replace(/&/g, "&amp;")}`) &&
      weekLoad(pk2.weeks.find((w) => w.n === wk.n)) === loadBefore - workoutById(ride.workoutId).tss,
    "the week strip shows it as rest and the week's load drops",
  );
  html = await (await req("/watts-next/plan")).text();
  assert(
    html.includes('class="restday st-skipped') && html.includes(`Skipped ${name.replace(/&/g, "&amp;")}`),
    "the Plan page shows the skipped day as a rest day",
  );
  await post(`/watts-next/day/${tw}`, { action: "unskip" });
  html = await (await req("/watts-next/")).text();
  assert(!html.includes("You're taking today off") && html.includes(`#move"`), "bringing it back shows the ride again");
  // swapping today's ride (the same function the coach's set_ride uses): Today, the plan and Intervals.icu follow
  await post(`/watts-next/day/${tw}`, { action: "set", workout: "end-60" });
  await post(`/watts-next/day/${tw}`, { action: "set", workout: "th-x-2x10" });
  const pk3 = JSON.parse(store.get("watts:plan"));
  const s3 = allSessions(pk3).find((x) => x.date === tw);
  html = await (await req("/watts-next/")).text();
  const sent3 = JSON.parse(calls.findLast((c) => c.url.includes("/events/bulk")).init.body);
  assert(
    s3.workoutId === "th-x-2x10" &&
      s3.role === "quality" &&
      s3.adapted === "manual" &&
      html.includes("Threshold 2×10 express") &&
      html.includes("· Key ride<") &&
      sent3.some((e) => e.name === "Threshold 2×10 express" && e.start_date_local.startsWith(tw)),
    "a swapped ride shows on Today as a key session and goes to Intervals.icu",
  );
  await post(`/watts-next/day/${tw}`, { action: "set", workout: "end-60" });
  assert(
    allSessions(JSON.parse(store.get("watts:plan"))).find((x) => x.date === tw).role === "endurance",
    "swapping to an easy ride drops the key session label",
  );
}
// the checks themselves
{
  const plan = {
    goal: { type: "fitness", date: "2027-03-01" },
    level: "intermediate",
    days: { 1: 60, 2: 60, 3: 60, 4: 60 },
    strength: [3],
  };
  const wk = { n: 1, start: "2026-12-07", phase: "build", recovery: false, sessions: [] };
  const slots = [
    ["2026-12-07", 60],
    ["2026-12-08", 60],
    ["2026-12-09", 60, true],
    ["2026-12-10", 60],
  ].map(([date, minutes, strength]) => ({ date, minutes, strength: !!strength }));
  const ss = WORKOUTS.find((w) => w.cat === "sweetspot" && w.duration <= 3600).id,
    en = WORKOUTS.find((w) => w.cat === "endurance" && w.duration <= 3600).id;
  assert(
    checkWeek(
      plan,
      wk,
      slots,
      { "2026-12-07": ss, "2026-12-08": en, "2026-12-09": en, "2026-12-10": en },
      new Set(),
      false,
    ) === null,
    "checks: a sound week passes",
  );
  assert(
    /back to back/.test(checkWeek(plan, wk, slots, { "2026-12-07": ss, "2026-12-08": ss }, new Set(), false)) &&
      /back to back/.test(checkWeek(plan, wk, slots, { "2026-12-07": ss }, new Set(["2026-12-06"]), false)),
    "checks: no hard days in a row, also across weeks",
  );
  assert(
    /strength/.test(checkWeek(plan, wk, slots, { "2026-12-09": ss }, new Set(), false)) &&
      /after strength/.test(checkWeek(plan, wk, slots, { "2026-12-10": ss }, new Set(), false)),
    "checks: strength day and the day after",
  );
  assert(
    /unknown/.test(checkWeek(plan, wk, slots, { "2026-12-07": "made-up" }, new Set(), false)) &&
      /longer/.test(
        checkWeek(plan, wk, slots, { "2026-12-07": WORKOUTS.find((w) => w.duration > 3600).id }, new Set(), false),
      ) &&
      /not a riding day/.test(checkWeek(plan, wk, slots, { "2026-12-11": en }, new Set(), false)),
    "checks: library only, fits the time, riding days only",
  );
  {
    const longSS = WORKOUTS.filter((w) => w.cat === "sweetspot" && w.duration > 3600).sort(
      (a, b) => a.duration - b.duration,
    )[0];
    const r1 = repairWeek(plan, wk, slots, { "2026-12-07": longSS.id, "2026-12-08": en }, new Set(), false);
    assert(
      r1 &&
        workoutById(r1.picks["2026-12-07"]).cat === "sweetspot" &&
        workoutById(r1.picks["2026-12-07"]).duration <= 3600 &&
        r1.fixes.length === 1,
      "repair: a hard workout that's too long becomes a shorter one of the same kind",
    );
    const r2 = repairWeek(plan, wk, slots, { "2026-12-07": ss, "2026-12-08": ss, "2026-12-10": ss }, new Set(), false);
    assert(
      r2 &&
        checkWeek(plan, wk, slots, r2.picks, new Set(), false) === null &&
        workoutById(r2.picks["2026-12-07"]).cat === "sweetspot",
      "repair: back-to-back and after-strength hard rides become easy, the first key ride stays",
    );
    assert(repairWeek(plan, wk, slots, {}, new Set(), false) === null, "repair: an empty week can't be fixed");
  }
  {
    // Build week, Mon/Tue/Thu/Fri 60 and Sat 120, strength Wed: hard rides fit on Mon and Fri (not Thu, after strength; not Sat, the long day).
    const p2 = {
      goal: { type: "fitness", date: "2027-03-01" },
      level: "intermediate",
      days: { 1: 60, 2: 60, 4: 60, 5: 60, 6: 120 },
      strength: [3],
    };
    const sl2 = [
      ["2026-12-07", 60],
      ["2026-12-08", 60],
      ["2026-12-10", 60],
      ["2026-12-11", 60],
      ["2026-12-12", 120],
    ].map(([date, minutes]) => ({ date, minutes, strength: false }));
    const need = keyTarget(p2, wk, sl2, new Set());
    assert(
      need === 2 &&
        keyTarget(p2, { ...wk, recovery: true }, sl2, new Set()) === 0 &&
        keyTarget(p2, { ...wk, phase: "base" }, sl2, new Set()) === 0,
      "key sessions: Build weeks use their limit, recovery and Base weeks don't need it",
    );
    const e60 = "end-60",
      e120 = "end-120";
    const good = { "2026-12-07": ss, "2026-12-08": e60, "2026-12-10": e60, "2026-12-11": ss, "2026-12-12": e120 };
    assert(softProblem(p2, wk, sl2, good, new Set()) === null, "soft check: a full week passes");
    assert(
      softProblem(p2, wk, sl2, { ...good, "2026-12-11": e60 }, new Set())?.code === "few",
      "soft check: too few key sessions in Build",
    );
    assert(
      softProblem(p2, wk, sl2, { ...good, "2026-12-12": "rec-30" }, new Set())?.code === "short",
      "soft check: a 30 min spin on a 2 h day",
    );
    assert(
      softProblem(
        p2,
        { ...wk, recovery: true },
        sl2,
        { ...good, "2026-12-11": e60, "2026-12-12": "rec-30" },
        new Set(),
      ) === null,
      "soft check: recovery weeks may stay short",
    );
    const prev = { 1: { 6: e120 }, 2: { 6: e120 } };
    assert(
      softProblem(p2, wk, sl2, good, new Set(), prev)?.code === "repeat",
      "soft check: same workout on Saturday three weeks running",
    );
    const pk = { ...good, "2026-12-12": "rec-30" };
    const n = polishWeek(p2, wk, sl2, pk, new Set(), false, prev);
    assert(
      n >= 1 &&
        workoutById(pk["2026-12-12"]).cat === "endurance" &&
        workoutById(pk["2026-12-12"]).duration >= 55 * 60 &&
        pk["2026-12-12"] !== e120 &&
        checkWeek(p2, wk, sl2, pk, new Set(), false) === null,
      "polish: the short ride uses the day's time, avoids last week's ride and keeps the rules",
    );
    const pk2 = { ...good };
    polishWeek(p2, wk, sl2, pk2, new Set(), false, { 1: { 1: ss }, 2: { 1: ss } });
    assert(
      pk2["2026-12-07"] !== ss && workoutById(pk2["2026-12-07"]).cat === workoutById(ss).cat,
      "polish: a key session repeated three weeks running becomes another of the same kind",
    );
  }
  assert(
    /FTP test/.test(
      checkWeek(
        plan,
        wk,
        slots,
        { "2026-12-07": WORKOUTS.find((w) => w.cat === "test" && w.duration <= 3600)?.id || "x" },
        new Set(),
        false,
      ),
    ) || !WORKOUTS.some((w) => w.cat === "test" && w.duration <= 3600),
    "checks: FTP test only at the end",
  );
  assert(
    parseReply('Here: {"plan":{"2026-12-07":"x"}} ok').plan["2026-12-07"] === "x" &&
      parseReply("nope") === null &&
      parseReply('{"summary":"x"}') === null,
    "AI reply parsing",
  );
}
await post("/watts-next/plan/end", {});
delete env.AI;
await post("/watts-next/plan/end", {});

// --- workout score ---
{
  // steady rides go by time in zones, workouts with efforts by their steps
  const e = workoutById("end-120"),
    min = (l) => l.map((m) => m * 60);
  const at = (l, indoor) => scoreRide(e, { time: 7033, load: 90, ftp: 221, zones: min(l), indoor });
  const hilly = at([46, 43, 15, 7, 3, 2]);
  assert(
    hilly.by === "zones" && hilly.score >= 8.5 && hilly.score < 9.5 && hilly.worst === "27 of 116 min above Z2",
    `a hilly endurance ride loses a little for the time above Z2 (${hilly.score}, ${hilly.worst})`,
  );
  assert(at([40, 68, 6, 2, 1, 0]).score === 10, "coasting and a few short hills outdoors cost nothing");
  assert(at([15, 102, 0, 0, 0, 0], true).score === 10, "a steady indoor ride in Z2 scores 10");
  assert(at([5, 20, 60, 32, 0, 0]).score < 5, "an endurance ride ridden at tempo and threshold scores low");
  const soft = at([117, 0, 0, 0, 0, 0]);
  assert(
    soft.exec < 0.2 && soft.worst === "117 of 117 min below Z2",
    `all of it in Z1 isn't an endurance ride (${soft.exec}, ${soft.worst})`,
  );
  assert(
    at([60, 57, 0, 0, 0, 0], true).score < at([60, 57, 0, 0, 0, 0]).score,
    "soft pedalling is only excused outdoors",
  );
  assert(
    zoneExec(workoutById("rec-45").steps, min([44, 1, 0, 0, 0, 0])).exec === 1 &&
      zoneExec(workoutById("rec-45").steps, min([5, 40, 0, 0, 0, 0])).exec < 0.4,
    "a recovery ride should stay in Z1",
  );
  for (const id of ["vo2-5x4", "end-120-tempo", "end-90-bursts"])
    assert(
      zoneExec(workoutById(id).steps, min([20, 60, 10, 5, 5, 5])) === null,
      `${id} has efforts, so it's scored by its steps`,
    );
  assert(
    zoneExec(workoutById("end-60-lowcad").steps, [556, 3022, 42, 0, 0, 0], true).exec === 1,
    "blocks planned on the edge of Z3 and held just under it are fine",
  );
  assert(
    zoneExec(e.steps, null) === null && zoneExec(e.steps, min([60, 50, 7])) === null,
    "no zones, or not the six we use: back to the steps",
  );
}
{
  const ftp = 230;
  const rideOf = (w, f = (p) => p, lead = 0) => {
    const out = new Array(lead).fill(90);
    for (const st of flatten(w.steps))
      for (let t = 0; t < st.d; t++)
        out.push(
          Math.max(0, f(((st.p ?? st.from + ((st.to - st.from) * t) / st.d) / 100) * ftp, st) + ((t % 5) - 2) * 5),
        );
    return out;
  };
  const w = workoutById("vo2-5x3"),
    base = { time: w.duration, load: w.tss, ftp };
  assert(scoreRide(w, { ...base, watts: rideOf(w) }).score >= 9.5, "a ride on target scores close to 10");
  assert(
    scoreRide(w, { ...base, watts: rideOf(w, undefined, 300), time: w.duration + 300 }).score >= 9.5,
    "starting a few minutes late doesn't cost points",
  );
  const weak = scoreRide(w, {
    ...base,
    load: w.tss * 0.8,
    watts: rideOf(w, (p, st) => ((st.p ?? 0) >= 80 ? p * 0.85 : p)),
  });
  assert(
    weak.score < 8.5 && weak.score > 5 && /VO2max|Opener/.test(weak.worst),
    `efforts 15% under target lose points and name the weakest (${weak.score}, ${weak.worst})`,
  );
  assert(
    scoreRide(w, { ...base, load: w.tss * 0.6, watts: rideOf(w, () => 0.62 * ftp) }).score < 5.5,
    "riding easy instead of the intervals scores low",
  );
  const e = workoutById("end-60");
  const coast = rideOf(e, (p) => p * 1.08).map((p, i) => (i % 9 === 0 ? 0 : p));
  assert(
    scoreRide(e, { time: e.duration, load: e.tss, ftp, watts: coast }).score >= 9,
    "coasting outdoors on an endurance ride isn't punished",
  );
  const np = scoreRide(e, { time: e.duration * 0.5, load: e.tss * 0.5, ftp });
  assert(!np.power && np.score < 3, "without power the score comes from time and load");
  assert(perSecond([100, 200], [0, 2]).join() === "100,0,200", "power stream gaps count as 0 W");
  // tempo reps cut short (10 of 15 min) at the right power, the second one a few minutes early
  {
    const tw = workoutById("end-120-tempo"),
      f = 221;
    const seg = (n, x) => Array.from({ length: n }, (_, i) => x + ((i % 5) - 2));
    const short = [
      ...seg(600, 115),
      ...seg(1800, 145),
      ...seg(600, 175),
      ...seg(25, 0),
      ...seg(935, 118),
      ...seg(180, 180),
      ...seg(420, 170),
      ...seg(900, 109),
    ];
    const st = matchSteps(tw.steps, short, f).filter((x) => x.work);
    assert(
      st.length === 2 &&
        st.every((x) => x.done >= 540 && x.done <= 600 && x.power >= 168 && x.score > 0.6 && x.score < 0.75),
      `each cut-short rep is judged on the 10 minutes ridden (${st.map((x) => x.done + "s " + x.power + "W " + x.score.toFixed(2))})`,
    );
    const ss = scoreRide(tw, { time: 5400, load: 66, watts: short, ftp: f });
    assert(
      /^Tempo \d of 2: 10 of 15 min at 1[67]\d W, target 181 W$/.test(ss.worst) && ss.score >= 7.3 && ss.score < 8.5,
      `the explanation says how much of the rep was done (${ss.score}, ${ss.worst})`,
    );
    const full = scoreRide(tw, {
      time: tw.duration,
      load: tw.tss,
      ftp: f,
      watts: rideOf(tw, undefined, 0).map((x) => (x * 221) / 230),
    });
    assert(full.score >= 9.5 && !full.worst, "full reps on target still score close to 10");
    // the ride graph lines the plan up with the ride: cut tempo minutes and the unridden end are skipped pieces,
    // the closing cool-down sits at the end of the ride
    const cd = [...short.slice(0, short.length - 300), ...Array.from({ length: 300 }, (_, i) => 120 - i / 10)];
    const pcs = alignRide(tw.steps, cd, f);
    const skips = pcs.filter((p) => "skip" in p);
    assert(
      skips.length === 3 &&
        skips[0].seg === 2 &&
        skips[0].skip >= 280 &&
        skips[0].skip <= 360 &&
        skips[1].seg === 4 &&
        skips[2].seg === 5,
      `cut tempo minutes and the unridden end are skipped (${pcs.map((p) => p.seg + ("skip" in p ? " skip " + p.skip : " " + p.a + "-" + p.b)).join(", ")})`,
    );
    const last = pcs[pcs.length - 1];
    assert(
      last.seg === 6 && last.b === cd.length && last.a === cd.length - 300,
      "the cool-down is put at the end of the ride",
    );
    // an endurance ride cut short (no efforts to find): one piece through the steps, the cool-down not ridden
    {
      const e60 = workoutById("end-60"),
        short31 = Array.from({ length: 1860 }, (_, i) => 120 + 40 * Math.sin(i / 50));
      const p60 = alignRide(e60.steps, short31, f);
      const rodeP = p60.filter((p) => !("skip" in p));
      assert(
        rodeP.length === 2 &&
          rodeP[0].seg === 0 &&
          rodeP[1].seg === 1 &&
          rodeP[1].b === 1860 &&
          p60.some((p) => p.seg === 2 && "skip" in p && p.skip === 300),
        `a cut-short endurance ride stays in one piece (${p60.map((p) => p.seg + ("skip" in p ? " skip " + p.skip : " " + p.a + "-" + p.b)).join(", ")})`,
      );
    }
    let t = 0;
    assert(
      pcs.every((p) => ("skip" in p ? true : p.a >= t && ((t = p.b), true))),
      "ridden pieces follow each other without overlapping",
    );
    const tr = {
      step: 30,
      ftp: f,
      w: Array.from(
        { length: Math.floor(cd.length / 30) },
        (_, i) => cd.slice(i * 30, i * 30 + 30).reduce((a, b) => a + b, 0) / 30,
      ),
    };
    const gh = powerGraph(tw.steps, f, { ride: tr });
    assert(
      (gh.match(/gskip/g) || []).length === 3 && gh.includes("10/15&#39;") && gh.includes("not ridden"),
      "the graph dims the skipped parts and labels the cut reps 10/15'",
    );
    const ok = powerGraph(tw.steps, f, {
      ride: { step: 30, ftp: f, w: Array.from({ length: tw.duration / 30 }, () => 0.68 * f) },
    });
    assert(ok.includes('aria-label="Power graph"'), "a ride without the efforts still draws");
  }
}

// --- commutes ---
{
  const d = "2026-12-02";
  const mk = () => ({
    weeks: [{ start: "2026-11-30", sessions: [{ date: d, workoutId: "th-3x10", role: "quality", status: "planned" }] }],
    log: [],
  });
  const w = workoutById("th-3x10");
  const c1 = {
    id: "c1",
    type: "Ride",
    name: "Morning commute",
    start_date_local: d + "T07:30:00",
    moving_time: 1500,
    icu_training_load: 18,
  };
  const c2 = {
    id: "c2",
    type: "Ride",
    name: "Evening ride",
    commute: true,
    start_date_local: d + "T17:30:00",
    moving_time: 1600,
    icu_training_load: 20,
  };
  const wk = {
    id: "w1",
    type: "VirtualRide",
    name: "Zwift",
    start_date_local: d + "T19:00:00",
    moving_time: w.duration + 120,
    icu_training_load: w.tss + 3,
  };
  assert(isCommute(c1) && isCommute(c2) && !isCommute(wk), "commutes are recognised by flag or name");
  let p = mk();
  markCompletion(p, [c1, c2], addDays0(d, 1));
  assert(p.weeks[0].sessions[0].status === "missed", "commutes alone don't tick off a workout");
  p = mk();
  markCompletion(p, [c1, wk, c2], d);
  const a = p.weeks[0].sessions[0].actual;
  assert(
    p.weeks[0].sessions[0].status === "done" &&
      a.ids.join() === "w1" &&
      a.load === w.tss + 3 &&
      a.time === w.duration + 120 &&
      a.also.n === 2 &&
      a.also.commutes === 2 &&
      a.also.load === 38,
    "the workout is matched to its ride, commutes noted beside it",
  );
  // an unflagged ride stood in first; the real workout arriving later takes its place
  p = mk();
  const spin = {
    id: "s1",
    type: "Ride",
    name: "Spin",
    start_date_local: d + "T08:00:00",
    moving_time: 3600,
    icu_training_load: Math.ceil(w.tss * 0.6),
  };
  markCompletion(p, [spin], d);
  assert(p.weeks[0].sessions[0].actual.ids[0] === "s1", "a ride can stand in until the workout arrives");
  p.weeks[0].sessions[0].actual.score = 5;
  markCompletion(p, [spin, wk], d);
  assert(
    p.weeks[0].sessions[0].actual.ids[0] === "w1" &&
      p.weeks[0].sessions[0].actual.score == null &&
      p.weeks[0].sessions[0].actual.also.n === 1,
    "the workout uploaded later replaces it and is scored again",
  );
  assert(matchRide(w, [c1, c2]) === null, "no ride to match when there are only commutes");
  // a short morning ride (not flagged, plain name) with the workout still to come in the evening
  p = mk();
  const ride = {
    id: "r1",
    type: "Ride",
    name: "Vilnius Cycling",
    start_date_local: d + "T07:40:00",
    moving_time: 900,
    distance: 3827,
    icu_training_load: 9,
    average_heartrate: 131,
    max_heartrate: 177,
  };
  const hard = { ...ride, id: "r2", moving_time: 1200, icu_training_load: Math.ceil(w.tss * 0.6) };
  markCompletion(p, [ride], d);
  applyLifts(p, [ride], d);
  assert(
    p.weeks[0].sessions[0].status === "planned" &&
      p.extras[d].length === 1 &&
      p.extras[d][0].kind === "ride" &&
      !p.lifts[d],
    "a short ride gets a card of its own; the workout stays planned",
  );
  markCompletion(p, [hard], d);
  assert(p.weeks[0].sessions[0].status === "planned", "a short hard ride doesn't stand in for the workout either");
  let html = liftCards(p, d, {}, "/watts-next", true);
  assert(
    html.includes("Vilnius Cycling") &&
      html.includes("Extra ride") &&
      html.includes("15 min · 3.8 km · 15.3 km/h · HR 131 (max 177) · load 9") &&
      !html.includes("mainlift"),
    "the ride card shows its numbers and can't be made the main session",
  );
  assert(chooseMain(p, d, "r1").error, "chooseMain refuses a ride");
  // the evening workout arrives: it's the session's ride, the commutes keep their cards
  markCompletion(p, [ride, c2, wk], d);
  applyLifts(p, [ride, c2, wk], d);
  assert(
    p.weeks[0].sessions[0].actual.ids[0] === "w1" &&
      p.extras[d].map((x) => x.id).join() === "r1,c2" &&
      p.extras[d][1].commute,
    "the matched workout has no extra card; the other rides do",
  );
  html = liftCards(p, d, {}, "/watts-next", true);
  assert(html.includes("Commute") && html.includes("Extra ride"), "commutes are labelled as such");
  // an eased ride (Easy spin 30) matched the 15 min morning ride; the rider takes it off: planned again, the ride
  // an extra card that is never matched again, until let back on
  const ez = {
    weeks: [
      {
        start: "2026-11-30",
        sessions: [
          { date: d, workoutId: "rec-30", original: "th-3x10", adapted: "rest", role: "endurance", status: "planned" },
        ],
      },
    ],
    log: [],
  };
  const es = ez.weeks[0].sessions[0];
  markCompletion(ez, [ride], d);
  assert(es.status === "done" && es.actual.ids[0] === "r1", "the closest ride is matched to the eased workout");
  es.rpe = 3;
  assert(
    unmatchRide(ez, d, d).text &&
      es.status === "planned" &&
      !es.actual &&
      es.rpe == null &&
      ez.unmatched[d].join() === "r1",
    "Don't count this ride: the workout is planned again",
  );
  markCompletion(ez, [ride], d);
  applyLifts(ez, [ride], d);
  assert(
    es.status === "planned" && ez.extras[d][0].id === "r1",
    "a ride taken off is never matched again and gets its own card",
  );
  html = liftCards(ez, d, {}, "/watts-next", true);
  assert(html.includes('value="rematch"') && html.includes("Add to plan"), "its card can let it count again");
  assert(unmatchRide(ez, d, d).error, "nothing to take off when no ride counts");
  assert(rematchRide(ez, d, "r1", d).text && !ez.unmatched, "Add to plan: the ride can be matched again");
  markCompletion(ez, [ride], d);
  assert(es.status === "done" && es.actual.ids[0] === "r1", "and it is");
  unmatchRide(ez, d, addDays0(d, 1));
  assert(es.status === "missed", "on an earlier day the workout is missed instead");
  ez.unmatched = { "2026-09-01": ["x"], [d]: ["r1"] };
  markCompletion(ez, [ride], d);
  assert(Object.keys(ez.unmatched).join() === d, "old entries are dropped after 60 days");
  {
    // a short ride that never matched (too short) can be added to the plan too, and then counts whatever its length
    const q = mk(),
      ev = { ...ride, id: "r9", moving_time: 960, icu_training_load: 10 };
    markCompletion(q, [ride, ev], d);
    applyLifts(q, [ride, ev], d);
    assert(
      q.weeks[0].sessions[0].status === "planned" && q.extras[d].length === 2,
      "two short rides: both extra, the workout still planned",
    );
    let h = liftCards(q, d, {}, "/watts-next", true);
    assert((h.match(/value="rematch"/g) || []).length === 2, "both can be added to the plan");
    assert(rematchRide(q, d, "r9", d).text && q.picked[d] === "r9", "Add to plan picks that ride");
    markCompletion(q, [ride, ev], d);
    applyLifts(q, [ride, ev], d);
    assert(
      q.weeks[0].sessions[0].status === "done" &&
        q.weeks[0].sessions[0].actual.ids[0] === "r9" &&
        q.extras[d].map((x) => x.id).join() === "r1",
      "it counts as the workout; the other stays an extra ride",
    );
    h = liftCards(q, d, {}, "/watts-next", true);
    assert(
      (h.match(/value="rematch"/g) || []).length === 1 && h.includes(">Swap<") && !h.includes(">Add to plan<"),
      "once the workout is done, every extra ride offers Swap instead",
    );
    assert(
      rematchRide(q, d, "r1", d).text.includes("other ride is an extra") &&
        q.picked[d] === "r1" &&
        q.weeks[0].sessions[0].status === "planned",
      "Swap picks the other ride",
    );
    markCompletion(q, [ride, ev], d);
    applyLifts(q, [ride, ev], d);
    assert(
      q.weeks[0].sessions[0].actual.ids[0] === "r1" && q.extras[d].map((x) => x.id).join() === "r9",
      "the rides swap places: the old one is an extra ride again",
    );
    assert(
      rematchRide(q, d, "r1", d).text.includes("already"),
      "swapping in the ride that already counts changes nothing",
    );
    assert(rematchRide(q, "2026-11-01", "r1", d).error, "too long ago to change");
    unmatchRide(q, d, d);
    assert(!q.picked && q.weeks[0].sessions[0].status === "planned", "Remove from plan drops the pick");
    const none = { weeks: [{ start: "2026-11-30", sessions: [] }], log: [] };
    assert(rematchRide(none, d, "r1", d).error, "nothing to add to on a day without a ride");
  }
  {
    const q = mk();
    q.weeks[0].sessions[0].workoutId = "rec-30";
    markCompletion(q, [{ ...ride, moving_time: 800 }], d);
    assert(q.weeks[0].sessions[0].status === "planned", "a ride under half the planned time doesn't count");
  }
  {
    const q = mk();
    q.weeks[0].sessions[0].workoutId = "rec-30";
    markCompletion(q, [{ ...ride, moving_time: 1500, icu_training_load: 10 }], d);
    assert(q.weeks[0].sessions[0].status === "done", "a ride of most of the planned time does");
  }
  {
    const dp = {
      start: "2026-11-30",
      goal: { date: "2027-03-01" },
      weeks: [
        {
          start: "2026-11-30",
          n: 1,
          phase: "base",
          sessions: [
            {
              date: d,
              workoutId: "rec-30",
              original: "th-3x10",
              adapted: "rest",
              role: "endurance",
              status: "planned",
            },
          ],
        },
      ],
      log: [],
    };
    const page = await (
      await dayPage({ base: "/watts-next", ftp: 250, url: new URL("https://x/watts-next/day/" + d) }, dp, d, d)
    ).text();
    assert(
      page.includes('class="flash flashfoot"') &&
        page.includes('name="workout" value="th-3x10"') &&
        page.includes("Bring back"),
      "the adjusted ride's day page can put the planned workout back too",
    );
    dp.weeks[0].sessions[0].status = "done";
    assert(
      !(
        await (
          await dayPage({ base: "/watts-next", ftp: 250, url: new URL("https://x/watts-next/day/" + d) }, dp, d, d)
        ).text()
      ).includes("Bring back"),
      "not once it's done",
    );
  }
}

{
  assert(readJSON('```json\n{"note": "ok", "changes": []}\n```').note === "ok", "AI JSON: code fences are fine");
  assert(
    readJSON('Here you go: {"note": "ok", "changes": [{"action": "skip", "date": "2026-12-01"},],}').changes.length ===
      1,
    "AI JSON: trailing commas are fixed",
  );
  assert(readJSON({ note: "ok" }).note === "ok", "AI JSON: an already parsed answer is used as is");
  assert(
    readJSON('{"note": "cut off') === null && readJSON("no") === null && readJSON("[1]") === null,
    "AI JSON: cut-off or non-object answers are unreadable",
  );
  assert(
    withWeekdays("Moved Tempo from 2026-12-02 to 2026-12-05.") ===
      "Moved Tempo from Wed 2026-12-02 to Sat 2026-12-05." && withWeekdays("id 2026-12-05x") === "id 2026-12-05x",
    "dates get their weekday for the AI",
  );
  assert(
    readJSON(replyText({ response: { note: "obj", changes: [] } })).note === "obj",
    "Workers AI: a response already parsed into an object is read",
  );
  assert(
    replyText({ choices: [{ message: { content: ' {"a":1} ' } }] }) === '{"a":1}',
    "Workers AI: OpenAI-shaped answers are read",
  );
}

// --- daily adaptation through the pages ---
r = await post("/watts-next/plan", {
  type: "fitness",
  level: "intermediate",
  day1: "60",
  day2: "75",
  day3: "60",
  day4: "75",
  day5: "60",
  day6: "150",
  day7: "90",
});
const tday = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Vilnius" }).format(new Date());
const addD = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
MOCKW = [
  ...Array.from({ length: 28 }, (_, i) => ({ id: addD(tday, i - 28), hrv: 62, restingHR: 47, ctl: 55, atl: 58 })),
  { id: tday, hrv: 44, restingHR: 55, sleepSecs: 5 * 3600, ctl: 55, atl: 60 },
];
MOCKA = [];
let p0 = JSON.parse(store.get("watts:plan"));
const todays0 = allSessions(p0).find((s) => s.date === tday);
html = await (await req("/watts-next/")).text();
let p1 = JSON.parse(store.get("watts:plan"));
assert(
  !allSessions(p1).some((s) => s.date === tday && s.status === "skipped" && s.adapted === "rest-day") ||
    html.includes("is off today so you can recover"),
  "Today shows the day off",
);
assert(
  p1.adaptedOn === tday && p1.readiness.band === "rest" && html.includes("Recover today") && html.includes("HRV 44 ms"),
  "opening Today runs the daily update and shows readiness with reasons",
);
assert(
  p1.readiness.shadow?.version === 2 && p1.readiness.shadow.confidence === "low",
  "incomplete recovery data gets a separate low-confidence shadow score",
);
assert(!store.has("watts:comparison:" + tday), "no second record of the score is kept");
{
  assert(
    p1.readiness.model === "v2" && p1.readiness.score === p1.readiness.shadow.score,
    "limited data keeps the same readiness calculation",
  );
  assert(
    (await post("/watts-next/settings/model", { model: "v1" })).status === 404 &&
      !(await (await req("/watts-next/settings")).text()).includes('id="model"'),
    "no model switch in owner settings",
  );
  const readyHtml = await (await req("/watts-next/readiness")).text();
  assert(
    !/How readiness is calculated|Morning comparisons/.test(readyHtml) &&
      !(await (await req("/watts-next/settings")).text()).includes("Garmin comparison"),
    "the owner sees one readiness score, nothing to compare it with",
  );
}
const todays1 = allSessions(p1).find((s) => s.date === tday);
// A rest-band day takes today's ride off (a rest day); otherwise it is eased to an easy one.
assert(
  !todays1 || todays1.status === "skipped" || !isHardId(todays1.workoutId),
  "today's ride is easy or off on a bad day",
);
if (todays0 && isHardId(todays0.workoutId))
  assert(
    (html.includes("Adjusted from") ||
      (todays1.status === "skipped" && html.includes("is off today so you can recover"))) &&
      p1.log.length > 0,
    "the change is explained",
  );
const nb = calls.filter((c) => c.url.includes("/events/bulk")).length;
await req("/watts-next/");
assert(
  calls.filter((c) => c.url.includes("/events/bulk")).length === nb,
  "second visit the same day doesn't run it again",
);
{
  // the coach's note goes by what today is: a strength day with yesterday's ride done is not "today's session"
  const d = "2026-11-30"; // a Monday
  const pt = {
    goal: { type: "fitness", date: "2027-02-01" },
    start: "2026-11-23",
    level: "intermediate",
    days: {},
    strength: [1, 4],
    weeks: [
      {
        n: 1,
        start: "2026-11-23",
        phase: "base",
        sessions: [
          {
            date: "2026-11-29",
            workoutId: "end-45",
            original: "end-120",
            adapted: "ease",
            role: "endurance",
            status: "done",
          },
          { date: "2026-12-01", workoutId: "end-60", role: "endurance", status: "planned" },
        ],
      },
    ],
    log: [
      {
        date: "2026-11-29",
        at: "2026-11-29",
        kind: "eased",
        text: "Eased today's ride (Endurance 2h → Endurance 45) because of resting HR 68.",
      },
    ],
  };
  const tl = todayLine(pt, d);
  assert(
    /no ride/.test(tl) &&
      /strength day/.test(tl) &&
      /Next ride: Endurance 60 on 2026-12-01/.test(tl) &&
      !/Endurance 45/.test(tl),
    "the note's TODAY line says a strength day has no ride",
  );
  const pc = planContext(pt, d, null);
  assert(
    pc.includes("TODAY (Mon 2026-11-30): no ride") && pc.includes("Sun 2026-11-29: Eased today's ride"),
    "plan changes are dated so yesterday's 'today' isn't read as today",
  );
  assert(
    /TODAY \(2026-12-01\): Endurance 60 \(planned\)/.test(todayLine(pt, "2026-12-01")),
    "a ride day names the ride",
  );
  // a finished ride is spelled out, so the coach doesn't take the day for a rest day
  const done = todayLine(pt, "2026-11-29");
  assert(
    /NOT a rest day/.test(done) && /already done today's ride: Endurance 45/.test(done) && /finished ride/.test(done),
    "a done ride day says the ride is done, not a rest day",
  );
  const pd = JSON.parse(JSON.stringify(pt));
  Object.assign(pd.weeks[0].sessions[1], { status: "done", actual: { time: 3600, load: 39, score: 10 } });
  pd.weeks[0].sessions.push({ date: "2026-12-02", workoutId: "end-45", role: "endurance", status: "planned" });
  const dl = todayLine(pd, "2026-12-01");
  assert(
    /Endurance 60 \(60 min, 39 TSS, workout score 10\.0\/10\)/.test(dl) &&
      /Next ride: Endurance 45 on 2026-12-02/.test(dl),
    "the done ride's numbers and the next ride are given",
  );
  const bad = "Today is a rest day. Use it to recover from yesterday's strength session. Your next ride is Wed 2 Dec.";
  assert(noteContradicts(pd, "2026-12-01", bad), "a note calling a done ride's day a rest day is caught");
  assert(
    !noteContradicts(pd, "2026-12-01", "Endurance 60 went well. Tomorrow is a rest day."),
    "a rest day on another day is fine",
  );
  assert(!noteContradicts(pt, "2026-11-30", bad), "a real rest day's note is fine");
  assert(
    /Endurance 60 is done \(60 min, 39 TSS, workout score 10\.0\)/.test(plainNote(pd, "2026-12-01")),
    "the plain note names the done ride",
  );
  assert(
    /What it is good for: Endurance: Long steady Z2 riding/.test(dl),
    "the TODAY line says what the session is good for",
  );
  const pn = plainNote(pd, "2026-12-01");
  assert(
    /^(Well done!|Great job!|Brilliant work!) /.test(pn) && /aerobic base/.test(pn),
    "a top-score done ride gets praise and what rides like it build",
  );
  const pl = JSON.parse(JSON.stringify(pd));
  pl.weeks[0].sessions[1].actual.score = 4.2;
  assert(
    !/Well done!|Great job!/.test(plainNote(pl, "2026-12-01")) &&
      /showing up|counts|getting out/.test(plainNote(pl, "2026-12-01")),
    "a low score gets kind words, not top praise",
  );
  // the AI calls the done ride's day a rest day: the next AI writes it, else a plain note from the plan
  const ai = (text) => ({ USERS: {}, AI: { run: async () => ({ response: text }) } });
  const n1 = await dailyNote(ai(bad), pd, "2026-12-01", null);
  assert(!/rest day/i.test(n1) && /Endurance 60 is done/.test(n1), "a misread note is replaced by a plain one");
  assert(
    (await dailyNote(ai("Nice steady Endurance 60 today."), pd, "2026-12-01", null)) ===
      "Nice steady Endurance 60 today.",
    "a fitting note is kept",
  );
  // tomorrow's ride by name (Mon 14 Dec: the note said "Recovery ride tomorrow" while Tuesday was Endurance 60)
  const tm = tomorrowLine(pd, "2026-12-01");
  assert(
    /TOMORROW \(2026-12-02\): Endurance 45 \(45 min, \d+ TSS, an endurance ride\)/.test(tm) &&
      /not a recovery ride/.test(tm),
    "the TOMORROW line names tomorrow's ride and its kind",
  );
  assert(
    /TOMORROW \(Wed 2026-12-02\)/.test(planContext(pd, "2026-12-01", null)),
    "the plan data has the TOMORROW line",
  );
  assert(
    noteWrongTomorrow(pd, "2026-12-01", "Endurance 60 went well. Recovery ride tomorrow as planned."),
    "a note naming the wrong ride for tomorrow is caught",
  );
  assert(
    !noteWrongTomorrow(pd, "2026-12-01", "Endurance 60 went well. Endurance 45 tomorrow, keep it easy."),
    "the right ride for tomorrow is fine",
  );
  assert(
    !noteWrongTomorrow(pd, "2026-12-01", "Sleep well tonight, tomorrow will feel better."),
    "tomorrow without a ride is fine",
  );
  assert(
    noteWrongTomorrow(pd, "2026-12-02", "Rest up. Endurance ride tomorrow."),
    "a ride promised for a day with none is caught",
  );
  assert(!noteWrongTomorrow(pd, "2026-12-02", "Tomorrow is a rest day, no ride."), "a rest day tomorrow is fine");
  assert(
    !noteWrongTomorrow(pt, "2026-11-29", "Easy today. Strength session tomorrow with your coach."),
    "tomorrow's strength session is fine",
  );
  const n3 = await dailyNote(ai("Endurance 60 went well. Recovery ride tomorrow as planned."), pd, "2026-12-01", null);
  assert(
    /Endurance 60 is done/.test(n3) && /Next ride: Endurance 45 tomorrow\./.test(n3),
    "a note with the wrong ride tomorrow is replaced by a plain one",
  );
  assert(/strength day/.test(plainNote(pt, "2026-11-30")), "the plain note on a strength day says so");
  {
    // 21 Dec: the strength session was done (66 min, HR 149) but the note still only said "focus on recovery"
    const pl = JSON.parse(JSON.stringify(pt));
    const before = todayLine(pl, "2026-11-30");
    const { noteSig } = await import("../src/watts/today/daily.js");
    const sig0 = noteSig(pl, "2026-11-30");
    pl.lifts = { "2026-11-30": { id: "i9", name: "Strength", kind: "gym", time: 3960, hr: 149, maxHr: 186, load: 51 } };
    const tl = todayLine(pl, "2026-11-30");
    assert(
      /isn't recorded yet/.test(before) &&
        /ALREADY DONE today's strength session/.test(tl) &&
        /66 min, average HR 149, max HR 186, load 51/.test(tl) &&
        /never name exercises/.test(tl),
      "a finished strength session is spelled out for the note, with its numbers",
    );
    assert(noteSig(pl, "2026-11-30") !== sig0, "recording today's strength session makes the morning note out of date");
    assert(
      /Nice work getting your strength session done \(66 min/.test(plainNote(pl, "2026-11-30")),
      "the plain note credits a finished strength session",
    );
    // 21 Dec, 2 pm: the note stayed stale under "The coach is updating it…" because no AI answered the rewrite
    const { renewNote, noteStale, noteDue } = await import("../src/watts/today/daily.js");
    const kv = new Map();
    const USERS = {
      get: async (k, t) => (kv.has(k) ? (t === "json" ? JSON.parse(kv.get(k)) : kv.get(k)) : null),
      put: async (k, v) => void kv.set(k, v),
      delete: async (k) => void kv.delete(k),
    };
    const down = {
      USERS,
      AI: {
        run: async () => {
          throw new Error("timed out");
        },
      },
    };
    pl.note = { date: "2026-11-30", text: "Today is a strength day, focus on recovery.", v: 5, sig: sig0 };
    kv.set("watts:plan", JSON.stringify(pl));
    await renewNote(down, "2026-11-30", null);
    let pr = JSON.parse(kv.get("watts:plan"));
    assert(
      !noteStale(pr, "2026-11-30") &&
        /Nice work getting your strength session done/.test(pr.note.text) &&
        pr.note.plain,
      "no AI answer: a stale note becomes a plain note from the plan, not stuck as updating",
    );
    assert(!noteDue(pr, "2026-11-30"), "a fresh plain note isn't asked for again right away");
    pr.note.at = new Date(Date.now() - 30 * 60 * 1000).toISOString();
    kv.set("watts:plan", JSON.stringify(pr));
    assert(noteDue(pr, "2026-11-30"), "later, the AI is asked again for a plain note");
    await renewNote(
      {
        USERS,
        AI: {
          run: async () => ({
            response: "Great work on that strength session, 66 minutes at HR 149 is solid. Eat well tonight.",
          }),
        },
      },
      "2026-11-30",
      null,
    );
    pr = JSON.parse(kv.get("watts:plan"));
    assert(
      /Great work on that strength session/.test(pr.note.text) && !pr.note.plain,
      "and its answer replaces the plain note",
    );
  }
  {
    // 15 Dec: the chat said Mon 21 and Tue 22 Dec had Endurance 60 while the plan had a strength day and a rest day
    const pw = {
      start: "2026-12-14",
      goal: { type: "event", date: "2027-04-18", name: "R", focus: "x" },
      level: "intermediate",
      strength: [4],
      strengthDates: { "2026-12-21": {}, "2026-12-23": {} },
      strengthOff: { "2026-12-24": true },
      days: {},
      log: [],
      weeks: [
        {
          n: 1,
          start: "2026-12-14",
          phase: "base",
          sessions: [
            { date: "2026-12-15", workoutId: "end-60", role: "endurance", status: "planned" },
            { date: "2026-12-16", workoutId: "end-60", role: "endurance", status: "planned" },
          ],
        },
        {
          n: 2,
          start: "2026-12-21",
          phase: "base",
          recovery: true,
          sessions: [{ date: "2026-12-26", workoutId: "end-120", role: "long", status: "skipped" }],
        },
      ],
    };
    const dl = dayLines(pw, "2026-12-15", "2026-12-27");
    assert(
      dl.length === 14 &&
        dl.includes("2026-12-22: no ride, rest day") &&
        dl.includes("2026-12-21: no ride, strength day with the rider's own coach") &&
        dl.includes("2026-12-24: no ride, rest day") &&
        dl.some((l) => /^2026-12-26: .*skipped/.test(l)) &&
        dl.includes("2026-12-26: no ride now (the planned one was skipped)"),
      "the plan data has a line for every day, the empty ones too",
    );
    assert(
      /Tue 2026-12-22: no ride, rest day/.test(planContext(pw, "2026-12-15", null, { back: 3, ahead: 10 })),
      "and the chat's plan data says Tue 22 Dec has no ride",
    );
    assert(
      datesIn("On Tue 22 Dec you have", "2026-12-15").join() === "2026-12-22" &&
        datesIn("ride on Dec 22nd", "2026-12-15").join() === "2026-12-22" &&
        datesIn("3 Jan", "2026-12-15").join() === "2027-01-03",
      "dates in a reply are read",
    );
    const bad =
      "On Mon 21 Dec you have Endurance 60.\nOn Tue 22 Dec you have Endurance 60.\nOn Wed 23 Dec you have strength training.\nOn Thu 17 Dec you have strength training.\nI'll keep it.";
    assert(
      replyWrongDays(pw, "2026-12-15", bad)
        .map((w) => w.date)
        .join() === "2026-12-21,2026-12-22",
      "the rides made up for Mon 21 and Tue 22 Dec are caught, the real strength days are not",
    );
    assert(
      !replyWrongDays(
        pw,
        "2026-12-15",
        "Tomorrow you have Endurance 60. I could put Endurance 60 on Tue 22 Dec too, it's a rest day now.",
      ).length,
      "the right ride and a suggestion are fine",
    );
    assert(
      replyWrongDays(pw, "2026-12-15", "Thu 24 Dec is a strength day.").length === 1 &&
        !replyWrongDays(pw, "2026-12-15", "Sat 26 Dec: Endurance 2h was skipped.").length,
      "strength on a skipped strength day is caught; a skipped ride said as skipped is fine",
    );
    const fixed = fixWrongDays(pw, "2026-12-15", bad);
    assert(
      /^On Mon 21 Dec there's no ride planned: it's a strength day\. On Tue 22 Dec there's no ride planned\./.test(
        fixed,
      ) &&
        !/Endurance 60/.test(fixed) &&
        /Wed 23 Dec you have strength/.test(fixed),
      "when no model gets it right, the wrong lines go and the plan's days are said",
    );
    // in the chat: the first model makes it up, the next one answers from the plan
    const says = {
      "@cf/google/gemma-4-26b-a4b-it": bad,
      "@cf/meta/llama-4-scout-17b-16e-instruct":
        "Tue 22 Dec is a rest day with no ride. Want me to put an easy ride there?",
    };
    const ea = {
      USERS: {},
      COACH_TIME_SCALE: 0.01,
      AI_RETRY_MS: 0,
      AI: { run: async (m) => ({ response: says[m] || bad }) },
    };
    const logs = [],
      log = console.log;
    let o1;
    try {
      console.log = (...args) => logs.push(...args);
      o1 = await coachChat(ea, JSON.parse(JSON.stringify(pw)), "2026-12-15", null, [
        { role: "user", text: "what's on my plan for Dec 22?" },
      ]);
    } finally {
      console.log = log;
    }
    const events = logs.filter((v) => v?.event === "chat_fallback");
    assert(o1.firstWhy === "Gemma 4 misread your training plan", "the backup explains the plan mismatch");
    assert(
      events.length === 1 &&
        events[0].preferred === o1.first.model &&
        events[0].selected === o1.model &&
        events[0].issues[0].reason === "plan_mismatch" &&
        events[0].outcome === "answered",
      "the fallback log names the models and reason",
    );
    assert(!JSON.stringify(logs).includes("Endurance 60"), "the rejected reply stays out of logs");
    assert(
      o1.reply === says["@cf/meta/llama-4-scout-17b-16e-instruct"],
      "a chat answer with a made-up ride goes to the next model",
    );
    says["@cf/meta/llama-4-scout-17b-16e-instruct"] = bad;
    const o2 = await coachChat(ea, JSON.parse(JSON.stringify(pw)), "2026-12-15", null, [
      { role: "user", text: "what's on my plan for Dec 22?" },
    ]);
    assert(
      /no ride planned/.test(o2.reply) && !/Endurance 60/.test(o2.reply),
      "when every model makes it up, the answer is put right from the plan",
    );
    // "plan a ride for dec 22": Scout answered "I'll keep it. No changes.", then nothing; the app shows an easy ride for that day
    assert(
      askedDay(pw, "2026-12-15", "evaluate and plan a ride for Dec 22") === "2026-12-22" &&
        askedDay(pw, "2026-12-15", "plan a ride for dec 22") === "2026-12-22",
      "asking for a ride on a free day is read",
    );
    assert(
      askedDay(pw, "2026-12-15", "plan a ride for dec 16") === null &&
        askedDay(pw, "2026-12-15", "how was dec 22?") === null &&
        askedDay(pw, "2026-12-15", "skip the ride on dec 22") === null &&
        askedDay(pw, "2026-12-15", "plan a ride for dec 10") === null,
      "not for a day that has a ride, a question, a skip or a past day",
    );
    pw.weeks[1].days = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 120, 7: 120 };
    assert(
      rideForDay(pw, "2026-12-22").w.id === "end-60" &&
        rideForDay(pw, "2026-12-21").w.id === "rec-45" &&
        rideForDay(pw, "2026-12-22", "plan a 45 min ride for dec 22").w.id === "end-45",
      "an easy ride: 60 min in a recovery week, an easy spin on a strength day, the asked length",
    );
    says["@cf/google/gemma-4-26b-a4b-it"] = says["@cf/meta/llama-4-scout-17b-16e-instruct"] =
      "On Tue 22 Dec there's no ride planned. I'll keep it. No changes.";
    const o3 = await coachChat(ea, JSON.parse(JSON.stringify(pw)), "2026-12-15", null, [
      { role: "user", text: "evaluate and plan a ride for Dec 22" },
    ]);
    assert(
      o3.draft?.workoutId === "end-60" &&
        o3.draft.date === "2026-12-22" &&
        o3.draft.status === "pending" &&
        /Tue 22 Dec has no ride yet/.test(o3.reply) &&
        /recovery week/.test(o3.reply) &&
        !o3.changes.length,
      "no model put a ride there: the app shows Endurance 60 for Tue 22 Dec to save",
    );
    says["@cf/google/gemma-4-26b-a4b-it"] = says["@cf/meta/llama-4-scout-17b-16e-instruct"] = "";
    const o4 = await coachChat(ea, JSON.parse(JSON.stringify(pw)), "2026-12-15", null, [
      { role: "user", text: "plan a ride for dec 22" },
    ]);
    assert(
      o4.draft?.workoutId === "end-60" && !/Sorry/.test(o4.reply),
      "an empty answer gets the ride too, not a sorry",
    );
    const o5 = await coachChat(ea, JSON.parse(JSON.stringify(pw)), "2026-12-15", null, [
      { role: "user", text: "how is my week?" },
    ]);
    assert(!o5.draft, "other questions get no ride");
  }
  // an earlier day's coach reply is marked as possibly out of date (it said Endurance 30 after a change that never happened)
  const hist = [
    { role: "user", text: "ease tomorrow", at: "2026-12-13T10:00:00Z" },
    { role: "model", text: "Changed Tue 15 Dec to Endurance 30.", at: "2026-12-13T10:00:05Z" },
    { role: "model", text: "Hi", at: "2026-12-14T09:00:00Z" },
  ].map(olderReply("2026-12-14"));
  assert(
    /changed since/.test(hist[1].text) &&
      /Sun 2026-12-13/.test(hist[1].text) &&
      hist[0].text === "ease tomorrow" &&
      hist[2].text === "Hi",
    "only earlier days' coach replies get the out-of-date note",
  );
}
{
  // a note written before the TODAY line is written again, even when today's update already ran
  env.AI = G.ai;
  const pn = JSON.parse(store.get("watts:plan"));
  pn.note = { date: tday, text: "Today's session is Endurance 45 (old note)." };
  pn.adaptedOn = tday;
  store.set("watts:plan", JSON.stringify(pn));
  await req("/watts-next/");
  const pn2 = JSON.parse(store.get("watts:plan"));
  assert(pn2.note.v === 5 && !pn2.note.text.includes("old note"), "an old note for today is written again");
  delete env.AI;
}
{
  // a finished strength session shows with its numbers and heart rate (no score)
  const pl = JSON.parse(store.get("watts:plan"));
  delete pl.ridesCheckedAt;
  pl.adaptedOn = tday;
  pl.note = { date: tday, text: "x", v: 3 };
  store.set("watts:plan", JSON.stringify(pl));
  MOCKA = [
    {
      id: "i50",
      name: "Gym: legs",
      type: "WeightTraining",
      start_date_local: tday + "T07:00:00",
      moving_time: 3300,
      icu_training_load: 25,
      average_heartrate: 102,
      max_heartrate: 141,
    },
  ];
  MOCKS = [{ type: "heartrate", data: Array.from({ length: 3300 }, (_, i) => 90 + (i % 300 < 40 ? 40 : 5)) }];
  const th = await (await req("/watts-next/")).text();
  const pl2 = JSON.parse(store.get("watts:plan"));
  assert(
    pl2.lifts[tday]?.name === "Gym: legs" &&
      pl2.extras[tday][0].traced &&
      JSON.parse(store.get("watts:lift:" + tday + ":i50")).h.length === 110,
    "a finished strength session is kept with its heart rate",
  );
  assert(
    th.includes('class="card lift') &&
      th.includes("Gym: legs") &&
      th.includes("55 min") &&
      th.includes("HR 102 (max 141)") &&
      th.includes('aria-label="Heart rate graph"') &&
      !/lift[^]*class="score/.test(th.split('class="card lift')[1].split("</div></div>")[0]),
    "Today shows the strength session and its heart rate, without a score",
  );
  const dh = await (await req("/watts-next/day/" + tday)).text();
  assert(dh.includes('class="card lift') && dh.includes("Gym: legs"), "the day page shows it too");
  assert(
    /aria-label="[^"]*: Strength, done[^"]*"[^]*?class="mk ok"/.test(th),
    "the week shows the strength session as done, with its ✓",
  );
  // a second gym session and physio (type Other) each get their own card; the first gym session is the main one
  const pm = JSON.parse(store.get("watts:plan"));
  delete pm.ridesCheckedAt;
  store.set("watts:plan", JSON.stringify(pm));
  MOCKA = [
    MOCKA[0],
    {
      id: "i51",
      name: "Gym: upper",
      type: "WeightTraining",
      start_date_local: tday + "T18:00:00",
      moving_time: 2400,
      icu_training_load: 15,
    },
    {
      id: "i52",
      name: "Physiotherapy",
      type: "Other",
      start_date_local: tday + "T12:00:00",
      moving_time: 2700,
      icu_training_load: 5,
    },
    { id: "i53", name: "Walk", type: "Walk", start_date_local: tday + "T13:00:00", moving_time: 1200 },
  ];
  const tm = await (await req("/watts-next/")).text();
  const pm2 = JSON.parse(store.get("watts:plan"));
  assert(
    pm2.extras[tday].map((x) => x.id).join() === "i50,i52,i51" &&
      pm2.lifts[tday].id === "i50" &&
      pm2.lifts[tday].time === 3300,
    "each gym and other session is kept on its own (walks left out); the first gym session is the main one",
  );
  assert(
    (tm.match(/class="card lift/g) || []).length === 3 &&
      tm.includes("Physiotherapy") &&
      tm.includes("Gym: upper") &&
      tm.includes("Main session") &&
      tm.includes("Not counted as strength") &&
      /aria-label="[^"]*Physiotherap/.test(tm),
    "Today shows a card for each session and marks the main one",
  );
  {
    const words = tm.replace(/<svg class="sport".*?<\/svg>/g, "");
    assert(
      /<h2>Gym: legs <i class="mk ok"/.test(words) &&
        /<h2>Physiotherapy <i class="mk ok"/.test(words) &&
        /<h2>Gym: upper <i/.test(words) &&
        !/<h2>Strength <i/.test(words) &&
        words.includes('<p class="ridesum">Weight training · 55 min'),
      "each card is titled with the activity's own name, the type beside the numbers",
    );
    assert(
      /<h2><svg class="sport" data-sport="strength"[^\n]*?Gym: legs/.test(tm) &&
        /<h2><svg class="sport" data-sport="mobility"[^\n]*?Physiotherapy/.test(tm),
      "and carries the sign of its sport: a dumbbell, a stretch for physio",
    );
  }
  assert(
    liftCards(
      {
        extras: {
          [tday]: [
            { id: "a", name: "Cardio", type: "Workout", kind: "gym", time: 600 },
            { id: "b", name: "", type: "WeightTraining", kind: "gym", time: 600 },
            { id: "c", name: null, type: "Yoga", kind: "other", time: 600 },
          ],
        },
      },
      tday,
      {},
      "",
    )
      .replace(/<svg class="sport".*?<\/svg>/g, "")
      .match(/<h2>[^<]+/g)
      .join("|") === "<h2>Cardio |<h2>Strength |<h2>Yoga ",
    "a Garmin Workout keeps its name (Cardio), an unnamed one falls back to its type",
  );
  assert(
    todayLine(pm2, tday).includes("Physiotherapy (45 min, not strength)") &&
      todayLine(pm2, tday).includes("Gym: upper (40 min, extra gym session)"),
    "the coach hears about the other sessions",
  );
  const mr = await post("/watts-next/day/" + tday, { action: "mainlift", id: "i52", back: "today" });
  const pm3 = JSON.parse(store.get("watts:plan"));
  assert(
    mr.headers.get("location").endsWith("/?mained=1") && pm3.lifts[tday].id === "i52" && pm3.liftMain[tday] === "i52",
    "the rider picks physio as the main session",
  );
  delete pm3.ridesCheckedAt;
  store.set("watts:plan", JSON.stringify(pm3));
  await req("/watts-next/");
  assert(
    JSON.parse(store.get("watts:plan")).lifts[tday].id === "i52",
    "the pick stays when the activities are read again",
  );
  await post("/watts-next/day/" + tday, { action: "mainlift", id: "" });
  assert(
    JSON.parse(store.get("watts:plan")).lifts[tday].id === "i50",
    "undoing the pick goes back to the first gym session",
  );
  const bad = await post("/watts-next/day/" + tday, { action: "mainlift", id: "nope" });
  assert(bad.headers.get("location").includes("err="), "an unknown session can't be picked");
  MOCKA = [];
  MOCKS = null;
  const pl3 = JSON.parse(store.get("watts:plan"));
  delete pl3.lifts;
  delete pl3.extras;
  delete pl3.liftMain;
  store.set("watts:plan", JSON.stringify(pl3));
  // Garmin's strength app uploads as a generic "Workout": named like strength, or on a strength day, it counts
  const sp = { strength: [1], strengthDates: {}, weeks: [] };
  const mon = "2026-11-30",
    tue = "2026-12-01";
  assert(
    isLift(sp, { type: "Workout", name: "Strength", start_date_local: tue + "T08:00:00" }) &&
      isLift(sp, { type: "Workout", name: "Morning workout", start_date_local: tue + "T08:00:00" }) &&
      isLift(sp, { type: "Elliptical", name: "Cross trainer", start_date_local: tue + "T08:00:00" }) &&
      isLift(sp, { type: "HighIntensityIntervalTraining", start_date_local: tue + "T08:00:00" }) &&
      !isLift(sp, { type: "Yoga", name: "Yoga", start_date_local: tue + "T08:00:00" }) &&
      !isLift(sp, { type: "Ride", name: "Gym ride", start_date_local: mon + "T08:00:00" }) &&
      isLift(sp, { type: "WeightTraining", start_date_local: tue + "T08:00:00" }),
    "every gym-type activity counts as strength, on any day",
  );
}
{
  // a ride finished after the morning run shows as done on the next visit (no webhook)
  const pr = JSON.parse(store.get("watts:plan"));
  const ts = allSessions(pr).find((s) => s.date === tday);
  if (ts) {
    ts.status = "planned";
    delete pr.ridesCheckedAt;
    store.set("watts:plan", JSON.stringify(pr));
    MOCKA = [{ type: "Ride", start_date_local: tday + "T12:00:00", icu_training_load: 200, moving_time: 3600 }];
    await req("/watts-next/");
    const pd = JSON.parse(store.get("watts:plan"));
    assert(
      allSessions(pd).find((s) => s.date === tday && s.workoutId === ts.workoutId)?.status === "done" &&
        pd.adaptedOn === tday,
      "a ride after the morning run shows as done on the next visit",
    );
    const na = calls.filter((c) => c.url.includes("/activities")).length;
    await req("/watts-next/plan");
    assert(
      calls.filter((c) => c.url.includes("/activities")).length === na,
      "rides are looked up at most every few minutes",
    );
    MOCKA = [];
  }
}
{
  // on Cloudflare (waitUntil) Today shows the saved plan at once and never waits for Intervals.icu
  const bgReq = (path, waits, init = {}) =>
    worker.fetch(new Request(O + path, { ...init, headers: { cookie, ...(init.headers || {}) } }), env, {
      waitUntil: (p) => waits.push(p),
    });
  const pq = JSON.parse(store.get("watts:plan"));
  const tq = allSessions(pq).find((s) => s.date === tday);
  if (tq) {
    tq.status = "planned";
    delete tq.actual;
    delete pq.ridesCheckedAt;
    pq.adaptedOn = tday;
    store.set("watts:plan", JSON.stringify(pq));
    MOCKA = [{ type: "Ride", start_date_local: tday + "T12:00:00", icu_training_load: 200, moving_time: 3600 }];
    const n0 = calls.length,
      waits = [];
    const th = await (await bgReq("/watts-next/", waits)).text();
    assert(
      calls.length === n0 &&
        th.includes("/watts-next/rides/check") &&
        allSessions(JSON.parse(store.get("watts:plan"))).find((s) => s.date === tday).status === "planned",
      "Today answers from the saved plan and asks for new rides after it shows",
    );
    let r = await bgReq("/watts-next/rides/check", waits, { method: "POST", headers: { origin: O } });
    assert(
      (await r.json()).changed === true &&
        allSessions(JSON.parse(store.get("watts:plan"))).find((s) => s.date === tday).status === "done",
      "the ride check finds the new ride and tells the page to reload",
    );
    r = await bgReq("/watts-next/rides/check", waits, { method: "POST", headers: { origin: O } });
    assert((await r.json()).changed === false, "and says nothing changed the next time");
    const th2 = await (await bgReq("/watts-next/", waits)).text();
    assert(!th2.includes("/rides/check"), "no ride check again within a few minutes");
    const ph = await (await bgReq("/watts-next/progress", waits)).text();
    assert(ph.includes("Progress") && !ph.includes("/rides/check"), "Progress answers from the saved plan too");
    // KV free plan (1,000 writes a day): a ride check that finds nothing new writes nothing, and the next visit
    // still knows it was just checked (kept in memory, kvquiet.ts)
    const pk = JSON.parse(store.get("watts:plan"));
    pk.ridesCheckedAt = new Date(Date.now() - 3600e3).toISOString();
    store.set("watts:plan", JSON.stringify(pk));
    resetQuiet();
    const putsBefore = [];
    const unwatch = D1.saves(env.USERS, (k) => putsBefore.push(k));
    const na0 = calls.filter((c) => c.url.includes("/activities")).length;
    r = await bgReq("/watts-next/rides/check", waits, { method: "POST", headers: { origin: O } });
    assert(
      (await r.json()).changed === false &&
        calls.filter((c) => c.url.includes("/activities")).length === na0 + 1 &&
        !putsBefore.includes("watts:plan"),
      "a ride check that finds nothing new doesn't write the plan",
    );
    const th3 = await (await bgReq("/watts-next/", waits)).text();
    assert(
      !th3.includes("/rides/check") && JSON.parse(store.get("watts:plan")).ridesCheckedAt === pk.ridesCheckedAt,
      "and the next visit knows it was just checked, without a write",
    );
    unwatch();
    // a new day before the morning run: the page shows at once and the update runs after the answer
    const pd = JSON.parse(store.get("watts:plan"));
    pd.adaptedOn = "2000-01-01";
    store.set("watts:plan", JSON.stringify(pd));
    const w2 = [];
    const nh = await (await bgReq("/watts-next/", w2)).text();
    assert(
      w2.length === 1 &&
        nh.includes('id="refreshing"') &&
        nh.includes("Getting today ready") &&
        JSON.parse(store.get("watts:plan")).adaptedOn === "2000-01-01",
      "the day's first update runs in the background while Today shows",
    );
    await Promise.all(w2);
    assert(JSON.parse(store.get("watts:plan")).adaptedOn === tday, "and finishes after the answer");
    const st = await (await bgReq("/watts-next/refresh/status?since=" + nh.match(/data-since="(\d+)"/)[1], [])).json();
    assert(st.done, "the page then sees it's done and reloads");
    MOCKA = [];
  }
  // athlete info older than an hour: the page uses it and Intervals.icu is asked after the answer
  const { athleteInfo: aiS } = await import("../src/watts/account/owner.js");
  const old = JSON.parse(store.get("watts:athlete") || "null");
  if (old) {
    store.set("watts:athlete", JSON.stringify({ ...old, ftp: 111, at: Date.now() - 2 * 3600e3 }));
    const w3 = [];
    const a1 = await aiS(env, { cred: "ownerkey", name: "x" }, { waitUntil: (p) => w3.push(p) });
    assert(
      a1.ftp === 111 && w3.length === 1,
      "stale athlete info is used at once (the fresh copy is fetched after the answer)",
    );
    await Promise.all(w3);
    const a2 = JSON.parse(store.get("watts:athlete"));
    assert(a2.ftp !== 111 && Date.now() - a2.at < 60000, "and refreshed in the background");
  }
}
{
  // an eased ride keeps its note in step with the latest reading (an early resting HR of 86 became 68 later)
  const d = "2026-12-02";
  const pe = {
    weeks: [
      {
        start: "2026-11-30",
        sessions: [
          { date: d, workoutId: "end-45", original: "end-120", adapted: "ease", role: "endurance", status: "planned" },
        ],
      },
    ],
    log: [
      {
        date: d,
        kind: "eased",
        text: "Eased today's ride (Endurance 2h → Endurance 45) because of resting HR 86, 32 above your norm.",
        at: d,
      },
    ],
  };
  const ch = adaptToday(pe, d, { band: "ease", reasons: [{ delta: -10, text: "resting HR 68, 14 above your norm" }] });
  assert(
    !ch.length &&
      pe.weeks[0].sessions[0].workoutId === "end-45" &&
      pe.log[0].text ===
        "Eased today's ride (Endurance 2h → Endurance 45) because of resting HR 68, 14 above your norm.",
    "an eased ride's note gives today's latest reasons after a refresh",
  );
}
// later in the day the watch syncs a better night: Refresh reads it again
assert(
  html.includes('action="/watts-next/refresh"') && html.includes("Updated ") && html.includes("New sleep or HRV data?"),
  "Today has a Refresh button with the time of the last update",
);
const atBefore = p1.readiness.at;
MOCKW = [...MOCKW.slice(0, -1), { id: tday, hrv: 66, restingHR: 46, sleepSecs: 8 * 3600, ctl: 55, atl: 56 }];
await new Promise((res) => setTimeout(res, 5));
r = await post("/watts-next/refresh", {});
p1 = JSON.parse(store.get("watts:plan"));
assert(
  r.status === 303 &&
    r.headers.get("location") === "/watts-next/?refreshed=1" &&
    p1.readiness.at > atBefore &&
    !p1.readiness.reasons.some((x) => x.text.includes("HRV 44")),
  "Refresh runs today's update again with the new data",
);
html = await (await req("/watts-next/?refreshed=1")).text();
assert(html.includes("Today is refreshed with your latest data"), "and says so");
{
  // on Cloudflare: the new readiness is saved before the answer, the rest runs after it (waitUntil)
  const later = [];
  MOCKW = [...MOCKW.slice(0, -1), { id: tday, hrv: 40, restingHR: 58, sleepSecs: 4 * 3600, ctl: 55, atl: 62 }];
  r = await worker.fetch(
    new Request(O + "/watts-next/refresh", {
      method: "POST",
      body: new URLSearchParams({}),
      headers: { origin: O, cookie },
    }),
    env,
    { waitUntil: (p) => later.push(p) },
  );
  const since = (r.headers.get("location").match(/refreshing=(\d+)/) || [])[1];
  p1 = JSON.parse(store.get("watts:plan"));
  assert(
    r.status === 303 &&
      since &&
      later.length === 1 &&
      p1.readiness.pending &&
      p1.readiness.reasons.some((x) => x.text.includes("HRV 40")),
    "Refresh answers straight away with the new readiness; the rest runs in the background",
  );
  const st = (await (await req(`/watts-next/refresh/status?since=${since}`)).json()).done;
  assert(
    st === !JSON.parse(store.get("watts:plan")).readiness.pending,
    "status: done only once the background part has finished",
  );
  html = await (await req(`/watts-next/?refreshing=${since}`)).text();
  assert(
    html.includes('id="refreshing"') && html.includes("/refresh/status?since=") && /HRV 4\d ms/.test(html),
    "Today shows the new numbers and checks back until the rest is done",
  );
  await Promise.all(later);
  p1 = JSON.parse(store.get("watts:plan"));
  assert(
    !p1.readiness.pending && (await (await req(`/watts-next/refresh/status?since=${since}`)).json()).done === true,
    "status: done once the background run has finished",
  );
}
r = await post("/watts-next/checkin", { feel: "5" });
p1 = JSON.parse(store.get("watts:plan"));
assert(
  r.status === 303 && JSON.parse(store.get("watts:checkin:" + tday)).feel === 5 && p1.readiness.checkin.feel === 5,
  "check-in is saved and re-runs the update",
);
{
  // Last night's watch data: "Leave out" on the readiness card, then "Count it" (night.ts).
  let html = await (await req("/watts-next/readiness")).text();
  assert(
    html.includes("Watch data wrong last night?") &&
      html.includes('action="/watts-next/night"') &&
      html.includes(">Leave out<"),
    "a bad night reading offers Leave out",
  );
  r = await post("/watts-next/night", { ignore: "1" });
  let pn = JSON.parse(store.get("watts:plan"));
  assert(
    r.status === 303 &&
      pn.night.date === tday &&
      pn.night.ignore === true &&
      pn.readiness.night.ignored &&
      !pn.readiness.reasons.some((x) => /HRV|sleep|resting HR/.test(x.text)),
    "Leave out drops last night's HRV and sleep from readiness",
  );
  assert(
    planContext(pn, tday, { ftp: 250 }).includes(
      "left out of readiness at the athlete's request; don't treat it as a bad night",
    ),
    "the coach is told the night is left out",
  );
  html = await (await req("/watts-next/readiness")).text();
  assert(
    html.includes("Last night is left out of readiness.") && html.includes(">Count it<"),
    "the Readiness page says so, with Count it",
  );
  html = await (await req("/watts-next/")).text();
  assert(html.includes("Last night is left out.") && !html.includes(">Count it<"), "and Today in one line");
  r = await post("/watts-next/night", { ignore: "0" });
  pn = JSON.parse(store.get("watts:plan"));
  assert(
    pn.night.ignore === false && pn.readiness.reasons.some((x) => /HRV/.test(x.text)),
    "Count it puts last night back",
  );
  p1 = pn;
}
{
  // Opening Today checks readiness again with the latest data (no AI: the note and the ride stay), at most every 5 min.
  const bg = (path, init = {}) =>
    worker.fetch(new Request(O + path, { ...init, headers: { cookie, ...(init.headers || {}) } }), env, {
      waitUntil: () => {},
    });
  const pr = JSON.parse(store.get("watts:plan"));
  pr.readiness.checkedAt = pr.readiness.at = "2000-01-01T00:00:00Z";
  delete pr.readiness.pending;
  store.set("watts:plan", JSON.stringify(pr));
  const savedW = MOCKW;
  MOCKW = [...MOCKW.slice(0, -1), { id: tday, hrv: 75, restingHR: 50, sleepSecs: 8 * 3600, ctl: 55, atl: 50 }];
  const th = await (await bg("/watts-next/")).text();
  assert(th.includes("/watts-next/rides/check?ready=1"), "Today asks for a readiness check after it shows");
  let r = await bg("/watts-next/rides/check?ready=1", { method: "POST", headers: { origin: O } });
  const pa = JSON.parse(store.get("watts:plan"));
  assert(
    (await r.json()).changed === true &&
      !pa.readiness.reasons.some((x) => /HRV 40/.test(x.text)) &&
      !pa.readiness.pending &&
      JSON.stringify(pa.note) === JSON.stringify(pr.note) &&
      pa.readiness.by === pr.readiness.by,
    "new data changes readiness and the page reloads; the coach's note and review stay (no AI)",
  );
  r = await bg("/watts-next/rides/check?ready=1", { method: "POST", headers: { origin: O } });
  assert(
    (await r.json()).changed === false && !(await (await bg("/watts-next/")).text()).includes("rides/check?ready=1"),
    "not again within 5 minutes",
  );
  MOCKW = savedW;
  p1 = JSON.parse(store.get("watts:plan"));
}
{
  // Readiness without a Garmin connection: the page and Today's small numbers come from Intervals.icu (icuready.ts).
  const { icuSnapshot } = await import("../src/watts/readiness/icuready.js");
  const { refreshReadiness } = await import("../src/watts/today/daily.js");
  const bg = (path, init = {}) =>
    worker.fetch(new Request(O + path, { ...init, headers: { cookie, ...(init.headers || {}) } }), env, {
      waitUntil: () => {},
    });
  const page = async (path = "/watts-next/readiness") => (await bg(path)).text();
  const check = async (q = "?snap=1") =>
    (await bg("/watts-next/rides/check" + q, { method: "POST", headers: { origin: O } })).json();
  const day = (n) => addDays0(tday, n),
    keyI = "watts:icu:" + tday,
    savedW = MOCKW,
    plan0 = store.get("watts:plan"),
    icu0 = store.get(keyI);
  const month = Array.from({ length: 28 }, (_, i) => ({
    id: day(i - 28),
    hrv: 60,
    restingHR: 50,
    sleepSecs: 27000,
    sleepScore: 80,
    ctl: 40,
    atl: 45,
  }));
  const bad = { id: tday, hrv: 45, restingHR: 56, sleepSecs: 7.2 * 3600, sleepScore: 74, ctl: 40, atl: 45 };

  let s = icuSnapshot([...month, bad], tday);
  assert(
    s.hrv.last === 45 &&
      s.hrv.lo === 56 &&
      s.hrv.hi === 64 &&
      s.hrv.week === 58 &&
      s.rhr.norm === 50 &&
      s.sleep.lastNight &&
      s.form.now === -5 &&
      s.hrv.days.at(-1)[2] === 57.6,
    "icu numbers: today against the 4 weeks before, with a 7-day average",
  );
  {
    const wide = icuSnapshot(
      [...month, { id: tday, hrv: 60 }],
      tday,
      null,
      [],
      Array.from({ length: 32 }, (_, i) => [day(i - 60), i % 2 ? 85 : 35]),
    );
    assert(
      wide.hrv.lo < 50 && wide.hrv.hi > 90 && wide.hrv.days.length === 29,
      "icu numbers: older nights count in the HRV range and aren't drawn",
    );
    // The band moves with each night's own range; a page saved before that has one range, drawn flat; a week without nights breaks it.
    const { lineFrame } = await import("../src/watts/readiness/readypage.js"),
      frame = (rows) => lineFrame(rows, { band: [wide.hrv.lo, wide.hrv.hi], to: tday }).bands;
    const gap = wide.hrv.days.filter((_, i) => i < 5 || i > 14),
      one = frame(wide.hrv.days),
      thin = wide.hrv.days.at(0)[4] - wide.hrv.days.at(-1)[4];
    assert(
      one.length === 1 &&
        one[0].length === 31 &&
        thin > 0 &&
        one[0][0].x === 0 &&
        one[0].at(-1).x === 1 &&
        one[0][1].hi > one[0].at(-1).hi,
      "icu numbers: the HRV band moves day by day",
    );
    assert(
      frame(gap).length === 2 && frame(wide.hrv.days.map((x) => x.slice(0, 3)))[0].length === 2,
      "icu numbers: it stops in a gap, and an older page keeps a flat one",
    );
  }
  {
    const old = Array.from({ length: 50 }, (_, i) => ({ id: day(i - 49), sleepSecs: 25200 })),
      m = icuSnapshot(old.slice(-29), tday, null, [], [], old).sleep;
    assert(
      m.month.length === 34 && m.month[0].d === day(-33) && m.nights.length === 29,
      "the sleep debt graph has the nights before its first morning too",
    );
  }
  s = icuSnapshot([...month.slice(0, -1), { id: tday, ctl: 40, atl: 45 }], tday);
  assert(
    !s.sleep.lastNight && s.hrv.d === day(-2) && s.form.now === -5,
    "icu numbers: an old night isn't last night's",
  );
  assert(
    icuSnapshot([], tday) === null &&
      icuSnapshot([{ id: tday, steps: 400 }], tday) === null &&
      icuSnapshot([{ id: tday, hrv: 60 }], tday).hrv.lo === null,
    "icu numbers: nothing recorded is nothing, one day has no norm",
  );

  MOCKW = [...month, bad];
  store.delete(keyI);
  resetQuiet();
  await refreshReadiness(D1.wrap(env), { cred: "ownerkey" }, tday);
  let html = await page();
  assert(
    ["sleep", "hrv", "rhr", "form"].every((id) => html.includes(`id="${id}"`)) &&
      html.includes("Below your baseline, average 58") &&
      html.includes("+6 on your 50") &&
      html.includes("Slept okay, HRV below your baseline.") &&
      html.includes('class="ring') &&
      !html.includes("/garmin/connect") &&
      !html.includes("Body Battery, last 24"),
    "with a plan and no Garmin the page has the score, sleep, HRV, resting HR and form",
  );
  html = await page("/watts-next/");
  assert(html.includes('class="rmini three"') && html.includes("All details"), "and Today the small numbers");
  MOCKW = month.map(({ sleepScore, ...x }) => x).concat({ id: tday, sleepSecs: 7 * 3600 });
  await refreshReadiness(D1.wrap(env), { cred: "ownerkey" }, tday);
  html = await page();
  assert(html.includes("7h 00m") && html.includes("Slept 7h 00m."), "a watch with no sleep score: the hours");

  // No plan: the first visit doesn't wait, then has the score Today's suggestion goes by.
  store.delete("watts:plan");
  store.delete(keyI);
  resetQuiet();
  MOCKW = [...month, bad];
  html = await page();
  assert(
    html.includes('id="snap-wait"') && html.includes("from Intervals.icu…") && html.includes("/rides/check?snap=1"),
    "no plan: the first visit says the data is on its way",
  );
  assert((await check()).changed === true, "no plan: it comes in after the page shows");
  html = await page();
  assert(
    html.includes('class="ring') &&
      html.includes("HRV 45 ms") &&
      html.includes('id="form"') &&
      !html.includes('id="snap-wait"') &&
      !html.includes("Leave out"),
    "no plan: the score, its reasons and the numbers",
  );
  assert((await check()).changed === false, "no plan: not read again within 5 minutes");

  // Nothing recovery-related in Intervals.icu.
  store.delete(keyI);
  resetQuiet();
  MOCKW = [];
  assert(
    (await check()).changed === false && (await page()).includes('id="snap-wait"'),
    "nothing in Intervals.icu: nothing to reload for",
  );
  html = await (await req("/watts-next/readiness")).text();
  assert(
    html.includes("No sleep, HRV or resting heart rate comes in yet") &&
      html.includes('/watts-next/setup#connect"') &&
      !html.includes("Garmin key in"),
    "and the page says how to connect a watch",
  );

  MOCKW = savedW;
  store.set("watts:plan", plan0);
  icu0 ? store.set(keyI, icu0) : store.delete(keyI);
  resetQuiet();
}
{
  // Great with nothing eased: Today offers a longer take on the ride; taking it comes back to Today, with Bring back.
  // Set-up: today is a plain 60-min ride on a day with 90 min to spare.
  // (Some weekdays have no ride in the test plan: then one is added, so this doesn't fail on those days.)
  let ts0 = allSessions(p1).find((s) => s.date === tday);
  if (!ts0) {
    const wk = p1.weeks.find((w) => w.start <= tday && addDays0(w.start, 6) >= tday);
    ts0 = { ...structuredClone(allSessions(p1).find((s) => s.workoutId)), date: tday };
    wk.sessions.push(ts0);
  }
  Object.assign(ts0, { workoutId: "end-60", status: "planned" });
  delete ts0.adapted;
  delete ts0.original;
  p1.days = { ...p1.days, [String(((new Date(tday + "T12:00:00Z").getUTCDay() + 6) % 7) + 1)]: 90 };
  store.set("watts:plan", JSON.stringify(p1));
  const ts = allSessions(p1).find((s) => s.date === tday && s.status === "planned");
  const alt = longerOption(p1, ts);
  let gh = await (await req("/watts-next/")).text();
  assert(
    ts && !ts.adapted && alt && gh.includes("Feeling great? Go longer") && gh.includes(`value="${alt.id}"`),
    "Great check-in: Today offers a longer ride (" + alt?.id + ")",
  );
  const gr = await post(`/watts-next/day/${tday}`, { action: "set", workout: alt.id, why: "great", back: "today" });
  const gp1 = JSON.parse(store.get("watts:plan"));
  const gs = allSessions(gp1).find((s) => s.date === tday);
  assert(
    gr.status === 303 &&
      gr.headers.get("location").endsWith("/watts-next/") &&
      gs.workoutId === alt.id &&
      gs.original === ts.workoutId &&
      gs.adapted === "manual",
    "Go longer swaps the ride and returns to Today",
  );
  gh = await (await req("/watts-next/")).text();
  assert(
    !gh.includes("Go longer") && gh.includes("Bring back") && gh.includes("because you feel great"),
    "then Today shows the Adjusted note with Bring back instead of the offer",
  );
  await post(`/watts-next/day/${tday}`, { action: "set", workout: ts.workoutId });
  gh = await (await req("/watts-next/")).text();
  assert(
    gh.includes("Feeling great? Go longer") && !gh.includes("Adjusted from"),
    "Bring back to the planned ride: the Go longer offer is back",
  );
  const gp2 = JSON.parse(store.get("watts:plan"));
  const g2 = allSessions(gp2).find((s) => s.date === tday);
  delete g2.adapted;
  delete g2.original;
  store.set("watts:plan", JSON.stringify(gp2));
  p1 = gp2;
}
{
  // Check-in slider: a word under it posts "pick" (wins over the slider), and the Sick toggle before the slider
  // was moved ("set" = 0) keeps the feel already saved instead of saving the slider's resting OK.
  await post("/watts-next/checkin", { set: "1", feel: "3", pick: "2" });
  assert(JSON.parse(store.get("watts:checkin:" + tday)).feel === 2, "check-in slider: a tapped word is saved");
  await post("/watts-next/checkin", { set: "0", feel: "3", sick: "1" });
  assert(
    JSON.parse(store.get("watts:checkin:" + tday)).feel === 2,
    "check-in slider: untouched slider doesn't overwrite the feel",
  );
  await post("/watts-next/checkin", { set: "1", feel: "4" });
  assert(JSON.parse(store.get("watts:checkin:" + tday)).feel === 4, "check-in slider: a moved slider is saved");
  const th = await (await req("/watts-next/")).text();
  assert(
    th.includes('class="feelrange"') &&
      th.includes('value="4"') &&
      th.includes("Good · 4/5") &&
      !th.includes("checkin unset"),
    "Today shows the check-in as a slider on the saved feel",
  );
}
r = await post("/watts-next/checkin", { feel: "3", sick: "1" });
p1 = JSON.parse(store.get("watts:plan"));
assert(
  p1.readiness.band === "rest" && p1.readiness.reasons.some((x) => x.text.includes("sick")),
  "sick check-in: rest",
);
// a ride yesterday marks that session done, then RPE
const yday = addD(tday, -1);
if (!allSessions(p1).some((s) => s.date === yday)) {
  // the plan starts today: add yesterday's session as if it had been planned
  p1.weeks[0].sessions.unshift({ date: yday, workoutId: "ss-2x20", role: "quality", status: "planned" });
  store.set("watts:plan", JSON.stringify(p1));
}
{
  MOCKA = [
    {
      id: "i9",
      name: "Zwift - Watopia",
      type: "VirtualRide",
      start_date_local: yday + "T18:00:00",
      icu_training_load: 120,
      moving_time: 4200,
      icu_ftp: 230,
      distance: 35200,
      icu_average_watts: 180,
      icu_weighted_avg_watts: 196,
      average_heartrate: 141,
      max_heartrate: 168,
    },
  ];
  const ssw = workoutById("ss-2x20");
  MOCKS = [
    {
      type: "watts",
      data: flatten(ssw.steps).flatMap((st) =>
        Array.from({ length: st.d }, (_, t) =>
          Math.round(((st.p ?? st.from + ((st.to - st.from) * t) / st.d) / 100) * 230 + ((t % 7) - 3) * 4),
        ),
      ),
    },
  ];
  MOCKS.push({
    type: "heartrate",
    data: MOCKS[0].data.map((w, i) => (i > 100 && i < 130 ? 0 : Math.round(100 + w / 4))),
  });
  await post("/watts-next/checkin", { feel: "4" });
  p1 = JSON.parse(store.get("watts:plan"));
  assert(allSessions(p1).find((s) => s.date === yday).status === "done", "yesterday's ride marks it done");
  const sc = allSessions(p1).find((s) => s.date === yday).actual;
  assert(
    sc.score >= 9 &&
      sc.scored.exec >= 0.95 &&
      sc.scored.power &&
      calls.some((c) => c.url.includes("/activity/i9/streams?types=watts")),
    `a ride that follows the plan scores high (${sc.score})`,
  );
  const dh = await (await req("/watts-next/day/" + yday)).text();
  assert(dh.includes("Workout score") && dh.includes(sc.score.toFixed(1)), "the day page shows the workout score");
  assert(
    dh.includes("Zwift - Watopia") &&
      dh.includes("35.2 km") &&
      dh.includes("<dt>NP</dt><dd>196 W</dd>") &&
      dh.includes("<dt>HR, max 168</dt><dd>141 bpm</dd>") &&
      dh.includes("70 of 73 min"),
    "the day page shows the ride itself and what the score compared",
  );
  const tr = JSON.parse(store.get("watts:ride:" + yday));
  assert(
    tr.step === 30 &&
      tr.w.length === Math.ceil(MOCKS[0].data.length / 30) &&
      dh.includes('class="gride"') &&
      dh.includes("Your power"),
    "the ride's power is drawn over the planned graph",
  );
  assert(
    tr.h.length === tr.w.length &&
      tr.h.every((v) => v > 0) &&
      dh.includes('class="ghr"') &&
      dh.includes("bpm") &&
      dh.includes("Heart rate"),
    "heart rate is drawn as a second line, dropouts left out",
  );
  {
    // rides scored before the ride details were kept are scored again (within the last 3 days)
    const pv = JSON.parse(store.get("watts:plan"));
    const sv = allSessions(pv).find((x) => x.date === yday);
    delete sv.actual.v;
    delete sv.actual.ride;
    delete pv.ridesCheckedAt;
    pv.adaptedOn = tday;
    store.set("watts:plan", JSON.stringify(pv));
    await req("/watts-next/");
    assert(
      allSessions(JSON.parse(store.get("watts:plan"))).find((x) => x.date === yday).actual.ride?.np === 196,
      "an earlier score is redone with the ride's details",
    );
  }
  assert(
    (await (await req("/watts-next/plan")).text()).includes('class="score sc-hi"'),
    "the plan shows the score next to the ride",
  );
  assert((await (await req("/watts-next/progress")).text()).includes("Avg score"), "Progress shows the average score");
  MOCKS = null;
  html = await (await req("/watts-next/")).text();
  assert(html.includes('action="/watts-next/rpe"') && html.includes(`value="${yday}"`), "asks how hard it was");
  r = await post("/watts-next/rpe", { date: yday, rpe: "9" });
  assert(allSessions(JSON.parse(store.get("watts:plan"))).find((s) => s.date === yday).rpe === 9, "RPE saved");
}
// a run yesterday shows up and counts
MOCKA = [
  ...MOCKA,
  {
    id: "i9001",
    name: "Morning run",
    type: "Run",
    start_date_local: yday + "T07:00:00",
    icu_training_load: 60,
    moving_time: 3000,
    distance: 10000,
    average_heartrate: 150,
    max_heartrate: 172,
  },
];
await post("/watts-next/checkin", { feel: "4" });
p1 = JSON.parse(store.get("watts:plan"));
assert(
  p1.runs[yday].load === 60 && p1.readiness.shadow.parts.recovery != null,
  "the daily update picks up yesterday's run",
);
html = await (await req("/watts-next/day/" + yday)).text();
assert(
  /<h2><svg class="sport" data-sport="run".*?<\/svg>Morning run <i/.test(html) &&
    html.includes("50 min · 10.0 km · 5:00 /km · HR 150 (max 172) · load 60") &&
    html.includes("Unplanned run"),
  "the day page shows the run as a session card",
);
assert(!html.includes('value="i9001"'), "a run can't be made the main strength session");
assert(chooseMain(p1, yday, "i9001").error, "chooseMain refuses a run");
html = await (await req("/watts-next/")).text();
if (mondayOf(yday) === mondayOf(tday))
  assert(/aria-label="[^"]*\bRun\b[^"]*"/.test(html.split('class="wbars"')[1]), "the week strip shows the run");
html = await (await req("/watts-next/progress")).text();
// (Progress counts from the plan's first week: on a Monday the plan starts today, so yesterday's run is before it.)
if (p1.weeks[0].start <= yday) assert(html.includes("Done includes 0.8 h of running."), "progress shows hours run");
// --- Intervals.icu webhook ---
{
  const hook = (body) =>
    worker.fetch(
      new Request(O + "/watts-next/webhook", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "https://intervals.icu" },
        body: JSON.stringify(body),
      }),
      env,
    );
  r = await hook({ secret: "x", events: [] });
  assert(r.status === 404, "webhook is off until its secret is set");
  html = await (await req("/watts-next/settings")).text();
  assert(
    html.includes("Instant updates") &&
      html.includes("intervals.icu/oauth/apply") &&
      html.includes("/watts-next/webhook") &&
      html.includes("INTERVALS_WEBHOOK_SECRET") &&
      html.includes("Bearer &lt;string&gt;"),
    "settings explain how to set up instant updates",
  );
  Object.assign(env, {
    INTERVALS_WEBHOOK_SECRET: "hooksecret",
    INTERVALS_CLIENT_ID: "cid",
    INTERVALS_CLIENT_SECRET: "csecret",
  });
  r = await hook({ secret: "wrong", events: [{ type: "ACTIVITY_UPLOADED", athlete_id: "i77" }] });
  assert(r.status === 403, "a wrong secret is refused");
  r = await worker.fetch(
    new Request(O + "/watts-next/webhook", {
      method: "POST",
      headers: { authorization: "Bearer hooksecret" },
      body: JSON.stringify({ events: [] }),
    }),
    env,
  );
  assert(r.status === 200, "the secret also works in the Authorization header");
  r = await worker.fetch(
    new Request(O + "/train/webhook", {
      method: "POST",
      headers: { authorization: "Bearer hooksecret" },
      body: JSON.stringify({ events: [] }),
    }),
    env,
  );
  assert(r.status === 404, "the webhook's first address, /train/webhook, is gone");
  r = await worker.fetch(
    new Request(O + "/watts-next/webhook", {
      method: "POST",
      headers: { authorization: "Bearer nope" },
      body: JSON.stringify({ events: [] }),
    }),
    env,
  );
  assert(r.status === 403, "a wrong Authorization header is refused");
  r = await worker.fetch(new Request(O + "/watts-next/webhook", { method: "POST", body: "not json" }), env);
  assert(r.status === 400, "a body that isn't JSON is refused");
  html = await (await req("/watts-next/settings")).text();
  assert(
    html.includes('href="/watts-next/settings/connect"') && html.includes(">Connect<"),
    "with the secrets set, settings offer Connect",
  );
  r = await req("/watts-next/settings/connect");
  const authUrl = new URL(r.headers.get("location"));
  assert(
    r.status === 302 &&
      authUrl.origin + authUrl.pathname === "https://intervals.icu/oauth/authorize" &&
      authUrl.searchParams.get("client_id") === "cid" &&
      authUrl.searchParams.get("scope") ===
        "ACTIVITY:WRITE,WELLNESS:WRITE,CALENDAR:WRITE,SETTINGS:WRITE,LIBRARY:WRITE" &&
      authUrl.searchParams.get("redirect_uri") === O + "/watts-next/settings/connected",
    "Connect sends you to Intervals.icu to authorise the app",
  );
  const st = authUrl.searchParams.get("state");
  r = await req("/watts-next/settings/connected?code=good&state=wrong");
  assert(
    r.headers.get("location").includes("hookerr=") && store.get("watts:webhook:link") == null,
    "a wrong state is refused",
  );
  r = await req("/watts-next/settings/connect");
  const st2 = new URL(r.headers.get("location")).searchParams.get("state");
  r = await req(`/watts-next/settings/connected?code=good&state=${st2}`);
  const tokCall = calls.findLast((c) => c.url === "https://intervals.icu/api/oauth/token");
  assert(
    r.headers.get("location") === "/watts-next/settings?hooked=1#icu" &&
      JSON.parse(store.get("watts:webhook:link")).athleteId === "i77" &&
      tokCall.form.client_secret === "csecret" &&
      tokCall.form.code === "good",
    "the callback swaps the code and remembers the athlete",
  );
  html = await (await req("/watts-next/settings")).text();
  assert(html.includes("Instant updates on: new rides arrive"), "settings show it's connected");
  r = await hook({
    secret: "hooksecret",
    events: [
      { type: "ACTIVITY_UPLOADED", athlete_id: "someone-else" },
      { type: "CALENDAR_UPDATED", athlete_id: "i77" },
    ],
  });
  assert(r.status === 200 && (await r.json()).used === 0, "other athletes' and non-activity events are ignored");
  r = await hook({
    secret: "hooksecret",
    events: [
      { type: "ACTIVITY_UPLOADED", athlete_id: "i77", activity: { id: "i1", start_date_local: "2019-05-01T08:00:00" } },
    ],
  });
  assert((await r.json()).used === 0, "an old activity from a history import doesn't run the plan");
  // a ride today, uploaded now
  let hp = JSON.parse(store.get("watts:plan"));
  let todayS = allSessions(hp).find((x) => x.date === tday);
  if (!todayS) {
    hp.weeks[0].sessions.push({ date: tday, workoutId: "end-60", role: "endurance", status: "planned" });
    hp.weeks[0].sessions.sort((a, b) => a.date.localeCompare(b.date));
    store.set("watts:plan", JSON.stringify(hp));
  } else {
    todayS.status = "planned";
    store.set("watts:plan", JSON.stringify(hp));
  }
  MOCKA = [{ type: "Ride", start_date_local: tday + "T16:00:00", icu_training_load: 200, moving_time: 5400 }];
  r = await hook({
    secret: "hooksecret",
    events: [{ type: "ACTIVITY_ANALYZED", athlete_id: "i77", activity: { id: "a1" } }],
  });
  hp = JSON.parse(store.get("watts:plan"));
  assert(
    r.status === 200 &&
      (await r.json()).used === 1 &&
      allSessions(hp).find((x) => x.date === tday).status === "done" &&
      store.get("watts:webhook:last"),
    "your ride today is marked done as soon as it arrives",
  );
  html = await (await req("/watts-next/")).text();
  assert(
    html.includes('action="/watts-next/rpe"') && html.includes(`value="${tday}"`),
    "and Today asks how hard it was right away",
  );
  {
    // a strength session uploaded: the webhook answers at once and the update runs after the answer
    MOCKA = [
      {
        id: "i60",
        name: "Gym",
        type: "WeightTraining",
        start_date_local: tday + "T18:00:00",
        moving_time: 2700,
        icu_training_load: 20,
      },
    ];
    const waits = [];
    r = await worker.fetch(
      new Request(O + "/watts-next/webhook", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ secret: "hooksecret", events: [{ type: "ACTIVITY_UPLOADED", athlete_id: "i77" }] }),
      }),
      env,
      { waitUntil: (p) => waits.push(p) },
    );
    assert(r.status === 200 && waits.length === 1, "the webhook answers straight away and works after");
    await Promise.all(waits);
    assert(
      JSON.parse(store.get("watts:plan")).lifts?.[tday]?.name === "Gym",
      "a strength session arrives by webhook too",
    );
    hp = JSON.parse(store.get("watts:plan"));
  }
  MOCKA = [];
  const savedW = MOCKW;
  MOCKW = [];
  hp.adaptedOn = "2000-01-01";
  store.set("watts:plan", JSON.stringify(hp));
  for (const k of ["INTERVALS_WEBHOOK_SECRET", "INTERVALS_CLIENT_ID", "INTERVALS_CLIENT_SECRET"]) delete env[k];
}
// cron: from 10 in the rider's morning, when nothing updated the plan yet
{
  const info = store.get("watts:athlete"),
    kept = store.get("watts:plan");
  const run = async (hour) => {
    const off = new Date().getUTCHours() - hour,
      back = off > 12 ? off - 24 : off < -14 ? off + 24 : off;
    store.set(
      "watts:athlete",
      JSON.stringify({
        ...JSON.parse(info),
        timezone: back > 0 ? `Etc/GMT+${back}` : `Etc/GMT-${-back}`,
        at: Date.now(),
      }),
    );
    const n = calls.length;
    let waited;
    await worker.scheduled({ cron: "20 * * * *" }, env, { waitUntil: (p) => (waited = p) });
    await waited;
    return calls.slice(n).some((c) => c.url.includes("/wellness?"));
  };
  assert(!(await run(7)), "cron: at 7 in the morning the rider may still sleep, so nothing runs");
  assert((await run(10)) && !(await run(10)), "cron: at 10 the plan is updated without the night's data, once");
  store.set("watts:plan", kept);
  if (info) store.set("watts:athlete", info);
}

// --- also under /intervals-mcp/watts-next (workers.dev) ---
r = await req("/intervals-mcp/watts-next/workouts");
html = await r.text();
assert(
  r.status === 200 && html.includes('href="/intervals-mcp/watts-next/workouts/ss-2x20"'),
  "also served under /intervals-mcp/watts-next, with its own links",
);

// --- sign out ---
r = await post("/watts-next/logout", {});
assert(r.status === 303 && /Max-Age=0/.test(r.headers.get("set-cookie")), "sign out clears the cookie");
html = await (await req("/watts-next/workouts")).text();
assert(html.includes('action="/watts-next/login"'), "session is gone after sign-out");

// Hover labels on the workout, ride and heart rate graphs
{
  const hw = workoutById("vo2-5x3");
  const dec = (h) =>
    JSON.parse(
      h
        .match(/data-pts="([^"]*)"/)[1]
        .replace(/&quot;/g, '"')
        .replace(/&amp;/g, "&")
        .replace(/&#39;/g, "'")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">"),
    );
  const plain = powerGraph(hw.steps, 230);
  assert(plain.startsWith('<div class="hov"') && plain.endsWith("</svg></div>"), "planned graph has hover points");
  assert(
    dec(plain).some((p) => p.r[0][0] === "Plan" && / W \(\d+%\)$/.test(p.r[0][1])),
    "hover shows planned watts and %",
  );
  const n0 = Math.ceil(hw.duration / 30);
  const rideG = powerGraph(hw.steps, 230, {
    ride: { step: 30, ftp: 230, w: Array(n0).fill(200), h: Array(n0).fill(150) },
  });
  const rp = dec(rideG)[5];
  assert(
    rp.r.some((r) => r[0] === "Your power" && r[1] === "200 W") &&
      rp.r.some((r) => r[0] === "Heart rate" && r[1] === "150 bpm"),
    "hover shows your power and heart rate",
  );
  assert(!powerGraph(hw.steps, 230, { compact: true }).includes("hov"), "sparklines have no hover");
  {
    const { movingRide, alignTrace } = await import("../src/watts/workouts/graph.js");
    // A 6-minute stop (no power, no heart rate) is left out, so the riding lines up with the steps.
    const w = Array(40).fill(150),
      h = Array(40).fill(140);
    for (let i = 10; i < 22; i++) w[i] = h[i] = 0;
    const m = movingRide({ step: 30, ftp: 230, w, h });
    assert(m.w.length === 28 && m.h.length === 28 && m.w.every((v) => v > 0), "pauses are left out of a ride's trace");
    const coast = Array(40).fill(150);
    coast[5] = 0;
    assert(
      movingRide({ step: 30, ftp: 230, w: coast, h: Array(40).fill(140) }).w.length === 40,
      "coasting with heart rate stays in",
    );
    assert(movingRide({ step: 30, ftp: 230, w }).w.length === 40, "no heart rate: trace kept as it is");
    // Stopped pedalling before pressing stop (19 Dec: 88 W then 35 s of 0 W): the line doesn't dive to 0 at the end.
    const tail = movingRide({ step: 30, ftp: 221, w: [...Array(20).fill(110), 60, 4, 0], h: Array(23).fill(140) });
    assert(
      tail.w.length === 21 && tail.h.length === 21 && tail.w[20] === 60,
      "trailing half-minutes without pedalling are trimmed",
    );
    assert(
      movingRide({ step: 30, ftp: 221, w: [...Array(20).fill(110), ...Array(8).fill(0)], h: Array(28).fill(140) }).w
        .length === 24,
      "at most 2 minutes are trimmed off the end",
    );
    assert(
      movingRide({ step: 30, ftp: 221, w: Array(6).fill(20), h: Array(6).fill(100) }).w.length === 6,
      "a ride that's all easy keeps its trace",
    );
    const rode = (t) => alignTrace(hw.steps, t).reduce((a, p) => a + ("skip" in p ? 0 : p.b - p.a), 0);
    assert(rode({ step: 30, ftp: 230, w, h }) === 28 * 30, "steps are lined up with the time ridden, not the clock");
    // 10×30s with 3 openers (2026-12-19): on the 30 s trace a 30 s effort is smeared over two half minutes, so the
    // 3rd opener was missed, the 1st anaerobic rep taken for it and the last two reps shown as not ridden. Every
    // phase of the half minutes must still find all 13 efforts in place.
    const aw = workoutById("an-10x30s"),
      sec = [];
    const add = (n, f) => {
      for (let i = 0; i < n; i++) sec.push(f(i));
    };
    add(600, (i) => 100 + (65 * i) / 600);
    for (let k = 0; k < 3; k++) {
      add(30, () => 239);
      add(90, () => 120);
    }
    add(180, () => 120);
    for (let k = 0; k < 10; k++) {
      add(30, () => 330);
      add(120, () => 110);
    }
    add(420, () => 110);
    for (const shift of [0, 10, 15, 20, 29]) {
      const s2 = [...Array(shift).fill(100), ...sec];
      const tw = Array.from({ length: Math.ceil(s2.length / 30) }, (_, i) => {
        const p = s2.slice(i * 30, i * 30 + 30);
        return p.reduce((a, b) => a + b, 0) / p.length;
      });
      const pcs = alignTrace(aw.steps, { step: 30, ftp: 221, w: tw });
      const hard = pcs.filter(
        (p) =>
          !("skip" in p) &&
          p.seg > 0 &&
          [1, 3, 5].concat(Array.from({ length: 10 }, (_, k) => 8 + 2 * k)).includes(p.seg),
      );
      const late = hard.every((p, i) => Math.abs(p.a - (600 + shift + (i < 3 ? i * 120 : 540 + (i - 3) * 150))) <= 30);
      assert(
        !pcs.some((p) => "skip" in p) && hard.length === 13 && late,
        `a 10×30s ride's efforts all line up on the 30 s trace (shift ${shift}: ${hard.map((p) => p.seg + "@" + p.a).join(" ")})`,
      );
    }
  }
  const hg = hrGraph({ step: 30, h: [120, 130, 0, 140] });
  assert(dec(hg).length === 3 && dec(hg)[2].t === "1:30", "strength heart rate graph has hover points");
  // Pauses (0s) don't break the line: one polyline; a ride's graph (moving) leaves the paused time out of the axis.
  const paused = [120, 130, 0, 0, 0, 0, 140, 150, 0, 145];
  const lines = (h) => (h.match(/class="ghr"/g) || []).length;
  assert(lines(hrGraph({ step: 30, h: paused })) === 1, "strength heart rate joined across a gap");
  const mv = hrGraph({ step: 30, h: paused }, true);
  assert(
    lines(mv) === 1 && dec(mv).length === 5 && dec(mv)[4].t === "2:00",
    "ride heart rate graph runs on moving time, pauses left out",
  );
  // A run's pace: a second line on the heart rate graph, and a line over a planned run.
  {
    const { paceScale } = await import("../src/watts/workouts/graph.js");
    const paceLines = (h) => (h.match(/class="gride"/g) || []).length;
    const v = [2.5, 2.7, 0, 0, 2.6, 2.6],
      h = [130, 140, 138, 0, 150, 152];
    const g = hrGraph({ step: 30, h, v }, true);
    assert(
      paceLines(g) === 1 && lines(g) === 1 && g.includes("min/km") && g.includes("Heart rate (left)"),
      "a run's graph has a pace line, a heart rate line and a legend",
    );
    assert(
      dec(g).length === 5 && dec(g)[0].r[0].join() === "Pace,6:40/km,ride" && dec(g)[2].r.length === 1,
      "hover shows the pace, and only heart rate while standing still",
    );
    assert(paceLines(hg) === 0 && !hg.includes("legend"), "without a speed the heart rate graph stays as it was");
    const only = hrGraph({ step: 30, h: [], v });
    assert(
      paceLines(only) === 1 && lines(only) === 0 && !only.includes("bpm"),
      "a run without heart rate still shows its pace",
    );
    assert(
      paceScale([2.6, 2.6, 2.6, 0.3]).lo >= 1 && paceScale([0, 2]) === null,
      "a few slow steps don't squash the pace scale",
    );
    const rw = workoutById("run-vo2-5x3"),
      n = Math.ceil(rw.duration / 30);
    const ride = { step: 30, ftp: null, w: [], h: Array(n).fill(150), v: Array(n).fill(3) };
    for (const thr of [{ pace: 1000 / 270 }, {}]) {
      const pg = powerGraph(rw.steps, thr, { ride, sport: "run" });
      assert(
        paceLines(pg) === 1 && dec(pg).some((p) => p.r.some((r) => r[0] === "Your pace" && r[1] === "5:33/km")),
        `a planned run shows your pace ${thr.pace ? "against threshold pace" : "without a threshold pace"}`,
      );
    }
    // 3 m/s with a 4:30 threshold is 81%: the line sits at the height of an 81% block.
    const flat = powerGraph(
      [{ d: 600, p: 81 }],
      { pace: 1000 / 270 },
      { ride: { ...ride, v: Array(20).fill(3), h: [] }, sport: "run" },
    );
    const top = +flat.match(/<rect[^>]* y="([\d.]+)"/)[1],
      ly = +flat.match(/class="gride" points="[\d.]+,([\d.]+)/)[1];
    assert(Math.abs(top - ly) < 0.5, "pace is drawn on the plan's scale");
    // Reading the speed: a new run once, a run kept before pace was read once more, other sessions left alone.
    const { traceLifts, getLiftTraces, speedTrace } = await import("../src/watts/today/daily.js");
    assert(
      speedTrace([...Array(15).fill(0), ...Array(15).fill(2.5), ...Array(30).fill(0)]).join() === "2.5,0",
      "standing still is left out of a half minute's pace",
    );
    const kv = new Map(),
      tenv = {
        USERS: { get: async (k) => (kv.has(k) ? JSON.parse(kv.get(k)) : null), put: async (k, x) => void kv.set(k, x) },
      };
    const tplan = {
      weeks: [],
      extras: {
        "2026-11-20": [
          { id: "r1", kind: "run", traced: true },
          { id: "g1", kind: "gym", traced: true },
        ],
        "2026-12-02": [{ id: "r2", kind: "run" }],
      },
    };
    const was = MOCKS,
      t = Array.from({ length: 60 }, (_, i) => i);
    MOCKS = [
      { type: "time", data: t },
      { type: "heartrate", data: t.map(() => 150) },
      { type: "velocity_smooth", data: t.map(() => 2.756) },
    ];
    const from = calls.length;
    await traceLifts(tenv, { cred: { athleteId: "i1", apiKey: "k" } }, tplan, "2026-12-02");
    await traceLifts(tenv, { cred: { athleteId: "i1", apiKey: "k" } }, tplan, "2026-12-02");
    MOCKS = was;
    const asked = calls.slice(from).map((c) => c.url);
    assert(asked.length === 2 && asked.every((u) => u.includes("velocity_smooth")), "each run's speed is read once");
    assert((await getLiftTraces(tenv, tplan, "2026-11-20")).r1.v.join() === "2.76,2.76", "an older run gets its pace");
    const xp = {
        extras: {
          "2026-11-20": [
            { id: "x1", kind: "ride", name: "Group ride", time: 5400 },
            { id: "x2", kind: "ride", commute: true, time: 900 },
          ],
        },
      },
      sought = [];
    const xenv = {
      USERS: {
        get: async (k) => (
          sought.push(k),
          k === "watts:best:2026-11-20:x1" ? ["Best 5 minutes since June · 268 W"] : null
        ),
      },
    };
    const xt = await getLiftTraces(xenv, xp, "2026-11-20", { cred: "k" });
    const { othersOn } = await import("../src/watts/workouts/workoutdata.js");
    assert(
      liftCards(xp, "2026-11-20", xt, "/w").split('class="bests"').length === 2 &&
        othersOn({ traces: xt }, { ...xp, weeks: [] }, "2026-11-20")[0].highlights[0].startsWith("Best 5 minutes") &&
        !sought.some((k) => k.startsWith("watts:best") && k.endsWith("x2")),
      "an extra ride shows its power best; a commute isn't looked up",
    );
  }
  const pausedRide = powerGraph(hw.steps, 230, {
    ride: {
      step: 30,
      ftp: 230,
      w: Array(n0).fill(200),
      h: Array(n0)
        .fill(150)
        .map((v, i) => (i % 7 === 3 ? 0 : v)),
    },
  });
  assert(lines(pausedRide) === 1, "heart rate over a planned ride is joined across dropouts");
}

// Today's three moments: which one opens, and what each view holds
{
  const { homeWithPlan } = await import("../src/watts/today/todaypage.js");
  const d = "2026-12-02";
  const S = (o = {}) => ({ date: d, workoutId: "th-3x10", role: "quality", status: "planned", ...o });
  const P = (s, more = {}) => ({
    goal: { type: "event", name: "Fondo", date: "2027-04-18" },
    start: "2026-11-30",
    strength: [],
    weeks: [{ n: 1, start: "2026-11-30", phase: "base", recovery: false, sessions: s ? [s] : [] }],
    ...more,
  });
  const R = (checkin) => ({ readiness: { date: d, score: 82, band: "go", reasons: [], checkin } });
  assert(
    momentOf(P(S()), S(), d, 7) === "morning" && momentOf(P(S()), S(), d, 12) === "before",
    "Today opens on Morning until noon, then on the workout",
  );
  assert(
    momentOf(P(S(), R({ feel: 4 })), S(), d, 7) === "before" &&
      momentOf(P(S(), R({ feel: 4 })), S(), d, 7, true) === "morning",
    "a check-in moves on to the workout; Refresh stays on Morning",
  );
  assert(momentOf(P(S()), S({ status: "done" }), d, 7, true) === "after", "a finished workout always opens After");
  const page = async (plan, extra = {}) =>
    await homeWithPlan(
      { base: "/w", ftp: 250, athlete: { ftp: 250, timezone: "UTC" }, url: new URL("https://x/w/"), ...extra },
      plan,
      d,
    ).text();
  let h = await page(P(S(), R(null)));
  assert(
    (h.match(/name="moment"/g) || []).length === 3 && (h.match(/name="moment"[^>]* checked/g) || []).length === 1,
    "three moments, one of them open",
  );
  assert(
    h.includes("You&#39;re ready for it.") &&
      h.includes("30-60 g/h") &&
      h.includes("1 of 1") &&
      h.includes('href="/w/day/2026-12-02#move"') &&
      h.includes("Not ridden yet"),
    "Before shows the workout, its figures and Change; After waits for the ride",
  );
  const grads = [...h.matchAll(/id="(h[a-z]\d)"/g)].map((m) => m[1]);
  assert(
    grads.length &&
      new Set(grads).size === grads.length &&
      [...h.matchAll(/url\(#(h[a-z]\d)\)/g)].every((m) => grads.includes(m[1])),
    "the big graph's gradients exist once each",
  );
  const did = S({
    status: "done",
    actual: {
      time: 2700,
      load: 50,
      score: 8.6,
      ids: ["i1"],
      scored: { power: true, exec: 0.9, dur: 1, load: 1 },
      ride: { name: "Evening ride" },
    },
  });
  h = await page(P(did, R(null)), { trace: { step: 30, ftp: 250, w: Array(90).fill(200), h: Array(90).fill(150) } });
  assert(
    /value="after" checked/.test(h) &&
      h.includes('class="bigscore') &&
      h.includes('class="gride"') &&
      h.includes('value="unmatch"') &&
      !h.includes("Not ridden yet") &&
      !h.includes("bpm, right"),
    "After shows the score, the ride over the plan and its actions",
  );
  assert(
    h.includes("How hard was") && !h.includes('#move"'),
    "After asks how hard it was; a finished workout can't be changed",
  );
  h = await page(P(null, R(null)));
  assert(
    !h.includes('name="moment"') &&
      h.includes("Rest day") &&
      h.includes('action="/w/checkin"') &&
      h.includes('class="wbars"'),
    "a rest day is one view, with the check-in and the week",
  );
  const ride = { id: "x1", kind: "ride", name: "Lunch ride", time: 3000, load: 40 };
  h = await page(P(S(), { ...R(null), extras: { [d]: [ride] } }));
  assert(
    /<details class="stepsx" open[^>]*><summary><span>Also today/.test(h) && h.includes("Add to plan"),
    "a ride that didn't count for the workout is shown open, with Add to plan",
  );
  h = await page(P(S(), { ...R(null), extras: { [d]: [{ ...ride, commute: true }] } }));
  assert(/<details class="stepsx"><summary><span>Also today/.test(h), "a commute stays folded");

  // Stretches offered once the day's training is done.
  const { mobilityTip } = await import("../src/watts/strength/gymplan.js"),
    { libraryFor } = await import("../src/watts/workouts/workouts.js");
  const id = (s, more = {}, kit = null) => mobilityTip(P(s, more), d, kit)?.s.id || null;
  const libRun = libraryFor("run").find((w) => w.cat === "easy");
  const easy = (o = {}) => S({ workoutId: "end-60", status: "done", actual: { time: 3600 }, ...o });
  assert(
    id(did) === "m-hips" &&
      id(easy()) === "m-hips" &&
      id(easy({ actual: { time: 9000 } })) === "m-back" &&
      id(easy({ workoutId: libRun.id })) === "m-ankles",
    "stretches fit the ride or run that was done",
  );
  assert(
    id(did, {}, ["roller"]) === "m-roll-ride" && id(easy(), {}, ["roller"]) === "m-hips",
    "rolling after a hard workout, only with a roller",
  );
  assert(
    !id(S()) && !id(S(), { lifts: { [d]: { time: 3000 } } }) && !id(null, { strength: [3] }),
    "no stretches before the workout or strength is done",
  );
  const rest = (more = {}, kit = null) =>
    Array.from({ length: 6 }, (_, i) => mobilityTip(P(null, more), `2026-12-0${i + 1}`, kit)?.s.id);
  assert(
    rest().join() === rest().join() &&
      new Set(rest()).size === 2 &&
      rest({}, ["roller"]).includes("m-roll-legs") &&
      id(S({ status: "skipped" })),
    "rest days get a short session, turn about, also when the ride was taken off",
  );
  assert(
    !id(null, R({ sick: true })) &&
      !id(null, { gymSkip: { [d]: ["mobility"] } }) &&
      !mobilityTip(P(null), "2026-12-20", null),
    "a rest day: not when sick, taken off or outside the plan",
  );
  assert(
    id(null, { lifts: { [d]: { time: 3000 } } }) === "m-back" &&
      id(null, { extras: { [d]: [ride] } }) === "m-hips" &&
      id(null, { extras: { [d]: [{ ...ride, kind: "run" }] } }) === "m-ankles" &&
      id(null, { extras: { [d]: [{ ...ride, commute: true }] } }) === id(null),
    "stretches after strength, an extra ride or run; a commute leaves it a rest day",
  );
  assert(
    !id(did, { gym: { [d]: [{ id: "m-evening", min: 9, x: [] }] } }) &&
      !id(did, { gymSkip: { [d]: ["mobility"] } }) &&
      !id(did, R({ sick: true })) &&
      !id(did, { timeOff: [{ from: d, to: d }] }),
    "no stretches when the day has its own, they were taken off, when sick or in time off",
  );
  assert(
    !id(did, { tipOff: d }) && !id(null, { tipOff: d }) && id(did, { tipOff: "2026-12-01" }) === "m-hips",
    "hidden with the ✕: only for that day",
  );
  h = await page(P(did, R(null)));
  assert(
    h.includes("If you like") &&
      h.includes("Hips after the ride") &&
      h.includes('href="/w/workouts/session/m-hips/go"'),
    "After offers the stretches with Start",
  );
  h = await page(P(S(), R(null)));
  assert(!h.includes("If you like"), "nothing offered while the workout is open");
  h = await page(P(null, { ...R(null), lifts: { [d]: { time: 3000, name: "Strength" } } }));
  assert(
    h.includes("If you like") && h.includes("Back and shoulders"),
    "a strength day offers them once strength is done",
  );
  const { mobilityMessage } = await import("../src/watts/messages/reminders.js");
  h = await page(P(null, R(null)));
  assert(h.includes("If you like") && h.includes("Good on a rest day"), "a rest day offers a short session");
  for (const kit of [null, ["roller"]])
    assert(
      mobilityMessage(P(null), d, kit).path === "/workouts/session/" + id(null, {}, kit) &&
        mobilityMessage(P(did), d, kit).path === "/workouts/session/" + id(did, {}, kit),
      "the evening notification offers the same session as Today",
    );
  assert(!mobilityMessage(P(null, { tipOff: d }), d), "no evening notification about the one hidden on Today");
  h = await page(P(did, { ...R(null), tipOff: d }));
  assert(!h.includes("If you like") && !h.includes('action="/w/tip"'), "a hidden card leaves nothing behind");
}

// No pinch or double-tap zoom and no overscroll bounce on phones; inputs at 16px so iOS doesn't zoom on focus.
{
  const { wattsPage: tp } = await import("../src/watts/ui/layout.js");
  const h = await tp("/watts-next", "t", "<p>x</p>").text();
  assert(
    h.includes("user-scalable=no") &&
      h.includes("overscroll-behavior:none") &&
      h.includes("touch-action:manipulation") &&
      /input,select\{[^}]*font-size:16px/.test(h),
    "zoom and overscroll are off on phones",
  );
}

// TSS: target on planned workouts, actual on finished rides, with an explainer
{
  {
    const { plainDates } = await import("../src/util.js");
    assert(
      plainDates("Missed X on 2026-12-01. Eased 2026-12-02 and 2026-12-05.", "2026-12-01") ===
        "Missed X today. Eased tomorrow and Sat 5 Dec.",
      "change log dates read as today / tomorrow / Sat 5 Dec",
    );
    assert(
      plainDates("The next quality session is the Tempo 3x10 on Wed 2026-12-02.", "2026-12-01") ===
        "The next quality session is the Tempo 3x10 tomorrow." &&
        plainDates("Moved to Fri 2026-12-04.") === "Moved to Fri 4 Dec.",
      "weekday + ISO date reads as one plain date",
    );
  }
  const { TssPop, RideSummary, ScoreLine } = await import("../src/watts/ui/cards.js");
  const { render: rnd } = await import("../src/jsx.js");
  const ti = rnd(TssPop()),
    rs = (s) => rnd(RideSummary({ s })),
    sl = (s, w) => rnd(ScoreLine({ s, w }));
  const fakeS = {
    actual: {
      time: 3180,
      load: 32,
      ride: { name: "R" },
      score: 9,
      scored: { power: true, exec: 0.9, dur: 1, load: 1 },
    },
  };
  assert(
    rs(fakeS).includes("32 TSS") &&
      sl(fakeS, { duration: 2700, tss: 31 }).includes("TSS 32 of 31") &&
      ti.includes("What is TSS?") &&
      ti.includes("IF²"),
    "finished rides show TSS, with how it's worked out",
  );
  const { planPage: pp } = await import("../src/watts/plan/planpages.js");
  const pl = await pp(
    { base: "/watts-next", ftp: 230, url: new URL("https://x/watts-next/plan") },
    generatePlan(
      parseGoalForm(form({ type: "ftp", level: "intermediate", day2: "60", day4: "60", day6: "90" }), "2026-11-30"),
      "2026-11-30",
    ),
    "2026-11-30",
  ).text();
  assert(/<span class="du">[^<]*<small> · \d+ TSS<\/small>/.test(pl), "Plan rows show each workout's TSS");
}

// The old address redirects to Watts Next
for (const path of ["/train", "/train/plan", "/intervals-mcp/train/workouts"])
  assert((await req(path, { redirect: "manual" })).status === 404, `${path}: the first address is gone`);
{
  // Signed in before the cookie was renamed: still signed in, and signing out ends it.
  const old = (await post("/watts-next/login", { token: env.ADMIN_TOKEN })).headers
    .get("set-cookie")
    .split(";")[0]
    .replace("watts_sid", "train_sid");
  const at = (path, init = {}) =>
    worker.fetch(
      new Request(O + "/watts-next" + path, { redirect: "manual", ...init, headers: { cookie: old, ...init.headers } }),
      env,
    );
  assert(
    old.startsWith("train_sid=") && /Sign out/.test(await (await at("/settings")).text()),
    "a session from before the cookie's new name still counts",
  );
  await at("/logout", { method: "POST" });
  assert(!/Sign out/.test(await (await at("/settings")).text()), "and signing out ends it");
}

// MCP routes are untouched
r = await req("/intervals-mcp/trainer");
assert(r.status === 404, "/intervals-mcp/trainer is not the coach");

// --- the free allowance used up, Claude taking over, and Gemma's OpenAI-shaped answers ---
{
  for (const k of ["hang", "fail"]) delete G[k];
  const calls = [],
    GEMMA = AI_CONFIG.chatModel,
    SCOUT = AI_CONFIG.firstModel;
  const W2 = { fail: false };
  const free = {
    async run(model, input) {
      calls.push({ model, input });
      if (W2.fail) throw new Error("3036: You have used up your daily free allocation of 10,000 neurons.");
      const msg = (m) => ({
        id: "c1",
        object: "chat.completion",
        created: 1,
        model,
        choices: [
          { index: 0, finish_reason: m.tool_calls ? "tool_calls" : "stop", message: { role: "assistant", ...m } },
        ],
      });
      if (!input.tools && input.messages[0].content.includes("Each morning"))
        return msg({ content: '<think>hmm</think>{"note": "Free model says ride easy.", "changes": []}' });
      if (input.tools && !input.messages.some((m) => m.role === "tool") && /move/.test(input.messages.at(-1).content))
        return msg({
          content: null,
          tool_calls: [
            { id: "call_1", type: "function", function: { name: "move_ride", arguments: JSON.stringify(W2.move) } },
          ],
        });
      return msg({ content: input.tools ? "Gemma coach: all good." : "Scout note: easy spin." });
    },
  };
  const e2 = D1.wrap({ USERS, AI: free }),
    ek = { ...e2, ANTHROPIC_API_KEY: "sk-test" };
  const saveFetch = globalThis.fetch,
    claudeUse = `watts:claude-use:${new Date().toISOString().slice(0, 7)}`,
    useBefore = store.get(claudeUse);
  globalThis.fetch = async (url, init = {}) =>
    String(url).startsWith("https://api.anthropic.com/")
      ? Response.json({
          id: "msg_1",
          type: "message",
          role: "assistant",
          model: "claude-haiku-5-5",
          content: [{ type: "text", text: '{"note": "Claude stands in.", "changes": []}' }],
          stop_reason: "end_turn",
          usage: { input_tokens: 1, output_tokens: 1 },
        })
      : saveFetch(url, init);
  const pl = JSON.parse(store.get("watts:plan"));
  const today2 = allSessions(pl).find((x) => x.status === "planned")?.date || pl.start;
  const review = (e, opts = { timeoutMs: 5000 }) =>
    aiAdapt(e, JSON.parse(JSON.stringify(pl)), today2, { band: "go" }, null, null, opts);
  const res = await review(e2);
  assert(
    res?.via === "workers-ai" && res.note === "Free model says ride easy." && calls.at(-1).model === SCOUT,
    "the daily review goes to Llama 4 Scout first; thinking is left out of an answer",
  );
  W2.fail = true;
  const res2 = await review(ek);
  assert(
    res2?.via === "claude" && res2.note === "Claude stands in.",
    "Workers AI's allowance used up: Claude answers the daily review for a rider with a key",
  );
  let why = null;
  await review(e2, { onFail: (w) => (why = w) });
  assert(
    why === "Workers AI's free daily allowance was used up",
    "and without a key, Today says the allowance ran out",
  );
  // the used-up allowance is remembered (for everyone) until midnight UTC: Workers AI is skipped, Claude gets the whole wait
  const order = async (e) => (await liveSteps(e, "background")).steps.map((st) => st.ai).join();
  assert(
    store.has("watts:ai-out") && (await order(ek)) === "claude" && (await order(e2)) === "workers-ai,workers-ai",
    "a used-up allowance is remembered, and Workers AI is skipped while another AI is there",
  );
  {
    const n0 = calls.length;
    const res3 = await review(ek);
    assert(res3?.via === "claude" && calls.length === n0, "while it's used up, the review goes straight to Claude");
  }
  store.delete("watts:ai-out");
  // the chat says which AI failed and why, not only the last one
  const quota = new Error("4006: you have used up your daily free allocation of 10,000 neurons");
  const credit = Object.assign(new Error("Your credit balance is too low"), { status: 400 });
  assert(
    aiTrouble(
      new AIFailed([
        { ai: "claude", e: credit },
        { ai: "workers-ai", e: quota },
      ]),
    ) ===
      "The coach couldn't answer: Claude's API credit has run out, and Workers AI's free daily allowance is used up (it resets at midnight UTC). Try again in a minute",
    "both failed: each AI is named with its reason",
  );
  assert(
    aiTrouble(
      new AIFailed([
        { ai: "claude", e: credit },
        { ai: "workers-ai", e: new Error("5007: No such model @cf/x") },
      ]),
    ).endsWith("Workers AI failed (5007: No such model @cf/x). Try again in a minute"),
    "an unknown Workers AI error is shown as it came",
  );
  assert(
    aiTrouble(new AIFailed([{ ai: "workers-ai", e: quota }])) ===
      "Workers AI's free daily allowance is used up. It resets at midnight UTC",
    "one AI alone: the plain message",
  );
  W2.fail = false;
  assert(
    (await dailyNote(e2, pl, today2, null)) === "Scout note: easy spin.",
    "the daily note comes from Llama 4 Scout",
  );
  // chat: Gemma's tool calls run, and their results go back with the call ids
  const fut = allSessions(pl).filter((x) => x.date > today2 && x.status === "planned");
  W2.move = { from: fut[0].date, to: fut[1].date };
  const p3 = JSON.parse(JSON.stringify(pl));
  const out = await coachChat(e2, p3, today2, null, [{ role: "user", text: "please move my ride" }]);
  assert(
    out.model === GEMMA &&
      out.changes.length === 1 &&
      allSessions(p3).find((x) => x.date === fut[1].date).workoutId === fut[0].workoutId,
    "Gemma 4 changes the plan through the checked tools",
  );
  assert(
    calls.at(-1).input.tools[0].type === "function" && calls.at(-1).input.tools[0].function.name,
    "Gemma 4 gets tools in the OpenAI shape",
  );
  const chatOk = await coachChat(e2, pl, today2, null, [{ role: "user", text: "how is my week?" }]);
  assert(chatOk.model === GEMMA && chatOk.reply === "Gemma coach: all good.", "chat answers come from Gemma 4");
  // a tool turn in the OpenAI shape carries the ids
  const { toolTurn } = await import("../src/watts/coach/workersai.js");
  const turn = toolTurn([{ id: "call_1", name: "move_ride", args: { from: "a", to: "b" } }], [{ ok: true }]);
  assert(
    turn[0].tool_calls[0].id === "call_1" && turn[1].tool_call_id === "call_1" && turn[1].role === "tool",
    "tool results go back with their call ids",
  );
  // the whole allowance gone, and no key: the chat asks once and says when it's back
  W2.fail = true;
  const n1 = calls.length;
  const gone = await coachChat(e2, pl, today2, null, [{ role: "user", text: "how is my week?" }]).catch((e) =>
    aiTrouble(e),
  );
  assert(
    gone === "Workers AI's free daily allowance is used up. It resets at midnight UTC" && calls.length === n1 + 1,
    "without a key, a used-up allowance is said plainly, and the second model on it isn't asked",
  );
  store.delete("watts:ai-out");
  globalThis.fetch = saveFetch;
  if (useBefore) store.set(claudeUse, useBefore);
  else store.delete(claudeUse);
}
{
  // Emails (mail.ts): to the owner when someone asks to join, to the rider when they're let in.
  const { finishWattsSignIn } = await import("../src/watts/account/signin.js");
  const { listRiders } = await import("../src/watts/account/rider.js");
  const { cleanEmail, approvedMail, joinMail, setApprovalEmail, approvalEmail } =
    await import("../src/watts/messages/mail.js");
  const acc = (id) => JSON.parse(store.get("watts:rider:" + id));
  const signIn = async (id, name) =>
    (
      await finishWattsSignIn(D1.wrap(env), {
        athleteId: id,
        name,
        accessToken: "t" + id,
        payload: { purpose: "watts", base: "/watts-next" },
      })
    ).headers
      .get("set-cookie")
      .split(";")[0];
  const act = async (id, action, typed = "") => (
    (cookie = own),
    (await post("/watts-next/settings/riders", { id, action, typed })).headers.get("location")
  );
  const before = cookie,
    f0 = globalThis.fetch;
  const own = (await post("/watts-next/login", { token: "admintok" })).headers.get("set-cookie").split(";")[0];
  const toOwner = [],
    toRider = [];
  let answers = [];
  globalThis.fetch = async (u, i) => {
    if (String(u) !== "https://api.resend.com/emails") return f0(u, i);
    toRider.push({ key: i.headers["idempotency-key"], auth: i.headers.authorization, ...JSON.parse(i.body) });
    return Response.json({ message: "no: jonas@example.com" }, { status: answers.shift() || 200 });
  };

  // Not set up: nothing is asked for or sent.
  const c1 = await signIn("i71", "Jonas Jonaitis");
  cookie = c1;
  await post("/watts-next/consent", AGREE);
  let html = await (await req("/watts-next/")).text();
  assert(
    html.includes("Almost there, Jonas") &&
      !html.includes('name="email"') &&
      (await post("/watts-next/notify", { email: "jonas@example.com" })).status === 403 &&
      !acc("i71").approvalEmail,
    "without a Resend key the waiting page asks for no address",
  );
  assert((await act("i71", "remove")) === "/watts-next/settings#riders", "declined");

  env.OWNER_EMAIL = "owner@example.com";
  env.EMAIL = { send: async (m) => (toOwner.push(m), { messageId: "1" }) };
  env.RESEND_API_KEY = "re_test";
  const c2 = await signIn("i71", "Jonas <b>Jonaitis");
  cookie = c2;
  await post("/watts-next/consent", AGREE);
  await signIn("i71", "Jonas <b>Jonaitis");
  assert(
    toOwner.length === 1 &&
      toOwner[0].to === "owner@example.com" &&
      toOwner[0].from.email === "hello@watts-next.cc" &&
      toOwner[0].subject.includes("Jonas") &&
      toOwner[0].html.includes("Jonas &lt;b&gt;") &&
      toOwner[0].text.includes("https://watts-next.cc/settings#riders"),
    "the owner gets one email when someone asks to join, not one per sign-in",
  );
  cookie = c2;
  html = await (await post("/watts-next/notify", { email: "jonas@example" })).text();
  assert(
    html.includes("look like an email address") && html.includes('value="jonas@example"') && !acc("i71").approvalEmail,
    "a mistyped address is shown again",
  );
  assert(
    (await post("/watts-next/notify", { email: " jonas@example.com " })).headers.get("location") === "/watts-next/",
    "an address is saved",
  );
  {
    // Encrypted with the key set (on this record only: the other records in this test stay plain).
    const kenv = D1.wrap({ ...env, CREDENTIALS_KEY: "mail-test" });
    await setApprovalEmail(kenv, "i71", "jonas@example.com");
    assert(
      acc("i71").approvalEmail.startsWith("enc:") && (await approvalEmail(kenv, acc("i71"))) === "jonas@example.com",
      "and kept encrypted",
    );
    await setApprovalEmail(D1.wrap(env), "i71", "jonas@example.com");
  }
  html = await (await req("/watts-next/")).text();
  assert(
    html.includes("<b>jonas@example.com</b>") && html.includes('name="email" value=""'),
    "the waiting page says where the email goes",
  );
  await signIn("i71", "Jonas Jonaitis");
  assert(acc("i71").approvalEmail, "signing in again keeps the address");
  cookie = c2;
  await post("/watts-next/notify", { email: "" });
  assert(!acc("i71").approvalEmail && !acc("i71").approvalEmailAt, "it can be taken back");
  await post("/watts-next/notify", { email: "jonas@example.com" });
  answers = [500];
  assert((await act("i71", "approve")) === "/watts-next/settings?mail=sent#riders", "approving sends it");
  assert(
    toRider.length === 2 &&
      toRider[0].key === toRider[1].key &&
      toRider[1].to[0] === "jonas@example.com" &&
      toRider[1].auth === "Bearer re_test" &&
      toRider[1].html.includes("You&#39;re in, Jonas") &&
      toRider[1].text.includes("You're in, Jonas"),
    "tried once more after a hiccup, with the same key so it can't arrive twice",
  );
  assert(!acc("i71").approvalEmail && acc("i71").accessToken, "the address is deleted once sent, the account stays");
  assert(
    (await act("i71", "approve")) === "/watts-next/settings#riders" && toRider.length === 2,
    "approving twice sends nothing more",
  );

  // The address comes from Intervals.icu at the first sign-in; taken off, it stays off.
  const withMail = (email) =>
    finishWattsSignIn(D1.wrap(env), {
      athleteId: "i73",
      name: "Rasa",
      accessToken: "t",
      email,
      payload: { purpose: "watts", base: "/watts-next" },
    });
  cookie = (await withMail("rasa@example.com")).headers.get("set-cookie").split(";")[0];
  await post("/watts-next/consent", AGREE);
  html = await (await req("/watts-next/")).text();
  assert(
    acc("i73").approvalEmail === "rasa@example.com" &&
      html.includes("ll email you when") &&
      html.includes("<b>rasa@example.com</b>"),
    "a new rider's Intervals.icu address is used without typing it",
  );
  await post("/watts-next/notify", { email: "" });
  await withMail("rasa@example.com");
  assert(!acc("i73").approvalEmail, "an address taken off doesn't come back at the next sign-in");
  await post("/watts-next/settings/delete");
  assert(
    !store.has("watts:rider:i73") && !(await listRiders(env)).i73,
    "someone waiting can delete their request and data",
  );
  cookie = (await withMail("rasa@example.com")).headers.get("set-cookie").split(";")[0];
  await post("/watts-next/settings/delete");
  assert(!store.has("watts:rider:i73") && !(await listRiders(env)).i73, "and so can someone who doesn't agree");
  await withMail("not an address");
  assert(!acc("i73").approvalEmail, "something that isn't an address is left out");
  await act("i73", "remove");

  {
    // Only an address Intervals.icu has confirmed is read.
    const { startIntervalsSignIn, finishIntervalsSignIn } = await import("../src/intervals/oauth.js");
    const ienv = { ...env, INTERVALS_CLIENT_ID: "c", INTERVALS_CLIENT_SECRET: "s" },
      f1 = globalThis.fetch;
    const read = async (ok) => {
      const go = await startIntervalsSignIn(ienv, "https://x.dev/cb", { purpose: "watts" }),
        to = new URL(go.headers.get("location"));
      globalThis.fetch = async (u) =>
        Response.json(
          String(u).includes("/oauth/token")
            ? { access_token: "t" }
            : { id: "i74", name: "Rasa", email: "rasa@example.com", icu_email_verified: ok },
        );
      const done = await finishIntervalsSignIn(
        ienv,
        new Request("https://x.dev/cb?code=1&state=" + to.searchParams.get("state"), {
          headers: { cookie: go.headers.get("set-cookie").split(";")[0] },
        }),
      );
      globalThis.fetch = f1;
      return done.email;
    };
    assert(
      (await read(true)) === "rasa@example.com" && (await read(false)) === null,
      "sign-in passes on a confirmed Intervals.icu address only",
    );
  }

  // An email that can't be sent doesn't stop anything.
  env.EMAIL = {
    send: async () => {
      throw new Error("E_SENDER_DOMAIN_NOT_AVAILABLE");
    },
  };
  cookie = await signIn("i72", "Ona");
  await post("/watts-next/consent", AGREE);
  await post("/watts-next/notify", { email: "ona@example.com" });
  answers = [403];
  assert(
    (await act("i72", "approve")) === "/watts-next/settings?mail=failed#riders" &&
      (await listRiders(env)).i72.approved &&
      !acc("i72").approvalEmail,
    "a failed email doesn't stop the approval, and the address still goes",
  );
  assert((await (await req("/watts-next/settings?mail=failed")).text()).includes("be sent. They"), "the owner is told");

  // The owner's test of both.
  answers = [403];
  const loc = new URL(await act("", "testmail"), O);
  assert(
    loc.searchParams.get("mailowner") === "E_SENDER_DOMAIN_NOT_AVAILABLE" &&
      loc.searchParams.get("mailrider") === "Resend 403: no: (address)",
    "a test says what went wrong, without any address",
  );
  assert(
    (await (await req(loc.pathname + loc.search)).text()).includes("E_SENDER_DOMAIN_NOT_AVAILABLE"),
    "and Settings shows it",
  );
  assert(
    cleanEmail("a@b.co") &&
      ["a@b", "a b@c.lt", "a@b.co, c@d.co", "<a@b.co>", "a@b.co\nbcc:x@y.z", ""].every((x) => !cleanEmail(x)),
    "only a single plain address is taken",
  );
  assert(
    joinMail("A\r\nBcc: x").subject === "A Bcc: x wants to join Watts Next" &&
      approvedMail("").text.startsWith("You're in\n"),
    "names stay on one line, and may be missing",
  );

  for (const id of ["i71", "i72"]) await act(id, "remove", (await listRiders(env))[id].name);
  assert(!(await listRiders(env)).i71 && !(await listRiders(env)).i72, "typing their name removes them");
  for (const k of ["OWNER_EMAIL", "EMAIL", "RESEND_API_KEY"]) delete env[k];
  globalThis.fetch = f0;
  cookie = before;
}
{
  // Today's "Adjusted from" note and how long ago strength was.
  const line = strengthLine({ strength: [1, 4], lifts: { "2026-11-30": { time: 3600 } } }, "2026-12-02");
  assert(
    line.includes("last on 2026-11-30 (2 days before today)") && line.includes("next on 2026-12-03 (tomorrow)"),
    "strength line counts the days since Monday's session",
  );
  assert(
    absDays("Had strength yesterday; easing today.", "2026-12-01") === "Had strength 2026-11-30; easing 2026-12-01.",
    "an AI reason keeps the dates it meant",
  );
  const tempo = WORKOUTS.find((w) => w.id === "tempo-3x10"),
    easy = WORKOUTS.find((w) => w.id === "end-60") || WORKOUTS.find((w) => w.cat === "endurance");
  const same = {
    custom: {},
    log: [
      { date: "2026-12-02", kind: "ai", text: "Changed 2026-12-02 from Tempo 3×10 to X. Had strength 2026-12-01." },
    ],
  };
  const s1 = {
    date: "2026-12-02",
    workoutId: "tempo-3x10",
    original: "tempo-3x10",
    adapted: "manual",
    status: "planned",
  };
  assert(easedOffer(same, [s1], "2026-12-02") === null, "no Adjusted from note when the ride is the planned one");
  const s2 = { ...s1, workoutId: easy.id };
  const stale = {
    log: [
      {
        date: "2026-12-02",
        kind: "ai",
        text: `Changed 2026-12-02 from ${tempo.name} to Something else. Had strength 2026-12-01.`,
      },
    ],
  };
  const h2 = easedOffer(stale, [s2], "2026-12-02").text;
  assert(
    h2.includes(`Adjusted from ${tempo.name}.`) && !h2.includes("strength"),
    "a reason about another change isn't shown",
  );
  const fresh = {
    log: [
      {
        date: "2026-12-02",
        kind: "ai",
        text: `Changed 2026-12-02 from ${tempo.name} to ${easy.name}. Had strength 2026-11-30.`,
      },
    ],
  };
  const h3 = easedOffer(fresh, [s2], "2026-12-02").text;
  assert(
    h3.includes("Had strength Mon 30 Nov.") && h3.includes(`Adjusted from ${tempo.name}.`),
    "the reason for today's ride is shown with a plain date",
  );
}
{
  // An easier ride picked while tired stays, but Today offers the planned one back when the rider wakes up fresher.
  const d0 = "2026-12-01",
    d1 = "2026-12-02",
    long = WORKOUTS.find((w) => w.id === "end-90"),
    hard = WORKOUTS.find((w) => w.id === "th-3x10");
  const mk = (orig, then) => {
    const p = {
      start: "2026-11-30",
      goal: { type: "fitness" },
      days: {},
      strength: [],
      weeks: [
        {
          n: 1,
          start: "2026-11-30",
          phase: "base",
          sessions: [{ date: d1, workoutId: orig.id, role: "endurance", status: "planned" }],
        },
      ],
      readiness: { date: d0, ...then },
    };
    assert(!setWorkout(p, d1, "rec-60", d0).error, "easy spin picked for tomorrow");
    return p;
  };
  const tired = { score: 58, band: "ease", checkin: { feel: 2 } };
  const offer = (p, r) => freshOffer({ ...p, readiness: { date: d1, ...r } }, p.weeks[0].sessions[0], d1);
  const p = mk(long, tired),
    s = p.weeks[0].sessions[0];
  assert(
    s.adapted === "manual" && s.original === long.id && s.picked.on === d0 && s.picked.score === 58,
    "the pick keeps the day and its readiness",
  );
  let o = offer(p, { score: 78, band: "go" });
  assert(
    o?.workout.id === long.id && o.why === "You're fresher than yesterday.",
    "fresher in the morning: the planned ride is offered back",
  );
  assert(
    offer(p, { score: 57, band: "ease", checkin: { feel: 4 } })?.why === "You feel good today.",
    "a Good check-in offers it too",
  );
  assert(
    !offer(p, { score: 60, band: "ease" }) &&
      !offer(p, { score: 40, band: "rest", checkin: { feel: 5 } }) &&
      !offer(p, { score: 80, band: "go", checkin: { feel: 2 } }) &&
      !offer(p, { score: 80, band: "go", checkin: { feel: 5, sick: true } }),
    "no offer when still tired, resting or sick",
  );
  assert(!freshOffer(p, s, d1), "no offer without this morning's readiness");
  assert(s.workoutId === "rec-60", "the offer itself changes nothing");
  assert(
    !offer(mk(long, { score: 80, band: "go" }), { score: 90, band: "go" }),
    "a ride picked while fresh is left alone",
  );
  const h = mk(hard, tired);
  assert(offer(h, { score: 78, band: "go" }), "a key session is offered back too");
  h.strength = [2];
  assert(!offer(h, { score: 78, band: "go" }), "but not the day after strength");
  setWorkout(p, d1, long.id, d1);
  assert(!offer(p, { score: 78, band: "go" }), "gone once it's back");
}
{
  // Other riders: sign in with Intervals.icu, wait for the owner's approval, then get their own plan.
  const { finishWattsSignIn } = await import("../src/watts/account/signin.js");
  const { scopedKV, takeAI, AI_LIMITS, listRiders } = await import("../src/watts/account/rider.js");
  const ownerCookie = (await post("/watts-next/login", { token: "admintok" })).headers.get("set-cookie").split(";")[0];
  const ownerPlan = store.get("watts:plan");
  store.set("user:h2", JSON.stringify({ name: "Rider Two", athleteId: "i2", apiKey: "riderkey" }));
  store.set("athlete:i2", "h2");
  let r = await finishWattsSignIn(D1.wrap(env), {
    athleteId: "i404",
    name: "Stranger",
    accessToken: "x",
    payload: { purpose: "watts", base: "/watts-next" },
  });
  assert(
    r.status === 303 &&
      r.headers.get("set-cookie") &&
      (await listRiders(env)).i404?.approved === false &&
      JSON.parse(store.get("watts:rider:i404")).accessToken === "x" &&
      !store.has("athlete:i404"),
    "anyone with Intervals.icu can ask to join, without joining the connector",
  );
  const strangerCookie = r.headers.get("set-cookie").split(";")[0];
  cookie = strangerCookie;
  await post("/watts-next/consent", AGREE);
  r = await finishWattsSignIn(D1.wrap(env), {
    athleteId: "i2",
    name: "Rider Two",
    accessToken: "rtok",
    scope: "",
    payload: { purpose: "watts", base: "/watts-next" },
  });
  const riderCookie = (r.headers.get("set-cookie") || "").split(";")[0];
  assert(
    r.status === 303 && /^watts_sid=[a-f0-9]{48}$/.test(riderCookie) && (await listRiders(env)).i2?.approved === false,
    "a member signing in asks to join and gets a session",
  );
  assert(
    JSON.parse(store.get("user:h2")).accessToken === "rtok",
    "the new Intervals.icu token is saved on the member record",
  );
  cookie = riderCookie;
  let html = await (await req("/watts-next/")).text();
  {
    // First the terms and the consent (consent.tsx), before the waiting page and everything else.
    const { CONSENT_V, agreed, mayUseData } = await import("../src/watts/account/consent.js");
    const { AI_COMPANIES, CHAINS, aiCompanies } = await import("../src/watts/coach/ai-config.js");
    const rec = () => JSON.parse(store.get("watts:rider:i2"));
    assert(
      html.includes("Before you start, Rider") &&
        html.includes('href="/watts-next/terms"') &&
        html.includes('href="/watts-next/privacy"') &&
        (html.match(/type="checkbox"/g) || []).length === 3 &&
        !/type="checkbox"[^>]*checked/.test(html) &&
        !html.includes("Almost there"),
      "a new rider is asked to agree first, with nothing ticked",
    );
    assert(
      (await post("/watts-next/coach", { q: "hi" })).status === 403 &&
        (await (await req("/watts-next/settings")).text()).includes("Before you start"),
      "nothing else opens before that",
    );
    const half = await post("/watts-next/consent", { health: "1", terms: "1" });
    html = await half.text();
    assert(
      half.status === 400 &&
        html.includes("needs all three") &&
        (html.match(/type="checkbox"[^>]*checked/g) || []).length === 2 &&
        !rec().consent,
      "one box missing: nothing is saved, and the ticked ones stay",
    );
    r = await post("/watts-next/consent", AGREE);
    assert(
      r.headers.get("location") === "/watts-next/" &&
        rec().consent.v === CONSENT_V &&
        Date.now() - Date.parse(rec().consent.at) < 6e4 &&
        rec().accessToken === "rtok",
      "their answer is saved with its version and time",
    );
    await finishWattsSignIn(D1.wrap(env), {
      athleteId: "i2",
      name: "Rider Two",
      accessToken: "rtok",
      scope: "",
      payload: { purpose: "watts", base: "/watts-next" },
    });
    assert(agreed(rec()), "signing in again doesn't ask again");
    assert(
      !agreed({ consent: { v: CONSENT_V - 1 } }) &&
        mayUseData({}, "2026-12-30") &&
        !mayUseData({}, "2026-12-31") &&
        mayUseData(rec(), "2027-02-01"),
      "riders from before go on until 31 December, then only with their consent",
    );
    // Riders agree to these companies by name. Another one here means: raise CONSENT_V, update the privacy policy, then this line.
    assert(
      CONSENT_V +
        ":" +
        aiCompanies()
          .map((c) => c.name)
          .join() ===
        "1:Cloudflare,Anthropic" &&
        Object.values(CHAINS)
          .flat()
          .every((x) => AI_COMPANIES[x.ai]),
      "the AI companies riders agreed to are the ones in use",
    );
    html = await (await req("/watts-next/")).text();
  }
  assert(html.includes("Almost there, Rider") && !html.includes("Settings</span>"), "a rider waits until approved");
  r = await post("/watts-next/settings/riders", { id: "i2", action: "approve" });
  assert(r.status === 403 && !(await listRiders(env)).i2.approved, "a waiting rider can't approve themselves");
  cookie = ownerCookie;
  html = await (await req("/watts-next/settings")).text();
  assert(
    html.includes("Rider Two") && html.includes('value="approve"'),
    "the owner sees the waiting rider in Settings",
  );
  r = await post("/watts-next/settings/riders", { id: "i2", action: "approve" });
  assert(r.status === 303 && (await listRiders(env)).i2.approved, "the owner approves them");
  {
    // Removing someone who trains here takes their name, typed (removerider.tsx).
    const { typedRight, removeWord } = await import("../src/watts/account/removerider.js");
    html = await (await req("/watts-next/settings")).text();
    assert(
      html.includes('data-remove="i2"') && html.includes('id="rmask"'),
      "Remove opens a question instead of removing",
    );
    for (const typed of [undefined, "", "Rider", "Rider Three"]) {
      r = await post("/watts-next/settings/riders", {
        id: "i2",
        action: "remove",
        ...(typed == null ? {} : { typed }),
      });
      assert(
        r.headers.get("location") === "/watts-next/settings?remove=name#riders" &&
          (await listRiders(env)).i2 &&
          store.has("watts:rider:i2"),
        "nobody is removed without the right name: " + typed,
      );
    }
    assert(
      (await (await req("/watts-next/settings?remove=name")).text()).includes("Nobody was removed"),
      "and Settings says so",
    );
    assert(
      typedRight(" Ruta  O’Brien", "i9", "Rūta O'Brien") &&
        !typedRight("ruta o'brien", "i9", "Rūta O'Brien") &&
        !typedRight("", "i9", "Rūta") &&
        !typedRight("", "i9", ""),
      "capitals matter; accents, spaces and curly quotes don't; nothing typed never counts",
    );
    assert(
      removeWord("i9", "Оля 🚴") === "i9" && typedRight("i9", "i9", "Оля 🚴"),
      "a name many keyboards can't type: their athlete id instead",
    );
  }
  await post("/watts-next/settings/riders", { id: "i404", action: "approve" });
  cookie = strangerCookie;
  html = await (await req("/watts-next/settings")).text();
  assert(
    html.includes("Delete my Watts Next data") && calls.at(-1).key === "x",
    "an approved rider who isn't a connector member uses their own Intervals.icu access",
  );
  cookie = ownerCookie;
  await post("/watts-next/settings/riders", { id: "i404", action: "remove", typed: (await listRiders(env)).i404.name });
  assert(
    !store.has("watts:rider:i404") && !(await listRiders(env)).i404,
    "removing a rider forgets their Intervals.icu access",
  );
  cookie = riderCookie;
  html = await (await req("/watts-next/")).text();
  assert(
    !html.includes("Almost there, Rider") && store.get("watts:plan") === ownerPlan,
    "an approved rider gets in, and the owner's plan is untouched",
  );
  const startOf = () => JSON.parse(store.get("watts:u:i2:start") || "null");
  const [actsWere, wellnessWas] = [MOCKA, MOCKW];
  const strava = Array.from({ length: 5 }, (_, i) => ({
    id: "s" + i,
    source: "STRAVA",
    start_date_local: "2026-11-20T08:00:00",
    _note: "STRAVA activities are not available via the API",
  }));
  const first = async (acts, wellness, page = "") => {
    MOCKA = acts;
    MOCKW = wellness;
    return (await req("/watts-next/" + page)).text();
  };
  assert(
    startOf()?.done.length === 0 && !store.has("watts:start"),
    "a rider just let in gets first steps, the owner doesn't",
  );
  html = await first([], []);
  assert(
    html.includes("Welcome, ") &&
      !html.includes("What Watts Next can see") &&
      html.includes("Just tell me what to do today"),
    "a new rider's first page has the ways to train",
  );
  assert(
    html.indexOf("Open setup guide") > 0 &&
      html.indexOf("Open setup guide") < html.indexOf("How do you want to train?") &&
      html.split('"/watts-next/setup"').length === 2,
    "with the setup guide on top while something is missing",
  );
  {
    const { setupMissing } = await import("../src/watts/account/firststeps.js");
    const acts = { rides: 5, runs: 0, strava: 0 },
      body = ["sleep"];
    assert(
      !setupMissing({ ftp: 200 }, { acts, body }) &&
        !setupMissing({ ftp: 200 }, { acts: null, body: null }) &&
        setupMissing({}, { acts, body }) &&
        setupMissing({ ftp: 200 }, { acts: { ...acts, strava: 9 }, body }) &&
        setupMissing({ ftp: 200 }, { acts, body: [] }),
      "and not when everything is there or nothing is known",
    );
  }
  html = await first([], [], "setup");
  assert(
    html.includes("What Watts Next can see") &&
      html.includes("No rides or runs yet") &&
      html.includes("No sleep or recovery data yet"),
    "the setup guide says what is missing",
  );
  html = await first(strava, []);
  assert(
    html.includes("Your activities come from Strava"),
    "a rider with only Strava activities hears why they're missing",
  );
  html = await first(
    [
      { type: "Run", moving_time: 1800 },
      { type: "Run", moving_time: 1800 },
    ],
    [{ id: gToday, sleepSecs: 25000, hrv: 60 }],
    "setup",
  );
  assert(
    html.includes("2 runs in the last 90 days") &&
      html.includes("A short history is fine") &&
      html.includes("No threshold pace yet") &&
      html.includes("Sleep and HRV") &&
      !html.includes("FTP 2"),
    "a runner sees their runs and pace, not an FTP",
  );
  assert(startOf().done.join() === "device", "activities coming in tick off the device");
  store.set("watts:u:i2:start", JSON.stringify({ ...startOf(), done: [] }));
  [MOCKA, MOCKW] = [[], []];
  r = await post("/watts-next/plan", { type: "fitness", level: "beginner", day2: "60", day6: "90" });
  const rp = JSON.parse(store.get("watts:u:i2:plan") || "null");
  assert(
    r.status === 303 && rp && store.get("watts:plan") === ownerPlan,
    "the rider's plan is saved in their own space",
  );
  assert(
    calls.filter((c) => c.url.includes("/events/bulk")).at(-1).key === "rtok",
    "the rider's workouts go to their own calendar",
  );
  const listNow = async () => ((await (await req("/watts-next/")).text()).match(/<h3>Next: ([^<]+)/) || [])[1]?.trim();
  const guide = async () =>
    [
      ...(await (await req("/watts-next/setup")).text()).matchAll(
        /<details class="lsn[^>]*id="([^"]+)"[\s\S]*?<small>([^<]+)/g,
      ),
    ]
      .map((m) => `${m[1]}: ${m[2]}`)
      .join(", ");
  html = await (await req("/watts-next/")).text();
  const wanted = (html.match(/<section class="fsteps"[\s\S]*?<\/section>/) || [""])[0];
  assert(
    wanted.includes("1 of 5 done") &&
      !wanted.includes("<li") &&
      wanted.includes("/watts-next/setup#connect") &&
      html.includes('id="checkin"'),
    "Today opens with one card: how far they are and the next step, which opens in the setup guide",
  );
  assert((await listNow()) === "Connect your devices", "devices come first");
  assert(
    (await guide()) ===
      "connect: Needed, numbers: Done, claude: Optional, for a quicker coach, phone: Optional, checkin-how: On Today",
    "the setup guide has the same steps, with the FTP ticked for a rider who has one",
  );
  await post("/watts-next/checkin", { pick: "4" });
  assert(
    startOf().done.join() === "checkin" && (await guide()).endsWith("checkin-how: Done"),
    "checking in ticks it off",
  );
  await post("/watts-next/first-steps", { step: "nonsense" });
  r = await post("/watts-next/first-steps", { step: "device", back: "setup" });
  assert(
    r.headers.get("location") === "/watts-next/setup" &&
      startOf().done.join() === "checkin,device" &&
      (await listNow()) === "Add your Anthropic key",
    "a step ticked off in the guide moves Today on to the next one",
  );
  r = await post("/watts-next/first-steps", { step: "claude" });
  assert(
    r.headers.get("location") === "/watts-next/" &&
      (await listNow()) === "Put it on your phone" &&
      (await guide()).includes("claude: Skipped"),
    "a step skipped on Today stays in the guide, ticked",
  );
  await post("/watts-next/first-steps", { step: "phone" });
  html = await (await req("/watts-next/")).text();
  assert(!html.includes('id="fs-h"') && startOf().off, "with every step done the card goes for good");
  assert(
    (await guide()) === "connect: Done, numbers: Done, claude: Skipped, phone: Done, checkin-how: Done",
    "and the guide keeps its ticks",
  );
  assert(
    startOf().keys && !html.includes("Get more out of Watts Next"),
    "a rider whose first steps had the keys isn't asked about them again",
  );
  {
    // The setup guide: what's done and what isn't, and key forms that come back to it.
    html = await (await req("/watts-next/setup")).text();
    const part = (id) => (html.match(new RegExp(`<details class="lsn[^>]*id="${id}"[\\s\\S]*?</summary>`)) || [""])[0];
    assert(
      ["connect", "numbers", "claude", "phone"].every(part) &&
        part("numbers").includes("did") &&
        part("claude").includes("Skipped") &&
        !part("garmin"),
      "the setup guide has every part, with a tick on what is there",
    );
    assert(
      [
        "Garmin",
        "Wahoo",
        "MyWhoosh",
        "Zwift",
        "ROUVY",
        "Hammerhead Karoo",
        "COROS",
        "Suunto",
        "Polar",
        "Apple Watch",
      ].every((n) => html.includes(`<summary><span>${n}</span>`)) && html.includes("No boxes to tick"),
      "it has steps for each device",
    );
    assert(
      html.split('name="back" value="setup"').length === 2 &&
        html.includes('name="ckey"') &&
        !html.includes('name="gkey"') &&
        !html.includes("personalApiToken"),
      "the Anthropic key can be added there, and there's no Garmin key any more",
    );
    r = await post("/watts-next/settings/claude", { action: "save", ckey: "nope", back: "setup" });
    assert(
      r.headers.get("location").startsWith("/watts-next/setup?claudeerr=") &&
        r.headers.get("location").endsWith("#claude"),
      "a key form on the setup guide comes back to it",
    );
    r = await post("/watts-next/settings/claude", { action: "save", ckey: "nope", back: "https://evil.example" });
    assert(r.headers.get("location").startsWith("/watts-next/settings?claudeerr="), "and never goes anywhere else");
    // Riders whose first steps were over before they spoke of the keys: one card, once.
    store.set("watts:u:i2:start", JSON.stringify({ at: "2026-12-01", done: ["device"], off: true }));
    store.set("watts:u:i2:rideby", '{"meter":true,"by":"power"}');
    store.set("watts:u:i2:learn", JSON.stringify({ at: "2026-12-01", read: [], off: true }));
    html = await (await req("/watts-next/")).text();
    assert(
      html.includes("Get more out of Watts Next") && !html.includes("Garmin key") && html.includes("An Anthropic key"),
      "a rider without the key hears of it once",
    );
    r = await post("/watts-next/news", { setup: "open" });
    assert(
      r.headers.get("location") === "/watts-next/setup" &&
        startOf().keys &&
        startOf().off &&
        startOf().done.join() === "device" &&
        !(await (await req("/watts-next/")).text()).includes("Get more out of"),
      "Show me how opens the guide and the card is gone",
    );
    store.delete("watts:u:i2:rideby");
    store.delete("watts:u:i2:learn");
    const was = cookie;
    cookie = "";
    html = await (await req("/watts-next/connect")).text();
    assert(
      html.includes("Connect your devices") && html.includes("event.mywhoosh.com") && !html.includes('name="gkey"'),
      "the device guide is open to people who haven't joined yet",
    );
    cookie = was;
  }
  store.set("watts:u:i2:start", JSON.stringify({ at: "2026-12-01", done: [] }));
  await post("/watts-next/first-steps", { do: "off" });
  assert(
    startOf().off && !(await (await req("/watts-next/")).text()).includes('id="fs-h"'),
    "Skip all takes the card away",
  );
  store.delete("watts:u:i2:start");
  assert(
    !(await (await req("/watts-next/")).text()).includes('id="fs-h"') &&
      (await post("/watts-next/first-steps", { step: "phone" })).status === 303 &&
      !startOf(),
    "riders who were here before never get it",
  );
  {
    const { setupSteps, nextStep, countActs } = await import("../src/watts/account/firststeps.js");
    const list = (athlete, how) =>
      setupSteps({ base: "", athlete, start: { at: "", done: [] }, push: null, ua: "", ...how });
    const ticks = (steps) =>
      steps
        .filter((x) => x.done)
        .map((x) => x.id)
        .join();
    const runner = list({ ftp: null, sendsTo: ["COROS"] }, { plan: { goal: { sport: "run" } }, ua: "iPhone" });
    assert(
      ticks(runner) === "device" &&
        nextStep(runner).id === "numbers" &&
        nextStep(runner).text.includes("your running pace,"),
      "a runner is asked for a pace only, and a connected watch is already ticked",
    );
    const both = (athlete, done = []) => list(athlete, { sport: "both", start: { at: "", done } });
    assert(
      ticks(both({ ftp: 200, runPace: 3.5 })) === "numbers" &&
        !ticks(both({ ftp: 200 })) &&
        both({ ftp: 200 })[1].text.includes("your running pace,") &&
        both({})[1].text.includes("FTP and running pace"),
      "riders who do both need both numbers",
    );
    assert(
      both({}, ["numbers"])[1].skipped &&
        ticks(both({}, ["numbers"])) === "numbers" &&
        !both({ ftp: 200, runPace: 3.5 }, ["numbers"])[1].skipped,
      "numbers that were skipped are ticked, and count as done once they're there",
    );
    assert(!both({}).some((x) => x.id === "checkin"), "daily suggestions leave the check-in out");
    assert(
      list({ ftp: 200 }, { start: null })
        .map((x) => x.id)
        .join() === "device,numbers,claude,phone" && ticks(list({ runPace: 3 }, { start: null })) === "numbers",
      "riders who were here before see the four things to set up",
    );
    assert(
      JSON.stringify(countActs([...strava, { type: "Ride", moving_time: 60 }])) === '{"rides":1,"runs":0,"strava":5}',
      "Strava's empty activities are counted apart",
    );
    // Garmin connected, but only Strava's older activities there: say so, instead of asking to connect.
    const { SeenRows, SetupCard, setupMissing } = await import("../src/watts/account/firststeps.js");
    const { linksOf } = await import("../src/watts/account/devices.js");
    const garmin = (o) => ({
      ftp: 250,
      sendsTo: [],
      links: linksOf({
        icu_garmin_health: true,
        icu_garmin_training: true,
        icu_garmin_sync_activities: true,
        icu_garmin_download_wellness: true,
        icu_garmin_upload_workouts: true,
        strava_authorized: true,
        ...o,
      }),
    });
    const seen = { acts: { rides: 0, runs: 0, strava: 9 }, body: ["sleep"] },
      on = garmin(),
      no = garmin({ icu_garmin_training: false, icu_garmin_upload_workouts: false });
    const see = (athlete, s = seen, older = "open") => String(SeenRows({ base: "/w", athlete, seen: s, older }));
    assert(
      see(on).includes("Garmin is connected") &&
        see(on).includes("older ones came from Strava") &&
        see(on).includes("/w/setup#history") &&
        !see(on).includes("Your activities come from Strava"),
      "with Garmin connected, Strava's older activities aren't a problem to fix",
    );
    assert(
      see(on, seen, "asked").includes("once its email is here") &&
        see(on, seen, "asked").includes("Next step") &&
        see(on, seen, "coming").includes("on its way") &&
        !see(on, seen, "coming").includes("#history"),
      "history that was asked for or is on its way isn't offered again",
    );
    assert(
      !see(on, { ...seen, acts: { rides: 0, runs: 0, strava: 0 } }, null).match(/Strava|No rides|#history/),
      "a connected rider without any activities isn't asked to connect either",
    );
    assert(
      see(on, { ...seen, acts: { rides: 2, runs: 0, strava: 9 } }).includes("2 rides in the last 90 days"),
      "the first ones from Garmin show even while Strava has more",
    );
    const alone = { ftp: 250, links: linksOf({ strava_authorized: true }) },
      off = garmin({ icu_garmin_sync_activities: false });
    assert(
      see(alone).includes("Your activities come from Strava") && see(off).includes("Your activities come from Strava"),
      "Strava alone, or Garmin with its activities off, still needs connecting",
    );
    assert(
      !setupMissing(on, seen) && setupMissing(no, seen) && setupMissing(alone, seen),
      "a connected rider has nothing missing, unless Garmin may not take workouts",
    );
    assert(
      String(SetupCard({ base: "/w", athlete: no, seen })).includes("Garmin is connected."),
      "the first page knows it's connected",
    );
    assert(
      ticks(list(on)).startsWith("device") &&
        !ticks(list(no)).includes("device") &&
        list(no)[0].text.includes("Connect it again") &&
        !ticks(list(off)).includes("device"),
      "connected ticks the first step, unless Garmin wasn't allowed to take planned workouts",
    );
  }
  [MOCKA, MOCKW] = [actsWere, wellnessWas];
  html = await (await req("/watts-next/settings")).text();
  assert(
    html.includes("Delete my Watts Next data") &&
      html.includes("You agreed on") &&
      !html.includes("Train with") &&
      !html.includes("Instant updates") &&
      !html.includes("Riders"),
    "riders' settings leave out the owner's",
  );
  assert(
    !html.includes('id="garmin"') && !html.includes('name="gkey"') && !html.includes("Personal API key"),
    "riders aren't asked for a Garmin key, and the Garmin row waits for the app's own keys",
  );
  assert(
    html.includes('id="tabs"') &&
      /<nav class="tabs"[^>]*>[\s\S]*?>Today<[\s\S]*?>Plan<[\s\S]*?class="mid[^"]*"[\s\S]*?>Coach<[\s\S]*?>Progress<[\s\S]*?>More</.test(
        html,
      ),
    "phone tabs: Today, Plan, Coach (raised), Progress, More by default",
  );
  assert(
    /id="more-sheet"[\s\S]*?>Readiness<[\s\S]*?>Workouts<[\s\S]*?>About you<[\s\S]*?>Settings</.test(html) &&
      html.includes('class="tab on"'),
    "More lists the other pages and Settings, and lights up on Settings",
  );
  // "Save as an app" popup: on Today only.
  assert(!html.includes('id="install-pop"'), "no save-as-an-app popup on Settings");
  const today = await (await req("/watts-next", { cookie })).text();
  assert(
    today.includes('id="install-pop"') && today.includes("beforeinstallprompt") && today.includes("Add to Home Screen"),
    "Today can offer to save Watts Next as an app",
  );
  r = await post("/watts-next/settings/tabs", { t0: "", t1: "/plan", t2: "/coach", t3: "/readiness" });
  assert(
    r.headers.get("location") === "/watts-next/settings?tabs=saved#tabs" &&
      store.get("watts:u:i2:tabs") === JSON.stringify(["", "/plan", "/coach", "/readiness"]) &&
      !store.has("watts:tabs"),
    "a rider's phone tabs are saved in their own space",
  );
  r = await post("/watts-next/settings/tabs", { t0: "", t1: "/coach", t2: "/coach", t3: "/readiness" });
  assert(
    store.get("watts:u:i2:tabs") === JSON.stringify(["", "/coach", "/plan", "/readiness"]),
    "picking a page another tab shows swaps the two",
  );
  html = await (await req("/watts-next/progress")).text();
  assert(
    /<nav class="tabs"[^>]*>[\s\S]*?>Today<[\s\S]*?>Coach<[\s\S]*?class="mid[^"]*"[\s\S]*?>Plan<[\s\S]*?>Readiness<[\s\S]*?>More</.test(
      html,
    ) &&
      /id="more-sheet"[\s\S]*?class="on"[^>]*>[\s\S]*?>Progress</.test(html) &&
      (html.match(/<nav class="tabs"/g) || []).length === 1,
    "pages show the rider's own tabs, Progress under More",
  );
  r = await post("/watts-next/settings/tabs", { reset: "1" });
  assert(
    r.headers.get("location") === "/watts-next/settings?tabs=reset#tabs" && !store.has("watts:u:i2:tabs"),
    "Reset goes back to the default tabs",
  );
  await post("/watts-next/settings/garmin", { action: "save", gkey: "good-garmin-key", consent: "1" });
  assert(!JSON.parse(store.get("watts:rider:i2")).garminKey, "no key is taken any more");
  {
    // A key a rider saved before: it goes to the connector if they're a member there, and leaves Watts Next (garminkeys.ts).
    const { riderRecord, saveRiderRecord } = await import("../src/watts/account/rider.js");
    const { sealSecret } = await import("../src/util.js");
    const readMember = () => JSON.parse(store.get("user:h2"));
    const envD = D1.wrap(env),
      was = store.get("watts:rider:i2"),
      memberWas = store.get("user:h2"),
      KEY = "rider-garmin-key";
    const give = () => (
      store.set(
        "watts:rider:i2",
        JSON.stringify({ ...JSON.parse(was), garminKey: KEY, garminSavedAt: "2026-12-10T00:00:00Z" }),
      ),
      store.set("watts_garmin_token:i2", "{}")
    );
    const rec = () => JSON.parse(store.get("watts:rider:i2"));
    assert(store.get("athlete:i2") === "h2", "(this rider is a member of the connector)");
    const down = {
      ...envD,
      MCP: {
        ...envD.MCP,
        keepGarminKey: async () => {
          throw new Error("down");
        },
      },
    };
    give();
    let r2 = await riderRecord(down, "i2");
    assert(
      !r2.garminKey && r2.hadGarminKey && rec().garminKey === KEY,
      "the connector didn't answer: the key isn't used, and not lost either",
    );
    await saveRiderRecord(envD, "i2", "Rider Two", "rtok");
    assert(rec().garminKey === KEY, "also when they sign in again meanwhile");
    r2 = await riderRecord(envD, "i2");
    assert(
      !r2.garminKey &&
        r2.hadGarminKey &&
        !rec().garminKey &&
        !rec().garminSavedAt &&
        rec().hadGarminKey &&
        !store.has("watts_garmin_token:i2"),
      "then the key and its token are gone from Watts Next",
    );
    assert(
      readMember().garminKey === KEY &&
        readMember().garminOwn &&
        readMember().accessToken === JSON.parse(memberWas).accessToken,
      "and the connector's Garmin tools have it",
    );
    store.set("user:h2", JSON.stringify({ ...JSON.parse(memberWas), garminKey: "their-own", garminOwn: true }));
    give();
    await riderRecord(envD, "i2");
    assert(
      readMember().garminKey === "their-own" && !rec().garminKey,
      "a key they gave the connector itself stays theirs",
    );
    // Not a member, with the key saved encrypted.
    const envC = D1.wrap({ ...env, CREDENTIALS_KEY: "test-secret" });
    store.set(
      "watts:rider:i809",
      JSON.stringify({
        name: "No member",
        athleteId: "i809",
        accessToken: "t",
        garminKey: await sealSecret(envC, KEY),
        garminSavedAt: "2026-12-10T00:00:00Z",
      }),
    );
    r2 = await riderRecord(envC, "i809");
    assert(
      !r2.garminKey &&
        !JSON.parse(store.get("watts:rider:i809")).garminKey &&
        ![...store].some(([k, v]) => k.startsWith("user:") && v.includes("i809")),
      "someone who isn't a member: it's deleted, and nobody is made a member",
    );
    store.delete("watts:rider:i809");
    store.set("watts:rider:i2", was);
    store.set("user:h2", memberWas);
    store.delete("watts_garmin_token:i2");
  }
  {
    // The owner's switch for the connector's Garmin keys (garminkeys.ts), and the bar of sections in Settings.
    const { wattsLink } = await import("../src/bridge/watts.js");
    const envD = D1.wrap(env),
      page = async (p) => (await req("/watts-next" + p)).text(),
      shared = "watts:garmin-off";
    const flip = async (to, who = ownerCookie) => {
      cookie = who;
      const x = await post("/watts-next/settings/garminkeys", { to });
      cookie = riderCookie;
      return x;
    };
    cookie = riderCookie;
    assert(
      (await post("/watts-next/settings/model", { model: "v2" })).headers.get("location") === "/watts-next/settings" &&
        !(await page("/settings")).includes('id="model"'),
      "riders cannot see or change the readiness model",
    );
    await flip("off", riderCookie);
    assert(
      !store.has(shared) && !(await page("/settings")).includes('id="garminkeys"'),
      "a rider can't use the owner's Garmin switch",
    );
    const bar = async () => {
      const h = await page("/settings"),
        ids = [...h.match(/id="setnav"[\s\S]*?<\/nav>/)[0].matchAll(/href="#(\w+)"/g)].map((x) => x[1]);
      return [ids, [...h.matchAll(/<section class="setgrp" id="(\w+)"/g)].map((x) => x[1])];
    };
    const [barIds, groups] = await bar();
    assert(
      barIds.join() === groups.join() && !barIds.includes("manage"),
      "the bar in Settings links to every section on the page, in order",
    );
    cookie = ownerCookie;
    const [ownIds, ownGroups] = await bar();
    cookie = riderCookie;
    assert(ownIds.join() === ownGroups.join() && ownIds.includes("manage"), "with the owner's section for the owner");
    r = await flip("off");
    assert(
      r.headers.get("location") === "/watts-next/settings?garminkeys=1#garminkeys" && store.has(shared),
      "the owner switches the connector's Garmin keys off",
    );
    cookie = ownerCookie;
    html = await page("/settings");
    cookie = riderCookie;
    assert(
      html.includes("Garmin keys in the connector") && html.includes("Off since") && html.includes("Turn on"),
      "the owner sees that it's off",
    );
    const link = wattsLink(envD),
      envO = D1.wrap({ ...env, OWNER_ATHLETE_ID: "i2" });
    assert(
      (await link.garminOff("i2")) && (await link.garminOff("")) && !(await wattsLink(envO).garminOff("i2")),
      "the owner's own key keeps working",
    );
    await flip("on");
    assert(!store.has(shared) && !(await link.garminOff("i2")), "and on again");
  }
  {
    // A rider's own Anthropic key: their coach chat uses Claude with it; the owner's key is never theirs.
    const saveFetch = globalThis.fetch;
    const keysBefore = new Set(store.keys());
    const AK = { keys: [], models: 0 };
    globalThis.fetch = async (url, init = {}) => {
      if (!String(url).startsWith("https://api.anthropic.com/")) return saveFetch(url, init);
      const hd = new Headers(init.headers);
      const key = hd.get("x-api-key") || (hd.get("authorization") || "").replace(/^Bearer /, "");
      AK.keys.push(key);
      if (String(url).includes("/v1/models/")) {
        AK.models++;
        return key.includes("bad")
          ? new Response(
              JSON.stringify({ type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } }),
              { status: 401, headers: { "content-type": "application/json" } },
            )
          : Response.json({ type: "model", id: "claude-haiku-5-5", display_name: "Claude Haiku 5.5" });
      }
      return Response.json({
        id: "msg_r",
        type: "message",
        role: "assistant",
        model: "claude-haiku-5-5",
        content: [{ type: "text", text: "Claude says hi." }],
        stop_reason: "end_turn",
        usage: { input_tokens: 10, output_tokens: 5 },
      });
    };
    const OWNER_KEY = "sk-ant-owner-0000000000000000000000",
      RIDER_KEY = "sk-ant-rider-1111111111111111111111";
    env.ANTHROPIC_API_KEY = OWNER_KEY;
    html = await (await req("/watts-next/coach")).text();
    assert(!html.includes("Claude Haiku"), "a rider without a key doesn't get the owner's Claude");
    await post("/watts-next/coach", { q: "hi" });
    assert(!AK.keys.includes(OWNER_KEY), "a rider's chat never uses the owner's Anthropic key");
    html = await (await req("/watts-next/settings")).text();
    assert(
      html.includes('id="claude"') &&
        html.includes('name="ckey"') &&
        html.includes("stored encrypted, used only for your own coach and sent"),
      "riders can add their own Anthropic key, with a note on how it's kept",
    );
    r = await post("/watts-next/settings/claude", { action: "save", ckey: "hello" });
    assert(
      decodeURIComponent(r.headers.get("location")).includes("claudeerr=Paste your Anthropic API key") && !AK.models,
      "something that isn't a key isn't sent anywhere",
    );
    r = await post("/watts-next/settings/claude", { action: "save", ckey: "sk-ant-bad-22222222222222222222222" });
    assert(
      decodeURIComponent(r.headers.get("location")).includes("Anthropic didn't accept that key") &&
        !JSON.parse(store.get("watts:rider:i2")).anthropicKey,
      "a key Anthropic refuses isn't saved",
    );
    r = await post("/watts-next/settings/claude", { action: "save", ckey: RIDER_KEY });
    assert(
      r.headers.get("location") === "/watts-next/settings?claude=saved#claude" &&
        JSON.parse(store.get("watts:rider:i2")).anthropicKey === RIDER_KEY,
      "a working key is saved on the rider's record",
    );
    html = await (await req("/watts-next/settings")).text();
    assert(
      html.includes("<b>Claude Haiku 5.5</b>") && html.includes("Your key, added"),
      "the rider sees their key in use",
    );
    assert(html.includes("Claude this month: no answers yet"), "no Claude answers yet this month");
    html = await (await req("/watts-next/coach")).text();
    assert(html.includes("Answers come from Claude Haiku 5.5"), "the rider's coach page names Claude");
    AK.keys = [];
    await post("/watts-next/coach", { q: "hi again" });
    assert(AK.keys.length && AK.keys.every((k) => k === RIDER_KEY), "the rider's chat uses only their own key");
    html = await (await req("/watts-next/settings")).text();
    assert(
      /Claude this month: <b>1<\/b> answer · 15 tokens · <b>under \$0.01<\/b>/.test(html) &&
        store.has(`watts:u:i2:claude-use:${new Date().toISOString().slice(0, 7)}`),
      "the rider's Settings count their own Claude answers and cost, kept in their own space",
    );
    await finishWattsSignIn(D1.wrap(env), {
      athleteId: "i2",
      name: "Rider Two",
      accessToken: "rtok",
      scope: "",
      payload: { purpose: "watts", base: "/watts-next" },
    });
    assert(JSON.parse(store.get("watts:rider:i2")).anthropicKey === RIDER_KEY, "signing in again keeps the key");
    r = await post("/watts-next/settings/claude", { action: "remove" });
    assert(
      r.headers.get("location") === "/watts-next/settings?claude=removed#claude" &&
        !JSON.parse(store.get("watts:rider:i2")).anthropicKey,
      "a rider can remove their key",
    );
    cookie = ownerCookie;
    html = await (await req("/watts-next/settings")).text();
    assert(
      html.includes("On, with the ANTHROPIC_API_KEY secret") &&
        html.includes("Save key here") &&
        /id="crepf"[^>]*hidden/.test(html),
      "the owner sees the secret in use, with a hidden form to save a key here instead",
    );
    const at = (id) => html.indexOf(`<section class="setgrp" id="${id}"`);
    assert(
      at("training") > 0 &&
        at("training") < at("app") &&
        at("app") < at("connections") &&
        at("connections") < at("manage"),
      "owner Settings come in groups: training, app, connections, owner",
    );
    const grp = (id) => html.slice(at(id), html.indexOf("</section>", at(id)));
    assert(
      grp("training").includes('id="ftp"') &&
        grp("training").includes('id="hrzones"') &&
        grp("training").includes('id="targets"') &&
        grp("app").includes('id="tabs"') &&
        grp("app").includes('id="notifications"') &&
        !grp("connections").includes('id="garmin"') &&
        grp("connections").includes('id="claude"') &&
        grp("connections").includes("Instant updates") &&
        grp("manage").includes('id="riders"') &&
        grp("manage").includes("Claude this month") &&
        !grp("connections").includes("Claude this month"),
      "each setting is a row in its group, riders and AI usage under Owner",
    );
    const rowVal = (id) =>
      html.match(
        new RegExp(`<details class="stepsx" id="${id}"><summary><span>[^<]*</span><em[^>]*>([^<]*)</em>`),
      )?.[1];
    assert(
      /^\d+ W$/.test(rowVal("ftp")) &&
        rowVal("claude") === "Claude Haiku 5.5" &&
        rowVal("devices") === "Not known" &&
        rowVal("tabs") === "Default" &&
        rowVal("notifications") === "Off",
      "each row shows its current value",
    );
    const OWNER_SAVED = "sk-ant-saved-3333333333333333333333";
    r = await post("/watts-next/settings/claude", { action: "save", ckey: OWNER_SAVED });
    const ownerRec = JSON.parse(store.get("watts:claude-key") || "null");
    assert(
      r.headers.get("location") === "/watts-next/settings?claude=saved#claude" &&
        ownerRec?.key &&
        (!env.CREDENTIALS_KEY || ownerRec.key !== OWNER_SAVED) &&
        ownerRec.savedAt,
      "the owner can save their key in Settings (sealed when CREDENTIALS_KEY is set)",
    );
    assert(
      !JSON.parse(store.get("watts:rider:i2")).anthropicKey &&
        ![...store.keys()].some((k) => k.startsWith("watts:u:") && k.endsWith(":claude-key")),
      "the owner's saved key isn't in any rider's space",
    );
    html = await (await req("/watts-next/settings")).text();
    assert(
      html.includes("Your key, added") &&
        !html.includes("On, with the ANTHROPIC_API_KEY secret") &&
        html.includes("Riders never use it"),
      "with a saved key the owner sees it in use instead of the secret",
    );
    AK.keys = [];
    await post("/watts-next/coach", { q: "owner hi" });
    assert(
      AK.keys.length && AK.keys.every((k) => k === OWNER_SAVED),
      "the owner's chat uses the saved key over the secret",
    );
    delete env.ANTHROPIC_API_KEY;
    AK.keys = [];
    await post("/watts-next/coach", { q: "owner hi, no secret" });
    assert(
      AK.keys.length && AK.keys.every((k) => k === OWNER_SAVED),
      "with the secret deleted the owner's chat still uses Claude with the saved key",
    );
    cookie = riderCookie;
    AK.keys = [];
    await post("/watts-next/coach", { q: "rider hi" });
    assert(!AK.keys.includes(OWNER_SAVED), "a rider's chat never uses the owner's saved key");
    cookie = ownerCookie;
    r = await post("/watts-next/settings/claude", { action: "remove" });
    html = await (await req("/watts-next/settings")).text();
    assert(
      r.headers.get("location") === "/watts-next/settings?claude=removed#claude" &&
        !store.has("watts:claude-key") &&
        html.includes('name="ckey"') &&
        html.includes("Use my key"),
      "the owner can remove the saved key; with no secret the key form shows",
    );
    cookie = riderCookie;
    delete env.ANTHROPIC_API_KEY;
    globalThis.fetch = saveFetch;
    // (the chat these checks left in the rider's space would upset the counts below)
    for (const k of [...store.keys()])
      if ((k.startsWith("watts:u:i2:") || k.startsWith("watts:claude-use:")) && !keysBefore.has(k)) store.delete(k);
  }
  r = await post("/watts-next/settings", { owner: "i2" });
  assert(r.status === 303 && store.get("watts:owner") !== "i2", "a rider can't pick the account");
  r = await post("/watts-next/settings/riders", { id: "i2", action: "remove" });
  assert((await listRiders(env)).i2, "a rider can't remove riders");
  const e2 = riderEnv(D1.wrap(env), "i2");
  for (let i = 0; i < AI_LIMITS.chat; i++) await takeAI(e2, "chat", "2026-12-02");
  assert(
    !(await takeAI(e2, "chat", "2026-12-02")) &&
      (await takeAI(e2, "plan", "2026-12-02")) &&
      store.has("watts:u:i2:aiuse:2026-12-02"),
    "riders have a daily AI allowance in their own space",
  );
  await e2.USERS.put("watts:icu:2026-12-02", "{}");
  const listed = await e2.USERS.list({ prefix: "watts:icu:" });
  assert(
    listed.keys.some((k) => k.name === "watts:icu:2026-12-02") &&
      listed.keys.every((k) => k.name.startsWith("watts:icu:")),
    "listing inside a rider's space gives back the usual names",
  );
  {
    // Every per-rider record, the Garmin readiness too, lands in the rider's own space.
    const { putCheckin } = await import("../src/watts/readiness/checkin.js");
    const { putSnapshot } = await import("../src/watts/garmin/garminready.js");
    const before = new Map(store);
    await putCheckin(e2, "2026-12-02", { legs: 2 });
    await putSnapshot(e2, "2026-12-02", { score: 55 });
    for (const k of [
      "watts:te:2026-12-02",
      "watts:gftp",
      "watts:chat",
      "watts:ride:2026-12-02",
      "watts:lift:2026-12-02:x",
      "watts:runpace",
      "watts:runby",
      "watts:hrzones",
      "watts:ai-cool",
    ])
      await e2.USERS.put(k, "{}");
    const added = [...store.keys()].filter((k) => !before.has(k));
    assert(
      added.length === 11 && added.every((k) => k.startsWith("watts:u:i2:")),
      "check-ins, Garmin readiness, chat and traces are all kept in the rider's own space",
    );
    assert(
      !store.has("watts:garmin:2026-12-02") && !store.has("watts:checkin:2026-12-02"),
      "the owner's keys don't see the rider's records",
    );
    for (const k of added) store.delete(k);
    // A coach-built workout belongs to one plan: the shared registry of them doesn't let another rider open or use it.
    const { placeCustom } = await import("../src/watts/workouts/custom.js");
    const other = { weeks: [{ start: "2030-01-07", sessions: [] }] };
    assert(
      !setWorkout(structuredClone(other), "2030-01-09", "end-60", "2030-01-07").error,
      "a library workout can go on that day",
    );
    const mine = placeCustom(
      { weeks: [{ start: "2030-01-07", sessions: [] }] },
      { name: "Secret ride", steps: [{ d: 3600, p: 60 }] },
      "2030-01-08",
      "2030-01-07",
    );
    assert(mine.workout?.id && workoutById(mine.workout.id), "a custom workout is registered");
    assert(
      setWorkout(other, "2030-01-09", mine.workout.id, "2030-01-07").error,
      "another plan can't put someone else's custom workout on a day",
    );
    cookie = riderCookie;
    r = await req("/watts-next/workouts/" + mine.workout.id);
    assert(
      r.status === 404 && !(await r.text()).includes("Secret ride"),
      "another rider can't open someone else's custom workout",
    );
  }
  r = await post("/watts-next/settings/delete", {});
  assert(
    r.status === 303 &&
      ![...store.keys()].some((k) => k.startsWith("watts:u:i2:")) &&
      !store.has("watts:rider:i2") &&
      !store.has("watts_garmin_token:i2") &&
      !(await listRiders(env)).i2 &&
      store.get("watts:plan") === ownerPlan,
    "Delete my data clears only that rider's data, Garmin key too",
  );
  html = await (await req("/watts-next/")).text();
  assert(
    html.includes("Admin token") && !html.includes("Sign in with Intervals.icu"),
    "signed out after deleting (no Intervals.icu app set up: token sign-in only)",
  );
  const envO = { ...env, INTERVALS_CLIENT_ID: "c", INTERVALS_CLIENT_SECRET: "s" };
  cookie = "";
  html = await (await worker.fetch(new Request(O + "/watts-next/"), envO)).text();
  assert(
    html.includes("Sign in with Intervals.icu") && !html.includes("Admin token") && !html.includes("owner"),
    "the sign-in page offers only Intervals.icu",
  );
  assert(
    html.includes('href="https://watts-next.cc/mcp/join"') &&
      html.includes("How to join") &&
      html.includes("room for 10 riders") &&
      html.includes('href="/watts-next/privacy"') &&
      [...html.matchAll(/(?:src|srcset)="\/(watts-next\/welcome\/[a-z-]+\.webp)\?v=\d+"/g)].length === 12 &&
      [...html.matchAll(/(?:src|srcset)="\/(watts-next\/welcome\/[a-z-]+\.webp)/g)].every((m) =>
        existsSync(new URL("../public/" + m[1], import.meta.url)),
      ),
    "the welcome page says how to join, and its pictures are there",
  );
  assert(
    [...html.matchAll(/"\/(watts-next\/welcome\/film-[a-z]+\.(?:mp4|webp))\?v=\d+"/g)].filter((m) =>
      existsSync(new URL("../public/" + m[1], import.meta.url)),
    ).length === 4 && !html.includes("<video"),
    "the film's two shapes and their pictures are there, and no video loads by itself",
  );
  {
    const film = (headers = {}, method = "GET") =>
      worker.fetch(new Request("https://watts-next.cc/watts-next/welcome/film-tall.mp4?v=1", { method, headers }), {
        ...envO,
        ASSETS: { fetch: async () => new Response("0123456789") },
      });
    const part = async (range) => {
      const a = await film({ range });
      return [a.status, a.headers.get("content-range"), a.headers.get("content-length"), await a.text()].join("|");
    };
    assert(
      (await part("bytes=0-1")) === "206|bytes 0-1/10|2|01" &&
        (await part("bytes=4-")) === "206|bytes 4-9/10|6|456789" &&
        (await part("bytes=-3")) === "206|bytes 7-9/10|3|789" &&
        (await part("bytes=8-99")) === "206|bytes 8-9/10|2|89",
      "iPhones get the film in the parts they ask for",
    );
    assert(
      (await part("bytes=10-")) === "416|bytes */10|0|" && (await part("bytes=5-2")) === "200||10|0123456789",
      "parts that aren't there",
    );
    const whole = await film(),
      head = await film({}, "HEAD");
    assert(
      whole.status === 200 &&
        whole.headers.get("accept-ranges") === "bytes" &&
        (await whole.text()) === "0123456789" &&
        head.headers.get("content-length") === "10" &&
        (await head.text()) === "",
      "the whole film, and only its size",
    );
  }
  html = await (await worker.fetch(new Request(O + "/watts-next/?owner=1"), envO)).text();
  assert(
    html.includes("Sign in with Intervals.icu") && html.includes('action="/watts-next/login"'),
    "the admin token form is only at ?owner=1",
  );
  store.set("watts:owner", "i2");
  const ro = await finishWattsSignIn(D1.wrap(env), {
    athleteId: "i2",
    name: "Rider Two",
    accessToken: "rtok",
    scope: "",
    payload: { purpose: "watts", base: "/watts-next" },
  });
  cookie = ro.headers.get("set-cookie").split(";")[0];
  html = await (await req("/watts-next/settings")).text();
  assert(
    html.includes("Train with") && !(await listRiders(env)).i2,
    "the owner signs in with Intervals.icu and gets their own settings, no approval",
  );
  store.delete("watts:owner");
  const envF = { ...env, OWNER_ATHLETE_ID: "i1" };
  cookie = ownerCookie;
  html = await (await worker.fetch(new Request(O + "/watts-next/settings", { headers: { cookie } }), envF)).text();
  assert(
    !html.includes("Train with") &&
      html.includes("Intervals.icu i1") &&
      html.includes(`action="/watts-next/logout"`) &&
      html.includes("Riders"),
    "with OWNER_ATHLETE_ID the owner sees their account and Sign out, no picker",
  );
  // With CREDENTIALS_KEY set, tokens are stored encrypted and still work.
  {
    const { openSecret, sealSecret } = await import("../src/util.js");
    const envC = { ...envF, CREDENTIALS_KEY: "test-secret" },
      sealed = await sealSecret(envC, "a secret to seal");
    assert(
      sealed.startsWith("enc:v1:") &&
        !sealed.includes("a secret to seal") &&
        (await openSecret(envC, sealed)) === "a secret to seal" &&
        (await openSecret(envF, "plain-key")) === "plain-key",
      "seal/open round trip; plain keys still read",
    );
    let threw = false;
    try {
      await openSecret({ CREDENTIALS_KEY: "other" }, sealed);
    } catch {
      threw = true;
    }
    assert(threw, "a different CREDENTIALS_KEY can't read it");
    const { riderRecord, saveRiderRecord } = await import("../src/watts/account/rider.js");
    await saveRiderRecord(D1.wrap(envC), "i808", "Enc Rider", "ridertok808");
    assert(
      JSON.parse(store.get("watts:rider:i808")).accessToken.startsWith("enc:v1:") &&
        (await riderRecord(D1.wrap(envC), "i808")).cred.token === "ridertok808",
      "a rider's Intervals.icu token is stored encrypted and read back",
    );
    store.delete("watts:rider:i808");
  }
  // What the connector held before the two were separated comes over once: the owner's access. Its Garmin key stays there.
  {
    const { getOwner } = await import("../src/watts/account/owner.js");
    const { riderRecord } = await import("../src/watts/account/rider.js");
    const envH = D1.wrap({ ...env, OWNER_ATHLETE_ID: "i6" }),
      member = {
        name: "Six",
        athleteId: "i6",
        accessToken: "new-tok",
        scope: "S",
        tokenSavedAt: "2026-12-20T00:00:00Z",
        garminKey: "member-key",
        garminSavedAt: "2026-12-10T00:00:00Z",
      };
    store.set("athlete:i6", "h6");
    store.set("user:h6", JSON.stringify(member));
    store.set(
      "watts:rider:i6",
      JSON.stringify({
        name: "Six",
        athleteId: "i6",
        accessToken: "old-tok",
        savedAt: "2026-12-02T00:00:00Z",
        anthropicKey: "keep",
      }),
    );
    let o = await getOwner(D1.wrap(envH));
    assert(
      o.cred.token === "new-tok" &&
        !o.garminKey &&
        !o.hadGarminKey &&
        o.anthropicKey === "keep" &&
        store.get("user:h6") === JSON.stringify(member),
      "the owner's newest access is copied to Watts Next, and the connector keeps its Garmin key to itself",
    );
    await finishWattsSignIn(envH, {
      athleteId: "i6",
      name: "Six",
      accessToken: "tok-3",
      scope: "",
      payload: { base: "/watts-next" },
    });
    o = await getOwner(D1.wrap(envH));
    assert(
      o.cred.token === "tok-3" && !o.garminKey && JSON.parse(store.get("user:h6")).accessToken === "tok-3",
      "a Watts Next sign-in renews both tokens and brings no key back",
    );
    store.delete("athlete:i6");
    store.delete("user:h6");
    assert(
      (await getOwner(D1.wrap(envH))).cred.token === "tok-3",
      "the owner's Watts Next works without a connector membership",
    );
    store.delete("watts:rider:i6");
    // A connector member who isn't a rider gets no Watts Next record (e.g. an old session after Delete my data).
    store.set("athlete:i6", "h6");
    store.set("user:h6", JSON.stringify(member));
    assert(
      (await riderRecord(D1.wrap(env), "i6")) === null && !store.has("watts:rider:i6"),
      "a member who never asked to join Watts Next has no record there",
    );
    store.delete("athlete:i6");
    store.delete("user:h6");
  }
  cookie = ownerCookie;
}
{
  // Garmin as a backup when Intervals.icu leaves Garmin data out (garminfill.js).
  const { fillActivities, fillWellness, garminActivities, garminDays, isStub, wellnessBlanked } =
    await import("../src/watts/garmin/garminfill.js");
  const rider = { athleteId: "i9", garminLink: { user: "g9", permissions: [] } };
  // What Garmin sent, as garminpush.ts keeps it.
  const T0 = (iso) => Date.parse(iso + "Z") / 1000,
    act = (id, startLocal, type, secs, more = {}) => ({
      id,
      name: "",
      type,
      start: T0(startLocal) - 7200,
      startLocal,
      secs,
      ...more,
    });
  const sentWas = ["2026-12-01", "2026-12-02"].map((d) => ["watts:gday:" + d, store.get("watts:gday:" + d)]);
  store.set(
    "watts:gday:2026-12-01",
    JSON.stringify({
      daily: { restingHR: 52 },
      hrv: { avg: 70 },
      stress: { bbHigh: 80, bbLow: 20, off: 7200, pts: [[T0("2026-12-01T05:00:00"), 80]] },
      acts: {
        111: act(111, "2026-12-01T07:02:00", "ROAD_BIKING", 3600, {
          name: "Morning ride",
          distance: 30000,
          avgHR: 140,
          device: "Edge 540",
        }),
      },
    }),
  );
  store.set(
    "watts:gday:2026-12-02",
    JSON.stringify({
      daily: { restingHR: 58 },
      sleep: { secs: 19800, score: 55 },
      hrv: { avg: 52 },
      stress: { bbHigh: 61, bbLow: 15, off: 7200, pts: [[T0("2026-12-02T05:00:00"), 61]] },
      acts: { 222: act(222, "2026-12-02T18:00:00", "VIRTUAL_RIDE", 2700, { name: "Zwift" }) },
    }),
  );
  const gd = await garminDays(D1.wrap(env), rider, "2026-11-04", "2026-12-02");
  assert(
    JSON.stringify(gd["2026-12-02"]) ===
      JSON.stringify({ bodyBattery: 61, sleepScore: 55, sleepSecs: 19800, restingHR: 58, hrv: 52 }) &&
      gd["2026-12-01"].bodyBattery === 80,
    "what Garmin sent is read by date",
  );
  assert(
    (await garminDays(D1.wrap(env), { athleteId: "i9" }, "2026-11-04", "2026-12-02")) === null &&
      (await garminActivities(D1.wrap(env), { athleteId: "i9" }, "2026-11-04", "2026-12-02")) === null,
    "and only for a rider who is connected",
  );
  const days = [
    { id: "2026-12-01", ctl: 50, atl: 55 },
    { id: "2026-12-02", ctl: 50, atl: 56, restingHR: 60 },
  ];
  assert(wellnessBlanked(days, gd) === false, "a day with some Intervals.icu recovery data isn't blanked");
  assert(
    wellnessBlanked([{ id: "2026-12-02", ctl: 50 }], gd) === true,
    "a day with none while Garmin has some is blanked",
  );
  fillWellness(days, gd);
  assert(
    days[1].restingHR === 60 &&
      days[1].hrv === 52 &&
      days[1].sleepSecs === 19800 &&
      days[0].hrv === 70 &&
      days[1].ctl === 50,
    "missing values come from Garmin; Intervals.icu's are kept",
  );
  const r = readiness(days, null, null, {
    older: Array.from({ length: 30 }, (_, i) => [`2026-11-${String(i + 1).padStart(2, "0")}`, 70]),
  });
  assert(
    r.reasons.some((x) => /HRV 52/.test(x.text)) && r.reasons.some((x) => /sleep/.test(x.text)),
    "filled HRV and sleep count in readiness",
  );
  assert(
    isStub({ id: "i1", start_date_local: "2026-12-01T07:00:00", _note: "not available via the API" }) &&
      isStub({ id: "i2", start_date_local: "x" }) &&
      !isStub({ id: "i3", moving_time: 3600 }),
    "stubs: a note, or no time and no load",
  );
  const ga = await garminActivities(D1.wrap(env), rider, "2026-11-25", "2026-12-02");
  assert(
    ga[0].type === "Ride" &&
      ga[0].moving_time === 3600 &&
      ga[0].sent &&
      ga[0].device === "Edge 540" &&
      ga[1].type === "VirtualRide" &&
      ga[1].moving_time === 2700 &&
      ga[1].icu_training_load === null,
    "Garmin activities in Intervals.icu's shape",
  );
  const filled = fillActivities(
    [
      { id: "i500", start_date_local: "2026-12-01T07:00:00", _note: "blocked" },
      { id: "i501", type: "WeightTraining", start_date_local: "2026-11-30T18:00:00", moving_time: 3000 },
    ],
    ga,
  );
  assert(
    filled.length === 3 &&
      filled[1].id === "i500" &&
      filled[1].type === "Ride" &&
      filled[1].moving_time === 3600 &&
      filled[1].garmin &&
      filled[2].id === "garmin-222" &&
      filled[0].moving_time === 3000,
    "a stub takes Garmin's figures, a missing ride is added, full activities stay",
  );
  assert(
    fillActivities(
      [{ id: "i600", type: "Ride", start_date_local: "2026-12-02T18:05:00", moving_time: 2600, icu_training_load: 40 }],
      [ga[1]],
    ).length === 1,
    "a ride Intervals.icu has in full isn't added twice",
  );
  // Through the daily read: Intervals.icu blanks today's recovery data and stubs the ride.
  const { refreshReadiness } = await import("../src/watts/today/daily.js");
  const { loadPlan } = await import("../src/watts/plan/sync.js");
  if (await loadPlan(D1.wrap(env))) {
    const today = "2026-12-02";
    const saveW = MOCKW,
      saveA = MOCKA;
    // The nights from before the last four weeks are there for the HRV range.
    MOCKW = [
      ...Array.from({ length: 30 }, (_, i) => ({ id: addDays0("2026-10-04", i), hrv: 70 })),
      { id: "2026-12-01", ctl: 50, atl: 55, hrv: 70 },
      { id: today, ctl: 50, atl: 56 },
    ];
    MOCKA = [{ id: "i700", start_date_local: "2026-12-02T18:01:00", _note: "blocked" }];
    const pk = JSON.parse(store.get("watts:plan"));
    store.set("watts:plan", JSON.stringify({ ...pk, readinessSource: "watts" })); // Watts Next's own readiness here (Garmin-style below)
    const pl = await refreshReadiness(D1.wrap(env), { ...rider, cred: "ownerkey" }, today);
    assert(
      pl.garminFill &&
        pl.readiness.garmin &&
        pl.readiness.reasons.some((x) => x.text === "HRV 52 ms, below your baseline"),
      "the daily read fills blanked recovery data and stub rides from Garmin",
    );
    MOCKW = [
      { id: "2026-12-01", ctl: 50, atl: 55, hrv: 70, restingHR: 50 },
      { id: today, ctl: 50, atl: 56, hrv: 65, restingHR: 51, sleepSecs: 27000 },
    ];
    MOCKA = [];
    const pl2 = await refreshReadiness(D1.wrap(env), { ...rider, cred: "ownerkey" }, today);
    assert(!pl2.garminFill, "with Intervals.icu data complete, nothing is filled in");
    store.set("watts:plan", JSON.stringify({ ...JSON.parse(store.get("watts:plan")), readinessSource: undefined }));
    MOCKW = saveW;
    MOCKA = saveA;
  }
  for (const [k, v] of sentWas) v === undefined ? store.delete(k) : store.set(k, v);
}
{
  // The Readiness page never waits for new numbers: here Intervals.icu's don't come until they're let go. (Garmin's are here already.)
  const recKey = "watts:rider:i1",
    snapKeyT = "watts:garmin:" + tday,
    sentKey = "watts:gday:" + tday,
    rec0 = store.get(recKey),
    plan0 = store.get("watts:plan"),
    snap0 = store.get(snapKeyT);
  store.set(
    recKey,
    JSON.stringify({ ...JSON.parse(rec0), apiKey: "memberkey", garminLink: { user: "g1", permissions: [] } }),
  );
  const envR = { ...env, OWNER_ATHLETE_ID: "i1" };
  const bg = (path, init = {}) =>
    worker.fetch(new Request(O + path, { ...init, headers: { cookie, ...(init.headers || {}) } }), envR, {
      waitUntil: () => {},
    });
  const check = async (q) =>
    (await bg("/watts-next/rides/check" + q, { method: "POST", headers: { origin: O } })).json();
  // The page's HTML, or null when it is still waiting after 3 s (then they are let go).
  const open = async () => {
    let go, timer;
    HOLD.wellness = new Promise((ok) => (go = ok));
    const page = bg("/watts-next/readiness");
    const got = await Promise.race([page, new Promise((ok) => (timer = setTimeout(() => ok(null), 3000)))]);
    clearTimeout(timer);
    go();
    HOLD.wellness = null;
    await page;
    return got ? { html: await got.text(), keep: got.headers.get("x-wn-keep") } : null;
  };
  const old = "2000-01-01T00:00:00Z";
  const setReady = (r) => {
    const p = JSON.parse(plan0);
    p.readiness = r && { ...p.readiness, date: tday, pending: undefined, checkedAt: undefined, ...r };
    p.ridesCheckedAt = new Date().toISOString();
    store.set("watts:plan", JSON.stringify(p));
    resetQuiet();
  };
  const sent = (score) =>
    store.set(
      sentKey,
      JSON.stringify({ sleep: { secs: 27000, deep: 3600, light: 18000, rem: 5400, awake: 300, score } }),
    );
  const stored = JSON.stringify({
    date: tday,
    at: old,
    sleep: {
      d: tday,
      score: 71,
      secs: 27000,
      deep: 60,
      light: 300,
      rem: 80,
      awake: 5,
      lastNight: true,
      nights: [{ d: tday, score: 71, secs: 27000, deep: 60, light: 300, rem: 80, awake: 5 }],
    },
  });

  // Readiness was just worked out, but the numbers kept the time they last changed (kvquiet.ts).
  store.set(snapKeyT, stored);
  setReady({ at: new Date().toISOString() });
  let p = await open();
  assert(
    p && p.html.includes('id="sleep"') && !p.html.includes("/rides/check"),
    "Readiness opens at once right after a readiness check, with numbers that haven't changed for a while",
  );
  setReady({ at: new Date().toISOString(), pending: true });
  p = await open();
  assert(p && p.html.includes('id="sleep"'), "and while the coach is still updating the day");
  setReady({ at: old });
  p = await open();
  assert(
    p && p.html.includes("/rides/check?ready=1&snap=1"),
    "and when a check is due, which then runs after the page shows",
  );

  // The day's first visit: nothing from Garmin yet, but Intervals.icu's numbers are in. Then not even those.
  store.delete(snapKeyT);
  store.set(
    "watts:icu:" + tday,
    JSON.stringify({
      date: tday,
      at: old,
      hrv: { d: tday, now: 61, norm: 60, lo: 56, hi: 64, pct: 2, days: [[tday, 61, 61]] },
    }),
  );
  setReady({ at: old });
  p = await open();
  assert(
    p &&
      p.html.includes("Normal") &&
      p.html.includes("Garmin itself has nothing for today yet") &&
      !p.html.includes("/setup#garmin") &&
      p.html.includes("snap=1"),
    "with Garmin connected and nothing from it yet: Intervals.icu's numbers meanwhile",
  );
  store.delete("watts:icu:" + tday);
  setReady(null);
  p = await open();
  assert(
    p &&
      p.html.includes('id="snap-wait"') &&
      p.html.includes(`data-skel="readiness"`) &&
      p.html.includes('/rides/check?snap=1"') &&
      p.keep === "no",
    "the day's first visit says Garmin's data is on its way, and no copy of that page is kept",
  );
  assert(
    (await check("?snap=1")).changed === false && !store.has(snapKeyT),
    "nothing from Garmin: nothing to reload for",
  );
  sent(77);
  assert(
    (await check("?snap=1")).changed === true && JSON.parse(store.get(snapKeyT)).sleep.score === 77,
    "Garmin's data comes in after the page shows, and the page reloads",
  );
  p = await open();
  assert(p && p.html.includes('id="sleep"') && !p.html.includes('id="snap-wait"'), "then it has the numbers");
  assert((await check("?snap=1")).changed === false, "and isn't read again within 5 minutes");

  // No plan (daily suggestions): the numbers are still brought up to date.
  store.delete("watts:plan");
  store.set(snapKeyT, stored);
  resetQuiet();
  p = await open();
  assert(p && p.html.includes('id="sleep"') && p.html.includes("snap=1"), "without a plan the page opens at once too");
  assert(
    (await check("?snap=1")).changed === true && JSON.parse(store.get(snapKeyT)).sleep.score === 77,
    "and reads Garmin after it shows",
  );

  store.delete(sentKey);
  store.set(recKey, rec0);
  store.set("watts:plan", plan0);
  snap0 ? store.set(snapKeyT, snap0) : store.delete(snapKeyT);
  resetQuiet();
}

{
  // Running: a starter library of runs in % of threshold pace, shown in min/km, sent to Intervals.icu as Run with
  // pace targets, and put on any day of a (cycling) plan by hand.
  const { RUN_WORKOUTS, RUN_CATEGORIES, libraryFor } = await import("../src/watts/workouts/workouts.js");
  const { fmtPace, paceAt, parsePace, parseTime, thresholdFromRace, unitsFor, zoneIn } =
    await import("../src/watts/workouts/sport.js");
  const { eventFor, loadPlan } = await import("../src/watts/plan/sync.js");
  const { ease } = await import("../src/watts/plan/adapt.js");
  const { pickWorkout } = await import("../src/watts/plan/plan.js");
  const SPEED = 1000 / 260; // 4:20/km
  assert(
    RUN_WORKOUTS.length >= 30 && RUN_WORKOUTS.every((w) => w.sport === "run"),
    `running library has ${RUN_WORKOUTS.length} runs`,
  );
  assert(
    new Set([...WORKOUTS, ...RUN_WORKOUTS].map((w) => w.id)).size === WORKOUTS.length + RUN_WORKOUTS.length,
    "run ids are unique and don't clash with rides",
  );
  assert(
    RUN_CATEGORIES.every((c) => RUN_WORKOUTS.some((w) => w.cat === c.id)),
    "every run category has runs",
  );
  assert(
    !WORKOUTS.some((w) => w.sport === "run") && libraryFor("ride") === WORKOUTS,
    "the cycling library (and so every cycling plan) has no runs",
  );
  {
    const { isHardCat } = await import("../src/watts/plan/methods.js");
    assert(
      !isHardCat("walkrun") &&
        !isHardCat("openers") &&
        RUN_WORKOUTS.filter((w) => w.cat === "walkrun").length >= 10 &&
        WORKOUTS.some((w) => w.cat === "openers"),
      "run/walk and pre-race openers count as easy days",
    );
    assert(
      RUN_WORKOUTS.filter((w) => w.cat === "walkrun").every(
        (w) => flatten(w.steps).some((x) => x.label === "Walk") && w.zone <= 2,
      ),
      "run/walk sessions walk and stay easy",
    );
  }
  assert(
    RUN_WORKOUTS.every((w) => w.level >= 1 && w.level <= 10 && w.tss > 0 && flatten(w.steps).every((x) => x.d > 0)),
    "every run has level, load and positive steps",
  );
  const lineOK = (re) => (t) => t.split("\n").every((l) => !l || re.test(l) || / \d+x$/.test(l));
  assert(
    RUN_WORKOUTS.every((w) =>
      lineOK(/^- (\d+h|\d+m(\d+s)?|\d+s) (ramp )?\d+(-\d+)?% Pace$/)(toIntervalsText(w.steps, { sport: "run" })),
    ),
    "without a threshold pace, runs go as % Pace",
  );
  assert(
    RUN_WORKOUTS.every((w) =>
      lineOK(/^- (\d+h|\d+m(\d+s)?|\d+s) (ramp )?\d+:\d\d-\d+:\d\d\/km Pace$/)(
        toIntervalsText(w.steps, { sport: "run", pace: SPEED }),
      ),
    ),
    "with one, as pace ranges in min/km",
  );
  const cruise = workoutById("run-th-3x10");
  const ct = toIntervalsText(cruise.steps, { sport: "run", pace: SPEED });
  assert(
    ct.includes(`Main set 3x\n- 10m ${fmtPace(paceAt(97, SPEED))}-${fmtPace(paceAt(101, SPEED))}/km Pace`) &&
      ct.startsWith("- 12m ramp 6:22-5:33/km Pace"),
    "cruise intervals: slower pace first, ramps as paces",
  );
  assert(
    fmtPace(paceAt(100, SPEED)) === "4:20" && fmtPace(paceAt(80, SPEED)) === "5:25",
    "pace at % of threshold speed: 80% of 4:20/km is 5:25/km",
  );
  assert(zoneIn(79, "run") === 2 && zoneIn(79, "ride") === 3 && zoneIn(105, "run") === 5, "runs have their own zones");
  assert(
    workoutById("run-easy-50").zone === 2 &&
      workoutById("run-easy-50-strides").zone === 2 &&
      workoutById("run-vo2-5x3").zone === 5,
    "a few strides don't make an easy run a speed session",
  );
  assert(
    ["easy", "long", "recovery"].every((c) =>
      RUN_WORKOUTS.filter((w) => w.cat === c && !/-mp$/.test(w.id)).every((w) => w.if < 0.82),
    ),
    "easy, long and recovery runs stay easy",
  );
  assert(
    RUN_WORKOUTS.filter((w) => /^run-long-\d+-mp$/.test(w.id)).every((w) => w.if < 0.86),
    "long runs with marathon-pace blocks stay moderate",
  );
  const g = powerGraph(cruise.steps, unitsFor("run", { pace: SPEED }));
  assert(
    g.includes("Threshold 4:20/km") &&
      g.includes(`>${fmtPace(paceAt(99, SPEED))}<`) &&
      g.includes("Pace graph") &&
      !g.includes(" W<"),
    "run graph: threshold pace line and paces on the blocks, no watts",
  );
  const rr = stepRows(cruise.steps, unitsFor("run", { pace: SPEED }));
  assert(
    rr.includes("10 min · 99% · ≈ 2.3 km") && rr.includes(`${fmtPace(paceAt(99, SPEED))}/km`),
    "run steps show their pace and about how far they come to",
  );
  assert(
    summaryLine(cruise, { ftp: 230, pace: SPEED }).endsWith(`30 min at ${fmtPace(paceAt(99, SPEED))}/km`) &&
      summaryLine(ss, { ftp: 230, pace: SPEED }) === "1 h 13 · 40 min at 207 W",
    "summary lines follow the workout's sport",
  );
  assert(
    stepRows(cruise.steps, unitsFor("run", null)).includes("99%") &&
      !powerGraph(cruise.steps, unitsFor("run", null)).includes("/km"),
    "without a threshold pace, runs show in % only",
  );
  assert(
    parsePace("4:30") === 270 &&
      parsePace("4.30") == null &&
      parsePace("12:00") == null &&
      parseTime("24:30") === 1470 &&
      parseTime("1:45:00") === 6300 &&
      parseTime("24:75") == null,
    "paces and race times are read",
  );
  const tp = thresholdFromRace(5000, 20 * 60);
  assert(
    tp > 3.85 &&
      tp < 3.95 &&
      thresholdFromRace(42195, 3 * 3600 + 30 * 60) < thresholdFromRace(10000, 45 * 60) &&
      thresholdFromRace(5000, 60) == null,
    `a 20-minute 5 km gives a threshold pace of ${fmtPace(paceAt(100, tp))}/km`,
  );
  assert(
    eventFor({ date: "2027-01-05", workoutId: "run-th-3x10", role: "quality" }, SPEED).type === "Run" &&
      eventFor({ date: "2027-01-05", workoutId: "ss-2x20", role: "quality" }, SPEED).type === "Ride",
    "planned runs go to the calendar as Run, rides as Ride",
  );
  assert(
    pickWorkout("threshold", 60, 5, [], [], [], "run").sport === "run" && !pickWorkout("threshold", 60, 5).sport,
    "picking stays within a sport",
  );
  // A run put on a cycling plan: done by a run that day (not a ride), and not counted again as an unplanned run.
  const rp = {
    goal: { type: "fitness", date: "2027-02-01" },
    weeks: [
      {
        n: 1,
        start: "2026-11-30",
        phase: "base",
        sessions: [
          { date: "2026-12-01", workoutId: "run-th-3x10", role: "quality", status: "planned", adapted: "manual" },
          { date: "2026-12-02", workoutId: "end-60", role: "endurance", status: "planned" },
          { date: "2026-12-03", workoutId: "ss-2x20", role: "quality", status: "planned" },
        ],
      },
    ],
  };
  const runAct = {
    id: "r1",
    type: "Run",
    start_date_local: "2026-12-01T07:00:00",
    moving_time: 3500,
    icu_training_load: 75,
  };
  markCompletion(
    rp,
    [{ id: "b1", type: "Ride", start_date_local: "2026-12-01T18:00:00", moving_time: 3500, icu_training_load: 75 }],
    "2026-12-02",
  );
  assert(rp.weeks[0].sessions[0].status === "missed", "a ride doesn't complete a planned run");
  rp.weeks[0].sessions[0].status = "planned";
  markCompletion(rp, [runAct], "2026-12-02");
  assert(
    rp.weeks[0].sessions[0].status === "done" && rp.weeks[0].sessions[0].actual.ids[0] === "r1",
    "a run that day completes the planned run",
  );
  const ch = applyRuns(rp, [runAct], "2026-12-02");
  assert(!rp.runs?.["2026-12-01"] && !ch.length, "the planned run isn't counted again as an unplanned one");
  const es = { date: "2026-12-05", workoutId: "run-vo2-5x4", role: "quality", status: "planned" };
  ease(es, "ease");
  assert(workoutById(es.workoutId).sport === "run", `easing a run gives an easier run (${es.workoutId})`);
  ease(es, "rest");
  assert(
    workoutById(es.workoutId).sport === "run" && ["recovery", "easy"].includes(workoutById(es.workoutId).cat),
    "a rest-day ease of a run is an easy run, not a ride",
  );
  assert(
    Object.values(alternatives({ date: "2026-12-05", workoutId: "run-th-3x10" }))
      .flat()
      .every((w) => w.sport === "run"),
    "alternatives for a run are runs",
  );

  // Pages: the Running tab, the threshold pace setting, a run on the plan.
  cookie = (await post("/watts-next/login", { token: "admintok" })).headers.get("set-cookie").split(";")[0];
  store.delete("watts:athlete");
  store.delete("watts:runpace");
  let html = await (await req("/watts-next/workouts?s=run")).text();
  assert(
    html.includes(`>${RUN_WORKOUTS.length} workouts<`) &&
      html.includes("Cruise intervals 3×10") &&
      !html.includes("Sweet spot 2×20") &&
      html.includes("Paces show once Watts Next knows your threshold pace"),
    "the library has a Running tab, asking for a threshold pace",
  );
  html = await (await req("/watts-next/workouts?s=run&c=threshold")).text();
  assert(
    html.includes("s=run&amp;c=vo2max") || html.includes("s=run&c=vo2max"),
    "run category chips stay on the Running tab",
  );
  html = await (await req("/watts-next/settings")).text();
  assert(
    html.includes('id="pace"') && html.includes("doesn&#39;t know your threshold pace") && html.includes('name="race"'),
    "settings ask for a threshold pace or a race time",
  );
  let r = await post("/watts-next/settings/pace", { pace: "nope" });
  assert(
    r.headers.get("location").includes("pace=bad") && !store.has("watts:runpace"),
    "a pace that isn't one is refused",
  );
  r = await post("/watts-next/settings/pace", { race: "5000", time: "20:00" });
  assert(
    r.headers.get("location").includes("pace=saved") && Math.abs(Number(store.get("watts:runpace")) - tp) < 1e-3,
    "a race time sets the threshold pace",
  );
  await post("/watts-next/settings/pace", { pace: "4:20" });
  assert(Math.abs(Number(store.get("watts:runpace")) - SPEED) < 1e-3, "or a pace");
  html = await (await req("/watts-next/settings")).text();
  assert(html.includes("<b>4:20/km</b>, set here"), "settings show the pace that was set");
  html = await (await req("/watts-next/workouts/run-th-3x10")).text();
  assert(
    html.includes("Threshold · Level") &&
      html.includes("Distance") &&
      html.includes("<dt>TSS") &&
      html.includes(`${fmtPace(paceAt(99, SPEED))}/km`) &&
      html.includes("← Threshold"),
    "a run's page shows paces, distance and target TSS",
  );
  const sp = await loadPlan(D1.wrap(env));
  const day = allSessions(sp).find((x) => x.status === "planned" && x.date >= gToday)?.date;
  calls.length = 0;
  r = await post("/watts-next/plan/put", { action: "set", workout: "run-th-3x10", date: day });
  const after = await loadPlan(D1.wrap(env));
  const ev = calls
    .filter((c) => c.url.includes("/events/bulk"))
    .flatMap((c) => JSON.parse(c.init.body))
    .find((e) => e.start_date_local.startsWith(day));
  assert(
    allSessions(after).find((x) => x.date === day).workoutId === "run-th-3x10" &&
      ev?.type === "Run" &&
      ev.description.includes(`${fmtPace(paceAt(97, SPEED))}-${fmtPace(paceAt(101, SPEED))}/km Pace`),
    "a run put on the cycling plan goes to the calendar as a Run with paces",
  );
  assert(
    !JSON.parse(store.get("watts:plan")).runPace && after.runPace === store.get("watts:runpace") * 1,
    "the pace rides along with the plan without being saved in it",
  );
  html = await (await req(`/watts-next/day/${day}`)).text();
  assert(
    html.includes("Change this run") &&
      html.includes("Skip this run") &&
      html.includes("Easy run instead") &&
      /Runs th(is|at) week/.test(html),
    "the day page talks about the run",
  );
  // Heart rate targets instead of pace: % of LTHR, bpm in the app; short reps keep their pace.
  const { lthrPct } = await import("../src/watts/workouts/sport.js");
  assert(
    lthrPct(99) === 98 && lthrPct(80) === 86 && lthrPct(70) === 80 && lthrPct(106) === 102 && lthrPct(200) === 106,
    "% of threshold pace maps onto % of LTHR along the zones",
  );
  const ht = toIntervalsText(workoutById("run-vo2-5x3").steps, { sport: "run", pace: SPEED, by: "hr" });
  assert(
    ht.includes("Main set 5x\n- 3m 100-103% LTHR") &&
      ht.includes("- 12m 79-85% LTHR") &&
      ht.includes("- 20s 3:50-3:42/km Pace") &&
      !/ramp .*LTHR/.test(ht),
    "by heart rate: % LTHR ranges, warm-ups as a range, strides keep their pace",
  );
  assert(
    RUN_WORKOUTS.every((w) =>
      lineOK(/^- (\d+h|\d+m(\d+s)?|\d+s) (\d+-\d+% LTHR|\d+:\d\d-\d+:\d\d\/km Pace|ramp \d+:\d\d-\d+:\d\d\/km Pace)$/)(
        toIntervalsText(w.steps, { sport: "run", pace: SPEED, by: "hr" }),
      ),
    ),
    "every run converts to heart rate targets",
  );
  const hu = unitsFor("run", { pace: SPEED, lthr: 180, runBy: "hr" });
  const hg = powerGraph(cruise.steps, hu),
    hrows = stepRows(workoutById("run-vo2-5x3").steps, hu);
  assert(
    hg.includes("LTHR 180 bpm") &&
      hg.includes(">176<") &&
      hrows.includes("184 bpm") &&
      hrows.includes("3:46/km") &&
      summaryLine(cruise, hu).endsWith("30 min at 176 bpm"),
    "by heart rate the app shows bpm from LTHR (short reps in pace)",
  );
  assert(unitsFor("run", { pace: SPEED, runBy: "hr" }).at(99).endsWith("/km"), "without an LTHR, runs stay on pace");
  html = await (await req("/watts-next/settings")).text();
  assert(
    html.includes('name="runby"') &&
      /value="hr" disabled/.test(html) &&
      html.includes("Needs a threshold heart rate (LTHR)"),
    "heart rate targets need an LTHR in Intervals.icu",
  );
  await post("/watts-next/settings/pace", { runby: "hr" });
  assert(!store.has("watts:runby"), "so it isn't switched on without one");
  MOCKRUN = SPEED;
  store.delete("watts:athlete");
  r = await post("/watts-next/settings/pace", { runby: "hr" });
  assert(store.get("watts:runby") === "hr", "with an LTHR, runs can be set by heart rate");
  html = await (await req("/watts-next/settings")).text();
  assert(/value="hr" checked/.test(html) && html.includes("LTHR (180 bpm)"), "the setting shows the LTHR it uses");
  html = await (await req("/watts-next/workouts/run-th-3x10")).text();
  assert(html.includes("176 bpm"), "a run's page shows heart rate targets");
  calls.length = 0;
  await post("/watts-next/plan/sync", {});
  const hev = calls
    .filter((c) => c.url.includes("/events/bulk"))
    .flatMap((c) => JSON.parse(c.init.body))
    .find((e) => e.start_date_local.startsWith(day));
  assert(
    hev?.type === "Run" && hev.description.includes("- 10m 96-99% LTHR"),
    "Sync now sends the run with % LTHR targets",
  );
  await post("/watts-next/settings/pace", { runby: "pace" });
  assert(!store.has("watts:runby"), "and back to pace");

  // No watch or ring: asked once, and every page does without its data.
  {
    const was = {
      w: MOCKW,
      plan: store.get("watts:plan"),
      sugg: store.get("watts:suggest"),
      user: store.get("watts:rideby"),
    };
    const page = async (p = "") => (await req("/watts-next/" + p)).text();
    const T = gToday,
      icuKey = "watts:icu:" + T,
      icuWas = store.get(icuKey),
      chk = store.get("watts:checkin:" + T);
    store.delete("watts:checkin:" + T);
    MOCKW = [{ id: T, ctl: 40, atl: 42 }];
    store.set("watts:rideby", '{"meter":true,"by":"power"}');
    assert((await page("plan/new")).includes("Do you wear a watch or ring?"), "wear: a new plan's form asks");
    MOCKW = [{ id: T, ctl: 40, atl: 42, hrv: 60 }];
    assert(!(await page("plan/new")).includes("Do you wear a watch or ring?"), "wear: not a rider whose data comes in");
    MOCKW = [{ id: T, ctl: 40, atl: 42 }];
    await post("/watts-next/refresh", {});
    html = await page();
    assert(
      html.includes('name="slept"') &&
        html.includes("How are you today?") &&
        !html.includes('class="ring') &&
        !html.includes("New sleep or HRV data?"),
      "wear: Today asks before it gives a score",
    );
    assert(
      html.includes('name="wear"') && html.includes("Do you wear a watch or ring?"),
      "wear: a rider who was here before is asked on Today",
    );
    r = await post("/watts-next/settings/wear", { wear: "night", back: "today" });
    assert(
      r.headers.get("location") === "/watts-next/setup#connect" && store.get("watts:wear") === "night",
      "wear: with a watch, on to connecting it",
    );
    r = await post("/watts-next/settings/wear", { wear: "nonsense" });
    assert(store.get("watts:wear") === "night", "wear: nonsense changes nothing");
    r = await post("/watts-next/settings/wear", { wear: "no", back: "today" });
    assert(
      r.headers.get("location") === "/watts-next/" && store.get("watts:wear") === "no",
      "wear: without one, back to Today",
    );
    assert(
      !(await page()).includes('name="wear"') && !(await page("plan/new")).includes('name="wear"'),
      "wear: asked once",
    );
    html = await page("readiness");
    assert(
      html.includes("No watch or ring at night") &&
        html.includes("Not done yet today") &&
        !html.includes("No data yet") &&
        !html.includes("Use a Garmin?") &&
        !html.includes('class="ring'),
      "wear: Readiness has the check-in, no rows of dashes",
    );
    await post("/watts-next/checkin", { feel: "3", set: "1", slept: "1" });
    assert(
      JSON.parse(store.get("watts:checkin:" + T)).slept === 1 &&
        JSON.parse(store.get("watts:plan")).readiness.band === "ease",
      "wear: a bad night by their own word eases the day",
    );
    html = await page();
    assert(
      html.includes("you slept badly") && html.includes('class="ring'),
      "wear: then there's a score, with its reason",
    );
    await post("/watts-next/checkin", { feel: "4", set: "1" });
    assert(
      JSON.parse(store.get("watts:checkin:" + T)).slept === 1,
      "wear: a check-in without the night keeps what they said",
    );
    html = await page("settings");
    assert(/id="wear"[\s\S]*?None/.test(html), "wear: Settings shows the answer");
    html = await page("setup");
    assert(
      html.includes("No watch or ring at night") && !html.includes('id="garmin"'),
      "wear: the setup guide leaves out the Garmin key",
    );
    // A new watch: its nights count by themselves, and Today asks once whether the answer still holds.
    const ago = (n) => new Date(Date.parse(T) - n * 864e5).toISOString().slice(0, 10),
      card = "Your watch data is coming in";
    MOCKW = [
      { id: ago(5), ctl: 40, atl: 42, sleepSecs: 27000 },
      { id: T, ctl: 40, atl: 42 },
    ];
    await post("/watts-next/refresh", {});
    assert(!(await page()).includes(card), "wear: an old night isn't a new watch");
    MOCKW = [{ id: T, ctl: 40, atl: 42, sleepSecs: 27000, hrv: 60 }];
    await post("/watts-next/refresh", {});
    html = await page();
    assert(
      html.includes(card) && !html.includes('name="slept"') && !JSON.parse(store.get("watts:plan")).readiness.noBody,
      "wear: the first night counts, and Today says so",
    );
    assert(
      (await page("readiness")).includes("7h 30") || (await page("readiness")).includes("7:30"),
      "wear: Readiness shows the night",
    );
    r = await post("/watts-next/settings/wear", { wear: "no", back: "today" });
    assert(
      r.headers.get("location") === "/watts-next/" &&
        !(await page()).includes(card) &&
        /id="wear"[\s\S]*?None/.test(await page("settings")),
      "wear: No keeps the answer and isn't asked again",
    );
    store.set("watts:wear", "train");
    assert((await page()).includes(card), "wear: also for a rider who wore it only to train");
    r = await post("/watts-next/settings/wear", { wear: "night", back: "today" });
    assert(
      r.headers.get("location") === "/watts-next/" &&
        store.get("watts:wear") === "night" &&
        !(await page()).includes(card),
      "wear: Yes brings the answer up to date, nothing to connect",
    );
    MOCKW = [{ id: T, ctl: 40, atl: 42 }];
    await post("/watts-next/settings/wear", { wear: "no" });
    await post("/watts-next/refresh", {});
    // On daily suggestions: the check-in is on Today, and picks the suggestion again.
    store.delete("watts:plan");
    store.delete("watts:checkin:" + T);
    store.set(
      "watts:suggest",
      JSON.stringify({
        prefs: {
          sport: "ride",
          runShare: 0,
          minutes: { 1: 60, 2: 60, 3: 60, 4: 60, 5: 60, 6: 60, 7: 60 },
          level: "intermediate",
        },
        picks: {},
      }),
    );
    html = await page();
    assert(
      html.includes('name="slept"') && html.includes("How are you today?"),
      "wear: daily suggestions have the check-in too",
    );
    await post("/watts-next/checkin", { feel: "2", set: "1", slept: "1" });
    html = await page();
    assert(
      html.includes("not feeling great") && JSON.parse(store.get("watts:suggest")).picks[T].kind === "recovery",
      "wear: and today's suggestion follows it",
    );
    MOCKW = was.w;
    store.delete("watts:wear");
    for (const [k, v] of [
      ["watts:plan", was.plan],
      ["watts:suggest", was.sugg],
      ["watts:rideby", was.user],
      [icuKey, icuWas],
      ["watts:checkin:" + T, chk],
    ])
      v == null ? store.delete(k) : store.set(k, v);
  }

  // Rides by heart rate: no power meter, from Settings.
  {
    const evs = () =>
      calls
        .filter((c) => c.url.includes("/events/bulk"))
        .flatMap((c) => JSON.parse(c.init.body))
        .filter((e) => e.type === "Ride" && !/^watts-gym/.test(e.external_id));
    calls.length = 0;
    r = await post("/watts-next/settings/ride", { meter: "no", rideby: "power" });
    assert(
      r.headers.get("location").includes("ride=saved") && store.get("watts:rideby") === '{"meter":false,"by":"hr"}',
      "no power meter: saved, as heart rate",
    );
    assert(
      (await loadPlan(D1.wrap(env))).goal.hr === true &&
        evs().length &&
        evs().every(
          (e) => / HR\b|LTHR/.test(e.description) && !/\n- \S+ (ramp )?\d+(-\d+)?%(\s|$)/.test(e.description),
        ),
      "the plan's coming rides are sent again with heart rate targets",
    );
    html = await (await req("/watts-next/settings")).text();
    assert(
      /name="meter" value="no" checked/.test(html) && !html.includes('id="ftpw"') && html.includes('id="ridelthr"'),
      "Settings: heart rate, no FTP, and asks for the threshold heart rate while there are no zones",
    );
    r = await post("/watts-next/settings/ride", { lthr: "12" });
    assert(r.headers.get("location").includes("lthrerr=bad"), "a threshold heart rate that can't be right is refused");
    calls.length = 0;
    r = await post("/watts-next/settings/ride", { lthr: "168" });
    assert(
      calls.some((c) => c.init?.method === "PUT" && String(c.init.body).includes('"lthr":168')),
      "the threshold heart rate goes to Intervals.icu",
    );
    html = await (await req("/watts-next/plan/new")).text();
    assert(/name="meter" value="no" checked/.test(html), "the goal page remembers it");
    html = await (await req("/watts-next/suggest/setup")).text();
    assert(/name="meter" value="no" checked/.test(html), "and so does the daily suggestions setup");
    html = await (await req("/watts-next/workouts/ss-2x20")).text();
    assert(!/\d W</.test(html), "a ride's page has no watts");
    for (const p of ["/", "/plan", "/progress", "/readiness", "/workouts", "/coach"])
      assert((await req("/watts-next" + p)).status === 200, `hr rides: ${p} opens`);
    calls.length = 0;
    await post("/watts-next/settings/ride", { meter: "yes", rideby: "power" });
    assert(
      !(await loadPlan(D1.wrap(env))).goal.hr && evs().length && evs().every((e) => !/ HR\b/.test(e.description)),
      "back to power: watts again on the calendar",
    );
    // Power only indoors: one ride switched to outdoors and back.
    r = await post("/watts-next/settings/ride", { meter: "in", rideat: "in" });
    assert(
      store.get("watts:rideby") === '{"meter":true,"by":"power","in":true}' && !(await loadPlan(D1.wrap(env))).goal.hr,
      "power only indoors is saved, and the plan stays on power",
    );
    html = await (await req("/watts-next/settings")).text();
    assert(
      /name="meter" value="in" checked/.test(html) && html.includes('id="ftpw"') && html.includes("Power indoors only"),
      "Settings shows it, with the FTP",
    );
    const ride = (await loadPlan(D1.wrap(env))).weeks
      .flatMap((w) => w.sessions)
      .find(
        (s) =>
          s.status === "planned" &&
          s.date >= day &&
          !/^run-/.test(s.workoutId) &&
          (Date.parse(s.date) - Date.parse(day)) / 864e5 < 7,
      );
    assert(ride, "a planned ride to switch");
    html = await (await req("/watts-next/day/" + ride.date)).text();
    assert(/value="in" aria-pressed="true"/.test(html), "the day page has the switch, on indoors");
    calls.length = 0;
    await post("/watts-next/day/" + ride.date, { action: "place", at: "out" });
    assert(
      evs().length === 1 &&
        evs()[0].start_date_local.startsWith(ride.date) &&
        / HR\b|LTHR|freeride/.test(evs()[0].description),
      "outdoors: only that ride is sent again, with heart rate",
    );
    html = await (await req("/watts-next/day/" + ride.date)).text();
    assert(
      /value="out" aria-pressed="true"/.test(html) && !/\d W</.test(html.split('id="move"')[0]),
      "and its page has no watts",
    );
    calls.length = 0;
    await post("/watts-next/day/" + ride.date, { action: "place", at: "in" });
    assert(evs().length === 1 && !/ HR\b|LTHR/.test(evs()[0].description), "back indoors: watts again");
    await post("/watts-next/settings/ride", { meter: "yes", rideby: "power" });
    html = await (await req("/watts-next/day/" + ride.date)).text();
    assert(
      html.includes(">Watts<") || /\s*Watts\s*<\/button>/.test(html),
      "riders with power on every ride get Watts / Heart rate",
    );
    calls.length = 0;
    await post("/watts-next/day/" + ride.date, { action: "place", at: "out" });
    assert(
      evs().length === 1 && / HR\b|LTHR|freeride/.test(evs()[0].description),
      "one ride by heart rate: only that one is sent again",
    );
    html = await (await req("/watts-next/day/" + ride.date)).text();
    assert(
      /value="out" aria-pressed="true"/.test(html) &&
        !/\d W</.test(html.split('id="move"')[0]) &&
        !(await loadPlan(D1.wrap(env))).goal.hr,
      "its page shows bpm, the plan stays on watts",
    );
    await post("/watts-next/settings/ride", { meter: "no" });
    html = await (await req("/watts-next/day/" + ride.date)).text();
    assert(
      !html.includes(`name="at"`) &&
        !(await loadPlan(D1.wrap(env))).rideAt?.[ride.date] &&
        (await post("/watts-next/day/" + ride.date, { action: "place", at: "in" })).headers
          .get("location")
          .includes("err="),
      "no switch without a power meter",
    );
    await post("/watts-next/settings/ride", { meter: "yes", rideby: "power" });
    // Riders from before this get a "New" card on Today until they choose.
    store.delete("watts:rideby");
    html = await (await req("/watts-next/")).text();
    assert(
      html.includes("Ride by heart rate") && html.includes("Keep watts") && html.includes("/settings#ridetargets"),
      "Today tells riders who were never asked about rides by heart rate",
    );
    r = await post("/watts-next/news", {});
    assert(
      store.get("watts:rideby") === '{"meter":true,"by":"power"}' &&
        !(await (await req("/watts-next/")).text()).includes("Keep watts"),
      "Keep watts: rides stay as they are and the card is gone",
    );
    // Then the lessons, one card at a time, until the rider answers.
    store.delete("watts:rideby");
    html = await (await req("/watts-next/")).text();
    assert(
      html.split('class="fsteps news"').length === 2 && html.includes("Keep watts"),
      "never two New cards at once",
    );
    await post("/watts-next/news", {});
    html = await (await req("/watts-next/")).text();
    assert(
      html.split('class="fsteps news"').length === 2 && html.includes("Lessons you can play with"),
      "then riders who never saw the lessons hear of them",
    );
    r = await post("/watts-next/news", { learn: "open" });
    assert(
      r.headers.get("location").endsWith("/learn") &&
        JSON.parse(store.get("watts:learn")).off === true &&
        !(await (await req("/watts-next/")).text()).includes("Lessons you can play with"),
      "Take a look opens them, and the card is gone without lessons on Today",
    );
    html = await (await req("/watts-next/")).text();
    assert(
      html.split('class="fsteps news"').length === 2 && html.includes("Get more out of Watts Next"),
      "then riders without the keys hear of the setup guide",
    );
    await post("/watts-next/news", { setup: "no" });
    assert(!(await (await req("/watts-next/")).text()).includes('class="fsteps news"'), "No thanks: no more cards");
    store.set("watts:learn", JSON.stringify({ at: "2026-12-01", read: ["easy"] }));
    r = await post("/watts-next/news", { learn: "no" });
    assert(
      r.headers.get("location").endsWith("/") && JSON.parse(store.get("watts:learn")).read.join() === "easy",
      "No thanks from an old open page keeps their progress",
    );
    store.delete("watts:learn");
    await post("/watts-next/settings/ride", { meter: "no" });
    await post("/watts-next/news", {});
    assert(store.get("watts:rideby") === '{"meter":false,"by":"hr"}', "an old open page doesn't undo a later choice");
    await post("/watts-next/settings/ride", { meter: "yes", rideby: "power" });
    store.delete("watts:rideby");
  }
  // Athlete info cached before running came in (no LTHR in it) is read again, and an LTHR set on another sport counts.
  store.set("watts:athlete", JSON.stringify({ id: "i1", name: "Old cache", timezone: "Europe/Vilnius", ftp: 230 }));
  html = await (await req("/watts-next/settings")).text();
  assert(
    !/value="hr" disabled/.test(html) && html.includes("LTHR (180 bpm)"),
    "athlete info cached before this change is fetched again, so the LTHR shows",
  );
  assert(
    /id="targets"><summary><span>Run targets<\/span><em>Pace</.test(html),
    "the Run targets row shows what runs go by",
  );
  const { athleteInfo } = await import("../src/watts/account/owner.js");
  const saveFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) =>
    String(url).endsWith("/sport-settings")
      ? Response.json([
          { types: ["Ride"], ftp: 230, lthr: 186 },
          { types: ["Run"], lthr: null },
        ])
      : saveFetch(url, init);
  store.delete("watts:athlete");
  const ai = await athleteInfo(D1.wrap(env), { cred: "ownerkey", name: "x" });
  globalThis.fetch = saveFetch;
  assert(ai.runLthr === 186, "an LTHR set only on the ride settings is used for runs");
  store.delete("watts:athlete");
  MOCKRUN = null;
  store.delete("watts:athlete");
  r = await post("/watts-next/settings/pace", { clear: "1" });
  MOCKRUN = 1000 / 255;
  store.delete("watts:athlete");
  html = await (await req("/watts-next/settings")).text();
  assert(
    html.includes("<b>4:15/km</b>, from your Intervals.icu run settings") && !html.includes('name="race"'),
    "Intervals.icu's threshold pace is used when it's set, with no form",
  );
  MOCKRUN = null;
  store.delete("watts:athlete");
}
{
  // Reliability: a chain of models per job, a quick hand-off in the chat, resting models after a failure
  const { aiSteps, stepName } = await import("../src/watts/coach/ai.js");
  const base = { USERS, AI: { run: async () => ({ response: "x" }) } };
  const ids = (job, e = base) =>
    aiSteps(e, job)
      .map((st) => stepName(st))
      .join(" > ");
  assert(ids("chat") === "Gemma 4 > Llama 4 Scout", "chat: Gemma 4, then Llama 4 Scout");
  assert(
    ids("background") === "Llama 4 Scout > Gemma 4" && ids("photo") === "Llama 4 Scout > Gemma 4",
    "background jobs and photo fixes: Llama 4 Scout, then Gemma 4",
  );
  assert(
    ids("chat", { ...base, WORKERS_CHAT_MODEL: "@cf/meta/llama-4-scout-17b-16e-instruct" }) ===
      "Llama 4 Scout > Gemma 4",
    "WORKERS_CHAT_MODEL picks the chat's first model; none is asked twice in one chain",
  );
  assert(
    ids("chat", {
      ...base,
      GEMINI_API_KEY: "k",
      AI_FIRST: "gemini",
      WORKERS_AI_MODEL: "@cf/zai-org/glm-4.7-flash",
      WORKERS_SPARE_MODEL: "@cf/zai-org/glm-4.7-flash",
    }) === ids("chat") &&
      ids("background", { ...base, GEMINI_API_KEY: "k", WORKERS_AI_MODEL: "@cf/zai-org/glm-4.7-flash" }) ===
        ids("background") &&
      !aiSteps({ USERS, GEMINI_API_KEY: "k" }, "chat").length,
    "a Gemini key or an old model variable left in Cloudflare changes nothing",
  );
  assert(
    aiSteps({ ...base, ANTHROPIC_API_KEY: "k" }, "chat").reduce((a, st) => a + st.ms, 0) <= 50000,
    "the chat chain fits in its 50 s",
  );
  const pl = JSON.parse(store.get("watts:plan"));
  const today3 = pl.start;
  const R = { calls: [], hang: new Set(), fail: new Map() };
  const ai = {
    async run(model, input) {
      R.calls.push(model);
      if (R.hang.has(model)) return new Promise(() => {});
      const f = R.fail.get(model);
      if (f && f.n-- > 0) throw new Error(f.msg);
      return { response: `${model} here.` };
    },
  };
  const e3 = { USERS, AI: ai, COACH_TIME_SCALE: 0.01, AI_COOLDOWN_MS: 60000, AI_RETRY_MS: 0 };
  const FIRST = "@cf/google/gemma-4-26b-a4b-it",
    SECOND = "@cf/meta/llama-4-scout-17b-16e-instruct";
  store.delete("watts:ai-cool");
  store.delete("watts:ai-out");
  let out = await coachChat(e3, pl, today3, null, [{ role: "user", text: "hi" }]);
  assert(out.model === FIRST && !out.first && R.calls.join() === FIRST, "the chat asks Gemma 4 first");
  R.hang.add(FIRST);
  R.calls = [];
  const t0 = Date.now();
  out = await coachChat(e3, pl, today3, null, [{ role: "user", text: "hi" }]);
  assert(
    out.model === SECOND &&
      out.reply === `${SECOND} here.` &&
      stepName(out.first) === "Gemma 4" &&
      out.firstWhy === "Gemma 4 took too long" &&
      Date.now() - t0 < 1000,
    "Gemma 4 too slow: Llama 4 Scout answers within the chat's time, and the answer says Gemma 4 was unavailable",
  );
  assert(
    JSON.parse(store.get("watts:ai-cool")).until["workers-ai:" + FIRST] > Date.now() && !store.has("watts:ai-cool-why"),
    "the slow model rests for a while (for everyone), its reason in the same record (one KV write)",
  );
  R.calls = [];
  out = await coachChat(e3, pl, today3, null, [{ role: "user", text: "hi" }]);
  assert(
    out.model === SECOND &&
      R.calls.join() === SECOND &&
      out.firstWhy === "Gemma 4 was skipped because it took too long a few minutes ago",
    "while it rests, the next message goes straight to the next model, and says why it failed",
  );
  R.hang.add(SECOND);
  const cool = JSON.parse(store.get("watts:ai-cool"));
  cool.until["workers-ai:" + SECOND] = Date.now() + 60000;
  store.set("watts:ai-cool", JSON.stringify(cool));
  R.calls = [];
  out = await coachChat(e3, pl, today3, null, [{ role: "user", text: "hi" }]).catch((e) => e);
  assert(
    R.calls.length === 2 &&
      aiTrouble(out) ===
        "The coach took too long to answer (Gemma 4 and Llama 4 Scout are slow right now). Try again in a minute",
    "when every model is resting, they're all tried anyway, and the message names each slow one",
  );
  R.hang.clear();
  store.delete("watts:ai-cool");
  // background jobs: Llama 4 Scout first, one more go after an error, then the next model
  R.calls = [];
  R.fail.set(SECOND, { n: 1, msg: "5000: upstream error" });
  const note = await dailyNote(e3, pl, today3, null);
  assert(
    note === `${SECOND} here.` && R.calls.join() === `${SECOND},${SECOND}`,
    "a background job tries Llama 4 Scout once more after an error",
  );
  R.calls = [];
  R.fail.set(SECOND, { n: 2, msg: "5000: upstream error" });
  assert(
    (await dailyNote(e3, pl, today3, null)) === `${FIRST} here.` && R.calls.join() === `${SECOND},${SECOND},${FIRST}`,
    "and then hands over to Gemma 4",
  );
  store.delete("watts:ai-cool");
  // a resting model is named in the message, so it's clear why it wasn't asked
  store.set("watts:ai-cool", JSON.stringify({ ["workers-ai:" + FIRST]: Date.now() + 60000 }));
  store.delete("watts:ai-cool-why");
  R.calls = [];
  R.fail.set(SECOND, { n: 9, msg: "5000: upstream error" });
  const restWhy = await dailyNote(e3, pl, today3, null).catch((e) => aiTrouble(e));
  assert(
    !R.calls.includes(FIRST) &&
      restWhy.includes("Gemma 4 was resting after a recent failure") &&
      restWhy.includes("Llama 4 Scout failed"),
    "a resting model is named in the message",
  );
  store.set(
    "watts:ai-cool",
    JSON.stringify({
      until: { ["workers-ai:" + FIRST]: Date.now() + 60000 },
      why: { ["workers-ai:" + FIRST]: "took too long" },
    }),
  );
  R.calls = [];
  R.fail.set(SECOND, { n: 9, msg: "5000: upstream error" });
  const restWhy2 = await dailyNote(e3, pl, today3, null).catch((e) => aiTrouble(e));
  assert(
    restWhy2.includes("Gemma 4 was resting (it took too long a few minutes ago)"),
    "a resting model's message says why it's resting",
  );
  store.delete("watts:ai-cool-why");
  store.delete("watts:ai-cool");
  R.fail.clear();
  // a used-up allowance: the other Workers AI model isn't tried (it's the same allowance)
  R.calls = [];
  R.fail.set(SECOND, { n: 1, msg: "4006: you have used up your daily free allocation of 10,000 neurons" });
  const why = await dailyNote(e3, pl, today3, null).catch((e) => aiTrouble(e));
  assert(
    R.calls.join() === SECOND && why === "Workers AI's free daily allowance is used up. It resets at midnight UTC",
    "a used-up allowance isn't tried again on Gemma 4",
  );
  store.delete("watts:ai-out");
  store.delete("watts:ai-cool");
  R.fail.clear();
  // grouped reasons
  assert(
    aiTrouble(
      new AIFailed([
        { ai: "claude", model: "claude-haiku-5-5", e: Object.assign(new Error("overloaded"), { status: 529 }) },
        { ai: "workers-ai", model: FIRST, e: new TooSlow("x") },
        { ai: "workers-ai", model: SECOND, e: new TooSlow("x") },
      ]),
    ) ===
      "The coach couldn't answer: Claude Haiku 5.5 is busy, and Gemma 4 and Llama 4 Scout took too long. Try again in a minute",
    "the same reason is said once for the models it hit",
  );
  // the chat sends less plan data than the daily jobs
  const sys = [];
  await coachChat(
    {
      USERS,
      AI: { run: async (m, input) => (sys.push(input.messages[0].content), { response: "ok" }) },
      AI_COOLDOWN_MS: 0,
    },
    pl,
    today3,
    null,
    [{ role: "user", text: "hi" }],
  );
  assert(
    sys[0].includes("Every day from 3 days ago to 10 days ahead") &&
      planContext(pl, today3, null).includes("Every day from 7 days ago to 14 days ahead"),
    "the chat sends 3 days back and 10 ahead; the daily jobs keep 7 and 14",
  );
}
{
  // Running plans: pick Running on the goal form and the rules build a running plan from the running library.
  const { generatePlan, parseGoalForm } = await import("../src/watts/plan/plan.js");
  const { addDays } = await import("../src/util.js");
  const { RUN_PROFILES, hardCapFor, profileFor, rulesPrompt } = await import("../src/watts/plan/methods.js");
  const T = "2026-12-02";
  const fd = (o) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(o)) for (const x of [].concat(v)) f.append(k, x);
    return f;
  };
  const g = parseGoalForm(
    fd({
      sport: "run",
      rtype: "event",
      rfocus: "half",
      date: "2027-04-11",
      name: "Vilnius half",
      level: "intermediate",
      day2: "60",
      day4: "60",
      day6: "45",
      day7: "120",
    }),
    T,
  );
  assert(
    g.goal.sport === "run" &&
      g.goal.type === "event" &&
      g.goal.focus === "half" &&
      profileFor(g.goal) === RUN_PROFILES["run:event:half"],
    "the goal form reads a running goal from its own fields",
  );
  assert(
    parseGoalForm(fd({ sport: "run", rtype: "ftp", day2: "60", day4: "60" }), T).error &&
      !parseGoalForm(fd({ sport: "run", rtype: "fitness", type: "ftp", day2: "60", day4: "60" }), T).goal.type.includes(
        "ftp",
      ),
    "cycling goals aren't running goals",
  );
  assert(
    parseGoalForm(fd({ sport: "run", rtype: "base", day2: "60" }), T).error === "Pick at least 2 days you can run.",
    "the days error says run",
  );
  assert(
    !parseGoalForm(fd({ type: "fitness", day2: "60", day4: "60" }), T).goal.sport,
    "a cycling goal stays as it was",
  );
  const isRunW = (id) => workoutById(id)?.sport === "run";
  const plans = [
    [{ sport: "run", type: "fitness" }, "intermediate", { 2: 60, 4: 60, 6: 45, 7: 120 }],
    [{ sport: "run", type: "base" }, "beginner", { 2: 40, 4: 40, 7: 90 }],
    [
      { sport: "run", type: "event", focus: "5k", date: "2027-03-07", name: "5k" },
      "advanced",
      { 1: 45, 2: 60, 3: 45, 5: 60, 7: 90 },
    ],
    [
      { sport: "run", type: "event", focus: "marathon", date: "2027-04-18", name: "M" },
      "advanced",
      { 1: 45, 2: 75, 3: 60, 4: 75, 6: 60, 7: 180 },
    ],
  ].map(([goal, level, days]) => generatePlan({ goal, level, days, strength: [1, 4] }, T));
  assert(
    plans.every((p) => p.weeks.every((w) => w.sessions.every((s) => isRunW(s.workoutId)))),
    "running plans hold only runs",
  );
  const hard = (w) => w.sessions.filter((s) => s.role === "quality").length;
  assert(
    plans.every((p) =>
      p.weeks.every(
        (w) => hard(w) <= (w.phase === "base" || w.recovery || w.phase === "taper" || p.level === "beginner" ? 1 : 2),
      ),
    ),
    "at most two hard runs a week, one in the base phase, recovery weeks, the taper and for beginners",
  );
  assert(
    plans.every((p) =>
      p.weeks.every((w) =>
        w.sessions.every(
          (s, i, a) => !(s.role === "quality" && a[i + 1]?.role === "quality" && a[i + 1].date === addDays(s.date, 1)),
        ),
      ),
    ),
    "never two hard runs on consecutive days",
  );
  const longs = (p) =>
    p.weeks
      .filter((w) => !w.recovery)
      .map((w) => workoutById(w.sessions.find((s) => s.role === "long")?.workoutId)?.duration / 60 || 0);
  const ml = longs(plans[3]);
  assert(
    ml.every((m, i) => i === 0 || m <= ml[i - 1] + 15 || m <= 75) && Math.max(...ml) === 180 && ml[0] <= 60,
    `the marathon long run grows by at most 15 min a week up to 3 h (${ml.join(", ")})`,
  );
  assert(
    plans[3].weeks.some((w) => w.sessions.some((s) => /-mp$/.test(s.workoutId))) &&
      plans[3].weeks.every(
        (w, i, a) =>
          !(
            i &&
            /-mp$/.test(w.sessions.find((s) => s.role === "long")?.workoutId) &&
            /-mp$/.test(a[i - 1].sessions.find((s) => s.role === "long")?.workoutId)
          ),
      ),
    "marathon-pace long runs every other week",
  );
  assert(
    plans[3].weeks.at(-1).sessions.at(-1).workoutId === "run-shakeout-20" &&
      plans[3].weeks.at(-1).sessions.at(-1).role === "openers",
    "a shakeout run the day before the race",
  );
  assert(
    plans.every((p) =>
      p.weeks.every((w) =>
        w.sessions.every((s) => !(s.role === "long" && w.recovery) || workoutById(s.workoutId).duration <= 3600),
      ),
    ),
    "recovery weeks keep the long run to an hour",
  );
  const strengthRuns = plans.flatMap((p) =>
    p.weeks.flatMap((w) => w.sessions.filter((s) => [1, 4].includes(new Date(s.date + "T12:00:00Z").getUTCDay() || 7))),
  );
  assert(
    strengthRuns.every((s) => s.role !== "quality" && workoutById(s.workoutId).duration <= 40 * 60),
    "runs on strength days are easy and at most 40 min",
  );
  const easyMax = { beginner: 40, intermediate: 50, advanced: 60 };
  assert(
    plans
      .slice(0, 3)
      .every((p) =>
        p.weeks.every((w) =>
          w.sessions.every(
            (s) =>
              !["endurance", "easy"].includes(s.role) ||
              workoutById(s.workoutId).duration <=
                (RUN_PROFILES["run:" + (p.goal.type === "event" ? "event:" + p.goal.focus : p.goal.type)].easyMax[
                  p.level
                ] || easyMax[p.level]) *
                  60 +
                  120,
          ),
        ),
      ),
    "easy runs stay within the goal's longest easy run",
  );
  const fit = generatePlan(
    { goal: { sport: "run", type: "fitness" }, level: "intermediate", days: { 2: 75, 4: 60, 6: 45, 7: 120 } },
    T,
  );
  assert(
    fit.weeks.at(-1).sessions.some((s) => s.role === "test" && s.workoutId === "run-test-30"),
    "a running fitness plan ends with the threshold test",
  );
  assert(
    hardCapFor(
      { phase: "build" },
      6,
      "advanced",
      { sport: "run", type: "fitness" },
      { 1: 60, 2: 60, 3: 60, 4: 60, 5: 60, 6: 60 },
    ) === 2 &&
      hardCapFor(
        { phase: "build" },
        6,
        "advanced",
        { type: "fitness" },
        { 1: 60, 2: 60, 3: 60, 4: 60, 5: 60, 6: 60 },
      ) === 3,
    "advanced runners get two hard runs where riders get three",
  );
  assert(rulesPrompt(plans[2]).includes("5 km race"), "the rules text names the running goal");

  // Through the pages: the goal form has the sport choice, and posting Running builds a running plan.
  let html = await (await req("/watts-next/plan/new")).text();
  assert(
    html.includes('name="sport" value="run"') &&
      html.includes('name="rtype" value="event"') &&
      html.includes('name="rfocus" value="marathon"') &&
      html.includes('id="rungoal" hidden'),
    "the goal form offers Cycling or Running, with the running goals hidden until picked",
  );
  let r = await post("/watts-next/plan", {
    sport: "run",
    rtype: "fitness",
    level: "intermediate",
    day2: "60",
    day4: "60",
    day6: "45",
    day7: "120",
    strength: "1",
    builder: "ai",
  });
  assert(r.status === 303, "a running plan is made");
  const saved = JSON.parse(store.get("watts:plan"));
  assert(
    saved.goal.sport === "run" &&
      !saved.aiDaily &&
      saved.builder !== "ai" &&
      saved.weeks.every((w) => w.sessions.every((s) => s.date < T || isRunW(s.workoutId))),
    "it's a running plan built by the rules, with rules-based daily adjustments",
  );
  html = await (await req("/watts-next/plan")).text();
  assert(
    html.includes("Completed runs stay") &&
      html.includes("<h1>Run fitter</h1>") &&
      html.includes("Long run") &&
      html.includes("Easy running with strides") &&
      !html.includes("Long ride"),
    "the plan page talks about runs",
  );
  html = await (await req("/watts-next/plan/new")).text();
  assert(
    /name="sport" value="run" checked/.test(html) &&
      !html.includes('id="rungoal" hidden') &&
      html.includes('When can you <span class="sn" data-ride="ride" data-run="run">run</span>?'),
    "a new plan starts from the running form when the current plan is a running one",
  );
  html = await (await req("/watts-next/plan/week")).text();
  assert(html.includes(">run</span>?"), "Change your week asks when you can run");
  html = await (await req("/watts-next/progress")).text();
  assert(html.includes("Runs done") && !html.includes("Rides done"), "progress counts runs on a running plan");
  r = await post("/watts-next/plan", { sport: "run", rtype: "event", day2: "60", day4: "60" });
  html = await r.text();
  assert(
    r.status === 400 && /name="sport" value="run" checked/.test(html) && html.includes("Pick the event date."),
    "a form error keeps Running picked",
  );
}
{
  // a tool call written into the answer (even half-formed) never reaches the athlete
  const { cleanReply } = await import("../src/watts/coach/chattools.js");
  const leaked =
    'I found some run workouts for you. How about "Tempo run 20"?\n\nLet me know which one you prefer.\n\nFor example, I can add "run-th-tempo-20" on Wed 2 Dec with `[{"set_ride","arguments":{"date":"Wed 2 Dec","workout_id":"run-th-tempo-20"}}]`.';
  const c = cleanReply(leaked);
  assert(
    c === 'I found some run workouts for you. How about "Tempo run 20"?\n\nLet me know which one you prefer.',
    "a tool call written as text is taken out of the answer, with its line",
  );
  assert(
    cleanReply('Easy day.\n```json\n{"name": "skip_ride", "parameters": {}}\n```') === "Easy day." &&
      cleanReply("Ride easy today.") === "Ride easy today.",
    "code with a call goes; plain answers stay as they are",
  );
}
{
  // A model that says it built a workout but called no tool is asked once to make the call; if it still doesn't,
  // the next model gets a go, and its plain answer is kept only when no model makes the call.
  const { promisesAction } = await import("../src/watts/coach/replycheck.js");
  assert(
    promisesAction("I'll build a Tempo run 3x10 for today.\n\nHere's a preview of the workout:") &&
      promisesAction("I'll show you a preview of what that would look like.") &&
      !promisesAction("Today's ride is easy: keep it relaxed.") &&
      !promisesAction("Would you like me to build it?"),
    "answers that claim a change are told apart",
  );
  const pl = JSON.parse(store.get("watts:plan"));
  const day = pl.start;
  const SCOUT = "@cf/meta/llama-4-scout-17b-16e-instruct",
    GEMMA = "@cf/google/gemma-4-26b-a4b-it";
  const args = {
    date: day,
    sport: "run",
    name: "Tempo run 3×10",
    about: "Three tempo blocks.",
    steps: [
      { minutes: 10, from_percent: 70, to_percent: 80, label: "Warm-up" },
      {
        repeat: 3,
        steps: [
          { minutes: 10, percent: 93, label: "Tempo" },
          { minutes: 3, percent: 70, label: "Jog" },
        ],
      },
      { minutes: 5, percent: 72, label: "Cool-down" },
    ],
  };
  const P = { calls: [], stubborn: new Set() };
  const nudged = (input) => input.messages.some((m) => m.role === "user" && /From the app/.test(m.content));
  const ai = {
    async run(model, input) {
      P.calls.push({ model, nudged: nudged(input) });
      if (nudged(input) && !P.stubborn.has(model))
        return { response: "", tool_calls: [{ name: "build_workout", arguments: args }] };
      return {
        response: "I'll build a Tempo run 3x10 for today.\n\nHere's a preview of the workout:\nWarm-up: 10 minutes",
      };
    },
  };
  const e4 = { USERS, AI: ai, AI_COOLDOWN_MS: 0, WORKERS_CHAT_MODEL: SCOUT };
  let out = await coachChat(e4, JSON.parse(JSON.stringify(pl)), day, { ftp: 230 }, [
    { role: "user", text: "build it" },
  ]);
  assert(
    out.draft?.name === "Tempo run 3×10" && out.model === SCOUT && P.calls.length === 2 && P.calls[1].nudged,
    "a preview described without the tool: the model is asked once more and the preview is built",
  );
  P.calls = [];
  P.stubborn.add(SCOUT);
  out = await coachChat(e4, JSON.parse(JSON.stringify(pl)), day, { ftp: 230 }, [{ role: "user", text: "build it" }]);
  assert(
    out.draft?.name === "Tempo run 3×10" &&
      out.model === GEMMA &&
      P.calls.map((c) => c.model).join() === [SCOUT, SCOUT, GEMMA, GEMMA].join(),
    "still no call: Gemma 4 gets a go and builds it",
  );
  assert(
    out.firstWhy === "Llama 4 Scout described it without building it",
    "and the note says why the first model didn't answer",
  );
  // A model that writes the whole workout out (or copies the history note) gets its workout built as written
  const { writtenWorkout } = await import("../src/watts/coach/replycheck.js");
  const wrote =
    "I can build another tempo run with 3 blocks.\n\nHere's a 3-block tempo run:\n\nWarm-up: 10 minutes at 80% of threshold pace\nTempo blocks: 3 x 8 minutes at 94% of threshold pace, with 4 minutes easy jogging recovery in between\nCool-down: 5 minutes at 70% of threshold pace\n\nLet's see what it looks like.";
  assert(
    JSON.stringify(writtenWorkout(wrote).steps) ===
      JSON.stringify([
        { minutes: 10, percent: 80, label: "Warm-up" },
        {
          repeat: 3,
          steps: [
            { minutes: 8, percent: 94 },
            { minutes: 4, percent: 70 },
          ],
        },
        { minutes: 5, percent: 70, label: "Cool-down" },
      ]) && writtenWorkout(wrote).sport === "run",
    "a written-out workout reads as steps",
  );
  assert(
    JSON.stringify(
      writtenWorkout(
        "x\n[Workout the coach built: Tempo run 3×8 (run) for Wed 2 Dec, shown as a preview.\n- 10m ramp 70-80% Pace\n- 3 × 8m 94% Pace, 4m jog\n- 5m 70% Pace]",
      ).steps,
    ) ===
      JSON.stringify([
        { minutes: 10, from_percent: 70, to_percent: 80 },
        {
          repeat: 3,
          steps: [
            { minutes: 8, percent: 94 },
            { minutes: 4, percent: 70 },
          ],
        },
        { minutes: 5, percent: 70 },
      ]),
    "so does a copied history note",
  );
  assert(writtenWorkout("Today's ride is 60 minutes at 65%.") === null, "one step isn't a written workout");
  const W5 = { calls: 0 };
  const e5 = {
    USERS,
    AI_COOLDOWN_MS: 0,
    WORKERS_CHAT_MODEL: SCOUT,
    AI: { run: async () => (W5.calls++, { response: wrote }) },
  };
  out = await coachChat(e5, JSON.parse(JSON.stringify(pl)), day, { ftp: 230 }, [
    { role: "user", text: "what about some other tempo workout with 3 blocks" },
  ]);
  assert(
    out.draft && out.draft.kind === "run" && out.model === SCOUT && W5.calls === 1 && /tempo run/i.test(out.draft.name),
    "Scout writing the workout out: the preview is built from it at once, no second call",
  );
  P.calls = [];
  P.stubborn.add(GEMMA);
  out = await coachChat(e4, JSON.parse(JSON.stringify(pl)), day, { ftp: 230 }, [{ role: "user", text: "build it" }]);
  assert(
    !out.draft &&
      out.model === SCOUT &&
      !out.reply.includes("I'll build") &&
      out.reply.startsWith("Warm-up: 10 minutes") &&
      out.reply.endsWith(
        "(Nothing was built or changed yet: the coach couldn't make it just now. Try asking again.)",
      ) &&
      !out.changes.length,
    "no model makes the call: the first answer is shown, saying nothing was made",
  );
}
{
  // Seen live (a friend, 2026-12-09): "change today's workout to a similar run" (5×2 min VO2max with HR targets)
  // got only "Done", and nothing changed. A bare "Done" is now a claim without a call: the model is asked once
  // to make it, and a swap shows the run's steps and graph as a preview before anything changes.
  const { promisesAction } = await import("../src/watts/coach/replycheck.js");
  const { todayLine } = await import("../src/watts/coach/aicontext.js");
  assert(
    promisesAction("I'll ease tomorrow's ride.\nChanged Tue 15 Dec from Endurance 60 to Endurance 30.") &&
      promisesAction("I've shortened today's ride to 30 min.") &&
      !promisesAction("An easy ride today keeps your legs fresh."),
    '"I\'ll ease" / "I\'ve shortened" without a tool call count as claims',
  );
  assert(
    promisesAction("Done.") &&
      promisesAction("Done! Enjoy the run.") &&
      promisesAction("Swapped it for VO2max 6×2.") &&
      !promisesAction("Once you're done, eat well.") &&
      !promisesAction("Done with today? Great job.") &&
      !promisesAction("Today's ride was changed this morning because your HRV was low."),
    'a bare "Done" with no tool call counts as a claim; "done" elsewhere doesn\'t',
  );
  const pl = JSON.parse(store.get("watts:plan"));
  const day = allSessions(pl).find((x) => x.status === "planned" && x.date >= gToday)?.date;
  const SCOUT = "@cf/meta/llama-4-scout-17b-16e-instruct";
  const F = { calls: [], stubborn: false };
  const nudged = (input) => input.messages.some((m) => m.role === "user" && /From the app/.test(m.content));
  const e = {
    USERS,
    AI_COOLDOWN_MS: 0,
    WORKERS_CHAT_MODEL: SCOUT,
    AI: {
      async run(model, input) {
        F.calls.push({ nudged: nudged(input), system: input.messages[0].content });
        if (nudged(input) && !F.stubborn)
          return {
            response: "",
            tool_calls: [{ name: "set_ride", arguments: { date: day, workout_id: "run-vo2-6x2" } }],
          };
        return { response: "Done." };
      },
    },
  };
  const ask = [
    { role: "user", text: "Can you change today's workout to a similar run? 5x2min VO2max with HR targets" },
  ];
  const p1 = JSON.parse(JSON.stringify(pl));
  const before = allSessions(p1).find((x) => x.date === day).workoutId;
  let out = await coachChat(e, p1, day, { ftp: 230, runLthr: 186 }, ask);
  assert(
    out.draft?.workoutId === "run-vo2-6x2" &&
      out.draft.kind === "run" &&
      out.draft.steps.length &&
      F.calls.length === 2 &&
      F.calls[1].nudged &&
      !out.changes.length &&
      allSessions(p1).find((x) => x.date === day).workoutId === before,
    '"Done" with no call: asked again, the run swap becomes a preview and nothing changes yet',
  );
  assert(F.calls[0].system.includes("steps (% of"), "the coach sees today's steps, so it can build a similar one");
  const card = draftCard("/watts-next", { ...out.draft, lthr: 186, runBy: "hr" }, "f1", day);
  assert(
    card.includes("<svg") && card.includes('value="save"') && card.includes("VO2max 6×2"),
    "the run preview card has the step graph and Save",
  );
  // Seen live the same day: Scout wrote build_workout as text with {key=value} steps; it was shown raw.
  const { textCalls } = await import("../src/watts/coach/workersai.js");
  const { cleanReply } = await import("../src/watts/coach/chattools.js");
  const loose = `[build_workout(date="${day}", sport="run", name="Threshold run 3×8", steps=[\n    {minutes=10, percent=70, label="Warm-up"},\n    {repeat=3, steps=[\n        {minutes=8, percent=97, label="Threshold"},\n        {minutes=4, percent=70, label="Recovery"}\n    ]},\n    {minutes=5, percent=70, label="Cool-down"}\n])]`;
  const lc = textCalls(loose, ["build_workout"]);
  assert(
    lc.calls.length === 1 &&
      lc.calls[0].args.steps[1].repeat === 3 &&
      lc.calls[0].args.steps[1].steps[0].percent === 97 &&
      lc.text === "",
    "a text call with {key=value} steps is read as a call",
  );
  const e2 = { USERS, AI_COOLDOWN_MS: 0, WORKERS_CHAT_MODEL: SCOUT, AI: { run: async () => ({ response: loose }) } };
  const lo = await coachChat(e2, JSON.parse(JSON.stringify(pl)), day, { ftp: 230 }, [
    { role: "user", text: "give 3x8min threhold run for today" },
  ]);
  assert(
    lo.draft?.kind === "run" && /3×8/.test(lo.draft.name) && !/minutes=|\]\)/.test(lo.reply),
    "and becomes a run preview, with no call text in the reply",
  );
  const frag = loose.split("\n").slice(1).join("\n");
  assert(
    cleanReply(frag) === "" && cleanReply("Here you go.\n" + frag) === "Here you go.",
    "call pieces that can't be read never reach the athlete",
  );
  F.calls = [];
  F.stubborn = true;
  out = await coachChat(e, JSON.parse(JSON.stringify(pl)), day, { ftp: 230 }, ask);
  assert(
    !out.draft &&
      !out.changes.length &&
      !/^Done/.test(out.reply) &&
      out.reply.includes("Nothing was built or changed yet"),
    'still no call: the athlete is told nothing changed, never just "Done"',
  );
}
{
  // 2026-12-04: Llama 4 Scout (Gemma 4 resting) pretended to use the tools: placeholder lines for a tool's result,
  // "I will create", and "I changed today's workout" with nothing saved.
  const { promisesAction, dropClaims, writtenWorkout } = await import("../src/watts/coach/replycheck.js");
  const { cleanReply } = await import("../src/watts/coach/chattools.js");
  const fakeFind =
    "I'll find a base run for you.\nFirst, I look for a base run that fits today's available time.\n\nFind workouts for a base run that is 30-90 minutes.\n[List of workouts that are base runs and 30-90 minutes long]\n\nHere is what it looks like:\n50 minutes at 80% of threshold pace.\n\nLet me show you what it looks like in detail so you can decide if you want it.\n[ Preview of 50 minutes at 80% of threshold pace ]\n\nYou can Save it or Cancel.";
  const fakeSave =
    "I will create a base run for today.\nHere is a base run:\n50 minutes at 80% of threshold pace.\n\nHere are the steps:\n- 10 minutes at 75% of threshold pace\n- 30 minutes at 80% of threshold pace\n- 5 minutes at 75% of threshold pace\n- 5 minutes cool down\n\nI changed today's workout to this base run.";
  assert(
    promisesAction(fakeFind) &&
      promisesAction(fakeSave) &&
      promisesAction("[Preview of the tempo run]") &&
      promisesAction("I've moved Thursday's ride to Friday."),
    "placeholder tool text and claimed changes count as not done",
  );
  assert(
    !promisesAction("I set off at 7, is that ok?") &&
      !promisesAction("I moved to Vilnius last year.") &&
      !promisesAction("See [Intervals.icu](https://intervals.icu) for details.") &&
      !promisesAction("Would you like me to build it?"),
    "ordinary answers don't",
  );
  assert(
    !cleanReply(fakeFind).includes("[List of") && !cleanReply(fakeFind).includes("[ Preview"),
    "placeholder lines never reach the athlete",
  );
  const left = dropClaims(fakeSave);
  assert(
    !/I changed|I will create/.test(left) && left.includes("- 30 minutes at 80% of threshold pace"),
    "a claim that didn't happen is taken out, the workout text stays",
  );
  assert(!/Save it|Let me|I'll find/.test(dropClaims(fakeFind)), "so are promises of a preview that doesn't exist");
  assert(
    JSON.stringify(writtenWorkout(fakeSave, "create base run for today").steps) ===
      JSON.stringify([
        { minutes: 10, percent: 75 },
        { minutes: 30, percent: 80 },
        { minutes: 5, percent: 75 },
        { minutes: 5, percent: 70, label: "Cool-down" },
      ]),
    "the listed steps are read, not the summary line above them",
  );
  const pl = JSON.parse(store.get("watts:plan"));
  const SCOUT = "@cf/meta/llama-4-scout-17b-16e-instruct";
  const S = { n: 0 };
  const e6 = {
    USERS,
    AI_COOLDOWN_MS: 0,
    WORKERS_CHAT_MODEL: SCOUT,
    AI: { run: async () => (S.n++, { response: fakeSave }) },
  };
  const out = await coachChat(e6, JSON.parse(JSON.stringify(pl)), pl.start, { ftp: 230 }, [
    { role: "user", text: "create base run for today" },
  ]);
  assert(
    out.draft?.kind === "run" &&
      workoutById(out.draft.workoutId)?.cat === "easy" &&
      Math.abs(workoutById(out.draft.workoutId).duration / 60 - 50) <= 2 &&
      !out.changes.length &&
      S.n === 1,
    "\"I changed today's workout\" with no tool call: nothing is saved, the library's easy run of that length becomes a preview to Save",
  );
  S.n = 0;
  const e7 = {
    USERS,
    AI_COOLDOWN_MS: 0,
    WORKERS_CHAT_MODEL: SCOUT,
    AI: { run: async () => (S.n++, { response: fakeFind }) },
  };
  const out2 = await coachChat(e7, JSON.parse(JSON.stringify(pl)), pl.start, { ftp: 230 }, [
    { role: "user", text: "I want to run base run today" },
  ]);
  assert(
    S.n >= 3 && !out2.changes.length && !/\[List of|\[ Preview|I'll find/.test(out2.reply),
    "placeholder text: asked again, then the next model",
  );
  // none built it: on a day with no session the app shows an easy run of its own (a day with one keeps the "nothing was made" answer)
  assert(
    out2.draft?.kind === "run" && /^run-easy-/.test(out2.draft.workoutId) && /^Today has no run yet/.test(out2.reply),
    "if none builds it on a day with no session, the app shows an easy run of its own",
  );
}
{
  // 2026-12-04: "create" after "I suggest run-easy-50" built a 1h05 run with 3×10 min Z3, and "I want 50min base
  // run" built 1h25 with Z3 blocks. Easy asks stay easy and as long as asked; "create" takes the suggestion.
  const { askedMinutes, asksEasy, suggestedWorkout } = await import("../src/watts/coach/chatasks.js");
  const { cleanReply, easyWorkout } = await import("../src/watts/coach/chattools.js");
  const { flatten: fl } = await import("../src/watts/workouts/workouts.js");
  assert(
    askedMinutes("I want 50min base run") === 50 &&
      askedMinutes("1h30 easy ride") === 90 &&
      askedMinutes("run 45 minutes") === 45 &&
      askedMinutes("create base run for today") === null &&
      askedMinutes("2x8 threshold") === null,
    "the asked length is read",
  );
  assert(
    asksEasy("I want 50min base run") &&
      asksEasy("easy run tomorrow") &&
      !asksEasy("2x8 threshold today") &&
      !asksEasy("base run with 3x10 steady"),
    "easy asks are told apart from structured ones",
  );
  assert(
    suggestedWorkout("I suggest run-easy-50. It is 50 minutes long with a load of 51.")?.id === "run-easy-50" &&
      suggestedWorkout("How about Easy run 50 with strides?")?.id === "run-easy-50-strides" &&
      !suggestedWorkout("Keep it easy today."),
    "the workout the coach suggested is found by id or name",
  );
  assert(
    cleanReply("I suggest run-easy-50. It is 50 minutes long.") === "I suggest Easy run 50. It is 50 minutes long.",
    "a workout id in the answer reads as its name",
  );
  const mins = (steps) => Math.round(fl(steps).reduce((a, x) => a + x.d, 0) / 60);
  assert(
    mins(easyWorkout("run", 50).steps) === 50 &&
      easyWorkout("run", 50).name === "Easy run 50" &&
      Math.abs(mins(easyWorkout("run", 47).steps) - 47) <= 2 &&
      mins(easyWorkout("run", 64).steps) === 64 &&
      mins(easyWorkout("ride", 90).steps) === 90,
    "an easy workout of the asked length, from the library when it has one",
  );
  const pl = JSON.parse(store.get("watts:plan"));
  const SCOUT = "@cf/meta/llama-4-scout-17b-16e-instruct";
  const z3 = (date) => ({
    date,
    sport: "run",
    name: "50min base run",
    steps: [
      { minutes: 10, percent: 75, label: "Warm-up" },
      {
        repeat: 3,
        steps: [
          { minutes: 10, percent: 88, label: "Steady" },
          { minutes: 5, percent: 65, label: "Easy" },
        ],
      },
      { minutes: 30, percent: 75, label: "Cool-down" },
    ],
  });
  const B = { calls: 0, args: null };
  const e8 = {
    USERS,
    AI_COOLDOWN_MS: 0,
    WORKERS_CHAT_MODEL: SCOUT,
    AI: { run: async () => (B.calls++, { response: "", tool_calls: [{ name: "build_workout", arguments: B.args }] }) },
  };
  B.args = z3(pl.start);
  let out = await coachChat(e8, JSON.parse(JSON.stringify(pl)), pl.start, { ftp: 230 }, [
    { role: "user", text: "I want 50min base run" },
  ]);
  assert(
    out.draft?.kind === "run" &&
      mins(out.draft.steps) === 50 &&
      fl(out.draft.steps).every((x) => x.d < 60 || Math.max(x.p ?? 0, x.from ?? 0, x.to ?? 0) <= 87) &&
      out.draft.name === "Easy run 50",
    "a base run built with Z3 blocks and 85 min becomes an easy 50 min run",
  );
  B.calls = 0;
  out = await coachChat(e8, JSON.parse(JSON.stringify(pl)), pl.start, { ftp: 230 }, [
    { role: "user", text: "I want to run base run today" },
    { role: "model", text: "I suggest run-easy-50. It is 50 minutes long with a load of 51." },
    { role: "user", text: "create" },
  ]);
  assert(
    B.calls === 0 &&
      out.draft?.name === "Easy run 50" &&
      JSON.stringify(out.draft.steps) === JSON.stringify(workoutById("run-easy-50").steps) &&
      out.draft.date === pl.start &&
      !out.changes.length,
    '"create" after a suggestion previews that library workout, with no AI call',
  );
  // a structured workout of the wrong length goes back to the model once
  const seq = [
    {
      date: pl.start,
      sport: "run",
      name: "Threshold 2×8",
      steps: [
        { minutes: 30, percent: 75 },
        {
          repeat: 2,
          steps: [
            { minutes: 8, percent: 98 },
            { minutes: 3, percent: 70 },
          ],
        },
        { minutes: 30, percent: 72 },
      ],
    },
    {
      date: pl.start,
      sport: "run",
      name: "Threshold 2×8",
      steps: [
        { minutes: 12, percent: 75 },
        {
          repeat: 2,
          steps: [
            { minutes: 8, percent: 98 },
            { minutes: 3, percent: 70 },
          ],
        },
        { minutes: 10, percent: 72 },
      ],
    },
  ];
  const T = { msgs: [] };
  const e9 = {
    USERS,
    AI_COOLDOWN_MS: 0,
    WORKERS_CHAT_MODEL: SCOUT,
    AI: {
      run: async (m, input) => (
        T.msgs.push(input.messages),
        { response: "", tool_calls: [{ name: "build_workout", arguments: seq[T.msgs.length - 1] }] }
      ),
    },
  };
  out = await coachChat(e9, JSON.parse(JSON.stringify(pl)), pl.start, { ftp: 230 }, [
    { role: "user", text: "2x8 threshold run, 45 minutes" },
  ]);
  assert(
    T.msgs.length === 2 && JSON.stringify(T.msgs[1]).includes("asked for 45 minutes") && mins(out.draft.steps) === 44,
    "a 82 min build for a 45 min ask is sent back once, and the fitted one is shown",
  );
}
{
  // 23 Dec 2026: "always pick from our library first and create his own only when I ask or give guidance like 3x7min
  // tempo and it's not in library, or when I drop a photo".
  const { givesGuidance, plainAsk, sameInLibrary, searchLibrary, changesSteps } =
    await import("../src/watts/workouts/libfirst.js");
  for (const t of [
    "give me 3x7min tempo",
    "3 times 7 min tempo",
    "30/30 intervals",
    "tempo ride with 3 blocks",
    "20 min at threshold",
    "45 min run with 10 min easy after",
    "ride at 200 W",
    "make your own workout",
    "a custom ride",
    "do the workout from my photo",
  ])
    assert(givesGuidance(t), `guidance: ${t}`);
  for (const t of [
    "give me a tempo ride for tomorrow",
    "a 60 min threshold workout",
    "1h 30 min endurance ride",
    "create a workout for Dec 24",
    "plan a hard run on Friday",
    "I have 60-90 min for a ride",
  ])
    assert(plainAsk(t), `no guidance: ${t}`);
  assert(
    !plainAsk("build it") &&
      changesSteps("make the last block 10 min") &&
      changesSteps("shorter rests") &&
      !changesSteps("something easier") &&
      !changesSteps("make it Friday") &&
      !changesSteps("a recovery ride instead"),
    "a tweak of the steps is told apart from another workout",
  );
  assert(
    searchLibrary("ride", { category: "tempo", reps: 3, rep_minutes: 10 }).list.every((w) => /3×10/.test(w.name)) &&
      searchLibrary("ride", { category: "tempo", reps: 3, rep_minutes: 7 }).missing,
    "the library is searched by efforts",
  );
  const big = searchLibrary("ride", { category: "sweetspot" }).list;
  assert(
    big.length <= 25 && big[0].duration < 3600 && big.at(-1).duration > 6000,
    "a big category is shown from short to long",
  );
  const pl = JSON.parse(store.get("watts:plan"));
  const steps = (reps, min, p, wu = 12) => [
    { minutes: wu, from_percent: 45, to_percent: 75 },
    {
      repeat: reps,
      steps: [
        { minutes: min, percent: p },
        { minutes: 4, percent: 55 },
      ],
    },
    { minutes: 8, from_percent: 60, to_percent: 40 },
  ];
  const L = { calls: 0, seq: [], msgs: [] };
  const env = {
    USERS,
    AI_COOLDOWN_MS: 0,
    WORKERS_CHAT_MODEL: "@cf/meta/llama-4-scout-17b-16e-instruct",
    AI: {
      run: async (m, input) => (
        L.msgs.push(input.messages),
        { response: "", tool_calls: [L.seq[Math.min(L.calls++, L.seq.length - 1)]] }
      ),
    },
  };
  const say = async (seq, ...texts) => (
    (L.calls = 0),
    (L.seq = seq),
    (L.msgs = []),
    coachChat(
      D1.wrap(env),
      JSON.parse(JSON.stringify(pl)),
      pl.start,
      { ftp: 230 },
      texts.map((text, i) => ({ role: i % 2 ? "model" : "user", text })),
    )
  );
  const build = (reps, min, p) => ({
    name: "build_workout",
    arguments: { date: pl.start, sport: "ride", name: "Coach special", steps: steps(reps, min, p) },
  });
  let out = await say(
    [build(3, 11, 82), { name: "set_ride", arguments: { date: pl.start, workout_id: "tempo-3x10" } }],
    "give me a tempo ride for today",
  );
  assert(
    L.calls === 2 && JSON.stringify(L.msgs[1]).includes("use the library") && out.draft?.workoutId === "tempo-3x10",
    "a plain ask: building is sent back with the closest library rides, and the one picked is shown",
  );
  out = await say([build(3, 11, 82)], "give me a tempo ride for today");
  assert(
    L.calls === 2 && workoutById(out.draft?.workoutId)?.cat === "tempo",
    "built again: the closest library ride is shown",
  );
  out = await say([build(3, 7, 82)], "give me 3x7min tempo for today");
  assert(
    L.calls === 1 && out.draft?.name === "Coach special" && !out.draft.workoutId,
    "3x7 tempo isn't in the library: built as asked",
  );
  out = await say([build(3, 10, 82)], "give me 3x10min tempo for today");
  assert(L.calls === 1 && out.draft?.workoutId === "tempo-3x10", "3x10 tempo is in the library: that one is shown");
  out = await say([build(3, 10, 82)], "make your own 3x10min tempo ride for today");
  assert(L.calls === 1 && !out.draft.workoutId, "asked for the coach's own: built");
  out = await say([build(3, 7, 82)], "3x7 tempo", "Which day?", "for today's ride");
  assert(L.calls === 1 && !out.draft.workoutId, "guidance from the message before still counts");
  out = await say([build(3, 10, 82)], "[Photo of a workout]", "I couldn't read it all.", "it's a tempo ride, 3x10");
  assert(L.calls === 1 && !out.draft.workoutId, "a workout from a photo stays the athlete's own");
  const { draftForHistory, reviseDraft } = await import("../src/watts/workouts/photo.js");
  const lib = {
    from: "coach",
    kind: "ride",
    workoutId: "tempo-3x10",
    name: "Tempo 3×10",
    date: pl.start,
    status: "pending",
    steps: workoutById("tempo-3x10").steps,
  };
  L.calls = 0;
  assert(
    (await reviseDraft(D1.wrap(env), lib, "something easier", pl.start)) === null &&
      L.calls === 0 &&
      draftForHistory(lib).includes('set_ride showed the library\'s "Tempo 3×10" (tempo-3x10'),
    "another workout instead of a library preview goes to the coach, not to a rewrite of its steps",
  );
}
{
  // Gemma copied the chat history's note about a built workout into its answer instead of calling build_workout
  const { cleanReply } = await import("../src/watts/coach/chattools.js");
  const { promisesAction } = await import("../src/watts/coach/replycheck.js");
  const { draftForHistory } = await import("../src/watts/workouts/photo.js");
  const copied =
    "I can build another tempo run with 3 blocks.\n\nHere's a 3-block tempo run:\n\nWarm-up: 10 minutes at 80% of threshold pace\nTempo blocks: 3 x 8 minutes at 94%\nCool-down: 5 minutes at 70%\n\nLet's see what it looks like.\n[Workout the coach built: Tempo run 3×8 (run) for Wed 2 Dec, shown as a preview, waiting for the athlete's yes (Save).\n- 10m ramp 70-80% Pace\n- 3 × 8m 94% Pace, 4m jog\n- 5m 70% Pace]";
  assert(
    promisesAction(copied) &&
      !cleanReply(copied).includes("Workout the coach built") &&
      !cleanReply(copied).includes("5m 70% Pace]"),
    "a copied history note counts as not built, and never reaches the athlete",
  );
  assert(
    !promisesAction("Today's ride is a 60-minute endurance ride: warm up for 10 minutes and cool down at the end.") &&
      !promisesAction("Here's your week: three rides and a rest day."),
    "explaining a workout isn't taken for building one",
  );
  const note = draftForHistory({
    from: "coach",
    name: "Tempo run 3×8",
    kind: "run",
    date: "2026-12-02",
    status: "pending",
    steps: [{ d: 600, p: 75 }],
  });
  assert(
    note.startsWith("\n(App note, not part of the reply: build_workout made") &&
      note.trim().split("\n").length === 1 &&
      cleanReply("Sure." + note) === "Sure.",
    "the history note is one line naming the tool, so a copy of it is dropped",
  );
}
{
  // Heart rate run targets by the rider's own Intervals.icu zones (Run settings, else another sport's).
  const { hrZoneFor, unitsFor } = await import("../src/watts/workouts/sport.js");
  const { toIntervalsText, workoutById: wb } = await import("../src/watts/workouts/workouts.js");
  const Z = {
    max: [157, 166, 175, 185, 190, 196, 205],
    names: ["Recovery", "Aerobic", "Tempo", "SubThreshold", "SuperThreshold", "Aerobic Capacity", "Anaerobic"],
    from: "run",
  };
  assert(
    hrZoneFor(80, Z).n === 2 &&
      hrZoneFor(80, Z).lo === 158 &&
      hrZoneFor(80, Z).hi === 166 &&
      hrZoneFor(98, Z).n === 4 &&
      hrZoneFor(70, Z).lo === null &&
      hrZoneFor(108, Z).name === "SuperThreshold",
    "a run step goes to the heart rate zone that matches its pace zone",
  );
  const u = unitsFor("run", { lthr: 186, runBy: "hr", hrZones: Z, pace: 1000 / 270 });
  assert(
    u.at(80, 1800) === "Z2 · 158-166 bpm" &&
      u.tag(80, 1800) === "158-166" &&
      u.at(115, 30).endsWith("/km") &&
      u.ramp(70, 80) === "Z1-Z2 · up to 166 bpm",
    "the app shows the zone and its bpm range; short reps keep pace",
  );
  const tx = toIntervalsText(wb("run-th-3x10").steps, { sport: "run", by: "hr", hrZones: Z, pace: 1000 / 270 });
  assert(
    tx.includes("- 10m Z4 HR") && !tx.includes("LTHR"),
    "Intervals.icu gets zone targets (Z4 HR) it turns into the rider's bpm",
  );
  assert(
    toIntervalsText(wb("run-th-3x10").steps, { sport: "run", by: "hr", pace: 1000 / 270 }).includes("% LTHR"),
    "without zones, % of LTHR as before",
  );
  const { athleteInfo } = await import("../src/watts/account/owner.js");
  const saveFetch = globalThis.fetch;
  let settings = [
    { types: ["Ride"], ftp: 230, lthr: 186, hr_zones: [149, 166, 173, 185, 190, 196, 205], hr_zone_names: ["R"] },
    { types: ["Run"], lthr: 186, hr_zones: Z.max, hr_zone_names: Z.names },
  ];
  // Intervals.icu's settings, changed by a PUT; failPut: the settings id that refuses one, and with what.
  const puts = [];
  let failPut = null;
  globalThis.fetch = async (url, init = {}) => {
    if (String(url).endsWith("/sport-settings")) return Response.json(settings);
    const m = String(url).match(/sport-settings\/(\d+)\?recalcHrZones=false$/);
    if (!m || init.method !== "PUT") return saveFetch(url, init);
    if (failPut?.id === m[1]) return new Response("no", { status: failPut.status });
    const body = JSON.parse(init.body);
    puts.push({ id: m[1], body });
    settings = settings.map((x) => (String(x.id) === m[1] ? { ...x, ...body } : x));
    return Response.json(settings.find((x) => String(x.id) === m[1]));
  };
  store.delete("watts:athlete");
  let ai = await athleteInfo(D1.wrap(env), { cred: "ownerkey", name: "x" });
  assert(
    ai.runHr.from === "run" && ai.runHr.max[0] === 157 && ai.runHr.names[1] === "Aerobic",
    "the Run settings' zones are read",
  );
  settings = [settings[0], { types: ["Run"], lthr: 186 }];
  store.delete("watts:athlete");
  ai = await athleteInfo(D1.wrap(env), { cred: "ownerkey", name: "x" });
  assert(ai.runHr.from === "ride" && ai.runHr.max[0] === 149, "without run zones, the ride's");
  settings = [
    { types: ["Ride"], ftp: 230 },
    { types: ["Run"], lthr: 186 },
  ];
  store.delete("watts:athlete");
  ai = await athleteInfo(D1.wrap(env), { cred: "ownerkey", name: "x" });
  assert(ai.runHr === null, "with none, no zones (then % of LTHR)");
  settings = [
    { id: 1, types: ["Ride"], ftp: 230 },
    { id: 2, types: ["Run"], lthr: 186, hr_zones: Z.max, hr_zone_names: Z.names },
  ];
  store.delete("watts:athlete");
  await post("/watts-next/settings/pace", { runby: "hr" });
  let html = await (await req("/watts-next/settings")).text();
  assert(
    html.includes("Z2 Aerobic (158-166 bpm)") && html.includes('class="hrz"') && !html.includes("add your Garmin key"),
    "settings show the zones runs use",
  );
  // Your own zones in Watts Next, used instead of Intervals.icu's.
  r = await post("/watts-next/settings/hrzones", {
    z1: "150",
    z2: "162",
    z3: "172",
    z4: "182",
    z5: "188",
    z6: "195",
    z7: "205",
  });
  assert(
    r.headers.get("location").includes("hr=saved") &&
      JSON.parse(store.get("watts:hrzones")).max[1] === 162 &&
      puts.length === 1 &&
      settings[1].hr_zones[1] === 162 &&
      settings[1].hr_zone_names[1] === "Aerobic",
    "your own zones are saved, in Intervals.icu too",
  );
  html = await (await req("/watts-next/settings")).text();
  assert(
    html.includes("Z2 Aerobic (151-162 bpm)") &&
      html.includes("Your own zones, set here.") &&
      html.includes('name="z2" value="162"') &&
      html.includes("Your earlier zones (7 zones)"),
    "settings show your own zones and a way back to Intervals.icu's",
  );
  const { thresholds } = await import("../src/watts/account/owner.js");
  const { athleteInfo: ai2 } = await import("../src/watts/account/owner.js");
  const th = thresholds(await ai2(D1.wrap(env), { cred: "ownerkey", name: "x" }));
  assert(
    th.hrZones.max[1] === 162 &&
      toIntervalsText(wb("run-easy-50").steps, {
        sport: "run",
        by: "hr",
        hrZones: th.hrZones,
        pace: 1000 / 270,
      }).includes("Z2 HR"),
    "workouts use your own zones, which Intervals.icu has too",
  );
  // Changed in Intervals.icu since: the rider's pick is still used here, and Settings offers to write it again.
  settings = [settings[0], { ...settings[1], hr_zones: Z.max }];
  store.delete("watts:athlete");
  const th2 = thresholds(await ai2(D1.wrap(env), { cred: "ownerkey", name: "x" }));
  assert(
    th2.hrZones.from === "watts" &&
      th2.hrZones.lthr === 186 &&
      (await (await req("/watts-next/settings")).text()).includes("Intervals.icu has other zones"),
    "zones that differ from Intervals.icu's are shown as such",
  );
  const own = toIntervalsText(wb("run-easy-50").steps, {
    sport: "run",
    by: "hr",
    hrZones: th2.hrZones,
    pace: 1000 / 270,
  });
  assert(
    own.includes("81-87% LTHR") && !own.includes("Z2 HR"),
    "your own zones go to Intervals.icu as % of LTHR (151-162 bpm at LTHR 186), since its Z2 is different",
  );
  const { loadPlan } = await import("../src/watts/plan/sync.js");
  store.set("watts:plan", JSON.stringify({ goal: { type: "fitness" }, weeks: [], days: {} }));
  assert((await loadPlan(D1.wrap(env))).runHr?.from === "watts", "and so does the plan sync");
  store.delete("watts:plan");
  r = await post("/watts-next/settings/hrzones", {
    z1: "150",
    z2: "140",
    z3: "172",
    z4: "182",
    z5: "188",
    z6: "195",
    z7: "205",
  });
  assert(
    r.headers.get("location").includes("hr=bad") && JSON.parse(store.get("watts:hrzones")).max[1] === 162,
    "zones that don't go up are refused",
  );
  r = await post("/watts-next/settings/hrzones", { reset: "1" });
  assert(!store.has("watts:hrzones"), "Use Intervals.icu zones forgets your own");
  assert(
    puts.length === 1 && !store.has("watts:hrbefore") && settings[1].hr_zones[1] === 166,
    "zones changed in Intervals.icu since are left alone when going back",
  );
  await post("/watts-next/settings/hrzones", {
    z1: "157",
    z2: "166",
    z3: "175",
    z4: "185",
    z5: "190",
    z6: "196",
    z7: "205",
  });
  assert(!store.has("watts:hrzones"), "zones the same as Intervals.icu's aren't kept as your own");
  // Zone models (hrmodels.ts): worked out from LTHR or max heart rate, for rides and runs, kept as the model only.
  {
    const { modelById, modelZones, ownZones } = await import("../src/watts/workouts/hrmodels.js");
    const { runHrZones } = await import("../src/watts/account/owner.js");
    const { inOwnZones } = await import("../src/watts/workouts/zones.js");
    const A = { runLthr: 186, rideLthr: 186, runMax: 205, rideMax: 205 };
    assert(
      modelZones(modelById("7"), A, "run").join() === Z.max.join() &&
        modelZones(modelById("7"), A, "ride").join() === "149,166,173,185,190,196,205",
      "7 zones come out as Intervals.icu has them, for runs and rides",
    );
    assert(
      modelZones(modelById("5"), A, "run").join() === "157,166,175,185,205" &&
        modelZones(modelById("5max"), A, "ride").join() === "122,142,163,183,205" &&
        modelZones(modelById("3"), A, "ride").join() === "166,185,205",
      "5 zones by threshold or max heart rate, and 3 zones",
    );
    assert(
      modelZones(modelById("5max"), { runLthr: 186 }, "run") === null,
      "no max heart rate: that model can't be used",
    );
    const three = runHrZones({ ...A, myHr: { model: "3" } });
    assert(
      three.names[0] === "Easy" && [80, 90, 98, 108].map((p) => hrZoneFor(p, three).n).join() === "1,2,2,3",
      "with 3 zones easy runs are Z1, threshold Z2, VO2max Z3",
    );
    r = await post("/watts-next/settings/hrzones", { model: "5max" });
    assert(
      r.headers.get("location").includes("hr=need") && !store.has("watts:hrzones"),
      "a model without the numbers it needs is refused",
    );
    const picked = () => JSON.parse(store.get("watts:hrzones"));
    settings = [
      { id: 1, types: ["Ride"], ftp: 230, lthr: 186, max_hr: 205, hr_zones: [149, 166, 173, 185, 190, 196, 205] },
      { id: 2, types: ["Run"], lthr: 186, max_hr: 205, hr_zones: Z.max, hr_zone_names: Z.names },
    ];
    store.delete("watts:athlete");
    r = await post("/watts-next/settings/hrzones", { model: "5" });
    assert(
      r.headers.get("location").includes("hr=saved") && picked().model === "5" && !picked().max,
      "a model is kept without numbers, so it follows the LTHR",
    );
    assert(
      settings[0].hr_zones.join() === "149,166,173,185,205" &&
        settings[1].hr_zones.join() === "157,166,175,185,205" &&
        settings[1].hr_zone_names[4] === "VO2max",
      "Intervals.icu gets the model's zones for rides and runs",
    );
    html = await (await req("/watts-next/settings")).text();
    assert(
      html.includes('<option value="5" selected') &&
        html.includes('name="z5" value="205"') &&
        html.includes('name="b1" value="149"') &&
        !html.includes('name="z6"'),
      "settings show the model's five zones for rides and runs",
    );
    const five = {
      z1: "157",
      z2: "166",
      z3: "175",
      z4: "185",
      z5: "205",
      b1: "149",
      b2: "166",
      b3: "173",
      b4: "185",
      b5: "205",
    };
    await post("/watts-next/settings/hrzones", five);
    assert(picked().model === "5" && !picked().max, "saving the model's own numbers keeps just the model");
    await post("/watts-next/settings/hrzones", { ...five, b1: "145" });
    const kept = await ai2(D1.wrap(env), { cred: "ownerkey", name: "x" });
    assert(
      kept.myHr.model === "5" &&
        ownZones(kept, "ride").max[0] === 145 &&
        ownZones(kept, "run").max[0] === 157 &&
        settings[0].hr_zones[0] === 145,
      "a number changed by hand is kept, for rides only",
    );
    // A failed write: nothing changes, here or there.
    const was = [store.get("watts:hrzones"), JSON.stringify(settings)];
    failPut = { id: "2", status: 403 };
    r = await post("/watts-next/settings/hrzones", { model: "3" });
    assert(
      r.headers.get("location").includes("hr=scope") &&
        store.get("watts:hrzones") === was[0] &&
        JSON.stringify(settings) === was[1],
      "refused for runs: the ride zones are put back and the pick stays",
    );
    assert(
      (await (await req("/watts-next/settings?hr=scope")).text()).includes("Sign in with Intervals.icu again"),
      "and Settings says to sign in again",
    );
    failPut = null;
    await post("/watts-next/settings/hrzones", { model: "3" });
    assert(settings[0].hr_zones.join() === "166,185,205", "from one model to another");
    // The LTHR changes: the model's zones follow in Intervals.icu.
    settings = settings.map((x) => ({ ...x, lthr: 190 }));
    store.delete("watts:athlete");
    await post("/watts-next/settings/hrzones", { sync: "1" });
    assert(
      settings[0].hr_zones.join() === "170,189,205" && picked().model === "3",
      "Update writes the zones for the new LTHR",
    );
    await post("/watts-next/settings/hrzones", { model: "icu" });
    assert(
      !store.has("watts:hrzones") &&
        !store.has("watts:hrbefore") &&
        settings[0].hr_zones.join() === "149,166,173,185,190,196,205" &&
        settings[1].hr_zones.join() === Z.max.join() &&
        settings[1].hr_zone_names[6] === "Anaerobic",
      "back to the zones Intervals.icu had before the first pick",
    );
    // Copied from Garmin while riders used Garmin keys: those zones stay as they are.
    store.set(
      "watts:hrzones",
      JSON.stringify({
        model: "garmin",
        max: [156, 166, 175, 184, 210],
        ride: [155, 165, 174, 182, 208],
        at: "2026-12-22T10:00:00.000Z",
      }),
    );
    store.delete("watts:athlete");
    html = await (await req("/watts-next/settings")).text();
    assert(
      html.includes('disabled="">Copied from Garmin</option>') && !html.includes("Sync from Garmin"),
      "zones copied from Garmin earlier stay, with nothing to sync",
    );
    store.delete("watts:hrzones");
    store.delete("watts:athlete");
    html = await (await req("/watts-next/settings")).text();
    assert(!html.includes("Copied from Garmin"), "and aren't offered to anyone else");
    const z = { h: [100, 200, 300, 40, 30, 20, 10], hTop: [149, 166, 173, 185, 190, 196] };
    const m5 = inOwnZones(z, [149, 166, 173, 185, 205], null);
    assert(
      m5.h.join() === "100,200,300,40,60" && m5.hTop.join() === "149,166,173,185",
      "time in zones: limits in common are added up exactly, no trace needed",
    );
    const mx = inOwnZones({ h: [600, 0], hTop: [149] }, [122, 142, 163, 183, 205], {
      step: 30,
      h: [100, 100, 130, 130, 0, 150, 150, 150, 150, 150],
    });
    assert(
      mx.h.length === 5 && Math.abs(mx.h.reduce((a, b) => a + b) - 600) <= 2 && mx.h[2] > mx.h[0] && mx.h[4] === 0,
      "other limits are counted from the heart rate trace, to the same total",
    );
    assert(
      inOwnZones(z, [122, 142, 163, 183, 205], null) === z && inOwnZones(z, null, null) === z,
      "without a trace, or a model, Intervals.icu's zones stay",
    );
  }
  await post("/watts-next/settings/pace", { runby: "pace" });
  globalThis.fetch = saveFetch;
  store.delete("watts:athlete");
}
// --- Workers AI daily allowance in Settings (aiusage.js) ---
{
  const { workersAIUsage, usageCard, untilReset } = await import("../src/watts/coach/aiusage.js");
  const now = new Date("2026-12-03T08:27:00Z");
  assert(
    (await workersAIUsage({}, now)).off && usageCard({ off: true, limit: 10000 }).includes("CF_API_TOKEN"),
    "without a token, the card says which secret to add",
  );
  const saveFetch = globalThis.fetch;
  const seen = [];
  globalThis.fetch = async (url, init = {}) => {
    seen.push({ url: String(url), init });
    if (String(url).endsWith("/accounts?per_page=5"))
      return Response.json({ result: [{ id: "0123456789abcdef0123456789abcdef" }] });
    if (String(url).endsWith("/graphql")) {
      if (init.headers.authorization !== "Bearer good") return new Response("{}", { status: 403 });
      return Response.json({
        data: {
          viewer: {
            accounts: [
              {
                aiInferenceAdaptiveGroups: [
                  { sum: { totalNeurons: 2400.4 }, dimensions: { modelId: "@cf/google/gemma-4-26b-a4b-it" } },
                  { sum: { totalNeurons: 840 }, dimensions: { modelId: "@cf/zai-org/glm-4.7-flash" } },
                ],
              },
            ],
          },
        },
      });
    }
    return new Response("?", { status: 404 });
  };
  const u = await workersAIUsage({ CF_API_TOKEN: "good" }, now);
  const q = JSON.parse(seen.find((c) => c.url.endsWith("/graphql")).init.body);
  assert(
    Math.round(u.used) === 3240 && u.limit === 10000 && u.byModel[0].model === "gemma-4-26b-a4b-it",
    "today's neurons are summed per model",
  );
  assert(
    q.query.includes('accountTag:"0123456789abcdef0123456789abcdef"') &&
      q.query.includes('datetime_geq:"2026-12-03T00:00:00.000Z"') &&
      q.query.includes("aiInferenceAdaptiveGroups"),
    "it asks for today's Workers AI use since 00:00 UTC on the token's account",
  );
  const card = usageCard(u, { now });
  assert(
    card.includes("3,240 <span>of 10,000 neurons") &&
      card.includes("width:32.4%") &&
      card.includes("Resets in 15 h 33 min"),
    "the card shows used, the bar and when it resets",
  );
  assert(
    usageCard({ used: 8500, limit: 10000, byModel: [] }, { now }).includes("quota high") &&
      usageCard({ used: 100, limit: 10000, byModel: [] }, { paused: true, now }).includes("quota full"),
    "nearly used up and paused show as such",
  );
  assert(
    (
      await workersAIUsage({ CF_API_TOKEN: "bad", CF_ACCOUNT_ID: "0123456789abcdef0123456789abcdef" }, now)
    ).error.includes("Account Analytics"),
    "a refused token says which permission it needs",
  );
  assert(untilReset(new Date("2026-12-03T23:59:30Z")) === "1 min", "reset time rounds up");
  globalThis.fetch = saveFetch;
}
{
  // Garmin-style readiness and the Readiness page (garminready.js, readypage.js). What Garmin sends becomes this
  // snapshot in garminsent.ts (test-garmin.mjs).
  const fromSnapshot = (snapshot, checkin = null) => readiness([], null, checkin, { date: snapshot.date, snapshot });
  const { readinessPage, miniStats } = await import("../src/watts/readiness/readypage.js");
  const T = "2026-12-04",
    back = (k) => addDays0(T, -k);
  const night = (d, score, h) => ({
    d,
    score,
    quality: null,
    deep: 100,
    light: h * 60 - 200,
    rem: 100,
    awake: 4,
    secs: h * 3600,
    need: null,
  });
  const snap = {
    date: T,
    at: "2026-12-04T05:30:00Z",
    sleep: { ...night(T, 88, 8), lastNight: true, nights: [night(back(1), 80, 7.5), night(T, 88, 8)] },
    bb: {
      start: Date.parse("2026-12-03T07:30:00Z"),
      points: Array.from({ length: 49 }, (_, i) => [i * 30, i < 28 ? 80 - i * 2 : 24 + (i - 28) * 3]),
      now: 84,
      high: 88,
      low: 24,
      overnight: 60,
      sleep: [960, 1440],
      ev: [],
      acts: [[660, 717]],
      edge: false,
    },
    hrv: {
      d: T,
      last: 72,
      week: 65,
      lo: 62,
      hi: 78,
      status: null,
      nights: [
        [back(1), 60, 64],
        [T, 72, 65],
      ],
    },
    rhr: {
      d: T,
      now: 58,
      norm: 51,
      days: Array.from({ length: 12 }, (_, i) => [back(11 - i), i === 11 ? 58 : 50 + (i % 3), 51]),
    },
    stress: {
      days: [
        [back(2), 30, 30],
        [back(1), 12, 21],
        [T, 9, 17],
      ],
      roll: 17,
    },
    vo2: {
      bike: 44,
      run: null,
      trend: [
        [back(20), 43],
        [back(2), 44],
      ],
    },
    form: { d: T, now: -5, ctl: 40, atl: 45, days: Array.from({ length: 28 }, (_, i) => [back(27 - i), -5]) },
  };
  {
    // Events with their charge or drain are drawn when a snapshot has them.
    const s2 = {
      ...snap,
      bb: {
        ...snap.bb,
        points: [
          [0, 80],
          [300, 60],
          [900, 30],
          [1020, 28],
          [1440, 90],
        ],
        ev: [
          ["stress", 240, 300, -7],
          ["sleep", 990, 1440, 62],
        ],
      },
    };
    const pg = await (
      await readinessPage(
        { base: "/watts-next", athlete: null, env },
        { readiness: { date: T, score: 70, band: "go", reasons: [], source: "garmin" } },
        s2,
        T,
      )
    ).text();
    assert(
      pg.includes('class="stressband"') &&
        pg.includes("Sleep +62") &&
        pg.includes("−7") &&
        pg.includes('class="bbline"') &&
        !pg.includes("bbdot"),
      "the Body Battery chart shades the events, labels them and is a line without dots",
    );
  }
  {
    // Body Battery's curve: stairs evened out, first and last as sent, far-apart readings untouched, no overshoot.
    const { smoothCurve } = await import("../src/watts/readiness/readypage.tsx");
    const ends = (pts) =>
      smoothCurve(
        pts,
        (m) => m,
        (v) => v,
      )
        .split(" C")
        .map((c) => c.split(" ").at(-1).split(",").map(Number));
    const stairs = [50, 50, 49, 49, 48, 48, 47, 47, 46, 46].map((v, i) => [i * 15, v]),
      out = ends(stairs);
    assert(
      out[0][1] === 50 &&
        out.at(-1)[1] === 46 &&
        out.every((p, i) => !i || p[1] < out[i - 1][1] + 0.001) &&
        out.slice(3, 7).every((p, i, a) => !i || a[i - 1][1] - p[1] > 0.3),
      "small stairs in Body Battery become a slope",
    );
    assert(
      ends([
        [0, 80],
        [300, 60],
        [900, 90],
      ])
        .map((p) => p[1])
        .join() === "80,60,90",
      "Body Battery readings hours apart keep their levels",
    );
    const ys = smoothCurve(
      [
        [0, 80],
        [300, 60],
        [900, 60],
        [1000, 90],
      ],
      (m) => m,
      (v) => v,
    )
      .match(/,[\d.]+/g)
      .map((v) => +v.slice(1));
    assert(Math.min(...ys) === 60 && Math.max(...ys) === 90, "the Body Battery curve never goes past the readings");
    assert(
      smoothCurve(
        [[0, 40]],
        (m) => m,
        (v) => v,
      ) === "0,40",
      "one Body Battery reading is no error",
    );
  }
  {
    // Thresholds saved to Intervals.icu (thresholds.ts), from Settings.
    const { applyThresholds } = await import("../src/watts/workouts/thresholds.js");
    const saveF = globalThis.fetch,
      puts = [];
    const settings = [
      { id: 1, types: ["Ride"], ftp: 230, lthr: 186 },
      { id: 2, types: ["Run"], lthr: 186 },
      { id: 3, types: ["Swim"], lthr: 170 },
    ];
    globalThis.fetch = async (url, init = {}) => {
      if (String(url).endsWith("/athlete/0/sport-settings")) return Response.json(settings);
      const m = String(url).match(/sport-settings\/(\d+)$/);
      if (m && init.method === "PUT") {
        puts.push([+m[1], JSON.parse(init.body)]);
        return Response.json({});
      }
      return saveF(url, init);
    };
    assert(
      (await applyThresholds("k", { ftp: 221, lthr: 188 })) === "both" &&
        JSON.stringify(puts) ===
          JSON.stringify([
            [1, { ftp: 221 }],
            [1, { lthr: 188 }],
            [2, { lthr: 188 }],
          ]),
      "update writes the ride FTP and every sport's LTHR that matched the ride's",
    );
    globalThis.fetch = async (url, init = {}) =>
      init.method === "PUT"
        ? new Response("forbidden", { status: 403 })
        : String(url).endsWith("/sport-settings")
          ? Response.json(settings)
          : saveF(url, init);
    let err = null;
    await applyThresholds({ token: "t" }, { ftp: 221 }).catch((e) => (err = e));
    assert(err?.scope, "a sign-in without settings access is told apart");
    globalThis.fetch = saveF;
  }
  {
    const { hrvVerdict } = await import("../src/watts/readiness/hrv.js");
    const v = (x) => hrvVerdict({ ...snap.hrv, ...x });
    assert(
      v({}).text === "normal" &&
        v({}).tone === "good" &&
        v({ last: 50 }).tone === "bad" &&
        v({ week: 58 }).tone === "bad" &&
        v({ last: 90 }).tone === "" &&
        v({ lo: null, hi: null }) === null,
      "HRV against the usual range: the night, then the week; too few nights say nothing",
    );
  }
  // Readiness from the snapshot.
  const gr = fromSnapshot(snap);
  assert(
    gr && gr.score >= 50 && gr.score <= 100 && gr.detail.parts.sleep > 70,
    "Garmin-style readiness with its reasons",
  );
  assert(
    fromSnapshot(snap, { feel: 1 }).score < gr.score - 20 &&
      fromSnapshot(snap, { feel: 4, sick: true }).band === "rest",
    "a check-in moves it; sick means rest",
  );
  assert(
    fromSnapshot({ ...snap, sleep: null, hrv: null }).detail.confidence === "low",
    "without sleep and HRV the same score has limited confidence",
  );
  const poor = fromSnapshot({
    ...snap,
    sleep: { ...snap.sleep, score: 40, nights: [{ score: 45 }, { score: 40 }] },
    hrv: { ...snap.hrv, last: 38, week: 42 },
    form: { ctl: 40, atl: 74 },
  });
  assert(
    poor.band !== "go" && poor.reasons.some((x) => x.text === "high training load" && x.delta < 0),
    "bad sleep, low HRV and a very tired form lower it: " + poor.score,
  );
  const withForm = (now) => fromSnapshot({ ...snap, form: { ctl: 40, atl: 40 - now } }),
    at = [-35, -25, -10, 10].map((f) => withForm(f).score);
  assert(
    at[0] < at[1] && at[1] < at[2] && at[2] < at[3] && !withForm(-10).reasons.some((x) => /form/.test(x.text)),
    "form counts, and is only named when it's far from ordinary: " + at.join(),
  );
  {
    // The owner's morning of 2026-12-28: HRV 28 against a 53-95 baseline, while Garmin's status (the 7-day average) stayed balanced.
    const { hrvVerdict } = await import("../src/watts/readiness/hrv.js");
    const D = "2026-12-28",
      hrv = {
        d: D,
        last: 28,
        week: 57,
        lo: 53,
        hi: 95,
        status: "BALANCED",
        nights: [
          ["2026-12-27", 66, 64],
          [D, 28, 57],
        ],
      };
    const sleep = {
      d: D,
      lastNight: true,
      score: 64,
      secs: 25620,
      deep: 56,
      light: 248,
      rem: 123,
      awake: 0,
      nights: [
        { d: "2026-12-26", score: 74 },
        { d: "2026-12-27", score: 83 },
        { d: D, score: 64 },
      ],
    };
    const full = { high: 32, now: 32, points: [] },
      part = { high: null, now: 10, points: [] };
    const m = {
      date: D,
      at: "2026-12-28T07:36:00Z",
      hrv,
      sleep,
      bb: full,
      form: { d: D, now: 3, days: [] },
      stress: { roll: 48, days: [] },
    };
    const r = fromSnapshot(m),
      texts = r.reasons.map((x) => (x.delta < 0 ? "-" : "+") + x.text);
    assert(
      r.band !== "go" && r.score <= 64,
      "a night far below the HRV baseline eases the day although the week is balanced: " + r.score,
    );
    assert(
      texts.includes("-HRV 28 ms, below your baseline") &&
        texts.includes("-sleep score 64") &&
        texts.includes("-Body Battery only reached 32"),
      "and each weak signal is named: " + texts.join("; "),
    );
    assert(
      !fromSnapshot({ ...m, bb: part }).reasons.some((x) => /Body Battery/.test(x.text)),
      "a Body Battery still syncing isn't a reason",
    );
    const tiles = Object.fromEntries(miniStats(m).map((x) => [x.id, x.t]));
    const stressDot = (roll) => miniStats({ ...m, stress: { ...m.stress, roll } }).find((x) => x.id === "stress").t;
    assert(
      tiles.stress === "bad" && stressDot(36) === "bad" && stressDot(35) === "" && stressDot(20) === "good",
      "stress that counts against readiness has the orange dot, as its reason says",
    );
    assert(tiles.hrv === "bad" && tiles.sleep === "bad", "both get a red dot");
    assert(
      hrvVerdict({ ...hrv, last: 60, status: "UNBALANCED" }).text === "7-day average unbalanced" &&
        hrvVerdict({ ...hrv, last: 99 }).tone === "" &&
        hrvVerdict({ ...hrv, last: 60 }).tone === "good",
      "a normal night doesn't hide a low week; above the baseline is neither good nor bad",
    );
    const low = fromSnapshot({ ...m, hrv: { ...hrv, last: 60, week: 45 } }).score,
      fine = fromSnapshot({ ...m, hrv: { ...hrv, last: 60 } }).score;
    assert(low < fine && r.score < fine, "the worse of last night and the week counts");
  }
  {
    // Last night's watch data (night.ts): holes in the heart-rate record, never the length of the night.
    const { nightGap, nightText, nightIgnored, dropNight, setNight, nightChoice } =
      await import("../src/watts/readiness/night.js");
    const day0 = Date.parse("2026-12-10T22:00:00Z"); // 00:00 local (UTC+2) on the 11th
    const rec = (pts) => ({ start: day0, off: 2 * 36e5, times: pts.map((x) => x[0]) });
    const every2 = (fromMin, toMin, bpm = 55) =>
      Array.from({ length: Math.floor((toMin - fromMin) / 2) + 1 }, (_, i) => [day0 + (fromMin + i * 2) * 60e3, bpm]);
    const morning = day0 + 9 * 36e5,
      later = [[day0 + 8.5 * 36e5, 60]];
    // 2026-12-24: still asleep at 7, the watch last synced at 00:06. That's no dead watch: wait for it, until noon.
    const unsynced = rec(every2(0, 4));
    assert(
      nightGap(unsynced, day0 + 7 * 36e5)?.kind === "waiting" &&
        !nightIgnored(null, nightGap(unsynced, day0 + 7 * 36e5)),
      "a watch that hasn't synced the night yet isn't a dead one",
    );
    assert(nightGap(unsynced, day0 + 12 * 36e5)?.kind === "stopped", "nothing by noon: the night is left out");
    // 2026-12-11: the watch died at 01:03 (heart rate from midnight to 01:03, then nothing).
    const died = nightGap(rec([...every2(0, 63, 70), ...later]), morning);
    assert(
      died?.kind === "stopped" &&
        died.from === "01:02" &&
        nightText(died) === "No heart rate from your watch after 01:02." &&
        nightIgnored(null, died),
      "a watch that stopped at 01:03 leaves last night out by itself",
    );
    // A real short night: up until 03:30, asleep until 05:45, watch on all along. It counts.
    assert(nightGap(rec(every2(0, 9 * 60)), morning) === null, "a short night with the watch on is a real night");
    // Asleep 22:00-03:00, up for an early flight, watch off from 03:30: the night was over before the hole.
    assert(
      nightGap(rec(every2(0, 210)), morning, day0 + 3 * 36e5) === null,
      "taking the watch off after waking isn't a dead watch",
    );
    assert(
      nightGap(rec([...every2(0, 210), ...later]), morning)?.kind === "stopped",
      "without a sleep end the same hole counts",
    );
    // Off from midnight to 02:30, then on: unclear, so the card asks.
    const gap = nightGap(rec(every2(150, 9 * 60)), morning);
    assert(
      gap?.kind === "gap" &&
        gap.from === null &&
        gap.to === "02:30" &&
        !nightIgnored(null, gap) &&
        nightText(gap) === "Your watch recorded nothing until 02:30.",
      "a hole in the middle of the night only asks",
    );
    assert(
      nightGap(rec(later), morning)?.kind === "stopped" &&
        nightText(nightGap(rec(later), morning)) === "No heart rate from your watch last night.",
      "no heart rate at all overnight",
    );
    assert(nightGap(rec(every2(0, 30)), day0 + 90 * 60e3) === null, "too early in the night to tell");
    assert(
      nightIgnored(false, died) === false && nightIgnored(true, null) === true,
      "the rider's choice wins either way",
    );
    const p = {};
    setNight(p, "2026-12-11", true);
    assert(
      nightChoice(p, "2026-12-11") === true && nightChoice(p, "2026-12-12") === null,
      "the choice is for that day only",
    );
    // Left out: resting HR, HRV and sleep don't count, good or bad.
    const norm = Array.from({ length: 24 }, (_, i) => ({
      id: new Date(Date.parse("2026-11-17") + i * 864e5).toISOString().slice(0, 10),
      restingHR: 57,
      hrv: 60,
    }));
    const today = { id: "2026-12-11", restingHR: 68, hrv: 40, sleepSecs: 3600, ctl: 23, atl: 30 };
    const bad = readiness([...norm, { ...today }]);
    const left = readiness([...norm, dropNight({ ...today })]);
    assert(
      bad.reasons.some((x) => /resting HR 68/.test(x.text)) &&
        !left.reasons.some((x) => /resting HR|HRV|sleep/.test(x.text)) &&
        left.score > bad.score + 30,
      "a night left out no longer lowers readiness",
    );
    const skip = fromSnapshot({ date: snap.date, form: snap.form, stress: snap.stress });
    assert(
      skip && !skip.reasons.some((x) => /sleep score|HRV|Body Battery/.test(x.text)),
      "Garmin-style readiness without last night still works from form and stress",
    );
  }
  // The page.
  {
    // Today's compact grid: always six cells in the same order; a missing or old stat keeps its cell with a dash.
    const all = miniStats(snap);
    assert(
      all.map((x) => x.id).join() === "sleep,hrv,rhr,stress,slept,form",
      "the compact grid has six cells, the rider's order first",
    );
    const gaps = miniStats({ ...snap, sleep: null, rhr: { ...snap.rhr, d: "2026-01-01" } });
    assert(
      gaps.length === 6 && gaps[0].v === "–" && gaps[4].v === "–" && gaps[2].v === "–" && gaps[1].v !== "–",
      "no sleep, or an old resting HR, shows a dash in its cell",
    );
    assert(miniStats({ date: T }).length === 0, "with nothing at all there's no grid");
  }
  const page = await (
    await readinessPage(
      { base: "/watts-next", env, athlete: { ftp: 250, timezone: "Europe/Vilnius" } },
      { readiness: { date: T, score: gr.score, band: gr.band, reasons: gr.reasons, source: "garmin" } },
      snap,
      T,
    )
  ).text();
  assert(
    [
      'id="bb"',
      'id="sleep"',
      'id="hrv"',
      'id="rhr"',
      'id="stress"',
      'id="form"',
      "Take it easier",
      "Slept well, HRV normal.",
      "+7 on your 51",
      'class="hov"',
    ].every((x) => page.includes(x)),
    "the Readiness page has every section and hover charts",
  );
  assert(
    !/id="(status|recovery|load)"|different FTP|recovery time|acute load/i.test(page),
    "nothing Garmin doesn't send a connected app",
  );
  assert(
    (page.match(/<details class="mrow"/g) || []).length === 6 && page.includes('id="sleep-debt"'),
    "each metric opens its details, including sleep debt",
  );
  {
    const { render: rr } = await import("../src/jsx.js");
    const { Numbers } = await import("../src/watts/progress/progresspage.js");
    const ts = rr(Numbers({ snap }));
    assert(
      ts.includes("VO2max") && ts.includes("44") && !/Training status|Recovery|LTHR/.test(ts),
      "Progress has Garmin's VO2max",
    );
  }
  {
    const night = { ignored: true, choice: null, auto: { kind: "stopped", from: "01:02", to: null } };
    const np = await (
      await readinessPage(
        { base: "/watts-next", athlete: null, env },
        { readiness: { date: T, score: 80, band: "go", reasons: [], source: "garmin", night } },
        snap,
        T,
      )
    ).text();
    assert(
      np.includes("No heart rate from your watch after 01:02. Last night is left out of readiness.") &&
        np.includes(">Count it<") &&
        np.includes('name="back" value="readiness"'),
      "the Readiness page has the watch-data row, coming back to itself",
    );
  }
  {
    // Missing nights stay gaps: a real date axis, lines broken across them, Garmin's "NONE" HRV status isn't a status.
    const { hrvStatus } = await import("../src/watts/readiness/hrv.js");
    assert(
      hrvStatus({ status: "NONE" }) === "" && hrvStatus({ status: "BALANCED" }) === "balanced",
      "Garmin's NONE HRV status counts as no status",
    );
    const d = (k) => addDays0(T, -k);
    const hrv = {
      d: T,
      last: 81,
      week: null,
      lo: 51,
      hi: 92,
      status: "NONE",
      nights: [
        [d(27), 70, 65],
        [d(26), 72, 66],
        [d(25), 69, 67],
        [d(2), 75, null],
        [d(1), 78, null],
        [T, 81, null],
      ],
    };
    const gs = { ...snap, hrv, sleep: { ...snap.sleep, nights: snap.sleep.nights.slice(-1) } };
    const gp = await (await readinessPage({ base: "/watts-next", athlete: null, env }, null, gs, T)).text();
    const sec = gp.slice(gp.indexOf('id="hrv"'), gp.indexOf('id="rhr"'));
    const cxs = [...sec.matchAll(/<path d="M([\d.]+),[\d.]+h0" class="cdot(?: now)?"/g)].map((m) => +m[1]);
    assert(
      cxs.length === 6 && cxs[3] - cxs[2] > 10 * (cxs[1] - cxs[0]),
      "HRV dots sit on their dates, so 3 weeks without nights show as a gap",
    );
    assert(
      sec.includes("Normal") && !sec.includes("None"),
      "without a status from Garmin, HRV goes by the usual range",
    );
    assert(
      gr.reasons.every((r) => !/none/i.test(r)) && !fromSnapshot(gs).reasons.some((r) => /, none/.test(r.text || r)),
      "readiness never says HRV is 'none'",
    );
    const sl = gp.slice(gp.indexOf('id="sleep"'), gp.indexOf('id="hrv"'));
    assert(
      sl.includes("Last 7 nights") &&
        (sl.slice(sl.indexOf('class="chx days"')).match(/<span>[A-Z][a-z]</g) || []).length === 7 &&
        (sl.match(/class="f-deep"/g) || []).length === 1,
      "sleep always shows 7 night slots, empty where there's no night",
    );
    // The scores are a line of their own, so a long night with a low score stands low.
    const { sleepWeek } = await import("../src/watts/readiness/readypage.tsx");
    const n = (k, hours, score) => ({ d: d(k), deep: 60, light: hours * 60 - 120, rem: 60, awake: 0, score });
    const wk = sleepWeek([n(6, 7, 90), n(5, 9, 60), n(1, 7, 75), n(0, 7, null)], T),
      top = Math.max(...wk.nights.flatMap((x) => x.parts.map((p) => p.to)));
    assert(
      wk.scores.map((s) => s.zone).join() === "3,5,4" &&
        wk.scores[1].y < wk.scores[2].y &&
        wk.scores[2].y < wk.scores[0].y &&
        wk.scores.every((s) => s.y > top && s.y < 0.93),
      "sleep scores: higher is better whatever the hours, always above the bars",
    );
    assert(
      wk.curves.map((c) => c.length).join() === "2,1" && !sleepWeek([n(0, 7, null)], T).scores.length,
      "the score line breaks across missing nights, and isn't there without scores",
    );
  }
  const empty = await (await readinessPage({ base: "/watts-next", athlete: null, env }, null, null, T)).text();
  assert(empty.includes("No sleep, HRV or resting heart rate comes in yet"), "without any data the page says so");
  // Training effect per activity, kept per day while riders used Garmin keys: still shown on those days.
  const { getTE, teFor } = await import("../src/watts/garmin/garminready.js");
  const { teLine, DoneWorkout: DW } = await import("../src/watts/ui/cards.js");
  const { render: rnd2 } = await import("../src/jsx.js");
  const rideSummary = (s, te) => rnd2(DW({ s, te, trace: null }));
  const scoped = { ...env, USERS: { ...USERS } };
  store.set(
    "watts:te:2026-12-03",
    JSON.stringify([
      {
        id: 1,
        name: "Tempo 3×10",
        type: "virtual_ride",
        startLocal: "2026-12-03 18:30:00",
        load: 150,
        te: 4,
        ate: 0,
        label: "LACTATE_THRESHOLD",
      },
    ]),
  );
  const te3 = await getTE(D1.wrap(env), "2026-12-03");
  assert(
    te3[0].te === 4 && (await getTE(D1.wrap(env), "2027-01-01")) === null,
    "a past day's training effect is still there, new days don't look for one",
  );
  assert(
    teFor(te3, { start: "2026-12-03T18:34:00" })?.id === 1 &&
      teFor(te3, { start: "2026-12-03T07:00:00" }) === null &&
      teFor(te3, { name: "Tempo 3×10" })?.id === 1 &&
      teFor(te3, { sport: "ride" })?.id === 1 &&
      teFor(te3, { sport: "run" }) === null,
    "activities match by start time, else name, else the day's biggest ride",
  );
  const line = teLine({ te: 3.4, ate: 2.8, label: "TEMPO", load: 166.3, teMsg: "IMPROVING_AEROBIC_FITNESS_2" });
  assert(
    line.includes("3.4") &&
      line.includes("2.8") &&
      line.includes("Tempo") &&
      line.includes("load 166") &&
      line.includes("Improving aerobic fitness") &&
      line.includes("width:68%"),
    "the training effect line: both effects, label, load and Garmin's message",
  );
  assert(teLine(null) === "" && teLine({ load: 5 }) === "", "nothing without a training effect");
  assert(
    rideSummary(
      { actual: { load: 60, time: 3400, ride: { name: "Tempo 3×10", start: "2026-12-03T18:30:00" } } },
      te3,
    ).includes("Garmin training effect"),
    "a done ride shows its training effect",
  );
  assert(
    !rideSummary({ actual: { load: 60, time: 3400, ride: { name: "Tempo 3×10" } } }, null).includes("training effect"),
    "and none without Garmin",
  );
  store.delete("watts:te:2026-12-03");
}
{
  // 2026-12-05: a rest day after Thursday's strength session; the AI wrote "Low form and strength day yesterday".
  const { dropFalseStrength } = await import("../src/watts/coach/aidaily.js");
  const { yesterdayLine } = await import("../src/watts/coach/aicontext.js");
  const { morningForm } = await import("../src/watts/today/daily.js");
  const { syncPlan } = await import("../src/watts/plan/sync.js");
  const p = { strength: [1, 4], lifts: { "2026-12-03": { time: 3900 } }, weeks: [] };
  assert(
    dropFalseStrength("Low form and strength day 2026-12-04.", p, "2026-12-05") === "Low form.",
    "a made-up strength day is dropped from a reason",
  );
  assert(
    dropFalseStrength("Keep it easy after the strength day yesterday. Ride at 65%.", p, "2026-12-05") ===
      "Ride at 65%.",
    "and from the note",
  );
  assert(
    dropFalseStrength("Strength on 2026-12-03 still in the legs.", p, "2026-12-05") ===
      "Strength on 2026-12-03 still in the legs.",
    "a real strength day stays",
  );
  assert(
    dropFalseStrength("Easy after strength yesterday.", p, "2026-12-04") === "Easy after strength yesterday.",
    "the day after Thursday's session may say so",
  );
  const yl = yesterdayLine(p, "2026-12-05");
  assert(
    yl.includes("2026-12-04") && yl.includes("rest day") && yl.includes("NOT a strength day"),
    "the AI is told yesterday was a rest day",
  );
  assert(yesterdayLine(p, "2026-12-04").includes("strength session (65 min)"), "and when it was a strength day");
  // Intervals.icu's record for today counts today's planned workouts; form is worked out from yesterday's.
  const days = [
    { id: "2026-12-04", ctl: 23.75959, atl: 30.214533 },
    { id: "2026-12-05", ctl: 26.26, atl: 43.5 },
  ];
  morningForm(days, [], "2026-12-05");
  assert(Math.round(days[1].ctl - days[1].atl) === -3, "morning form leaves out today's planned rides");
  const d2 = [
    { id: "2026-12-04", ctl: 23.75959, atl: 30.214533 },
    { id: "2026-12-05", ctl: 1, atl: 1 },
  ];
  morningForm(d2, [{ start_date_local: "2026-12-05T08:00:00", icu_training_load: 88 }], "2026-12-05");
  assert(Math.round(d2[1].atl) === 38 && Math.round(d2[1].ctl) === 25, "and counts what was done today");
  // A calendar workout sent with another credential gets a twin instead of being replaced: the old one is deleted.
  const saveFetch = globalThis.fetch;
  const deleted = [];
  globalThis.fetch = async (url, init = {}) => {
    if (init.method === "DELETE") {
      deleted.push(String(url).split("/").pop());
      return new Response("");
    }
    if (String(url).includes("/events/bulk"))
      return Response.json(JSON.parse(init.body).map((e, i) => ({ id: 900 + i, external_id: e.external_id })));
    return saveFetch(url, init);
  };
  const sp = {
    weeks: [
      {
        start: "2026-11-30",
        sessions: [
          { date: "2026-12-05", workoutId: WORKOUTS[0].id, status: "planned", role: "endurance", eventId: 161516545 },
          {
            date: "2026-12-06",
            workoutId: WORKOUTS[0].id,
            status: "planned",
            role: "endurance",
            eventId: 900 + 1,
            synced: "x",
          },
        ],
      },
    ],
  };
  await syncPlan("key", sp, "2026-12-05");
  assert(
    deleted.length === 1 && deleted[0] === "161516545" && sp.weeks[0].sessions[0].eventId === 900,
    "the replaced twin is deleted from the calendar",
  );
  // Rides with cadence steps that were sent before cadence went into the text are sent once more; others aren't.
  const sent = [];
  globalThis.fetch = async (url, init = {}) => {
    if (String(url).includes("/events/bulk")) {
      const b = JSON.parse(init.body);
      sent.push(...b);
      return Response.json(b.map((e, i) => ({ id: 950 + i, external_id: e.external_id })));
    }
    return new Response("");
  };
  const cp = {
    weeks: [
      {
        start: "2026-12-07",
        sessions: [
          {
            date: "2026-12-08",
            workoutId: "end-60-lowcad",
            status: "planned",
            role: "endurance",
            eventId: 1,
            synced: "end-60-lowcad",
          },
          {
            date: "2026-12-09",
            workoutId: "rec-30",
            status: "planned",
            role: "recovery",
            eventId: 2,
            synced: "rec-30",
          },
        ],
      },
    ],
  };
  await syncPlan("key", cp, "2026-12-08");
  assert(
    sent.length === 1 &&
      sent[0].description.includes("60-65rpm") &&
      cp.weeks[0].sessions[0].synced === "end-60-lowcad+rpm",
    "a cadence ride sent before is sent again with rpm",
  );
  sent.length = 0;
  await syncPlan("key", cp, "2026-12-08");
  assert(sent.length === 0, "and only once");
  globalThis.fetch = saveFetch;
}

// ---------- sharing a finished workout ----------
{
  const w = WORKOUTS.find((x) => x.sport !== "run" && x.duration >= 3600);
  const d = "2026-12-01";
  const p = {
    weeks: [
      {
        start: "2026-11-30",
        sessions: [
          {
            date: d,
            workoutId: w.id,
            status: "done",
            role: "key",
            actual: { time: 7020, load: 88, score: 9.4, ride: { dist: 57.7, avg: 144, np: 160, hr: 140 } },
          },
        ],
      },
    ],
    extras: {
      [d]: [
        { id: "i77", kind: "ride", name: "Commute", commute: true, time: 1500, dist: 8200, hr: 120, load: 12 },
        { id: "i78", kind: "run", name: "Treadmill", time: 1800, dist: 5000, hr: 150, load: 30 },
        { id: "i79", kind: "gym", time: 3000 },
      ],
    },
  };
  const trace = { step: 30, ftp: 250, w: Array.from({ length: 234 }, (_, i) => (i % 40 < 20 ? 280 : 150)), h: [] };
  const c = shareCard(p, d, trace, null);
  assert(c.title === w.name && c.kicker === "Ride · Tue 1 Dec", "share card: the workout's name and day");
  assert(
    JSON.stringify(c.stats.filter((x) => x[2]).map((x) => x.slice(0, 2))) ===
      JSON.stringify([
        ["Time", "1:57"],
        ["Distance", "57.7 km"],
        ["Avg power", "144 W"],
        ["Load", "88 TSS"],
      ]),
    "time, distance, power and load on the card to start with",
  );
  assert(
    c.stats.map((x) => x[0]).join() === "Time,Distance,Avg power,Load,NP,Heart rate,Speed,Workout score",
    "NP, heart rate, speed and the score to add",
  );
  const power = shareBars(trace);
  assert(
    power.graph === "power" &&
      power.bars.length === 48 &&
      power.bars.every((b) => b > 0 && b <= 1) &&
      power.zones.includes(4) &&
      power.zones.includes(2),
    "unstructured rides keep 48 bars of recorded power",
  );
  assert(c.graph === "plan", "a finished structured ride shows the plan alongside actual stats");
  const intervals = shareBars(
    trace,
    WORKOUTS.find((x) => x.id === "an-tabata-3"),
  );
  assert(
    intervals.zones.join("").match(/6+/g)?.join() === "66666666,66666666,66666666" &&
      intervals.zones.filter((z) => z === 5).length === 3,
    "three openers and three sets of eight red efforts",
  );
  const steady = shareBars(
    trace,
    WORKOUTS.find((x) => x.id === "end-60"),
  );
  assert(
    steady.bars.length === 60 &&
      steady.bars.slice(10, 55).every((v) => v === 68 / 110) &&
      steady.zones.slice(10, 55).every((z) => z === 2),
    "45 minutes of blue endurance between the ramps",
  );
  assert(
    steady.bars[0] < steady.bars[9] && steady.bars[55] > steady.bars[59],
    "warm-up and cool-down slope in opposite directions",
  );
  const noTrace = shareCard(p, d, null, null);
  assert(noTrace.graph === "plan" && noTrace.bars.length > 0, "no ride data: the planned workout's shape");
  const ride = shareCard(p, d, null, { i77: { step: 30, h: [110, 0, 125, 130] } }, "i77");
  assert(
    ride.kicker.startsWith("Commute") &&
      ride.stats
        .filter((x) => x[2])
        .map((x) => x[0])
        .join() === "Time,Distance,Speed,Load" &&
      ride.stats[4][0] === "Heart rate" &&
      ride.graph === "hr" &&
      ride.bars.length === 3 &&
      ride.bars.every((b) => b > 0),
    "an extra ride: speed and heart rate, pauses left out of the bars",
  );
  const run = shareCard(p, d, null, null, "i78");
  assert(run.sport === "run" && run.stats[2][1] === "6:00 /km" && run.file.endsWith("-run"), "an unplanned run: pace");
  const gym = shareCard(p, d, null, { i79: { step: 30, h: [100, 120, 140, 110] } }, "i79");
  assert(
    gym.sport === "session" &&
      gym.kicker.startsWith("Strength · ") &&
      gym.stats.every((x) => !["Distance", "Speed", "Pace"].includes(x[0])) &&
      gym.stats[0][0] === "Time" &&
      gym.graph === "hr",
    "a gym session: time, heart rate and load, heart rate bars",
  );
  assert(
    shareCard(p, d, null, null, "i00") === null && shareCard(p, "2026-12-02", null, null) === null,
    "nothing to share for an unknown activity or an undone day",
  );
  assert(shareBars(null).bars.length === 0, "no bars without any data");
  const html = await sharePage("/watts-next", { ...c, title: "</script><b>x" }, "/watts-next/").text();
  assert(
    !html.includes("</script><b>") &&
      html.includes('id="sharecv"') &&
      html.includes("Copy") &&
      (html.match(/class="chip"/g) || []).length === 8 &&
      (html.match(/aria-pressed="true"/g) || []).length === 4,
    "share page: the data can't close its script tag",
  );
  assert(
    ["dark", "light", "clear", "green"].every(
      (l) => html.includes(`data-v="${l}"`) && new RegExp(`\\b${l}: \\{\\s*bg:`).test(html),
    ),
    "share page: every look has its button and its colours",
  );
  const day = dayPage(
    { base: "/watts-next", ftp: 250, url: new URL("https://x/watts-next/day/" + d) },
    p,
    d,
    "2026-12-02",
  );
  const dh = await day.text();
  assert(
    dh.includes(`href="/watts-next/share/${d}"`) &&
      dh.includes(`href="/watts-next/share/${d}/i77"`) &&
      dh.includes(`href="/watts-next/share/${d}/i78"`) &&
      dh.includes(`href="/watts-next/share/${d}/i79"`) &&
      dh.includes('aria-label="Share this session"'),
    "Share on the done workout, extra rides and runs, and gym sessions",
  );
}
// Plan's "Recent changes": no "today" / "yesterday" (read on later days), and no repeat of the row's own day.
{
  assert(
    changeText({ date: "2026-12-09", text: "Changed 2026-12-09 from Sweet spot 3×10 to Endurance 60." }) ===
      "Changed from Sweet spot 3×10 to Endurance 60.",
    "change log: the row's day isn't repeated",
  );
  assert(
    changeText({ date: "2026-12-06", text: "Missed Easy spin 45 on 2026-12-06." }) === "Missed Easy spin 45.",
    "change log: 'on <day>' dropped",
  );
  assert(
    changeText({ date: "2026-12-06", text: "That ride no longer counts as Easy spin 30." }) ===
      "The ride no longer counts as Easy spin 30.",
    "change log: 'that ride' becomes the day's ride",
  );
  assert(
    changeText({ date: "2026-12-09", text: "Eased today's ride (A) because of high RPE yesterday." }) ===
      "Eased the ride (A) because of high RPE the day before.",
    "change log: no relative days",
  );
  assert(
    changeText({ date: "2026-12-10", text: "Made 2026-12-10 a strength day (took A off the plan)." }) ===
      "Made it a strength day (took A off the plan).",
    "change log: strength day",
  );
  assert(
    changeText({ date: "2026-12-10", text: "A felt harder (RPE 9), so 2026-12-11 is now B (was C)." }).includes(
      "Fri 11 Dec",
    ),
    "change log: other days read as dates",
  );
}
// What the coach knows (brain.ts): facts, dedupe, forget by words, the line the AI reads.
{
  const b = { facts: [] };
  const a = addFact(b, "", "My left knee hurts on long climbs", "you");
  assert(a.fact?.branch === "health", "brain: knee guessed as health");
  assert(
    addFact(b, "gear", "my LEFT knee hurts on long climbs", "coach").fact === a.fact && b.facts.length === 1,
    "brain: same fact not added twice",
  );
  addFact(b, "likes", "Hates long Z2 indoors", "coach");
  assert(guessBranch("Works night shifts") === "life", "brain: work is life");
  const line = brainLine(b);
  assert(
    line.includes("Health: My left knee hurts") && line.includes("Likes: Hates long Z2"),
    "brain: line lists facts by branch",
  );
  assert(brainLine({ facts: [] }) === "", "brain: nothing known, no line");
  assert(
    forgetByText(b, "Left knee hurts on climbs")?.text.includes("knee") && b.facts.length === 1,
    "brain: forget by words",
  );
  assert(forgetByText(b, "something else entirely") === null, "brain: forget needs a match");
  assert(removeFact(b, b.facts[0].id) && b.facts.length === 0, "brain: remove by id");
  const pf = planFacts(
    { goal: { type: "event", name: "Fondo", date: "2027-04-03" }, strength: [1, 4], days: { 2: 60, 6: 120 } },
    { ftp: 250 },
  );
  assert(
    pf.some((f) => f.text === "Cycling plan: Fondo on Sat, 3 Apr 2027") &&
      pf.some((f) => f.text.startsWith("Strength on Mon and Thu")) &&
      pf.some((f) => f.text === "FTP 250 W"),
    "brain: plan facts",
  );
  assert(
    planContext(
      ftpPlan,
      TODAY,
      { ftp: 250 },
      { brain: { facts: [{ id: "x", branch: "health", text: "Sore knee", by: "you", at: "" }] } },
    ).includes("Health: Sore knee"),
    "brain: plan context carries it",
  );
}
{
  // Claude Haiku first in the coach chat when ANTHROPIC_API_KEY is set; background jobs never use it.
  const { aiSteps, stepName } = await import("../src/watts/coach/ai.js");
  const base = { USERS, AI: { run: async () => ({ response: "x" }) }, AI_COOLDOWN_MS: 0, COACH_TIME_SCALE: 0.05 };
  const ids = (job, e) =>
    aiSteps(e, job)
      .map((st) => stepName(st))
      .join(" > ");
  assert(ids("chat", base) === "Gemma 4 > Llama 4 Scout", "no Anthropic key: the chat chain is as before");
  const ek = D1.wrap({ ...base, ANTHROPIC_API_KEY: "sk-test" });
  assert(
    ids("chat", ek) === "Claude Haiku 5.5 > Gemma 4 > Llama 4 Scout",
    "with the key, Claude Haiku 5.5 answers first and the free models stay behind it",
  );
  assert(!ids("background", base).includes("Claude"), "no Anthropic key: background jobs use only the free models");
  assert(
    ids("background", ek) === "Llama 4 Scout > Claude Haiku 5.5 > Gemma 4",
    "with a key, Llama 4 Scout still writes Today's note, the morning review and plan builds; Claude Haiku 5.5 takes over when it fails",
  );
  assert(
    ids("photo", ek).startsWith("Claude Haiku 5.5 > ") && !ids("photo", base).includes("Claude"),
    "fixing a photo's workout asks Claude first",
  );
  const today3 = "2026-11-30";
  const pl = generatePlan(
    parseGoalForm(form({ type: "ftp", level: "intermediate", day2: "60", day4: "60", day6: "90" }), today3),
    today3,
  );
  const fut = allSessions(pl).filter((x) => x.date >= today3 && x.status !== "skipped" && x.type !== "strength");
  const saveFetch = globalThis.fetch;
  const A = { bodies: [], mode: "move", status: 0 };
  globalThis.fetch = async (url, init = {}) => {
    if (!String(url).startsWith("https://api.anthropic.com/")) return saveFetch(url, init);
    const body = JSON.parse(init.body);
    const hd = new Headers(init.headers);
    A.betas = hd.get("anthropic-beta") || "";
    A.bodies.push({ body, key: hd.get("x-api-key") || (hd.get("authorization") || "").replace(/^Bearer /, "") });
    if (A.status)
      return new Response(
        JSON.stringify({ type: "error", error: { type: "invalid_request_error", message: A.msg || "nope" } }),
        { status: A.status, headers: { "content-type": "application/json" } },
      );
    const msg = (content, stop) =>
      Response.json({
        id: "msg_1",
        type: "message",
        role: "assistant",
        model: body.model,
        content,
        stop_reason: stop,
        usage: { input_tokens: 100, output_tokens: 20, cache_read_input_tokens: 2000 },
      });
    const last = body.messages.at(-1);
    if (A.mode === "json") return msg([{ type: "text", text: '```json\n{"ok": 1}\n```' }], "end_turn");
    if (A.mode === "move" && typeof last.content === "string")
      return msg(
        [
          { type: "thinking", thinking: "", signature: "sig" },
          { type: "text", text: "Let me move it." },
          { type: "tool_use", id: "tu_1", name: "move_ride", input: { from: fut[0].date, to: fut[1].date } },
        ],
        "tool_use",
      );
    if (A.mode === "more" && typeof last.content === "string")
      return msg([{ type: "tool_use", id: "tu_3", name: "more_tools", input: { group: "other" } }], "tool_use");
    if (A.mode === "find" && typeof last.content === "string")
      return msg(
        [{ type: "tool_use", id: "tu_2", name: "find_workouts", input: { category: "endurance", sport: "ride" } }],
        "tool_use",
      );
    return msg([{ type: "text", text: "Your week looks good." }], "end_turn");
  };
  let out = await coachChat(ek, JSON.parse(JSON.stringify(pl)), today3, null, [{ role: "user", text: "move my ride" }]);
  const b0 = A.bodies[0];
  assert(
    out.via === "claude" &&
      out.model === "claude-haiku-5-5" &&
      !out.first &&
      out.changes.length === 1 &&
      out.reply.startsWith("Done: "),
    "Claude makes the change with a tool call; the answer lists it",
  );
  assert(
    b0.body.thinking?.type === "adaptive" &&
      b0.body.thinking.block_binding?.prefix_mismatch_behavior === "drop_block" &&
      A.betas?.includes("thinking-binding-controls-2026-08-01"),
    "Claude may drop its earlier thinking when the tools change mid-answer, instead of refusing the request",
  );
  {
    const { mcpTools, moreToolsDecl, groupsFor, runMcpTool } = await import("../src/watts/coach/coachtools.js");
    const { handleRpc } = await import("../src/connector/mcprpc.js");
    const { WRITE_TOOLS } = await import("../src/intervals/writes.js");
    const { joined } = await import("../src/index.js");
    const mcp = { cred: "k", env: joined({}) };
    const listed = async () =>
      (await handleRpc({ id: 1, method: "tools/list" }, {}, { guide: "", coach: "", garmin: false })).result.tools
        .map((t) => t.name)
        .sort();
    const ts = await mcpTools(mcp);
    const pick = (f) =>
      ts
        .filter(f)
        .map((t) => t.name)
        .sort()
        .join();
    assert(
      ts
        .map((t) => t.name)
        .sort()
        .join() === (await listed()).join() && ts.length === 17,
      `the coach has every tool of the MCP (${ts.length})`,
    );
    assert(
      !ts.some((t) => t.group === "other") &&
        [...new Set(ts.map((t) => t.group))].sort().join() === "activities,calendar,library,wellness",
      "today's tools all have a group that fits",
    );
    assert(
      pick((t) => t.group === "calendar") ===
        "add_calendar_entry,create_workout,delete_calendar_entry,delete_workout,list_events,update_calendar_entry,update_workout" &&
        pick((t) => t.group === "library") === "get_workout_library,save_workout_to_library" &&
        pick((t) => t.group === "activities") === "get_activity,list_activities,query_intervals,update_activity",
      "the groups hold the tools they did",
    );
    assert(
      pick((t) => t.write) ===
        "add_calendar_entry,create_workout,delete_calendar_entry,delete_workout,log_wellness,save_workout_to_library,update_activity,update_calendar_entry,update_workout" &&
        pick((t) => t.removes) === "delete_calendar_entry,delete_workout",
      "writes and deletes are read from the MCP's own tool list",
    );
    assert(
      !ts.some((t) => /garmin/.test(t.name)) && !(await mcpTools(null)).length,
      "no Garmin look-ups (today's numbers are in the plan data), none without Intervals.icu",
    );
    // Tools the MCP gets later: there for the coach with nothing changed in Watts Next.
    const added = [
      {
        name: "clear_gear",
        description: "Clear a bike's parts. More.",
        inputSchema: { type: "object", properties: { id: { type: "string" } } },
      },
      {
        name: "get_race_forecast",
        description: "Weather for a race day.",
        inputSchema: { type: "object", properties: {} },
        annotations: { readOnlyHint: true },
      },
      {
        name: "swap_events",
        description: "Swap two calendar events.",
        inputSchema: { type: "object", properties: { event_ids: { type: "array", items: { type: "string" } } } },
      },
    ];
    WRITE_TOOLS.push(...added);
    try {
      const now = await mcpTools(mcp, ["get_race_forecast"]),
        all = await mcpTools(mcp),
        by = (n) => all.find((t) => t.name === n);
      assert(
        by("clear_gear").group === "other" &&
          by("clear_gear").write &&
          by("clear_gear").removes &&
          by("get_race_forecast").group === "other" &&
          !by("get_race_forecast").write &&
          by("swap_events").group === "calendar" &&
          by("swap_events").write,
        "a tool added to the MCP is the coach's too, in a group, known as a read, a change or a delete",
      );
      const more = moreToolsDecl(all);
      assert(
        more.parameters.properties.group.enum.includes("other") &&
          more.description.includes("get_race_forecast: Weather for a race day.") &&
          groupsFor("what's on my calendar", all).join() === "calendar",
        "a tool that fits no group can be loaded with more_tools, which names it",
      );
      assert(!now.some((t) => t.name === "get_race_forecast"), "the coach's own tool wins over one of the same name");
      const evPlan = JSON.parse(JSON.stringify(pl));
      allSessions(evPlan)[0].eventId = 991;
      const own = await runMcpTool(evPlan, by("swap_events"), { event_ids: ["5", 991] }, mcp, "swap them", () => true);
      const unasked = await runMcpTool(evPlan, by("clear_gear"), { id: "5" }, mcp, "hello", () => false);
      assert(
        own.error?.includes("plan's own workout") && unasked.error?.includes("didn't ask to remove"),
        "the safeguards cover new tools: the plan's own workouts, and deletes nobody asked for",
      );
      // In the chat itself: the model loads the group, then sees the tool.
      const useKey = `watts:claude-use:${new Date().toISOString().slice(0, 7)}`,
        use = store.get(useKey);
      A.bodies = [];
      A.mode = "more";
      await coachChat(
        ek,
        JSON.parse(JSON.stringify(pl)),
        today3,
        null,
        [{ role: "user", text: "will it rain on race day?" }],
        { mcp },
      );
      store.set(useKey, use); // the month's tokens are counted below
      const names = A.bodies.map((b) => b.body.tools.map((t) => t.name));
      assert(
        names.length === 2 &&
          !names[0].includes("clear_gear") &&
          names[0].includes("more_tools") &&
          names[1].includes("clear_gear") &&
          names[1].includes("get_race_forecast"),
        "the chat offers the new tools once their group is loaded",
      );
      const { cleanReply } = await import("../src/watts/coach/chattools.js");
      assert(
        cleanReply("Fine.\nget_race_forecast(day)", all) === "Fine.",
        "a new tool's name never shows in an answer",
      );
      for (const t of all)
        if (t.name.includes("race_forecast"))
          assert(!t.decl.parameters, "a new tool without arguments is sent without parameters");
    } finally {
      WRITE_TOOLS.splice(-added.length);
      A.mode = "move";
    }
    const bad = [];
    const walk = (x, p) => {
      if (!x || typeof x !== "object") return;
      if (!x.type) bad.push(p);
      if (x.type === "OBJECT" && !Object.keys(x.properties || {}).length) bad.push(p + " empty");
      for (const [k, v] of Object.entries(x.properties || {})) walk(v, p + "." + k);
      if (x.items) walk(x.items, p + "[]");
    };
    for (const { name, decl } of ts) if (decl.parameters) walk(decl.parameters, name);
    assert(
      !bad.length && !ts.find((t) => t.name === "get_athlete").decl.parameters,
      "every connector tool the coach gets has typed fields and no empty objects",
    );
  }
  assert(
    b0.key === "sk-test" &&
      b0.body.model === "claude-haiku-5-5" &&
      b0.body.output_config.effort === "low" &&
      b0.body.cache_control?.type === "ephemeral",
    "the key, model, low effort and conversation caching are sent",
  );
  const use1 = JSON.parse(store.get(`watts:claude-use:${new Date().toISOString().slice(0, 7)}`) || "null");
  assert(
    use1 && use1.msgs === 1 && use1.input === 100 && use1.cacheRead === 2000 && use1.output === 20,
    "the answer's tokens are counted for the month",
  );
  assert(
    b0.body.system[0].cache_control?.type === "ephemeral" &&
      b0.body.system[1].text.startsWith("Plan data:") &&
      !b0.body.system[1].cache_control &&
      b0.body.tools.at(-1).cache_control?.type === "ephemeral" &&
      b0.body.tools.every((t) => t.input_schema.type === "object"),
    "the coach prompt and tools are cached; the plan data comes after the cache mark",
  );
  A.bodies = [];
  A.mode = "find";
  out = await coachChat(ek, JSON.parse(JSON.stringify(pl)), today3, null, [
    { role: "user", text: "find me an endurance ride" },
  ]);
  const tr = A.bodies[1]?.body.messages.at(-1).content[0];
  assert(
    out.via === "claude" &&
      out.reply === "Your week looks good." &&
      tr?.type === "tool_result" &&
      tr.tool_use_id === "tu_2" &&
      A.bodies[1].body.messages.at(-2).role === "assistant",
    "a look-up tool's result goes back to Claude with its id, and Claude answers",
  );
  const use2 = JSON.parse(store.get(`watts:claude-use:${new Date().toISOString().slice(0, 7)}`));
  assert(
    use2.msgs === 2 && use2.input === 300 && use2.output === 60,
    "an answer with two turns adds both turns' tokens, as one more answer",
  );
  A.bodies = [];
  A.mode = "text";
  A.status = 400;
  A.msg = "Your credit balance is too low to access the Anthropic API.";
  out = await coachChat(ek, JSON.parse(JSON.stringify(pl)), today3, null, [{ role: "user", text: "hi" }]);
  assert(
    out.via !== "claude" &&
      stepName(out.first) === "Claude Haiku 5.5" &&
      out.firstWhy === "Claude's API credit has run out",
    "no credit left: a free model answers and says why",
  );
  A.status = 401;
  A.msg = "invalid x-api-key";
  out = await coachChat(ek, JSON.parse(JSON.stringify(pl)), today3, null, [{ role: "user", text: "hi" }]);
  assert(out.via !== "claude" && out.firstWhy === "Claude's API key isn't valid", "a wrong key: a free model answers");
  {
    const ec = { ...ek, AI_COOLDOWN_MS: 60000 };
    A.bodies = [];
    await coachChat(ec, JSON.parse(JSON.stringify(pl)), today3, null, [{ role: "user", text: "hi" }]);
    await coachChat(ec, JSON.parse(JSON.stringify(pl)), today3, null, [{ role: "user", text: "hi again" }]);
    assert(
      A.bodies.length === 2 && !String(store.get("watts:ai-cool") || "").includes("claude"),
      "Claude never rests after a failure: every message tries it again",
    );
    store.delete("watts:ai-cool");
    store.delete("watts:ai-cool-why");
  }
  {
    const { whyFailed } = await import("../src/watts/coach/ai.js");
    assert(
      whyFailed(
        "claude",
        { status: 400, message: "Claude: 400 prompt is too long (path: /v1/messages, type: invalid_request_error)" },
        "Claude Haiku 5.5",
      ) === "Claude Haiku 5.5 answered with error 400 (prompt is too long)",
      "a Claude 400 says what was wrong",
    );
  }
  A.status = 0;
  A.bodies = [];
  A.mode = "json";
  const month = `watts:claude-use:${new Date().toISOString().slice(0, 7)}`;
  const before = JSON.parse(store.get(month)).msgs;
  const j = await askJSON(ek, "Answer in JSON.", "Plan my week", 4000);
  assert(
    j.via === "claude" &&
      readJSON(j.text)?.ok === 1 &&
      A.bodies[0].key === "sk-test" &&
      !A.bodies[0].body.tools &&
      A.bodies[0].body.system.length === 1,
    "AI jobs (morning review, plan builds) go to Claude, without tools, when Scout's answer isn't JSON; a fenced JSON answer is read",
  );
  assert(JSON.parse(store.get(month)).msgs === before + 1, "an AI job's Claude tokens count in Claude this month");
  {
    const { runClaude } = await import("../src/watts/coach/claude.js");
    const rc = await runClaude(ek, {
      prompt: "x",
      context: "",
      messages: [{ role: "user", content: "hi" }],
      tools: [],
      timeoutMs: 1500.7,
    }).catch((e) => e);
    assert(!(rc instanceof Error), "a time limit with a fraction still reaches Claude (the SDK wants whole ms)");
  }
  A.mode = "text";
  A.bodies = [];
  const scoutNote = await dailyNote(
    { ...ek, AI: { run: async () => ({ response: "Scout's note." }) } },
    JSON.parse(JSON.stringify(pl)),
    today3,
    null,
  );
  assert(
    scoutNote === "Scout's note." && A.bodies.length === 0,
    "with a key, Llama 4 Scout still writes Today's note and Claude isn't asked",
  );
  const note = await dailyNote(
    {
      ...ek,
      AI: {
        run: async () => {
          throw new Error("5000: upstream error");
        },
      },
      AI_RETRY_MS: 0,
    },
    JSON.parse(JSON.stringify(pl)),
    today3,
    null,
  );
  assert(
    note === "Your week looks good." &&
      A.bodies.length === 1 &&
      A.bodies[0].body.system[0].text.includes("friendly, concise cycling coach"),
    "when Llama 4 Scout fails, Claude writes Today's note",
  );
  A.status = 500;
  A.msg = "overloaded";
  A.bodies = [];
  const j2 = await askJSON(ek, "Answer in JSON.", "Plan my week", 4000).catch((e) => e);
  assert(A.bodies.length === 1 && j2?.via !== "claude", "Claude failing hands the job to the free models");
  A.status = 0;
  {
    const { withClaudeKey, riderEnv: rEnv } = await import("../src/watts/account/rider.js");
    const shared = { ...ek, ANTHROPIC_API_KEY: "sk-owner-secret" };
    const r1 = await withClaudeKey(shared, rEnv(shared, "i77"), "i77", { athleteId: "i77" });
    assert(
      !r1.env.ANTHROPIC_API_KEY && r1.source === null,
      "morning runs: a rider without a key never gets the owner's key",
    );
    const r2 = await withClaudeKey(shared, rEnv(shared, "i77"), "i77", {
      athleteId: "i77",
      anthropicKey: "sk-rider-own",
    });
    assert(
      r2.env.ANTHROPIC_API_KEY === "sk-rider-own" && r2.env.USERS !== shared.USERS,
      "morning runs: a rider's own key, in their own space",
    );
    const r3 = await withClaudeKey(shared, shared, "", {});
    assert(
      r3.env.ANTHROPIC_API_KEY === (store.has("watts:claude-key") ? r3.env.ANTHROPIC_API_KEY : "sk-owner-secret") &&
        r3.source,
      "morning runs: the owner's saved key or secret",
    );
  }
  globalThis.fetch = saveFetch;
}
// Daily suggestions (suggest.ts): riders without a plan get one workout a day.
{
  const D = "2026-12-16"; // a Wednesday
  const act = (d, type, mins, extra = {}) => ({
    type,
    start_date_local: d + "T17:00:00",
    moving_time: mins * 60,
    ...extra,
  });
  const prefs = {
    sport: "both",
    runShare: 40,
    minutes: { 1: 0, 2: 60, 3: 75, 4: 0, 5: 45, 6: 120, 7: 90 },
    level: "intermediate",
  };
  assert(
    isHardActivity({ icu_intensity: 90, moving_time: 3600 }) &&
      !isHardActivity({ icu_intensity: 70, moving_time: 3600 }) &&
      isHardActivity({ moving_time: 3600, icu_training_load: 85 }),
    "suggest: hard sessions by IF or load per hour",
  );
  const r1 = recentFrom(
    [
      act("2026-12-15", "Ride", 60, { icu_intensity: 92 }),
      act("2026-12-12", "Run", 40),
      act(D, "Ride", 18, { commute: true }),
    ],
    D,
  );
  assert(
    r1.hardDays.join() === "2026-12-15" && r1.rides === 1 && r1.runs === 1 && r1.doneToday.length === 1,
    "suggest: recent days read (today apart)",
  );
  assert(
    pickKind(prefs, r1, { band: "go", score: 80 }, null, D).kind === "easy",
    "suggest: easy the day after a hard one",
  );
  const r0 = recentFrom([], D);
  assert(
    pickKind(prefs, r0, { band: "go", score: 80 }, null, D).kind === "hard",
    "suggest: rested and ready: a key session",
  );
  assert(
    pickKind(prefs, r0, { band: "go", score: 80 }, null, "2026-12-17").kind === "rest",
    "suggest: a rest weekday gets no workout",
  );
  assert(pickKind(prefs, r0, { band: "rest", score: 30 }, null, D).kind === "rest", "suggest: low readiness: rest");
  assert(pickKind(prefs, r0, { band: "go", score: 80 }, { sick: true }, D).kind === "rest", "suggest: sick: rest");
  assert(
    pickKind(prefs, r0, { band: "go", score: 80 }, null, "2026-12-19").kind === "long",
    "suggest: the longest day is the long one",
  );
  const rides = recentFrom(
    [1, 2, 3, 4, 5].map((k) => act(`2026-12-1${k}`, "Ride", 60)),
    D,
  );
  assert(
    pickSport(prefs, rides, D).sport === "run" && pickSport({ ...prefs, sport: "ride" }, rides, D).sport === "ride",
    "suggest: a run when runs are below the asked share",
  );
  const runs = recentFrom(
    [1, 2, 3].map((k) => act(`2026-12-1${k}`, "Run", 40)),
    D,
  );
  assert(pickSport(prefs, runs, D).sport === "ride", "suggest: a ride when runs are above it");
  const w = pickWorkout(prefs, "ride", "hard", {}, D);
  assert(
    w && w.duration <= 80 * 60 && ["sweetspot", "threshold", "vo2max", "tempo"].includes(w.cat),
    "suggest: a hard ride that fits the day",
  );
  const w2 = pickWorkout(prefs, "ride", "hard", {}, D, 1);
  assert(w2 && w2.id !== w.id, "suggest: Another gives a different one");
  const wr = pickWorkout(prefs, "run", "easy", {}, D);
  assert(
    wr && wr.sport === "run" && wr.cat === "easy" && wr.duration <= 61 * 60,
    "suggest: easy run, shorter than the ride time",
  );
  const st = { prefs, picks: {} };
  const p1 = suggestToday(st, r0, { band: "go", score: 80 }, null, D);
  assert(
    p1.id && st.picks[D] === p1 && suggestToday(st, r0, { band: "go", score: 80 }, null, D) === p1,
    "suggest: today's pick is kept",
  );
  const p2 = suggestToday(st, r0, { band: "go", score: 80 }, null, D, { easy: true });
  assert(p2.kind === "easy" && p2.id !== p1.id, "suggest: Easy instead");
  // 90 days: rides Tue/Thu/Sat, a run most Sundays, strength on Mondays.
  const hist = [];
  for (let k = 1; k <= 12; k++) {
    const mon = new Date(Date.parse("2026-09-21T12:00:00Z") + k * 7 * 864e5).toISOString().slice(0, 10);
    const at = (n) => new Date(Date.parse(mon + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
    hist.push(
      act(at(1), "Ride", 60, { icu_intensity: k % 2 ? 90 : 70 }),
      act(at(3), "VirtualRide", 60),
      act(at(5), "Ride", 150),
      act(at(6), "Run", 45),
      act(at(0), "WeightTraining", 50),
    );
  }
  const h = historyScan(hist, D);
  assert(
    h &&
      h.minutes[2] === 60 &&
      h.minutes[4] === 60 &&
      h.minutes[6] === 150 &&
      h.minutes[7] === 45 &&
      !h.minutes[1] &&
      h.sport === "both" &&
      h.runShare >= 20 &&
      h.runShare <= 30 &&
      h.strength.join() === "1",
    "suggest: 90-day history fills the form",
  );
  assert(historyScan([act("2026-12-10", "Ride", 60)], D) === null, "suggest: too little history: nothing filled in");
  // The pages: no plan, daily suggestions on.
  const savedPlan = store.get("watts:plan");
  store.delete("watts:plan");
  MOCKA = [];
  const savedW = MOCKW;
  MOCKW = [];
  let r = await req("/watts-next/");
  let html = await r.text();
  assert(
    html.includes("Just tell me what to do today") && html.includes("/suggest/setup"),
    "suggest: no plan offers daily suggestions",
  );
  r = await post("/watts-next/suggest/setup", {
    sport: "both",
    share: "40",
    day1: "60",
    day2: "60",
    day3: "60",
    day4: "60",
    day5: "60",
    day6: "60",
    day7: "60",
    level: "intermediate",
  });
  assert(r.status === 303 && JSON.parse(store.get("watts:suggest")).prefs.runShare === 40, "suggest: setup saved");
  html = await (await req("/watts-next/")).text();
  const noPlan = (h) => !/<span>Plan<\/span>/.test(h);
  assert(
    noPlan(html) &&
      html.includes("/plan/new") &&
      /<nav class="tabs"[^>]*>[\s\S]*?>Today<[\s\S]*?>Readiness<[\s\S]*?>Coach<[\s\S]*?>Progress<[\s\S]*?>More</.test(
        html,
      ) &&
      /class="snav"[\s\S]*?>Workouts<[\s\S]*?>Readiness</.test(html),
    "no plan: Plan is out of the side nav, tabs and More, Readiness takes its tab, and Today still offers a plan",
  );
  let np = await (await req("/watts-next/plan/new")).text();
  assert(
    noPlan(np) && (np.match(/aria-current="page"[^>]*>[\s\S]*?<span>Today</g) || []).length === 2,
    "no plan: the goal form counts as Today in the nav",
  );
  np = await post("/watts-next/plan", { type: "event" });
  assert(
    np.status === 400 && noPlan(await np.text()),
    "no plan: the goal form with an error keeps Plan out of the nav",
  );
  store.set("watts:tabs", JSON.stringify(["", "/coach", "/plan", "/readiness"]));
  np = await (await req("/watts-next/settings")).text();
  assert(
    noPlan(np.split('id="more-sheet"')[0].split('<nav class="tabs"')[1]) &&
      np.includes("Until then Progress takes its place") &&
      /<option value="\/plan" selected/.test(np) &&
      store.get("watts:tabs").includes("/plan"),
    "no plan: a saved Plan tab is kept and Settings says what stands in for it",
  );
  store.set("watts:plan", JSON.stringify(plan));
  np = await (await req("/watts-next/workouts")).text();
  assert(
    /<nav class="tabs"[^>]*>[\s\S]*?>Today<[\s\S]*?>Coach<[\s\S]*?>Plan<[\s\S]*?>Readiness</.test(np) &&
      /class="snav"[\s\S]*?>Plan</.test(np),
    "with a plan again, Plan is back in its spot",
  );
  store.delete("watts:plan");
  store.delete("watts:tabs");
  assert(
    /Suggested (ride|run)/.test(html) && html.includes("Your mix:</b> 60% rides, 40% runs"),
    "suggest: Today shows the suggestion",
  );
  const before = calls.length;
  r = await post("/watts-next/suggest", { do: "send" });
  const sent = calls.slice(before).find((c) => c.url.includes("/events/bulk"));
  assert(
    r.status === 303 &&
      sent &&
      JSON.parse(sent.init.body)[0].external_id.startsWith("watts-daily-") &&
      Object.values(JSON.parse(store.get("watts:suggest")).picks)[0].sent,
    "suggest: Send puts it on the calendar",
  );
  // Another sport instead: a run for the ride (or the other way round), strength, and back.
  {
    const pickNow = () => Object.values(JSON.parse(store.get("watts:suggest")).picks)[0];
    const first = pickNow(),
      other = first.sport === "run" ? "ride" : "run",
      go = async (what) => {
        const k = calls.length;
        await post("/watts-next/suggest", { do: what });
        const c = calls.slice(k).find((x) => x.url.includes("/events/bulk"));
        return { p: pickNow(), ev: c && JSON.parse(c.init.body)[0], html: await (await req("/watts-next/")).text() };
      };
    html = await (await req("/watts-next/")).text();
    assert(
      html.includes(`aria-label="${other === "run" ? "Run" : "Ride"} instead"`) &&
        html.includes('aria-label="Strength instead"') &&
        html.includes(`data-sport="${first.sport}"`),
      "suggest: Today offers the other sport and strength instead, and shows the sport's sign",
    );
    let g = await go(other);
    assert(
      g.p.sport === other &&
        g.p.kind === first.kind &&
        workoutById(g.p.id).sport === (other === "run" ? "run" : workoutById(g.p.id).sport) &&
        g.ev.type === (other === "run" ? "Run" : "Ride") &&
        g.ev.external_id.startsWith("watts-daily-") &&
        g.html.includes(`Suggested ${other}`),
      "suggest: the same kind of session in the other sport, on the calendar in its place",
    );
    g = await go("easy");
    assert(g.p.sport === other, "suggest: Easy stays with the sport they switched to");
    g = await go("strength");
    assert(
      g.p.gym?.startsWith("s-") &&
        g.ev.type === "WeightTraining" &&
        g.ev.external_id.startsWith("watts-daily-") &&
        g.html.includes(`Strength · Instead of your ${other}`) &&
        g.html.includes(`/workouts/session/${g.p.gym}/go`) &&
        !g.html.includes("Suggested "),
      "suggest: a strength session instead, on the calendar in its place",
    );
    assert(
      ["Ride", "Run", "Mobility"].every((x) => g.html.includes(`aria-label="${x} instead"`)),
      "suggest: from strength to a ride, a run or mobility",
    );
    g = await go("mobility");
    assert(
      g.p.gym?.startsWith("m-") &&
        g.ev.type === "Workout" &&
        g.ev.external_id.startsWith("watts-daily-") &&
        g.html.includes(`Mobility · Instead of your ${other}`) &&
        g.html.includes('data-sport="mobility"') &&
        g.html.includes("Pick another mobility session") &&
        g.html.includes('aria-label="Strength instead"'),
      "suggest: a mobility session instead, on the calendar in its place",
    );
    g = await go(first.sport);
    assert(
      g.p.id === first.id && !g.p.gym && g.p.sport === first.sport && g.html.includes(`Suggested ${first.sport}`),
      "suggest: switching back brings the same workout",
    );
  }
  // Strength and mobility beside the suggestion.
  {
    const { gymToday, prefsFromForm } = await import("../src/watts/today/suggest.js");
    const g = { ...prefs, gym: { strength: 1, mob: 10 } },
      go = { band: "go", score: 80 },
      lifted = (...d) =>
        recentFrom(
          d.map((x) => act(x, "WeightTraining", 40)),
          D,
        );
    const at = (kind, rec = r0, ready = go, chk = null, day = D) =>
      gymToday(g, { id: "x", kind, sport: "ride" }, rec, ready, chk, day)?.id || null;
    assert(
      at("easy")?.startsWith("s-learn") &&
        at("hard") === null &&
        at("long") === null &&
        at("easy", r0, { band: "rest", score: 20 }) === null &&
        at("easy", r0, go, { sick: true }) === null,
      "suggest: strength on easy days, never on hard, long, rest-up or sick ones",
    );
    assert(at("easy", r0, { band: "ease", score: 50 }) === "s-core-10", "suggest: core only on a tired day");
    assert(
      !at("easy", lifted("2026-12-14"))?.startsWith("s-") &&
        at("easy", lifted(D)) === null &&
        at("easy", lifted("2026-12-04", "2026-12-08"))?.startsWith("s-"),
      "suggest: strength is due again only after enough days",
    );
    assert(
      gymToday(prefs, { id: "x", kind: "easy", sport: "ride" }, r0, go, null, D) === null,
      "suggest: nothing unless asked for",
    );
    const mobs = [...Array(14)]
      .map(
        (_, i) =>
          gymToday(
            { ...g, gym: { strength: 0, mob: 60 } },
            { id: null, kind: "rest", sport: "run" },
            r0,
            go,
            null,
            `2026-12-${10 + i}`,
          )?.id,
      )
      .filter(Boolean);
    assert(
      mobs.join() === "m-full-60,m-hips-60" || mobs.join() === "m-hips-60,m-full-60",
      "suggest: the mobility hour comes once a week, in turns",
    );
    assert(
      pickKind(g, lifted("2026-12-15"), go, null, D).kind === "easy" &&
        pickKind(prefs, lifted("2026-12-15"), go, null, D).kind === "hard",
      "suggest: easy the day after strength, for riders who asked for strength",
    );
    const f = form({ sport: "ride", day1: "60", strength: "2", mob: "30" });
    assert(
      JSON.stringify(prefsFromForm(f).gym) === '{"strength":2,"mob":30}' &&
        !("gym" in prefsFromForm(form({ sport: "ride", day1: "60", strength: "9" }))),
      "suggest: the form saves strength and mobility",
    );
    // The card with it on Today, hidden for the day.
    const st = JSON.parse(store.get("watts:suggest")),
      today = Object.keys(st.picks)[0];
    store.set(
      "watts:suggest",
      JSON.stringify({
        prefs: { ...st.prefs, gym: { strength: 2, mob: 10 } },
        picks: { [today]: { ...st.picks[today], kind: "easy" } },
      }),
    );
    const show = async (q = "") => (await req("/watts-next/" + q)).text();
    assert((await show()).includes('action="/watts-next/tip"'), "suggest: the card can be hidden");
    r = await post("/watts-next/tip", {});
    assert(
      r.status === 303 &&
        r.headers.get("location").endsWith("/#tip") &&
        JSON.parse(store.get("watts:suggest")).tipOff === today,
      "suggest: hidden for today",
    );
    html = await show();
    assert(!/if you like/i.test(html) && !html.includes('action="/watts-next/tip"'), "suggest: nothing left of it");
  }
  store.set("watts:plan", savedPlan);
  store.delete("watts:suggest");
  MOCKW = savedW;
}
// A whiteboard with a strength session (gymphoto.ts).
{
  const { matchExercise, photoSession, photoExercises, readLine, unknownLine } =
    await import("../src/watts/strength/gymphoto.js");
  const { EXERCISES } = await import("../src/watts/strength/exercises.js");
  const { toDraft, saveDraft, draftReply } = await import("../src/watts/workouts/photo.js");
  const id = (n, w) => matchExercise(n, w)?.id || null;
  assert(
    EXERCISES.every((x) => id(x.n) === x.id),
    "board: every library name matches itself",
  );
  assert(
    ["RDL", "Push-ups", "Calf raises", "Mirties trauka", "Šoninė lenta", "Glute bridges", "ATSISPAUDIMAI"]
      .map((n) => id(n))
      .join() === "rdl,pushup,calf2,deadlift,sideplank,gluteb,pushup",
    "board: shorthand, plurals and Lithuanian match",
  );
  assert(
    ["Pull-ups", "Prisitraukimai", "prisitraukimai su svoriu", "Weighted pull-up", "Chin ups"]
      .map((n) => id(n))
      .join() === "pullup,pullup,pullup,pullup,chinup",
    "board: pull-ups, in Lithuanian too",
  );
  const board = {
    "Bench press": "benchpress",
    Dipsai: "dips",
    "Bicep curls": "curl",
    "French press": "triext",
    "Side raises": "latraise",
    "Lat pull down": "latpull",
    "Seated row": "cablerow",
    "Face pulls": "facepull",
    "Front squats": "frontsquat",
    "Sumo trauka": "sumo",
    "Walking lunges": "walklunge",
    "KB swings": "kbswing",
    "Šuoliai ant dėžės": "boxjump",
    "Kojų spaudimas": "legpress",
    "Leg curls": "legcurl",
    "Leg extensions": "legext",
    Nordics: "nordic",
    Crunches: "crunch",
    Atsilenkimai: "situp",
    "Russian twists": "russian",
    "Pallof press": "pallof",
    "Ab wheel rollouts": "abwheel",
    "Hanging leg raises": "hangleg",
    "Copenhagen planks": "copenhagen",
    "Farmer's walk": "farmer",
    Burpees: "burpee",
  };
  assert(
    Object.entries(board).every(([n, x]) => id(n) === x),
    `board: the usual gym exercises match (${Object.entries(board)
      .filter(([n, x]) => id(n) !== x)
      .map(([n]) => n + "=" + id(n))})`,
  );
  const akas = new Map(),
    twice = [];
  for (const x of EXERCISES)
    for (const a of [x.n, ...x.aka].map((s) => s.toLowerCase()))
      akas.has(a) && akas.get(a) !== x.id ? twice.push(a) : akas.set(a, x.id);
  assert(!twice.filter((a) => !["bridge", "rdl"].includes(a)).length, `board: no name means two exercises (${twice})`);
  assert(
    id("Squats") === "airsquat" && id("Pritūpimai", true) === "backsquat",
    "board: squats with a weight are on the back",
  );
  assert(
    ["Turkish get-up", "Sled push", "Hack squat", "Landmine press", "", null].every((n) => id(n) === null),
    "board: what the library doesn't have is never guessed",
  );
  assert(
    JSON.stringify(readLine("2) Lenta: 3x45s")) ===
      '{"text":"2) Lenta: 3x45s","name":"Lenta","sets":3,"reps":null,"seconds":45,"weight":"","rest_seconds":null,"note":""}' &&
      readLine("RDL 4 x 8, 60 kg").weight === "60 kg",
    "board: a plain line reads as an exercise",
  );
  // A real board (2026-12-23): "PO 3 PRIĖJIMUS" on top, the reps after each name, "x2" for both sides.
  const real = {
    "ONE LEG DL x2 ×12": "slrdl",
    "DUMBBELL SIT-UP TO PRESS ×12": "situppress",
    "PALOFF PRESS x2 ×20": "pallof",
    "ONE ARM ROW x2 ×12": "onerow",
    "ŠUOLIAI ×6": "jumpsq",
  };
  assert(
    Object.entries(real).every(([l, x]) => id(readLine(l).name) === x),
    `board: a real board is read (${Object.keys(real).map((l) => id(readLine(l).name))})`,
  );
  assert(
    [
      "SL RDL",
      "1-leg deadlift",
      "Single leg DLs",
      "One-legged deadlift",
      "DB row",
      "SA DB row",
      "1 arm row",
      "KB swings",
      "DB curls",
      "BB squat",
    ]
      .map((n) => id(n))
      .join() === "slrdl,slrdl,slrdl,slrdl,row,onerow,onerow,kbswing,curl,backsquat",
    "board: gym shorthand is written out",
  );
  const rb = photoSession(
    {
      exercises: Object.keys(real)
        .map((text) => ({
          text,
          name: "?",
          sets: 3,
          reps: Number(text.match(/\d+$/)[0]),
          note: / x2 /.test(text) ? "x2" : "",
        }))
        .concat({ text: "ONE ARM SNATCH x2 ×8", name: "One-arm snatch", sets: 3, reps: 8, note: "x2" }),
    },
    "Jingle",
    "2026-12-23",
    [],
  );
  assert(
    rb.items.map((i) => i.id || "-").join() === "slrdl,situppress,pallof,onerow,jumpsq,-" &&
      rb.items.every((i) => !i.note) &&
      [0, 2, 3, 5].every((i) => /each side/.test(rb.items[i].dose)) &&
      rb.items[5].n === "ONE ARM SNATCH",
    "board: x2 means each side, and stays out of the names",
  );
  assert(
    readLine("Plank ×2").reps === 2 &&
      readLine("Squat 3 x 2 x 100 kg").sets === 3 &&
      readLine("Squat 3x2x12").sets === 3 &&
      readLine("Squat 3x2x12").reps === 12 &&
      readLine("Squats 4x8").name === "Squats",
    "board: sets, sides and weights aren't mixed up",
  );
  const longs = new Map();
  for (const x of EXERCISES)
    for (const a of [x.n, ...x.aka]) {
      const k = matchExercise(a)?.id;
      if (k !== x.id) longs.set(a, k);
    }
  assert(
    [...longs.keys()].every((a) => /^(squat|squats|pritūpimai|bridge|rdl|calf raises)$/i.test(a)),
    `board: every other name finds its own exercise (${[...longs]})`,
  );
  const t0 = "2026-12-21";
  const o = {
    kind: "strength",
    name: "Jėga",
    date: t0,
    lines: [],
    note: "10 min easy bike first.",
    exercises: [
      { text: "Pritūpimai 4x5 80kg", name: "Squat", sets: 4, reps: 5, weight: "80kg", rest_seconds: 120 },
      { text: "Rogės 4x max", name: "Sled push", sets: 4, reps: null, note: "as many as you can" },
      { text: "Lenta 3x45s", name: "Plank", sets: 3, seconds: 45 },
      { text: "Goblet squat 30s", name: "Goblet squat", sets: 3, seconds: 30 },
      { text: "Side plank 3x10", name: "Side plank", sets: 3, reps: 10 },
    ],
  };
  const d = toDraft(o, t0, 250),
    it = d.items;
  assert(
    d.kind === "gym" &&
      d.from === "photo" &&
      it.map((i) => i.id || "-").join() === "backsquat,-,plank,goblet,-" &&
      it[0].dose === "4 × 5" &&
      it[0].note === "80kg" &&
      d.own.own[0].rest === 120 &&
      d.own.about.includes("easy bike"),
    "board: a session with the weights, rests and the warm-up kept",
  );
  assert(
    /for 30 s/.test(it[3].note) &&
      it[1].note.includes("as many as you can") &&
      it[4].dose === "3 × 10" &&
      it[0].said === "Pritūpimai 4x5 80kg" &&
      it[0].other &&
      !it[3].other,
    "board: time, reps and the words on the board survive",
  );
  assert(
    /no picture for Rogės and Side plank, so they stay/.test(draftReply(d, t0)) &&
      unknownLine({ items: [{ id: "x", n: "X" }] }) === "",
    "board: says what stays as text",
  );
  // "Those are goblet squats": the corrected name wins over the board.
  const ex = photoExercises(d);
  assert(
    ex.length === 5 && toDraft({ ...o, exercises: ex }, t0, 250, "", true).x.join() === d.x.join(),
    "board: a correction leaves the other lines alone",
  );
  ex[0].name = "Goblet squat";
  assert(
    toDraft({ ...o, exercises: ex }, t0, 250, "", true).items[0].id === "goblet",
    "board: a corrected exercise is taken",
  );
  const ph = toDraft({ ...o, exercises: ["Clamshells 3x15"] }, t0, 250, "from my physio");
  assert(
    ph.physio &&
      ph.own.physio &&
      toDraft({ ...o, exercises: ["Pigeon 2x60s", "Cobra 2x30s"] }, t0, 250).gym === "mobility",
    "board: a physio's list is a physio session, stretches are mobility",
  );
  assert(toDraft({ kind: "strength", exercises: [], lines: [] }, t0, 250).error, "board: nothing read, nothing shown");
  const had = store.get("watts:gym"),
    p = generatePlan(
      parseGoalForm(
        form({ type: "ftp", level: "intermediate", day2: "60", day4: "60", day6: "120", strength: "1" }),
        t0,
      ),
      t0,
    );
  const got = await saveDraft({ env: D1.wrap({ USERS }), owner: null }, p, d, t0, t0);
  assert(
    /Your sessions/.test(got.text) &&
      p.gym[t0][0].own.own.length === 5 &&
      /^my-/.test(p.gym[t0][0].id) &&
      JSON.parse(store.get("watts:gym"))[0].id === p.gym[t0][0].id,
    "board: saved on the day and with the athlete's own sessions",
  );
  had == null ? store.delete("watts:gym") : store.set("watts:gym", had);
}
// The coach and strength or mobility sessions (gymcoach.ts).
{
  const { isStrengthDay } = await import("../src/watts/plan/adapt.js");
  const { AVOID, draftSession, findSessions, fitSession, gymDraft, gymLines, idsToNames, removeSession, saysPain } =
    await import("../src/watts/strength/gymcoach.js");
  const { GYM, gymById, gymItems, gymMinutes, gymOn, putGym } = await import("../src/watts/strength/gym.js");
  const { exerciseById, KITS } = await import("../src/watts/strength/exercises.js");
  const { saveDraft, draftForHistory, draftReply } = await import("../src/watts/workouts/photo.js");
  const { draftCard } = await import("../src/watts/ui/cards.js");
  assert(
    Object.values(AVOID)
      .flat()
      .every((id) => exerciseById(id)),
    "coach gym: everything to avoid is in the library",
  );
  for (const s of GYM)
    for (const a of Object.keys(AVOID))
      for (const max of [0, 15]) {
        const f = fitSession(s, KITS, { avoid: [a], max });
        if (
          f &&
          (f.items.some((i) => AVOID[a].includes(i.x.id)) ||
            (max && gymMinutes(s, f.items) > max + 2) ||
            new Set(f.items.map((i) => i.x.id)).size !== f.items.length)
        )
          assert(false, `coach gym: ${s.id} without ${a} in ${max}`);
      }
  assert(true, "coach gym: no session keeps what it should leave out, or runs over the time asked");
  const g = {
    kit: ["dumbbells"],
    own: [
      {
        id: "my-abcd",
        kind: "strength",
        n: "Garage",
        cat: "own",
        sport: "both",
        about: "",
        x: [],
        own: [
          { id: "goblet", sets: 3, reps: 8, rest: 60 },
          { id: "plank", sets: 2, reps: 40, rest: 30 },
          { n: "Sled", sets: 3, reps: 10, rest: 60 },
        ],
      },
      {
        id: "my-phys",
        kind: "mobility",
        n: "Knee plan",
        cat: "own",
        sport: "both",
        about: "",
        x: [],
        physio: true,
        own: [{ n: "Heel slides", sets: 3, reps: 10, rest: 30 }],
      },
    ],
  };
  const f1 = findSessions({ kind: "strength", max_minutes: 30, avoid: ["deep_knee_bends"] }, g);
  assert(
    f1.sessions.length &&
      f1.sessions.every((s) => s.minutes <= 32 && !/squat|lunge/i.test(s.exercises)) &&
      !findSessions({ kind: "mobility" }, g, 60).sessions.some((s) => s.id === "my-phys"),
    "coach gym: finds sessions that fit, never the physio's",
  );
  const t0 = "2026-12-21",
    mk = () =>
      generatePlan(
        parseGoalForm(
          form({ type: "ftp", level: "intermediate", day2: "60", day3: "60", day4: "60", day6: "120", strength: "1" }),
          t0,
        ),
        t0,
      );
  const p = mk(),
    free = "2026-12-25";
  let r = gymDraft(p, { date: free, session_id: "s-heavy" }, g, t0, ["add strength on Friday"]);
  assert(
    r.draft?.kind === "gym" &&
      r.draft.items.length === r.draft.x.length &&
      !p.gym &&
      draftSession(r.draft)
        .items.map((i) => i.x.id)
        .join() === r.draft.x.join(),
    "coach gym: a preview, the plan untouched",
  );
  assert(
    /own coach/.test(gymDraft(p, { date: "2026-12-28", session_id: "s-core" }, g, t0).draft.note) &&
      !gymDraft(p, { date: "2026-12-28", session_id: "m-hips" }, g, t0).draft.note,
    "coach gym: says when it takes the place of the own coach's strength",
  );
  const rideDay = allSessions(p).find((s) => s.date > t0 && s.status === "planned").date;
  assert(
    /comes off the plan/.test(gymDraft(p, { date: rideDay, session_id: "s-heavy" }, g, t0).draft.note),
    "coach gym: says which ride comes off",
  );
  assert(
    gymDraft(p, { date: free, session_id: "s-nope" }, g, t0).error &&
      gymDraft(p, { date: "2026-12-01", session_id: "s-core" }, g, t0).error &&
      /physio/.test(gymDraft(p, { date: free, session_id: "my-phys" }, g, t0).error) &&
      gymDraft(p, { date: free, session_id: "s-core", avoid: ["chairs"] }, g, t0).error,
    "coach gym: unknown, past, physio and made-up asks are refused",
  );
  // Pain: nothing new, less of what is there is fine.
  assert(
    saysPain(["my knee hurts"]) &&
      saysPain(["skauda kelį"]) &&
      !saysPain(["legs are sore, a number of sprints, no pain"]) &&
      !saysPain(["pain cave"]),
    "coach gym: pain read, sore legs aren't",
  );
  assert(
    gymDraft(p, { date: free, session_id: "s-core" }, g, t0, ["my knee hurts, what strength helps?"]).pain,
    "coach gym: no exercises for an injury",
  );
  const p2 = mk(),
    heavy = gymById("s-heavy");
  putGym(p2, heavy, gymItems(heavy, ["barbell"]), free, t0);
  r = gymDraft(p2, { date: free, session_id: "s-heavy", avoid: ["deep_knee_bends"] }, g, t0, [
    "my knee hurts, leave out the squats",
  ]);
  assert(
    r.draft &&
      r.draft.x.length &&
      r.draft.x.every((id) => p2.gym[free][0].x.includes(id)) &&
      !r.draft.x.includes("backsquat"),
    "coach gym: with pain, only less of the same session",
  );
  // Saved like a session added from its page.
  const reply = draftReply({ ...r.draft }, t0),
    hist = draftForHistory(r.draft),
    card = draftCard("/w", r.draft, "c1", t0);
  assert(
    /^Here's Strong legs for/.test(reply) &&
      /set_session showed/.test(hist) &&
      !/build_workout/.test(hist) &&
      card.includes("data-still") &&
      card.includes("Strength · ") &&
      card.includes("/workouts/exercise/"),
    "coach gym: the card shows each exercise",
  );
  const saved = await saveDraft({ owner: null }, p2, r.draft, free, t0);
  assert(
    saved.planChanged &&
      gymOn(p2, free).length === 1 &&
      p2.gym[free][0].x.join() === r.draft.x.join() &&
      p2.log[0].text.startsWith("Coach: "),
    "coach gym: saved on the plan",
  );
  assert(
    (await saveDraft({ owner: null }, null, r.draft, free, t0)).error,
    "coach gym: no plan and no account: says so",
  );
  // Taken off again; the plan doesn't fill it back in.
  assert(
    removeSession(p2, { date: free, kind: "strength" }, t0).text && !p2.gym && !isStrengthDay(p2, free),
    "coach gym: taken off, a normal day again",
  );
  assert(
    removeSession(p2, { date: "2026-12-28", kind: "strength" }, t0).text &&
      !isStrengthDay(p2, "2026-12-28") &&
      removeSession(p2, { date: free, kind: "mobility" }, t0).error,
    "coach gym: a weekly strength day is skipped once",
  );
  const { fillGym } = await import("../src/watts/strength/gymplan.js");
  const p3 = mk();
  p3.gymAuto = { days: [1], mob: 10, fresh: false, kit: [], from: t0 };
  fillGym(p3, t0);
  const md = Object.keys(p3.gym).find((d) => gymOn(p3, d).some((x) => x.s.kind === "mobility"));
  putGym(p3, gymById("m-full-30"), gymItems(gymById("m-full-30"), []), md, t0);
  removeSession(p3, { date: md, kind: "mobility" }, t0);
  fillGym(p3, t0);
  assert(!gymOn(p3, md).some((x) => x.s.kind === "mobility"), "coach gym: mobility taken off stays off");
  assert(
    /s-heavy|s-glutes/.test(gymLines(p3, g, t0, 10)) && idsToNames("Try s-core-10 today") === "Try Core in ten today",
    "coach gym: the chat sees the sessions, answers use names",
  );
  // Through the chat: the tool call becomes a preview.
  const { chat: ask } = await import("../src/watts/coach/chat.js");
  let seen = "";
  const eg = {
    USERS,
    AI_COOLDOWN_MS: 0,
    WORKERS_CHAT_MODEL: "@cf/meta/llama-4-scout-17b-16e-instruct",
    AI: {
      run: async (m, input) => (
        (seen = JSON.stringify(input)),
        { response: "", tool_calls: [{ name: "set_session", arguments: { date: free, session_id: "s-core" } }] }
      ),
    },
  };
  let out = await ask(eg, mk(), t0, { ftp: 230 }, [{ role: "user", text: "add some core on Friday" }], { gym: g });
  assert(
    out.draft?.sid === "s-core" &&
      !out.changes.length &&
      seen.includes("find_session") &&
      seen.includes("Strength equipment: dumbbells"),
    "coach gym: asked in chat, shown as a preview",
  );
  eg.AI.run = async () => ({ response: "I can't do that now." });
  out = await ask(eg, mk(), t0, { ftp: 230 }, [{ role: "user", text: "add a strength session on dec 25" }], { gym: g });
  assert(!out.draft, "coach gym: a strength ask never falls back to a ride");
  // Riders on daily suggestions.
  const { dailyAnswer, dailyContext } = await import("../src/watts/coach/dailycoach.js");
  const st = { prefs: { sport: "ride", runShare: 0, minutes: { 1: 60 }, level: "beginner" }, picks: {} };
  const cx = dailyContext(st, null, recentFrom([], t0), [], null, {}, null, t0, g, "s-learn");
  assert(
    cx.includes("s-heavy|strength|Strong legs|") &&
      cx.includes("m-full-60|mobility|") &&
      !cx.includes("my-phys") &&
      cx.includes("First weeks (s-learn)"),
    "coach gym: daily suggestions see the sessions",
  );
  eg.AI.run = async () => ({ response: JSON.stringify({ reply: "Here you go.", session: { id: "m-hips" } }) });
  out = await dailyAnswer(eg, st, { facts: [] }, [{ role: "user", text: "a stretch for tonight" }], cx, t0, g);
  assert(out.draft?.gym === "mobility" && out.draft.date === t0, "coach gym: a preview without a plan too");
  out = await dailyAnswer(eg, st, { facts: [] }, [{ role: "user", text: "my back hurts, a stretch?" }], cx, t0, g);
  assert(!out.draft && /doctor or physio/.test(out.reply), "coach gym: nor there for pain");
}
// Fueling line (fuel.ts) and the race countdown (planpages.tsx raceOutlook).
{
  assert(fuelFor({ duration: 56 * 60, if: 0.9 }).before, "fuel: snack for short hard rides");
  assert(/Water/.test(fuelFor({ duration: 25 * 60 }).text), "fuel: hydration for short easy rides");
  assert(/plenty/.test(fuelFor({ duration: 75 * 60, if: 0.65 }).text), "fuel: an easy hour and a bit: a bottle");
  assert(
    /30-60 g/.test(fuelFor({ duration: 75 * 60, if: 0.85 }).text) && fuelFor({ duration: 75 * 60, if: 0.85 }).before,
    "fuel: a hard 75 min: 30-60 g and a meal before",
  );
  assert(/60-90 g/.test(fuelFor({ duration: 180 * 60, if: 0.66 }).text), "fuel: a 3 h ride: 60-90 g per hour");
  assert(
    fuelFor({ duration: 60 * 60, if: 0.8, sport: "run" }).text.includes("water") &&
      /30-45 g/.test(fuelFor({ duration: 90 * 60, sport: "run" }).text),
    "fuel: runs from 75 min, less per hour",
  );
  const p = JSON.parse(JSON.stringify(plan));
  const day = p.weeks[1].start;
  p.readiness = { date: day, ctl: 40, atl: 45 };
  const o = raceOutlook(p, day);
  assert(
    o && o.toGo > 0 && o.cur && o.taper > day && o.fit && o.fit.ctl > 0 && Number.isFinite(o.fit.form),
    "race countdown: days, phase, taper and race-day form",
  );
  assert(raceOutlook(ftpPlan, ftpPlan.start) === null, "race countdown: only for events");
}
// Coach chat and Progress for a rider without a plan (dailycoach.ts, daypages.tsx dailyProgressPage).
{
  const savedPlan = store.get("watts:plan");
  const savedFn = G.planFn,
    savedW = MOCKW,
    savedA = MOCKA,
    savedAI = env.AI,
    savedG = { fail: G.fail, hang: G.hang };
  env.AI = G.ai;
  G.fail = G.hang = false;
  store.delete("watts:plan");
  store.delete("watts:brain");
  MOCKW = [];
  MOCKA = [];
  // No plan and no daily suggestions: both still send you to make a plan.
  store.delete("watts:suggest");
  let r = await req("/watts-next/progress");
  assert(
    r.status === 303 && r.headers.get("location").endsWith("/plan/new"),
    "no plan, no suggestions: Progress asks for a plan",
  );
  const minutes = Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((d) => [d, 60]));
  store.set(
    "watts:suggest",
    JSON.stringify({ prefs: { sport: "both", runShare: 40, minutes, level: "intermediate" }, picks: {} }),
  );
  let html = await (await req("/watts-next/coach")).text();
  assert(html.includes(`name="q"`), "daily rider: the coach page works without a plan");
  assert(
    !html.includes(`id="photo"`) && /if \(pf\)\s+pf\.addEventListener/.test(html),
    "daily rider: the chat script runs without the camera button",
  );
  let ctxSeen = "";
  G.planFn = (text, body) => {
    if (!body.systemInstruction.parts[0].text.includes("don't follow a plan")) return savedFn(text, body);
    ctxSeen = body.systemInstruction.parts[0].text;
    return JSON.stringify({
      reply: "Sure, a short easy run today.",
      workout_id: "run-easy-30",
      remember: ["Your left knee gets sore after long runs."],
      forget: [],
    });
  };
  r = await post("/watts-next/coach", { q: "My knee is a bit sore after long runs, can I do a short easy run today?" });
  const st = JSON.parse(store.get("watts:suggest"));
  const tdy = Object.keys(st.picks).sort().at(-1);
  assert(
    st.picks[tdy]?.id === "run-easy-30" && st.picks[tdy].why.includes("coach"),
    "daily coach: the workout it picks becomes today's suggestion",
  );
  assert(
    JSON.parse(store.get("watts:brain")).facts.some((f) => /knee/.test(f.text)),
    "daily coach: remembers what you told it",
  );
  assert(
    ctxSeen.includes("Library for today") && ctxSeen.includes("40% of suggestions runs"),
    "daily coach: sees the library and your preferences",
  );
  html = await (await req("/watts-next/coach")).text();
  assert(
    html.includes("Sure, a short easy run today.") && html.includes("Remembered"),
    "daily coach: the answer and the remembered note show in the chat",
  );
  r = await post(
    "/watts-next/coach",
    { q: "My knee is sore again, anything short today?", cid: "remember1" },
    { accept: "application/json" },
  );
  assert(
    (await r.json()).memNote?.startsWith("Remembered"),
    "daily coach: and at once, without opening the chat again",
  );
  // A made-up id or one too long for the day doesn't change anything.
  G.planFn = (text, body) =>
    body.systemInstruction.parts[0].text.includes("don't follow a plan")
      ? JSON.stringify({ reply: "Here you go.", workout_id: "no-such-ride" })
      : savedFn(text, body);
  await post("/watts-next/coach", { q: "give me something else" });
  assert(
    JSON.parse(store.get("watts:suggest")).picks[tdy].id === "run-easy-30",
    "daily coach: an unknown workout id is ignored",
  );
  // Progress: the last 12 weeks, rides and runs.
  const t0 = gToday;
  // Nothing with a load yet (new rider, or sessions without power or heart rate): a note, not an empty chart.
  for (const acts of [
    [],
    [
      {
        id: "pa0",
        type: "Ride",
        start_date_local: addDays0(t0, -3) + "T18:00:00",
        moving_time: 3600,
        icu_training_load: null,
      },
    ],
  ]) {
    MOCKA = acts;
    html = await (await req("/watts-next/progress")).text();
    assert(
      html.includes("Your weekly load shows up here once") && !html.includes('aria-label="Weekly load"'),
      "daily rider: weekly load without data says so instead of an empty chart",
    );
  }
  MOCKW = Array.from({ length: 30 }, (_, i) => ({ id: addDays0(t0, i - 29), ctl: 30 + i * 0.5, atl: 35 + (i % 4) }));
  MOCKA = [
    {
      id: "pa1",
      type: "Ride",
      start_date_local: addDays0(t0, -3) + "T18:00:00",
      moving_time: 3600,
      icu_training_load: 60,
    },
    {
      id: "pa2",
      type: "Run",
      start_date_local: addDays0(t0, -10) + "T07:00:00",
      moving_time: 1800,
      icu_training_load: 30,
    },
    {
      id: "pa3",
      type: "Ride",
      start_date_local: addDays0(t0, -200) + "T07:00:00",
      moving_time: 3600,
      icu_training_load: 60,
    },
  ];
  r = await req("/watts-next/progress");
  html = await r.text();
  assert(
    r.status === 200 &&
      html.includes("Your last 12 weeks") &&
      html.includes("1.0 h") &&
      html.includes("Ridden, 1 ride") &&
      html.includes("Run, 1 run"),
    "daily rider: Progress shows time ridden and run",
  );
  assert(
    html.includes("Fitness (CTL)") && html.includes("Weekly load") && html.includes("Make a plan"),
    "daily rider: Progress has the fitness chart, weekly load and a plan offer",
  );
  assert(
    html.includes('aria-label="Weekly load"') && !html.includes("Your weekly load shows up here once"),
    "daily rider: weekly load draws bars once there is data",
  );
  store.set("watts:plan", savedPlan);
  store.delete("watts:suggest");
  store.delete("watts:brain");
  G.planFn = savedFn;
  Object.assign(G, savedG);
  env.AI = savedAI;
  MOCKW = savedW;
  MOCKA = savedA;
}
// Coach answers: Markdown the models write becomes safe HTML (bold, lists), never raw ** or injected tags.
{
  const h = mdHtml("Good work today.\n\n**This week:**\n- Mon: *easy* 45 min\n- Wed: 4x8 min `Z4`\n\n1. Eat\n2. Sleep");
  assert(
    h ===
      "<p>Good work today.</p><p><b>This week:</b></p><ul><li>Mon: <i>easy</i> 45 min</li><li>Wed: 4x8 min <code>Z4</code></li></ul><ol><li>Eat</li><li>Sleep</li></ol>",
    "markdown: paragraphs, bold, italic, code, bullet and numbered lists",
  );
  assert(
    mdHtml("<script>alert(1)</script> **<img src=x>**") ===
      "<p>&lt;script&gt;alert(1)&lt;/script&gt; <b>&lt;img src=x&gt;</b></p>",
    "markdown: HTML in an answer is escaped, never run",
  );
  assert(
    mdHtml("Line one\nline two") === "<p>Line one<br>line two</p>" &&
      mdHtml("## Plan\nRide 2*30 min, 3 * 4") === "<p><b>Plan</b></p><p>Ride 2*30 min, 3 * 4</p>",
    "markdown: line breaks kept, headings become bold lines, lone stars stay",
  );
  assert(
    mdHtml("Use snake_case_names and 5 x 3") === "<p>Use snake_case_names and 5 x 3</p>",
    "markdown: underscores inside words stay",
  );
}
// Fewer KV writes (free plan: 1,000 a day): records are written only when something besides a "checked at" time changed.
{
  resetQuiet();
  const kv = new Map();
  let puts = 0;
  const K = {
    get: async (k, t) => (kv.has(k) ? (t === "json" ? JSON.parse(kv.get(k)) : kv.get(k)) : null),
    put: async (k, v) => {
      puts++;
      kv.set(k, v);
    },
    delete: async (k) => void kv.delete(k),
  };
  const e = { USERS: K };
  kv.set(
    "watts:plan",
    JSON.stringify({
      weeks: [],
      ridesCheckedAt: "2026-12-21T08:00:00.000Z",
      readiness: { date: "2026-12-21", score: 70, checkedAt: "2026-12-21T08:00:00.000Z" },
    }),
  );
  let p = await loadPlan(e);
  p.ridesCheckedAt = "2026-12-21T09:00:00.000Z";
  p.readiness.checkedAt = "2026-12-21T09:00:00.000Z";
  await savePlan(e, p);
  assert(puts === 0, "kv: only the check times moved: the plan isn't written");
  p = await loadPlan(e);
  assert(
    p.ridesCheckedAt === "2026-12-21T09:00:00.000Z" && p.readiness.checkedAt === "2026-12-21T09:00:00.000Z",
    "kv: the next load in this instance gets the newer check times",
  );
  p.readiness.score = 60;
  await savePlan(e, p);
  assert(
    puts === 1 && JSON.parse(kv.get("watts:plan")).readiness.score === 60,
    "kv: a real change is written (with its check times)",
  );
  await savePlan(e, p);
  assert(puts === 1, "kv: saving the same plan again writes nothing");
  // another request wrote a different plan meanwhile: the noted times aren't put on it
  kv.set(
    "watts:plan",
    JSON.stringify({
      weeks: [],
      ridesCheckedAt: "2026-12-21T07:00:00.000Z",
      readiness: { date: "2026-12-21", score: 50 },
    }),
  );
  p = await loadPlan(e);
  p.ridesCheckedAt = "2026-12-21T10:00:00.000Z";
  await savePlan(e, p);
  kv.set("watts:plan", JSON.stringify({ weeks: [1], ridesCheckedAt: "2026-12-21T07:00:00.000Z" }));
  assert(
    (await loadPlan(e)).ridesCheckedAt === "2026-12-21T07:00:00.000Z",
    "kv: noted times only go back on the record they were noted for",
  );
  // riders' notes are their own
  const r1 = { USERS: scopedKV(K, "i9") };
  kv.set("watts:u:i9:plan", JSON.stringify({ weeks: [1], ridesCheckedAt: "2026-12-21T07:00:00.000Z" }));
  assert(
    (await loadPlan(r1)).ridesCheckedAt === "2026-12-21T07:00:00.000Z",
    "kv: one rider's noted times never land on another's plan",
  );
  // Garmin snapshot: written when Garmin's numbers changed, not when only `at` moved
  puts = 0;
  await putQuiet(e, "watts:garmin:2026-12-21", { date: "2026-12-21", at: "a1", bb: 50 }, ["at"]);
  await putQuiet(e, "watts:garmin:2026-12-21", { date: "2026-12-21", at: "a2", bb: 50 }, ["at"]);
  assert(
    puts === 1 && (await getQuiet(e, "watts:garmin:2026-12-21", ["at"])).at === "a2",
    "kv: a snapshot with the same numbers isn't written again, its new time is kept in memory",
  );
  await putQuiet(e, "watts:garmin:2026-12-21", { date: "2026-12-21", at: "a3", bb: 45 }, ["at"]);
  assert(puts === 2, "kv: new numbers are written");
  // a plain note (no AI answered) is retried after 20, 40, 80 and 160 min, then not again that day
  const day = "2026-12-21";
  const pn = {
    weeks: [],
    note: { date: day, plain: true, sig: null, at: new Date(Date.now() - 25 * 60e3).toISOString() },
  };
  assert(noteDue(pn, day), "kv: a plain note is retried after 20 min");
  pn.note.tries = 1;
  assert(!noteDue(pn, day), "kv: after a failed retry it waits 40 min");
  pn.note.at = new Date(Date.now() - 41 * 60e3).toISOString();
  assert(noteDue(pn, day), "kv: and then tries again");
  pn.note.tries = 4;
  pn.note.at = new Date(Date.now() - 600 * 60e3).toISOString();
  assert(!noteDue(pn, day), "kv: after 4 tries the plain note stays for the day");
  resetQuiet();
}
// --- one page view reads each KV key once (kvread.ts) ---
{
  const m = new Map([
    ["a", JSON.stringify({ x: 1 })],
    ["watts:plan", "{}"],
  ]);
  let reads = 0;
  const raw = {
    async get(k, t) {
      reads++;
      const v = m.get(k) ?? null;
      return v != null && t === "json" ? JSON.parse(v) : v;
    },
    async put(k, v) {
      m.set(k, v);
    },
    async delete(k) {
      m.delete(k);
    },
    async list() {
      return { keys: [] };
    },
  };
  const c = readCache(raw);
  const [p1, p2] = await Promise.all([c.kv.get("a", "json"), c.kv.get("a", "json")]);
  assert(
    reads === 1 && p1.x === 1 && p1 !== p2,
    "kvread: a key read twice in one view is read once, each caller gets its own copy",
  );
  p1.x = 9;
  assert(
    (await c.kv.get("a", "json")).x === 1 && (await c.kv.get("a")) === '{"x":1}',
    "kvread: changing one copy changes no other read; text reads share the same read",
  );
  await c.kv.put("a", JSON.stringify({ x: 2 }));
  assert((await c.kv.get("a", "json")).x === 2 && reads === 2, "kvread: a write forgets the key");
  await c.kv.delete("a");
  assert((await c.kv.get("a", "json")) === null, "kvread: a delete forgets the key");
  reads = 0;
  prefetch(c.kv, ["b", "c"]);
  await c.kv.get("b");
  await c.kv.get("c");
  assert(reads === 2, "kvread: prefetched keys aren't read again");
  const scoped = scopedKV(c.kv, "77");
  m.set("watts:u:77:plan", '{"r":1}');
  assert(
    (await scoped.get("watts:plan", "json")).r === 1 && scoped.scope === "watts:u:77:",
    "kvread: a rider's scoped store reads its own keys through the cache",
  );
  c.end();
  reads = 0;
  m.set("b", "new");
  assert(
    (await c.kv.get("b")) === "new" && reads === 1,
    "kvread: after the answer, reads go to KV again (background jobs see newer data)",
  );
}

// --- ride debrief (debrief.ts) ---
{
  const FTP = 220;
  // A ride along the workout: k(rep number, % FTP) scales each hard step's power; heart rate follows, plus `climb` beats per rep.
  const rideAlong = (w, k = () => 1, { climb = 0, late = 0, hr0 = 150 } = {}) => {
    const watts = new Array(late).fill(90),
      hr = new Array(late).fill(110);
    let rep = 0;
    for (const s of flatten(w.steps)) {
      const p = s.p ?? (s.from + s.to) / 2,
        work = p >= 80;
      if (work) rep++;
      for (let i = 0; i < s.d; i++) {
        const v = s.p ?? s.from + ((s.to - s.from) * i) / s.d;
        watts.push(Math.round(((FTP * v) / 100) * (work ? k(rep, i / s.d) : 1)));
        hr.push(Math.round(work ? hr0 + 10 + climb * (rep - 1) : hr0 - 20));
      }
    }
    return { watts, hr };
  };
  const reps = WORKOUTS.find(
    (w) =>
      w.cat === "threshold" &&
      (() => {
        const h = flatten(w.steps).filter((s) => (s.p ?? 0) >= 95);
        return (
          h.length >= 4 &&
          h.length <= 6 &&
          h.every((s) => s.d === h[0].d && s.p === h[0].p && s.d >= 240) &&
          flatten(w.steps).every((s) => (s.p ?? 0) < 80 || (s.p ?? 0) >= 95)
        );
      })(),
  );
  const N = flatten(reps.steps).filter((s) => (s.p ?? 0) >= 95).length;
  const even = rideAlong(reps);
  const de = debriefOf(reps.steps, even.watts, even.hr, FTP);
  assert(
    de.kind === "reps" &&
      de.reps.length === N &&
      de.n === N &&
      Math.abs(de.fade) < 1 &&
      de.moments.length === 2 &&
      de.moments.every((m) => m.tone === "good"),
    `debrief: ${reps.name} ridden to plan: all reps, a good start and a good end`,
  );
  const faded = rideAlong(reps, (r) => (r === N ? 0.92 : 1), { climb: 3 });
  const df = debriefOf(reps.steps, faded.watts, faded.hr, FTP);
  assert(
    df.moments
      .map((m) => m.title)
      .join("|")
      .match(/Right on target.*Heart rate started to climb.*last rep slipped to \d+ W/) &&
      df.fade >= 7 &&
      df.fade <= 9,
    `debrief: a fading last rep and a climbing heart rate are both found (${df.fade}%)`,
  );
  assert(
    df.moments.every((m, i) => !i || m.seg >= df.moments[i - 1].seg),
    "debrief: moments run from left to right, like their pins",
  );
  const hot = rideAlong(reps, (r) => (r === 1 ? 1.08 : r === N ? 0.93 : 1));
  const dh = debriefOf(reps.steps, hot.watts, hot.hr, FTP);
  assert(
    /strong start/i.test(dh.moments[0].title) && /Next time open at \d+ W/.test(dh.tip),
    "debrief: a first rep over target and a fade: open calmer next time",
  );
  const short = rideAlong(reps, (r) => (r === N ? 0.5 : 1));
  const ds = debriefOf(reps.steps, short.watts, short.hr, FTP);
  assert(
    ds.reps.length === N - 1 && ds.n === N && new RegExp(`^You did ${N - 1} of ${N} reps`).test(ds.tip),
    "debrief: a rep ridden easy counts as not done",
  );
  assert(!/slipped/.test(JSON.stringify(ds.moments)), "debrief: and isn't called a fade");
  // no power, no FTP, no steps: nothing to say
  assert(
    debriefOf(reps.steps, null, even.hr, FTP) === null &&
      debriefOf(reps.steps, even.watts, even.hr, null) === null &&
      debriefOf(null, even.watts, even.hr, FTP) === null,
    "debrief: none without power, FTP or a workout",
  );
  assert(debriefOf(reps.steps, even.watts, null, FTP).hr === null, "debrief: works without heart rate");
  // short reps: every second is needed, the 30 s trace can't say
  const tabata = workoutById("an-tabata-3");
  const micro = rideAlong(tabata, (rep) => (rep % 4 === 0 ? 0.99 : 0.95), { late: 8 });
  const efforts = debriefOf(tabata.steps, micro.watts, micro.hr, FTP).reps;
  assert(efforts.length === 24, "20/10s: stronger later reps do not displace completed efforts or openers");
  const partial = rideAlong(tabata, (rep) => (rep > 19 ? 0.3 : 0.96));
  assert(
    debriefOf(tabata.steps, partial.watts, partial.hr, FTP).reps.length === 16,
    "20/10s: an omitted final set stays missing",
  );
  const sprints = WORKOUTS.find((w) => w.name === "Anaerobic 10×30s");
  const sp = rideAlong(sprints, () => 1, { climb: 1 });
  const dsp = debriefOf(sprints.steps, sp.watts, sp.hr, FTP);
  assert(
    dsp.reps.length === 10 && dsp.d === 30 && dsp.reps[0].hr > 0,
    "debrief: 10×30s: ten reps, with their peak heart rate",
  );
  assert(
    debriefFromTrace(sprints.steps, { step: 30, ftp: FTP, w: traceOf(sp.watts), h: traceOf(sp.hr, true) }) === null,
    "debrief: none for 30 s reps from the 30 s trace",
  );
  const old = debriefFromTrace(reps.steps, { step: 30, ftp: FTP, w: traceOf(faded.watts), h: traceOf(faded.hr, true) });
  assert(old.reps.length === N && old.fade >= 5, "debrief: an older ride's trace is enough for long reps");
  // steady ride: drift
  const easy =
    workoutById("end-90") ||
    WORKOUTS.find((w) => w.cat === "endurance" && w.duration >= 5000 && flatten(w.steps).every((s) => (s.p ?? 0) < 80));
  const L = easy.duration,
    p = flatten(easy.steps)
      .filter((s) => s.p != null)
      .sort((a, b) => b.d - a.d)[0].p;
  const flat = new Array(L).fill(Math.round((FTP * p) / 100));
  const same = debriefOf(easy.steps, flat, new Array(L).fill(140), FTP);
  assert(
    same.kind === "steady" &&
      same.steady === 1 &&
      Math.abs(same.drift) < 0.1 &&
      /stayed with you/.test(same.moments[1].title),
    "debrief: a steady ride with a steady heart rate: no drift",
  );
  const dr = debriefOf(
    easy.steps,
    flat,
    flat.map((_, i) => Math.round(130 + (20 * i) / L)),
    FTP,
  );
  assert(
    dr.drift > 5 && dr.drift < 9 && /crept up/.test(dr.moments[1].title),
    `debrief: a climbing heart rate is drift (${dr.drift}%)`,
  );
  const spiky = flat.map((v, i) => (i % 900 < 60 && i > 900 ? 300 : v));
  assert(
    /above your FTP/.test(JSON.stringify(debriefOf(easy.steps, spiky, null, FTP).moments)),
    "debrief: time over FTP on an easy ride is named",
  );
  // stops (no power, no heart rate) don't count as riding
  const stop = [...flat.slice(0, 2000), ...new Array(1200).fill(0), ...flat.slice(2000)],
    stopH = [...new Array(2000).fill(140), ...new Array(1200).fill(0), ...new Array(L - 2000).fill(140)];
  assert(debriefOf(easy.steps, stop, stopH, FTP).steady === 1, "debrief: a café stop isn't riding out of range");
  // comparing
  assert(
    likeness(reps.id, reps.id) === 3 && likeness(reps.id, easy.id) === 0 && likeness(reps.id, sprints.id) === 0,
    "debrief: only alike workouts are compared",
  );
  const done = (date, workoutId) => ({ date, workoutId, status: "done", actual: { scored: { power: true } } });
  const plan = {
    weeks: [
      {
        sessions: [
          done("2026-12-01", reps.id),
          done("2026-12-08", easy.id),
          done("2026-12-15", reps.id),
          { ...done("2026-12-20", reps.id), status: "planned" },
        ],
      },
    ],
    past: [{ date: "2026-10-01", workoutId: reps.id }],
  };
  const cur = plan.weeks[0].sessions[2];
  assert(
    earlierLike(plan, cur)
      .map((x) => x.date)
      .join() === "2026-12-01,2026-10-01",
    "debrief: earlier rides like it, newest first, from the plan before too",
  );
  assert(
    pastRides(plan, "2026-12-22")
      .map((x) => x.date)
      .join() === "2026-10-01,2026-12-01,2026-12-08,2026-12-15",
    "debrief: a new plan takes along the done rides",
  );
  const c = compareRides(de, df, { date: "2026-12-01", workoutId: reps.id }, true);
  assert(
    c.rows[0][1].startsWith("+") &&
      c.rows[0][2] === true &&
      c.rows[1][2] === true &&
      /^Fade, was 8%$/.test(c.rows[2][0]),
    `debrief: more power at a lower heart rate is better (${JSON.stringify(c.rows)})`,
  );
  let writes = 0;
  const kv = {
    async get(k) {
      return k === "watts:ride:2026-12-01" ? { step: 30, ftp: FTP, w: [], d: df } : null;
    },
    async put() {
      writes++;
    },
  };
  const ld = await loadDebrief({ USERS: kv }, plan, "2026-12-15", { step: 30, ftp: FTP, w: [1], d: de });
  assert(
    ld.cmp.date === "2026-12-01" && ld.cmp.same && writes === 0,
    "debrief: opening a ride compares it and writes nothing",
  );
  {
    // Its power curve is in and has no best: kept, so the page doesn't ask Intervals.icu on every visit. Not in yet: asked again soon.
    const keepFetch = globalThis.fetch,
      ttl = [],
      kv2 = { get: async () => null, put: async (k, v, o) => void ttl.push(o.expirationTtl) };
    const ride = { ...cur, actual: { ...cur.actual, ride: { id: "r1" } } },
      its = { weeks: [{ sessions: [ride] }] };
    for (const id of ["r1", "other"]) {
      globalThis.fetch = async () =>
        Response.json({ secs: [60], curves: [{ id, start_date_local: ride.date + "T08:00:00", watts: [300] }] });
      await loadDebrief({ USERS: kv2 }, its, ride.date, { step: 30, ftp: FTP, w: [1], d: de }, { cred: "k" });
    }
    globalThis.fetch = keepFetch;
    assert(ttl.join() === 86400 * 30 + ",60", "debrief: no best is remembered once the ride's curve is in: " + ttl);
  }
  assert((await loadDebrief({ USERS: kv }, plan, "2026-12-20", null)) === null, "debrief: none for a ride still to do");
  // Today's After view: the same debrief, its pins as HTML above the stretched graph
  {
    const { homeWithPlan } = await import("../src/watts/today/todaypage.js");
    const day = { ...cur, actual: { ...cur.actual, time: 3600, load: 60, score: 8 } };
    const tp = {
      start: "2026-12-14",
      goal: { type: "fitness", date: "2027-03-01" },
      weeks: [{ n: 1, start: "2026-12-14", phase: "base", sessions: [day] }],
    };
    const show = async (debrief) =>
      (
        await homeWithPlan(
          {
            base: "/w",
            ftp: FTP,
            thr: { ftp: FTP },
            url: new URL("https://x/w/"),
            trace: { step: 30, ftp: FTP, w: traceOf(faded.watts), h: traceOf(faded.hr, true) },
            debrief,
          },
          tp,
          "2026-12-15",
        )
      ).text();
    const on = await show({ d: df, cmp: c, highlights: ["Best 5 minutes since June · 268 W"] }),
      pinsAt = [...(on.match(/<div class="hpins"[\s\S]*?<\/div>/)?.[0] || "").matchAll(/left:([\d.]+)%/g)].map(
        (m) => +m[1],
      );
    assert(
      /class="bests"[^]*<b>Best 5 minutes since June<\/b><span>268 W/.test(on),
      "debrief: Today shows the power best",
    );
    assert(
      on.includes('class="debrief"') &&
        pinsAt.length === df.moments.length &&
        pinsAt.every((v, i) => v >= 4 && v <= 96 && (!i || v - pinsAt[i - 1] >= 7.9)),
      `debrief: on Today's After view with its pins side by side (${pinsAt})`,
    );
    const off = await show(null);
    assert(
      !off.includes('class="debrief"') && !off.includes('class="hpins"'),
      "debrief: Today without one shows no empty part",
    );
  }
  const html = await dayPage(
    {
      base: "/watts-next",
      ftp: FTP,
      thr: { ftp: FTP },
      url: new URL("https://x/watts-next/day/2026-12-15"),
      trace: { step: 30, ftp: FTP, w: traceOf(faded.watts), h: traceOf(faded.hr, true) },
      debrief: { d: df, cmp: c },
    },
    {
      ...plan,
      start: "2026-11-30",
      weeks: [
        {
          n: 1,
          start: "2026-11-30",
          phase: "base",
          sessions: plan.weeks[0].sessions.map((s) => ({
            ...s,
            actual: { ...s.actual, time: 3600, load: 60, score: 8 },
          })),
        },
      ],
    },
    "2026-12-15",
    "2026-12-22",
  ).text();
  // Every library ride done as planned, or a few % under it, has all its reps (as planned: full marks for its steps), over-unders
  // and surges without a rest between them too.
  {
    const short = [];
    for (const w of WORKOUTS.filter((x) => x.sport !== "run" && x.id !== "test-ramp"))
      for (const k of [0.96, 1]) {
        const ride = flatten(w.steps).flatMap((s) => {
          const pct = s.p ?? (s.from + s.to) / 2;
          return new Array(Math.round(s.d)).fill(pct * 2.5 * (pct >= 80 ? k : 1));
        });
        const d = debriefOf(w.steps, ride, null, 250);
        if (d?.kind === "reps" && d.reps.length !== d.n) short.push(`${w.name} at ${k}: ${d.reps.length} of ${d.n}`);
        if (k === 1 && matchSteps(w.steps, ride, 250).some((m) => m.work && m.score < 0.9))
          short.push(`${w.name} at ${k}: a step`);
      }
    assert(!short.length, "debrief: a ride done as planned has every rep: " + short.join(", "));
  }
  // Ridden at FTP 221, FTP 226 since: the graph, steps and reps all name the watts of that day, and every rep has its row.
  {
    const { homeWithPlan } = await import("../src/watts/today/todaypage.js"),
      { dayData } = await import("../src/watts/today/daydata.js");
    const w = WORKOUTS.find((x) => x.name === "Anaerobic 10×30s"),
      watts = flatten(w.steps).flatMap((s) => new Array(s.d).fill(((s.p ?? (s.from + s.to) / 2) * 221) / 100)),
      d = debriefOf(w.steps, watts, null, 221),
      date = "2026-12-15",
      s = { date, workoutId: w.id, status: "done", actual: { time: 3060, load: 52, score: 9, ride: { ftp: 221 } } },
      p = {
        start: "2026-12-14",
        goal: { type: "fitness", date: "2027-03-01" },
        weeks: [{ n: 1, start: "2026-12-14", phase: "base", sessions: [s] }],
      },
      c = {
        base: "/w",
        ftp: 226,
        thr: { ftp: 226 },
        url: new URL("https://x/w/"),
        trace: { step: 30, ftp: 221, w: traceOf(watts), h: [] },
        debrief: { d, cmp: null },
      };
    const app = dayData(c, p, date, "2026-12-22").workout,
      pages = [
        await dayPage(c, p, date, "2026-12-22").text(),
        await (await homeWithPlan(c, p, date)).text(),
        JSON.stringify(app),
      ];
    assert(
      d.reps[0].target === 332 && pages.every((x) => x.includes("332 W") && !x.includes("339 W")),
      "debrief: a done ride keeps the watts of its own FTP after the FTP changed",
    );
    assert(
      app.done.debrief.reps.rows.map((r) => r.name).join() === "1,2,3,4,5,6,7,8,9,10" &&
        (pages[0].match(/<ol class="dbreps">[^]*?<\/ol>/)[0].match(/<li>/g) || []).length === 10,
      "debrief: rep by rep has a row for every rep",
    );
    const sets = WORKOUTS.find((x) => x.name === "20/10s 3×8"),
      ride = flatten(sets.steps).flatMap((s) => new Array(s.d).fill(((s.p ?? (s.from + s.to) / 2) * 221) / 100)),
      threes = { weeks: [{ sessions: [{ ...s, workoutId: sets.id }] }] },
      data = await loadDebrief({ USERS: kv }, threes, date, { d: debriefOf(sets.steps, ride, null, 221) });
    assert(
      debriefLines(data, date)
        .reps.rows.flatMap((r) => (r.set ? [r.set.name + " " + r.name] : []))
        .join() === "Set 1 1,Set 2 9,Set 3 17" && setSizes(w.steps, d.reps).length === 0,
      "debrief: 3×8 is split into its sets, one set isn't",
    );
    s.status = "planned";
    assert(
      JSON.stringify(dayData(c, p, date, date).workout).includes("339 W"),
      "debrief: a ride still to do uses today's FTP",
    );
  }
  assert(
    (html.match(/<div class="hpins"[^]*?<\/div>/)?.[0].match(/<i /g) || []).length === df.moments.length &&
      /Rep by rep/.test(html) &&
      /class="debrief"/.test(html) &&
      /Against the last time you did it/.test(html) &&
      /coach\?ask=/.test(html),
    "debrief: the day page shows it with a pin on the graph for each moment",
  );
  assert(
    / × \d+ min at a target of \d+ W/.test(debriefLine(df)) &&
      todayLine(
        {
          ...plan,
          weeks: [{ sessions: [{ ...cur, date: "2026-12-22", actual: { time: 3600, debrief: debriefLine(df) } }] }],
        },
        "2026-12-22",
      ).includes(debriefLine(df)),
    "debrief: the coach's note gets the reps",
  );
}

// --- the year in cards (year.tsx) ---
const testEnv = env;
{
  assert(
    recapYear("2026-12-01") === 2026 &&
      recapYear("2027-01-31") === 2026 &&
      recapYear("2027-02-01") === null &&
      recapYear("2026-11-30") === null,
    "year: on offer in December and January",
  );
  const a = (day, type, h, km = 0, o = {}) => ({
    id: day + type,
    type,
    name: type,
    start_date_local: day + "T08:00:00",
    moving_time: h * 3600,
    distance: km * 1000,
    ...o,
  });
  const list = [
    a("2025-12-31", "Ride", 9, 300), // the year before
    a("2026-01-01", "Ride", 2, 60, { icu_ftp: 200, icu_ctl: 20, total_elevation_gain: 400 }),
    a("2026-01-08", "VirtualRide", 1, 30, { icu_ftp: 210, icu_ctl: 22 }),
    a("2026-01-10", "Run", 1, 10, { icu_ctl: 23 }),
    a("2026-01-10", "WeightTraining", 1, 0, { icu_ctl: 23 }),
    a("2026-01-14", "Golf", 2, 9),
    a("2026-03-04", "Ride", 4, 120, { icu_ftp: 205, icu_ctl: 30, total_elevation_gain: 1500 }),
    a("2026-03-05", "Ride", 0.5, 8, { commute: true, icu_ftp: 205 }),
    { id: "stub", start_date_local: "2026-03-06T08:00:00" }, // Strava stub: no data
  ];
  const y = yearStats(list, 2026, "2026-12-22"),
    y4 = [1, 2, 3, 4].map((n) => a(`2026-12-0${n}`, "Ride", 1, 20));
  assert(y.sessions === 7 && y.hours === 11.5 && y.days === 6 && y.soFar, "year: only this year's real sessions count");
  assert(
    y.km === 228 && y.climb === 1900 && y.rides === 4 && y.runs === 1,
    "year: distance is rides and runs, not golf",
  );
  assert(
    y.streak === 3 && y.commutes === 1 && y.sports[0][0] === "Cycling" && y.sports.length === 4,
    `year: weeks in a row, commutes and sports (${y.streak}, ${y.commutes})`,
  );
  assert(
    y.longRide.km === 120 && y.longRun.km === 10 && y.bigWeek.start === "2026-03-02" && y.bigWeek.hours === 4.5,
    "year: the longest and biggest",
  );
  assert(
    y.ftp.first === 200 &&
      y.ftp.last === 205 &&
      y.dayHours.length === 365 &&
      y.dayHours[0] === 2 &&
      yearStats(list, 2026, "2027-01-05").soFar === false,
    "year: FTP, days, and a finished year isn't 'so far'",
  );
  assert(
    yearStats(y4, 2026, "2026-12-22") === null &&
      yearStats([...y4, y4[0]], 2026, "2026-12-22").sessions === 5 &&
      yearStats(null, 2026, "2026-12-22") === null,
    "year: five sessions make a story, four don't",
  );
  assert(
    y.clock === null && y.best.kind === "ride" && y.best.km === 120 && y.before === null,
    "year: no hour of the day from a few sessions; without load the longest is the biggest day",
  );
  let bad = "";
  try {
    new Function(YEAR_JS);
  } catch (e) {
    bad = String(e);
  }
  assert(!bad, "year: the page's script parses " + bad);

  // A whole year, by weekday (0 = Monday).
  const plusDay = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
  const whole = (y, f, to = `${y}-12-22`) => {
    const out = [];
    for (let d = `${y}-01-01`, i = 0; d <= to; d = plusDay(d, 1), i++)
      for (const x of f((new Date(d + "T12:00:00Z").getUTCDay() + 6) % 7, i, d) || [])
        out.push({ id: `w${i}`, name: "x", moving_time: 3600, ...x, start_date_local: d + (x.at || "T12:30:00") });
    return out;
  };
  const zt = (o) => ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7", "SS"].map((id) => ({ id, secs: o[id] || 0 }));
  const tell = (l, o = {}) => {
    const s = yearStats(l, 2026, "2026-12-22", o);
    return { s, t: yearType(l, s, "2026-12-22", o.watts ?? true) };
  };
  const names = {
    commuter: [
      "The Early Commuter",
      (w) =>
        w < 5 && [
          { type: "Ride", commute: true, distance: 5000, at: "T07:40:00" },
          { type: "Ride", commute: true, distance: 5000, at: "T17:40:00" },
        ],
    ],
    sweet: [
      "The Sweet Spot Specialist",
      (w) =>
        w % 3 === 0 && [
          { type: "Ride", distance: 30000, icu_zone_times: zt({ Z1: 600, Z2: 1200, Z3: 1200, Z4: 600, SS: 1400 }) },
        ],
    ],
    climber: ["The Weekend Climber", (w) => w > 4 && [{ type: "Ride", distance: 30000, total_elevation_gain: 600 }]],
    indoor: ["The Trainer Hero", (w) => w === 1 && [{ type: "VirtualRide", distance: 30000 }]],
    longRun: [
      "The Long Run Lover",
      (w) =>
        w === 6
          ? [{ type: "Run", moving_time: 6600, distance: 18000 }]
          : w === 2
            ? [{ type: "Run", distance: 10000 }]
            : null,
    ],
    easyRun: [
      "The Easy Miler",
      (w) => w % 3 === 1 && [{ type: "Run", distance: 9000, icu_hr_zone_times: [2000, 1500, 100, 0, 0] }],
    ],
    lifter: ["The Iron Regular", (w) => w % 3 === 1 && [{ type: "WeightTraining", at: "T18:30:00" }]],
    plain: ["The Steady Rider", (w) => w === 2 && [{ type: "Ride", distance: 25000 }]],
    evening: ["The Evening Runner", (w) => w === 2 && [{ type: "Run", distance: 8000, at: "T19:00:00" }]],
    fresh: ["The Fresh Start", (w, i) => i < 12 && [{ type: "Run", distance: 5000 }]],
  };
  for (const [k, [name, f]] of Object.entries(names)) {
    const { s, t } = tell(whole(2026, f));
    assert(
      t.name === name && t.line && t.facts.length >= 1 && t.facts.length <= 3,
      `year type: ${k} is ${name} (${t.name})`,
    );
    const cards = yearCards(s, t);
    assert(
      cards.at(-1).id === "summary" &&
        cards.at(-2).id === "type" &&
        [4, 6].includes(cards.at(-1).rows.length) &&
        cards.every((c) => !/undefined|NaN|null/.test(cardText(c) + JSON.stringify(c.rows))),
      `year type: ${k} has a whole story`,
    );
  }
  // Power that was only estimated, or a rider who trains by heart rate, isn't judged on watts.
  const hearts = whole(
    2026,
    (w) =>
      w % 3 === 0 && [
        {
          type: "Ride",
          distance: 30000,
          icu_ftp: 200,
          icu_weighted_avg_watts: 180,
          icu_zone_times: zt({ Z2: 1200, Z3: 1200, SS: 1400 }),
          icu_hr_zone_times: [1800, 1500, 100, 100, 0],
          icu_training_load: 50,
        },
      ],
  );
  assert(
    tell(hearts, { watts: false }).t.name === "The Endurance Engine" &&
      tell(hearts, { watts: false }).s.ftp === null &&
      tell(hearts, { watts: false }).s.best.np === null &&
      tell(hearts).s.best.np === 180,
    "year type: without power it's heart rate, and no watts are shown",
  );

  // Against last year, up to the same day; the steadiest stretch; fitness; the best day.
  const rode = (k) => (w, i) =>
    w % 2 === 0 &&
    !(i > 60 && i < 75) && [
      {
        type: "Ride",
        distance: k * 1000,
        icu_training_load: i === 200 ? 210 : 50,
        icu_ctl: 20 + i / 20,
        icu_ftp: 200,
        at: "T09:15:00",
      },
    ];
  const { s: two, t: tt } = tell(whole(2026, rode(40)), { before: whole(2025, rode(30), "2025-12-31") });
  assert(
    two.before.days < whole(2025, rode(30), "2025-12-31").length && two.clock.top === 9,
    "year: last year counts up to the same day",
  );
  assert(
    two.steady.days === 3 && two.steady.start === "2026-03-16" && two.steady.end === "2026-12-20",
    `year: the steadiest stretch starts after the break and leaves out a week not over yet (${JSON.stringify(two.steady)})`,
  );
  assert(
    two.best.load === 210 && two.best.date === "2026-07-20",
    "year: the biggest day is the one with the most load",
  );
  const graph = dayGraph(
    [
      { type: "watts", data: Array.from({ length: 900 }, (_, i) => (i < 450 ? 100 : 250)) },
      { type: "heartrate", data: new Array(900).fill(140) },
    ],
    200,
    (p) => (p > 100 ? 5 : 1),
  );
  assert(
    graph.kind === "power" &&
      graph.bars.length === 90 &&
      graph.bars[0] === 0.4 &&
      graph.zones[0] === 1 &&
      graph.zones[89] === 5,
    "year: the best day's power, coloured by zone",
  );
  assert(
    dayGraph(
      [{ type: "heartrate", data: Array.from({ length: 900 }, (_, i) => (i % 9 ? 120 + i / 30 : 0)) }],
      null,
      () => 1,
    ).kind === "hr" &&
      dayGraph([], 200, () => 1) === null &&
      dayGraph(null, null, () => 1) === null,
    "year: heart rate without power, nothing without either",
  );
  const cards = yearCards(two, tt, graph),
    by = (id) => cards.find((c) => c.id === id);
  assert(
    cards.map((c) => c.id).join() === "weeks,distance,days,clock,steady,best,fitness,before,type,summary" &&
      cards.every((c) => c.rows.length <= (c.id === "summary" ? 6 : 3)),
    "year: the story in order, few rows a card",
  );
  assert(
    by("before").big > 0 &&
      by("before").plus &&
      by("fitness").plus &&
      /in January to \d+ in December/.test(by("fitness").head),
    "year: what grew is the headline",
  );
  const less = yearCards(
    ...((x) => [x.s, x.t])(
      tell(whole(2026, rode(20)), {
        before: whole(2025, (w) => w % 2 === 0 && [{ type: "Ride", distance: 50000, moving_time: 7200 }]),
      }),
    ),
  ).find((c) => c.id === "before");
  assert(!less.plus && /^after \d/.test(less.head), "year: a smaller year isn't dressed up or told off");
  const falling = yearCards(
    ...((x) => [x.s, x.t])(tell(whole(2026, (w, i) => w % 2 === 0 && [{ type: "Ride", icu_ctl: 60 - i / 10 }]))),
  ).find((c) => c.id === "fitness");
  assert(
    !falling.plus && falling.big === 60 && /At your best/.test(falling.head),
    "year: fitness that went down shows its peak",
  );

  const memStore = () => {
    const m = new Map();
    return {
      get: async (k, as) => (as === "json" ? JSON.parse(m.get(k) ?? "null") : (m.get(k) ?? null)),
      put: async (k, v) => void m.set(k, v),
    };
  };
  // The page is the player; the story is asked for behind it.
  const shell = await (await yearPage({ base: "/watts-next" }, 2026, "2026-12-22")).text();
  assert(
    /<dialog id="yr"[^>]*data-src="\/watts-next\/year\/2026\/cards"/.test(shell) &&
      /href="\/watts-next\/progress"[^>]*>\s*← Progress/.test(shell),
    "year: the page opens without waiting for Intervals.icu",
  );
  const env = { USERS: memStore() };
  const story = async (reply, today = "2026-12-22", year = 2026) => {
    const real = globalThis.fetch,
      asked = [];
    globalThis.fetch = async (u) => (asked.push(String(u)), reply(String(u)));
    try {
      return { ...(await (await yearStory({ env, owner: { cred: "k" }, athlete: {} }, year, today)).json()), asked };
    } finally {
      globalThis.fetch = real;
    }
  };
  // Which years have enough training: looked up behind the page, and a year without it is never linked to.
  const look = async (reply, today) => {
    const real = globalThis.fetch;
    let asked = 0;
    globalThis.fetch = async () => (asked++, reply());
    try {
      await checkYears(env, { cred: "k" }, today);
    } finally {
      globalThis.fetch = real;
    }
    return asked;
  };
  const years = () => env.USERS.get("watts:years", "json"),
    rows = async (today) => String(YearRow({ base: "", today, years: await years() }));
  const y24 = [1, 2, 3, 4, 5].map((n) => a(`2024-05-0${n}`, "Ride", 1, 20)),
    down = () => new Response("", { status: 500 });
  assert(
    (await newYear(env, "2026-12-22")) === null && !/year/.test(await rows("2026-12-22")),
    "years: not known yet, so nothing is promised",
  );
  assert(
    (await look(down, "2026-12-20")) > 0 && (await years()) === null,
    "years: Intervals.icu not answering isn't no training",
  );
  await look(() => Response.json([]), "2026-12-20");
  assert(
    (await years()).list.length === 0 &&
      (await newYear(env, "2026-12-22")) === null &&
      !/year/.test(await rows("2026-12-22")),
    "years: no training, so no card and no rows",
  );
  assert((await look(() => Response.json([...y4, ...y24]), "2026-12-20")) === 0, "years: looked up once a day");
  await look(() => Response.json([...y4, ...y24]), "2026-12-21");
  assert(
    (await years()).list.join() === "2024" && (await newYear(env, "2026-12-22")) === null,
    "years: four sessions aren't a year",
  );
  assert(
    /href="\/year"/.test(await rows("2026-12-22")) && !/year\/2026/.test(await rows("2026-12-22")),
    "years: past years without this one",
  );
  await look(() => Response.json([...y4, y4[0]]), "2026-12-22");
  assert(
    (await years()).list.join() === "2026" &&
      /year\/2026"/.test(await rows("2026-12-22")) &&
      !/href="\/year"/.test(await rows("2026-12-22")),
    "years: this year without past years",
  );
  assert(
    (await look(down, "2026-12-28")) === 0 &&
      (await look(down, "2026-12-29")) > 0 &&
      (await years()).list.join() === "2026",
    "years: checked again after a week, and kept when that fails",
  );
  assert(
    /href="\/year"/.test(await rows("2027-02-10")) && !/year\/2026/.test(await rows("2027-02-10")),
    "years: a past year once it's over",
  );
  assert(
    (await newYear(env, "2026-12-22")) === 2026 && (await newYear(env, "2026-11-22")) === null,
    "year: Today brings it up in December",
  );
  assert(
    /be reached/.test((await story(() => new Response("", { status: 403 }))).error) &&
      (await newYear(env, "2026-12-22")) === 2026,
    "year: not reached, so not seen",
  );
  assert(
    /not enough training/.test((await story(() => Response.json(y4))).error) &&
      (await newYear(env, "2026-12-22")) === 2026,
    "year: too little to tell doesn't count as seen",
  );
  const few = await story((u) => Response.json(/oldest=2026/.test(u) ? [...y4, y4[0]] : []));
  assert(
    few.cards.at(-1).id === "summary" && few.cards.every((c) => !/undefined|NaN/.test(c.say)),
    "year: a story from five rides",
  );
  await env.USERS.put("watts:year", "2025");
  const full = await story((u) =>
    Response.json(
      /streams/.test(u)
        ? [{ type: "watts", data: new Array(900).fill(200) }]
        : /oldest=2025/.test(u)
          ? whole(2025, rode(30))
          : whole(2026, rode(40)),
    ),
  );
  assert(
    full.cards.length === 10 &&
      full.cards.every((c) => c.say) &&
      full.asked.length === 3 &&
      full.asked.some((u) => /oldest=2025-01-01&newest=2025-12-22/.test(u)),
    "year: three requests make the story",
  );
  assert(
    (await newYear(env, "2026-12-23")) === null &&
      (await newYear(env, "2027-01-05")) === null &&
      (await env.USERS.put("watts:years", JSON.stringify({ list: [2027, 2026], at: "2027-12-05" })),
      await newYear(env, "2027-12-05")) === 2027,
    "year: once opened, Today leaves it be until next December",
  );
  const past25 = { USERS: memStore() };
  await sawYear(past25, 2026);
  await sawYear(past25, 2025);
  assert((await past25.USERS.get("watts:year")) === "2026", "year: an older year doesn't take the newer one's place");
  // "No thanks" on Today, and the cards' own address.
  {
    const seen = store.get("watts:year"),
      offer = recapYear(gToday);
    store.delete("watts:year");
    assert(
      !/Watch it/.test(await (await req("/watts-next/")).text()),
      "year: no card on Today without the training for it",
    );
    store.set("watts:years", JSON.stringify({ list: [offer], at: "2999-01-01" }));
    const news = (h) => (h.match(/class="fsteps|class="lesson|class="daily/g) || []).length,
      home = await (await req("/watts-next/")).text();
    assert(
      /href="\/watts-next\/year\/20\d\d"[^>]*>\s*Watch it/.test(home) === !!offer && (!offer || news(home) === 1),
      "year: Today shows the card alone",
    );
    await post("/watts-next/news", { year: "no" });
    assert(store.get("watts:year") === (offer ? String(offer) : undefined), "year: no thanks is remembered");
    store.set("watts:year", seen);
    // Today looks the years up behind the page when it's time.
    store.set("watts:years", JSON.stringify({ list: [], at: "2020-01-01" }));
    const waits = [],
      real = globalThis.fetch,
      asked = [];
    globalThis.fetch = async (u, init) =>
      /fields=type,start_date_local,moving_time$/.test(String(u)) ? (asked.push(u), Response.json(y24)) : real(u, init);
    try {
      await worker.fetch(new Request(O + "/watts-next/", { headers: { cookie } }), testEnv, {
        waitUntil: (p) => waits.push(p),
      });
      await Promise.all(waits);
    } finally {
      globalThis.fetch = real;
    }
    assert(
      asked.length === 1 && JSON.parse(store.get("watts:years")).list.join() === "2024",
      "years: looked up behind Today",
    );
    store.set("watts:years", JSON.stringify({ list: [], at: "2999-01-01" }));
    const r = await req("/watts-next/year/2020/cards");
    assert(
      r.status === 200 && r.headers.get("cache-control") === "no-store" && /json/.test(r.headers.get("content-type")),
      "year: the cards are asked for at their own address, and not kept",
    );
  }
  const old = [
    ...list,
    ...[1, 2, 3, 4, 5].map((n) => a(`2024-05-0${n}`, n === 5 ? "Golf" : "Ride", 2, 50)),
    a("2024-05-09", "Ride", 0, 0),
  ];
  const past = pastYears(old, "2027-02-10");
  assert(
    JSON.stringify(past.map((p) => [p.year, p.sessions, p.hours, p.km])) ===
      JSON.stringify([
        [2026, 7, 11.5, 228],
        [2024, 5, 10, 200],
      ]),
    "past years: newest first, same numbers as the cards, thin years left out " + JSON.stringify(past),
  );
  assert(
    pastYears(old, "2026-12-31")
      .map((p) => p.year)
      .join() === "2024" && pastYears(null, "2026-12-31").length === 0,
    "past years: the year that isn't over isn't one",
  );
  const page = async (fn, reply) => {
    const real = globalThis.fetch;
    globalThis.fetch = async () => reply();
    try {
      return await (await fn()).text();
    } finally {
      globalThis.fetch = real;
    }
  };
  const ctx = { base: "/watts-next", owner: { cred: "k" } };
  const lp = await page(
    () => pastYearsPage(ctx, "2027-02-10"),
    () => Response.json(old),
  );
  assert(
    /href="\/watts-next\/year\/2026"/.test(lp) && /href="\/watts-next\/year\/2024"/.test(lp) && !/year\/2025"/.test(lp),
    "past years: a row per year",
  );
  assert(
    /No past years yet/.test(
      await page(
        () => pastYearsPage(ctx, "2027-02-10"),
        () => Response.json([]),
      ),
    ) &&
      /be reached/.test(
        await page(
          () => pastYearsPage(ctx, "2027-02-10"),
          () => new Response("", { status: 500 }),
        ),
      ),
    "past years: nothing yet and not reachable are told apart",
  );
  const back = async (today) =>
    /href="\/watts-next\/year"[^>]*>\s*← Past years/.test(
      await page(
        () => yearPage(ctx, 2026, today),
        () => Response.json(old),
      ),
    );
  assert(!(await back("2027-01-10")) && (await back("2027-02-10")), "year: goes back to where it was opened from");
}

// Season simulator (season.ts, seasonpage.tsx): the change on a copy, apply, undo and cancel.
{
  const plus = (d, k) => new Date(Date.parse(d + "T12:00:00Z") + k * 864e5).toISOString().slice(0, 10);
  const today = "2026-12-23"; // a Wednesday
  const make = (goal, days, strength, level = "intermediate") => {
    const p = generatePlan({ goal: { ...goal }, level, days, strength }, "2026-12-07");
    p.readiness = { date: today, ctl: 40, atl: 45 };
    return p;
  };
  const ev = { type: "event", name: "Fondo", date: "2027-04-03", focus: "endurance" };
  const five = { 2: 60, 3: 60, 5: 60, 6: 120, 7: 90 };
  const Q = (o) => new URLSearchParams(o);
  const ids = (p) =>
    allSessions(p)
      .map((x) => `${x.date}:${x.workoutId}:${x.status}`)
      .join("|");
  let combos = 0;
  const bad = [];
  for (const goal of [
    ev,
    { ...ev, focus: "race" },
    { type: "ftp" },
    { type: "event", sport: "run", name: "Half", date: "2027-04-04", focus: "half" },
  ])
    for (const [days, strength] of [
      [five, [1, 4]],
      [five, []],
      [{ 1: 60, 2: 60, 3: 90, 4: 60, 5: 60, 6: 180 }, []],
      [{ 2: 45, 6: 120 }, [4]],
    ])
      for (const level of ["beginner", "advanced"]) {
        const plan0 = make(goal, days, strength, level);
        const before = ids(plan0),
          known = windowProblems(plan0, today, plan0.goal.date);
        for (const q of [
          { do: "off" },
          { do: "off", from: "2026-12-23", days: "3" },
          { do: "off", from: "2027-01-08", days: "5" },
          { do: "off", from: "2027-02-10", days: "21" },
          { do: "off", from: "2027-03-25", days: "14" },
          { do: "skip" },
          { do: "add" },
          { do: "hours" },
          { do: "hours", hours: "10", weeks: "0" },
          { do: "hours", hours: "2", weeks: "0" },
        ]) {
          combos++;
          const at = JSON.stringify([goal.focus || goal.type, days, level, q]);
          const wi = parseWhatIf(Q(q), plan0, today);
          const sim = simulate(plan0, wi, today);
          if (ids(plan0) !== before) bad.push("touched the real plan " + at);
          const ss = allSessions(sim.plan);
          if (wi.kind === "off" && ss.some((x) => x.date >= wi.from && x.date <= wi.to && x.status === "planned"))
            bad.push("ride on a day off " + at);
          if (ss.some((x) => plan0.goal.type === "event" && x.date >= plan0.goal.date))
            bad.push("ride on race day " + at);
          const fresh = [...windowProblems(sim.plan, today, plan0.goal.date)].filter((x) => !known.has(x));
          if (fresh.length) bad.push(fresh.join(",") + " " + at);
          const real = JSON.parse(JSON.stringify(plan0));
          commitWhatIf(real, wi, today, "x");
          if (ids(real) !== ids(sim.plan)) bad.push("apply differs from the preview " + at);
          undoWhatIf(real, today);
          if (
            ids(real) !== before ||
            JSON.stringify(real.days) !== JSON.stringify(plan0.days) ||
            real.timeOff ||
            real.simUndo
          )
            bad.push("undo " + at);
          if (/NaN|undefined/.test(verdict(sim, today))) bad.push("verdict " + at);
        }
      }
  assert(
    !bad.length,
    `season: ${combos} changes keep the rules, preview = apply, undo puts all back${bad.length ? ": " + bad.length + " bad, " + bad.slice(0, 6).join(" ; ") : ""}`,
  );
  const p = make(ev, five, [1, 4]);
  const off = simulate(p, parseWhatIf(Q({ do: "off", from: "2027-01-04", days: "10" }), p, today), today);
  const last = (x) => x[x.length - 1];
  const back = off.next.find((x) => x.d === "2027-01-14"),
    was = off.base.find((x) => x.d === "2027-01-14");
  assert(
    back.ctl < was.ctl - 4 &&
      last(off.next).ctl <= last(off.base).ctl &&
      was.ctl - back.ctl > last(off.base).ctl - last(off.next).ctl,
    "season: 10 days off dips fitness, most of it back by race day",
  );
  assert(
    off.weeks.every(({ w }) => ["2027-01-04", "2027-01-11"].includes(w.start) || w.start === "2027-01-18"),
    "season: only the weeks around the time off change",
  );
  assert(
    !allSessions(off.plan).some((x) => x.date > "2027-01-13" && x.date <= "2027-01-16" && isHardW(x)),
    "season: the first 3 days back are easy",
  );
  assert(
    isTimeOff(off.plan, "2027-01-05") && !isTimeOff(off.plan, "2027-01-15"),
    "season: days off are marked as time off",
  );
  assert(
    raceOutlook(p, today).fit.ctl === last(projectFitness(p, today)).ctl,
    "season: the race countdown and the simulator agree",
  );
  // A new usual week keeps the time off; cancelling opens the days again.
  const kept = JSON.parse(JSON.stringify(off.plan));
  replanFuture(kept, { days: { 2: 90, 4: 90, 6: 150 }, strength: [] }, today);
  keepTimeOff(kept, today);
  const inOff = (x) => x.date >= "2027-01-04" && x.date <= "2027-01-13";
  assert(
    !allSessions(kept).some(inOff) && allSessions(kept).some((x) => x.date === "2027-01-16"),
    "season: a new usual week is planned around the time off",
  );
  assert(
    cancelTimeOff(kept, "2027-01-04", today) &&
      allSessions(kept).filter(inOff).length >= 3 &&
      !kept.timeOff &&
      !kept.weeks.some((w) => w.days),
    "season: cancelling time off plans those days again",
  );
  // A full week has no room for another ride.
  const busy = make(ev, { 1: 60, 2: 60, 3: 60, 4: 60, 5: 60, 6: 120 }, []);
  const full = simulate(busy, parseWhatIf(Q({ do: "add" }), busy, today), today);
  assert(
    !worthApplying(full) && /already full/.test(verdict(full, today)),
    "season: a full week says there's no room for another ride",
  );
  const roomy = make(ev, { 2: 60, 6: 120, 7: 90 }, []);
  const more = simulate(roomy, parseWhatIf(Q({ do: "add", dow: "4", mins: "90" }), roomy, today), today);
  assert(
    worthApplying(more) &&
      last(more.next).ctl > last(more.base).ctl &&
      more.plan.days[4] === 90 &&
      !allSessions(more.plan).some((x) => x.date < "2026-12-28" && x.date === "2026-12-24"),
    "season: another ride a week from Monday lifts fitness",
  );
  assert(
    usualHours({ days: scaleDays(five, 4) }) === 4 &&
      usualHours({ days: scaleDays(five, 10) }) === 10 &&
      Object.keys(scaleDays(five, 2)).length === 2,
    "season: hours a week spread over the usual days",
  );
  const odd = parseWhatIf(Q({ do: "off", from: "2020-13-99", days: "999" }), p, today),
    late = parseWhatIf(Q({ do: "off", from: "2027-12-01", days: "21" }), p, today);
  assert(
    odd.from === "2026-12-28" && odd.to === "2027-01-06" && late.from === "2027-04-02" && late.to === "2027-04-02",
    "season: odd dates are put right, and time off ends before the event",
  );
  assert(simulate({ ...p, readiness: null }, odd, today) === null, "season: no numbers without today's fitness");
  // Calendar: days that lose their ride leave it, the others keep their event.
  const cal = make(ev, five, [1, 4]);
  allSessions(cal)
    .filter((x) => x.date >= today && x.date < "2027-01-06")
    .forEach((x, i) => ((x.eventId = 100 + i), (x.synced = x.workoutId)));
  const evs = Object.fromEntries(
    allSessions(cal)
      .filter((x) => x.eventId)
      .map((x) => [x.date, x.eventId]),
  );
  commitWhatIf(cal, { kind: "off", from: "2026-12-26", to: "2026-12-28" }, today, "x");
  assert(
    cal.pendingDeletes.includes(evs["2026-12-26"]) &&
      cal.pendingDeletes.includes(evs["2026-12-27"]) &&
      !cal.pendingDeletes.includes(evs["2026-12-23"]),
    "season: rides on days off leave the calendar",
  );
  undoWhatIf(cal, today);
  assert(
    allSessions(cal).find((x) => x.date === "2026-12-26" && !x.eventId && !x.synced),
    "season: undo sends those rides again",
  );

  // The page and its buttons, end to end.
  const saved = store.get("watts:plan");
  const tzToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Vilnius" }).format(new Date());
  const live = generatePlan(
    { goal: { ...ev, date: plus(mondayOf(tzToday), 15 * 7 + 5) }, level: "intermediate", days: five, strength: [1, 4] },
    tzToday,
  );
  live.readiness = { date: tzToday, ctl: 40, atl: 45 };
  store.set("watts:plan", JSON.stringify(live));
  let html = await (await req("/watts-next/plan")).text();
  assert(html.includes("/plan/whatif"), "season: the Plan page links to the simulator");
  html = await (await req("/watts-next/plan/whatif")).text();
  assert(
    html.includes("Your season ahead") &&
      html.includes("10 days off") &&
      html.includes("Use this version") &&
      html.includes('class="ln l-base"') &&
      JSON.parse(store.get("watts:plan")).timeOff === undefined,
    "season: the page shows both lines and saves nothing",
  );
  for (const m of html.match(/<script>[\s\S]*?<\/script>/g)) new Function(m.slice(8, -9));
  for (const k of ["skip", "add", "hours"])
    assert((await req("/watts-next/plan/whatif?do=" + k)).status === 200, "season: page for " + k);
  const from = plus(mondayOf(tzToday), 21);
  let r = await post("/watts-next/plan/whatif", { do: "off", from, days: "7" });
  let now = JSON.parse(store.get("watts:plan"));
  assert(
    r.headers.get("location").includes("/plan?applied=1") &&
      now.timeOff[0].from === from &&
      !allSessions(now).some((x) => x.date >= from && x.date <= plus(from, 6)),
    "season: Apply takes the rides off",
  );
  html = await (await req("/watts-next/plan?applied=1")).text();
  assert(
    html.includes("7 days off from") && html.includes(">Undo") && html.includes("Time off"),
    "season: the Plan page shows the time off and offers Undo",
  );
  r = await post("/watts-next/plan/whatif", { undo: "1" });
  now = JSON.parse(store.get("watts:plan"));
  assert(
    r.headers.get("location").includes("undone=1") &&
      !now.timeOff &&
      allSessions(now).some((x) => x.date >= from && x.date <= plus(from, 6)),
    "season: Undo puts them back",
  );
  await post("/watts-next/plan/whatif", { do: "off", from, days: "7" });
  r = await post("/watts-next/plan/whatif", { cancel: from });
  now = JSON.parse(store.get("watts:plan"));
  assert(
    r.headers.get("location").includes("offgone=1") &&
      !now.timeOff &&
      allSessions(now).filter((x) => x.date >= from && x.date <= plus(from, 6)).length >= 3,
    "season: time off can be cancelled later",
  );
  r = await post("/watts-next/plan/whatif", { cancel: "2000-01-01" });
  assert(r.headers.get("location").includes("/plan/whatif?err=1"), "season: an old button says it can't be done");
  if (saved) store.set("watts:plan", saved);
  else store.delete("watts:plan");
}

// --- notifications (push.ts, notify.ts) ---
{
  const push = await import("../src/watts/messages/push.js");
  const { b64url } = await import("../src/util.js");
  const tell = await import("../src/watts/messages/notify.js");
  const { readFileSync } = await import("node:fs");
  const u = push.unb64url;
  // RFC 8291's own example (appendix A): the same keys and salt give the same bytes.
  const jwk = (pub, d) => ({
    kty: "EC",
    crv: "P-256",
    x: b64url(u(pub).slice(1, 33)),
    y: b64url(u(pub).slice(33)),
    ...(d ? { d } : {}),
  });
  const ec = (j, use) => crypto.subtle.importKey("jwk", j, { name: "ECDH", namedCurve: "P-256" }, true, use);
  const asPub = "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8";
  const uaPub = "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
    uaKey = "q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94",
    auth = "BTBZMqHH6r4Tts7J_aSIgg";
  const pair = {
    publicKey: await ec(jwk(asPub), []),
    privateKey: await ec(jwk(asPub, "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw"), ["deriveBits"]),
  };
  const body = await push.encrypt(
    "When I grow up, I want to be a watermelon",
    { p256dh: uaPub, auth },
    { pair, salt: u("DGv6ra1nlYgDCS1FRnbzlw") },
  );
  assert(
    b64url(body) ===
      "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
    "push: encrypts exactly as the RFC 8291 example",
  );

  // What the device does with a message: open it with its own key.
  const open = async (bytes) => {
    const salt = bytes.slice(0, 16),
      theirs = bytes.slice(21, 86);
    const hk = async (s, ikm, info, n) =>
      new Uint8Array(
        await crypto.subtle.deriveBits(
          { name: "HKDF", hash: "SHA-256", salt: s, info },
          await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]),
          n * 8,
        ),
      );
    const sec = new Uint8Array(
      await crypto.subtle.deriveBits(
        {
          name: "ECDH",
          public: await crypto.subtle.importKey("raw", theirs, { name: "ECDH", namedCurve: "P-256" }, false, []),
        },
        await ec(jwk(uaPub, uaKey), ["deriveBits"]),
        256,
      ),
    );
    const e = (x) => new TextEncoder().encode(x);
    const ikm = await hk(u(auth), sec, new Uint8Array([...e("WebPush: info\0"), ...u(uaPub), ...theirs]), 32);
    const key = await crypto.subtle.importKey(
      "raw",
      await hk(salt, ikm, e("Content-Encoding: aes128gcm\0"), 16),
      "AES-GCM",
      false,
      ["decrypt"],
    );
    const pt = new Uint8Array(
      await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: await hk(salt, ikm, e("Content-Encoding: nonce\0"), 12) },
        key,
        bytes.slice(86),
      ),
    );
    return JSON.parse(new TextDecoder().decode(pt.slice(0, -1)));
  };

  assert(
    push.validSub({ endpoint: "https://web.push.apple.com/abc", keys: { p256dh: uaPub, auth } }) &&
      push.validSub({ endpoint: "https://fcm.googleapis.com/fcm/send/x", keys: { p256dh: uaPub, auth } }),
    "push: Apple's and Google's push services are accepted",
  );
  assert(
    !push.validSub({ endpoint: "https://evil.example/x", keys: { p256dh: uaPub, auth } }) &&
      !push.validSub({ endpoint: "https://push.apple.com.evil.example/x", keys: { p256dh: uaPub, auth } }) &&
      !push.validSub({ endpoint: "http://web.push.apple.com/x", keys: { p256dh: uaPub, auth } }) &&
      !push.validSub({ endpoint: "https://web.push.apple.com/x", keys: { p256dh: "AAAA", auth } }),
    "push: any other address or a bad key is refused",
  );

  // End to end through the pages, with a pretend push service.
  const realFetch = globalThis.fetch;
  const sent = [];
  let answer = 201,
    curves = null;
  globalThis.fetch = async (url, init = {}) => {
    if (String(url).startsWith("https://web.push.apple.com/")) {
      sent.push({ url: String(url), h: init.headers, body: new Uint8Array(init.body) });
      return new Response("", { status: answer });
    }
    if (String(url).includes("/activity-power-curves?")) return Response.json(curves);
    return realFetch(url, init);
  };
  const keep = new Map(store),
    keepA = MOCKA,
    keepW = MOCKW,
    keepCookie = cookie;
  r = await post("/watts-next/login", { token: "admintok" });
  cookie = r.headers.get("set-cookie").split(";")[0];
  html = await (await req("/watts-next/settings")).text();
  const pub = html.match(/data-key="([^"]+)"/)[1];
  assert(
    html.includes('id="notifications"') && u(pub).length === 65 && JSON.parse(store.get("watts:vapid")).pub === pub,
    "push: Settings has the Notifications row and the site's key",
  );
  html = await (await req("/watts-next/settings")).text();
  assert(html.includes(`data-key="${pub}"`), "push: the key pair is made once");
  for (const [, js] of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) new Function(js);
  const json = (path, x) =>
    req(path, { method: "POST", headers: { origin: O, "content-type": "application/json" }, body: JSON.stringify(x) });
  const dev = { endpoint: "https://web.push.apple.com/dev1", keys: { p256dh: uaPub, auth } };
  assert(
    (await json("/watts-next/push/on", { ...dev, endpoint: "https://evil.example/" })).status === 400 &&
      !store.get("watts:push"),
    "push: a device with a strange address isn't saved",
  );
  assert(
    (await (await json("/watts-next/push/on", dev)).json()).ok && JSON.parse(store.get("watts:push")).subs.length === 1,
    "push: a device is saved",
  );
  await json("/watts-next/push/on", dev);
  assert(JSON.parse(store.get("watts:push")).subs.length === 1, "push: the same device is kept once");
  assert(
    (await (await json("/watts-next/push/test", dev)).json()).ok && (await open(sent[0].body)).title === "It works",
    "push: the test message reaches the device and opens with its key",
  );
  {
    const [, tok, k] = sent[0].h.Authorization.match(/^vapid t=([^,]+), k=(.+)$/);
    const [a, b, sig] = tok.split(".");
    const claims = JSON.parse(new TextDecoder().decode(u(b)));
    const vk = await crypto.subtle.importKey("raw", u(k), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    assert(
      k === pub &&
        claims.aud === "https://web.push.apple.com" &&
        claims.exp - Date.now() / 1000 < 86400 &&
        /^https:/.test(claims.sub) &&
        (await crypto.subtle.verify(
          { name: "ECDSA", hash: "SHA-256" },
          vk,
          u(sig),
          new TextEncoder().encode(a + "." + b),
        )),
      "push: signed for that push service with the site's key, for less than a day",
    );
    assert(sent[0].h.TTL && sent[0].h["Content-Encoding"] === "aes128gcm", "push: has a TTL and the encoding");
  }

  // Today's workout changed.
  const T = "2026-12-22";
  const mk = (sessions, extra = {}) => ({
    id: "p",
    goal: { type: "ftp" },
    days: { 1: 60, 2: 60 },
    weeks: [{ n: 1, start: "2026-12-21", phase: "build", recovery: false, sessions }],
    ...extra,
  });
  const hard = workoutById("ss-2x20"),
    easy = workoutById("end-60");
  const slept = {
    date: T,
    band: "ease",
    reasons: [
      { delta: -15, text: "only 5 h 10 of sleep" },
      { delta: -12, text: "HRV 42 ms, -15% on your norm" },
      { delta: 3, text: "form +6: fresh" },
    ],
  };
  const was = { id: "ss-2x20", done: false };
  let msg = tell.changeMessage(
    mk([{ date: T, workoutId: "end-60", status: "planned", original: "ss-2x20" }], { readiness: slept }),
    was,
    T,
  );
  assert(
    msg.title === "Short night, new plan" &&
      msg.body ===
        `Now: ${easy.name}, 60 min\nWas: ${hard.name} (tap to keep it)\nWhy: Only 5 h 10 of sleep, HRV 42 ms (-15% on your norm)` &&
      msg.path === "/",
    "change: says why, what it is now and what it was: " + msg.body,
  );
  assert(
    tell.changeMessage(mk([{ date: T, workoutId: "ss-2x20", status: "planned" }], { readiness: slept }), was, T) ===
      null,
    "change: nothing when today is the same",
  );
  assert(
    tell.changeMessage(mk([{ date: T, workoutId: "ss-2x20", status: "done" }], { readiness: slept }), was, T) === null,
    "change: nothing when the workout is done",
  );
  msg = tell.changeMessage(
    mk(
      [
        { date: T, workoutId: "ss-2x20", status: "skipped", adapted: "rest-day" },
        { date: "2026-12-24", workoutId: "ss-2x20", status: "planned", adapted: "moved" },
      ],
      { readiness: { ...slept, band: "rest" } },
    ),
    was,
    T,
  );
  assert(
    msg.title === "Rest day today" &&
      msg.body.startsWith(`Moved: ${hard.name}, to Thursday\nWhy: `) &&
      msg.path === "/day/" + T,
    "change: a rest day says where the workout went",
  );
  msg = tell.changeMessage(
    mk([{ date: T, workoutId: "ss-2x20", status: "planned" }], {
      log: [{ at: T, date: T, text: `Changed ${T} from A to B. You asked for more and your legs are ready.` }],
    }),
    { id: "end-60", done: false },
    T,
  );
  assert(
    msg.title === "New plan for today" &&
      msg.body.endsWith("\nWhy: You asked for more and your legs are ready") &&
      !msg.body.includes("tap to keep"),
    "change: a harder one gives the coach's own reason",
  );
  const eased = mk([{ date: T, workoutId: "end-60", status: "planned", original: "ss-2x20" }], { readiness: slept });
  store.set("watts:plan", JSON.stringify(eased));
  sent.length = 0;
  assert(
    !(await tell.tellChange(D1.wrap(env), eased, was, T, "Europe/Vilnius", 5)) &&
      sent.length === 0 &&
      JSON.parse(store.get("watts:push")).pending,
    "change: held back before 6 in the morning",
  );
  assert(
    (await tell.tellPending(D1.wrap(env), T, "Europe/Vilnius", 9)) &&
      (await open(sent[0].body)).title === "Short night, new plan" &&
      !JSON.parse(store.get("watts:push")).pending,
    "change: and sent by the next run",
  );
  assert(
    !(await tell.tellChange(D1.wrap(env), eased, was, T, "Europe/Vilnius", 9)) && sent.length === 1,
    "change: the same change is sent once",
  );
  await tell.tellChange(
    D1.wrap(env),
    { ...eased, weeks: mk([{ date: T, workoutId: "rec-30", status: "planned" }]).weeks },
    was,
    T,
    "Europe/Vilnius",
    5,
  );
  assert(
    !(await tell.tellPending(D1.wrap(env), T, "Europe/Vilnius", 9)) &&
      sent.length === 1 &&
      !JSON.parse(store.get("watts:push")).pending,
    "change: a held message that's out of date is dropped",
  );

  // A new best: only against enough rides, and only when nothing was better for 8 weeks.
  const past = Array.from({ length: 12 }, (_, i) => ({
    id: "o" + i,
    start_date_local: `2026-${String(11 - Math.floor(i / 2)).padStart(2, "0")}-1${i % 2}T10:00:00`,
    watts: [400, 300, 200, 180, 160],
  }));
  const curve = (watts, rides = past) => ({
    secs: [15, 60, 300, 1200, 3600],
    curves: [{ id: "new", start_date_local: "2026-12-21T18:00:00", watts }, ...rides],
  });
  past[11].watts = [900, 300, 275, 180, 160]; // June
  assert(past[11].start_date_local.startsWith("2026-06"), "(the June ride)");
  let best = tell.bestMessage(curve([300, 200, 268, 170]), T, { new: "Evening climb" });
  assert(
    best.msg.title === "Best 5 minutes since June" &&
      best.msg.body === "Power: 268 W for 5 min\nWorkout: Evening climb\nStrong work!" &&
      best.msg.path === "/day/2026-12-21",
    "best: since the month that was better: " + best.msg.title,
  );
  assert(best.highlights[0] === "Best 5 minutes since June · 268 W", "debrief: duration, comparison and watts");
  assert(!powerBests(curve([300, 200, 268, 170]), T, "other"), "debrief: never borrow another ride's best");
  best = tell.bestMessage(curve([300, 310, 280, 170]), T);
  assert(
    best.msg.title === "Best 5 minutes in 6 months" && best.msg.body.includes("\nAlso a best: 310 W for 1 min\n"),
    "best: nothing better in all the rides there are, and a second one",
  );
  assert(
    tell.bestMessage(curve([300, 200, 190, 170]), T) === null &&
      tell.bestMessage(curve([999, 999, 999, 999], past.slice(0, 5)), T) === null,
    "best: nothing for an ordinary ride, or with few rides to compare",
  );
  curves = curve([300, 200, 268, 170]);
  sent.length = 0;
  assert(
    (await tell.tellBest(D1.wrap(env), { cred: "k" }, T, null)) &&
      !(await tell.tellBest(env, { cred: "k" }, T, null)) &&
      sent.length === 1,
    "best: sent once per ride",
  );

  // The week.
  const S = "2026-12-27";
  const done = (d) => ({ date: d, workoutId: "end-60", status: "done" });
  const wk = (recovery, extra = {}) => ({
    ...mk(
      [
        done("2026-12-22"),
        done("2026-12-24"),
        { date: "2026-12-25", workoutId: "ss-2x20", status: "skipped", adapted: "rest-day" },
        done("2026-12-26"),
        { date: S, workoutId: "end-60", status: "missed" },
      ],
      extra,
    ),
  });
  const plan2 = (recovery, extra) => {
    const p = wk(recovery, extra);
    p.weeks.push({
      n: 2,
      start: "2026-12-28",
      phase: "build",
      recovery,
      sessions: [
        { date: "2026-12-29", workoutId: "ss-2x20", status: "planned" },
        { date: "2026-12-31", workoutId: "end-60", status: "planned" },
      ],
    });
    return p;
  };
  const act = (d, m, type = "Ride") => ({ type, start_date_local: d + "T10:00:00", moving_time: m * 60 });
  const acts = [
    act("2026-12-26", 150),
    act("2026-12-22", 60),
    ...["2026-10-28", "2026-11-05", "2026-11-12", "2026-11-20", "2026-12-10"].map((d) => act(d, 90)),
  ];
  let w = tell.weekMessage(plan2(true), acts, S);
  assert(
    w.title === "Your week: 3 of 4 done" &&
      w.body ===
        "Done: 2 sessions, 3h30\nLongest ride: 2h30, a 2-month best\nNext week: easier on purpose, so the work can sink in",
    "week: done against due (a coach's rest day isn't due), the longest ride, an easier week: " + w.body,
  );
  w = tell.weekMessage(plan2(false), acts.slice(0, 2), S);
  assert(
    w.body.startsWith("Done: 2 sessions, 3h30\nNext week: 2 sessions, ") &&
      w.body.endsWith(`\nKey workout: ${hard.name} on Tuesday`),
    "week: total time and next week's key session: " + w.body,
  );
  assert(
    tell
      .weekMessage(plan2(false, { goal: { type: "event", date: "2027-01-02", name: "Winter race" } }), acts, S)
      .body.endsWith("\nNext week: the big one, Winter race on Saturday"),
    "week: the event is next week",
  );
  assert(
    tell.weekMessage(wk(false), acts, S).body.endsWith("\nThat was the last week of your plan"),
    "week: the last week",
  );
  assert(
    tell.weekMessage(null, acts, S).title === "Your week: 3h30" && tell.weekMessage(null, [], S) === null,
    "week: without a plan, what was done, or nothing",
  );
  assert(
    tell.weekDue(S, 19) && tell.weekDue(S, 21) && !tell.weekDue(S, 18) && !tell.weekDue(S, 22) && !tell.weekDue(T, 19),
    "week: Sunday evening only",
  );
  assert(
    readFileSync("wrangler.toml", "utf8").includes(`"${tell.HOURLY_CRON}"`),
    "week: the cron trigger in wrangler.toml is the one the code looks for",
  );
  store.set("watts:plan", JSON.stringify(plan2(true)));
  sent.length = 0;
  MOCKA = acts;
  assert(
    (await tell.tellWeek(D1.wrap(env), { cred: "k" }, S, null)) &&
      !(await tell.tellWeek(env, { cred: "k" }, S, null)) &&
      sent.length === 1,
    "week: sent once",
  );
  let ask = await open(sent[0].body);
  assert(
    ask.body.startsWith("Has your availability changed for next week?\n") && ask.path === "/plan/nextweek",
    "week: asks about next week's time and opens that page",
  );
  const rec0 = JSON.parse(store.get("watts:push"));
  delete rec0.sent.week;
  store.set("watts:push", JSON.stringify(rec0));
  store.set("watts:plan", JSON.stringify({ ...plan2(true), availabilityChecked: "2026-12-28" }));
  await tell.tellWeek(D1.wrap(env), { cred: "k" }, S, null);
  ask = await open(sent.pop().body);
  assert(
    sent.length === 1 && !ask.body.includes("availability") && ask.path === "/plan",
    "week: doesn't ask once it's answered",
  );

  // Switches, dropped devices and signing out.
  r = await post("/watts-next/settings/push", { change: "1" });
  assert(
    r.status === 303 && JSON.stringify(JSON.parse(store.get("watts:push")).off) === '["best","week"]',
    "push: kinds can be turned off",
  );
  curves.curves[0].id = "new2";
  assert(
    !(await tell.tellBest(D1.wrap(env), { cred: "k" }, T, null)) && sent.length === 1,
    "push: a kind that's off isn't sent",
  );
  answer = 410;
  assert(
    (await (await json("/watts-next/push/test", dev)).json()).gone &&
      JSON.parse(store.get("watts:push")).subs.length === 0,
    "push: a device the browser dropped is forgotten",
  );
  answer = 201;
  await json("/watts-next/push/on", dev);
  await json("/watts-next/push/off", dev);
  assert(JSON.parse(store.get("watts:push")).subs.length === 0, "push: turned off on the device");
  await json("/watts-next/push/on", dev);
  {
    // Sign out on other devices: this one stays, with its notifications. Only with the database (KV can't look them up).
    const here = cookie,
      page = await (await req("/watts-next/settings")).text();
    cookie = "";
    cookie = (await post("/watts-next/login", { token: "admintok" })).headers.get("set-cookie").split(";")[0];
    const there = cookie;
    await json("/watts-next/push/on", { ...dev, endpoint: dev.endpoint + "-2" });
    assert(JSON.parse(store.get("watts:push")).subs.length === 2, "other devices: both get notifications");
    cookie = here;
    const out = await post("/watts-next/logout/others", {});
    if (process.env.WATTS_D1) {
      assert(
        page.includes('action="/watts-next/logout/others"') &&
          out.headers.get("location") === "/watts-next/settings?others=1#account",
        "other devices: Settings offers it",
      );
      assert(
        JSON.parse(store.get("watts:push"))
          .subs.map((x) => x.endpoint)
          .join() === dev.endpoint,
        "other devices: their notifications end, this one's stay",
      );
      assert(
        (await (await req("/watts-next/settings?others=1")).text()).includes("signed out on every other device"),
        "other devices: this one stays signed in",
      );
      cookie = there;
      assert(
        (await req("/watts-next/settings")).headers.get("location") !== null ||
          (await (await req("/watts-next/settings")).text()).includes("Sign in"),
        "other devices: signed out there",
      );
      cookie = here;
    } else {
      assert(!page.includes("logout/others") && out.status === 404, "other devices: not offered without the database");
      await json("/watts-next/push/off", { ...dev, endpoint: dev.endpoint + "-2" });
    }
  }
  await post("/watts-next/logout", {});
  assert(JSON.parse(store.get("watts:push")).subs.length === 0, "push: signing out ends this device's notifications");
  assert((await json("/watts-next/push/on", dev)).status === 401, "push: needs a sign-in");

  // The hourly cron doesn't run the daily update.
  const at = calls.length;
  let job;
  await worker.scheduled({ cron: tell.HOURLY_CRON }, env, { waitUntil: (p) => (job = p) });
  await job;
  assert(calls.length === at, "week cron: no requests when nobody has notifications on");
  // A run the rider isn't looking at (cron, webhook) tells about a change it made itself.
  {
    store.set("watts:push", JSON.stringify({ subs: [{ endpoint: dev.endpoint, ...dev.keys, at: "" }] }));
    const noon = ((12 - new Date().getUTCHours() + 36) % 24) - 12; // a time zone where it's about noon now
    const tz = noon ? `Etc/GMT${noon > 0 ? "-" : "+"}${Math.abs(noon)}` : "UTC";
    const d = new Date(Date.now() + noon * 3600e3).toISOString().slice(0, 10);
    const day = (n) => new Date(Date.parse(d + "T12:00:00Z") + n * 86400e3).toISOString().slice(0, 10);
    const monday = mondayOf(d);
    store.set(
      "watts:plan",
      JSON.stringify({
        id: "p",
        created: monday,
        start: monday,
        level: "intermediate",
        goal: { type: "ftp" },
        days: { 1: 90, 2: 90, 3: 90, 4: 90, 5: 90, 6: 90, 7: 90 },
        weeks: [
          {
            n: 1,
            start: monday,
            phase: "build",
            recovery: false,
            sessions: [{ date: d, workoutId: "ss-2x20", role: "quality", status: "planned" }],
          },
        ],
      }),
    );
    MOCKA = [];
    MOCKW = [
      ...Array.from({ length: 20 }, (_, i) => ({ id: day(i - 20), hrv: 60, restingHR: 48, sleepSecs: 28000 })),
      { id: d, hrv: 45, restingHR: 50, sleepSecs: 5 * 3600 },
    ];
    sent.length = 0;
    const envNoAI = { USERS };
    await tell.runAndTell(D1.wrap(envNoAI), { cred: "k" }, d, tz, { force: true });
    const m = sent.length && (await open(sent[0].body));
    assert(
      sent.length === 1 && /new plan|today/.test(m.title) && m.body.includes(hard.name) && /of sleep/.test(m.body),
      "change: a bad night in the morning run reaches the phone: " + m.title + " / " + m.body,
    );
    await tell.runAndTell(D1.wrap(envNoAI), { cred: "k" }, d, tz, { force: true });
    assert(sent.length === 1, "change: the second morning run says nothing new");
  }
  // The reminders (reminders.ts): off until turned on, one message in the morning, at most two a day.
  {
    const rem = await import("../src/watts/messages/reminders.js");
    const { makeUp, makeUpDay, sessionAt } = await import("../src/watts/plan/manage.js");
    const { strainOf } = await import("../src/watts/plan/adapt.js");
    const { MORE_KINDS } = push;
    const plus = (d, k) => new Date(Date.parse(d + "T12:00:00Z") + k * 864e5).toISOString().slice(0, 10);
    const Y = plus(T, -1),
      tz = "UTC",
      noAI = D1.wrap({ USERS });
    const sub = { endpoint: dev.endpoint, ...dev.keys, at: "" };
    const setPush = (x = {}) => store.set("watts:push", JSON.stringify({ subs: [sub], on: [...MORE_KINDS], ...x }));
    const pushNow = () => JSON.parse(store.get("watts:push"));
    const days = { 1: 90, 2: 90, 3: 90, 4: 90, 5: 90, 6: 240, 7: 120 };
    const ready = {
      date: T,
      slept: true,
      score: 78,
      band: "go",
      reasons: [
        { delta: 5, text: "HRV 62 ms, +8% on your norm" },
        { delta: -5, text: "strength session today" },
      ],
    };
    const planOf = (sessions, extra = {}) => ({
      id: "p",
      created: "2026-12-21",
      start: "2026-12-21",
      level: "intermediate",
      goal: { type: "ftp", date: "2027-01-17" },
      days,
      adaptedOn: T,
      readiness: ready,
      weeks: [
        { n: 1, start: "2026-12-14", phase: "base", recovery: false, sessions: [] },
        { n: 2, start: "2026-12-21", phase: "base", recovery: false, sessions },
        { n: 3, start: "2026-12-28", phase: "build", recovery: false, sessions: [] },
        { n: 4, start: "2027-01-04", phase: "build", recovery: false, sessions: [] },
      ],
      ...extra,
    });
    const S1 = (date, workoutId, status = "planned", extra = {}) => ({
      date,
      workoutId,
      status,
      role: "quality",
      ...extra,
    });
    const last = async () => open(sent.at(-1).body);
    const kept = globalThis.fetch;
    let year = [];
    globalThis.fetch = async (url, init) =>
      String(url).includes("fields=id,start_date_local,moving_time,icu_ctl") ? Response.json(year) : kept(url, init);
    MOCKA = [];
    MOCKW = [];
    const show = (m) => m && `${m.title} / ${m.body}`;

    // Each message.
    let p = rem.readyPart(planOf([S1(T, "ss-2x20")]), T);
    assert(
      p.title === "Readiness 78: ready to train" &&
        p.body === `Today: ${hard.name}, 73 min\nWhy: HRV 62 ms (+8% on your norm)`,
      "ready: score, the main reason and today's workout: " + show(p),
    );
    p = rem.readyPart(
      planOf([], {
        readiness: { ...ready, score: 40, reasons: [{ delta: -20, text: "resting HR 58, 8 above your norm" }] },
      }),
      T,
    );
    assert(
      p.title === "Readiness 40: rest or a very easy spin" &&
        p.body === "Today: a rest day\nWhy: Resting HR 58 (8 above your norm)",
      "ready: a low score says why: " + show(p),
    );
    assert(
      !rem.readyPart(planOf([], { readiness: { ...ready, slept: undefined } }), T),
      "ready: not before last night's data is in",
    );

    const wl = (n, f) =>
      Array.from({ length: n }, (_, i) => ({ id: plus(T, i - n + 1), restingHR: 48, hrv: 60, ...f(n - 1 - i) }));
    assert(
      JSON.stringify(strainOf(wl(28, (ago) => (ago < 3 ? { restingHR: 54 } : {})))) === '{"rhr":6}',
      "warn: resting HR up three days in a row",
    );
    assert(
      JSON.stringify(strainOf(wl(28, (ago) => (ago < 3 ? { hrv: 48 } : {})))) === '{"hrv":20}',
      "warn: HRV down three days in a row",
    );
    assert(
      !strainOf(wl(28, (ago) => (ago < 2 ? { restingHR: 60, hrv: 30 } : {}))) &&
        !strainOf(wl(8, (ago) => (ago < 3 ? { restingHR: 60 } : {}))) &&
        !strainOf([]),
      "warn: not for two days, or without a norm to compare with",
    );
    const strained = planOf([], { readiness: { ...ready, strain: { rhr: 6, hrv: 20 } } });
    p = rem.warnPart(strained, T);
    assert(
      p.title === "Resting HR up 6 bpm for three days" &&
        p.body === "Today: take it easy\nHRV: down 20% too\nMay mean: you're getting sick or need more rest",
      "warn: " + show(p),
    );
    assert(
      !rem.warnPart(strained, T, plus(T, -4)) && rem.warnPart(strained, T, plus(T, -5)),
      "warn: not again for five days",
    );

    const late = planOf([S1(Y, "vo2-5x3", "missed"), S1("2026-12-24", "end-60", "planned", { role: "endurance" })]);
    p = rem.missedPart(late, T);
    assert(
      p.body === "Still fits: Thursday\nNo problem, you can also just let it go" &&
        p.path === "/day/" + Y &&
        late.weeks[1].sessions[1].workoutId === "end-60",
      "missed: says where it fits, without moving it: " + show(p),
    );
    p = rem.missedPart(planOf([S1(Y, "end-60", "missed")]), T);
    assert(
      p.title === `Yesterday's ${easy.name} didn't happen` && p.body.startsWith("No problem, one workout"),
      "missed: an easy ride isn't made up: " + show(p),
    );
    assert(!rem.missedPart(planOf([S1(Y, "end-60", "skipped")]), T), "missed: nothing for one the rider skipped");
    const moved = makeUp(late, Y, T);
    assert(
      moved.to === "2026-12-24" &&
        sessionAt(late, "2026-12-24").workoutId === "vo2-5x3" &&
        sessionAt(late, "2026-12-24").original === "end-60" &&
        makeUp(late, Y, T).error &&
        !makeUpDay(late, Y, T),
      "missed: made up once, in place of the easy ride",
    );

    const race = (d) => planOf([], { goal: { type: "event", name: "Winter race", date: plus(T, d) } });
    assert(
      rem.eventPart(race(28), T).title === "4 weeks to Winter race" &&
        rem.eventPart(race(7), T).title === "One week to Winter race" &&
        rem.eventPart(race(1), T).title === "Winter race is tomorrow" &&
        !rem.eventPart(race(6), T) &&
        !rem.eventPart(planOf([]), T),
      "event: 4 weeks, a week and a day before, only for an event",
    );
    p = rem.phasePart(planOf([]), "2026-12-27");
    assert(
      p.title === "Build starts tomorrow" &&
        /^More intensity.+[^.]\nLasts: 2 weeks$/.test(p.body) &&
        !rem.phasePart(planOf([]), T) &&
        !rem.phasePart(planOf([]), "2026-12-20"),
      "phase: the day before it changes: " + show(p),
    );

    let m1 = rem.tonightMessage(planOf([S1(T, "ss-2x20")]), T, 17);
    assert(
      m1.title === `${hard.name} tonight` &&
        /^Ride: 73 min, \d+ TSS\nSnack: a banana/.test(m1.body) &&
        rem.tonightMessage(planOf([S1(T, "ss-2x20")]), T, 8).title.endsWith("today"),
      "tonight: " + show(m1),
    );
    assert(
      !rem.tonightMessage(planOf([S1(T, "ss-2x20", "done")]), T, 17) && !rem.tonightMessage(planOf([]), T, 17),
      "tonight: not when it's done or a rest day",
    );
    m1 = rem.tonightMessage(planOf([], { gym: { [T]: [{ id: "s-heavy", min: 45, x: [] }] } }), T, 17);
    assert(
      m1.title === "Strength tonight" && m1.path === "/workouts/session/s-heavy",
      "tonight: strength from the library: " + show(m1),
    );
    p = rem.bigPart(planOf([S1(plus(T, 1), "end-150-ssfinish")]), T);
    assert(
      /^Ride: Endurance 2h30 with sweet spot finish\nTonight: eat plenty of carbs\nPack: 60-90 g of carbs for every hour$/.test(
        p.body,
      ) &&
        !rem.bigPart(planOf([S1(plus(T, 1), "ss-2x20")]), T) &&
        !rem.bigPart(planOf([]), T),
      "big: only a long or very hard workout: " + show(p),
    );
    m1 = rem.mobilityMessage(planOf([]), T);
    assert(
      /^\d+ minutes of mobility tonight\?$/.test(m1.title) && m1.path.startsWith("/workouts/session/m-"),
      "mobility: on a rest day: " + show(m1),
    );
    assert(
      rem
        .mobilityMessage(planOf([S1(T, "vo2-5x3", "done")]), T)
        .body.startsWith("Session: Hips after the ride\nWhy: your legs worked hard") &&
        !rem.mobilityMessage(planOf([S1(T, "end-60", "done")]), T) &&
        !rem.mobilityMessage(planOf([S1(T, "vo2-5x3")]), T) &&
        !rem.mobilityMessage(planOf([], { strength: [2] }), T),
      "mobility: after a hard ride, not an easy one, an open one or a strength day",
    );

    const did = (score, extra = {}) =>
      S1(T, "ss-2x20", "done", { actual: { score, time: 4380, load: 88, ids: ["r1"], ...extra } });
    const moments = [
      { seg: 1, tone: "ok", title: "A strong start", text: "240 W, 10 W over the target of 230 W." },
      { seg: 5, tone: "good", title: "You finished stronger", text: "236 W in the last rep, your best of the set." },
      { seg: 6, tone: "watch", title: "Rep 3 was cut short", text: "x" },
    ];
    m1 = rem.doneMessage(did(8.6), T, moments);
    assert(
      m1.title === `Well done! 8.6 for ${hard.name}` &&
        m1.body ===
          "Ride: 73 min, 88 TSS\nStood out: you finished stronger. 236 W in the last rep, your best of the set\nHow hard did it feel? Tap to say" &&
        m1.path === "/day/" + T,
      "done: score, what went well, and the question: " + show(m1),
    );
    m1 = rem.doneMessage(did(4.2, { rpe: 7 }), T, [moments[2]]);
    assert(
      m1.title === `${hard.name} is done: 4.2` && m1.body === "Ride: 73 min, 88 TSS",
      "done: a low score isn't scolded: " + show(m1),
    );

    // Milestones: only what today's activity reached.
    const a = (d, h, ctl = 40) => ({ start_date_local: d + "T10:00:00", moving_time: h * 3600, icu_ctl: ctl });
    assert(
      rem.milestone(null, [a(Y, 99), a(T, 1.5)], T).title === "100 hours this year" &&
        !rem.milestone(null, [a(Y, 101), a(T, 1.5)], T) &&
        !rem.milestone(null, [a(Y, 101)], T),
      "milestone: the ride that made it 100 hours, no other",
    );
    const row = (n, extra = []) => ({
      ...planOf([]),
      weeks: [
        {
          start: "2026-12-01",
          sessions: [...extra, ...Array.from({ length: n }, (_, i) => S1(plus(T, i - n + 1), "end-60", "done"))],
        },
      ],
    });
    assert(
      rem.milestone(row(10), [a(T, 1)], T).title === "10 workouts in a row" &&
        !rem.milestone(row(11), [a(T, 1)], T) &&
        rem.milestone(row(10, [S1("2026-12-05", "end-60", "missed")]), [a(T, 1)], T),
      "milestone: ten in a row, counted since the last miss",
    );
    const fit1 = (today, recent = 50) => [
      ...Array.from({ length: 40 }, (_, i) => a(plus(T, -300 + i * 5), 0.1, 60)),
      a(plus(T, -10), 0.1, recent),
      a(T, 0.1, today),
    ];
    p = rem.milestone(null, fit1(62), T);
    assert(
      p.title === "Your highest fitness in 10 months" &&
        !rem.milestone(null, fit1(62, 61), T) &&
        !rem.milestone(null, fit1(59), T),
      "milestone: fitness past an old peak, the first day only: " + show(p),
    );

    // The morning: one message, the special things first.
    const put = (plan) => store.set("watts:plan", JSON.stringify(plan));
    const full = planOf(
      [S1(Y, "vo2-5x3", "missed"), S1(T, "ss-2x20"), S1("2026-12-25", "end-60", "planned", { role: "endurance" })],
      { goal: { type: "event", name: "Winter race", date: plus(T, 28) } },
    );
    put(full);
    setPush({ on: [] });
    sent.length = 0;
    assert(
      !(await rem.tellMorning(noAI, { cred: "k" }, T, tz, {}, 8)) &&
        !rem.laterDue(pushNow(), T, 17) &&
        sent.length === 0,
      "reminders: off until turned on",
    );
    setPush();
    assert(
      !(await rem.tellMorning(noAI, { cred: "k" }, T, tz, {}, 6)) &&
        !(await rem.tellMorning(noAI, { cred: "k" }, T, tz, {}, 11)),
      "morning: from 7 to 10 only",
    );
    assert(
      (await rem.tellMorning(noAI, { cred: "k" }, T, tz, {}, 8)) &&
        !(await rem.tellMorning(noAI, { cred: "k" }, T, tz, {}, 9)) &&
        sent.length === 1,
      "morning: one message, once",
    );
    m1 = await last();
    assert(
      m1.title === "4 weeks to Winter race" && /\nMissed: .+, still fits on Friday\nToday: /.test(m1.body),
      "morning: the event leads and the others add a line: " + show(m1),
    );
    assert(
      ["event", "missed", "ready"].every((k) => pushNow().sent[k]) && pushNow().day.n === 1,
      "morning: counts as one message",
    );

    // A changed workout is told in the morning message, not on its own.
    put(eased);
    setPush();
    const easedNow = planOf([S1(T, "end-60", "planned", { original: "ss-2x20", adapted: "ease" })], {
      readiness: { ...slept, score: 52, slept: true },
    });
    put(easedNow);
    sent.length = 0;
    assert(
      !(await tell.tellChange(noAI, easedNow, was, T, tz, 7)) &&
        !(await tell.tellPending(noAI, T, tz, 8)) &&
        sent.length === 0,
      "morning: a change waits for it",
    );
    await rem.tellMorning(noAI, { cred: "k" }, T, tz, {}, 8);
    m1 = await last();
    assert(
      sent.length === 1 &&
        m1.title === "Short night, new plan" &&
        m1.body.startsWith("Now: ") &&
        m1.body.endsWith("\nReadiness: 52") &&
        !pushNow().pending &&
        !(await tell.tellPending(noAI, T, tz, 10)),
      "morning: and goes in it: " + show(m1),
    );
    assert(
      !(await tell.tellChange(noAI, easedNow, was, T, tz, 12)) && sent.length === 1,
      "morning: the same change isn't sent again later",
    );
    put({ ...easedNow, readiness: { ...easedNow.readiness, slept: undefined } });
    setPush();
    sent.length = 0;
    await tell.tellChange(noAI, easedNow, was, T, tz, 7);
    assert(
      !(await rem.tellMorning(noAI, { cred: "k" }, T, tz, {}, 9)) &&
        !(await rem.tellMorning(noAI, { cred: "k" }, T, tz, {}, 10)) &&
        (await tell.tellPending(noAI, T, tz, 10)) &&
        sent.length === 1,
      "morning: with no data from the night, the change goes out alone at 10",
    );

    // Asleep still: nothing goes and nothing is worked out. Then the night's data comes in (the webhook).
    {
      const wellness = MOCKW,
        asleep = () => put(planOf([S1(T, "ss-2x20")], { readiness: { ...slept, date: Y }, adaptedOn: Y }));
      const night = (hour) => rem.tellNight(noAI, { cred: "k" }, T, tz, {}, hour),
        planNow = () => JSON.parse(store.get("watts:plan"));
      MOCKW = [{ id: T, restingHR: 58, steps: 40 }];
      asleep();
      setPush({ on: ["ready", "missed"] });
      sent.length = 0;
      assert(
        !(await rem.tellMorning(noAI, { cred: "k" }, T, tz, {}, 7)) &&
          !(await night(7)) &&
          sent.length === 0 &&
          planNow().adaptedOn === Y,
        "night: no sleep data yet, so nothing goes and the plan waits",
      );
      MOCKW = [{ id: T, restingHR: 75, hrv: 15 }];
      const { runDaily } = await import("../src/watts/today/daily.js");
      await runDaily(noAI, { cred: "k" }, T, { force: true });
      assert(
        planNow().readiness.waitingOn === T && planNow().adaptedOn === Y && !planNow().sleptRun && !(await night(8)),
        "HRV before sleep leaves the review pending",
      );
      // A rider whose app sends HRV but never sleep: nothing more is coming, also after a day that waited.
      const waited = store.get("watts:plan");
      MOCKW = [3, 2, 1, 0].map((n) => ({ id: addD(T, -n), restingHR: 50, hrv: 60 }));
      put({ ...planNow(), readiness: { waitingOn: Y, at: new Date().toISOString() } });
      await runDaily(noAI, { cred: "k" }, T, { force: true });
      assert(
        planNow().adaptedOn === T && !planNow().readiness.waitingOn,
        "HRV without any sleep data: the plan doesn't wait for sleep",
      );
      const rider = riderEnv(noAI, "i2"),
        now = [{ id: T, restingHR: 50, hrv: 60, sleepSecs: 27000 }];
      MOCKW = now;
      await rider.USERS.put("watts:plan", JSON.stringify({ ...planNow(), readiness: null }));
      await runDaily(rider, { cred: "k" }, T, { force: true });
      assert(
        JSON.parse(await rider.USERS.get("watts:plan")).readiness.slept,
        "a night that came in is marked as slept",
      );
      await rider.USERS.delete("watts:plan");
      store.set("watts:plan", waited);
      MOCKW = [{ id: T, restingHR: 50, hrv: 60, sleepSecs: 27000 }];
      const pendingNight = planNow();
      assert(
        (await night(15)) && planNow().sleptRun === T && !sent.length,
        "late sleep finishes a waiting review without a morning message",
      );
      // Checked in before the night came in, so the note went by a readiness without it.
      const words = { ...noAI, AI: { run: async () => ({ response: "You slept well, enjoy it." }) } },
        early = planNow();
      put({
        ...early,
        sleptRun: undefined,
        nightAt: undefined,
        aiDaily: false,
        note: {
          ...early.note,
          date: T,
          text: "Low readiness, take it easy.",
          phases: undefined,
          plain: undefined,
          v: 5,
          sig: (await import("../src/watts/today/daily.js")).noteSig(early, T),
        },
      });
      await runDaily(words, { cred: "k" }, T, { force: true });
      assert(
        planNow().note.text === "You slept well, enjoy it.",
        "sleep that comes in after a check-in gets a new note too: " + planNow().note.text,
      );
      put(pendingNight);
      assert(
        !(await night(3)) && planNow().adaptedOn === Y,
        "night: sleep in the middle of the night isn't the whole night",
      );
      assert(
        (await night(11)) &&
          sent.length === 1 &&
          (await last()).title.startsWith("Readiness ") &&
          planNow().sleptRun === T,
        "night: its data coming in updates the plan and sends the message, also after 10",
      );
      assert(
        !(await night(11)) && !(await rem.tellMorning(noAI, { cred: "k" }, T, tz, {}, 10)) && sent.length === 1,
        "night: once a day",
      );
      asleep();
      setPush({ on: ["ready"], sent: { ready: T }, day: { date: T, n: 1, morning: true } });
      sent.length = 0;
      assert(
        (await night(9)) &&
          sent.length === 1 &&
          pushNow().day.n === 1 &&
          !(await rem.tellMorning(noAI, { cred: "k" }, T, tz, {}, 10)) &&
          sent.length === 1,
        "night: a morning message that went without its data is replaced by one with it, once",
      );
      asleep();
      setPush({ on: [] });
      sent.length = 0;
      assert(
        (await night(7)) && planNow().sleptRun === T,
        "night: the plan is updated for riders without reminders too",
      );
      asleep();
      setPush({ on: ["ready"] });
      sent.length = 0;
      assert(
        (await rem.tellMorning(noAI, { cred: "k" }, T, tz, {}, 8)) && sent.length === 1,
        "night: the hourly check finds the data when no event came",
      );
      // A rider without a watch, by their own answer: asked how they feel at 7, with nothing to wait for.
      const { readiness } = await import("../src/watts/plan/adapt.js");
      const bare = [{ id: T, ctl: 40, atl: 45 }],
        none = { date: Y, score: 75, band: "go", reasons: [], noBody: true };
      const today = () => put(planOf([S1(T, "ss-2x20")], { readiness: none, adaptedOn: Y }));
      MOCKW = bare;
      today();
      setPush({ on: ["ready"] });
      sent.length = 0;
      assert(
        !(await rem.tellMorning(noAI, { cred: "k" }, T, tz, {}, 7)) && sent.length === 0,
        "no watch: a rider who never said so is still waited for",
      );
      store.set("watts:wear", "no");
      assert(
        (await rem.tellMorning(noAI, { cred: "k" }, T, tz, {}, 7)) &&
          !(await rem.tellMorning(noAI, { cred: "k" }, T, tz, {}, 8)) &&
          sent.length === 1,
        "no watch: one message at 7",
      );
      m1 = await last();
      assert(
        m1.title === "How do you feel today?" &&
          m1.body.startsWith("Today: ") &&
          !/Readiness|\d+\/100/.test(m1.title + m1.body) &&
          planNow().readiness.noBody,
        "no watch: it asks for the check-in: " + show(m1),
      );
      store.set("watts:checkin:" + T, JSON.stringify({ feel: 3 }));
      today();
      setPush({ on: ["ready"] });
      sent.length = 0;
      assert(
        !(await rem.tellMorning(noAI, { cred: "k" }, T, tz, {}, 7)) && sent.length === 0,
        "no watch: not once they've checked in",
      );
      store.delete("watts:checkin:" + T);
      MOCKW = [{ id: T, restingHR: 50, hrv: 60, sleepSecs: 27000 }];
      today();
      setPush({ on: ["ready"] });
      assert(
        (await rem.tellMorning(noAI, { cred: "k" }, T, tz, {}, 7)) &&
          (await last()).title.startsWith("Readiness ") &&
          !planNow().readiness.noBody,
        "no watch: one that starts sending data counts by itself",
      );
      store.delete("watts:wear");
      const R = (c, days = bare) => readiness(days, null, c);
      assert(
        R(null).noBody &&
          !R(null, [{ id: Y, hrv: 60 }, ...bare]).noBody &&
          !readiness(bare, { bodyBattery: 80 }).noBody,
        "no watch: told from the data of all those days",
      );
      assert(
        R({ feel: 1 }).band === "rest" &&
          R({ feel: 2 }).band === "ease" &&
          R({ feel: 3, slept: 1 }).band === "ease" &&
          R({ feel: 4, slept: 3 }).score > R({ feel: 3 }).score,
        "no watch: the check-in and the night decide",
      );
      assert(
        R({ feel: 3, slept: 1 }, [{ id: Y, hrv: 60 }, ...bare]).band === "ease" &&
          R({ feel: 1 }, [{ id: Y, hrv: 60 }, ...bare]).band === "rest",
        "missing sleep uses the check-in even with a watch",
      );
      MOCKW = wellness;
    }

    // Later: the reminder at the picked hour, the workout in its place, two a day.
    put(planOf([S1(T, "ss-2x20"), S1(plus(T, 1), "end-150-ssfinish")]));
    setPush({ hour: 18, day: { date: T, n: 1, morning: true } });
    sent.length = 0;
    assert(
      !(await rem.tellLater(noAI, { cred: "k" }, T, null, 17)) &&
        (await rem.tellLater(noAI, { cred: "k" }, T, null, 18)) &&
        !(await rem.tellLater(noAI, { cred: "k" }, T, null, 18)),
      "tonight: at the rider's hour, once",
    );
    m1 = await last();
    assert(
      m1.body.includes("\nTomorrow: ") && !(await rem.tellLater(noAI, { cred: "k" }, T, null, 19)) && sent.length === 1,
      "tonight: tomorrow's big day goes in it, not in one more: " + show(m1),
    );
    const after = planOf([did(8.6)]);
    put(after);
    store.set("watts:ride:" + T, JSON.stringify({ d: { moments } }));
    curves = curve([300, 200, 268, 170]);
    curves.curves[0].id = "r1";
    curves.curves[0].start_date_local = T + "T18:00:00";
    year = [a(Y, 99), a(T, 1.5)];
    assert(
      (await rem.tellAfter(noAI, { cred: "k" }, T, after, tz, 20)) && sent.length === 2,
      "done: sent though two reminders went out",
    );
    m1 = await last();
    assert(
      m1.tag === "today" &&
        m1.body.includes("\nNew best: 5 min, 268 W (best since June)\n") &&
        m1.body.includes("\nMilestone: 100 hours this year") &&
        pushNow().day.n === 2,
      "done: the best and the milestone go in it: " + show(m1),
    );
    assert(
      !(await rem.tellAfter(noAI, { cred: "k" }, T, after, tz, 20)) && sent.length === 2,
      "done: once, and nothing in it is sent again",
    );
    assert(
      !(await rem.tellLater(noAI, { cred: "k" }, T, null, 20)) && sent.length === 2,
      "reminders: at most two a day",
    );
    {
      const extras = planOf([]);
      extras.extras = {
        [T]: [
          { id: "g", kind: "gym", time: 1800 },
          { id: "m", kind: "other", name: "Mobility" },
          { id: "y", kind: "other", type: "Yoga" },
        ],
      };
      const upload = (...ids) => rem.tellAfter(noAI, { cred: "k" }, T, extras, tz, 20, new Set(ids));
      setPush({ on: ["done"], off: ["best"] });
      assert(
        (await upload("g")) && (await last()).title === "Strength is done" && (await last()).body === "Session: 30 min",
        "done: strength without a planned ride",
      );
      assert((await upload("m")) && (await last()).title === "Mobility is done", "done: separate mobility session");
      setPush({ on: ["done"], off: ["best"], day: { date: T, n: 2, morning: true } });
      assert(
        (await upload("y")) && (await last()).title === "Yoga is done" && pushNow().day.n === 2,
        "done: any other type too, on a day that already had two reminders",
      );
      assert(!(await upload("y")), "done: repeated analysis is quiet");
    }
    setPush({ on: ["mile"], off: ["best"] });
    assert(
      (await rem.tellAfter(noAI, { cred: "k" }, T, after, tz, 20)) && (await last()).title === "100 hours this year",
      "milestone: alone when the others are off",
    );
    setPush({ on: [] });
    assert(
      (await rem.tellAfter(noAI, { cred: "k" }, T, null, tz, 20)) && (await last()).title.startsWith("Best 5 minutes"),
      "best: still goes without a plan or the new kinds",
    );
    put(planOf([]));
    setPush({ hour: 20 });
    assert(
      (await rem.tellLater(noAI, { cred: "k" }, T, null, 20)) && (await last()).tag === "mob",
      "tonight: with nothing open, another one due that hour goes",
    );
    setPush({ sent: { mob: plus(T, -2) } });
    assert(!rem.laterDue(pushNow(), T, 20), "mobility: at most every third day");

    // Settings: saved without a reload, and the day page's Move for a missed workout.
    r = await post("/watts-next/login", { token: "admintok" });
    cookie = r.headers.get("set-cookie").split(";")[0];
    setPush({ on: [] });
    r = await post("/watts-next/settings/push", {
      js: "1",
      change: "1",
      best: "1",
      week: "1",
      done: "1",
      tonight: "1",
      hour: "18",
    });
    let o = await r.json();
    assert(
      o.ok &&
        o.on === "5 of 13 on" &&
        JSON.stringify(pushNow().on) === '["done","tonight"]' &&
        pushNow().hour === 18 &&
        !pushNow().off,
      "settings: kinds and the hour are saved",
    );
    await post("/watts-next/settings/push", { js: "1", hour: "99" });
    assert(pushNow().hour === 18, "settings: an hour outside the list is ignored");
    html = await (await req("/watts-next/settings")).text();
    assert(html.includes("Milestones") && /<option value="18" selected/.test(html), "settings: the card shows them");
    for (const [, js] of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) new Function(js);
    const real = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Vilnius" }).format(new Date()),
      wd = mondayOf(real);
    if (real !== wd && plus(wd, 6) !== real) {
      // needs a day before and after today in the week
      put({
        ...planOf([]),
        weeks: [
          {
            n: 1,
            start: wd,
            phase: "base",
            recovery: false,
            sessions: [
              S1(plus(real, -1), "vo2-5x3", "missed"),
              S1(plus(real, 1), "end-60", "planned", { role: "endurance" }),
            ],
          },
        ],
      });
      html = await (await req("/watts-next/day/" + plus(real, -1))).text();
      assert(html.includes("Still want to do it?"), "missed: its page offers to move it");
      r = await post("/watts-next/day/" + plus(real, -1), { action: "makeup" });
      assert(
        r.headers.get("location").includes("/day/" + plus(real, 1)) &&
          JSON.parse(store.get("watts:plan")).weeks[0].sessions.find((s) => s.date === plus(real, 1)).workoutId ===
            "vo2-5x3",
        "missed: and moves it",
      );
    }

    // A ride just uploaded (the webhook): the message goes before the AI coach is asked, which can take longer than
    // Cloudflare lets the work after the answer run. Somewhere it's between 10 and 11 in the morning right now.
    {
      const off = new Date().getUTCHours() - 10,
        zone = off === 0 ? "UTC" : off > 0 ? `Etc/GMT+${Math.min(off, 12)}` : `Etc/GMT-${-off}`;
      const now = new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(new Date()),
        wk = mondayOf(now);
      const ride = (x = {}) => ({
        id: "w1",
        name: "Endurance",
        type: "VirtualRide",
        start_date_local: now + "T08:00:00",
        moving_time: 3620,
        icu_training_load: 40,
        ...x,
      });
      const info = store.get("watts:athlete"),
        link = store.get("watts:webhook:link"),
        was = [MOCKA, curves, MOCKS];
      MOCKS = [
        { type: "watts", data: Array(3620).fill(150) },
        { type: "time", data: Array.from({ length: 3620 }, (_, i) => i) },
      ];
      store.set("watts:athlete", JSON.stringify({ ...JSON.parse(info), timezone: zone, at: Date.now() }));
      store.set("watts:webhook:link", JSON.stringify({ athleteId: "i77" }));
      curves = { secs: [], curves: [] };
      let asked = null,
        hang;
      const slow = {
        ...env,
        INTERVALS_WEBHOOK_SECRET: "hooksecret",
        AI: { run: () => ((asked ??= sent.length), hang) },
      };
      const planned = (extra = {}) =>
        put({
          ...planOf([], { aiDaily: true, adaptedOn: now, ridesCheckedAt: new Date().toISOString(), ...extra }),
          weeks: [
            {
              n: 1,
              start: wk,
              phase: "base",
              recovery: false,
              sessions: [S1(now, "end-60", "planned", { role: "endurance" })],
            },
          ],
        });
      const event = async (type) => {
        let work, no;
        asked = null;
        hang = new Promise((_, rej) => (no = rej));
        hang.catch(() => null);
        const res = await worker.fetch(
          new Request(O + "/watts-next/webhook", {
            method: "POST",
            body: JSON.stringify({ secret: "hooksecret", events: [{ type, athlete_id: "i77" }] }),
          }),
          slow,
          { waitUntil: (x) => (work = x) },
        );
        for (let i = 0; i < 800 && asked == null; i++) await new Promise((ok) => setTimeout(ok, 10));
        const before = asked;
        no(new Error("busy"));
        await work;
        return { status: res.status, before };
      };
      planned();
      setPush({ on: ["done"], off: ["best"] });
      sent.length = 0;
      MOCKA = [ride()];
      let e = await event("ACTIVITY_UPLOADED");
      assert(
        e.status === 200 && e.before === 1 && sent.length === 1 && (await last()).title.includes("for Endurance 60"),
        "webhook: a ride's message is out before the AI coach is asked: " + JSON.stringify({ ...e, sent: sent.length }),
      );
      e = await event("ACTIVITY_ANALYZED");
      assert(sent.length === 1, "webhook: the analysis a minute later doesn't send it again");
      planned();
      setPush({ on: ["done"], off: ["best"] });
      sent.length = 0;
      e = await event("ACTIVITY_ANALYZED");
      assert(
        e.before === 1 && sent.length === 1,
        "webhook: the same when only the analysis is sent: " + JSON.stringify(e),
      );
      planned();
      setPush({ on: ["done"], off: ["best"] });
      sent.length = 0;
      MOCKA = [ride({ icu_training_load: null })];
      setTimeout(() => (MOCKA = [ride()]), 2000);
      await event("ACTIVITY_UPLOADED");
      assert(
        sent.length === 1 && (await last()).body.includes("40 TSS"),
        "webhook: a load that comes a moment later is waited for: " + show(await last()),
      );
      // Last night's sleep came in: the same address, another event.
      {
        const w = MOCKW,
          plain = { ...env, AI: undefined, INTERVALS_WEBHOOK_SECRET: "hooksecret" };
        MOCKA = [];
        MOCKW = [{ id: now, hrv: 60, sleepSecs: 27000, restingHR: 50 }];
        planned({ aiDaily: false, adaptedOn: "2026-01-01" });
        setPush({ on: ["ready"] });
        sent.length = 0;
        let work;
        const hook = async (athlete_id) =>
          (
            await worker.fetch(
              new Request(O + "/watts-next/webhook", {
                method: "POST",
                body: JSON.stringify({ secret: "hooksecret", events: [{ type: "WELLNESS_UPDATED", athlete_id }] }),
              }),
              plain,
              { waitUntil: (x) => (work = x) },
            )
          ).json();
        assert((await hook("someone-else")).used === 0, "webhook: another athlete's wellness data is ignored");
        assert((await hook("i77")).used === 1, "webhook: wellness data is taken");
        await work;
        assert(
          sent.length === 1 && (await last()).title.startsWith("Readiness "),
          "webhook: last night's data sends the morning message",
        );
        MOCKW = w;
      }
      if (info) store.set("watts:athlete", info);
      else store.delete("watts:athlete");
      if (link) store.set("watts:webhook:link", link);
      else store.delete("watts:webhook:link");
      [MOCKA, curves, MOCKS] = was;
    }

    // Nothing due: the hourly run asks nobody anything beyond the push records.
    setPush({ on: [], off: ["change", "best", "week"] });
    const at2 = calls.length;
    await worker.scheduled({ cron: tell.HOURLY_CRON }, env, { waitUntil: (x) => (job = x) });
    await job;
    assert(calls.length - at2 <= 2, "hourly: at most the rider's time zone is looked up");
    globalThis.fetch = kept;
  }
  assert(
    scopedKV({ get: async (k) => k }, "77").get("watts:vapid") instanceof Promise &&
      (await scopedKV({ get: async (k) => k }, "77").get("watts:vapid")) === "watts:vapid" &&
      (await scopedKV({ get: async (k) => k }, "77").get("watts:push")) === "watts:u:77:push",
    "push: one key pair for the site, devices per rider",
  );

  const swText = await (await req("/watts-next/sw.js")).text();
  new Function("self", "caches", swText);
  assert(
    swText.includes('addEventListener("push"') && swText.includes('addEventListener("notificationclick"'),
    "push: the service worker shows messages and opens their page",
  );
  store.clear();
  for (const [k, v] of keep) store.set(k, v);
  MOCKA = keepA;
  MOCKW = keepW;
  cookie = keepCookie;
  globalThis.fetch = realFetch;
}

// --- athlete profile (profile.ts, profilepage.tsx) and the plan's weak-spot rides (plan.ts applyFocus) ---
{
  const { ABILITIES, SECS, riderProfile, focusFor, goalNeeds } = await import("../src/watts/progress/profile.js");
  const { applyFocus, dropFocus, isFocused, rebuildWeek } = await import("../src/watts/plan/plan.js");
  const T = "2026-12-22",
    plus = (d, k) => new Date(Date.parse(d + "T12:00:00Z") + k * 864e5).toISOString().slice(0, 10);
  // Rides at 80% of the bests, and one ride per duration that sets it.
  const curves = (best, today = T, extra = []) => ({
    secs: SECS,
    curves: [
      ...SECS.map((_, i) => ({
        id: "c" + i,
        start_date_local: plus(today, -60 - i) + "T10:00:00",
        weight: 80,
        watts: best.map((w, k) => (k === i ? w : Math.round(w * 0.8))),
      })),
      ...extra,
    ],
  });
  const tone = (p) => Object.fromEntries(p.abilities.map((a) => [a.id, a.tone]));
  const EVEN = [946, 737, 594, 462, 341, 264, 231, 211]; // the typical shape at FTP 220
  let p = riderProfile(curves(EVEN), 220, T);
  assert(
    p.ready && !p.weak && !p.strong && p.abilities.every((a) => a.tone === "even"),
    "profile: the typical shape is an all-rounder",
  );
  p = riderProfile(curves(EVEN.map((w) => w * 1.3)), 286, T);
  assert(!p.weak && !p.strong, "profile: fitter with the same shape is still an all-rounder");
  p = riderProfile(curves([902, 710, 510, 370, 330, 270, 226, 205]), 220, T);
  assert(
    p.weak?.id === "short" && tone(p).sprint === "even",
    "profile: low 30 s and 1 min power is the weak spot: " + JSON.stringify(tone(p)),
  );
  p = riderProfile(curves([946, 737, 594, 462, 341, 264, 190, 150]), 220, T);
  assert(
    tone(p).threshold === "untested" && tone(p).long === "untested" && !p.weak,
    "profile: a length never ridden all out is not tested, never weak",
  );
  p = riderProfile(curves([400, 300, 250, 220, 200, 190, 180, 150]), 220, T);
  assert(!p.ready && !p.weak && !p.strong, "profile: only easy riding says nothing about strengths");
  p = riderProfile(
    curves(EVEN, T, [
      { id: "old", start_date_local: plus(T, -200) + "T10:00:00", weight: 80, watts: EVEN.map((w) => w * 2) },
      {
        id: "spike",
        start_date_local: plus(T, -3) + "T10:00:00",
        weight: 80,
        watts: [3000, 500, 300, 250, 200, 180, 170, 160],
      },
    ]),
    220,
    T,
  );
  assert(
    p.points[0].watts === 946 && p.points[1].recent === 500 && p.points[0].recent === null,
    "profile: rides over half a year old and power spikes are left out, the last six weeks are kept apart",
  );
  assert(
    riderProfile({ secs: SECS, curves: [] }, null, T) === null && riderProfile(null, 220, T).points.length === 0,
    "profile: no rides, no profile",
  );
  assert(
    riderProfile(curves([825, 649, 528, 418, 323, 260, 231, 211]), 220, T, "F").abilities.every(
      (a) => a.tone === "even",
    ),
    "profile: women are compared with women's typical shape",
  );
  assert(
    ABILITIES.every((a) => WORKOUTS.some((w) => w.cat === a.cat)),
    "profile: every ability has workouts that train it",
  );

  // Over many plans: same number of hard rides on the same days, about the same length, one taken in turn, and back again.
  const hardDays = (w) =>
    w.sessions
      .filter(isHardW)
      .map((s) => s.date)
      .join();
  let swaps = 0;
  for (const [type, focus] of [
    ["ftp"],
    ["fitness"],
    ["base"],
    ["weight"],
    ["climb"],
    ["sprint"],
    ["event", "endurance"],
    ["event", "crit"],
    ["event", "race"],
  ])
    for (const level of ["beginner", "intermediate", "advanced"])
      for (const a of ABILITIES) {
        const pl = generatePlan(
          {
            goal: { type, ...(focus ? { focus, name: "X", date: plus(T, 89) } : {}) },
            level,
            days: { 2: 60, 3: 75, 5: 60, 6: 150, 7: 90 },
            strength: [1, 4],
          },
          T,
        );
        const before = JSON.stringify(pl.weeks),
          was = pl.weeks.map(hardDays);
        pl.focus = focusFor(pl, a.id, T);
        const list = applyFocus(pl, plus(T, 1));
        swaps += list.length;
        const ok = pl.weeks.every(
          (w, i) =>
            hardDays(w) === was[i] &&
            w.sessions.filter(isFocused).length <= 1 &&
            (!(w.recovery || w.phase === "taper") || !w.sessions.some(isFocused)),
        );
        const len = list.every((c) => {
          const x = workoutById(c.from).duration,
            y = workoutById(c.to).duration;
          return y >= x * 0.7 && y <= x + 300 && workoutById(c.to).cat === a.cat;
        });
        const again = applyFocus(pl, plus(T, 1)).length;
        dropFocus(pl, plus(T, 1));
        if (!ok || !len || again || JSON.stringify(pl.weeks) !== before)
          assert(
            false,
            `focus: ${type} ${focus || ""} ${level} ${a.id}: ${JSON.stringify({ ok, len, again, back: JSON.stringify(pl.weeks) === before })}`,
          );
      }
  assert(
    swaps > 200,
    `focus: hard rides keep their number, days and length, and come back exactly (${swaps} swaps over 135 plans)`,
  );

  const mk = () =>
    generatePlan(
      { goal: { type: "ftp" }, level: "intermediate", days: { 2: 60, 3: 75, 5: 60, 6: 150, 7: 90 }, strength: [1, 4] },
      T,
    );
  const fp = mk();
  fp.focus = focusFor(fp, "short", T);
  assert(
    !goalNeeds(fp.goal, "short") && fp.focus.every === 3 && focusFor(fp, "hard", T).every === 2,
    "focus: every third week when the goal hardly needs it, else every other week",
  );
  applyFocus(fp, plus(T, 1));
  const mine = allSessions(fp).filter(isFocused);
  {
    const { focusPart } = await import("../src/watts/progress/profilepage.js");
    const { focusNote } = await import("../src/watts/plan/roles.js");
    const copy = structuredClone(fp);
    const [first, second] = allSessions(copy).filter(isFocused);
    delete first.focus.id; // existing plan
    first.status = "done";
    second.status = "missed";
    const card = focusPart(copy, null, first.date, false);
    assert(
      card.swaps[0].completion === "✓ Completed for short attacks" && card.swaps[0].path === "/day/" + first.date,
      "profile credits the finished suggestion and skips missed rides",
    );
    const shown = (day, p = null) => focusPart(copy, p, day, false).swaps.some((x) => x.completion),
      last = allSessions(copy).filter(isFocused).at(-1).date;
    const now = (tone) => ({ ready: true, weak: null, abilities: [{ id: "short", tone }] });
    assert(shown(last) && shown(last, now("weak")), "profile: the finished one stays while there are more to come");
    assert(
      shown(plus(first.date, 6), now("even")) && !shown(plus(first.date, 7), now("even")),
      "profile: it goes away a week later once the weak spot is gone",
    );
    assert(!shown(plus(last, 1)), "profile: and when none are left to do");
    const end = structuredClone(copy),
      all = allSessions(end).filter(isFocused),
      lead = () => focusPart(end, null, plus(last, 30), false).lead;
    assert(
      lead() ===
        `You did 1 of the ${all.length} suggested rides for short attacks. No more are coming up in this plan.` &&
        focusPart(copy, null, last, false).lead.startsWith("About once a month"),
      "profile: says how many were done once they're all past: " + lead(),
    );
    for (const x of all) x.status = "done";
    assert(
      lead() === `✓ You did all ${all.length} suggested rides for short attacks. Well done!` &&
        !focusPart(end, null, plus(last, 30), false).note,
      "profile: and when that was every one",
    );
    dropFocus(copy, second.date);
    copy.focus = focusFor(copy, "hard", second.date);
    assert(
      focusNote(copy, first).includes("completed the suggested workout for power over 30 seconds") &&
        !focusPart(copy, null, second.date, false).swaps.some((x) => x.completion),
      "changing focus preserves the workout note without crediting the new target",
    );
  }
  setWorkout(fp, mine[0].date, "th-3x10", T);
  const w1 = fp.weeks.find((w) => w.sessions.includes(mine[1]));
  rebuildWeek(fp, w1, { 2: 60, 3: 75, 6: 150, 7: 90 }, T);
  assert(w1.sessions.some(isFocused), "focus: a rebuilt week keeps its weak-spot ride");
  replanFuture(fp, { days: { 2: 75, 3: 75, 6: 150, 7: 60 }, strength: [1, 4] }, T);
  assert(allSessions(fp).some(isFocused), "focus: a new usual week keeps the weak-spot rides");
  const gp2 = mk();
  gp2.focus = focusFor(gp2, "short", T);
  applyFocus(gp2, plus(T, 1));
  const own = allSessions(gp2).find(isFocused);
  setWorkout(gp2, own.date, "th-3x10", T);
  dropFocus(gp2, plus(T, 1));
  assert(
    own.workoutId === "th-3x10" && !allSessions(gp2).some((s) => s.focus) && !gp2.focus,
    "focus: taking it out leaves a ride you picked yourself",
  );
  const run = generatePlan(
    { goal: { sport: "run", type: "fitness" }, level: "intermediate", days: { 2: 60, 4: 60, 6: 90 } },
    T,
  );
  run.focus = { id: "short", cat: "anaerobic", every: 2, week: 1, at: T };
  assert(!applyFocus(run, T).length, "focus: a cycling weak spot never lands in a running plan");

  // Running (runprofile.ts).
  const { RUN_WORKOUTS } = await import("../src/watts/workouts/workouts.js");
  const { DISTANCES, RUN_ABILITIES, runnerProfile, typicalTime, levelOf } =
    await import("../src/watts/progress/runprofile.js");
  const D = DISTANCES.map((d) => d.m),
    at = (m) => D.indexOf(m);
  assert(
    Math.abs(typicalTime(5000, 40) - 1448) < 5 &&
      Math.abs(typicalTime(21097.5, 40) - 6659) < 15 &&
      Math.abs(levelOf(10000, 3003) - 40) < 0.1,
    "run profile: the formula gives the published times (24:08 and 1:50:59 at level 40)",
  );
  // One hard run per distance: that far, no further, with the stretches inside it slower than the best for their length.
  const paces = (rel, today = T, extra = []) => ({
    distances: D.map((d) => (d === 21097.5 ? 21097.5 : d)),
    curves: [
      ...D.map((m, i) => ({
        id: "r" + i,
        start_date_local: plus(today, -50 - i) + "T10:00:00",
        secs: D.slice(0, i + 1).map((k) => Math.round((typicalTime(m, 40) / rel[i]) * (k / m))),
      })).filter((_, i) => rel[i]),
      ...extra,
    ],
  });
  const ONES = D.map(() => 1);
  let rp = runnerProfile(paces(ONES), null, T);
  assert(
    rp.ready && !rp.weak && !rp.strong && rp.points.every((x) => x.tested),
    "run profile: the typical shape is an all-rounder: " + JSON.stringify(tone(rp)),
  );
  rp = runnerProfile(paces([1, 1, 1, 1, 1, 1, 0.94, 0.94]), null, T);
  assert(
    rp.weak?.id === "run-long" && !rp.strong,
    "run profile: slow long races are the weak spot: " + JSON.stringify(tone(rp)),
  );
  rp = runnerProfile(paces([0, 0, 0, 0, 0, 0, 0, 1]), null, T);
  assert(
    !rp.ready &&
      !rp.weak &&
      rp.points.length === 8 &&
      rp.points
        .filter((x) => x.tested)
        .map((x) => x.m)
        .join() === "21097.5",
    "run profile: the first 5 km of a half marathon aren't a 5 km test",
  );
  assert(
    rp.races.length === 3 && rp.races[2].from.own && !rp.races[0].from.own && Math.abs(rp.races[0].secs - 1448) < 6,
    "run profile: shorter race times come from the half marathon",
  );
  const easy = Array.from({ length: 9 }, (_, i) => ({
    start_date_local: plus(T, -i * 5) + "T10:00:00",
    secs: D.slice(0, 6).map((m) => Math.round(m * 0.4)),
  })); // 6:40/km
  rp = runnerProfile({ distances: D, curves: easy }, 3.33, T); // threshold 5:00/km
  assert(
    !rp.ready &&
      rp.points.every((x) => !x.tested) &&
      rp.races.every((x) => !x.from) &&
      Math.abs(rp.races[1].secs - 2980) < 40,
    "run profile: easy runs are no tests; race times come from the threshold pace then",
  );
  rp = runnerProfile({ distances: D, curves: easy }, null, T);
  assert(
    !rp.ready && !rp.weak && !rp.strong,
    "run profile: only easy runs and no threshold pace says nothing about strengths",
  );
  rp = runnerProfile(
    paces(ONES, T, [
      { start_date_local: plus(T, -2) + "T10:00:00", secs: [30, 200, 400] },
      { start_date_local: plus(T, -200) + "T10:00:00", secs: [70] },
    ]),
    null,
    T,
  );
  assert(
    rp.points[0].secs === Math.round(typicalTime(400, 40)) && rp.points[1].recent === 200,
    "run profile: GPS jumps and runs over half a year old are left out",
  );
  rp = runnerProfile(paces([0.88, 0.94, 0.94, 0, 0, 1, 1, 1]), null, T);
  assert(
    !rp.weak && tone(rp)["run-short"] === "untested",
    "run profile: the quick parts of an interval session aren't a weak spot",
  );
  assert(
    runnerProfile({ distances: D, curves: [] }, 3.3, T) === null && runnerProfile(null, null, T) === null,
    "run profile: no runs, no profile",
  );
  assert(
    RUN_ABILITIES.every((a) => RUN_WORKOUTS.some((w) => w.cat === a.cat)),
    "run profile: every ability has runs that train it",
  );
  let runSwaps = 0,
    runPlans = 0;
  for (const [type, focus] of [
    ["fitness"],
    ["base"],
    ["event", "5k"],
    ["event", "10k"],
    ["event", "half"],
    ["event", "marathon"],
  ])
    for (const level of ["beginner", "intermediate", "advanced"])
      for (const a of RUN_ABILITIES) {
        const pl = generatePlan(
          {
            goal: { sport: "run", type, ...(focus ? { focus, name: "X", date: plus(T, 89) } : {}) },
            level,
            days: { 2: 60, 4: 60, 5: 45, 7: 120 },
            strength: [1],
          },
          T,
        );
        const before = JSON.stringify(pl.weeks),
          was = pl.weeks.map(hardDays);
        pl.focus = focusFor(pl, a.id, T);
        const list = applyFocus(pl, plus(T, 1));
        ((runSwaps += list.length), runPlans++);
        const ok =
          pl.weeks.every((w, i) => hardDays(w) === was[i] && w.sessions.filter(isFocused).length <= 1) &&
          list.every((c) => {
            const x = workoutById(c.from).duration,
              y = workoutById(c.to);
            return y.sport === "run" && y.cat === a.cat && y.duration >= x * 0.7 && y.duration <= x + 300;
          });
        dropFocus(pl, plus(T, 1));
        if (!ok || JSON.stringify(pl.weeks) !== before)
          assert(false, `focus: running ${type} ${focus || ""} ${level} ${a.id}`);
      }
  assert(
    runSwaps > 100,
    `focus: running plans keep their hard runs' number, days and length, and come back exactly (${runSwaps} swaps over ${runPlans} plans)`,
  );

  // The pages, end to end.
  const keep = new Map(store),
    keepFetch = globalThis.fetch,
    keepCookie = cookie;
  const today = new Date(new Date().toLocaleString("en-US", { timeZone: "Europe/Vilnius" }) + " UTC")
    .toISOString()
    .slice(0, 10);
  let bests = curves([902, 710, 510, 370, 330, 270, 226, 205], today),
    asked = 0;
  let times = paces([1, 1, 1, 1, 1, 1, 0.94, 0.94], today);
  globalThis.fetch = async (url, init) => {
    if (String(url).includes("/activity-pace-curves"))
      return times ? Response.json(times) : new Response("down", { status: 503 });
    if (!String(url).includes("/activity-power-curves")) return keepFetch(url, init);
    asked++;
    return bests ? Response.json(bests) : new Response("down", { status: 503 });
  };
  let r = await post("/watts-next/login", { token: "admintok" });
  if (r.headers.get("set-cookie")) cookie = r.headers.get("set-cookie").split(";")[0];
  const live = generatePlan(
    {
      goal: { type: "fitness" },
      level: "intermediate",
      days: { 2: 60, 3: 75, 5: 60, 6: 150, 7: 90 },
      strength: [1, 4],
    },
    today,
  );
  store.set("watts:plan", JSON.stringify(live));
  await req("/watts-next/profile"); // athlete info cached
  const saved = JSON.stringify([...store]);
  asked = 0;
  let page = await (await req("/watts-next/profile")).text();
  assert(
    page.includes("Weak spot: short attacks") && page.includes("Add to my plan") && asked === 1,
    "profile page: names the weak spot and offers the plan change, one request",
  );
  assert(
    page.split('class="lswitch"')[1]?.split("</nav>")[0].includes("?s=run"),
    "profile page: the switch is in the bar that stays on screen",
  );
  assert(JSON.stringify([...store]) === saved, "profile page: a visit writes nothing to KV");
  r = await post("/watts-next/profile", { focus: "short" });
  let now = JSON.parse(store.get("watts:plan"));
  assert(
    r.headers.get("location").includes("done=on") &&
      now.focus.id === "short" &&
      allSessions(now).some(isFocused) &&
      allSessions(now)
        .filter(isFocused)
        .every((s) => s.date > today),
    "profile page: adds the rides from tomorrow on",
  );
  page = await (await req("/watts-next/profile?done=on")).text();
  assert(
    page.includes("Take them out") && page.includes("instead of"),
    "profile page: shows the coming weak-spot rides",
  );
  const fday = allSessions(now).find(isFocused).date;
  assert(
    (await (await req("/watts-next/day/" + fday)).text()).includes("This one trains your weak spot"),
    "day page: says why the ride is there",
  );
  assert(
    (await (await req("/watts-next/plan")).text()).includes("Weak spot") &&
      planContext(now, today, {}).includes("Weak spot from the rider"),
    "the Plan page and the coach know the weak-spot rides",
  );
  bests = null;
  page = await (await req("/watts-next/profile")).text();
  assert(
    page.includes("didn't answer") || page.includes("didn&#39;t answer"),
    "profile page: says when Intervals.icu is down",
  );
  assert(page.includes("Take them out"), "profile page: the rides can still be taken out then");
  await post("/watts-next/profile", { focus: "" });
  now = JSON.parse(store.get("watts:plan"));
  assert(
    !now.focus &&
      now.focusOff &&
      JSON.stringify(allSessions(now).map((s) => s.workoutId)) ===
        JSON.stringify(allSessions(live).map((s) => s.workoutId)),
    "profile page: taking them out brings every ride back",
  );
  await post("/watts-next/profile", { focus: "nonsense" });
  assert(!JSON.parse(store.get("watts:plan")).focus, "profile page: an unknown ability changes nothing");
  bests = curves([902, 710, 510, 370, 330, 270, 226, 205], today);
  const goalForm = {
    type: "fitness",
    level: "intermediate",
    day2: "60",
    day3: "75",
    day5: "60",
    day6: "150",
    day7: "90",
  };
  await post("/watts-next/plan", goalForm);
  assert(!JSON.parse(store.get("watts:plan")).focus, "new plan: stays off once the rider took it out");
  store.delete("watts:plan");
  await post("/watts-next/plan", goalForm);
  assert(
    JSON.parse(store.get("watts:plan")).focus?.id === "short",
    "new plan: trains the weak spot when the goal needs it",
  );
  bests = null;
  store.delete("watts:plan");
  await post("/watts-next/plan", goalForm);
  assert(
    JSON.parse(store.get("watts:plan")).weeks.length === 12 && !JSON.parse(store.get("watts:plan")).focus,
    "new plan: built as usual when the power data can't be read",
  );
  // Running side.
  page = await (await req("/watts-next/profile?s=run")).text();
  assert(
    page.includes("Athlete profile") &&
      page.includes("Weak spot: endurance") &&
      page.includes("Race times") &&
      page.includes("24:06") &&
      !page.includes("Add to my plan"),
    "profile page: Running on a cycling plan shows the runner, and offers no change to the plan",
  );
  await post("/watts-next/profile", { focus: "run-long" });
  assert(!JSON.parse(store.get("watts:plan")).focus, "profile page: a running weak spot doesn't go in a cycling plan");
  const runLive = generatePlan(
    {
      goal: { sport: "run", type: "event", focus: "half", name: "Half", date: plus(today, 89) },
      level: "intermediate",
      days: { 2: 60, 4: 60, 5: 45, 7: 120 },
      strength: [],
    },
    today,
  );
  store.set("watts:plan", JSON.stringify(runLive));
  page = await (await req("/watts-next/profile")).text();
  assert(
    page.includes("Weak spot: endurance") && page.includes("Add to my plan"),
    "profile page: opens on Running with a running plan",
  );
  await post("/watts-next/profile", { focus: "run-long" });
  now = JSON.parse(store.get("watts:plan"));
  const rday = allSessions(now).find(isFocused);
  assert(
    now.focus.id === "run-long" &&
      workoutById(rday.workoutId).cat === "steady" &&
      planContext(now, today, {}).includes("a key run trains it"),
    "profile page: adds the runs for the weak spot",
  );
  assert(
    (await (await req("/watts-next/day/" + rday.date)).text()).includes("your weak spot, your pace past an hour"),
    "day page: says why the run is there",
  );
  times = null;
  page = await (await req("/watts-next/profile")).text();
  assert(
    /didn(&#39;|')t answer/.test(page) && page.includes("Take them out"),
    "profile page: Running says when Intervals.icu is down",
  );
  times = paces([1, 1, 1, 1, 1, 1, 0.94, 0.94], today);
  store.delete("watts:plan");
  await post("/watts-next/plan", {
    sport: "run",
    rtype: "event",
    rfocus: "half",
    name: "Half",
    date: plus(today, 89),
    level: "intermediate",
    day2: "60",
    day4: "60",
    day5: "45",
    day7: "120",
  });
  assert(
    JSON.parse(store.get("watts:plan")).focus?.id === "run-long",
    "new running plan: trains the weak spot when the goal needs it",
  );
  store.clear();
  for (const [k, v] of keep) store.set(k, v);
  globalThis.fetch = keepFetch;
  cookie = keepCookie;
}

// time in zones: kept from the activities a ride check reads, older workouts filled in once
{
  const { zonesOf, applyZones, backfillZones } = await import("../src/watts/workouts/zones.js");
  const { ZonesFold } = await import("../src/watts/workouts/zonescard.js");
  const { render } = await import("../src/jsx.js");
  const act = {
    id: "z1",
    type: "Ride",
    start_date_local: "2026-12-10T18:00:00",
    moving_time: 3600,
    icu_ftp: 221,
    icu_power_zones: [55, 75, 90, 105, 120, 150, 999],
    icu_zone_times: [
      ["Z1", 2161],
      ["Z2", 509],
      ["Z3", 18],
      ["Z4", 26],
      ["Z5", 92],
      ["Z6", 278],
      ["Z7", 10],
      ["SS", 26],
    ].map(([id, secs]) => ({ id, secs })),
    icu_hr_zones: [149, 166, 173, 185, 190, 196, 205],
    icu_hr_zone_times: [1482, 1185, 413, 4, 0, 0, 0],
  };
  const z = zonesOf(act);
  assert(
    z.p.join() === "2161,509,18,26,92,278,10" && z.pTop.join() === "121,165,198,232,265,331",
    "zones: all seven, sweet spot is left out, tops in watts",
  );
  assert(
    z.h.join() === "1482,1185,413,4,0,0,0" && z.hTop.join() === "149,166,173,185,190,196",
    "zones: heart rate with its bpm limits",
  );
  assert(
    zonesOf({ id: "x" }) === null && zonesOf({ icu_zone_times: null, icu_hr_zone_times: [0, 0] }) === null,
    "zones: nothing without data",
  );
  const { zoneExec } = await import("../src/watts/workouts/score.js");
  const { zoneLegend } = await import("../src/watts/workouts/graph.js");
  const easy = workoutById("end-120").steps,
    ex = (l) => JSON.stringify(zoneExec(easy, l));
  assert(
    zoneExec(easy, [900, 4000, 900, 600, 400, 300, 100]).exec < 0.9 &&
      ex([900, 4000, 900, 600, 400, 300, 100]) === ex([900, 4000, 900, 600, 400, 400]),
    "zones: a steady ride scores the same in seven zones as in six",
  );
  const lg = zoneLegend([
    { d: 60, p: 150 },
    { d: 10, p: 190 },
  ]);
  assert(
    lg.includes("Z6 anaerobic 121-150%") && lg.includes("Z7 neuromuscular &gt;150%"),
    "legend: Z6 up to 150%, Z7 above",
  );
  assert(zoneLegend([{ d: 60, p: 120 }], null, "run").includes("Z6 speed &gt;112%"), "legend: runs keep six zones");
  const html = render(ZonesFold({ z }));
  assert(
    html.includes("Power mostly Z1") &&
      html.includes("122–165 W") &&
      html.includes("266–331 W") &&
      html.includes("over 331 W") &&
      html.includes("var(--z7)") &&
      html.includes("36 min") &&
      html.includes("&lt;1%"),
    "zones row: ranges, times and shares",
  );
  assert(
    (html.match(/<li/g) || []).length === 12,
    "zones row: heart rate zones above the last one reached are left out",
  );
  assert(
    !render(ZonesFold({ z: { h: z.h } })).includes("Power") && ZonesFold({ z: undefined }) === null,
    "zones row: heart rate alone, or no row at all",
  );
  const mk = () => ({
    weeks: [
      {
        start: "2026-12-07",
        sessions: [{ date: "2026-12-10", workoutId: "th-3x10", status: "done", actual: { ids: ["z1"] } }],
      },
    ],
    extras: { "2026-12-09": [{ id: "g1", kind: "gym" }] },
  });
  const p = mk();
  applyZones(p, null);
  applyZones(p, [act]);
  assert(p.weeks[0].sessions[0].actual.zones.p[0] === 2161, "zones: kept with the done workout");
  const keep = globalThis.fetch;
  const asked = [];
  let up = false;
  globalThis.fetch = async (u) => (
    asked.push(String(u)),
    up ? Response.json([act, { id: "g1", icu_hr_zone_times: [600, 60, 0, 0, 0] }]) : new Response("", { status: 500 })
  );
  const old = mk(),
    who = { cred: { athleteId: "i1", apiKey: "k" } };
  await backfillZones(who, old, "2026-12-22");
  assert(!old.zonesFilled, "zones: older workouts are tried again when Intervals.icu is down");
  up = true;
  await backfillZones(who, old, "2026-12-22");
  assert(
    old.zonesFilled &&
      old.weeks[0].sessions[0].actual.zones &&
      old.extras["2026-12-09"][0].zones.h[0] === 600 &&
      asked.at(-1).includes("oldest=2026-12-09"),
    "zones: older workouts and sessions are filled in",
  );
  const calls = asked.length;
  await backfillZones(who, old, "2026-12-22");
  assert(asked.length === calls, "zones: only once");
  // Read before Z7 was a zone of its own: read again, once.
  const six = mk();
  Object.assign(six, { zonesFilled: true });
  six.weeks[0].sessions[0].actual.zones = { p: [2161, 509, 18, 26, 92, 288] };
  six.extras["2026-12-09"] = [{ id: "z1", kind: "ride", zones: { p: [2161, 509, 18, 26, 92, 288] } }];
  await backfillZones(who, six, "2026-12-22");
  assert(
    six.weeks[0].sessions[0].actual.zones.p[6] === 10 &&
      six.extras["2026-12-09"][0].zones.p[6] === 10 &&
      asked.length === calls + 1,
    "zones: rides kept with six zones are read again",
  );
  await backfillZones(who, six, "2026-12-22");
  assert(asked.length === calls + 1, "zones: and only once");
  globalThis.fetch = keep;
}

// --- skeletons (skeleton.ts): a tapped link shows the next page's shape, then opens it ---
{
  const { SKEL_JS, SKEL_V } = await import("../src/watts/skel/skel.gen.js");
  const SHAPES = JSON.parse(readFileSync("src/watts/skel/shapes.json", "utf8"));
  const run = async (base, link, { cached = false, down = false, ev = {}, attrs = {}, store = {} } = {}) => {
    const on = {},
      went = [],
      wait = { dataset: { skel: "readiness" } };
    const main = {
      classList: { add() {}, remove() {} },
      prepend: (b) => (main.box = b),
      getBoundingClientRect: () => ({ left: 0, top: 57, width: 390 }),
    };
    let stopped = false;
    const at = new URL(O + base + "/plan"),
      loc = {
        origin: at.origin,
        pathname: at.pathname,
        search: "",
        get href() {
          return at.href;
        },
        set href(h) {
          went.push({ h, shown: !!main.box });
        },
      };
    const a = { href: O + link, target: "", hasAttribute: () => false, ...attrs };
    const doc = {
      currentScript: { src: `${O}${base}/skel.js?v=${SKEL_V}` },
      querySelector: () => main,
      querySelectorAll: (q) => (q === "[data-skel]" ? [wait] : []),
      createElement: () => ({ setAttribute() {}, remove() {} }),
      addEventListener: (k, f) => (on[k] ??= f),
    };
    const caches = {
      open: async () => ({
        match: async () => (cached ? new Response("", { headers: { "x-wn-at": String(Date.now()) } }) : undefined),
      }),
    };
    const world = {
      document: doc,
      location: loc,
      navigator: { serviceWorker: { controller: {} } },
      caches,
      window: { caches },
      localStorage: { getItem: () => store.saved ?? null },
      innerHeight: 700,
      getComputedStyle: () => ({ paddingLeft: "16px", paddingRight: "16px" }),
      addEventListener() {},
      requestAnimationFrame: (f) => f(),
      setTimeout: (f, ms) => (ms ? 0 : f()),
      scrollTo() {},
      scrollY: 0,
    };
    new Function(...Object.keys(world), SKEL_JS)(...Object.values(world));
    if (down) {
      on.pointerdown({ target: { closest: () => a } });
      await new Promise((ok) => setTimeout(ok, 5));
    }
    on.click({ target: { closest: () => a }, button: 0, preventDefault: () => (stopped = true), ...ev });
    await new Promise((ok) => setTimeout(ok, 5));
    return {
      stopped,
      went,
      box: main.box,
      bars: (main.box?.innerHTML.match(/<i /g) || []).length,
      wait: wait.innerHTML,
    };
  };
  const size = (kind) => SHAPES.phone[kind].r.length / 6;
  // Its shape is that page's own, as the demo has it or as this phone last showed it.
  for (const [link, kind] of [
    ["", "today"],
    ["/coach", "coach"],
    ["/setup", "setup"],
    ["/plan/week", "plan/week"],
    ["/workouts?s=strength", "gym"],
    ["/workouts/build/m-hips", "build"],
    ["/workouts/end-60", "workout"],
    ["/workouts/session/m-hips", "session"],
    ["/day/2020-01-01", "past"],
    ["/day/2099-01-01", "day"],
    ["/year", "year"],
  ])
    assert(
      (await run("/watts-next", "/watts-next" + link)).bars === size(kind),
      `skeleton: ${link || "/"} gets the shape of ${kind}`,
    );
  for (const [name, w] of [
    ["phone", 358],
    ["wide", 848],
  ])
    for (const [kind, s] of Object.entries(SHAPES[name]))
      assert(
        s.w === w && s.r.length >= 60 && s.r.length % 6 === 0 && s.r.every(Number.isInteger),
        `skeleton: ${kind} has a shape (${name})`,
      );
  const mine = (k, n) => ({
    k,
    w: 358,
    h: 700,
    c: 0,
    f: 0,
    r: Array.from({ length: n }, (_, i) => [0, 0, i * 20, 100, 10, 5]).flat(),
  });
  const store = {
    saved: JSON.stringify([mine("workout", 7), mine("/workouts/end-60", 9), { ...mine("plan/week", 3), w: 848 }]),
  };
  assert(
    (await run("", "/workouts/end-60", { store })).bars === 9 &&
      (await run("", "/workouts/tempo-60", { store })).bars === 7,
    "skeleton: a page seen before comes back as it was, else as the last one of its kind",
  );
  assert(
    (await run("", "/plan/week", { store })).bars === size("plan/week"),
    "skeleton: a shape from another screen width isn't used",
  );
  assert(
    (await run("", "/coach", { store: { saved: "{broken" } })).bars === size("coach"),
    "skeleton: unreadable saved shapes do no harm",
  );
  const waiting = (await run("", "/coach")).wait;
  assert(
    waiting.includes("sk-b") && (waiting.match(/<i /g) || []).length < size("readiness"),
    "skeleton: Readiness waiting for its data gets its shape below the title",
  );
  const film = await run("/watts-next", "/watts-next/year/2026");
  assert(
    film.stopped && film.went.length === 1 && film.went[0].shown && film.box.innerHTML.includes("yrwait"),
    "skeleton: a year's story shows its dark stage at once",
  );
  const file = await req("/watts-next/skel.js");
  assert(
    file.status === 200 && /immutable/.test(file.headers.get("cache-control")) && (await file.text()) === SKEL_JS,
    "skeleton: its code is one file the phone keeps",
  );
  for (const base of ["", "/watts-next"]) {
    let t = await run(base, base + "/readiness#sleep");
    assert(
      t.stopped &&
        t.went.length === 1 &&
        t.went[0].shown &&
        t.went[0].h.endsWith("/readiness#sleep") &&
        t.bars === size("readiness"),
      `skeleton: shown before Readiness starts to load (${base || "own domain"})`,
    );
    t = await run(base, base + "/readiness", { cached: true });
    assert(t.went.length === 1 && !t.box, "skeleton: none for a page the phone has a copy of");
    t = await run(base, base + "/readiness", { cached: true, down: true });
    assert(!t.stopped && !t.box, "skeleton: and with a finger the link opens as it always did");
    t = await run(base, base + "/readiness", { down: true });
    assert(
      t.stopped && t.went.length === 1 && t.went[0].shown,
      "skeleton: with a finger, without a copy, the shape comes first",
    );
    t = await run(base, base + "/workouts?c=vo2", { cached: true });
    assert(t.went.length === 1 && t.box, "skeleton: a page asked for with a query always comes from the network");
    for (const [link, o] of [
      [base + "/settings/connect"],
      [base + "/plan#week"],
      ["/mcp/join"],
      [base + "/coach", { ev: { metaKey: true } }],
      [base + "/coach", { ev: { defaultPrevented: true } }],
      [base + "/coach", { attrs: { target: "_blank" } }],
    ]) {
      t = await run(base, link, o);
      assert(
        !t.stopped && !t.box && !t.went.length,
        `skeleton: leaves ${link || "/"} ${JSON.stringify(o || {})} to the browser`,
      );
    }
  }
}

// --- pages that open at once (pagecache.ts): the service worker's copies ---
{
  const code = await (await req("/watts-next/sw.js")).text();
  const stores = new Map(),
    on = {},
    asked = [],
    sentTo = [];
  const open = async (name) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const m = stores.get(name);
    return {
      match: async (k) => m.get(k)?.clone(),
      put: async (k, r) => void m.set(k, r),
      delete: async (k) => m.delete(k),
      keys: async () => [...m.keys()],
      add: async () => {},
    };
  };
  let page = "one",
    keepIt = "1",
    status = 200,
    hold = null,
    fail = 0;
  const fakeFetch = async (q, init = {}) => {
    const u = typeof q === "string" ? q : new URL(q.url).pathname,
      method = q.method || "GET";
    if (fail) {
      fail--;
      throw new TypeError("Load failed");
    }
    asked.push(method + " " + u + (init.headers?.["x-wn-warm"] ? " warm" : ""));
    const said = page;
    if (hold) await hold;
    if (u.endsWith("/rides/check")) return Response.json({ changed: true });
    return new Response(`${said}<script data-live>look()</script>`, {
      status,
      headers: { "content-type": "text/html", ...(keepIt ? { "x-wn-keep": keepIt } : {}) },
    });
  };
  const self = {
    addEventListener: (k, f) => (on[k] = f),
    location: { origin: "https://x.dev" },
    skipWaiting() {},
    clients: { claim() {} },
  };
  new Function("self", "caches", "fetch", code)(
    self,
    {
      open,
      match: async () => new Response("<body>offline"),
      delete: async (k) => stores.delete(k),
      keys: async () => [...stores.keys()],
    },
    fakeFetch,
  );
  const go = async (path, method = "GET", mode = "navigate") => {
    let out = null;
    const waits = [];
    on.fetch({
      request: { url: "https://x.dev/watts-next" + path, method, mode },
      respondWith: (p) => (out = p),
      waitUntil: (p) => waits.push(p),
    });
    const text = out && (await (await out).text());
    return { text, done: () => Promise.all(waits) };
  };
  const say = async (data) => {
    const w = [];
    on.message({ data, source: { postMessage: (m) => sentTo.push(m) }, ports: [], waitUntil: (p) => w.push(p) });
    await Promise.all(w);
    return sentTo.at(-1);
  };
  const shown = () => say({ wn: "shown", path: "/watts-next/plan" });
  const kept = () => stores.get("wn-pages")?.size || 0;

  let v;
  fail = 1;
  v = await go("/progress");
  await v.done();
  assert(v.text.startsWith("one") && asked.length === 1, "pages: one dropped connection is tried again");
  fail = 2;
  v = await go("/progress?x=1");
  assert(v.text === "<body>offline", "pages: two are the offline page");
  fail = 1;
  v = await go("/checkin", "POST");
  assert(
    v.text === '<body class="sent">offline' && asked.length === 1,
    "pages: a form is never sent twice by itself, and the page says to check it",
  );
  asked.length = 0;
  stores.clear();
  v = await go("/plan");
  await v.done();
  assert(v.text.startsWith("one") && kept() === 1, "pages: the first visit comes from the network and is kept");
  v = await go("/plan");
  let m = await shown();
  await v.done();
  assert(
    v.text === "one" && m.changed === false && m.live === "look()" && asked.length === 2,
    "pages: the next one shows the copy, asks again behind it, and only then looks for rides",
  );
  page = "two";
  v = await go("/plan");
  m = await shown();
  await v.done();
  assert(v.text === "one" && m.changed === true, "pages: the page is told when it changed");
  await say({ wn: "swap", path: "/watts-next/plan" });
  let k = asked.length;
  v = await go("/plan");
  m = await shown();
  await v.done();
  assert(
    v.text === "two" && !m.changed && asked.length === k,
    "pages: the swap shows the new copy without asking a third time",
  );
  await say({ wn: "warm", paths: ["/watts-next/coach", "/watts-next/plan", "https://evil.example/"] });
  assert(
    asked.at(-1) === "GET /watts-next/coach warm" && asked.length === k + 1 && kept() === 2,
    "pages: only tabs without a recent copy are fetched ahead",
  );
  await go("/checkin", "POST");
  assert(kept() === 0, "pages: a form forgets every copy");
  await go("/plan").then((x) => x.done());
  v = await go("/push/off", "POST", "cors");
  await v.done();
  assert(v.text === null && kept() === 0, "pages: so does any other POST, which goes out untouched");
  await go("/plan").then((x) => x.done());
  await say({ wn: "forget" });
  assert(kept() === 0, "pages: the loading screen forgets them once its form is done");
  await go("/plan").then((x) => x.done());
  await go("/rides/check", "POST", "cors");
  assert(kept() === 0, "pages: and a check that found a new ride");
  // A copy asked for before a change must not be kept after it.
  let free;
  hold = new Promise((r) => (free = r));
  const w = say({ wn: "warm", paths: ["/watts-next/plan"] });
  await new Promise((r) => setTimeout(r, 5));
  hold = null;
  await go("/checkin", "POST");
  free();
  await w;
  assert(kept() === 0, "pages: an answer from before a change is never kept");
  await go("/plan?saved=1").then((x) => x.done());
  assert(kept() === 0, "pages: with a query string nothing is kept");
  await go("/plan").then((x) => x.done());
  await go("/coach").then((x) => x.done());
  status = 503;
  v = await go("/plan");
  m = await shown();
  await v.done();
  assert(v.text === "two" && !m.changed && kept() === 2, "pages: a server hiccup leaves the copy");
  status = 200;
  keepIt = "no";
  v = await go("/plan");
  m = await shown();
  await v.done();
  assert(m.changed && kept() === 1, "pages: a page in the middle of an update isn't kept, the others are");
  keepIt = "";
  v = await go("/coach");
  await v.done();
  assert(kept() === 0, "pages: signed out, every copy goes");
  keepIt = "1";
  await go("/plan").then((x) => x.done());
  const old = stores.get("wn-pages").get("/watts-next/plan");
  old.headers.set("x-wn-at", String(Date.now() - 2 * 36e5));
  page = "three";
  v = await go("/plan");
  await v.done();
  assert(v.text.startsWith("three"), "pages: a copy over an hour old isn't shown");
}
// The router says which pages may be kept, and starts nothing in the background for a page fetched ahead.
{
  const { startSession } = await import("../src/watts/account/auth.js");
  const s = new Map([
    ["user:h1", JSON.stringify({ name: "N", athleteId: "i1", apiKey: "k" })],
    ["athlete:i1", "h1"],
    ["watts:athlete", JSON.stringify({ v: 5, at: Date.now(), name: "N", timezone: "UTC", ftp: 250 })],
  ]);
  const kv = {
    async get(k, t) {
      const v = s.get(k);
      return v == null ? null : t === "json" ? JSON.parse(v) : v;
    },
    async put(k, v) {
      s.set(k, v);
    },
    async delete(k) {
      s.delete(k);
    },
    async list() {
      return { keys: [], list_complete: true };
    },
  };
  const e2 = { USERS: kv, CREDENTIALS_KEY: "", ADMIN_TOKEN: "admintok", OWNER_ATHLETE_ID: "i1" };
  const ck = (await startSession(e2, "/watts-next")).split(";")[0];
  const today = gToday;
  s.set(
    "watts:plan",
    JSON.stringify(
      generatePlan(
        parseGoalForm(form({ type: "ftp", level: "beginner", day2: "60", day4: "60", day6: "120" }), today),
        today,
      ),
    ),
  );
  const get = async (path, headers = {}, c = ck) => {
    const waits = [];
    const r = await worker.fetch(
      new Request("https://x.dev/watts-next" + path, { headers: { cookie: c, ...headers } }),
      e2,
      { waitUntil: (p) => waits.push(p) },
    );
    return { r, html: await r.text(), waits };
  };
  const keepOf = async (path, c) => (await get(path, {}, c)).r.headers.get("x-wn-keep");
  assert(
    (await keepOf("/plan")) === "1" &&
      (await keepOf("/coach")) === "1" &&
      (await keepOf("/plan?x=1")) === "no" &&
      (await keepOf("/plan", "")) == null,
    "pages: signed-in pages may be kept, not with a query string, never the sign-in page",
  );
  const a = await get("/", { "x-wn-warm": "1" });
  assert(
    a.html.includes('id="refreshing"') && a.r.headers.get("x-wn-keep") === "no" && a.waits.length === 0,
    "pages: fetched ahead, Today starts no update and isn't kept while one is due",
  );
}

// --- its own domain (src/address.ts): watts-next.cc serves everything at the root, other addresses lead there ---
{
  const HOME = "https://watts-next.cc",
    OLD = "https://naidzinavicius.dev";
  const today = gToday;
  const s = new Map([
    ["user:h1", JSON.stringify({ name: "N", athleteId: "i1", apiKey: "k" })],
    ["athlete:i1", "h1"],
    ["watts:athlete", JSON.stringify({ v: 5, at: Date.now(), name: "N", timezone: "UTC", ftp: 230 })],
  ]);
  const kv = {
    async get(k, t) {
      const v = s.get(k);
      return v == null ? null : t === "json" ? JSON.parse(v) : v;
    },
    async put(k, v) {
      s.set(k, v);
    },
    async delete(k) {
      s.delete(k);
    },
    async list() {
      return { keys: [], list_complete: true };
    },
  };
  const e = {
    USERS: kv,
    CREDENTIALS_KEY: "",
    ADMIN_TOKEN: "admintok",
    OWNER_ATHLETE_ID: "i1",
    INTERVALS_CLIENT_ID: "7",
    INTERVALS_CLIENT_SECRET: "s",
    INTERVALS_REDIRECT_URI: OLD + "/intervals-mcp/intervals/callback",
  };
  const live = { ...e, WATTS_MOVED: "1" };
  s.set(
    "watts:plan",
    JSON.stringify(
      generatePlan(
        parseGoalForm(form({ type: "ftp", level: "beginner", day2: "60", day4: "60", day6: "120" }), today),
        today,
      ),
    ),
  );
  let ck = "";
  const ask = (url, init = {}, en = e) =>
    worker.fetch(
      new Request(url, {
        redirect: "manual",
        ...init,
        headers: { ...(ck ? { cookie: ck } : {}), ...(init.headers || {}) },
      }),
      en,
      {},
    );
  const to = (r) => r.status + " " + r.headers.get("location");

  let r = await ask(HOME + "/login", {
    method: "POST",
    body: new URLSearchParams({ token: "admintok" }),
    headers: { origin: HOME },
  });
  assert(
    to(r) === "303 /" && /^watts_sid=[a-f0-9]{48}; Path=\/;/.test(r.headers.get("set-cookie")),
    "domain: signing in sets the cookie for the whole site",
  );
  ck = r.headers.get("set-cookie").split(";")[0];
  for (const p of [
    "/",
    "/plan",
    "/coach",
    "/readiness",
    "/progress",
    "/profile",
    "/about-you",
    "/workouts",
    "/workouts?s=strength",
    "/workouts/ss-2x20",
    "/day/" + today,
    "/plan/new",
    "/settings",
    "/privacy",
    "/terms",
    "/offline",
    "/sw.js",
    "/manifest.webmanifest",
  ]) {
    const [a, b] = [await ask(HOME + p), await ask(OLD + "/watts-next" + p)];
    const [ha, hb] = [await a.text(), await b.text()];
    const plain = (h) =>
      h
        .replace(/https:\/\/[a-z.-]+\/watts-next\/link-preview/g, "PIC")
        .replace(/(href=")?(https:\/\/naidzinavicius\.dev)?\/intervals-mcp/g, "$1MCP")
        .replace(/(href="|<code>)\/mcp/g, "$1MCP")
        .replaceAll("/watts-next/figure.js", "FIG")
        .replaceAll(HOME, OLD)
        .replace(/\/watts-next(?=[\/"'?#<])/g, "");
    assert(
      a.status === 200 && b.status === 200 && plain(ha) === plain(hb),
      `domain: ${p} is the same page at the root`,
    );
    assert(!/(href|action|src)=""/.test(ha), `domain: ${p} has no empty links`);
  }
  r = await ask(HOME + "/watts-next/figure.js");
  assert(
    r.status === 200 && /javascript/.test(r.headers.get("content-type")),
    "domain: the 3D athlete's script stays beside its files",
  );
  assert(
    to(await ask(HOME + "/watts-next/day/2026-12-24?x=1")) === `302 ${HOME}/day/2026-12-24?x=1` &&
      to(await ask("http://watts-next.cc/plan")) === `301 ${HOME}/plan`,
    "domain: old paths and http lead to the page",
  );
  for (const h of ["wattsnext.cc", "www.wattsnext.cc", "www.watts-next.cc"])
    assert(
      to(await ask(`https://${h}/plan?week=1`)) === `301 ${HOME}/plan?week=1`,
      `domain: ${h} leads to the same page`,
    );
  assert(
    to(await ask("https://wattsnext.cc//evil.example/x")) === `301 ${HOME}//evil.example/x`,
    "domain: a strange path can't lead elsewhere",
  );
  assert(
    (await ask(HOME + "/mcp", { method: "POST" })).status === 401 &&
      !(await (await ask(HOME + "/admin")).text()).includes("Members") &&
      (await ask(HOME + "/mcpx")).status === 404,
    "domain: the connector is there only below /mcp, and a Watts Next session doesn't open it",
  );

  // Signing in with Intervals.icu comes back to the same domain, whatever the connector's address is set to.
  const signIn = async (base) => new URL((await ask(base + "/login/intervals")).headers.get("location")).searchParams;
  let q = await signIn(HOME);
  assert(
    q.get("redirect_uri") === HOME + "/intervals/callback" &&
      (await signIn(OLD + "/watts-next")).get("redirect_uri") === e.INTERVALS_REDIRECT_URI,
    "domain: sign-in returns to its own callback, the old address to the connector's",
  );
  const realFetch = globalThis.fetch;
  {
    const theirs = await signIn(HOME),
      kept = ck;
    ck = "";
    const r = await B.fresh(() => ask(`${HOME}/intervals/callback?code=c&state=${theirs.get("state")}`));
    assert(
      /err=failed/.test(r.headers.get("location")) && !r.headers.get("set-cookie"),
      "domain: a sign-in started in another browser signs nobody in",
    );
    ck = kept;
  }
  let sentUri = "";
  globalThis.fetch = async (url, init = {}) => {
    if (String(url) === "https://intervals.icu/api/oauth/token") {
      sentUri = init.body.get("redirect_uri");
      return Response.json({ access_token: "newtok", scope: "", athlete: { id: "i1", name: "N" } });
    }
    return realFetch(url, init);
  };
  ck = "";
  r = await ask(`${HOME}/intervals/callback?code=c&state=${q.get("state")}`);
  assert(
    to(r) === "303 /" &&
      /watts_sid=[a-f0-9]{48}; Path=\/;/.test(r.headers.get("set-cookie")) &&
      sentUri === HOME + "/intervals/callback",
    "domain: the callback signs the rider in at the root",
  );
  ck = r.headers.get("set-cookie").split(";")[0];
  assert(
    (await (await ask(HOME + "/")).text()).includes('id="today') ||
      (await (await ask(HOME + "/settings")).text()).includes("Sign out"),
    "domain: and they are signed in",
  );
  r = await ask(`${HOME}/intervals/callback?code=c&state=${q.get("state")}`);
  assert(
    /err=failed/.test(r.headers.get("location")) && !r.headers.get("set-cookie"),
    "domain: a used sign-in link doesn't work twice",
  );
  globalThis.fetch = realFetch;

  // Crawlers ask with HEAD, signed out, whether the front page and the logo are there.
  const kept = ck;
  ck = "";
  for (const p of ["/", "/icon-192.png", "/icon-512.png"])
    assert((await ask(HOME + p, { method: "HEAD" })).status === 200, `domain: HEAD ${p} answers without a sign-in`);
  assert(
    (await ask(HOME + "/plan", { method: "POST", headers: { origin: HOME } })).status === 401,
    "domain: changes still need a sign-in",
  );
  ck = kept;

  // The old address: as before until the switch, then its pages lead to the new one.
  const nav = { headers: { "sec-fetch-mode": "navigate" } },
    script = { headers: { "sec-fetch-mode": "cors" } };
  assert((await ask(OLD + "/watts-next/plan", nav)).status === 200, "move: nothing changes before the switch");
  assert(
    to(await ask(OLD + "/watts-next/plan?week=1", nav, live)) === `302 ${HOME}/plan?week=1` &&
      to(await ask(OLD + "/watts-next", {}, live)) === `302 ${HOME}/`,
    "move: pages lead to the same page at the new address",
  );
  r = await ask(OLD + "/watts-next/plan", script, live);
  assert(r.status === 410 && !r.headers.get("x-wn-keep"), "move: a kept copy of a page isn't confirmed");
  for (const p of ["/sw.js", "/manifest.webmanifest", "/icon-192.png", "/offline", "/storage"])
    assert(
      (await ask(OLD + "/watts-next" + p, script, live)).status === 200,
      `move: ${p} keeps answering at the old address`,
    );
  assert(
    (await ask(OLD + "/watts-next/webhook", { method: "POST", body: "{}" }, live)).status ===
      (await ask(OLD + "/watts-next/webhook", { method: "POST", body: "{}" })).status,
    "move: the webhook keeps answering at the old address",
  );
  assert(
    (await ask("https://intervals-mcp.x.workers.dev/watts-next/plan", nav, live)).status === 200,
    "move: the workers.dev address still works",
  );
  assert(
    (await ask(OLD + "/intervals-mcp/mcp", { method: "POST", body: "{}" }, live)).status === 401,
    "move: the connector stays where it is",
  );
  ck = "";
  assert(
    !/Used Watts Next at|new address/.test(await (await ask(HOME + "/", {}, live)).text()),
    "move: the sign-in page doesn't bring up the old address",
  );
}
// Rides by heart rate, for riders without a power meter.
{
  const { unitsFor } = await import("../src/watts/workouts/sport.js");
  const { HR_TEST, WORKOUTS, exportBy, goesByHr, libraryFor, toIntervalsText, workoutById } =
    await import("../src/watts/workouts/workouts.js");
  const { allSessions } = await import("../src/watts/plan/planweeks.js");
  const { generatePlan, hrRidesOnly, rebuildWeek, replanFuture } = await import("../src/watts/plan/plan.js");
  const { eventFor, setRideTargets, syncKey } = await import("../src/watts/plan/sync.js");
  const { hrExec, scoreRide } = await import("../src/watts/workouts/score.js");
  const { stepRows, powerGraph } = await import("../src/watts/workouts/graph.js");
  const { thresholds, rideByOf } = await import("../src/watts/account/owner.js");
  const { pickWorkout: suggest } = await import("../src/watts/today/suggest.js");
  const max = [136, 149, 158, 167, 172, 177, 192],
    zones = { max, names: [], from: "ride", lthr: 168 };
  const thr = { rideBy: "hr", rideHr: zones, rideLthr: 168 };
  const u = unitsFor("ride", thr),
    ss = workoutById("ss-4x10") || WORKOUTS.find((w) => w.cat === "sweetspot" && goesByHr(w));
  assert(
    u.at(65, 600) === "137-149 bpm" && u.at(50, 600) === "up to 136 bpm" && u.at(110, 180) === "168-172 bpm",
    "hr rides: steps are bpm ranges",
  );
  assert(
    u.at(110, 60) === "By feel" && u.pct(110, 60) === "Hard" && u.at(50, 60) === "up to 136 bpm",
    "hr rides: short hard steps go by feel, short easy ones don't",
  );
  const u3 = unitsFor("ride", { rideBy: "hr", rideHr: { max: [150, 168, 190] } }),
    u0 = unitsFor("ride", { rideBy: "hr" });
  assert(
    u3.pct(65, 600) === "Z1" && u3.pct(97, 600) === "Z2" && u3.at(110, 240) === "169-190 bpm",
    "hr rides: 3 zones",
  );
  assert(
    u0.at(65, 600) === "Z2" &&
      u0.hrP === null &&
      !/NaN|undefined|null/.test(stepRows(ss.steps, u0) + powerGraph(ss.steps, u0)),
    "hr rides: without zones the steps say Z1 to Z5",
  );
  const html =
    stepRows(ss.steps, u) +
    powerGraph(ss.steps, u, { ride: { step: 30, ftp: 250, w: Array(100).fill(200), h: Array(100).fill(150) } });
  assert(
    !/%<| W<|\d W\b/.test(html) && html.includes("ghr") && !html.includes("gride"),
    "hr rides: no watts or % on the steps or the graph, even with power",
  );

  const txt = (steps, z = zones) => toIntervalsText(steps, exportBy("ride", { rideBy: "hr", rideHr: z }));
  const steps = [
    { d: 600, from: 45, to: 70 },
    {
      reps: 3,
      steps: [
        { d: 30, p: 110, label: "Opener" },
        { d: 90, p: 55 },
      ],
    },
    { d: 1200, p: 82, label: "Low cadence 60-65 rpm" },
  ];
  assert(
    txt(steps) === "- 10m Z1-Z2 HR\n\nMain set 3x\n- Hard, by feel 30s freeride\n- 1m30s Z1 HR\n\n- 20m Z3 HR 60-65rpm",
    "hr rides: sent as heart rate zones: " + JSON.stringify(txt(steps)),
  );
  assert(
    txt([{ d: 600, p: 65 }], { ...zones, from: "watts" }) === "- 10m 82-89% LTHR",
    "hr rides: own zones go as % of LTHR",
  );
  assert(
    toIntervalsText([{ d: 600, p: 65 }], exportBy("ride", { rideBy: "power", rideHr: zones })) === "- 10m 65%",
    "power rides are sent as before",
  );

  assert(
    WORKOUTS.filter((w) => /sprint|anaerobic/.test(w.cat)).every((w) => !goesByHr(w)),
    "hr rides: no sprint or anaerobic rides",
  );
  assert(
    goesByHr(workoutById("vo2-4x4")) &&
      goesByHr(workoutById("th-2x20")) &&
      !goesByHr(workoutById("vo2-30-30")) &&
      !goesByHr(workoutById("test-20")) &&
      goesByHr(workoutById(HR_TEST)),
    "hr rides: long efforts stay, 30/30s and the FTP test don't",
  );
  assert(
    libraryFor("ride").length === WORKOUTS.length && libraryFor("run", true) === libraryFor("run"),
    "hr rides: other riders' library is whole",
  );
  const day = "2026-12-28",
    days = { 2: 60, 4: 75, 6: 150, 7: 60 };
  for (const type of ["fitness", "ftp", "sprint", "climb", "base", "weight"])
    for (const level of ["beginner", "advanced"]) {
      const p = generatePlan({ goal: { type, hr: true }, level, days }, day);
      const rides = allSessions(p).map((s) => workoutById(s.workoutId));
      assert(rides.length > 40 && rides.every(goesByHr), `hr plan ${type} ${level}: every ride works by heart rate`);
      assert(
        rides.some((w) => ["vo2max", "threshold", "sweetspot", "tempo"].includes(w.cat)),
        `hr plan ${type} ${level}: still has hard rides`,
      );
      replanFuture(p, { days: { ...days, 2: 90 }, strength: [] }, day);
      rebuildWeek(p, p.weeks[5], days, day);
      assert(
        allSessions(p).every((s) => goesByHr(workoutById(s.workoutId))),
        `hr plan ${type} ${level}: also after a change of days`,
      );
    }
  const sw = generatePlan({ goal: { type: "sprint" }, level: "advanced", days }, day);
  const need = allSessions(sw).filter((s) => !goesByHr(workoutById(s.workoutId)));
  assert(need.length > 3 && hrRidesOnly(sw, day) === 0, "a power plan is left alone");
  need[0].adapted = "manual";
  sw.goal.hr = true;
  const mine = need[0].workoutId;
  assert(
    hrRidesOnly(sw, day) === need.length - 1 &&
      need[0].workoutId === mine &&
      need.slice(1).every((s) => goesByHr(workoutById(s.workoutId))),
    "switching to heart rate swaps the rides that need power, not the ones picked by hand",
  );

  const s = need[1];
  const was = syncKey(s, sw);
  setRideTargets(sw, "hr", zones);
  assert(
    syncKey(s, sw) === s.workoutId + "+hr" && was !== syncKey(s, sw) && !JSON.stringify(sw).includes("rideHr"),
    "switching sends the coming rides again, and nothing extra is saved",
  );
  assert(
    / HR\b/.test(eventFor(s, thr).description) &&
      !/\d%/.test(eventFor(s, thr).description.split("\n\n").slice(1).join()),
    "the calendar workout has heart rate targets",
  );

  // The score: in the zone after the first 2 minutes of each effort.
  const plan = [
    { d: 600, p: 50 },
    {
      reps: 2,
      steps: [
        { d: 600, p: 88, label: "Tempo" },
        { d: 300, p: 50, label: "Easy" },
      ],
    },
  ];
  const ride = (hard) => [
    ...Array(600).fill(120),
    ...[0, 1].flatMap(() => [...Array(100).fill(140), ...Array(500).fill(hard), ...Array(300).fill(145)]),
  ];
  assert(hrExec(plan, ride(154), max).exec === 1, "hr score: on target, with the climb and the slow way down left out");
  assert(
    hrExec(plan, ride(140), max).exec < 0.1 &&
      /Tempo 1 of 2: 0 of 8 min in Z3/.test(hrExec(plan, ride(140), max).worst),
    "hr score: under the zone, and says where",
  );
  assert(hrExec(plan, ride(175), max).exec < 0.1, "hr score: too hard counts too");
  assert(
    hrExec([{ d: 240, p: 112 }], Array(240).fill(185), max).exec === 1,
    "hr score: nothing is too high for the top zone",
  );
  assert(hrExec(plan, ride(154).slice(0, 1500), max).exec < 0.6, "hr score: a missing effort counts");

  // Efforts that differ only within one heart rate zone are one step: on the page, on the calendar and in the score.
  const { aboutFor, flatten, joinSteps, stepCount } = await import("../src/watts/workouts/workouts.js");
  const ladder = workoutById("ss-ladder"),
    prog = workoutById("th-progressive"),
    powerU = unitsFor("ride", { ftp: 250 });
  const block = (w, un) =>
    joinSteps(w.steps, un)
      .find((x) => x.reps && x.steps[0].d >= 240)
      .steps.map((x) => `${x.label || "-"} ${x.d / 60}`)
      .join(", ");
  assert(
    block(ladder, u) === "Step 1 8, Step 2 4, Easy 4" &&
      stepCount(ladder.steps, u) === 5 &&
      stepCount(ladder.steps, powerU) === 6,
    "joined steps: 85% and 90% are both Z3, so one 8 min step",
  );
  assert(block(prog, u) === "- 12, Easy 5", "joined steps: three in one zone are one, without a number");
  assert(
    joinSteps(ladder.steps, powerU) === ladder.steps &&
      toIntervalsText(ladder.steps).includes("- 4m 85%\n- 4m 90%\n- 4m 95%"),
    "joined steps: by power nothing changes",
  );
  assert(
    txt(ladder.steps).includes("- 8m Z3 HR\n- 4m Z4 HR\n- 4m Z1 HR") &&
      (powerGraph(ladder.steps, u).match(/<rect/g) || []).length === 9,
    "joined steps: the calendar and the graph have them too",
  );
  const runHr = { runBy: "hr", hrZones: zones, lthr: 168, pace: 3.7 },
    long = workoutById("run-long-90-prog");
  assert(
    toIntervalsText(long.steps, exportBy("run", runHr)).includes("- 20m Z3 HR") &&
      stepCount(long.steps, unitsFor("run", runHr)) === 4 &&
      stepCount(long.steps, unitsFor("run", { pace: 3.7 })) === 5,
    "joined steps: runs by heart rate too, not by pace",
  );
  for (const id of [
    "th-cadence-3x9",
    "th-2x20-cadence",
    "end-75-spinups",
    "rec-legs",
    "zone-check",
    "run-walk-3-2",
    "run-th-alternations",
    "run-zone-check",
  ])
    for (const top of [max, [150, 168, 190]]) {
      const x = workoutById(id),
        un = unitsFor(x.sport || "ride", {
          rideBy: "hr",
          rideHr: { max: top },
          runBy: "hr",
          hrZones: { max: top },
          lthr: 168,
        });
      assert(stepCount(x.steps, un) === stepCount(x.steps), `joined steps: ${id} keeps its cues`);
    }
  for (const x of [...WORKOUTS, ...libraryFor("run")]) {
    const un = unitsFor(x.sport || "ride", { rideBy: "hr", rideHr: zones, ...runHr });
    assert(
      flatten(joinSteps(x.steps, un)).reduce((t, y) => t + y.d, 0) === x.duration,
      `joined steps: ${x.id} is as long as before`,
    );
  }
  assert(
    libraryFor("ride", true).every((x) => !/%|\bFTP\b|watts/i.test(aboutFor(x, u))) &&
      aboutFor(ladder, powerU) === ladder.about,
    "hr rides: descriptions without % of FTP; by power as before",
  );
  s.workoutId = "ss-ladder";
  assert(
    syncKey(s, sw) === "ss-ladder+hr+join" && !/%/.test(eventFor(s, thr).description),
    "joined steps: rides already on the calendar are sent once more",
  );
  const rode = [
    ...Array(480).fill(120),
    ...[0, 1, 2].flatMap(() => [...Array(480).fill(155), ...Array(240).fill(163), ...Array(240).fill(130)]),
    ...Array(420).fill(120),
  ];
  assert(
    hrExec(ladder.steps, rode, max).exec === 1 &&
      /Step 1 1 of 3: 0 of 6 min in Z3/.test(
        hrExec(
          ladder.steps,
          rode.map((v) => (v === 155 ? 140 : v)),
          max,
        ).worst,
      ),
    "joined steps: scored as shown",
  );
  const w = { steps: plan, duration: 2400, tss: 40 };
  const r = scoreRide(w, { time: 2400, load: 40, watts: null, hr: ride(154), hrTops: max });
  assert(
    r.score === 10 && r.by === "hr" && scoreRide(w, { time: 2400, load: 40, hr: null, hrTops: max }).power === false,
    "hr score: in the ride's score; without heart rate it's time and load",
  );

  const f = (o) => ({ get: (k) => o[k] ?? null });
  assert(
    rideByOf(f({ meter: "no", rideby: "power" })).by === "hr" &&
      rideByOf(f({ meter: "yes", rideby: "hr" })).by === "hr" &&
      rideByOf(f({ meter: "yes" })).by === "power" &&
      rideByOf(f({})) === null,
    "no power meter always means heart rate",
  );
  assert(thresholds({ ftp: 200 }).rideBy === "power", "riders who were never asked stay on power");
  // Power only indoors: by where each ride is.
  {
    const { placeOn, rideByOn, thrOn } = await import("../src/watts/place.js");
    const { pickAt } = await import("../src/watts/today/suggest.js");
    const { setupSteps } = await import("../src/watts/account/firststeps.js");
    assert(
      rideByOf(f({ meter: "in", rideat: "out" })).by === "hr" &&
        rideByOf(f({ meter: "in" })).by === "power" &&
        rideByOf(f({ meter: "in" })).in,
      "only indoors: by where they mostly ride",
    );
    const p = generatePlan({ goal: { type: "sprint" }, level: "advanced", days }, day);
    assert(
      placeOn(p, day) === null &&
        rideByOn(p, day) === "power" &&
        rideByOn({ ...p, rideAt: { [day]: "out" } }, day) === "hr",
      "other riders: their setting, or what one ride was set to",
    );
    setRideTargets(p, "power", zones, true);
    const x = allSessions(p).find((s) => !goesByHr(workoutById(s.workoutId))),
      id = x.workoutId,
      role = x.role;
    assert(hrRidesOnly(p, day) === 0, "indoors every ride stays");
    p.rideAt = { [x.date]: "out" };
    assert(
      hrRidesOnly(p, day) === 1 && goesByHr(workoutById(x.workoutId)) && x.inside.id === id,
      "outdoors: a ride that needs power is swapped",
    );
    assert(
      syncKey(x, p).endsWith("+hr") && thrOn({ rideIn: true, rideBy: "power" }, p, x.date).rideBy === "hr",
      "and goes by heart rate",
    );
    p.rideAt[x.date] = "in";
    assert(hrRidesOnly(p, day) === 1 && x.workoutId === id && x.role === role && !x.inside, "indoors it comes back");
    p.rideAt[x.date] = "out";
    hrRidesOnly(p, day);
    x.workoutId = "end-60";
    p.rideAt[x.date] = "in";
    hrRidesOnly(p, day);
    assert(x.workoutId === "end-60" && !x.inside, "unless it was changed in between");
    // A finished ride is scored by where it really was, whatever the switch said.
    const { scoreDone } = await import("../src/watts/today/daily.js");
    const real = globalThis.fetch;
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify([
          { type: "time", data: [...Array(3600).keys()] },
          { type: "watts", data: Array(3600).fill(140) },
          { type: "heartrate", data: Array(3600).fill(143) },
        ]),
        { headers: { "content-type": "application/json" } },
      );
    for (const [type, said, by, at] of [
      ["Ride", "in", "hr", "out"],
      ["VirtualRide", "out", undefined, "in"],
    ]) {
      const dp = generatePlan({ goal: { type: "fitness" }, level: "beginner", days }, day),
        d = allSessions(dp)[0];
      setRideTargets(dp, "power", zones, true);
      Object.assign(d, { workoutId: "end-60", status: "done", actual: { ids: ["i9"], time: 3600, load: 45 } });
      dp.rideAt = { [d.date]: said };
      await scoreDone(
        { USERS: { get: async () => null, put: async () => {} } },
        { cred: "k" },
        dp,
        [
          {
            id: "i9",
            type,
            start_date_local: d.date + "T10:00:00",
            moving_time: 3600,
            icu_training_load: 45,
            icu_ftp: 200,
            icu_hr_zones: max,
          },
        ],
        d.date,
        200,
      );
      assert(
        d.actual.score > 8 && d.actual.scored.by === by && dp.rideAt[d.date] === at,
        `a ${type} said to be ${said}doors is scored ${at}doors: ` + JSON.stringify([d.actual.score, d.actual.scored]),
      );
    }
    globalThis.fetch = real;
    const st = { prefs: { sport: "ride", minutes: { 1: 60 }, level: "advanced" }, picks: {} };
    const sprint = WORKOUTS.find((w) => w.cat === "sprint");
    const out = pickAt(st, { id: sprint.id, seed: 0, kind: "hard", sport: "ride", cat: "sprint", why: "" }, "out", day);
    assert(
      goesByHr(workoutById(out.id)) && pickAt(st, out, "in", day).id === sprint.id,
      "daily suggestions: the same, there and back",
    );
    const list = (a) =>
      JSON.stringify(
        setupSteps({
          base: "",
          athlete: { ftp: 200, rideHr: zones, sendsTo: ["Garmin"], ...a },
          start: { at: "", done: [] },
          plan: p,
          push: null,
          ua: "",
        }).map((x) => [x.id, x.id === "rides" && x.text]),
      );
    assert(
      list({ meterIn: true, rideBy: "power" }).includes("Tap Outdoors on the ride") &&
        list({ meterIn: true, rideBy: "hr" }).includes("Tap Indoors on the ride") &&
        !list({ rideBy: "power" }).includes("rides"),
      "first steps explain the switch to riders with power only indoors",
    );
  }
  const { rideNews } = await import("../src/watts/today/news.js");
  assert(
    rideNews({ base: "", athlete: { hasMeter: null } }, { prefs: { sport: "ride" } }) &&
      !rideNews({ base: "", athlete: { hasMeter: null } }, { prefs: { sport: "run" } }) &&
      !rideNews({ base: "", athlete: { hasMeter: true } }, { prefs: { sport: "ride" } }),
    "the New card is for riders who were never asked, not for runners",
  );
  for (let i = 0; i < 40; i++)
    assert(
      goesByHr(suggest({ sport: "ride", minutes: { 1: 60 }, level: "advanced", hr: true }, "ride", "hard", {}, day, i)),
      "daily suggestions: only rides by heart rate",
    );
}

// Turning notifications on at the new address replaces the same phone's old address, so nothing arrives twice.
{
  const { addDevice, loadPush } = await import("../src/watts/messages/push.js");
  const s = new Map(),
    kv = {
      async get(k, t) {
        const v = s.get(k) ?? null;
        return t === "json" ? JSON.parse(v) : v;
      },
      async put(k, v) {
        s.set(k, v);
      },
    };
  const on = (id, home) =>
    addDevice({ USERS: kv }, { endpoint: `https://${id}`, keys: { p256dh: "p", auth: "a" } }, null, home);
  await on("web.push.apple.com/old");
  await on("fcm.googleapis.com/laptop");
  await on("web.push.apple.com/new", true);
  await on("web.push.apple.com/new", true);
  await on("web.push.apple.com/ipad", true);
  assert(
    (await loadPush({ USERS: kv })).subs.map((x) => x.endpoint.split("/").pop()).join() === "laptop,new,ipad",
    "move: the phone's old notifications go when it signs up at the new address",
  );
}

// Devices and apps in Settings: what's connected to Intervals.icu, and where activities came from.
{
  const { linksOf, sourcesOf, deviceList, devicesValue } = await import("../src/watts/account/devices.js");
  const { DevicesCard } = await import("../src/watts/account/devicescard.js");
  const flags = {
    icu_garmin_health: true,
    icu_garmin_training: true,
    icu_garmin_sync_activities: true,
    icu_garmin_download_wellness: true,
    icu_garmin_upload_workouts: true,
    wahoo_user_id: null,
    wahoo_sync_activities: true,
    zwift_user_id: "z",
    zwift_sync_activities: true,
    zwift_upload_workouts: false,
    oura_scope: "daily",
    strava_authorized: false,
    strava_sync_activities: true,
  };
  const links = linksOf(flags);
  assert(
    links.map((l) => l.id).join() === "garmin,zwift,oura",
    "only what is really connected counts, not a switch left on",
  );
  assert(
    linksOf({ id: "i1" }) === null && linksOf(null) === null && linksOf({ wahoo_user_id: null }).length === 0,
    "not told is not the same as nothing connected",
  );
  const act = (day, source, device_name, more = {}) => ({
    start_date_local: day + "T08:00:00",
    source,
    device_name,
    file_type: "fit",
    ...more,
  });
  const seen = sourcesOf([
    act("2026-11-01", "GARMIN_CONNECT", "Garmin Edge 1050"),
    act("2026-12-22", "GARMIN_CONNECT", "Garmin Edge 1050"),
    act("2026-12-26", "GARMIN_CONNECT", "Garmin Forerunner 970"),
    act("2026-12-10", "ZWIFT", "ZWIFT [\u0004"),
    act("2026-12-27", "OAUTH_CLIENT", "MAKER App", { oauth_client_name: "ROUVY <b>" }),
    act("2026-10-05", "WAHOO", "Wahoo ELEMNT BOLT"),
    act("2026-12-27", "UPLOAD", "Garmin Edge 530"),
    act("2026-12-27", "OAUTH_CLIENT", null, { oauth_client_name: "Watts Next", file_type: null }),
    act("2026-12-27", "STRAVA", null),
  ]);
  assert(
    JSON.stringify(seen.map((s) => [s.name, s.last])) ===
      JSON.stringify([
        ["ROUVY <b>", "2026-12-27"],
        ["Garmin", "2026-12-26"],
        ["Zwift", "2026-12-10"],
        ["Wahoo", "2026-10-05"],
      ]),
    "each brand or app is there once, with its last activity; uploads and typed-in sessions are left out: " +
      JSON.stringify(seen),
  );
  const list = deviceList(links, seen),
    card = (l, k, s) => String(DevicesCard({ base: "/w", list: l, links: k, seen: s, today: "2026-12-27" }));
  assert(
    devicesValue(list, true) === "Garmin +3" &&
      devicesValue([], true) === "None yet" &&
      devicesValue([], false) === "Not known",
    "the closed row names a connected brand and counts the rest, without the one taken off",
  );
  const h = card(list, links, seen);
  assert(
    h.includes("Sends activities and health data. Gets your planned workouts") &&
      h.includes("<b>Oura</b>") &&
      h.includes("Sends health data<") &&
      /Wahoo<\/b>.*?Not connected any more/.test(h) &&
      h.includes("<span>Yesterday</span>") &&
      h.includes("ROUVY &lt;b&gt;") &&
      (h.match(/class="brandic"/g) || []).length === 5 &&
      h.includes('aria-hidden="true">R</i>') &&
      h.includes("Arcticons") &&
      !h.includes("Forerunner"),
    "the card says what each one sends and gets, and when it last did",
  );
  assert(
    card(deviceList(links, null), links, null).includes("say when they last sent something") &&
      card([], [], []).includes("Nothing connected yet"),
    "it says so when Intervals.icu doesn't answer, and when nothing is connected",
  );
  const strava = linksOf({ strava_authorized: true });
  assert(
    devicesValue(deviceList(strava, []), true) === "None yet" &&
      card(deviceList(strava, []), strava, []).includes("let Intervals.icu pass its activities on"),
    "Strava alone doesn't count as a source",
  );
}

// Fewer steps in Intervals.icu: switches turned on from here, and Garmin's history.
{
  const { linksOf, offs, turnOn, appsOn } = await import("../src/watts/account/devices.js");
  const { TurnOnRows } = await import("../src/watts/account/devicescard.js");
  const H = await import("../src/watts/garmin/history.js");
  const { setupSteps, nextStep } = await import("../src/watts/account/firststeps.js");
  const icu = {
    id: "i1",
    icu_garmin_health: true,
    icu_garmin_training: true,
    icu_garmin_sync_activities: true,
    icu_garmin_download_wellness: false,
    icu_garmin_upload_workouts: false,
    wahoo_user_id: null,
    wahoo_upload_workouts: false,
    zwift_user_id: "z",
    zwift_sync_activities: true,
    zwift_upload_workouts: null,
    strava_authorized: true,
    strava_sync_activities: false,
  };
  const off = offs(linksOf(icu));
  assert(
    JSON.stringify(off.map((x) => [x.id, x.parts])) === '[["garmin",["body","out"]],["zwift",["out"]]]',
    "what's off counts for connected brands only, never for Strava: " + JSON.stringify(off),
  );
  assert(
    offs(linksOf(icu), false)[0].parts.join() === "out" &&
      offs(linksOf({ ...icu, icu_garmin_training: false }))[0].parts.join() === "body" &&
      offs(null).length === 0,
    "no health data for riders who wear nothing at night, nothing Garmin wasn't allowed to do",
  );
  const rows = String(TurnOnRows({ base: "/w", links: linksOf(icu), athlete: {}, back: "setup" }));
  assert(
    rows.includes("Garmin is connected") &&
      rows.includes("Sleep and health data and planned workouts are still off.") &&
      rows.includes('action="/w/devices/on"') &&
      rows.includes("Planned workouts are still off."),
    "a row for each says what's off",
  );

  const saveF = globalThis.fetch,
    sent = [];
  let have = { ...icu },
    answer = null,
    dated = [],
    down = false;
  globalThis.fetch = async (url, init = {}) => {
    const u = new URL(String(url)),
      p = u.pathname.replace("/api/v1", "");
    if (p === "/athlete/0/connections")
      return Response.json({ mywhoosh_connected: true, rouvy_connected: false, hammerhead_connected: true });
    if (p === "/athlete/0/activities")
      return down
        ? new Response("", { status: 500 })
        : Response.json(dated.filter((a) => a.start_date_local.slice(0, 10) <= u.searchParams.get("newest")));
    if (p !== "/athlete/0") return saveF(url, init);
    if (init.method !== "PUT") return Response.json(have);
    if (answer) return new Response("no", { status: answer });
    sent.push(JSON.parse(init.body));
    have = { ...have, ...sent.at(-1) };
    return Response.json(have);
  };
  try {
    assert(
      (await turnOn("k", "zwift")).join() === "Zwift" && JSON.stringify(sent) === '[{"zwift_upload_workouts":true}]',
      "one brand: only its switch that is off is written",
    );
    assert(
      (await turnOn("k", "all", false)).join() === "Garmin" &&
        JSON.stringify(sent[1]) === '{"icu_garmin_upload_workouts":true}',
      "all: the rest, without health data for no nights",
    );
    await turnOn("k", "strava");
    assert(sent.length === 2, "nothing off, or a brand that has none: nothing is written");
    answer = 403;
    assert(
      (await turnOn("k", "garmin").catch((e) => e)).scope === true,
      "a sign-in that may not change settings is told apart",
    );
    answer = 500;
    assert((await turnOn("k", "garmin").catch((e) => e)).scope !== true, "from any other failure");
    answer = null;
    assert((await appsOn({ cred: "k" })).join() === "mywhoosh,karoo", "apps connected from their own side are known");

    const T = "2026-12-27",
      ride = (d, more = {}) => ({
        id: d,
        start_date_local: d + "T08:00:00",
        moving_time: 3600,
        source: "GARMIN_CONNECT",
        ...more,
      });
    const D = async (...a) => ((dated = a), H.depthOf({ cred: "k" }, T));
    assert(
      (await D(ride("2026-12-20"))) === "short" &&
        (await D(ride("2026-01-10"))) === "year" &&
        (await D(ride("2019-05-01"))) === "more",
      "how far back the training goes",
    );
    assert(
      (await D(ride("2019-05-01", { moving_time: undefined, source: "STRAVA", _note: "x" }))) === "short",
      "Strava's empty ones don't count",
    );
    down = true;
    assert((await H.depthOf({ cred: "k" }, T)) === null, "no answer is not a short history");
    down = false;

    const mem = new Map(),
      kv = {
        get: async (k, t) => {
          const v = mem.get(k) ?? null;
          return v && t === "json" ? JSON.parse(v) : v;
        },
        put: async (k, v) => void mem.set(k, v),
        delete: async (k) => void mem.delete(k),
      };
    const E = { USERS: kv },
      owner = { cred: "k" },
      G = linksOf(icu),
      rec = () => JSON.parse(mem.get("watts:history")),
      say = (x, d = T) => H.historyAction(E, new Map([["do", x]]), d);
    dated = [ride("2026-12-20")];
    assert(
      (await H.lookHistory(E, owner, linksOf({ ...icu, icu_garmin_health: false, icu_garmin_training: false }), T)) ===
        null && !mem.size,
      "riders without Garmin have no history step",
    );
    let h = await H.lookHistory(E, owner, G, T);
    assert(h.depth === "short" && rec().depth === "short", "a short one is remembered");
    await say("later");
    await say("pasted");
    assert(!rec().next && !rec().pasted, "nothing to put off before asking");
    mem.set(
      "watts:push",
      JSON.stringify({ subs: [{ endpoint: "https://web.push.apple.com/x", p256dh: "", auth: "", at: "" }] }),
    );
    await say("asked");
    const push = () => JSON.parse(mem.get("watts:push"));
    assert(
      rec().asked === T && rec().next === "2026-12-29" && push().mail === "2026-12-29",
      "asked: again in two days, on the phone too",
    );
    const card = (d) => {
      const c = H.HistoryCard({ base: "/w", h: rec(), today: d });
      return c ? String(c) : "";
    };
    assert(
      !card("2026-12-28") &&
        card("2026-12-29").includes("Is Garmin's email in?") === false &&
        card("2026-12-29").includes("email in?") &&
        card("2027-02-01").includes("Still no email"),
      "Today asks when it's time, and otherwise keeps quiet",
    );
    assert(
      !H.mailDue(push(), "2026-12-29", 12) &&
        H.mailDue(push(), "2026-12-29", 18) &&
        !H.mailDue(push(), "2026-12-28", 18) &&
        !H.mailDue({ ...push(), subs: [] }, "2026-12-29", 18),
      "the phone asks in the evening",
    );
    await say("later", "2026-12-29");
    assert(
      rec().next === "2027-01-01" && push().mail === "2027-01-01" && !card("2026-12-30"),
      "not yet: again in three days",
    );
    const steps = (hist, start = { at: "", done: ["device", "numbers"] }) =>
      setupSteps({
        base: "/w",
        owner: {},
        athlete: { ftp: 200, sendsTo: ["Garmin"], links: G },
        claudeKey: null,
        canGarmin: true,
        start,
        plan: null,
        sport: "ride",
        push: null,
        ua: "",
        history: hist,
      });
    assert(
      nextStep(steps({ depth: "short", at: 0 })).id === "history" &&
        nextStep(steps(rec())).id === "garmin" &&
        steps({ depth: "year", at: 0 }).find((s) => s.id === "history").done &&
        !steps(null).some((s) => s.id === "history"),
      "the step is next while the history is short, and waits for the email",
    );
    await say("pasted", "2027-01-01");
    assert(
      rec().pasted &&
        !rec().next &&
        !push().mail &&
        !card("2027-01-05") &&
        steps(rec()).find((s) => s.id === "history").done,
      "pasted: the rider's part is done, no more reminders",
    );
    dated = [ride("2015-03-01")];
    h = await H.lookHistory(E, owner, G, "2027-01-02", true);
    assert(
      h.depth === "more" && h.pasted && card("2027-01-02").includes("Your older workouts are in"),
      "Today says so when it's there",
    );
    await say("seen");
    assert(!card("2027-01-02") && !H.lookDue(rec()), "once");
    await say("stop");
    assert(!rec().asked && rec().depth === "more", "stop forgets the asking, not what is known");

    // Riders who had asked Garmin before any of this was there.
    assert(
      H.wasHere(null) && H.wasHere({ at: "2026-12-20T08:00:00Z" }) && !H.wasHere({ at: "2026-12-28T08:00:00Z" }),
      "riders from before the history step are told apart",
    );
    assert(
      H.lookLater(null, true, G) &&
        !H.lookLater(null, false, G) &&
        !H.lookLater(null, true, []) &&
        !H.lookLater({ depth: "short", at: 0, told: true }, true, G) &&
        H.lookLater({ depth: "short", at: 0, asked: T }, false, G),
      "Today looks only when it has something to ask or an import to wait for",
    );
    const ask = (here, d = T) => {
      const c = H.HistoryCard({ base: "/w", h: rec(), today: d, here });
      return c ? String(c) : "";
    };
    const start = (x) => mem.set("watts:history", JSON.stringify({ depth: "year", at: 1, ...x }));
    start();
    assert(ask(true).includes("Waiting for your Garmin export?") && !ask(false), "they are asked, new riders aren't");
    start({ depth: "more" });
    assert(!ask(true), "nor riders whose old training is there");
    await say("waiting");
    assert(!rec().asked, "and nothing starts for them");
    start();
    await say("waiting");
    assert(
      rec().asked === T &&
        rec().before &&
        rec().next === "2026-12-30" &&
        push().mail === "2026-12-30" &&
        !ask(true) &&
        ask(true, "2026-12-30").includes("waiting for your Garmin history."),
      "still waiting: the same reminders, without a made-up date",
    );
    assert(
      String(H.HistoryStep({ base: "/w", h: rec() })).includes("Import All Garmin Data"),
      "with the last two steps in the setup guide",
    );
    await say("asked", "2026-12-30");
    assert(rec().asked === "2026-12-30" && !rec().before, "asked again from here: the day is known");
    await say("stop");
    assert(!ask(true) && !push().mail, "never mind: not asked again");
    start();
    await say("here");
    assert(
      rec().asked === T && rec().next === "2026-12-28",
      "the email is here: once more tomorrow if the link wasn't pasted",
    );
    start();
    await say("none");
    assert(
      !rec().asked &&
        !ask(true) &&
        ["year", "short"].every((depth) =>
          String(H.HistoryStep({ base: "/w", h: { ...rec(), depth } })).includes("Already asked Garmin?"),
        ),
      "didn't ask: once is enough, the setup guide still has it",
    );
  } finally {
    globalThis.fetch = saveF;
  }

  // On the pages.
  const fetchWas = globalThis.fetch,
    cookieWas = cookie;
  cookie = (await post("/watts-next/login", { token: "admintok" })).headers.get("set-cookie").split(";")[0];
  let acc = { ...icu, name: "O", timezone: "Europe/Vilnius" };
  globalThis.fetch = async (url, init = {}) => {
    if (String(url).endsWith("/athlete/0"))
      return Response.json(init.method === "PUT" ? (acc = { ...acc, ...JSON.parse(init.body) }) : acc);
    if (String(url).endsWith("/athlete/0/connections")) return Response.json({ mywhoosh_connected: true });
    return fetchWas(url, init);
  };
  try {
    store.delete("watts:athlete");
    let html = await (await req("/watts-next/setup")).text();
    assert(
      html.includes("Garmin is connected") &&
        /id="dev-garmin"[^>]*data-on="1"/.test(html) &&
        /id="dev-mywhoosh"[^>]*data-on="1"/.test(html) &&
        !/id="dev-wahoo"[^>]*data-on/.test(html) &&
        html.includes("No boxes to tick"),
      "the setup guide marks what's connected and offers the switch",
    );
    assert(
      html.includes("Bring in your Garmin history") && html.includes("Download old data"),
      "and the Garmin history",
    );
    let r = await post("/watts-next/devices/on", { id: "garmin", back: "setup" });
    assert(
      r.headers.get("location") === "/watts-next/setup?on=1#connect" &&
        acc.icu_garmin_upload_workouts === true &&
        acc.icu_garmin_download_wellness === true &&
        !acc.zwift_upload_workouts,
      "one tap turns Garmin's on",
    );
    html = await (await req("/watts-next/setup?on=1")).text();
    assert(
      !html.includes("Garmin is connected") && html.includes("Zwift is connected") && html.includes("Everything is on"),
      "and the page shows it",
    );
    r = await post("/watts-next/history", { do: "asked" });
    assert(
      (await (await req("/watts-next/setup")).text()).includes("Import All Garmin Data"),
      "after asking Garmin, the step shows what to do with the email",
    );
    const pub = await (await req("/watts-next/connect")).text();
    assert(
      !pub.includes("No boxes to tick") && pub.includes("Upload planned workouts") && !pub.includes("data-on"),
      "the public guide keeps the full steps",
    );
    html = await (await req("/watts-next/settings")).text();
    assert(html.includes("Zwift is connected"), "Settings offers the switch too");
  } finally {
    globalThis.fetch = fetchWas;
    cookie = cookieWas;
    for (const k of ["watts:athlete", "watts:history"]) store.delete(k);
  }
}

// --- Calendar: every workout ahead; the ones that aren't the plan's can be changed or deleted ---
{
  const { calendarPage, changeCalendar, isPlans } = await import("../src/watts/plan/calendarpage.js");
  const day = "2027-01-06",
    env = {
      USERS: {
        get: async (k, t) => {
          const v = kv.get(k);
          return v == null ? null : t === "json" ? JSON.parse(v) : v;
        },
        put: async (k, v) => void kv.set(k, v),
      },
    },
    kv = new Map();
  const plan = {
    id: "p",
    start: "2027-01-04",
    goal: { type: "fitness", date: "2027-01-31" },
    days: {},
    strength: [],
    gym: {},
    pendingDeletes: [77],
    weeks: [
      {
        n: 1,
        start: "2027-01-04",
        phase: "base",
        sessions: [
          { date: "2027-01-07", workoutId: "end-60", status: "planned", eventId: 1 },
          { date: "2027-01-08", workoutId: "rec-45", status: "planned" },
          { date: "2027-01-04", workoutId: "end-60", status: "done", actual: { ids: ["a1"], time: 1, load: 1 } },
          { date: "2027-01-05", workoutId: "rec-45", status: "missed" },
        ],
      },
    ],
  };
  const ev = (id, date, more = {}) => ({
    id,
    category: "WORKOUT",
    type: "Ride",
    name: "W" + id,
    start_date_local: date + "T00:00:00",
    ...more,
  });
  assert(
    isPlans(plan, ev(1, "2027-01-07")) &&
      isPlans(plan, ev(5, "2027-01-08", { external_id: "watts-plan-2027-01-08" })) &&
      isPlans(plan, ev(77, "2027-01-09")),
    "calendar: the plan's workouts are the plan's",
  );
  assert(
    !isPlans(plan, ev(6, "2027-01-07", { external_id: "train-plan-2027-01-07" })) &&
      !isPlans(plan, ev(7, "2027-01-07")) &&
      !isPlans(plan, ev(8, "2027-01-20", { external_id: "watts-gym-2027-01-20" })) &&
      !isPlans(null, ev(1, "2027-01-07")),
    "calendar: leftovers, other apps' and all without a plan aren't",
  );
  kv.set("watts:plan", JSON.stringify(plan));
  let evs = [
      ev(1, "2027-01-07"),
      ev(20, "2027-01-07", {
        name: "Easy <spin>",
        description: "Hi\n\n- 30m 50%",
        external_id: "watts-2027-01-07-rec-30",
        moving_time: 1800,
        end_date_local: "2027-01-08T00:00:00",
      }),
      ev(21, "2027-02-10", { type: "Run", start_date_local: "2027-02-10T09:00:00", oauth_client_id: 173 }),
      ev(22, "2027-01-02"),
      ev(23, day, { paired_activity_id: "i1" }),
      ev(24, "2027-01-09", { category: "NOTE" }),
    ],
    sent = [],
    asked = [],
    down = false;
  const act = (id, date, more = {}) => ({
    id,
    type: "Ride",
    name: "A" + id,
    start_date_local: date + "T08:00:00",
    moving_time: 3600,
    icu_training_load: 40.4,
    ...more,
  });
  const acts = [
    act("a1", "2027-01-04"),
    act("a2", "2027-01-04", { name: "Commute", moving_time: 1200, icu_training_load: 10 }),
    act("a3", "2027-01-04", { type: "Walk" }),
    act("i1", day, { moving_time: 1800, icu_training_load: 20 }),
    act("a4", "2026-12-30", { type: "WeightTraining", name: "Gym" }),
    act("a5", "2026-11-03", { type: "Run", name: "Old run" }),
  ];
  const was = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    if (down) return new Response("x", { status: 503 });
    const id = String(url).match(/events\/(\d+)$/)?.[1],
      q = new URL(url).searchParams,
      asks = (list) =>
        Response.json(
          list.filter(
            (e) =>
              e.start_date_local.slice(0, 10) >= q.get("oldest") && e.start_date_local.slice(0, 10) <= q.get("newest"),
          ),
        );
    asked.push(String(url));
    if (String(url).includes("/activities")) return asks(acts);
    if (String(url).includes("/events/bulk"))
      return Response.json(JSON.parse(init.body).map((e, i) => ({ id: 900 + i, ...e })));
    if (!id) return asks(evs);
    if (init.method) sent.push([init.method, id, init.body && JSON.parse(init.body)]);
    const e = evs.find((x) => String(x.id) === id);
    return e ? Response.json(e) : new Response("no", { status: 404 });
  };
  const ctx = (q = "") => ({ env, base: "", owner: { cred: "k" }, url: new URL("https://x/calendar" + q) });
  const page = async (q) => (await calendarPage(ctx(q), day)).text(),
    go = async (f) =>
      (await changeCalendar(ctx(), new Map(Object.entries({ m: "2027-01", ...f })), day)).headers.get("location");
  try {
    let html = await page();
    assert(
      html.includes('href="/day/2027-01-07"') &&
        html.includes('href="#w20"') &&
        html.includes('id="w20"') &&
        !html.includes('id="w21"') &&
        (await page("?m=2027-02")).includes('id="w21"') &&
        !html.includes('id="w1"'),
      "calendar: the plan's open their day, the others can be edited, in any month",
    );
    assert(
      !html.includes('id="w22"') &&
        !html.includes('id="w23"') &&
        !html.includes("W24") &&
        html.includes("Easy &lt;spin&gt;") &&
        (await page("?m=2027-02")).includes("from another app"),
      "calendar: past and done ones aren't listed, nor notes",
    );
    assert(
      (await page("?m=2027-02")).includes('href="#w21"') && (await page("?m=2020-01")).includes("January 2027"),
      "calendar: months turn, never more than a year back",
    );
    assert(
      (await go({ id: "20", do: "save", date: "2027-02-01", name: "Easy <spin>", text: "Hi\r\n\r\n- 30m 50%" })) ===
        "/calendar?m=2027-02&ok=saved" &&
        JSON.stringify(sent.pop()) ===
          JSON.stringify([
            "PUT",
            "20",
            {
              category: "WORKOUT",
              start_date_local: "2027-02-01T00:00:00",
              end_date_local: "2027-02-02T00:00:00",
              external_id: "watts-moved-20",
            },
          ]),
      "calendar: moving sends only the day, with an address of its own",
    );
    await go({ id: "21", do: "save", date: "2027-02-11", name: "New", text: "- 20m 50%" });
    assert(
      JSON.stringify(sent.pop()[2]) ===
        JSON.stringify({
          category: "WORKOUT",
          name: "New",
          description: "- 20m 50%",
          start_date_local: "2027-02-11T09:00:00",
        }),
      "calendar: the hour and another app's address stay",
    );
    assert(
      (await go({ id: "20", do: "save", date: "2027-01-05", name: "x", text: "" })).includes("err=date") &&
        (await go({ id: "1", do: "delete" })).includes("err=plan") &&
        (await go({ id: "24", do: "delete" })).includes("err=gone") &&
        (await go({ id: "99", do: "delete" })).includes("err=gone") &&
        !sent.length,
      "calendar: no past days, and the plan's, notes and gone ones are left alone",
    );
    kv.set("watts:suggest", JSON.stringify({ prefs: {}, picks: { [day]: { id: "rec-30", sent: true } } }));
    evs.push(ev(30, day, { external_id: "watts-daily-" + day }));
    assert(
      (await go({ id: "30", do: "delete" })) === "/calendar?ok=deleted" &&
        sent.pop()[0] === "DELETE" &&
        JSON.parse(kv.get("watts:suggest")).picks[day].sent === false,
      "calendar: deleting today's suggestion lets Today send it again",
    );
    // What was done and missed, each thing once, and the weeks' totals.
    const { calendarData } = await import("../src/watts/plan/calendarpage.js");
    evs = evs.filter((e) => e.id !== 30);
    evs.push(ev(40, "2027-01-04"), ev(41, "2027-01-05", { type: "Run" }));
    asked.length = 0;
    let data = await calendarData(ctx(), day);
    const on = (d) =>
      data.items.filter((x) => x.date === d).map((x) => [x.name, x.mark || "", !!x.own, x.open || ""].join("|"));
    assert(
      on("2027-01-04").join() ===
        `${workoutById("end-60").name}|done|false|/day/2027-01-04,Commute|done|true|/day/2027-01-04` &&
        on("2027-01-05").join() === `${workoutById("rec-45").name}|missed|false|/day/2027-01-05,W41|missed|true|` &&
        on(day).join() === `W23|done|true|/day/${day}` &&
        on("2026-12-30").join() === "Gym|done|true|",
      "calendar: done and missed, each once: no walks, no copy of a done ride, the workout's name on its ride",
    );
    assert(
      data.weeks["2026-12-28"].join() === "1h00,40 TSS" &&
        /^1h50 of \dh\d\d$/.test(data.weeks["2027-01-04"][0]) &&
        /^70 of \d+ TSS$/.test(data.weeks["2027-01-04"][1]) &&
        asked.length === 2,
      "calendar: a week's hours and TSS, done and still planned",
    );
    data = await calendarData(ctx(), day, "2026-11");
    assert(
      on("2026-11-03").join() === "Old run|done|true|" && on("2027-02-10").length === 1 && data.month === "2026-11",
      "calendar: an earlier month comes with the ones ahead",
    );
    html = await page();
    assert(
      html.includes('href="/workouts?for=2027-01-06"') &&
        !html.includes('href="/workouts?for=2027-01-05"') &&
        html.includes('data-move="2027-01-07"') &&
        html.includes('data-move="20"') &&
        !html.includes('data-move="2027-01-04"'),
      "calendar: a day from today on takes a workout, and what's ahead can be dragged",
    );
    // A tap opens a window: the plan's with what it is, another day for it and a link to its page.
    const box = html.slice(html.indexOf('id="p2027-01-07-')).split("</dialog>")[0];
    assert(
      /href="\/day\/2027-01-07"[^>]*data-box="p2027-01-07-/.test(html) &&
        box.includes("graph compact") &&
        box.includes('name="what" value="2027-01-07"') &&
        box.includes('href="/day/2027-01-07"') &&
        html.includes('data-box="w20"') &&
        !html.slice(html.indexOf('id="p2027-01-04-')).split("</dialog>")[0].includes('name="what"'),
      "calendar: the plan's open a window too, with the way to their page",
    );
    const ids = [...html.matchAll(/<dialog class="calbox" id="([^"]+)"/g)].map((x) => x[1]);
    assert(
      new Set(ids).size === ids.length && [...html.matchAll(/data-box="([^"]+)"/g)].every((x) => ids.includes(x[1])),
      "calendar: every workout that opens has a window of its own",
    );
    // The other views: two weeks, a week, a day.
    asked.length = 0;
    html = await page("?v=two&d=2027-01-07");
    assert(
      html.includes("4 Jan – 17 Jan") &&
        html.includes('href="/calendar?v=two&amp;d=2027-01-21"') &&
        html.includes('id="w20"') &&
        !html.includes('data-day="2027-01-18"') &&
        asked.length === 2,
      "calendar: 14 days from that week's Monday, and only they are asked for",
    );
    html = await page("?v=week&d=2027-02-10");
    assert(
      html.includes("8 Feb – 14 Feb") && html.includes('href="#w21"') && html.includes("Nothing planned"),
      "calendar: a week, day by day",
    );
    html = await page("?v=day");
    assert(
      html.includes("Wednesday 6 January") &&
        html.includes('href="/calendar?v=day&amp;d=2027-01-07"') &&
        html.includes('href="/calendar?v=week"') &&
        (await page("?v=day&d=2020-01-01")).includes("Wednesday 6 January") &&
        (await page("?v=day&d=2027-99-99")).includes("Wednesday 6 January"),
      "calendar: a day, and today for one that can't be shown",
    );
    assert(
      (await go({ do: "move", what: "99", date: "2027-01-09", v: "week", d: "2027-01-13" })).startsWith(
        "/calendar?v=week&d=2027-01-13&err=",
      ) && (await page("?v=week&d=2027-01-13&err=date&at=20")).includes("Pick a day from today on."),
      "calendar: a change comes back to the same view",
    );
    // Moving: one outside the plan, then the plan's own.
    sent.length = 0;
    assert(
      (await go({ do: "move", what: "20", date: "2027-01-09" })) === "/calendar?ok=moved" &&
        JSON.stringify(sent.pop()[2]) ===
          JSON.stringify({
            category: "WORKOUT",
            start_date_local: "2027-01-09T00:00:00",
            end_date_local: "2027-01-10T00:00:00",
            external_id: "watts-moved-20",
          }),
      "calendar: another day by dragging changes nothing else",
    );
    const at = () =>
      JSON.parse(kv.get("watts:plan"))
        .weeks[0].sessions.filter((x) => x.status === "planned")
        .map((x) => x.date + " " + x.workoutId)
        .join();
    assert(
      (await go({ do: "move", what: "2027-01-07", date: "2027-01-08" })) === "/calendar?ok=swapped" &&
        at() === "2027-01-07 rec-45,2027-01-08 end-60" &&
        (await go({ do: "move", what: "2027-01-08", date: "2027-01-09" })) === "/calendar?ok=moved" &&
        at() === "2027-01-07 rec-45,2027-01-09 end-60",
      "calendar: the plan's rides move, and swap with one that's there",
    );
    const before = at();
    assert(
      (await go({ do: "move", what: "2027-01-07", date: "2027-01-05" })).includes("err=date") &&
        (await go({ do: "move", what: "2027-01-07", date: "2027-03-05" })).includes("err=fit") &&
        (await go({ do: "move", what: "2027-01-04", date: "2027-01-08" })).includes("err=fit") &&
        at() === before,
      "calendar: not to the past, out of the plan, nor what's done",
    );
    down = true;
    assert(
      (await go({ id: "20", do: "delete" })).includes("err=send") && (await page()).includes("only your plan shows"),
      "calendar: says so when Intervals.icu can't be reached",
    );
  } finally {
    globalThis.fetch = was;
  }
}

console.log(`\nall ${n} Watts Next tests passed`);
