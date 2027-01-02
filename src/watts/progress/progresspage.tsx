// The Progress page (/progress): how fitness moved as one big graph, weekly load as bars, then a row per number.
// With a plan it compares with what was planned; without one (daily suggestions) it shows the last 12 weeks.

import { shortDay, dayLabel, daysBetween } from "../days.js";
import { intervals } from "../../intervals/api.js";
import { addDays } from "../../util.js";
import { isRun, notDue } from "../plan/adapt.js";
import { TssTip } from "../ui/cards.js";
import { Hover } from "../workouts/graph.js";
import type { Child } from "../../jsx.js";
import { ActRow, wattsPage } from "../ui/layout.js";
import { allSessions, weekOf } from "../plan/planweeks.js";
import { weekLoad } from "../plan/plan.js";
import { ProfileRow } from "./profilepage.js";
import { Metric, Spark } from "../readiness/readypage.js";
import { fmtPace, paceAt } from "../workouts/sport.js";
import { GarminBy } from "../garmin/garmincredit.js";
import { Hero, HeroStats } from "../ui/pageparts.js";
import { WeightRows, weightParts } from "./weight.js";
import { YearRow } from "./year.js";

const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");

export interface Fit {
  id: string;
  ctl: number;
  atl: number;
  form: number;
}
const fitSeries = (wellness: any, from: string): Fit[] =>
  (Array.isArray(wellness) ? wellness : [])
    .filter((d: any) => d && d.id && d.id >= from && d.ctl != null)
    .sort((a: any, b: any) => a.id.localeCompare(b.id))
    .map((d: any) => ({ id: d.id, ctl: d.ctl, atl: d.atl, form: d.ctl - d.atl }));

// ---- the graphs ----

/** The top of the graph: a little over the highest value. */
export const fitTop = (series: Fit[]) => Math.max(10, ...series.flatMap((d) => [d.ctl, d.atl ?? 0])) * 1.06;
// Fitness as an area with fatigue as a line over it, on a date axis from zero, edge to edge on a phone.
function FitGraph({ series }: { series: Fit[] }) {
  const first = series[0].id,
    last = series[series.length - 1].id,
    span = Math.max(1, daysBetween(first, last));
  const top = fitTop(series);
  const x = (d: string) => (daysBetween(first, d) / span) * 360,
    y = (v: number) => 100 - (v / top) * 100;
  const line = (k: "ctl" | "atl") =>
    series.filter((d) => d[k] != null).map((d) => `${x(d.id).toFixed(1)},${y(d[k]).toFixed(1)}`);
  const ctl = line("ctl");
  const row = (name: string, v: number | null, cls: string) => [
    name,
    v == null || Number.isNaN(v) ? "–" : String(Math.round(v)),
    cls,
  ];
  const pts = series.map((d) => ({
    x: x(d.id) / 360,
    t: dayLabel(d.id, { weekday: "short", day: "numeric", month: "short" }),
    r: [row("Fitness (CTL)", d.ctl, "act"), row("Fatigue (ATL)", d.atl, "l-atl"), row("Form", d.form, "l-form")],
  }));
  return (
    <div class="fitgraph">
      <Hover pts={pts}>
        <svg viewBox="0 0 360 100" preserveAspectRatio="none" role="img" aria-label="Fitness and fatigue">
          <defs>
            <linearGradient id="fitg" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" class="fitg0" />
              <stop offset="1" class="fitg1" />
            </linearGradient>
          </defs>
          <path d={`M0,100 L${ctl.join(" L")} L360,100 Z`} fill="url(#fitg)" />
          <polyline points={line("atl").join(" ")} class="ln l-atl" />
          <polyline points={ctl.join(" ")} class="ln fitline" />
        </svg>
      </Hover>
      <div class="fitx" aria-hidden="true">
        <span>{shortDay(first)}</span>
        <span>{shortDay(addDays(first, Math.round(span / 2)))}</span>
        <span>{shortDay(last)}</span>
      </div>
      <ul class="legend">
        <li>
          <i class="sw act"></i>Fitness
        </li>
        <li>
          <i class="sw l-atl"></i>Fatigue
        </li>
      </ul>
    </div>
  );
}

