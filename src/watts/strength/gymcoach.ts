// Strength and mobility for the AI coach: finding a session, a preview of one for a day (a chat draft, saved like a
// workout's), and taking one off. Only library sessions and the athlete's own, so every exercise has its picture and
// how-to. Physio sessions belong to the physio: never suggested, changed or taken off here.
import { addDays } from "../../util.js";
import { isStrengthDay } from "../plan/adapt.js";
import { KIT, KITS, exerciseById, type Kit } from "./exercises.js";
import {
  GYM,
  GYM_CATS,
  doseText,
  drop,
  dropStrength,
  gymById,
  gymItems,
  gymMinutes,
  gymOn,
  kindText,
  lacks,
  putGym,
  slotOf,
  type GymItem,
  type GymKind,
  type GymSession,
} from "./gym.js";
import { autoDays } from "./gymplan.js";
import { skipStrength, undoStrength } from "../plan/manage.js";
import { weekOf } from "../plan/planweeks.js";
import type { Day, Plan } from "../../types.js";

/** The athlete's equipment (null: never said) and the sessions they built. */
export interface GymCtx {
  kit: Kit[] | null;
  own: GymSession[];
}

/** What a session can leave out, by the exercises that have it. */
export const AVOID: Record<string, string[]> = {
  deep_knee_bends: [
    "backsquat",
    "goblet",
    "airsquat",
    "splitsquat",
    "dbsplit",
    "lunge",
    "sidelunge",
    "stepup",
    "stepdown",
    "boxsquat1",
    "wallsit",
    "jumpsq",
    "deepsq",
    "wgs",
    "couch",
    "adductor",
    "child",
    "quad",
    "frontsquat",
    "sumo",
    "walklunge",
    "boxjump",
    "legpress",
    "legext",
    "nordic",
    "burpee",
    "ballwall",
    "mbthrust",
    "mblunge",
    "mbslam",
    "ballpray",
    "ballroll",
  ],
  jumps: ["jumpsq", "pogo", "mclimb", "boxjump", "burpee"],
  bending_forward: [
    "deadlift",
    "rdl",
    "dbrdl",
    "slrdl",
    "bentrow",
    "row",
    "onerow",
    "fold",
    "hamst",
    "hamstand",
    "seattwist",
    "sumo",
    "kbswing",
    "situp",
    "situppress",
    "crunch",
    "russian",
    "burpee",
    "mbslam",
    "mbchop",
    "mbsitup",
    "mbtwist",
    "ballcrunch",
    "ballext",
    "inchworm",
  ],
  weight_on_hands: [
    "onerow",
    "pushup",
    "kneepush",
    "incpush",
    "plank",
    "sideplank",
    "bear",
    "mclimb",
    "birddog",
    "dog",
    "cobra",
    "wgs",
    "adductor",
    "dips",
    "abwheel",
    "nordic",
    "copenhagen",
    "burpee",
    "rollcalf",
    "rollshin",
    "rollham",
    "rollquad",
    "rollhip",
    "rollit",
    "rolladd",
    "rollglute",
    "balltuck",
    "ballstir",
    "ballroll",
    "mbpush",
    "inchworm",
    "ballinch",
  ],
  arms_overhead: [
    "press",
    "situppress",
    "pullup",
    "chinup",
    "lats",
    "dog",
    "triext",
    "latpull",
    "hangleg",
    "abwheel",
    "rolllats",
    "ballpray",
    "ballback",
    "mbslam",
    "mbthrust",
    "mbsitup",
    "mbchop",
  ],
  weights: [
    "backsquat",
    "goblet",
    "dbsplit",
    "deadlift",
    "rdl",
    "dbrdl",
    "row",
    "onerow",
    "bentrow",
    "situppress",
    "press",
    "floorpress",
    "frontsquat",
    "sumo",
    "kbswing",
    "benchpress",
    "curl",
    "triext",
    "latraise",
    "farmer",
    "legpress",
    "legext",
    "legcurl",
    "latpull",
    "cablerow",
    "mbslam",
    "mbthrust",
    "mbtwist",
    "mbchop",
    "mbsitup",
    "mbchest",
    "mblunge",
  ],
};
const list = (v: any): string[] =>
  (Array.isArray(v) ? v : typeof v === "string" ? v.split(/[,\s]+/) : []).map((x) => String(x).trim()).filter(Boolean);

