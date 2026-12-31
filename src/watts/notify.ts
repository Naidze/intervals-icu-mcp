// When the coach reaches out, and what it says (sending is in push.ts). Each kind has its own switch in Settings; ten
// more are in reminders.ts. Here:
//   change  the morning run or a new activity changed today's workout while the rider wasn't looking
//   best    a ride just uploaded holds the best power for a duration in at least two months
//   week    Sunday evening: how the week went and what the next one is about
// The texts are written from the plan and the data by rules, not by an AI: they're always right and cost nothing.
// Every message is built the same way (rows): the title is the news, then one fact per line with its name in front
// ("Today: Sweet spot 2×20, 73 min"). The most useful line comes first: a closed notification on Android shows only that.
// Riders without a device signed up cost one KV read per run and nothing else.

import { report } from "./alerts.js";
import { intervals } from "../intervals/api.js";
import { addDays, hm, plainDates } from "../util.js";
import { isCommute, notDue } from "./adapt.js";
import { checkRides, runDaily } from "./daily.js";
import { allSessions, weekOf } from "./planweeks.js";
import { weekTime } from "./plan.js";
import { type Kind, type Message, type PushRecord, loadPush, sendAll, updatePush, wants } from "./push.js";
import { sportOf } from "./sport.js";
import { loadPlan } from "./sync.js";
import { workoutById } from "./workouts.js";
import type { Day, Env, Plan } from "../types.js";

// Every hour, so it's morning, the rider's reminder hour or Sunday evening at some point in every time zone (wrangler.toml).
export const HOURLY_CRON = "0 * * * *";

export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const mins = (secs: number) => (secs >= 5400 ? hm(secs) : `${Math.round(secs / 60)} min`);
// A workout by name and length, once when the name has the length in it ("Endurance 2h30 with sweet spot finish").
export const named = (w: { name: string; duration: number }) => (w.name.includes(String(mins(w.duration))) ? w.name : `${w.name}, ${mins(w.duration)}`);
export const dayName = (d: Day) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" });
const monthName = (d: Day) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" });
export const daysApart = (a: Day, b: Day) => Math.round((Date.parse(b) - Date.parse(a)) / 86400e3);
// Whole sentences up to about what a phone shows of a notification.
export function short(text: string, max = 170) {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const end = cut.lastIndexOf(". ");
  return end > 40 ? cut.slice(0, end + 1) : cut.slice(0, cut.lastIndexOf(" ")) + "…";
}

// The lines of a message: [name, what it says], or a line of its own. Empty ones are left out.
type Row = [name: string, text: string | null | undefined | false] | string | null | undefined | false;
export const rows = (...list: Row[]) => list.map((r) => (Array.isArray(r) ? (r[1] ? `${r[0]}: ${r[1].replace(/\.$/, "")}` : "") : r)).filter(Boolean).join("\n");

