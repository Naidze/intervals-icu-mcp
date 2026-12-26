// A "New" card on Today, once, for riders who were here before a feature they should know about. It stands where
// First steps (firststeps.tsx) does and only when that isn't there, so new riders don't get it. One at a time.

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

/** The lessons (learn.tsx): until the rider has opened them from here, said no, or done one. l: train:learn. */
export function learnNews({ base, athlete }: any, l: unknown) {
  if (!athlete || l) return null;
  return (
    <section class="fsteps news" aria-labelledby="news-h">
      <p class="eyebrow">New</p>
      <h2 id="news-h">Lessons you can play with</h2>
      <p>Zones, tests, training load and rest: six short lessons, with something to try and a quick question in each.</p>
      <form method="post" action={`${base}/news`}>
        <button class="small" type="submit" name="learn" value="open">
          Take a look
        </button>
        <button class="ghost small" type="submit" name="learn" value="no">
          No thanks
        </button>
      </form>
    </section>
  );
}

/** "Keep watts": the answer is saved as power, so the card doesn't come back. */
export async function keepWatts(env: Env, athlete: any) {
  if (athlete?.hasMeter == null) await setRideBy(env, { meter: true, by: "power" });
}
