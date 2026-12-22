// Rider profile (/profile): how the rider's best power compares along the curve, sprint to one hour, and the button
// that has the plan train the weak spot. The numbers come live from Intervals.icu in one request; only the choice is
// saved, on the plan (plan.focus, see applyFocus in plan.ts).

import { intervals } from "../intervals/api.js";
import { addDays } from "../util.js";
import { logChanges } from "./adapt.js";
import { withTimeout } from "./gemini.js";
import { Hover } from "./graph.js";
import { trainPage } from "./layout.js";
import { allSessions, applyFocus, dropFocus, isFocused, isRunGoal } from "./plan.js";
import { ABILITY, MARKS, PROFILE_DAYS, SECS, focusFor, goalNeeds, riderProfile, type Ability, type AbilityId, type Profile } from "./profile.js";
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

/** The row on Progress that leads here. */
export const ProfileRow = ({ base }: { base: string }) => (
  <div class="card rowcard yrrow">
    <div class="cardfoot">
      <span>
        <b>Rider profile</b> Your strengths and weak spots, from sprint to one hour.
      </span>
      <a class="btn ghost small" href={`${base}/profile`}>
        Open
      </a>
    </div>
  </div>
);

// ---- the graph ----

const pct = (rel: number) => Math.round((rel - 1) * 100);
const diff = (rel: number) => {
  const p = pct(rel);
  return p ? `${Math.abs(p)}% ${p > 0 ? "above" : "below"}` : "the same";
};
const toneOf = (rel: number) => (rel >= 1.06 ? "strong" : rel <= 0.94 ? "weak" : "even");

function Curve({ p }: { p: Profile }) {
  const W = 640, H = 290, L = 8, R = 8, T = 30, B = 58;
  const tested = p.points.filter((x) => x.tested);
  const far = Math.max(0.16, ...tested.map((x) => Math.abs(x.rel - 1) + 0.03));
  const top = Math.min(0.5, far);
  // Evenly spaced, not to scale: the eight durations matter the same.
  const x = (secs: number) => L + ((MARKS.findIndex((m) => m.secs === secs) + 0.5) / MARKS.length) * (W - L - R);
  const y = (rel: number) => T + (H - T - B) * (0.5 - Math.max(-top, Math.min(top, rel - 1)) / (2 * top));
  const line = tested.map((q, i) => `${i ? "L" : "M"}${x(q.secs).toFixed(1)},${y(q.rel).toFixed(1)}`).join("");
  const pts = p.points.map((q) => ({
    x: x(q.secs) / W,
    t: `${q.label}: ${q.watts} W${q.wkg ? ` · ${q.wkg.toFixed(1)} W/kg` : ""}`,
    r: [[q.tested ? "Against your average" : "All-out effort", q.tested ? diff(q.rel) : "not yet", q.tested ? `pf-${toneOf(q.rel)}` : "pf-untested"], ["Set on", dDay(q.day), "pf-none"], ...(q.recent ? [["Last 6 weeks", `${q.recent} W`, "pf-none"]] : [])],
  }));
  return (
    <Hover pts={pts}>
      <svg class="graph pfgraph" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Your best power against your own average, 5 seconds to 1 hour">
        <rect class="pfband" x={L} y={y(1.06).toFixed(1)} width={W - L - R} height={(y(0.94) - y(1.06)).toFixed(1)} rx="6" />
        <line class="gftp" x1={L} x2={W - R} y1={y(1).toFixed(1)} y2={y(1).toFixed(1)} />
        <text class="gx pfside" text-anchor="start" x={L} y={16}>
          Stronger
        </text>
        <text class="gx pfside" text-anchor="start" x={L} y={H - B + 14}>
          Weaker
        </text>
        <path class="ln pfline" d={line} />
        {p.points.map((q) => (
          <circle class={`pfdot ${q.tested ? toneOf(q.rel) : "untested"}`} cx={x(q.secs).toFixed(1)} cy={(q.tested ? y(q.rel) : y(1)).toFixed(1)} r="8" />
        ))}
        {MARKS.map((m) => (
          <text class="gx" x={x(m.secs).toFixed(1)} y={H - 6}>
            {m.label}
          </text>
        ))}
      </svg>
    </Hover>
  );
}

