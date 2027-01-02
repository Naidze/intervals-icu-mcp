// Two changes to one plan, made at the same time from the same starting point, put together (savePlan, sync.ts).
//
// What only one side changed is taken from that side. Where both changed the same thing, `mine` or `theirs` wins as asked.
// Days are independent: a ride moved on Friday and a score saved on Tuesday both stay.

import type { Plan } from "../../types.js";

type Side = "mine" | "theirs";
const text = (v: unknown) => JSON.stringify(v) ?? "";
const same = (a: unknown, b: unknown) => a === b || text(a) === text(b);
const isMap = (v: any): v is Record<string, any> => !!v && typeof v === "object" && !Array.isArray(v);

/** One value: the side that changed it, or `wins` when both did. */
function pick(base: any, mine: any, theirs: any, wins: Side) {
  if (same(mine, base)) return theirs;
  if (same(theirs, base)) return mine;
  return wins === "mine" ? mine : theirs;
}

/** Each entry of an object by itself; `each` says how. An entry that ends up undefined is left out. */
function byKey(base: any, mine: any, theirs: any, each: (b: any, m: any, t: any, key: string) => any) {
  const out: Record<string, any> = {};
  for (const k of new Set([...Object.keys(theirs || {}), ...Object.keys(mine || {})])) {
    const v = each(base?.[k], mine?.[k], theirs?.[k], k);
    if (v !== undefined) out[k] = v;
  }
  return out;
}

/** Lists only added to and taken from (the log, calendar workouts to delete). */
function asSet(base: any[] = [], mine: any[] = [], theirs: any[] = []) {
  const had = new Set(base.map(text)),
    kept = new Set(mine.map(text)),
    there = new Set(theirs.map(text));
  const added = mine.filter((x) => !had.has(text(x)) && !there.has(text(x)));
  const rest = theirs.filter((x) => kept.has(text(x)) || !had.has(text(x)));
  // New entries go where that side put them: in front of the old ones or after them.
  return mine.length && added.length && text(mine[0]) === text(added[0]) ? [...added, ...rest] : [...rest, ...added];
}

/** Lists of things with a key of their own (weeks by start, sessions by date), kept in that order. */
function byId(
  base: any[] = [],
  mine: any[] = [],
  theirs: any[] = [],
  id: string,
  each: (b: any, m: any, t: any) => any,
) {
  const map = (l: any[]) => Object.fromEntries(l.map((x) => [x[id], x]));
  const all = byKey(map(base), map(mine), map(theirs), each);
  return Object.values(all).sort((a, b) => (a[id] < b[id] ? -1 : 1));
}
const unique = (l: any, id: string) =>
  Array.isArray(l) && l.every((x) => x?.[id]) && new Set(l.map((x) => x[id])).size === l.length;

// What a day is and why belongs together: never half of one side's choice and half of the other's.
const CHOICE = ["workoutId", "original", "adapted", "picked", "instead", "role", "status"];
function session(base: any, mine: any, theirs: any, wins: Side) {
  if (!isMap(base) || !isMap(mine) || !isMap(theirs)) return pick(base, mine, theirs, wins);
  const choice = (s: any) => CHOICE.map((k) => s[k]);
  const from = same(choice(mine), choice(base))
    ? theirs
    : same(choice(theirs), choice(base))
      ? mine
      : wins === "mine"
        ? mine
        : theirs;
  const out = byKey(base, mine, theirs, (b, m, t, k) => (CHOICE.includes(k) ? from[k] : pick(b, m, t, wins)));
  // What was done belongs to a day that's done.
  if (from.status !== "done") {
    if (from.actual === undefined) delete out.actual;
    else out.actual = from.actual;
  }
  return out;
}

const DAY_MAPS = [
  "runs",
  "lifts",
  "extras",
  "liftMain",
  "unmatched",
  "picked",
  "rideAt",
  "strengthOff",
  "gym",
  "gymSkip",
];

export function mergePlans(base: Plan, mine: Plan, theirs: Plan, wins: Side): Plan {
  const out = byKey(base, mine, theirs, (b, m, t, key) => {
    if (same(m, b)) return t;
    if (same(t, b)) return m;
    if (key === "log" || key === "pendingDeletes") return asSet(b, m, t);
    // Every workout either side has; savePlan takes out what no day uses.
    if (key === "custom") return { ...b, ...t, ...m };
    if (DAY_MAPS.includes(key)) return byKey(b, m, t, (x, y, z) => pick(x, y, z, wins));
    if (key === "weeks" && [b, m, t].every((l) => unique(l, "start"))) {
      return byId(b, m, t, "start", (wb, wm, wt) => {
        if (![wb, wm, wt].every((w) => isMap(w) && unique(w.sessions, "date"))) return pick(wb, wm, wt, wins);
        return byKey(wb, wm, wt, (x, y, z, k) =>
          k === "sessions" ? byId(x, y, z, "date", (sb, sm, st) => session(sb, sm, st, wins)) : pick(x, y, z, wins),
        );
      });
    }
    return pick(b, m, t, wins);
  });
  return out as Plan;
}
