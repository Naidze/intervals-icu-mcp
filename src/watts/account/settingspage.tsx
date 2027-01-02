// Watts Next's Settings (the owner's and a rider's). Signing in and waiting for approval: welcomepage.tsx.
// The handlers that save what these forms send stay in index.ts.

import { SLEEP_NOTE, SLEEP_ERROR, targetOptions as sleepOptions } from "../readiness/sleep-debt.js";
import { canEndSessions } from "./auth.js";
import { dayLabel } from "../days.js";
import { ClaudeKeySteps } from "./connectguide.js";
import { RideTargetsCard } from "../workouts/ridetargets.js";
import { WearSetting } from "../readiness/wear.js";
import { agreedOn } from "./consent.js";
import { garminMailLeft } from "../garmin/garminmail.js";
import { ownerMailReady, riderMailReady } from "../messages/mail.js";
import { TodayRow, lessonsOn, loadLearn } from "../learn/learn.js";
import {
  ActRow,
  DEFAULT_TABS,
  OPEN_JS,
  TAB_PAGES,
  TabsPreview,
  cleanTabs,
  shownTabs,
  tabName,
  wattsPage,
} from "../ui/layout.js";
import { ThrError } from "../ui/cards.js";
import { RemoveButton, RemoveDialog } from "./removerider.js";
import { approvedCount, listRiders, maxRiders } from "./rider.js";
import { GARMIN_MODEL, MODELS, modelById, modelZones, ownZones, type HrModel } from "../workouts/hrmodels.js";
import { zonesBefore } from "../workouts/hrsync.js";
import { GarminConnect, garminReceived } from "../garmin/garmincard.js";
import { garminOffSince } from "../garmin/garminkeys.js";
import { ownerChoices, refreshAthlete, runHrZones } from "./owner.js";
import { deviceList, devicesValue, seenIn, works } from "./devices.js";
import { DevicesCard } from "./devicescard.js";
import { withTimeout } from "../timeout.js";
import { RACES, bpmRange, fmtPace, hrZoneFor, paceAt } from "../workouts/sport.js";
import { loadBody, loadLook } from "../strength/gym.js";
import { FigureCard } from "../strength/gympages.js";
import { loadPlan } from "../plan/sync.js";
import { NAMES, SOURCES, runBy, settingValues, sourceOf, whoIs } from "./settingsdata.js";
import { claudeCost, claudeUse } from "../coach/claude.js";
import { UsageCard, workersAIUsage } from "../coach/aiusage.js";
import { loadPush, vapid } from "../messages/push.js";
import { PushCard } from "../messages/pushcard.js";
import { kindsOn } from "../messages/pushdata.js";
import { webhookLink, webhookReady } from "../webhook.js";
import type { Child } from "../../jsx.js";
import { recentErrors } from "../../db/errors.js";
import { backupState } from "../../db/backup.js";
import { ago } from "./backupspage.js";
import type { Env } from "../../types.js";

// ---------- settings rows ----------

// One setting: its name and current value on one line; opens to change it. A link to #id opens it (OPEN_JS).
// tone: a green dot (connected) or an orange one (needs a look).
function Row({
  id,
  title,
  value,
  tone,
  children,
}: {
  id: string;
  title: string;
  value: Child;
  tone?: "good" | "warn";
  children?: Child;
}) {
  return (
    <details class="stepsx" id={id}>
      <summary>
        <span>{title}</span>
        <em class={tone}>{value}</em>
      </summary>
      <div class="setin">{children}</div>
    </details>
  );
}
function Group({ id, title, sub, children }: { id: string; title: string; sub?: string; children?: Child }) {
  return (
    <section class="setgrp" id={id}>
      <h2>
        {title}
        {sub ? <span class="muted"> {sub}</span> : null}
      </h2>
      {children}
    </section>
  );
}
// The bar of sections under the title: it stays on screen, and marks the section being read.
function SectionBar({ sections }: { sections: [id: string, title: string][] }) {
  return (
    <nav class="wkcats setnav" id="setnav" aria-label="Sections">
      {sections.map(([id, title], i) => (
        <a href={"#" + id} aria-current={i ? undefined : "true"}>
          {title}
        </a>
      ))}
    </nav>
  );
}
// Marked: the last section that starts above a line just under the bar. Over the last screenful the line moves down to
// the bottom, so that short sections at the end get their turn too. A tapped one stays marked until the rider scrolls.
// Jumps don't add to the browser's history: Back leaves Settings.
const SECTIONS_JS = `
(function () {
  var bar = document.getElementById("setnav"),
    root = document.documentElement,
    links = [].slice.call(bar.children),
    tapped = null,
    due = 0;
  function mark(a) {
    if (a.hasAttribute("aria-current")) return;
    links.forEach(function (x) {
      x.removeAttribute("aria-current");
    });
    a.setAttribute("aria-current", "true");
    bar.scrollTo({
      left: a.offsetLeft - (bar.clientWidth - a.offsetWidth) / 2,
      behavior: calm() ? "instant" : "smooth",
    });
  }
  function calm() {
    return matchMedia("(prefers-reduced-motion: reduce)").matches;
  }
  function look() {
    due = 0;
    if (tapped) return mark(tapped);
    var top = bar.getBoundingClientRect().bottom + 24,
      max = root.scrollHeight - innerHeight,
      last = Math.min(max, innerHeight),
      left = max - scrollY;
    var line = last > 0 && left < last ? top + (innerHeight - top) * (1 - Math.max(0, left) / last) : top,
      on = links[0];
    links.forEach(function (a) {
      if (document.getElementById(a.hash.slice(1)).getBoundingClientRect().top <= line) on = a;
    });
    mark(on);
  }
  function soon() {
    if (!due) due = requestAnimationFrame(look);
  }
  function free() {
    tapped = null;
  }
  bar.addEventListener("click", function (e) {
    var a = e.target.closest("a");
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    tapped = a;
    mark(a);
    if (!calm()) root.style.scrollBehavior = "smooth";
    location.replace(a.hash);
    setTimeout(function () {
      root.style.scrollBehavior = "";
    }, 100);
  });
  ["wheel", "touchmove", "keydown"].forEach(function (t) {
    addEventListener(t, free, { passive: true });
  });
  addEventListener("pointerdown", function (e) {
    if (!bar.contains(e.target)) free();
  });
  addEventListener("scroll", soon, { passive: true });
  addEventListener("resize", soon);
  look();
})();
`;
const Saved = ({ children }: { children: Child }) => <p class="ok mt-0">{children}</p>;
const Bad = ({ children }: { children: Child }) => <p class="err mt-0">{children}</p>;

// Cycling FTP: shown from Intervals.icu's Ride settings and changed there through POST /thresholds (the same write
// as the Garmin FTP offer), so workouts on the Intervals.icu calendar and the watch follow it too.
export const FTP_NOTE =
  "Ride targets are set in % of it. Saving changes the FTP in your Intervals.icu Ride settings, so workouts there and on your watch use it too.";
export const ftpFoot = (athlete: any, done: unknown) =>
  done
    ? `Saved. Intervals.icu now has ${athlete?.ftp ? `${athlete.ftp} W` : "it"}.`
    : athlete?.ftp
      ? `Now ${athlete.ftp} W in Intervals.icu.`
      : "Not set in Intervals.icu yet.";
