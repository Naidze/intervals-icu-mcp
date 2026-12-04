// Readiness from Garmin: the tiles on Today and the Readiness page (/readiness) with Body Battery, sleep, HRV,
// stress, training load and training status. Drawn from the day's Garmin snapshot (garminready.js).

import { addDays, escapeHtml as esc } from "../util.js";
import { hoverWrap } from "./graph.js";
import { trainPage } from "./layout.js";
import { FOCUS_TARGET } from "./garminready.js";
import { offerCard, thresholdOffer } from "./garminthr.js";

const r1 = (n) => Math.round(n * 10) / 10;
const hm = (m) => `${Math.floor(m / 60)}h ${String(Math.round(m % 60)).padStart(2, "0")}m`;
const dShort = (d) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const clockAt = (ms) => new Date(ms).toISOString().slice(11, 16);
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : "");

export const BAND_WORD = { go: "Ready to train", ease: "Take it easier", rest: "Rest today" };
export const loadWord = (l) => (!l ? "" : l.acute > l.hi ? "High" : l.acute < l.lo ? "Low" : "Optimal");
export const stressWord = (v) => (v == null ? "" : v <= 25 ? "Low" : v <= 50 ? "Medium" : "High");
const hrvWord = (h) => cap(String(h?.status || "").replace(/_/g, " ")) || (h?.lo && h.last < h.lo ? "Below baseline" : "");

// ---------- small graphs for the tiles ----------
function spark(vals, cls = "") {
  const v = vals.filter((x) => x != null);
  if (v.length < 2) return "";
  const lo = Math.min(...v), hi = Math.max(...v), w = 120, h = 34;
  const pts = vals.map((x, i) => (x == null ? null : `${r1((i / (vals.length - 1)) * w)},${r1(3 + (1 - (x - lo) / (hi - lo || 1)) * (h - 6))}`)).filter(Boolean);
  return `<svg viewBox="0 0 ${w} ${h}" class="spark" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts.join(" ")}" class="sparkline ${cls}"/></svg>`;
}
const stageBar = (n, cls = "") =>
  `<div class="stagebar ${cls}">${["deep", "light", "rem", "awake"].map((k) => (n[k] ? `<i class="s-${k}" style="flex:${n[k]}"></i>` : "")).join("")}</div>`;

// The six tiles on Today; each opens its part of the Readiness page.
export function readyTiles(snap, base, here = false) {
  if (!snap) return "";
  const link = (id) => (here ? `#${id}` : `${base}/readiness#${id}`);
  const t = [];
  if (snap.bb) t.push(["bb", "Body Battery", snap.bb.high ?? snap.bb.now, [`low ${snap.bb.low}`, snap.bb.overnight != null ? `+${snap.bb.overnight} night` : null].filter(Boolean).join(" · "), spark(snap.bb.points.map((p) => p[1]), "bbs")]);
  if (snap.sleep) t.push(["sleep", "Sleep", snap.sleep.score ?? "–", snap.sleep.lastNight ? hm(snap.sleep.secs / 60) : `last ${dShort(snap.sleep.d)}`, stageBar(snap.sleep, "mini")]);
  if (snap.hrv) t.push(["hrv", "HRV", `${snap.hrv.last} ms`, snap.hrv.d >= addDays(snap.date, -1) ? hrvWord(snap.hrv) || "Last night" : `last ${dShort(snap.hrv.d)}`, spark(snap.hrv.nights.slice(-14).map((n) => n[1]), "hrvs")]);
  if (snap.load) t.push(["load", "Acute load", snap.load.acute, loadWord(snap.load), spark(snap.load.days.slice(-14).map((d) => d[1]), "lds")]);
  if (snap.stress) t.push(["stress", "Stress", Math.round(snap.stress.roll), `${stressWord(snap.stress.roll)} · 3-day avg`, spark(snap.stress.days.map((d) => d[2]), "sts")]);
  if (snap.status || snap.vo2) {
    const bits = [snap.vo2?.bike != null ? `VO2max ${Math.round(snap.vo2.bike)}` : snap.vo2?.run != null ? `VO2max ${Math.round(snap.vo2.run)}` : null, snap.recovery?.hours ? `rec. ${snap.recovery.hours} h` : null].filter(Boolean).join(" · ");
    t.push(["status", "Status", snap.status?.label || "–", bits, spark((snap.vo2?.trend || []).map((p) => p[1]))]);
  }
  if (!t.length) return "";
  return `<div class="tiles">${t.map(([id, k, v, q, g]) => `<a class="tile" href="${link(id)}"><span class="tk">${k}</span><b>${esc(String(v))}</b><em>${esc(q || "")}</em>${g}</a>`).join("")}</div>`;
}

