// Share a finished workout (Instagram Stories and the like): a stats card in the style of a sticker, drawn in the
// browser on a canvas. Copy or save it as a transparent PNG to paste over a story photo, or pick a photo here and
// get the photo with the card on it (1080×1920) to share straight to an app.
//
// The server works out what goes on the card (shareCard: title, up to four numbers, the graph's bars) and the page
// only draws it, so nothing leaves the browser: the photo is never uploaded.

import type { ShareCard } from "./apptypes.js";
import { sessionsOn } from "./adapt.js";
import { getLiftTraces, getRideTrace } from "./daily.js";
import { wattsPage } from "./layout.js";
import { garminName } from "./garmincredit.js";
import { LOGO_JS } from "./logo.js";
import { allSessions } from "./planweeks.js";
import { fmtPace, sportOf, zoneIn } from "./sport.js";
import { flatten, workoutById } from "./workouts.js";
import { scoreText } from "./score.js";
import type { Env } from "../types.js";

export type { ShareCard };

const creditOf = (x: any) => (x.sent ? { credit: garminName(x.device) } : {});
const MAX_BARS = 48;
/** Most numbers on the card at once (three rows of two). */
export const MAX_STATS = 6;
// The numbers there are, in card order; the first four are on by default.
const pick = (list: (string[] | null)[]): [string, string, boolean][] =>
  list.filter(Boolean).map((x, i) => [x![0], x![1], i < 4]);
const dateText = (d: string) =>
  new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
