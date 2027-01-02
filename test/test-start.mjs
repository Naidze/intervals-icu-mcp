// Tests for the start of a plan: riders new to FTP and zones, first tests, what they find, and the lessons.
import { addDays } from "../src/util.js";
import { allSessions, minutesOn } from "../src/watts/plan/planweeks.js";
import { rebuildWeek, replanFuture, pickWorkout } from "../src/watts/plan/plan.js";
import { isRunGoal, isHardCat } from "../src/watts/plan/methods.js";
import { createPlan } from "../src/watts/plan/planpages.js";
import { loadPlan, savePlan, eventFor, syncKey } from "../src/watts/plan/sync.js";
import { workoutById } from "../src/watts/workouts/workouts.js";
import {
  openCheck,
  openTest,
  placeCheck,
  placeStart,
  startSession,
  testResult,
} from "../src/watts/workouts/starttest.js";
import {
  LESSONS,
  learnAction,
  learnPage,
  learnSport,
  dailyQuestion,
  lessonFor,
  loadLearn,
  testAction,
  checkNumbers,
} from "../src/watts/learn/learn.js";
import { lately } from "../src/watts/learn/practice.js";
import { zonesFor } from "../src/watts/workouts/sport.js";
import { refreshAthlete, thresholds } from "../src/watts/account/owner.js";
import { markCompletion } from "../src/watts/plan/adapt.js";
import { scoreDone } from "../src/watts/today/daily.js";
import { connectPage } from "../src/watts/account/connectguide.js";
import { homeWithPlan } from "../src/watts/today/todaypage.js";

let n = 0;
const assert = (c, m) => {
  if (!c) {
    console.error("FAIL:", m);
    process.exit(1);
  }
  n++;
};
const TODAY = "2026-12-28"; // a Monday
let store, puts, settings;
const kv = {
  get: async (k, t) => {
    const v = store.get(k);
    return v == null ? null : t === "json" ? JSON.parse(v) : v;
  },
  put: async (k, v) => void store.set(k, v),
  delete: async (k) => void store.delete(k),
  list: async () => ({ keys: [], list_complete: true }),
};
const env = { USERS: kv };
let streams = [];
globalThis.fetch = async (url, init = {}) => {
  url = String(url);
  if (init.method === "PUT") {
    const id = Number(url.match(/sport-settings\/(\d+)/)[1]),
      b = JSON.parse(init.body);
    puts.push([id, b]);
    Object.assign(
      settings.find((s) => s.id === id),
      b,
    );
    return Response.json({});
  }
  if (url.includes("/events/bulk")) {
    const l = JSON.parse(init.body);
    puts.push(["events", l]);
    return Response.json(l.map((e, i) => ({ id: i + 1, ...e })));
  }
  if (url.includes("/sport-settings")) return Response.json(settings);
  if (url.endsWith("/athlete/0")) return Response.json({ id: "i9", name: "New Rider", timezone: "UTC" });
  if (url.includes("/streams")) return Response.json(streams);
  if (url.includes("/activities") || url.includes("/wellness") || url.includes("/events")) return Response.json([]);
  return new Response("{}", { status: 404 });
};
const reset = (ride = {}, run = {}) => {
  store = new Map();
  puts = [];
  settings = [
    { id: 1, types: ["Ride"], ...ride },
    { id: 2, types: ["Run"], ...run },
  ];
};
const form = (o) => new URLSearchParams(Object.entries(o).flatMap(([k, v]) => [].concat(v).map((x) => [k, x])));
const DAYS = { day2: 60, day4: 60, day6: 90, day7: 60 };
const make = async (o, athlete = {}) => {
  const res = await createPlan(
    { env, base: "", owner: { cred: "k" }, athlete },
    form({ type: "fitness", level: "beginner", ...DAYS, ...o }),
    TODAY,
  );
  assert(res.status === 303, "the plan is made");
  return loadPlan(env);
};
const cat = (s) => workoutById(s.workoutId).cat;
const gap = (a, b) => Math.abs(Date.parse(a.date) - Date.parse(b.date)) / 864e5;
const sent = () => puts.filter((p) => p[0] === "events").flatMap((p) => p[1]);

