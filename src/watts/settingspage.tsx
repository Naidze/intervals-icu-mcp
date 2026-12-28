// Watts Next's Settings (the owner's and a rider's). Signing in and waiting for approval: welcomepage.tsx.
// The handlers that save what these forms send stay in index.ts.

import { canEndSessions } from "./auth.js";
import { dayLabel } from "./days.js";
import { ClaudeKeySteps, GARMIN_KEY_URL, GarminKeySteps } from "./connectguide.js";
import { RideTargetsCard } from "./ridetargets.js";
import { WEAR_WORD, WearSetting } from "./wear.js";
import { MCP_URL } from "../config.js";
import { agreedOn } from "./consent.js";
import { ownerMailReady, riderMailReady } from "./mail.js";
import { TodayRow, lessonsOn, loadLearn } from "./learn.js";
import { ActRow, DEFAULT_TABS, OPEN_JS, TAB_PAGES, TabsPreview, cleanTabs, shownTabs, tabName, wattsPage } from "./layout.js";
import { ThrError } from "./cards.js";
import { RemoveButton, RemoveDialog } from "./removerider.js";
import { approvedCount, listRiders, maxRiders } from "./rider.js";
import { GARMIN_MODEL, MODELS, garminSynced, modelById, modelZones, ownZones, type HrModel } from "./hrmodels.js";
import { getSnapshot } from "./garminready.js";
import { zonesBefore } from "./hrsync.js";
import { garminFor } from "./account.js";
import { GarminConnect, garminOffered, garminReceived } from "./garmincard.js";
import { GARMIN_OFF, garminOffSince } from "./garminoff.js";
import { ownerChoices, refreshAthlete, runHrZones } from "./owner.js";
import { deviceList, devicesValue, seenIn, works } from "./devices.js";
import { DevicesCard } from "./devicescard.js";
import { withTimeout } from "./timeout.js";
import { RACES, bpmRange, fmtPace, hrZoneFor, paceAt } from "./sport.js";
import { loadBody, loadLook } from "./gym.js";
import { FigureCard } from "./gympages.js";
import { loadPlan } from "./sync.js";
import { claudeCost, claudeUse } from "./claude.js";
import { UsageCard, workersAIUsage } from "./aiusage.js";
import { loadPush, vapid } from "./push.js";
import { PushCard, kindsOn } from "./pushcard.js";
import { webhookLink, webhookReady } from "./webhook.js";
import type { Child } from "./jsx.js";
import { recentErrors } from "./alerts.js";
import { backupState } from "../db/backup.js";
import { ago } from "./backupspage.js";
import type { Env } from "../types.js";

// ---------- settings rows ----------

// One setting: its name and current value on one line; opens to change it. A link to #id opens it (OPEN_JS).
// tone: a green dot (connected) or an orange one (needs a look).
function Row({ id, title, value, tone, children }: { id: string; title: string; value: Child; tone?: "good" | "warn"; children?: Child }) {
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
        <a href={"#" + id} aria-current={i ? undefined : "true"}>{title}</a>
      ))}
    </nav>
  );
}
// Marked: the last section that starts above a line just under the bar. Over the last screenful the line moves down to
// the bottom, so that short sections at the end get their turn too. A tapped one stays marked until the rider scrolls.
// Jumps don't add to the browser's history: Back leaves Settings.
const SECTIONS_JS = `(function(){var bar=document.getElementById("setnav"),root=document.documentElement,links=[].slice.call(bar.children),tapped=null,due=0;
function mark(a){if(a.hasAttribute("aria-current"))return;links.forEach(function(x){x.removeAttribute("aria-current")});a.setAttribute("aria-current","true");
bar.scrollTo({left:a.offsetLeft-(bar.clientWidth-a.offsetWidth)/2,behavior:calm()?"instant":"smooth"})}
function calm(){return matchMedia("(prefers-reduced-motion: reduce)").matches}
function look(){due=0;if(tapped)return mark(tapped);var top=bar.getBoundingClientRect().bottom+24,max=root.scrollHeight-innerHeight,last=Math.min(max,innerHeight),left=max-scrollY;
var line=last>0&&left<last?top+(innerHeight-top)*(1-Math.max(0,left)/last):top,on=links[0];
links.forEach(function(a){if(document.getElementById(a.hash.slice(1)).getBoundingClientRect().top<=line)on=a});mark(on)}
function soon(){if(!due)due=requestAnimationFrame(look)}
function free(){tapped=null}
bar.addEventListener("click",function(e){var a=e.target.closest("a");if(!a||e.metaKey||e.ctrlKey||e.shiftKey)return;e.preventDefault();tapped=a;mark(a);
if(!calm())root.style.scrollBehavior="smooth";location.replace(a.hash);setTimeout(function(){root.style.scrollBehavior=""},100)});
["wheel","touchmove","keydown"].forEach(function(t){addEventListener(t,free,{passive:true})});
addEventListener("pointerdown",function(e){if(!bar.contains(e.target))free()});
addEventListener("scroll",soon,{passive:true});addEventListener("resize",soon);look()})()`;
const Saved = ({ children }: { children: Child }) => <p class="ok mt-0">{children}</p>;
const Bad = ({ children }: { children: Child }) => <p class="err mt-0">{children}</p>;

// Cycling FTP: shown from Intervals.icu's Ride settings and changed there through POST /thresholds (the same write
// as the Garmin FTP offer), so workouts on the Intervals.icu calendar and the watch follow it too.
function FtpCard({ base, athlete, url }: { base: string; athlete: any; url: URL }) {
  const done = url.searchParams.get("thr"), err = url.searchParams.get("threrr");
  return (
    <form method="post" action={`${base}/thresholds`}>
      <input type="hidden" name="back" value="settings" />
      <label for="ftpw" class="mt-0">FTP (watts)</label>
      <input id="ftpw" name="ftp" type="number" inputmode="numeric" min="50" max="600" step="1" required placeholder="220" value={athlete?.ftp ? String(athlete.ftp) : ""} />
      <p class="note">Ride targets are set in % of it. Saving changes the FTP in your Intervals.icu Ride settings, so workouts there and on your watch use it too.</p>
      {err ? <ThrError base={base} err={err} /> : null}
      <div class="cardfoot">
        <span class={done ? "text-accent" : ""}>{done ? `Saved. Intervals.icu now has ${athlete?.ftp ? `${athlete.ftp} W` : "it"}.` : athlete?.ftp ? `Now ${athlete.ftp} W in Intervals.icu.` : "Not set in Intervals.icu yet."}</span>
        <button class="small" type="submit">Save</button>
      </div>
    </form>
  );
}

