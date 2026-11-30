// A day in the plan (move, swap, shorten, skip) and the Progress page.

import { intervals } from "../intervals/api.js";
import { addDays, escapeHtml as esc } from "../util.js";
import { isRun, isWeeklyStrength, logChanges } from "./adapt.js";
import { longDur, powerGraph, stepRows, summaryLine, zoneLegend } from "./graph.js";
import { trainPage } from "./layout.js";
import { alternatives, makeStrength, moveSession, moveTargets, sessionAt, setWorkout, skipSession, undoStrength, unskipSession } from "./manage.js";
import { allSessions, weekLoad, weekOf } from "./plan.js";
import { dayLabel } from "./planpages.js";
import { loadPlan, savePlan, syncPlan } from "./sync.js";
import { workoutById } from "./workouts.js";
import { liftCard, rideLegend, rideSummary, scoreLine } from "./score.js";

const redirect = (to) => new Response(null, { status: 303, headers: { location: to } });
const STATUS = { planned: "Planned", done: "Done", missed: "Missed", skipped: "Skipped" };

function altList(base, date, title, list, ftp) {
  if (!list.length) return "";
  return `<h3 class="alt">${title}</h3><div class="alts">${list
    .map(
      (w) => `<form method="post" action="${base}/day/${date}"><input type="hidden" name="action" value="set"><input type="hidden" name="workout" value="${w.id}">
<button type="submit" class="altbtn"><b>${esc(w.name)}</b><span>${longDur(w.duration)} · load ${w.tss} · level ${w.level}</span>${powerGraph(w.steps, ftp, { compact: true })}</button></form>`
    )
    .join("")}</div>`;
}

// A run on the day (runs aren't planned; they come from your activities).
function runLine(plan, date) {
  const r = plan.runs?.[date];
  return r ? `<p class="runline">Run: ${longDur(r.time)}${r.load ? `, load ${r.load}` : ""}. Runs count toward your fatigue, and a hard or long one eases the next day's key ride.</p>` : "";
}

export function dayPage({ base, ftp, url, trace = null, liftTrace = null }, plan, date, today) {
  const s = sessionAt(plan, date);
  const msg = url.searchParams.get("msg");
  const err = url.searchParams.get("err");
  const flash = err ? `<div class="flash err">${esc(err)}</div>` : msg ? `<div class="flash ok">${esc(msg)}</div>` : "";
  const head = `<a class="back" href="${base}/">← Today</a>${flash}<h1>${dayLabel(date, { weekday: "long", day: "numeric", month: "long" })}</h1>${runLine(plan, date)}${liftCard(plan, date, liftTrace, esc)}`;
  const editable = date >= today && weekOf(plan, date);

  const oneOff = plan.strengthDates?.[date];
  if (oneOff) {
    const was = oneOff.ride && workoutById(oneOff.ride.workoutId);
    return trainPage(
      base,
      "Strength day",
      `${head}<p class="sub">Strength day: your strength coach's session${was ? ` instead of ${esc(was.name)}` : ""}. No hard ride today or tomorrow.</p>${
        editable ? `<form class="row" method="post" action="${base}/day/${date}"><input type="hidden" name="action" value="unstrength"><button type="submit" class="ghost">Make it a riding day again</button>${was ? `<span class="note" style="margin:0">${esc(was.name)} comes back.</span>` : ""}</form>` : ""
      }`,
      { active: "" }
    );
  }
  const weekly = isWeeklyStrength(plan, date);
  const strengthForm = editable && !weekly ? `<form class="row" method="post" action="${base}/day/${date}" style="margin-top:14px"><input type="hidden" name="action" value="strength"><button class="ghost" type="submit">Make this a strength day</button><span class="note" style="margin:0">${s ? "The ride comes off your calendar. " : ""}No hard ride the next day.</span></form>` : "";

  if (!s) {
    return trainPage(
      base,
      weekly ? "Strength day" : "Rest day",
      `${head}<p class="sub">${weekly ? "Strength day (one of your weekly strength days)." : plan.runs?.[date] ? "No ride planned." : "Rest day."}${editable ? " Want to ride anyway? Pick any workout in the library and use “Put on my plan”." : ""}</p>${editable ? `<a class="btn" href="${base}/workouts?for=${date}">Pick a workout</a>` : ""}${strengthForm}`,
      { active: "" }
    );
  }
  const w = workoutById(s.workoutId);
  const card = `<div class="card"><div class="ghead"><h2><a href="${base}/workouts/${w.id}">${esc(w.name)}</a></h2><span>${esc(summaryLine(w, ftp))}</span></div>
<div class="tag">${STATUS[s.status]}${s.adapted ? " · adjusted" : ""}</div>${powerGraph(w.steps, ftp, { ride: s.status === "done" ? trace : null })}${zoneLegend(w.steps)}${s.status === "done" ? rideLegend(trace) + rideSummary(s, esc) + scoreLine(s, esc, w) : ""}
<p class="note" style="font-size:15px;color:var(--ink)">${esc(w.about)}</p>${s.original && s.original !== s.workoutId ? `<p class="note">Originally ${esc(workoutById(s.original).name)}.</p>` : ""}${stepRows(w.steps, ftp)}
${s.actual && s.rpe ? `<p class="note">You rated it RPE ${s.rpe}.</p>` : ""}</div>`;

  if (!editable || (s.status !== "planned" && s.status !== "skipped")) return trainPage(base, w.name, head + card, { active: "" });
  if (s.status === "skipped") {
    return trainPage(
      base,
      w.name,
      `${head}${card}<form class="row" method="post" action="${base}/day/${date}" style="margin-top:14px"><input type="hidden" name="action" value="unskip"><button type="submit">Bring it back</button></form>`,
      { active: "" }
    );
  }
  const alt = alternatives(s);
  const targets = moveTargets(plan, date, today);
  const moveForm = `<form class="card row" method="post" action="${base}/day/${date}"><input type="hidden" name="action" value="move"><div class="grow"><label for="to">Move to</label><select id="to" name="to">${targets
    .map((t) => `<option value="${t.date}">${dayLabel(t.date)}${t.other ? ` (swap with ${esc(workoutById(t.other.workoutId).name)})` : " (rest day)"}</option>`)
    .join("")}</select></div><button type="submit">Move</button></form>`;
  return trainPage(
    base,
    w.name,
    `${head}${card}
<h2>Change this ride</h2>${moveForm}
<div class="card" style="margin-top:12px">${altList(base, date, "Similar", alt.similar, ftp)}${altList(base, date, "Shorter", alt.shorter, ftp)}${altList(base, date, "Easier", alt.easier, ftp)}${altList(base, date, "Harder", alt.harder, ftp)}${altList(base, date, "Easy ride instead", alt.easy, ftp)}
<p class="note">Or pick anything from the <a href="${base}/workouts?for=${date}">library</a>.</p></div>
<form class="row" method="post" action="${base}/day/${date}" style="margin-top:14px"><input type="hidden" name="action" value="skip"><button class="ghost danger" type="submit">Skip this ride</button><span class="note" style="margin:0">It's removed from your Intervals.icu calendar.</span></form>${strengthForm}`,
    { active: "" }
  );
}

