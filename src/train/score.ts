// Workout score: 0.0 to 10.0 for how closely a ride followed its planned workout.
//
// Three parts:
//  - Execution (70%): each planned step is compared with the power you rode in it. Hard steps (80% FTP and up)
//    are looked for near where the plan put them, allowing for a late start or a stop on the way (outdoor rides
//    drift), and count three times as much as easy ones. Steps of 2 minutes and longer use a normalised power
//    (30 s rolling, 4th-power mean), so coasting outdoors isn't held against an endurance ride; shorter ones use
//    the plain average. On target is within ±5% (sprints: at least 85%), and the score falls to 0 at ±25%. Easy
//    steps only lose points for riding well above (or far below) them.
//  - Duration (15%): moving time against the planned time; short rides lose points, long ones only from +30%.
//  - Load (15%): training load against the planned load.
// Without a power stream the score rests on duration and load.

import { teFor, teLine } from "./garminready.js";
import { flatten } from "./workouts.js";
import { hrGraph } from "./graph.js";
import { sessionsOn } from "./adapt.js";
import { fmtPace } from "./sport.js";
import type { Day, Plan, Workout } from "../types.js";

const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const segTarget = (seg) => (seg.p != null ? seg.p : (seg.from + seg.to) / 2);

// Power per second from a stream (with an optional time stream; gaps count as 0 W).
export function perSecond(watts, time) {
  if (!Array.isArray(watts) || !watts.length) return null;
  if (!Array.isArray(time) || time.length !== watts.length) return watts.map((w) => (Number.isFinite(w) ? w : 0));
  const t0 = time[0] || 0;
  const out = new Array(Math.max(1, Math.round(time[time.length - 1] - t0) + 1)).fill(0);
  for (let i = 0; i < watts.length; i++) {
    const k = Math.round(time[i] - t0);
    if (k >= 0 && k < out.length) out[k] = Number.isFinite(watts[i]) ? watts[i] : 0;
  }
  return out;
}

// Power of the window [a, a+len): plain mean for short windows, normalised for 2 min and longer.
function windowPower(cum, cum4, roll, a, len) {
  if (len < 120) return (cum[a + len] - cum[a]) / len;
  const from = a + 29, to = a + len; // rolling 30 s values that lie inside the window
  if (to <= from) return (cum[a + len] - cum[a]) / len;
  return Math.pow((cum4[to] - cum4[from]) / (to - from), 0.25);
}

function prep(p) {
  const n = p.length;
  const cum = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) cum[i + 1] = cum[i] + p[i];
  const roll = new Float64Array(n);
  for (let i = 0; i < n; i++) roll[i] = i >= 29 ? (cum[i + 1] - cum[i - 29]) / 30 : (cum[i + 1] - cum[0]) / (i + 1);
  const cum4 = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) cum4[i + 1] = cum4[i] + roll[i] ** 4;
  return { cum, cum4, roll, n };
}

function stepScore(r, pct) {
  if (pct >= 150) return clamp((r - 0.6) / 0.25); // sprints: 85% of the target or more is a full sprint
  if (pct >= 80) {
    const off = Math.abs(r - 1);
    return off <= 0.05 ? 1 : clamp(1 - (off - 0.05) / 0.2);
  }
  // easy: fine from 70% to 115% of the target; 0 at 140% or at 40%
  if (r > 1.15) return clamp(1 - (r - 1.15) / 0.25);
  if (r < 0.7) return clamp((r - 0.4) / 0.3);
  return 1;
}