export interface WeekBar {
  name: string; // under the bar
  full: string; // in the hover label
  ride: number;
  run: number;
  plan?: number;
}
// A bar per week: what you did (runs on top of rides when they're told apart) in front of what was planned. Up to
// six weeks have their numbers underneath; with more, the hover label has them.
function WeekBars({ weeks, label, split = false }: { weeks: WeekBar[]; label: string; split?: boolean }) {
  const max = Math.max(1, ...weeks.map((w) => Math.max(w.ride + w.run, w.plan || 0)));
  const h = (v: number) => `height:${((v / max) * 100).toFixed(1)}%`;
  const n = weeks.length,
    few = n <= 6,
    every = Math.ceil(n / 6);
  const pts = weeks.map((w, i) => ({
    x: (i + 0.5) / n,
    t: w.full,
    r: [
      ...(w.plan != null ? [["Planned", String(w.plan), "plan"]] : []),
      ...(split
        ? [
            ["Rides", String(Math.round(w.ride)), "act"],
            ["Runs", String(Math.round(w.run)), "run"],
          ]
        : [["Done", String(Math.round(w.ride + w.run)), "act"]]),
    ],
  }));
  return (
    <>
      <Hover pts={pts}>
        <div class={`wload plot${few ? "" : " many"}`} role="img" aria-label={label}>
          {weeks.map((w) => (
            <div>
              {w.plan != null ? <i class="plan" style={h(w.plan)}></i> : null}
              <u style={h(w.ride + w.run)}>
                {split && w.run ? (
                  <i class="run" style={`height:${((w.run / (w.ride + w.run)) * 100).toFixed(1)}%`}></i>
                ) : null}
              </u>
            </div>
          ))}
        </div>
      </Hover>
      <div class={`wloadx${few ? "" : " many"}`}>
        {weeks.map((w, i) => (
          <div>
            {few ? <b>{Math.round(w.ride + w.run)}</b> : null}
            {few || (n - 1 - i) % every === 0 ? <span>{w.name}</span> : null}
            {few && w.plan != null ? <span>of {w.plan}</span> : null}
          </div>
        ))}
      </div>
    </>
  );
}

// The full chart behind the Form row: fitness, fatigue and form with an axis.
interface Line {
  key: string;
  name: string;
  cls: string;
}
function LineChart({ series, W = 640, H = 200, lines }: { series: any[]; W?: number; H?: number; lines: Line[] }) {
  const L = 34,
    R = 8,
    T = 10,
    B = 24;
  const n = series.length;
  if (n < 2) return <p class="note">Not enough data yet.</p>;
  const vals = series.flatMap((d) => lines.map((l) => d[l.key]).filter((v) => v != null));
  const lo = Math.min(0, ...vals),
    hi = Math.max(10, ...vals);
  const x = (i: number) => L + (i / (n - 1)) * (W - L - R);
  const y = (v: number) => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
  const path = (key: string) =>
    series
      .map((d, i) => (d[key] == null ? null : `${x(i).toFixed(1)},${y(d[key]).toFixed(1)}`))
      .filter(Boolean)
      .map((p, i) => (i ? "L" : "M") + p)
      .join("");
  // Grid lines at 0 and the top, plus the bottom when it's well below 0 (negative form).
  const grid = [0, Math.round(hi / 2), Math.round(hi)].concat(lo < -(hi - lo) * 0.12 ? [Math.round(lo)] : []);
  const pts = series.map((d, i) => ({
    x: x(i) / W,
    t: dayLabel(d.id, { weekday: "short", day: "numeric", month: "short" }),
    r: lines.map((l) => [l.name, d[l.key] == null ? "–" : String(Math.round(d[l.key])), l.cls]),
  }));
  return (
    <>
      <Hover pts={pts}>
        <svg class="graph" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Fitness chart">
          {grid.map((v) => (
            <>
              <line class="gbase" x1={L} x2={W - R} y1={y(v).toFixed(1)} y2={y(v).toFixed(1)} />
              <text class="gy" x={L - 6} y={(y(v) + 4).toFixed(1)}>
                {Math.round(v)}
              </text>
            </>
          ))}
          {lines.map((l) => (
            <path d={path(l.key)} class={`ln ${l.cls}`} />
          ))}
          {[0, Math.floor((n - 1) / 2), n - 1].map((i, k) => (
            <text class="gx" text-anchor={k === 0 ? "start" : k === 2 ? "end" : "middle"} x={x(i).toFixed(1)} y={H - 6}>
              {dayLabel(series[i].id, { day: "numeric", month: "short" })}
            </text>
          ))}
        </svg>
      </Hover>
      <ul class="legend">
        {lines.map((l) => (
          <li>
            <i class={`sw ${l.cls}`}></i>
            {l.name}
          </li>
        ))}
      </ul>
    </>
  );
}
const FormChart = ({ series, note }: { series: Fit[]; note: string }) => (
  <>
    <LineChart
      series={series}
      lines={[
        { key: "ctl", name: "Fitness (CTL)", cls: "l-ctl" },
        { key: "atl", name: "Fatigue (ATL)", cls: "l-atl" },
        { key: "form", name: "Form", cls: "l-form" },
      ]}
    />
    <p class="note sm">{note}</p>
  </>
);

