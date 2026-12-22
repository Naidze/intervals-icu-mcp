// A day in the plan (move, swap, shorten, skip) and the Progress page.

import { intervals } from "../intervals/api.js";
import { addDays } from "../util.js";
import { chooseMain, isRun, sessionsOn, isStrengthSkipped, isWeeklyStrength, logChanges, rematchRide, unmatchRide } from "./adapt.js";
import { Hover, PowerGraph, StepRows, ZoneLegend, longDur, summaryLine } from "./graph.js";
import type { Child } from "./jsx.js";
import { ActionList, trainPage, type Action } from "./layout.js";
import { alternatives, makeStrength, moveSession, moveTargets, sessionAt, setWorkout, skipSession, skipStrength, undoStrength, unskipSession, unskipStrength } from "./manage.js";
import { allSessions, isFocused, weekLoad, weekOf } from "./plan.js";
import { dayLabel as dayLabelJs } from "./planpages.js";
const dayLabel = dayLabelJs as (day: string, opts?: Intl.DateTimeFormatOptions) => string;
import { loadPlan, savePlan, syncPlan } from "./sync.js";
import { SPORTS, fmtPace, paceAt, sportOf, unitsOf } from "./sport.js";
import { workoutById } from "./workouts.js";
import { WeightCard } from "./weight.js";
import { TrainingStatus } from "./readypage.js";
import { YearRow } from "./year.js";
import { ProfileRow } from "./profilepage.js";
import { ABILITY } from "./profile.js";
import { debriefPins } from "./debriefcard.js";
import { FuelNote, DoneWorkout, LiftCards, TssTip, ShareFoot, UnmatchButton } from "./cards.js";

const redirect = (to: string) => new Response(null, { status: 303, headers: { location: to } });
// "8 steps": every step you'd ride, a repeat block's steps counted once per repeat.
const stepTotal = (list: any[]): number => list.reduce((n, x) => n + (x.reps ? x.reps * stepTotal(x.steps || []) : 1), 0);
const stepCount = (list: any[]) => {
  const n = stepTotal(list || []);
  return `${n} step${n === 1 ? "" : "s"}`;
};
const STATUS = { planned: "Planned", done: "Done", missed: "Missed", skipped: "Skipped" };

function AltList({ base, date, title, list, thr, id }: { base: string; date: string; title: string; list: any[]; thr: any; id?: string }) {
  if (!list.length) return null;
  const U = unitsOf(thr);
  return (
    <>
      <h3 class="alt" id={id}>
        {title}
      </h3>
      <div class="alts">
        {list.map((w) => (
          <form method="post" action={`${base}/day/${date}`}>
            <input type="hidden" name="action" value="set" />
            <input type="hidden" name="workout" value={w.id} />
            <button type="submit" class="altbtn">
              <b>{w.name}</b>
              <span>
                {longDur(w.duration)} · {w.tss} TSS · level {w.level}
              </span>
              <PowerGraph steps={w.steps} units={U(w)} compact />
            </button>
          </form>
        ))}
      </div>
    </>
  );
}

// A run on the day (runs aren't planned; they come from your activities), for older days kept without a run card.
function RunLine({ plan, date }: { plan: any; date: string }) {
  const r = plan.runs?.[date];
  if (!r || sessionsOn(plan, date).some((x) => x.kind === "run")) return null; // its card says it
  return (
    <p class="runline">
      Run: {longDur(r.time)}
      {r.load ? `, load ${r.load}` : ""}. Runs count toward your fatigue, and a hard or long one eases the next day's key ride.
    </p>
  );
}

