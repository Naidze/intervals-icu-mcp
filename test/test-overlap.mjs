// Two changes at the same moment: a plan or a record changed in one place while another place is still working on it.
// Runs with the database and with Workers KV alone.
import { wattsStore } from "../src/db/store.js";
import { fakeD1 } from "./test-d1.mjs";
import { mergePlans } from "../src/watts/plan/merge.js";
import { swap, updateRecord } from "../src/watts/record.js";
import { loadPlan, savePlan } from "../src/watts/plan/sync.js";
import { runDaily } from "../src/watts/today/daily.js";
import { scopedKV, takeAI, AI_LIMITS, setRiderClaudeKey, saveRiderRecord } from "../src/watts/account/rider.js";
import { saveAccountToken, updateAccount } from "../src/watts/account/account.js";
import { saveConsent } from "../src/watts/account/consent.js";
import { addDevice, dropDevices, loadPush, updatePush } from "../src/watts/messages/push.js";
import { emptyUse, claudeUse, saveClaudeUse } from "../src/watts/coach/claude.js";
import { generatePlan } from "../src/watts/plan/plan.js";

let n = 0;
const assert = (ok, what) => {
  if (!ok) {
    console.error("FAIL:", what);
    process.exit(1);
  }
  n++;
  console.log("ok - " + what);
};
const clone = (x) => JSON.parse(JSON.stringify(x));
const fakeKV = () => {
  const m = new Map();
  return {
    m,
    async get(k, t) {
      const v = m.get(k) ?? null;
      return v != null && t === "json" ? JSON.parse(v) : v;
    },
    async put(k, v) {
      m.set(k, v);
    },
    async delete(k) {
      m.delete(k);
    },
    async list() {
      return { keys: [], list_complete: true };
    },
  };
};
const TODAY = "2026-12-28"; // a Monday
const newPlan = () =>
  generatePlan(
    { goal: { type: "ftp" }, level: "intermediate", days: { 2: 60, 4: 60, 6: 120 }, strength: [] },
    TODAY,
    TODAY,
  );
const sessions = (p) => p.weeks.flatMap((w) => w.sessions);

// ---- putting two changes together ----
{
  const base = {
    ...newPlan(),
    log: [{ text: "old" }],
    pendingDeletes: [1, 2],
    custom: { a: { id: "a" } },
    note: { text: "n" },
  };
  const [d1, d2, d3] = sessions(base);
  const edit = (fn) => {
    const p = clone(base);
    fn(p, sessions(p));
    return p;
  };
  const mine = edit((p, s) => {
    s[0].workoutId = "w-mine";
    s[0].picked = { on: TODAY };
    p.log.unshift({ text: "mine" });
    p.pendingDeletes = [];
    p.level = "advanced";
  });
  const theirs = edit((p, s) => {
    s[1].status = "done";
    s[1].actual = { load: 50 };
    p.log.unshift({ text: "theirs" });
    p.pendingDeletes.push(3);
    p.readiness = { date: TODAY };
  });
  const m = mergePlans(base, mine, theirs, "mine"),
    at = (p, d) => sessions(p).find((s) => s.date === d);
  assert(
    at(m, d1.date).workoutId === "w-mine" &&
      at(m, d2.date).actual.load === 50 &&
      m.level === "advanced" &&
      m.readiness.date === TODAY,
    "merge: changes to different days and fields both stay",
  );
  assert(
    m.log.map((x) => x.text).join() === "mine,theirs,old" && m.pendingDeletes.join() === "3",
    "merge: the log has both, and what was deleted isn't deleted again",
  );
  assert(
    JSON.stringify(mergePlans(base, mine, clone(base), "theirs")) === JSON.stringify(mine) &&
      JSON.stringify(mergePlans(base, clone(base), theirs, "mine")) === JSON.stringify(theirs),
    "merge: with one change it's that one",
  );
  // The same day changed on both sides: one side's choice, whole.
  const eased = edit((p, s) => {
    Object.assign(s[0], { workoutId: "w-easy", original: s[0].workoutId, adapted: "ease", eventId: 9 });
  });
  const a = at(mergePlans(base, eased, mine, "theirs"), d1.date),
    b = at(mergePlans(base, mine, eased, "mine"), d1.date);
  assert(
    [a, b].every((s) => s.workoutId === "w-mine" && !s.adapted && !s.original && s.picked && s.eventId === 9),
    "merge: the rider's pick stays whole, the calendar's id is kept",
  );
  // A ride moved while the old day was scored.
  const moved = edit((p) => {
    const w = p.weeks[0],
      s = w.sessions.find((x) => x.date === d1.date);
    w.sessions = w.sessions.filter((x) => x !== s);
  });
  const rated = edit((p, s) => {
    s[0].synced = "x";
  });
  assert(
    !at(mergePlans(base, moved, rated, "mine"), d1.date) &&
      !at(mergePlans(base, rated, moved, "theirs"), d1.date) &&
      at(mergePlans(base, moved, rated, "mine"), d3.date),
    "merge: a day taken off stays off",
  );
  const undone = edit((p, s) => {
    s[2].workoutId = "z";
  });
  const done = edit((p, s) => {
    s[2].status = "done";
    s[2].actual = { load: 9 };
  });
  const u = at(mergePlans(base, undone, done, "mine"), d3.date);
  assert(u.status === "planned" && !u.actual, "merge: a day that isn't done has no result");
}