function FtpCard({ base, athlete, url }: { base: string; athlete: any; url: URL }) {
  const done = url.searchParams.get("thr"),
    err = url.searchParams.get("threrr");
  return (
    <form method="post" action={`${base}/thresholds`}>
      <input type="hidden" name="back" value="settings" />
      <label for="ftpw" class="mt-0">
        FTP (watts)
      </label>
      <input
        id="ftpw"
        name="ftp"
        type="number"
        inputmode="numeric"
        min="50"
        max="600"
        step="1"
        required
        placeholder="220"
        value={athlete?.ftp ? String(athlete.ftp) : ""}
      />
      <p class="note">{FTP_NOTE}</p>
      {err ? <ThrError base={base} err={err} /> : null}
      <div class="cardfoot">
        <span class={done ? "text-accent" : ""}>{ftpFoot(athlete, done)}</span>
        <button class="small" type="submit">
          Save
        </button>
      </div>
    </form>
  );
}

// Running: the threshold pace runs are shown and sent with. Intervals.icu's (Settings, Run) is used when it's set;
// otherwise the rider can give one here, as a pace or from a recent race (thresholdFromRace).
export const PACE_SAID: Record<string, string> = {
  bad: "That doesn't look like a pace or a race time. Try 4:30 for a pace, or 24:30 (or 1:52:00) for a time.",
  cleared: "Forgotten. Runs show in % until there's a threshold pace again.",
  saved: "Saved.",
};
/** What is known of the threshold pace: before the pace, the pace itself, after it. */
export function paceNow(athlete: any): [string, string, string] {
  const icu = athlete?.runPace,
    mine = athlete?.myPace;
  if (!icu && !mine)
    return [
      "Watts Next doesn't know your threshold pace yet, so runs show in % only. The best place for it is Intervals.icu (Settings, Run, threshold pace). Or give it here:",
      "",
      "",
    ];
  return [
    "Threshold pace ",
    `${fmtPace(paceAt(100, icu || mine))}/km`,
    icu
      ? ", from your Intervals.icu run settings. Change it there and Watts Next picks it up within the hour."
      : ", set here. Intervals.icu has none, so runs go to your calendar with these paces written out.",
  ];
}
export const PACE_RACE = "Don't know it? Use a race or hard solo run from the last couple of months:";
export const paceAbout = (athlete: any) =>
  `Threshold pace is about the pace you could race for an hour. Running workouts are set in % of it: easy runs near 80%, intervals around 100-110%.${athlete?.runPace || athlete?.myPace ? "" : " Without it, runs still go to your calendar in % of the threshold pace set in Intervals.icu."}`;
function PaceCard({ base, athlete, flash }: { base: string; athlete: any; flash: string | null }) {
  const icu = athlete?.runPace,
    mine = athlete?.myPace;
  const [before, pace, after] = paceNow(athlete);
  const form = icu ? null : (
    <>
      <form method="post" action={`${base}/settings/pace`} class="paceform">
        <div class="row">
          <div class="grow">
            <label for="tp">Threshold pace (min:sec per km)</label>
            <input
              id="tp"
              name="pace"
              autocomplete="off"
              placeholder="4:30"
              value={mine ? fmtPace(paceAt(100, mine)) : ""}
              pattern="\d{1,2}:[0-5]\d"
            />
          </div>
          <button type="submit">Save</button>
        </div>
      </form>
      <form method="post" action={`${base}/settings/pace`} class="paceform">
        <p class="note mx-0 mt-3 mb-1.5">{PACE_RACE}</p>
        <div class="row">
          <div>
            <label for="rd">Distance</label>
            <select id="rd" name="race">
              {RACES.map(([m, label]) => (
                <option value={String(m)}>{label}</option>
              ))}
            </select>
          </div>
          <div class="grow">
            <label for="rt">Time</label>
            <input id="rt" name="time" autocomplete="off" placeholder="24:30" pattern="\d{1,2}(:[0-5]\d){1,2}" />
          </div>
          <button type="submit">Work it out</button>
        </div>
      </form>
      {mine ? (
        <form method="post" action={`${base}/settings/pace`}>
          <input type="hidden" name="clear" value="1" />
          <button class="ghost small mt-2.5" type="submit">
            Forget it
          </button>
        </form>
      ) : null}
    </>
  );
  return (
    <>
      {!flash || !PACE_SAID[flash] ? null : flash === "bad" ? (
        <Bad>{PACE_SAID.bad}</Bad>
      ) : (
        <Saved>{PACE_SAID[flash]}</Saved>
      )}
      <p class="note mt-0 text-ink">
        {before}
        {pace ? <b>{pace}</b> : null}
        {after}
      </p>
      {form}
      <p class="note">{paceAbout(athlete)}</p>
    </>
  );
}

// What heart rate targets go by: the rider's own zones from Intervals.icu (Run settings, else another sport's), or
// % of LTHR when there are none.
function hrText(athlete: any) {
  const z = runHrZones(athlete);
  if (!z)
    return `Each step has a heart rate range from your LTHR (${athlete.runLthr} bpm): threshold reps at about 96-99%, easy running at 84-89%.`;
  const from = z.from === "run" ? "Run" : z.from === "ride" ? "Ride" : "";
  const zones = `easy running in ${atZ(z, 80)}, steady running in ${atZ(z, 90)}, threshold reps in ${atZ(z, 98)}, VO2max reps in ${atZ(z, 108)}.`;
  if (z.from === "watts") return `Each step uses the heart rate zones you picked above: ${zones}`;
  return `Each step uses your own heart rate zones from Intervals.icu${from ? ` (${from} settings)` : ""}: ${zones}`;
}
const atZ = (z: any, p: number) => {
  const x = hrZoneFor(p, z);
  return `Z${x!.n}${x!.name ? " " + x!.name : ""} (${bpmRange(x)})`;
};

// Heart rate zones: Intervals.icu's or a zone model (hrmodels.ts), with the top of each zone to change by hand. Kept
// here and written to Intervals.icu (hrsync.ts); the zones it had before can be put back. The model saves as it's picked.
const ZONE_USE = [
  "Recovery jogs, cool-downs",
  "Easy and long runs",
  "Steady, marathon pace",
  "Threshold, tempo",
  "VO2max, 5 km pace",
  "Short fast reps (on pace)",
  "",
];
const ZONE_USE_3 = ["Easy and long runs", "Steady and threshold", "VO2max, 5 km pace"];
export const BUSY_ZONES = ["Saving your zones", "Working out your zones…", "Updating Intervals.icu…"];
export const ZONES_SAID: Record<string, string> = {
  saved:
    "Saved, in Intervals.icu too. Runs set by heart rate change on your calendar at the next sync, or press Sync now on the Plan page.",
  reset: "Back to your Intervals.icu zones.",
  bad: "Each zone's top needs to be a whole number of bpm (80-230), higher than the zone below it.",
  need: "That zone model needs your threshold and max heart rate in Intervals.icu first, with the max well above the threshold.",
};
export const ZONES_LAST = "The last number is your max heart rate.",
  ZONES_OFF = "Intervals.icu has other zones than these now.";