export async function dayAction({ env, base, owner }, date, form, today) {
  const plan = await loadPlan(env);
  if (!plan) return redirect(base + "/plan/new");
  const action = String(form.get("action") || "");
  let res;
  let back = date;
  if (action === "move") {
    const to = String(form.get("to") || "");
    res = moveSession(plan, date, to, today);
    if (!res.error) back = to;
  } else if (action === "set") res = setWorkout(plan, date, String(form.get("workout") || ""), today);
  else if (action === "skip") res = skipSession(plan, date, today);
  else if (action === "unskip") res = unskipSession(plan, date, today);
  else if (action === "strength") res = makeStrength(plan, date, today);
  else if (action === "unstrength") res = undoStrength(plan, date, today);
  else res = { error: "Unknown action." };
  if (res.error) return redirect(`${base}/day/${date}?err=${encodeURIComponent(res.error)}`);
  logChanges(plan, [{ date: back, kind: "manual", text: res.text }, ...(res.changes || [])], today);
  let note = [res.text, ...(res.changes || []).map((c) => c.text)].join(" ");
  if (owner) {
    try {
      await syncPlan(owner.apiKey, plan, today);
    } catch {
      note += " Intervals.icu couldn't be reached; it syncs on the next update.";
    }
  }
  await savePlan(env, plan);
  return redirect(`${base}/day/${back}?msg=${encodeURIComponent(note)}`);
}

// ---- Progress ----

