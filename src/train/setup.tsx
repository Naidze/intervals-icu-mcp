// Set up (/setup): everything a rider can connect or fill in, in order, with how to do it: devices in Intervals.icu, their
// numbers, the two optional keys and the phone. Reached from the first steps on Today, the "New" card (news.tsx) and
// Settings. The key forms are the ones from Settings and come back here (keyPage).

import type { Child } from "./jsx.js";
import { DeviceGuide, DeviceNotes } from "./connectguide.js";
import { PhoneText, SeenRows, lookAround } from "./firststeps.js";
import { ActRow, OPEN_JS, trainPage } from "./layout.js";
import { withTimeout } from "./gemini.js";
import { refreshAthlete } from "./owner.js";
import { loadPush } from "./push.js";
import { ClaudeCard, GarminCard } from "./settingspage.js";
import { fmtPace, paceAt } from "./sport.js";

/** Where a key form goes back to: the page it was on. */
export const keyPage = (form: any) => (form.get("back") === "setup" ? "/setup" : "/settings");

interface Part {
  id: string;
  title: string;
  tag: string;
  done: boolean;
  body: Child;
}

export async function setupGuide({ env, base, url, owner, athlete, isOwner, claudeKey }: any, today: string, ua: string) {
  // Riders come back here right after changing something in Intervals.icu: read it again, not the hourly copy.
  const [fresh, seen, push] = await Promise.all([
    owner && Date.now() - (athlete?.at || 0) > 60e3 ? withTimeout(refreshAthlete(env, owner), 2500, "athlete").catch(() => null) : null,
    owner ? lookAround(owner, today) : null,
    loadPush(env).catch(() => null),
  ]);
  const a = fresh || athlete;
  const sends: string[] = a?.sendsTo || [], arrives = !!seen?.acts && seen.acts.rides + seen.acts.runs > 0;
  const speed = a?.runPace || a?.myPace, hr = a?.rideLthr || a?.runLthr;
  const parts: Part[] = [
    {
      id: "connect",
      title: "Connect your devices",
      tag: "Needed",
      done: sends.length > 0 || arrives,
      body: (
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
    },
    {
      id: "numbers",
      title: "Your numbers",
      tag: "Needed, or do a test",
      done: !!(a?.ftp || speed || hr),
      body: (
        <>
          <p>Your workouts are set from these. Don't know them? Choose a plan that starts with a test, and Watts Next fills them in from the result.</p>
          <ActRow title="Cycling FTP" sub={a?.ftp ? `${a.ftp} W` : "The watts you could hold for about an hour"} button={a?.ftp ? "Change" : "Add"} href={`${base}/settings#ftp`} />
          <ActRow title="No power meter?" sub="Set your rides by heart rate instead" button="Set up" href={`${base}/settings#ridetargets`} />
          <ActRow title="Running pace" sub={speed ? `${fmtPace(paceAt(100, speed))} /km` : "A recent race time is enough"} button={speed ? "Change" : "Add"} href={`${base}/settings#pace`} />
        </>
      ),
    },
    {
      id: "garmin",
      title: "Garmin key",
      tag: "Optional, Garmin only",
      done: !!owner?.garminKey,
      body: <GarminCard base={base} owner={owner} url={url} rider={!isOwner} back="setup" />,
    },
    {
      id: "claude",
      title: "Anthropic key for your coach",
      tag: "Optional",
      done: !!claudeKey,
      body: <ClaudeCard base={base} url={url} use={null} claudeKey={claudeKey} isOwner={isOwner} showUse={false} back="setup" />,
    },
    {
      id: "phone",
      title: "Put it on your phone",
      tag: "Optional",
      done: !!push?.subs.length,
      body: (
        <>
          <p>
            <PhoneText ua={ua} />
          </p>
          <ActRow title="Notifications" sub={push?.subs.length ? "On" : "Off"} button="Open" href={`${base}/settings#notifications`} />
        </>
      ),
    },
  ];
  const open = parts.find((p) => !p.done)?.id;
  return trainPage(
    base,
    "Set up",
    <div class="tday learn setup">
      <h1>Set up Watts Next</h1>
      <p class="sub">Two things are needed. The rest is optional and can wait.</p>
      <section>
        {parts.map((p, i) => (
          <details class={`lsn${p.done ? " did" : ""}`} id={p.id} name="setup" open={p.id === open}>
            <summary>
              <i aria-hidden="true">{p.done ? "✓" : i + 1}</i>
              <b>
                {p.title}
                <small>{p.done ? "Done" : p.tag}</small>
              </b>
            </summary>
            <div class="lsn-in">{p.body}</div>
          </details>
        ))}
      </section>
      {seen ? <SeenRows base={base} athlete={a} seen={seen} /> : null}
      <script dangerouslySetInnerHTML={{ __html: OPEN_JS }} />
    </div>,
    { active: "/settings" }
  );
}