/** What the zones are and where they come from. before: what Intervals.icu had before the first change here. */
export function zonesNow(athlete: any, before: any) {
  const my = athlete?.myHr,
    m = modelById(my?.model),
    icu = athlete?.runHr,
    copied = my?.model === GARMIN_MODEL;
  const z = runHrZones(athlete);
  const rideMax = ownZones(athlete, "ride")?.max || athlete?.rideHr?.max;
  // Rides get their own column when they have as many zones.
  const ride = z && rideMax?.length === z.max.length ? rideMax : null;
  const use = athlete?.runBy === "hr" && athlete?.runLthr && z ? (z.max.length === 3 ? ZONE_USE_3 : ZONE_USE) : [];
  const fits = (x: HrModel) => !!modelZones(x, athlete, "run") && !!modelZones(x, athlete, "ride");
  // Intervals.icu has other zones than the ones picked here: changed there, or never written.
  const off =
    !!my &&
    [
      ["run", icu],
      ["ride", athlete?.rideHr],
    ].some(([sport, there]: any) => {
      const own = ownZones(athlete, sport)?.max;
      return own && there && JSON.stringify(own) !== JSON.stringify(there.max);
    });
  const old = (before?.run || before?.ride)?.max?.length;
  return {
    z,
    ride,
    use,
    off,
    options: [
      {
        id: "icu",
        name:
          my && !off && old
            ? `Your earlier zones (${old} zones)`
            : icu
              ? `Intervals.icu: your ${icu.max.length} zones there`
              : "Intervals.icu: none set there",
        on: !my,
        fits: true,
      },
      // Numbers of your own from before there were models.
      ...(my && !m && !copied ? [{ id: "", name: "Your own zones", on: true, fits: false }] : []),
      ...(copied ? [{ id: "", name: "Copied from Garmin", on: true, fits: false }] : []),
      ...MODELS.map((x) => ({ id: x.id, name: x.label, on: x === m, fits: fits(x) })),
    ],
    about: `${m ? m.about : copied ? "Your zones from Garmin Connect, as they were when you copied them." : my ? "Your own zones, set here." : "The zones from your Intervals.icu settings."}${m && my.max ? " You changed some of the numbers." : ""}`,
    lacks: MODELS.every(fits)
      ? ""
      : "Models you can't pick need a threshold and a max heart rate in your Intervals.icu settings, with the max well above the threshold.",
    kept: `Changes are saved to the Ride and Run settings in Intervals.icu too. Activities already there keep their old zones. ${my && !off && old ? "Pick your earlier zones above to put them back." : "Your current ones are kept, so you can go back."}`,
  };
}
function HrZonesCard({
  base,
  athlete,
  before,
  flash,
}: {
  base: string;
  athlete: any;
  before: any;
  flash: string | null;
}) {
  const { z, ride, use, off, options, about, lacks, kept } = zonesNow(athlete, before),
    busy = JSON.stringify(BUSY_ZONES);
  const cell = (name: string, v: number, label: string) => (
    <td>
      <input type="number" name={name} value={String(v)} min="80" max="230" inputmode="numeric" aria-label={label} />
    </td>
  );
  return (
    <>
      {flash === "saved" || flash === "reset" ? (
        <Saved>{ZONES_SAID[flash]}</Saved>
      ) : flash === "bad" || flash === "need" ? (
        <Bad>{ZONES_SAID[flash]}</Bad>
      ) : null}
      <form method="post" action={`${base}/settings/hrzones`} data-busy={busy}>
        <label for="hrmodel" class="mt-0">
          Zone model
        </label>
        <select id="hrmodel" name="model" onchange="this.form.requestSubmit()">
          {options.map((x) => (
            <option value={x.id} selected={x.on} disabled={!x.fits}>
              {x.name}
            </option>
          ))}
        </select>
        <noscript>
          <div class="mt-3">
            <button type="submit">Use this model</button>
          </div>
        </noscript>
      </form>
      <p class="note">{about}</p>
      {lacks ? <p class="note">{lacks}</p> : null}
      {flash === "scope" || flash === "failed" ? <ThrError base={base} err={flash} /> : null}
      {z ? (
        <form method="post" action={`${base}/settings/hrzones`} data-busy={busy}>
          <table class="hrz">
            <thead>
              <tr>
                <th>Top of each zone, bpm</th>
                {ride ? <th>Rides</th> : null}
                <th>Runs</th>
              </tr>
            </thead>
            <tbody>
              {z.max.map((hi: number, i: number) => (
                <tr>
                  <td>
                    <b>Z{i + 1}</b> {z.names[i] || ""}
                    {use[i] ? <small class="muted block">{use[i]}</small> : null}
                  </td>
                  {ride ? cell(`b${i + 1}`, ride[i], `Top of Z${i + 1} for rides (bpm)`) : null}
                  {cell(`z${i + 1}`, hi, `Top of Z${i + 1} for runs (bpm)`)}
                </tr>
              ))}
            </tbody>
          </table>
          <div class="cardfoot">
            <span>{ZONES_LAST}</span>
            <button class="small" type="submit">
              Save
            </button>
          </div>
        </form>
      ) : null}
      {off ? (
        <form class="cardfoot" method="post" action={`${base}/settings/hrzones`} data-busy={busy}>
          <input type="hidden" name="sync" value="1" />
          <span>{ZONES_OFF}</span>
          <button class="ghost small" type="submit">
            Update
          </button>
        </form>
      ) : null}
      <div class="cardfoot">
        <span>{kept}</span>
      </div>
    </>
  );
}

// Pace or heart rate targets for runs. Heart rate goes as % of LTHR, which Intervals.icu turns into bpm from the
// LTHR in its run settings, so it needs one there.
export const TARGETS_NOTE =
  "Runs already on your calendar change at the next sync, or press Sync now on the Plan page.";
export const targetOptions = (athlete: any) => [
  {
    v: "pace",
    title: "Pace",
    sub: "Each step has a pace range in min/km. Best on flat routes and the track.",
    off: false,
  },
  {
    v: "hr",
    title: "Heart rate",
    off: !athlete?.runLthr,
    sub: athlete?.runLthr
      ? `${hrText(athlete)} Steadier on hills, in heat and on tired legs. Reps under 2 minutes keep a pace target, since heart rate can't catch up with them.`
      : "Needs a threshold heart rate (LTHR) in your Intervals.icu settings (Heart Rate Settings, Threshold HR).",
  },
];
function TargetsCard({ base, athlete, saved }: { base: string; athlete: any; saved: boolean }) {
  const by = runBy(athlete);
  const Opt = ({ v, title, sub, off }: { v: string; title: string; sub: string; off: boolean }) => (
    <label class={off ? "opt opacity-55" : "opt"}>
      <input
        type="radio"
        name="runby"
        value={v}
        checked={by === v}
        disabled={off}
        onchange="this.form.requestSubmit()"
      />
      <span>
        <b>{title}</b>
        <small>{sub}</small>
      </span>
    </label>
  );
  return (
    <form method="post" action={`${base}/settings/pace`}>
      {saved ? <Saved>Saved.</Saved> : null}
      <div class="opts">
        {targetOptions(athlete).map((o) => (
          <Opt {...o} />
        ))}
      </div>
      <noscript>
        <div class="mt-3">
          <button type="submit">Save</button>
        </div>
      </noscript>
      <p class="note">{TARGETS_NOTE}</p>
    </form>
  );
}

