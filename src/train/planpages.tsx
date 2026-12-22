// Pages for the plan: Today (home), the plan overview, and setting a goal.

import { fmtPace, paceAt, unitsOf } from "./sport.js";
import { addDays, plainDates } from "../util.js";
import { PowerGraph, longDur, summaryLine } from "./graph.js";
import { ActionList, trainPage } from "./layout.js";
import { StartChoices } from "./suggestpage.js";
import { historyLine, type History } from "./suggest.js";
import { render, type Child } from "./jsx.js";
import { NeedOwner } from "./workoutpages.js";
import { FOCUS, GOAL_HINTS, GOAL_TYPES, LEVELS, PHASES, RUN_FOCUS, RUN_GOAL_HINTS, RUN_GOAL_TYPES, WEEKDAYS, goalName, isRunGoal, phaseAbout, allSessions, daysOfWeek, parseDaysForm, rebuildWeek, replanFuture, generatePlan, MAX_WEEKS, TOO_FAR, firstEventDay, lastEventDay, maxPlanNote, parseGoalForm, weekLoad, weekOf, weekTime } from "./plan.js";
import { SYNC_DAYS, deletePlanRecord, loadPlan, removeFutureEvents, savePlan, syncPlan } from "./sync.js";
import { workoutById } from "./workouts.js";
import { FuelNote, DoneWorkout, LiftCards, NightHint, NightRow, OfferCard, OkMark, PlanMark, ReadyRing, StatusMark, TssTip, ShareFoot, UnmatchButton } from "./cards.js";
import { FEELINGS, isStrengthDay, isWeeklyStrength, logChanges, longerOption, sessionsOn } from "./adapt.js";
import { aiFillPlan } from "./aiplan.js";
import { AI_TRIES, noteStale, runDaily } from "./daily.js";
import { hasCoachAI } from "./gemini.js";
import { UNDO_DAYS, canUndo, isTimeOff, keepTimeOff, projectFitness } from "./season.js";
import { thresholdOffer } from "./garminthr.js";
import { ReadyMini } from "./readypage.js";
import type { Day, Session, Week } from "../types.js";

const redirect = (to: string) => new Response(null, { status: 303, headers: { location: to } });
export const dayLabel = (day: string, opts: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" }) =>
  new Date(day + "T12:00:00Z").toLocaleDateString("en-GB", { ...opts, timeZone: "UTC" });
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 864e5);
const ROLE: Record<string, string> = { quality: "Key session", long: "Long ride", easy: "Easy", endurance: "Endurance", openers: "Openers", test: "FTP test" };
const RUN_ROLE: Record<string, string> = { ...ROLE, long: "Long run", endurance: "Easy", openers: "Shakeout", test: "Threshold test" };
// A session's role name: runs have their own names ("Long run", "Threshold test").
const roleName = (plan: any, s: Session, w: any) => (w?.sport === "run" ? RUN_ROLE[s.role!] : ROLE[s.role!]) || "";

const goalTitle = (plan: any) => goalName(plan.goal);

function PhaseBar({ plan, today }: { plan: any; today: string }) {
  const n = plan.weeks.length;
  const cur = weekOf(plan, today);
  const groups: { phase: string; n: number; on?: boolean }[] = [];
  for (const w of plan.weeks) {
    const last = groups[groups.length - 1];
    if (last && last.phase === w.phase) last.n++;
    else groups.push({ phase: w.phase, n: 1 });
    if (cur && w === cur) groups[groups.length - 1].on = true;
  }
  const done = cur ? (cur.n - 1 + (daysBetween(cur.start, today) + 1) / 7) / n : today > plan.goal.date ? 1 : 0;
  return (
    <div class="phases">
      {groups.map((g) => (
        <div class={`ph ph-${g.phase}${g.on ? " on" : ""}`} style={`flex:${g.n}`}>
          <span>{PHASES[g.phase].name}</span>
        </div>
      ))}
      <i class="now" style={`left:${(done * 100).toFixed(1)}%`}></i>
    </div>
  );
}

// Race countdown (event goals): days to go, where the plan is, when the taper starts, and fitness and form on race
// day if the plan is ridden as it stands (planned load from today on, CTL/ATL as Intervals.icu works them out).
export function raceOutlook(plan: any, today: string) {
  const g = plan.goal;
  if (g?.type !== "event" || !g.date || today > g.date) return null;
  const toGo = daysBetween(today, g.date);
  const cur = weekOf(plan, today);
  const taper = plan.weeks.find((w: any) => w.phase === "taper");
  const line = projectFitness(plan, today);
  const last = line?.[line.length - 1];
  const fit = line && last ? { ctlNow: line[0].ctl, ctl: last.ctl, form: last.ctl - last.atl } : null;
  return { toGo, weeks: Math.floor(toGo / 7), days: toGo % 7, cur, taper: taper && taper.start > today ? taper.start : null, fit };
}
export const formWord = (f: number) => (f > 25 ? "very fresh" : f >= 5 ? "fresh, ready to race" : f >= -10 ? "about even" : "still tired");
function RaceCountdown({ plan, today }: { plan: any; today: string }) {
  const o = raceOutlook(plan, today);
  if (!o) return null;
  const run = isRunGoal(plan.goal);
  return (
    <div class="card race">
      <div class="race-top">
        <div class="race-n">
          <b>{o.toGo}</b>
          <span>{o.toGo === 1 ? "day" : "days"}</span>
        </div>
        <div>
          <span class="tag">Race countdown</span>
          <h2>{o.toGo === 0 ? `${plan.goal.name} is today` : `to ${plan.goal.name}`}</h2>
          <p class="note m-0">
            {dayLabel(plan.goal.date, { weekday: "short", day: "numeric", month: "short", year: "numeric" })}
            {o.toGo >= 7 ? ` · ${o.weeks} ${o.weeks === 1 ? "week" : "weeks"}${o.days ? ` ${o.days} ${o.days === 1 ? "day" : "days"}` : ""}` : ""}
          </p>
        </div>
      </div>
      <div class="stats race-stats">
        {o.cur ? (
          <div>
            <b>{PHASES[o.cur.phase].name}</b>
            <span>
              Week {o.cur.n} of {plan.weeks.length}
            </span>
          </div>
        ) : null}
        {o.taper ? (
          <div>
            <b>{dayLabel(o.taper, { weekday: "short", day: "numeric", month: "short" })}</b>
            <span>Taper starts</span>
          </div>
        ) : null}
        {o.fit ? (
          <div>
            <b>
              {Math.round(o.fit.ctlNow)} → {Math.round(o.fit.ctl)}
            </b>
            <span>Fitness by race day</span>
          </div>
        ) : null}
        {o.fit ? (
          <div>
            <b>
              {o.fit.form >= 0 ? "+" : ""}
              {Math.round(o.fit.form)}
            </b>
            <span>Race-day form</span>
          </div>
        ) : null}
      </div>
      {o.fit ? (
        <p class="note mb-0">
          If you {run ? "run" : "ride"} the plan as it stands, you arrive {formWord(o.fit.form)}.
        </p>
      ) : null}
    </div>
  );
}

const SyncNote = ({ plan, base }: { plan: any; base: string }) => (
  <form method="post" action={`${base}/plan/sync`} class="syncrow">
    <span class="note m-0">{plan.syncedThrough ? `On your Intervals.icu calendar up to ${dayLabel(plan.syncedThrough)}.` : "Not on your Intervals.icu calendar yet."}</span>
    <button class="ghost small" type="submit">
      Sync now
    </button>
  </form>
);

// "· done 53 min, 32 TSS" next to the week's planned time and load, once something is done.
function doneLine(week: any) {
  const done = week.sessions.filter((s: any) => s.status === "done" && s.actual);
  if (!done.length) return "";
  const t = done.reduce((a: any, s: any) => a + (s.actual.time || 0), 0), l = done.reduce((a: any, s: any) => a + (s.actual.load || 0), 0);
  return ` · done ${longDur(t)}, ${l} TSS`;
}

const BAND: Record<string, string[]> = {
  go: ["Ready to train", "Go ahead with today's plan."],
  ease: ["Take it a bit easier", "Today's key session is eased."],
  rest: ["Recover today", "Today is a day off. Hard work moves later in the week if there's room."],
};

