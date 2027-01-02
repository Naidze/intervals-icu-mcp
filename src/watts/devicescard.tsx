// The inside of the "Devices and apps" row in Settings (what's in it: devices.ts).

import { addDays } from "../util.js";
import { dayLabel } from "./days.js";
import { BrandIcon } from "./brandicon.js";
import { DAYS, offs, type Item, type Link, type Part, type SeenSource } from "./devices.js";
import { noNights } from "./wear.js";
import { ActRow } from "./layout.js";
import type { Day } from "../types.js";

export function does({ link, gone }: Item) {
  if (gone) return "Not connected any more";
  if (link?.id === "strava") return "Strava doesn't let Intervals.icu pass its activities on";
  // An app that sends its own files: Intervals.icu doesn't say more about it.
  if (!link) return "Sends activities";
  const sends = [link.acts ? "activities" : "", link.body ? "health data" : ""].filter(Boolean).join(" and ");
  const parts = [sends ? `Sends ${sends}` : "", link.out ? "Gets your planned workouts" : ""].filter(Boolean);
  return parts.join(". ") || "Connected, but nothing is switched on in Intervals.icu";
}

const WORD: Record<Part, string> = { acts: "activities", body: "sleep and health data", out: "planned workouts" };
const and = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}` : xs[0] || "");
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** What is switched off at a connected brand, in words: the row that turns it on. */
export const turnOns = (links: Link[] | null | undefined, athlete: any) =>
  offs(links, !noNights(athlete)).map((x) => {
    const parts = and(x.parts.map((p) => WORD[p]));
    return {
      id: x.id,
      title: `${x.name} is connected`,
      sub: `${upper(parts)} ${x.parts.length > 1 || x.parts[0] !== "body" ? "are" : "is"} still off.`,
      label: `Turn on ${parts} for ${x.name}`,
    };
  });
/** A row for each connected brand with something switched off in Intervals.icu, and one button that turns it on there. */
export function TurnOnRows({
  base,
  links,
  athlete,
  back,
}: {
  base: string;
  links: Link[] | null | undefined;
  athlete: any;
  back: "setup" | "settings";
}) {
  return (
    <>
      {turnOns(links, athlete).map((x) => (
        <form class="actrow turnon" method="post" action={`${base}/devices/on`}>
          <input type="hidden" name="back" value={back} />
          <span>
            <b>{x.title}</b>
            <small>{x.sub}</small>
          </span>
          <button class="small" type="submit" name="id" value={x.id} aria-label={x.label}>
            Turn on
          </button>
        </form>
      ))}
    </>
  );
}
export const ON_SAID = {
  on: "Everything is on. New workouts and data come through by themselves.",
  scope:
    "Your sign-in doesn't allow Watts Next to change this. Sign out, sign in again and allow everything, or tick the boxes in Intervals.icu.",
  failed: "That didn't work. Try again in a minute, or tick the boxes in Intervals.icu under Settings, Connections.",
};
/** What came of it, after the button. */
export function TurnOnFlash({ url }: { url: URL }) {
  const on = url.searchParams.get("on"),
    err = url.searchParams.get("onerr");
  if (err)
    return (
      <p class="err mt-0" role="alert">
        {err === "scope" ? ON_SAID.scope : ON_SAID.failed}
      </p>
    );
  return on ? <p class="ok mt-0">{ON_SAID.on}</p> : null;
}

export const DEVICES_ABOUT =
  "What you've connected to Intervals.icu, where Watts Next gets your training from. Dates show the last activity.";
export const DEVICES_NONE = `Nothing connected yet, and no activities from a device in the last ${DAYS} days.`,
  DEVICES_UNSEEN = "Intervals.icu didn't say when they last sent something. Try again in a minute.";
export const DEVICES_MISSING = {
  title: "Something missing?",
  sub: "How to connect a device or app, step by step",
  button: "Connect",
};
export const lastSeen = (d: Day, today: Day) =>
  d === today ? "Today" : d === addDays(today, -1) ? "Yesterday" : dayLabel(d, { day: "numeric", month: "short" });
export function DevicesCard({
  base,
  list,
  links,
  seen,
  today,
  athlete,
  url,
}: {
  base: string;
  list: Item[];
  links: Link[] | null;
  seen: SeenSource[] | null;
  today: Day;
  athlete?: any;
  url?: URL;
}) {
  return (
    <>
      <p class="note mt-0">{DEVICES_ABOUT}</p>
      {url ? <TurnOnFlash url={url} /> : null}
      <TurnOnRows base={base} links={links} athlete={athlete} back="settings" />
      {list.length ? (
        <ul class="devlist">
          {list.map((x) => (
            <li>
              <BrandIcon id={x.id} name={x.name} />
              <div>
                <b>{x.name}</b>
                {x.seen ? <span>{lastSeen(x.seen.last, today)}</span> : null}
              </div>
              <small>{does(x)}</small>
            </li>
          ))}
        </ul>
      ) : links || seen ? (
        <p>{DEVICES_NONE}</p>
      ) : null}
      {seen ? null : <p class="note">{DEVICES_UNSEEN}</p>}
      <ActRow {...DEVICES_MISSING} href={`${base}/setup#connect`} label="Connect a device or app" />
      {list.length ? (
        <p class="note iconby">
          Icons adapted from{" "}
          <a href="https://github.com/Arcticons-Team/Arcticons" target="_blank" rel="noopener">
            Arcticons
          </a>
          ,{" "}
          <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">
            CC BY-SA 4.0
          </a>
          . Logos belong to their owners.
        </p>
      ) : null}
    </>
  );
}
