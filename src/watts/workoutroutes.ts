// The workout library, strength and mobility sessions, and sending one to the calendar.
// Null: not one of these pages.

import { workoutText } from "./suggestsend.js";
import { cleanOwn, copyOf, deleteOwn, finishGym, gymById, gymItems, gymOn, loadKit, loadOwn, putGym, refreshOwn, saveKit, saveOwn, sendGym, type GymSession } from "./gym.js";
import { buildPage, exercisePage, exercisesPage, gymLibraryPage, sessionPage } from "./gympages.js";
import { libraryPage, workoutNotFound, workoutPage } from "./workoutpages.js";
import { readForm } from "../form.js";
import { kitChanged } from "./gymplanpage.js";
import { exerciseById } from "./exercises.js";
import { canRecord, cleanLog, loadWeights, recordGym, saveWeights } from "./gymlog.js";
import { loadPlan, savePlan, syncPlan } from "./sync.js";
import { followPage } from "./gymfollow.js";
import { DATE_RE, addDays } from "../util.js";
import { workoutById } from "./workouts.js";
import { localDay } from "./visit.js";
import { type Workout } from "../types.js";
import { SPORTS, sportOf } from "./sport.js";
import { intervals } from "../intervals/api.js";
import { weekOf } from "./planweeks.js";
import { logChanges } from "./adapt.js";
import { redirect, type Visit } from "./visit.js";

export async function workoutRoutes({ request, env, base, path, url, method, owner, athlete, ctx, today }: Visit): Promise<Response | null> {
  const kit = () => loadKit(env);
  if (path === "/workouts" && method === "GET") return ["strength", "mobility"].includes(url.searchParams.get("s")!) ? gymLibraryPage(ctx, await kit(), await loadOwn(env)) : libraryPage(ctx);
  if (path === "/workouts/exercises" && method === "GET") return exercisesPage(ctx, await kit(), await loadOwn(env));
  if (path === "/workouts/kit" && method === "POST") {
    const form = await readForm(request), back = String(form.get("back") || "");
    await saveKit(env, form.getAll("kit").map(String));
    await kitChanged(env, owner, form.getAll("kit").map(String), today);
    return redirect(base + (/^\/workouts[/?]/.test(back) ? back : "/workouts?s=strength"));
  }
  // Building a session: a new one, a copy of a library one (its id), or changing an own one.
  const bm = path.match(/^\/workouts\/build(?:\/([a-z0-9-]+))?$/);
  if (bm && method === "GET") {
    const id = bm[1] || "", [k, own] = await Promise.all([kit(), loadOwn(env)]), from = gymById(id) || own.find((o) => o.id === id);
    if (id && !from) return workoutNotFound(base);
    const kind = String(url.searchParams.get("s"));
    return buildPage(ctx, from ? copyOf(from, k) : cleanOwn({ kind: ["mobility", "physio"].includes(kind) ? kind : "strength" }).s, k, from && !from.own ? from : null);
  }
  if (bm && method === "POST") return saveSession(ctx, await readForm(request), today);
  const xm = path.match(/^\/workouts\/exercise\/([a-z0-9]+)$/);
  if (xm && method === "GET") {
    const x = exerciseById(xm[1]);
    return x ? exercisePage(ctx, x, (await loadWeights(env))[x.id]) : workoutNotFound(base);
  }
  const gm = path.match(/^\/workouts\/session\/([a-z0-9-]+)(\/put|\/delete|\/go|\/done|\/record)?$/);
  if (gm) {
    const [k, plan, own] = await Promise.all([kit(), loadPlan(env), gm[1].startsWith("my-") ? loadOwn(env) : ([] as GymSession[])]);
    // A deleted own session still opens from the days it's on.
    const s = gymById(gm[1]) || own.find((o) => o.id === gm[1]) || Object.keys(plan?.gym || {}).flatMap((d) => gymOn(plan, d)).find((x) => x.s.id === gm[1])?.s;
    if (!s) return workoutNotFound(base);
    if (!gm[2] && method === "GET") return sessionPage(ctx, s, k, today, plan, "", own.includes(s));
    if (gm[2] === "/delete" && method === "POST") {
      await deleteOwn(env, s.id);
      return redirect(`${base}/workouts?s=${s.kind}&c=own`);
    }
    const onDay = gymOn(plan, today).find((x) => x.s.id === s.id), picked = s.own ? undefined : onDay?.e.x;
    if (gm[2] === "/go" && method === "GET") return followPage(base, s, k, today, picked, !!plan, await loadWeights(env));
    if (gm[2] === "/done" && method === "POST") {
      // Followed to the end. The day it was started, also when that was just before midnight.
      const form = await readForm(request), date = String(form.get("date") || "");
      if (!plan || ![today, addDays(today, -1)].includes(date)) return Response.json({ error: "Not that day." }, { status: 400 });
      const items = gymItems(s, k || [], picked), log = cleanLog(s, items, form.get("log"));
      // When it was, by the phone's clock, or by its length if that clock is off.
      const now = Date.now(), min = Math.max(1, Math.min(360, Number(form.get("min")) || 1)), clock = (v: any, d: number) => (Number(v) > now - 36 * 3600e3 && Number(v) <= now + 60e3 ? Number(v) : d);
      const at = clock(form.get("at"), now), from = Math.min(clock(form.get("from"), at - min * 60e3), at - 60e3);
      finishGym(plan, s, items, date, { min, sets: form.get("sets"), of: form.get("of"), rpe: form.get("rpe"), log, from, at });
      await savePlan(env, plan);
      await saveWeights(env, log, date, Number(form.get("rpe")) || undefined).catch((e: any) => console.log("weights not saved:", String(e?.message || e)));
      return Response.json({ to: date === today ? `${base}/` : `${base}/day/${date}` });
    }
    if (gm[2] === "/record" && method === "POST") {
      const date = String((await readForm(request)).get("date") || ""), e = gymOn(plan, date).find((x) => x.s.id === s.id)?.e, to = date === today ? `${base}/` : `${base}/day/${date}`;
      if (!plan || !owner || !e || !canRecord(plan, date, s, e, today)) return redirect(to);
      try {
        await recordGym(owner.cred, s, e, date, athlete?.timezone);
      } catch (err: any) {
        return redirect(`${to}?setserr=1`);
      }
      await savePlan(env, plan);
      return redirect(to);
    }
    if (gm[2] === "/put" && method === "POST") return useSession(ctx, s, await readForm(request), today);
  }
  const wm = path.match(/^\/workouts\/([a-z0-9-]+)(\/send)?$/);
  if (wm) {
    // A coach-built workout (plan.custom) is only for the rider whose plan has it: the registry of them is shared
    // by everyone the Worker serves (workouts.js useCustom).
    let w = workoutById(wm[1]);
    if (w?.custom && !(await loadPlan(env))?.custom?.[w.id]) w = null;
    if (!w) return workoutNotFound(base);
    if (!wm[2] && method === "GET") return workoutPage(ctx, w, localDay(athlete?.timezone), "", await loadPlan(env));
    if (wm[2] && method === "POST") return sendWorkout(ctx, w, await readForm(request));
  }
  return null;
}

