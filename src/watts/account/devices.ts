// "Devices and apps" in Settings: what the rider has connected to Intervals.icu, what each one sends and gets, and when
// it last sent an activity (the page part: devicescard.tsx). Only what Intervals.icu says: its connection settings (linksOf, kept with the athlete info)
// and where recent activities came from (seenIn, read when Settings opens and not kept).

import { addDays } from "../../util.js";
import { withTimeout } from "../timeout.js";
import { intervals } from "../../intervals/api.js";
import type { Day } from "../../types.js";

/** A connection in Intervals.icu's settings. acts, body: activities and health data come in; out: planned workouts go to it. */
export interface Link {
  id: string;
  acts: boolean;
  body: boolean;
  out: boolean;
  off?: Part[];
}
export type Part = "acts" | "body" | "out";
const PARTS: Part[] = ["acts", "body", "out"];

// Brands Intervals.icu connects to by itself. on: the connection is there; the switches alone say nothing, some are on
// for everyone. source: how it marks their activities.
const BRANDS: {
  id: string;
  name: string;
  source?: string;
  keys: string[];
  on: (a: any) => boolean;
  acts?: string | true;
  body?: string | true;
  out?: string;
}[] = [
  {
    id: "garmin",
    name: "Garmin",
    source: "GARMIN_CONNECT",
    keys: ["icu_garmin_health", "icu_garmin_training"],
    on: (a) => a.icu_garmin_health === true || a.icu_garmin_training === true,
    acts: "icu_garmin_sync_activities",
    body: "icu_garmin_download_wellness",
    out: "icu_garmin_upload_workouts",
  },
  ...(["Wahoo", "Zwift", "COROS", "Suunto", "Polar", "Zepp", "Huawei", "Concept2"] as const).map((name) => {
    const id = name.toLowerCase(),
      keys = id === "polar" ? ["polar_scope"] : [`${id}_user_id`];
    return {
      id,
      name,
      source: name.toUpperCase(),
      keys,
      on: (a: any) => !!a[keys[0]],
      acts: `${id}_sync_activities`,
      body: `${id}_download_wellness`,
      out: `${id}_upload_workouts`,
    };
  }),
  { id: "hevy", name: "Hevy", source: "HEVY", keys: ["hevy_user_id"], on: (a) => !!a.hevy_user_id, acts: true },
  ...["Oura", "WHOOP", "Google"].map((name) => {
    const key = `${name.toLowerCase()}_scope`;
    return { id: name.toLowerCase(), name, keys: [key], on: (a: any) => !!a[key], body: true as const };
  }),
  { id: "strava", name: "Strava", keys: ["strava_authorized"], on: (a) => a.strava_authorized === true },
];

/** The rider's connections, from Intervals.icu's athlete record; null when it doesn't say. */
export function linksOf(a: any): Link[] | null {
  if (!a || !BRANDS.some((b) => b.keys.some((k) => k in a))) return null;
  const is = (v?: string | true) => v === true || (!!v && a[v] === true);
  return BRANDS.filter((b) => b.on(a)).map((b) => ({
    id: b.id,
    acts: is(b.acts),
    body: is(b.body),
    out: is(b.out),
    off: PARTS.filter((p) => switchOf(b, p, a) && !is(b[p])),
  }));
}
// The switch Intervals.icu has for a part of a connection; none when the brand can't do it, or Garmin wasn't allowed to.
function switchOf(b: (typeof BRANDS)[number], p: Part, a: any) {
  const key = b[p];
  if (typeof key !== "string" || !(key in a) || b.id === "strava") return null;
  if (b.id === "garmin" && a[p === "out" ? "icu_garmin_training" : "icu_garmin_health"] !== true) return null;
  return key;
}
export const brandName = (id: string) => BRANDS.find((b) => b.id === id)?.name || id;

/** The switches that are off for each connected brand. nights: false for riders who wear nothing at night. */
export const offs = (links: Link[] | null | undefined, nights = true): { id: string; name: string; parts: Part[] }[] =>
  (links || [])
    .map((l) => ({ id: l.id, name: brandName(l.id), parts: (l.off || []).filter((p) => nights || p !== "body") }))
    .filter((x) => x.parts.length);

/** The connected brands whose activities come in by themselves. Strava's never do. */
export const incoming = (links: Link[] | null | undefined): string[] =>
  (links || []).filter((l) => l.acts && l.id !== "strava").map((l) => brandName(l.id));
/** Garmin is connected, but wasn't allowed to take planned workouts: there's no switch for that, only connecting again. */
export const garminRefuses = (links: Link[] | null | undefined) =>
  !!links?.some((l) => l.id === "garmin" && !l.out && !l.off?.includes("out"));

/** Turns on what's off for a connected brand ("all": every one) in the rider's Intervals.icu settings, so they don't have to tick
 *  the boxes there. Reads the settings first, writes only the switches that are off, and checks they are on after.
 *  Throws { scope: true } when the rider's sign-in doesn't allow changing settings. */