// ---- the title ----

// Fitness now against four weeks ago (or the first day there is): what the title and the line under it say.
function fitWords(series: Fit[], since: string, when: string, taper = false): { title: string; lead: string } {
  const now = series[series.length - 1];
  const from = addDays(now?.id || since, -28);
  const ref = series.find((d) => d.id >= from) || series[0];
  if (series.length < 2 || !ref || ref === now)
    return {
      title: "Progress",
      lead: "Not enough data yet. Your fitness shows up here once Intervals.icu has a few days of training.",
    };
  const a = Math.round(ref.ctl),
    b = Math.round(now.ctl),
    days = daysBetween(ref.id, now.id);
  const time = days >= 12 ? `${Math.round(days / 7)} weeks` : `${days} day${days === 1 ? "" : "s"}`;
  const start = series.find((d) => d.id >= since);
  const early = start && daysBetween(start.id, ref.id) >= 7 ? ` ${when} it was ${Math.round(start.ctl)}.` : "";
  if (b - a >= Math.max(2, a * 0.04))
    return { title: "Fitness is rising", lead: `Up from ${a} to ${b} in ${time}.${early}` };
  if (a - b >= Math.max(2, a * 0.04))
    return {
      title: "Fitness is dipping",
      lead: `Down from ${a} to ${b} in ${time}.${taper ? " That's normal in the taper: you're getting fresh." : early}`,
    };
  return { title: "Fitness is steady", lead: `${a === b ? `At ${b}` : `From ${a} to ${b}`} over ${time}.${early}` };
}
const FitHero = ({ eyebrow, words, now }: { eyebrow: Child; words: { title: string; lead: string }; now?: Fit }) => (
  <Hero
    eyebrow={eyebrow}
    title={words.title}
    side={
      now ? (
        <div class="bigscore">
          <b>{Math.round(now.ctl)}</b>
          <small>Fitness</small>
        </div>
      ) : null
    }
  >
    <p class="lead">{words.lead}</p>
  </Hero>
);

// ---- your numbers ----

