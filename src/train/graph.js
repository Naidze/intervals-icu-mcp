// Power graph of a workout as inline SVG, plus the step list under it.
// Blocks are coloured by zone through CSS classes z1..z6 (colours live in the page CSS, so dark mode works).

import { escapeHtml } from "../util.js";
import { ZONES, flatten, zoneOf } from "./workouts.js";

export const watts = (p, ftp) => (ftp ? Math.round((p * ftp) / 100) : null);

// 9' for whole minutes, 30" for seconds, 1'30" for mixed.
export function shortDur(s) {
  const m = Math.floor(s / 60), r = s % 60;
  return m && r ? `${m}'${r}"` : m ? `${m}'` : `${r}"`;
}
// "54 min", "1 h 30", "2 h"
export function longDur(s) {
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min`;
  return m % 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}` : `${m / 60} h`;
}
// "12:30" (minutes:seconds into the workout), "1:05:00" past an hour.
const clock = (s) => {
  s = Math.round(s);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${r}` : `${m}:${r}`;
};
const stepDur = (s) => (s < 60 ? `${s} s` : s % 60 ? `${shortDur(s)}` : `${s / 60} min`);

const segZone = (s) => zoneOf(s.p != null ? s.p : (s.from + s.to) / 2);

// Header summary, e.g. "54 min · 27 min at 200 W" or "62 min · 15 min of work".
export function summaryLine(w, ftp) {
  const work = flatten(w.steps).filter((s) => s.p != null && s.p > 75);
  const workSecs = work.reduce((a, s) => a + s.d, 0);
  if (!workSecs) return longDur(w.duration);
  const ps = new Set(work.map((s) => s.p));
  const at = ps.size === 1 ? (ftp ? ` at ${watts(work[0].p, ftp)} W` : ` at ${work[0].p}%`) : " of work";
  return `${longDur(w.duration)} · ${longDur(workSecs)}${at}`;
}

// Hover (or tap) on a chart: a guide line and a tooltip with the values at that point.
// pts: [{ x: 0-1 across the chart, t: title, r: [[name, value, swatch class]] }]
export const hoverWrap = (pts) => `<div class="hov" data-pts="${escapeHtml(JSON.stringify(pts))}"><div class="hov-line" hidden></div><div class="hov-tip" hidden></div>`;
// window.wnHover runs it again for charts added later (the coach chat's workout previews).
export const HOVER_JS = `window.wnHover=function(){document.querySelectorAll('.hov').forEach(function(w){if(w.dataset.on)return;w.dataset.on='1';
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
});};window.wnHover();`;

// opts.compact: small sparkline for cards (no axes or labels).
// ride: optional { step, ftp, w: [watts every `step` s], h: [bpm every `step` s] }: power drawn as a line over the
// plan (in % of the ride's FTP), heart rate as a second line on its own scale.
export function powerGraph(steps, ftp, { compact = false, ride = null } = {}) {
  const segs = flatten(steps);
  const rp = ride?.w?.length && ride.ftp ? ride.w.map((v) => (v / ride.ftp) * 100) : null;
  const total = Math.max(segs.reduce((a, s) => a + s.d, 0), rp ? rp.length * ride.step : 0, ride?.h?.length ? ride.h.length * ride.step : 0) || 1;
  const maxP = Math.max(100, ...segs.map((s) => (s.p != null ? s.p : Math.max(s.from, s.to))), ...(rp ? [Math.min(160, Math.max(...rp))] : []));
  const yMax = compact ? Math.max(115, maxP) : Math.ceil((maxP + 12) / 10) * 10;
  const W = compact ? 300 : 640, H = compact ? 64 : 230;
  const L = compact ? 0 : 48, Rm = compact ? 0 : 10, T = compact ? 2 : 28, B = compact ? 0 : 40;
  const pw = W - L - Rm, ph = H - T - B;
  const x = (t) => L + (t / total) * pw;
  const y = (p) => T + ph - (p / yMax) * ph;
  const f = (v) => Math.round(v * 10) / 10;

  const shapes = [], labels = [];
  let t = 0;
  for (const s of segs) {
    const x0 = x(t), x1 = x(t + s.d), z = segZone(s);
    if (s.p != null) {
      shapes.push(`<rect class="z${z}" x="${f(x0)}" y="${f(y(s.p))}" width="${f(Math.max(x1 - x0 - (compact ? 0 : 0.6), 0.6))}" height="${f(y(0) - y(s.p))}"/>`);
      if (!compact && s.p > 75 && x1 - x0 >= 26) {
        const cx = f((x0 + x1) / 2);
        if (ftp) labels.push(`<text class="gw" x="${cx}" y="${f(y(s.p) - 6)}">${watts(s.p, ftp)} W</text>`);
        if (y(0) - y(s.p) > 30) labels.push(`<text class="gd" x="${cx}" y="${f((y(s.p) + y(0)) / 2 + 4)}">${shortDur(s.d)}</text>`);
      }
    } else {
      shapes.push(`<polygon class="z${z}" points="${f(x0)},${f(y(0))} ${f(x0)},${f(y(s.from))} ${f(x1)},${f(y(s.to))} ${f(x1)},${f(y(0))}"/>`);
    }
    t += s.d;
  }

  if (rp) {
    const pts = rp.map((p, i) => `${f(x((i + 0.5) * ride.step))},${f(y(Math.min(p, yMax)))}`).join(" ");
    shapes.push(`<polyline class="gride" points="${pts}"/>`);
  }
  // Heart rate on its own scale (bpm, labelled on the right): from a little under the lowest to a little over
  // the highest reading, so the line uses the graph's height. Gaps (0) break the line.
  const hrs = ride?.h?.length ? ride.h : null;
  const hrAxis = [];
  if (hrs) {
    const vals = hrs.filter((v) => v > 0);
    if (vals.length > 1) {
      const lo = Math.max(30, Math.floor((Math.min(...vals) - 10) / 10) * 10), hi = Math.ceil((Math.max(...vals) + 5) / 10) * 10;
      const yh = (v) => T + ph - ((v - lo) / (hi - lo)) * ph;
      const runs = [[]];
      hrs.forEach((v, i) => (v > 0 ? runs[runs.length - 1].push(`${f(x((i + 0.5) * ride.step))},${f(yh(v))}`) : runs[runs.length - 1].length && runs.push([])));
      for (const r of runs) if (r.length > 1) shapes.push(`<polyline class="ghr" points="${r.join(" ")}"/>`);
      if (!compact) for (const v of [lo, hi]) hrAxis.push(`<text class="ghrl" x="${W - Rm}" y="${f(yh(v) + (v === lo ? -4 : 12))}">${v} bpm</text>`);
    }
  }
  if (compact) {
    return `<svg class="graph compact" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Power profile">${shapes.join("")}</svg>`;
  }

  const axes = [];
  for (const p of [0, 50, 100]) {
    axes.push(`<text class="gy" x="${L - 6}" y="${f(y(p) + 4)}">${p}%</text>`);
  }
  axes.push(`<line class="gftp" x1="${L}" x2="${W - Rm}" y1="${f(y(100))}" y2="${f(y(100))}"/>`);
  if (ftp) axes.push(`<text class="gftpl" x="${W - Rm}" y="${f(y(100) - 5)}">FTP ${ftp} W</text>`);
  const mins = total / 60;
  const tick = [5, 10, 15, 20, 30, 60].find((s) => mins / s <= 8) || 60;
  for (let m = 0; m <= mins + 0.01; m += tick) {
    axes.push(`<text class="gx" x="${f(x(m * 60))}" y="${H - B + 22}">${m}</text>`);
  }
  axes.push(`<text class="gx" x="${W - Rm}" y="${H - 2}" text-anchor="end">min</text>`);
  axes.push(`<line class="gbase" x1="${L}" x2="${W - Rm}" y1="${f(y(0))}" y2="${f(y(0))}"/>`);

  // Hover points: every 30 s of a ride (its trace step), or every minute of a planned workout.
  const step = rp || hrs ? ride.step : total > 5400 ? 60 : 30;
  const pts = [];
  for (let at = 0, i = 0; at < total; at += step, i++) {
    const mid = at + step / 2;
    let a = 0, seg = null;
    for (const s of segs) {
      if (mid < a + s.d) { seg = s; break; }
      a += s.d;
    }
    const r = [];
    if (seg) {
      const pct = Math.round(seg.p != null ? seg.p : seg.from + ((seg.to - seg.from) * (mid - a)) / seg.d);
      r.push(["Plan", ftp ? `${watts(pct, ftp)} W (${pct}%)` : `${pct}%`, `z${zoneOf(pct)}`]);
    }
    if (rp && ride.w[i] != null) r.push(["Your power", `${Math.round(ride.w[i])} W`, "ride"]);
    if (hrs && hrs[i] > 0) r.push(["Heart rate", `${Math.round(hrs[i])} bpm`, "hr"]);
    if (r.length) pts.push({ x: f(x(mid)) / W, t: `${clock(at)}${seg ? ` · ${seg.label || ZONES[segZone(seg) - 1].name}` : ""}`, r });
  }

  return `${hoverWrap(pts)}<svg class="graph" viewBox="0 0 ${W} ${H}" role="img" aria-label="Power graph">${axes.join("")}${shapes.join("")}${labels.join("")}${hrAxis.join("")}</svg></div>`;
}

