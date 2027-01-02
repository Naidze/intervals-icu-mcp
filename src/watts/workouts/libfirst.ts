// The coach chat picks from the library first (asked for on 23 Dec 2026). It builds a workout of its own only when
// the athlete asks for that ("make your own"), says how the session should look ("3x7min tempo") and the library has
// nothing like it, or sends a photo of a workout (photo.ts keeps those as they are on the photo). The prompt tells the models so; the checks here hold them to it (chattools.ts build_workout).

import { categoryOf } from "./custom.js";
import { flatten, libraryFor, metrics } from "./workouts.js";

const OWN =
  /\b(custom\w*|photo|picture|screenshot|nuotrauk\w*|(your|my) own|from scratch|brand.?new|invent|design|(not|isn'?t|outside|without) (in |from |of )?(the |our |your )?library|(don'?t|do not) use (the |our |your )?library)\b/i;
const LENGTH = /\d+(?:[.,]\d+)?\s*(?:[-–]|to)?\s*(?:\d+\s*)?-?(?:h|hrs?|hours?|m|mins?|minutes?|val\w*)\b/gi;
// Words that describe the inside of a session, not only its kind or total length.
const SHAPE = new RegExp(
  [
    "\\d\\s*(?:x|×|\\*|times|po|kartus)\\s*\\d", // 3x7, 3 times 7
    "\\d+\\s*(?:\\/|on)\\s*\\d+", // 30/30
    "\\d+\\s*(?:%|w\\b|watts?|rpm|bpm|km\\b|k\\b|s\\b|secs?\\b|seconds?\\b|m(?:et(?:er|re)s?)\\b)",
    "\\d:\\d\\d", // a pace
    "\\b(?:\\d+|two|three|four|five|six|seven|eight|nine|ten)\\s+(?:\\w+\\s+){0,2}(?:blocks?|reps?|repeats?|sets?|efforts?|intervals|sprints|surges|bursts|strides|hills)\\b",
    "\\b(?:blocks?|reps|repeats|sets|efforts?|intervals)\\s+of\\b",
    "\\d+\\s*(?:m|mins?|minutes?)\\s+(?:at|@)",
    "\\b(?:cadence|hr|heart rate|pyramid|ladder|warm-?\\s?up|cool-?\\s?down|between|followed by|finish(?:ing)? with|recover(?:y|ies) of|rests?\\s+of)\\b",
  ].join("|"),
  "i",
);
// The athlete said how the workout should look, or asked for one the coach makes up.
export function givesGuidance(text: any) {
  const t = String(text || "");
  if (OWN.test(t) || SHAPE.test(t)) return true;
  // One length is the session's ("a 60 min tempo ride"); two are parts of it.
  return (
    (t.replace(/\b\d\s*h(?:ours?|rs?)?\s*\d{1,2}(?:\s*m(?:in(?:ute)?s?)?)?\b/gi, "1h").match(LENGTH) || []).length > 1
  );
}
export const wantsOwn = (text: any) => OWN.test(String(text || ""));
// A message about the inside of a library preview ("shorter rests", "make the last block 10 min"): that changes the
// steps. Anything else ("something easier", "make it Friday") is for the coach and the library.
const INSIDE =
  /\b(blocks?|reps?|repeats?|sets?|efforts?|intervals?|rests?(?! day)|recover(y|ies)(?! (ride|run|spin|day|workout|session)))\b/i;
export const changesSteps = (text: any) => givesGuidance(text) || INSIDE.test(String(text || ""));
// Names a workout at all ("a hard ride for tomorrow", "some tempo"); "build it" alone says nothing about which.
const NAMES_ONE =
  /\b(ride|rides|workout|session|spin|training|run|jog|something|tempo|threshold|sweet ?spot|vo2\w*|intervals?|endurance|recovery|sprints?|anaerobic|treniruot\w*|bėgim\w*)\b/i;
export const plainAsk = (text: any) => NAMES_ONE.test(String(text || "")) && !givesGuidance(text);

const easyMax: Record<string, number> = { ride: 76, run: 87 };
const isEasy = (w: any, sport: string) =>
  flatten(w.steps).every((s: any) => s.d < 60 || Math.max(s.p ?? 0, s.from ?? 0, s.to ?? 0) <= easyMax[sport]);