// Which readiness Today and the plan go by, once Garmin is connected. Kept with the plan.
export const SOURCE_SUBS = {
  garmin: "Use Garmin sleep, HRV, Body Battery and stress when available.",
  watts: "Use the wellness history from Intervals.icu, including any gaps filled by your connected devices.",
};
function SourceCard({ base, source, saved }: { base: string; source: "garmin" | "watts"; saved: boolean }) {
  const Opt = ({ v, sub }: { v: "garmin" | "watts"; sub: string }) => (
    <label class="opt">
      <input type="radio" name="source" value={v} checked={source === v} onchange="this.form.requestSubmit()" />
      <span>
        <b>{SOURCES[v]}</b>
        <small>{sub}</small>
      </span>
    </label>
  );
  return (
    <form method="post" action={`${base}/settings/readiness`}>
      {saved ? <Saved>Readiness updated.</Saved> : null}
      <div class="opts">
        <Opt v="garmin" sub={SOURCE_SUBS.garmin} />
        <Opt v="watts" sub={SOURCE_SUBS.watts} />
      </div>
      <noscript>
        <div class="mt-3">
          <button type="submit">Save</button>
        </div>
      </noscript>
    </form>
  );
}

// Phone tabs: the four tabs at the bottom of the screen on a phone (the middle one raised); everything else is
// under More. Each select saves as it changes (saveTabs in index.ts swaps two slots when a page is picked twice).
export const SLOT = ["First tab", "Second tab", "Middle (raised)", "Fourth tab"];
export const TABS_ABOUT =
  "The tabs at the bottom of the screen on your phone. More is always last and has every other page, and Settings.";
export const TABS_SAID: Record<string, string> = { saved: "Saved.", reset: "Back to the default tabs." };
export const TABS_DEFAULT = {
  title: "Use the default tabs",
  sub: `${DEFAULT_TABS.map(tabName).join(", ")}, More.`,
  button: "Reset",
};
/** What was picked, what's shown, and why those differ. */
export function tabsNow(saved: unknown, hasPlan: boolean) {
  const tabs = cleanTabs(saved),
    shown = shownTabs(tabs, hasPlan);
  return {
    tabs,
    shown,
    wait:
      !hasPlan && tabs.includes("/plan")
        ? `Plan shows once you have a training plan. Until then ${tabName(shown[tabs.indexOf("/plan")])} takes its place.`
        : "",
  };
}
export const savedTabs = (env: Env) => env.USERS.get<any>("watts:tabs", "json").catch(() => null);
function TabsCard({ base, url, saved, hasPlan }: { base: string; url: URL; saved: unknown; hasPlan: boolean }) {
  const { tabs, shown, wait } = tabsNow(saved, hasPlan);
  const q = url.searchParams.get("tabs");
  return (
    <form method="post" action={`${base}/settings/tabs`}>
      {q ? <p class="note mt-0 text-accent">{TABS_SAID[q] || TABS_SAID.saved}</p> : null}
      <p class="note mt-0">{TABS_ABOUT}</p>
      <TabsPreview tabs={shown} />
      {wait ? <p class="note">{wait}</p> : null}
      {tabs.map((t, i) => (
        <div class="tabrow">
          <label for={"t" + i}>{SLOT[i]}</label>
          <select id={"t" + i} name={"t" + i} onchange="this.form.requestSubmit()">
            {TAB_PAGES.map((p) => (
              <option value={p} selected={p === t}>
                {tabName(p)}
              </option>
            ))}
          </select>
        </div>
      ))}
      <noscript>
        <div class="mt-[14px]">
          <button type="submit">Save</button>
        </div>
      </noscript>
      {saved ? (
        <div class="cardfoot">
          <span>
            <b class="font-semibold text-ink">{TABS_DEFAULT.title}</b>
            <br />
            {TABS_DEFAULT.sub}
          </span>
          <button class="ghost small" type="submit" name="reset" value="1">
            Reset
          </button>
        </div>
      ) : null}
    </form>
  );
}

// The site's key pair for notifications is made here, the first time anyone opens Settings (one KV write, ever).
// Whether this device is on is only known in the browser: PUSH_JS corrects the row's value.
async function notificationsRow(env: Env, base: string, url: URL): Promise<Child> {
  const [rec, v] = await Promise.all([loadPush(env), vapid(env, true).catch(() => null)]);
  return v ? (
    <Row id="notifications" title="Notifications" value={rec.subs.length ? kindsOn(rec) : "Off"}>
      <PushCard base={base} rec={rec} pub={v.pub} url={url} />
    </Row>
  ) : null;
}

// Which of the two emails (mail.tsx) are set up, and a test of both to the owner's own address.
function MailRow({
  env,
  base,
  tested,
}: {
  env: Env;
  base: string;
  tested: { owner: string | null; rider: string | null; garmin: string | null } | null;
}) {
  const you = ownerMailReady(env),
    them = riderMailReady(env);
  const sub =
    you && them
      ? "You hear when someone asks to join, and riders can ask for one when they're in."
      : you
        ? "You hear when someone asks to join. Riders get none until RESEND_API_KEY is set in Cloudflare."
        : them
          ? "Riders can ask for one when they're in. You get none until OWNER_EMAIL is set in Cloudflare."
          : "Off. Set OWNER_EMAIL and RESEND_API_KEY in Cloudflare to turn them on.";
  const line = (what: string, on: boolean, err: string | null) =>
    !on ? null : err ? (
      <Bad>
        {what} wasn't sent: {err}
      </Bad>
    ) : (
      <Saved>{what} was sent to you.</Saved>
    );
  return (
    <>
      {env.OWNER_EMAIL ? (
        <ActRow
          title="Emails"
          sub={sub}
          button="Send tests"
          action={`${base}/settings/riders`}
          fields={{ action: "testmail" }}
        />
      ) : (
        <p class="note">
          <b>Emails:</b> {sub}
        </p>
      )}
      {tested ? line("The email about someone joining", you, tested.owner) : null}
      {tested ? line("The email a rider gets", them, tested.rider) : null}
      {tested?.garmin ? line("The email about Garmin", them, tested.garmin === "sent" ? null : tested.garmin) : null}
    </>
  );
}