/** The numbers besides weight: [id, name, words, value, unit]. series: opens to form's chart. vo2: its tiny graph. */
export interface NumberRow {
  id: string;
  name: string;
  sub: string;
  v: string;
  u?: string;
  opens?: "form";
  tiny?: number[];
}
export function numberRows(series: Fit[], snap: any, pace: any): { form: NumberRow[]; rest: NumberRow[] } {
  const now = series[series.length - 1],
    vo2 = snap?.vo2;
  const form = now && !Number.isNaN(now.form) && now.atl != null ? Math.round(now.form) : null;
  return {
    form:
      form != null ? [{ id: "form", name: "Form", sub: "Fitness minus fatigue", v: signed(form), opens: "form" }] : [],
    rest: [
      ...(pace
        ? [{ id: "pace", name: "Threshold pace", sub: "From Intervals.icu", v: fmtPace(paceAt(100, pace)), u: "/km" }]
        : []),
      ...(vo2?.bike != null
        ? [
            {
              id: "vo2",
              name: "VO2max",
              sub: "Garmin, on the bike",
              v: String(Math.round(vo2.bike)),
              tiny: (vo2.trend || []).map((p: any) => p[1]),
            },
          ]
        : []),
      ...(vo2?.run != null
        ? [
            {
              id: "vo2run",
              name: vo2.bike != null ? "VO2max, running" : "VO2max",
              sub: "Garmin, running",
              v: String(Math.round(vo2.run)),
            },
          ]
        : []),
    ],
  };
}
// A row per number.
export function Numbers({
  series = [],
  snap,
  note = "",
  weight = null,
  pace = null,
}: {
  series?: Fit[];
  snap: any;
  note?: string;
  weight?: Child;
  pace?: any;
}) {
  const { form, rest } = numberRows(series, snap, pace);
  const row = ({ id, name, sub, v, u, opens, tiny }: NumberRow) => (
    <Metric id={id} name={name} sub={sub} v={v} u={u} spark={tiny ? <Spark vals={tiny} /> : undefined}>
      {opens ? <FormChart series={series} note={note} /> : null}
    </Metric>
  );
  return (
    <>
      {form.map(row)}
      {weight}
      {rest.map(row)}
    </>
  );
}

// ---- what the page says ----

/** All that Progress shows, for the page and the phone app (numbersdata.ts). */
export interface ProgressParts {
  line: string;
  title: string;
  lead: string;
  series: Fit[];
  stats: [string, string][];
  weekly: { more: string; label: string; weeks: WeekBar[]; split: boolean; none: string };
  notes: string[];
  /** Under form's chart. */
  formNote: string;
  pace: any;
  weight: Parameters<typeof weightParts>[0];
  /** The row to the athlete profile, on this side. */
  profile: { run: boolean } | null;
  planLess: boolean;
}

// ---- with a plan ----

