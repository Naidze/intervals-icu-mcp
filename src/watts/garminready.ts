// Garmin-style readiness, for a rider who signed in at Garmin.
//
// Garmin doesn't hand out its own Training Readiness, training status, recovery time or load. It does send what it builds
// readiness from: sleep, overnight HRV, Body Battery and daily stress (garminsent.ts). Watts Next works out the same kind
// of score from those and the rider's form on Intervals.icu, marked as an estimate.
//
// The day's snapshot (sentSnapshot) is saved per day (KV watts:garmin:<date>) by the daily run and shown on Today (tiles)
// and the Readiness page. garminReadiness() turns a snapshot (+ check-in) into the readiness score.

import { addDays } from "../util.js";
import { FEELINGS, SLEEP_LOW } from "./adapt.js";
import { bringGarminPast } from "./garminpast.js";
import { sentSnapshot } from "./garminsent.js";
import { getQuiet, putQuiet, steady } from "./kvquiet.js";
import type { Day, Env } from "../types.js";

const avg = (xs: any) => (xs.length ? xs.reduce((a: any, b: any) => a + b, 0) / xs.length : null);

/** What Garmin sent, condensed for `today` (the rider's local date). Null without a connection or with nothing recent. */
export async function garminSnapshot(env: Env, rider: any, today: Day, timed = (p: Promise<any>, f: any) => p.catch(() => f)) {
  if (!rider?.garminLink) return null;
  await timed(bringGarminPast(env, rider, today), null);
  return sentSnapshot(env, rider, today, timed);
}

const snapKey = (day: Day) => "watts:garmin:" + day;
// Written only when Garmin's numbers changed: a fetch that brings the same data only moves `at` (kept in memory,
// kvquiet.ts), so opening Today or Readiness every few minutes costs no KV writes.
const SNAP_VOLATILE = ["at"];
export const getSnapshot = (env: Env, day: Day) => getQuiet(env, snapKey(day), SNAP_VOLATILE).catch(() => null);
/** Whether two snapshots say the same, whenever they were read. */
export const sameSnapshot = (a: any, b: any) => steady(a, SNAP_VOLATILE) === steady(b, SNAP_VOLATILE);
export const putSnapshot = (env: Env, day: Day, s: any) => putQuiet(env, snapKey(day), s, SNAP_VOLATILE, { expirationTtl: 14 * 86400 });

// Garmin's training effect for each activity, kept per day (KV watts:te:<date>, 400 days) while riders used their own
// Garmin keys. Garmin doesn't send it to a connected app, so only days up to then have it.
const TE_UNTIL = "2026-12-31";
export const getTE = async (env: Env, day: Day) => (day > TE_UNTIL ? null : env.USERS.get<any>("watts:te:" + day, "json").catch(() => null));
// The Garmin activity behind an Intervals.icu one: started within 15 minutes, else the same name that day, else
// (for a ride or run with no start time saved) that day's biggest load of the same sport.
const startMsLocal = (x: any) => Date.parse(String(x || "").slice(0, 19) + "Z");
export function teFor(list: any, { start = null, name = null, sport = null }: any = {}) {
  if (!Array.isArray(list) || !list.length) return null;
  if (start) {
    const t = startMsLocal(start);
    const near = list.filter((a) => Math.abs(startMsLocal(a.startLocal) - t) <= 15 * 60e3).sort((a, b) => Math.abs(startMsLocal(a.startLocal) - t) - Math.abs(startMsLocal(b.startLocal) - t));
    if (near.length) return near[0];
    return null;
  }
  const byName = name && list.find((a) => a.name && a.name === name);
  if (byName) return byName;
  if (sport) {
    const re = sport === "run" ? /run/ : /cycl|bik|ride/;
    return list.filter((a) => re.test(a.type || "")).sort((a, b) => (b.load || 0) - (a.load || 0))[0] || null;
  }
  return null;
}
// Garmin's HRV status in lower case ("balanced", "unbalanced", "low", "poor"), or "" when it has none. Garmin sends
// "NONE" when it has too few recent nights for a status (after days without the watch), which is no status at all.
export const hrvStatus = (h: any) => {
  const s = String(h?.status || "").toLowerCase().replace(/_/g, " ");
  return s === "none" || s === "no status" ? "" : s;
};

// How last night's HRV reads today: { text, tone }, or null when there's nothing to judge it by. Garmin's status
// describes the 7-day average, so it stays "balanced" through one very low night. The night itself comes first here:
// outside the baseline it says so, and only a night inside it takes Garmin's status (a low week still counts then).
// What Garmin sends to a connected app has no status: then the 7-day average is held against the baseline here.
export const hrvVerdict = (h: any): { text: string; tone: "good" | "bad" | "" } | null => {
  if (h?.last == null) return null;
  if (h.lo && h.last < h.lo) return { text: "below your baseline", tone: "bad" };
  const st = hrvStatus(h);
  if (st && st !== "balanced") return { text: `7-day average ${st}`, tone: "bad" };
  if (!st && h.lo && h.week && h.week < h.lo) return { text: "7-day average below your baseline", tone: "bad" };
  if (h.hi && h.last > h.hi) return { text: "above your baseline", tone: "" };
  return st || h.lo ? { text: st || "normal", tone: "good" } : null;
};

