import assert from "node:assert/strict";
import { loadScore, readinessV2 } from "../src/watts/readiness/readiness-v2.js";
import { recoveryDemand } from "../src/watts/readiness/recovery.js";

// Synthetic borderline Go case with several recovery warnings.
const date = "2026-04-04";
const d = (n) => "2026-04-0" + n;
const snap = {
  date,
  form: { now: -10 },
  hrv: { d: date, last: 60, week: 62, lo: 65, hi: 100 },
  sleep: { lastNight: true, score: 76, nights: [94, 86, 81, 76].map((score, i) => ({ d: d(i + 1), score })) },
  bb: { high: 38, overnight: 33 },
  stress: { roll: 39, days: [42, 40, 46, 31].map((v, i) => [d(i + 1), v]) },
};
const form = { ctl: 40, atl: 50 };
const gym = { type: "WeightTraining", moving_time: 3600, start_date_local: d(3) + "T17:00:00" };
const score = (patch = {}, activities = [gym], checkin = null) =>
  readinessV2({ ...snap, ...patch }, form, activities, checkin);

const result = score();
assert.ok(result.score <= 59);
assert.equal(result.caps.combined, 59);
assert.equal(result.parts.history, 87);
assert.equal(result.parts.stress, 54.7);
assert.equal(score({}, [gym], { feel: 5 }).score, 59);
assert.ok(score({}, [], { sick: true }).score <= 44);
assert.ok(result.score < score({ stress: null }, []).score);
assert.equal(score({ bb: { high: 90, wake: 31 } }).parts.battery, 31);
assert.equal(score({ hrv: { ...snap.hrv, d: d(3) } }).parts.hrv, undefined);
assert.equal(score({ sleep: null, hrv: null }).confidence, "low");
assert.ok(score({}, null).missing.includes("recovery"));
assert.equal(score({}, null).confidence, "low");
assert.ok(loadScore(30, 40) < loadScore(80, 90));
assert.ok(loadScore(22, 42) - loadScore(22, 43) < 3);
assert.equal(loadScore(0, 0), 80);
const now = Date.parse(date + "T08:00:00Z");
const remaining = (acts, offset = 0) => recoveryDemand(acts, now + offset * 3600000);
assert.ok(remaining([gym]) > remaining([gym], 6));
assert.ok(remaining([gym]) > remaining([{ ...gym, type: "Ride", icu_intensity: 60 }]));
assert.ok(remaining([gym, { ...gym, start_date_local: d(3) + "T08:00:00" }]) > remaining([gym]));
assert.equal(remaining([gym], 73), 0);
assert.equal(remaining([gym], -16), 0);
assert.equal(remaining([{}]), null);
console.log("Readiness V2 shadow replay passed", result.score);

import { nightSignals } from "../src/watts/garmin/garminsent.js";
const rows = [
  [d(2), 50, 55, 53, 93],
  [d(3), 49, 54, 53, 93],
];
const sustained = score({ hrv: { ...snap.hrv, nights: rows } });
assert.equal(sustained.signals.lowNights, 3);
assert.equal(score({ hrv: { ...snap.hrv, days: rows } }).parts.hrv, result.parts.hrv - 10);
assert.equal(score({ hrv: { ...snap.hrv, nights: rows.slice(0, 1) } }).signals.lowNights, 1);
const curtailed = score({ sleep: { ...snap.sleep, nights: snap.sleep.nights.map((n) => ({ ...n, secs: 6 * 3600 })) } });
assert.equal(curtailed.signals.debt, 5.15);
assert.equal(curtailed.parts.sleep, 66);
assert.equal(curtailed.parts.history, 66.4);
const start = 100000;
const pts = [
  [start, 7],
  [start + 7200, 40],
];
const readings = Array.from({ length: 8 }, (_, i) => [start + i * 900, 48]);
const night = (pts, readings) =>
  nightSignals(
    [
      [d(3), { stress: { pts: pts.slice(0, 1), readings: readings.slice(0, 3) } }],
      [date, { sleep: { start, secs: 7200 }, stress: { pts: pts.slice(1), readings: readings.slice(3) } }],
    ],
    date,
  );
assert.deepEqual(night(pts, readings), { day: date, wake: 40, recharge: 33, stress: 48 });
assert.equal(night(pts.slice(1), readings.slice(0, 2)).recharge, null);
assert.equal(night(pts, readings.slice(0, 2)).stress, null);
const recoveryNights = [55, 42, 29].map((recharge, i) => ({ day: d(i + 2), wake: 34, recharge, stress: 48 }));
const trend = score({ recoveryNights });
assert.ok(trend.signals.falling && trend.parts.battery < result.parts.battery);
assert.ok(trend.parts.stress < result.parts.stress);
assert.equal(score({ recoveryNights: recoveryNights.slice(1) }).signals.falling, false);
console.log("Readiness trends and history passed");