export function zoneLegend(steps) {
  const used = new Set(flatten(steps).map(segZone));
  const range = (z) => (z.id === 1 ? `<${z.max + 1}%` : z.id === 6 ? `>${ZONES[4].max}%` : `${ZONES[z.id - 2].max + 1}-${z.max}%`);
  return `<ul class="legend">${ZONES.filter((z) => used.has(z.id))
    .map((z) => `<li><i class="sw z${z.id}"></i>Z${z.id} ${z.name.toLowerCase()} ${range(z)}</li>`)
    .join("")}</ul>`;
}

// One row per step, repeats grouped: "3 × Sweet spot · 9 min each · 90%".
// opts.grouped: a repeat of plain steps is one row, e.g. "13 × Z4 · 30 s at 97% / 15 s at 50%" (the workout photo
// preview, like the MCP's graph); otherwise its first step is the row and the others follow (library pages).
export function stepRows(steps, ftp, { grouped = false } = {}) {
  const rows = [];
  const pw = (s) =>
    s.p != null
      ? { pct: `${s.p}%`, w: ftp ? `${watts(s.p, ftp)} W` : "" }
      : { pct: `${s.from} → ${s.to}%`, w: ftp ? `${watts(s.from, ftp)} → ${watts(s.to, ftp)} W` : "" };
  const bar = (s) =>
    s.p != null ? `background:var(--z${segZone(s)})` : `background:linear-gradient(var(--z${zoneOf(Math.max(s.from, s.to))}),var(--z${zoneOf(Math.min(s.from, s.to))}))`;
  const row = (name, detail, right, cls) => rows.push({ name, detail, right, cls });

  const nameOf = (s) => s.label || ZONES[segZone(s) - 1].name;
  steps = steps.map((s, i) =>
    s.label || s.p != null || s.reps ? s : i === 0 && s.to > s.from ? { ...s, label: "Warm-up" } : i === steps.length - 1 && s.to < s.from ? { ...s, label: "Cool-down" } : s
  );
  for (const s of steps) {
    if (!s.reps) {
      const { pct, w } = pw(s);
      row(nameOf(s), `${stepDur(s.d)} · ${pct}`, w, bar(s));
      continue;
    }
    const nested = s.steps.some((x) => x.reps);
    if (grouped && !nested && s.steps.length > 1) {
      const hard = s.steps.reduce((a, y) => ((y.p ?? Math.max(y.from, y.to)) > (a.p ?? Math.max(a.from, a.to)) ? y : a));
      row(`${s.reps} × ${nameOf(hard)}`, s.steps.map((y) => `${stepDur(y.d)} at ${pw(y).pct}`).join(" / "), ftp ? s.steps.map((y) => pw(y).w).join(" / ") : "", bar(hard));
      continue;
    }
    s.steps.forEach((x, i) => {
      if (x.reps) {
        const parts = x.steps.map((y) => `${stepDur(y.d)} at ${pw(y).pct}`).join(" / ");
        const ws = ftp ? x.steps.map((y) => pw(y).w).join(" / ") : "";
        const hard = x.steps.reduce((a, y) => (y.p > a.p ? y : a));
        row(`${s.reps} sets of ${x.reps} × ${nameOf(hard)}`, parts, ws, bar(hard));
        return;
      }
      const { pct, w } = pw(x);
      const first = i === 0 && !nested;
      row(first ? `${s.reps} × ${nameOf(x)}` : `${nameOf(x)}${nested ? " between sets" : ""}`, `${stepDur(x.d)}${first ? " each" : ""} · ${pct}`, w, bar(x));
    });
  }
  return `<ul class="steps">${rows
    .map(
      (r) =>
        `<li><i class="bar" style="${r.cls}"></i><div><b>${escapeHtml(r.name)}</b><span>${escapeHtml(r.detail)}</span></div><em>${escapeHtml(r.right)}</em></li>`
    )
    .join("")}</ul>`;
}