async function sendWorkout(ctx: any, w: Workout, form: any) {
  const { base, owner } = ctx;
  const date = String(form.get("date") || "");
  if (!owner) return redirect(base + "/settings");
  if (!DATE_RE.test(date)) return workoutPage(ctx, w, localDay(ctx.athlete?.timezone), "Pick a date.");
  const event = {
    category: "WORKOUT",
    start_date_local: `${date}T00:00:00`,
    type: SPORTS[sportOf(w)].type,
    name: w.name,
    description: workoutText(w, ctx.thr),
    external_id: `watts-${date}-${w.id}`,
  };
  try {
    await intervals(owner.cred, "/athlete/0/events/bulk?upsert=true", { method: "POST", body: JSON.stringify([event]) });
  } catch (e: any) {
    return workoutPage(ctx, w, localDay(ctx.athlete?.timezone), "Intervals.icu didn't accept it: " + e.message);
  }
  return redirect(`${base}/workouts/${w.id}?sent=${date}`);
}

// Puts a strength or mobility session on a day of the plan (and the calendar), or only on the calendar when there's no
// plan or the day is outside it.
// The builder's Save. Days ahead that have the session follow a change.
async function saveSession(ctx: any, form: any, today: string) {
  const { env, base, owner } = ctx;
  let raw: any = null;
  try {
    raw = JSON.parse(String(form.get("def") || ""));
  } catch {}
  const got = cleanOwn(raw), kit = await loadKit(env);
  if (got.error) return buildPage(ctx, got.s, kit, null, got.error);
  const { s, error } = await saveOwn(env, got.s);
  if (error) return buildPage(ctx, got.s, kit, null, error);
  const plan = got.s.id ? await loadPlan(env) : null;
  let late = "";
  if (plan && refreshOwn(plan, s, today)) {
    if (owner) await syncPlan(owner.cred, plan, today).catch(() => (late = "&late=1"));
    await savePlan(env, plan);
  }
  return redirect(`${base}/workouts/session/${s.id}?saved=1${late}`);
}

async function useSession(ctx: any, s: GymSession, form: any, today: string) {
  const { env, base, owner } = ctx, date = String(form.get("date") || "");
  const [kit, plan] = await Promise.all([loadKit(env), loadPlan(env)]);
  const items = gymItems(s, kit || []), sorry = (msg: string) => sessionPage(ctx, s, kit, today, plan, msg);
  if (!DATE_RE.test(date) || date < today) return sorry("Pick today or a later day.");
  if (!plan || !weekOf(plan, date)) {
    if (!owner) return redirect(base + "/settings");
    try {
      await sendGym(owner.cred, s, items, date);
    } catch (e: any) {
      return sorry("Intervals.icu didn't accept it: " + e.message);
    }
    return redirect(`${base}/workouts/session/${s.id}?sent=${date}`);
  }
  const res = putGym(plan, s, items, date, today);
  if (res.error) return sorry(res.error);
  logChanges(plan, [{ date, kind: "manual", text: res.text }, ...(res.changes || [])], today);
  let note = [res.text, ...(res.changes || []).map((c: any) => c.text)].join(" ");
  if (owner) {
    try {
      await syncPlan(owner.cred, plan, today);
    } catch {
      note += " Intervals.icu couldn't be reached, so it isn't on your calendar yet: use Sync now on the Plan page.";
    }
  }
  await savePlan(env, plan);
  return redirect(`${base}/day/${date}?msg=${encodeURIComponent(note)}`);
}
