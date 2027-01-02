// The Garmin connection in Settings: connect, what came in last, pause, and disconnect (garminroutes.ts). Shown where Garmin's
// app keys are set. It says "Garmin" and the device's name with the data, as Garmin asks.

import { garminAppReady } from "../../garmin/connect.js";
import { addDays } from "../../util.js";
import { dayLabel } from "../days.js";
import { HISTORY_DAYS, mayAskHistory } from "./garminlink.js";
import { KEEP_DAYS } from "./garminplan.js";
import { dayKey } from "./garminsent.js";
import { garminName } from "./garmincredit.js";
import { ActRow } from "../ui/layout.js";
import type { Day, Env } from "../../types.js";

export const garminOffered = (env: Env, owner: any) => !!owner?.athleteId && garminAppReady(env);

const DAYS = 14;
/** What the card shows: the last fortnight's records, newest first. */
export async function garminReceived(env: Env, owner: any, today: Day) {
  if (!owner?.garminLink) return null;
  const days = Array.from({ length: DAYS }, (_, i) => addDays(today, 1 - i)); // a watch abroad may be a day ahead
  const recs = await Promise.all(days.map((d) => env.USERS.get<any>(dayKey(d), "json").catch(() => null)));
  return days.map((d, i): [Day, any] => [d, recs[i]]).filter((x) => x[1]);
}
type Received = Awaited<ReturnType<typeof garminReceived>>;

// Garmin's words for what a rider can leave out on its consent page.
const NEEDS: [string, string][] = [
  ["HEALTH_EXPORT", "health data"],
  ["ACTIVITY_EXPORT", "activities"],
];

export const SAID: Record<string, string> = {
  on: "Garmin is connected.",
  off: "Garmin is disconnected, and what it sent is deleted.",
  paused: "Garmin is paused. What's already here stays.",
  resumed: "Garmin is on again. New data comes in with your next sync.",
};
// Asked before it happens; the row says it in short.
const GONE =
  "This deletes the sleep, HRV, stress and Body Battery that Garmin sent, and the times, scores and readiness that came only from it.";
const STAYS = "Your plan, finished workouts, own ratings and everything from Intervals.icu stay.";
const FOREVER = "It can't be undone: Garmin doesn't send it again when you reconnect.";

/** The month before the connection: asked for when connecting, and here when that didn't work or some of it is left. */
function historyRow(
  link: any,
  today: Day,
): { note: string } | { title: string; sub: string; button: string; label: string } | null {
  const h = link.history,
    on = h?.at?.slice(0, 10);
  if (h && !h.left.length)
    return on >= addDays(today, -1)
      ? { note: `Garmin is sending your last ${HISTORY_DAYS} days. It can take a while.` }
      : null;
  const sub = h?.denied
    ? `Garmin didn't allow it. "Historical Data" may be off for Watts Next: turn it on in Garmin Connect, under connected apps, then try again.`
    : h
      ? "Garmin didn't take the whole request. Try again in a minute."
      : `Sleep, HRV, Body Battery and activities from the ${HISTORY_DAYS} days before you connected.`;
  return {
    title: "Get your last month",
    sub,
    button: h ? "Try again" : "Get it",
    label: "Get your last month from Garmin",
  };
}

