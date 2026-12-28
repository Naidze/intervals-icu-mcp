// The workout library as data for the phone app (api.ts): the lists, a ride or run, a strength or mobility session, with
// the facts and words of the website's pages (workoutpages.tsx, gympages.tsx).

import type { Action, KitData, LibraryData, LibraryItem, SessionData, WorkoutPageData } from "./apptypes.js";
import { dayLabel } from "./days.js";
import { KIT, KITS, type Kit } from "./exercises.js";
import { fuelFor } from "./fuel.js";
import { longDur, stepLines, summaryLine } from "./graph.js";
import { graphData } from "./graphdata.js";
import { type Body, GYM_CATS, type GymKind, type GymSession, gymItems, gymMinutes, kindText, lacks, SPORT_TEXT } from "./gym.js";
import { followData, saveText } from "./gymfollow.js";
import type { Weights } from "./gymlog.js";
import { daysWith, fitText, howText, itemText, kitLine, LENGTHS as GYM_LENGTHS, sessionList, shortLength, tag, usesText } from "./gympages.js";
import { sportOf, unitsFor, unitsOf } from "./sport.js";
import { CAT_ZONE, haystack, LENGTHS, runKm, unitText } from "./workoutpages.js";
import { aboutFor, categoriesFor, libraryFor, stepCount } from "./workouts.js";
import { addDays } from "../util.js";
import type { Plan, Workout } from "../types.js";

const kitData = (kit: Kit[] | null): KitData => ({ text: "Sessions only use what you have.", options: KITS.map((id) => ({ id, name: KIT[id], on: !!kit?.includes(id) })) });

/** All rides or runs. */
export function libraryData(sport: "ride" | "run", thr: any, today: string): LibraryData {
  const cats = categoriesFor(sport), lib: any[] = libraryFor(sport), U = unitsOf(thr), run = sport === "run", u = unitsFor(sport, thr);
  return {
    state: "plan",
    date: today,
    sport,
    notice: run && !thr?.pace ? { text: "Paces show once Watts Next knows your threshold pace.", button: "Set it", open: "/settings#pace" } : null,
    search: run ? "Search runs" : "Search workouts",
    unit: "workout",
    note: unitText(sport, thr),
    types: cats.map((c: any) => ({ id: c.id, name: c.name, ...(CAT_ZONE[c.id] ? { zone: CAT_ZONE[c.id] } : {}), about: aboutFor({ sport, about: c.blurb, aboutHr: c.blurbHr }, u) })),
    lengths: LENGTHS.map(([id, name]) => ({ id, name, short: name })),
    order: [...lib].sort((a, b) => a.level - b.level || a.duration - b.duration).map((w) => w.id),
    list: lib.map((w): LibraryItem => ({
      id: w.id,
      name: w.name,
      text: `${longDur(w.duration)} · ${w.tss} TSS`,
      more: `level ${w.level}`,
      in: [w.cat],
      length: LENGTHS.find((l) => w.duration / 60 >= l[2] && w.duration / 60 < l[3])![0],
      find: haystack(w, cats),
      blocks: graphData(w.steps, U(w)).blocks.map((b) => [b.x1, b.y0, b.y1, b.zone]),
      open: "/workouts/" + w.id,
    })),
  };
}

/** Strength or mobility sessions, the rider's own first. */
export function sessionsData(kind: GymKind, kit: Kit[] | null, own: GymSession[], today: string): LibraryData {
  return {
    state: "plan",
    date: today,
    sport: kind,
    notice: null,
    search: "Search sessions",
    unit: "session",
    note: fitText("", kit),
    types: [
      { id: "own", name: "Yours" },
      { id: "ride", name: "For cycling" },
      { id: "run", name: "For running" },
      ...GYM_CATS[kind].map(([id, name, about]) => ({ id, name, about, note: fitText(id, kit) })),
    ],
    lengths: GYM_LENGTHS.map(([id, name]) => ({ id, name, short: shortLength(name) })),
    list: sessionList(kind, kit, own).map(({ s, items, min, hay }): LibraryItem => ({
      id: s.id,
      name: s.n,
      text: `${min} min`,
      more: `${items.length} exercise${items.length === 1 ? "" : "s"} · ${tag(s).toLowerCase()}`,
      ...(lacks(s, kit) ? { needs: lacks(s, kit) } : {}),
      in: [...(s.own ? ["own"] : [s.cat]), ...(["ride", "run"] as const).filter((x) => s.sport === x || s.sport === "both")],
      length: GYM_LENGTHS.find((l) => l[2](min))![0],
      find: hay,
      stills: items.filter((i) => i.x.id).slice(0, 4).map((i) => i.x.id),
      open: "/workouts/session/" + s.id,
    })),
    kit: kitData(kit),
    build: { title: "Build your own", text: kind === "mobility" ? "Stretches, rolling, or what your physio gave you" : "Your exercises, sets and rests", open: "/workouts/build?s=" + kind },
  };
}

