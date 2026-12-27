// Set up (/setup): everything a rider can connect or fill in, in order, with how to do it: devices in Intervals.icu, their
// numbers, the two optional keys and the phone. This is the one full list (setupSteps in firststeps.tsx): Today only
// shows its next step. Reached from there, the "New" card (news.tsx) and Settings. The key forms are the ones from Settings and come back here (keyPage).

import type { Child } from "./jsx.js";
import { DeviceGuide, DeviceNotes } from "./connectguide.js";
import { PhoneText, SeenRows, StepsDone, loadTicks, lookAround, markStep, nextStep, setupSteps } from "./firststeps.js";
import { ActRow, OPEN_JS, wattsPage } from "./layout.js";
import { withTimeout } from "./timeout.js";
import { refreshAthlete } from "./owner.js";
import { loadPlan } from "./sync.js";
import { loadPush } from "./push.js";
import { ClaudeCard, GarminCard } from "./settingspage.js";
import { fmtPace, paceAt } from "./sport.js";
import { loadSuggest } from "./suggest.js";

/** Where a key form goes back to: the page it was on. */
export const keyPage = (form: any) => (form.get("back") === "setup" ? "/setup" : "/settings");

export async function setupGuide({ env, base, url, owner, athlete, isOwner, claudeKey }: any, today: string, ua: string) {
  // Riders come back here right after changing something in Intervals.icu: read it again, not the hourly copy.
  const [fresh, seen, push, start, plan] = await Promise.all([
    owner && Date.now() - (athlete?.at || 0) > 60e3 ? withTimeout(refreshAthlete(env, owner), 2500, "athlete").catch(() => null) : null,
    owner ? lookAround(owner, today) : null,
    loadPush(env).catch(() => null),
    isOwner ? null : loadTicks(env),
    loadPlan(env),
  ]);
  const a = fresh || athlete;
  const sends: string[] = a?.sendsTo || [], arrives = !!seen?.acts && seen.acts.rides + seen.acts.runs > 0;
  const speed = a?.runPace || a?.myPace;
  // Activities coming in means a device is connected: tick it off, so Today moves on too.
  if (arrives && start && !start.off && !start.done.includes("device")) {
    await markStep(env, "device").catch(() => null);
    start.done.push("device");
  }
  const sport = plan ? null : (await loadSuggest(env).catch(() => null))?.prefs?.sport;
  const steps = setupSteps({ base, owner, athlete: a, claudeKey, start, plan, sport, push, ua });
  if (arrives) steps[0].done = true;
  // What's inside each step; the others show their text and button.
  const inside: Partial<Record<string, Child>> = {
    device: (
      <>
        <p>Watts Next talks to your watch, bike computer and training apps through Intervals.icu. Connect everything you use there: rides and sleep come in, and your workouts go out.</p>
        {sends.length ? (
          <p class="ok">Your workouts already go to {sends.join(", ")}.</p>
        ) : arrives ? (
          <p>Your activities already come in. If your workouts don't show up on your device, check its box for planned workouts.</p>
        ) : null}
        <DeviceGuide />
        <DeviceNotes />
      </>
    ),
    numbers: (
      <>
        <p>Your workouts are set from these. Don't know them? Choose a plan that starts with a test, and Watts Next fills them in from the result.</p>
        <ActRow title="Cycling FTP" sub={a?.ftp ? `${a.ftp} W` : "The watts you could hold for about an hour"} button={a?.ftp ? "Change" : "Add"} href={`${base}/settings#ftp`} />
        <ActRow title="No power meter?" sub="Set your rides by heart rate instead" button="Set up" href={`${base}/settings#ridetargets`} />
        <ActRow title="Running pace" sub={speed ? `${fmtPace(paceAt(100, speed))} /km` : "A recent race time is enough"} button={speed ? "Change" : "Add"} href={`${base}/settings#pace`} />
      </>
    ),
    garmin: <GarminCard base={base} owner={owner} url={url} rider={!isOwner} back="setup" />,
    claude: <ClaudeCard base={base} url={url} use={null} claudeKey={claudeKey} isOwner={isOwner} showUse={false} back="setup" />,
    phone: (
      <>
        <p>
          <PhoneText ua={ua} />
        </p>
        <ActRow title="Notifications" sub={push?.subs.length ? "On" : "Off"} button="Open" href={`${base}/settings#notifications`} />
      </>
    ),
  };
  const open = nextStep(steps)?.id;
  return wattsPage(
    base,
    "Set up",
    <div class="tday learn setup">
      <h1>Set up Watts Next</h1>
      <p class="sub">Two things are needed. The rest is optional and can wait.</p>
      <StepsDone steps={steps} />
      <section>
        {steps.map((p, i) => (
          <details class={`lsn${p.done ? " did" : ""}`} id={p.at} name="setup" open={p.id === open}>
            <summary>
              <i aria-hidden="true">{p.done ? "✓" : i + 1}</i>
              <b>
                {p.title}
                <small>{p.done ? (p.skipped ? "Skipped" : "Done") : p.tag}</small>
              </b>
            </summary>
            <div class="lsn-in">
              {inside[p.id] || (
                <>
                  <p>{p.text}</p>
                  {p.go && !p.done ? <p>{p.go}</p> : null}
                </>
              )}
              {start && !start.off && !p.done && !p.waits ? (
                <form class="fs-tick" method="post" action={`${base}/first-steps`}>
                  <input type="hidden" name="back" value="setup" />
                  <button class="ghost small" type="submit" name="step" value={p.id}>
                    {p.skip === "Skip" ? "Skip this step" : p.skip}
                  </button>
                </form>
              ) : null}
            </div>
          </details>
        ))}
      </section>
      {seen ? <SeenRows base={base} athlete={a} seen={seen} /> : null}
      <script dangerouslySetInnerHTML={{ __html: OPEN_JS }} />
    </div>,
    { active: "/settings" }
  );
}
