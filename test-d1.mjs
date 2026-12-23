// A D1 database for the tests: Node's own SQLite behind D1's API.
import { AsyncLocalStorage } from "node:async_hooks";
import { DatabaseSync } from "node:sqlite";
import { wattsStore } from "./src/db/store.js";
import { SCHEMA, TABLES, placeOf } from "./src/db/schema.js";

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
  worker.fetch = (req, ...a) => inRequest(req.method + " " + new URL(req.url).pathname, () => fetch.call(worker, req, ...a));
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
      const st = sql.prepare(q);
      if (/^SELECT|\bRETURNING\b/.test(q)) return { results: st.all(...args), meta: { changes: 0 } };
      return { results: [], meta: { changes: Number(st.run(...args).changes) } };
    };
    return { bind: (...a) => stmt(q, a), go, all: async () => go(), run: async () => go() };
  };
  return db;
}

// For the big suites with WATTS_D1=1: everything runs with the database, while the tests keep looking at and changing
// `store` (the fake KV's Map). A change the tests make there is made in the database too; what the Worker saves
// reaches `store` only as its KV backup. Returns the env part to add, wrap (the env as src/index.ts
// hands it on, for functions the tests call themselves), and the fake KV's own way to write.
export function withFakeD1(store, worker) {
  if (!process.env.WATTS_D1) return { wrap: (env) => env, env: {}, put: (k, v) => store.set(k, v), del: (k) => store.delete(k) };
  const db = fakeD1();
  countRequests(worker);
  process.on("exit", (code) => {
    console.log(`most queries in one request: ${most.n} (${most.what})`);
    if (!code && most.n > 40) process.exitCode = 1;
  });
  for (const s of SCHEMA) db.sql.exec(s);
  const set = store.set.bind(store), del = store.delete.bind(store), clear = store.clear.bind(store);
  const row = (k, v) => {
    const p = placeOf(k);
    if (!p) return;
    const cols = TABLES[p.table];
    db.sql.prepare(`DELETE FROM ${p.table} WHERE ${cols.map((c) => c + " = ?").join(" AND ")}`).run(...p.id);
    if (v != null) db.sql.prepare(`INSERT INTO ${p.table} (${cols.join(", ")}, data, updated_at) VALUES (${cols.map(() => "?").join(", ")}, ?, '')`).run(...p.id, String(v));
  };
  const done = () => db.sql.exec(`INSERT INTO app_state (name, data, updated_at) VALUES ('kv-copy', '{"started":1,"copied":0,"done":2}', '')`);
  done();
  store.set = (k, v) => (row(k, v), set(k, v));
  store.delete = (k) => (row(k, null), del(k));
  store.clear = () => {
    for (const t of Object.keys(TABLES)) db.sql.exec("DELETE FROM " + t);
    done();
    clear();
  };
  console.log("(with the Watts Next database)");
  return { wrap: (env) => ({ ...env, USERS: wattsStore(env.USERS, db) }), env: { WATTS_DB: db }, put: set, del };
}
