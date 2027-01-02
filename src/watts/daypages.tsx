// A day in the plan (move, swap, shorten, skip).

import { dayLabel, daysBetween } from "./days.js";
import { InsteadRow, SportIcon } from "./sporticon.js";
import {
  chooseMain,
  sessionsOn,
  isStrengthDay,
  isStrengthSkipped,
  isWeeklyStrength,
  logChanges,
  rematchRide,
  unmatchRide,
} from "./adapt.js";
import { PowerGraph, longDur, summaryLine } from "./graph.js";
import type { Child } from "../jsx.js";
import { ActRow, OpenRow, wattsPage } from "./layout.js";
import {
  alternatives,
  makeStrength,
  makeUp,
  makeUpDay,
  canSwitchSport,
  moveSession,
  moveTargets,
  sessionAt,
  sportInstead,
  setWorkout,
  skipSession,
  skipStrength,
  undoStrength,
  unskipStrength,
} from "./manage.js";
import { placeOn, rideByOn, thrOn } from "./place.js";
import { hrRidesOnly } from "./plan.js";
import { weekOf } from "./planweeks.js";
import { isRunGoal } from "./methods.js";
import { focusNote, roleSport } from "./roles.js";
import { markStep } from "./firststeps.js";
import { PlaceRow } from "./ridetargets.js";
import { loadPlan, savePlan, syncPlan } from "./sync.js";
import { SPORTS, fmtPace, sportOf, thrFor, unitsOf } from "./sport.js";
import { aboutFor, workoutById } from "./workouts.js";
import { Debrief, Reps, askHref, debriefPins, repCount } from "./debriefcard.js";
import { AlsoLine, LiftCards, rideTotal, RideLegend, ScoreLine, TeLine, TssTip, scoreVerdict } from "./cards.js";
import { dropStrength, gymOn, loadKit, takeGymOff } from "./gym.js";
import { mobilityInstead, undoMobility } from "./gymplan.js";
import { GymRows } from "./gympages.js";
import { fuelFor } from "./fuel.js";
import { teFor } from "./garminready.js";
import { TestCard } from "./learn.js";
import { feelLine, isNew, openCheck, openTest } from "./starttest.js";
import { noNumbers } from "./wear.js";
import { ZonesFold } from "./zonescard.js";
import { scoreClass, scoreText } from "./score.js";
import { Fold, Hero, HeroStats, WorkoutFolds } from "./pageparts.js";

const redirect = (to: string) => new Response(null, { status: 303, headers: { location: to } });
export const STATUS = { planned: "Planned", done: "Done", missed: "Missed", skipped: "Skipped" };

function AltList({
  base,
  date,
  title,
  list,
  thr,
}: {
  base: string;
  date: string;
  title: string;
  list: any[];
  thr: any;
}) {
  if (!list.length) return null;
  const U = unitsOf(thr);
  return (
    <>
      <h3 class="alt">{title}</h3>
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
      {r.load ? `, load ${r.load}` : ""}. Runs count toward your fatigue, and a hard or long one eases the next day's
      key ride.
    </p>
  );
}