// 1:57 (h:mm), or 45 min under an hour.
const timeText = (s: number) => {
  const m = Math.round((s || 0) / 60);
  return m >= 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}` : `${m} min`;
};
const kmText = (km: number | null | undefined) => (km ? `${km.toFixed(km < 10 ? 2 : 1).replace(/\.?0+$/, "")} km` : "");

// Averages `values` (0 = a gap, left out) into at most MAX_BARS bars.
function squeeze(values: number[], n = MAX_BARS) {
  if (values.length <= n) return values.slice();
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const part = values
      .slice(Math.floor((i * values.length) / n), Math.floor(((i + 1) * values.length) / n))
      .filter((v) => v > 0);
    out.push(part.length ? part.reduce((a, b) => a + b, 0) / part.length : 0);
  }
  return out;
}

// One bar per minute on steady rides. Give short efforts their own bar even when
// the recorded 30-second averages have already blended them with recovery.
function rideProfile(steps: any[]) {
  const targets: number[] = [];
  const flat = flatten(steps);
  const seconds = Math.max(60, flat.reduce((sum, s) => sum + s.d, 0) / 96);
  for (const [i, s] of flat.entries()) {
    // The gap between bars represents a brief rest in a microinterval set.
    if (s.d < 30 && s.p <= 55 && flat[i - 1]?.p > 75 && flat[i - 1].d <= 30) continue;
    const count = Math.max(1, Math.round(s.d / seconds));
    for (let j = 0; j < count; j++) {
      const t = count === 1 ? 0.5 : j / (count - 1);
      targets.push(s.p ?? s.from + (s.to - s.from) * t);
    }
  }
  // Limit unusually dense custom workouts to what the sticker can display.
  const bars = squeeze(targets, 120);
  const top = Math.max(110, ...bars);
  return {
    graph: "plan" as const,
    bars: bars.map((p) => Math.max(0.05, p / top)),
    zones: bars.map((p) => zoneIn(p, "ride")),
  };
}

/** Structured rides show the workout profile. Otherwise prefer recorded power, then heart rate. */
export function shareBars(trace: any, w: any = null, sport = "ride"): Pick<ShareCard, "bars" | "zones" | "graph"> {
  if (sport === "ride" && w?.steps?.length) return rideProfile(w.steps);
  const ws: number[] = trace?.w || [];
  if (ws.some((v) => v > 0) && trace.ftp) {
    const b = squeeze(ws);
    const top = Math.max(...b, trace.ftp * 1.1);
    return {
      bars: b.map((v) => Math.max(0.05, v / top)),
      zones: b.map((v) => zoneIn((v / trace.ftp) * 100, "ride")),
      graph: "power",
    };
  }
  const hs: number[] = trace?.h || [];
  if (hs.filter((v) => v > 0).length > 1) {
    const b = squeeze(hs.filter((v) => v > 0)); // pauses and dropouts left out, as on the card's graph
    const vals = b.filter((v) => v > 0);
    const lo = Math.min(...vals) * 0.8,
      hi = Math.max(...vals);
    return {
      bars: b.map((v) => (v > 0 ? Math.max(0.05, (v - lo) / (hi - lo || 1)) : 0)),
      zones: b.map(() => 0),
      graph: "hr",
    };
  }
  if (w?.steps) {
    const pct: number[] = [];
    for (const s of flatten(w.steps))
      for (let t = 15; t < s.d; t += 30) pct.push(s.p != null ? s.p : s.from + ((s.to - s.from) * t) / s.d);
    const b = squeeze(pct);
    const top = Math.max(...b, 110);
    return { bars: b.map((v) => Math.max(0.05, v / top)), zones: b.map((v) => zoneIn(v, sport)), graph: "plan" };
  }
  return { bars: [], zones: [], graph: "" };
}

/**
 * The card for a day's finished planned workout (no id), or for one of its extra rides or runs (id).
 * trace: the workout's (KV watts:ride:<date>); traces: the extras' (getLiftTraces). Null when there's nothing done.
 */
export function shareCard(plan: any, date: string, trace: any, traces: any, id = ""): ShareCard | null {
  if (id) {
    const l = sessionsOn(plan, date).find((x: any) => x.id === id);
    if (!l) return null;
    if (l.kind !== "ride" && l.kind !== "run") return sessionCard(l, date, traces);
    const run = l.kind === "run";
    const km = l.dist ? l.dist / 1000 : 0;
    const pace =
      km && l.time
        ? run
          ? ["Pace", `${fmtPace(l.time / km)} /km`]
          : ["Speed", `${(km / (l.time / 3600)).toFixed(1)} km/h`]
        : null;
    const stats = pick([
      ["Time", timeText(l.time)],
      km ? ["Distance", kmText(km)] : null,
      pace,
      l.load ? ["Load", `${l.load} TSS`] : null,
      l.hr ? ["Heart rate", `${l.hr} bpm`] : null,
      l.maxHr ? ["Max HR", `${l.maxHr} bpm`] : null,
    ]);
    return {
      sport: run ? "run" : "ride",
      kicker: `${run ? "Run" : l.commute ? "Commute" : "Ride"} · ${dateText(date)}`,
      title: String(l.name || "").trim() || (run ? "Run" : l.commute ? "Commute" : "Ride"),
      stats,
      ...shareBars(traces?.[l.id], null, run ? "run" : "ride"),
      file: `watts-next-${date}-${run ? "run" : "ride"}`,
      ...creditOf(l),
    };
  }
  const s = allSessions(plan).find((x: any) => x.date === date && x.status === "done" && x.actual);
  if (!s) return null;
  const w = workoutById(s.workoutId);
  const a: any = s.actual,
    r = a.ride || {};
  const run = sportOf(w) === "run";
  const speed = !run && r.dist && a.time ? ["Speed", `${(r.dist / (a.time / 3600)).toFixed(1)} km/h`] : null;
  const stats = pick([
    ["Time", timeText(a.time)],
    r.dist ? ["Distance", kmText(r.dist)] : null,
    run ? (r.pace ? ["Pace", `${fmtPace(r.pace)} /km`] : null) : r.avg ? ["Avg power", `${r.avg} W`] : null,
    a.load || (a.load != null && !a.sent) ? ["Load", `${a.load} TSS`] : null, // Garmin doesn't send a load
    !run && r.np ? ["NP", `${r.np} W`] : null,
    r.hr ? ["Heart rate", `${r.hr} bpm`] : null,
    r.maxHr ? ["Max HR", `${r.maxHr} bpm`] : null,
    speed,
    a.score != null ? ["Workout score", scoreText(a.score)] : null,
  ]);
  return {
    sport: run ? "run" : "ride",
    kicker: `${run ? "Run" : "Ride"} · ${dateText(date)}`,
    title: w?.name || r.name || (run ? "Run" : "Ride"),
    stats,
    ...shareBars(trace, w, run ? "run" : "ride"),
    file: `watts-next-${date}`,
    ...creditOf(a),
  };
}

/** The card with the day's graphs read from storage. */
export const dayCard = async (env: Env, plan: any, date: string, id: string) =>
  shareCard(
    plan,
    date,
    id ? null : await getRideTrace(env, date),
    id ? await getLiftTraces(env, plan, date) : null,
    id,
  );

// A strength or other session (gym, physio, yoga...): no distance or power, so time, heart rate and load, with
// the heart rate as the bars. Titled with its name in Intervals.icu (Cardio, Physiotherapy...), like its day card.
const TYPE_WORDS: Record<string, string> = {
  Other: "Session",
  Workout: "Session",
  OpenWaterSwim: "Swim",
  VirtualRow: "Rowing",
  WeightTraining: "Strength",
};
const typeWord = (t: string) =>
  TYPE_WORDS[t] || (t ? String(t).replace(/([a-z])([A-Z])/g, (_, a, b) => `${a} ${b.toLowerCase()}`) : "Session");
function sessionCard(l: any, date: string, traces: any): ShareCard {
  const kind = l.kind === "gym" ? "Strength" : typeWord(l.type);
  const stats = pick([
    ["Time", timeText(l.time)],
    l.hr ? ["Heart rate", `${l.hr} bpm`] : null,
    l.load ? ["Load", `${l.load} TSS`] : null,
    l.maxHr ? ["Max HR", `${l.maxHr} bpm`] : null,
  ]);
  return {
    sport: "session",
    kicker: `${kind} · ${dateText(date)}`,
    title: String(l.name || "").trim() || kind,
    stats,
    ...shareBars(traces?.[l.id], null, "ride"),
    file: `watts-next-${date}-${kind.toLowerCase().replace(/\s+/g, "-")}`,
    ...creditOf(l),
  };
}

/** The Share page: the card's preview, its look (dark, light, clear, green), an optional photo, and Share / Copy / Save. */
export function sharePage(base: string, card: ShareCard, back: string) {
  const json = JSON.stringify(card).replace(/</g, "\\u003c");
  return wattsPage(
    base,
    "Share",
    <>
      <h1>Share your {card.sport}</h1>
      <div class="card share">
        <div class="sharebox" id="sharebox">
          <canvas
            id="sharecv"
            role="img"
            aria-label={`${card.title}: ${card.stats
              .filter((x) => x[2])
              .map(([k, v]) => `${k} ${v}`)
              .join(", ")}`}
          ></canvas>
        </div>
        <div class="shareopts">
          <div class="seg" role="radiogroup" aria-label="Look" data-opt="look">
            <button type="button" role="radio" aria-checked="true" data-v="dark">
              Dark
            </button>
            <button type="button" role="radio" aria-checked="false" data-v="light">
              Light
            </button>
            <button type="button" role="radio" aria-checked="false" data-v="clear">
              Clear
            </button>
            <button type="button" role="radio" aria-checked="false" data-v="green">
              Green
            </button>
          </div>
          <div class="seg" role="radiogroup" aria-label="Place on the photo" data-opt="pos" hidden>
            <button type="button" role="radio" aria-checked="false" data-v="top">
              Top
            </button>
            <button type="button" role="radio" aria-checked="false" data-v="mid">
              Middle
            </button>
            <button type="button" role="radio" aria-checked="true" data-v="bottom">
              Bottom
            </button>
          </div>
        </div>
        <div class="sharestats" role="group" aria-label="Numbers on the card">
          <span>Numbers on the card, in the order you pick them (up to {MAX_STATS})</span>
          <div class="chips">
            {card.stats.map(([k, , on], i) => (
              <button type="button" class="chip" aria-pressed={on ? "true" : "false"} data-i={String(i)}>
                <i aria-hidden="true">{on ? String(card.stats.slice(0, i + 1).filter((x) => x[2]).length) : ""}</i>
                {k}
              </button>
            ))}
          </div>
        </div>
        <div class="cardfoot">
          <span id="photonote">Add a photo to put the card on it, or share the card alone as a sticker.</span>
          <label class="btn ghost small" for="sharephoto" id="photobtn">
            Add photo
          </label>
          <button type="button" class="ghost small" id="photooff" hidden>
            Remove photo
          </button>
          <input type="file" id="sharephoto" accept="image/*" hidden />
        </div>
        <div class="sharebtns">
          <button type="button" id="sharego" hidden>
            Share
          </button>
          <button type="button" class="ghost" id="sharecopy">
            Copy
          </button>
          <button type="button" class="ghost" id="sharesave">
            Save
          </button>
        </div>
        <p class="note sm mx-0 mt-2.5 mb-0" id="sharemsg" role="status" aria-live="polite">
          For stories: tap Copy, open a new story and paste it in. The card comes in as a sticker you can move and
          resize.
        </p>
      </div>
      <p class="mt-3.5">
        <a href={back}>← Back</a>
      </p>
      <script type="application/json" id="share-data" dangerouslySetInnerHTML={{ __html: json }} />
      <script dangerouslySetInnerHTML={{ __html: SHARE_JS }} />
    </>,
    { active: null },
  );
}

// The card itself, for the page's script and for the app (app/tools/drawn.mjs). It reads D (the card), st.look and
// order (which numbers, in the order they're picked).
export const CARD_JS = `
var FONT = 'system-ui,-apple-system,"Segoe UI",Roboto,sans-serif';
var ZL = ["#d9473f", "#9aa0a6", "#4a7fe0", "#3aa565", "#e2b52b", "#ec8432", "#d9473f", "#b56ad8"],
  ZD = ["#e9594f", "#8b9297", "#5b8ff0", "#4cb977", "#e9c03f", "#f39447", "#e9594f", "#b56ad8"],
  // On the green card (the app icon's gradient): the zone colours brighter, heart rate bars white.
  ZG = ["#fff", "#b9c4c0", "#7fb2ff", "#6fe0a0", "#ffd34d", "#ff9d4d", "#ff6b5e", "#dda6ff"];
