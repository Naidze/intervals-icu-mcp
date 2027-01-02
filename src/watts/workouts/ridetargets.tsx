// Whether the rider has a power meter, and what their rides go by: power (watts, from the FTP) or heart rate (bpm, from
// their heart rate zones). Asked on the goal page and in the daily suggestions setup, and changed in Settings. Kept in
// watts:rideby (owner.ts); a plan carries it as goal.hr, so it only picks rides that work without power (plan.ts).
// With power only indoors, each ride can be switched between the two (place.ts, PlaceSwitch).

import type { Env, Plan, Session } from "../../types.js";
import { workoutById } from "./workouts.js";
import { rideByOf, rideHrZones, setRideBy, type RideTargets, thresholds } from "../account/owner.js";
import { hrRidesOnly } from "../plan/plan.js";
import { loadSuggest, saveSuggest } from "../today/suggest.js";
import { loadPlan, savePlan, setRideTargets, setRunTargets, syncPlan } from "../plan/sync.js";
import type { Day } from "../../types.js";
import { rideByOn, type Place } from "../place.js";

/** The questions and their answers, by the form's names. The second depends on the first. */
export const METER_ASKS = {
  meter: {
    title: "Do you have a power meter?",
    options: [
      { v: "yes", title: "Yes", sub: "For every ride." },
      { v: "in", title: "Only indoors", sub: "A smart trainer, but none on the bike." },
      { v: "no", title: "No", sub: "A heart rate strap or watch is enough." },
    ],
  },
  rideby: {
    title: "What should your rides go by?",
    options: [
      { v: "power", title: "Power", sub: "Steps in watts, from your FTP." },
      { v: "hr", title: "Heart rate", sub: "Steps in bpm, from your heart rate zones." },
    ],
  },
  rideat: {
    title: "Where do you mostly ride now?",
    options: [
      { v: "in", title: "Indoors", sub: "Your rides are in watts." },
      { v: "out", title: "Outdoors", sub: "Your rides are in bpm." },
    ],
  },
};
export const METER_NOTES = {
  in: "You can switch any single ride with one tap, on Today or on its day.",
  hr: "Each step has a heart rate range. Rides made of very short, all-out efforts are left out, since your heart rate can't catch up with them.",
};
/** What is picked now, by the form's names. */
export const metersOn = (now: RideTargets) => ({
  meter: now.in ? "in" : now.meter ? "yes" : "no",
  rideby: now.by,
  rideat: now.by === "hr" ? "out" : "in",
});
/** The questions, for a form of any page; without a meter there is no second one. js: an onchange handler. */
export function MeterFields({ now, js }: { now: RideTargets; js?: string }) {
  const on = metersOn(now);
  const Ask = ({ n, cols }: { n: keyof typeof METER_ASKS; cols: string }) => (
    <>
      <h3>{METER_ASKS[n].title}</h3>
      <div class={"opts " + cols}>
        {METER_ASKS[n].options.map((o) => (
          <label class="opt">
            <input type="radio" name={n} value={o.v} checked={on[n] === o.v} onchange={js} />
            <span>
              <b>{o.title}</b>
              <small>{o.sub}</small>
            </span>
          </label>
        ))}
      </div>
    </>
  );
  return (
    <div class="meterbox">
      <Ask n="meter" cols="three" />
      <div class="ridebybox">
        <Ask n="rideby" cols="two" />
      </div>
      <div class="rideatbox">
        <Ask n="rideat" cols="two" />
        <p class="note">{METER_NOTES.in}</p>
      </div>
      <p class="note meterhr">{METER_NOTES.hr}</p>
    </div>
  );
}
/** How well the rider knows their numbers (starttest.ts), in the words of the sport (the goal page switches .sn). */
export function KnownFields({ run, now, plan = true }: { run: boolean; now: string; plan?: boolean }) {
  const Sn = ({ ride, runs }: { ride: string; runs: string }) => (
    <span class="sn" data-ride={ride} data-run={runs}>
      {run ? runs : ride}
    </span>
  );
  const Opt = ({ v, title, children }: { v: string; title: string; children: any }) => (
    <label class="opt">
      <input type="radio" name="known" value={v} checked={now === v} />
      <span>
        <b>{title}</b>
        <small>{children}</small>
      </span>
    </label>
  );
  return (
    <>
      <h2 class="first">
        Do you know your <Sn ride="FTP" runs="threshold pace" /> and zones?
      </h2>
      <p class="note mt-0">They say how hard is hard for you. Your workouts are set from them.</p>
      <div class="opts">
        <Opt v="new" title="No, I'm new to this">
          {plan ? "Your first workouts are easy and go by feel. Then a short test finds your zones. " : ""}Short lessons
          on Today explain the words.
        </Opt>
        {plan ? (
          <Opt v="test" title="Yes, but test me first">
            A test in your first week, so the plan starts from fresh numbers. You can still skip it later.
          </Opt>
        ) : null}
        <Opt v="skip" title={plan ? "Yes, skip the test" : "Yes"}>
          {plan ? "Start right away with the numbers you have now." : "No lessons."}
        </Opt>
      </div>
    </>
  );
}

