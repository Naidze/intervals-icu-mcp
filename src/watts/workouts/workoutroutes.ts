// The workout library, strength and mobility sessions, and sending one to the calendar.
// Null: not one of these pages.

import { workoutText } from "../today/suggestsend.js";
import {
  cleanOwn,
  copyOf,
  deleteOwn,
  finishGym,
  gymById,
  gymItems,
  gymOn,
  loadKit,
  loadOwn,
  putGym,
  refreshOwn,
  saveKit,
  saveOwn,
  sendGym,
  type GymSession,
} from "../strength/gym.js";
import { buildPage, exercisePage, exercisesPage, gymLibraryPage, sessionPage } from "../strength/gympages.js";
import { libraryPage, workoutNotFound, workoutPage } from "./workoutpages.js";
import { readForm } from "../../form.js";
import { kitChanged } from "../strength/gymplanpage.js";
import { exerciseById } from "../strength/exercises.js";
import { canRecord, cleanLog, loadWeights, recordGym, saveWeights } from "../strength/gymlog.js";
import { loadPlan, savePlan, syncPlan } from "../plan/sync.js";
import { followPage } from "../strength/gymfollow.js";
import { redirect, DATE_RE, addDays } from "../../util.js";
import { workoutById } from "./workouts.js";
import { localDay } from "../today/visit.js";
import type { Env, Plan, Workout } from "../../types.js";
import { SPORTS, sportOf } from "./sport.js";
import { intervals } from "../../intervals/api.js";
import { weekOf } from "../plan/planweeks.js";
import { logChanges } from "../plan/adapt.js";
import { type Visit } from "../today/visit.js";

export async function workoutRoutes({
  request,
  env,
  base,
  path,
  url,
  method,
  owner,
  athlete,
  ctx,
  today,
}: Visit): Promise<Response | null> {
  const kit = () => loadKit(env);
  if (path === "/workouts" && method === "GET")
    return ["strength", "mobility"].includes(url.searchParams.get("s")!)
      ? gymLibraryPage(ctx, await kit(), await loadOwn(env))
      : libraryPage(ctx);
  if (path === "/workouts/exercises" && method === "GET") return exercisesPage(ctx, await kit(), await loadOwn(env));
  if (path === "/workouts/kit" && method === "POST") {
    const form = await readForm(request),
      back = String(form.get("back") || "");
    await saveKit(env, form.getAll("kit").map(String));
    await kitChanged(env, owner, form.getAll("kit").map(String), today);
    return redirect(base + (/^\/workouts[/?]/.test(back) ? back : "/workouts?s=strength"));
  }
  // Building a session: a new one, a copy of a library one (its id), or changing an own one.
  const bm = path.match(/^\/workouts\/build(?:\/([a-z0-9-]+))?$/);
  if (bm && method === "GET") {
    const got = await openBuilder(env, bm[1] || "", String(url.searchParams.get("s")));
    return got ? buildPage(ctx, got.s, got.kit, got.from) : workoutNotFound(base);
  }
  if (bm && method === "POST") return saveSession(ctx, await readForm(request), today);
  const xm = path.match(/^\/workouts\/exercise\/([a-z0-9]+)$/);
  if (xm && method === "GET") {
    const x = exerciseById(xm[1]);
    return x ? exercisePage(ctx, x, (await loadWeights(env))[x.id]) : workoutNotFound(base);
  }
  const gm = path.match(/^\/workouts\/session\/([a-z0-9-]+)(\/put|\/delete|\/go|\/done|\/record)?$/);
  if (gm) {
    const got = await openSession(env, gm[1], today);
    if (!got) return workoutNotFound(base);
    const { s, kit: k, plan, picked, mine } = got;
    if (!gm[2] && method === "GET") return sessionPage(ctx, s, k, today, plan, "", mine);
    if (gm[2] === "/delete" && method === "POST") {
      await deleteOwn(env, s.id);
      return redirect(`${base}/workouts?s=${s.kind}&c=own`);
    }
    if (gm[2] === "/go" && method === "GET")
      return followPage(base, s, k, today, picked, !!plan, await loadWeights(env));
    if (gm[2] === "/done" && method === "POST") {
      const form = await readForm(request),
        date = String(form.get("date") || "");
      if (!(await saveFollowed(env, got, Object.fromEntries(form), today)))
        return Response.json({ error: "Not that day." }, { status: 400 });
      return Response.json({ to: date === today ? `${base}/` : `${base}/day/${date}` });
    }
    if (gm[2] === "/record" && method === "POST") {
      const date = String((await readForm(request)).get("date") || ""),
        e = gymOn(plan, date).find((x) => x.s.id === s.id)?.e,
        to = date === today ? `${base}/` : `${base}/day/${date}`;
      if (!plan || !owner || !e || !canRecord(plan, date, s, e, today)) return redirect(to);
      try {
        await recordGym(owner.cred, s, e, date, athlete?.timezone);
      } catch (err: any) {
        return redirect(`${to}?setserr=1`);
      }
      await savePlan(env, plan);
      return redirect(to);
    }
    if (gm[2] === "/put" && method === "POST") {
      const date = String((await readForm(request)).get("date") || ""),
        put = await putSession(ctx, got, date, today);
      if ("error" in put) return sessionPage(ctx, s, k, today, plan, put.error);
      return redirect(
        put.owner
          ? base + "/settings"
          : put.sent
            ? `${base}/workouts/session/${s.id}?sent=${date}`
            : `${base}/day/${date}?msg=${encodeURIComponent(put.text!)}`,
      );
    }
  }
  const wm = path.match(/^\/workouts\/([a-z0-9-]+)(\/send)?$/);
  if (wm) {
    const plan = await loadPlan(env),
      w = workoutFor(plan, wm[1]);
    if (!w) return workoutNotFound(base);
    if (!wm[2] && method === "GET") return workoutPage(ctx, w, localDay(athlete?.timezone), "", plan);
    if (wm[2] && method === "POST") {
      if (!owner) return redirect(base + "/settings");
      const date = String((await readForm(request)).get("date") || ""),
        error = await sendWorkout(ctx, w, date);
      return error
        ? workoutPage(ctx, w, localDay(athlete?.timezone), error)
        : redirect(`${base}/workouts/${w.id}?sent=${date}`);
    }
  }
  return null;
}

