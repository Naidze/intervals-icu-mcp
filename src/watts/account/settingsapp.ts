// Settings for the phone app: each row with what it opens to (Setting in apptypes.ts), in the website's words
// (settingspage.tsx and its cards). A change goes back as `send`; formOf names the website's form that does it.
//
// Left on the website: the look of the 3D athlete, and what only the owner sees.

import { SLEEP_NOTE, SLEEP_ERROR, targetOptions as sleepOptions } from "../readiness/sleep-debt.js";
import { appleValue, loadApple } from "../readiness/apple.js";
import type { BarTabs, Field, Send, Setting, SettingsData } from "../phone/apptypes.js";
import { canEndSessions } from "./auth.js";
import { brandDrawing } from "./brandicon.js";
import { claudeUse } from "../coach/claude.js";
import { CLAUDE_STEPS } from "./connectguide.js";
import { deviceList, devicesValue, seenIn, works } from "./devices.js";
import {
  DEVICES_ABOUT,
  DEVICES_MISSING,
  DEVICES_NONE,
  DEVICES_UNSEEN,
  does,
  lastSeen,
  ON_SAID,
  turnOns,
} from "./devicescard.js";
import {
  GARMIN_ABOUT,
  GARMIN_OFFER,
  GARMIN_PRIVACY,
  garminNow,
  garminReceived,
  SAID as GARMIN_SAID,
} from "../garmin/garmincard.js";
import { type Body, loadBody, loadLook, type Look, LOOKS } from "../strength/gym.js";
import { LOOK_NOTE } from "../strength/gympages.js";
import { zonesBefore } from "../workouts/hrsync.js";
import { moreTabs, TAB_PAGES, tabName } from "../ui/layout.js";
import { refreshAthlete } from "./owner.js";
import { loadPush } from "../messages/push.js";
import { phoneValue } from "../messages/pushdata.js";
import {
  LTHR,
  lthrErr,
  METER_ASKS,
  METER_NOTES,
  metersOn,
  needsLthr,
  RIDE_SAID,
  targetsOf,
} from "../workouts/ridetargets.js";
import { NAMES, runBy, settingValues, SOURCES, sourceOf, whoIs } from "./settingsdata.js";
import {
  BUSY_ZONES,
  CLAUDE_ASK,
  CLAUDE_CHECKED,
  CLAUDE_DONE,
  CLAUDE_OFFER,
  CLAUDE_ON,
  CLAUDE_SECRET,
  claudeAdded,
  claudeKept,
  claudeMonth,
  DELETE,
  FTP_NOTE,
  ftpFoot,
  hookText,
  icuAbout,
  OTHERS,
  OTHERS_DONE,
  PACE_RACE,
  PACE_SAID,
  paceAbout,
  paceNow,
  SOURCE_SUBS,
  savedTabs,
  SLOT,
  TABS_ABOUT,
  TABS_DEFAULT,
  TABS_SAID,
  tabsNow,
  targetOptions,
  TARGETS_NOTE,
  termsText,
  ZONES_LAST,
  ZONES_OFF,
  ZONES_SAID,
  zonesNow,
} from "./settingspage.js";
import { fmtPace, paceAt, RACES } from "../workouts/sport.js";
import { lessonsOn, loadLearn } from "../learn/learn.js";
import { loadPlan } from "../plan/sync.js";
import { withTimeout } from "../timeout.js";
import { CHOICES as WEARS, WEAR_NOTE } from "../readiness/wear.js";
import { webhookLink, webhookReady } from "../webhook.js";
import type { Day } from "../../types.js";

const note = (text: string, more: Partial<Extract<Setting, { kind: "note" }>> = {}): Setting => ({
  kind: "note",
  text,
  ...more,
});

// ---- what each row opens to ----
const ftp = (athlete: any): Setting[] => [
  {
    kind: "form",
    fields: [
      { name: "ftp", label: "FTP (watts)", kind: "number", hint: "220", value: athlete.ftp ? String(athlete.ftp) : "" },
    ],
    note: FTP_NOTE,
    foot: ftpFoot(athlete, false),
    button: "Save",
    send: { do: "ftp" },
  },
];

