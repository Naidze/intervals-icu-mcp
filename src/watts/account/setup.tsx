// Set up (/setup): everything a rider can connect or fill in, in order, with how to do it: devices in Intervals.icu, their
// numbers, Garmin, the optional Anthropic key and the phone. This is the one full list (setupSteps in firststeps.tsx): Today only
// shows its next step. Reached from there, the "New" card (news.tsx) and Settings. Garmin and the key form are the ones from Settings and come back here (keyPage).

import type { Child } from "../../jsx.js";
import { DeviceGuide, DeviceNotes } from "./connectguide.js";
import { PhoneText, SeenRows, StepsDone, loadTicks, lookAround, markStep, nextStep, setupSteps } from "./firststeps.js";
import { ActRow, OPEN_JS, wattsPage } from "../ui/layout.js";
import { appsOn, garminRefuses, offs } from "./devices.js";
import { TurnOnFlash, TurnOnRows } from "./devicescard.js";
import { GarminConnect, garminOffered, garminReceived } from "../garmin/garmincard.js";
import { HistoryStep, hasGarmin, lookHistory } from "../garmin/history.js";
import { noNights } from "../readiness/wear.js";
import { withTimeout } from "../timeout.js";
import { refreshAthlete } from "./owner.js";
import { loadPlan } from "../plan/sync.js";
import { loadPush } from "../messages/push.js";
import { ClaudeCard } from "./settingspage.js";
import { fmtPace, paceAt } from "../workouts/sport.js";
import { loadSuggest } from "../today/suggest.js";

/** Where the key form goes back to: the page it was on. */
export const keyPage = (form: any) => (form.get("back") === "setup" ? "/setup" : "/settings");

// A page opened from a step (Garmin, Intervals.icu, MyWhoosh...): when the rider comes back, this one is read again, so
// what they connected shows without a reload. It opens where they were, or at the top of the step once the brand is
// connected. Not when something is typed in a key field. data-ask: tells the server that Garmin's page was opened.
const BACK_JS = `
(function () {
  var at = "",
    s = document.querySelector(".setup");
  if (!s) return;
  s.addEventListener("click", function (e) {
    var a = e.target.closest("a[target=_blank]");
    if (!a) return;
    var d = a.closest("details[id]");
    at = d ? d.id : "";
    if (a.dataset.ask && navigator.sendBeacon) {
      var f = new FormData();
      f.set("do", "asked");
      navigator.sendBeacon(a.dataset.ask, f);
    }
  });
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState !== "visible" || !at) return;
    var typed = [].some.call(s.querySelectorAll("input:not([type=hidden])"), function (i) {
      return i.type !== "checkbox" && i.type !== "radio" && i.value !== i.defaultValue;
    });
    if (typed) return;
    location.replace(location.pathname + "?back=" + Date.now() + "#" + at);
  });
  var d = location.hash.indexOf("#dev-") === 0 && document.getElementById(location.hash.slice(1));
  if (d && d.dataset.on && /[?]back=/.test(location.search)) location.replace("#connect");
})();
`;

export const SETUP_TITLE = "Set up Watts Next",
  SETUP_SUB = "Two things are needed. The rest is optional and can wait.";

/** Everything the guide goes by, looked up when it opens. ua: the browser, "app" in the phone app. */
export async function openSetup(
  { env, base, owner, athlete, isOwner, claudeKey }: any,
  today: string,
  ua: string,
  again: boolean,
) {
  const [fresh, seen, push, start, plan, apps, received] = await Promise.all([
    owner && Date.now() - (athlete?.at || 0) > (again ? 3e3 : 60e3)
      ? withTimeout(refreshAthlete(env, owner), 2500, "athlete").catch(() => null)
      : null,
    owner ? lookAround(owner, today) : null,
    loadPush(env).catch(() => null),
    isOwner ? null : loadTicks(env),
    loadPlan(env),
    owner ? appsOn(owner) : null,
    garminReceived(env, owner, today).catch(() => null),
  ]);
  const a = fresh || athlete;
  const sends: string[] = a?.sendsTo || [],
    arrives = !!seen?.acts && seen.acts.rides + seen.acts.runs > 0;
  // What's connected, by its row in the device guide. Garmin's history is looked up once Garmin is.
  const on = [...(a?.links || []).filter((l: any) => l.id !== "strava").map((l: any) => l.id), ...(apps || [])];
  const nights = !noNights(a),
    noOut = offs(a?.links, nights).some((x) => x.parts.includes("out"));
  const history =
    owner && hasGarmin(a?.links) ? await lookHistory(env, owner, a.links, today, true).catch(() => null) : null;
  const connected = (arrives || !!apps?.length) && !noOut;
  const speed = a?.runPace || a?.myPace;
  // Activities coming in, or an app that says so, means a device is connected: tick it off, so Today moves on too. Not
  // while a switch for planned workouts is still off.
  if (connected && start && !start.off && !start.done.includes("device")) {
    await markStep(env, "device").catch(() => null);
    start.done.push("device");
  }
  const sport = plan ? null : (await loadSuggest(env).catch(() => null))?.prefs?.sport;
  const steps = setupSteps({
    base,
    owner,
    athlete: a,
    claudeKey,
    canGarmin: garminOffered(env, owner),
    start,
    plan,
    sport,
    push,
    ua,
    history,
  });
  if (connected) steps[0].done = true;
  const older =
    history?.depth !== "short"
      ? null
      : history.pasted
        ? ("coming" as const)
        : history.asked
          ? ("asked" as const)
          : ("open" as const);
  return {
    a,
    start,
    steps,
    open: nextStep(steps)?.id,
    seen,
    older,
    history,
    push,
    received,
    sends,
    arrives,
    noOut,
    speed,
    on,
  };
}
type Setup = Awaited<ReturnType<typeof openSetup>>;

