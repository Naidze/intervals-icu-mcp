// Whether the rider has a power meter, and what their rides go by: power (watts, from the FTP) or heart rate (bpm, from
// their heart rate zones). Asked on the goal page and in the daily suggestions setup, and changed in Settings. Kept in
// train:rideby (owner.ts); a plan carries it as goal.hr, so it only picks rides that work without power (plan.ts).

import type { Env, Plan } from "../types.js";
import { rideHrZones, setRideBy } from "./owner.js";
import { hrRidesOnly } from "./plan.js";
import { loadSuggest, saveSuggest } from "./suggest.js";
import { loadPlan, savePlan, setRideTargets, syncPlan } from "./sync.js";
import type { Day } from "../types.js";

export type RideTargets = { meter: boolean; by: "power" | "hr" };

/** The two questions, for a form of any page; without a meter there is no second one. js: an onchange handler. */
export function MeterFields({ now, js }: { now: RideTargets; js?: string }) {
  const Opt = ({ n, v, on, title, sub }: { n: string; v: string; on: boolean; title: string; sub: string }) => (
    <label class="opt">
      <input type="radio" name={n} value={v} checked={on} onchange={js} />
      <span>
        <b>{title}</b>
        <small>{sub}</small>
      </span>
    </label>
  );
  return (
    <div class="meterbox">
      <h3>Do you have a power meter?</h3>
      <div class="opts two">
        <Opt n="meter" v="yes" on={now.meter} title="Yes" sub="On the bike, or a smart trainer." />
        <Opt n="meter" v="no" on={!now.meter} title="No" sub="A heart rate strap or watch is enough." />
      </div>
      <div class="ridebybox">
        <h3>What should your rides go by?</h3>
        <div class="opts two">
          <Opt n="rideby" v="power" on={now.by === "power"} title="Power" sub="Steps in watts, from your FTP." />
          <Opt n="rideby" v="hr" on={now.by === "hr"} title="Heart rate" sub="Steps in bpm, from your heart rate zones." />
        </div>
      </div>
      <p class="note meterhr">Each step has a heart rate range. Rides made of very short, all-out efforts are left out, since your heart rate can't catch up with them.</p>
    </div>
  );
}
/** What the athlete has now, or what a form being shown again says. */
export const targetsOf = (athlete: any, form: any = null): RideTargets =>
  form?.get?.("meter") ? { meter: form.get("meter") !== "no", by: form.get("rideby") === "hr" ? "hr" : "power" } : { meter: athlete?.hasMeter !== false, by: athlete?.rideBy === "hr" && athlete?.hasMeter !== false ? "hr" : "power" };

/** Settings: the questions, and the threshold heart rate while there are no zones to take the bpm from. */
export function RideTargetsCard({ base, athlete, url }: { base: string; athlete: any; url: URL }) {
  const q = url.searchParams, err = q.get("lthrerr");
  const needs = athlete?.rideBy === "hr" && !rideHrZones(athlete);
  return (
    <>
      <form method="post" action={`${base}/settings/ride`}>
        {q.get("ride") === "saved" ? <p class="ok mt-0">Saved.</p> : q.get("ride") === "nosync" ? <p class="err mt-0">Saved, but Intervals.icu couldn't be reached. Press Sync now on the Plan page to update your calendar.</p> : null}
        <MeterFields now={targetsOf(athlete)} js="this.form.requestSubmit()" />
        <noscript>
          <div class="mt-3">
            <button type="submit">Save</button>
          </div>
        </noscript>
      </form>
      {needs ? (
        <form method="post" action={`${base}/settings/ride`} class="mt-4">
          <label for="ridelthr">Threshold heart rate (bpm)</label>
          <input id="ridelthr" name="lthr" type="number" inputmode="numeric" min="100" max="230" step="1" required placeholder="165" value={athlete?.rideLthr ? String(athlete.rideLthr) : ""} />
          <p class="note">You have no heart rate zones yet, so steps only say Z1 to Z5. This is the highest heart rate you can hold for about an hour. It sets your zones here and in Intervals.icu.</p>
          {err ? <p class="err">{err === "scope" ? "Intervals.icu didn't allow the change. Sign out and in again to give Watts Next access to your settings." : err === "bad" ? "Give a number from 100 to 230." : "Intervals.icu couldn't be reached. Try again in a minute."}</p> : null}
          <div class="cardfoot">
            <span>A test ride for it is in the library: Heart rate test 30 min.</span>
            <button class="small" type="submit">Save</button>
          </div>
        </form>
      ) : null}
    </>
  );
}

/** Marks a plan as set by heart rate or power, and says what its rides are sent by. */
export function planRidesBy(plan: Plan, by: "power" | "hr", athlete: any) {
  if (by === "hr") plan.goal.hr = true;
  else delete plan.goal.hr;
  setRideTargets(plan, by, rideHrZones(athlete));
}

/** Saves the choice; a plan or daily suggestions there already follow it. Returns false when the calendar couldn't be updated. */
export async function changeRideTargets(env: Env, owner: any, athlete: any, to: RideTargets, today: Day): Promise<boolean> {
  await setRideBy(env, to.meter, to.by);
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
  planRidesBy(plan, by, athlete);
  hrRidesOnly(plan, today);
  let ok = true;
  if (owner) await syncPlan(owner.cred, plan, today).catch(() => (ok = false));
  await savePlan(env, plan);
  return ok;
}
