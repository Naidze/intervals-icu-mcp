// Athlete profile (/profile): how your best power compares along the curve, sprint to one hour, or on the Running side
// (?s=run) your best times from 400 m to the half marathon, and the button that has the plan train the weak spot. The numbers come live from Intervals.icu in one request; only the choice is
// saved, on the plan (plan.focus, see applyFocus in plan.ts).

import { intervals } from "../intervals/api.js";
import { addDays } from "../util.js";
import { logChanges } from "./adapt.js";
import { withTimeout } from "./timeout.js";
import { Hover } from "./graph.js";
import { ActRow, wattsPage } from "./layout.js";
import { allSessions } from "./planweeks.js";
import { applyFocus, dropFocus, isFocused } from "./plan.js";
import { isRunGoal } from "./methods.js";
import { ABILITY, MARKS, SECS, fitsPlan, focusFor, goalNeeds, riderProfile, type Ability, type Profile } from "./profile.js";
import { PROFILE_DAYS, type AbilityBase, type ProfileBase, type Tone } from "./profilebase.js";
import { DISTANCES, runnerProfile, type RaceTime, type RunAbility, type RunProfile } from "./runprofile.js";
import { fmtPace } from "./sport.js";
import { loadPlan, savePlan, syncPlan } from "./sync.js";
import { workoutById } from "./workouts.js";
import type { Day, Plan } from "../types.js";

const redirect = (to: string) => new Response(null, { status: 303, headers: { location: to } });
const dShort = (d: Day) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const dDay = (d: Day) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** The best power of every ride in the last half year, as a profile. Throws when Intervals.icu doesn't answer. */
export async function loadProfile(owner: any, athlete: any, today: Day, ms = 10000): Promise<Profile | null> {
  const path = `/athlete/0/activity-power-curves?oldest=${addDays(today, -PROFILE_DAYS)}&newest=${today}&type=Ride&secs=${SECS.join(",")}`;
  return riderProfile(await withTimeout(intervals(owner.cred, path), ms, "power"), athlete?.ftp, today, athlete?.sex);
}

/** The best times of every run (treadmill too) in the last half year, as a profile. */
export async function loadRunProfile(owner: any, athlete: any, today: Day, ms = 10000): Promise<RunProfile | null> {
  const path = `/athlete/0/activity-pace-curves?oldest=${addDays(today, -PROFILE_DAYS)}&newest=${today}&type=Run&distances=${DISTANCES.map((d) => d.m).join(",")}`;
  return runnerProfile(await withTimeout(intervals(owner.cred, path), ms, "pace"), athlete?.runPace || athlete?.myPace, today);
}

/** The row on Progress that leads here. */
export const ProfileRow = ({ base, run }: { base: string; run: boolean }) => (
  <ActRow title="Athlete profile" sub={run ? "Your strengths and weak spots, from 400 m to the half marathon." : "Your strengths and weak spots, from sprint to one hour."} button="Open" label="Open your athlete profile" href={`${base}/profile${run ? "?s=run" : ""}`} />
);

// ---- what each sport shows ----

