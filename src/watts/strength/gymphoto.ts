// A coach's whiteboard (or notes) with a strength session, turned into one of the athlete's own sessions: each line is
// matched to the exercise library by name, so it gets its picture and how-to. A name the library doesn't have stays as
// written: matching never guesses, a wrong picture is worse than none.
import { EXERCISES, exerciseById, type Exercise } from "./exercises.js";
import { cleanOwn, doseText, gymItems, gymMinutes, type GymSession, type OwnItem } from "./gym.js";
import type { Day } from "../../types.js";

/** What the AI is asked for each exercise. */
export const EXERCISE_FORMAT = `Exercises, in the photo's order: {"text": the line as written, "name": the exercise in English, without sets or weight ("Romanian deadlift"), "sets": 4, "reps": 8, "seconds": null, "weight": "20 kg", "rest_seconds": null, "note": ""}
"seconds" instead of "reps" when it's held or done for time ("plank 3 x 45 s"). "weight" as written, or "". "note": anything else on the line, short ("10, 8, 6 reps", "as many as you can", "slow down"). null for what the photo doesn't say. Rounds of a circuit are the sets of each exercise. A warm-up or cool-down on the bike, on foot or on a rower is no exercise: say it in the top "note". Never add an exercise, a number or advice of your own.
"name" is never an abbreviation: read gym shorthand and other languages ("one leg DL" = Single-leg deadlift, "šuoliai" = Squat jump). When the line is one of these moves, "name" is copied from here exactly; when it's a different move, even a similar one, it's that move's own name: ${EXERCISES.map((x) => x.n).join("; ")}.
"x2 ×12" after a one-arm, one-leg or side move is 12 reps on each side: reps 12, note "each side", never 2 sets.
"physio": true only when the photo or the message says it comes from a physio or a doctor, else false.`;