import { sleepDebt } from "../src/watts/readiness/sleep-debt.js";
import { snapRows, icuRows } from "../src/watts/readiness/readypage.js";
import { readinessData } from "../src/watts/readiness/numbersdata.js";
const nights = [7, 9, 6, 7.5].map((h, i) => ({ d: d(i + 1), secs: h * 3600, score: 75 }));
const sleep = { ...nights.at(-1), lastNight: true, nights };
assert.deepEqual(sleepDebt(nights, date), { minutes: 137, count: 4 });
assert.equal(sleepDebt(nights, date, true).minutes, 107);
assert.equal(sleepDebt(nights.slice(0, 2), date).minutes, 0);
assert.equal(
  sleepDebt(
    [nights[0], nights[0], { d: d(2), secs: 0 }, { d: "2026-03-15", secs: 18000 }, { d: d(5), secs: 18000 }],
    date,
  ),
  null,
);
assert.equal(Math.round(score({ sleep }).signals.debt * 60), 107);
assert.equal(score({ sleep: { ...sleep, score: null }, hrv: null, bb: null }).confidence, "low");
for (const rows of [snapRows, icuRows]) {
  const debt = rows({ sleep, date }).find((r) => r.id === "sleep-debt");
  assert.equal(debt.v, "2h 17m");
  assert.match(debt.sub, /4 of 14 nights/);
  assert.equal(rows({ sleep, date }, true).find((r) => r.id === "sleep-debt").v, "1h 47m");
}
const app = readinessData({ env: {}, athlete: { timezone: "UTC" } }, null, { date, sleep }, null, date, false);
assert.equal(app.blocks.find((b) => b.of?.id === "sleep-debt").of.value, "2h 17m");
console.log("Sleep balance, web and app checks passed");

import { napSeconds, parseTarget, learnedTarget, sleepAdvice } from "../src/watts/readiness/sleep-debt.js";
assert.equal(parseTarget("7:50"), 470);
assert.equal(parseTarget("7:60"), null);
assert.equal(parseTarget("12:01"), null);
assert.equal(napSeconds(0, [{ napStartTimeInSeconds: 1, napDurationInSeconds: 1200 }]), 0);
assert.equal(napSeconds(undefined, [{ napStartTimeInSeconds: 1, napDurationInSeconds: -5 }]), undefined);
const napNights = nights.map((n, i) => ({ ...n, napSecs: i === 1 ? 1800 : 0 }));
const rested = { date, sleep: { ...sleep, nights: napNights } };
assert.equal(sleepDebt(napNights, date).minutes, 111);
assert.equal(sleepAdvice(rested, 470).debt.minutes, 76);
assert.equal(sleepAdvice(rested, 470).tonight, 485);
assert.equal(sleepAdvice(rested, 470, false, 20).tonight, 505);
assert.equal(sleepAdvice({ ...rested, hrv: { days: [...rows, [date, 49, 51, 53, 93]] } }, 470).tonight, 495);
assert.equal(sleepAdvice({ ...rested, hrv: { days: rows } }, 470, true).hrvExtra, 0);
const previous = Array.from({ length: 7 }, (_, i) => ({ d: "2026-03-" + (20 + i), score: 88, secs: 28200 }));
const normal = previous.map((n) => [n.d, 65, 65, 52, 80]);
assert.equal(learnedTarget(previous, normal, date), 470);
assert.equal(learnedTarget(previous, normal.slice(1), date), null);
assert.equal(
  learnedTarget(
    previous.map((n, i) => (i ? n : { ...n, score: 60 })),
    normal,
    date,
  ),
  null,
);
const learned = { ...rested, sleep: { ...rested.sleep, learned: 470 } };
assert.equal(sleepAdvice(learned).baseline, 470);
assert.equal(sleepAdvice(learned, 500).baseline, 500);
const manual = readinessV2({ ...snap, ...rested }, form, [gym], null, 470);
assert.equal(manual.signals.baseline, 470);
assert.equal(Math.round(manual.signals.debt * 60), 56);
assert.ok(manual.signals.training > 0);
// The trend: made-up nights in hours, the last one on `date`.
const { debtTrend } = await import("../src/watts/readiness/sleep-debt.js");
const { addDays } = await import("../src/util.js");
const slept = (...hours) =>
  hours.map((h, i) => ({ d: addDays(date, i - hours.length + 1), secs: h * 3600 })).filter((n) => n.secs);
