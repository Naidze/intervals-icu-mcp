// One-time: deletes the old copies of Watts Next's records from Workers KV, now that the database has them. A little on
// each request until it's done (src/index.ts); goes once /storage says it's finished.
//
// A copy only goes when the database has that record, when it belongs to a rider who has left, or when it's a sign-in
// (the app no longer looks those up in KV). Anything else stays and is counted by kind, for someone to look at. Before
// the first one goes, the latest backup of every rider has to open. Never touched: the connector's records and
// `backup:`, which begin differently, and the short-lived copies that belong in KV (KV_ONLY).

import type { Env } from "../types.js";
import { backupOpens } from "./backup.js";
import { allRiders } from "./riders.js";
import { kvOnly, placeOf, type Place } from "./schema.js";
import { putRow, readRows } from "./store.js";

const PREFIXES = ["train:", "watts:"]; // the names until December 2026, and now
const PER_STEP = 100; // keys looked at
const PER_DAY = 800; // deletes; the free plan has 1,000 a day, and the app needs some
const SETTLE = 600; // seconds after the first step: Worker instances with the old code may still save copies

const row = (name: string): Place => ({ table: "app_state", id: [name] });
const STATE = row("kv-clean");
export interface CleanState {
  started: number; // seconds
  backups: string[]; // riders whose latest backup opened
  at: number; // which prefix
  cursor?: string | null;
  deleted: number;
  inPass: number;
  left: Record<string, number>; // what this pass left, by kind
  day: string;
  today: number; // deletes on `day`
  wait?: number; // seconds: nothing before then
  done?: number;
}
export async function cleanState(env: Env): Promise<CleanState | null> {
  const [v] = await readRows(env.WATTS_DB!, [STATE]);
  return v ? JSON.parse(v) : null;
}

const rest = new WeakMap<object, number>(); // per database: when this instance looks again (ms)
export const nothingToClean = (db: object) => (rest.get(db) || 0) > Date.now();

/** env.USERS is KV itself here, not the store in front of the database. */
export async function cleanStep(env: Env, { settle = SETTLE, perStep = PER_STEP, perDay = PER_DAY } = {}) {
  const db = env.WATTS_DB;
  if (!db || nothingToClean(db)) return;
  rest.set(db, Date.now() + (settle ? 20_000 : 0)); // one step at a time
  try {
    const now = Math.floor(Date.now() / 1000), day = new Date().toISOString().slice(0, 10);
    const [state, copy, ridersIn] = await readRows(db, [STATE, row("kv-copy"), row("riders-copied")]);
    const s: CleanState = state ? JSON.parse(state) : { started: now, backups: [], at: 0, deleted: 0, inPass: 0, left: {}, day, today: 0 };
    const save = () => putRow(db, STATE, JSON.stringify(s));
    if (s.done) return void rest.set(db, Infinity);
    if (!state) await save();
    const from = Math.max(s.started + settle, s.wait || 0);
    if (now < from) return void rest.set(db, from * 1000);
    if (!copy || !JSON.parse(copy).done || !ridersIn) throw new Error("The copy to the database never finished.");
    const riders = await allRiders(db);

    const unchecked = ["owner", ...Object.keys(riders).filter((id) => riders[id].approved)].find((id) => !s.backups.includes(id));
    if (unchecked) {
      await backupOpens(env, unchecked);
      s.backups.push(unchecked);
      return void (await save());
    }

    if (s.day !== day) (s.day = day), (s.today = 0);
    if (s.today + perStep > perDay) return void rest.set(db, Date.parse(day) + 86400e3);

    const prefix = PREFIXES[s.at];
    const page: any = await env.USERS.list({ prefix, limit: perStep, ...(s.cursor ? { cursor: s.cursor } : {}) });
    const keys = page.keys.map((k: any) => split(k.name, prefix)).filter((k: Key) => prefix === "train:" || !kvOnly("watts:" + k.name));
    const found = await readRows(db, keys.map((k: Key) => k.place || row("none")));
    const go: string[] = [];
    keys.forEach((k: Key, i: number) => {
      const old = prefix === "train:" && kvOnly("watts:" + k.name); // caches nothing reads by their old name
      const goes = old || (k.place && found[i] != null) || (k.rider && !riders[k.rider]) || k.name === "riders" || k.name.startsWith("sid:");
      if (goes) return void go.push(k.key);
      const word = k.name.split(":")[0], kind = prefix + (/^[a-z-]+$/.test(word) ? word : "other");
      s.left[kind] = (s.left[kind] || 0) + 1;
    });
    await Promise.all(go.map((k) => env.USERS.delete(k)));
    s.deleted += go.length;
    s.inPass += go.length;
    s.today += go.length;
    s.cursor = page.list_complete ? null : page.cursor;
    if (page.list_complete && ++s.at === PREFIXES.length) {
      // KV lists can be a minute behind, so once more until there's nothing to delete.
      if (!s.inPass) {
        s.done = now;
        console.log(`Old KV records deleted: ${s.deleted}; left: ${JSON.stringify(s.left)}`);
      } else {
        Object.assign(s, { at: 0, inPass: 0, left: {}, wait: settle ? now + 300 : 0 });
      }
    }
    await save();
  } catch (e) {
    if (settle) rest.set(db, Date.now() + 3600e3); // e.g. KV out of deletes for today
    throw e;
  }
}

interface Key {
  key: string;
  name: string; // without the prefix and the rider
  rider: string | null; // null: the owner's, or nobody's
  place: Place | null;
}
function split(key: string, prefix: string): Key {
  const name = key.slice(prefix.length), of = name.match(/^u:([^:]+):(.*)$/);
  return { key, name: of ? of[2] : name, rider: of ? of[1] : null, place: placeOf("watts:" + name) };
}