/** What the athlete has now, or what a form being shown again says. */
export const targetsOf = (athlete: any, form: any = null): RideTargets =>
  (form?.get?.("meter") && rideByOf(form)) || {
    meter: athlete?.hasMeter !== false,
    by: athlete?.rideBy === "hr" && athlete?.hasMeter !== false ? "hr" : "power",
    in: !!athlete?.meterIn,
  };

/** Indoors or outdoors, for one ride of a rider with power only indoors (`where`); else watts or heart rate. fields: what
 *  the form sends besides `at`. zones: where to set heart rate zones, for a rider without any. row: among the rows
 *  under "Change this ride". */
export function PlaceSwitch({
  at,
  action,
  fields,
  where,
  swapped = "",
  zones = "",
  row = false,
}: {
  row?: boolean;
  at: Place;
  action: string;
  fields: Record<string, string>;
  where: boolean;
  swapped?: string;
  zones?: string;
}) {
  const [on, off] = where ? ["Indoors", "Outdoors"] : ["Watts", "Heart rate"];
  const Text = ({ children }: { children: any }) => (row ? <small>{children}</small> : <>{children}</>);
  return (
    <form class={row ? "actrow" : "cardfoot"} method="post" action={action}>
      {Object.entries(fields).map(([k, v]) => (
        <input type="hidden" name={k} value={v} />
      ))}
      <span>
        {row ? <b>Watts or heart rate</b> : null}
        <Text>
          {where ? (at === "in" ? "On the trainer: steps in watts." : "Outside: steps in bpm.") : "For this ride only."}
          {swapped ? ` ${swapped} needs power, so this ride takes its place. ${on} brings it back.` : ""}
          {zones && at === "out" ? (
            <>
              {" "}
              Steps say Z1 to Z5 until you <a href={zones}>set your heart rate zones</a>.
            </>
          ) : null}
        </Text>
      </span>
      <div class="figseg" role="group" aria-label={where ? "Where you ride" : "What this ride goes by"}>
        <button type="submit" name="at" value="in" aria-pressed={at === "in" ? "true" : "false"}>
          {on}
        </button>
        <button type="submit" name="at" value="out" aria-pressed={at === "out" ? "true" : "false"}>
          {off}
        </button>
      </div>
    </form>
  );
}

/** The same for a ride on the plan; the caller leaves it out for riders without a power meter. */
export function PlaceRow({
  plan,
  s,
  base,
  fromToday = false,
}: {
  plan: any;
  s: Session;
  base: string;
  fromToday?: boolean;
}) {
  if (s.status !== "planned") return null;
  return (
    <PlaceSwitch
      row={!plan.rideIn}
      where={!!plan.rideIn}
      zones={plan.rideHr ? "" : `${base}/settings#hrzones`}
      at={rideByOn(plan, s.date) === "hr" ? "out" : "in"}
      action={`${base}/day/${s.date}`}
      fields={{ action: "place", ...(fromToday ? { back: "today" } : {}) }}
      swapped={s.inside?.to === s.workoutId ? workoutById(s.inside.id)?.name : ""}
    />
  );
}