// Follow the plan through the ride. Returns per-step results { label, pct, target, power, score, work }.
export function matchSteps(steps, power, ftp) {
  const segs = flatten(steps).filter((s) => s.d > 0);
  const P = prep(power);
  const out = [];
  let planT = 0, drift = 0, cursor = 0;
  for (const seg of segs) {
    const len = Math.round(seg.d);
    const pct = segTarget(seg);
    const work = pct >= 80;
    const expected = planT + drift;
    planT += len;
    if (P.n < len) break;
    let start = clamp(Math.round(expected), 0, P.n - len);
    if (work) {
      // Look for the effort near where it should be: from a little before to a few minutes after.
      const lo = Math.max(cursor, Math.round(expected) - 90);
      const hi = Math.min(P.n - len, Math.round(expected) + Math.max(300, Math.round(planT * 0.25)));
      if (lo <= hi) {
        // The window closest to the plan's timing among those that hit the target, so one rep doesn't slide
        // into the next.
        const stepBy = len >= 600 ? 5 : 1;
        const vals = [];
        for (let a = lo; a <= hi; a += stepBy) vals.push([a, windowPower(P.cum, P.cum4, P.roll, a, len)]);
        const exp = Math.round(expected);
        const hit = vals.filter(([, w]) => w >= (pct / 100) * ftp * 0.97);
        const near = (v) => v[1] * (1 - 0.0003 * Math.abs(v[0] - exp)); // otherwise: strong and near the plan's timing
        start = hit.length
          ? hit.reduce((m, v) => (Math.abs(v[0] - exp) < Math.abs(m[0] - exp) ? v : m))[0]
          : vals.reduce((m, v) => (near(v) > near(m) ? v : m))[0];
      }
      drift = start - (planT - len);
    } else start = Math.max(start, Math.min(cursor, P.n - len));
    cursor = start + len;
    const target = (pct / 100) * ftp;
    const got = windowPower(P.cum, P.cum4, P.roll, start, len);
    out.push({ label: seg.label || "", pct, d: len, target: Math.round(target), power: Math.round(got), score: stepScore(target ? got / target : 0, pct), work });
  }
  return out;
}

const durScore = (actual, planned) => {
  if (!planned) return 1;
  const r = actual / planned;
  return r < 1 ? clamp((r - 0.5) / 0.45) : r <= 1.3 ? 1 : clamp(1 - (r - 1.3) / 0.7, 0.5, 1);
};
const loadScore = (actual, planned) => {
  if (!planned || actual == null) return 1;
  const r = actual / planned;
  return r < 0.85 ? clamp((r - 0.4) / 0.45) : r <= 1.25 ? 1 : clamp(1 - (r - 1.25) / 0.75);
};

// Score a ride. w: the planned workout (steps, duration, tss). ride: { time, load, watts?, ftp }.
// Returns { score (0-10, one decimal), exec, dur, load, power: bool, worst?: text }.
export function scoreRide(w: Workout, ride) {
  const dur = durScore(ride.time || 0, w.duration);
  const load = loadScore(ride.load, w.tss);
  const ftp = ride.ftp;
  const steps = ride.watts && ftp ? matchSteps(w.steps, ride.watts, ftp) : [];
  let exec = null, worst = null;
  if (steps.length) {
    let tw = 0, ts = 0;
    for (const s of steps) {
      const wt = s.d * (s.work ? 3 : 1);
      tw += wt;
      ts += wt * s.score;
    }
    exec = tw ? ts / tw : null;
    const work = steps.filter((s) => s.work);
    const pool = work.length ? work : steps;
    const low = pool.reduce((m, s) => (s.score < m.score ? s : m), pool[0]);
    if (low && low.score < 0.9) {
      const same = pool.filter((s) => s.label === low.label && s.pct === low.pct);
      const nth = same.length > 1 ? ` ${same.indexOf(low) + 1} of ${same.length}` : "";
      worst = `${low.label || (low.work ? "Effort" : "Easy part")}${nth}: ${low.power} W against ${low.target} W`;
    }
  }
  const total = exec == null ? 0.5 * dur + 0.5 * load : 0.7 * exec + 0.15 * dur + 0.15 * load;
  const r = (x) => (x == null ? null : Math.round(x * 100) / 100);
  return { score: Math.round(total * 100) / 10, exec: r(exec), dur: r(dur), load: r(load), power: exec != null, ...(worst ? { worst } : {}) };
}

// A short explainer under the workout on Today and the day page.
// "What is TSS?": a small (i) after a TSS figure opens one shared popover (TSS_POP, added once per page by the layout).
export const TSS_TIP = `<button type="button" class="info" popovertarget="tss-pop" aria-label="What is TSS?">i</button>`;
export const TSS_POP = `<div id="tss-pop" popover class="pop"><b>What is TSS?</b><p>Training Stress Score: how much a ride takes out of you, from how long and how hard it is. TSS = hours × IF² × 100, where IF (intensity factor) is your normalised power ÷ FTP. An hour flat out at FTP is 100; an hour easy at 65% of FTP is about 42.</p><p>A planned workout's target TSS comes from its steps. A finished ride's TSS comes from Intervals.icu, from your power. Without power, Intervals.icu estimates it from heart rate, and strength sessions show a heart-rate load.</p><button type="button" class="ghost small" popovertarget="tss-pop" popovertargetaction="hide">Got it</button></div>`;