/** Pain or an injury in the athlete's own words. Sore or tired muscles after training aren't. */
const PAIN =
  /\b(pain(s|ful)?|hurt(s|ing)?|ache?s?|aching|injur\w*|tendin\w*|tendon\w*|sprain\w*|strained|pulled (a|my)|twinge|niggle\w*|sciatica|hernia\w*|torn|swollen|numb(ness)?)\b|skaud\w*|skausm\w*|traum\w*|patemp\w*/i;
const NO_PAIN =
  /\b(no|not|without|zero|free of|never|isn'?t|doesn'?t|don'?t|didn'?t)\s+(any\s+|really\s+|in\s+)?(more\s+)?(pain|hurt\w*|injur\w*|aches?)\b|\bpain[- ]?(free|cave)\b/gi;
export const saysPain = (texts: any[]) => texts.some((t) => PAIN.test(String(t || "").replace(NO_PAIN, " ")));
const PAIN_STOP =
  "The athlete mentions pain or an injury. Don't pick or suggest exercises for it. Offer to make training easier (take the strength session off, ease or skip the ride) and say to see a doctor or physio if it stays or gets worse.";

/** The session with the athlete's equipment, without what to avoid, and no longer than asked. Null when too little is left. */
export function fitSession(
  s: GymSession,
  kit: Kit[] | null,
  { avoid = [], max = 0 }: { avoid?: string[]; max?: number } = {},
): { s: GymSession; items: GymItem[] } | null {
  const no = new Set(avoid.flatMap((a) => AVOID[a] || (exerciseById(a) ? [a] : [])));
  let out: { s: GymSession; items: GymItem[] };
  if (s.own) out = { s: { ...s, own: s.own.filter((o) => !o.id || !no.has(o.id)) }, items: [] };
  else
    out = {
      s: {
        ...s,
        x: s.x
          .map(([ids, a, b, c]) => [ids.filter((id) => !no.has(id)), a, b, c] as GymSession["x"][number])
          .filter((x) => x[0].length),
      },
      items: [],
    };
  const size = () => (out.s.own || out.s.x).length,
    full = (s.own || s.x).length;
  const work = () => (out.items = gymItems(out.s, kit || []));
  work();
  // Too long: the last exercises go, the main ones come first.
  while (max && size() > 2 && gymMinutes(s, out.items) > max + 2) {
    out = {
      s: out.s.own ? { ...out.s, own: out.s.own.slice(0, -1) } : { ...out.s, x: out.s.x.slice(0, -1) },
      items: [],
    };
    work();
  }
  const left = out.items.length;
  if (!left || (max && gymMinutes(s, out.items) > max + 2) || (left < full && (left < 2 || left < full / 2)))
    return null;
  // Kept as the library's session with the exercises that are left (gymItems' `picked`).
  return s.own
    ? out
    : {
        s,
        items: gymItems(
          s,
          [],
          out.items.map((i) => i.x.id),
        ),
      };
}

export const sessionNamed = (id: any, own: GymSession[]) => own.find((s) => s.id === id) || gymById(String(id));