const dist = (m: number) => m / 1000;
const pace = (m: number, secs: number) => `${fmtPace(secs / dist(m))}/km`;
/** "48:20" or "1:52:40". */
const clock = (secs: number) => {
  const s = Math.round(secs), h = Math.floor(s / 3600), two = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`;
};
const watts = (p: { watts: number; wkg: number | null }) => `${p.watts} W${p.wkg ? ` · ${p.wkg.toFixed(1)} W/kg` : ""}`;

interface Dot {
  label: string;
  text: string;
  recent: string | null;
  day: Day;
  tested: boolean;
  rel: number;
}
const rideDots = (p: Profile): Dot[] => p.points.map((q) => ({ ...q, text: watts(q), recent: q.recent ? `${q.recent} W` : null }));
const runDots = (p: RunProfile): Dot[] => p.points.map((q) => ({ ...q, text: `${clock(q.secs)} · ${pace(q.m, q.secs)}`, recent: q.recent ? clock(q.recent) : null }));

// ---- the graph ----

const diff = (rel: number, [more, less]: string[]) => {
  const p = Math.round((rel - 1) * 100);
  return p ? `${Math.abs(p)}% ${p > 0 ? more : less}` : "the same";
};

function Curve({ dots, labels, edge, least, words, aria }: { dots: Dot[]; labels: string[]; edge: number; least: number; words: string[]; aria: string }) {
  const W = 640, H = 290, L = 8, R = 8, T = 30, B = 58;
  const toneOf = (rel: number) => (rel >= 1 + edge ? "strong" : rel <= 1 - edge ? "weak" : "even");
  const tested = dots.filter((x) => x.tested);
  const far = Math.max(least, ...tested.map((x) => Math.abs(x.rel - 1) + edge / 2));
  const top = Math.min(0.5, far);
  // Evenly spaced, not to scale: the eight lengths matter the same.
  const x = (label: string) => L + ((labels.indexOf(label) + 0.5) / labels.length) * (W - L - R);
  const y = (rel: number) => T + (H - T - B) * (0.5 - Math.max(-top, Math.min(top, rel - 1)) / (2 * top));
  const line = tested.map((q, i) => `${i ? "L" : "M"}${x(q.label).toFixed(1)},${y(q.rel).toFixed(1)}`).join("");
  const pts = dots.map((q) => ({
    x: x(q.label) / W,
    t: `${q.label}: ${q.text}`,
    r: [[q.tested ? "Against your average" : "All-out effort", q.tested ? diff(q.rel, words) : "not yet", q.tested ? `pf-${toneOf(q.rel)}` : "pf-untested"], ["Set on", dDay(q.day), "pf-none"], ...(q.recent ? [["Last 6 weeks", q.recent, "pf-none"]] : [])],
  }));
  return (
    <Hover pts={pts}>
      <svg class="graph pfgraph" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={aria}>
        <rect class="pfband" x={L} y={y(1 + edge).toFixed(1)} width={W - L - R} height={(y(1 - edge) - y(1 + edge)).toFixed(1)} rx="6" />
        <line class="gftp" x1={L} x2={W - R} y1={y(1).toFixed(1)} y2={y(1).toFixed(1)} />
        <text class="gx pfside" text-anchor="start" x={L} y={16}>
          Stronger
        </text>
        <text class="gx pfside" text-anchor="start" x={L} y={H - B + 14}>
          Weaker
        </text>
        <path class="ln pfline" d={line} />
        {dots.map((q) => (
          <circle class={`pfdot ${q.tested ? toneOf(q.rel) : "untested"}`} cx={x(q.label).toFixed(1)} cy={(q.tested ? y(q.rel) : y(1)).toFixed(1)} r="8" />
        ))}
        {labels.map((m) => (
          <text class="gx" x={x(m).toFixed(1)} y={H - 6}>
            {m}
          </text>
        ))}
      </svg>
    </Hover>
  );
}

// ---- words ----

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const yours = (about: string) => about.replace(/^(power|pace)/, "your $1");
function headline(p: ProfileBase, run: boolean): { title: string; text: string } {
  const what = run ? "pace" : "power";
  if (!p.ready) return { title: "Not enough hard efforts yet", text: "Your profile needs all-out efforts of different lengths. The ones marked below are still missing." };
  const { strong, weak } = p;
  if (strong && weak) return { title: `Strong in ${lower(strong.name)}, weak in ${lower(weak.name)}`, text: `For your level, ${strong.about} stands out. You can gain the most in ${yours(weak.about)}.` };
  if (weak) return { title: `Weak spot: ${lower(weak.name)}`, text: `You can gain the most in ${yours(weak.about)}.` };
  if (strong) return { title: `Your strength: ${lower(strong.name)}`, text: `The rest of your ${what} is even, with no clear weak spot.` };
  return { title: "An all-rounder", text: `Your ${what} is even from ${run ? "short to long distances" : "sprint to long efforts"}, with no clear weak spot.` };
}
const TONE = { strong: "Strong", even: "Even", weak: "Weak", untested: "Not tested" };

function Row({ a, text }: { a: AbilityBase & { tone: Tone }; text: string }) {
  return (
    <li>
      <div>
        <b>{a.name}</b>
        <span class="pfspan">{a.span}</span>
        <p>{a.tone === "untested" ? `No all-out effort in the last half year. ${a.test}` : a.use}</p>
      </div>
      <div class="pfnum">
        <span class={`pftag ${a.tone}`}>{TONE[a.tone]}</span>
        {text && a.tone !== "untested" ? <small>{text}</small> : null}
      </div>
    </li>
  );
}

const rideText = (a: Ability) => (a.point ? watts(a.point) : "");
const runText = (a: RunAbility) => (a.point ? `${a.point.label} in ${clock(a.point.secs)}` : "");

/** 5 km, 10 km and half marathon times: raced ones and estimates. */
function Races({ list, ready }: { list: RaceTime[]; ready: boolean }) {
  if (!list.length) return null;
  return (
    <>
      <h2>Race times</h2>
      <div class="card">
        <ul class="pfrows">
          {list.map((r) => (
            <li>
              <div>
                <b>{r.name.charAt(0).toUpperCase() + r.name.slice(1)}</b>
                <p>{!r.from ? "Estimate from your threshold pace" : r.from.own ? `Your best, ${dDay(r.from.day)}` : `Estimate from your ${r.from.name} on ${dDay(r.from.day)}`}</p>
              </div>
              <div class="pfnum">
                <b class="pftime">{clock(r.secs)}</b>
                <small>{pace(r.m, r.secs)}</small>
              </div>
            </li>
          ))}
        </ul>
        {ready ? null : <p class="note">These go by the runs you've done so far. If none of them was all out, you can likely run faster.</p>}
      </div>
    </>
  );
}

// ---- the plan ----
// Counted in weeks of load, so with the recovery weeks in between it comes round a little later.

const everyText = (n: number) => (n === 2 ? "Every two or three weeks" : "About once a month");

function Swaps({ base, list, linked }: { base: string; list: { date: Day; from: string; to: string }[]; linked: boolean }) {
  return (
    <ul class="pfswaps">
      {list.map((c) => {
        const to = workoutById(c.to)?.name, from = workoutById(c.from)?.name;
        return (
          <li>
            <span>{dShort(c.date)}</span>
            <div>
              <a href={linked ? `${base}/day/${c.date}` : `${base}/workouts/${c.to}`}>{to}</a>
              <small>instead of {from}</small>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function FocusForm({ base, id, text, button }: { base: string; id: string; text: string; button: string }) {
  return (
    <form method="post" action={`${base}/profile`} class="cardfoot" data-busy={JSON.stringify(["Updating your plan", "Changing the key sessions…", "Updating your Intervals.icu calendar…"])}>
      <input type="hidden" name="focus" value={id} />
      <span>{text}</span>
      <button class={id ? "small" : "ghost small"} type="submit">
        {button}
      </button>
    </form>
  );
}

function PlanCard({ base, plan, p, today, run }: { base: string; plan: Plan | null; p: ProfileBase | null; today: Day; run: boolean }) {
  const one = run ? "run" : "ride";
  if (!plan) {
    if (!p?.weak) return null;
    return (
      <>
        <h2>Work on it</h2>
        <div class="card rowcard">
          <div class="cardfoot">
            <span>With a plan, some of your key {one}s can train this.</span>
            <a class="btn ghost small" href={`${base}/plan/new`}>
              Make a plan
            </a>
          </div>
        </div>
      </>
    );
  }
  if (isRunGoal(plan.goal) !== run) return null; // a plan trains one sport
  const on = plan.focus && ABILITY[plan.focus.id];
  const weak = p?.weak || null;
  if (on) {
    const next = allSessions(plan).filter((s) => isFocused(s) && s.status === "planned" && s.date >= today).slice(0, 3).map((s) => ({ date: s.date, from: s.focus.from, to: s.workoutId }));
    return (
      <>
        <h2>In your plan</h2>
        <div class="card">
          <p class="pflead">
            {everyText(plan.focus!.every)} one key {one} trains {on.about}.
          </p>
          {next.length ? <Swaps base={base} list={next} linked /> : <p class="note">No more of these {one}s are coming up in this plan.</p>}
          {weak && weak.id !== on.id ? <FocusForm base={base} id={weak.id} text={`Your weak spot is now ${weak.about}.`} button="Switch to it" /> : null}
          <FocusForm base={base} id="" text={`The ${one}s from before come back.`} button="Take them out" />
        </div>
      </>
    );
  }
  if (!weak) return null;
  // What it would change, worked out on a copy.
  const copy: Plan = JSON.parse(JSON.stringify(plan));
  copy.focus = focusFor(copy, weak.id, today);
  const list = applyFocus(copy, addDays(today, 1));
  const needed = goalNeeds(plan.goal, weak.id);
  return (
    <>
      <h2>Work on it</h2>
      <div class="card">
        {list.length ? (
          <>
            <p class="pflead">
              {everyText(copy.focus.every)} one key {one} can train {weak.about}. You get no extra hard {one}s.
              {needed ? "" : " Your goal doesn't depend on it much, so it stays a small part of the plan."}
            </p>
            <Swaps base={base} list={list.slice(0, 3)} linked={false} />
            {list.length > 3 ? <p class="note">And {list.length - 3} more later in the plan.</p> : null}
            <FocusForm base={base} id={weak.id} text="You can take them out again here." button="Add to my plan" />
          </>
        ) : (
          <p class="note m-0">The key {one}s left in your plan already train this, or there is no room to change one.</p>
        )}
      </div>
    </>
  );
}

// ---- the page ----

// The switch opens the other sport at the part that was being read: the last one (both sports have these) that starts
// above the bottom of the switch.
const SWITCH_JS = `(function(){var K="wn-profile",bar=document.querySelector(".lswitch"),how=document.querySelector(".pfhow");
function part(i){return document.querySelector([".pflead",".pfrows",".pfhow"][i])}
function top(e){return e.getBoundingClientRect().top}
try{var was=JSON.parse(sessionStorage.getItem(K));sessionStorage.removeItem(K);if(was&&Date.now()-was.t<20000){if(how)how.open=was.open;
var to=part(was.i);if(to)scrollBy({top:top(to)-was.y,behavior:"instant"})}}catch(e){}
bar.querySelectorAll("a").forEach(function(a){a.addEventListener("click",function(e){if(e.metaKey||e.ctrlKey||e.shiftKey)return;
var line=bar.getBoundingClientRect().bottom+12,i=-1;for(var n=0;n<3;n++){var x=part(n);if(x&&top(x)<=line)i=n}
try{sessionStorage.setItem(K,JSON.stringify({t:Date.now(),open:!!how&&how.open,i:i,y:i<0?0:top(part(i))}))}catch(e){}})})})()`;

const FLASH: Record<string, string> = { on: "Your plan now trains your weak spot.", off: "Taken out. Your key sessions are back to what they were." };

export async function profilePage({ base, owner, athlete, url }: any, plan: Plan | null, today: Day) {
  const q = (k: string) => url?.searchParams.get(k);
  // Opens on the plan's sport; without a plan on cycling, unless there's only a threshold pace.
  const run = q("s") ? q("s") === "run" : plan ? isRunGoal(plan.goal) : !athlete?.ftp && !!(athlete?.runPace || athlete?.myPace);
  let ride: Profile | null = null, runner: RunProfile | null = null, failed = false;
  const fail = () => ((failed = true), null);
  if (owner && run) runner = await loadRunProfile(owner, athlete, today).catch(fail);
  else if (owner) ride = await loadProfile(owner, athlete, today).catch(fail);
  const p: ProfileBase | null = runner || ride;
  const head = p && headline(p, run);
  return wattsPage(
    base,
    "Athlete profile",
    <>
      <h1>Athlete profile</h1>
      <div class="lswitch">
        <nav class="wksport" aria-label="Sport">
          <a href={`${base}/profile?s=ride`} aria-current={run ? undefined : "page"}>
            Cycling
          </a>
          <a href={`${base}/profile?s=run`} aria-current={run ? "page" : undefined}>
            Running
          </a>
        </nav>
      </div>
      <p class="sub">Your best {run ? "times" : "power"} of the last six months.</p>
      {FLASH[q("done") || ""] ? <div class="flash ok">{FLASH[q("done")!]}</div> : null}
      {q("syncerr") ? <div class="flash err">Intervals.icu couldn't be reached. Your calendar updates on the next sync.</div> : null}
      {p && p.points.length ? (
        <>
          <div class="card">
            <h2 class="first">{head!.title}</h2>
            <p class="pflead">{head!.text}</p>
            {runner ? (
              <Curve dots={runDots(runner)} labels={DISTANCES.map((d) => d.label)} edge={p.edge} least={0.08} words={["faster", "slower"]} aria="Your best paces against your own average, 400 m to half marathon" />
            ) : (
              <Curve dots={rideDots(ride!)} labels={MARKS.map((m) => m.label)} edge={p.edge} least={0.16} words={["above", "below"]} aria="Your best power against your own average, 5 seconds to 1 hour" />
            )}
            <ul class="legend">
              <li>
                <i class="sw pf-strong"></i>Strong
              </li>
              <li>
                <i class="sw pf-even"></i>Even
              </li>
              <li>
                <i class="sw pf-weak"></i>Weak
              </li>
              {p.points.some((x) => !x.tested) ? (
                <li>
                  <i class="sw pf-untested"></i>Not tested
                </li>
              ) : null}
            </ul>
          </div>
          {runner ? <Races list={runner.races} ready={runner.ready} /> : null}
          <PlanCard base={base} plan={plan} p={p} today={today} run={run} />
          <h2>{run ? "400 m to half marathon" : "Sprint to one hour"}</h2>
          <div class="card">
            <ul class="pfrows">
              {runner ? runner.abilities.map((a) => <Row a={a} text={runText(a)} />) : ride!.abilities.map((a) => <Row a={a} text={rideText(a)} />)}
            </ul>
          </div>
          <details class="card stepsx pfhow">
            <summary>
              <span>How this works</span>
            </summary>
            {ride ? (
              <p class="note">
                Each best is compared with what is typical for a rider with your FTP of {ride.ftp} W, and then with the rest of your own power. So it shows the shape of your power and not how you rank against others. The typical values are approximate.
              </p>
            ) : (
              <>
                <p class="note">
                  Each best is compared with what a runner of your level typically runs over that distance (Daniels and Gilbert's running formula), and then with the rest of your own running. So it shows the shape of your running and not how you rank against others. The typical values are approximate.
                </p>
                <p class="note">Easy runs don't count as tested, and neither does the first part of a longer race. Hills and trails make a run look slower than it was.</p>
              </>
            )}
            <p class="note">A length can also look weak because you haven't gone all out for that long lately. One hard try will tell.</p>
          </details>
        </>
      ) : (
        <>
          <div class="card">
            <p class="note m-0">
              {!owner ? "Connect your Intervals.icu account in Settings to see your profile." : failed ? "Intervals.icu didn't answer. Try again in a minute." : run ? "No runs in the last six months. Your running profile shows up here after a few runs with GPS or on a treadmill." : "No rides with power in the last six months. Your profile shows up here after a few rides with a power meter or smart trainer."}
            </p>
          </div>
          {plan?.focus ? <PlanCard base={base} plan={plan} p={null} today={today} run={run} /> : null}
        </>
      )}
      <script dangerouslySetInnerHTML={{ __html: SWITCH_JS }} />
    </>,
    { active: "/profile" }
  );
}

/** Add the weak spot's rides to the plan, switch to another one, or (focus empty) take them out. */
export async function changeFocus({ env, base, owner }: any, form: any, today: Day) {
  const plan = await loadPlan(env);
  const id = String(form.get("focus") || "");
  if (!plan || (id && !fitsPlan(plan.goal, id))) return redirect(base + "/profile");
  if (!id && !plan.focus) return redirect(base + "/profile");
  const tomorrow = addDays(today, 1); // today's ride stays: it may be under way, or adjusted already
  dropFocus(plan, tomorrow);
  if (id) {
    plan.focus = focusFor(plan, id, today);
    applyFocus(plan, tomorrow);
    delete plan.focusOff;
  } else plan.focusOff = true;
  delete plan.simUndo; // it holds the key sessions from before
  const one = isRunGoal(plan.goal) ? "run" : "ride";
  logChanges(plan, [{ date: today, kind: "week", text: id ? `Some key ${one}s now train your weak spot: ${ABILITY[id].about}.` : `Took the weak-spot ${one}s out; the key ${one}s from before are back.` }], today);
  let err = false;
  if (owner) await syncPlan(owner.cred, plan, today).catch(() => (err = true));
  await savePlan(env, plan);
  return redirect(`${base}/profile?done=${id ? "on" : "off"}${err ? "&syncerr=1" : ""}`);
}

/** A new plan trains the weak spot from the start when the goal needs it. Nothing changes when the data can't be read. */
export async function focusNewPlan(plan: Plan, owner: any, athlete: any, today: Day, old: Plan | null) {
  if (old?.focusOff) return void (plan.focusOff = true);
  const p: ProfileBase | null = await (isRunGoal(plan.goal) ? loadRunProfile : loadProfile)(owner, athlete, today, 6000).catch(() => null);
  if (!p?.weak || !goalNeeds(plan.goal, p.weak.id)) return;
  plan.focus = focusFor(plan, p.weak.id, today);
  if (!applyFocus(plan, today).length) delete plan.focus;
}