export async function planProgress({ owner, athlete }: any, plan: any, today: string): Promise<ProgressParts> {
  const sess = allSessions(plan).filter((s) => s.date < today);
  const done = sess.filter((s) => s.status === "done").length;
  // A rest day the coach gave you (low readiness, sick or injured) isn't due; a ride you skipped yourself counts as missed.
  const restDays = sess.filter((s) => s.status === "skipped" && s.adapted === "rest-day").length;
  const missed = sess.filter((s) => s.status === "missed" || (s.status === "skipped" && !notDue(s))).length;
  const scored = allSessions(plan).filter((s) => s.status === "done" && s.actual?.score != null);
  const avgScore = scored.length ? scored.reduce((t, s) => t + s.actual!.score!, 0) / scored.length : null;
  const from = plan.start < addDays(today, -180) ? addDays(today, -180) : addDays(plan.start, -14);
  // Weight changes slowly, so its graph looks back at least 90 days even on a young plan.
  const weightFrom = [from, addDays(today, -89)].sort()[0];
  let wellness = [],
    acts = [];
  if (owner) {
    [wellness, acts] = await Promise.all([
      intervals(owner.cred, `/athlete/0/wellness?oldest=${weightFrom}&newest=${today}`).catch(() => []),
      intervals(owner.cred, `/athlete/0/activities?oldest=${plan.start}&newest=${today}`).catch(() => []),
    ]);
  }
  const series = fitSeries(wellness, from);
  const actual: Record<string, number> = {};
  let hours = 0,
    runHours = 0;
  for (const a of Array.isArray(acts) ? acts : []) {
    const d = String(a.start_date_local || "").slice(0, 10);
    const wk = weekOf(plan, d);
    if (!wk) continue;
    actual[wk.start] = (actual[wk.start] || 0) + (a.icu_training_load || 0);
    if (/Ride/.test(a.type || "")) hours += (a.moving_time || 0) / 3600;
    else if (isRun(a)) runHours += (a.moving_time || 0) / 3600;
  }
  const ftpNow = athlete?.hasMeter === false ? null : athlete?.ftp;
  // A running plan counts runs first and rides as cross-training, and shows threshold pace instead of FTP.
  const runPlan = plan.goal?.sport === "run";
  const paceNow = athlete?.runPace || athlete?.myPace;
  const mainHours = runPlan ? runHours : hours,
    otherHours = runPlan ? hours : runHours;
  const weeks: WeekBar[] = plan.weeks
    .filter((w: any) => w.start <= today)
    .map((w: any, _: number, all: any[]) => ({
      name: addDays(w.start, 6) >= today ? (all.length > 6 ? "Now" : "This week") : `Week ${w.n}`,
      full: `Week ${w.n} · ${shortDay(w.start)}`,
      ride: Math.round(actual[w.start] || 0),
      run: 0,
      plan: weekLoad(w),
    }));
  const notes = [
    otherHours ? `Done includes ${otherHours.toFixed(1)} h of ${runPlan ? "riding" : "running"}.` : "",
    restDays
      ? `${restDays} rest ${restDays === 1 ? "day" : "days"} from your coach ${restDays === 1 ? "doesn't" : "don't"} count as missed.`
      : "",
  ].filter(Boolean);
  return {
    line: `Since ${dayLabel(plan.start, { weekday: "short", day: "numeric", month: "long" })}`,
    ...fitWords(series, plan.start, "When the plan started", weekOf(plan, today)?.phase === "taper"),
    series,
    stats: (
      [
        runPlan
          ? paceNow
            ? [`${fmtPace(paceAt(100, paceNow))}`, "Pace /km"]
            : null
          : ftpNow
            ? [`${ftpNow} W`, plan.ftpStart && plan.ftpStart !== ftpNow ? `FTP, was ${plan.ftpStart}` : "FTP"]
            : null,
        [done + missed ? `${done} of ${done + missed}` : "–", runPlan ? "Runs done" : "Rides done"],
        [`${mainHours.toFixed(1)} h`, runPlan ? "Run" : "Ridden"],
        avgScore != null ? [avgScore.toFixed(1), "Avg score"] : null,
      ] as ([string, string] | null)[]
    ).filter((x) => !!x),
    weekly: {
      more: "done against planned, TSS",
      label: "Planned and actual weekly load",
      weeks,
      split: false,
      none: weeks.length ? "" : "Your first week hasn't started yet.",
    },
    notes,
    formNote: "Fitness should climb through base and build, then form rises in the taper.",
    pace: null,
    weight: { wellness, from: weightFrom, today, ftp: runPlan ? null : ftpNow },
    profile: { run: runPlan },
    planLess: false,
  };
}

// ---- without a plan (daily suggestions) ----

const monday = (d: string) => addDays(d, -((new Date(d + "T00:00:00Z").getUTCDay() + 6) % 7));