export const RIDE_SAID = {
  saved: "Saved.",
  nosync: "Saved, but Intervals.icu couldn't be reached. Press Sync now on the Plan page to update your calendar.",
};
/** The threshold heart rate, while there are no zones to take the bpm from. */
export const needsLthr = (athlete: any) => (athlete?.rideBy === "hr" || !!athlete?.meterIn) && !rideHrZones(athlete);
export const LTHR = {
  label: "Threshold heart rate (bpm)",
  note: "You have no heart rate zones yet, so steps only say Z1 to Z5. This is the highest heart rate you can hold for about an hour. It sets your zones here and in Intervals.icu.",
  foot: "A test ride for it is in the library: Heart rate test 30 min.",
};
export const lthrErr = (err: string) =>
  err === "scope"
    ? "Intervals.icu didn't allow the change. Sign out and in again to give Watts Next access to your settings."
    : err === "bad"
      ? "Give a number from 100 to 230."
      : "Intervals.icu couldn't be reached. Try again in a minute.";
/** Settings: the questions, and the threshold heart rate. */
export function RideTargetsCard({ base, athlete, url }: { base: string; athlete: any; url: URL }) {
  const q = url.searchParams,
    err = q.get("lthrerr");
  const needs = needsLthr(athlete);
  return (
    <>
      <form method="post" action={`${base}/settings/ride`}>
        {q.get("ride") === "saved" ? (
          <p class="ok mt-0">{RIDE_SAID.saved}</p>
        ) : q.get("ride") === "nosync" ? (
          <p class="err mt-0">{RIDE_SAID.nosync}</p>
        ) : null}
        <MeterFields now={targetsOf(athlete)} js="this.form.requestSubmit()" />
        <noscript>
          <div class="mt-3">
            <button type="submit">Save</button>
          </div>
        </noscript>
      </form>
      {needs ? (
        <form method="post" action={`${base}/settings/ride`} class="mt-4">
          <label for="ridelthr">{LTHR.label}</label>
          <input
            id="ridelthr"
            name="lthr"
            type="number"
            inputmode="numeric"
            min="100"
            max="230"
            step="1"
            required
            placeholder="165"
            value={athlete?.rideLthr ? String(athlete.rideLthr) : ""}
          />
          <p class="note">{LTHR.note}</p>
          {err ? <p class="err">{lthrErr(err)}</p> : null}
          <div class="cardfoot">
            <span>{LTHR.foot}</span>
            <button class="small" type="submit">
              Save
            </button>
          </div>
        </form>
      ) : null}
    </>
  );
}

/** Marks a plan as set by heart rate or power, and says what its rides are sent by. */
export function planRidesBy(plan: Plan, by: "power" | "hr", athlete: any, inside = false) {
  if (by === "hr") plan.goal.hr = true;
  else delete plan.goal.hr;
  setRideTargets(plan, by, rideHrZones(athlete), inside, athlete?.ftp || null);
}

/** Gives a plan in hand the rider's numbers as they are now (loadPlan reads them for a saved one). */
export function planNumbers(plan: Plan, athlete: any) {
  const t = thresholds(athlete);
  setRideTargets(plan, t.rideBy, t.rideHr, t.rideIn, t.ftp);
  setRunTargets(plan, t.pace, t.runBy === "hr" ? "hr" : "pace", t.hrZones);
}

/** Saves the choice; a plan or daily suggestions there already follow it. Returns false when the calendar couldn't be updated. */
export async function changeRideTargets(
  env: Env,
  owner: any,
  athlete: any,
  to: RideTargets,
  today: Day,
): Promise<boolean> {
  await setRideBy(env, to);
  const by = to.meter ? to.by : "hr";
  const st = await loadSuggest(env);
  if (st.prefs && !!st.prefs.hr !== (by === "hr")) {
    if (by === "hr") st.prefs.hr = true;
    else delete st.prefs.hr;
    if (!st.picks[today]?.sent) delete st.picks[today]; // picked again
    await saveSuggest(env, st, today);
  }
  const plan = await loadPlan(env);
  if (!plan) return true;
  // Without a power meter no single ride goes by watts either.
  if (!to.meter && plan.rideAt)
    plan.rideAt = Object.fromEntries(Object.entries(plan.rideAt).filter(([d]) => d < today));
  planRidesBy(plan, by, athlete, to.meter && !!to.in);
  hrRidesOnly(plan, today);
  let ok = true;
  if (owner) await syncPlan(owner.cred, plan, today).catch(() => (ok = false));
  await savePlan(env, plan);
  return ok;
}