/** A coach-built workout (plan.custom) is only for the rider whose plan has it: the registry of them is shared by everyone
 * the Worker serves (workouts.js useCustom). */
export function workoutFor(plan: Plan | null, id: string): Workout | null {
  const w = workoutById(id);
  return w?.custom && !plan?.custom?.[w.id] ? null : w;
}

/** A workout onto the Intervals.icu calendar only. Answers with what went wrong, "" when nothing did. */
export async function sendWorkout(ctx: any, w: Workout, date: string): Promise<string> {
  const { owner } = ctx;
  if (!DATE_RE.test(date)) return "Pick a date.";
  const event = {
    category: "WORKOUT",
    start_date_local: `${date}T00:00:00`,
    type: SPORTS[sportOf(w)].type,
    name: w.name,
    description: workoutText(w, ctx.thr),
    external_id: `watts-${date}-${w.id}`,
  };
  try {
    await intervals(owner.cred, "/athlete/0/events/bulk?upsert=true", {
      method: "POST",
      body: JSON.stringify([event]),
    });
  } catch (e: any) {
    return "Intervals.icu didn't accept it: " + e.message;
  }
  return "";
}

// The builder's Save.
async function saveSession(ctx: any, form: any, today: string) {
  let raw: any = null;
  try {
    raw = JSON.parse(String(form.get("def") || ""));
  } catch {}
  const { s, error, late } = await saveBuilt(ctx, raw, today);
  return error
    ? buildPage(ctx, s, await loadKit(ctx.env), null, error)
    : redirect(`${ctx.base}/workouts/session/${s.id}?saved=1${late ? "&late=1" : ""}`);
}
/** Saves what the builder sent. Days ahead that have the session follow a change; late: Intervals.icu hasn't got them yet. */
export async function saveBuilt(
  { env, owner }: any,
  raw: unknown,
  today: string,
): Promise<{ s: GymSession; error?: string; late?: boolean }> {
  const got = cleanOwn(raw);
  if (got.error) return got;
  const { s, error } = await saveOwn(env, got.s);
  if (error) return { s: got.s, error };
  const plan = got.s.id ? await loadPlan(env) : null;
  let late = false;
  if (plan && refreshOwn(plan, s, today)) {
    if (owner) await syncPlan(owner.cred, plan, today).catch(() => (late = true));
    await savePlan(env, plan);
  }
  return { s, late };
}
/** What the builder opens with: a new session (id ""), a copy of a library one, an own one to change. Null: there's no such session. */
export async function openBuilder(env: Env, id: string, kind: string) {
  const [kit, own] = await Promise.all([loadKit(env), loadOwn(env)]),
    from = gymById(id) || own.find((o) => o.id === id);
  if (id && !from) return null;
  return {
    s: from ? copyOf(from, kit) : cleanOwn({ kind: ["mobility", "physio"].includes(kind) ? kind : "strength" }).s,
    kit,
    from: from && !from.own ? from : null,
  };
}