export function dayPage(
  { base, ftp, thr = ftp, url, trace = null, liftTrace = null, te = null, debrief = null, athlete = null }: any,
  plan: any,
  date: string,
  today: string,
) {
  thr = thrOn(thr, plan, date);
  // What the plan is made of: a day with no workout, or a strength day, has no sport of its own.
  const planRuns = isRunGoal(plan.goal),
    planNoun = planRuns ? "run" : "ride",
    planDay = planRuns ? "running" : "riding";
  const s = sessionAt(plan, date);
  const msg = url.searchParams.get("msg");
  const err = url.searchParams.get("err");
  const day = dayLabel(date, { weekday: "long", day: "numeric", month: "long" });
  const post = `${base}/day/${date}`;
  const others = sessionsOn(plan, date);
  const editable = date >= today && weekOf(plan, date);
  // Today's own day page belongs to Today; any other day to Plan.
  const page = (title: string, body: Child) =>
    wattsPage(
      base,
      title,
      <div class="tday">
        <a class="back" href={`${base}/`}>
          ← Today
        </a>
        {err ? <div class="flash err">{err}</div> : msg ? <div class="flash ok">{msg}</div> : null}
        {body}
      </div>,
      { active: date === today ? "" : "/plan" },
    );
  // The day's finished sessions that weren't the plan (strength, runs, extra rides...).
  const Cards = () => <LiftCards plan={plan} date={date} traces={liftTrace} base={base} te={te} hrTops={thr?.hrTops} />;

  // Strength and mobility from the library: what's on the day, taking it off, and picking one.
  const gym = gymOn(plan, date),
    lift = gym.find((x) => x.s.kind === "strength"),
    mobility = gym.some((x) => x.s.kind === "mobility" && !x.s.physio);
  const gymRows = !editable ? null : (
    <>
      {gym.map(({ s: g }) => (
        <ActRow
          title={`Take ${g.n} off`}
          sub={g.kind === "strength" ? "The day stays a strength day." : "Nothing else changes."}
          button="Remove"
          label={`Take ${g.n} off this day`}
          action={post}
          fields={{ action: "ungym", id: g.id }}
        />
      ))}
      {!lift && isStrengthDay(plan, date) ? (
        <ActRow
          title="Want a session to follow?"
          sub="Pick one from the strength library. Your own coach's session needs nothing here."
          button="Browse"
          label="Browse strength sessions"
          href={`${base}/workouts?s=strength&for=${date}`}
        />
      ) : null}
      {!s && !mobility ? (
        <ActRow
          title="Add mobility"
          sub={`10 minutes to an hour. No load, your ${planNoun}s stay.`}
          button="Browse"
          label="Browse mobility sessions"
          href={`${base}/workouts?s=mobility&for=${date}`}
        />
      ) : null}
    </>
  );

  const oneOff = plan.strengthDates?.[date];
  if (oneOff) {
    const was = oneOff.ride && workoutById(oneOff.ride.workoutId);
    return page(
      "Strength day",
      <>
        <Hero
          eyebrow={
            <>
              <SportIcon s="strength" />
              {day}
            </>
          }
          title="Strength day"
        >
          <p class="lead">
            {lift ? `${lift.s.n}, ${lift.e.min} min` : "Your strength session"}
            {was ? ` instead of ${was.name}` : ""}. No hard {planNoun} today or tomorrow.
          </p>
        </Hero>
        <GymRows base={base} plan={plan} date={date} today={today} failed={!!url.searchParams.get("setserr")} />
        <div class="dayrest">
          <Cards />
          <RunLine plan={plan} date={date} />
        </div>
        {gymRows}
        {editable ? (
          <ActRow
            title={`Make it a ${planDay} day again`}
            sub={was ? `${was.name} comes back.` : "It stops being a strength day."}
            button="Undo"
            action={post}
            fields={{ action: "unstrength" }}
          />
        ) : null}
      </>,
    );
  }
  const weekly = isWeeklyStrength(plan, date);
  const skippedLift = isStrengthSkipped(plan, date);
  // A weekly strength day can be skipped this once (and put back); any other day can become a strength day.
  const strengthRow = !editable ? null : weekly ? (
    <ActRow
      title="Skip strength this time"
      sub="Only this day becomes a normal day. Your weekly strength days stay."
      button="Skip"
      label="Skip strength this time"
      action={post}
      fields={{ action: "skipstrength" }}
    />
  ) : skippedLift ? (
    <ActRow
      title="Make it a strength day again"
      sub={`No hard ${planNoun} the next day.`}
      button="Undo"
      action={post}
      fields={{ action: "unskipstrength" }}
    />
  ) : (
    <ActRow
      title="Make this a strength day"
      sub={`${s ? `The ${sportOf(workoutById(s.workoutId))} comes off your calendar. ` : ""}No hard ${planNoun} the next day.`}
      button="Change"
      action={post}
      fields={{ action: "strength" }}
    />
  );

  if (!s) {
    return page(
      weekly ? "Strength day" : "Rest day",
      <>
        <Hero
          eyebrow={
            <>
              <SportIcon s={weekly ? "strength" : plan.runs?.[date] ? null : "rest"} />
              {day}
            </>
          }
          title={
            weekly ? "Strength day" : plan.runs?.[date] ? (planRuns ? "No run planned" : "No ride planned") : "Rest day"
          }
        >
          {weekly || skippedLift ? (
            <p class="lead">
              {weekly
                ? `One of your weekly strength days${lift ? `: ${lift.s.n}, ${lift.e.min} min` : ""}.`
                : "You skipped strength this time."}
            </p>
          ) : null}
        </Hero>
        <GymRows base={base} plan={plan} date={date} today={today} failed={!!url.searchParams.get("setserr")} />
        <div class="dayrest">
          <Cards />
          <RunLine plan={plan} date={date} />
        </div>
        {gymRows}
        {editable ? (
          <ActRow
            title={`Want to ${planNoun}${weekly ? " anyway" : ""}?`}
            sub="Pick any workout in the library and use “Put on my plan”."
            button="Pick a workout"
            href={`${base}/workouts?${planRuns ? "s=run&" : ""}for=${date}`}
          />
        ) : null}
        {strengthRow}
      </>,
    );
  }
  const w = workoutById(s.workoutId);
  const u = unitsOf(thrFor(thr, s, trace))(w);
  const sport = SPORTS[sportOf(w)],
    noun = sport.noun,
    run = sportOf(w) === "run";
  const done = s.status === "done";
  const a: any = s.actual;
  const status = [day, s.status === "planned" ? roleSport(plan, s, w) : STATUS[s.status], s.adapted ? "adjusted" : ""]
    .filter(Boolean)
    .join(" · ");
  const hasOriginal = s.original && s.original !== s.workoutId;
  const open = s.status === "planned" && !!editable;

  // A key ride put here for the rider's weak spot (Athlete profile) says so.
  const reason = focusNote(plan, s);
  const weak = reason ? (
    <p class="note">
      {reason} <a href={`${base}/profile`}>Athlete profile</a>
    </p>
  ) : null;

  // ----- what you did -----
  const Done = () => {
    const r = a?.ride || {};
    const stats: ([Child, Child] | null)[] = [
      r.avg ? [`${r.avg} W`, "Average"] : null,
      r.np ? [`${r.np} W`, "NP"] : null,
      r.pace ? [fmtPace(r.pace), "Pace /km"] : null,
      r.hr ? [`${r.hr} bpm`, r.maxHr ? `HR, max ${r.maxHr}` : "Heart rate"] : null,
      r.dist ? [`${r.dist} km`, "Distance"] : null,
    ];
    const effect = teFor(te, r.start ? { start: r.start } : { name: r.name, sport: r.run ? "run" : "ride" });
    const hasEffect = !!effect && (effect.te != null || effect.ate != null);
    const reps = repCount(debrief);
    const name =
      [a?.score != null ? "Score" : "", hasEffect ? "training effect" : ""].filter(Boolean).join(" and ") ||
      (s.rpe ? "Your rating" : "");
    return (
      <>
        <Hero
          eyebrow={
            <>
              <SportIcon s={sportOf(w)} />
              {status}
            </>
          }
          title={w.name}
          href={`${base}/workouts/${w.id}`}
          side={
            a?.score != null ? (
              <div class={`bigscore ${scoreClass(a.score)}`}>
                <b>{scoreText(a.score)}</b>
                <small>Score</small>
              </div>
            ) : null
          }
        >
          <p class="lead">
            {a ? rideTotal(a) : summaryLine(w, u)}
            {a?.score != null ? ` · ${scoreVerdict(a.score)}` : ""}
          </p>
          {r.name && r.name !== w.name ? <p class="note m-0">{r.name}</p> : null}
        </Hero>
        <PowerGraph steps={w.steps} units={u} ride={trace} hero="hd" pins={debriefPins(debrief)} />
        <RideLegend trace={trace} steps={w.steps} bare />
        {stats.some(Boolean) ? <HeroStats items={stats} /> : null}
        <AlsoLine s={s} cards={others.some((x) => x.kind === "ride")} />
        {hasOriginal ? <p class="note">Originally {workoutById(s.original).name}.</p> : null}
        {weak}
        <Debrief base={base} date={date} data={debrief} short />
        {reps ? (
          <Fold name="Rep by rep" hint={`${reps} reps, target ${debrief.d.reps[0].target} W`}>
            <Reps data={debrief} />
          </Fold>
        ) : null}
        <ZonesFold z={a?.zones} tops={thr?.hrTops?.[run ? "run" : "ride"]} trace={trace} />
        {name ? (
          <Fold
            name={name.charAt(0).toUpperCase() + name.slice(1)}
            hint={[a?.score != null ? scoreText(a.score) : "", s.rpe ? `RPE ${s.rpe}` : ""].filter(Boolean).join(" · ")}
          >
            <div class="done">
              <ScoreLine s={s} w={w} />
              <TeLine a={effect} />
              {s.rpe ? <p class="note m-0">You rated it RPE {s.rpe}.</p> : null}
            </div>
          </Fold>
        ) : null}
        <WorkoutFolds w={w} units={u} fuel={false} />
      </>
    );
  };
  // ----- what's planned (or was missed or skipped) -----
  const Planned = () => {
    const week = weekOf(plan, date);
    const rides = (week?.sessions || [])
      .filter((x: any) => x.status !== "skipped")
      .sort((x: any, y: any) => x.date.localeCompare(y.date));
    const nth = rides.indexOf(s) + 1,
      toGo = daysBetween(today, date),
      fuel = fuelFor(w);
    // The first sentence says what it is; the rest is with the steps.
    const about = aboutFor(w, u).split(/(?<=[.!?])\s/)[0];
    return (
      <>
        <Hero
          eyebrow={
            <>
              <SportIcon s={sportOf(w)} />
              {status}
            </>
          }
          title={w.name}
          href={`${base}/workouts/${w.id}`}
        >
          <p class="lead">
            {summaryLine(w, u)}. {about}
          </p>
          {(isNew(plan) || noNumbers(athlete)) && feelLine(w) ? <p class="feel">{feelLine(w)}</p> : null}
        </Hero>
        <PowerGraph steps={w.steps} units={u} hero="hd" />
        <HeroStats
          items={[
            s.status === "planned" && toGo > 0 ? [toGo, toGo === 1 ? "Day to go" : "Days to go"] : null,
            fuel?.per ? [fuel.per, "Carbs"] : null,
            [
              w.tss,
              <>
                TSS
                <TssTip />
              </>,
            ],
            nth
              ? [
                  `${nth} of ${rides.length}`,
                  `${run ? "Runs" : "Rides"} ${week === weekOf(plan, today) ? "this" : "that"} week`,
                ]
              : null,
          ]}
        />
        {open && s.start ? (
          <ActRow
            title="Skip the test"
            sub="What was planned here comes back."
            button="Skip"
            label="Skip the test"
            action={`${base}/test`}
            fields={{ do: "skip" }}
          />
        ) : null}
        {open && !run && plan.rideIn ? <PlaceRow plan={plan} s={s} base={base} /> : null}
        {hasOriginal && open ? (
          // Adjusted (readiness, coach, a swap): one tap puts the planned workout back, as on Today.
          <form method="post" action={post} class="flash flashfoot">
            <input type="hidden" name="action" value="set" />
            <input type="hidden" name="workout" value={s.original} />
            <span>
              Originally <b>{workoutById(s.original).name}</b>.
            </span>
            <button class="ghost small" type="submit">
              Bring back
            </button>
          </form>
        ) : hasOriginal ? (
          <p class="note">Originally {workoutById(s.original).name}.</p>
        ) : null}
        {weak}
        <WorkoutFolds w={w} units={u} />
      </>
    );
  };
  // Commutes stay folded; a session, a run or a ride that could count for the open workout is shown.
  const also = others.length ? (
    <Fold
      name="Also this day"
      hint={`${others.length === 1 ? others[0].name || "1 session" : `${others.length} sessions`} · ${longDur(others.reduce((t, x) => t + (x.time || 0), 0))}`}
      open={others.some((x) => !x.commute)}
    >
      <Cards />
    </Fold>
  ) : null;
  const top = (
    <>
      {done && (s === openTest(plan, today) || s === openCheck(plan, today)) ? (
        <TestCard base={base} s={s} trace={trace} athlete={athlete} plan={plan} />
      ) : null}
      {done ? <Done /> : <Planned />}
      <GymRows base={base} plan={plan} date={date} today={today} failed={!!url.searchParams.get("setserr")} />
      {also}
      <RunLine plan={plan} date={date} />
    </>
  );

  if (done)
    return page(
      w.name,
      <>
        {top}
        {debrief ? (
          <ActRow
            title="Go deeper"
            sub="Your coach has these numbers."
            button="Ask"
            label="Ask your coach about this ride"
            href={askHref(base, date)}
          />
        ) : null}
        {a ? (
          <ActRow
            title="Share"
            sub="Post it to your story, on a photo or as a sticker."
            button="Share"
            label={`Share this ${noun}`}
            href={`${base}/share/${date}`}
          />
        ) : null}
        {a?.ids?.length ? (
          <ActRow
            title="Not this workout?"
            sub={`Keep it as an extra ${noun}.`}
            button="Remove from plan"
            action={post}
            fields={{ action: "unmatch" }}
          />
        ) : null}
      </>,
    );
  if (s.status === "skipped" && editable)
    return page(
      w.name,
      <>
        {top}
        <ActRow
          title="Bring it back"
          sub={
            s.instead
              ? "You chose mobility instead. It goes back on your calendar in its place."
              : "It goes back on your Intervals.icu calendar."
          }
          button="Bring back"
          action={post}
          fields={{ action: "unskip" }}
        />
      </>,
    );
  if (!open) {
    const again = editable ? null : makeUpDay(plan, date, today);
    return page(
      w.name,
      <>
        {top}
        {again ? (
          <ActRow
            title="Still want to do it?"
            sub={`It can take the place of ${again.instead} on ${dayLabel(again.date)}.`}
            button="Move"
            label={`Move it to ${dayLabel(again.date)}`}
            action={post}
            fields={{ action: "makeup" }}
          />
        ) : null}
      </>,
    );
  }
  const alt = alternatives(s, placeOn(plan, date) ? rideByOn(plan, date) === "hr" : !!plan.goal?.hr);
  const targets = moveTargets(plan, date, today);
  return page(
    w.name,
    <>
      {top}
      {/* Today's Change button jumps here. */}
      <h2 id="move">Change this {noun}</h2>
      {!run && !plan.rideIn && athlete?.hasMeter !== false ? <PlaceRow plan={plan} s={s} base={base} /> : null}
      <OpenRow title="Swap the workout" sub="Similar, shorter, easier or from the library." button="Swap">
        {/* The way out of the suggestions comes first, so it's seen before the long list (same row style as card footers). */}
        <div class="cardhead">
          <span>None of these? Pick any workout from the library.</span>
          <a class="btn ghost small" href={`${base}/workouts?${run ? "s=run&" : ""}for=${date}`}>
            Browse library
          </a>
        </div>
        <AltList base={base} date={date} title="Similar" list={alt.similar} thr={thr} />
        <AltList base={base} date={date} title="Shorter" list={alt.shorter} thr={thr} />
        <AltList base={base} date={date} title="Easier" list={alt.easier} thr={thr} />
        <AltList base={base} date={date} title="Harder" list={alt.harder} thr={thr} />
        <AltList base={base} date={date} title={`Easy ${noun} instead`} list={alt.easy} thr={thr} />
      </OpenRow>
      <InsteadRow
        action={post}
        name="action"
        text={`Replace this ${noun} with`}
        signs={[
          ...(canSwitchSport(s) ? ([run ? "ride" : "run"] as const) : []),
          ...(weekly || skippedLift ? [] : (["strength"] as const)),
          "mobility",
        ]}
      />
      {!mobility ? (
        <a class="btn ghost small w-full mb-3" href={`${base}/workouts?s=mobility&for=${date}`}>
          + Add mobility after this {noun}
        </a>
      ) : null}
      <OpenRow title="Move it" sub="To another day." button="Move">
        <form class="row" method="post" action={post}>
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
      </OpenRow>
      {weekly || skippedLift ? strengthRow : null}
      {gymRows}
      <ActRow
        title={`Skip this ${noun}`}
        sub="It's removed from your Intervals.icu calendar."
        button="Skip"
        label={`Skip this ${noun}`}
        action={post}
        fields={{ action: "skip" }}
      />
    </>,
  );
}

