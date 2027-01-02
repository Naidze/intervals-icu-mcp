// What Settings says on its closed rows, for the page (settingspage.tsx) and for the phone app (settingsapp.ts).

import { clockDuration } from "../readiness/sleep-debt.js";
import { garminOffered } from "../garmin/garmincard.js";
import { runHrZones } from "./owner.js";
import { fmtPace, paceAt } from "../workouts/sport.js";
import { WEAR_WORD } from "../readiness/wear.js";

/** Which readiness Today and the plan go by, once Garmin is connected. */
export const SOURCES = { garmin: "Garmin", watts: "Intervals.icu" };
export const sourceOf = (plan: any): keyof typeof SOURCES => (plan?.readinessSource === "watts" ? "watts" : "garmin");
/** Pace or heart rate targets for runs. Heart rate needs an LTHR in Intervals.icu's run settings. */
export const runBy = (athlete: any) => (athlete?.runBy === "hr" && athlete?.runLthr ? "hr" : "pace");

type Row = { value: string; tone?: "good" | "warn" };
/** Null: a row that isn't there for this rider. */
export function settingValues({ env, athlete, owner, claudeKey, plan, body, look }: any) {
  const zones = runHrZones(athlete),
    pace = athlete?.runPace || athlete?.myPace,
    has = !!athlete;
  const good = (on: unknown) => (on ? { tone: "good" as const } : {});
  return {
    ftp: has && athlete.hasMeter !== false ? { value: athlete.ftp ? `${athlete.ftp} W` : "Not set" } : null,
    ridetargets: has
      ? { value: athlete.meterIn ? "Power indoors only" : athlete.rideBy === "hr" ? "Heart rate" : "Power" }
      : null,
    hrzones: has ? { value: zones ? `${zones.max.length} zones` : "Not set" } : null,
    pace: { value: pace ? `${fmtPace(paceAt(100, pace))} /km` : "Not set" },
    targets: { value: runBy(athlete) === "hr" ? "Heart rate" : "Pace" },
    wear: has
      ? {
          value: athlete.wears
            ? WEAR_WORD[athlete.wears as keyof typeof WEAR_WORD]
            : owner?.garminLink
              ? "Garmin"
              : "Not answered",
        }
      : null,
    sleepTarget: has ? { value: athlete.sleepTarget ? clockDuration(athlete.sleepTarget) : "Automatic" } : null,
    source: owner?.garminLink && plan ? { value: SOURCES[sourceOf(plan)] } : null,
    figure: {
      value:
        (body ? (body === "man" ? "Man" : "Woman") : "Not chosen") + (look && look !== "athlete" ? `, ${look}` : ""),
    },
    icu: { value: has ? "Connected" : owner ? "Not answering" : "Not connected", tone: has ? "good" : "warn" },
    garmin: garminOffered(env, owner)
      ? {
          value: owner.garminLink ? (owner.garminLink.paused ? "Paused" : "Connected") : "Not connected",
          ...good(owner.garminLink && !owner.garminLink.paused),
        }
      : null,
    claude: { value: claudeKey ? "Claude Haiku 5.5" : "Free models", ...good(claudeKey) },
  } satisfies Record<string, Row | null>;
}
export const NAMES = {
  ftp: "Cycling FTP",
  ridetargets: "Ride targets",
  hrzones: "Heart rate zones",
  pace: "Running pace",
  targets: "Run targets",
  wear: "Watch or ring",
  sleepTarget: "Sleep baseline",
  source: "Readiness data",
  figure: "3D athlete",
  icu: "Intervals.icu",
  devices: "Devices and apps",
  garmin: "Garmin",
  claude: "Coach AI",
};
export const whoIs = (athlete: any, owner: any) => {
  const id = athlete?.id || owner?.athleteId || "";
  return `${athlete?.name || owner?.name || "You"} · Intervals.icu${id ? ` ${id}` : ""}`;
};
