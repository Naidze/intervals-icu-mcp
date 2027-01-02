// Athlete profile (/profile): how your best power compares along the curve, sprint to one hour, or on the Running side
// (?s=run) your best times from 400 m to the half marathon, and the button that has the plan train the weak spot. The numbers come live from Intervals.icu in one request; only the choice is
// saved, on the plan (plan.focus, see applyFocus in plan.ts).

import { intervals } from "../intervals/api.js";
import { addDays } from "../util.js";
import { logChanges } from "./adapt.js";
import { withTimeout } from "./timeout.js";
import { Hover } from "./graph.js";
import { ActRow, wattsPage } from "./layout.js";
import { allSessions } from "./planweeks.js";
import { applyFocus, dropFocus, isFocused } from "./plan.js";
import { isRunGoal } from "./methods.js";
import { ABILITY, MARKS, SECS, fitsPlan, focusFor, goalNeeds, riderProfile, type Profile } from "./profile.js";
import { PROFILE_DAYS, type AbilityBase, type ProfileBase, type Tone } from "./profilebase.js";
import { DISTANCES, runnerProfile, type RaceTime, type RunProfile } from "./runprofile.js";
import { fmtPace } from "./sport.js";
import { loadPlan, savePlan, syncPlan } from "./sync.js";
import { workoutById } from "./workouts.js";
import type { Day, Plan } from "../types.js";

const redirect = (to: string) => new Response(null, { status: 303, headers: { location: to } });
const dShort = (d: Day) =>
  new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
const dDay = (d: Day) =>
  new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** The best power of every ride in the last half year, as a profile. Throws when Intervals.icu doesn't answer. */
export const BUSY_FOCUS = ["Updating your plan", "Changing the key sessions…", "Updating your Intervals.icu calendar…"];
export async function loadProfile(owner: any, athlete: any, today: Day, ms = 10000): Promise<Profile | null> {
  const path = `/athlete/0/activity-power-curves?oldest=${addDays(today, -PROFILE_DAYS)}&newest=${today}&type=Ride&secs=${SECS.join(",")}`;
  return riderProfile(await withTimeout(intervals(owner.cred, path), ms, "power"), athlete?.ftp, today, athlete?.sex);
}

/** The best times of every run (treadmill too) in the last half year, as a profile. */
export async function loadRunProfile(owner: any, athlete: any, today: Day, ms = 10000): Promise<RunProfile | null> {
  const path = `/athlete/0/activity-pace-curves?oldest=${addDays(today, -PROFILE_DAYS)}&newest=${today}&type=Run&distances=${DISTANCES.map((d) => d.m).join(",")}`;
  return runnerProfile(
    await withTimeout(intervals(owner.cred, path), ms, "pace"),
    athlete?.runPace || athlete?.myPace,
    today,
  );
}

/** The row on Progress that leads here. */
export const profileRow = (run: boolean) => ({
  title: "Athlete profile",
  sub: run
    ? "Your strengths and weak spots, from 400 m to the half marathon."
    : "Your strengths and weak spots, from sprint to one hour.",
  button: "Open",
  path: `/profile${run ? "?s=run" : ""}`,
});
export const ProfileRow = ({ base, run }: { base: string; run: boolean }) => {
  const { path, ...x } = profileRow(run);
  return <ActRow {...x} label="Open your athlete profile" href={base + path} />;
};

// ---- what each sport shows ----

