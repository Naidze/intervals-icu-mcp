// Telling the owner when something breaks, by email (mail.tsx), or as a notification when the email can't go out.
//
//   report()    called where an error is caught. Counted in the database table `errors`, one row per kind.
//   watch()     every hour (WATCH_CRON): what the Worker can't catch itself. Timed jobs that stopped running, and
//               requests Cloudflare cut off.
//   UptimeRobot   from outside: the site not answering at all (README.md, "Error alerts").
//
// So a repeated error can't flood anyone or use up the free limits: one email per kind a day, at most MAX_MAILS a day in
// all, and each Worker instance notes the same kind at most every 10 minutes. Trouble at another service that usually
// passes by itself (a timeout, Intervals.icu down) is only told from its third time.
// Errors are kept without names, addresses or athlete ids, for 30 days.

import type { D1Database } from "@cloudflare/workers-types";
import { withTables, type Place } from "../db/schema.js";
import { putRow, readRows, stamp, wattsStore } from "../db/store.js";
import type { Env } from "../types.js";
import { whereOf } from "../util.js";
import { workerCrashes } from "./aiusage.js";
import { mailAlert, reason } from "./mail.js";
import { loadPush, sendAll } from "./push.js";

export const WATCH_CRON = "40 * * * *";
const MAX_MAILS = 5;
const DAY = 86400,
  NOTE_EVERY = 600; // seconds
const PASSING = /time[d ]?-?out|too long|didn't answer|network|connection|fetch failed|overloaded|\b(429|50\d|52\d)\b/i;
const PASSING_TIMES = 3;
const ago = (seconds: number) => stamp(Date.now() / 1000 - seconds);