// ---------- full graphs ----------
const W = 360;
function bbChart(bb) {
  const h = 150, span = 24 * 60;
  const x = (m) => (m / span) * W, y = (v) => h - 22 - (v / 100) * (h - 34);
  const pts = bb.points.map((p) => `${r1(x(p[0]))},${r1(y(p[1]))}`);
  const area = `M${r1(x(bb.points[0][0]))},${y(0)} L${pts.join(" L")} L${r1(x(bb.points[bb.points.length - 1][0]))},${y(0)} Z`;
  const sl = bb.sleep && bb.sleep[1] > 0 ? [Math.max(0, bb.sleep[0]), Math.min(span, bb.sleep[1])] : null;
  const acts = (bb.acts || []).filter((a) => a[1] > 0 && a[0] < span);
  // Hour labels every 6 h at whole local hours.
  const ticks = [];
  const firstH = Math.ceil(((bb.start / 60e3) % 1440) / 360) * 360 - ((bb.start / 60e3) % 1440);
  for (let m = firstH; m <= span; m += 360) ticks.push(`<text x="${r1(Math.min(W - 8, Math.max(8, x(m))))}" y="${h - 4}" class="ax" text-anchor="middle">${clockAt(bb.start + m * 60e3).slice(0, 2)}:00</text>`);
  const hov = bb.points.filter((_, i) => i % 2 === 0 || i === bb.points.length - 1).map((p) => ({ x: p[0] / span, t: clockAt(bb.start + p[0] * 60e3), r: [["Body Battery", String(p[1]), "z2"]] }));
  return `${hoverWrap(hov)}<svg viewBox="0 0 ${W} ${h}" class="ch" role="img" aria-label="Body Battery over the last 24 hours">
${sl ? `<rect x="${r1(x(sl[0]))}" y="4" width="${r1(x(sl[1]) - x(sl[0]))}" height="${h - 26}" class="sleepband"/><text x="${r1(x(sl[0]) + 4)}" y="16" class="ax">Sleep</text>` : ""}
${acts.map((a) => `<rect x="${r1(x(Math.max(0, a[0])))}" y="4" width="${r1(Math.max(2, x(Math.min(span, a[1])) - x(Math.max(0, a[0]))))}" height="${h - 26}" class="actband"/>`).join("")}
${[25, 50, 75].map((v) => `<line x1="0" x2="${W}" y1="${r1(y(v))}" y2="${r1(y(v))}" class="gl"/>`).join("")}
<path d="${area}" class="bbarea"/><polyline points="${pts.join(" ")}" class="bbline"/>${ticks.join("")}</svg></div>`;
}
function sleepStages(n) {
  const tot = n.deep + n.light + n.rem + n.awake || 1;
  const seg = [["deep", "Deep"], ["light", "Light"], ["rem", "REM"], ["awake", "Awake"]];
  return `${stageBar(n)}<div class="stagekey">${seg.map(([k, l]) => `<span><i class="s-${k}"></i>${l} <b>${hm(n[k])}</b> <em>${Math.round((n[k] / tot) * 100)}%</em></span>`).join("")}</div>`;
}
function sleepWeek(nights) {
  const h = 130, n = nights.length, bw = Math.min(30, (W / n) * 0.6), gap = n > 1 ? (W - bw * n) / (n - 1) : 0;
  const max = Math.max(480, ...nights.map((x) => x.deep + x.light + x.rem + x.awake)) * 1.12;
  const y = (m) => (m / max) * (h - 22);
  const hov = nights.map((x, i) => ({ x: n > 1 ? (i * (bw + gap) + bw / 2) / W : 0.5, t: dShort(x.d), r: [["Score", x.score == null ? "–" : String(x.score), "z3"], ["Deep", hm(x.deep), "s-deep"], ["Light", hm(x.light), "s-light"], ["REM", hm(x.rem), "s-rem"], ["Awake", hm(x.awake), "s-awake"]] }));
  return `${hoverWrap(hov)}<svg viewBox="0 0 ${W} ${h}" class="ch" role="img" aria-label="Sleep stages, last nights">${nights
    .map((x, i) => {
      let top = h - 18, out = "";
      for (const k of ["deep", "light", "rem", "awake"]) {
        const hh = y(x[k]);
        if (!hh) continue;
        top -= hh;
        out += `<rect x="${r1(i * (bw + gap))}" y="${r1(top)}" width="${r1(bw)}" height="${r1(hh)}" class="f-${k}"/>`;
      }
      const cx = r1(i * (bw + gap) + bw / 2);
      return out + `<text x="${cx}" y="${h - 4}" class="ax" text-anchor="middle">${dShort(x.d).slice(0, 2)}</text>${x.score != null ? `<text x="${cx}" y="${r1(top - 4)}" class="ax" text-anchor="middle">${x.score}</text>` : ""}`;
    })
    .join("")}</svg></div>`;
}
function lineChart(rows, { h = 140, band = null, bandLabel = "", cls = "", avgCls = "", label = "", unit = "", name = "", avgName = "" }) {
  // rows: [[date, value, avg?]]
  const vals = rows.flatMap((r) => [r[1], r[2]]).concat(band || []).filter((v) => v != null);
  const lo0 = Math.min(...vals), hi0 = Math.max(...vals), pad = (hi0 - lo0 || 10) * 0.15;
  const lo = lo0 - pad, hi = hi0 + pad, n = rows.length;
  const x = (i) => 8 + (n > 1 ? i / (n - 1) : 0.5) * (W - 16), y = (v) => 6 + (1 - (v - lo) / (hi - lo)) * (h - 28);
  const line = (k) => rows.map((r, i) => (r[k] == null ? null : `${r1(x(i))},${r1(y(r[k]))}`)).filter(Boolean).join(" ");
  const hov = rows.map((r, i) => ({ x: x(i) / W, t: dShort(r[0]), r: [[name, r[1] == null ? "–" : `${Math.round(r[1])}${unit}`, "z3"], ...(avgName && r[2] != null ? [[avgName, `${Math.round(r[2])}${unit}`, "z1"]] : [])] }));
  return `${hoverWrap(hov)}<svg viewBox="0 0 ${W} ${h}" class="ch" role="img" aria-label="${esc(label)}">
${band ? `<rect x="0" y="${r1(y(band[1]))}" width="${W}" height="${r1(y(band[0]) - y(band[1]))}" class="okband"/><text x="${W - 4}" y="${r1(y(band[1]) + 12)}" class="ax" text-anchor="end">${esc(bandLabel)}</text>` : ""}
${rows.some((r) => r[2] != null) ? `<polyline points="${line(2)}" class="${avgCls || "avgline"}"/>` : ""}
${cls === "dots" ? rows.map((r, i) => (r[1] == null ? "" : `<circle cx="${r1(x(i))}" cy="${r1(y(r[1]))}" r="${i === n - 1 ? 5 : 3}" class="dot${i === n - 1 ? " now" : ""}"/>`)).join("") : `<polyline points="${line(1)}" class="${cls}"/><circle cx="${r1(x(n - 1))}" cy="${r1(y(rows[n - 1][1]))}" r="5" class="dot now"/>`}
<text x="8" y="${h - 4}" class="ax">${dShort(rows[0][0])}</text><text x="${W - 8}" y="${h - 4}" class="ax" text-anchor="end">${dShort(rows[n - 1][0])}</text></svg></div>`;
}
function stressChart(days) {
  const h = 120, n = days.length, bw = Math.min(18, (W / n) * 0.6), gap = n > 1 ? (W - bw * n) / (n - 1) : 0;
  const max = Math.max(60, ...days.map((d) => d[1])), y = (v) => (v / max) * (h - 24);
  const col = (v) => (v <= 25 ? "var(--z2)" : v <= 50 ? "var(--z4)" : "var(--z5)");
  const cx = (i) => i * (bw + gap) + bw / 2;
  const hov = days.map((d, i) => ({ x: cx(i) / W, t: dShort(d[0]), r: [["Day average", String(d[1]), "z2"], ["3-day average", String(Math.round(d[2])), "z1"]] }));
  return `${hoverWrap(hov)}<svg viewBox="0 0 ${W} ${h}" class="ch" role="img" aria-label="Average stress per day">
${days.map((d, i) => `<rect x="${r1(i * (bw + gap))}" y="${r1(h - 20 - y(d[1]))}" width="${r1(bw)}" height="${r1(y(d[1]))}" rx="3" fill="${col(d[1])}" opacity=".45"/>`).join("")}
<polyline points="${days.map((d, i) => `${r1(cx(i))},${r1(h - 20 - y(d[2]))}`).join(" ")}" class="rollline"/>
<text x="0" y="${h - 4}" class="ax">${dShort(days[0][0])}</text><text x="${W}" y="${h - 4}" class="ax" text-anchor="end">${dShort(days[n - 1][0])}</text></svg></div>`;
}
function focusBars(f) {
  const total = f.low + f.high + f.anaer;
  if (!total) return `<p class="note">No training load in the last 4 weeks.</p>`;
  const rows = [["low", "Low aerobic", "var(--z2)"], ["high", "High aerobic", "var(--z5)"], ["anaer", "Anaerobic", "var(--z6)"]];
  const short = rows.filter(([k]) => f[k] / total < FOCUS_TARGET[k][0]).map((r) => r[1].toLowerCase());
  const over = rows.filter(([k]) => f[k] / total > FOCUS_TARGET[k][1]).map((r) => r[1].toLowerCase());
  const msg = short.length ? `Short on ${short.join(" and ")}.` : over.length ? `A lot of ${over.join(" and ")}.` : "Balanced.";
  return `<div class="focus">${rows
    .map(([k, l, c]) => {
      const [a, b] = FOCUS_TARGET[k];
      return `<div class="frow"><span>${l}</span><div class="ftrack"><i class="fopt" style="left:${a * 100}%;width:${(b - a) * 100}%"></i><i class="fval" style="width:${Math.min(100, (f[k] / total) * 100)}%;background:${c}"></i></div><b>${f[k]}</b></div>`;
    })
    .join("")}<p class="note sm"><b>${msg}</b> Bars show each kind's share of your load over 4 weeks; the shaded part is a good range.</p></div>`;
}