/** For the find_session tool. */
export function findSessions(
  a: any,
  g: GymCtx,
  most = 30,
): {
  sessions: {
    id: string;
    name: string;
    minutes: number;
    type?: string;
    for: string;
    exercises: string;
    about: string;
  }[];
  note?: string;
} {
  const kind: GymKind = a.kind === "mobility" ? "mobility" : "strength",
    avoid = list(a.avoid),
    max = Number(a.max_minutes) || 0,
    min = Number(a.min_minutes) || 0;
  const out = [...g.own.filter((s) => !s.physio), ...GYM]
    .filter((s) => s.kind === kind && (!a.sport || s.sport === "both" || s.sport === a.sport))
    .flatMap((s) => {
      const f = fitSession(s, g.kit, { avoid });
      if (!f) return [];
      const minutes = gymMinutes(s, f.items);
      if ((max && minutes > max + 2) || minutes < min - 2) return [];
      return [
        {
          id: s.id,
          name: s.n + (lacks(s, g.kit) ? ` (needs a ${lacks(s, g.kit)}: ask if they have one)` : ""),
          minutes,
          type: s.own ? "built by the athlete" : GYM_CATS[s.kind].find((c) => c[0] === s.cat)?.[1],
          for: s.sport,
          exercises: f.items.map((i) => i.x.n).join(", "),
          about: s.about,
        },
      ];
    });
  return out.length
    ? { sessions: out.slice(0, most) }
    : { sessions: [], note: "Nothing fits. Try other minutes or less to avoid." };
}

/** What's on the preview card, and enough to put the session on a day when it's saved. */
export interface GymDraft {
  kind: "gym";
  from: "coach";
  gym: GymKind;
  sid: string;
  own?: GymSession;
  name: string;
  date: Day;
  min: number;
  x: string[];
  items: { id?: string; n: string; dose: string }[];
  about: string;
  note?: string;
  status: "pending";
}
const WD = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const wd = (d: Day) => WD[(new Date(d + "T12:00:00Z").getUTCDay() + 6) % 7];

/** The set_session tool: a session for a day, as a draft. plan null: a day of a rider on daily suggestions. */
export function gymDraft(
  plan: Plan | null,
  a: any,
  g: GymCtx,
  today: Day,
  said: any[] = [],
): { error?: string; draft?: GymDraft; pain?: true } {
  const date = String(a.date || today),
    s = sessionNamed(a.session_id, g.own),
    avoid = list(a.avoid);
  if (!s) return { error: "No such session. Use an id from find_session." };
  if (s.physio)
    return {
      error:
        "That is a session from the athlete's physio. You don't change or place those; the athlete can put it on a day themselves under Workouts.",
    };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < today) return { error: "Only today or a later day." };
  if (plan && !weekOf(plan, date)) return { error: "That day is outside the plan." };
  const unknown = avoid.filter((x) => !AVOID[x] && !exerciseById(x));
  if (unknown.length)
    return { error: `Unknown in avoid: ${unknown.join(", ")}. Use ${Object.keys(AVOID).join(", ")}.` };
  const now = gymOn(plan, date).find((x) => slotOf(x.s) === s.kind);
  if (now?.e.done) return { error: `${now.s.n} on that day is already done, so it can't change.` };
  // The same session again keeps the exercises it already has there.
  const same = now?.s.id === s.id && (avoid.length > 0 || Number(a.max_minutes) > 0);
  const base = same
    ? {
        ...now.s,
        ...(now.s.own
          ? {}
          : {
              x: s.x
                .map(([ids, ...r]) => [ids.filter((id) => now.e.x.includes(id)), ...r] as GymSession["x"][number])
                .filter((x) => x[0].length),
            }),
      }
    : s;
  const f = fitSession(base, same ? KITS : g.kit, { avoid, max: Number(a.max_minutes) || 0 });
  if (!f)
    return {
      error:
        "Too little of that session is left that way. Pick another with find_session, with the same avoid and minutes.",
    };
  const x = f.items.map((i) => i.x.id).filter(Boolean);
  // With pain: only less of what is already there, never something new.
  if (
    saysPain(said) &&
    !(now && x.every((id) => now.e.x.includes(id)) && f.items.every((i) => i.x.id || now.s.id === s.id))
  )
    return { error: PAIN_STOP, pain: true };
  const notes: string[] = [];
  if (plan) {
    const copy = structuredClone(plan),
      res = putGym(copy, f.s, f.items, date, today);
    if (res.error) return { error: res.error };
    const took = res.text!.match(/ \(took (.+) off the plan\)/)?.[1];
    if (took) notes.push(`${took} comes off the plan on ${wd(date)}.`);
    if (
      s.kind === "strength" &&
      !now &&
      isStrengthDay(plan, date) &&
      !autoDays(plan).includes(WD.indexOf(wd(date)) + 1)
    )
      notes.push(`${wd(date)} is a day for your own coach's strength session: this goes in its place.`);
  }
  return {
    draft: {
      kind: "gym",
      from: "coach",
      gym: s.kind,
      sid: s.id,
      ...(f.s.own ? { own: f.s } : {}),
      name: s.n,
      date,
      min: gymMinutes(s, f.items),
      x,
      items: f.items.map((i) => ({ ...(i.x.id ? { id: i.x.id } : {}), n: i.x.n, dose: doseText(i) })),
      about: s.about,
      ...(notes.length ? { note: notes.join(" ") } : {}),
      status: "pending",
    },
  };
}
/** A draft's session and exercises. Null: the library doesn't have it any more. */
export function draftSession(d: any): { s: GymSession; items: GymItem[] } | null {
  const s: GymSession | null = d.own || gymById(d.sid);
  return s ? { s, items: gymItems(s, [], d.x) } : null;
}

