// The Garmin connection in Settings: connect, what came in last, pause, and disconnect (garminroutes.ts). Shown where Garmin's
// app keys are set, for the owner only for now. It says "Garmin" and the device's name with the data, as Garmin asks.

import { garminAppReady } from "../garmin/connect.js";
import { addDays } from "../util.js";
import { dayLabel } from "./days.js";
import { HISTORY_DAYS } from "./garminlink.js";
import { KEEP_DAYS } from "./garminplan.js";
import { dayKey } from "./garminsent.js";
import { garminName } from "./garmincredit.js";
import { getSnapshot } from "./garminready.js";
import { ActRow } from "./layout.js";
import type { Day, Env } from "../types.js";

export const garminOffered = (env: Env, isOwner: boolean, owner: any) => isOwner && !!owner?.athleteId && garminAppReady(env);

const DAYS = 14;
/** What the card shows: the last fortnight's records, newest first, and the key's numbers for today while there's a key. */
export async function garminReceived(env: Env, owner: any, today: Day) {
  if (!owner?.garminLink) return null;
  const days = Array.from({ length: DAYS }, (_, i) => addDays(today, 1 - i)); // a watch abroad may be a day ahead
  const [recs, key] = await Promise.all([Promise.all(days.map((d) => env.USERS.get<any>(dayKey(d), "json").catch(() => null))), owner.garminKey ? getSnapshot(env, today) : null]);
  return { days: days.map((d, i): [Day, any] => [d, recs[i]]).filter((x) => x[1]), key };
}
type Received = Awaited<ReturnType<typeof garminReceived>>;

// Garmin's words for what a rider can leave out on its consent page.
const NEEDS: [string, string][] = [["HEALTH_EXPORT", "health data"], ["ACTIVITY_EXPORT", "activities"]];

/** Garmin's numbers for today from the connection next to the personal key's, while both are there. */
function Compare({ got, today }: { got: NonNullable<Received>; today: Day }) {
  const r = got.days.find(([d]) => d === today)?.[1], k = got.key;
  if (!r || !k) return null;
  const rows: [string, any, any][] = [
    ["Sleep score", r.sleep?.score, k.sleep?.lastNight ? k.sleep.score : null],
    ["Sleep, minutes", r.sleep?.secs && Math.round(r.sleep.secs / 60), k.sleep?.lastNight && k.sleep.secs ? Math.round(k.sleep.secs / 60) : null],
    ["HRV, ms", r.hrv?.avg, k.hrv?.d === today ? k.hrv.last : null],
    ["Resting heart rate", r.daily?.restingHR, k.rhr?.d === today ? k.rhr.now : null],
    ["Body Battery, high", r.stress?.bbHigh, k.bb?.high],
    ["Stress, average", r.daily?.stressAvg, k.stress?.days?.find((x: any[]) => x[0] === today)?.[1]],
  ];
  return (
    <details class="stepsx mt-5">
      <summary>
        <span>Compare with your key</span>
        <em>Today</em>
      </summary>
      <div class="setin">
        <table class="hrz">
          <thead>
            <tr><th></th><th>Connected</th><th>Key</th></tr>
          </thead>
          <tbody>
            {rows.map(([name, a, b]) => (
              <tr><td>{name}</td><td>{a ?? "–"}</td><td>{b ?? "–"}</td></tr>
            ))}
          </tbody>
        </table>
        <p class="note">Your key's numbers are used for as long as you keep it.</p>
      </div>
    </details>
  );
}

const SAID: Record<string, string> = {
  on: "Garmin is connected.",
  off: "Garmin is disconnected, and what it sent is deleted.",
  paused: "Garmin is paused. What's already here stays.",
  resumed: "Garmin is on again. New data comes in with your next sync.",
};
// Asked before it happens; the row says it in short.
const GONE = "This deletes the sleep, HRV, stress and Body Battery that Garmin sent, and the times, scores and readiness that came only from it.";
const STAYS = "Your plan, finished workouts, own ratings and everything from Intervals.icu stay.";
const FOREVER = "It can't be undone: Garmin may not send it again when you reconnect.";