function lineChart(series, { W = 640, H = 200, lines }) {
  const L = 34, R = 8, T = 10, B = 24;
  const n = series.length;
  if (n < 2) return `<p class="note">Not enough data yet.</p>`;
  const vals = series.flatMap((d) => lines.map((l) => d[l.key]).filter((v) => v != null));
  const lo = Math.min(0, ...vals), hi = Math.max(10, ...vals);
  const x = (i) => L + (i / (n - 1)) * (W - L - R);
  const y = (v) => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
  const path = (key) =>
    series
      .map((d, i) => (d[key] == null ? null : `${x(i).toFixed(1)},${y(d[key]).toFixed(1)}`))
      .filter(Boolean)
      .map((p, i) => (i ? "L" : "M") + p)
      .join("");
  // Grid lines at 0 and the top, plus the bottom when it's well below 0 (negative form).
  const grid = [0, Math.round(hi / 2), Math.round(hi)].concat(lo < -(hi - lo) * 0.12 ? [Math.round(lo)] : []);
  const ticks = [0, Math.floor((n - 1) / 2), n - 1]
    .map((i, k) => `<text class="gx" text-anchor="${k === 0 ? "start" : k === 2 ? "end" : "middle"}" x="${x(i).toFixed(1)}" y="${H - 6}">${dayLabel(series[i].id, { day: "numeric", month: "short" })}</text>`)
    .join("");
  const pts = series.map((d, i) => ({ x: x(i) / W, t: dayLabel(d.id, { weekday: "short", day: "numeric", month: "short" }), r: lines.map((l) => [l.name, d[l.key] == null ? "–" : String(Math.round(d[l.key])), l.cls]) }));
  return `${hoverWrap(pts)}<svg class="graph" viewBox="0 0 ${W} ${H}" role="img" aria-label="Fitness chart">${grid
    .map((v) => `<line class="gbase" x1="${L}" x2="${W - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text class="gy" x="${L - 6}" y="${(y(v) + 4).toFixed(1)}">${Math.round(v)}</text>`)
    .join("")}${lines.map((l) => `<path d="${path(l.key)}" class="ln ${l.cls}"/>`).join("")}${ticks}</svg>
</div><ul class="legend">${lines.map((l) => `<li><i class="sw ${l.cls}"></i>${l.name}</li>`).join("")}</ul>`;
}

// Hover (or tap) on a chart: a guide line and a tooltip with the values at that point.
// pts: [{ x: 0-1 across the chart, t: title, r: [[name, value, swatch class]] }]
const hoverWrap = (pts) => `<div class="hov" data-pts="${esc(JSON.stringify(pts))}"><div class="hov-line" hidden></div><div class="hov-tip" hidden></div>`;
const HOVER_JS = `(function(){document.querySelectorAll('.hov').forEach(function(w){
var pts=JSON.parse(w.dataset.pts||'[]'),line=w.querySelector('.hov-line'),tip=w.querySelector('.hov-tip'),svg=w.querySelector('svg');if(!pts.length||!svg)return;
function show(e){var b=svg.getBoundingClientRect(),f=(e.clientX-b.left)/b.width,best=0;
for(var i=1;i<pts.length;i++)if(Math.abs(pts[i].x-f)<Math.abs(pts[best].x-f))best=i;
var p=pts[best],px=p.x*b.width,wb=w.getBoundingClientRect();
line.hidden=false;line.style.left=(b.left-wb.left+px)+'px';
tip.innerHTML='';var h=document.createElement('b');h.textContent=p.t;tip.appendChild(h);
p.r.forEach(function(r){var d=document.createElement('div'),s=document.createElement('i');s.className='sw '+r[2];d.appendChild(s);d.appendChild(document.createTextNode(r[0]+': '));var v=document.createElement('b');v.textContent=r[1];d.appendChild(v);tip.appendChild(d);});
tip.hidden=false;var tw=tip.offsetWidth,l=b.left-wb.left+px+12;if(l+tw>wb.width)l=b.left-wb.left+px-tw-12;tip.style.left=Math.max(0,l)+'px';}
function hide(){line.hidden=true;tip.hidden=true;}
w.addEventListener('pointermove',show);w.addEventListener('pointerdown',show);w.addEventListener('pointerleave',function(e){if(e.pointerType==='mouse')hide();});
document.addEventListener('pointerdown',function(e){if(!w.contains(e.target))hide();});
});})();`;

function loadBars(plan, actual, today) {
  const W = 640, H = 170, B = 22, T = 8;
  const weeks = plan.weeks.filter((w) => w.start <= today);
  if (!weeks.length) return `<p class="note">Your first week hasn't started yet.</p>`;
  const planned = weeks.map(weekLoad);
  const done = weeks.map((w) => actual[w.start] || 0);
  const max = Math.max(1, ...planned, ...done);
  const bw = W / Math.max(weeks.length, 6);
  const h = (v) => ((H - B - T) * v) / max;
  const pts = weeks.map((w, i) => ({ x: (i * bw + bw / 2) / W, t: `Week ${w.n} · ${dayLabel(w.start, { day: "numeric", month: "short" })}`, r: [["Planned", String(planned[i]), "plan"], ["Done", String(done[i]), "act"]] }));
  return `${hoverWrap(pts)}<svg class="graph" viewBox="0 0 ${W} ${H}" role="img" aria-label="Planned and actual weekly load">${weeks
    .map((w, i) => {
      const x = i * bw;
      return `<rect class="lb plan" x="${(x + bw * 0.12).toFixed(1)}" y="${(H - B - h(planned[i])).toFixed(1)}" width="${(bw * 0.36).toFixed(1)}" height="${h(planned[i]).toFixed(1)}" rx="2"><title>Week ${w.n} planned ${planned[i]}</title></rect>
