// A D1 database for the tests: Node's own SQLite behind D1's API.
import { AsyncLocalStorage } from "node:async_hooks";
import { DatabaseSync } from "node:sqlite";
import { joined } from "../src/index.js";
import { SCHEMA, TABLES, placeOf } from "../src/db/schema.js";

// Queries each request made (D1's free plan allows 50): run a worker call inside inRequest, `most` has the worst one.
const request = new AsyncLocalStorage();
export const most = { n: 0, what: "" };
export const inRequest = (what, fn) => request.run({ n: 0, what }, fn);
const counted = () => {
  const r = request.getStore();
  if (r && ++r.n > most.n) Object.assign(most, r);
};
export function countRequests(worker) {
  const { fetch, scheduled } = worker;
  worker.fetch = (req, ...a) =>
    inRequest(req.method + " " + new URL(req.url).pathname, () => fetch.call(worker, req, ...a));
  worker.scheduled = (ev, ...a) => inRequest("cron " + ev.cron, () => scheduled.call(worker, ev, ...a));
}

export function fakeD1() {
  const sql = new DatabaseSync(":memory:");
  const db = { sql, queries: 0, fail: null, prepare: (q) => stmt(q, []), batch: async (list) => all(list) };
  // Like D1: a batch happens completely or not at all.
  const all = (list) => {
    sql.exec("BEGIN");
    try {
      const out = list.map((s) => s.go());
      sql.exec("COMMIT");
      return out;
    } catch (e) {
      sql.exec("ROLLBACK");
      throw e;
    }
  };
  const stmt = (q, args) => {
    const go = () => {
      db.queries++;
      counted();
      if (db.fail) throw new Error(db.fail);
      db.before?.(q, args);
      db.saving?.(q, args);
      const st = sql.prepare(q);
      if (/^SELECT|\bRETURNING\b/.test(q)) return { results: st.all(...args), meta: { changes: 0 } };
      return { results: [], meta: { changes: Number(st.run(...args).changes) } };
    };
    return { bind: (...a) => stmt(q, a), go, all: async () => go(), run: async () => go() };
  };
  return db;
}

// The key a row is saved under: placeOf the other way round.
function keyOf(table, id) {
  if (table === "sessions") return "watts:sid:" + id[0];
  if (table === "accounts") return "watts:rider:" + id[0];
  if (table === "app_state") return "watts:" + id[0];
  const [rider, ...rest] = id;
  const name =
    {
      plans: "plan",
      chats: "chat",
      notification_settings: "push",
      checkins: "checkin:" + rest[0],
      activity_data: rest.join(":"),
    }[table] || rest[0];
  return (rider === "owner" ? "watts:" : `watts:u:${rider}:`) + name;
}

// Tell `fn` each record the Worker saves, in KV or the database, until the function this returns is called.
const watcher = (db) => (kv, fn) => {
  const { put } = kv;
  kv.put = (k, v, ...a) => (fn(k, v), put.call(kv, k, v, ...a));
  if (db)
    db.saving = (q, args) => {
      const cols = TABLES[q.match(/^(?:INSERT INTO|UPDATE) (\w+)/)?.[1]];
      if (!cols) return;
      const n = cols.length,
        key = keyOf(q.split(" ")[q.startsWith("UPDATE") ? 1 : 2], args.slice(0, n));
      if (placeOf(key)) fn(key, args[n]);
    };
  return () => {
    kv.put = put;
    if (db) db.saving = null;
  };
};

// For the big suites with WATTS_D1=1: everything runs with the database, while the tests keep looking at and changing
// `store` (the fake KV's Map): there it shows the database's records along with what's in KV. Returns the env part to
// add, wrap (the env as src/index.ts hands it on, for functions the tests call themselves), and the fake KV's own way
// to read and write; saves(kv, fn): see watcher.
export function withFakeD1(store, worker) {
  if (!process.env.WATTS_D1)
    return {
      wrap: joined,
      env: {},
      saves: watcher(null),
      get: (k) => store.get(k),
      keys: () => store.keys(),
      put: (k, v) => store.set(k, v),
      del: (k) => store.delete(k),
    };
  const db = fakeD1();
  countRequests(worker);
  process.on("exit", (code) => {
    console.log(`most queries in one request: ${most.n} (${most.what})`);
    if (!code && most.n > 40) process.exitCode = 1;
  });
  for (const s of SCHEMA) db.sql.exec(s);
  const get = store.get.bind(store),
    keys = store.keys.bind(store),
    set = store.set.bind(store),
    del = store.delete.bind(store),
    clear = store.clear.bind(store);
  const is = (p) => TABLES[p.table].map((c) => c + " = ?").join(" AND ");
  const row = (k, v) => {
    const p = placeOf(k),
      cols = TABLES[p.table];
    const { changes } = db.sql.prepare(`DELETE FROM ${p.table} WHERE ${is(p)}`).run(...p.id);
    if (v != null)
      db.sql
        .prepare(
          `INSERT INTO ${p.table} (${cols.join(", ")}, data, updated_at) VALUES (${cols.map(() => "?").join(", ")}, ?, '')`,
        )
        .run(...p.id, String(v));
    return !!changes;
  };
  const all = () => {
    const out = new Map([...keys()].map((k) => [k, get(k)]));
    for (const [t, cols] of Object.entries(TABLES))
      for (const r of db.sql.prepare(`SELECT * FROM ${t} WHERE data IS NOT NULL`).all()) {
        const k = keyOf(
          t,
          cols.map((c) => r[c]),
        );
        if (placeOf(k)) out.set(k, r.data); // not the database's own notes in app_state
      }
    return out;
  };
  store.get = (k) => {
    const p = placeOf(k);
    return p ? (db.sql.prepare(`SELECT data FROM ${p.table} WHERE ${is(p)}`).get(...p.id)?.data ?? undefined) : get(k);
  };
  store.has = (k) => store.get(k) !== undefined;
  store.set = (k, v) => (placeOf(k) ? row(k, v) : set(k, v), store);
  store.delete = (k) => (placeOf(k) ? row(k, null) : del(k));
  store.clear = () => {
    for (const t of Object.keys(TABLES)) db.sql.exec("DELETE FROM " + t);
    clear();
  };
  for (const m of ["keys", "values", "entries", "forEach"]) store[m] = (...a) => all()[m](...a);
  store[Symbol.iterator] = () => all().entries();
  Object.defineProperty(store, "size", { get: () => all().size });
  console.log("(with the Watts Next database)");
  return {
    wrap: (env, ctx) => joined({ WATTS_DB: db, ...env }, ctx),
    env: { WATTS_DB: db },
    saves: watcher(db),
    get,
    keys,
    put: set,
    del,
  };
}