// ---- where the first test goes ----
for (const [name, o, athlete, want] of [
  ["new, power", { known: "new", meter: "yes", rideby: "power" }, {}, ["test-ramp"]],
  ["new, no power meter", { known: "new", meter: "no" }, {}, ["test-zones"]],
  ["new runner", { known: "new", sport: "run", rtype: "fitness" }, {}, ["run-test-zones"]],
  [
    "knows the FTP",
    { known: "test", meter: "yes", rideby: "power", level: "intermediate" },
    { ftp: 250 },
    ["test-20", "test-ramp"],
  ],
  ["test, but no FTP yet", { known: "test", meter: "yes", rideby: "power" }, {}, ["test-ramp"]],
  [
    "knows the threshold heart rate",
    { known: "test", meter: "no", level: "intermediate" },
    { rideLthr: 165 },
    ["test-hr-30"],
  ],
  [
    "runner with a pace",
    { known: "test", sport: "run", rtype: "base", level: "intermediate" },
    { myPace: 3.5 },
    ["run-test-30", "run-test-20"],
  ],
]) {
  for (const [days, dn] of [
    [{ day3: 75, day4: 0, day2: 75 }, "back to back"],
    [{}, "spread"],
    [{ day2: 45, day4: 45, day6: 45, day7: 0 }, "short days"],
    [{ strength: ["1", "3", "5"] }, "strength days"],
  ]) {
    reset();
    const p = await make({ ...o, ...days }, athlete),
      t = startSession(p),
      m = `${name}, ${dn}`;
    assert(
      t && t.role === "test" && t.date > TODAY && t.date <= addDays(TODAY, 13),
      `${m}: there's a test in the first two weeks`,
    );
    if (dn !== "short days") assert(want.includes(t.workoutId), `${m}: the right test (${t.workoutId})`);
    assert(workoutById(t.workoutId).duration <= minutesOn(p, t.date) * 60, `${m}: it fits the day`);
    const all = allSessions(p);
    assert(
      all.filter((s) => s !== t && gap(s, t) === 1).every((s) => !isHardCat(cat(s))),
      `${m}: nothing hard the day before or after`,
    );
    if (o.known === "new") {
      const before = all.filter((s) => s.date < t.date);
      assert(before.length >= 2 && before.every((s) => !isHardCat(cat(s))), `${m}: two or more easy workouts first`);
    } else assert(t.date <= addDays(TODAY, 6), `${m}: in the first week`);
    assert(all.filter((s) => s.start).length === 1, `${m}: one first test`);
  }
}
reset();
assert(
  !(await make({ known: "skip" })).intro && !allSessions(await loadPlan(env)).some((s) => s.start),
  "skipping the question's test leaves the plan as it was",
);
for (const h of [30, 60, 120])
  for (const s of ["ride", "run"])
    assert(
      !pickWorkout("test", h, 1, [], [], [], s)?.first &&
        !pickWorkout("test", h, 1, [], [], [], s, s === "ride")?.first,
      "first tests are never picked later in a plan",
    );

reset();
assert(
  startSession(
    await make({ known: "test", meter: "yes", rideby: "power", level: "intermediate", day2: 90 }, { ftp: 250 }),
  ).workoutId === "test-20",
  "with an FTP and the time: the 20-minute test",
);

// ---- by feel until then ----
reset();
let p = await make({ known: "new", meter: "yes", rideby: "power" }),
  t = startSession(p);
let evs = sent(),
  ev = (d) => evs.filter((e) => e.start_date_local.startsWith(d) && !/gym/.test(e.external_id)).at(-1);
let first = allSessions(p)[0];
assert(
  /full sentences \d+m freeride/.test(ev(first.date).description) && !/\d%/.test(ev(first.date).description),
  "no FTP: the first rides are sent by feel, without %",
);
assert(/you could chat/i.test(ev(first.date).description), "with a line on how they should feel");
const soon = eventFor(t, { rideBy: "power" }, p);
assert(
  /- 1m 100w\n- 1m 112w/.test(soon.description) &&
    !/\d%\n/.test(soon.description) &&
    soon.description.startsWith("Your first test"),
  "the ramp goes in watts without an FTP",
);
assert(
  syncKey(first, p).endsWith("+feel") && syncKey(t, p).endsWith("+w"),
  "and is sent again once the numbers are there",
);
assert((await loadLearn(env))?.read.length === 0, "the lessons are on");