export async function dayAction({ env, base, owner, athlete }: any, date: string, form: any, today: string) {
  const plan = await loadPlan(env);
  if (!plan) return redirect(base + "/plan/new");
  const action = String(form.get("action") || "");
  // Which of the day's sessions is the main (strength) one: nothing goes to Intervals.icu.
  if (action === "mainlift") {
    const r = chooseMain(plan, date, String(form.get("id") || ""));
    if (r.error) return redirect(`${base}/day/${date}?err=${encodeURIComponent(r.error)}`);
    await savePlan(env, plan);
    return redirect(
      form.get("back") === "today" ? `${base}/?mained=1` : `${base}/day/${date}?msg=${encodeURIComponent(r.text!)}`,
    );
  }
  // A ride taken off the day's workout, or let back on: the next ride check (at once) does the rest.
  if (action === "unmatch" || action === "rematch") {
    const r =
      action === "unmatch"
        ? unmatchRide(plan, date, today)
        : rematchRide(plan, date, String(form.get("id") || ""), today);
    if (r.error) return redirect(`${base}/day/${date}?err=${encodeURIComponent(r.error)}`);
    logChanges(plan, [{ date, kind: "manual", text: r.text }], today);
    await savePlan(env, plan);
    return redirect(
      form.get("back") === "today" ? `${base}/` : `${base}/day/${date}?msg=${encodeURIComponent(r.text || "")}`,
    );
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
  // Indoors or outdoors, or watts or heart rate, for one ride; the sync sends it again with the other targets.
  else if (action === "place" && (plan.rideIn || athlete?.hasMeter !== false)) {
    const s = sessionAt(plan, date),
      at = form.get("at") === "out" ? "out" : "in";
    if (!s || s.status !== "planned" || date < today) return redirect(`${base}/day/${date}`);
    plan.rideAt = { ...plan.rideAt, [date]: at };
    hrRidesOnly(plan, today);
    await markStep(env, "rides");
    res = {
      text: plan.rideIn
        ? at === "out"
          ? "Set to outdoors: steps in bpm."
          : "Set to indoors: steps in watts."
        : at === "out"
          ? "This ride goes by heart rate."
          : "This ride goes by watts.",
    };
  } else if (action === "run" || action === "ride") res = sportInstead(plan, date, action, today);
  else if (action === "makeup") {
    res = makeUp(plan, date, today);
    if (!res.error) back = res.to;
  } else if (action === "skip") res = skipSession(plan, date, today);
  else if (action === "unskip") res = undoMobility(plan, date, today);
  else if (action === "mobility") res = mobilityInstead(plan, date, today, await loadKit(env));
  else if (action === "strength") res = makeStrength(plan, date, today);
  else if (action === "ungym") res = takeGymOff(plan, date, String(form.get("id") || ""), today);
  else if (action === "unstrength" || action === "skipstrength") {
    res = action === "unstrength" ? undoStrength(plan, date, today) : skipStrength(plan, date, today);
    if (!res.error) dropStrength(plan, date);
  } else if (action === "unskipstrength") res = unskipStrength(plan, date, today);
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