/** What's inside each step; the others show their text and button. The app draws Garmin, the key and the phone its own way. */
export function stepInside(
  { env, base, owner, isOwner, claudeKey }: any,
  { a, steps, history, push, received, sends, arrives, noOut, speed, on }: Setup,
  page: { url: URL; today: string; ua: string } | null,
): Partial<Record<string, Child>> {
  const inside: Partial<Record<string, Child>> = {
    device: (
      <>
        <p>
          Watts Next talks to your watch, bike computer and training apps through Intervals.icu. Connect everything you
          use there: rides and sleep come in, and your workouts go out.
        </p>
        {page ? <TurnOnFlash url={page.url} /> : null}
        <TurnOnRows base={base} links={a?.links} athlete={a} back="setup" />
        {sends.length ? (
          <p class="ok">Your workouts already go to {sends.join(", ")}.</p>
        ) : arrives && !noOut ? (
          <p>Your activities already come in.</p>
        ) : null}
        {garminRefuses(a?.links) ? (
          <ActRow
            title="Garmin doesn't get your workouts yet"
            sub="In Intervals.icu, disconnect Garmin, connect it again and allow everything it asks for."
            button="Show me"
            href={`${base}/setup#dev-garmin`}
          />
        ) : null}
        <DeviceGuide on={on} />
        <DeviceNotes />
      </>
    ),
    numbers: (
      <>
        <p>
          Your workouts are set from these. Don't know them? Choose a plan that starts with a test, and Watts Next fills
          them in from the result.
        </p>
        <ActRow
          title="Cycling FTP"
          sub={a?.ftp ? `${a.ftp} W` : "The watts you could hold for about an hour"}
          button={a?.ftp ? "Change" : "Add"}
          href={`${base}/settings#ftp`}
        />
        <ActRow
          title="No power meter?"
          sub="Set your rides by heart rate instead"
          button="Set up"
          href={`${base}/settings#ridetargets`}
        />
        <ActRow
          title="Running pace"
          sub={speed ? `${fmtPace(paceAt(100, speed))} /km` : "A recent race time is enough"}
          button={speed ? "Change" : "Add"}
          href={`${base}/settings#pace`}
        />
      </>
    ),
    history: history ? <HistoryStep base={base} h={history} /> : undefined,
    garmin:
      page && garminOffered(env, owner) ? (
        <GarminConnect base={base} owner={owner} got={received} today={page.today} url={page.url} back="setup" />
      ) : undefined,
    claude: page ? (
      <ClaudeCard
        base={base}
        url={page.url}
        use={null}
        claudeKey={claudeKey}
        isOwner={isOwner}
        showUse={false}
        back="setup"
      />
    ) : undefined,
    phone: page ? (
      <>
        <p>
          <PhoneText ua={page.ua} />
        </p>
        <ActRow
          title="Notifications"
          sub={push?.subs.length ? "On" : "Off"}
          button="Open"
          href={`${base}/settings#notifications`}
        />
      </>
    ) : undefined,
  };
  for (const p of steps)
    inside[p.id] ||= (
      <>
        <p>{p.text}</p>
        {p.go && !p.done ? <p>{p.go}</p> : null}
      </>
    );
  return inside;
}

export async function setupGuide(ctx: any, today: string, ua: string) {
  const { base, url } = ctx;
  // Riders come back here right after changing something in Intervals.icu: read it again, not the hourly copy.
  const now = await openSetup(ctx, today, ua, url.searchParams.has("back") || url.searchParams.has("on")),
    inside = stepInside(ctx, now, { url, today, ua });
  const { a, start, steps, open, seen, older } = now;
  return wattsPage(
    base,
    "Set up",
    <div class="tday learn setup">
      <h1>{SETUP_TITLE}</h1>
      <p class="sub">{SETUP_SUB}</p>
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
              {inside[p.id]}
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
      {seen ? <SeenRows base={base} athlete={a} seen={seen} older={older} /> : null}
      <script dangerouslySetInnerHTML={{ __html: OPEN_JS }} />
      <script dangerouslySetInnerHTML={{ __html: BACK_JS }} />
    </div>,
    { active: "/settings" },
  );
}