export async function dailyProgress({ owner, athlete }: any, today: string, weeksBack = 12): Promise<ProgressParts> {
  const first = addDays(monday(today), -7 * (weeksBack - 1));
  let wellness: any = [],
    acts: any = [];
  if (owner) {
    [wellness, acts] = await Promise.all([
      intervals(owner.cred, `/athlete/0/wellness?oldest=${first}&newest=${today}`).catch(() => []),
      intervals(owner.cred, `/athlete/0/activities?oldest=${first}&newest=${today}`).catch(() => []),
    ]);
  }
  const series = fitSeries(wellness, first);
  const weeks = Array.from({ length: weeksBack }, (_, i) => ({ start: addDays(first, 7 * i), ride: 0, run: 0 }));
  let rideH = 0,
    runH = 0,
    rides = 0,
    runs = 0,
    other = 0;
  for (const a of Array.isArray(acts) ? acts : []) {
    const d = String(a.start_date_local || "").slice(0, 10);
    if (d < first || d > today) continue;
    const wk = weeks[Math.floor((Date.parse(monday(d)) - Date.parse(first)) / (7 * 864e5))];
    const load = a.icu_training_load || 0,
      hrs = (a.moving_time || 0) / 3600;
    if (/Ride/.test(a.type || "")) {
      (rides++, (rideH += hrs));
      if (wk) wk.ride += load;
    } else if (isRun(a)) {
      (runs++, (runH += hrs));
      if (wk) wk.run += load;
    } else other++;
  }
  const paceNow = athlete?.runPace || athlete?.myPace;
  const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
  return {
    line: `Your last ${weeksBack} weeks`,
    ...fitWords(series, first, `${weeksBack} weeks ago`),
    series,
    stats: (
      [
        athlete?.ftp && athlete.hasMeter !== false ? [`${athlete.ftp} W`, "FTP"] : null,
        [`${rideH.toFixed(1)} h`, `Ridden, ${count(rides, "ride")}`],
        runs ? [`${runH.toFixed(1)} h`, `Run, ${count(runs, "run")}`] : null,
      ] as ([string, string] | null)[]
    ).filter((x) => !!x),
    weekly: {
      more: "TSS",
      label: "Weekly load",
      weeks: weeks.map((w) => ({
        ...w,
        name: addDays(w.start, 6) >= today ? "Now" : shortDay(w.start),
        full: `Week of ${shortDay(w.start)}`,
      })),
      split: runs > 0,
      // Bars of zero draw nothing, so say why it's empty (new rider, or sessions without a load).
      none: weeks.some((w) => w.ride + w.run > 0)
        ? ""
        : "Not enough data yet. Your weekly load shows up here once Intervals.icu has a ride or run with power or heart rate.",
    },
    notes: other ? [`You also did ${count(other, "other session")}.`] : [],
    formNote: "Fitness climbs when you train steadily week after week. A dip in form after hard days is normal.",
    pace: paceNow,
    weight: { wellness, from: first, today, ftp: athlete?.ftp },
    profile: rides || runs ? { run: !rides } : null,
    planLess: true,
  };
}

// ---- the page ----

/** The last row without a plan. */
export const MAKE_PLAN = {
  title: "Training for something?",
  sub: "A plan adds planned load to compare with and a countdown to your event.",
  button: "Make a plan",
};
/** plan: null for a rider with daily suggestions. */
export async function progressPage(ctx: any, plan: any, today: string, snap: any = null) {
  const { base, years } = ctx,
    p = await (plan ? planProgress(ctx, plan, today) : dailyProgress(ctx, today)),
    { series, weekly } = p;
  return wattsPage(
    base,
    "Progress",
    <div class="tday">
      <FitHero eyebrow={p.line} words={p} now={series[series.length - 1]} />
      {series.length > 1 ? <FitGraph series={series} /> : null}
      <HeroStats items={p.stats} />
      <h2>
        Weekly load <span class="muted">· {weekly.more}</span>
        <TssTip />
      </h2>
      {weekly.none ? (
        <p class="note">{weekly.none}</p>
      ) : (
        <WeekBars weeks={weekly.weeks} label={weekly.label} split={weekly.split} />
      )}
      {weekly.split && !weekly.none ? (
        <ul class="legend">
          <li>
            <i class="sw act"></i>Rides
          </li>
          <li>
            <i class="sw run"></i>Runs
          </li>
        </ul>
      ) : null}
      {p.notes.length ? <p class="note sm">{p.notes.join(" ")}</p> : null}
      <h2>Your numbers</h2>
      {snap?.vo2 ? <GarminBy /> : null}
      <Numbers series={series} snap={snap} pace={p.pace} note={p.formNote} weight={<WeightRows {...p.weight} />} />
      {p.profile ? <ProfileRow base={base} run={p.profile.run} /> : null}
      <YearRow base={base} today={today} years={years} />
      {p.planLess ? <ActRow {...MAKE_PLAN} href={`${base}/plan/new`} /> : null}
    </div>,
    { active: "/progress" },
  );
}