const SRC = `Worked out by Watts Next the way Garmin does it, from your Garmin sleep, HRV, Body Battery, stress and activity load. Garmin doesn't share its own Training Readiness, status or load figures outside its app, so these are estimates and can differ a little from your watch.`;

// The Readiness page.
export function readinessPage({ base, athlete, url }, plan, snap, today, { fetched = false } = {}) {
  const r = plan?.readiness?.date === today ? plan.readiness : null;
  const reasons = r?.reasons?.length ? `<ul class="why">${r.reasons.map((x) => `<li class="${x.delta < 0 ? "neg" : "pos"}">${esc(x.text)}</li>`).join("")}</ul>` : "";
  const head = r
    ? `<div class="card ready"><div class="rhead"><div class="ring b-${r.band}" style="--v:${r.score}"><b>${r.score}</b></div><div><h2>${BAND_WORD[r.band]}</h2><p class="note" style="margin:0">${r.source === "garmin" ? "Garmin-style readiness" : "Watts Next readiness"}${snap?.recovery?.hours ? ` · recovery done in ${snap.recovery.hours} h` : ""}</p></div></div>${reasons}${readyTiles(snap, base, true)}</div>`
    : snap ? `<div class="card ready">${readyTiles(snap, base, true)}</div>` : "";
  const sec = [];
  if (!snap) {
    sec.push(`<div class="card"><p class="note" style="margin:0">${fetched ? "Garmin didn't answer just now. Try again in a minute." : "No Garmin data yet today."} Add your Garmin key in <a href="${base}/settings#garmin">Settings</a> if you haven't.</p></div>`);
  } else {
    if (snap.bb)
      sec.push(`<section class="ds card" id="bb"><div class="dh"><h3>Body Battery</h3><span class="kv"><b>${snap.bb.now}</b> now · high ${snap.bb.high ?? "–"} · low ${snap.bb.low}${snap.bb.overnight != null ? ` · <span class="gpos">+${snap.bb.overnight}</span> overnight` : ""}</span></div>${bbChart(snap.bb)}<p class="note sm">The last 24 hours. Blue band = sleep${(snap.bb.acts || []).length ? ", orange = activities" : ""}.</p></section>`);
    if (snap.sleep)
      sec.push(`<section class="ds card" id="sleep"><div class="dh"><h3>Sleep</h3><span class="kv"><b>${snap.sleep.score ?? "–"}</b> ${cap(snap.sleep.quality || "")} · ${hm(snap.sleep.secs / 60)}${snap.sleep.lastNight ? "" : ` · ${dShort(snap.sleep.d)}`}${snap.sleep.need ? ` · need ${hm(snap.sleep.need)}` : ""}</span></div>${sleepStages(snap.sleep)}${snap.sleep.nights.length > 1 ? `<h4>Last ${snap.sleep.nights.length} nights</h4>${sleepWeek(snap.sleep.nights)}` : ""}<p class="note sm">Garmin shares each night's stage totals but not the stage-by-stage timeline.</p></section>`);
    if (snap.hrv)
      sec.push(`<section class="ds card" id="hrv"><div class="dh"><h3>HRV status</h3><span class="kv"><b>${hrvWord(snap.hrv) || "–"}</b> · ${snap.hrv.d >= addDays(snap.date, -1) ? "last night" : dShort(snap.hrv.d)} ${snap.hrv.last} ms${snap.hrv.week ? ` · 7-day avg ${snap.hrv.week} ms` : ""}</span></div>${lineChart(snap.hrv.nights, { band: snap.hrv.lo && snap.hrv.hi ? [snap.hrv.lo, snap.hrv.hi] : null, bandLabel: `Baseline ${snap.hrv.lo}–${snap.hrv.hi} ms`, cls: "dots", label: "Overnight HRV, last 4 weeks", unit: " ms", name: "Last night", avgName: "7-day avg" })}<p class="note sm">Dots = each night's average, dashed = 7-day average, green band = your baseline.</p></section>`);
    if (snap.stress)
      sec.push(`<section class="ds card" id="stress"><div class="dh"><h3>Stress</h3><span class="kv"><b>${stressWord(snap.stress.roll)}</b> · 3-day avg ${Math.round(snap.stress.roll)}</span></div>${stressChart(snap.stress.days)}<p class="note sm">Bars = average stress each day, line = 3-day rolling average. It only lowers readiness when it stays high.</p></section>`);
    if (snap.load)
      sec.push(`<section class="ds card" id="load"><div class="dh"><h3>Acute load</h3><span class="kv"><b>${snap.load.acute}</b> ${loadWord(snap.load)}</span></div>${lineChart(snap.load.days.map((d) => [d[0], d[1]]), { h: 130, band: snap.load.hi ? [snap.load.lo, snap.load.hi] : null, bandLabel: `Optimal ${snap.load.lo}–${snap.load.hi}`, cls: "loadline", label: "Acute load, 4 weeks", name: "Acute load" })}<h4>Load focus · 4 weeks</h4>${focusBars(snap.load.focus)}</section>`);
    if (snap.status || snap.vo2 || snap.hr || snap.recovery) {
      const cells = [];
      if (snap.vo2?.bike != null) cells.push(`<div><span>VO2max (bike)</span><b>${Math.round(snap.vo2.bike)}</b>${spark((snap.vo2.trend || []).map((p) => p[1]))}</div>`);
      if (snap.vo2?.run != null) cells.push(`<div><span>VO2max (run)</span><b>${Math.round(snap.vo2.run)}</b></div>`);
      if (snap.recovery) cells.push(`<div><span>Recovery</span><b>${snap.recovery.hours ? `${snap.recovery.hours} h` : "Done"}</b>${snap.recovery.after ? `<em>after ${esc(snap.recovery.after)}</em>` : ""}</div>`);
      if (snap.ftp?.w || athlete?.ftp) cells.push(`<div><span>FTP</span><b>${snap.ftp?.w || athlete.ftp} W</b><em>${snap.ftp?.w ? "Garmin" : "Intervals.icu"}</em></div>`);
      if (snap.hr?.lthr) cells.push(`<div><span>LTHR</span><b>${snap.hr.lthr} bpm</b><em>Garmin</em></div>`);
      sec.push(`<section class="ds card" id="status"><div class="dh"><h3>Training status</h3><span class="kv"><b class="gpos">${esc(snap.status?.label || "–")}</b></span></div>${snap.status ? `<p class="note sm" style="margin:0 0 8px">${esc(snap.status.text)}</p>` : ""}<div class="gstats">${cells.join("")}</div></section>`);
    }
  }
  const q = url?.searchParams;
  const offer = offerCard(base, thresholdOffer(snap, athlete), { back: "readiness", done: q?.get("thr"), err: q?.get("threrr") });
  const when = snap?.at ? new Date(snap.at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: athlete?.timezone || "UTC" }) : null;
  return trainPage(
    base,
    "Readiness",
    `<p class="note" style="margin:0 0 6px"><a href="${base}/">‹ Today</a></p><h1>Readiness</h1><p class="sub">${dShort(today)} · from your Garmin data${when ? ` · updated ${when}` : ""}</p>${head}${offer}<div class="dgrid">${sec.join("")}</div><p class="note sm" style="margin-top:16px">${SRC}</p>`,
    { active: "" }
  );
}