// Heart rate on its own: for a strength session, with no planned workout behind it. trace: { step, h: [bpm] }.
export function hrGraph(trace) {
  const hrs = trace?.h || [];
  const vals = hrs.filter((v) => v > 0);
  if (vals.length < 2) return "";
  const W = 640, H = 200, L = 48, Rm = 10, T = 32, B = 40, pw = W - L - Rm, ph = H - T - B;
  const total = hrs.length * trace.step;
  const lo = Math.max(30, Math.floor((Math.min(...vals) - 10) / 10) * 10), hi = Math.ceil((Math.max(...vals) + 5) / 10) * 10;
  const f = (v) => Math.round(v * 10) / 10;
  const x = (t) => L + (t / total) * pw, y = (v) => T + ph - ((v - lo) / (hi - lo)) * ph;
  const runs = [[]];
  hrs.forEach((v, i) => (v > 0 ? runs[runs.length - 1].push(`${f(x((i + 0.5) * trace.step))},${f(y(v))}`) : runs[runs.length - 1].length && runs.push([])));
  const axes = [];
  const mid = Math.round((lo + hi) / 20) * 10;
  for (const v of [lo, mid, hi]) axes.push(`<text class="gy" x="${L - 6}" y="${f(y(v) + 4)}">${v}</text>`);
  axes.push(`<line class="gbase" x1="${L}" x2="${W - Rm}" y1="${f(y(lo))}" y2="${f(y(lo))}"/>`);
  const mins = total / 60;
  const tick = [5, 10, 15, 20, 30, 60].find((m) => mins / m <= 8) || 60;
  for (let m = 0; m <= mins + 0.01; m += tick) axes.push(`<text class="gx" x="${f(x(m * 60))}" y="${H - B + 22}">${m}</text>`);
  axes.push(`<text class="gx" x="${W - Rm}" y="${H - 2}" text-anchor="end">min</text>`);
  axes.push(`<text class="gy" x="${L - 6}" y="14">bpm</text>`);
  const pts = hrs.flatMap((v, i) => (v > 0 ? [{ x: f(x((i + 0.5) * trace.step)) / W, t: clock(i * trace.step), r: [["Heart rate", `${Math.round(v)} bpm`, "hr"]] }] : []));
  return `${hoverWrap(pts)}<svg class="graph" viewBox="0 0 ${W} ${H}" role="img" aria-label="Heart rate graph">${axes.join("")}${runs.filter((r) => r.length > 1).map((r) => `<polyline class="ghr" points="${r.join(" ")}"/>`).join("")}</svg></div>`;
}