function rideTargets(athlete: any): Setting[] {
  const on = metersOn(targetsOf(athlete));
  const ask = (n: keyof typeof METER_ASKS, across = false): Setting => ({
    kind: "choice",
    title: METER_ASKS[n].title,
    across,
    options: METER_ASKS[n].options.map((o) => ({
      name: o.title,
      text: o.sub,
      on: on[n] === o.v,
      send: { do: "ride", ...on, [n]: o.v },
    })),
  });
  return [
    ask("meter"),
    ...(on.meter === "yes"
      ? [ask("rideby", true)]
      : on.meter === "in"
        ? [ask("rideat", true), note(METER_NOTES.in)]
        : []),
    ...(on.meter === "no" || (on.meter === "yes" && on.rideby === "hr") ? [note(METER_NOTES.hr)] : []),
    ...(needsLthr(athlete)
      ? [
          {
            kind: "form",
            fields: [
              {
                name: "lthr",
                label: LTHR.label,
                kind: "number",
                hint: "165",
                value: athlete.rideLthr ? String(athlete.rideLthr) : "",
              },
            ],
            note: LTHR.note,
            foot: LTHR.foot,
            button: "Save",
            send: { do: "lthr" },
          } as Setting,
        ]
      : []),
  ];
}

const ZONES: Send = { do: "zones", wait: BUSY_ZONES.join("\n") };
function hrZones(athlete: any, before: any): Setting[] {
  const { z, ride, use, off, options, about, lacks, kept } = zonesNow(athlete, before);
  return [
    {
      kind: "pick",
      label: "Zone model",
      options: options.map((o) => ({ name: o.name, on: o.on, off: !o.fits, send: { ...ZONES, model: o.id } })),
    },
    note(about),
    ...(lacks ? [note(lacks)] : []),
    ...(z
      ? [
          {
            kind: "zones",
            heads: ["Top of each zone, bpm", ...(ride ? ["Rides"] : []), "Runs"],
            foot: ZONES_LAST,
            button: "Save",
            send: { ...ZONES },
            rows: z.max.map((hi: number, i: number) => ({
              name: `Z${i + 1}`,
              title: z.names[i] || "",
              ...(use[i] ? { text: use[i] } : {}),
              of: [
                ...(ride ? [{ name: `b${i + 1}`, value: ride[i], label: `Top of Z${i + 1} for rides (bpm)` }] : []),
                { name: `z${i + 1}`, value: hi, label: `Top of Z${i + 1} for runs (bpm)` },
              ],
            })),
          } as Setting,
        ]
      : []),
    ...(off ? [{ kind: "row", title: ZONES_OFF, button: "Update", send: { ...ZONES, sync: 1 } } as Setting] : []),
    note(kept),
  ];
}

function pace(athlete: any): Setting[] {
  const now = paceNow(athlete),
    mine = athlete?.myPace;
  return [
    note(now.join(""), { ink: true, ...(now[1] ? { bold: [now[1]] } : {}) }),
    ...(athlete?.runPace
      ? []
      : [
          {
            kind: "form",
            fields: [
              {
                name: "pace",
                label: "Threshold pace (min:sec per km)",
                kind: "text",
                hint: "4:30",
                value: mine ? fmtPace(paceAt(100, mine)) : "",
              },
            ],
            button: "Save",
            send: { do: "pace" },
          } as Setting,
          note(PACE_RACE),
          {
            kind: "form",
            fields: [
              {
                name: "race",
                label: "Distance",
                kind: "pick",
                value: String(RACES[0][0]),
                options: RACES.map(([m, name]) => ({ value: String(m), name })),
              },
              { name: "time", label: "Time", kind: "text", hint: "24:30" },
            ],
            button: "Work it out",
            send: { do: "pace" },
          } as Setting,
          ...(mine
            ? [
                {
                  kind: "row",
                  title: "The pace set here",
                  button: "Forget it",
                  send: { do: "pace", clear: 1 },
                } as Setting,
              ]
            : []),
        ]),
    note(paceAbout(athlete)),
  ];
}