// ---- words ----

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
function headline(p: Profile): { title: string; text: string } {
  if (!p.ready) return { title: "Not enough hard efforts yet", text: "Your profile needs all-out efforts of different lengths. The ones marked below are still missing." };
  const { strong, weak } = p;
  if (strong && weak) return { title: `Strong in ${lower(strong.name)}, weak in ${lower(weak.name)}`, text: `For your level, ${strong.about} stands out. You can gain the most in ${weak.about.replace(/^power/, "your power")}.` };
  if (weak) return { title: `Weak spot: ${lower(weak.name)}`, text: `You can gain the most in ${weak.about.replace(/^power/, "your power")}.` };
  if (strong) return { title: `Your strength: ${lower(strong.name)}`, text: "The rest of your power is even, with no clear weak spot." };
  return { title: "An all-rounder", text: "Your power is even from sprint to long efforts, with no clear weak spot." };
}
const TONE = { strong: "Strong", even: "Even", weak: "Weak", untested: "Not tested" };

function Row({ a }: { a: Ability }) {
  return (
    <li>
      <div>
        <b>{a.name}</b>
        <span class="pfspan">{a.span}</span>
        <p>{a.tone === "untested" ? `No all-out effort in the last half year. ${a.test}` : a.use}</p>
      </div>
      <div class="pfnum">
        <span class={`pftag ${a.tone}`}>{TONE[a.tone]}</span>
        {a.point && a.tone !== "untested" ? (
          <small>
            {a.point.watts} W{a.point.wkg ? ` · ${a.point.wkg.toFixed(1)} W/kg` : ""}
          </small>
        ) : null}
      </div>
    </li>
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
    <form method="post" action={`${base}/profile`} class="cardfoot" data-busy={JSON.stringify(["Updating your plan", "Changing the key rides…", "Updating your Intervals.icu calendar…"])}>
      <input type="hidden" name="focus" value={id} />
      <span>{text}</span>
      <button class={id ? "small" : "ghost small"} type="submit">
        {button}
      </button>
    </form>
  );
}

function PlanCard({ base, plan, p, today }: { base: string; plan: Plan | null; p: Profile | null; today: Day }) {
  if (!plan) {
    if (!p?.weak) return null;
    return (
      <>
        <h2>Work on it</h2>
        <div class="card rowcard">
          <div class="cardfoot">
            <span>With a plan, some of your key rides can train this.</span>
            <a class="btn ghost small" href={`${base}/plan/new`}>
              Make a plan
            </a>
          </div>
        </div>
      </>
    );
  }
  if (isRunGoal(plan.goal)) return null;
  const on = plan.focus && ABILITY[plan.focus.id];
  const weak = p?.weak || null;
  if (on) {
    const next = allSessions(plan).filter((s) => isFocused(s) && s.status === "planned" && s.date >= today).slice(0, 3).map((s) => ({ date: s.date, from: s.focus.from, to: s.workoutId }));
    return (
      <>
        <h2>In your plan</h2>
        <div class="card">
          <p class="pflead">
            {everyText(plan.focus!.every)} one key ride trains {on.about}.
          </p>
          {next.length ? <Swaps base={base} list={next} linked /> : <p class="note">No more of these rides are coming up in this plan.</p>}
          {weak && weak.id !== on.id ? <FocusForm base={base} id={weak.id} text={`Your weak spot is now ${weak.about}.`} button="Switch to it" /> : null}
          <FocusForm base={base} id="" text="The rides from before come back." button="Take them out" />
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
              {everyText(copy.focus.every)} one key ride can train {weak.about}. You get no extra hard rides.
              {needed ? "" : " Your goal doesn't depend on it much, so it stays a small part of the plan."}
            </p>
            <Swaps base={base} list={list.slice(0, 3)} linked={false} />
            {list.length > 3 ? <p class="note">And {list.length - 3} more later in the plan.</p> : null}
            <FocusForm base={base} id={weak.id} text="You can take them out again here." button="Add to my plan" />
          </>
        ) : (
          <p class="note m-0">The key rides left in your plan already train this, or there is no room to change one.</p>
        )}
      </div>
    </>
  );
}

// ---- the page ----