/** A 3-day stress average above this counts against readiness, and its dot says so. */
export const STRESS_HIGH = 35;

// Garmin-style readiness 0-100 from a snapshot: sleep score, sleep history, HRV, form and stress history, close to
// Garmin's own factors. Needs at least two of sleep, HRV and Body Battery from last night
// (else null and Watts Next's own readiness is used). Check-in and sick/injured work as in readiness() (adapt.js).
// skipNight: last night is left out (night.ts): its sleep, HRV and Body Battery charge don't count, and the score
// rests on the earlier nights, form and stress.
export function garminReadiness(snap: any, checkin: any = null, { skipNight = false } = {}) {
  if (!snap) return null;
  const today = snap.date;
  const fresh = (d: Day) => d && d >= addDays(today, -1);
  const sleepOk = !skipNight && snap.sleep?.lastNight && snap.sleep.score != null;
  const hrvOk = !skipNight && snap.hrv && fresh(snap.hrv.d) && snap.hrv.last != null;
  const bbOk = !skipNight && snap.bb && snap.bb.high != null;
  if (!skipNight && [sleepOk, hrvOk, bbOk].filter(Boolean).length < 2) return null;
  if (skipNight && !snap.form && snap.stress?.roll == null) return null;

  const parts = []; // [weight, 0-100, reason text, delta-ish sign]
  const reasons = [];
  const why = (good: boolean, text: string) => reasons.push({ delta: good ? 1 : -1, text });
  if (sleepOk) {
    const s = snap.sleep.score;
    parts.push([0.25, s]);
    if (s < SLEEP_LOW) why(false, `sleep score ${s}`);
    else if (s >= 85) why(true, `sleep score ${s}`);
  }
  const hist = (snap.sleep?.nights || []).filter((n: any) => !skipNight || n.d !== today).slice(-3).map((n: any) => n.score).filter((v: any) => v != null);
  if (hist.length >= 2) {
    const h = avg(hist);
    parts.push([0.1, h]);
    if (h! < SLEEP_LOW) why(false, `poor sleep the last ${hist.length} nights`);
  }
  if (hrvOk) {
    const { last, week, lo, hi } = snap.hrv;
    // Last night and the 7-day average against the baseline, whichever is worse: one bad night counts today, and a
    // good night doesn't hide a low week.
    const against = (v: number) => (v < lo ? Math.max(15, 60 - ((lo - v) / lo) * 200) : v > hi ? 70 : 70 + Math.min(30, ((v - lo) / Math.max(1, hi - lo)) * 40));
    parts.push([0.2, lo && hi ? Math.min(against(last), against(week ?? last)) : 75]);
    const v = hrvVerdict(snap.hrv);
    if (v?.tone) why(v.tone === "good", `HRV ${last} ms, ${v.text}`);
  }
  if (bbOk) {
    const b = snap.bb.high;
    parts.push([0.1, b]);
    if (b < 40) why(false, `Body Battery only reached ${b}`);
    else if (b >= 80) why(true, `Body Battery ${b}`);
  }
  // Fitness minus fatigue stands in for Garmin's recovery time and load, with the limits of readiness() (adapt.ts).
  if (snap.form) {
    const f = snap.form.now;
    parts.push([0.27, f < -30 ? 20 : f < -20 ? 45 : f > 5 ? 90 : 80]);
    if (f < -20) why(false, f < -30 ? `form ${f}: very loaded` : `form ${f}`);
    else if (f > 5) why(true, `form +${f}: fresh`);
  }
  if (snap.stress?.roll != null) {
    const r = snap.stress.roll;
    parts.push([0.08, r <= 25 ? 90 : r <= STRESS_HIGH ? 70 : r <= 50 ? 45 : 25]);
    if (r > STRESS_HIGH) why(false, `stress ${Math.round(r)} on average the last 3 days`);
  }
  const wsum = parts.reduce((t, p) => t + p[0], 0);
  let score = parts.reduce((t, p) => t + p[0] * p[1], 0) / wsum;

  if (checkin) {
    const f = Number(checkin.feel);
    const d = { 5: 8, 4: 3, 3: 0, 2: -15, 1: -30 }[f];
    if (d) {
      score += d;
      reasons.push({ delta: d, text: `you feel ${FEELINGS[f].toLowerCase()}` });
    }
    if (checkin.sick) {
      score -= 60;
      reasons.push({ delta: -60, text: "you're sick or injured" });
    }
  }
  score = Math.max(0, Math.min(100, Math.round(score)));
  const band = checkin?.sick ? "rest" : score >= 65 ? "go" : score >= 45 ? "ease" : "rest";
  return { score, band, reasons, hasData: true };
}