export const localHour = (tz: string, d = new Date()) => {
  try {
    return Number(new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", hourCycle: "h23" }).format(d));
  } catch {
    return d.getUTCHours();
  }
};

// ---------- sending ----------

// Send a message of one kind to all the rider's devices, once per `key`. It counts as sent when at least one device
// took it; devices the browser has dropped are forgotten.
//   also    other kinds this message covers, with their keys
//   day     a reminder (reminders.ts): counts towards the day's PER_DAY and isn't sent past it, unless it takes the
//           place of an earlier one on the phone (`instead`)
export const PER_DAY = 2;
export interface Sending { ttl?: number; urgent?: boolean; also?: Partial<Record<Kind, string>>; day?: Day; instead?: boolean; morning?: boolean }
export async function deliver(env: Env, kind: Kind, key: string, msg: Message, { also = {}, day, instead, morning, ...opts }: Sending = {}) {
  const rec = await loadPush(env);
  if (!wants(rec, kind) || rec.sent?.[kind] === key) return false;
  if (day && !instead && rec.day?.date === day && rec.day.n >= PER_DAY) return false;
  const out = await sendAll(env, rec.subs, msg, opts);
  const ok = out.includes("ok");
  const gone = new Set(rec.subs.filter((_, i) => out[i] === "gone").map((s) => s.endpoint));
  if (!ok && !gone.size) return false;
  // The record as it is now: a device may have been added while the messages went out.
  await updatePush(env, (now) => {
    now.subs = now.subs.filter((s) => !gone.has(s.endpoint));
    if (ok) {
      now.sent = { ...now.sent, [kind]: key, ...also };
      if (day) {
        const was = now.day?.date === day ? now.day : { date: day, n: 0 };
        now.day = { ...was, n: was.n + (instead ? 0 : 1), ...(morning ? { morning: true as const } : {}) };
      }
    }
    if (kind === "change" || (ok && also.change)) delete now.pending;
  });
  return ok;
}

// ---------- today's workout changed ----------

// Today on the plan: the workout still to do (null when it's off), or done.
type TodayState = { id: string | null; done: boolean } | null;
export function todayState(plan: Plan | null, today: Day): TodayState {
  const list = plan ? allSessions(plan).filter((s) => s.date === today) : [];
  if (!list.length) return null;
  if (list.some((s) => s.status === "done")) return { id: null, done: true };
  return { id: list.find((s) => s.status === "planned")?.workoutId || null, done: false };
}

// The message for today's change, or null when today is as it was (or done).
export function changeMessage(plan: Plan, before: TodayState, today: Day): Message | null {
  const after = todayState(plan, today);
  if (before?.done || after?.done || (before?.id || null) === (after?.id || null)) return null;
  const old = before?.id ? workoutById(before.id) : null;
  const now = after?.id ? workoutById(after.id) : null;
  if (!old && !now) return null;
  const word = sportOf(now || old) === "run" ? "run" : "ride";
  const easier = !now || (!!old && now.tss < old.tss);

  // Why: the readiness reasons when the body asked for it, else the coach's own words from the change log.
  const r = plan.readiness?.date === today && plan.readiness.band !== "go" ? plan.readiness : null;
  const bad: string[] = easier ? (r?.reasons || []).filter((x: any) => x.delta < 0).map((x: any) => String(x.text)) : [];
  const line = (plan.log || []).find((l) => l.at === today && l.date === today)?.text || "";
  const said = plainDates(line, today).split(/(?<=[.!?])\s+/).filter((x) => x && !/^(Changed .+ from .+ to .+|Back to .+ \(was .+\)|(Eased|Swapped) today's .+|Today is a rest day instead of .+)\.$/.test(x)).join(" ");
  const why = bad.length ? cap(bad.slice(0, 2).map((t) => t.replace(/^([^,]+), (.+)$/, "$1 ($2)")).join(", ")) : said;

  const title = !now ? "Rest day today"
    : !old ? `You have a ${word} today`
    : easier && bad.some((t) => /\d of sleep|sleep score|poor sleep/.test(t)) ? (bad.some((t) => /\d of sleep/.test(t)) ? "Short night, new plan" : "Rough night, new plan")
    : easier ? `Easier ${word} today`
    : "New plan for today";
  let what: string;
  if (now) what = rows(["Now", named(now)], old && ["Was", `${old.name}${easier ? " (tap to keep it)" : ""}`]);
  else {
    const moved = allSessions(plan).find((s) => s.date > today && s.status === "planned" && s.workoutId === old!.id && s.date <= addDays(today, 7));
    what = moved ? rows(["Moved", `${old!.name}, to ${dayName(moved.date)}`]) : rows(["Off", old!.name]);
  }
  // What changed always fits; the reason is cut to the room left.
  return { title, body: rows(what, ["Why", why && short(why, 110)]), path: now ? "/" : `/day/${today}`, tag: "change" };
}

// The daily run for a rider who isn't looking (the morning cron, a new activity): tells them when it changed today's
// workout. Before 6 in the morning the message waits for the next run; from 10 in the evening it isn't sent.
export async function runAndTell(env: Env, owner: any, today: Day, tz: string, opts: any) {
  const tell = wants(await loadPush(env), "change");
  const before = tell ? todayState(await loadPlan(env), today) : null;
  const plan = await runDaily(env, owner, today, opts);
  if (tell && plan) await tellChange(env, plan, before, today, tz).catch((e) => report(env, "Sending messages", e));
  return plan;
}
export async function tellChange(env: Env, plan: Plan, before: TodayState, today: Day, tz: string, hour = localHour(tz)) {
  const msg = changeMessage(plan, before, today);
  if (!msg || hour >= 22) return false;
  const workoutId = todayState(plan, today)?.id || null;
  const rec = await loadPush(env);
  if (hour < 6 || morningAhead(rec, today, hour)) {
    await updatePush(env, (now) => void (now.pending = { date: today, workoutId, msg }));
    return false;
  }
  return deliver(env, "change", `${today}:${workoutId || "rest"}`, msg, { urgent: true });
}
// The morning message (reminders.ts) is still to come: it tells about the change too, so there's only one. From 10
// on (no sleep data came in) the change goes out by itself.
export const morningAhead = (rec: PushRecord, today: Day, hour: number) => wants(rec, "ready") && hour < 10 && !(rec.day?.date === today && rec.day.morning);
// The message held back overnight, if today still is what it says.
export async function tellPending(env: Env, today: Day, tz: string, hour = localHour(tz)) {
  const held = await loadPush(env), p = held.pending;
  if (!p || hour < 6 || (p.date === today && morningAhead(held, today, hour))) return false;
  const now = p.date === today && hour < 22 ? todayState(await loadPlan(env), today) : null;
  if (now && !now.done && now.id === p.workoutId) return deliver(env, "change", `${today}:${p.workoutId || "rest"}`, p.msg, { urgent: true });
  await updatePush(env, (rec) => void delete rec.pending);
  return false;
}

// ---------- a new best ----------

const BESTS: [secs: number, name: string, inText: string][] = [
  [1200, "20 minutes", "20 min"],
  [300, "5 minutes", "5 min"],
  [60, "minute", "1 min"],
  [3600, "hour", "1 h"],
  [15, "15-second sprint", "15 s"],
];
const BEST_DAYS = 56; // nothing better for at least this long
const BEST_RIDES = 10; // and enough rides to compare with

// curves: Intervals.icu's best power per ride ({ id, start_date_local, watts: [one per `secs`] }), for BESTS' durations.
export function bestMessage(data: any, today: Day, names: Record<string, string> = {}, onDayPage = true, rideId?: string): { id: string; highlights: string[]; line: string; msg: Message } | null {
  const secs: number[] = data?.secs || [];
  const rides = (data?.curves || []).map((c: any) => ({ id: String(c.id), day: String(c.start_date_local || "").slice(0, 10), w: c.watts || [] })).filter((c: any) => c.day);
  const fresh = rides.filter((c: any) => c.day >= addDays(today, -1) && c.day <= today).sort((a: any, b: any) => b.day.localeCompare(a.day));
  for (const ride of fresh) {
    if (rideId && (ride.id !== rideId || ride.day !== today)) continue;
    const found = BESTS.flatMap(([s, name, inText], order) => {
      const i = secs.indexOf(s);
      const watts = Number(ride.w[i]) || 0;
      const older = rides.filter((c: any) => c.id !== ride.id && c.day <= ride.day && Number(c.w[i]) > 0);
      if (i < 0 || !watts || older.length < BEST_RIDES) return [];
      const better = older.filter((c: any) => Number(c.w[i]) >= watts).map((c: any) => c.day).sort().pop() || null;
      const first = older.map((c: any) => c.day).sort()[0];
      const span = daysApart(better || first, ride.day);
      if (span < BEST_DAYS) return [];
      const since = span >= 330 ? "in a year" : better ? `since ${monthName(better)}` : `in ${Math.floor(span / 30)} months`;
      return [{ watts, name, inText, since, span, order }];
    }).sort((a, b) => b.span - a.span || a.order - b.order);
    if (!found.length) continue;
    const [top, next] = found;
    const name = names[ride.id];
    return {
      id: ride.id,
      highlights: found.slice(0, 2).map((b) => `Best ${b.name} ${b.since} · ${Math.round(b.watts)} W`),
      line: rows(["New best", `${top.inText}, ${Math.round(top.watts)} W (best ${top.since})`]), // inside the message about the workout
      msg: {
        title: `Best ${top.name} ${top.since}`,
        body: rows(["Power", `${Math.round(top.watts)} W for ${top.inText}`], ["Workout", name], next && ["Also a best", `${Math.round(next.watts)} W for ${next.inText}`], "Strong work!"),
        path: onDayPage ? `/day/${ride.day}` : "/",
        tag: "best-" + ride.id,
      },
    };
  }
  return null;
}

// After an uploaded ride has been analysed (the webhook): one request for the best powers of the last 400 days.
export async function tellBest(env: Env, owner: any, today: Day, plan: Plan | null) {
  if (!wants(await loadPush(env), "best")) return false;
  const best = await findBest(owner, today, plan);
  return best ? deliver(env, "best", best.id, best.msg, { ttl: 24 * 3600 }) : false;
}
export async function findBest(owner: any, today: Day, plan: Plan | null, rideId?: string) {
  const secs = BESTS.map(([s]) => s).sort((a, b) => a - b).join(",");
  const data = await intervals(owner.cred, `/athlete/0/activity-power-curves?oldest=${addDays(today, -400)}&newest=${today}&type=Ride&secs=${secs}`);
  const names: Record<string, string> = {};
  if (plan) {
    for (const s of allSessions(plan)) if (s.actual?.ride?.id) names[s.actual.ride.id] = s.actual.ride.name || "";
    for (const list of Object.values(plan.extras || {})) for (const x of list) if (x.id) names[x.id] = x.name || "";
  }
  return bestMessage(data, today, names, !!plan, rideId);
}

// ---------- the week ----------

export const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

// acts: activities of the last nine weeks. Null when there's nothing to say (no plan and nothing done).
export function weekMessage(plan: Plan | null, acts: any[], today: Day): Message | null {
  const monday = addDays(today, -6);
  const day = (a: any) => String(a.start_date_local || "").slice(0, 10);
  const mine = (acts || []).filter((a) => a && !/Walk|Hike/.test(a.type || "") && !isCommute(a) && day(a) <= today);
  const done = mine.filter((a) => day(a) >= monday);
  const time = done.reduce((t, a) => t + (Number(a.moving_time) || 0), 0);

  // The longest ride (or run) of the week, when nothing in the weeks before was as long.
  let longest = "";
  for (const [re, word] of [[/Ride/, "ride"], [/Run/, "run"]] as [RegExp, string][]) {
    const kind = mine.filter((a) => re.test(a.type || ""));
    const top = Math.max(0, ...kind.filter((a) => day(a) >= monday).map((a) => Number(a.moving_time) || 0));
    const before = kind.filter((a) => day(a) < monday);
    if (!top || before.length < 4) continue;
    const longer = before.filter((a) => (Number(a.moving_time) || 0) >= top).map(day).sort().pop();
    const weeks = Math.floor(daysApart(longer || before.map(day).sort()[0], today) / 7);
    if (weeks >= 4) {
      longest = rows([`Longest ${word}`, `${mins(top)}, a ${weeks >= 8 ? "2-month" : `${weeks}-week`} best`]);
      break;
    }
  }
  const total = done.length ? rows(["Done", `${plural(done.length, "session")}, ${mins(time)}`]) : "";

  const week = plan ? weekOf(plan, today) : null;
  if (!plan || !week) return done.length ? { title: `Your week: ${mins(time)}`, body: rows(["Done", plural(done.length, "session")], longest), path: "/progress", tag: "week" } : null;

  // Due: every session but the rest days the coach gave (as Progress counts them).
  const due = week.sessions.filter((s) => !notDue(s));
  const did = due.filter((s) => s.status === "done").length;
  const next = plan.weeks.find((w) => w.start === addDays(week.start, 7));
  let ahead = "That was the last week of your plan";
  if (next) {
    const list = next.sessions.filter((s) => s.status === "planned" && workoutById(s.workoutId));
    const key = [...list].sort((a, b) => workoutById(b.workoutId).tss - workoutById(a.workoutId).tss)[0];
    const event = plan.goal?.date && plan.goal.date >= next.start && plan.goal.date <= addDays(next.start, 6);
    ahead = event ? rows(["Next week", `the big one, ${plan.goal.name || "your event"} on ${dayName(plan.goal.date!)}`])
      : next.recovery ? rows(["Next week", "easier on purpose, so the work can sink in"])
      : key ? rows(["Next week", `${plural(list.length, "session")}, ${mins(weekTime(next))}`], ["Key workout", `${workoutById(key.workoutId).name} on ${dayName(key.date)}`])
      : rows(["Next week", "nothing planned yet"]);
  }
  return {
    title: due.length && did ? `Your week: ${did} of ${due.length} done` : done.length ? `Your week: ${mins(time)}` : "A quiet week",
    body: rows(total, longest, ahead),
    path: "/plan",
    tag: "week",
  };
}

// Sunday from 7 in the evening, the rider's time (the hours after that are for a push service that didn't answer).
export const weekDue = (today: Day, hour: number) => new Date(today + "T12:00:00Z").getUTCDay() === 0 && hour >= 19 && hour < 22;
export async function tellWeek(env: Env, owner: any, today: Day, athlete: any) {
  const rec = await loadPush(env);
  if (!wants(rec, "week") || rec.sent?.week === today) return false;
  let plan = await loadPlan(env);
  if (plan) plan = await checkRides(env, owner, today, plan, athlete?.ftp).catch(() => plan); // today's ride, if it just came in
  const acts = await intervals(owner.cred, `/athlete/0/activities?oldest=${addDays(today, -62)}&newest=${today}`);
  const msg = weekMessage(plan, Array.isArray(acts) ? acts : [], today);
  return msg ? deliver(env, "week", today, msg, { ttl: 24 * 3600 }) : false;
}
