// The season simulator page (/plan/whatif): pick a change, see fitness and form on race day move, then apply it.
// The page is a plain link/GET form, so it works without JavaScript; SIM_JS swaps the results in without a reload.

import { dayLabel } from "./days.js";
import { addDays } from "../util.js";
import { hasCoachAI } from "./ai.js";
import { logChanges } from "./adapt.js";
import { Hover, longDur } from "./graph.js";
import { wattsPage } from "./layout.js";
import { WEEKDAYS, goalName } from "./plan.js";
import { isRunGoal } from "./methods.js";
import { formWord } from "./planpages.js";
import {
  ADD_MINS, HOURS, HOUR_WEEKS, OFF_DAYS, UNDO_DAYS, canUndo, cancelTimeOff, commitWhatIf, freeDows, isTimeOff, offDays, parseWhatIf, signed, simulate, skipRange, undoWhatIf, usualHours, verdict, whatIfName, worthApplying,
  type FitPoint, type Simulation, type WhatIf,
} from "./season.js";
import { loadPlan, savePlan, syncPlan } from "./sync.js";
import type { Day, Plan } from "../types.js";

const arrive = (f: number) => (f < 5 && f >= -10 ? "neither fresh nor tired" : formWord(f));
const redirect = (to: string) => new Response(null, { status: 303, headers: { location: to } });
const dShort = (d: Day) => dayLabel(d, { day: "numeric", month: "short" });
const r1 = (n: number) => Math.round(n * 10) / 10;
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

