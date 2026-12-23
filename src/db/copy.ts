// Copying Watts Next's old records from Workers KV into the database, a little on each request until it's done
// (src/index.ts). Nothing in KV is changed or removed. It can stop, repeat or run twice at once without harm: a row
// that is already in the database is newer and is left alone.

import type { D1Database } from "@cloudflare/workers-types";
import { placeOf } from "./schema.js";
import { COPY_STATE, copyDone, insertRows, noteCopy, putRow, readRows, stamp, type CopyState, type Row } from "./store.js";

const PER_STEP = 50; // keys looked at per request
// The first copy waits this long: right after a deploy, Worker instances with the old code may still save to KV.
// Until a record is copied it is read from KV, so their changes still count.
export const SETTLE = 300;

export async function copyState(db: D1Database): Promise<CopyState | null> {
  const [v] = await readRows(db, [COPY_STATE]);
  return v ? JSON.parse(v) : null;
}
const save = (db: D1Database, s: CopyState) => putRow(db, COPY_STATE, JSON.stringify(s));

let busy = 0; // when this instance's running step started: one at a time

export async function copyStep(kv: any, db: D1Database, settle = SETTLE) {
  if (copyDone(db) || Date.now() - busy < 20_000) return;
  busy = Date.now();
  try {
    let s = await copyState(db);
    noteCopy(db, s);
    if (s?.done) return;
    if (!s) await save(db, (s = { started: Math.floor(Date.now() / 1000), copied: 0 }));
    if (Date.now() / 1000 - s.started < settle) return;
    let page: any;
    try {
      page = await kv.list({ prefix: "train:", limit: PER_STEP, ...(s.cursor ? { cursor: s.cursor } : {}) });
    } catch (e) {
      if (!s.cursor) throw e;
      page = await kv.list({ prefix: "train:", limit: PER_STEP }); // an old cursor: start over
      s.copied = 0;
    }
    const rows = await Promise.all(
      page.keys.map(async ({ name, expiration }: any): Promise<Row | null> => {
        const place = placeOf(name);
        const data = place && (await kv.get(name));
        return place && data != null ? { ...place, data, expires: expiration ? stamp(expiration) : null } : null;
      }),
    );
    const found = rows.filter((r): r is Row => !!r);
    await insertRows(db, found);
    s.copied += found.length;
    s.cursor = page.list_complete ? null : page.cursor;
    if (page.list_complete) s.done = Math.floor(Date.now() / 1000);
    await save(db, s);
    noteCopy(db, s);
    if (s.done) console.log(`Watts Next data copied to D1: ${s.copied} records`);
  } finally {
    busy = 0;
  }
}