// The library workouts nearest to one the coach built: same kind, and about as long as the athlete asked (or as the
// built one). Empty when the library has none that fits, so building is right.
export function closestInLibrary(steps: any, sport: string, want: number | null, easy: boolean): any[] {
  const m = metrics(steps, sport),
    min = want || m.duration / 60;
  const room = want ? Math.max(5, want * 0.1) : Math.max(15, min * 0.25);
  const cats = easy
    ? sport === "run"
      ? ["easy", "recovery", "long"]
      : ["endurance", "recovery"]
    : [categoryOf(steps, sport)];
  const far = (w: any) => Math.abs(w.duration / 60 - min) + (easy ? 0 : Math.abs(w.tss - m.tss) / 2);
  return libraryFor(sport)
    .filter((w: any) => cats.includes(w.cat) && Math.abs(w.duration / 60 - min) <= room && (!easy || isEasy(w, sport)))
    .sort((a: any, b: any) => far(a) - far(b));
}

// The repeat a workout is about: { reps, d, p, rest } (3 × 10 min at 84%, 4 min easy), or null when it isn't one
// plain repeat (over-unders, two different sets).
export function mainSet(steps: any) {
  const sets = (steps || []).filter((s: any) => s.reps && s.label !== "Openers");
  if (sets.length !== 1 || sets[0].steps.some((s: any) => s.reps)) return null;
  const [work, ...rest] = [...sets[0].steps].sort((a: any, b: any) => (b.p ?? 0) - (a.p ?? 0));
  if (!work?.p || rest.length > 1) return null;
  return { reps: sets[0].reps, d: work.d, p: work.p, rest: rest[0]?.d ?? 0 };
}
// Details a library workout with the same repeat may not have.
const DETAILS =
  /%|\d\s*w\b|watts?|rpm|cadence|\bhr\b|heart|bpm|pace|\bkm\b|\d:\d\d|warm-?\s?up|cool-?\s?down|\bthen\b|followed|surge|burst|finish|\band \d/i;
// The library workout that already is what the coach built for "3x10 tempo", or null.
export function sameInLibrary(steps: any, sport: string, ask: any, want: number | null) {
  const a = mainSet(steps);
  if (!a || DETAILS.test(String(ask || ""))) return null;
  const load = metrics(steps, sport).tss,
    saysRest = /\b(rest|recover\w*|easy|between)\b/i.test(String(ask || ""));
  const same = libraryFor(sport).filter((w: any) => {
    const b = mainSet(w.steps);
    return (
      b &&
      w.cat !== "test" &&
      b.reps === a.reps &&
      Math.abs(b.d - a.d) <= 5 &&
      Math.abs(b.p - a.p) <= 3 &&
      (!saysRest || b.rest === a.rest) &&
      (!want || Math.abs(w.duration / 60 - want) <= Math.max(5, want * 0.1)) &&
      Math.abs(w.tss - load) <= load * 0.25 &&
      !/cadence|climb|hill|surge|burst/i.test(w.name)
    );
  });
  return same.sort((x: any, y: any) => Math.abs(x.tss - load) - Math.abs(y.tss - load))[0] || null;
}

// find_workouts: by kind, length and repeat. At most 25, spread over short to long (the first 25 of a big category
// left out most of its sizes).
export function searchLibrary(sport: string, a: any) {
  const all = libraryFor(sport).filter(
    (w: any) =>
      (!a.category || w.cat === a.category) &&
      (!a.max_minutes || w.duration <= a.max_minutes * 60) &&
      (!a.min_minutes || w.duration >= a.min_minutes * 60),
  );
  const reps = Number(a.reps) || 0,
    len = Number(a.rep_minutes) || 0;
  const hit =
    reps || len
      ? all.filter((w: any) => {
          const s = mainSet(w.steps);
          return s && (!reps || s.reps === reps) && (!len || Math.abs(s.d - len * 60) <= 5);
        })
      : [];
  const from = (hit.length ? hit : all).sort((x: any, y: any) => x.duration - y.duration);
  const list =
    from.length <= 25 ? from : Array.from({ length: 25 }, (_, i) => from[Math.round((i * (from.length - 1)) / 24)]);
  return { list, missing: !!(reps || len) && !hit.length };
}