// ---- rebuilding the weeks keeps it ----
const w = p.weeks.find((x) => x.sessions.includes(t));
rebuildWeek(p, w, { 1: 45, 3: 60, 5: 60, 7: 90 }, TODAY);
assert(allSessions(p).filter((s) => s.start).length === 1, "a changed week still has the test");
replanFuture(p, { days: { 1: 60, 3: 60, 6: 90 }, strength: [] }, TODAY);
assert(allSessions(p).filter((s) => s.start).length === 1, "and so does a new usual week");
placeStart(p, TODAY);
placeStart(p, addDays(TODAY, 3));
assert(allSessions(p).filter((s) => s.start).length === 1, "asking again adds none");

// ---- skipping it ----
reset();
p = await make({ known: "test", meter: "yes", rideby: "power", level: "intermediate" }, { ftp: 250 });
const was = startSession(p).start.from,
  on = startSession(p).date;
await testAction({ env, base: "", owner: { cred: "k" } }, form({ do: "skip" }), TODAY);
p = await loadPlan(env);
assert(
  !startSession(p) &&
    allSessions(p).find((s) => s.date === on).workoutId === was &&
    !allSessions(p).some((s) => s.eased || s.start),
  "skipped: what was planned is back",
);
replanFuture(p, { days: p.days, strength: [] }, TODAY);
assert(!startSession(p), "and the test stays off");

// ---- reading a test ----
const rep = (x, min) => Array(min * 2).fill(x);
assert(
  testResult("test-ramp", {
    step: 30,
    w: [...rep(90, 5), ...[100, 112, 124, 136, 148, 160, 172, 184].flatMap((x) => rep(x, 1)), ...rep(60, 5)],
    h: [],
  }).value === 138,
  "ramp: 75% of the best minute",
);
assert(
  testResult("test-20", { step: 30, w: [...rep(150, 30), ...rep(260, 20), ...rep(100, 10)] }).value === 247,
  "20 minutes: 95%",
);
assert(
  testResult("test-hr-30", { step: 30, w: [], h: [...rep(120, 20), ...rep(150, 10), ...rep(168, 20), ...rep(120, 10)] })
    .value === 168,
  "30 minutes: the last 20 count",
);
assert(
  testResult("test-zones", {
    step: 30,
    h: [...rep(110, 8), ...rep(130, 4), ...rep(150, 4), ...rep(165, 3), ...rep(180, 3), ...rep(130, 8)],
  }).value === 162,
  "zones test: 90% of the highest minute",
);
let r = testResult("run-test-30", {
  step: 30,
  v: [...rep(2.5, 18), ...rep(3.2, 10), ...rep(3.4, 20), ...rep(2.4, 10)],
  h: [...rep(130, 18), ...rep(160, 10), ...rep(172, 20), ...rep(140, 10)],
});
assert(r.key === "pace" && r.value === 3.4 && r.lthr === 172, "run: pace and heart rate from the last 20 minutes");
for (const x of [null, {}, { step: 30, w: [], h: [] }, { step: 30, h: rep(0, 60) }])
  for (const id of ["test-ramp", "test-20", "test-hr-30", "test-zones", "run-test-30", "run-test-20", "run-test-zones"])
    assert(testResult(id, x) === null, `${id}: no number without data`);
assert(testResult("end-60", { step: 30, w: rep(200, 60) }) === null, "other rides aren't tests");

// ---- a test ridden, scored and used ----
const page = async (plan, today, extra = {}) =>
  await homeWithPlan(
    {
      base: "",
      owner: { cred: "k" },
      athlete: { timezone: "UTC" },
      thr: thresholds({}),
      url: new URL("https://x/"),
      ...extra,
    },
    plan,
    today,
  ).text();