// Running: the threshold pace runs are shown and sent with. Intervals.icu's (Settings, Run) is used when it's set;
// otherwise the rider can give one here, as a pace or from a recent race (thresholdFromRace).
function PaceCard({ base, athlete, flash }: { base: string; athlete: any; flash: string | null }) {
  const icu = athlete?.runPace, mine = athlete?.myPace;
  const now = icu || mine;
  const status = icu ? (
    <>Threshold pace <b>{fmtPace(paceAt(100, icu))}/km</b>, from your Intervals.icu run settings. Change it there and Watts Next picks it up within the hour.</>
  ) : mine ? (
    <>Threshold pace <b>{fmtPace(paceAt(100, mine))}/km</b>, set here. Intervals.icu has none, so runs go to your calendar with these paces written out.</>
  ) : (
    "Watts Next doesn't know your threshold pace yet, so runs show in % only. The best place for it is Intervals.icu (Settings, Run, threshold pace). Or give it here:"
  );
  const form = icu ? null : (
    <>
      <form method="post" action={`${base}/settings/pace`} class="paceform">
        <div class="row">
          <div class="grow">
            <label for="tp">Threshold pace (min:sec per km)</label>
            <input id="tp" name="pace" autocomplete="off" placeholder="4:30" value={mine ? fmtPace(paceAt(100, mine)) : ""} pattern="\d{1,2}:[0-5]\d" />
          </div>
          <button type="submit">Save</button>
        </div>
      </form>
      <form method="post" action={`${base}/settings/pace`} class="paceform">
        <p class="note mx-0 mt-3 mb-1.5">Don't know it? Use a race or hard solo run from the last couple of months:</p>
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
          <button class="ghost small mt-2.5" type="submit">Forget it</button>
        </form>
      ) : null}
    </>
  );
  return (
    <>
        {flash === "bad" ? <Bad>That doesn't look like a pace or a race time. Try 4:30 for a pace, or 24:30 (or 1:52:00) for a time.</Bad> : null}
        {flash === "cleared" ? <Saved>Forgotten. Runs show in % until there's a threshold pace again.</Saved> : flash === "saved" ? <Saved>Saved.</Saved> : null}
        <p class="note mt-0 text-ink">{status}</p>
        {form}
        <p class="note">
          Threshold pace is about the pace you could race for an hour. Running workouts are set in % of it: easy runs near 80%, intervals around 100-110%.
          {now ? "" : " Without it, runs still go to your calendar in % of the threshold pace set in Intervals.icu."}
        </p>
    </>
  );
}

// What heart rate targets go by: the rider's own zones from Intervals.icu (Run settings, else another sport's), or
// % of LTHR when there are none.
function hrText(athlete: any) {
  const z = runHrZones(athlete);
  if (!z) return `Each step has a heart rate range from your LTHR (${athlete.runLthr} bpm): threshold reps at about 96-99%, easy running at 84-89%.`;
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
const ZONE_USE = ["Recovery jogs, cool-downs", "Easy and long runs", "Steady, marathon pace", "Threshold, tempo", "VO2max, 5 km pace", "Short fast reps (on pace)", ""];
const ZONE_USE_3 = ["Easy and long runs", "Steady and threshold", "VO2max, 5 km pace"];
const BUSY_ZONES = ["Saving your zones", "Working out your zones…", "Updating Intervals.icu…"];
const BUSY_GARMIN = ["Syncing from Garmin", "Reading your zones from Garmin…", "Updating Intervals.icu…"];
// garmin: null without a Garmin key, else { last: Garmin's zones as last read, or null }.
async function hrGarmin(env: Env, owner: any, today: string) {
  if (!garminFor(owner || {})) return null;
  const snap: any = await getSnapshot(env, today);
  return { last: snap?.hr?.zones && snap.at ? { zones: snap.hr.zones, at: snap.at } : null };
}
function HrZonesCard({ base, athlete, before, garmin, noGarmin, flash }: { base: string; noGarmin: boolean; athlete: any; before: any; garmin: Awaited<ReturnType<typeof hrGarmin>>; flash: string | null }) {
  const my = athlete?.myHr, m = modelById(my?.model), icu = athlete?.runHr, copied = my?.model === GARMIN_MODEL;
  const busy = JSON.stringify(BUSY_ZONES);
  const z = runHrZones(athlete);
  const rideMax = ownZones(athlete, "ride")?.max || athlete?.rideHr?.max;
  // Rides get their own column when they have as many zones.
  const ride = z && rideMax?.length === z.max.length ? rideMax : null;
  const use = athlete?.runBy === "hr" && athlete?.runLthr && z ? (z.max.length === 3 ? ZONE_USE_3 : ZONE_USE) : [];
  const fits = (x: HrModel) => !!modelZones(x, athlete, "run") && !!modelZones(x, athlete, "ride");
  // Intervals.icu has other zones than the ones picked here: changed there, or never written.
  const off = !!my && [["run", icu], ["ride", athlete?.rideHr]].some(([sport, there]: any) => {
    const own = ownZones(athlete, sport)?.max;
    return own && there && JSON.stringify(own) !== JSON.stringify(there.max);
  });
  const old = (before?.run || before?.ride)?.max?.length;
  const cell = (name: string, v: number, label: string) => (
    <td>
      <input type="number" name={name} value={String(v)} min="80" max="230" inputmode="numeric" aria-label={label} />
    </td>
  );
  return (
    <>
      {flash === "saved" ? <Saved>Saved, in Intervals.icu too. Runs set by heart rate change on your calendar at the next sync, or press Sync now on the Plan page.</Saved> : flash === "reset" ? <Saved>Back to your Intervals.icu zones.</Saved> : null}
      {flash === "bad" ? <Bad>Each zone's top needs to be a whole number of bpm (80-230), higher than the zone below it.</Bad> : null}
      {flash === "need" ? <Bad>That zone model needs your threshold and max heart rate in Intervals.icu first, with the max well above the threshold.</Bad> : null}
      <form method="post" action={`${base}/settings/hrzones`} data-busy={busy}>
        <label for="hrmodel" class="mt-0">Zone model</label>
        <select id="hrmodel" name="model" onchange="this.form.requestSubmit()">
          <option value="icu" selected={!my}>{my && !off && old ? `Your earlier zones (${old} zones)` : icu ? `Intervals.icu: your ${icu.max.length} zones there` : "Intervals.icu: none set there"}</option>
          {/* Numbers of your own from before there were models. */}
          {my && !m && !copied ? <option value="" selected disabled>Your own zones</option> : null}
          {garmin || copied ? <option value={GARMIN_MODEL} selected={copied} disabled={!garmin}>Garmin: your zones there</option> : null}
          {MODELS.map((x) => (
            <option value={x.id} selected={x === m} disabled={!fits(x)}>{x.label}</option>
          ))}
        </select>
        <noscript>
          <div class="mt-3">
            <button type="submit">Use this model</button>
          </div>
        </noscript>
      </form>
      <p class="note">{m ? m.about : copied ? "Your zones from Garmin Connect, as last synced." : my ? "Your own zones, set here." : "The zones from your Intervals.icu settings."}{m && my.max ? " You changed some of the numbers." : ""}</p>
      {MODELS.every(fits) ? null : <p class="note">Models you can't pick need a threshold and a max heart rate in your Intervals.icu settings, with the max well above the threshold.</p>}
      {flash === "garmin" ? <p class="note bad">Garmin didn't send your heart rate zones. Try again in a minute.</p> : flash === "scope" || flash === "failed" ? <ThrError base={base} err={flash} /> : null}
      {garmin && !garminSynced(athlete, garmin.last) ? (
        <form class="cardfoot" method="post" action={`${base}/settings/hrzones`} data-busy={JSON.stringify(BUSY_GARMIN)}>
          <input type="hidden" name="model" value={GARMIN_MODEL} />
          <span>{copied ? "Your zones have changed in Garmin Connect." : "Use the same zones as your Garmin watch."}</span>
          <button class="small" type="submit">Sync from Garmin</button>
        </form>
      ) : null}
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
            <span>
              The last number is your max heart rate.{garmin || noGarmin ? "" : <> To copy the zones from your watch, <a href="#garmin">add your Garmin key</a>.</>}
            </span>
            <button class="small" type="submit">Save</button>
          </div>
        </form>
      ) : null}
      {off ? (
        <form class="cardfoot" method="post" action={`${base}/settings/hrzones`} data-busy={busy}>
          <input type="hidden" name="sync" value="1" />
          <span>Intervals.icu has other zones than these now.</span>
          <button class="ghost small" type="submit">Update</button>
        </form>
      ) : null}
      <div class="cardfoot">
        <span>Changes are saved to the Ride and Run settings in Intervals.icu too. Activities already there keep their old zones. {my && !off && old ? "Pick your earlier zones above to put them back." : "Your current ones are kept, so you can go back."}</span>
      </div>
    </>
  );
}

// Pace or heart rate targets for runs. Heart rate goes as % of LTHR, which Intervals.icu turns into bpm from the
// LTHR in its run settings, so it needs one there.
const runBy = (athlete: any) => (athlete?.runBy === "hr" && athlete?.runLthr ? "hr" : "pace");
function TargetsCard({ base, athlete, saved }: { base: string; athlete: any; saved: boolean }) {
  const lthr = athlete?.runLthr, by = runBy(athlete);
  const Opt = ({ v, title, sub, off = false }: { v: string; title: string; sub: string; off?: boolean }) => (
    <label class={off ? "opt opacity-55" : "opt"}>
      <input type="radio" name="runby" value={v} checked={by === v} disabled={off} onchange="this.form.requestSubmit()" />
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
          <Opt v="pace" title="Pace" sub="Each step has a pace range in min/km. Best on flat routes and the track." />
          <Opt
            v="hr"
            title="Heart rate"
            sub={lthr ? `${hrText(athlete)} Steadier on hills, in heat and on tired legs. Reps under 2 minutes keep a pace target, since heart rate can't catch up with them.` : "Needs a threshold heart rate (LTHR) in your Intervals.icu settings (Heart Rate Settings, Threshold HR)."}
            off={!lthr}
          />
        </div>
        <noscript>
          <div class="mt-3">
            <button type="submit">Save</button>
          </div>
        </noscript>
        <p class="note">Runs already on your calendar change at the next sync, or press Sync now on the Plan page.</p>
      </form>
  );
}

// Which readiness Today and the plan go by, once there's a Garmin key. Kept with the plan.
const SOURCES = { garmin: "Garmin-style", watts: "Watts Next's own" };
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
        <Opt v="garmin" sub="Worked out the way Garmin does it, from your Garmin sleep, HRV, Body Battery, stress and activity load." />
        <Opt v="watts" sub="Watts Next's own score from your recovery data." />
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
const SLOT = ["First tab", "Second tab", "Middle (raised)", "Fourth tab"];
const savedTabs = (env: Env) => env.USERS.get<any>("watts:tabs", "json").catch(() => null);
function TabsCard({ base, url, saved, hasPlan }: { base: string; url: URL; saved: unknown; hasPlan: boolean }) {
  const tabs = cleanTabs(saved);
  const shown = shownTabs(tabs, hasPlan);
  const q = url.searchParams.get("tabs");
  return (
    <form method="post" action={`${base}/settings/tabs`}>
      {q ? <p class="note mt-0 text-accent">{q === "reset" ? "Back to the default tabs." : "Saved."}</p> : null}
      <p class="note mt-0">The tabs at the bottom of the screen on your phone. More is always last and has every other page, and Settings.</p>
      <TabsPreview tabs={shown} />
      {!hasPlan && tabs.includes("/plan") ? <p class="note">Plan shows once you have a training plan. Until then {tabName(shown[tabs.indexOf("/plan")])} takes its place.</p> : null}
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
            <b class="font-semibold text-ink">Use the default tabs</b>
            <br />
            {DEFAULT_TABS.map(tabName).join(", ")}, More.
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

// Which of the two emails (mail.ts) are set up, and a test of both to the owner's own address.
function MailRow({ env, base, tested }: { env: Env; base: string; tested: { owner: string | null; rider: string | null } | null }) {
  const you = ownerMailReady(env), them = riderMailReady(env);
  const sub =
    you && them ? "You hear when someone asks to join, and riders can ask for one when they're in."
    : you ? "You hear when someone asks to join. Riders get none until RESEND_API_KEY is set in Cloudflare."
    : them ? "Riders can ask for one when they're in. You get none until OWNER_EMAIL is set in Cloudflare."
    : "Off. Set OWNER_EMAIL and RESEND_API_KEY in Cloudflare to turn them on.";
  const line = (what: string, on: boolean, err: string | null) => (!on ? null : err ? <Bad>{what} wasn't sent: {err}</Bad> : <Saved>{what} was sent to you.</Saved>);
  return (
    <>
      {env.OWNER_EMAIL ? <ActRow title="Emails" sub={sub} button="Send tests" action={`${base}/settings/riders`} fields={{ action: "testmail" }} /> : <p class="note"><b>Emails:</b> {sub}</p>}
      {tested ? line("The email about someone joining", you, tested.owner) : null}
      {tested ? line("The email a rider gets", them, tested.rider) : null}
    </>
  );
}

// Riders who signed in with Intervals.icu: waiting ones first, each with Approve / Remove.
async function ridersRow(env: Env, base: string, url: URL): Promise<Child> {
  const all = Object.entries(await listRiders(env)).sort(([, a]: [string, any], [, b]: [string, any]) => Number(!!a.approved) - Number(!!b.approved) || String(b.seen).localeCompare(String(a.seen)));
  const count = approvedCount(Object.fromEntries(all));
  const waiting = all.filter(([, r]: [string, any]) => !r.approved).length;
  const full = url.searchParams.get("full") ? <Bad>Watts Next is full ({maxRiders(env)} riders). Remove someone first, or raise WATTS_MAX_RIDERS in Cloudflare.</Bad> : null;
  const q = url.searchParams, mail = q.get("mail");
  const said =
    mail === "sent" ? <Saved>Approved, and their email is on its way.</Saved>
    : mail === "failed" ? <Bad>Approved, but their email couldn't be sent. They'll see it when they open Watts Next again.</Bad>
    : null;
  const mails = <MailRow env={env} base={base} tested={mail === "test" ? { owner: q.get("mailowner"), rider: q.get("mailrider") } : null} />;
  if (!all.length)
    return (
      <Row id="riders" title="Riders" value="None yet">
        <p class="note m-0">No one else yet. Anyone with an Intervals.icu account can sign in at this page's address (they don't need the connector), then they show up here for you to approve. Up to {maxRiders(env)} riders.</p>
        {mails}
      </Row>
    );
  const Btn = ({ id, action, label, ghost = false }: { id: string; action: string; label: string; ghost?: boolean }) => (
    <form method="post" action={`${base}/settings/riders`}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="action" value={action} />
      <button class={`small${ghost ? " ghost" : ""}`} type="submit">{label}</button>
    </form>
  );
  return (
    <Row id="riders" title="Riders" value={waiting ? `${waiting} waiting` : `${count} of ${maxRiders(env)}`} tone={waiting ? "warn" : undefined}>
      {full}
      {q.get("remove") === "name" ? <Bad>Nobody was removed: the name you typed didn't match.</Bad> : null}
      {said}
      <ul class="riders">
        {all.map(([id, r]: [string, any]) => (
          <li>
            <div class="grow">
              <b>{r.name || id}</b>
              <span class="note block m-0">{r.approved ? `Last opened ${dayLabel(r.seen)}` : `Waiting since ${dayLabel(r.joined)}`}</span>
            </div>
            {r.approved ? null : <Btn id={id} action="approve" label="Approve" />}
            {r.approved ? <RemoveButton id={id} name={r.name} /> : <Btn id={id} action="remove" label="Decline" ghost />}
          </li>
        ))}
      </ul>
      <p class="note">{count} of {maxRiders(env)} places taken. Removing a rider deletes their plan, chat and check-ins here; workouts already on their Intervals.icu calendar stay.</p>
      {mails}
      {count ? <RemoveDialog base={base} /> : null}
    </Row>
  );
}

// The switch for riders' Garmin keys (garminoff.tsx).
async function garminKeysRow(env: Env, base: string, url: URL): Promise<Child> {
  const off = await garminOffSince(env).catch(() => undefined);
  if (off === undefined) return null;
  return (
    <Row id="garminkeys" title="Riders' Garmin keys" value={off ? "Off" : "On"} tone={off ? "warn" : undefined}>
      {url.searchParams.get("garminkeys") ? <Saved>{off ? "Turned off. Riders who added a key see a notice on Today." : "Turned on. Riders' saved keys work again."}</Saved> : null}
      <ActRow
        title={off ? "Riders' keys aren't used" : "Riders can use their own key"}
        sub={off ? `Off since ${dayLabel(off.slice(0, 10))}. Watts Next and the connector read Garmin with your key only. Riders' saved keys are kept.` : "Turned off, Watts Next and the connector use only your key. Riders get Intervals.icu data and a notice, and their saved keys are kept."}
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
  const list = await recentErrors(env.WATTS_DB).catch(() => null), sent = url.searchParams.get("alert");
  const day = list?.filter((x) => Date.now() - Date.parse(x.last_at.replace(" ", "T") + "Z") < 86400e3).length;
  return (
    <Row id="errors" title="Errors" value={!list ? "Not known" : day ? `${day} today` : list.length ? `${list.length} this week` : "None this week"} tone={day ? "warn" : undefined}>
      {list?.length ? (
        <ul class="riders">
          {list.map((x) => (
            <li>
              <div class="grow">
                <b>{x.what}</b>
                <span class="note block m-0 [overflow-wrap:anywhere]">{x.message}</span>
                <span class="note block m-0">{x.times === 1 ? "Once" : `${x.times} times`}, last {ago(x.last_at)}</span>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      <ActRow
        title="Email alerts"
        sub={ownerMailReady(env) ? "You get one email a day for each kind of error, and never more than 5 in a day." : "Off. Set OWNER_EMAIL in Cloudflare to turn them on."}
        button="Send a test"
        action={`${base}/settings/alerts`}
      />
      {sent === "sent" ? <Saved>The test was sent to you.</Saved> : sent ? <Bad>The test wasn't sent: {sent}</Bad> : null}
    </Row>
  );
}

// The daily backups (src/db/backup.ts): when the last ones were made; restoring is on its own page.
async function backupsRow(env: Env, base: string): Promise<Child> {
  if (!env.WATTS_DB) return null;
  const state = await backupState(env.WATTS_DB).catch(() => null), days = Object.values(state || {}).map((x) => x.day).sort();
  const old = !days.length || Date.now() - Date.parse(days[0]) > 2.5 * 86400e3;
  return (
    <Row id="backups" title="Backups" value={!days.length ? "None yet" : old ? `Behind since ${dayLabel(days[0])}` : `Up to ${dayLabel(days[days.length - 1])}`} tone={days.length && old ? "warn" : undefined}>
      <ActRow title="Daily backups" sub="Each rider's plan, chat, check-ins, finished sessions and settings, encrypted. Kept for 7 days, and Sunday's for 4 weeks." button="See or restore" href={`${base}/settings/backups`} />
    </Row>
  );
}

// Today's Workers AI neurons against the free daily allowance (aiusage.js), whether it's paused after running out, and
// what the owner's Claude answers cost this month.
async function usageRow(env: Env, claude: any, hasKey: boolean): Promise<Child> {
  if (!env.AI && !hasKey) return null;
  const [u, out]: any[] = env.AI ? await Promise.all([workersAIUsage(env), env.USERS.get("watts:ai-out").catch(() => null)]) : [];
  const pct = u?.used != null && u.limit ? Math.round((u.used / u.limit) * 100) : null;
  const value = out ? "Used up today" : pct != null ? `${pct}% today` : u ? "Not known" : claude?.msgs ? fmtUsd(claudeCost(claude)) : "None yet";
  return (
    <Row id="usage" title="AI usage" value={value} tone={out || (pct ?? 0) >= 80 ? "warn" : undefined}>
      {u ? <UsageCard u={u} paused={!!out} /> : null}
      {hasKey ? <ClaudeUse use={claude} /> : null}
    </Row>
  );
}

// A Garmin Personal API key, the owner's or a rider's own: Garmin's Body Battery and sleep score go into the daily
// readiness, and rides, sleep, HRV and resting HR that Intervals.icu leaves out are filled in from Garmin
// (garminfill.js). Each key only ever reads its own rider's data. It's kept on their Watts Next
// record (account.ts) and used only by Watts Next; the connector's Garmin tools have their own key, added at its /garmin
// page. Garmin's terms say a Personal API key is for its owner's own use,
// so riders confirm they understand that Watts Next stores theirs.
const GARMIN_DONE: Record<string, string> = { saved: "Garmin key saved.", removed: "Garmin key removed." };
const RIDER_GARMIN_CONSENT = "I understand Garmin's terms say a Personal API key is for my own use, and that Watts Next, run by someone else, will store my key and use it only to read my own Garmin data. Garmin could revoke the key.";
const GarminLink = () => (
  <a href={GARMIN_KEY_URL} target="_blank" rel="noopener">Garmin Connect → Personal API</a>
);

// back: "setup" on the Set up page (setup.tsx), which has the same two key cards.
const Back = ({ to }: { to?: "setup" }) => (to ? <input type="hidden" name="back" value={to} /> : null);
export function GarminCard({ base, owner, url, rider = false, back }: { base: string; owner: any; url: URL; rider?: boolean; back?: "setup" }) {
  const err = url.searchParams.get("garminerr");
  const done = GARMIN_DONE[url.searchParams.get("garmin")!];
  const flash = err ? <p class="err mt-0">{err}</p> : done ? <p class="ok mt-0">{done}</p> : null;
  if (!owner?.athleteId)
    return (
      <p class="note m-0">Garmin needs an Intervals.icu account. Pick one above first.</p>
    );
  if (owner.garminOff)
    return (
      <div>
        {flash}
        <p class="note mt-0">{GARMIN_OFF} Readiness, sleep and HRV come from Intervals.icu instead, without Body Battery, stress and recovery time.</p>
        {owner.garminKept ? (
          <ActRow title="Your key is kept, not used" sub="It works again if Garmin data is turned back on" button="Remove" action={`${base}/settings/garmin`} fields={{ action: "remove", ...(back ? { back } : {}) }} label="Remove your Garmin key" />
        ) : null}
      </div>
    );
  const KeyField = ({ label }: { label: string }) => (
    <>
      <label for="gkey">{label}</label>
      <input id="gkey" name="gkey" type="password" autocomplete="off" required />
    </>
  );
  const uses = `Garmin's sleep, HRV, Body Battery, stress and activity load give you Garmin-style readiness and the Readiness page, and if Intervals.icu leaves out rides, sleep or HRV, Watts Next fills them in from Garmin. The Claude connector has its own Garmin key, added at ${MCP_URL.slice(8)}/garmin.`;
  if (owner.garminKey) {
    const saved = owner.garminSavedAt ? dayLabel(owner.garminSavedAt.slice(0, 10), { day: "numeric", month: "short", year: "numeric" }) : "";
    // The key box stays hidden until Replace key is pressed (or a replacement just failed, to show why).
    const open = !!err;
    return (
      <div>
        {flash}
        <div class="acct">
          <div class="grow">
            <b>Connected</b>
            <span class="note block m-0">{saved ? `Added ${saved}` : "Read-only"}</span>
          </div>
          <button id="grep" class="ghost small" type="button" hidden={open} onclick="this.hidden=true;var f=document.getElementById('grepf');f.hidden=false;f.querySelector('input[name=gkey]').focus()">Replace</button>
          <form method="post" action={`${base}/settings/garmin`} onsubmit="return confirm('Remove your Garmin key?')">
            <Back to={back} />
            <input type="hidden" name="action" value="remove" />
            <button class="ghost small" type="submit">Remove</button>
          </form>
        </div>
        <p class="note">
          {uses} Read-only. Keys expire after up to a year: when it stops working, create a new one in <GarminLink /> and replace it here.
        </p>
        <form id="grepf" method="post" action={`${base}/settings/garmin`} class="mt-3" hidden={!open}>
          <Back to={back} />
          <input type="hidden" name="action" value="save" />
          <KeyField label="New key" />
          <div class="row mt-3">
            <button type="submit">Save new key</button>
            <button class="ghost" type="button" onclick="this.form.hidden=true;this.form.reset();document.getElementById('grep').hidden=false">Cancel</button>
          </div>
        </form>
      </div>
    );
  }
  return (
    <form method="post" action={`${base}/settings/garmin`}>
      {flash}
      <p class="note mt-0">Optional, if you have a Garmin. Add your own Personal API key and {uses} Read-only: it can't change anything in Garmin.</p>
      <GarminKeySteps />
      <Back to={back} />
      <input type="hidden" name="action" value="save" />
      <KeyField label="Garmin API key" />
      <p class="note">It's used only to read your own data.</p>
      {rider ? (
        <label class="opt mt-3">
          <input type="checkbox" name="consent" value="1" required />
          <small>{RIDER_GARMIN_CONSENT}</small>
        </label>
      ) : null}
      <div class="mt-3">
        <button type="submit">Connect Garmin</button>
      </div>
    </form>
  );
}

// Coach AI: a rider's own Anthropic key, so their coach chat uses Claude Haiku (paid by them, not the owner).
// Same pattern as GarminCard: Connected + Replace / Remove, or the key field with what it's for and how it's kept.
const CLAUDE_DONE: Record<string, string> = { saved: "Key saved. Your coach now uses Claude Haiku 5.5.", removed: "Anthropic key removed. The coach uses the free models again." };
const CLAUDE_PRIVACY = "Your key is stored encrypted, used only for your own coach and sent only to Anthropic. Nobody else's chat uses it, and you can remove it any time.";
// "Claude this month": answers, tokens and the estimated cost at list price, from the rider's own count.
const fmtTokens = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : String(n));
const fmtUsd = (x: number) => (x < 0.01 ? "under $0.01" : `about $${x < 10 ? x.toFixed(2) : x.toFixed(0)}`);
function ClaudeUse({ use }: { use: any }) {
  if (!use?.msgs) return <p class="note mb-0">Claude this month: no answers yet.</p>;
  const tokens = use.input + use.cacheRead + use.cacheWrite + use.output;
  return (
    <p class="note mb-0">
      Claude this month: <b>{use.msgs}</b> {use.msgs === 1 ? "answer" : "answers"} · {fmtTokens(tokens)} tokens · <b>{fmtUsd(claudeCost(use))}</b>. An estimate at list price; the Anthropic Console has the exact bill.
    </p>
  );
}
// claudeKey (from index.ts): { source: "saved", savedAt } for a key saved here, { source: "secret" } when the owner's
// chat uses the ANTHROPIC_API_KEY Cloudflare secret, or null. The owner saves a key here too (KV watts:claude-key);
// a saved key wins over the secret, so the secret can be deleted.
export function ClaudeCard({ base, url, use, claudeKey, isOwner = false, showUse = true, back }: { base: string; url: URL; use: any; claudeKey: any; isOwner?: boolean; showUse?: boolean; back?: "setup" }) {
  const err = url.searchParams.get("claudeerr");
  const done = CLAUDE_DONE[url.searchParams.get("claude")!];
  const flash = err ? <p class="err mt-0">{err}</p> : done ? <p class="ok mt-0">{done}</p> : null;
  const privacy = isOwner ? "Your key is stored encrypted, used only for your own coach and sent only to Anthropic. Riders never use it: they add their own key, or get the free models." : CLAUDE_PRIVACY;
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
        <button class="ghost" type="button" onclick="this.form.hidden=true;this.form.reset();document.getElementById('crep').hidden=false">Cancel</button>
      </div>
    </form>
  );
  const reveal = "this.hidden=true;var f=document.getElementById('crepf');f.hidden=false;f.querySelector('input[name=ckey]').focus()";
  const open = !!err;
  if (claudeKey?.source === "saved") {
    const saved = claudeKey.savedAt ? dayLabel(String(claudeKey.savedAt).slice(0, 10), { day: "numeric", month: "short", year: "numeric" }) : "";
    return (
      <div>
        {flash}
        <div class="acct">
          <div class="grow">
            <b>Claude Haiku 5.5</b>
            <span class="note block m-0">{saved ? `Your key, added ${saved}` : "Your key"}</span>
          </div>
          <button id="crep" class="ghost small" type="button" hidden={open} onclick={reveal}>Replace</button>
          <form method="post" action={`${base}/settings/claude`} onsubmit="return confirm('Remove your Anthropic key? The coach goes back to the free models.')">
            <Back to={back} />
            <input type="hidden" name="action" value="remove" />
            <button class="ghost small" type="submit">Remove</button>
          </form>
        </div>
        {showUse ? <ClaudeUse use={use} /> : null}
        <p class="note">Your coach uses Claude Haiku 5.5 first for the chat and workout photos. Today's note, the morning review and plan builds start on the free Llama 4 Scout, and Claude takes over when it fails. The free Gemma 4 and Llama 4 Scout step in when Claude is unavailable or your credit runs out. Anthropic bills you directly. {privacy}</p>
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
          <button id="crep" class="ghost small" type="button" hidden={open} onclick={reveal}>Save key here</button>
        </div>
        {showUse ? <ClaudeUse use={use} /> : null}
        <p class="note">Save your key here instead and it's used in place of the secret; then you can delete ANTHROPIC_API_KEY in Cloudflare. {privacy}</p>
        <ReplaceForm open={open} label="Anthropic API key" button="Save key" />
      </div>
    );
  }
  return (
    <form method="post" action={`${base}/settings/claude`}>
      {flash}
      <p class="note mt-0">Optional. The coach runs on free AI models, which are sometimes slow or busy. Add your own Anthropic API key and the chat and workout photos use Claude Haiku 5.5 (and Today's note, the morning review and plan builds fall back to it when the free model fails): quicker and more reliable, usually well under $1 a month, billed to you by Anthropic.</p>
      <ClaudeKeySteps />
      <Back to={back} />
      <input type="hidden" name="action" value="save" />
      <KeyField label="Anthropic API key" />
      <p class="note">{privacy}</p>
      <div class="cardfoot">
        <span>Checked with Anthropic before it's saved.</span>
        <button class="small" type="submit">Use my key</button>
      </div>
    </form>
  );
}

// Instant updates (the Intervals.icu webhook): a footer row in the owner's Intervals.icu row, with its
// status and a Connect/Reconnect button, or the setup steps folded away while it isn't set up in Cloudflare.
async function hookRow(env: Env, base: string, url: URL): Promise<Child> {
  const err = url.searchParams.get("hookerr");
  const flash = err ? <p class="err">{err}</p> : url.searchParams.get("hooked") ? <p class="note text-accent">Instant updates connected.</p> : null;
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
              Create an app at <a href="https://intervals.icu/oauth/apply" rel="noopener">intervals.icu/oauth/apply</a> and wait for it to be approved.
            </li>
            <li>
              In Intervals.icu Settings, find the app and press Manage App. Add the redirect URL <code>{here}/settings/connected</code> and the webhook URL <code>{here}/webhook</code> ticking ACTIVITY_UPLOADED, ACTIVITY_ANALYZED and WELLNESS_UPDATED. For the webhook authorization header, make up a long random string and enter <code>Bearer &lt;string&gt;</code>.
            </li>
            <li>
              In Cloudflare, add the secrets <code>INTERVALS_CLIENT_ID</code> and <code>INTERVALS_CLIENT_SECRET</code> from that page, and <code>INTERVALS_WEBHOOK_SECRET</code> set to the same random string.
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
        <span>
          {link ? `Instant updates on: new rides arrive a minute or two after uploading.${last ? ` Last ${last.slice(0, 16).replace("T", " ")} UTC.` : ""}` : "Instant updates are off. Connect so Intervals.icu sends new rides here."}
        </span>
        <a class={`btn small${link ? " ghost" : ""}`} href={`${base}/settings/connect`}>{link ? "Reconnect" : "Connect"}</a>
      </div>
    </>
  );
}

// ---------- the page ----------

// Settings, the owner's and a rider's: a row per setting in groups, what changes most first. The owner also gets
// instant updates, riders and AI usage; a rider can delete what Watts Next keeps about them.
export async function settingsPage(ctx: any) {
  const { env, base, url, owner, athlete, isOwner, claudeKey } = ctx;
  // Without OWNER_ATHLETE_ID the owner picks the account to train with here.
  const pick = isOwner && !env.OWNER_ATHLETE_ID;
  const q = url.searchParams;
  const [choices, plan, use, tabs, body, look, push, before, garmin, riders, hook, learn, seen, fresh, received] = await Promise.all([
    pick ? ownerChoices(env) : [],
    loadPlan(env),
    claudeKey ? claudeUse(env) : null,
    savedTabs(env),
    loadBody(env),
    loadLook(env),
    notificationsRow(env, base, url),
    athlete?.myHr ? zonesBefore(env) : null,
    hrGarmin(env, owner, ctx.today),
    isOwner ? ridersRow(env, base, url) : null,
    isOwner ? hookRow(env, base, url) : null,
    loadLearn(env),
    owner ? seenIn(owner, ctx.today) : null,
    // A device connected a moment ago shows up: the connections are read again, not taken from the hourly copy.
    owner && athlete && Date.now() - (athlete.at || 0) > 60e3 ? withTimeout(refreshAthlete(env, owner), 2500, "athlete").catch(() => null) : null,
    garminReceived(env, owner, ctx.today).catch(() => null),
  ]);
  const direct = garminOffered(env, isOwner, owner);
  const links = (fresh || athlete)?.links || null, devices = deviceList(links, seen);
  const [usage, errors, backups, garminKeys] = isOwner ? await Promise.all([usageRow(env, use, !!claudeKey), errorsRow(env, base, url), backupsRow(env, base), garminKeysRow(env, base, url)]) : [];
  const zones = runHrZones(athlete), pace = athlete?.runPace || athlete?.myPace;
  const source = plan?.readinessSource === "watts" ? "watts" : "garmin";
  const id = athlete?.id || owner?.athleteId || "";
  const about = `${isOwner ? "Workouts" : "Your plan's workouts"} go to this account's calendar, and FTP${isOwner && owner?.garminKey ? ", recovery and Garmin data" : " and recovery data"} come from it. Change power zones in Intervals.icu; Watts Next picks them up within the hour.`;
  const flash = q.get("saved") ? <div class="flash ok">Saved.</div> : q.get("err") ? <div class="flash err">That account isn't a member any more.</div> : null;
  return wattsPage(
    base,
    "Settings",
    <div class="tday">
      {flash}
      <div class="hero">
        <div>
          <p class="eyebrow">
            {athlete?.name || owner?.name || "You"} · Intervals.icu{id ? ` ${id}` : ""}
          </p>
          <h1>Settings</h1>
        </div>
      </div>
      <SectionBar sections={[["training", "Training"], ["app", "App"], ["connections", "Connections"], ...(isOwner ? [["manage", "Owner"] as [string, string]] : []), ["account", "Account"]]} />
      <Group id="training" title="Training">
        {athlete ? (
          <>
            {athlete.hasMeter === false ? null : (
              <Row id="ftp" title="Cycling FTP" value={athlete.ftp ? `${athlete.ftp} W` : "Not set"}>
                <FtpCard base={base} athlete={athlete} url={url} />
              </Row>
            )}
            <Row id="ridetargets" title="Ride targets" value={athlete.meterIn ? "Power indoors only" : athlete.rideBy === "hr" ? "Heart rate" : "Power"}>
              <RideTargetsCard base={base} athlete={athlete} url={url} />
            </Row>
            <Row id="hrzones" title="Heart rate zones" value={zones ? `${zones.max.length} zones` : "Not set"}>
              <HrZonesCard base={base} athlete={athlete} before={before} garmin={garmin} noGarmin={!!owner?.garminOff} flash={q.get("hr")} />
            </Row>
          </>
        ) : null}
        <Row id="pace" title="Running pace" value={pace ? `${fmtPace(paceAt(100, pace))} /km` : "Not set"}>
          <PaceCard base={base} athlete={athlete} flash={q.get("pace")} />
        </Row>
        <Row id="targets" title="Run targets" value={runBy(athlete) === "hr" ? "Heart rate" : "Pace"}>
          <TargetsCard base={base} athlete={athlete} saved={!!q.get("runby")} />
        </Row>
        {athlete ? (
          <Row id="wear" title="Watch or ring" value={athlete.wears ? WEAR_WORD[athlete.wears as keyof typeof WEAR_WORD] : owner?.garminKey || owner?.garminKept ? "Garmin" : "Not answered"}>
            <WearSetting base={base} wears={athlete.wears || (owner?.garminKey || owner?.garminKept ? "night" : null)} saved={!!q.get("wear")} />
          </Row>
        ) : null}
        {owner?.garminKey && plan ? (
          <Row id="source" title="Readiness score" value={SOURCES[source]}>
            <SourceCard base={base} source={source} saved={!!q.get("readiness")} />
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
        <Row id="figure" title="3D athlete" value={(body ? (body === "man" ? "Man" : "Woman") : "Not chosen") + (look && look !== "athlete" ? `, ${look}` : "")}>
          <FigureCard base={base} body={body} look={look} saved={q.get("figure") === "saved"} />
        </Row>
      </Group>
      <Group id="connections" title="Connections">
        <ActRow title="Setup guide" sub="How to connect your devices and add your keys, step by step" button="Open" href={`${base}/setup`} />
        <Row id="icu" title="Intervals.icu" value={athlete ? "Connected" : owner ? "Not answering" : "Not connected"} tone={athlete ? "good" : "warn"}>
          {pick ? <AccountPick base={base} choices={choices} owner={owner} /> : null}
          <p class="note mt-0">{about}</p>
          {hook}
        </Row>
        {owner ? (
          <Row id="devices" title="Devices and apps" value={devicesValue(devices, !!(links && seen))} tone={devices.some(works) ? "good" : undefined}>
            <DevicesCard base={base} list={devices} links={links} seen={seen} today={ctx.today} athlete={athlete} url={url} />
          </Row>
        ) : null}
        {direct ? (
          <Row id="garmin" title="Garmin" value={owner.garminLink ? (owner.garminLink.paused ? "Paused" : "Connected") : owner.garminKey ? "Key added" : "Not connected"} tone={owner.garminLink?.paused ? undefined : owner.garminLink || owner.garminKey ? "good" : undefined}>
            <GarminConnect base={base} owner={owner} got={received} today={ctx.today} url={url} />
            {/* The key is on its way out: shown to replace or remove one that's there, no longer offered. */}
            {owner.garminKey || q.has("garmin") || q.has("garminerr") ? (
              <>
                <h3>Personal key</h3>
                <GarminCard base={base} owner={owner} url={url} />
              </>
            ) : null}
          </Row>
        ) : (
          <Row id="garmin" title="Garmin key" value={owner?.garminOff ? "Turned off" : owner?.garminKey ? "Added" : "Not added"} tone={owner?.garminKey ? "good" : undefined}>
            <GarminCard base={base} owner={owner} url={url} rider={!isOwner} />
          </Row>
        )}
        <Row id="claude" title="Coach AI" value={claudeKey ? "Claude Haiku 5.5" : "Free models"} tone={claudeKey ? "good" : undefined}>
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
        {url.searchParams.get("others") ? <Saved>You're signed out on every other device.</Saved> : null}
        <ActRow title="Sign out" sub="Otherwise you stay signed in on this device for 90 days" button="Sign out" action={`${base}/logout`} />
        {canEndSessions(ctx.sharedEnv || ctx.env) ? <ActRow title="Sign out on other devices" sub="Ends every other sign-in and its notifications. You stay signed in here." button="Sign out others" action={`${base}/logout/others`} /> : null}
        <div class="actrow" id="terms">
          <span>
            <b>Terms and privacy</b>
            <small>{isOwner ? "What riders agree to before they start." : `You agreed on ${agreedOn(owner)}. To take that back, delete your data below.`}</small>
          </span>
          <span class="actbtns">
            <a class="btn ghost small" href={`${base}/terms`}>Terms</a>
            <a class="btn ghost small" href={`${base}/privacy`}>Privacy</a>
          </span>
        </div>
        {isOwner ? null : (
          <form class="actrow" id="data" method="post" action={`${base}/settings/delete`} onsubmit="return confirm('Delete your plan, coach chat and check-ins? This can\'t be undone.')">
            <span>
              <b>Delete my Watts Next data</b>
              <small>Deletes your plan, coach chat, check-ins and saved ride graphs, and takes the plan's upcoming workouts off your Intervals.icu calendar. Your rides on Intervals.icu stay. You also leave Watts Next; signing in again asks the owner to approve you again.</small>
            </span>
            <button class="ghost small" type="submit">Delete</button>
          </form>
        )}
      </Group>
      <script dangerouslySetInnerHTML={{ __html: [OPEN_JS, SECTIONS_JS].join(";") }} />
    </div>,
    { active: "/settings" }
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
              <option value={c.sub} selected={c.sub === current}>{c.name}</option>
            ))}
          </select>
        </div>
        <button type="submit">Save</button>
      </div>
    </form>
  );
}
