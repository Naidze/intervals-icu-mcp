// Pages for the plan: the plan overview and setting a goal. Today is in todaypage.tsx.

import type { Child } from "../jsx.js";
import { dayLabel, daysBetween } from "./days.js";
import { SportIcon } from "./sporticon.js";
import { KnownFields, MeterFields, planNumbers, planRidesBy, targetsOf } from "./ridetargets.js";
import { rideByOf, setRideBy, wearsOf, type Wears } from "./owner.js";
import { WearCard, saveWear } from "./wear.js";
import { addDays, plainDates } from "../util.js";
import { longDur } from "./graph.js";
import { ActRow, OpenRow, wattsPage } from "./layout.js";
import { Fold, HeroStats, ThisWeek } from "./pageparts.js";
import { unitsOf } from "./sport.js";
import { StartChoices } from "./suggestpage.js";
import { howOf, placeStart } from "./starttest.js";
import { startLearning } from "./learn.js";
import { SetupCard, setupMissing, type Seen } from "./firststeps.js";
import { historyLine, type History } from "./suggest.js";
import { NeedOwner } from "./workoutpages.js";
import {
  LEVELS,
  PHASES,
  WEEKDAYS,
  goalName,
  phaseAbout,
  parseDaysForm,
  rebuildWeek,
  replanFuture,
  generatePlan,
  MAX_WEEKS,
  TOO_FAR,
  firstEventDay,
  lastEventDay,
  maxPlanNote,
  parseGoalForm,
  weekLoad,
  weekTime,
} from "./plan.js";
import { allSessions, availabilityDue, carryEvents, daysOfWeek, nextMonday, weekOf } from "./planweeks.js";
import { type PlanRow, weekRows } from "./planrows.js";
import { FOCUS, GOAL_HINTS, GOAL_TYPES, RUN_FOCUS, RUN_GOAL_HINTS, RUN_GOAL_TYPES, isRunGoal } from "./methods.js";
import { report } from "./alerts.js";
import { deletePlanRecord, loadPlan, removeFutureEvents, savePlan, syncPlan } from "./sync.js";
import { pastRides } from "./debrief.js";
import { OkMark, PlanMark } from "./cards.js";
import { isStrengthDay, logChanges } from "./adapt.js";
import { carryGym, gymAhead } from "./gym.js";
import { carryAuto } from "./gymplan.js";
import { focusNewPlan } from "./profilepage.js";
import { aiFillPlan } from "./aiplan.js";
import { runDaily, waitBudget } from "./daily.js";
import { hasCoachAI } from "./ai.js";
import { UNDO_DAYS, canUndo, keepTimeOff, projectFitness } from "./season.js";
import { workoutById } from "./workouts.js";
import type { Plan, Week, Day } from "../types.js";

const redirect = (to: string) => new Response(null, { status: 303, headers: { location: to } });
const goalTitle = (plan: any) => goalName(plan.goal);

// Race countdown (event goals): days to go, where the plan is, when the taper starts, and fitness and form on race
// day if the plan is ridden as it stands (planned load from today on, CTL/ATL as Intervals.icu works them out).
export function raceOutlook(plan: any, today: string) {
  const g = plan.goal;
  if (g?.type !== "event" || !g.date || today > g.date) return null;
  const toGo = daysBetween(today, g.date);
  const cur = weekOf(plan, today);
  const taper = plan.weeks.find((w: any) => w.phase === "taper");
  const line = projectFitness(plan, today);
  const last = line?.[line.length - 1];
  const fit = line && last ? { ctlNow: line[0].ctl, ctl: last.ctl, form: last.ctl - last.atl } : null;
  return {
    toGo,
    weeks: Math.floor(toGo / 7),
    days: toGo % 7,
    cur,
    taper: taper && taper.start > today ? taper.start : null,
    fit,
  };
}
export const formWord = (f: number) =>
  f > 25 ? "very fresh" : f >= 5 ? "fresh, ready to race" : f >= -10 ? "about even" : "still tired";
