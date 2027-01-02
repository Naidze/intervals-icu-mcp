// A day in the plan (move, swap, shorten, skip).

import { dayLabel } from "../days.js";
import { InsteadRow, SportIcon } from "../workouts/sporticon.js";
import { chooseMain, sessionsOn, logChanges, rematchRide, unmatchRide } from "../plan/adapt.js";
import { PowerGraph, longDur } from "../workouts/graph.js";
import type { Child } from "../../jsx.js";
import { ActRow, OpenRow, wattsPage } from "../ui/layout.js";
import {
  makeStrength,
  makeUp,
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
} from "../plan/manage.js";
import { hrRidesOnly } from "../plan/plan.js";
import { markStep } from "../account/firststeps.js";
import { PlaceRow } from "../workouts/ridetargets.js";
import { loadPlan, savePlan, syncPlan } from "../plan/sync.js";
import { sportOf, unitsOf } from "../workouts/sport.js";
import { workoutById } from "../workouts/workouts.js";
import { Debrief, Reps, debriefPins, repCount } from "../workouts/debriefcard.js";
import { AlsoLine, LiftCards, RideLegend, ScoreLine, TeLine } from "../ui/cards.js";
import { dropStrength, loadKit, takeGymOff } from "../strength/gym.js";
import { mobilityInstead, undoMobility } from "../strength/gymplan.js";
import { GymRows } from "../strength/gympages.js";
import { teFor } from "../garmin/garminready.js";
import { TestCard } from "../learn/learn.js";
import { feelLine, isNew, openCheck, openTest } from "../workouts/starttest.js";
import { noNumbers } from "../readiness/wear.js";
import { ZonesFold } from "../workouts/zonescard.js";
import { scoreClass, scoreText } from "../workouts/score.js";
import type { Action } from "../phone/apptypes.js";
import { dayRules, swapsFor } from "./dayrules.js";
import { alsoHint, figuresOf, resultOf } from "../workouts/workoutdata.js";
import { Fold, Hero, HeroStats, statName, WorkoutFolds } from "../ui/pageparts.js";
import { redirect } from "../../util.js";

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