for (const kind of ["database", "KV"]) {
  const kv = fakeKV(),
    db = kind === "database" ? fakeD1() : null;
  const top = db ? wattsStore(kv, db) : kv,
    env = { USERS: top, CREDENTIALS_KEY: "k" },
    at = (what) => `${kind}: ${what}`;
  if (db) await top.get("watts:plan"); // makes the tables
  // ---- saving only over what was read ----
  assert(
    (await swap(env, "watts:tabs", "1", null)) &&
      !(await swap(env, "watts:tabs", "2", null)) &&
      !(await swap(env, "watts:tabs", "2", "0")) &&
      (await swap(env, "watts:tabs", "2", "1")) &&
      (await top.get("watts:tabs")) === "2",
    at("a record is saved only over the one it was made from"),
  );
  await top.delete("watts:tabs");
  assert(
    !(await swap(env, "watts:tabs", "3", "2")) && (await top.get("watts:tabs")) === null,
    at("a deleted record doesn't come back"),
  );
  if (db) {
    await top.put("watts:aiuse:2026-01-01", "{}", { expirationTtl: 60 });
    db.sql.exec("UPDATE ai_usage SET expires_at = '2020-01-01 00:00:00'");
    assert(
      (await swap(env, "watts:aiuse:2026-01-01", "{}", null, { expirationTtl: 60 })) &&
        (await top.get("watts:aiuse:2026-01-01")) === "{}",
      at("one past its time counts as none"),
    );
  }

  // ---- the plan ----
  for (const e of [env, { ...env, USERS: scopedKV(top, "i7") }]) {
    await savePlan(e, newPlan());
    const slow = await loadPlan(e),
      quick = await loadPlan(e),
      day = (p, i) => sessions(p)[i];
    day(quick, 0).status = "skipped";
    await savePlan(e, quick);
    slow.readiness = { date: TODAY, score: 70 };
    day(slow, 1).adapted = "ease";
    await savePlan(e, slow, { background: true });
    let now = await loadPlan(e);
    assert(
      day(now, 0).status === "skipped" && now.readiness.score === 70 && day(now, 1).adapted === "ease",
      at("a change saved during the daily update stays, and so does the update"),
    );
    assert(
      day(slow, 0).status === "skipped" && !Object.keys(slow).includes("runPace"),
      at("the plan at hand has both"),
    );
    slow.level = "beginner";
    await savePlan(e, slow);
    assert((await loadPlan(e)).level === "beginner", at("and can be saved again"));
    // Another plan, or none, meanwhile.
    const old = await loadPlan(e),
      next = { ...newPlan(), id: "next" };
    await savePlan(e, next);
    old.level = "advanced";
    await savePlan(e, old);
    now = await loadPlan(e);
    assert(
      now.id === "next" && now.level !== "advanced" && old.id === "next",
      at("a new plan isn't undone by a change to the old one"),
    );
    now.level = "advanced";
    await e.USERS.delete("watts:plan");
    await savePlan(e, now);
    assert((await loadPlan(e)) === null, at("an ended plan doesn't come back"));
  }

  // The daily update itself, with a slow Intervals.icu.
  {
    await savePlan(env, newPlan());
    const real = globalThis.fetch;
    let first = true;
    globalThis.fetch = async (url, init = {}) => {
      if (first) {
        first = false;
        const p = await loadPlan(env);
        sessions(p)[2].status = "skipped";
        await savePlan(env, p);
      }
      return Response.json(
        String(url).includes("/events/bulk") ? JSON.parse(init.body).map((e, i) => ({ id: i + 1, ...e })) : [],
      );
    };
    await runDaily(env, { cred: "x" }, TODAY, { force: true });
    globalThis.fetch = real;
    const p = await loadPlan(env);
    assert(
      !first && sessions(p)[2].status === "skipped" && p.adaptedOn === TODAY,
      at("a day skipped while the daily update runs stays skipped"),
    );
  }

  // ---- other records ----
  const got = await Promise.all(
    Array.from({ length: 4 }, () => updateRecord(env, "watts:learn", (r) => ({ n: (r?.n || 0) + 1 }))),
  );
  if (db)
    assert((await top.get("watts:learn", "json")).n === 4 && got.length === 4, at("four counts at once are four"));
  let used = 0;
  for (let i = 0; i < AI_LIMITS.plan + 2; i++) used += (await takeAI(env, "plan", TODAY)) ? 1 : 0;
  assert(used === AI_LIMITS.plan, at("the daily allowance ends where it should"));
  if (db) {
    const many = await Promise.all(Array.from({ length: 4 }, () => takeAI(env, "plan", "2026-12-29")));
    assert(many.filter(Boolean).length === AI_LIMITS.plan, at("also when all are asked for at once"));
    await Promise.all([1, 2, 3].map(() => saveClaudeUse(env, { ...emptyUse(), input: 10 })));
    assert(
      (await claudeUse(env)).input === 30 && (await claudeUse(env)).msgs === 3,
      at("Claude's tokens are all counted"),
    );
  }
  await saveRiderRecord(env, "i7", "Seven", "t1", "S");
  const form = new FormData();
  for (const k of ["health", "ai", "terms"]) form.set(k, "1");
  const each = [
    () => saveConsent(env, "i7", form),
    () => updateAccount(env, "i7", (r) => ({ ...r, garminLink: { user: "g7" } })),
    () => setRiderClaudeKey(env, "i7", "ckey"),
    () => saveAccountToken(env, "i7", "t2", "S"),
  ];
  if (db) await Promise.all(each.map((f) => f()));
  else for (const f of each) await f();
  const rec = await top.get("watts:rider:i7", "json");
  assert(
    rec.consent && rec.garminLink?.user === "g7" && rec.anthropicKey.startsWith("enc:") && rec.name === "Seven",
    at("consent, a Garmin connection, a key and a new sign-in don't undo each other"),
  );
  assert((await saveConsent(env, "nobody", form)) === false, at("no record is made for someone who has none"));
  await addDevice(env, { endpoint: "https://fcm.googleapis.com/1", keys: { p256dh: "p", auth: "a" } }, null);
  await updatePush(env, (r) => void (r.hour = 9));
  await dropDevices(env, () => false);
  assert(
    (await loadPush(env)).hour === 9 && (await loadPush(env)).subs.length === 1,
    at("notification settings and devices"),
  );
}
console.log(`\nall ${n} overlap tests passed`);