for (const [o, sport, data, key, after] of [
  [
    { known: "new", meter: "yes", rideby: "power" },
    "Ride",
    {
      watts: [
        ...Array(300).fill(90),
        ...[100, 112, 124, 136, 148, 160, 172, 184].flatMap((x) => Array(60).fill(x)),
        ...Array(120).fill(50),
      ],
    },
    "ftp",
    () => settings[0].ftp === 138,
  ],
  [
    { known: "new", meter: "no" },
    "Ride",
    { heartrate: [...Array(960).fill(130), ...Array(180).fill(165), ...Array(180).fill(180), ...Array(400).fill(130)] },
    "lthr",
    () => settings[0].lthr === 162 && settings[0].hr_zones?.length === 5,
  ],
  [
    { known: "new", sport: "run", rtype: "fitness" },
    "Run",
    {
      heartrate: [...Array(960).fill(130), ...Array(180).fill(165), ...Array(180).fill(180), ...Array(400).fill(130)],
      velocity_smooth: Array(1720).fill(2.6),
    },
    "lthr",
    () => settings[1].lthr === 162 && settings[1].hr_zones?.length === 5 && store.get("watts:runby") === "hr",
  ],
]) {
  reset();
  p = await make(o);
  t = startSession(p);
  const len = Object.values(data)[0].length,
    day = t.date;
  const act = { id: "a1", type: sport, start_date_local: day + "T10:00:00", moving_time: len, icu_training_load: 12 };
  streams = [
    { type: "time", data: [...Array(len).keys()] },
    ...Object.entries(data).map(([type, d]) => ({ type, data: d })),
  ];
  markCompletion(p, [act], day);
  assert(t.status === "done", `${sport} ${key}: a test that ends early is done`);
  await scoreDone(env, { cred: "k" }, p, [act], day, null);
  assert(t.actual.score == null && t.actual.noscore, "and gets no score");
  // A ride recorded without an FTP has no power line in the trace: the test must still be read.
  await savePlan(env, p);
  assert(
    openTest(p, day) === t && openTest(p, addDays(day, 6)) === t && !openTest(p, addDays(day, 7)),
    "the result waits for a week",
  );
  const trace = JSON.parse(store.get("watts:ride:" + day) || "null");
  assert(
    testResult(t.workoutId, trace)?.key === key,
    `${sport} ${key}: the test is read (${JSON.stringify(trace)?.slice(0, 80)})`,
  );
  assert((await page(p, day, { tested: { s: t, trace } })).includes("Your test found your"), "Today shows it");
  puts = [];
  const res = await testAction({ env, base: "", owner: { cred: "k" } }, form({ do: "use", date: day }), day);
  assert(
    res.headers.get("location") === "/?tested=" + key && after(),
    `${sport} ${key}: used, and zones follow: ${res.headers.get("location")} ${JSON.stringify(settings)}`,
  );
  p = await loadPlan(env);
  assert(
    !openTest(p, day) && sent().length && !sent().some((e) => /full sentences \d+m/.test(e.description)),
    `${sport} ${key}: the coming workouts are sent with numbers`,
  );
  // The zone check follows, in place of the first hard session.
  const c = allSessions(p).find((s) => s.check);
  assert(
    c &&
      c.date > addDays(day, 1) &&
      workoutById(c.workoutId).name === "Zone check" &&
      allSessions(p).filter((s) => s.check).length === 1,
    `${sport} ${key}: a zone check is planned: ${JSON.stringify(c)}`,
  );
  assert(!placeCheck(p, day), "only one");
  const again = structuredClone(p);
  rebuildWeek(
    again,
    again.weeks.find((w) => w.sessions.some((x) => x.check)),
    again.days,
    addDays(day, 1),
  );
  assert(allSessions(again).filter((s) => s.check).length === 1, "it's still there after a rebuild");
  assert(
    /Zone check: do your zones feel right/.test(eventFor(c, null, p).description),
    "the calendar says what it is for",
  );
  const was = key === "ftp" ? settings[0].ftp : settings[sport === "Run" ? 1 : 0].lthr,
    num = () => (key === "ftp" ? settings[0].ftp : settings[sport === "Run" ? 1 : 0].lthr);
  for (const [say, want] of [
    ["right", was],
    ["easy", key === "ftp" ? 145 : 165],
    ["hard", key === "ftp" ? 138 : 162],
  ]) {
    p = await loadPlan(env);
    const x = allSessions(p).find((s) => s.check);
    x.status = "done";
    delete x.checked;
    x.actual = { time: 2400, load: 40, v: 1 };
    await savePlan(env, p);
    assert(openCheck(p, x.date) === x && !openCheck(p, addDays(x.date, 7)), "the question waits for a week");
    const athlete = await refreshAthlete(env, { cred: "k" });
    assert(checkNumbers(p, x, athlete)?.now === num(), `${sport} ${key}: it knows the number`);
    const html = await page(p, x.date, { athlete: { ...athlete, timezone: "UTC" }, tested: { s: x, trace: null } });
    assert(
      html.includes("Did your zones feel right?") && html.includes(key === "ftp" ? " W becomes " : " bpm becomes "),
      "Today asks",
    );
    const zones = JSON.stringify(settings.map((s) => s.hr_zones));
    const res = await testAction({ env, base: "", owner: { cred: "k" } }, form({ do: say, date: x.date }), x.date);
    assert(
      res.headers.get("location") === "/?tested=" + (say === "right" ? "right" : key) && num() === want,
      `${sport} ${key} ${say}: ${res.headers.get("location")} ${num()}`,
    );
    assert(
      key === "ftp" || say === "right" || JSON.stringify(settings.map((s) => s.hr_zones)) !== zones,
      "heart rate zones move along",
    );
    assert(!openCheck(await loadPlan(env), x.date), "asked once");
  }
}
{
  // Someone else's day, or twice: nothing happens.
  const res = await testAction({ env, base: "", owner: { cred: "k" } }, form({ do: "use", date: "2026-01-01" }), TODAY);
  assert(res.headers.get("location") === "/", "a test that isn't waiting changes nothing");
}