// Fitness from today to the goal: the plan as it is (dashed) and with the change, the changed days shaded.
function SeasonChart({ sim, plan }: { sim: Simulation; plan: Plan }) {
  const W = 640, H = 270, L = 34, R = 12, T = 34, B = 30;
  const { base, next, wi } = sim;
  const n = base.length - 1;
  const vals = [...base, ...next].map((p) => p.ctl);
  let lo = Math.floor(Math.min(...vals) / 5) * 5, hi = Math.ceil(Math.max(...vals) / 5) * 5;
  while (hi - lo < 15) (hi - lo) % 10 || lo < 5 ? (hi += 5) : (lo -= 5);
  const step = hi - lo <= 20 ? 5 : hi - lo <= 45 ? 10 : 20;
  const x = (i: number) => L + (i / n) * (W - L - R);
  const y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const at = (d: Day) => base.findIndex((p) => p.d === d);
  const line = (ps: FitPoint[]) => ps.map((p, i) => `${r1(x(i))},${r1(y(p.ctl))}`).join(" ");
  const grid: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) grid.push(v);
  // The shaded days: time off, or the weeks with other hours.
  let band: { a: number; b: number; label: string } | null = null;
  if (wi.kind === "off") {
    const a = at(wi.from), b = at(addDays(wi.to, 1));
    band = { a, b: b < 0 ? n : b, label: `${plural(offDays(wi), "day")} off` };
  } else if (wi.kind === "hours" && wi.weeks && sim.weeks.length) {
    const a = Math.max(0, at(sim.weeks[0].w.start)), b = at(addDays(sim.weeks[sim.weeks.length - 1].w.start, 7));
    band = { a, b: b < 0 ? n : b, label: `${wi.hours} h a week` };
  }
  const mid = band ? (x(band.a) + x(band.b)) / 2 : 0;
  const side = mid < 90 ? "start" : mid > W - 90 ? "end" : "middle";
  const f = (p: FitPoint) => Math.round(p.ctl);
  const form = (p: FitPoint) => signed(Math.round(p.ctl - p.atl));
  const hov = base.map((p, i) => ({
    x: x(i) / W,
    t: dayLabel(p.d),
    r: [["With your change", `${f(next[i])}, form ${form(next[i])}`, "l-sim"], ["Plan as it is", `${f(p)}, form ${form(p)}`, "l-base"]],
  }));
  return (
    <>
      <Hover pts={hov}>
        <svg class="graph simgraph" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Fitness from today to ${dShort(plan.goal.date!)}: ${f(base[n])} with the plan as it is, ${f(next[n])} with your change`}>
          {band ? <rect class="simband" x={r1(x(band.a))} y={T - 6} width={r1(Math.max(4, x(band.b) - x(band.a)))} height={H - T - B + 6} rx="4" /> : null}
          {grid.map((v) => (
            <>
              <line class="gbase" x1={L} x2={W - R} y1={r1(y(v))} y2={r1(y(v))} />
              <text class="gy" x={L - 6} y={r1(y(v) + 4)}>
                {v}
              </text>
            </>
          ))}
          {band ? (
            <text class="simbl" text-anchor={side} x={r1(side === "start" ? Math.max(L, x(band.a)) : side === "end" ? Math.min(W - R, x(band.b)) : mid)} y={T - 14}>
              {band.label}
            </text>
          ) : null}
          <polyline class="ln l-base" points={line(base)} />
          <polyline class="ln l-sim" points={line(next)} />
          <circle class="simend b" cx={r1(x(n))} cy={r1(y(base[n].ctl))} r="5" />
          <circle class="simend" cx={r1(x(n))} cy={r1(y(next[n].ctl))} r="6.5" />
          <text class="gx" text-anchor="start" x={L} y={H - 6}>
            Today
          </text>
          <text class="gx" text-anchor="end" x={W - R} y={H - 6}>
            {dShort(plan.goal.date!)}
          </text>
        </svg>
      </Hover>
      <ul class="legend">
        <li>
          <i class="sw l-sim"></i>With your change
        </li>
        <li>
          <i class="sw l-base"></i>Plan as it is
        </li>
      </ul>
    </>
  );
}

const Select = ({ name, label, value, options }: { name: string; label: string; value: number; options: [number, string][] }) => (
  <div>
    <label for={`sim-${name}`}>{label}</label>
    <select id={`sim-${name}`} name={name}>
      {options.map(([v, t]) => (
        <option value={v} selected={v === value}>
          {t}
        </option>
      ))}
    </select>
  </div>
);

// The chips and, under them, the picked change's own fields.
function Controls({ base, plan, wi, today }: { base: string; plan: Plan; wi: WhatIf; today: Day }) {
  const on = wi.kind === "off" && wi.skip ? "skip" : wi.kind;
  const ride = isRunGoal(plan.goal) ? "run" : "ride";
  const chips: [string, string][] = [
    ["off", "I take time off"],
    ["skip", skipRange(plan, today).next ? "I skip next week" : "I skip this week"],
    ["add", `I add a ${ride} a week`],
    ["hours", "My hours change"],
  ];
  const free = freeDows(plan);
  const now = usualHours(plan);
  return (
    <div id="sim-ctl">
      <nav class="simchips" aria-label="What if">
        {chips.map(([k, t]) => (
          <a href={`${base}/plan/whatif?do=${k}`} class={k === on ? "on" : undefined} aria-current={k === on ? "true" : undefined}>
            {t}
          </a>
        ))}
      </nav>
      <form method="get" action={`${base}/plan/whatif`} id="simf">
        <input type="hidden" name="do" value={on} />
        {on === "skip" && wi.kind === "off" ? (
          <p class="note m-0">
            {wi.from === wi.to ? dayLabel(wi.from) : `${dayLabel(wi.from)} to ${dayLabel(wi.to)}`}, no {ride}s.
          </p>
        ) : wi.kind === "off" ? (
          <div class="simrow2">
            <div>
              <label for="sim-from">First day off</label>
              <input id="sim-from" type="date" name="from" value={wi.from} min={today} max={addDays(plan.goal.date!, -1)} />
            </div>
            <Select name="days" label="How long" value={OFF_DAYS.find((d) => d >= offDays(wi)) || 21} options={OFF_DAYS.map((d) => [d, `${d} days`])} />
          </div>
        ) : wi.kind === "add" && wi.dow ? (
          <div class="simrow2">
            <Select name="dow" label="On" value={wi.dow} options={free.map((d) => [d, WEEKDAYS[d - 1] + ((plan.strength || []).includes(d) ? " (strength)" : "")])} />
            <Select name="mins" label="Up to" value={wi.mins} options={ADD_MINS.map((m) => [m, longDur(m * 60)])} />
          </div>
        ) : wi.kind === "add" ? (
          <p class="note m-0">You already {ride} every day of the week.</p>
        ) : wi.kind === "hours" ? (
          <>
            <div class="simrow2">
              <Select name="hours" label="Hours a week" value={wi.hours} options={HOURS.map((h) => [h, `${h} hours`])} />
              <Select name="weeks" label="For" value={wi.weeks} options={HOUR_WEEKS.map((w) => [w, w ? `${w} weeks` : plan.goal.type === "event" ? "Until race day" : "The whole plan"])} />
            </div>
            <p class="note mb-0">Your usual week has room for {longDur(now * 3600)}.</p>
          </>
        ) : null}
        <noscript>
          <button class="ghost small mt-3" type="submit">
            Show
          </button>
        </noscript>
      </form>
    </div>
  );
}

function Result({ base, plan, sim, today, ai }: { base: string; plan: Plan; sim: Simulation; today: Day; ai: boolean }) {
  const { wi } = sim;
  const run = isRunGoal(plan.goal), event = plan.goal.type === "event";
  const a = sim.base[sim.base.length - 1], b = sim.next[sim.next.length - 1];
  const move = (x: string, y: string) => (x === y ? x : `${x} → ${y}`);
  const form = (p: FitPoint) => signed(Math.round(p.ctl - p.atl));
  const fields: Record<string, string | number> =
    wi.kind === "off" ? (wi.skip ? { do: "skip" } : { do: "off", from: wi.from, days: OFF_DAYS.find((d) => d >= offDays(wi)) || 21 }) : wi.kind === "add" ? { do: "add", dow: wi.dow, mins: wi.mins } : { do: "hours", hours: wi.hours, weeks: wi.weeks };
  return (
    <div id="sim-res">
      <div class="card">
        <p class="tag">{event ? "On race day" : "At the end of the plan"}</p>
        <div class="stats simstats">
          <div>
            <b>{move(String(Math.round(a.ctl)), String(Math.round(b.ctl)))}</b>
            <span>Fitness</span>
          </div>
          <div>
            <b>{move(form(a), form(b))}</b>
            <span>Form</span>
          </div>
          <div>
            <b>{move(String(sim.keys[0]), String(sim.keys[1]))}</b>
            <span>Key {run ? "runs" : "rides"}</span>
          </div>
        </div>
        <p class="simsay">
          {wi.kind === "off" && !sim.weeks.length && isTimeOff(plan, wi.from) && isTimeOff(plan, wi.to) ? "You already have those days off." : verdict(sim, today)}
          {event && sim.weeks.length ? ` You arrive ${arrive(b.ctl - b.atl)}.` : ""}
        </p>
        {sim.weeks.length ? (
          <details class="stepsx">
            <summary>
              <span>What changes in the plan</span>
              <em>{plural(sim.weeks.length, "week")}</em>
            </summary>
            <ul class="simweeks">
              {sim.weeks.map(({ w, before, after }) => (
                <li>
                  <b>Week {w.n}</b>
                  <span class="d">{dShort(w.start)}</span>
                  <span>
                    {before.rides === after.rides ? plural(after.rides, run ? "run" : "ride") : `${before.rides} → ${plural(after.rides, run ? "run" : "ride")}`}
                  </span>
                  <span class="r">
                    {longDur(before.time)} → {after.time ? longDur(after.time) : "0"}
                  </span>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </div>
      {worthApplying(sim) ? (
        <div class="card rowcard">
          <form method="post" action={`${base}/plan/whatif`} class="cardfoot" data-busy={JSON.stringify(["Updating your plan", "Fitting the weeks around your change…", "Updating your Intervals.icu calendar…"])}>
            {Object.entries(fields).map(([k, v]) => (
              <input type="hidden" name={k} value={String(v)} />
            ))}
            <span>
              <b>Use this version</b>
              The weeks that change are planned again by the training rules{ai && plan.builder === "ai" ? ", not the AI coach" : ""}. You can undo it for {UNDO_DAYS} days.
            </span>
            <button type="submit" class="small">
              Apply
            </button>
          </form>
        </div>
      ) : null}
    </div>
  );
}

// Time off still to come and the last change that can be undone.
function Applied({ base, plan, today }: { base: string; plan: Plan; today: Day }) {
  const undo = canUndo(plan, today);
  const off = (plan.timeOff || []).filter((o) => o.to >= today);
  if (!undo && !off.length) return null;
  return (
    <>
      <h2>On your plan now</h2>
      <div class="card simon">
        {off.map((o) => (
          <form method="post" action={`${base}/plan/whatif`} class="cardfoot">
            <input type="hidden" name="cancel" value={o.from} />
            <span>
              <b>Time off</b>
              {o.from === o.to ? dayLabel(o.from) : `${dayLabel(o.from)} to ${dayLabel(o.to)}`}
            </span>
            <button class="ghost small" type="submit">
              Cancel
            </button>
          </form>
        ))}
        {undo ? (
          <form method="post" action={`${base}/plan/whatif`} class="cardfoot">
            <input type="hidden" name="undo" value="1" />
            <span>
              <b>Last change: {plan.simUndo.name}</b>
              Undo puts the coming days back as they were on {dShort(plan.simUndo.at)}, before it.
            </span>
            <button class="ghost small" type="submit">
              Undo
            </button>
          </form>
        ) : null}
      </div>
    </>
  );
}

// Chips and fields load the new result in the background and swap it in, so the page doesn't jump. The fields
// themselves are only swapped by a chip: replacing a date field while its picker is open would close it on iPhone.
const SIM_JS = `(function(){var n=0,res=document.getElementById('sim');if(!window.fetch||!window.DOMParser)return;
function go(url,ctl){var k=++n;res.classList.add('wait');fetch(url,{credentials:'same-origin'}).then(function(r){if(!r.ok||r.redirected)throw 0;return r.text();}).then(function(t){if(k!==n)return;
var d=new DOMParser().parseFromString(t,'text/html');['sim-chart','sim-res'].concat(ctl?['sim-ctl']:[]).forEach(function(id){var a=document.getElementById(id),b=d.getElementById(id);if(!b)throw 0;a.replaceWith(document.adoptNode(b));});
history.replaceState(null,'',url);res.classList.remove('wait');if(window.wnHover)window.wnHover();}).catch(function(){if(k===n)location.href=url;});}
res.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('.simchips a');if(!a||e.metaKey||e.ctrlKey||e.shiftKey)return;e.preventDefault();go(a.href,true);});
res.addEventListener('change',function(e){var f=e.target.form;if(!f||f.id!=='simf'||!e.target.value)return;go(f.action+'?'+new URLSearchParams(new FormData(f)),false);});
res.addEventListener('submit',function(e){if(e.target.id==='simf'){e.preventDefault();go(e.target.action+'?'+new URLSearchParams(new FormData(e.target)),false);}});})();`;

export function whatIfPage({ base, url, env }: any, plan: Plan, today: Day) {
  const wi = parseWhatIf(url.searchParams, plan, today);
  const sim = simulate(plan, wi, today);
  const event = plan.goal.type === "event";
  return wattsPage(
    base,
    "What if",
    <>
      <a class="back" href={`${base}/plan`}>
        ← Plan
      </a>
      <h1>Your season ahead</h1>
      <p class="sub">Try a change and see {event ? "race day" : "your fitness"} move. Nothing is saved until you apply it.</p>
      {url.searchParams.get("err") ? <div class="flash err">That change couldn't be made any more. Here's the plan as it is now.</div> : null}
      {sim ? (
        <div id="sim">
          <div class="card" id="sim-chart">
            <div class="ghead">
              <h2>Fitness to {event ? "race day" : "the end of the plan"}</h2>
              <span>{goalName(plan.goal)}</span>
            </div>
            <SeasonChart sim={sim} plan={plan} />
          </div>
          <h2>What if…</h2>
          <Controls base={base} plan={plan} wi={wi} today={today} />
          <Result base={base} plan={plan} sim={sim} today={today} ai={hasCoachAI(env)} />
          <script dangerouslySetInnerHTML={{ __html: SIM_JS }} />
        </div>
      ) : (
        <div class="card">
          <p class="note m-0">
            The simulator starts from your fitness today, which hasn't come in from Intervals.icu yet. Open <a href={`${base}/`}>Today</a> first, then come back.
          </p>
        </div>
      )}
      <Applied base={base} plan={plan} today={today} />
      {sim ? <p class="note">Counts the plan's {isRunGoal(plan.goal) ? "runs" : "rides"} only, ridden as planned. Strength, commutes and extra rides add some fitness on top.</p> : null}
    </>,
    { active: "/plan" }
  );
}

// Apply, undo, or cancel time off.
export async function changeWhatIf({ env, base, owner }: any, form: any, today: Day) {
  const plan = await loadPlan(env);
  if (!plan) return redirect(base + "/plan/new");
  if (today >= plan.goal.date!) return redirect(base + "/plan");
  let to = "applied=1", text = "";
  if (form.get("undo")) {
    const name = undoWhatIf(plan, today);
    if (!name) return redirect(`${base}/plan/whatif?err=1`);
    text = `Undid "${name}": the coming days are back as they were.`;
    to = "undone=1";
  } else if (form.get("cancel")) {
    const o = cancelTimeOff(plan, String(form.get("cancel")), today);
    if (!o) return redirect(`${base}/plan/whatif?err=1`);
    text = `Cancelled your time off from ${o.from} to ${o.to}; those days are planned again.`;
    to = "offgone=1";
  } else {
    const wi = parseWhatIf(form, plan, today);
    const sim = simulate(plan, wi, today);
    if (!sim || !worthApplying(sim)) return redirect(`${base}/plan/whatif?err=1`);
    const name = whatIfName(wi, plan, dShort);
    commitWhatIf(plan, wi, today, name);
    text = wi.kind === "off" ? `Time off from ${wi.from} to ${wi.to}; the weeks around it were planned again.` : `${name}; the weeks from then on were planned again.`;
  }
  logChanges(plan, [{ date: today, kind: "week", text }], today);
  let err = false;
  if (owner) await syncPlan(owner.cred, plan, today).catch(() => (err = true));
  await savePlan(env, plan);
  return redirect(`${base}/plan?${to}${err ? "&syncerr=1" : ""}`);
}
