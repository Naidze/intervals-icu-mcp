// What Settings says on its closed rows, for the page (settingspage.tsx) and for the phone app (api.ts), where each row
// leads to the page to change it.

import { garminOffered } from "./garmincard.js";
import type { SettingsData } from "./apptypes.js";
import { deviceList, devicesValue, seenIn, works } from "./devices.js";
import { loadBody, loadLook } from "./gym.js";
import { runHrZones } from "./owner.js";
import { loadPush } from "./push.js";
import { phoneValue } from "./pushdata.js";
import { fmtPace, paceAt } from "./sport.js";
import { loadPlan } from "./sync.js";
import { WEAR_WORD } from "./wear.js";

/** Which readiness Today and the plan go by, once there's a Garmin key. */
export const SOURCES = { garmin: "Garmin-style", watts: "Watts Next's own" };
export const sourceOf = (plan: any): keyof typeof SOURCES => (plan?.readinessSource === "watts" ? "watts" : "garmin");
/** Pace or heart rate targets for runs. Heart rate needs an LTHR in Intervals.icu's run settings. */
export const runBy = (athlete: any) => (athlete?.runBy === "hr" && athlete?.runLthr ? "hr" : "pace");

type Row = { value: string; tone?: "good" | "warn" };
/** Null: a row that isn't there for this rider. */
export function settingValues({ env, athlete, owner, isOwner, claudeKey, plan, body, look }: any) {
  const zones = runHrZones(athlete), pace = athlete?.runPace || athlete?.myPace, has = !!athlete;
  const good = (on: unknown) => (on ? { tone: "good" as const } : {});
  return {
    ftp: has && athlete.hasMeter !== false ? { value: athlete.ftp ? `${athlete.ftp} W` : "Not set" } : null,
    ridetargets: has ? { value: athlete.meterIn ? "Power indoors only" : athlete.rideBy === "hr" ? "Heart rate" : "Power" } : null,
    hrzones: has ? { value: zones ? `${zones.max.length} zones` : "Not set" } : null,
    pace: { value: pace ? `${fmtPace(paceAt(100, pace))} /km` : "Not set" },
    targets: { value: runBy(athlete) === "hr" ? "Heart rate" : "Pace" },
    wear: has ? { value: athlete.wears ? WEAR_WORD[athlete.wears as keyof typeof WEAR_WORD] : owner?.garminKey || owner?.garminKept ? "Garmin" : "Not answered" } : null,
    source: owner?.garminKey && plan ? { value: SOURCES[sourceOf(plan)] } : null,
    figure: { value: (body ? (body === "man" ? "Man" : "Woman") : "Not chosen") + (look && look !== "athlete" ? `, ${look}` : "") },
    icu: { value: has ? "Connected" : owner ? "Not answering" : "Not connected", tone: has ? "good" : "warn" },
    garmin: garminOffered(env, isOwner, owner)
      ? { value: owner.garminLink ? (owner.garminLink.paused ? "Paused" : "Connected") : owner.garminKey ? "Key added" : "Not connected", ...good(!owner.garminLink?.paused && (owner.garminLink || owner.garminKey)) }
      : { value: owner?.garminOff ? "Turned off" : owner?.garminKey ? "Added" : "Not added", ...good(owner?.garminKey) },
    claude: { value: claudeKey ? "Claude Haiku 5.5" : "Free models", ...good(claudeKey) },
  } satisfies Record<string, Row | null>;
}
export const NAMES = {
  ftp: "Cycling FTP", ridetargets: "Ride targets", hrzones: "Heart rate zones", pace: "Running pace", targets: "Run targets", wear: "Watch or ring", source: "Readiness score", figure: "3D athlete", icu: "Intervals.icu", devices: "Devices and apps", claude: "Coach AI",
};
export const garminName = (env: any, isOwner: boolean, owner: any) => (garminOffered(env, isOwner, owner) ? "Garmin" : "Garmin key");
export const whoIs = (athlete: any, owner: any) => {
  const id = athlete?.id || owner?.athleteId || "";
  return `${athlete?.name || owner?.name || "You"} · Intervals.icu${id ? ` ${id}` : ""}`;
};

export async function settingsData(ctx: any, sid: string | null): Promise<SettingsData> {
  const { env, owner, athlete, isOwner } = ctx;
  const [plan, body, look, push, seen] = await Promise.all([loadPlan(env), loadBody(env), loadLook(env), loadPush(env), owner ? seenIn(owner, ctx.today).catch(() => null) : null]);
  const v = settingValues({ ...ctx, plan, body, look }), links = athlete?.links || null, devices = deviceList(links, seen);
  type Line = SettingsData["groups"][number]["rows"][number];
  const row = (id: Exclude<keyof typeof NAMES, "devices">): Line[] => (v[id] ? [{ name: NAMES[id], ...v[id], open: `/settings#${id}` }] : []);
  return {
    state: "plan",
    who: whoIs(athlete, owner),
    groups: [
      { title: "Training", rows: [...row("ftp"), ...row("ridetargets"), ...row("hrzones"), ...row("pace"), ...row("targets"), ...row("wear"), ...row("source")] },
      { title: "App", rows: [{ name: "Notifications", value: phoneValue(push, sid), open: "/settings#notifications" }, ...row("figure")] },
      {
        title: "Connections",
        rows: [
          { name: "Setup guide", text: "How to connect your devices and add your keys, step by step", button: "Open", open: "/setup" },
          ...row("icu"),
          ...(owner ? [{ name: NAMES.devices, value: devicesValue(devices, !!(links && seen)), ...(devices.some(works) ? { tone: "good" as const } : {}), open: "/settings#devices" }] : []),
          { name: garminName(env, isOwner, owner), ...v.garmin, open: "/settings#garmin" },
          ...row("claude"),
        ],
      },
      ...(isOwner ? [{ title: "Owner", sub: "only you see this", rows: [{ name: "Riders, usage and backups", text: "Who trains with Watts Next, and how it's running.", button: "Open", open: "/settings#manage" }] }] : []),
    ],
  };
}
