// The inside of the "Devices and apps" row in Settings (what's in it: devices.ts).

import { addDays } from "../util.js";
import { dayLabel } from "./days.js";
import { BrandIcon } from "./brandicon.js";
import { DAYS, offs, type Item, type Link, type Part, type SeenSource } from "./devices.js";
import { noNights } from "./wear.js";
import { ActRow } from "./layout.js";
import type { Day } from "../types.js";

function does({ link, gone }: Item) {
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

/** A row for each connected brand with something switched off in Intervals.icu, and one button that turns it on there. */
export function TurnOnRows({ base, links, athlete, back }: { base: string; links: Link[] | null | undefined; athlete: any; back: "setup" | "settings" }) {
  return (
    <>
      {offs(links, !noNights(athlete)).map((x) => (
        <form class="actrow turnon" method="post" action={`${base}/devices/on`}>
          <input type="hidden" name="back" value={back} />
          <span>
            <b>{x.name} is connected</b>
            <small>{upper(and(x.parts.map((p) => WORD[p])))} {x.parts.length > 1 || x.parts[0] !== "body" ? "are" : "is"} still off.</small>
          </span>
          <button class="small" type="submit" name="id" value={x.id} aria-label={`Turn on ${and(x.parts.map((p) => WORD[p]))} for ${x.name}`}>
            Turn on
          </button>
        </form>
      ))}
    </>
  );
}
/** What came of it, after the button. */
export function TurnOnFlash({ url }: { url: URL }) {
  const on = url.searchParams.get("on"), err = url.searchParams.get("onerr");
  if (err)
    return (
      <p class="err mt-0" role="alert">
        {err === "scope" ? "Your sign-in doesn't allow Watts Next to change this. Sign out, sign in again and allow everything, or tick the boxes in Intervals.icu." : "That didn't work. Try again in a minute, or tick the boxes in Intervals.icu under Settings, Connections."}
      </p>
    );
  return on ? <p class="ok mt-0">Everything is on. New workouts and data come through by themselves.</p> : null;
}

export function DevicesCard({ base, list, links, seen, today, athlete, url }: { base: string; list: Item[]; links: Link[] | null; seen: SeenSource[] | null; today: Day; athlete?: any; url?: URL }) {
  const when = (d: Day) => (d === today ? "Today" : d === addDays(today, -1) ? "Yesterday" : dayLabel(d, { day: "numeric", month: "short" }));
  return (
    <>
      <p class="note mt-0">What you've connected to Intervals.icu, where Watts Next gets your training from. Dates show the last activity.</p>
      {url ? <TurnOnFlash url={url} /> : null}
      <TurnOnRows base={base} links={links} athlete={athlete} back="settings" />
      {list.length ? (
        <ul class="devlist">
          {list.map((x) => (
            <li>
              <BrandIcon id={x.id} name={x.name} />
              <div>
                <b>{x.name}</b>
                {x.seen ? <span>{when(x.seen.last)}</span> : null}
              </div>
              <small>{does(x)}</small>
              {x.seen?.devices.map((d) => (
                <div class="dev">
                  <span>{d.name}</span>
                  <span>{when(d.last)}</span>
                </div>
              ))}
            </li>
          ))}
        </ul>
      ) : links || seen ? (
        <p>Nothing connected yet, and no activities from a device in the last {DAYS} days.</p>
      ) : null}
      {seen ? null : <p class="note">Intervals.icu didn't say when they last sent something. Try again in a minute.</p>}
      <ActRow title="Something missing?" sub="How to connect a device or app, step by step" button="Connect" href={`${base}/setup#connect`} label="Connect a device or app" />
      {list.length ? (
        <p class="note iconby">
          Icons adapted from <a href="https://github.com/Arcticons-Team/Arcticons" target="_blank" rel="noopener">Arcticons</a>, <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">CC BY-SA 4.0</a>. Logos belong to their owners.
        </p>
      ) : null}
    </>
  );
}