export const scoreClass = (v) => (v >= 8 ? "sc-hi" : v >= 6 ? "sc-mid" : "sc-lo");
export const scoreText = (v: number | null | undefined): string => (v == null ? "" : v.toFixed(1));

// A small score badge for lists, and a line explaining it for the Today and day pages.
export const scoreBadge = (s) =>
  s?.actual?.score != null ? ` <b class="score ${scoreClass(s.actual.score)}" title="Workout score: how closely the ride followed the plan">${scoreText(s.actual.score)}</b>` : "";
// The parts show what was compared: "time 53 of 45 min (fine up to +30%)", "TSS 32 of 31".
export function scoreLine(s, esc, w = null) {
  const a = s?.actual;
  if (!a || a.score == null) return "";
  const sc = a.scored || {};
  const verdict = a.score >= 9 ? "Spot on." : a.score >= 8 ? "Close to the plan." : a.score >= 6 ? "Partly to plan." : "Quite far from the plan.";
  const pct = (x) => (x == null ? "" : Math.round(x * 100) + "%");
  const mins = (sec) => Math.round((sec || 0) / 60);
  const parts = [
    sc.power ? `steps ${pct(sc.exec)}` : a.ride?.run ? "from time and load" : "no power data, so from time and load",
    w ? `time ${mins(a.time)} of ${mins(w.duration)} min ${pct(sc.dur)}` : `time ${pct(sc.dur)}`,
    w ? `TSS ${a.load} of ${w.tss} ${pct(sc.load)}` : `TSS ${pct(sc.load)}`,
  ];
  return `<p class="scoreline"><b class="score big ${scoreClass(a.score)}">${scoreText(a.score)}</b><span><b>Workout score</b> ${verdict}${sc.worst ? ` Furthest off: ${esc(sc.worst)}.` : ""}<span class="note" style="display:block;margin:0">${parts.join(" · ")}</span></span></p>`;
}