/** The remove_session tool. A strength day that loses its session is a normal day again. */
export function removeSession(plan: Plan, a: any, today: Day): { error?: string; text?: string } {
  const date = String(a.date),
    kind: GymKind = a.kind === "mobility" ? "mobility" : "strength";
  if (date < today || !weekOf(plan, date)) return { error: "That day can't be changed." };
  const on = gymOn(plan, date).find((x) => slotOf(x.s) === kind);
  if (on?.e.done) return { error: `${on.s.n} is already done.` };
  if (kind === "mobility") {
    if (!on)
      return {
        error: gymOn(plan, date).some((x) => x.s.physio)
          ? "Only a physio session is there, and that one is the athlete's and their physio's to change."
          : "There's no mobility session on that day.",
      };
    drop(plan, date, (s) => slotOf(s) === kind);
    // Not filled in again by the plan.
    plan.gymSkip = { ...(plan.gymSkip || {}), [date]: [...new Set([...(plan.gymSkip?.[date] || []), kind])] };
    return { text: `Took ${on.s.n} off ${date}.` };
  }
  if (!isStrengthDay(plan, date)) return { error: "That isn't a strength day." };
  let back = "";
  if (plan.strengthDates?.[date]) {
    const r = undoStrength(plan, date, today);
    if (r.error) return r;
    back = r.text!.match(/: (.+ is back)\.$/)?.[1] || "";
  }
  if (isStrengthDay(plan, date)) {
    const r = skipStrength(plan, date, today);
    if (r.error) return r;
  }
  dropStrength(plan, date);
  return { text: `Took ${on ? on.s.n : "strength"} off ${date}${back ? `, and ${back}` : ""}.` };
}

/** Short lines on the sessions of the days ahead, for the chat: what's in them, so a change can be judged. */
export function gymLines(plan: Plan, g: GymCtx, today: Day, days: number) {
  const out: string[] = [];
  for (let i = 0; i <= days; i++) {
    const date = addDays(today, i);
    for (const { s, e } of gymOn(plan, date))
      if (!s.physio)
        out.push(
          `${date}: ${kindText(s)}, ${s.id}, "${s.n}", ${e.min} min${e.done ? ", done" : ""}: ${gymItems(s, [], e.x)
            .map((x) => x.x.n)
            .join(", ")}`,
        );
  }
  return `${out.length ? `Strength and mobility sessions in the app (kind, session id, name, minutes, exercises):\n${out.join("\n")}\n` : ""}Strength equipment: ${kitWords(g.kit)}.`;
}
export const kitWords = (kit: Kit[] | null) =>
  !kit
    ? "not told yet (sessions use no equipment until they pick it under Workouts, Strength)"
    : kit.length
      ? kit.map((k) => KIT[k].toLowerCase()).join(", ")
      : "none";
/** Session ids in an answer read as their names. */
export const idsToNames = (t: string) => t.replace(/\b[sm]-[a-z0-9]+(?:-[a-z0-9]+)*\b/g, (id) => gymById(id)?.n || id);