export const GARMIN_OFFER = {
  title: "Garmin Connect™",
  sub: "Sign in at Garmin and choose what to share.",
  button: "Connect",
};
export const GARMIN_ABOUT = `Your sleep, HRV, Body Battery, stress and sessions then come straight from Garmin, for your readiness and plan. Kept for ${KEEP_DAYS} days, only to coach you, and you can disconnect at any time.`;
export const GARMIN_PRIVACY = "What happens to it";
/** What a connected rider sees: the latest data, what they didn't share, and what they can do about it. */
export function garminNow(link: any, got: Received, today: Day) {
  const last = got?.[0],
    acts = (got || []).flatMap(([, r]) => Object.values<any>(r.acts || {})).sort((a, b) => b.start - a.start),
    device = acts.find((a) => a.device)?.device;
  const missing = NEEDS.filter(([p]) => link.permissions?.length && !link.permissions.includes(p)).map(
    ([, name]) => name,
  );
  return {
    sub: last
      ? `Latest data: ${dayLabel(last[0])}${device ? `, ${garminName(device)}` : ""}`
      : link.paused
        ? "Paused: nothing new comes in"
        : "Waiting for your next sync",
    notes: [
      ...(missing.length
        ? [`You didn't share ${missing.join(" and ")} on Garmin's page. To change that, disconnect and connect again.`]
        : []),
      ...(last || link.paused
        ? []
        : [
            "Garmin sends data when your watch or bike computer syncs. Until then your numbers come from where they do today.",
          ]),
    ],
    history: link.paused || !mayAskHistory(link) ? null : historyRow(link, today),
    pause: link.paused
      ? {
          title: "Turn it back on",
          sub: "From your next sync. What came while it was paused isn't added.",
          button: "Resume",
          label: "Resume Garmin",
        }
      : {
          title: "Pause new data",
          sub: `What's here stays, each day for ${KEEP_DAYS} days.`,
          button: "Pause",
          label: "Pause Garmin",
        },
    end: {
      title: "Disconnect and delete",
      sub: "Deletes what Garmin sent and the scores that came only from it. Your plan stays. Can't be undone.",
      button: "Disconnect",
      ask: "Disconnect Garmin and delete its data?",
      more: `${GONE} ${STAYS} ${FOREVER}`,
    },
  };
}

// Garmin's own picture for its app, unaltered. Its brand page asks for at least 88 px; the owner chose this size (2026-12-28).
const Tile = ({ children, side = null }: { children: any; side?: any }) => (
  <div class="gtile">
    <img src="/watts-next/garmin-connect.png" width="40" height="40" alt="" />
    <div>{children}</div>
    {side}
  </div>
);

export function GarminConnect({
  base,
  owner,
  got,
  today,
  url,
  back,
}: {
  base: string;
  owner: any;
  got: Received;
  today: Day;
  url: URL;
  back?: "setup";
}) {
  const link = owner.garminLink,
    err = url.searchParams.get("glinkerr"),
    said = url.searchParams.get("glink");
  const flash = err ? <p class="err mt-0">{err}</p> : SAID[said!] ? <p class="ok mt-0">{SAID[said!]}</p> : null;
  if (!link)
    return (
      <>
        {flash}
        <Tile
          side={
            <a
              class="btn ghost small"
              href={`${base}/garmin/connect${back ? "?back=setup" : ""}`}
              aria-label="Connect Garmin"
            >
              {GARMIN_OFFER.button}
            </a>
          }
        >
          <b>{GARMIN_OFFER.title}</b>
          <small>{GARMIN_OFFER.sub}</small>
        </Tile>
        <p class="note">
          {GARMIN_ABOUT} <a href={`${base}/privacy#garmin`}>{GARMIN_PRIVACY}</a>
        </p>
      </>
    );
  const { sub, notes, history, pause, end } = garminNow(link, got, today);
  return (
    <>
      {flash}
      <Tile>
        <b>{GARMIN_OFFER.title}</b>
        <small>{sub}</small>
      </Tile>
      {notes.map((n) => (
        <p class="note">{n}</p>
      ))}
      {!history ? null : "note" in history ? (
        <p class="note">{history.note}</p>
      ) : (
        <ActRow {...history} action={`${base}/garmin/history`} />
      )}
      <ActRow {...pause} action={`${base}/garmin/${link.paused ? "resume" : "pause"}`} />
      <form
        class="actrow"
        method="post"
        action={`${base}/garmin/disconnect`}
        onsubmit={`return confirm(${JSON.stringify(`${end.ask} ${end.more}`)})`}
      >
        <span>
          <b>{end.title}</b>
          <small>{end.sub}</small>
        </span>
        <button class="ghost small" type="submit" aria-label="Disconnect Garmin and delete its data">
          {end.button}
        </button>
      </form>
    </>
  );
}