const GarminMailed = ({ sent, none, failed }: { sent: number; none: number; failed: number }) => {
  const riders = (n: number) => `${n} rider${n === 1 ? "" : "s"}`;
  return (
    <>
      {sent ? <Saved>Sent to {riders(sent)}.</Saved> : null}
      {none ? (
        <p class="note">
          {riders(none)} without a confirmed address on Intervals.icu got no email. They see it on Today.
        </p>
      ) : null}
      {failed ? <Bad>{riders(failed)} couldn't be written to. Press the button below to try again.</Bad> : null}
    </>
  );
};

// Riders who signed in with Intervals.icu: waiting ones first, each with Approve / Remove.
async function ridersRow(env: Env, base: string, url: URL): Promise<Child> {
  const all = Object.entries(await listRiders(env)).sort(
    ([, a]: [string, any], [, b]: [string, any]) =>
      Number(!!a.approved) - Number(!!b.approved) || String(b.seen).localeCompare(String(a.seen)),
  );
  const count = approvedCount(Object.fromEntries(all));
  const waiting = all.filter(([, r]: [string, any]) => !r.approved).length;
  const full = url.searchParams.get("full") ? (
    <Bad>
      Watts Next is full ({maxRiders(env)} riders). Remove someone first, or raise WATTS_MAX_RIDERS in Cloudflare.
    </Bad>
  ) : null;
  const q = url.searchParams,
    mail = q.get("mail"),
    n = (k: string) => Number(q.get(k)) || 0;
  const said =
    mail === "sent" ? (
      <Saved>Approved, and their email is on its way.</Saved>
    ) : mail === "failed" ? (
      <Bad>Approved, but their email couldn't be sent. They'll see it when they open Watts Next again.</Bad>
    ) : mail === "garmin" ? (
      <GarminMailed sent={n("sent")} none={n("none")} failed={n("failed")} />
    ) : null;
  const left = await garminMailLeft(env).catch(() => 0);
  const mails = (
    <MailRow
      env={env}
      base={base}
      tested={
        mail === "test" ? { owner: q.get("mailowner"), rider: q.get("mailrider"), garmin: q.get("mailgarmin") } : null
      }
    />
  );
  if (!all.length)
    return (
      <Row id="riders" title="Riders" value="None yet">
        <p class="note m-0">
          No one else yet. Anyone with an Intervals.icu account can sign in at this page's address (they don't need the
          connector), then they show up here for you to approve. Up to {maxRiders(env)} riders.
        </p>
        {mails}
      </Row>
    );
  const Btn = ({
    id,
    action,
    label,
    ghost = false,
  }: {
    id: string;
    action: string;
    label: string;
    ghost?: boolean;
  }) => (
    <form method="post" action={`${base}/settings/riders`}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="action" value={action} />
      <button class={`small${ghost ? " ghost" : ""}`} type="submit">
        {label}
      </button>
    </form>
  );
  return (
    <Row
      id="riders"
      title="Riders"
      value={waiting ? `${waiting} waiting` : `${count} of ${maxRiders(env)}`}
      tone={waiting ? "warn" : undefined}
    >
      {full}
      {q.get("remove") === "name" ? <Bad>Nobody was removed: the name you typed didn't match.</Bad> : null}
      {said}
      <ul class="riders">
        {all.map(([id, r]: [string, any]) => (
          <li>
            <div class="grow">
              <b>{r.name || id}</b>
              <span class="note block m-0">
                {r.approved ? `Last opened ${dayLabel(r.seen)}` : `Waiting since ${dayLabel(r.joined)}`}
              </span>
            </div>
            {r.approved ? null : <Btn id={id} action="approve" label="Approve" />}
            {r.approved ? (
              <RemoveButton id={id} name={r.name} />
            ) : (
              <Btn id={id} action="remove" label="Decline" ghost />
            )}
          </li>
        ))}
      </ul>
      <p class="note">
        {count} of {maxRiders(env)} places taken. Removing a rider deletes their plan, chat and check-ins here; workouts
        already on their Intervals.icu calendar stay.
      </p>
      {mails}
      {left ? (
        <ActRow
          title="Tell riders about Garmin Connect"
          sub={`One email to each rider who hasn't connected it${left === 1 ? "" : ` (${left} now)`}. "Send tests" above sends you the same one.`}
          button={left === 1 ? "Email 1 rider" : `Email ${left} riders`}
          action={`${base}/settings/riders`}
          fields={{ action: "garminmail" }}
        />
      ) : null}
      {count ? <RemoveDialog base={base} /> : null}
    </Row>
  );
}

// The switch for the connector's Garmin keys (garminkeys.ts).
async function garminKeysRow(env: Env, base: string, url: URL): Promise<Child> {
  const off = await garminOffSince(env).catch(() => undefined);
  if (off === undefined) return null;
  return (
    <Row
      id="garminkeys"
      title="Garmin keys in the connector"
      value={off ? "Off" : "On"}
      tone={off ? "warn" : undefined}
    >
      {url.searchParams.get("garminkeys") ? (
        <Saved>{off ? "Turned off." : "Turned on. Members' saved keys work again."}</Saved>
      ) : null}
      <ActRow
        title={off ? "Members' keys aren't used" : "Members can use their own key"}
        sub={`${off ? `Off since ${dayLabel(off.slice(0, 10))}. The Garmin tools in Claude and ChatGPT work with your key only.` : "For the Garmin tools in Claude and ChatGPT. Turned off, only your key works there."} Saved keys are kept. Watts Next itself uses no keys.`}
        button={off ? "Turn on" : "Turn off"}
        action={`${base}/settings/garminkeys`}
        fields={{ to: off ? "on" : "off" }}
      />
    </Row>
  );
}

// What went wrong in the last week (alerts.ts), and an alert to try out.
async function errorsRow(env: Env, base: string, url: URL): Promise<Child> {
  if (!env.WATTS_DB) return null;
  const list = await recentErrors(env.WATTS_DB).catch(() => null),
    sent = url.searchParams.get("alert");
  const day = list?.filter((x) => Date.now() - Date.parse(x.last_at.replace(" ", "T") + "Z") < 86400e3).length;
  return (
    <Row
      id="errors"
      title="Errors"
      value={!list ? "Not known" : day ? `${day} today` : list.length ? `${list.length} this week` : "None this week"}
      tone={day ? "warn" : undefined}
    >
      {list?.length ? (
        <ul class="riders">
          {list.map((x) => (
            <li>
              <div class="grow">
                <b>{x.what}</b>
                <span class="note block m-0 [overflow-wrap:anywhere]">{x.message}</span>
                <span class="note block m-0">
                  {x.times === 1 ? "Once" : `${x.times} times`}, last {ago(x.last_at)}
                </span>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      <ActRow
        title="Email alerts"
        sub={
          ownerMailReady(env)
            ? "You get one email a day for each kind of error, and never more than 5 in a day."
            : "Off. Set OWNER_EMAIL in Cloudflare to turn them on."
        }
        button="Send a test"
        action={`${base}/settings/alerts`}
      />
      {sent === "sent" ? (
        <Saved>The test was sent to you.</Saved>
      ) : sent ? (
        <Bad>The test wasn't sent: {sent}</Bad>
      ) : null}
    </Row>
  );
}

// The daily backups (src/db/backup.ts): when the last ones were made; restoring is on its own page.
async function backupsRow(env: Env, base: string): Promise<Child> {
  if (!env.WATTS_DB) return null;
  const state = await backupState(env.WATTS_DB).catch(() => null),
    days = Object.values(state || {})
      .map((x) => x.day)
      .sort();
  const old = !days.length || Date.now() - Date.parse(days[0]) > 2.5 * 86400e3;
  return (
    <Row
      id="backups"
      title="Backups"
      value={
        !days.length
          ? "None yet"
          : old
            ? `Behind since ${dayLabel(days[0])}`
            : `Up to ${dayLabel(days[days.length - 1])}`
      }
      tone={days.length && old ? "warn" : undefined}
    >
      <ActRow
        title="Daily backups"
        sub="Each rider's plan, chat, check-ins, finished sessions and settings, encrypted. Kept for 7 days, and Sunday's for 4 weeks."
        button="See or restore"
        href={`${base}/settings/backups`}
      />
    </Row>
  );
}

// Today's Workers AI neurons against the free daily allowance (aiusage.js), whether it's paused after running out, and
// what the owner's Claude answers cost this month.
async function usageRow(env: Env, claude: any, hasKey: boolean): Promise<Child> {
  if (!env.AI && !hasKey) return null;
  const [u, out]: any[] = env.AI
    ? await Promise.all([workersAIUsage(env), env.USERS.get("watts:ai-out").catch(() => null)])
    : [];
  const pct = u?.used != null && u.limit ? Math.round((u.used / u.limit) * 100) : null;
  const value = out
    ? "Used up today"
    : pct != null
      ? `${pct}% today`
      : u
        ? "Not known"
        : claude?.msgs
          ? fmtUsd(claudeCost(claude))
          : "None yet";
  return (
    <Row id="usage" title="AI usage" value={value} tone={out || (pct ?? 0) >= 80 ? "warn" : undefined}>
      {u ? <UsageCard u={u} paused={!!out} /> : null}
      {hasKey ? <ClaudeUse use={claude} /> : null}
    </Row>
  );
}

// back: "setup" on the Set up page (setup.tsx), which has the same key card.
const Back = ({ to }: { to?: "setup" }) => (to ? <input type="hidden" name="back" value={to} /> : null);
// Coach AI: a rider's own Anthropic key, so their coach chat uses Claude Haiku (paid by them, not the owner).
// Connected + Replace / Remove, or the key field with what it's for and how it's kept.
export const CLAUDE_DONE: Record<string, string> = {
  saved: "Key saved. Your coach now uses Claude Haiku 5.5.",
  removed: "Anthropic key removed. The coach uses the free models again.",
};
const CLAUDE_PRIVACY =
  "Your key is stored encrypted, used only for your own coach and sent only to Anthropic. Nobody else's chat uses it, and you can remove it any time.";
// "Claude this month": answers, tokens and the estimated cost at list price, from the rider's own count.
const fmtTokens = (n: number) =>
  n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : String(n);
const fmtUsd = (x: number) => (x < 0.01 ? "under $0.01" : `about $${x < 10 ? x.toFixed(2) : x.toFixed(0)}`);
/** The parts of the line, its numbers in bold on the page. */
export function claudeMonth(use: any): string[] {
  if (!use?.msgs) return ["Claude this month: no answers yet."];
  const tokens = use.input + use.cacheRead + use.cacheWrite + use.output;
  return [
    "Claude this month: ",
    String(use.msgs),
    ` ${use.msgs === 1 ? "answer" : "answers"} · ${fmtTokens(tokens)} tokens · `,
    fmtUsd(claudeCost(use)),
    ". An estimate at list price; the Anthropic Console has the exact bill.",
  ];
}
const ClaudeUse = ({ use }: { use: any }) => (
  <p class="note mb-0">{claudeMonth(use).map((x, i) => (i % 2 ? <b>{x}</b> : x))}</p>
);
export const claudeKept = (isOwner: boolean) =>
  isOwner
    ? "Your key is stored encrypted, used only for your own coach and sent only to Anthropic. Riders never use it: they add their own key, or get the free models."
    : CLAUDE_PRIVACY;
export const CLAUDE_ASK = "Remove your Anthropic key? The coach goes back to the free models.";
export const claudeAdded = (key: any) =>
  key.savedAt
    ? `Your key, added ${dayLabel(String(key.savedAt).slice(0, 10), { day: "numeric", month: "short", year: "numeric" })}`
    : "Your key";
export const CLAUDE_OFFER =
  "Optional. The coach runs on free AI models, which are sometimes slow or busy. Add your own Anthropic API key and the chat and workout photos use Claude Haiku 5.5 (and Today's note, the morning review and plan builds fall back to it when the free model fails): quicker and more reliable, usually well under $1 a month, billed to you by Anthropic.";
export const CLAUDE_ON =
  "Your coach uses Claude Haiku 5.5 first for the chat and workout photos. Today's note, the morning review and plan builds start on the free Llama 4 Scout, and Claude takes over when it fails. The free Gemma 4 and Llama 4 Scout step in when Claude is unavailable or your credit runs out. Anthropic bills you directly.";
export const CLAUDE_SECRET =
    "Save your key here instead and it's used in place of the secret; then you can delete ANTHROPIC_API_KEY in Cloudflare.",
  CLAUDE_CHECKED = "Checked with Anthropic before it's saved.";
// claudeKey (from index.ts): { source: "saved", savedAt } for a key saved here, { source: "secret" } when the owner's
// chat uses the ANTHROPIC_API_KEY Cloudflare secret, or null. The owner saves a key here too (KV watts:claude-key);
// a saved key wins over the secret, so the secret can be deleted.
export function ClaudeCard({
  base,
  url,
  use,
  claudeKey,
  isOwner = false,
  showUse = true,
  back,
}: {
  base: string;
  url: URL;
  use: any;
  claudeKey: any;
  isOwner?: boolean;
  showUse?: boolean;
  back?: "setup";
}) {
  const err = url.searchParams.get("claudeerr");
  const done = CLAUDE_DONE[url.searchParams.get("claude")!];
  const flash = err ? <p class="err mt-0">{err}</p> : done ? <p class="ok mt-0">{done}</p> : null;
  const privacy = claudeKept(isOwner);
  const KeyField = ({ label }: { label: string }) => (
    <>
      <label for="ckey">{label}</label>
      <input id="ckey" name="ckey" type="password" autocomplete="off" placeholder="sk-ant-..." required />
    </>
  );
  const ReplaceForm = ({ open, label, button }: { open: boolean; label: string; button: string }) => (
    <form id="crepf" method="post" action={`${base}/settings/claude`} class="mt-3" hidden={!open}>
      <Back to={back} />
      <input type="hidden" name="action" value="save" />
      <KeyField label={label} />
      <div class="row mt-3">
        <button type="submit">{button}</button>
        <button
          class="ghost"
          type="button"
          onclick="this.form.hidden=true;this.form.reset();document.getElementById('crep').hidden=false"
        >
          Cancel
        </button>
      </div>
    </form>
  );
  const reveal =
    "this.hidden=true;var f=document.getElementById('crepf');f.hidden=false;f.querySelector('input[name=ckey]').focus()";
  const open = !!err;
  if (claudeKey?.source === "saved") {
    return (
      <div>
        {flash}
        <div class="acct">
          <div class="grow">
            <b>Claude Haiku 5.5</b>
            <span class="note block m-0">{claudeAdded(claudeKey)}</span>
          </div>
          <button id="crep" class="ghost small" type="button" hidden={open} onclick={reveal}>
            Replace
          </button>
          <form
            method="post"
            action={`${base}/settings/claude`}
            onsubmit={`return confirm(${JSON.stringify(CLAUDE_ASK)})`}
          >
            <Back to={back} />
            <input type="hidden" name="action" value="remove" />
            <button class="ghost small" type="submit">
              Remove
            </button>
          </form>
        </div>
        {showUse ? <ClaudeUse use={use} /> : null}
        <p class="note">
          {CLAUDE_ON} {privacy}
        </p>
        <ReplaceForm open={open} label="New key" button="Save new key" />
      </div>
    );
  }
  if (isOwner && claudeKey?.source === "secret") {
    return (
      <div>
        {flash}
        <div class="acct">
          <div class="grow">
            <b>Claude Haiku 5.5</b>
            <span class="note block m-0">On, with the ANTHROPIC_API_KEY secret</span>
          </div>
          <button id="crep" class="ghost small" type="button" hidden={open} onclick={reveal}>
            Save key here
          </button>
        </div>
        {showUse ? <ClaudeUse use={use} /> : null}
        <p class="note">
          {CLAUDE_SECRET} {privacy}
        </p>
        <ReplaceForm open={open} label="Anthropic API key" button="Save key" />
      </div>
    );
  }
  return (
    <form method="post" action={`${base}/settings/claude`}>
      {flash}
      <p class="note mt-0">{CLAUDE_OFFER}</p>
      <ClaudeKeySteps />
      <Back to={back} />
      <input type="hidden" name="action" value="save" />
      <KeyField label="Anthropic API key" />
      <p class="note">{privacy}</p>
      <div class="cardfoot">
        <span>{CLAUDE_CHECKED}</span>
        <button class="small" type="submit">
          Use my key
        </button>
      </div>
    </form>
  );
}

// Instant updates (the Intervals.icu webhook): a footer row in the owner's Intervals.icu row, with its
// status and a Connect/Reconnect button, or the setup steps folded away while it isn't set up in Cloudflare.
export const hookText = (link: unknown, last: string | null) =>
  link
    ? `Instant updates on: new rides arrive a minute or two after uploading.${last ? ` Last ${last.slice(0, 16).replace("T", " ")} UTC.` : ""}`
    : "Instant updates are off. Connect so Intervals.icu sends new rides here.";
async function hookRow(env: Env, base: string, url: URL): Promise<Child> {
  const err = url.searchParams.get("hookerr");
  const flash = err ? (
    <p class="err">{err}</p>
  ) : url.searchParams.get("hooked") ? (
    <p class="note text-accent">Instant updates connected.</p>
  ) : null;
  if (!webhookReady(env)) {
    const here = url.origin + base;
    return (
      <>
        <div class="cardfoot" id="hook">
          <span>Instant updates are off. Rides come in at the morning runs, when you open Today or check in.</span>
        </div>
        <details class="hooksetup">
          <summary>Set up instant updates</summary>
          <ol class="note">
            <li>
              Create an app at{" "}
              <a href="https://intervals.icu/oauth/apply" rel="noopener">
                intervals.icu/oauth/apply
              </a>{" "}
              and wait for it to be approved.
            </li>
            <li>
              In Intervals.icu Settings, find the app and press Manage App. Add the redirect URL{" "}
              <code>{here}/settings/connected</code> and the webhook URL <code>{here}/webhook</code> ticking
              ACTIVITY_UPLOADED, ACTIVITY_ANALYZED and WELLNESS_UPDATED. For the webhook authorization header, make up a
              long random string and enter <code>Bearer &lt;string&gt;</code>.
            </li>
            <li>
              In Cloudflare, add the secrets <code>INTERVALS_CLIENT_ID</code> and <code>INTERVALS_CLIENT_SECRET</code>{" "}
              from that page, and <code>INTERVALS_WEBHOOK_SECRET</code> set to the same random string.
            </li>
            <li>Come back here and press Connect.</li>
          </ol>
        </details>
      </>
    );
  }
  const [link, last] = await Promise.all([webhookLink(env), env.USERS.get("watts:webhook:last")]);
  return (
    <>
      {flash}
      <div class="cardfoot" id="hook">
        <span>{hookText(link, last)}</span>
        <a class={`btn small${link ? " ghost" : ""}`} href={`${base}/settings/connect`}>
          {link ? "Reconnect" : "Connect"}
        </a>
      </div>
    </>
  );
}

// ---------- the page ----------

// Settings, the owner's and a rider's: a row per setting in groups, what changes most first. The owner also gets
// instant updates, riders and AI usage; a rider can delete what Watts Next keeps about them.
export const icuAbout = (isOwner: boolean) =>
  `${isOwner ? "Workouts" : "Your plan's workouts"} go to this account's calendar, and FTP and recovery data come from it. Change power zones in Intervals.icu; Watts Next picks them up within the hour.`;
export const OTHERS = {
    title: "Sign out on other devices",
    sub: "Ends every other sign-in and its notifications. You stay signed in here.",
    button: "Sign out others",
  },
  OTHERS_DONE = "You're signed out on every other device.";
export const termsText = (isOwner: boolean, owner: any) =>
  isOwner
    ? "What riders agree to before they start."
    : `You agreed on ${agreedOn(owner)}. To take that back, delete your data below.`;
export const DELETE = {
  title: "Delete my Watts Next data",
  sub: "Deletes your plan, coach chat, check-ins and saved ride graphs, and takes the plan's upcoming workouts off your Intervals.icu calendar. Your rides on Intervals.icu stay. You also leave Watts Next; signing in again asks the owner to approve you again.",
  ask: "Delete your plan, coach chat and check-ins? This can't be undone.",
};
export async function settingsPage(ctx: any) {
  const { env, base, url, owner, athlete, isOwner, claudeKey } = ctx;
  // Without OWNER_ATHLETE_ID the owner picks the account to train with here.
  const pick = isOwner && !env.OWNER_ATHLETE_ID;
  const q = url.searchParams;
  const [choices, plan, use, tabs, body, look, push, before, riders, hook, learn, seen, fresh, received] =
    await Promise.all([
      pick ? ownerChoices(env) : [],
      loadPlan(env),
      claudeKey ? claudeUse(env) : null,
      savedTabs(env),
      loadBody(env),
      loadLook(env),
      notificationsRow(env, base, url),
      athlete?.myHr ? zonesBefore(env) : null,
      isOwner ? ridersRow(env, base, url) : null,
      isOwner ? hookRow(env, base, url) : null,
      loadLearn(env),
      owner ? seenIn(owner, ctx.today) : null,
      // A device connected a moment ago shows up: the connections are read again, not taken from the hourly copy.
      owner && athlete && Date.now() - (athlete.at || 0) > 60e3
        ? withTimeout(refreshAthlete(env, owner), 2500, "athlete").catch(() => null)
        : null,
      garminReceived(env, owner, ctx.today).catch(() => null),
    ]);
  const links = (fresh || athlete)?.links || null,
    devices = deviceList(links, seen);
  const [usage, errors, backups, garminKeys] = isOwner
    ? await Promise.all([
        usageRow(env, use, !!claudeKey),
        errorsRow(env, base, url),
        backupsRow(env, base),
        garminKeysRow(env, base, url),
      ])
    : [];
  const v = settingValues({ ...ctx, plan, body, look });
  /** A row of settingsdata.ts: its name and value. */
  const row = (id: Exclude<keyof typeof NAMES, "devices">) => ({ id, title: NAMES[id], ...v[id]! });
  const flash = q.get("saved") ? (
    <div class="flash ok">Saved.</div>
  ) : q.get("err") ? (
    <div class="flash err">That account isn't a member any more.</div>
  ) : null;
  return wattsPage(
    base,
    "Settings",
    <div class="tday">
      {flash}
      <div class="hero">
        <div>
          <p class="eyebrow">{whoIs(athlete, owner)}</p>
          <h1>Settings</h1>
        </div>
      </div>
      <SectionBar
        sections={[
          ["training", "Training"],
          ["app", "App"],
          ["connections", "Connections"],
          ...(isOwner ? [["manage", "Owner"] as [string, string]] : []),
          ["account", "Account"],
        ]}
      />
      <Group id="training" title="Training">
        {athlete ? (
          <>
            {!v.ftp ? null : (
              <Row {...row("ftp")}>
                <FtpCard base={base} athlete={athlete} url={url} />
              </Row>
            )}
            <Row {...row("ridetargets")}>
              <RideTargetsCard base={base} athlete={athlete} url={url} />
            </Row>
            <Row {...row("hrzones")}>
              <HrZonesCard base={base} athlete={athlete} before={before} flash={q.get("hr")} />
            </Row>
          </>
        ) : null}
        <Row {...row("pace")}>
          <PaceCard base={base} athlete={athlete} flash={q.get("pace")} />
        </Row>
        <Row {...row("targets")}>
          <TargetsCard base={base} athlete={athlete} saved={!!q.get("runby")} />
        </Row>
        {athlete ? (
          <Row {...row("wear")}>
            <WearSetting
              base={base}
              wears={athlete.wears || (owner?.garminLink ? "night" : null)}
              saved={!!q.get("wear")}
            />
          </Row>
        ) : null}
        {v.sleepTarget ? (
          <Row {...row("sleepTarget")}>
            {q.get("sleepTarget") === "saved" ? <Saved>Saved.</Saved> : null}
            {q.get("sleepTarget") === "bad" ? <p class="flash err">{SLEEP_ERROR}</p> : null}
            <form method="post" action={`${base}/settings/sleep`}>
              <label for="sleep-target" class="mt-0">
                Sleep you need
              </label>
              <select id="sleep-target" name="target" onchange="this.form.requestSubmit()">
                {sleepOptions(athlete.sleepTarget).map((o) => (
                  <option value={o.value} selected={o.on}>
                    {o.name}
                  </option>
                ))}
              </select>
              <noscript>
                <div class="mt-3">
                  <button type="submit">Save</button>
                </div>
              </noscript>
              <p class="note">{SLEEP_NOTE}</p>
            </form>
          </Row>
        ) : null}
        {v.source ? (
          <Row {...row("source")}>
            <SourceCard base={base} source={sourceOf(plan)} saved={!!q.get("readiness")} />
          </Row>
        ) : null}
      </Group>
      <Group id="app" title="App">
        {q.get("lessons") ? <Saved>Saved.</Saved> : null}
        <TodayRow base={base} on={lessonsOn(learn)} back={{ back: "settings" }} />
        {push}
        <Row id="tabs" title="Phone tabs" value={tabs ? "Your own" : "Default"}>
          <TabsCard base={base} url={url} saved={tabs} hasPlan={!!plan} />
        </Row>
        <Row {...row("figure")}>
          <FigureCard base={base} body={body} look={look} saved={q.get("figure") === "saved"} />
        </Row>
      </Group>
      <Group id="connections" title="Connections">
        <ActRow
          title="Setup guide"
          sub="How to connect your devices, step by step"
          button="Open"
          href={`${base}/setup`}
        />
        <Row {...row("icu")}>
          {pick ? <AccountPick base={base} choices={choices} owner={owner} /> : null}
          <p class="note mt-0">{icuAbout(isOwner)}</p>
          {hook}
        </Row>
        {owner ? (
          <Row
            id="devices"
            title={NAMES.devices}
            value={devicesValue(devices, !!(links && seen))}
            tone={devices.some(works) ? "good" : undefined}
          >
            <DevicesCard
              base={base}
              list={devices}
              links={links}
              seen={seen}
              today={ctx.today}
              athlete={athlete}
              url={url}
            />
          </Row>
        ) : null}
        {v.garmin ? (
          <Row {...row("garmin")}>
            <GarminConnect base={base} owner={owner} got={received} today={ctx.today} url={url} />
          </Row>
        ) : null}
        <Row {...row("claude")}>
          <ClaudeCard base={base} url={url} use={use} claudeKey={claudeKey} isOwner={isOwner} showUse={!isOwner} />
        </Row>
      </Group>
      {isOwner ? (
        <Group id="manage" title="Owner" sub="only you see this">
          {riders}
          {garminKeys}
          {usage}
          {errors}
          {backups}
        </Group>
      ) : null}
      <Group id="account" title="Account">
        {url.searchParams.get("others") ? <Saved>{OTHERS_DONE}</Saved> : null}
        <ActRow
          title="Sign out"
          sub="Otherwise you stay signed in on this device for 90 days"
          button="Sign out"
          action={`${base}/logout`}
        />
        {canEndSessions(ctx.sharedEnv || ctx.env) ? <ActRow {...OTHERS} action={`${base}/logout/others`} /> : null}
        <div class="actrow" id="terms">
          <span>
            <b>Terms and privacy</b>
            <small>{termsText(isOwner, owner)}</small>
          </span>
          <span class="actbtns">
            <a class="btn ghost small" href={`${base}/terms`}>
              Terms
            </a>
            <a class="btn ghost small" href={`${base}/privacy`}>
              Privacy
            </a>
          </span>
        </div>
        {isOwner ? null : (
          <form
            class="actrow"
            id="data"
            method="post"
            action={`${base}/settings/delete`}
            onsubmit={`return confirm(${JSON.stringify(DELETE.ask)})`}
          >
            <span>
              <b>{DELETE.title}</b>
              <small>{DELETE.sub}</small>
            </span>
            <button class="ghost small" type="submit">
              Delete
            </button>
          </form>
        )}
      </Group>
      <script dangerouslySetInnerHTML={{ __html: [OPEN_JS, SECTIONS_JS].join(";") }} />
    </div>,
    { active: "/settings" },
  );
}

// The member account the owner trains with.
function AccountPick({ base, choices, owner }: { base: string; choices: any[]; owner: any }) {
  const current = owner ? (owner.legacy ? "owner" : String(owner.athleteId)) : "";
  if (!choices.length) return <p class="note mt-0">No members yet. Join at the connector's join page first.</p>;
  return (
    <form method="post" action={`${base}/settings`} class="mb-3">
      <label for="o">Train with</label>
      <div class="row">
        <div class="grow">
          <select id="o" name="owner">
            {choices.map((c: any) => (
              <option value={c.sub} selected={c.sub === current}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <button type="submit">Save</button>
      </div>
    </form>
  );
}