const targets = (athlete: any): Setting[] => [
  {
    kind: "choice",
    options: targetOptions(athlete).map((o) => ({
      name: o.title,
      text: o.sub,
      on: runBy(athlete) === o.v,
      ...(o.off ? { off: true } : {}),
      send: { do: "runby", runby: o.v },
    })),
  },
  note(TARGETS_NOTE),
];
const wear = (now: string | null): Setting[] => [
  {
    kind: "choice",
    options: WEARS.map(([v, name, text]) => ({ name, text, on: now === v, send: { do: "wear", wear: v } })),
  },
  note(WEAR_NOTE),
];
const source = (now: string): Setting[] => [
  {
    kind: "choice",
    options: (["garmin", "watts"] as const).map((v) => ({
      name: SOURCES[v],
      text: SOURCE_SUBS[v],
      on: now === v,
      send: { do: "source", source: v },
    })),
  },
];
const figure = (body: Body | null, look: Look | null): Setting[] => [
  note("Shows every exercise and stretch."),
  {
    kind: "choice",
    across: true,
    options: (
      [
        ["man", "Man"],
        ["woman", "Woman"],
      ] as const
    ).map(([v, name]) => ({ name, body: v, on: body === v, send: { do: "figure", body: v } })),
  },
  {
    kind: "choice",
    title: "Look",
    across: true,
    options: LOOKS.map(([v, name]) => ({
      name,
      body: body || "man",
      look: v,
      on: (look || "athlete") === v,
      send: { do: "figure", look: v },
    })),
  },
  note(LOOK_NOTE),
];

// Today's page is "/" in the app.
const pageOf = (p: string) => p || "/";
function phoneTabs(saved: unknown, hasPlan: boolean): Setting[] {
  const { tabs, shown, wait } = tabsNow(saved, hasPlan);
  return [
    note(`${TABS_ABOUT} The app and the website show the same ones.`),
    { kind: "tabs", of: shown.map((p) => ({ page: pageOf(p), name: tabName(p) })) },
    ...(wait ? [note(wait)] : []),
    ...tabs.map((now, i): Setting => ({
      kind: "pick",
      beside: true,
      label: i === 2 ? "Third tab" : SLOT[i], // raised on the website only
      options: TAB_PAGES.map((p) => ({ name: tabName(p), on: p === now, send: { do: "tabs", ["t" + i]: pageOf(p) } })),
    })),
    ...(saved
      ? [
          {
            kind: "row",
            title: TABS_DEFAULT.title,
            text: TABS_DEFAULT.sub,
            button: TABS_DEFAULT.button,
            send: { do: "tabs", reset: 1 },
          } as Setting,
        ]
      : []),
  ];
}
const barOf = (saved: unknown, hasPlan: boolean): BarTabs => {
  const { shown } = tabsNow(saved, hasPlan);
  return { bar: shown.map(pageOf), more: moreTabs(shown, hasPlan).map(pageOf) };
};
/** The rider's tabs, for the app as it opens. */
export async function barTabs(env: any): Promise<BarTabs> {
  const [saved, plan] = await Promise.all([savedTabs(env), loadPlan(env)]);
  return barOf(saved, !!plan);
}

function devices(list: ReturnType<typeof deviceList>, links: any, seen: any, athlete: any, today: Day): Setting[] {
  return [
    note(DEVICES_ABOUT),
    ...turnOns(links, athlete).map((x): Setting => ({
      kind: "row",
      title: x.title,
      text: x.sub,
      button: "Turn on",
      label: x.label,
      main: true,
      send: { do: "device", id: x.id },
    })),
    ...(list.length
      ? [
          {
            kind: "devices",
            of: list.map((x) => ({
              name: x.name,
              text: does(x),
              ...(x.seen ? { when: lastSeen(x.seen.last, today) } : {}),
              ...(brandDrawing(x) ? { icon: brandDrawing(x)! } : {}),
            })),
          } as Setting,
        ]
      : links || seen
        ? [note(DEVICES_NONE, { ink: true })]
        : []),
    ...(seen ? [] : [note(DEVICES_UNSEEN)]),
    {
      kind: "row",
      title: DEVICES_MISSING.title,
      text: DEVICES_MISSING.sub,
      button: DEVICES_MISSING.button,
      open: "/setup#connect",
    },
    ...(list.length
      ? [
          note("Icons adapted from Arcticons, CC BY-SA 4.0. Logos belong to their owners.", {
            links: [
              { text: "Arcticons", open: "https://github.com/Arcticons-Team/Arcticons" },
              { text: "CC BY-SA 4.0", open: "https://creativecommons.org/licenses/by-sa/4.0/" },
            ],
          }),
        ]
      : []),
  ];
}