export async function turnOn(cred: any, id: string, nights = true): Promise<string[]> {
  const a = await intervals(cred, "/athlete/0");
  const todo = offs(linksOf(a), nights).filter((x) => id === "all" || x.id === id);
  const keys = todo.flatMap((x) =>
    x.parts.map((p) =>
      switchOf(
        BRANDS.find((b) => b.id === x.id)!,
        p,
        a,
      )!,
    ),
  );
  if (!keys.length) return [];
  const res = await intervals(cred, "/athlete/0", {
    method: "PUT",
    body: JSON.stringify(Object.fromEntries(keys.map((k) => [k, true]))),
  }).catch((e) => {
    throw e?.status === 401 || e?.status === 403 ? Object.assign(new Error("scope"), { scope: true }) : e;
  });
  const now = keys.every((k) => k in (res || {})) ? res : await intervals(cred, "/athlete/0");
  const left = keys.filter((k) => now?.[k] !== true);
  if (left.length) throw new Error("Intervals.icu left these off: " + left.join(", "));
  return todo.map((x) => x.name);
}

// Apps the rider connects from the app's own side. Intervals.icu lists those only here, not on the athlete record.
const APPS: Record<string, string> = {
  mywhoosh_connected: "mywhoosh",
  rouvy_connected: "rouvy",
  hammerhead_connected: "karoo",
};
/** Which of them are connected (their ids in connectguide.tsx); null when Intervals.icu doesn't say. */
export const appsOn = (owner: any): Promise<string[] | null> =>
  withTimeout(intervals(owner.cred, "/athlete/0/connections"), 2500, "connections").then(
    (x: any) =>
      x && Object.keys(APPS).some((k) => k in x)
        ? Object.keys(APPS)
            .filter((k) => x[k] === true)
            .map((k) => APPS[k])
        : null,
    () => null,
  );

/** Where activities came from: a brand (id) or an app that sends them itself. */
export interface SeenSource {
  id?: string;
  name: string;
  last: Day;
}

/** The sources of these activities, the most recent first. Files uploaded or typed in by hand don't count. */
export function sourcesOf(acts: any[]): SeenSource[] {
  const out = new Map<string, SeenSource>();
  const sorted = acts
    .filter((a) => a?.start_date_local)
    .sort((a, b) => String(b.start_date_local).localeCompare(String(a.start_date_local)));
  for (const a of sorted) {
    const brand = BRANDS.find((b) => b.source && b.source === a.source),
      app = String(a.oauth_client_name || "")
        .trim()
        .replace(/^Training Peaks\b/, "TrainingPeaks")
        .slice(0, 40);
    // An app's activity with no file was typed in, like the strength sessions Watts Next adds.
    if (!brand && !(a.source === "OAUTH_CLIENT" && app && a.file_type)) continue;
    const name = brand?.name || app,
      last = String(a.start_date_local).slice(0, 10);
    if (!out.has(name)) out.set(name, { ...(brand ? { id: brand.id } : {}), name, last });
  }
  return [...out.values()];
}

export const DAYS = 90;
/** Where the last 90 days of activities came from; null when Intervals.icu doesn't answer in time. */
export const seenIn = (owner: any, today: Day): Promise<SeenSource[] | null> =>
  withTimeout(
    intervals(
      owner.cred,
      `/athlete/0/activities?oldest=${addDays(today, -DAYS)}&newest=${today}&fields=id,start_date_local,source,oauth_client_name,file_type`,
    ),
    2500,
    "devices",
  ).then(
    (x: any) => (Array.isArray(x) ? sourcesOf(x) : null),
    () => null,
  );

/** id: the brand; none for an app that sends its own files. */
export interface Item {
  id?: string;
  name: string;
  link?: Link;
  seen?: SeenSource;
  gone: boolean;
}
/** Connections and sources together: what sent something last comes first. gone: sent some, but isn't connected now. */
export function deviceList(links: Link[] | null, seen: SeenSource[] | null): Item[] {
  const from = (seen || []).map((s) => {
    const link = links?.find((l) => l.id === s.id);
    return { id: s.id, name: s.name, link, seen: s, gone: !!links && !!s.id && !link };
  });
  const quiet = (links || [])
    .filter((l) => !from.some((x) => x.link === l))
    .map((link) => ({ id: link.id, name: BRANDS.find((b) => b.id === link.id)!.name, link, gone: false }));
  return [...from, ...quiet];
}

/** Something Watts Next gets data from: Strava keeps its activities to itself. */
export const works = (x: Item) => !x.gone && x.link?.id !== "strava";

/** The value on the closed row: one name, a connected brand rather than an app, and how many more. */
export const devicesValue = (list: Item[], known: boolean) => {
  const on = list.filter(works);
  return on.length
    ? (on.find((x) => x.link) || on[0]).name + (on.length > 1 ? ` +${on.length - 1}` : "")
    : known
      ? "None yet"
      : "Not known";
};
