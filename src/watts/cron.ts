// What runs without a visit: the morning updates, the late ones and the hourly work.

import { type Env } from "../types.js";
import { HOURLY_CRON, localHour, runAndTell, tellPending, tellWeek, weekDue } from "./messages/notify.js";
import { addDays } from "../util.js";
import { listRiders, riderEnv, riderRecord, withClaudeKey } from "./account/rider.js";
import { athleteInfo, getOwner } from "./account/owner.js";
import { mayUseData } from "./account/consent.js";
import { MORNING, localDay } from "./today/visit.js";
import { loadPlan } from "./plan/sync.js";
import { report } from "./messages/alerts.js";
import { loadPush } from "./messages/push.js";
import { mailDue, tellMail } from "./garmin/history.js";
import { laterDue, morningDue, tellLater, tellMorning } from "./messages/reminders.js";

// The morning update of a plan comes with last night's data: the webhook (webhook.ts), the hourly check for messages
// (below) or the rider opening Today. This one, every hour at :20, is for a day when none of them did: from 10 in the
// rider's morning it retries the review. Riders tracking sleep still wait for the night to sync.
// The owner first, then up to RIDERS_PER_CRON approved riders who opened Watts Next in the last two weeks, most
// recent first. A Free-plan run may make only 50 requests, and each rider takes several (Intervals.icu, the AI coach);
// anyone left out gets theirs an hour later, or when they open Today.
const RIDERS_PER_CRON = 4;

const LATE_FROM = 10,
  LATE_TO = 14;

// D1's free plan allows 50 queries per run: a run stops before a rider it may not finish.
const queriesLeft = (env: Env) => 50 - ((env.USERS as any).used?.() || 0);

export async function scheduledWatts(env: Env, cron = "") {
  if (cron === HOURLY_CRON) return hourly(env);
  const since = addDays(new Date().toISOString().slice(0, 10), -14);
  const riders = Object.entries<any>(await listRiders(env))
    .filter(([, r]) => r.approved && String(r.seen) >= since)
    .sort(([, a], [, b]) => String(b.seen).localeCompare(String(a.seen)));
  let done = 0;
  for (const id of ["", ...riders.map(([id]) => id)]) {
    if (done > RIDERS_PER_CRON || queriesLeft(env) < 18) break;
    try {
      const rec = id ? await riderRecord(env, id) : await getOwner(env);
      if (!rec || (id && !mayUseData(rec))) continue;
      const renv = riderEnv(env, id);
      const athlete = await athleteInfo(renv, rec).catch(() => null);
      const today = localDay(athlete?.timezone),
        hour = localHour(athlete?.timezone);
      if (hour < LATE_FROM || hour > LATE_TO) continue;
      const plan = await loadPlan(renv);
      if (!plan || plan.adaptedOn === today) continue;
      done++;
      await runAndTell((await withClaudeKey(env, renv, id, rec)).env, rec, today, athlete?.timezone, {
        force: true,
        athlete,
      });
    } catch (e: any) {
      await report(env, MORNING, e);
    }
  }
}

// Every hour: the messages that go by the rider's clock (the Sunday review in notify.ts, the reminders in
// reminders.ts), for the owner and every approved rider with notifications on. Whether any is due shows in the push
// record; only then is more read. A run stops after HOURLY_WORK (a morning message may need the daily run, so it
// counts double); the next hour does the rest, except reminders tied to one hour, which come first.
const HOURLY_WORK = 5;

async function hourly(env: Env, now = Date.now()) {
  const riders = await listRiders(env);
  const all = ["", ...Object.keys(riders).filter((id) => riders[id].approved)];
  // A run that has to stop early would always leave out the same riders: each hour starts with the next one.
  const from = Math.floor(now / 3600e3) % all.length;
  const ids = [...all.slice(from), ...all.slice(0, from)];
  const pushes = await Promise.all(ids.map((id) => loadPush(riderEnv(env, id))));
  const jobs: {
    id: string;
    rec: any;
    renv: Env;
    athlete: any;
    today: string;
    hour: number;
    later: boolean;
    morning: boolean;
    mail: boolean;
  }[] = [];
  for (const [i, id] of ids.entries()) {
    const push = pushes[i];
    if (!push.subs.length) continue;
    if (queriesLeft(env) < 18) break;
    try {
      const rec = id ? await riderRecord(env, id) : await getOwner(env);
      if (!rec || (id && !mayUseData(rec))) continue;
      const renv = riderEnv(env, id);
      const athlete = await athleteInfo(renv, rec).catch(() => null);
      const today = localDay(athlete?.timezone),
        hour = localHour(athlete?.timezone);
      const later = !!laterDue(push, today, hour),
        morning = morningDue(push, today, hour);
      const week = weekDue(today, hour) && !push.off?.includes("week") && push.sent?.week !== today;
      const mail = mailDue(push, today, hour);
      if (later || morning || week || mail || push.pending)
        jobs.push({ id, rec, renv, athlete, today, hour, later, morning, mail });
    } catch (e: any) {
      await report(env, "The hourly check for messages", e);
    }
  }
  let work = 0;
  for (const j of jobs.sort((a, b) => Number(b.later) - Number(a.later))) {
    const cost = j.morning ? 2 : 1;
    if (work + cost > HOURLY_WORK || queriesLeft(env) < (j.morning ? 18 : 12)) continue;
    work += cost;
    const { renv, rec, today, hour, athlete } = j,
      tz = athlete?.timezone;
    try {
      if (weekDue(today, hour)) await tellWeek(renv, rec, today, athlete);
      if (j.morning)
        await tellMorning((await withClaudeKey(env, renv, j.id, rec)).env, rec, today, tz, { athlete }, hour);
      if (j.later) await tellLater(renv, rec, today, athlete, hour);
      if (j.mail) await tellMail(renv, today, hour);
      await tellPending(renv, today, tz, hour);
    } catch (e: any) {
      await report(env, "Sending messages", e);
    }
  }
}
