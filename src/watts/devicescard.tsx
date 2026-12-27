// The inside of the "Devices and apps" row in Settings (what's in it: devices.ts).

import { addDays } from "../util.js";
import { dayLabel } from "./days.js";
import { BrandIcon } from "./brandicon.js";
import { DAYS, type Item, type Link, type SeenSource } from "./devices.js";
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

export function DevicesCard({ base, list, links, seen, today }: { base: string; list: Item[]; links: Link[] | null; seen: SeenSource[] | null; today: Day }) {
  const when = (d: Day) => (d === today ? "Today" : d === addDays(today, -1) ? "Yesterday" : dayLabel(d, { day: "numeric", month: "short" }));
  return (
    <>
      <p class="note mt-0">What you've connected to Intervals.icu, where Watts Next gets your training from. Dates show the last activity.</p>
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