const plain = (v: any) =>
  String(v || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
// "Push-ups" and "push up" are the same name.
const one = (v: any) =>
  plain(v)
    .split(" ")
    .map((w) => (w.length > 3 && !/ss$/.test(w) ? w.replace(/s$/, "") : w))
    .join(" ");
const NAMES = new Map<string, string>(),
  PLURAL = new Map<string, string>(),
  AKA = new Map<string, string>();
// Gym shorthand written out, on the board and in the library's names alike: "one leg DL", "SL deadlifts" and "1-leg deadlift" are the same.
const SHORT: Record<string, string> = {
  sl: "single leg",
  sa: "single arm",
  dl: "deadlift",
  rdl: "romanian deadlift",
  db: "dumbbell",
  kb: "kettlebell",
  bb: "barbell",
};
const long = (v: any) =>
  one(
    plain(v)
      .replace(/( x ?\d*)+$/, "")
      .replace(/\b(?:one|1|single) (leg|arm)(?:ged|ed)?\b/g, "single $1")
      .split(" ")
      .map((w) => SHORT[w.replace(/(..)s$/, "$1")] || w)
      .join(" "),
  );
const LONG = new Map<string, string>();
const put = (m: Map<string, string>, k: string, id: string) => k && !m.has(k) && m.set(k, id);
for (const x of EXERCISES) (put(NAMES, plain(x.n), x.id), put(PLURAL, one(x.n), x.id), put(AKA, plain(x.n), x.id));
for (const x of EXERCISES) for (const a of x.aka) put(AKA, plain(a), x.id);
for (const x of EXERCISES) for (const a of x.aka) put(AKA, one(a), x.id);
for (const x of EXERCISES) for (const a of [x.n, ...x.aka]) put(LONG, long(a), x.id);
// Just "squats": on the back with a weight, without one otherwise.
const SQUATS = new Set(["squat", "squats", "pritupimai"]);

/** The library's exercise with that name (English, gym shorthand or Lithuanian), or null. */
export function matchExercise(name: any, weight = false): Exercise | null {
  const p = plain(name),
    s = one(name);
  if (!p) return null;
  if (SQUATS.has(p)) return exerciseById(weight ? "backsquat" : "airsquat");
  const id = NAMES.get(p) || PLURAL.get(s) || AKA.get(p) || AKA.get(s) || LONG.get(long(name));
  return id ? exerciseById(id) : null;
}

const num = (v: any) =>
  v != null && v !== "" && Number.isFinite(Number(v)) && Number(v) > 0 ? Math.round(Number(v)) : 0;
/** "Pull-ups: 4 × 8, 20 kg" as the AI's shape, when it answered with plain lines. */
export function readLine(line: any): {
  text: string;
  name: string;
  sets: number | null;
  reps: number | null;
  seconds: number | null;
  weight: string;
  rest_seconds: null;
  note: string;
} {
  const text = String(line || "").trim();
  // "x2 ×12": 12 on each side, with or without the sets in front.
  const sides = /(?:(\d+)\s*)?[x×*]\s*2\s*[x×*]\s*(\d+)(?!\s*(?:kg|\d))/i.exec(text);
  if (sides)
    return {
      ...readLine(text.replace(sides[0], " ")),
      text,
      sets: sides[1] ? Number(sides[1]) : null,
      reps: Number(sides[2]),
      seconds: null,
      note: "each side",
    };
  // "×12" alone: the reps, when the sets are said once for the whole board.
  const reps = /^(.*[^\d\s])\s*[x×*]\s*(\d+)(?!\s*(?:kg|\d|[x×*]))/i.exec(text);
  if (reps && !/\d\s*[x×*]/i.test(text))
    return { ...readLine(reps[1] + text.slice(reps[0].length)), text, reps: Number(reps[2]), seconds: null };
  const m = /(\d+)\s*[x×*]\s*(\d+)(?:\s*[-–]\s*\d+)?\s*(min|s\b|sec\w*|sek\w*|")?/i.exec(text);
  const max = m ? null : /(\d+)\s*[x×*]\s*(max\w*|amrap|iki galo)?/i.exec(text);
  const only = m || max ? null : /(\d+)\s*(min|s|sec\w*|sek\w*)\b/i.exec(text);
  const w = /(\d+(?:[.,]\d+)?)\s*kg\b/i.exec(text),
    n = m ? Number(m[2]) * (/^min/i.test(m[3] || "") ? 60 : 1) : 0;
  const secs = only ? Number(only[1]) * (/^min/i.test(only[2]) ? 60 : 1) : m?.[3] ? n : null;
  const name = text
    .replace((m || max || only)?.[0] || "", " ")
    .replace(w?.[0] || "", " ")
    .replace(/[@:,;()]+/g, " ")
    .replace(/^[\s\d.)•*-]+/, "")
    .replace(/\s+/g, " ")
    .trim();
  return {
    text,
    name,
    sets: m || max ? Number((m || max)![1]) : null,
    reps: m && !m[3] ? n : null,
    seconds: secs,
    weight: w?.[0] || "",
    rest_seconds: null,
    note: max?.[2] ? "as many as you can" : "",
  };
}

function itemOf(e: any, fixed: boolean): { o: OwnItem; said: string } | null {
  const r = typeof e === "string" ? readLine(e) : e || {},
    text = String(r.text || r.name || "").trim();
  const line = readLine(text),
    written = line.name,
    weight = String(r.weight || "").trim() || (fixed ? "" : line.weight),
    heavy = !!(weight || line.weight);
  if (!written && !r.name) return null;
  // What the board says first; after a correction ("those are goblet squats"), the corrected name.
  const [a, b] = fixed ? [r.name, written] : [written, r.name],
    x = matchExercise(a, heavy) || (fixed && a ? null : matchExercise(b, heavy));
  const secs = num(r.seconds),
    reps = num(r.reps),
    sets = num(r.sets);
  // "x2" on a one-sided move only says that both sides do it, and the dose says that already.
  const each = /\b(each|per)\s+(side|leg|arm)\b|\/\s*(side|leg)|kiekvien|\bpusei\b/i.test(`${text} ${r.note || ""}`),
    fits = x && !(x.hold && reps && !secs),
    oneSided = fits
      ? x.side
      : each || /^single (leg|arm)\b/.test(long(written)) || /^single (leg|arm)\b/.test(long(r.name));
  const note = String(r.note || "").trim(),
    notes = [
      weight,
      oneSided && /^([x×]\s*2|(on\s+)?(each|per|both)\s+(sides?|legs?|arms?))[.\s]*$/i.test(note) ? "" : note,
    ];
  if (!secs && !reps) notes.push("no reps on the photo");
  const base = {
    sets: sets || (secs || reps ? 1 : 3),
    rest: r.rest_seconds == null ? 60 : Math.max(0, num(r.rest_seconds)),
  };
  const done = (o: any) => {
    const note = notes.filter(Boolean).join(", ");
    return { o: { ...base, ...o, ...(note ? { note } : {}) }, said: text };
  };
  // Reps of something the library holds for time ("side plank 3 × 10") are another exercise, so it stays as written.
  if (fits) {
    if (x.hold) return done({ id: x.id, reps: secs || 30 });
    if (!secs) return done({ id: x.id, reps: reps || 10 });
    // Counted in the library, for time on the board: about as many as fit.
    notes.push(`for ${secs} s`);
    return done({ id: x.id, reps: Math.max(1, Math.round(secs / (x.rep * (x.side ? 2 : 1)))) });
  }
  return done({
    n: (fixed && r.name) || written || r.name,
    reps: secs || reps || 10,
    ...(secs ? { hold: true } : {}),
    ...(oneSided ? { side: true } : {}),
  });
}

const PHYSIO = /\bphysio\w*|\bfizio\w*|kinezi\w*|reabilit\w*|\brehab\w*/i;
/** The preview of a strength photo (a chat draft like the coach's sessions, gymcoach.ts), or null when no exercise was read. */
export function photoSession(
  o: any,
  name: string,
  date: Day,
  lines: string[],
  caption = "",
  fixed = false,
): any | null {
  const from = Array.isArray(o.exercises) && o.exercises.length ? o.exercises : lines;
  const got = from
    .slice(0, 20)
    .map((e: any) => itemOf(e, fixed))
    .filter(Boolean) as { o: OwnItem; said: string }[];
  if (!got.length) return null;
  const xs = got.map((g) => g.o.id && exerciseById(g.o.id));
  const physio = o.physio === true || PHYSIO.test([name, caption, ...lines].join(" ")),
    mobility = xs.every((x) => x && x.mob);
  const { s, error } = cleanOwn({
    kind: physio ? "physio" : mobility ? "mobility" : "strength",
    n: name,
    about: [physio ? "From your physio." : "From your workout photo.", String(o.note || "").trim()]
      .filter(Boolean)
      .join(" "),
    own: got.map((g) => g.o),
  });
  if (error) return null;
  return photoDraft(
    s,
    date,
    got.map((g) => g.said),
  );
}
function photoDraft(s: GymSession, date: Day, said: string[]) {
  const items = gymItems(s, []);
  return {
    kind: "gym",
    from: "photo",
    gym: s.kind,
    ...(s.physio ? { physio: true } : {}),
    own: s,
    name: s.n,
    date,
    min: gymMinutes(s, items),
    x: items.map((i) => i.x.id).filter(Boolean),
    items: items.map((i, k) => {
      const line = said[k] || "",
        same = !i.x.id || one(readLine(line).name) === one(i.x.n);
      return {
        ...(i.x.id ? { id: i.x.id } : {}),
        n: i.x.n,
        dose: doseText(i),
        ...(i.note ? { note: i.note } : {}),
        ...(line ? { said: line } : {}),
        ...(same ? {} : { other: true }),
      };
    }),
    status: "pending",
  };
}
/** The draft in the AI's shape, for a correction in the chat. */
export const photoExercises = (d: any) =>
  gymItems(d.own, []).map((i, k) => ({
    text: d.items[k]?.said || i.x.n,
    name: i.x.n,
    sets: i.sets,
    ...(i.x.hold ? { seconds: i.reps } : { reps: i.reps }),
    weight: "",
    rest_seconds: i.rest,
    note: i.note || "",
  }));
/** "Pull-ups stays as text": what has no picture. */
export function unknownLine(d: any) {
  const no = d.items.filter((i: any) => !i.id).map((i: any) => i.n);
  if (!no.length) return "";
  return `There's no picture for ${no.length === 1 ? no[0] : no.length === 2 ? no.join(" and ") : no.length === d.items.length ? "these" : `${no.length} of these`}, so ${no.length > 1 ? "they stay" : "it stays"} as text.`;
}