// While a refresh runs in the background: ask every 2.5 s whether it has finished, then reload (up to about 45 s).
const REFRESH_JS = (base: any, after = "?refreshed=1") => `(function(){var el=document.getElementById('refreshing'),since=el.dataset.since,n=0;
function done(){location.replace('${base}/${after}');}
function check(){fetch('${base}/refresh/status?since='+since,{cache:'no-store',credentials:'same-origin'}).then(function(r){return r.json();}).then(function(o){if(o.done)return done();next();}).catch(next);}
function next(){if(++n>18){el.textContent="Still working on it. Pull to reload in a minute.";return;}setTimeout(check,2500);}
setTimeout(check,1500);})();`;
const BUSY_REFRESH = ["Refreshing today", "Fetching your latest sleep, HRV and rides…", "Working out your readiness…", "Checking today's ride…", "Writing today's note…"];
// "Updated 9:41" in the rider's time zone.
const timeIn = (iso: string|number|Date, tz: any) => {
  try {
    return new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: tz || "UTC" });
  } catch {
    return "";
  }
};

// The AI coach couldn't review today: a small warning sign by the title; a tap (or hover) tells why.
const aiWhy = (r: any) =>
  `The AI coach couldn't answer${r.aiError ? ` (${r.aiError})` : ""}, so the training rules adjusted today.${(r.aiTries || 0) < AI_TRIES ? " It will try again in a few minutes." : ""}`;
function AiWarn({ r }: { r: any }) {
  return (
    <button type="button" class="warnbtn" popovertarget="aiwarn-pop" aria-label="The AI coach couldn't answer" title={aiWhy(r)}>
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M8 1.6 15.2 14H.8Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" />
          <path d="M8 6v3.6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
          <circle cx="8" cy="11.7" r=".95" fill="currentColor" />
        </svg>
    </button>
  );
}
// Its popover, outside the title so it doesn't take the heading's font.
const AiWarnPop = ({ r }: { r: any }) => (
  <div id="aiwarn-pop" popover class="pop">
    <b>AI coach unavailable</b>
    <p>{aiWhy(r)}</p>
    <button type="button" class="ghost small" popovertarget="aiwarn-pop" popovertargetaction="hide">
      Got it
    </button>
  </div>
);

function ReadinessCard({ plan, today, base, tz, snap = null }: { plan: any; today: string; base: string; tz?: string; snap?: any }) {
  const r = plan.readiness && plan.readiness.date === today ? plan.readiness : null;
  // With Garmin data: the score, a compact grid of the main stats (ReadyMini) and a link to the Readiness page,
  // where the full tiles and graphs are.
  const tiles = snap && snap.date === today;
  const c = r?.checkin;
  return (
    <div class="card ready">
      {r ? (
        <>
          <div class="rhead">
            <ReadyRing score={r.score} />
            <div>
              <h2>
                {BAND[r.band][0]}
                {r.by === "rules-fallback" ? <AiWarn r={r} /> : null}
              </h2>
              <p class="note m-0">
                {BAND[r.band][1]}
                {r.form != null && !tiles ? ` Form ${Math.round(r.form)}.` : ""}
              </p>
            </div>
            {tiles ? (
              <a class="more" href={`${base}/readiness`}>
                Details ›
              </a>
            ) : null}
          </div>
          {r.by === "rules-fallback" ? <AiWarnPop r={r} /> : null}
          {tiles ? <ReadyMini snap={snap} base={base} /> : null}
          {r.reasons.length ? (
            <ul class="why">
              {r.reasons.map((x: any) => (
                <li class={x.delta < 0 ? "neg" : "pos"}>{x.text}</li>
              ))}
            </ul>
          ) : null}
          {tiles ? <NightHint r={r} /> : <NightRow r={r} base={base} />}
          {r.by === "ai" ? (
            <p class="note mt-2 mx-0 mb-0">The AI coach reviewed today and the coming days.</p>
          ) : null}
        </>
      ) : (
        <h2 class="m-0 mb-1">How are you today?</h2>
      )}
      <form method="post" action={`${base}/checkin`} class={`checkin${Number(c?.feel) >= 1 ? "" : " unset"}`} data-busy={plan.aiDaily ? JSON.stringify(BUSY_DAILY) : undefined}>
        <FeelSlider feel={c?.feel} />
        <label class="sick">
          <input type="checkbox" role="switch" name="sick" value="1" checked={!!c?.sick} onchange="this.form.requestSubmit()" /> Sick or injured
        </label>
      </form>
      <form method="post" action={`${base}/refresh`} class="refresh" data-busy={JSON.stringify(BUSY_REFRESH)}>
        <span class="note">{r?.at ? `Updated ${timeIn(r.at, tz)}.` : ""} New sleep or HRV data?</span>
        <button class="ghost small" type="submit">
          Refresh
        </button>
      </form>
    </div>
  );
}

// Check-in feel as a 1-5 slider (PR: check-in slider). Lifting the finger saves it (change event); the words under
// it are submit buttons (name "pick"), so a tap jumps there, which iOS Safari's slider track can't do, and they work
// without JS. Before a check-in the thumb sits on OK, greyed, and "set" stays 0 so the Sick toggle doesn't save OK.
const FEEL_COLOR: Record<string, string> = { 1: "var(--z6)", 2: "var(--z5)", 3: "var(--z4)", 4: "var(--z3)", 5: "var(--accent)" };
const FEEL_JS = `var f=this.form,v=this.value,w=${JSON.stringify(FEELINGS)},c=${JSON.stringify(FEEL_COLOR)};f.classList.remove('unset');f.elements.set.value='1';var o=f.querySelector('.ckval');o.textContent=w[v]+' \u00b7 '+v+'/5';o.style.color=c[v];this.style.setProperty('--thumb',c[v]);f.querySelectorAll('.ckticks button').forEach(function(b){b.classList.toggle('on',b.value===v)})`;
function FeelSlider({ feel }: { feel?: number | null }) {
  const set = Number(feel) >= 1 && Number(feel) <= 5;
  const v = set ? String(feel) : "3";
  return (
    <>
      <div class="ckhead">
        <span class="note">How do you feel?</span>
        <b class="ckval" style={set ? `color:${FEEL_COLOR[v]}` : undefined}>
          {set ? `${FEELINGS[v]} · ${v}/5` : "Slide to pick"}
        </b>
      </div>
      <input type="hidden" name="set" value={set ? "1" : "0"} />
      <input type="range" class="feelrange" name="feel" min="1" max="5" step="1" value={v} aria-label="How do you feel" style={set ? `--thumb:${FEEL_COLOR[v]}` : undefined} oninput={FEEL_JS} onchange="this.form.requestSubmit()" />
      <div class="ckticks">
        {["1", "2", "3", "4", "5"].map((k) => (
          <button type="submit" name="pick" value={k} class={set && k === v ? "on" : undefined}>
            {FEELINGS[k]}
          </button>
        ))}
      </div>
    </>
  );
}

// "Adjusted from X." plus the reason from the change log, in plain words: sentences that only repeat the swap
// ("Changed 2026-12-01 from A to B.") are dropped and dates read as "today" / "Wed 2 Dec". Only a log line that
// led to the ride on the day now gives the reason (an older change may be about a ride that was replaced again),
// and a ride by the same name as the one planned isn't called adjusted.
// A ride still to do gets a button to put the planned workout back (it stays put: a manual change isn't eased again).
function AdaptedNote({ plan, todays, today, base = "" }: { plan: any; todays: any[]; today: string; base?: string }) {
  const s = todays.find((x) => x.adapted && x.original && x.status !== "skipped");
  if (!s) return null;
  const now = workoutById(s.workoutId)?.name || "", was = workoutById(s.original)?.name || "";
  if (!now || now === was) return null;
  const text = (plan.log || []).find((l: any) => l.date === s.date && String(l.text || "").includes(now))?.text || "";
  const why = plainDates(
    text
      .split(/(?<=[.!?])\s+/)
      .filter((x: string) => x && !/^(Changed \d{4}-\d{2}-\d{2} from .+ to .+|Back to .+ \(was .+\))\.$/.test(x))
      .join(" "),
    today
  );
  const text_ = (
    <>
      Adjusted from <b>{was}</b>.{why ? " " + why : ""}
    </>
  );
  // A ride still to do: the note is a footer-style row, the reason on the left and "Bring back" on the right.
  if (base && s.status === "planned" && s.date >= today)
    return (
      <form method="post" action={`${base}/day/${s.date}`} class="flash flashfoot">
        <input type="hidden" name="action" value="set" />
        <input type="hidden" name="workout" value={s.original} />
        <span>{text_}</span>
        <button class="ghost small" type="submit">Bring back</button>
      </form>
    );
  return <div class="flash">{text_}</div>;
}
// A Great check-in with today's ride as planned (nothing eased, or put back): offer a longer take on the ride (same kind, about 15 min more) as a
// footer-style row. Taking it is a manual change, so Today's "Adjusted from" note then offers Bring back.
function LongerOffer({ plan, todays, today, base }: { plan: any; todays: any[]; today: string; base: string }) {
  const c = plan.readiness?.date === today ? plan.readiness.checkin : null;
  if (!c || Number(c.feel) !== 5 || c.sick) return null;
  const s = todays.find((x) => x.status === "planned");
  // Only while the ride is the planned one: never set (or put back with Bring back), or put back by Great.
  if (!s || (s.original && s.original !== s.workoutId) || ["ease", "rest", "rpe-easier", "run"].includes(s.adapted)) return null;
  const w = workoutById(s.workoutId), alt = longerOption(plan, s);
  if (!w || !alt) return null;
  const more = Math.round((alt.duration - w.duration) / 60);
  return (
    <form method="post" action={`${base}/day/${s.date}`} class="flash flashfoot">
      <input type="hidden" name="action" value="set" />
      <input type="hidden" name="workout" value={alt.id} />
      <input type="hidden" name="why" value="great" />
      <input type="hidden" name="back" value="today" />
      <span>
        Feeling great? Go longer: <b>{alt.name}</b> (+{more} min).
      </span>
      <button class="ghost small" type="submit">Go longer</button>
    </form>
  );
}