// A change-log line for the Plan page, read on any later day: the row already names the day the change is about
// (l.date), so the text drops its own mention of that day, says "the ride" / "that day" instead of "today" /
// "today's ride", and any other date reads as "Wed 2 Dec" (never "yesterday", which went stale by the next morning).
export function changeText(l: { date?: string; at?: string; text?: string }): string {
  const d = l.date || l.at || "";
  let t = String(l.text || "");
  if (d) {
    t = t
      .replace(new RegExp(`\\s+on\\s+${d}\\b`, "g"), "")
      .replace(new RegExp(`^Changed ${d} from`), "Changed from")
      .replace(new RegExp(`^Made ${d} a strength day`), "Made it a strength day")
      .replace(new RegExp(`^(Made|Eased) ${d}\\b`), (_, v) => `${v} the ride`)
      .replace(new RegExp(`^${d} is a (riding|running) day again`), "A $1 day again")
      .replace(new RegExp(`\\bso ${d} is now\\b`), "so this day is now")
      .replace(new RegExp(`^Moved (.+) to ${d} \\(`), "Moved $1 here (");
  }
  t = t
    .replace(/^That (ride|run) /, "The $1 ")
    .replace(/\btoday's (ride|run)\b/g, "the $1")
    .replace(/^Today is a rest day instead of/, "Rest day instead of")
    .replace(/ is back on today:/, " is back:")
    .replace(/^(Back to .+?) today \(/, "$1 (")
    .replace(/\bthe plan from today on\b/, "the plan from then on")
    .replace(/\btoday\b/gi, (m) => (m[0] === "T" ? "That day" : "that day"))
    .replace(/\btomorrow\b/gi, (m) => (m[0] === "T" ? "The next day" : "the next day"))
    .replace(/\byesterday\b/gi, (m) => (m[0] === "T" ? "The day before" : "the day before"));
  t = plainDates(t);
  return t.charAt(0).toUpperCase() + t.slice(1);
}

// "Recent changes" on the Plan page: the newest few changes from the last two weeks, each with the day it is about.
function ChangeLog({ plan, today }: { plan: any; today: string }) {
  const log = (plan.log || []).filter((l: any) => (l.at || l.date || "") >= addDays(today, -14)).slice(0, 8);
  if (!log.length) return null;
  return (
    <Fold name="Recent changes" hint={log.length === 1 ? "1 change" : `${log.length} changes`}>
      <ul class="list changes">
        {log.map((l: any) => (
          <li>
            <span>{dayLabel(l.date || l.at)}</span>
            <div>{changeText(l)}</div>
          </li>
        ))}
      </ul>
    </Fold>
  );
}

// seen: what Intervals.icu has on a new rider (firststeps.tsx); riders who know their way around don't get it.
export function noPlanHome(
  base: string,
  athlete: any,
  ftp: number | null,
  noAccount = false,
  seen: Seen | null = null,
  top: Child = null,
) {
  const missing = !!seen && setupMissing(athlete, seen);
  return wattsPage(
    base,
    "Today",
    <>
      {noAccount ? <NeedOwner base={base} /> : null}
      {top}
      <h1>{athlete?.name ? `${seen ? "Welcome" : "Hi"}, ${athlete.name.split(" ")[0]}` : "Welcome"}</h1>
      {missing ? <SetupCard base={base} athlete={athlete} seen={seen!} /> : null}
      <p class="sub">{ftp && !seen ? `FTP ${ftp} W. ` : ""}How do you want to train? You can switch any time.</p>
      <StartChoices base={base} />
      <div class="card rowcard">
        <div class="cardfoot">
          <span>Or just look around the workout library.</span>
          <a class="btn ghost" href={`${base}/workouts`}>
            Browse
          </a>
        </div>
      </div>
      {seen && !missing ? (
        <ActRow
          title="Setup guide"
          sub="Connect more devices or add your keys, step by step"
          button="Open"
          href={`${base}/setup`}
        />
      ) : null}
    </>,
    { active: "" },
  );
}

// The whole plan as one graph: a bar per week, as tall as its load, in the colour of its phase, with the phases named
// underneath. Past weeks fade and this week is outlined; its label stands clear of the bars next to it.
function PlanBars({ plan, today }: { plan: any; today: string }) {
  const weeks: any[] = plan.weeks,
    n = weeks.length;
  const loads = weeks.map(weekLoad),
    max = Math.max(...loads, 1);
  const h = (i: number) => Math.max(3, Math.round((loads[i] / max) * 84));
  const cur = weeks.indexOf(weekOf(plan, today));
  const over = (from: number, to: number) => Math.max(...weeks.map((_, i) => (i >= from && i <= to ? h(i) : 0)));
  const groups: { phase: string; n: number }[] = [];
  for (const w of weeks) {
    const last = groups[groups.length - 1];
    if (last?.phase === w.phase) last.n++;
    else groups.push({ phase: w.phase, n: 1 });
  }
  return (
    <>
      <div
        class="planbars"
        role="img"
        aria-label={`Planned load of ${n} weeks: ${groups.map((g) => `${PHASES[g.phase].name} ${g.n}`).join(", ")}`}
      >
        {weeks.map((w, i) => (
          <i
            class={`ph-${w.phase}${i === cur ? " cur" : (cur >= 0 ? i < cur : today > plan.goal.date) ? " past" : ""}`}
            style={`height:${h(i)}%`}
            title={`Week ${w.n}${w.recovery ? " (recovery)" : ""}: ${loads[i]} TSS`}
          ></i>
        ))}
        {cur >= 0 ? (
          <span
            class="nowtag"
            style={`left:${(((cur + 0.5) / n) * 100).toFixed(1)}%;bottom:${h(cur)}%;height:calc(${over(cur - 1, cur + 1) - h(cur)}% + 26px)`}
          >
            Now
          </span>
        ) : null}
        {plan.goal.type === "event" && cur < n - 4 && today <= plan.goal.date ? (
          <span class="racetag" style={`bottom:calc(${over(n - 3, n - 1)}% + 6px)`}>
            Race
          </span>
        ) : null}
      </div>
      <div class="phnames" aria-hidden="true">
        {groups.map((g) => (
          <span class={`ph-${g.phase}`} style={`flex:${g.n}`}>
            {PHASES[g.phase].name}
          </span>
        ))}
      </div>
    </>
  );
}

/** The pencil's menu. now: the plan is running. */
export const planMenu = (now: boolean, run: boolean) => [
  ...(now
    ? [
        {
          name: "This week only",
          text: `Other ${run ? "running" : "riding"} time, just this week`,
          open: "/plan/thisweek",
        },
      ]
    : []),
  { name: "Your usual week", text: `Days and hours you normally ${run ? "run" : "ride"}`, open: "/plan/week" },
  { name: "Strength and mobility", text: "Your coach's days, or planned here", open: "/plan/strength" },
  { name: "New plan", text: "Start over with a new goal", open: "/plan/new" },
];
export const END_SURE =
  "This deletes the plan and its upcoming workouts from your Intervals.icu calendar. It can't be undone.";
export const dailyText = (plan: any) =>
  `Each morning (and after a check-in or a new ride) the plan adapts to how you are. ${
    plan.aiDaily
      ? "Now: the AI coach decides, from your readiness, check-in, recent rides and the coming week. Every change is checked against the training rules, and when the AI can't answer, the rules adapt instead."
      : "Now: the training rules decide, from your readiness score."
  }`;

// One row of the Plan list: status mark, day, what, its kind, and time · load.
const rowClass = (d: string, today: string, extra = "") =>
  [extra, d < today ? "past" : "", d === today ? "today" : ""].filter(Boolean).join(" ");

export function planPage({ base, ftp, thr = ftp, url, env }: any, plan: any, today: string) {
  const cur = weekOf(plan, today);
  const ai = !!env && hasCoachAI(env);
  const q = (k: string) => url?.searchParams.get(k);
  const aiFlash = AI_FLASH[q("ai")] ? " " + AI_FLASH[q("ai")] : "";
  const WeekRow = ({ w }: { w: any }) => {
    const Line = ({ x }: { x: PlanRow }) => (
      <li
        class={rowClass(
          x.date,
          today,
          {
            strength: "strength",
            mobility: "mobrow",
            rest: "restday",
            off: "restday",
            skipped: "restday st-skipped",
            ride: `st-${x.s?.status}`,
          }[x.kind],
        )}
      >
        {x.s ? <PlanMark s={x.s} /> : <span class="st">{x.done ? <OkMark /> : null}</span>}
        <span class="d">{x.kind === "mobility" ? "" : dayLabel(x.date)}</span>
        {x.kind === "rest" || x.kind === "off" ? (
          <span class="rn">
            <SportIcon s={x.sign} />
            {x.name}
          </span>
        ) : (
          <a class={x.kind === "skipped" ? "rn" : undefined} href={`${base}/day/${x.date}`}>
            <SportIcon s={x.sign} />
            {x.name}
          </a>
        )}
        <span class="r">{x.role}</span>
        {x.time ? (
          <span class="du">
            {x.time}
            {x.load != null ? <small> · {x.load} TSS</small> : null}
          </span>
        ) : (
          <span></span>
        )}
      </li>
    );
    const rows = weekRows(plan, w);
    return (
      <details class="wkrow">
        <summary>
          <i class={`dot ph-${w.phase}`}></i>
          <b>Week {w.n}</b>
          <span>
            {dayLabel(w.start, { day: "numeric", month: "short" })} · {w.recovery ? "Recovery" : PHASES[w.phase].name}
          </span>
          <em>
            {(plan.timeOff || []).some((o: any) => o.from <= addDays(w.start, 6) && o.to >= w.start) ? (
              "time off · "
            ) : w.days && w === cur ? (
              <>
                <a class="oneoff" href={`${base}/plan/thisweek`} title="Riding time changed for this week only">
                  this week only
                </a>
                {" · "}
              </>
            ) : w.days ? (
              "own hours · "
            ) : null}
            {longDur(weekTime(w))} · {weekLoad(w)} TSS
          </em>
        </summary>
        <ul class="sess">
          {w.sessions.length ? (
            rows.map((x) => <Line x={x} />)
          ) : (
            <>
              <li>
                <span class="st"></span>
                <span class="note">No {isRunGoal(plan.goal) ? "runs" : "rides"} this week.</span>
              </li>
              {rows.map((x) => (
                <Line x={x} />
              ))}
            </>
          )}
        </ul>
      </details>
    );
  };
  const run = isRunGoal(plan.goal),
    goal = plan.goal;
  const o = raceOutlook(plan, today);
  const toGo = daysBetween(today, goal.date);
  const at = cur ? plan.weeks.indexOf(cur) : today < plan.start ? -1 : plan.weeks.length;
  const next = plan.weeks.slice(at + 1, at + 5),
    later = plan.weeks.slice(at + 5),
    earlier = plan.weeks.slice(0, Math.max(0, at));
  const peak = plan.weeks.reduce((a: any, w: any) => (weekLoad(w) > weekLoad(a) ? w : a), plan.weeks[0]);
  const plural = (n: number) => `${n} ${n === 1 ? "week" : "weeks"}`;
  const used = [...new Set(plan.weeks.map((w: any) => w.phase))] as string[];
  return wattsPage(
    base,
    "Plan",
    <div class="tday">
      <div class="hero">
        <div>
          <p class="eyebrow">
            {dayLabel(goal.date, { weekday: "short", day: "numeric", month: "long", year: "numeric" })}
            {toGo > 0 ? ` · ${toGo} ${toGo === 1 ? "day" : "days"} to go` : toGo === 0 ? " · Today" : " · Finished"}
          </p>
          <h1>{goalTitle(plan)}</h1>
          <p class="lead">
            {cur
              ? `Week ${cur.n} of ${plan.weeks.length}, ${cur.recovery ? "a recovery week in " : "in "}${PHASES[cur.phase].name.toLowerCase()}.`
              : today < plan.start
                ? `Starts ${dayLabel(plan.start)}, ${plural(plan.weeks.length)}.`
                : `${plural(plan.weeks.length)}.`}
            {o?.fit ? ` ${run ? "Run" : "Ride"} it as it stands and you arrive ${formWord(o.fit.form)}.` : ""}
          </p>
        </div>
        <details class="planmenu">
          <summary class="btn ghost small iconbtn" aria-label="Change plan" title="Change plan">
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
              <path
                d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
            </svg>
          </summary>
          <div class="mlist">
            {planMenu(!!cur, run).map((x) => (
              <a href={base + x.open}>
                <b>{x.name}</b>
                <span>{x.text}</span>
              </a>
            ))}
          </div>
        </details>
        <script dangerouslySetInnerHTML={{ __html: MENU_JS }} />
      </div>
      {q("daily") ? (
        <div class="flash ok">
          {plan.aiDaily
            ? "The AI coach now makes the daily adjustments, starting with today."
            : "The training rules now make the daily adjustments."}
        </div>
      ) : null}
      <AvailabilityPrompt base={base} plan={plan} today={today} />
      {q("nextweek") ? <div class="flash ok">Next week updated. Your usual availability stays the same.</div> : null}
      {q("thisweek") ? (
        <div class="flash ok">
          {cur?.days
            ? "This week now uses the time you set for it. Your usual week stays the same."
            : "This week is back to your usual days."}
          {aiFlash}
        </div>
      ) : null}
      {q("applied") ? (
        <form method="post" action={`${base}/plan/whatif`} class="flash flashfoot">
          <span>
            Plan updated: <b>{plan.simUndo?.name || "your change is in"}</b>.
            {canUndo(plan, today) ? ` You can undo it for ${UNDO_DAYS} days.` : ""}
          </span>
          {canUndo(plan, today) ? (
            <button class="ghost small" type="submit" name="undo" value="1">
              Undo
            </button>
          ) : null}
        </form>
      ) : null}
      {q("undone") ? <div class="flash ok">Your plan is back as it was.</div> : null}
      {q("offgone") ? (
        <div class="flash ok">Time off cancelled. Those days are {run ? "running" : "riding"} days again.</div>
      ) : null}
      {q("gym") ? (
        <div class={q("gymlate") ? "flash err" : "flash ok"}>
          {q("gymlate")
            ? "Saved, but Intervals.icu couldn't be reached. Use Sync now in a moment."
            : "Strength and mobility saved. You'll find the sessions in the weeks below."}
        </div>
      ) : null}
      {q("week") ? (
        <div class="flash ok">Plan updated for your new week.{aiFlash}</div>
      ) : q("syncerr") ? (
        <div class="flash err">Plan updated, but Intervals.icu couldn't be reached. Use Sync now in a moment.</div>
      ) : null}
      <PlanBars plan={plan} today={today} />
      <HeroStats
        items={[
          o?.fit ? [`${Math.round(o.fit.ctlNow)} → ${Math.round(o.fit.ctl)}`, "Fitness by race day"] : null,
          o?.fit ? [`${o.fit.form >= 0 ? "+" : ""}${Math.round(o.fit.form)}`, "Race-day form"] : null,
          o?.taper ? [dayLabel(o.taper, { day: "numeric", month: "short" }), "Taper starts"] : null,
          o?.fit ? null : [weekLoad(peak), <>TSS in week {peak.n}, the biggest</>],
          o?.fit || o?.taper ? null : [next.length + later.length, "Weeks after this"],
        ]}
      />
      {today < goal.date ? (
        <ActRow
          title="What if…?"
          sub={`See what time off or other hours do to ${goal.type === "event" ? "race day" : "your fitness"}.`}
          button="Try it"
          label="Try a change to your season"
          href={`${base}/plan/whatif`}
        />
      ) : null}
      {cur ? (
        <>
          <ThisWeek plan={plan} week={cur} today={today} base={base} U={unitsOf(thr)} />
          <div class="wkrows">
            <WeekRow w={cur} />
          </div>
        </>
      ) : null}
      {next.length ? (
        <>
          <h2>Coming up</h2>
          <div class="wkrows">
            {next.map((w: any) => (
              <WeekRow w={w} />
            ))}
          </div>
        </>
      ) : null}
      {later.length ? (
        <Fold name="Later weeks" hint={plural(later.length)}>
          <div class="wkrows">
            {later.map((w: any) => (
              <WeekRow w={w} />
            ))}
          </div>
        </Fold>
      ) : null}
      {earlier.length ? (
        <Fold name="Earlier weeks" hint={plural(earlier.length)}>
          <div class="wkrows">
            {earlier.map((w: any) => (
              <WeekRow w={w} />
            ))}
          </div>
        </Fold>
      ) : null}
      <Fold name="About this plan" hint={plan.builder === "ai" ? "Built by the AI coach" : LEVELS[plan.level][0]}>
        {plan.builder === "ai" ? (
          <>
            {plan.aiSummary ? <p class="note mt-0">{plan.aiSummary}</p> : null}
            <AiMissed plan={plan} />
          </>
        ) : null}
        <p class="note mt-0">
          {dayLabel(plan.start)} to {dayLabel(goal.date)}, {plural(plan.weeks.length)},{" "}
          {LEVELS[plan.level][0].toLowerCase()}. Shorter bars between the others are recovery weeks (usually every 4th
          week; ask the coach to move one), so your body can absorb the work.
        </p>
        <ul class="phlegend">
          {used.map((p) => (
            <li>
              <i class={`dot ph-${p}`}></i>
              <span>
                <b>{PHASES[p].name}</b> {phaseAbout(p, goal)}
              </span>
            </li>
          ))}
        </ul>
      </Fold>
      <ChangeLog plan={plan} today={today} />
      {ai && !run ? (
        <Fold name="Daily adjustments" hint={plan.aiDaily ? "AI coach" : "Training rules"}>
          <p class="note mt-0">{dailyText(plan)}</p>
          <form
            method="post"
            action={`${base}/plan/daily`}
            data-busy={plan.aiDaily ? undefined : JSON.stringify(BUSY_DAILY)}
          >
            <input type="hidden" name="ai" value={plan.aiDaily ? "0" : "1"} />
            <button class="ghost small" type="submit">
              {plan.aiDaily ? "Use the training rules" : "Let the AI coach decide"}
            </button>
          </form>
        </Fold>
      ) : null}
      <ActRow
        title="Intervals.icu calendar"
        sub={plan.syncedThrough ? `Synced up to ${dayLabel(plan.syncedThrough)}.` : "Not on your calendar yet."}
        button="Sync now"
        action={`${base}/plan/sync`}
      />
      {/* Two taps: the row opens, the button inside ends the plan. */}
      <OpenRow title="End this plan" sub={`Completed ${run ? "runs" : "rides"} stay.`} button="End">
        <form method="post" action={`${base}/plan/end`} class="endplan">
          <p class="note mt-0">{END_SURE}</p>
          <button class="danger" type="submit">
            End the plan
          </button>
        </form>
      </OpenRow>
    </div>,
    { active: "/plan" },
  );
}

export const DAY_OPTIONS = [0, 30, 45, 60, 75, 90, 120, 150, 180, 240, 300];
export const DEFAULT_DAYS: Record<string, number> = { 2: 60, 3: 60, 5: 60, 6: 120, 7: 90 };
export const DEFAULT_STRENGTH = [1, 4];

// The riding-days and strength-days cards, shared by the goal form and "Change your week".
// The words for the sport sit in <span class="sn"> so the goal form can switch them between ride and run.
function WeekCards({
  prev,
  plan,
  sport = plan && isRunGoal(plan.goal) ? "run" : "ride",
}: {
  prev: any;
  plan: any;
  sport?: string;
}) {
  const N = ({ word }: { word: string }) => (
    <span class="sn" data-ride={word} data-run={word.replace("ride", "run")}>
      {sport === "run" ? word.replace("ride", "run") : word}
    </span>
  );
  const str = prev ? prev.getAll("strength").map(Number) : plan ? plan.strength || [] : DEFAULT_STRENGTH;
  return (
    <>
      <div class="card">
        <h2 class="first">
          When can you <N word="ride" />?
        </h2>
        <p class="note mt-0">The most time you have on each day. Pick at least 2 days.</p>
        <div class="days">
          {WEEKDAYS.map((name, i) => {
            const d = i + 1;
            const cur = Number(prev ? prev.get("day" + d) || 0 : plan ? plan.days[d] || 0 : DEFAULT_DAYS[d] || 0);
            return (
              <label class="dayopt">
                <span>{name}</span>
                <select name={`day${d}`}>
                  {DAY_OPTIONS.map((m) => (
                    <option value={m} selected={m === cur}>
                      {m ? longDur(m * 60) : "Rest"}
                    </option>
                  ))}
                </select>
              </label>
            );
          })}
        </div>
      </div>
      <div class="card">
        <h2 class="first">Strength training days</h2>
        <p class="note mt-0">
          No key <N word="ride" /> goes on them or the day after, and <N word="rides" /> on those days stay short and
          easy. You do your own or your coach's sessions, or let Watts Next plan them:{" "}
          {plan ? <a href="strength">choose for each day</a> : "you choose that on the Plan page afterwards"}.
        </p>
        <div class="chks">
          {WEEKDAYS.map((name, i) => (
            <label class="chk">
              <input type="checkbox" name="strength" value={i + 1} checked={str.includes(i + 1)} />
              <span>{name}</span>
            </label>
          ))}
        </div>
      </div>
    </>
  );
}

export const BUSY_RULES = [
  "Building your plan",
  "Laying out the phases and recovery weeks…",
  "Fitting workouts to your days…",
  "Sending the first two weeks to Intervals.icu…",
];
export const BUSY_AI = [
  "The AI coach is building your plan",
  "Laying out the phases and recovery weeks…",
  "Looking at your goal and riding days…",
  "Picking workouts from the library…",
  "Balancing hard and easy days…",
  "Keeping key rides away from strength days…",
  "Checking every week against the training rules…",
  "Sending the first two weeks to Intervals.icu…",
  "Almost there. AI answers can take up to a minute…",
];
export const BUSY_WEEK_AI = [
  "Updating your plan",
  "Rebuilding from today…",
  "The AI coach is picking workouts for your new week…",
  "Checking every week against the training rules…",
  "Updating your Intervals.icu calendar…",
];
export const BUSY_DAILY = [
  "The AI coach is reviewing today",
  "Reading your readiness and check-in…",
  "Looking at your recent rides…",
  "Checking the coming week…",
  "Checking changes against the training rules…",
];

export const BUSY_WEEK = ["Updating your plan", "Rebuilding from today…", "Updating your Intervals.icu calendar…"];

// Running goals have their own fields (rtype, rfocus), so switching sport keeps what you picked for each.
// The date is switched off while its goal isn't an event: a hidden date outside the limits would block the form.
// iOS's date picker lets you pick past max, so a date too far away is explained as soon as it's picked.
export const RUN_EVENT_HINT = "A plan to race day: base, build and race-specific weeks, then a taper.";
const GOAL_JS = `
(function () {
  var f = document.getElementById("goal"),
    d = document.getElementById("ed"),
    m = document.getElementById("edmax"),
    w = document.getElementById("edfar");
  function up() {
    var r = f.sport.value === "run",
      e = (r ? f.rtype.value : f.type.value) === "event",
      $ = function (i) {
        return document.getElementById(i);
      };
    $("ridegoal").hidden = r;
    $("rungoal").hidden = !r;
    $("metercard").hidden = r;
    $("ridefocus").hidden = r;
    $("runfocus").hidden = !r;
    $("event").hidden = !e;
    $("noevent").hidden = e;
    $("runrules").hidden = !r;
    if ($("builder")) $("builder").hidden = r;
    f.querySelectorAll(".sn").forEach(function (s) {
      s.textContent = s.dataset[r ? "run" : "ride"];
    });
    $("en").placeholder = $("en").dataset[r ? "run" : "ride"];
    d.disabled = !e;
  }
  function far() {
    var v = d.value,
      x = !!v && v > d.max;
    m.hidden = x;
    w.hidden = !x;
    if (!x) return;
    var o = new Date(v + "T12:00:00Z");
    o.setUTCDate(o.getUTCDate() - ((o.getUTCDay() + 6) % 7) - ${(MAX_WEEKS - 1) * 7});
    w.textContent = ${JSON.stringify(TOO_FAR)}.replace(
      "{opens}",
      o.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }),
    );
  }
  f.addEventListener("change", up);
  d.addEventListener("input", far);
  d.addEventListener("change", far);
  up();
  far();
})();
`;

const Radio = ({
  name,
  value,
  label,
  checked,
  hint = "",
}: {
  name: string;
  value: string;
  label: string;
  checked: boolean;
  hint?: string;
}) => (
  <label class="opt">
    <input type="radio" name={name} value={value} checked={checked} />
    <span>
      <b>{label}</b>
      {hint ? <small>{hint}</small> : null}
    </span>
  </label>
);

export function newPlanPage(
  base: string,
  today: string,
  err = "",
  prev: any = null,
  plan: any = null,
  ai = false,
  hist: History | null = null,
  athlete: any = null,
  starting = false,
  askWear: { now: Wears | null } | null = null,
) {
  const v = (k: string, d = "") => prev?.get(k) ?? d;
  const sport = prev ? (prev.get("sport") === "run" ? "run" : "ride") : plan && isRunGoal(plan.goal) ? "run" : "ride";
  const run = sport === "run";
  const type = prev?.get("type") || "event";
  const rtype = prev?.get("rtype") || "event";
  const isEvent = (run ? rtype : type) === "event";
  return wattsPage(
    base,
    "New plan",
    <>
      <h1>Set your goal</h1>
      <p class="sub">Your plan starts this week. You can change days and workouts later.</p>
      {err ? (
        <div class="flash err">{err}</div>
      ) : hist ? (
        <div class="flash ok">
          {historyLine(hist)} Your days, level and strength days below are filled in from that.
        </div>
      ) : null}
      <form
        method="post"
        action={`${base}/plan`}
        id="goal"
        data-busy={JSON.stringify(BUSY_RULES)}
        data-busy-ai={JSON.stringify(BUSY_AI)}
      >
        <div class="card">
          <h2 class="first">Cycling or running?</h2>
          <div class="opts two">
            <Radio name="sport" value="ride" label="Cycling" checked={!run} hint="Workouts in watts or heart rate." />
            <Radio
              name="sport"
              value="run"
              label="Running"
              checked={run}
              hint="Workouts in pace, from your threshold pace."
            />
          </div>
          <p class="note mb-0">One sport per plan. You can still put a single workout of the other sport on any day.</p>
        </div>
        <div class="card" id="metercard" hidden={run}>
          <MeterFields now={targetsOf(athlete, prev)} />
        </div>
        <div class="card">
          <KnownFields
            run={run}
            now={
              prev?.get("known") ||
              (!starting || (run ? athlete?.runPace || athlete?.myPace : athlete?.ftp) ? "test" : "new")
            }
          />
        </div>
        <WearCard ask={askWear} />
        <div class="card">
          <h2 class="first">What are you training for?</h2>
          <div class="opts" id="ridegoal" hidden={run}>
            {Object.entries(GOAL_TYPES).map(([k, l]) => (
              <Radio name="type" value={k} label={l} checked={type === k} hint={GOAL_HINTS[k] || ""} />
            ))}
          </div>
          <div class="opts" id="rungoal" hidden={!run}>
            {Object.entries(RUN_GOAL_TYPES).map(([k, l]) => (
              <Radio
                name="rtype"
                value={k}
                label={l}
                checked={rtype === k}
                hint={k === "event" ? RUN_EVENT_HINT : (RUN_GOAL_HINTS as Record<string, string>)[k] || ""}
              />
            ))}
          </div>
          <div id="event" class="evf" hidden={!isEvent}>
            <div class="row">
              <div class="grow">
                <label for="en">
                  <span class="sn" data-ride="Event" data-run="Race">
                    {run ? "Race" : "Event"}
                  </span>
                </label>
                <input
                  id="en"
                  name="name"
                  value={v("name")}
                  placeholder={run ? "e.g. Vilnius half marathon" : "e.g. Spring gran fondo"}
                  data-ride="e.g. Spring gran fondo"
                  data-run="e.g. Vilnius half marathon"
                  maxlength={80}
                />
              </div>
              <div>
                <label for="ed">Date</label>
                <input
                  id="ed"
                  type="date"
                  name="date"
                  value={v("date")}
                  min={firstEventDay(today)}
                  max={lastEventDay(today)}
                  disabled={!isEvent}
                  aria-describedby="edmax"
                />
              </div>
            </div>
            <p class="note" id="edmax">
              {maxPlanNote(today)}
            </p>
            <p class="note err" id="edfar" role="alert" hidden />
            <div id="ridefocus" hidden={run}>
              <label class="mt-3.5">Kind of event</label>
              <div class="opts">
                {Object.entries(FOCUS).map(([k, l]) => (
                  <Radio name="focus" value={k} label={l} checked={(prev?.get("focus") || "endurance") === k} />
                ))}
              </div>
            </div>
            <div id="runfocus" hidden={!run}>
              <label class="mt-3.5">Distance</label>
              <div class="opts">
                {Object.entries(RUN_FOCUS).map(([k, l]) => (
                  <Radio name="rfocus" value={k} label={l} checked={(prev?.get("rfocus") || "10k") === k} />
                ))}
              </div>
            </div>
          </div>
          <p class="note" id="noevent" hidden={isEvent}>
            A 12-week plan that ends with a test, so you can see the progress.
          </p>
        </div>
        <WeekCards prev={prev} plan={plan} sport={sport} />
        <div class="card">
          <h2 class="first">Your experience</h2>
          <div class="opts">
            {Object.entries(LEVELS).map(([k, l]) => (
              <Radio
                name="level"
                value={k}
                label={l[0]}
                checked={(prev?.get("level") || (starting ? "beginner" : "intermediate")) === k}
                hint={l[1]}
              />
            ))}
          </div>
        </div>
        {ai ? (
          <div class="card" id="builder" hidden={run}>
            <h2 class="first">Who builds the plan</h2>
            <div class="opts">
              <Radio
                name="builder"
                value="rules"
                label="Training rules"
                checked={(prev?.get("builder") || plan?.builder || "rules") !== "ai"}
                hint="A proven structure, built instantly."
              />
              <Radio
                name="builder"
                value="ai"
                label="AI coach"
                checked={(prev?.get("builder") || plan?.builder) === "ai"}
                hint="Picks every workout from the library for your goal, following the same rules. Each week is checked, and any week that breaks a rule keeps the rules' workouts. Takes up to a minute."
              />
            </div>
          </div>
        ) : null}
        <p class="note" id="runrules" hidden={!run}>
          Running plans are built by the training rules: at most two hard runs a week (one in the base phase and for
          beginners), most running easy, and a long run that grows a little each week.
        </p>
        <button type="submit" id="build">
          Build my plan
        </button>
      </form>
      <script dangerouslySetInnerHTML={{ __html: GOAL_JS }} />
    </>,
    { active: "/plan", status: err ? 400 : 200 },
  );
}

// ---- actions ----

// How the AI build went, for the page after: all weeks, some (the rest from the rules), or none.
const aiResult = (r: any) => (r.total ? `&ai=${r.weeks === r.total ? "all" : r.weeks ? "some" : "none"}` : "");
export const AI_FLASH: Record<string, string> = {
  all: "The AI coach picked every workout.",
  some: "The AI coach picked most workouts. A few weeks broke a training rule, so they use the rules' workouts.",
  none: "The AI coach couldn't build it this time, so this plan uses the training rules. Try again later from New plan.",
  limit:
    "You've used today's AI plan builds, so the training rules built this one. The AI coach can build one again tomorrow.",
};

// The Plan page's pencil menu closes on a tap outside it or on Escape.
const MENU_JS = `
(function () {
  var m = document.querySelector("details.planmenu");
  if (!m) return;
  document.addEventListener("click", function (e) {
    if (m.open && !m.contains(e.target)) m.open = false;
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") m.open = false;
  });
})();
`;

function AiMissed({ plan }: { plan: any }) {
  const out = [];
  for (const w of plan.weeks) {
    if (w.ai === false)
      out.push(
        `Week ${w.n} uses the rules' workouts${w.aiIssue ? ` (${w.aiIssue})` : ""}: the AI's picks broke a training rule twice.`,
      );
    else if (w.ai && w.aiFixed?.length) out.push(`Week ${w.n}: adjusted to fit the rules (${w.aiFixed.join("; ")}).`);
  }
  return out.length ? (
    <ul class="note aiweeks">
      {out.map((x) => (
        <li>{x}</li>
      ))}
    </ul>
  ) : null;
}

export async function createPlan(ctx: any, form: any, today: string) {
  const { env, base, owner, athlete } = ctx;
  const parsed: any = parseGoalForm(form, today);
  const ai = hasCoachAI(env);
  if (parsed.error)
    return newPlanPage(
      base,
      today,
      parsed.error,
      form,
      null,
      ai,
      null,
      athlete,
      false,
      form.get("wear") ? { now: wearsOf(form.get("wear")) } : null,
    );
  const old = await loadPlan(env);
  // A running plan keeps the ride setting as it is, for a ride put on a day by hand.
  const ride = isRunGoal(parsed.goal) ? null : rideByOf(form);
  if (ride) await setRideBy(env, ride);
  await saveWear(env, form);
  const rideBy = ride?.by || athlete?.rideBy || "power";
  if (rideBy === "hr") parsed.goal.hr = true;
  const plan: any = generatePlan(parsed, today);
  planRidesBy(plan, rideBy, athlete, ride ? !!ride.in : !!athlete?.meterIn);
  // Rides already set to indoors, outdoors, watts or heart rate stay so.
  const at = Object.entries(old?.rideAt || {}).filter(([d]) => d >= today);
  if (at.length && (ride ? ride.meter : athlete?.hasMeter !== false)) plan.rideAt = Object.fromEntries(at);
  plan.ftpStart = athlete?.ftp || null;
  if (old) plan.past = pastRides(old, today); // so a ride debrief can still look back past a new plan
  carryGym(plan, old, today);
  carryAuto(plan, old);
  if (owner) await focusNewPlan(plan, owner, athlete, today, old);
  let aiNote = "";
  // Riders other than the owner have a few AI-built plans a day; past that the training rules build it.
  // Running plans are built by the rules for now (the AI coach's prompts know cycling).
  const wantAi = ai && form.get("builder") === "ai" && !isRunGoal(parsed.goal);
  const aiOk = wantAi && (!ctx.aiAllowed || (await ctx.aiAllowed("plan")));
  if (wantAi && !aiOk) aiNote = "&ai=limit";
  if (aiOk) {
    aiNote = aiResult(await aiFillPlan(env, plan, today, athlete));
    plan.aiDaily = true;
  }
  // The first weeks, for how well the rider knows their numbers: a test, and for someone new easy workouts before it.
  const how = howOf(form);
  if (how !== "skip") {
    plan.intro = { how, at: today };
    planNumbers(plan, { ...athlete, rideBy, meterIn: ride ? !!ride.in : athlete?.meterIn });
    placeStart(plan, today);
  }
  if (how === "new") await startLearning(env, today).catch(() => null);
  let syncErr = false;
  if (owner) {
    try {
      // Upcoming days the new plan doesn't use lose the old plan's workout; the rest are replaced by the sync.
      if (old)
        carryEvents(
          allSessions(old).filter((s) => s.date >= today),
          plan,
        );
      await syncPlan(owner.cred, plan, today);
    } catch {
      syncErr = true;
    }
  }
  await savePlan(env, plan);
  return redirect(`${base}/?${syncErr ? "syncerr=1" : "made=1"}${aiNote}`);
}

export async function syncNow({ env, base, owner }: any, today: any) {
  const plan = await loadPlan(env);
  if (!plan || !owner) return redirect(base + "/");
  try {
    await syncPlan(owner.cred, plan, today, { all: true });
  } catch {
    return redirect(base + "/?syncerr=1");
  }
  await savePlan(env, plan);
  return redirect(base + "/?synced=1");
}

export async function endPlan({ env, base, owner }: any, today: any) {
  const plan = await loadPlan(env);
  const left =
    plan && owner
      ? await removeFutureEvents(
          owner.cred,
          plan,
          today,
          new Set(),
          gymAhead(plan, today)
            .map((x) => x.e.ev)
            .filter((id) => id != null),
        )
      : [];
  if (left.length)
    await report(
      env,
      "Taking an ended plan off the calendar",
      `Intervals.icu didn't delete ${left.length} of its workouts.`,
    );
  await deletePlanRecord(env);
  return redirect(base + "/");
}

export function weekPage(base: string, plan: any, err = "", prev: any = null) {
  return wattsPage(
    base,
    "Change your usual week",
    <>
      <a class="back" href={`${base}/plan`}>
        ← Plan
      </a>
      <h1>Change your usual week</h1>
      <p class="sub">
        Your plan is rebuilt from today with the same goal and phases. Past {isRunGoal(plan.goal) ? "runs" : "rides"}{" "}
        stay as they are. This also replaces a change you made for this week only.
      </p>
      {err ? <div class="flash err">{err}</div> : null}
      <form
        method="post"
        action={`${base}/plan/week`}
        id="goal"
        data-busy={JSON.stringify(plan.builder === "ai" ? BUSY_WEEK_AI : BUSY_WEEK)}
      >
        <WeekCards prev={prev} plan={plan} />
        <button type="submit">Update my plan</button>
      </form>
    </>,
    { active: "/plan", status: err ? 400 : 200 },
  );
}

export async function setAiDaily({ env, base, owner, athlete }: any, form: any, today: string) {
  const plan = await loadPlan(env);
  if (!plan) return redirect(base + "/plan/new");
  plan.aiDaily = form.get("ai") === "1" && hasCoachAI(env) && !isRunGoal(plan.goal);
  await savePlan(env, plan);
  // Re-run today's review with the new choice.
  if (owner) await runDaily(env, owner, today, { force: true, athlete, budgetMs: waitBudget(env) }).catch(() => null);
  return redirect(`${base}/plan?daily=1`);
}

export async function changeWeek({ env, base, owner, athlete }: any, form: any, today: Day) {
  const plan = await loadPlan(env);
  if (!plan) return redirect(base + "/plan/new");
  const wk: any = parseDaysForm(form);
  if (wk.error) return weekPage(base, plan, wk.error, form);
  const before = allSessions(plan).filter((s) => s.date >= today && s.eventId != null);
  replanFuture(plan, wk, today);
  keepTimeOff(plan, today);
  delete plan.simUndo; // it knows the old usual week
  let aiNote = "";
  if (plan.builder === "ai" && hasCoachAI(env)) aiNote = aiResult(await aiFillPlan(env, plan, today, athlete));
  // Days that no longer have a ride lose their calendar workout; the rest are re-sent.
  carryEvents(before, plan);
  let err = false;
  if (owner) {
    try {
      await syncPlan(owner.cred, plan, today, { all: true });
    } catch {
      err = true;
    }
  }
  logChanges(
    plan,
    [
      {
        date: today,
        kind: "week",
        text: `Updated your ${isRunGoal(plan.goal) ? "running" : "riding"} and strength days; the plan from today on was rebuilt.`,
      },
    ],
    today,
  );
  await savePlan(env, plan);
  return redirect(`${base}/plan?${err ? "syncerr=1" : "week=1"}${aiNote}`);
}

// ---- this week only ----

export const BUSY_THIS_WEEK = [
  "Updating this week",
  "Fitting the week to your time…",
  "Keeping key rides away from strength days…",
  "Updating your Intervals.icu calendar…",
];
export const BUSY_THIS_WEEK_AI = [
  "Updating this week",
  "The AI coach is fitting this week to your time…",
  "Checking the week against the training rules…",
  "Updating your Intervals.icu calendar…",
];

// One-off riding time for the current week: the rest of this week is re-planned, your usual week stays.
export function thisWeekPage(base: string, plan: any, today: string, err = "", prev: any = null, next = false) {
  const wk = weekOf(plan, next ? nextMonday(today) : today);
  const title = next ? "Next week only" : "This week only";
  const days = daysOfWeek(plan, wk!);
  const ride = isRunGoal(plan.goal) ? "run" : "ride";
  const busy = JSON.stringify(plan.builder === "ai" ? BUSY_THIS_WEEK_AI : BUSY_THIS_WEEK);
  return wattsPage(
    base,
    title,
    <>
      <a class="back" href={`${base}/plan`}>
        ← Plan
      </a>
      <h1>{title}</h1>
      <p class="sub">
        Week {wk!.n}, {dayLabel(wk!.start, { day: "numeric", month: "short" })} to{" "}
        {dayLabel(addDays(wk!.start, 6), { day: "numeric", month: "short" })}.{" "}
        {next ? (
          "Set your available time each day. Review the coach’s proposal before updating your plan. Strength days stay the same."
        ) : (
          <>
            Set the time you have on each day left this week, or "No {ride}" for days you can't {ride}. The rest of this
            week is re-planned. Your usual week, strength days and {ride}s you've done stay as they are.
          </>
        )}
      </p>
      {err ? <div class="flash err">{err}</div> : null}
      <form
        method="post"
        action={base + (next ? "/plan/nextweek" : "/plan/thisweek")}
        id="goal"
        data-busy={next ? JSON.stringify(["Preparing next week", "Fitting workouts to your availability…"]) : busy}
      >
        {next ? <input type="hidden" name="start" value={wk!.start} /> : null}
        <div class="card">
          <h2 class="first">Your time {next ? "next" : "this"} week</h2>
          <div class="days">
            {WEEKDAYS.map((name, i) => {
              const d = i + 1,
                date = addDays(wk!.start, i);
              const cur = Number(prev ? prev.get("day" + d) || 0 : days[d] || 0);
              const usual = Number(plan.days[d] || 0);
              const label = (
                <span>
                  {name} {dayLabel(date, { day: "numeric" })}
                  {isStrengthDay(plan, date) ? <small>Strength</small> : null}
                </span>
              );
              if (date < today || date < plan.start)
                return (
                  <label class="dayopt past">
                    {label}
                    <select disabled>
                      <option>{days[d] ? longDur(days[d] * 60) : "Rest"}</option>
                    </select>
                  </label>
                );
              return (
                <label class="dayopt">
                  {label}
                  <select name={`day${d}`}>
                    {(DAY_OPTIONS.includes(cur) ? DAY_OPTIONS : [...DAY_OPTIONS, cur]).map((m) => (
                      <option value={m} selected={m === cur}>
                        {m ? longDur(m * 60) : "No " + ride}
                        {m === usual ? " (usual)" : ""}
                      </option>
                    ))}
                  </select>
                </label>
              );
            })}
          </div>
        </div>
        <button type="submit">{next ? "Review next week" : "Update this week"}</button>
      </form>
      {next ? (
        <KeepWeek base={base} start={wk!.start} />
      ) : wk!.days ? (
        <form method="post" action={`${base}/plan/thisweek`} data-busy={busy} class="mt-3">
          <input type="hidden" name="reset" value="1" />
          <button class="ghost" type="submit">
            Back to my usual week
          </button>
        </form>
      ) : null}
    </>,
    { active: "/plan", status: err ? 400 : 200 },
  );
}

export async function changeThisWeek({ env, base, owner, athlete }: any, form: any, today: Day) {
  const plan = await loadPlan(env);
  if (!plan) return redirect(base + "/plan/new");
  const wk = weekOf(plan, today);
  if (!wk) return redirect(base + "/plan");
  const old = daysOfWeek(plan, wk);
  const days: Record<string, any> = {};
  for (let d = 1; d <= 7; d++) {
    const date = addDays(wk.start, d - 1);
    const m = form.get("reset")
      ? Number(plan.days[d] || 0)
      : date < today
        ? Number(old[d] || 0)
        : Number(form.get("day" + d) || 0);
    if (!Number.isFinite(m) || (m && (m < 30 || m > 360)))
      return thisWeekPage(base, plan, today, "Pick a time from the list for each day.", form);
    if (m) days[d] = Math.round(m);
  }
  const before = wk.sessions.filter((s) => s.date >= today && s.eventId != null && s.status === "planned");
  rebuildWeek(plan, wk, days, today);
  let aiNote = "";
  if (plan.builder === "ai" && hasCoachAI(env))
    aiNote = aiResult(await aiFillPlan(env, plan, today, athlete, { only: wk.n }));
  const err = await sendWeek(owner, plan, before, today);
  logChanges(
    plan,
    [
      {
        date: today,
        kind: "week",
        text: wk.days
          ? `Changed your ${isRunGoal(plan.goal) ? "running" : "riding"} time for this week only; the rest of this week was re-planned.`
          : `This week is back to your usual ${isRunGoal(plan.goal) ? "running" : "riding"} days.`,
      },
    ],
    today,
  );
  await savePlan(env, plan);
  return redirect(`${base}/plan?${err ? "syncerr=1" : "thisweek=1"}${aiNote}`);
}

async function sendWeek(owner: any, plan: Plan, before: Week["sessions"], today: Day) {
  // Days that no longer have a ride lose their calendar workout; the new rides are sent.
  carryEvents(before, plan);
  let err = false;
  if (owner) {
    try {
      await syncPlan(owner.cred, plan, today);
    } catch {
      err = true;
    }
  }
  return err;
}

function KeepWeek({ base, start }: { base: string; start: Day }) {
  return (
    <form method="post" action={base + "/plan/nextweek"} class="mt-3">
      <input type="hidden" name="start" value={start} />
      <input type="hidden" name="keep" value="1" />
      <button class="ghost small" type="submit">
        Leave unchanged
      </button>
    </form>
  );
}

export function AvailabilityPrompt({ base, plan, today }: { base: string; plan: Plan; today: Day }) {
  const start = nextMonday(today);
  if (!availabilityDue(plan, today)) return null;
  return (
    <section class="fsteps news" aria-labelledby="availability-heading">
      <p class="eyebrow">Week of {dayLabel(start, { day: "numeric", month: "short" })}</p>
      <h2 id="availability-heading">Has your availability changed for next week?</h2>
      <p>Your coach can adjust next week’s workouts. You’ll review the changes before they take effect.</p>
      <form method="post" action={base + "/plan/nextweek"}>
        <input type="hidden" name="start" value={start} />
        <input type="hidden" name="keep" value="1" />
        <a class="btn small" href={base + "/plan/nextweek"}>
          Update availability
        </a>
        <button class="ghost small" type="submit">
          Leave unchanged
        </button>
      </form>
    </section>
  );
}

export async function nextWeekPage(
  { env, base, owner, athlete }: any,
  today: Day,
  form: FormData | null,
  preview?: (id: string, lines: string[]) => Response,
) {
  const plan = await loadPlan(env);
  const start = nextMonday(today);
  const wk = plan && weekOf(plan, start);
  if (!plan || !wk || (form && form.get("start") !== start)) return redirect(base + "/plan");
  if (!form) return thisWeekPage(base, plan, today, "", null, true);
  const error = (msg: string) => thisWeekPage(base, plan, today, msg, null, true);
  const old = daysOfWeek(plan, wk);
  // Bind the proposal to the schedule it replaces, including calendar event IDs.
  const source = JSON.stringify([wk, old, plan.goal, plan.strength, plan.level, plan.focus]);
  if (form.has("confirm")) {
    const draft = plan.availabilityDraft;
    if (!draft || draft.id !== form.get("confirm") || draft.source !== source || draft.week.start !== start)
      return error("This preview expired. Review next week again.");
    const before = wk.sessions.filter((s) => s.eventId != null && s.status === "planned");
    plan.weeks[plan.weeks.indexOf(wk)] = draft.week;
    delete plan.availabilityDraft;
    plan.availabilityChecked = start;
    const err = await sendWeek(owner, plan, before, today);
    logChanges(
      plan,
      [{ date: today, kind: "week", text: "Updated availability and workouts for the week of " + start + "." }],
      today,
    );
    await savePlan(env, plan);
    return redirect(base + "/plan?" + (err ? "syncerr=1" : "nextweek=1"));
  }
  const days: Record<string, number> = {};
  let changed = false;
  if (!form.has("keep")) {
    for (let d = 1; d <= 7; d++) {
      const raw = form.get("day" + d);
      const m = Number(raw);
      if (!raw || !Number.isInteger(m) || (m !== 0 && (m < 30 || m > 360))) return error("Pick a time for each day.");
      days[d] = m;
      if (m !== Number(old[d] || 0)) changed = true;
    }
  }
  if (!changed) {
    plan.availabilityChecked = start;
    delete plan.availabilityDraft;
    await savePlan(env, plan);
    return redirect(base + "/plan");
  }

  const copy = structuredClone(plan);
  const proposed = weekOf(copy, start)!;
  rebuildWeek(copy, proposed, days, start);
  if (copy.builder === "ai" && hasCoachAI(env)) await aiFillPlan(env, copy, start, athlete, { only: proposed.n });
  const id = crypto.randomUUID();
  plan.availabilityDraft = { id, source, week: proposed };
  await savePlan(env, plan);
  const lines = WEEKDAYS.map((name, i) => {
    const date = addDays(start, i);
    const sessions = proposed.sessions.filter((s) => s.date === date && s.status === "planned");
    const workouts = sessions.map((s) => workoutById(s.workoutId)).filter(Boolean);
    return (
      name +
      " " +
      dayLabel(date, { day: "numeric" }) +
      " · " +
      (workouts.map((w) => w.name + " (" + longDur(w.duration) + ")").join(", ") ||
        (isRunGoal(plan.goal) ? "No run" : "No ride")) +
      (isStrengthDay(plan, date) ? " · Strength" : "")
    );
  });
  if (preview) return preview(id, lines);
  return wattsPage(
    base,
    "Review next week",
    <>
      <h1>Review next week</h1>
      <p class="sub">
        Your coach’s proposal for the week of {dayLabel(start)}. Your plan and calendar stay as they are until you
        confirm.
      </p>
      <div class="card">
        {lines.map((line) => (
          <p>{line}</p>
        ))}
      </div>
      <form method="post" action={base + "/plan/nextweek"}>
        <input type="hidden" name="start" value={start} />
        <input type="hidden" name="confirm" value={id} />
        <button type="submit">Confirm next week</button>
      </form>
      <KeepWeek base={base} start={start} />
      <a class="back" href={base + "/plan/nextweek"}>
        Edit availability
      </a>
    </>,
    { active: "/plan" },
  );
}
