// Fewer Workers KV writes. The free plan allows 1,000 writes a day for the whole account (reads: 100,000), and
// page visits used to rewrite records only to move a "checked at" time forward (the plan every 3 min of browsing,
// the Garmin snapshot every 5, the athlete info every hour), which used half of it by midday on 21 Dec.
//
// Now a record is written only when something in it changed. The "checked at" times that change on every check
// (volatile fields) are kept in this Worker instance's memory instead: a later read in the same instance gets them
// back on top of the stored record, as long as the stored record is still the one they were noted for. Another
// instance (or after a restart) sees the older stored time, so it may check Intervals.icu or Garmin again a little
// early: an API call, never a KV write.

import type { Env } from "../types.js";

type Path = string[];
const PATHS = new Map<string, Path[]>();
const at = (o: any, p: Path) => p.reduce((x, k) => (x == null ? undefined : x[k]), o);
function setAt(o: any, p: Path, v: any) {
  const parent = at(o, p.slice(0, -1));
  if (parent == null || typeof parent !== "object") return;
  if (v === undefined) delete parent[p[p.length - 1]];
  else parent[p[p.length - 1]] = v;
}
const parse = (fields: string[]) => fields.map((f) => f.split("."));
const pathsFor = (fields: string[]) => {
  const key = fields.join("|");
  if (!PATHS.has(key)) PATHS.set(key, parse(fields));
  return PATHS.get(key)!;
};

// The record as JSON without its volatile fields: what decides whether it needs writing.
export function steady(value: any, fields: string[]) {
  if (value == null || typeof value !== "object") return JSON.stringify(value ?? null);
  // Taken off for the moment and put back (no copy of a large plan on every check).
  const paths = pathsFor(fields);
  const kept = paths.map((p) => {
    const parent = at(value, p.slice(0, -1));
    const has =
      parent != null && typeof parent === "object" && Object.prototype.hasOwnProperty.call(parent, p[p.length - 1]);
    return has ? { v: parent[p[p.length - 1]] } : null;
  });
  paths.forEach((p, i) => kept[i] && setAt(value, p, undefined));
  try {
    return JSON.stringify(value);
  } finally {
    paths.forEach((p, i) => kept[i] && setAt(value, p, kept[i]!.v));
  }
}

// Whose record: the rider's key space (scopedKV sets scope; the owner's is "") and the key.
const idOf = (env: Env, key: string) => `${(env.USERS as any)?.scope || ""}\u0000${key}`;
// Per record: the steady JSON last stored or read, and the volatile values noted on top of it.
const noted = new Map<string, { base: string; vals: any[] }>();
const MAX_NOTED = 500;

// After reading a record: put back volatile values noted in this instance since, if the record is unchanged.
export function overlay(env: Env, key: string, value: any, fields: string[]) {
  if (value == null || typeof value !== "object") return value;
  const n = noted.get(idOf(env, key));
  if (!n || n.base !== steady(value, fields)) return value;
  pathsFor(fields).forEach((p, i) => setAt(value, p, n.vals[i]));
  return value;
}

// Note the volatile values of a record that wasn't written because nothing else changed.
export function note(env: Env, key: string, value: any, fields: string[], base = steady(value, fields)) {
  if (noted.size >= MAX_NOTED) noted.delete(noted.keys().next().value!);
  noted.set(idOf(env, key), { base, vals: pathsFor(fields).map((p) => at(value, p)) });
}
// A real write: the stored record is now the truth, nothing to put back on it.
export const forget = (env: Env, key: string) => noted.delete(idOf(env, key));

// Write `value` under `key` only when it differs from `before` (the steady JSON of what is stored, null when
// nothing is) apart from its volatile fields. Returns whether it wrote.
export async function putChanged(
  env: Env,
  key: string,
  value: any,
  fields: string[],
  before: string | null,
  opts?: any,
) {
  const now = steady(value, fields);
  if (before != null && before === now) {
    note(env, key, value, fields, now);
    return false;
  }
  await env.USERS.put(key, JSON.stringify(value), opts);
  forget(env, key);
  return true;
}

// Read a JSON record with any volatile values this instance noted put back.
export async function getQuiet(env: Env, key: string, fields: string[]) {
  const v = await env.USERS.get<any>(key, "json");
  return overlay(env, key, v, fields);
}

// Write a JSON record unless what's stored already says the same (one read, which is 100 times cheaper on the free
// plan than a write).
export async function putQuiet(env: Env, key: string, value: any, fields: string[], opts?: any) {
  const old = await env.USERS.get<any>(key, "json").catch(() => null);
  return putChanged(env, key, value, fields, old == null ? null : steady(old, fields), opts);
}

// For tests: forget everything noted.
export const resetQuiet = () => noted.clear();
