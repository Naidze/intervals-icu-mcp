// A "New" card on Today, once, for riders who were here before a feature they should know about. It stands where
// First steps (firststeps.tsx) does and only when that isn't there, so new riders don't get it. One at a time.

import { usesGarmin } from "./account.js";
import type { Env } from "../types.js";
import { setRideBy } from "./owner.js";
import { isRunGoal } from "./methods.js";
import type { Prefs } from "./suggest.js";
import { bodyIn, noNights, sleepIn } from "./wear.js";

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

/** Whether they wear a watch or ring (wear.tsx): for riders never asked, whose account has no sleep or heart rate data. */
export function wearNews({ base, athlete, owner }: any, icu: any) {
  if (!athlete || athlete.wears || usesGarmin(owner) || owner?.garminKept || !icu || bodyIn(icu)) return null;
  return (
    <section class="fsteps news" aria-labelledby="news-h">
      <p class="eyebrow">New</p>
      <h2 id="news-h">Do you wear a watch or ring?</h2>
      <p>No sleep or resting heart rate comes in for you. Without a watch that's fine: a quick morning check-in takes its place.</p>
      <form method="post" action={`${base}/settings/wear`}>
        <input type="hidden" name="back" value="today" />
        <button class="ghost small" type="submit" name="wear" value="night">
          Day and night
        </button>
        <button class="ghost small" type="submit" name="wear" value="train">
          Only to train
        </button>
        <button class="ghost small" type="submit" name="wear" value="no">
          No
        </button>
      </form>
    </section>
  );
}

/** Sleep data from a rider who said they wear nothing at night: it counts already, this brings their answer up to date. */
export function sleepNews({ base, athlete, owner }: any, icu: any) {
  if (!noNights(athlete) || athlete.wearsSeen || usesGarmin(owner) || owner?.garminKept || !sleepIn(icu)) return null;
  return (
    <section class="fsteps news" aria-labelledby="news-h">
      <p class="eyebrow">New</p>
      <h2 id="news-h">Your watch data is coming in</h2>
      <p>Your sleep now counts towards how ready you are, with nothing to turn on. Do you wear a watch or ring at night now?</p>
      <form method="post" action={`${base}/settings/wear`}>
        <input type="hidden" name="back" value="today" />
        <button class="small" type="submit" name="wear" value="night">
          Yes, I do
        </button>
        <button class="ghost small" type="submit" name="wear" value={athlete.wears}>
          No
        </button>
      </form>
    </section>
  );
}

/** The lessons (learn.tsx): until the rider has opened them from here, said no, or done one. l: watts:learn. */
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

/** The two optional keys and the Set up page: for riders who had their first steps before those spoke of the keys. */
export function setupNews({ base, athlete, owner, claudeKey }: any) {
  const garmin = !usesGarmin(owner) && !owner?.garminOff && !noNights(athlete), claude = !claudeKey;
  if (!athlete || (!garmin && !claude)) return null;
  const G = "A Garmin key adds Body Battery, stress and Garmin-style readiness.", C = "An Anthropic key makes your coach quicker, usually for under $1 a month.";
  return (
    <section class="fsteps news" aria-labelledby="news-h">
      <p class="eyebrow">New</p>
      <h2 id="news-h">Get more out of Watts Next</h2>
      <p>
        {[garmin ? G : "", claude ? C : ""].filter(Boolean).join(" ")} {garmin && claude ? "Both are" : "It's"} optional, and the setup guide shows how.
      </p>
      <form method="post" action={`${base}/news`}>
        <button class="small" type="submit" name="setup" value="open">
          Show me how
        </button>
        <button class="ghost small" type="submit" name="setup" value="no">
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