// ---- lessons ----
reset();
p = await make({ known: "new", meter: "no" });
t = startSession(p);
let l = await loadLearn(env);
assert(lessonFor(l, p, TODAY, {}).id === "easy", "first: how easy is easy");
await learnAction({ env, base: "" }, form({ do: "read", id: "easy" }), TODAY);
l = await loadLearn(env);
assert(!lessonFor(l, p, TODAY, {}) && !lessonFor(l, p, addDays(TODAY, 1), {}), "one a day, and none before it matters");
allSessions(p)[0].status = "done";
assert(lessonFor(l, p, addDays(TODAY, 1), {}).id === "zones", "zones after the first workout");
assert(lessonFor(l, p, addDays(t.date, -1), {}).id === "test", "the test the day before it, ahead of the others");
t.status = "done";
l.read = ["easy", "zones", "test"];
assert(lessonFor(l, p, addDays(t.date, 1), {}).id === "threshold", "thresholds once the test is done");
await learnAction({ env, base: "" }, form({ do: "off" }), TODAY);
assert(!lessonFor(await loadLearn(env), p, addDays(TODAY, 5), {}), "they can be turned off");
await learnAction({ env, base: "" }, form({ do: "read", id: "nonsense" }), TODAY);
await learnAction({ env, base: "" }, form({ do: "on", back: "learn" }), TODAY);
assert(
  (await loadLearn(env)).read.join() === "easy" && !(await loadLearn(env)).off,
  "and on again, going on where they were",
);
assert(!lessonFor(null, p, TODAY, {}), "riders who weren't new get none");
for (const thr of [
  {},
  { ftp: 200 },
  { rideBy: "hr", rideHr: { max: [120, 140, 150, 160, 180] } },
  { pace: 3.3 },
  { hrZones: { max: [120, 140, 150, 160, 180] } },
  { rideBy: "hr", rideHr: { max: [140, 160, 180] } },
])
  for (const sp of ["ride", "run"]) {
    const html = await learnPage({ base: "", thr }, null, learnSport(null, sp), null, TODAY).text();
    assert(
      LESSONS.every((x) => html.includes(`id="${x.id}"`)) &&
        !/NaN|undefined|Infinity/.test(html.split("<main")[1].split("</main>")[0]),
      "the Learn page opens for " + JSON.stringify([thr, sp]),
    );
  }
{
  // The chapters: something to try and questions in each, in the rider's own terms.
  const main = async (thr, sport, learn = null) =>
    (await learnPage({ base: "", thr }, null, learnSport(null, sport), learn, TODAY).text())
      .split("<main")[1]
      .split('id="practice"')[0];
  const hr = await main({ rideBy: "hr", rideLthr: 160, rideHr: { max: [128, 143, 149, 159, 185] } }, "ride"),
    run = await main({ pace: 3.3 }, "run"),
    watts = await main({ ftp: 200 }, "ride");
  for (const html of [hr, run, watts])
    assert(
      html.split('data-try="').length === 17 &&
        html.split('class="quiz"').length === 49 &&
        html.split("data-ok").length === 49 &&
        html.split("data-say").length === 145,
      "sixteen things to try, three questions in each, one right answer in three",
    );
  assert(
    !/FTP|\d W\b/.test(hr.split('data-try="thr"')[1].split("</ul>")[0]) &&
      !/Your FTP|your FTP went up/.test(hr.split('id="threshold"')[1].split('class="quizzes"')[1]),
    "no watts to try for rides by heart rate",
  );
  assert(
    hr.includes(">129-143<") && watts.includes(">111-150<") && /up to 128/.test(hr),
    "the slider starts at the rider's own zones",
  );
  // Every zone the rider sees: seven for watts, six for pace, their own set for heart rate.
  const zs = (html) => html.split('data-try="zones"')[1].split('data-try="')[0];
  const bars = (html) =>
      zs(html)
        .split('class="zset"')
        .slice(1)
        .map((x) => x.split("data-k=").length - 1)
        .join(),
    rows = (html) => html.split('class="zlist"')[1].split("</ul>")[0].split("<li>").length - 1;
  const own = (max) => main({ rideBy: "hr", rideLthr: 160, rideHr: { max } }, "ride");
  const three = await own([143, 159, 185]),
    seven = await own([128, 143, 149, 159, 164, 169, 185]),
    runner = await main({ ftp: 200, runBy: "hr", lthr: 170, hrZones: { max: [144, 152, 161, 169, 190] } }, "run");
  for (const [html, n, sets] of [
    [watts, 7, "7,3,5,7"],
    [run, 6, "6,3,5,7"],
    [await main({}, "ride"), 7, "7,3,5,7"],
    [hr, 5, "3,5,7,3,5,7"],
    [three, 3, "3,5,7,3,5,7"],
    [seven, 7, "3,5,7,3,5,7"],
    [runner, 5, "3,5,7,7"],
  ])
    assert(bars(html) === sets && rows(html) === n, `${n} zones to move, sets ${sets}`);
  assert(
    watts.includes("over 300 W") &&
      watts.includes("241-300 W") &&
      /faster than 4:31/.test(run) &&
      seven.includes("165-169 bpm"),
    "the top ones too",
  );
  assert(
    runner.includes("You use 5 zones") &&
      /145-152 bpm/.test(runner) &&
      /153-169 bpm/.test(runner) &&
      runner.includes('/settings#hrzones"') &&
      watts.includes("Cycling power") &&
      watts.includes("Running heart rate"),
    "cycling power and running heart rate, with the other sets from the rider's own threshold",
  );
  assert(!/\d W</.test(zs(hr)) && !zs(hr).includes("Cycling power"), "no watts for a rider without them");
  assert(
    three.includes("40 minutes in Z1") && !three.includes("40 minutes in Z2"),
    "with three zones the easy one is Z1",
  );
  assert(
    run.includes("An easy hour is about 60") && watts.includes("An easy hour is about 45"),
    "an easy hour is what the library's easy rides and runs are",
  );
  // The switch: any rider can read about the other sport, and it stays there after Done.
  const cyclist = (s) => learnPage({ base: "", thr: { ftp: 200 } }, p, learnSport(p, undefined, s), null, TODAY).text();
  const ownSport = await cyclist(null),
    other = await cyclist("run");
  assert(
    /learn\?s=ride" aria-current="page"/.test(ownSport) &&
      ownSport.includes("FTP and threshold heart rate") &&
      !ownSport.includes('name="s"'),
    "a cycling plan opens the cycling lessons",
  );
  assert(
    /learn\?s=run" aria-current="page"/.test(other) &&
      other.includes("Threshold pace and threshold heart rate") &&
      other.includes('name="s" value="run"') &&
      (await cyclist("nonsense")) === ownSport,
    "and running is one tap away",
  );
  assert(
    ownSport.split('class="lswitch"')[1].split('class="lprog"')[0].includes("?s=run") && ownSport.includes("wn-learn"),
    "the switch stays on screen and keeps the lesson",
  );
  assert(
    (
      await learnAction({ env, base: "" }, form({ do: "read", id: "easy", back: "learn", s: "run" }), TODAY)
    ).headers.get("location") === "/learn?s=run#zones",
    "Done stays in that sport",
  );
  // Progress, without lessons on Today for a rider who never asked for them.
  reset();
  const go = async (id) =>
    (await learnAction({ env, base: "" }, form({ do: "read", id, back: "learn" }), TODAY)).headers.get("location");
  assert((await go("easy")) === "/learn#zones", "done opens the next one");
  let l2 = await loadLearn(env);
  assert(
    l2.off && l2.read.join() === "easy" && !lessonFor(l2, null, addDays(TODAY, 3), {}),
    "read on the page, still off on Today",
  );
  const half = await main({}, "ride", l2);
  assert(
    half.includes("1 of 16 done") &&
      /id="zones" name="lesson" open/.test(half) &&
      !/id="easy" name="lesson" open/.test(half),
    "the page goes on at the next lesson",
  );
  assert(
    (await go("score")) === "/learn#zones" && (await go("score")) === "/learn#zones",
    "it goes round to the ones left out, and twice is once",
  );
  await go("zones");
  // The page sends lessons it couldn't save before together.
  const both = form({ do: "read", id: "test", back: "learn" });
  both.append("id", "threshold");
  both.append("id", "nonsense");
  await learnAction({ env, base: "" }, both, TODAY);
  assert((await loadLearn(env)).read.join() === "easy,score,zones,test,threshold", "several at once");
  for (const id of ["rest", "beats", "hrv", "rhr", "sleep", "debt", "stress", "recovery", "form", "readiness"])
    await go(id);
  assert(
    (await go("load")) === "/learn" && (await main({}, "ride", await loadLearn(env))).includes("16 of 16 done"),
    "all done",
  );
}
{
  // Practice: the last workout, situations, a week and zones to guess, in the rider's own terms.
  const hr5 = { max: [128, 143, 149, 159, 185] };
  const steps = [
    [20, 0.5, 110],
    [16, 0.98, 155],
    [8, 0.5, 130],
    [16, 0.98, 163],
    [20, 0.45, 115],
  ];
  const trace = {
    step: 30,
    ftp: 200,
    w: steps.flatMap(([n, f]) => Array(n).fill(f * 200)),
    h: steps.flatMap(([n, , h]) => Array(n).fill(h)),
    d: {
      kind: "reps",
      reps: [
        { power: 196, hr: 155 },
        { power: 196, hr: 163 },
      ],
    },
  };
  const mine = { name: "2x8", date: TODAY, trace };
  for (const thr of [
    {},
    { ftp: 200 },
    { rideBy: "hr", rideLthr: 160, rideHr: hr5 },
    { pace: 3.3 },
    { runBy: "hr", lthr: 160, hrZones: hr5 },
    { rideBy: "hr" },
    { rideBy: "hr", rideLthr: 160, rideHr: { max: [140, 160, 180] } },
  ])
    for (const sp of ["ride", "run"])
      for (const last of [
        null,
        sp === "ride" ? mine : { ...mine, trace: { step: 30, v: trace.w.map((w) => 2 + w / 150), h: trace.h } },
      ]) {
        const { qs, w } = lately(sp, thr, last),
          text = JSON.stringify(qs),
          html = await learnPage({ base: "", thr }, null, learnSport(null, sp), null, TODAY, last).text();
        assert(
          qs.length >= 2 &&
            qs.every((q) => new Set(q.a.map((x) => x[0])).size === 3 && [...q.order].sort().join() === "0,1,2") &&
            !/NaN|undefined|Infinity/.test(text + html.split("<main")[1].split("<script")[0]),
          "questions about the last workout for " + JSON.stringify([thr, sp, !!last]),
        );
        assert(sp === "run" || thr.rideBy !== "hr" || !/\d W\b/.test(text), "no watts for rides by heart rate");
        assert(
          html.split('id="p-pick"')[1].split('id="p-week"')[0].split("data-ok").length === 9,
          "eight situations with one best choice",
        );
        if (!last) assert(w.ex, "an example until there is one");
      }
  const { qs, w } = lately("ride", { ftp: 250 }, mine);
  assert(
    !w.ex &&
      /196 W/.test(qs[0].a[0][1]) &&
      /^Z4/.test(qs[1].a[0][0]) &&
      /181-210 W/.test(qs[1].a[0][1]) &&
      /196 W at 155 bpm.*196 W at 163 bpm/.test(qs[2].q),
    "the hardest part, its zone with that day's FTP and the heart rate through the set: " + JSON.stringify(qs),
  );
  // The question of the day.
  const at = addDays(TODAY, -9),
    L = (x) => ({ at, read: ["easy", "zones"], ...x }),
    q = (l, d = TODAY) => dailyQuestion(l, "ride", { ftp: 200 }, d);
  const seven = L({ read: LESSONS.slice(0, 7).map((x) => x.id) });
  assert(
    new Set(Array.from({ length: 21 }, (_, i) => q(seven, addDays(TODAY, i)).q.q)).size === 21,
    "daily rotation includes all seven lessons",
  );
  const whole = L({ read: LESSONS.map((x) => x.id) }),
    n = LESSONS.length * 3;
  assert(
    new Set(Array.from({ length: n }, (_, i) => q(whole, addDays(TODAY, i)).q.q)).size === n,
    "and every question once all of them are read",
  );
  assert(
    !q(null) &&
      !q(L({ off: true })) &&
      !q(L({ read: [] })) &&
      !q(L({ asked: TODAY })) &&
      !q(L({ day: TODAY })) &&
      q(L({ asked: addDays(TODAY, -1) })),
    "a question a day, only with lessons on Today and something read",
  );
  assert(
    new Set([0, 1, 2, 3, 4, 5].map((i) => q(L(), addDays(TODAY, i)).q.q)).size === 6,
    "all of them before one comes back",
  );
  reset();
  await learnAction({ env, base: "" }, form({ do: "asked" }), TODAY);
  assert(!(await loadLearn(env)), "nothing is kept for a rider without lessons");
  assert(
    (await learnAction({ env, base: "" }, form({ do: "on", back: "settings" }), TODAY)).headers.get("location") ===
      "/settings?lessons=saved#app",
    "on in Settings",
  );
  for (const x of LESSONS) await learnAction({ env, base: "" }, form({ do: "read", id: x.id }), TODAY);
  await learnAction({ env, base: "" }, form({ do: "asked" }), addDays(TODAY, 1));
  await learnAction({ env, base: "" }, form({ do: "off", back: "settings" }), TODAY);
  await learnAction({ env, base: "" }, form({ do: "on", back: "settings" }), TODAY);
  const l = await loadLearn(env);
  assert(
    l.read.length === LESSONS.length && !l.off && !!q(l, addDays(TODAY, 2)),
    "off and on again keeps what was read",
  );
}
{
  const html = await page(p, TODAY, { lesson: LESSONS[0] });
  assert(html.includes("How easy is easy?") && html.includes("No more lessons"), "Today shows the lesson");
}
// ---- a section that opens goes to the top of the screen, on every page with one ----
assert(
  /Optional: bring in your Garmin history[\s\S]*Export Your Data[\s\S]*Import All Garmin Data/.test(
    await connectPage("").text(),
  ),
  "the Garmin steps include the history export, marked optional",
);
for (const [page, m] of [
  [connectPage(""), "the device guide"],
  [await learnPage({ base: "", thr: { ftp: 200 } }, null, learnSport(null, "ride"), null, TODAY), "the lessons"],
])
  assert((await page.text()).split("window.wnUp =").length === 2, `${m}: has the scrolling, once`);

// ---- the zone check is gentle: the harder a block, the shorter ----
for (const id of ["zone-check", "run-zone-check"]) {
  const blocks = workoutById(id).steps.filter((s) => /^Z\d/.test(s.label || ""));
  assert(
    blocks.length === (id === "zone-check" ? 5 : 4) &&
      blocks.every((s, i) => !i || (s.d < blocks[i - 1].d && s.p > blocks[i - 1].p)),
    `${id}: harder blocks are shorter`,
  );
  assert(
    blocks.every((s, i) => zonesFor(id === "zone-check" ? "ride" : "run").findIndex((z) => s.p <= z.max) === i + 1),
    `${id}: each block is in its zone`,
  );
  assert(syncKey({ date: TODAY, workoutId: id }).endsWith("+2"), `${id}: sent again since it got easier`);
}
console.log(`all ${n} start tests passed`);