<rect class="lb act" x="${(x + bw * 0.52).toFixed(1)}" y="${(H - B - h(done[i])).toFixed(1)}" width="${(bw * 0.36).toFixed(1)}" height="${h(done[i]).toFixed(1)}" rx="2"><title>Week ${w.n} done ${done[i]}</title></rect>
<text class="gx" x="${(x + bw / 2).toFixed(1)}" y="${H - 6}">${w.n}</text>`;
    })
    .join("")}</svg></div><ul class="legend"><li><i class="sw plan"></i>Planned load</li><li><i class="sw act"></i>Your rides</li></ul>`;
}

export async function progressPage({ base, owner, athlete }, plan, today) {
  const sess = allSessions(plan).filter((s) => s.date < today);
  const done = sess.filter((s) => s.status === "done").length;
  const missed = sess.filter((s) => s.status === "missed").length;
  const skipped = sess.filter((s) => s.status === "skipped").length;
  const rate = done + missed + skipped ? Math.round((done / (done + missed + skipped)) * 100) : null;
  const scored = allSessions(plan).filter((s) => s.status === "done" && s.actual?.score != null);
  const avgScore = scored.length ? scored.reduce((t, s) => t + s.actual.score, 0) / scored.length : null;
  const from = plan.start < addDays(today, -180) ? addDays(today, -180) : addDays(plan.start, -14);
  let wellness = [], acts = [];
  if (owner) {
    [wellness, acts] = await Promise.all([
      intervals(owner.apiKey, `/athlete/0/wellness?oldest=${from}&newest=${today}`).catch(() => []),
      intervals(owner.apiKey, `/athlete/0/activities?oldest=${plan.start}&newest=${today}`).catch(() => []),
    ]);
  }
  const series = (Array.isArray(wellness) ? wellness : [])
    .filter((d) => d && d.id && d.ctl != null)
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((d) => ({ id: d.id, ctl: d.ctl, atl: d.atl, form: d.ctl - d.atl }));
  const actual = {};
  let hours = 0, runHours = 0;
  for (const a of Array.isArray(acts) ? acts : []) {
    const d = String(a.start_date_local || "").slice(0, 10);
    const wk = weekOf(plan, d);
    if (!wk) continue;
    actual[wk.start] = (actual[wk.start] || 0) + (a.icu_training_load || 0);
    if (/Ride/.test(a.type || "")) hours += (a.moving_time || 0) / 3600;
    else if (isRun(a)) runHours += (a.moving_time || 0) / 3600;
  }
  const startFit = series.find((d) => d.id >= plan.start) || series[0];
  const nowFit = series[series.length - 1];
  const ftpNow = athlete?.ftp;
  const stat = (v, l) => `<div><b>${v}</b><span>${l}</span></div>`;
  return trainPage(
    base,
    "Progress",
    `<h1>Progress</h1><p class="sub">Since ${dayLabel(plan.start)}.</p>
<div class="card"><div class="stats">${stat(rate == null ? "–" : rate + "%", "Rides done")}${stat(`${done}/${done + missed + skipped}`, "Done / due")}${stat(hours.toFixed(1) + " h", "Ridden")}${avgScore != null ? stat(avgScore.toFixed(1), "Workout score") : ""}${runHours ? stat(runHours.toFixed(1) + " h", "Run") : ""}${
      startFit && nowFit ? stat(`${Math.round(startFit.ctl)} → ${Math.round(nowFit.ctl)}`, "Fitness (CTL)") : ""
    }${ftpNow ? stat(plan.ftpStart && plan.ftpStart !== ftpNow ? `${plan.ftpStart} → ${ftpNow} W` : `${ftpNow} W`, "FTP") : ""}</div></div>
<h2>Fitness, fatigue and form</h2><div class="card">${lineChart(series, {
      lines: [
        { key: "ctl", name: "Fitness (CTL)", cls: "l-ctl" },
        { key: "atl", name: "Fatigue (ATL)", cls: "l-atl" },
        { key: "form", name: "Form", cls: "l-form" },
      ],
    })}<p class="note">Fitness should climb through base and build, then form rises in the taper.</p></div>
<h2>Weekly load: planned and done</h2><div class="card">${loadBars(plan, actual, today)}${runHours ? `<p class="note">Done includes your runs.</p>` : ""}</div>
<script>${HOVER_JS}</script>`,
    { active: "/progress" }
  );
}