export function dayPage(
  { base, ftp, thr: own = ftp, url, trace = null, liftTrace = null, te = null, debrief = null, athlete = null }: any,
  plan: any,
  date: string,
  today: string,
) {
  const d = dayRules({ thr: own, trace }, plan, date, today),
    { thr, s, editable, rows, workout: x } = d;
  const msg = url.searchParams.get("msg");
  const err = url.searchParams.get("err");
  const post = `${base}/day/${date}`;
  const others = sessionsOn(plan, date);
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
  // One thing that can be done with the day. label: what the button says to a screen reader.
  const Row = ({ a, label }: { a: Action | null; label?: string }) => {
    if (!a) return null;
    const { do: action, ...fields } = a.send;
    return (
      <ActRow
        title={a.title}
        sub={a.text}
        button={a.button}
        label={label}
        {...(a.open
          ? { href: base + a.open }
          : { action: post, fields: { action, ...fields } as Record<string, string> })}
      />
    );
  };
  // The day's finished sessions that weren't the plan (strength, runs, extra rides...).
  const Cards = () => <LiftCards plan={plan} date={date} traces={liftTrace} base={base} te={te} hrTops={thr?.hrTops} />;
  const RunLine = () =>
    d.runLine && !others.some((o) => o.kind === "run") ? <p class="runline">{d.runLine}</p> : null; // else its card says it
  const Gym = () => (
    <GymRows base={base} plan={plan} date={date} today={today} failed={!!url.searchParams.get("setserr")} />
  );
  const gymRows = (
    <>
      {rows.gym.map((a) => (
        <Row a={a} label={`${a.title} this day`} />
      ))}
      <Row a={rows.pickStrength} label="Browse strength sessions" />
    </>
  );
  const strengthRow = <Row a={rows.strength} label={d.weekly ? rows.strength.title : undefined} />;

  if (!x)
    return page(
      d.empty.sign === "strength" ? "Strength day" : "Rest day",
      <>
        <Hero
          eyebrow={
            <>
              <SportIcon s={d.empty.sign} />
              {d.day}
            </>
          }
          title={d.empty.title}
        >
          {d.empty.text ? <p class="lead">{d.empty.text}</p> : null}
        </Hero>
        <Gym />
        <div class="dayrest">
          <Cards />
          <RunLine />
        </div>
        {editable ? (
          <>
            {gymRows}
            <Row a={rows.addMobility} label="Browse mobility sessions" />
            {d.oneOff ? (
              <Row a={rows.unstrength} />
            ) : (
              <>
                <Row a={rows.pickWorkout} />
                {strengthRow}
              </>
            )}
          </>
        ) : null}
      </>,
    );

  const { w, u, run, noun, done, open, a, original } = x;
  const weak = x.reason ? (
    <p class="note">
      {x.reason} <a href={`${base}/profile`}>Athlete profile</a>
    </p>
  ) : null;
  const Head = ({ side, children }: { side?: Child; children?: Child }) => (
    <Hero
      eyebrow={
        <>
          <SportIcon s={sportOf(w)} />
          {x.line}
        </>
      }
      title={w.name}
      href={`${base}/workouts/${w.id}`}
      side={side}
    >
      <p class="lead">{x.text}</p>
      {children}
    </Hero>
  );

  // ----- what you did -----
  const Done = () => {
    const figures = figuresOf(a?.ride || {}),
      result = resultOf(s, w, te),
      reps = repCount(debrief),
      ride = a?.ride || {};
    return (
      <>
        <Head
          side={
            a?.score != null ? (
              <div class={`bigscore ${scoreClass(a.score)}`}>
                <b>{scoreText(a.score)}</b>
                <small>Score</small>
              </div>
            ) : null
          }
        >
          {x.rideName ? <p class="note m-0">{x.rideName}</p> : null}
        </Head>
        <PowerGraph steps={w.steps} units={u} ride={trace} hero="hd" pins={debriefPins(debrief)} />
        <RideLegend trace={trace} steps={w.steps} bare />
        {figures.length ? <HeroStats items={figures.map((f) => [f.value, f.name])} /> : null}
        <AlsoLine s={s} cards={others.some((o) => o.kind === "ride")} />
        {original ? <p class="note">Originally {original}.</p> : null}
        {weak}
        <Debrief base={base} date={date} data={debrief} short />
        {reps ? (
          <Fold name="Rep by rep" hint={`${reps} reps, target ${debrief.d.reps[0].target} W`}>
            <Reps data={debrief} />
          </Fold>
        ) : null}
        <ZonesFold z={a?.zones} tops={thr?.hrTops?.[noun]} trace={trace} />
        {result ? (
          <Fold name={result.title} hint={result.hint}>
            <div class="done">
              <ScoreLine s={s} w={w} />
              <TeLine
                a={teFor(
                  te,
                  ride.start ? { start: ride.start } : { name: ride.name, sport: ride.run ? "run" : "ride" },
                )}
              />
              {result.rated ? <p class="note m-0">{result.rated}</p> : null}
            </div>
          </Fold>
        ) : null}
        <WorkoutFolds w={w} units={u} fuel={false} />
      </>
    );
  };
  // ----- what's planned (or was missed or skipped) -----
  const Planned = () => (
    <>
      <Head>{(isNew(plan) || noNumbers(athlete)) && feelLine(w) ? <p class="feel">{feelLine(w)}</p> : null}</Head>
      <PowerGraph steps={w.steps} units={u} hero="hd" />
      <HeroStats items={x.stats.map((f) => [f.value, statName(f.name)])} />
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
      {original && open ? (
        // Adjusted (readiness, coach, a swap): one tap puts the planned workout back, as on Today.
        <form method="post" action={post} class="flash flashfoot">
          <input type="hidden" name="action" value="set" />
          <input type="hidden" name="workout" value={s.original} />
          <span>
            Originally <b>{original}</b>.
          </span>
          <button class="ghost small" type="submit">
            Bring back
          </button>
        </form>
      ) : original ? (
        <p class="note">Originally {original}.</p>
      ) : null}
      {weak}
      <WorkoutFolds w={w} units={u} />
    </>
  );
  const top = (
    <>
      {done && (s === openTest(plan, today) || s === openCheck(plan, today)) ? (
        <TestCard base={base} s={s} trace={trace} athlete={athlete} plan={plan} />
      ) : null}
      {done ? <Done /> : <Planned />}
      <Gym />
      {/* Commutes stay folded; a session, a run or a ride that could count for the open workout is shown. */}
      {others.length ? (
        <Fold name="Also this day" hint={alsoHint(others)} open={others.some((o) => !o.commute)}>
          <Cards />
        </Fold>
      ) : null}
      <RunLine />
    </>
  );

  if (!open)
    return page(
      w.name,
      <>
        {top}
        {done ? (
          <>
            {debrief ? <Row a={x.rows.deeper} label="Ask your coach about this ride" /> : null}
            <Row a={x.rows.share} label={`Share this ${noun}`} />
            <Row a={x.rows.unmatch} />
          </>
        ) : s.status === "skipped" && editable ? (
          <Row a={x.rows.unskip} />
        ) : (
          <Row a={x.rows.makeUp} label={`Move it to ${x.makeUpOn}`} />
        )}
      </>,
    );
  const ownStrengthRow = d.weekly || d.skippedLift;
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
        {swapsFor(plan, s, date).map(({ title, list }) => (
          <AltList base={base} date={date} title={title} list={list} thr={thr} />
        ))}
      </OpenRow>
      <InsteadRow
        action={post}
        name="action"
        text={`Replace this ${noun} with`}
        signs={[
          ...(canSwitchSport(s) ? ([run ? "ride" : "run"] as const) : []),
          ...(ownStrengthRow ? [] : (["strength"] as const)),
          "mobility",
        ]}
      />
      {!d.mobility ? (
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
              {moveTargets(plan, date, today).map((t) => (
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
      {ownStrengthRow ? strengthRow : null}
      {gymRows}
      <Row a={x.rows.skip} label={x.rows.skip.title} />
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
