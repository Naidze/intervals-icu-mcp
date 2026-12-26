// A "New" card on Today, once, for riders who were here before a feature that needs a choice from them. It stands where
// First steps (firststeps.tsx) does and only when that isn't there, so new riders don't get it.

import type { Env } from "../types.js";
import { setRideBy } from "./owner.js";
import { isRunGoal } from "./plan.js";
import type { Prefs } from "./suggest.js";

/** Rides by heart rate: until the rider has said whether they have a power meter (here, in Settings or on a goal). */
export function rideNews({ base, athlete }: any, { plan = null, prefs = null }: { plan?: any; prefs?: Prefs | null }) {
  const runsOnly = plan ? isRunGoal(plan.goal) : prefs?.sport === "run";
  if (!athlete || athlete.hasMeter != null || runsOnly) return null;
  return (
    <section class="fsteps news" aria-labelledby="news-h">
      <p class="eyebrow">New</p>
      <h2 id="news-h">Ride by heart rate</h2>
      <p>No power meter, or only on your trainer? Your rides can now show bpm instead of watts.</p>
      <form method="post" action={`${base}/news`}>
        <a class="btn small" href={`${base}/settings#ridetargets`}>
          Set it up
        </a>
        <button class="ghost small" type="submit">
          Keep watts
        </button>
      </form>
    </section>
  );
}

/** "Keep watts": the answer is saved as power, so the card doesn't come back. */
export async function keepWatts(env: Env, athlete: any) {
  if (athlete?.hasMeter == null) await setRideBy(env, { meter: true, by: "power" });
}