const FLASH: Record<string, string> = { on: "Your plan now trains your weak spot.", off: "Taken out. Your key rides are back to what they were." };

export async function profilePage({ base, owner, athlete, url }: any, plan: Plan | null, today: Day) {
  let p: Profile | null = null, failed = false;
  if (owner) p = await loadProfile(owner, athlete, today).catch(() => ((failed = true), null));
  const q = (k: string) => url?.searchParams.get(k);
  const head = p && headline(p);
  return trainPage(
    base,
    "Rider profile",
    <>
      <h1>Rider profile</h1>
      <p class="sub">Your best power of the last six months.</p>
      {FLASH[q("done") || ""] ? <div class="flash ok">{FLASH[q("done")!]}</div> : null}
      {q("syncerr") ? <div class="flash err">Intervals.icu couldn't be reached. Your calendar updates on the next sync.</div> : null}
      {p && p.points.length ? (
        <>
          <div class="card">
            <h2 class="first">{head!.title}</h2>
            <p class="pflead">{head!.text}</p>
            <Curve p={p} />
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
          <PlanCard base={base} plan={plan} p={p} today={today} />
          <h2>Sprint to one hour</h2>
          <div class="card">
            <ul class="pfrows">
              {p.abilities.map((a) => (
                <Row a={a} />
              ))}
            </ul>
          </div>
          <details class="card stepsx pfhow">
            <summary>
              <span>How this works</span>
            </summary>
            <p class="note">
              Each best is compared with what is typical for a rider with your FTP of {p.ftp} W, and then with the rest of your own power. So it shows the shape of your power and not how you rank against others. The typical values are approximate.
            </p>
            <p class="note">A length can also look weak because you haven't gone all out for that long lately. One hard try will tell.</p>
          </details>
        </>
      ) : (
        <>
          <div class="card">
            <p class="note m-0">
              {!owner ? "Connect your Intervals.icu account in Settings to see your profile." : failed ? "Intervals.icu didn't answer. Try again in a minute." : "No rides with power in the last six months. Your profile shows up here after a few rides with a power meter or smart trainer."}
            </p>
          </div>
          {plan?.focus ? <PlanCard base={base} plan={plan} p={null} today={today} /> : null}
        </>
      )}
    </>,
    { active: "/profile" }
  );
}

/** Add the weak spot's rides to the plan, switch to another one, or (focus empty) take them out. */
export async function changeFocus({ env, base, owner }: any, form: any, today: Day) {
  const plan = await loadPlan(env);
  const id = String(form.get("focus") || "");
  if (!plan || isRunGoal(plan.goal) || (id && !ABILITY[id])) return redirect(base + "/profile");
  if (!id && !plan.focus) return redirect(base + "/profile");
  const tomorrow = addDays(today, 1); // today's ride stays: it may be under way, or adjusted already
  dropFocus(plan, tomorrow);
  if (id) {
    plan.focus = focusFor(plan, id as AbilityId, today);
    applyFocus(plan, tomorrow);
    delete plan.focusOff;
  } else plan.focusOff = true;
  delete plan.simUndo; // it holds the key rides from before
  logChanges(plan, [{ date: today, kind: "week", text: id ? `Some key rides now train your weak spot: ${ABILITY[id].about}.` : "Took the weak-spot rides out; the key rides from before are back." }], today);
  let err = false;
  if (owner) await syncPlan(owner.cred, plan, today).catch(() => (err = true));
  await savePlan(env, plan);
  return redirect(`${base}/profile?done=${id ? "on" : "off"}${err ? "&syncerr=1" : ""}`);
}

/** A new plan trains the weak spot from the start when the goal needs it. Nothing changes when the data can't be read. */
export async function focusNewPlan(plan: Plan, owner: any, athlete: any, today: Day, old: Plan | null) {
  if (isRunGoal(plan.goal)) return;
  if (old?.focusOff) return void (plan.focusOff = true);
  const p = await loadProfile(owner, athlete, today, 6000).catch(() => null);
  if (!p?.weak || !goalNeeds(plan.goal, p.weak.id)) return;
  plan.focus = focusFor(plan, p.weak.id, today);
  if (!applyFocus(plan, today).length) delete plan.focus;
}