var LOOK = {
  dark: {
    bg: "rgba(24,27,27,.94)",
    inset: "rgba(255,255,255,.06)",
    ink: "#f2f4f3",
    mute: "rgba(242,244,243,.62)",
    z: ZD,
  },
  light: { bg: "rgba(255,255,255,.95)", inset: "rgba(23,25,26,.05)", ink: "#17191a", mute: "#676d70", z: ZL },
  clear: { bg: null, inset: null, ink: "#fff", mute: "rgba(255,255,255,.85)", z: ZD, shadow: 1 },
  green: {
    bg: ["#1f8260", "#125640"],
    inset: "rgba(0,0,0,.16)",
    ink: "#fff",
    mute: "rgba(255,255,255,.84)",
    z: ZG,
    brand: 1,
  },
};
function rr(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}
${LOGO_JS}
function lines(c, t, max, n) {
  var w = String(t).split(/\\s+/),
    out = [],
    cur = "";
  for (var i = 0; i < w.length; i++) {
    var s = cur ? cur + " " + w[i] : w[i];
    if (c.measureText(s).width > max && cur) {
      out.push(cur);
      cur = w[i];
    } else cur = s;
  }
  if (cur) out.push(cur);
  if (out.length > n) {
    out = out.slice(0, n);
    var l = out[n - 1];
    while (l && c.measureText(l + "…").width > max) l = l.slice(0, -1);
    out[n - 1] = l.replace(/\\s+$/, "") + "…";
  }
  return out;
}
// The card at (x,y), W wide (layout in units of W/1000). Returns its height; draw=false only measures.
function card(c, x, y, W, draw) {
  var L = LOOK[st.look],
    k = W / 1000,
    p = 56 * k,
    iw = W - 2 * p,
    yy = p,
    hasBars = D.bars.length > 0;
  c.save();
  c.translate(x, y);
  c.font = "750 " + Math.round(54 * k) + "px " + FONT;
  var tl = lines(c, D.title, iw, 2);
  var S = order.map(function (i) {
      return D.stats[i];
    }),
    gh = hasBars ? 220 * k : 0,
    rows = Math.ceil(S.length / 2);
  var H =
    p +
    (hasBars ? gh + 44 * k : 0) +
    34 * k +
    18 * k +
    tl.length * 64 * k +
    30 * k +
    rows * 128 * k +
    16 * k +
    40 * k +
    p;
  if (!draw) {
    c.restore();
    return H;
  }
  if (L.bg) {
    var bg = L.bg;
    if (L.brand) {
      bg = c.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, L.bg[0]);
      bg.addColorStop(1, L.bg[1]);
    }
    c.fillStyle = bg;
    rr(c, 0, 0, W, H, 48 * k);
    c.fill();
  }
  if (L.shadow) {
    c.shadowColor = "rgba(0,0,0,.45)";
    c.shadowBlur = 18 * k;
    c.shadowOffsetY = 2 * k;
  }
  if (hasBars) {
    if (L.inset) {
      c.fillStyle = L.inset;
      rr(c, p, yy, iw, gh, 26 * k);
      c.fill();
    }
    var n = D.bars.length,
      ip = 22 * k,
      bw = (iw - 2 * ip) / n,
      gap = Math.min(bw * 0.34, 8 * k),
      bh = gh - 2 * ip;
    for (var i = 0; i < n; i++) {
      var h = D.bars[i] * bh;
      if (h <= 0) continue;
      c.fillStyle = L.z[D.zones[i]] || L.z[3];
      rr(c, p + ip + i * bw + gap / 2, yy + ip + bh - h, bw - gap, h, Math.min((bw - gap) / 2, 5 * k));
      c.fill();
    }
    yy += gh + 44 * k;
  }
  c.textBaseline = "alphabetic";
  c.fillStyle = L.mute;
  c.font = "650 " + Math.round(26 * k) + "px " + FONT;
  if ("letterSpacing" in c) c.letterSpacing = Math.round(2 * k) + "px";
  c.fillText(D.kicker.toUpperCase(), p, yy + 26 * k);
  if ("letterSpacing" in c) c.letterSpacing = "0px";
  yy += 34 * k + 18 * k;
  c.fillStyle = L.ink;
  c.font = "750 " + Math.round(54 * k) + "px " + FONT;
  for (var j = 0; j < tl.length; j++) {
    c.fillText(tl[j], p, yy + 50 * k);
    yy += 64 * k;
  }
  yy += 30 * k;
  for (var s = 0; s < S.length; s++) {
    var cx = p + (s % 2) * (iw / 2),
      cy = yy + Math.floor(s / 2) * 128 * k;
    c.fillStyle = L.mute;
    c.font = "600 " + Math.round(26 * k) + "px " + FONT;
    c.fillText(S[s][0], cx, cy + 28 * k);
    c.fillStyle = L.ink;
    c.font = "750 " + Math.round(56 * k) + "px " + FONT;
    c.fillText(S[s][1], cx, cy + 92 * k);
  }
  yy += rows * 128 * k + 16 * k;
  var m = 40 * k;
  logo(c, p, yy, m, L.brand);
  c.fillStyle = L.ink;
  c.font = "700 " + Math.round(30 * k) + "px " + FONT;
  c.fillText("Watts Next", p + m + 16 * k, yy + 30 * k);
  if (D.credit) {
    c.fillStyle = L.mute;
    c.font = "600 " + Math.round(26 * k) + "px " + FONT;
    c.textAlign = "right";
    c.fillText(lines(c, D.credit, iw / 2, 1)[0], W - p, yy + 30 * k);
    c.textAlign = "left";
  }
  c.restore();
  return H;
}
`;

// Draws the card on a canvas (2D, no libraries). Sticker: 1000 px wide, height as needed, transparent around it.
// With a photo: 1080×1920, the photo filling it (cropped to fit), the card 74% wide at the top, middle or bottom
// (clear of Instagram's own bars).
export const SHARE_JS = `
(function () {
  var D = JSON.parse(document.getElementById("share-data").textContent);
  var cv = document.getElementById("sharecv"),
    box = document.getElementById("sharebox"),
    msg = document.getElementById("sharemsg");
  var st = { look: "dark", pos: "bottom", img: null };
  ${CARD_JS}
  function draw() {
    var c = cv.getContext("2d");
    if (st.img) {
      cv.width = 1080;
      cv.height = 1920;
      var im = st.img,
        s = Math.max(1080 / im.naturalWidth, 1920 / im.naturalHeight),
        w = im.naturalWidth * s,
        h = im.naturalHeight * s;
      c.drawImage(im, (1080 - w) / 2, (1920 - h) / 2, w, h);
      var W = 1080 * 0.74,
        H = card(c, 0, 0, W, false),
        x = (1080 - W) / 2;
      var y = st.pos === "top" ? 230 : st.pos === "mid" ? (1920 - H) / 2 : 1920 - H - 300;
      card(c, x, Math.max(40, y), W, true);
    } else {
      var W2 = 1000,
        H2 = card(c, 0, 0, W2, false);
      cv.width = W2;
      cv.height = Math.ceil(H2);
      card(cv.getContext("2d"), 0, 0, W2, true);
    }
    box.classList.toggle("photo", !!st.img);
    box.classList.toggle("dim", !st.img && st.look === "clear");
  }
  function blob() {
    return new Promise(function (ok) {
      st.img ? cv.toBlob(ok, "image/jpeg", 0.92) : cv.toBlob(ok, "image/png");
    });
  }
  function name() {
    return D.file + (st.img ? ".jpg" : ".png");
  }
  function say(t) {
    msg.textContent = t;
  }
  document.querySelectorAll(".seg").forEach(function (g) {
    g.addEventListener("click", function (e) {
      var b = e.target.closest("button");
      if (!b) return;
      g.querySelectorAll("button").forEach(function (x) {
        x.setAttribute("aria-checked", x === b ? "true" : "false");
      });
      st[g.dataset.opt] = b.dataset.v;
      draw();
    });
  });
  // The numbers go on the card in the order they were picked (top left first); each chip shows its place.
  var order = [];
  D.stats.forEach(function (x, i) {
    if (x[2]) order.push(i);
  });
  function chips() {
    document.querySelectorAll(".chip").forEach(function (b) {
      var at = order.indexOf(+b.dataset.i);
      b.setAttribute("aria-pressed", at >= 0 ? "true" : "false");
      b.querySelector("i").textContent = at >= 0 ? String(at + 1) : "";
    });
  }
  document.querySelectorAll(".chip").forEach(function (b) {
    b.addEventListener("click", function () {
      var i = +b.dataset.i,
        at = order.indexOf(i);
      if (at >= 0) order.splice(at, 1);
      else if (order.length >= ${MAX_STATS}) {
        say("The card fits ${MAX_STATS} numbers. Take one off first.");
        return;
      } else order.push(i);
      chips();
      draw();
    });
  });
  var inp = document.getElementById("sharephoto"),
    off = document.getElementById("photooff"),
    pb = document.getElementById("photobtn"),
    pos = document.querySelector("[data-opt=pos]"),
    note = document.getElementById("photonote");
  function photoUi() {
    var on = !!st.img;
    off.hidden = !on;
    pb.hidden = on;
    pos.hidden = !on;
    note.textContent = on
      ? "Your photo stays on this phone: nothing is uploaded."
      : "Add a photo to put the card on it, or share the card alone as a sticker.";
    copy.hidden = on;
    say(
      on
        ? "Share sends the photo with the card on it (1080×1920, story size). Or save it and post it from your photos."
        : "For stories: tap Copy, open a new story and paste it in. The card comes in as a sticker you can move and resize.",
    );
  }
  inp.addEventListener("change", function () {
    var f = inp.files && inp.files[0];
    if (!f) return;
    var im = new Image();
    im.onload = function () {
      st.img = im;
      draw();
      photoUi();
    };
    im.onerror = function () {
      say("That photo could not be opened. Try another one.");
    };
    im.src = URL.createObjectURL(f);
    inp.value = "";
  });
  off.addEventListener("click", function () {
    st.img = null;
    draw();
    photoUi();
  });
  var go = document.getElementById("sharego"),
    copy = document.getElementById("sharecopy"),
    save = document.getElementById("sharesave");
  var canFiles = !!(
    navigator.canShare && navigator.canShare({ files: [new File([""], "x.png", { type: "image/png" })] })
  );
  go.hidden = !canFiles;
  go.addEventListener("click", function () {
    blob()
      .then(function (b) {
        var f = new File([b], name(), { type: b.type });
        return navigator.share({ files: [f] });
      })
      .catch(function (e) {
        if (e && e.name !== "AbortError") say("Sharing didn't work here. Use Save, then post it from your photos.");
      });
  });
  copy.addEventListener("click", function () {
    if (!window.ClipboardItem || !navigator.clipboard || !navigator.clipboard.write) {
      say("This browser can't copy pictures. Use Save instead.");
      return;
    }
    navigator.clipboard.write([new ClipboardItem({ "image/png": blob() })]).then(
      function () {
        say("Copied. Open a new story and paste it in (tap and hold, then Paste).");
      },
      function () {
        say("Copying didn't work here. Use Save instead.");
      },
    );
  });
  save.addEventListener("click", function () {
    blob().then(function (b) {
      var a = document.createElement("a");
      a.href = URL.createObjectURL(b);
      a.download = name();
      document.body.appendChild(a);
      a.click();
      setTimeout(function () {
        URL.revokeObjectURL(a.href);
        a.remove();
      }, 1000);
    });
  });
  (document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve()).then(draw);
  draw();
})();
`;