const adaptedNote = (plan: any, todays: any, today: string) => render(<AdaptedNote plan={plan} todays={todays} today={today} />);

export { plainDates, adaptedNote };

function RpePrompts({ plan, today, base }: { plan: any; today: string; base: string }) {
  const due = allSessions(plan).filter((s) => s.status === "done" && s.rpe == null && s.date >= addDays(today, -3) && s.date <= today);
  return (
    <>
      {due.map((s) => (
        <form class="card rpe" method="post" action={`${base}/rpe`}>
          <input type="hidden" name="date" value={s.date} />
          <div>
            <b>How hard was {workoutById(s.workoutId).name}?</b>
            <span class="note block m-0">{dayLabel(s.date)} · 1 = very easy, 10 = all-out</span>
          </div>
          <div class="rpes">
            {Array.from({ length: 10 }, (_, i) => (
              <button type="submit" name="rpe" value={i + 1}>
                {i + 1}
              </button>
            ))}
          </div>
        </form>
      ))}
    </>
  );
}

// A change-log line for the Plan page, read on any later day: the row already names the day the change is about
// (l.date), so the text drops its own mention of that day, says "the ride" / "that day" instead of "today" /
// "today's ride", and any other date reads as "Wed 2 Dec" (never "yesterday", which went stale by the next morning).
export function changeText(l: { date?: string; at?: string; text?: string }): string {
  const d = l.date || l.at || "";
  let t = String(l.text || "");
  if (d) {
    t = t
      .replace(new RegExp(`\\s+on\\s+${d}\\b`, "g"), "")
      .replace(new RegExp(`^Changed ${d} from`), "Changed from")
      .replace(new RegExp(`^Made ${d} a strength day`), "Made it a strength day")
      .replace(new RegExp(`^(Made|Eased) ${d}\\b`), (_, v) => `${v} the ride`)
      .replace(new RegExp(`^${d} is a riding day again`), "A riding day again")
      .replace(new RegExp(`\\bso ${d} is now\\b`), "so this day is now")
      .replace(new RegExp(`^Moved (.+) to ${d} \\(`), "Moved $1 here (");
  }
  t = t
    .replace(/^That ride /, "The ride ")
    .replace(/\btoday's ride\b/g, "the ride")
    .replace(/^Today is a rest day instead of/, "Rest day instead of")
    .replace(/ is back on today:/, " is back:")
    .replace(/^(Back to .+?) today \(/, "$1 (")
    .replace(/\bthe plan from today on\b/, "the plan from then on")
    .replace(/\btoday\b/gi, (m) => (m[0] === "T" ? "That day" : "that day"))
    .replace(/\btomorrow\b/gi, (m) => (m[0] === "T" ? "The next day" : "the next day"))
    .replace(/\byesterday\b/gi, (m) => (m[0] === "T" ? "The day before" : "the day before"));
  t = plainDates(t);
  return t.charAt(0).toUpperCase() + t.slice(1);
}

// "Recent changes" on the Plan page: the newest few changes from the last two weeks, each with the day it is about.
function ChangeLog({ plan, today }: { plan: any; today: string }) {
  const log = (plan.log || []).filter((l: any) => (l.at || l.date || "") >= addDays(today, -14)).slice(0, 8);
  if (!log.length) return null;
  return (
    <>
      <h2>Recent changes</h2>
      <div class="card">
        <ul class="list changes">
          {log.map((l: any) => (
            <li>
              <span>{dayLabel(l.date || l.at)}</span>
              <div>{changeText(l)}</div>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}

export function noPlanHome(base: string, athlete: any, ftp: number | null, noAccount = false) {
  return trainPage(
    base,
    "Today",
    <>
      {noAccount ? <NeedOwner base={base} /> : null}
      <h1>{athlete?.name ? `Hi, ${athlete.name.split(" ")[0]}` : "Welcome"}</h1>
      <p class="sub">{ftp ? `FTP ${ftp} W. ` : ""}How do you want to train? You can switch any time.</p>
      <StartChoices base={base} />
      <div class="card rowcard">
        <div class="cardfoot">
          <span>Or just look around the workout library.</span>
          <a class="btn ghost" href={`${base}/workouts`}>
            Browse
          </a>
        </div>
      </div>
    </>,
    { active: "" }
  );
}

// A small "Rest day" card: title and one line.
const RestCard = ({ title, children }: { title: string; children: Child }) => (
  <div class="card">
    <h2 class="m-0 mb-1">{title}</h2>
    {children}
  </div>
);

export function homeWithPlan({ base, ftp, thr = ftp, athlete, url, trace = null, liftTrace = null, updating = 0, gsnap = null, te = null, thrSkip = null }: any, plan: any, today: string) {
  const U = unitsOf(thr);
  const week = weekOf(plan, today);
  const todays = allSessions(plan).filter((s) => s.date === today);
  const next = allSessions(plan).find((s) => s.date > today && s.status === "planned");
  const toGo = daysBetween(today, plan.goal.date);
  const q = (k: string) => url.searchParams.get(k);
  const aiF = AI_FLASH[q("ai")];
  const nextLine = next ? ` Next: ${workoutById(next.workoutId).name} on ${dayLabel(next.date)}.` : "";
  const Refreshing = ({ since, after, children }: { since: Day; after?: string; children: Child }) => (
    <>
      <div class="flash" id="refreshing" data-since={since}>
        <span class="spin"></span> {children}
      </div>
      <script dangerouslySetInnerHTML={{ __html: REFRESH_JS(base, after) }} />
    </>
  );
  const flash = updating ? (
    <Refreshing since={updating} after="">
      Getting today ready: reading your sleep, HRV and rides. This page updates by itself in a moment.
    </Refreshing>
  ) : q("made") ? (
    <div class={`flash ${["none", "limit"].includes(q("ai")) ? "err" : "ok"}`}>
      Your plan is ready. The next {SYNC_DAYS} days are on your Intervals.icu calendar.{aiF ? " " + aiF : ""}
    </div>
  ) : q("synced") ? (
    <div class="flash ok">Synced to Intervals.icu.</div>
  ) : q("mained") ? (
    <div class="flash ok">Main session changed.</div>
  ) : q("refreshed") ? (
    <div class="flash ok">Today is refreshed with your latest data.</div>
  ) : /^\d+$/.test(q("refreshing") || "") ? (
    <Refreshing since={q("refreshing")}>Your latest data is in. The coach is updating today's ride and note, and this page updates by itself in a moment.</Refreshing>
  ) : q("syncerr") ? (
    <div class="flash err">Couldn't reach Intervals.icu. Try Sync now again in a moment.</div>
  ) : null;

  const todayCard = todays.length ? (
    todays.map((s) => {
      const w = workoutById(s.workoutId);
      if (s.adapted === "rest-day" && s.status === "skipped")
        return (
          <RestCard title="Rest day">
            <p class="note m-0">
              {w.name} is off today so you can recover. If you feel better later today, check in again and it comes back.{nextLine}
            </p>
          </RestCard>
        );
      // Skipped (by you, or the coach when you asked): a day off, with a way back.
      if (s.status === "skipped")
        return (
          <RestCard title="Rest day">
            <p class="note m-0">
              You're taking today off: {w.name} is skipped and off your Intervals.icu calendar.{nextLine}
            </p>
            <form method="post" action={`${base}/day/${s.date}`} class="mt-2.5">
              <input type="hidden" name="action" value="unskip" />
              <button class="ghost small" type="submit">
                Bring it back
              </button>
            </form>
          </RestCard>
        );
      return (
        <div class="card">
          <div class="ghead">
            <h2>
              <a href={`${base}/day/${s.date}`}>{w.name}</a>
            </h2>
            <span>
              {summaryLine(w, U(w))} · {w.tss} TSS
              <TssTip />
            </span>
          </div>
          <div class="tag">
            {roleName(plan, s, w)}
            {s.status === "done" ? " · done" : ""}
          </div>
          <PowerGraph steps={w.steps} units={U(w)} ride={s.status === "done" ? trace : null} />
          {s.status === "done" ? <DoneWorkout s={s} trace={trace} te={te} w={w} cards={sessionsOn(plan, s.date).some((x) => x.kind === "ride")} /> : (
            <>
              <p class="note text-[15px] text-ink">{w.about}</p>
              <FuelNote w={w} />
            </>
          )}
          {s.status === "done" && s.actual ? <ShareFoot base={base} date={s.date} fromToday run={w?.sport === "run"} /> : null}
          {s.status === "done" && s.actual?.ids?.length ? <UnmatchButton base={base} date={s.date} fromToday /> : null}
          {s.status === "planned" ? (
            // One button: the day page's "Change this ride" part (move, swap, shorter...).
            <div class="cardfoot">
              <span>Move it to another day, swap it or make it shorter.</span>
              <a class="btn ghost small" href={`${base}/day/${s.date}#move`}>
                Change
              </a>
            </div>
          ) : null}
        </div>
      );
    })
  ) : plan.lifts?.[today] || (sessionsOn(plan, today).some((x) => x.kind === "run" || x.kind === "ride") && !isWeeklyStrength(plan, today)) ? null : ( // a strength day still to come keeps its card (and Skip) above a commute // the finished strength session's, run's or ride's card below says it all
    <RestCard title={isStrengthDay(plan, today) ? "Strength day" : "Rest day"}>
      <p class="note m-0">
        {isStrengthDay(plan, today) ? `Strength session today, no ${isRunGoal(plan.goal) ? "run" : "ride"}. ` : ""}
        {next ? `Next: ${workoutById(next.workoutId).name} on ${dayLabel(next.date)}.` : "Nothing else planned."}
      </p>
      {isWeeklyStrength(plan, today) ? (
        // Not lifting today after all: one tap makes it a normal day (just today; the weekly days stay).
        <form method="post" action={`${base}/day/${today}`} class="cardfoot">
          <input type="hidden" name="action" value="skipstrength" />
          <input type="hidden" name="back" value="today" />
          <span>No strength today?</span>
          <button class="ghost small" type="submit">Skip</button>
        </form>
      ) : null}
    </RestCard>
  );

  const Strip = () => {
    const cells = [];
    for (let i = 0; i < 7; i++) {
      const d = addDays(week!.start, i);
      const s = week!.sessions.find((x) => x.date === d);
      const off = s?.status === "skipped"; // a rest day now: shown as rest, not as the ride
      const w = s && !off && workoutById(s.workoutId);
      const run = plan.runs?.[d];
      const lifted = plan.lifts?.[d];
      const lift = isStrengthDay(plan, d) || !!lifted;
      // Other sessions that day (physio, yoga..., extra rides and commutes) that aren't the main strength one.
      const extra = sessionsOn(plan, d)
        .filter((x) => (x.kind === "other" || x.kind === "ride") && x.id !== lifted?.id)
        .map((x) => <small class="gym xtra">+ {x.kind === "ride" ? (x.commute ? "Commute" : "Ride") : String(x.name || "Other").split(/\s+/)[0].slice(0, 14)}</small>);
      const Gym = () => (lift ? <small class="gym">+ Strength{lifted ? " ✓" : ""}</small> : null);
      const hasGym = lift || (run && (w || lift));
      cells.push(
        <a class={`day${d === today ? " today" : ""}${d < today ? " past" : ""}${s ? " st-" + s.status : ""}`} href={`${base}/day/${d}`}>
          <b>
            {WEEKDAYS[i]} {Number(d.slice(8))}
            {/* Every done day gets its ✓ here by the date: rides (score badge below), strength and runs alike. */}
            {/* A ride taken off for the day doesn't hide the ✓ of the strength session or run shown instead. */}
            {s && !off ? (
              <StatusMark s={s} />
            ) : lifted || run ? (
              <>
                {" "}
                <OkMark />
              </>
            ) : s ? (
              <StatusMark s={s} />
            ) : null}
          </b>
          {w ? (
            <>
              <span>{w.name}</span>
              <em>{longDur(w.duration)}</em>
              <Gym />
              {run && (w || lift) ? <small class="run">+ Run {longDur(run.time)}</small> : null}
              <PowerGraph steps={w.steps} units={U(w)} compact />
            </>
          ) : hasGym && !run ? (
            <>
              <span>Strength</span>
              <em>{lifted ? `Done · ${longDur(lifted.time)}` : "Strength session"}</em>
            </>
          ) : run ? (
            <>
              <span>Run</span>
              <em>
                {longDur(run.time)}
                {run.load ? ` · load ${run.load}` : ""}
              </em>
              <Gym />
            </>
          ) : (
            <>
              <span class="rest">Rest</span>
              {off ? <em>Skipped {workoutById(s.workoutId).name}</em> : null}
            </>
          )}
          {extra}
        </a>
      );
    }
    return (
      <>
        <h2>
          This week{" "}
          <span class="muted">
            · {PHASES[week!.phase].name}
            {week!.recovery ? " (recovery week)" : ""} · {longDur(weekTime(week!))} ·{" "}
            <span class="whitespace-nowrap">
              {weekLoad(week!)} TSS
              <TssTip />
            </span>
            {doneLine(week)}
          </span>
        </h2>
        <div class="week">{cells}</div>
      </>
    );
  };

  return trainPage(
    base,
    "Today",
    <>
      {flash}
      <div class="goalhead">
        <div>
          <h1>{goalTitle(plan)}</h1>
          <p class="sub">
            {week ? `Week ${week.n} of ${plan.weeks.length}` : today < plan.start ? "Starts soon" : "Plan finished"} · {raceOutlook(plan, today) ? "Event plan" : toGo > 0 ? `${toGo} days to go` : toGo === 0 ? "Today's the day" : "Done"}
            {isRunGoal(plan.goal) ? (athlete?.runPace || athlete?.myPace ? ` · Threshold ${fmtPace(paceAt(100, athlete.runPace || athlete.myPace))}/km` : "") : athlete?.ftp ? ` · FTP ${athlete.ftp} W` : ""}
          </p>
        </div>
        <div class="acts">
          <a class="btn ghost small" href={`${base}/plan`}>
            Full plan
          </a>
        </div>
      </div>
      <PhaseBar plan={plan} today={today} />
      <RaceCountdown plan={plan} today={today} />
      <ReadinessCard plan={plan} today={today} base={base} tz={athlete?.timezone} snap={gsnap} />
      {gsnap && gsnap.date === today ? <OfferCard base={base} items={thresholdOffer(gsnap, athlete, thrSkip)} done={q("thr")} err={q("threrr")} /> : null}
      {plan.note && plan.note.date === today ? (
        <div class="card coachnote">
          <b>Coach</b>
          <p>{plainDates(plan.note.text, today)}</p>
          {noteStale(plan, today) ? (
            <>
              <p class="note mt-1.5 mx-0 mb-0" id="note-stale">
                Your plan changed since this note. The coach is updating it…
              </p>
              <script dangerouslySetInnerHTML={{ __html: `setTimeout(function(){if(!/[?&]renewed=1/.test(location.search))location.replace(location.pathname+"?renewed=1")},8000)` }} />
            </>
          ) : null}
          <a href={`${base}/coach`}>Ask your coach →</a>
        </div>
      ) : null}
      <h2>Today, {dayLabel(today, { weekday: "long", day: "numeric", month: "long" })}</h2>
      <AdaptedNote plan={plan} todays={todays} today={today} base={base} />
      <LongerOffer plan={plan} todays={todays} today={today} base={base} />
      {todayCard}
      <LiftCards plan={plan} date={today} traces={liftTrace} base={base} fromToday te={te} />
      <RpePrompts plan={plan} today={today} base={base} />
      {week ? <Strip /> : null}
      <SyncNote plan={plan} base={base} />
    </>,
    { active: "" }
  );
}

function LoadChart({ plan, today }: { plan: any; today: string }) {
  const W = 640, H = 160, B = 22, T = 8;
  const loads = plan.weeks.map(weekLoad);
  const max = Math.max(...loads, 1);
  const bw = W / plan.weeks.length;
  const cur = weekOf(plan, today);
  return (
    <svg class="graph" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Planned weekly load">
      <defs>
        <pattern id="lb-rec" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="3" height="6" class="lb-hatch" />
        </pattern>
      </defs>
      {plan.weeks.map((w: any, i: number) => {
        const h = ((H - B - T) * loads[i]) / max;
        const x = i * bw + bw * 0.15, y = H - B - h;
        const past = cur ? w.n < cur.n : today > plan.goal.date;
        const at = { x: x.toFixed(1), y: y.toFixed(1), width: (bw * 0.7).toFixed(1), height: h.toFixed(1), rx: "3" };
        return (
          <>
            <g class={past ? "past" : ""}>
              <rect class={`lb ph-${w.phase}${cur === w ? " cur" : ""}`} {...at}>
                <title>
                  Week {w.n}
                  {w.recovery ? " (recovery)" : ""}: {loads[i]} TSS
                </title>
              </rect>
              {w.recovery ? <rect class="lb-rec" {...at} /> : null}
            </g>
            {plan.weeks.length <= 16 || i % 2 === 0 ? (
              <text class="gx" x={(i * bw + bw / 2).toFixed(1)} y={H - 6}>
                {w.n}
              </text>
            ) : null}
          </>
        );
      })}
    </svg>
  );
}

// One row of the Plan list: status mark, day, what, its kind, and time · load.
const rowClass = (d: string, today: string, extra = "") => [extra, d < today ? "past" : "", d === today ? "today" : ""].filter(Boolean).join(" ");

export function planPage({ base, ftp, thr = ftp, url, env }: any, plan: any, today: string) {
  const cur = weekOf(plan, today);
  const ai = !!env && hasCoachAI(env);
  const q = (k: string) => url?.searchParams.get(k);
  const aiFlash = AI_FLASH[q("ai")] ? " " + AI_FLASH[q("ai")] : "";
  const Week = ({ w }: { w: any }) => {
    // Rides and strength days, each on its own row in date order (strength first on a shared day).
    const rides = w.sessions.map((s: any) => {
      const wk = workoutById(s.workoutId);
      if (s.status === "skipped")
        return {
          date: s.date,
          k: 1,
          el: (
            <li class={`restday st-skipped${s.date < today ? " past" : ""}${s.date === today ? " today" : ""}`}>
              <PlanMark s={s} />
              <span class="d">{dayLabel(s.date)}</span>
              <a class="rn" href={`${base}/day/${s.date}`}>
                Rest day
              </a>
              <span class="r">Skipped {wk.name}</span>
              <span></span>
            </li>
          ),
        };
      return {
        date: s.date,
        k: 1,
        el: (
          <li class={`${s.date < today ? "past" : ""}${s.date === today ? " today" : ""} st-${s.status}`}>
            <PlanMark s={s} />
            <span class="d">{dayLabel(s.date)}</span>
            <a href={`${base}/day/${s.date}`}>{wk.name}</a>
            <span class="r">{roleName(plan, s, wk)}</span>
            <span class="du">
              {longDur(wk.duration)}
              <small> · {s.status === "done" && s.actual?.load != null ? s.actual.load : wk.tss} TSS</small>
            </span>
          </li>
        ),
      };
    });
    const gym = [0, 1, 2, 3, 4, 5, 6]
      .map((i) => addDays(w.start, i))
      .filter((d) => d >= plan.start && (isStrengthDay(plan, d) || plan.lifts?.[d]))
      .map((d) => ({
        date: d,
        k: 0,
        el: (
          <li class={rowClass(d, today, "strength")}>
            <span class="st">{plan.lifts?.[d] ? <OkMark /> : null}</span>
            <span class="d">{dayLabel(d)}</span>
            <a href={`${base}/day/${d}`}>{plan.lifts?.[d]?.name ? plan.lifts[d].name : "Strength training"}</a>
            <span class="r">Your session</span>
            <span></span>
          </li>
        ),
      }));
    // Every other day of the plan is a rest day, shown in its place too.
    const taken = new Set([...gym, ...rides].map((x) => x.date));
    const rest = [0, 1, 2, 3, 4, 5, 6]
      .map((i) => addDays(w.start, i))
      .filter((d) => d >= plan.start && d <= plan.goal.date && !taken.has(d))
      .map((d) => ({
        date: d,
        k: 2,
        el: (
          <li class={rowClass(d, today, "restday")}>
            <span class="st"></span>
            <span class="d">{dayLabel(d)}</span>
            <span class="rn">{isTimeOff(plan, d) ? "Time off" : "Rest day"}</span>
            <span class="r"></span>
            <span></span>
          </li>
        ),
      }));
    const items = [...gym, ...rides, ...rest].sort((a, b) => a.date.localeCompare(b.date) || a.k - b.k);
    return (
      <details class="wkrow" open={w === cur}>
        <summary>
          <i class={`dot ph-${w.phase}`}></i>
          <b>Week {w.n}</b>
          <span>
            {dayLabel(w.start, { day: "numeric", month: "short" })} · {PHASES[w.phase].name}
            {w.recovery ? " · recovery" : ""}
          </span>
          <em>
            {(plan.timeOff || []).some((o: any) => o.from <= addDays(w.start, 6) && o.to >= w.start) ? (
              "time off · "
            ) : w.days && w === cur ? (
              <>
                <a class="oneoff" href={`${base}/plan/thisweek`} title="Riding time changed for this week only">
                  this week only
                </a>
                {" · "}
              </>
            ) : w.days ? (
              "own hours · "
            ) : null}
            {longDur(weekTime(w))} · {weekLoad(w)} TSS
          </em>
        </summary>
        <ul class="sess">
          {w.sessions.length ? (
            items.map((x) => x.el)
          ) : (
            <>
              <li>
                <span class="st"></span>
                <span class="note">No {isRunGoal(plan.goal) ? "runs" : "rides"} this week.</span>
              </li>
              {[...gym, ...rest].sort((a, b) => a.date.localeCompare(b.date)).map((x) => x.el)}
            </>
          )}
        </ul>
      </details>
    );
  };
  const used = [...new Set(plan.weeks.map((w: any) => w.phase))] as string[];
  return trainPage(
    base,
    "Plan",
    <>
      <div class="goalhead">
        <div>
          <h1>{goalTitle(plan)}</h1>
          <p class="sub">
            {dayLabel(plan.start)} to {dayLabel(plan.goal.date)} · {plan.weeks.length} weeks · {LEVELS[plan.level][0]}
          </p>
        </div>
        <details class="planmenu">
          <summary class="btn ghost small iconbtn" aria-label="Change plan" title="Change plan">
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          </summary>
          <div class="mlist">
            {cur ? (
              <a href={`${base}/plan/thisweek`}>
                <b>This week only</b>
                <span>Other riding time, just this week</span>
              </a>
            ) : null}
            <a href={`${base}/plan/week`}>
              <b>Your usual week</b>
              <span>Days and hours you normally ride</span>
            </a>
            <a href={`${base}/plan/new`}>
              <b>New plan</b>
              <span>Start over with a new goal</span>
            </a>
          </div>
        </details>
        <script dangerouslySetInnerHTML={{ __html: MENU_JS }} />
      </div>
      {q("daily") ? <div class="flash ok">{plan.aiDaily ? "The AI coach now makes the daily adjustments, starting with today." : "The training rules now make the daily adjustments."}</div> : null}
      {q("thisweek") ? (
        <div class="flash ok">
          {cur?.days ? "This week now uses the time you set for it. Your usual week stays the same." : "This week is back to your usual days."}
          {aiFlash}
        </div>
      ) : null}
      {q("applied") ? (
        <form method="post" action={`${base}/plan/whatif`} class="flash flashfoot">
          <span>
            Plan updated: <b>{plan.simUndo?.name || "your change is in"}</b>.{canUndo(plan, today) ? ` You can undo it for ${UNDO_DAYS} days.` : ""}
          </span>
          {canUndo(plan, today) ? (
            <button class="ghost small" type="submit" name="undo" value="1">
              Undo
            </button>
          ) : null}
        </form>
      ) : null}
      {q("undone") ? <div class="flash ok">Your plan is back as it was.</div> : null}
      {q("offgone") ? <div class="flash ok">Time off cancelled. Those days are riding days again.</div> : null}
      {q("week") ? (
        <div class="flash ok">Plan updated for your new week.{aiFlash}</div>
      ) : q("syncerr") ? (
        <div class="flash err">Plan updated, but Intervals.icu couldn't be reached. Use Sync now in a moment.</div>
      ) : null}
      {plan.builder === "ai" ? (
        <details class="aiplan">
          <summary>
            <span>Built by the AI coach</span>
            <em>About this plan</em>
          </summary>
          {plan.aiSummary ? <p class="note mt-0">{plan.aiSummary}</p> : null}
          <AiMissed plan={plan} />
          <p class="note">{plan.aiDaily ? "The AI coach also makes the daily adjustments." : "Daily adjustments follow the training rules."}</p>
        </details>
      ) : null}
      <PhaseBar plan={plan} today={today} />
      <ul class="phlegend">
        {used.map((p) => (
          <li>
            <i class={`dot ph-${p}`}></i>
            <b>{PHASES[p].name}</b> {phaseAbout(p, plan.goal)}
          </li>
        ))}
      </ul>
      {today < plan.goal.date ? (
        <div class="card rowcard simrow">
          <div class="cardfoot">
            <span>
              <b>What if…?</b>
              See what time off, or more or fewer hours, does to {plan.goal.type === "event" ? "race day" : "your fitness"}.
            </span>
            <a class="btn ghost small" href={`${base}/plan/whatif`}>
              Try it
            </a>
          </div>
        </div>
      ) : null}
      <h2>
        Weekly load (TSS)
        <TssTip />
      </h2>
      <div class="card">
        <LoadChart plan={plan} today={today} />
        <p class="note">Striped weeks are lighter recovery weeks (usually every 4th week; ask the coach to move one), so your body can absorb the work. Past weeks are faded.</p>
      </div>
      <h2>Weeks</h2>
      <div class="card weeks">
        {plan.weeks.map((w: any) => (
          <Week w={w} />
        ))}
      </div>
      <ChangeLog plan={plan} today={today} />
      <SyncNote plan={plan} base={base} />
      {ai && !isRunGoal(plan.goal) ? (
        <>
          <h2>Daily adjustments</h2>
          <div class="card">
            <p class="note mt-0">
              Each morning (and after a check-in or a new ride) the plan adapts to how you are.{" "}
              {plan.aiDaily
                ? "Now: the AI coach decides, from your readiness, check-in, recent rides and the coming week. Every change is checked against the training rules, and when the AI can't answer, the rules adapt instead."
                : "Now: the training rules decide, from your readiness score."}
            </p>
            <form method="post" action={`${base}/plan/daily`} data-busy={plan.aiDaily ? undefined : JSON.stringify(BUSY_DAILY)}>
              <input type="hidden" name="ai" value={plan.aiDaily ? "0" : "1"} />
              <button class="ghost small" type="submit">
                {plan.aiDaily ? "Use the training rules" : "Let the AI coach decide"}
              </button>
            </form>
          </div>
        </>
      ) : null}
      <h2>Other options</h2>
      <ActionList
        items={[
          {
            action: `${base}/plan/end`,
            title: <>End this plan</>,
            sub: <>Deletes the plan and its upcoming workouts from your Intervals.icu calendar. Completed {isRunGoal(plan.goal) ? "runs" : "rides"} stay.</>,
            danger: true,
            confirm: "Tap again to end the plan",
          },
        ]}
      />
    </>,
    { active: "/plan" }
  );
}

const DAY_OPTIONS = [0, 30, 45, 60, 75, 90, 120, 150, 180, 240, 300];
const DEFAULT_DAYS: Record<string, number> = { 2: 60, 3: 60, 5: 60, 6: 120, 7: 90 };
const DEFAULT_STRENGTH = [1, 4];

// The riding-days and strength-days cards, shared by the goal form and "Change your week".
// The words for the sport sit in <span class="sn"> so the goal form can switch them between ride and run.
function WeekCards({ prev, plan, sport = plan && isRunGoal(plan.goal) ? "run" : "ride" }: { prev: any; plan: any; sport?: string }) {
  const N = ({ word }: { word: string }) => (
    <span class="sn" data-ride={word} data-run={word.replace("ride", "run")}>
      {sport === "run" ? word.replace("ride", "run") : word}
    </span>
  );
  const str = prev ? prev.getAll("strength").map(Number) : plan ? plan.strength || [] : DEFAULT_STRENGTH;
  return (
    <>
      <div class="card">
        <h2 class="first">
          When can you <N word="ride" />?
        </h2>
        <p class="note mt-0">The most time you have on each day. Pick at least 2 days.</p>
        <div class="days">
          {WEEKDAYS.map((name, i) => {
            const d = i + 1;
            const cur = Number(prev ? prev.get("day" + d) || 0 : plan ? plan.days[d] || 0 : DEFAULT_DAYS[d] || 0);
            return (
              <label class="dayopt">
                <span>{name}</span>
                <select name={`day${d}`}>
                  {DAY_OPTIONS.map((m) => (
                    <option value={m} selected={m === cur}>
                      {m ? longDur(m * 60) : "Rest"}
                    </option>
                  ))}
                </select>
              </label>
            );
          })}
        </div>
      </div>
      <div class="card">
        <h2 class="first">Strength training days</h2>
        <p class="note mt-0">
          Your strength sessions are planned outside Watts Next (by you or a coach). No key <N word="ride" /> goes on them or the day after, and <N word="rides" /> on those days stay short and easy.
        </p>
        <div class="chks">
          {WEEKDAYS.map((name, i) => (
            <label class="chk">
              <input type="checkbox" name="strength" value={i + 1} checked={str.includes(i + 1)} />
              <span>{name}</span>
            </label>
          ))}
        </div>
      </div>
    </>
  );
}

const BUSY_RULES = ["Building your plan", "Laying out the phases and recovery weeks…", "Fitting workouts to your days…", "Sending the first two weeks to Intervals.icu…"];
const BUSY_AI = ["The AI coach is building your plan", "Laying out the phases and recovery weeks…", "Looking at your goal and riding days…", "Picking workouts from the library…", "Balancing hard and easy days…", "Keeping key rides away from strength days…", "Checking every week against the training rules…", "Sending the first two weeks to Intervals.icu…", "Almost there. AI answers can take up to a minute…"];
const BUSY_WEEK_AI = ["Updating your plan", "Rebuilding from today…", "The AI coach is picking workouts for your new week…", "Checking every week against the training rules…", "Updating your Intervals.icu calendar…"];
const BUSY_DAILY = ["The AI coach is reviewing today", "Reading your readiness and check-in…", "Looking at your recent rides…", "Checking the coming week…", "Checking changes against the training rules…"];

// Running goals have their own fields (rtype, rfocus), so switching sport keeps what you picked for each.
// The date is switched off while its goal isn't an event: a hidden date outside the limits would block the form.
// iOS's date picker lets you pick past max, so a date too far away is explained as soon as it's picked.
const RUN_EVENT_HINT = "A plan to race day: base, build and race-specific weeks, then a taper.";
const GOAL_JS = `(function(){var f=document.getElementById('goal'),d=document.getElementById('ed'),m=document.getElementById('edmax'),w=document.getElementById('edfar');function up(){var r=f.sport.value==='run',e=(r?f.rtype.value:f.type.value)==='event',$=function(i){return document.getElementById(i)};$('ridegoal').hidden=r;$('rungoal').hidden=!r;$('ridefocus').hidden=r;$('runfocus').hidden=!r;$('event').hidden=!e;$('noevent').hidden=e;$('runrules').hidden=!r;if($('builder'))$('builder').hidden=r;f.querySelectorAll('.sn').forEach(function(s){s.textContent=s.dataset[r?'run':'ride']});$('en').placeholder=$('en').dataset[r?'run':'ride'];d.disabled=!e;}function far(){var v=d.value,x=!!v&&v>d.max;m.hidden=x;w.hidden=!x;if(!x)return;var o=new Date(v+'T12:00:00Z');o.setUTCDate(o.getUTCDate()-(o.getUTCDay()+6)%7-${(MAX_WEEKS - 1) * 7});w.textContent=${JSON.stringify(TOO_FAR)}.replace('{opens}',o.toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}));}f.addEventListener('change',up);d.addEventListener('input',far);d.addEventListener('change',far);up();far();})();`;

const Radio = ({ name, value, label, checked, hint = "" }: { name: string; value: string; label: string; checked: boolean; hint?: string }) => (
  <label class="opt">
    <input type="radio" name={name} value={value} checked={checked} />
    <span>
      <b>{label}</b>
      {hint ? <small>{hint}</small> : null}
    </span>
  </label>
);

export function newPlanPage(base: string, today: string, err = "", prev: any = null, plan: any = null, ai = false, hist: History | null = null) {
  const v = (k: string, d = "") => prev?.get(k) ?? d;
  const sport = prev ? (prev.get("sport") === "run" ? "run" : "ride") : plan && isRunGoal(plan.goal) ? "run" : "ride";
  const run = sport === "run";
  const type = prev?.get("type") || "event";
  const rtype = prev?.get("rtype") || "event";
  const isEvent = (run ? rtype : type) === "event";
  return trainPage(
    base,
    "New plan",
    <>
      <h1>Set your goal</h1>
      <p class="sub">Your plan starts this week. You can change days and workouts later.</p>
      {err ? <div class="flash err">{err}</div> : hist ? <div class="flash ok">{historyLine(hist)} Your days, level and strength days below are filled in from that.</div> : null}
      <form method="post" action={`${base}/plan`} id="goal" data-busy={JSON.stringify(BUSY_RULES)} data-busy-ai={JSON.stringify(BUSY_AI)}>
        <div class="card">
          <h2 class="first">Cycling or running?</h2>
          <div class="opts two">
            <Radio name="sport" value="ride" label="Cycling" checked={!run} hint="Workouts in watts, from your FTP." />
            <Radio name="sport" value="run" label="Running" checked={run} hint="Workouts in pace, from your threshold pace." />
          </div>
          <p class="note mb-0">One sport per plan. You can still put a single workout of the other sport on any day.</p>
        </div>
        <div class="card">
          <h2 class="first">What are you training for?</h2>
          <div class="opts" id="ridegoal" hidden={run}>
            {Object.entries(GOAL_TYPES).map(([k, l]) => (
              <Radio name="type" value={k} label={l} checked={type === k} hint={GOAL_HINTS[k] || ""} />
            ))}
          </div>
          <div class="opts" id="rungoal" hidden={!run}>
            {Object.entries(RUN_GOAL_TYPES).map(([k, l]) => (
              <Radio name="rtype" value={k} label={l} checked={rtype === k} hint={k === "event" ? RUN_EVENT_HINT : (RUN_GOAL_HINTS as Record<string, string>)[k] || ""} />
            ))}
          </div>
          <div id="event" class="evf" hidden={!isEvent}>
            <div class="row">
              <div class="grow">
                <label for="en">
                  <span class="sn" data-ride="Event" data-run="Race">
                    {run ? "Race" : "Event"}
                  </span>
                </label>
                <input id="en" name="name" value={v("name")} placeholder={run ? "e.g. Vilnius half marathon" : "e.g. Spring gran fondo"} data-ride="e.g. Spring gran fondo" data-run="e.g. Vilnius half marathon" maxlength={80} />
              </div>
              <div>
                <label for="ed">Date</label>
                <input id="ed" type="date" name="date" value={v("date")} min={firstEventDay(today)} max={lastEventDay(today)} disabled={!isEvent} aria-describedby="edmax" />
              </div>
            </div>
            <p class="note" id="edmax">
              {maxPlanNote(today)}
            </p>
            <p class="note err" id="edfar" role="alert" hidden />
            <div id="ridefocus" hidden={run}>
              <label class="mt-3.5">Kind of event</label>
              <div class="opts">
                {Object.entries(FOCUS).map(([k, l]) => (
                  <Radio name="focus" value={k} label={l} checked={(prev?.get("focus") || "endurance") === k} />
                ))}
              </div>
            </div>
            <div id="runfocus" hidden={!run}>
              <label class="mt-3.5">Distance</label>
              <div class="opts">
                {Object.entries(RUN_FOCUS).map(([k, l]) => (
                  <Radio name="rfocus" value={k} label={l} checked={(prev?.get("rfocus") || "10k") === k} />
                ))}
              </div>
            </div>
          </div>
          <p class="note" id="noevent" hidden={isEvent}>
            A 12-week plan that ends with a test, so you can see the progress.
          </p>
        </div>
        <WeekCards prev={prev} plan={plan} sport={sport} />
        <div class="card">
          <h2 class="first">Your experience</h2>
          <div class="opts">
            {Object.entries(LEVELS).map(([k, l]) => (
              <Radio name="level" value={k} label={l[0]} checked={(prev?.get("level") || "intermediate") === k} hint={l[1]} />
            ))}
          </div>
        </div>
        {ai ? (
          <div class="card" id="builder" hidden={run}>
            <h2 class="first">Who builds the plan</h2>
            <div class="opts">
              <Radio name="builder" value="rules" label="Training rules" checked={(prev?.get("builder") || plan?.builder || "rules") !== "ai"} hint="A proven structure, built instantly." />
              <Radio
                name="builder"
                value="ai"
                label="AI coach"
                checked={(prev?.get("builder") || plan?.builder) === "ai"}
                hint="Picks every workout from the library for your goal, following the same rules. Each week is checked, and any week that breaks a rule keeps the rules' workouts. Takes up to a minute."
              />
            </div>
          </div>
        ) : null}
        <p class="note" id="runrules" hidden={!run}>
          Running plans are built by the training rules: at most two hard runs a week (one in the base phase and for beginners), most running easy, and a long run that grows a little each week.
        </p>
        <button type="submit" id="build">
          Build my plan
        </button>
      </form>
      <script dangerouslySetInnerHTML={{ __html: GOAL_JS }} />
    </>,
    { active: "/plan", status: err ? 400 : 200 }
  );
}

// ---- actions ----

// How the AI build went, for the page after: all weeks, some (the rest from the rules), or none.
const aiResult = (r: any) => (r.total ? `&ai=${r.weeks === r.total ? "all" : r.weeks ? "some" : "none"}` : "");
const AI_FLASH: Record<string, string> = {
  all: "The AI coach picked every workout.",
  some: "The AI coach picked most workouts. A few weeks broke a training rule, so they use the rules' workouts.",
  none: "The AI coach couldn't build it this time, so this plan uses the training rules. Try again later from New plan.",
  limit: "You've used today's AI plan builds, so the training rules built this one. The AI coach can build one again tomorrow.",
};

// The Plan page's pencil menu closes on a tap outside it or on Escape.
const MENU_JS = `(function(){var m=document.querySelector("details.planmenu");if(!m)return;document.addEventListener("click",function(e){if(m.open&&!m.contains(e.target))m.open=false});document.addEventListener("keydown",function(e){if(e.key==="Escape")m.open=false})})()`;

function AiMissed({ plan }: { plan: any }) {
  const out = [];
  for (const w of plan.weeks) {
    if (w.ai === false) out.push(`Week ${w.n} uses the rules' workouts${w.aiIssue ? ` (${w.aiIssue})` : ""}: the AI's picks broke a training rule twice.`);
    else if (w.ai && w.aiFixed?.length) out.push(`Week ${w.n}: adjusted to fit the rules (${w.aiFixed.join("; ")}).`);
  }
  return out.length ? (
    <ul class="note aiweeks">
      {out.map((x) => (
        <li>{x}</li>
      ))}
    </ul>
  ) : null;
}

export async function createPlan(ctx: any, form: any, today: string) {
  const { env, base, owner, athlete } = ctx;
  const parsed: any = parseGoalForm(form, today);
  const ai = hasCoachAI(env);
  if (parsed.error) return newPlanPage(base, today, parsed.error, form, null, ai);
  const old = await loadPlan(env);
  const plan: any = generatePlan(parsed, today);
  plan.ftpStart = athlete?.ftp || null;
  let aiNote = "";
  // Riders other than the owner have a few AI-built plans a day; past that the training rules build it.
  // Running plans are built by the rules for now (the AI coach's prompts know cycling).
  const wantAi = ai && form.get("builder") === "ai" && !isRunGoal(parsed.goal);
  const aiOk = wantAi && (!ctx.aiAllowed || (await ctx.aiAllowed("plan")));
  if (wantAi && !aiOk) aiNote = "&ai=limit";
  if (aiOk) {
    aiNote = aiResult(await aiFillPlan(env, plan, today, athlete));
    plan.aiDaily = true;
  }
  let syncErr = false;
  if (owner) {
    try {
      // Upcoming days the new plan doesn't use lose the old plan's workout; the rest are replaced by the sync.
      if (old) await removeFutureEvents(owner.cred, old, today, new Set(allSessions(plan).map((s) => s.date)));
      await syncPlan(owner.cred, plan, today);
    } catch {
      syncErr = true;
    }
  }
  await savePlan(env, plan);
  return redirect(`${base}/?${syncErr ? "syncerr=1" : "made=1"}${aiNote}`);
}

export async function syncNow({ env, base, owner }: any, today: any) {
  const plan = await loadPlan(env);
  if (!plan || !owner) return redirect(base + "/");
  try {
    await syncPlan(owner.cred, plan, today, { all: true });
  } catch {
    return redirect(base + "/?syncerr=1");
  }
  await savePlan(env, plan);
  return redirect(base + "/?synced=1");
}

export async function endPlan({ env, base, owner }: any, today: any) {
  const plan = await loadPlan(env);
  if (plan && owner) await removeFutureEvents(owner.cred, plan, today);
  await deletePlanRecord(env);
  return redirect(base + "/");
}

export function weekPage(base: string, plan: any, err = "", prev: any = null) {
  return trainPage(
    base,
    "Change your usual week",
    <>
      <a class="back" href={`${base}/plan`}>
        ← Plan
      </a>
      <h1>Change your usual week</h1>
      <p class="sub">Your plan is rebuilt from today with the same goal and phases. Past rides stay as they are. This also replaces a change you made for this week only.</p>
      {err ? <div class="flash err">{err}</div> : null}
      <form method="post" action={`${base}/plan/week`} id="goal" data-busy={JSON.stringify(plan.builder === "ai" ? BUSY_WEEK_AI : ["Updating your plan", "Rebuilding from today…", "Updating your Intervals.icu calendar…"])}>
        <WeekCards prev={prev} plan={plan} />
        <button type="submit">Update my plan</button>
      </form>
    </>,
    { active: "/plan", status: err ? 400 : 200 }
  );
}

export async function setAiDaily({ env, base, owner, athlete }: any, form: any, today: string) {
  const plan = await loadPlan(env);
  if (!plan) return redirect(base + "/plan/new");
  plan.aiDaily = form.get("ai") === "1" && hasCoachAI(env) && !isRunGoal(plan.goal);
  await savePlan(env, plan);
  // Re-run today's review with the new choice.
  if (owner) await runDaily(env, owner, today, { force: true, athlete, budgetMs: 25000 }).catch(() => null);
  return redirect(`${base}/plan?daily=1`);
}

export async function changeWeek({ env, base, owner, athlete }: any, form: any, today: Day) {
  const plan = await loadPlan(env);
  if (!plan) return redirect(base + "/plan/new");
  const wk: any = parseDaysForm(form);
  if (wk.error) return weekPage(base, plan, wk.error, form);
  const before = allSessions(plan).filter((s) => s.date >= today && s.eventId != null);
  replanFuture(plan, wk, today);
  keepTimeOff(plan, today);
  delete plan.simUndo; // it knows the old usual week
  let aiNote = "";
  if (plan.builder === "ai" && hasCoachAI(env)) aiNote = aiResult(await aiFillPlan(env, plan, today, athlete));
  const keep = new Set(allSessions(plan).filter((s) => s.date >= today).map((s) => s.date));
  let err = false;
  if (owner) {
    try {
      // Days that no longer have a ride lose their calendar workout; the rest are re-sent.
      const gone = before.filter((s) => !keep.has(s.date));
      await removeFutureEvents(owner.cred, { weeks: [{ sessions: gone }] } as any, today);
      await syncPlan(owner.cred, plan, today, { all: true });
    } catch {
      err = true;
    }
  }
  logChanges(plan, [{ date: today, kind: "week", text: "Updated your riding and strength days; the plan from today on was rebuilt." }], today);
  await savePlan(env, plan);
  return redirect(`${base}/plan?${err ? "syncerr=1" : "week=1"}${aiNote}`);
}

// ---- this week only ----

const BUSY_THIS_WEEK = ["Updating this week", "Fitting the week to your time…", "Keeping key rides away from strength days…", "Updating your Intervals.icu calendar…"];
const BUSY_THIS_WEEK_AI = ["Updating this week", "The AI coach is fitting this week to your time…", "Checking the week against the training rules…", "Updating your Intervals.icu calendar…"];

// One-off riding time for the current week: the rest of this week is re-planned, your usual week stays.
export function thisWeekPage(base: string, plan: any, today: string, err = "", prev: any = null) {
  const wk = weekOf(plan, today);
  const days = daysOfWeek(plan, wk!);
  const busy = JSON.stringify(plan.builder === "ai" ? BUSY_THIS_WEEK_AI : BUSY_THIS_WEEK);
  return trainPage(
    base,
    "This week only",
    <>
      <a class="back" href={`${base}/plan`}>
        ← Plan
      </a>
      <h1>This week only</h1>
      <p class="sub">
        Week {wk!.n}, {dayLabel(wk!.start, { day: "numeric", month: "short" })} to {dayLabel(addDays(wk!.start, 6), { day: "numeric", month: "short" })}. Set the time you have on each day left this week, or "No ride" for days you can't ride. The rest of this week is re-planned. Your usual week, strength days and rides you've done stay as they are.
      </p>
      {err ? <div class="flash err">{err}</div> : null}
      <form method="post" action={`${base}/plan/thisweek`} id="goal" data-busy={busy}>
        <div class="card">
          <h2 class="first">Your time this week</h2>
          <div class="days">
            {WEEKDAYS.map((name, i) => {
              const d = i + 1, date = addDays(wk!.start, i);
              const cur = Number(prev ? prev.get("day" + d) || 0 : days[d] || 0);
              const usual = Number(plan.days[d] || 0);
              const label = (
                <span>
                  {name} {dayLabel(date, { day: "numeric" })}
                  {isStrengthDay(plan, date) ? <small>Strength</small> : null}
                </span>
              );
              if (date < today || date < plan.start)
                return (
                  <label class="dayopt past">
                    {label}
                    <select disabled>
                      <option>{days[d] ? longDur(days[d] * 60) : "Rest"}</option>
                    </select>
                  </label>
                );
              return (
                <label class="dayopt">
                  {label}
                  <select name={`day${d}`}>
                    {DAY_OPTIONS.map((m) => (
                      <option value={m} selected={m === cur}>
                        {m ? longDur(m * 60) : "No ride"}
                        {m === usual ? " (usual)" : ""}
                      </option>
                    ))}
                  </select>
                </label>
              );
            })}
          </div>
        </div>
        <button type="submit">Update this week</button>
      </form>
      {wk!.days ? (
        <form method="post" action={`${base}/plan/thisweek`} data-busy={busy} class="mt-3">
          <input type="hidden" name="reset" value="1" />
          <button class="ghost" type="submit">
            Back to my usual week
          </button>
        </form>
      ) : null}
    </>,
    { active: "/plan", status: err ? 400 : 200 }
  );
}

export async function changeThisWeek({ env, base, owner, athlete }: any, form: any, today: Day) {
  const plan = await loadPlan(env);
  if (!plan) return redirect(base + "/plan/new");
  const wk = weekOf(plan, today);
  if (!wk) return redirect(base + "/plan");
  const old = daysOfWeek(plan, wk);
  const days: Record<string, any> = {};
  for (let d = 1; d <= 7; d++) {
    const date = addDays(wk.start, d - 1);
    const m = form.get("reset") ? Number(plan.days[d] || 0) : date < today ? Number(old[d] || 0) : Number(form.get("day" + d) || 0);
    if (!Number.isFinite(m) || (m && (m < 30 || m > 360))) return thisWeekPage(base, plan, today, "Pick a time from the list for each day.", form);
    if (m) days[d] = Math.round(m);
  }
  const before = wk.sessions.filter((s) => s.date >= today && s.eventId != null && s.status === "planned");
  rebuildWeek(plan, wk, days, today);
  let aiNote = "";
  if (plan.builder === "ai" && hasCoachAI(env)) aiNote = aiResult(await aiFillPlan(env, plan, today, athlete, { only: wk.n }));
  const keep = new Set(wk.sessions.filter((s) => s.date >= today && s.status === "planned").map((s) => s.date));
  let err = false;
  if (owner) {
    try {
      // Days that no longer have a ride lose their calendar workout; the new rides are sent.
      await removeFutureEvents(owner.cred, { weeks: [{ sessions: before.filter((s) => !keep.has(s.date)) }] } as any, today);
      await syncPlan(owner.cred, plan, today);
    } catch {
      err = true;
    }
  }
  logChanges(plan, [{ date: today, kind: "week", text: wk.days ? "Changed your riding time for this week only; the rest of this week was re-planned." : "This week is back to your usual riding days." }], today);
  await savePlan(env, plan);
  return redirect(`${base}/plan?${err ? "syncerr=1" : "thisweek=1"}${aiNote}`);
}
