// Daily suggestions: the page, what the rider asks of it, and putting a pick on the calendar.

import { withTimeout } from "../timeout.js";
import { intervals } from "../../intervals/api.js";
import { redirect, addDays } from "../../util.js";
import {
  gymInstead,
  gymToday,
  historyScan,
  loadSuggest,
  pickAt,
  saveSuggest,
  sportInstead,
  suggestInputs,
  suggestToday,
} from "./suggest.js";
import { dailyHome } from "./suggestpage.js";
import { gymById, gymEvent, gymItems, loadKit, type GymSession } from "../strength/gym.js";
import { type Workout } from "../../types.js";
import { aboutFor, exportBy, toIntervalsText, workoutById } from "../workouts/workouts.js";
import { SPORTS, sportOf } from "../workouts/sport.js";
import { thrAt, type Place } from "../place.js";
import { markStep } from "../account/firststeps.js";

// ---------- daily suggestions (suggest.ts) ----------
// The last 90 days of activities, read once for the setup forms. Null when there's too little or the read fails.
export async function history(owner: any, today: string) {
  const acts = await withTimeout(
    intervals(owner.cred, `/athlete/0/activities?oldest=${addDays(today, -90)}&newest=${today}`),
    8000,
    "history",
  ).catch(() => null);
  return Array.isArray(acts) ? historyScan(acts, today) : null;
}

/** Today's suggestion and what it goes by. */
export async function suggestNow(ctx: any, st: any, today: string) {
  const { recent, ready, checkin } = await suggestInputs(ctx.env, ctx.owner, today);
  const had = st.picks[today];
  const pick = suggestToday(st, recent, ready, checkin, today);
  if (pick !== had) await saveSuggest(ctx.env, st, today);
  const gym = gymToday(st.prefs, pick, recent, ready, checkin, today);
  return { st, pick, recent, ready, gym, kit: gym || pick?.gym ? await loadKit(ctx.env) : null, checkin };
}
export async function suggestHome(ctx: any, st: any, today: string) {
  const { pick, recent, ready, gym, kit, checkin } = await suggestNow(ctx, st, today);
  return dailyHome(ctx, st, pick, recent, ready, today, gym, kit, checkin);
}

// A library workout as its calendar text: what it is, then its steps.
export const workoutText = (w: Workout, thr: any) => {
  const by = exportBy(sportOf(w), thr);
  return `${aboutFor(w, by)}\n\n${toIntervalsText(w.steps, by)}`;
};

// The day's workout on the rider's Intervals.icu calendar; one per day (the same external_id is replaced).
export async function sendSuggestion(ctx: any, w: Workout, date: string, at?: Place) {
  const event = {
    category: "WORKOUT",
    start_date_local: `${date}T00:00:00`,
    type: SPORTS[sportOf(w)].type,
    name: w.name,
    description: workoutText(w, thrAt(ctx.thr, at)),
    external_id: `watts-daily-${date}`,
  };
  await intervals(ctx.owner.cred, "/athlete/0/events/bulk?upsert=true", {
    method: "POST",
    body: JSON.stringify([event]),
  });
}

// Strength in its place: the same address on the calendar, so one replaces the other.
export async function sendGymToday(ctx: any, s: GymSession, date: string) {
  const event = {
    ...gymEvent(s, gymItems(s, (await loadKit(ctx.env)) || []), date),
    external_id: `watts-daily-${date}`,
  };
  await intervals(ctx.owner.cred, "/athlete/0/events/bulk?upsert=true", {
    method: "POST",
    body: JSON.stringify([event]),
  });
}

// Send / Another / Easy, or Run / Ride / Strength instead, on Today's suggestion. A new pick replaces one already sent on the calendar too.
export async function suggestAction(ctx: any, form: any, today: string) {
  const { env, base, owner } = ctx;
  const st = await loadSuggest(env);
  if (!st.prefs || !owner) return redirect(base + "/");
  const act = String(form.get("do") || "");
  let pick = st.picks[today];
  const wasSent = !!pick?.sent,
    place = pick?.place;
  if (act === "another" || act === "easy") {
    const { recent, ready, checkin } = await suggestInputs(env, owner, today);
    pick = suggestToday(st, recent, ready, checkin, today, { another: act === "another", easy: act === "easy" })!;
  } else if ((act === "run" || act === "ride") && pick?.id) {
    pick = sportInstead(st, pick, act, today);
  } else if ((act === "strength" || act === "mobility") && pick?.id) {
    const { recent, ready, checkin } = await suggestInputs(env, owner, today);
    pick = gymInstead(st, pick, act, recent, ready, checkin, today);
  }
  // Indoors or outdoors, or watts or heart rate; another pick keeps it.
  if (ctx.athlete?.hasMeter !== false && pick) {
    const to = act === "place" ? (form.get("at") === "out" ? "out" : "in") : place;
    if (to) pick = pickAt(st, pick, to, today);
    if (act === "place") await markStep(env, "rides");
  }
  let q = "";
  if (pick?.id && (act === "send" || wasSent)) {
    const w = workoutById(pick.id),
      gs = pick.gym ? gymById(pick.gym) : null;
    try {
      if (gs) await sendGymToday(ctx, gs, today);
      else if (w) await sendSuggestion(ctx, w, today, pick.place);
      pick.sent = true;
      q = act === "send" ? "?sent=1" : "";
    } catch (e: any) {
      console.log("suggestion send failed:", String(e?.message || e));
      pick.sent = false;
      q = "?err=send";
    }
  }
  await saveSuggest(env, st, today);
  return redirect(base + "/" + q);
}