// What you actually rode: "Your ride: Morning Ride · 53 min · 21.2 km · avg 124 W · NP 139 W · HR 151 (max 170) · 32 TSS".
export function rideSummary(s, esc, te = null) {
  const a = s?.actual;
  if (!a) return "";
  const r = a.ride || {};
  const m = Math.round((a.time || 0) / 60);
  const bits = [
    m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`,
    r.dist ? `${r.dist} km` : "",
    r.pace ? `${Math.floor(r.pace / 60)}:${String(r.pace % 60).padStart(2, "0")}/km` : "",
    r.avg ? `avg ${r.avg} W` : "",
    r.np ? `NP ${r.np} W` : "",
    r.hr ? `HR ${r.hr}${r.maxHr ? ` (max ${r.maxHr})` : ""}` : "",
    `${a.load} TSS`,
  ].filter(Boolean);
  const o = a.also;
  const also = o ? `<p class="note" style="margin:4px 0 0">Also: ${o.commutes === o.n ? `${o.n} commute${o.n > 1 ? "s" : ""}` : o.commutes ? `${o.n} more rides (${o.commutes} commute${o.commutes > 1 ? "s" : ""})` : `${o.n} more ride${o.n > 1 ? "s" : ""}`} · ${Math.round((o.time || 0) / 60)} min · ${o.load} TSS. They count for your weekly load and fatigue, not this workout's score.</p>` : "";
  const g = teFor(te, r.start ? { start: r.start } : { name: r.name, sport: r.run ? "run" : "ride" });
  return `<p class="ridesum"><b>Your ${r.run ? "run" : "ride"}${r.name ? `: ${esc(r.name)}` : ""}</b> · ${bits.join(" · ")}</p>${teLine(g, esc)}${also}`;
}
export const rideLegend = (trace) =>
  trace?.w?.length || trace?.h?.length
    ? `<ul class="legend">${trace.w?.length ? `<li><i class="sw ride"></i>Your power (30 s average)</li>` : ""}${trace.h?.some((v) => v > 0) ? `<li><i class="sw hr"></i>Heart rate (bpm, right)</li>` : ""}</ul>`
    : "";

// A day's finished strength and other sessions (sessionsOn: physio, yoga, swims...), one card each with its numbers
// and heart rate graph. No score: there's no plan for them. With more than one, the main session (the one the plan
// counts as the strength session) is marked, and any other can be made the main one.
const TYPE_NAMES = { Other: "Other session", Yoga: "Yoga", Swim: "Swim", OpenWaterSwim: "Swim", Hike: "Hike", Rowing: "Rowing", VirtualRow: "Rowing" };
const typeName = (t) => TYPE_NAMES[t] || (t ? String(t).replace(/([a-z])([A-Z])/g, (_, a, b) => `${a} ${b.toLowerCase()}`) : "Other session");
// The card is titled with the activity's own name in Intervals.icu (Cardio, Physiotherapy...: Garmin uploads them
// all as plain "Workout", so the name is what tells them apart, and a rename there shows here), else its type.
const sessionTitle = (l) => String(l.name || "").trim() || (l.kind === "gym" ? "Strength" : l.kind === "run" ? "Run" : typeName(l.type));
// A run's type, distance and pace (min/km), for its numbers line.
const runBits = (l) => {
  const km = l.dist ? l.dist / 1000 : 0;
  return [l.indoor ? "Indoor run" : "", km ? `${km.toFixed(km < 10 ? 2 : 1)} km` : "", km && l.time ? `${fmtPace(l.time / km)} /km` : ""];
};
// The type goes on the numbers line only when it says something the title doesn't ("Workout" never does).
const sessionType = (l, title) => (l.type && !["Workout", "Other"].includes(l.type) && typeName(l.type).toLowerCase() !== title.toLowerCase() ? typeName(l.type) : "");
export function liftCards(plan: Plan, date: Day, traces, esc, base, fromToday = false, te = null) {
  const list = sessionsOn(plan, date);
  if (!list.length) return "";
  const main = plan.lifts?.[date];
  const picked = !!plan.liftMain?.[date];
  const btn = (id, label) => `<form method="post" action="${base}/day/${date}" class="mainpick"><input type="hidden" name="action" value="mainlift"><input type="hidden" name="id" value="${esc(id || "")}">${fromToday ? `<input type="hidden" name="back" value="today">` : ""}<button class="ghost small" type="submit">${label}</button></form>`;
  return list
    .map((l) => {
      const isMain = !!main && !!l.id && main.id === l.id;
      const gym = l.kind === "gym";
      const run = l.kind === "run";
      const m = Math.round((l.time || 0) / 60);
      const title = sessionTitle(l);
      const [runType, ...runNums] = run ? runBits(l) : [];
      const bits = [run ? runType : sessionType(l, title), m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`, ...runNums, l.hr ? `HR ${l.hr}${l.maxHr ? ` (max ${l.maxHr})` : ""}` : "", l.load ? `load ${l.load}${gym ? " (from heart rate)" : ""}` : ""].filter(Boolean);
      const tag = run
        ? `<span>Unplanned run</span>`
        : isMain
        ? list.length > 1 || !gym ? `<span class="pill main">Main session</span>` : `<span>Your coach's session</span>`
        : `<span>${gym ? "Extra session" : "Not counted as strength"}</span>`;
      const action = run || !l.id || !base ? "" : isMain ? (picked && !gym ? btn("", "Don't count it as strength") : "") : btn(l.id, gym || main ? "Make this the main session" : "Count it as my strength session");
      return `<div class="card lift${isMain ? " main" : ""}"><div class="ghead"><h2>${esc(title)} <i class="mk ok" title="Done">✓</i></h2>${tag}</div><p class="ridesum">${bits.join(" · ")}</p>${teLine(teFor(te, l.start ? { start: l.start } : { name: l.name, ...(run ? { sport: "run" } : {}) }), esc)}${hrGraph(traces?.[l.id || ""])}${action}</div>`;
    })
    .join("");
}