const dist = (m: number) => m / 1000;
const pace = (m: number, secs: number) => `${fmtPace(secs / dist(m))}/km`;
/** "48:20" or "1:52:40". */
const clock = (secs: number) => {
  const s = Math.round(secs),
    h = Math.floor(s / 3600),
    two = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`;
};
const watts = (p: { watts: number; wkg: number | null }) => `${p.watts} W${p.wkg ? ` · ${p.wkg.toFixed(1)} W/kg` : ""}`;

export interface Dot {
  label: string;
  text: string;
  recent: string | null;
  day: Day;
  tested: boolean;
  rel: number;
}
const rideDots = (p: Profile): Dot[] =>
  p.points.map((q) => ({ ...q, text: watts(q), recent: q.recent ? `${q.recent} W` : null }));
const runDots = (p: RunProfile): Dot[] =>
  p.points.map((q) => ({
    ...q,
    text: `${clock(q.secs)} · ${pace(q.m, q.secs)}`,
    recent: q.recent ? clock(q.recent) : null,
  }));

// ---- the graph ----

const diff = (rel: number, [more, less]: string[]) => {
  const p = Math.round((rel - 1) * 100);
  return p ? `${Math.abs(p)}% ${p > 0 ? more : less}` : "the same";
};

export interface CurveOf {
  dots: Dot[];
  labels: string[];
  edge: number;
  least: number;
  words: string[];
  aria: string;
}
/** The curve, places from 0 to 1 (the middle is the rider's own average), and what each dot says. */
export function curveFrame({ dots, labels, edge, least, words }: CurveOf) {
  const toneOf = (rel: number): Tone => (rel >= 1 + edge ? "strong" : rel <= 1 - edge ? "weak" : "even");
  const far = Math.max(least, ...dots.filter((q) => q.tested).map((q) => Math.abs(q.rel - 1) + edge / 2)),
    top = Math.min(0.5, far);
  const y = (rel: number) => 0.5 + Math.max(-top, Math.min(top, rel - 1)) / (2 * top);
  // Evenly spaced, not to scale: the eight lengths matter the same.
  const x = (label: string) => (labels.indexOf(label) + 0.5) / labels.length;
  return {
    band: [y(1 - edge), y(1 + edge)],
    labels: labels.map((text) => ({ text, x: x(text) })),
    dots: dots.map((q) => {
      const tone: Tone = q.tested ? toneOf(q.rel) : "untested";
      return {
        x: x(q.label),
        y: q.tested ? y(q.rel) : y(1),
        tone,
        t: `${q.label}: ${q.text}`,
        r: [
          [
            q.tested ? "Against your average" : "All-out effort",
            q.tested ? diff(q.rel, words) : "not yet",
            `pf-${tone}`,
          ],
          ["Set on", dDay(q.day), "pf-none"],
          ...(q.recent ? [["Last 6 weeks", q.recent, "pf-none"]] : []),
        ],
      };
    }),
  };
}
/** The curve of either sport. */
export const curveOf = (p: Profile | RunProfile, run: boolean): CurveOf =>
  run
    ? {
        dots: runDots(p as RunProfile),
        labels: DISTANCES.map((d) => d.label),
        edge: p.edge,
        least: 0.08,
        words: ["faster", "slower"],
        aria: "Your best paces against your own average, 400 m to half marathon",
      }
    : {
        dots: rideDots(p as Profile),
        labels: MARKS.map((m) => m.label),
        edge: p.edge,
        least: 0.16,
        words: ["above", "below"],
        aria: "Your best power against your own average, 5 seconds to 1 hour",
      };
function Curve(of: CurveOf) {
  const W = 640,
    H = 290,
    L = 8,
    R = 8,
    T = 30,
    B = 58,
    f = curveFrame(of);
  const x = (v: number) => L + v * (W - L - R),
    y = (v: number) => T + (H - T - B) * (1 - v);
  const line = f.dots
    .filter((q) => q.tone !== "untested")
    .map((q, i) => `${i ? "L" : "M"}${x(q.x).toFixed(1)},${y(q.y).toFixed(1)}`)
    .join("");
  const pts = f.dots.map((q) => ({ x: x(q.x) / W, t: q.t, r: q.r }));
  return (
    <Hover pts={pts}>
      <svg class="graph pfgraph" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={of.aria}>
        <rect
          class="pfband"
          x={L}
          y={y(f.band[1]).toFixed(1)}
          width={W - L - R}
          height={(y(f.band[0]) - y(f.band[1])).toFixed(1)}
          rx="6"
        />
        <line class="gftp" x1={L} x2={W - R} y1={y(0.5).toFixed(1)} y2={y(0.5).toFixed(1)} />
        <text class="gx pfside" text-anchor="start" x={L} y={16}>
          Stronger
        </text>
        <text class="gx pfside" text-anchor="start" x={L} y={H - B + 14}>
          Weaker
        </text>
        <path class="ln pfline" d={line} />
        {f.dots.map((q) => (
          <circle class={`pfdot ${q.tone}`} cx={x(q.x).toFixed(1)} cy={y(q.y).toFixed(1)} r="8" />
        ))}
        {f.labels.map((m) => (
          <text class="gx" x={x(m.x).toFixed(1)} y={H - 6}>
            {m.text}
          </text>
        ))}
      </svg>
    </Hover>
  );
}

// ---- words ----

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const yours = (about: string) => about.replace(/^(power|pace)/, "your $1");
export function headline(p: ProfileBase, run: boolean): { title: string; text: string } {
  const what = run ? "pace" : "power";
  if (!p.ready)
    return {
      title: "Not enough hard efforts yet",
      text: "Your profile needs all-out efforts of different lengths. The ones marked below are still missing.",
    };
  const { strong, weak } = p;
  if (strong && weak)
    return {
      title: `Strong in ${lower(strong.name)}, weak in ${lower(weak.name)}`,
      text: `For your level, ${strong.about} stands out. You can gain the most in ${yours(weak.about)}.`,
    };
  if (weak) return { title: `Weak spot: ${lower(weak.name)}`, text: `You can gain the most in ${yours(weak.about)}.` };
  if (strong)
    return {
      title: `Your strength: ${lower(strong.name)}`,
      text: `The rest of your ${what} is even, with no clear weak spot.`,
    };
  return {
    title: "An all-rounder",
    text: `Your ${what} is even from ${run ? "short to long distances" : "sprint to long efforts"}, with no clear weak spot.`,
  };
}
export const TONE = { strong: "Strong", even: "Even", weak: "Weak", untested: "Not tested" };

/** A line of a list: its name, what's beside and under it, and what's on the right. */
export interface ProfileLine {
  name: string;
  span?: string;
  text: string;
  tone?: Tone;
  big?: string;
  small: string;
}
const abilityLine = (a: AbilityBase & { tone: Tone }, best: string): ProfileLine => ({
  name: a.name,
  span: a.span,
  tone: a.tone,
  ...(a.tone === "untested"
    ? { text: `No all-out effort in the last half year. ${a.test}`, small: "" }
    : { text: a.use, small: best }),
});
export const abilityLines = (p: Profile | RunProfile, run: boolean): ProfileLine[] =>
  run
    ? (p as RunProfile).abilities.map((a) =>
        abilityLine(a, a.point ? `${a.point.label} in ${clock(a.point.secs)}` : ""),
      )
    : (p as Profile).abilities.map((a) => abilityLine(a, a.point ? watts(a.point) : ""));
/** 5 km, 10 km and half marathon times: raced ones and estimates. */
export const raceLines = (list: RaceTime[]): ProfileLine[] =>
  list.map((r) => ({
    name: r.name.charAt(0).toUpperCase() + r.name.slice(1),
    text: !r.from
      ? "Estimate from your threshold pace"
      : r.from.own
        ? `Your best, ${dDay(r.from.day)}`
        : `Estimate from your ${r.from.name} on ${dDay(r.from.day)}`,
    big: clock(r.secs),
    small: pace(r.m, r.secs),
  }));
export const RACES_NOTE =
  "These go by the runs you've done so far. If none of them was all out, you can likely run faster.";
const Lines = ({ of }: { of: ProfileLine[] }) => (
  <ul class="pfrows">
    {of.map((x) => (
      <li>
        <div>
          <b>{x.name}</b>
          {x.span ? <span class="pfspan">{x.span}</span> : null}
          <p>{x.text}</p>
        </div>
        <div class="pfnum">
          {x.tone ? <span class={`pftag ${x.tone}`}>{TONE[x.tone]}</span> : null}
          {x.big ? <b class="pftime">{x.big}</b> : null}
          {x.small ? <small>{x.small}</small> : null}
        </div>
      </li>
    ))}
  </ul>
);
function Races({ list, ready }: { list: RaceTime[]; ready: boolean }) {
  if (!list.length) return null;
  return (
    <>
      <h2>Race times</h2>
      <div class="card">
        <Lines of={raceLines(list)} />
        {ready ? null : <p class="note">{RACES_NOTE}</p>}
      </div>
    </>
  );
}

// ---- the plan ----
// Counted in weeks of load, so with the recovery weeks in between it comes round a little later.

const everyText = (n: number) => (n === 2 ? "Every two or three weeks" : "About once a month");

const DONE_DAYS = 7; // the last finished one is still shown this long, once there is nothing left to train
interface Swap {
  day: string;
  name: string;
  was: string;
  completion?: string;
  path: string;
}
/** Once the last one is behind the rider: how many they did. */
const allDone = (did: number, all: number, one: string, what: string) =>
  did < all
    ? `You did ${did} of the ${all} suggested ${one}s for ${what}. No more are coming up in this plan.`
    : all === 1
      ? `✓ You did the suggested ${one} for ${what}. Well done!`
      : `✓ You did all ${all} suggested ${one}s for ${what}. Well done!`;
/** The card about the plan: what trains the weak spot, or could. note: under the list. */
export interface FocusPart {
  title: string;
  lead: string;
  swaps: Swap[];
  note: string;
  forms: { id: string; text: string; button: string }[];
  link: { text: string; button: string; path: string } | null;
}
export function focusPart(plan: Plan | null, p: ProfileBase | null, today: Day, run: boolean): FocusPart | null {
  const one = run ? "run" : "ride",
    weak = p?.weak || null,
    none = { lead: "", swaps: [], note: "", forms: [], link: null };
  const swap =
    (path: (c: { date: Day; to: string }) => string) =>
    (c: { date: Day; from: string; to: string }): Swap => ({
      day: dShort(c.date),
      name: workoutById(c.to)?.name || "",
      was: workoutById(c.from)?.name || "",
      path: path(c),
    });
  if (!plan)
    return weak
      ? {
          ...none,
          title: "Work on it",
          link: {
            text: `With a plan, some of your key ${one}s can train this.`,
            button: "Make a plan",
            path: "/plan/new",
          },
        }
      : null;
  if (isRunGoal(plan.goal) !== run) return null; // a plan trains one sport
  const on = plan.focus && ABILITY[plan.focus.id];
  if (on) {
    const sessions = allSessions(plan).filter((s) => isFocused(s) && (!s.focus.id || s.focus.id === on.id));
    const done = sessions
      .filter((s) => s.status === "done" && s.date <= today)
      .sort((a, b) => b.date.localeCompare(a.date));
    const next = sessions
      .filter((s) => s.status === "planned" && s.date >= today)
      .slice(0, 3)
      .map((s) => ({ date: s.date, from: s.focus.from, to: s.workoutId }));
    const swaps = next.map(swap((c) => `/day/${c.date}`));
    // A finished one stays while this is still a weak spot with more of its sessions to come.
    const latest = done[0],
      tone = p?.ready ? p.abilities.find((a) => a.id === on.id)?.tone : "weak";
    if (latest && ((next.length && tone === "weak") || latest.date > addDays(today, -DONE_DAYS)))
      swaps.unshift({
        day: dShort(latest.date),
        name: workoutById(latest.workoutId)?.name || "",
        path: `/day/${latest.date}`,
        was: "",
        completion:
          done.length === 1
            ? `✓ Completed for ${on.name.toLowerCase()}`
            : `✓ Latest of ${done.length} completed for ${on.name.toLowerCase()}`,
      });
    return {
      ...none,
      title: "In your plan",
      lead:
        !next.length && done.length
          ? allDone(done.length, sessions.length, one, on.name.toLowerCase())
          : `${everyText(plan.focus!.every)} one key ${one} trains ${on.about}.`,
      swaps,
      note: next.length || done.length ? "" : `No more of these ${one}s are coming up in this plan.`,
      forms: [
        ...(weak && weak.id !== on.id
          ? [{ id: weak.id, text: `Your weak spot is now ${weak.about}.`, button: "Switch to it" }]
          : []),
        ...(next.length ? [{ id: "", text: `The ${one}s from before come back.`, button: "Take them out" }] : []),
      ],
    };
  }
  if (!weak) return null;
  // What it would change, worked out on a copy.
  const copy: Plan = JSON.parse(JSON.stringify(plan));
  copy.focus = focusFor(copy, weak.id, today);
  const list = applyFocus(copy, addDays(today, 1));
  if (!list.length)
    return {
      ...none,
      title: "Work on it",
      note: `The key ${one}s left in your plan already train this, or there is no room to change one.`,
    };
  return {
    ...none,
    title: "Work on it",
    lead: `${everyText(copy.focus.every)} one key ${one} can train ${weak.about}. You get no extra hard ${one}s.${goalNeeds(plan.goal, weak.id) ? "" : " Your goal doesn't depend on it much, so it stays a small part of the plan."}`,
    swaps: list.slice(0, 3).map(swap((c) => `/workouts/${c.to}`)),
    note: list.length > 3 ? `And ${list.length - 3} more later in the plan.` : "",
    forms: [{ id: weak.id, text: "You can take them out again here.", button: "Add to my plan" }],
  };
}

function PlanCard({ base, of }: { base: string; of: FocusPart | null }) {
  if (!of) return null;
  return (
    <>
      <h2>{of.title}</h2>
      <div class={of.link ? "card rowcard" : "card"}>
        {of.lead ? <p class="pflead">{of.lead}</p> : null}
        {of.swaps.length ? (
          <ul class="pfswaps">
            {of.swaps.map((c) => (
              <li>
                <span>{c.day}</span>
                <div>
                  <a href={base + c.path}>{c.name}</a>
                  <small>{c.completion || `instead of ${c.was}`}</small>
                </div>
              </li>
            ))}
          </ul>
        ) : null}
        {of.note ? <p class={of.lead ? "note" : "note m-0"}>{of.note}</p> : null}
        {of.forms.map((f) => (
          <form method="post" action={`${base}/profile`} class="cardfoot" data-busy={JSON.stringify(BUSY_FOCUS)}>
            <input type="hidden" name="focus" value={f.id} />
            <span>{f.text}</span>
            <button class={f.id ? "small" : "ghost small"} type="submit">
              {f.button}
            </button>
          </form>
        ))}
        {of.link ? (
          <div class="cardfoot">
            <span>{of.link.text}</span>
            <a class="btn ghost small" href={base + of.link.path}>
              {of.link.button}
            </a>
          </div>
        ) : null}
      </div>
    </>
  );
}

// ---- the page ----

// The switch opens the other sport at the part that was being read: the last one (both sports have these) that starts
// above the bottom of the switch.
const SWITCH_JS = `
(function () {
  var K = "wn-profile",
    bar = document.querySelector(".lswitch"),
    how = document.querySelector(".pfhow");
  var success = document.getElementById("focus-saved");
  if (success) {
    setTimeout(function () {
      success.remove();
    }, 5000);
    var url = new URL(location.href);
    url.searchParams.delete("done");
    history.replaceState(history.state, "", url);
  }
  function part(i) {
    return document.querySelector([".pflead", ".pfrows", ".pfhow"][i]);
  }
  function top(e) {
    return e.getBoundingClientRect().top;
  }
  try {
    var was = JSON.parse(sessionStorage.getItem(K));
    sessionStorage.removeItem(K);
    if (was && Date.now() - was.t < 20000) {
      if (how) how.open = was.open;
      var to = part(was.i);
      if (to) scrollBy({ top: top(to) - was.y, behavior: "instant" });
    }
  } catch (e) {}
  bar.querySelectorAll("a").forEach(function (a) {
    a.addEventListener("click", function (e) {
      if (e.metaKey || e.ctrlKey || e.shiftKey) return;
      var line = bar.getBoundingClientRect().bottom + 12,
        i = -1;
      for (var n = 0; n < 3; n++) {
        var x = part(n);
        if (x && top(x) <= line) i = n;
      }
      try {
        sessionStorage.setItem(
          K,
          JSON.stringify({ t: Date.now(), open: !!how && how.open, i: i, y: i < 0 ? 0 : top(part(i)) }),
        );
      } catch (e) {}
    });
  });
})();
`;

export const FLASH: Record<string, string> = {
  on: "Your plan now trains your weak spot.",
  off: "Taken out. Your key sessions are back to what they were.",
};

/** asked: "run" or "ride". */
export async function openProfile(
  { owner, athlete }: any,
  plan: Plan | null,
  today: Day,
  asked: string | null | undefined,
) {
  // Opens on the plan's sport; without a plan on cycling, unless there's only a threshold pace.
  const run = asked
    ? asked === "run"
    : plan
      ? isRunGoal(plan.goal)
      : !athlete?.ftp && !!(athlete?.runPace || athlete?.myPace);
  let ride: Profile | null = null,
    runner: RunProfile | null = null,
    failed = false;
  const fail = () => ((failed = true), null);
  if (owner && run) runner = await loadRunProfile(owner, athlete, today).catch(fail);
  else if (owner) ride = await loadProfile(owner, athlete, today).catch(fail);
  const p = runner || ride;
  // Why there's nothing to show.
  const none = p?.points.length
    ? ""
    : !owner
      ? "Connect your Intervals.icu account in Settings to see your profile."
      : failed
        ? "Intervals.icu didn't answer. Try again in a minute."
        : run
          ? "No runs in the last six months. Your running profile shows up here after a few runs with GPS or on a treadmill."
          : "No rides with power in the last six months. Your profile shows up here after a few rides with a power meter or smart trainer.";
  const focus = none && !plan?.focus ? null : focusPart(plan, none ? null : p, today, run);
  return {
    run,
    p,
    runner,
    none,
    focus,
    sub: `Your best ${run ? "times" : "power"} of the last six months.`,
    span: run ? "400 m to half marathon" : "Sprint to one hour",
  };
}
/** "How this works", in paragraphs. */
export const howItWorks = (p: Profile | RunProfile, run: boolean) => [
  ...(run
    ? [
        "Each best is compared with what a runner of your level typically runs over that distance (Daniels and Gilbert's running formula), and then with the rest of your own running. So it shows the shape of your running and not how you rank against others. The typical values are approximate.",
        "Easy runs don't count as tested, and neither does the first part of a longer race. Hills and trails make a run look slower than it was.",
      ]
    : [
        `Each best is compared with what is typical for a rider with your FTP of ${(p as Profile).ftp} W, and then with the rest of your own power. So it shows the shape of your power and not how you rank against others. The typical values are approximate.`,
      ]),
  "A length can also look weak because you haven't gone all out for that long lately. One hard try will tell.",
];

export async function profilePage(ctx: any, plan: Plan | null, today: Day) {
  const { base, url } = ctx,
    q = (k: string) => url?.searchParams.get(k);
  const { run, p, runner, none, focus, sub, span } = await openProfile(ctx, plan, today, q("s"));
  const head = p && headline(p, run);
  return wattsPage(
    base,
    "Athlete profile",
    <>
      <h1>Athlete profile</h1>
      <div class="lswitch">
        <nav class="wksport" aria-label="Sport">
          <a href={`${base}/profile?s=ride`} aria-current={run ? undefined : "page"}>
            Cycling
          </a>
          <a href={`${base}/profile?s=run`} aria-current={run ? "page" : undefined}>
            Running
          </a>
        </nav>
      </div>
      <p class="sub">{sub}</p>
      {FLASH[q("done") || ""] ? (
        <div id="focus-saved" role="status" class="flash ok">
          {FLASH[q("done")!]}
        </div>
      ) : null}
      {q("syncerr") ? (
        <div class="flash err">Intervals.icu couldn't be reached. Your calendar updates on the next sync.</div>
      ) : null}
      {p && !none ? (
        <>
          <div class="card">
            <h2 class="first">{head!.title}</h2>
            <p class="pflead">{head!.text}</p>
            <Curve {...curveOf(p, run)} />
            <ul class="legend">
              <li>
                <i class="sw pf-strong"></i>Strong
              </li>
              <li>
                <i class="sw pf-even"></i>Even
              </li>
              <li>
                <i class="sw pf-weak"></i>Weak
              </li>
              {p.points.some((x) => !x.tested) ? (
                <li>
                  <i class="sw pf-untested"></i>Not tested
                </li>
              ) : null}
            </ul>
          </div>
          {runner ? <Races list={runner.races} ready={runner.ready} /> : null}
          <PlanCard base={base} of={focus} />
          <h2>{span}</h2>
          <div class="card">
            <Lines of={abilityLines(p, run)} />
          </div>
          <details class="card stepsx pfhow">
            <summary>
              <span>How this works</span>
            </summary>
            {howItWorks(p, run).map((x) => (
              <p class="note">{x}</p>
            ))}
          </details>
        </>
      ) : (
        <>
          <div class="card">
            <p class="note m-0">{none}</p>
          </div>
          <PlanCard base={base} of={focus} />
        </>
      )}
      <script dangerouslySetInnerHTML={{ __html: SWITCH_JS }} />
    </>,
    { active: "/profile" },
  );
}

/** Add the weak spot's rides to the plan, switch to another one, or (focus empty) take them out. */
export async function changeFocus({ env, base, owner }: any, form: any, today: Day) {
  const plan = await loadPlan(env);
  const id = String(form.get("focus") || "");
  if (!plan || (id && !fitsPlan(plan.goal, id))) return redirect(base + "/profile");
  if (!id && !plan.focus) return redirect(base + "/profile");
  const tomorrow = addDays(today, 1); // today's ride stays: it may be under way, or adjusted already
  dropFocus(plan, tomorrow);
  if (id) {
    plan.focus = focusFor(plan, id, today);
    applyFocus(plan, tomorrow);
    delete plan.focusOff;
  } else plan.focusOff = true;
  delete plan.simUndo; // it holds the key sessions from before
  const one = isRunGoal(plan.goal) ? "run" : "ride";
  logChanges(
    plan,
    [
      {
        date: today,
        kind: "week",
        text: id
          ? `Some key ${one}s now train your weak spot: ${ABILITY[id].about}.`
          : `Took the weak-spot ${one}s out; the key ${one}s from before are back.`,
      },
    ],
    today,
  );
  let err = false;
  if (owner) await syncPlan(owner.cred, plan, today).catch(() => (err = true));
  await savePlan(env, plan);
  return redirect(`${base}/profile?done=${id ? "on" : "off"}${err ? "&syncerr=1" : ""}`);
}

/** A new plan trains the weak spot from the start when the goal needs it. Nothing changes when the data can't be read. */
export async function focusNewPlan(plan: Plan, owner: any, athlete: any, today: Day, old: Plan | null) {
  if (old?.focusOff) return void (plan.focusOff = true);
  const p: ProfileBase | null = await (isRunGoal(plan.goal) ? loadRunProfile : loadProfile)(
    owner,
    athlete,
    today,
    6000,
  ).catch(() => null);
  if (!p?.weak || !goalNeeds(plan.goal, p.weak.id)) return;
  plan.focus = focusFor(plan, p.weak.id, today);
  if (!applyFocus(plan, today).length) delete plan.focus;
}