/** A session by its id, as this rider would do it today. picked: the exercises the plan has for it today. mine: on their list. */
export async function openSession(env: Env, id: string, today: string) {
  const [kit, plan, own] = await Promise.all([
    loadKit(env),
    loadPlan(env),
    id.startsWith("my-") ? loadOwn(env) : ([] as GymSession[]),
  ]);
  // A deleted own session still opens from the days it's on.
  const s =
    gymById(id) ||
    own.find((o) => o.id === id) ||
    Object.keys(plan?.gym || {})
      .flatMap((d) => gymOn(plan, d))
      .find((x) => x.s.id === id)?.s;
  return s
    ? {
        s,
        kit,
        plan,
        mine: own.includes(s),
        picked: s.own ? undefined : gymOn(plan, today).find((x) => x.s.id === id)?.e.x,
      }
    : null;
}
type Opened = NonNullable<Awaited<ReturnType<typeof openSession>>>;

/** Followed to the end: done, on the day it was started, also when that was just before midnight. false: not that day. */
export async function saveFollowed(
  env: Env,
  { s, kit, plan, picked }: Opened,
  o: Record<string, unknown>,
  today: string,
): Promise<boolean> {
  const date = String(o.date || "");
  if (!plan || ![today, addDays(today, -1)].includes(date)) return false;
  const items = gymItems(s, kit || [], picked),
    log = cleanLog(s, items, o.log);
  // When it was, by the phone's clock, or by its length if that clock is off.
  const now = Date.now(),
    min = Math.max(1, Math.min(360, Number(o.min) || 1)),
    clock = (v: any, d: number) => (Number(v) > now - 36 * 3600e3 && Number(v) <= now + 60e3 ? Number(v) : d);
  const at = clock(o.at, now),
    from = Math.min(clock(o.from, at - min * 60e3), at - 60e3);
  finishGym(plan, s, items, date, { min, sets: o.sets, of: o.of, rpe: o.rpe, log, from, at });
  await savePlan(env, plan);
  await saveWeights(env, log, date, Number(o.rpe) || undefined).catch((e: any) =>
    console.log("weights not saved:", String(e?.message || e)),
  );
  return true;
}

/** Puts a strength or mobility session on a day of the plan (and the calendar), or only on the calendar (sent) when
 * there's no plan or the day is outside it. owner: there is no calendar yet. */
export async function putSession(
  { env, owner }: any,
  { s, kit, plan }: Opened,
  date: string,
  today: string,
): Promise<{ error: string } | { text?: string; sent?: true; owner?: true }> {
  const items = gymItems(s, kit || []);
  if (!DATE_RE.test(date) || date < today) return { error: "Pick today or a later day." };
  if (!plan || !weekOf(plan, date)) {
    if (!owner) return { owner: true };
    try {
      await sendGym(owner.cred, s, items, date);
    } catch (e: any) {
      return { error: "Intervals.icu didn't accept it: " + e.message };
    }
    return { sent: true };
  }
  const res = putGym(plan, s, items, date, today);
  if (res.error) return { error: res.error };
  logChanges(plan, [{ date, kind: "manual", text: res.text }, ...(res.changes || [])], today);
  let text = [res.text, ...(res.changes || []).map((c: any) => c.text)].join(" ");
  if (owner) {
    try {
      await syncPlan(owner.cred, plan, today);
    } catch {
      text += " Intervals.icu couldn't be reached, so it isn't on your calendar yet: use Sync now on the Plan page.";
    }
  }
  await savePlan(env, plan);
  return { text };
}