/** The month before the connection: asked for when connecting, and here when that didn't work or some of it is left. */
function History({ base, link, today }: { base: string; link: any; today: Day }) {
  const h = link.history, on = h?.at?.slice(0, 10);
  if (h && !h.left.length) return on >= addDays(today, -1) ? <p class="note">Garmin is sending your last {HISTORY_DAYS} days. It can take a while.</p> : null;
  const sub = h?.denied
    ? `Garmin didn't allow it. "Historical Data" may be off for Watts Next: turn it on in Garmin Connect, under connected apps, then try again.`
    : h
      ? "Garmin didn't take the whole request. Try again in a minute."
      : `Sleep, HRV, Body Battery and activities from the ${HISTORY_DAYS} days before you connected.`;
  return <ActRow title="Get your last month" sub={sub} button={h ? "Try again" : "Get it"} action={`${base}/garmin/history`} label="Get your last month from Garmin" />;
}

// Garmin's own picture for its app, unaltered and never under 88 px high (its brand rules); it goes where the connection is
// made or shown, not in small lists.
const Tile = ({ children }: { children: any }) => (
  <div class="gtile">
    <img src="/watts-next/garmin-connect.png" width="88" height="88" alt="Garmin Connect" />
    <p class="m-0">{children}</p>
  </div>
);

export function GarminConnect({ base, owner, got, today, url }: { base: string; owner: any; got: Received; today: Day; url: URL }) {
  const link = owner.garminLink, err = url.searchParams.get("glinkerr"), said = url.searchParams.get("glink");
  const flash = err ? <p class="err mt-0">{err}</p> : SAID[said!] ? <p class="ok mt-0">{SAID[said!]}</p> : null;
  if (!link)
    return (
      <>
        {flash}
        <Tile>
          <b>Garmin Connect™</b>
          <span class="note block m-0">New sleep, HRV, Body Battery and activities come in by themselves.</span>
        </Tile>
        <ActRow title="Connect Garmin" sub="Sign in on Garmin's own page and choose what to share." button="Connect" href={`${base}/garmin/connect`} label="Connect Garmin" />
      </>
    );
  const last = got?.days[0], acts = (got?.days || []).flatMap(([, r]) => Object.values<any>(r.acts || {})).sort((a, b) => b.start - a.start), device = acts.find((a) => a.device)?.device;
  const missing = NEEDS.filter(([p]) => link.permissions?.length && !link.permissions.includes(p)).map(([, name]) => name);
  return (
    <>
      {flash}
      <Tile>
        <b>{link.paused ? "Garmin Connect™ is paused" : "Connected to Garmin Connect™"}</b>
        <span class="note block m-0">{last ? `Latest data: ${dayLabel(last[0])}${device ? `, ${garminName(device)}` : ""}` : link.paused ? "Nothing new comes in" : "Waiting for your next sync"}</span>
      </Tile>
      {missing.length ? <p class="note">You didn't share {missing.join(" and ")} on Garmin's page. To change that, disconnect and connect again.</p> : null}
      {last || link.paused ? null : <p class="note">Garmin sends data when your watch or bike computer syncs. Until then your numbers come from where they do today.</p>}
      {link.paused ? null : <History base={base} link={link} today={today} />}
      {link.paused ? (
        <ActRow title="Turn Garmin back on" sub="New data comes in again with your next sync. What Garmin sent while it was paused isn't added." button="Resume" action={`${base}/garmin/resume`} label="Resume Garmin" />
      ) : (
        <ActRow title="Pause Garmin" sub={`New data stops coming in, and what's here stays. Like all Garmin data, each day is kept for ${KEEP_DAYS} days.`} button="Pause" action={`${base}/garmin/pause`} label="Pause Garmin" />
      )}
      <form class="actrow" method="post" action={`${base}/garmin/disconnect`} onsubmit={`return confirm(${JSON.stringify(`Disconnect Garmin and delete its data? ${GONE} ${STAYS} ${FOREVER}`)})`}>
        <span>
          <b>Disconnect and delete</b>
          <small>Deletes everything Garmin sent, and the times and scores that came only from it. Your plan and finished workouts stay. This can't be undone.</small>
        </span>
        <button class="ghost small" type="submit" aria-label="Disconnect Garmin and delete its data">
          Disconnect
        </button>
      </form>
      {got ? <Compare got={got} today={today} /> : null}
    </>
  );
}