export function garminRows(link: any, got: Awaited<ReturnType<typeof garminReceived>>, today: Day): Setting[] {
  if (!link)
    return [
      { kind: "garmin", title: GARMIN_OFFER.title, text: GARMIN_OFFER.sub, connect: GARMIN_OFFER.button },
      note(`${GARMIN_ABOUT} ${GARMIN_PRIVACY}`, { links: [{ text: GARMIN_PRIVACY, open: "/privacy#garmin" }] }),
    ];
  const { sub, notes, history, pause, end } = garminNow(link, got, today);
  const row = (x: { title: string; sub: string; button: string; label?: string }, way: string): Setting => ({
    kind: "row",
    title: x.title,
    text: x.sub,
    button: x.button,
    ...(x.label ? { label: x.label } : {}),
    send: { do: "garmin", way },
  });
  return [
    { kind: "garmin", title: GARMIN_OFFER.title, text: sub },
    ...notes.map((n) => note(n)),
    ...(!history ? [] : ["note" in history ? note(history.note) : row(history, "history")]),
    row(pause, link.paused ? "resume" : "pause"),
    {
      kind: "row",
      title: end.title,
      text: end.sub,
      button: end.button,
      label: "Disconnect Garmin and delete its data",
      ask: { title: end.ask, text: end.more },
      send: { do: "garmin", way: "disconnect" },
    },
  ];
}

export function claudeRows(key: any, use: any, isOwner: boolean): Setting[] {
  const kept = claudeKept(isOwner),
    field = (label: string): Field => ({ name: "ckey", label, kind: "secret", hint: "sk-ant-..." }),
    send: Send = { do: "claude" };
  // undefined: not looked up (the setup guide).
  const said = claudeMonth(use),
    month = use === undefined ? [] : [note(said.join(""), { bold: said.filter((_, i) => i % 2) })];
  if (key?.source === "saved")
    return [
      {
        kind: "row",
        title: "Claude Haiku 5.5",
        text: claudeAdded(key),
        button: "Remove",
        label: "Remove your Anthropic key",
        ask: { title: CLAUDE_ASK },
        send: { do: "claude", action: "remove" },
        form: {
          kind: "form",
          fields: [field("New key")],
          foot: CLAUDE_CHECKED,
          button: "Save new key",
          send,
          folded: "Replace",
        },
      },
      ...month,
      note(`${CLAUDE_ON} ${kept}`),
    ];
  if (isOwner && key?.source === "secret")
    return [
      note("On, with the ANTHROPIC_API_KEY secret", { ink: true }),
      ...month,
      note(`${CLAUDE_SECRET} ${kept}`),
      {
        kind: "form",
        fields: [field("Anthropic API key")],
        foot: CLAUDE_CHECKED,
        button: "Save key",
        send,
        folded: "Save key here",
      },
    ];
  return [
    note(CLAUDE_OFFER),
    { kind: "steps", of: CLAUDE_STEPS },
    {
      kind: "form",
      fields: [field("Anthropic API key")],
      note: kept,
      foot: CLAUDE_CHECKED,
      button: "Use my key",
      send,
    },
  ];
}

// ---- a change ----
/** The website's form for a tap of the app, or null when it doesn't know it. */
export function formOf({
  do: what,
  ...o
}: Record<string, unknown>): { path: string; fields: Record<string, unknown> } | null {
  if (what === "ftp") return { path: "/thresholds", fields: { ftp: o.ftp } };
  if (what === "ride")
    return { path: "/settings/ride", fields: { meter: o.meter, rideby: o.rideby, rideat: o.rideat } };
  if (what === "lthr") return { path: "/settings/ride", fields: { lthr: o.lthr ?? "" } };
  if (what === "zones")
    return {
      path: "/settings/hrzones",
      fields: Object.fromEntries(Object.entries(o).filter(([k]) => /^(model|sync|[zb][1-7])$/.test(k))),
    };
  if (what === "pace")
    return { path: "/settings/pace", fields: { pace: o.pace, race: o.race, time: o.time, clear: o.clear } };
  if (what === "runby") return { path: "/settings/pace", fields: { runby: o.runby } };
  if (what === "wear") return { path: "/settings/wear", fields: { wear: o.wear } };
  if (what === "sleepTarget") return { path: "/settings/sleep", fields: { target: o.target } };
  if (what === "source") return { path: "/settings/readiness", fields: { source: o.source } };
  if (what === "figure") return { path: "/settings/figure", fields: { body: o.body, look: o.look } };
  if (what === "device") return { path: "/devices/on", fields: { id: o.id, back: "settings" } };
  if (what === "lessons") return { path: "/learn", fields: { do: Number(o.on) ? "on" : "off", back: "settings" } };
  if (what === "tabs")
    return {
      path: "/settings/tabs",
      fields: o.reset
        ? { reset: 1 }
        : Object.fromEntries(
            ["t0", "t1", "t2", "t3"].filter((k) => typeof o[k] === "string").map((k) => [k, o[k] === "/" ? "" : o[k]]),
          ),
    };
  if (what === "claude")
    return { path: "/settings/claude", fields: { action: o.action === "remove" ? "remove" : "save", ckey: o.ckey } };
  if (what === "garmin" && ["pause", "resume", "history", "disconnect"].includes(String(o.way)))
    return { path: "/garmin/" + o.way, fields: {} };
  return null;
}