// The error without what may be about a person: addresses, athlete ids, what's after ? in links, bits of an answer.
export const cleanError = (e: any) =>
  reason(e)
    .replace(/(https?:\/\/[^\s?#"']+)[?#][^\s"']*/g, "$1")
    .replace(/\bi\d{3,}\b/g, "(id)")
    .replace(/(["'`]).*\1(\.\.\.)?( is not valid JSON)/s, "the text$3")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 240) || "no reason given";
const kindOf = (what: string, message: string) =>
  (/\bD1_|\bD1 /.test(message) ? "database" : what) + ": " + message.replace(/[0-9a-f]{8,}|\d+/gi, "#").slice(0, 160);

// Per Worker instance: when a kind was last noted, and how often it happened since.
const noted = new Map<string, { at: number; n: number }>();
let dbDown = 0;
export const resetAlerts = () => (noted.clear(), (dbDown = 0));

/** Something failed: log it, count it, and tell the owner if it's time to. Never throws. */
export async function report(env: Env, what: string, e: any) {
  const message = cleanError(e);
  console.log(`${what} failed:`, String(e?.message || e).slice(0, 500), whereOf(e));
  const db = env.WATTS_DB;
  if (!db) return; // previews and tests
  const kind = kindOf(what, message),
    now = Date.now() / 1000,
    was = noted.get(kind);
  if (was && now - was.at < NOTE_EVERY) return void was.n++;
  if (noted.size > 200) noted.clear();
  noted.set(kind, { at: now, n: 0 });
  try {
    await count(db, kind, what, message, 1 + (was?.n || 0));
    const told = await claim(db, kind, PASSING.test(message) ? PASSING_TIMES : 1);
    if (!told) return;
    const ok = await tell(env, {
      title: `${what} failed`,
      lead:
        told.times > 1
          ? `It has failed ${told.times} times since ${told.first_at.slice(0, 16)} UTC.`
          : "It failed once so far.",
      detail: message,
      foot: `You won't hear about this one again for a day.${told.mails >= MAX_MAILS ? " This is the last alert for the next few hours, however many more errors there are; Settings has them all." : ""}`,
    });
    // Not told after all: the next time it fails tries again.
    if (!ok)
      await withTables(db, () => db.prepare("UPDATE errors SET told_at = NULL WHERE kind = ?1").bind(kind).run());
  } catch (x) {
    noted.delete(kind);
    console.log("error not counted:", String((x as any)?.message || x));
    await tellDatabaseDown(env, cleanError(x));
  }
}

/** The rider's Intervals.icu calendar couldn't be updated; the next sync tries again. A rider who disconnected the app
 *  there is no fault of ours: only logged. */
export const calendarFailed = (env: Env, e: any) =>
  e?.status === 401
    ? console.log("calendar not updated: Intervals.icu isn't connected any more")
    : report(env, "Updating the Intervals.icu calendar", e);

// Counting starts over after a quiet day.
const count = (db: D1Database, kind: string, what: string, message: string, n: number) =>
  withTables(db, () =>
    db
      .prepare(
        `INSERT INTO errors (kind, what, message, times, first_at, last_at) VALUES (?1, ?2, ?3, ?4, ?5, ?5) ON CONFLICT DO UPDATE SET message = excluded.message,
        times = CASE WHEN last_at < ?6 THEN excluded.times ELSE times + excluded.times END, first_at = CASE WHEN last_at < ?6 THEN excluded.first_at ELSE first_at END, last_at = excluded.last_at`,
      )
      .bind(kind, what, message, n, stamp(), ago(DAY))
      .run(),
  );

// Whether to tell the owner now. One statement, so of several instances at the same moment only one gets a yes.
async function claim(db: D1Database, kind: string, min: number) {
  const { results } = await db
    .prepare(
      `UPDATE errors SET told_at = ?2 WHERE kind = ?1 AND times >= ?4 AND (told_at IS NULL OR told_at < ?3) AND (SELECT count(*) FROM errors WHERE told_at >= ?3) < ?5
      RETURNING times, first_at, (SELECT count(*) FROM errors WHERE told_at >= ?3) AS mails`,
    )
    .bind(kind, stamp(), ago(DAY), min, MAX_MAILS)
    .all<{ times: number; first_at: string; mails: number }>();
  return results[0] || null;
}

type Alert = Parameters<typeof mailAlert>[1];
async function tell(env: Env, a: Alert): Promise<boolean> {
  try {
    await mailAlert(env, a);
    return true;
  } catch (e) {
    console.log("alert not emailed:", reason(e));
  }
  return pushOwner(env, a).catch(() => false);
}
async function pushOwner(env: Env, a: Alert) {
  // The owner's own record, whoever's request this is.
  const own = { ...env, USERS: wattsStore({ get: async () => null }, env.WATTS_DB!) as any };
  const { subs } = await loadPush(own);
  const out = await sendAll(own, subs, {
    title: a.title,
    body: a.detail || a.lead,
    path: "/settings#errors",
    tag: "alert",
  });
  return out.includes("ok");
}

// The database itself doesn't answer, so there's nowhere to count: from the third time in this instance, one email a
// day, remembered in Cloudflare's cache.
async function tellDatabaseDown(env: Env, message: string) {
  if (++dbDown < PASSING_TIMES) return;
  try {
    const cache = (globalThis as any).caches?.default,
      key = "https://watts-next.cc/-/alert-database";
    if (!cache || (await cache.match(key))) return;
    await cache.put(key, new Response("told", { headers: { "cache-control": "max-age=" + DAY } }));
    await mailAlert(env, {
      title: "The database isn't answering",
      lead: "Watts Next can't read or save riders' data right now.",
      detail: message,
      foot: "You won't hear about this again for a day. Cloudflare's own trouble shows at cloudflarestatus.com.",
    });
  } catch (e) {
    console.log("alert not emailed:", reason(e));
  }
}

/** An alert to try it out. What went wrong, or null. */
export const testAlert = (env: Env) =>
  mailAlert(env, {
    title: "This is a test alert",
    lead: "Nothing is wrong. This is how you hear when something fails.",
    detail: "What went wrong would be here.",
    foot: "You asked for this test in Settings.",
  }).then(() => null, reason);

/** Errors of the last 7 days, newest first. */
export const recentErrors = async (db: D1Database) =>
  (
    await withTables(db, () =>
      db
        .prepare("SELECT what, message, times, last_at FROM errors WHERE last_at >= ?1 ORDER BY last_at DESC LIMIT 10")
        .bind(ago(7 * DAY))
        .all<{ what: string; message: string; times: number; last_at: string }>(),
    )
  ).results;

// ---- the timed jobs ----

// When each job last got to its end, and how long it may be ago (hours). The morning one runs at :20 (it was once a day).
const JOBS = {
  morning: { name: "The morning update", hours: 25 },
  hourly: { name: "The hourly check for messages", hours: 4 },
  watch: { name: "The hourly check for errors and backups", hours: 4 },
};
export type Job = keyof typeof JOBS;
const place = (j: Job): Place => ({ table: "app_state", id: ["ran:" + j] });
export const ran = (db: D1Database, job: Job) => putRow(db, place(job), new Date().toISOString());

/** The jobs that should have run by now and didn't. One that never ran isn't late: it's new. */
export async function lateJobs(db: D1Database, now = Date.now()) {
  const ids = Object.keys(JOBS) as Job[];
  const at = await readRows(db, ids.map(place));
  return ids.filter((_, i) => at[i] && now - Date.parse(at[i]!) > JOBS[ids[i]].hours * 3600e3).map((j) => JOBS[j].name);
}
export async function checkJobs(env: Env) {
  for (const name of await lateJobs(env.WATTS_DB!))
    await report(env, name, "It hasn't run to the end since it was last due.");
}

const CRASHES_MIN = 3;
export async function watch(env: Env, now = new Date()) {
  const db = env.WATTS_DB;
  if (!db) return;
  await checkJobs(env);
  // The hour before the last 10 minutes: Cloudflare's numbers come in with a delay.
  const to = new Date(now.getTime() - 600e3);
  const bad = await workerCrashes(env, new Date(to.getTime() - 3600e3), to).catch(
    (e) => (console.log("Cloudflare's numbers not read:", reason(e)), null),
  );
  if (bad && bad.n >= CRASHES_MIN) await report(env, "Answering some requests", `Within an hour: ${bad.why}.`);
  if (now.getUTCHours() === 3)
    await withTables(db, () =>
      db
        .prepare("DELETE FROM errors WHERE last_at < ?1")
        .bind(ago(30 * DAY))
        .run(),
    );
}
