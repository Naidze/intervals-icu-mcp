// The daily adaptation run: read recovery data and recent rides, adjust the plan, and roll the sync window on.
// Runs from the Worker's cron trigger each morning, when the Today page opens on a new day, and after a check-in.

import { garminGet } from "../garmin/api.js";
import { intervals } from "../intervals/api.js";
import { garminFor } from "../users.js";
import { addDays } from "../util.js";
import { adaptToday, applyRpe, applyRuns, isRun, logChanges, markCompletion, readiness } from "./adapt.js";
import { dailyNote, hasCoachAI } from "./gemini.js";
import { aiAdapt } from "./aidaily.js";
import { loadPlan, savePlan, syncPlan } from "./sync.js";

const checkinKey = (day) => "train:checkin:" + day;
export const getCheckin = (env, day) => env.USERS.get(checkinKey(day), "json");
export const putCheckin = (env, day, c) => env.USERS.put(checkinKey(day), JSON.stringify(c), { expirationTtl: 60 * 86400 });

// Garmin's own Body Battery peak and sleep score for the day, when the owner added a Garmin key.
async function garminToday(env, owner, today) {
  const g = garminFor(owner);
  if (!g) return null;
  const [sum, sleep] = await Promise.all([
    garminGet(env, g, `/usersummary-service/v2/dailysummaries?startDate=${today}&endDate=${today}`).catch(() => null),
    garminGet(env, g, `/sleep-service/sleep/dailySleepSummariesByDate?startDate=${today}&endDate=${today}`).catch(() => null),
  ]);
  const s = Array.isArray(sum) ? sum[0] : sum;
  const sl = Array.isArray(sleep) ? sleep[0] : sleep;
  const out = { bodyBattery: s?.bodyBatteryHighestValue ?? null, sleepScore: sl?.sleepScore ?? sl?.sleepScores?.overall?.value ?? null };
  return out.bodyBattery == null && out.sleepScore == null ? null : out;
}

// force: run even if it already ran today (after a check-in). fresh: also write today's note again (Refresh on
// Today, e.g. after the watch synced sleep and HRV later). Returns the plan (or null without one).
export async function runDaily(env, owner, today, { force = false, fresh = false, athlete = null } = {}) {
  const plan = await loadPlan(env);
  if (!plan || !owner) return plan;
  if (plan.adaptedOn === today && !force) return plan;
  const [wellness, acts, garmin, checkin] = await Promise.all([
    intervals(owner.apiKey, `/athlete/0/wellness?oldest=${addDays(today, -28)}&newest=${today}`).catch(() => []),
    intervals(owner.apiKey, `/athlete/0/activities?oldest=${addDays(today, -7)}&newest=${today}`).catch(() => null),
    garminToday(env, owner, today).catch(() => null),
    getCheckin(env, today),
  ]);
  const days = (Array.isArray(wellness) ? wellness : []).filter((d) => d && d.id <= today).sort((a, b) => String(a.id).localeCompare(String(b.id)));
  // Today's record may not exist yet early in the morning: then readiness rests on the check-in and form only.
  if (!days.length || days[days.length - 1].id !== today) days.push({ id: today, ...(days.length ? { ctl: days[days.length - 1].ctl, atl: days[days.length - 1].atl } : {}) });
  // Strength sessions show up as WeightTraining activities (logged by the watch or the strength coach's app).
  const lifted = (d) => (Array.isArray(acts) ? acts : []).some((a) => a.type === "WeightTraining" && String(a.start_date_local || "").startsWith(d));
  const strength = lifted(addDays(today, -1)) ? "yesterday" : lifted(today) ? "today" : null;
  const ranYesterday = (Array.isArray(acts) ? acts : []).filter((a) => isRun(a) && String(a.start_date_local || "").startsWith(addDays(today, -1)));
  const run = ranYesterday.length ? { time: ranYesterday.reduce((t, a) => t + (a.moving_time || 0), 0), load: Math.round(ranYesterday.reduce((t, a) => t + (a.icu_training_load || 0), 0)) } : null;
  const ready = readiness(days, garmin, checkin, { strength, run });
  plan.readiness = { date: today, at: new Date().toISOString(), score: ready.score, band: ready.band, reasons: ready.reasons, form: ready.form, garmin: !!garmin, checkin: checkin || null };
  const facts = Array.isArray(acts) ? [...markCompletion(plan, acts, today), ...applyRuns(plan, acts, today)] : [];
  // With AI daily adjustments on, the AI coach decides (checked against the rules); otherwise, or when it
  // can't answer, the rules adapt today's ride to readiness.
  const ai = plan.aiDaily && hasCoachAI(env) ? await aiAdapt(env, plan, today, ready, athlete, checkin).catch(() => null) : null;
  plan.readiness.by = plan.aiDaily ? (ai ? "ai" : "rules-fallback") : "rules";
  const changes = [...facts, ...(ai ? ai.changes : adaptToday(plan, today, ready))];
  logChanges(plan, changes, today);
  plan.adaptedOn = today;
  if (ai?.note) plan.note = { date: today, text: ai.note };
  // Gemini's note for the day: once a day, and again when the plan changed.
  else if (hasCoachAI(env) && (fresh || plan.note?.date !== today || changes.length)) {
    const text = await dailyNote(env, plan, today, athlete).catch(() => null);
    if (text) plan.note = { date: today, text };
  }
  try {
    await syncPlan(owner.apiKey, plan, today);
  } catch {
    // Calendar sync failed: the plan is still saved and the next run tries again.
  }
  await savePlan(env, plan);
  return plan;
}

export async function recordRpe(env, owner, date, rpe, today) {
  const plan = await loadPlan(env);
  if (!plan) return;
  const changes = applyRpe(plan, date, rpe, today);
  logChanges(plan, changes, today);
  if (changes.length && owner) await syncPlan(owner.apiKey, plan, today).catch(() => null);
  await savePlan(env, plan);
}