const NOT_ALLOWED =
    "Intervals.icu didn't let Watts Next change your settings. Sign out and in again to allow it, then try again.",
  NOT_TAKEN = "Intervals.icu didn't take the update. Try again in a minute.";
/** What the website's page would say after that form, by what its address says. */
export function saidOf(q: URLSearchParams, athlete: any): SettingsData["said"] {
  const good = (id: string, text?: string) => (text ? { id, text } : undefined),
    bad = (id: string, text: string) => ({ id, text, bad: true });
  const icu = (id: string, why: string) => bad(id, why === "scope" ? NOT_ALLOWED : NOT_TAKEN),
    get = (k: string) => q.get(k) || "";
  if (get("thr")) return good("ftp", ftpFoot(athlete, true));
  if (get("threrr")) return icu("ftp", get("threrr"));
  if (get("lthrerr")) return bad("ridetargets", lthrErr(get("lthrerr")));
  if (get("ride"))
    return get("ride") === "nosync" ? bad("ridetargets", RIDE_SAID.nosync) : good("ridetargets", RIDE_SAID.saved);
  const hr = get("hr");
  if (hr)
    return hr === "saved" || hr === "reset"
      ? good("hrzones", ZONES_SAID[hr])
      : ZONES_SAID[hr]
        ? bad("hrzones", ZONES_SAID[hr])
        : icu("hrzones", hr);
  if (get("pace")) return get("pace") === "bad" ? bad("pace", PACE_SAID.bad) : good("pace", PACE_SAID[get("pace")]);
  if (get("runby")) return good("targets", "Saved.");
  if (get("wear")) return good("wear", "Saved.");
  if (get("sleepTarget"))
    return get("sleepTarget") === "bad" ? bad("sleepTarget", SLEEP_ERROR) : good("sleepTarget", "Saved.");
  if (get("readiness")) return good("source", "Readiness updated.");
  if (get("figure")) return good("figure", "Saved.");
  if (get("tabs")) return good("tabs", TABS_SAID[get("tabs")]);
  if (get("lessons")) return good("lessons", "Saved.");
  if (get("on")) return good("devices", ON_SAID.on);
  if (get("onerr")) return bad("devices", get("onerr") === "scope" ? ON_SAID.scope : ON_SAID.failed);
  if (get("glinkerr")) return bad("garmin", get("glinkerr"));
  if (get("glink")) return good("garmin", GARMIN_SAID[get("glink")]);
  if (get("claudeerr")) return bad("claude", get("claudeerr"));
  if (get("claude")) return good("claude", CLAUDE_DONE[get("claude")]);
  return get("others") ? good("account", OTHERS_DONE) : undefined;
}