/** planned: there is a plan to put it on; without one it goes on the calendar. */
type Said = { message?: string; to?: string; planned?: boolean };
export function workoutPageData(w: Workout, thr: any, today: string, { message = "", to, planned = true }: Said = {}): WorkoutPageData {
  const sport = sportOf(w), u = unitsOf(thr)(w), fuel = fuelFor(w), run = sport === "run";
  return {
    state: "plan",
    date: today,
    message,
    ...(to ? { to } : {}),
    sport,
    head: { line: `${categoriesFor(sport).find((c) => c.id === w.cat)?.name || "Workout"} · Level ${w.level} of 10`, title: w.name!, text: `${summaryLine(w, u)}. ${aboutFor(w, u)}` },
    workout: {
      graph: graphData(w.steps, u),
      steps: stepLines(w.steps, u, w.sport),
      about: "", // it's said on top
      fuel: fuel ? [fuel.before, fuel.text].filter((x): x is string => !!x) : [],
      hints: { steps: `${stepCount(w.steps, u)} steps`, fuel: fuel?.per ? `${fuel.per} carbs` : "Drink" },
    },
    stats: [
      { value: longDur(w.duration!), name: "Duration" },
      ...(run && thr?.pace ? [{ value: `≈ ${runKm(w, thr.pace)} km`, name: "Distance" }] : fuel?.per ? [{ value: fuel.per, name: "Carbs" }] : []),
      { value: String(w.tss), name: "TSS" },
      { value: (w.if as number).toFixed(2), name: "Intensity" },
    ],
    use: {
      title: "Use this workout",
      from: addDays(today, -1),
      rows: [
        ...(planned ? [{ title: "Put on my plan", text: `Replaces that day's ${run ? "workout" : "ride"} and updates your calendar.`, button: "Use", do: "put" }] : []),
        { title: planned ? "Only add to calendar" : "Add to calendar", text: "Goes to Intervals.icu, then on to Zwift, Garmin or Wahoo. Sending it again for the same day replaces it.", button: "Send", do: "send" },
      ],
    },
  };
}

export function sessionData({ s, kit, plan, mine, picked }: { s: GymSession; kit: Kit[] | null; plan: Plan | null; mine: boolean; picked?: string[] }, weights: Weights, who: Body | null, today: string, { message = "", to }: Said = {}): SessionData {
  const items = gymItems(s, kit || []), strength = s.kind === "strength", site = (title: string, text: string, button: string): Action => ({ title, text, button, send: { do: "open" }, open: "/workouts/build/" + s.id });
  return {
    state: "plan",
    date: today,
    message,
    ...(to ? { to } : {}),
    sign: s.kind,
    who,
    head: { line: `${kindText(s)} · ${s.own ? "Yours" : SPORT_TEXT[s.sport]}`, title: s.n, text: s.about || "" },
    show: [...new Set(items.map((i) => i.x.id).filter(Boolean))],
    stats: [
      { value: `${gymMinutes(s, items)} min`, name: "Duration" },
      { value: String(items.length), name: "Exercises" },
      { value: String(items.reduce((t, i) => t + i.sets, 0)), name: "Sets" },
      ...(strength ? [] : [{ value: "No load", name: "On your week" }]),
    ],
    start: items.length ? { title: "Follow along", text: "Set by set, with timers for holds and rests.", button: "Start" } : null,
    days: daysWith(plan, s.id, today).map((date) => ({ date, day: dayLabel(date) })),
    how: howText(s, items),
    items: items.map((i) => ({ id: i.x.id, name: i.x.n, text: itemText(i, !!s.own, kit), ...(i.note ? { note: i.note } : {}) })),
    kit: s.own ? null : { ...kitData(kit), line: kitLine(s, items, kit) },
    actions: s.own ? (mine ? [site("Change this session", "On the website. Days you already put it on follow.", "Edit")] : []) : [site("Make it your own", "Copy it and change anything, on the website.", "Copy")],
    use: { title: "Use this session", from: today, rows: [{ title: plan ? "Put on my plan" : "Add to calendar", text: usesText(plan, strength), button: plan ? "Use" : "Send", do: "put" }] },
    follow: followData(s, kit, today, picked, weights),
    save: plan ? saveText(s.kind) : "",
  };
}