export function dayPage({ base, ftp, thr = ftp, url, trace = null, liftTrace = null, te = null, debrief = null }: any, plan: any, date: string, today: string) {
  const U = unitsOf(thr);
  const s = sessionAt(plan, date);
  const msg = url.searchParams.get("msg");
  const err = url.searchParams.get("err");
  const head = (
    <>
      <a class="back" href={`${base}/`}>
        ← Today
      </a>
      {err ? <div class="flash err">{err}</div> : msg ? <div class="flash ok">{msg}</div> : null}
      <h1>{dayLabel(date, { weekday: "long", day: "numeric", month: "long" })}</h1>
    </>
  );
  // The day's finished sessions that weren't the plan (strength, runs, extra rides...) go below the planned one.
  const extras = (
    <>
      <LiftCards plan={plan} date={date} traces={liftTrace} base={base} te={te} />
      <RunLine plan={plan} date={date} />
    </>
  );
  const editable = date >= today && weekOf(plan, date);
  // Today's own day page belongs to Today; any other day to Plan.
  const page = (title: string, body: Child) => trainPage(base, title, <>{head}{body}</>, { active: date === today ? "" : "/plan" });
  const others = (items: (Action | false | null)[]) => (
    <>
      <h2>Other options</h2>
      <ActionList items={items} />
    </>
  );

  const oneOff = plan.strengthDates?.[date];
  if (oneOff) {
    const was = oneOff.ride && workoutById(oneOff.ride.workoutId);
    return page(
      "Strength day",
      <>
        <p class="sub">Strength day: your strength session{was ? ` instead of ${was.name}` : ""}. No hard ride today or tomorrow.</p>
        {extras}
        {editable
          ? others([{ action: `${base}/day/${date}`, fields: { action: "unstrength" }, title: <>Make it a riding day again</>, sub: was ? <>{was.name} comes back.</> : <>It stops being a strength day.</> }])
          : null}
      </>
    );
  }
  const weekly = isWeeklyStrength(plan, date);
  const skippedLift = isStrengthSkipped(plan, date);
  // A weekly strength day can be skipped this once (and put back); any other day can become a strength day.
  const strengthAction: Action | false = !!editable && (
    weekly
      ? { action: `${base}/day/${date}`, fields: { action: "skipstrength" }, title: <>Skip strength this time</>, sub: <>Only this day becomes a normal day. Your weekly strength days stay.</> }
      : skippedLift
        ? { action: `${base}/day/${date}`, fields: { action: "unskipstrength" }, title: <>Make it a strength day again</>, sub: <>No hard ride the next day.</> }
        : {
            action: `${base}/day/${date}`,
            fields: { action: "strength" },
            title: <>Make this a strength day</>,
            sub: <>{s ? "The ride comes off your calendar. " : ""}No hard ride the next day.</>,
          }
  );

  if (!s) {
    return page(
      weekly ? "Strength day" : "Rest day",
      <>
        <p class="sub">
          {weekly ? "Strength day (one of your weekly strength days)." : plan.runs?.[date] ? "No ride planned." : skippedLift ? "Rest day. You skipped strength this time." : "Rest day."}
        </p>
        {extras}
        {editable ? (
          <div class="card rowcard">
            <div class="cardfoot">
              <span>Want to ride{weekly ? " anyway" : ""}? Pick any workout in the library and use “Put on my plan”.</span>
              <a class="btn ghost small" href={`${base}/workouts?for=${date}`}>
                Pick a workout
              </a>
            </div>
          </div>
        ) : null}
        {strengthAction ? others([strengthAction]) : null}
      </>
    );
  }
  const w = workoutById(s.workoutId);
  const card = (
    <>
      <div class="card">
        <div class="ghead">
          <h2>
            <a href={`${base}/workouts/${w.id}`}>{w.name}</a>
          </h2>
          <span>
            {summaryLine(w, U(w))} · {w.tss} TSS
            <TssTip />
          </span>
        </div>
        <div class="tag">
          {STATUS[s.status]}
          {s.adapted ? " · adjusted" : ""}
        </div>
        <PowerGraph steps={w.steps} units={U(w)} ride={s.status === "done" ? trace : null} pins={debriefPins(debrief)} />
        <ZoneLegend steps={w.steps} units={U(w)} />
        {s.status === "done" ? <DoneWorkout base={base} debrief={debrief} s={s} trace={trace} te={te} w={w} cards={sessionsOn(plan, s.date).some((x) => x.kind === "ride")} /> : null}
        <p class="note text-[15px] text-ink">{w.about}</p>
        {isFocused(s) && ABILITY[plan.focus?.id] ? (
          <p class="note">
            This one trains your weak spot, {ABILITY[plan.focus.id].about}. It took the place of {workoutById(s.focus.from)?.name || "another key ride"}. <a href={`${base}/profile`}>Rider profile</a>
          </p>
        ) : null}
        {s.status === "planned" ? <FuelNote w={w} /> : null}
        {s.original && s.original !== s.workoutId && !(s.status === "planned" && date >= today) ? <p class="note">Originally {workoutById(s.original).name}.</p> : null}
        {/* The steps fold away: closed once the workout is done (the result panel is what matters then), open before. */}
        <details class="stepsx" open={s.status !== "done"}>
          <summary>
            <span>Workout steps</span>
            <em>{stepCount(w.steps)}</em>
          </summary>
          <StepRows steps={w.steps} units={U(w)} />
        </details>
        {s.original && s.original !== s.workoutId && s.status === "planned" && date >= today ? (
          // Adjusted (readiness, coach, a swap): one tap puts the planned workout back, as on Today.
          <form method="post" action={`${base}/day/${date}`} class="cardfoot">
            <input type="hidden" name="action" value="set" />
            <input type="hidden" name="workout" value={s.original} />
            <span>
              Originally <b>{workoutById(s.original).name}</b>.
            </span>
            <button class="ghost small" type="submit">Bring back</button>
          </form>
        ) : null}
        {s.status === "done" && s.actual ? <ShareFoot base={base} date={date} run={w?.sport === "run"} /> : null}
        {s.status === "done" && s.actual?.ids?.length ? <UnmatchButton base={base} date={date} /> : null}
      </div>
      {extras}
    </>
  );

  if (!editable || (s.status !== "planned" && s.status !== "skipped")) return page(w.name, card);
  if (s.status === "skipped") {
    return page(
      w.name,
      <>
        {card}
        {others([{ action: `${base}/day/${date}`, fields: { action: "unskip" }, title: <>Bring it back</>, sub: <>It goes back on your Intervals.icu calendar.</> }])}
      </>
    );
  }
  const alt = alternatives(s);
  const noun = SPORTS[sportOf(w)].noun;
  const targets = moveTargets(plan, date, today);
  return page(
    w.name,
    <>
      {card}
      <h2 id="move">Change this {noun}</h2>
      {/* Today's Change button and the Plan page jump here (#move = the section heading, #swap, #shorter). */}
      <div class="card" id="swap">
        {alt.shorter.length ? null : <span id="shorter"></span>}
        {/* The way out of the suggestions comes first, so it's seen before the long list (same row style as card footers). */}
        <div class="cardhead">
          <span>None of these? Pick any workout from the library.</span>
          <a class="btn ghost small" href={`${base}/workouts?for=${date}`}>
            Browse library
          </a>
        </div>
        <AltList base={base} date={date} title="Similar" list={alt.similar} thr={thr} />
        <AltList base={base} date={date} title="Shorter" list={alt.shorter} thr={thr} id="shorter" />
        <AltList base={base} date={date} title="Easier" list={alt.easier} thr={thr} />
        <AltList base={base} date={date} title="Harder" list={alt.harder} thr={thr} />
        <AltList base={base} date={date} title={`Easy ${noun} instead`} list={alt.easy} thr={thr} />
      </div>
      {/* Moving the day comes after the swap picks: swapping is the more common change. */}
      <form class="card row mt-3" method="post" action={`${base}/day/${date}`}>
        <input type="hidden" name="action" value="move" />
        <div class="grow">
          <label for="to">Move to</label>
          <select id="to" name="to">
            {targets.map((t) => (
              <option value={t.date}>
                {dayLabel(t.date)}
                {t.other ? ` (swap with ${workoutById(t.other.workoutId).name})` : " (rest day)"}
              </option>
            ))}
          </select>
        </div>
        <button type="submit">Move</button>
      </form>
      {others([
        { action: `${base}/day/${date}`, fields: { action: "skip" }, title: <>Skip this {noun}</>, sub: <>It's removed from your Intervals.icu calendar.</>, danger: true },
        strengthAction,
      ])}
    </>
  );
}

export async function dayAction({ env, base, owner }: any, date: string, form: any, today: string) {
  const plan = await loadPlan(env);
  if (!plan) return redirect(base + "/plan/new");
  const action = String(form.get("action") || "");
  // Which of the day's sessions is the main (strength) one: nothing goes to Intervals.icu.
  if (action === "mainlift") {
    const r = chooseMain(plan, date, String(form.get("id") || ""));
    if (r.error) return redirect(`${base}/day/${date}?err=${encodeURIComponent(r.error)}`);
    await savePlan(env, plan);
    return redirect(form.get("back") === "today" ? `${base}/?mained=1` : `${base}/day/${date}?msg=${encodeURIComponent(r.text!)}`);
  }
  // A ride taken off the day's workout, or let back on: the next ride check (at once) does the rest.
  if (action === "unmatch" || action === "rematch") {
    const r = action === "unmatch" ? unmatchRide(plan, date, today) : rematchRide(plan, date, String(form.get("id") || ""), today);
    if (r.error) return redirect(`${base}/day/${date}?err=${encodeURIComponent(r.error)}`);
    logChanges(plan, [{ date, kind: "manual", text: r.text }], today);
    await savePlan(env, plan);
    return redirect(form.get("back") === "today" ? `${base}/` : `${base}/day/${date}?msg=${encodeURIComponent(r.text || "")}`);
  }
  let res: any;
  let back = date;
  if (action === "move") {
    const to = String(form.get("to") || "");
    res = moveSession(plan, date, to, today);
    if (!res.error) back = to;
  } else if (action === "set") {
    res = setWorkout(plan, date, String(form.get("workout") || ""), today);
    // Today's "Go longer" after a Great check-in: the reason shows in Today's "Adjusted from" note.
    if (!res.error && form.get("why") === "great") res.text += " Made longer because you feel great.";
  }
  else if (action === "skip") res = skipSession(plan, date, today);
  else if (action === "unskip") res = unskipSession(plan, date, today);
  else if (action === "strength") res = makeStrength(plan, date, today);
  else if (action === "unstrength") res = undoStrength(plan, date, today);
  else if (action === "skipstrength") res = skipStrength(plan, date, today);
  else if (action === "unskipstrength") res = unskipStrength(plan, date, today);
  else res = { error: "Unknown action." };
  if (res.error) return redirect(`${base}/day/${date}?err=${encodeURIComponent(res.error)}`);
  logChanges(plan, [{ date: back, kind: "manual", text: res.text }, ...(res.changes || [])], today);
  let note = [res.text, ...(res.changes || []).map((c: any) => c.text)].join(" ");
  if (owner) {
    try {
      await syncPlan(owner.cred, plan, today);
    } catch {
      note += " Intervals.icu couldn't be reached; it syncs on the next update.";
    }
  }
  await savePlan(env, plan);
  if (form.get("back") === "today") return redirect(`${base}/`);
  return redirect(`${base}/day/${back}?msg=${encodeURIComponent(note)}`);
}

// ---- Progress ----

interface Line {
  key: string;
  name: string;
  cls: string;
}
function LineChart({ series, W = 640, H = 200, lines }: { series: any[]; W?: number; H?: number; lines: Line[] }) {
  const L = 34, R = 8, T = 10, B = 24;
  const n = series.length;
  if (n < 2) return <p class="note">Not enough data yet.</p>;
  const vals = series.flatMap((d) => lines.map((l) => d[l.key]).filter((v) => v != null));
  const lo = Math.min(0, ...vals), hi = Math.max(10, ...vals);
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
  const pts = series.map((d, i) => ({ x: x(i) / W, t: dayLabel(d.id, { weekday: "short", day: "numeric", month: "short" }), r: lines.map((l) => [l.name, d[l.key] == null ? "–" : String(Math.round(d[l.key])), l.cls]) }));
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

function LoadBars({ plan, actual, today }: { plan: any; actual: Record<string, number>; today: string }) {
  const W = 640, H = 170, B = 22, T = 8;
  const weeks = plan.weeks.filter((w: any) => w.start <= today);
  if (!weeks.length) return <p class="note">Your first week hasn't started yet.</p>;
  const planned = weeks.map(weekLoad);
  const done = weeks.map((w: any) => actual[w.start] || 0);
  const max = Math.max(1, ...planned, ...done);
  const bw = W / Math.max(weeks.length, 6);
  const h = (v: number) => ((H - B - T) * v) / max;
  const pts = weeks.map((w: any, i: number) => ({ x: (i * bw + bw / 2) / W, t: `Week ${w.n} · ${dayLabel(w.start, { day: "numeric", month: "short" })}`, r: [["Planned", String(planned[i]), "plan"], ["Done", String(done[i]), "act"]] }));
  return (
    <>
      <Hover pts={pts}>
        <svg class="graph" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Planned and actual weekly load">
          {weeks.map((w: any, i: number) => {
            const x = i * bw;
            return (
              <>
                <rect class="lb plan" x={(x + bw * 0.12).toFixed(1)} y={(H - B - h(planned[i])).toFixed(1)} width={(bw * 0.36).toFixed(1)} height={h(planned[i]).toFixed(1)} rx="2">
                  <title>
                    Week {w.n} planned {planned[i]}
                  </title>
                </rect>
                <rect class="lb act" x={(x + bw * 0.52).toFixed(1)} y={(H - B - h(done[i])).toFixed(1)} width={(bw * 0.36).toFixed(1)} height={h(done[i]).toFixed(1)} rx="2">
                  <title>
                    Week {w.n} done {done[i]}
                  </title>
                </rect>
                <text class="gx" x={(x + bw / 2).toFixed(1)} y={H - 6}>
                  {w.n}
                </text>
              </>
            );
          })}
        </svg>
      </Hover>
      <ul class="legend">
        <li>
          <i class="sw plan"></i>Planned load
        </li>
        <li>
          <i class="sw act"></i>Your rides
        </li>
      </ul>
    </>
  );
}

const Stat = ({ value, label }: { value: Child; label: string }) => (
  <div>
    <b>{value}</b>
    <span>{label}</span>
  </div>
);

export async function progressPage({ base, owner, athlete }: any, plan: any, today: string, snap: any = null) {
  const sess = allSessions(plan).filter((s) => s.date < today);
  const done = sess.filter((s) => s.status === "done").length;
  // A rest day the coach gave you (low readiness, sick or injured) isn't due; a ride you skipped yourself counts as missed.
  const restDays = sess.filter((s) => s.status === "skipped" && s.adapted === "rest-day").length;
  const missed = sess.filter((s) => s.status === "missed" || (s.status === "skipped" && s.adapted !== "rest-day")).length;
  const rate = done + missed ? Math.round((done / (done + missed)) * 100) : null;
  const scored = allSessions(plan).filter((s) => s.status === "done" && s.actual?.score != null);
  const avgScore = scored.length ? scored.reduce((t, s) => t + s.actual!.score!, 0) / scored.length : null;
  const from = plan.start < addDays(today, -180) ? addDays(today, -180) : addDays(plan.start, -14);
  // Weight changes slowly, so its graph looks back at least 90 days even on a young plan.
  const weightFrom = [from, addDays(today, -89)].sort()[0];
  let wellness = [], acts = [];
  if (owner) {
    [wellness, acts] = await Promise.all([
      intervals(owner.cred, `/athlete/0/wellness?oldest=${weightFrom}&newest=${today}`).catch(() => []),
      intervals(owner.cred, `/athlete/0/activities?oldest=${plan.start}&newest=${today}`).catch(() => []),
    ]);
  }
  const series = (Array.isArray(wellness) ? wellness : [])
    .filter((d) => d && d.id && d.id >= from && d.ctl != null)
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((d) => ({ id: d.id, ctl: d.ctl, atl: d.atl, form: d.ctl - d.atl }));
  const actual: Record<string, number> = {};
  let hours = 0, runHours = 0;
  for (const a of Array.isArray(acts) ? acts : []) {
    const d = String(a.start_date_local || "").slice(0, 10);
    const wk = weekOf(plan, d);
    if (!wk) continue;
    actual[wk.start] = (actual[wk.start] || 0) + (a.icu_training_load || 0);
    if (/Ride/.test(a.type || "")) hours += (a.moving_time || 0) / 3600;
    else if (isRun(a)) runHours += (a.moving_time || 0) / 3600;
  }
  const startFit = series.find((d) => d.id >= plan.start) || series[0];
  const nowFit = series[series.length - 1];
  const ftpNow = athlete?.ftp;
  // A running plan counts runs first and rides as cross-training, and shows threshold pace instead of FTP.
  const runPlan = plan.goal?.sport === "run";
  const paceNow = athlete?.runPace || athlete?.myPace;
  const mainHours = runPlan ? runHours : hours, otherHours = runPlan ? hours : runHours;
  return trainPage(
    base,
    "Progress",
    <>
      <h1>Progress</h1>
      <p class="sub">Since {dayLabel(plan.start)}.</p>
      <YearRow base={base} today={today} />
      {runPlan ? null : <ProfileRow base={base} />}
      <div class="card">
        <div class="stats">
          <Stat value={rate == null ? "–" : rate + "%"} label={runPlan ? "Runs done" : "Rides done"} />
          <Stat value={`${done}/${done + missed}`} label="Done / due" />
          {restDays ? <Stat value={String(restDays)} label={restDays === 1 ? "Coach rest day" : "Coach rest days"} /> : null}
          <Stat value={mainHours.toFixed(1) + " h"} label={runPlan ? "Run" : "Ridden"} />
          {avgScore != null ? <Stat value={avgScore.toFixed(1)} label="Workout score" /> : null}
          {otherHours ? <Stat value={otherHours.toFixed(1) + " h"} label={runPlan ? "Ridden" : "Run"} /> : null}
          {startFit && nowFit ? <Stat value={`${Math.round(startFit.ctl)} → ${Math.round(nowFit.ctl)}`} label="Fitness (CTL)" /> : null}
          {runPlan ? (
            paceNow ? <Stat value={`${fmtPace(paceAt(100, paceNow))}/km`} label="Threshold pace" /> : null
          ) : ftpNow ? (
            <Stat value={plan.ftpStart && plan.ftpStart !== ftpNow ? `${plan.ftpStart} → ${ftpNow} W` : `${ftpNow} W`} label="FTP" />
          ) : null}
        </div>
      </div>
      <TrainingStatus snap={snap} athlete={athlete} />
      <h2>Fitness, fatigue and form</h2>
      <div class="card">
        <LineChart
          series={series}
          lines={[
            { key: "ctl", name: "Fitness (CTL)", cls: "l-ctl" },
            { key: "atl", name: "Fatigue (ATL)", cls: "l-atl" },
            { key: "form", name: "Form", cls: "l-form" },
          ]}
        />
        <p class="note">Fitness should climb through base and build, then form rises in the taper.</p>
      </div>
      <h2>
        Weekly load (TSS): planned and done
        <TssTip />
      </h2>
      <div class="card">
        <LoadBars plan={plan} actual={actual} today={today} />
        {runHours ? <p class="note">Done includes your runs.</p> : null}
      </div>
      <WeightCard wellness={wellness} from={weightFrom} today={today} ftp={runPlan ? null : ftpNow} />
    </>,
    { active: "/progress" }
  );
}

// ---- Progress for a rider without a plan (daily suggestions) ----
// Nothing planned to compare with, so it shows what you did over the last 12 weeks: time ridden and run, sessions,
// fitness then and now, and weekly load split into rides and runs.

const monday = (d: string) => addDays(d, -((new Date(d + "T00:00:00Z").getUTCDay() + 6) % 7));

function DoneBars({ weeks, today }: { weeks: { start: string; ride: number; run: number }[]; today: string }) {
  // Bars of zero draw nothing, so say why the card is empty (new rider, or sessions without a load).
  if (!weeks.some((w) => w.ride + w.run > 0)) return <p class="note">Not enough data yet. Your weekly load shows up here once Intervals.icu has a ride or run with power or heart rate.</p>;
  const W = 640, H = 170, B = 22, T = 8;
  const max = Math.max(1, ...weeks.map((w) => w.ride + w.run));
  const bw = W / weeks.length;
  const h = (v: number) => ((H - B - T) * v) / max;
  const anyRun = weeks.some((w) => w.run);
  const pts = weeks.map((w, i) => ({ x: (i * bw + bw / 2) / W, t: `Week of ${dayLabel(w.start, { day: "numeric", month: "short" })}`, r: [["Rides", String(Math.round(w.ride)), "act"], ...(anyRun ? [["Runs", String(Math.round(w.run)), "run"]] : [])] }));
  return (
    <>
      <Hover pts={pts}>
        <svg class="graph" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Weekly load">
          {weeks.map((w, i) => {
            const x = (i * bw + bw * 0.2).toFixed(1), bwid = (bw * 0.6).toFixed(1);
            const yRide = H - B - h(w.ride);
            return (
              <>
                <rect class="lb act" x={x} y={yRide.toFixed(1)} width={bwid} height={h(w.ride).toFixed(1)} rx="2" />
                {w.run ? <rect class="lb run" x={x} y={(yRide - h(w.run)).toFixed(1)} width={bwid} height={h(w.run).toFixed(1)} rx="2" /> : null}
                {i % 2 === (weeks.length - 1) % 2 ? (
                  <text class="gx" x={(i * bw + bw / 2).toFixed(1)} y={H - 6}>
                    {w.start <= today && addDays(w.start, 6) >= today ? "Now" : dayLabel(w.start, { day: "numeric", month: "numeric" })}
                  </text>
                ) : null}
              </>
            );
          })}
        </svg>
      </Hover>
      <ul class="legend">
        <li>
          <i class="sw act"></i>Rides
        </li>
        {anyRun ? (
          <li>
            <i class="sw run"></i>Runs
          </li>
        ) : null}
      </ul>
    </>
  );
}

export async function dailyProgressPage({ base, owner, athlete }: any, today: string, snap: any = null, weeksBack = 12) {
  const first = addDays(monday(today), -7 * (weeksBack - 1));
  let wellness: any = [], acts: any = [];
  if (owner) {
    [wellness, acts] = await Promise.all([
      intervals(owner.cred, `/athlete/0/wellness?oldest=${first}&newest=${today}`).catch(() => []),
      intervals(owner.cred, `/athlete/0/activities?oldest=${first}&newest=${today}`).catch(() => []),
    ]);
  }
  const series = (Array.isArray(wellness) ? wellness : [])
    .filter((d: any) => d && d.id && d.ctl != null)
    .sort((a: any, b: any) => a.id.localeCompare(b.id))
    .map((d: any) => ({ id: d.id, ctl: d.ctl, atl: d.atl, form: d.ctl - d.atl }));
  const weeks = Array.from({ length: weeksBack }, (_, i) => ({ start: addDays(first, 7 * i), ride: 0, run: 0 }));
  let rideH = 0, runH = 0, rides = 0, runs = 0, other = 0;
  for (const a of Array.isArray(acts) ? acts : []) {
    const d = String(a.start_date_local || "").slice(0, 10);
    if (d < first || d > today) continue;
    const wk = weeks[Math.floor((Date.parse(monday(d)) - Date.parse(first)) / (7 * 864e5))];
    const load = a.icu_training_load || 0, hrs = (a.moving_time || 0) / 3600;
    if (/Ride/.test(a.type || "")) {
      rides++, rideH += hrs;
      if (wk) wk.ride += load;
    } else if (isRun(a)) {
      runs++, runH += hrs;
      if (wk) wk.run += load;
    } else other++;
  }
  const startFit = series[0], nowFit = series[series.length - 1];
  const paceNow = athlete?.runPace || athlete?.myPace;
  return trainPage(
    base,
    "Progress",
    <>
      <h1>Progress</h1>
      <p class="sub">Your last {weeksBack} weeks, since {dayLabel(first)}.</p>
      <YearRow base={base} today={today} />
      {rides ? <ProfileRow base={base} /> : null}
      <div class="card">
        <div class="stats">
          <Stat value={rideH.toFixed(1) + " h"} label={`Ridden · ${rides} ride${rides === 1 ? "" : "s"}`} />
          {runs ? <Stat value={runH.toFixed(1) + " h"} label={`Run · ${runs} run${runs === 1 ? "" : "s"}`} /> : null}
          {other ? <Stat value={String(other)} label={other === 1 ? "Other session" : "Other sessions"} /> : null}
          {startFit && nowFit ? <Stat value={`${Math.round(startFit.ctl)} → ${Math.round(nowFit.ctl)}`} label="Fitness (CTL)" /> : null}
          {athlete?.ftp ? <Stat value={`${athlete.ftp} W`} label="FTP" /> : null}
          {paceNow ? <Stat value={`${fmtPace(paceAt(100, paceNow))}/km`} label="Threshold pace" /> : null}
        </div>
      </div>
      <TrainingStatus snap={snap} athlete={athlete} />
      <h2>Fitness, fatigue and form</h2>
      <div class="card">
        <LineChart
          series={series}
          lines={[
            { key: "ctl", name: "Fitness (CTL)", cls: "l-ctl" },
            { key: "atl", name: "Fatigue (ATL)", cls: "l-atl" },
            { key: "form", name: "Form", cls: "l-form" },
          ]}
        />
        <p class="note">Fitness climbs when you train steadily week after week. A dip in form after hard days is normal.</p>
      </div>
      <h2>
        Weekly load (TSS)
        <TssTip />
      </h2>
      <div class="card">
        <DoneBars weeks={weeks} today={today} />
      </div>
      <WeightCard wellness={wellness} from={first} today={today} ftp={athlete?.ftp} />
      <div class="card rowcard">
        <div class="cardfoot">
          <span>Training for something? A plan adds planned load to compare with and a countdown to your event.</span>
          <a class="btn ghost small" href={`${base}/plan/new`}>
            Make a plan
          </a>
        </div>
      </div>
    </>,
    { active: "/progress" }
  );
}