// ---- the answer ----
export async function settingsData(
  ctx: any,
  sid: string | null,
  q: URLSearchParams,
  /** The app runs on an iPhone. */ ios = false,
): Promise<SettingsData> {
  const { env, owner, athlete, isOwner, claudeKey, today } = ctx;
  const [plan, body, look, push, seen, before, use, fresh, got, hook, learn, apple, tabs] = await Promise.all([
    loadPlan(env),
    loadBody(env),
    loadLook(env),
    loadPush(env),
    owner ? seenIn(owner, today).catch(() => null) : null,
    athlete?.myHr ? zonesBefore(env) : null,
    claudeKey ? claudeUse(env) : null,
    // As on the page: a device connected a moment ago shows up.
    owner && athlete && Date.now() - (athlete.at || 0) > 60e3
      ? withTimeout(refreshAthlete(env, owner), 2500, "athlete").catch(() => null)
      : null,
    garminReceived(env, owner, today).catch(() => null),
    isOwner && webhookReady(env)
      ? Promise.all([webhookLink(env), env.USERS.get("watts:webhook:last")]).catch(() => null)
      : null,
    loadLearn(env),
    ios ? loadApple(env) : null,
    savedTabs(env),
  ]);
  const lessons = lessonsOn(learn);
  const v = settingValues({ ...ctx, plan, body, look }),
    links = (fresh || athlete)?.links || null,
    list = deviceList(links, seen),
    said = saidOf(q, athlete);
  type Line = SettingsData["groups"][number]["rows"][number];
  const row = (id: Exclude<keyof typeof NAMES, "devices">, inside: () => Setting[]): Line[] =>
    v[id] ? [{ id, name: NAMES[id], ...v[id], open: `/settings#${id}`, inside: inside() }] : [];
  return {
    state: "plan",
    who: whoIs(athlete, owner),
    groups: [
      {
        title: "Training",
        rows: [
          ...row("ftp", () => ftp(athlete)),
          ...row("ridetargets", () => rideTargets(athlete)),
          ...row("hrzones", () => hrZones(athlete, before)),
          ...row("pace", () => pace(athlete)),
          ...row("targets", () => targets(athlete)),
          ...row("sleepTarget", () => [
            {
              kind: "pick",
              label: "Sleep you need",
              options: sleepOptions(athlete.sleepTarget).map((o) => ({
                name: o.name,
                on: o.on,
                send: { do: "sleepTarget", target: o.value },
              })),
            },
            note(SLEEP_NOTE),
          ]),
          ...row("wear", () => wear(athlete.wears || (owner?.garminLink ? "night" : null))),
          ...row("source", () => source(sourceOf(plan))),
        ],
      },
      {
        title: "App",
        rows: [
          {
            name: "Lessons on Today",
            text: `${lessons ? "On" : "Off"}. One lesson at a time, then a quick question a day.`,
            button: lessons ? "Turn off" : "Turn on",
            open: "/learn",
            send: { do: "lessons", on: lessons ? 0 : 1 },
          },
          { name: "Notifications", value: phoneValue(push, sid), open: "/settings#notifications" },
          {
            id: "tabs",
            name: "Phone tabs",
            value: tabs ? "Your own" : "Default",
            open: "/settings#tabs",
            inside: phoneTabs(tabs, !!plan),
          },
          ...row("figure", () => figure(body, look)),
        ],
      },
      {
        title: "Connections",
        rows: [
          { name: "Setup guide", text: "How to connect your devices, step by step", button: "Open", open: "/setup" },
          ...row("icu", () => [
            note(icuAbout(isOwner)),
            ...(hook
              ? [
                  {
                    kind: "row",
                    title: "Instant updates",
                    text: hookText(...hook),
                    button: hook[0] ? "Reconnect" : "Connect",
                    open: "/settings#hook",
                  } as Setting,
                ]
              : []),
          ]),
          ...(owner
            ? [
                {
                  id: "devices",
                  name: NAMES.devices,
                  value: devicesValue(list, !!(links && seen)),
                  ...(list.some(works) ? { tone: "good" as const } : {}),
                  open: "/settings#devices",
                  inside: devices(list, links, seen, athlete, today),
                },
              ]
            : []),
          ...row("garmin", () => garminRows(owner.garminLink, got, today)),
          ...(ios ? [{ name: "Apple Health", ...appleValue(apple), open: "/settings#apple" }] : []),
          ...row("claude", () => claudeRows(claudeKey, use, isOwner)),
        ],
      },
      ...(isOwner
        ? [
            {
              title: "Owner",
              sub: "only you see this",
              rows: [
                {
                  name: "Riders, usage and backups",
                  text: "Who trains with Watts Next, and how it's running.",
                  button: "Open",
                  open: "/settings#manage",
                },
              ],
            },
          ]
        : []),
    ],
    account: [
      ...(canEndSessions(ctx.sharedEnv || env)
        ? [
            {
              kind: "row",
              title: OTHERS.title,
              text: OTHERS.sub,
              button: OTHERS.button,
              send: { do: "others" },
            } as Setting,
          ]
        : []),
      note(termsText(isOwner, owner)),
      ...(isOwner
        ? []
        : [
            {
              kind: "row",
              title: DELETE.title,
              text: DELETE.sub,
              button: "Delete",
              ask: { title: "Delete your data?", text: DELETE.ask },
              send: { do: "delete" },
            } as Setting,
          ]),
    ],
    tabs: barOf(tabs, !!plan),
    athlete: look || "athlete",
    ...(said ? { said } : {}),
  };
}