const week = (h, n = 7) => Array(n).fill(h);
const says = (...hours) => debtTrend(slept(...hours), date).status;
assert.equal(says(...week(8, 27)), "Caught up");
assert.equal(says(...week(8, 20), ...week(7, 3)), "Building up");
assert.equal(says(...week(7, 34)), "Holding steady");
assert.equal(says(...week(7, 31), 9, 9, 9), "Catching up");
assert.equal(says(...week(8, 20), 4, 4, 4, ...week(7.9, 7)), "Easing", "old short nights fading isn't catching up");
const after = (n) => sleepDebt(slept(...week(8, 13), 7, ...week(8, n)), date).minutes;
assert.deepEqual([0, 7, 13].map(after), [60, 30, 4], "one hour missing fades from day to day");
assert.equal(after(14), 0, "and is gone after two weeks");
assert.equal(sleepDebt(slept(...week(7, 7), ...week(9, 7)), date).minutes, 0, "extra sleep pays debt back");
assert.equal(debtTrend(slept(...week(7, 9)), date), null, "too few nights to draw");
const gap = debtTrend(slept(...week(7, 14), 0, 0, 0, 0, 0, ...week(7, 11)), date);
assert.ok(
  gap.days.length < 17 && gap.days.at(-1).d === date && gap.days.every((x) => x.d <= date),
  "mornings with too few nights are left out",
);
const long = debtTrend(slept(...week(7, 34)), date);
assert.equal(long.days.length, 21);
assert.equal(
  long.days.at(-1).debt,
  sleepDebt(slept(...week(7, 34)), date).minutes,
  "the graph ends on the number in the row",
);
assert.equal(
  debtTrend(slept(...week(8, 20), 2), date, true).days.at(-1).debt,
  0,
  "a night left out of readiness is left out here too",
);
const trendSnap = { date, sleep: { ...sleep, nights: slept(...week(7, 7)), month: slept(...week(7, 14), 9, 9, 9) } };
const trendCard = readinessData(
  { env: {}, athlete: { timezone: "UTC" } },
  null,
  trendSnap,
  null,
  date,
  false,
).blocks.find((b) => b.of?.id === "sleep-debt").of;
assert.equal(trendCard.text, "Catching up");
assert.ok(
  trendCard.line.length &&
    trendCard.inside.some((b) => b.kind === "chart" && b.chart.lines[0].pieces.length && b.chart.points.length),
  "the app gets the small and the big graph",
);
console.log("Personal sleep estimates and naps passed");
import { sleepTrainingMinutes } from "../src/watts/readiness/sleep-debt.js";
const ride = { start_date_local: date + "T10:00:00", icu_training_load: 60 };
assert.equal(sleepTrainingMinutes([ride], date, 30), 10);
assert.equal(sleepTrainingMinutes([ride], d(5), 30), 5);
assert.equal(sleepTrainingMinutes([ride], d(3), 30), 0);
const suggestion = readinessData(
  { env: {}, athlete: { timezone: "UTC", sleepTarget: 470 } },
  null,
  null,
  { ...learned, sleepTraining: 10 },
  date,
  false,
);
const card = suggestion.blocks.find((b) => b.of?.id === "sleep-debt").of;
assert.equal(card.value, "1h 16m");
assert.equal(card.inside.find((b) => b.kind === "label").text, "Tonight · 8h 15m");
assert.ok(
  card.inside.some((b) => b.text?.startsWith("Each night counts a little less")),
  "the app explains how a night fades",
);

import { verdict } from "../src/watts/readiness/readiness-model.js";
assert.equal(verdict(result).band, "ease");
assert.ok(verdict(result).reasons.some((r) => r.text.includes("HRV")));
assert.equal(verdict(score({}, [], { sick: true })).band, "rest");
const sparse = readinessV2({ date }, {}, null);
assert.equal(sparse.score, 65);
assert.equal(sparse.reserve, 60);
assert.equal(sparse.confidence, "low");
assert.equal(verdict(readinessV2({ date }, {}, null, { sick: true })).band, "rest");
assert.equal(verdict(readinessV2({ date }, {}, null, { feel: 1 })).band, "rest");
assert.ok(readinessV2({ date, sleep: { lastNight: true, score: 100, nights: [] } }, {}, null).score < 80);
import { readinessLevel } from "../src/watts/readiness/readiness-model.js";
assert.equal(new Set([0, 25, 45, 55, 65, 85].map(readinessLevel)).size, 6);
const view = readinessData(
  { env: {} },
  { weeks: [], readiness: { date, score: 55, band: "ease", model: "v2", shadow: result } },
  null,
  null,
  date,
  false,
);
assert.ok(!view.blocks.some((b) => /calculated|comparison/i.test(b.name)));
