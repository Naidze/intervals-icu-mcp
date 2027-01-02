// Following a session set by set: what comes after what, without a screen or a clock of its own (it's given the time).
// The same rules as the website's (FOLLOW_JS in src/watts/strength/gymfollow.tsx): holds and rests count down and move on by
// themselves, a set of reps waits for a tap. Tested by test-follow.mjs.
import type { FollowData } from "../../src/watts/phone/apptypes";

/** One side of one set: the exercise's place, the set, and 1 for the second (left) side. */
export interface Step {
  i: number;
  s: number;
  d: number;
}
export interface State {
  /** The step, and what happens in it. */
  k: number;
  mode: "ready" | "work" | "rest" | "switch";
  /** The countdown: seconds in all, and the clock time it ends, so a locked phone doesn't slow it down. left: ms when paused. */
  tot: number;
  end: number;
  left: number;
  /** Active ms so far, up to `since`. */
  act: number;
  since: number;
  paused: boolean;
  ended: boolean;
  /** Ended by coming past the last exercise, not in the middle of one. */
  past?: boolean;
  /** Reps of this set when changed; the weight per exercise when changed. */
  r: number;
  kg: Record<number, number>;
  /** What was done, per step: [reps or seconds, kg]. */
  log: Record<number, [number, number]>;
  /** When it was started. */
  t0: number;
}
export const MAX_AGE = 6 * 3600e3;

export const stepsOf = (d: FollowData): Step[] =>
  d.x.flatMap((x, i) =>
    Array.from({ length: x.sets }, (_, s) => (x.side ? [0, 1] : [0]).map((side) => ({ i, s: s + 1, d: side }))).flat(),
  );
export const clock = (n: number) => (n < 60 ? String(n) : `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`);
const long = (n: number) => clock(n) + (n < 60 ? " s" : " min");

export function follow(d: FollowData) {
  const S = stepsOf(d),
    x = (s: State) => d.x[S[s.k].i],
    all = d.x.reduce((t, e) => t + e.sets, 0);
  const left = (s: State, now: number) => (s.paused ? s.left : s.end - now);
  /** Whether something counts down. */
  const timed = (s: State) => s.mode !== "work" || !!x(s).hold;
  const kg = (s: State, i = S[s.k].i) => (d.x[i].load ? (s.kg[i] ?? d.last[i]?.kg ?? 0) : 0);
  const goal = (s: State) => s.r || x(s).reps;
  const act = (s: State, now: number) => s.act + (s.paused || s.ended ? 0 : now - s.since);

  const finish = (s: State, now: number): State => ({
    ...s,
    left: Math.max(0, left(s, now)),
    act: act(s, now),
    since: now,
    paused: true,
    ended: true,
  });
  const go = (s: State, now: number, k: number, mode: State["mode"], secs = 0): State =>
    k >= S.length
      ? finish({ ...s, k: S.length - 1, mode: "work", tot: 0, left: 0, end: now, past: true }, now)
      : { ...s, k, r: 0, mode, tot: secs, left: secs * 1000, end: now + secs * 1000 };
  const pause = (s: State, now: number, on: boolean): State =>
    s.paused === on
      ? s
      : on
        ? { ...s, left: Math.max(0, s.end - now), act: act(s, now), since: now, paused: true }
        : { ...s, end: now + s.left, since: now, paused: false };
  /** This step is over: the other side, a rest, or the next exercise. */
  const advance = (was: State, now: number): State => {
    const s = pause(was, now, false),
      e = x(s);
    if (s.mode !== "work") return go(s, now, s.k, "work", e.hold ? e.reps : 0);
    const a = S[s.k],
      b = S[s.k + 1],
      n = e.hold ? Math.max(1, Math.min(s.tot, Math.round(s.tot - left(s, now) / 1000))) : goal(s);
    const done = { ...s, log: { ...s.log, [s.k]: [n, kg(s)] as [number, number] } };
    if (!b) return go(done, now, s.k + 1, "work");
    if (b.d) return e.hold ? go(done, now, s.k + 1, "switch", 5) : go(done, now, s.k + 1, "work");
    const rest = b.i !== a.i ? Math.max(e.rest, 15) : e.rest;
    return rest ? go(done, now, s.k + 1, "rest", rest) : go(done, now, s.k + 1, "work", e.hold ? e.reps : 0);
  };
  const previous = (was: State, now: number): State => {
    const s = pause(was, now, false),
      k = Math.max(0, s.k - 1),
      { [k]: _, ...log } = s.log;
    return go({ ...s, log }, now, k, "rest", 10);
  };
  const skip = (was: State, now: number): State => {
    const s = pause(was, now, false),
      i = S[s.k].i,
      k = S.findIndex((q, n) => n > s.k && q.i !== i);
    return go(s, now, k < 0 ? S.length : k, "rest", 10);
  };
  const more = (s: State): State => ({ ...s, tot: s.tot + 15, left: s.left + 15e3, end: s.end + 15e3 });
  const reps = (s: State, by: number): State => ({ ...s, r: Math.max(1, Math.min(500, goal(s) + by)) });
  const setKg = (s: State, v: number): State => ({
    ...s,
    kg: { ...s.kg, [S[s.k].i]: Math.round(Math.max(0, Math.min(500, v || 0)) * 100) / 100 },
  });
  const stepKg = (s: State, by: 1 | -1): State => {
    const v = kg(s),
      step = x(s).bar || (by > 0 ? v >= 10 : v > 10) ? 2.5 : 1;
    return setKg(s, v + by * step);
  };
  const begin = (now: number): State =>
    go(
      {
        k: 0,
        mode: "ready",
        tot: 0,
        end: 0,
        left: 0,
        act: 0,
        since: now,
        paused: false,
        ended: false,
        r: 0,
        kg: {},
        log: {},
        t0: now,
      },
      now,
      0,
      "ready",
      5,
    );
  /** Back after the app was closed: the time since it was last seen running doesn't count. */
  const asleep = (s: State, seen: number): State =>
    s.paused
      ? s
      : { ...s, act: s.act + Math.max(0, seen - s.since), left: Math.max(0, s.end - seen), since: seen, paused: true };
  /** On from where it stopped; past the end: at the first set that was skipped. */
  const again = (s: State, now: number): State => {
    const on = { ...s, ended: false, past: false, paused: false, since: now, end: now + s.left },
      k = S.findIndex((_, i) => !s.log[i]);
    return s.past && k >= 0 ? go(on, now, k, "rest", 10) : on;
  };

  // Two sides count as one set, the weaker one; a set counts once all of it is done.
  const log = (s: State): [number, [number, number][]][] =>
    d.x.flatMap((e, i) => {
      const sets = Array.from({ length: e.sets }, (_, n) =>
        S.flatMap((q, k) => (q.i === i && q.s === n + 1 ? [s.log[k]] : [])),
      )
        .filter((l) => l.every(Boolean))
        .map((l): [number, number] => [Math.min(...l.map((q) => q[0])), l[0][1]]);
      return sets.length ? [[i, sets] as [number, [number, number][]]] : [];
    });
  const sets = (s: State) => log(s).reduce((t, e) => t + e[1].length, 0);
  const minutes = (s: State) => Math.max(1, Math.round(s.act / 60e3));
  const setsLine = ([i, l]: [number, [number, number][]]) => {
    const e = d.x[i],
      u = e.each ? "\u00a0kg each" : "\u00a0kg",
      n = l.map((q) => (e.hold ? long(q[0]) : String(q[0]))),
      one = l.every((q) => q[1] === l[0][1]);
    const text = one
      ? (n.length > 1 && n.every((v) => v === n[0]) ? `${n.length} × ${n[0]}` : n.join(", ")) +
        (l[0][1] ? ` · ${l[0][1]}${u}` : e.hold ? "" : " reps")
      : l.map((q, j) => n[j] + (q[1] ? `\u00a0×\u00a0${q[1]}${u}` : "")).join(", ");
    return text + (e.side ? ", each side" : "");
  };

  /** What the screen says. */
  const say = (s: State) => {
    const q = S[s.k],
      e = d.x[q.i],
      w = s.mode === "work",
      where = `Set ${q.s} of ${e.sets}${e.side ? (q.d ? " · left side" : " · right side") : ""}`,
      last = d.last[q.i]?.text;
    return {
      at: `Exercise ${q.i + 1} of ${d.x.length}`,
      title: w ? e.n : { rest: "Rest", switch: "Switch side", ready: "Get ready" }[s.mode as "rest"],
      text: w
        ? where + (e.note ? ` · ${e.note}` : "")
        : `${s.mode === "rest" ? "Next: " : ""}${e.n} · ${where.toLowerCase()} · ${e.hold ? long(e.reps) : `${e.reps} reps`}`,
      cue: s.paused
        ? "Paused. Take your time."
        : last && q.s === 1 && !q.d && s.mode !== "switch"
          ? last
          : s.mode === "rest"
            ? e.note || ""
            : "",
      /** How to do it, as on the exercise's own page: there the whole time, also in the rest before it. */
      how: e.cue,
      next: !w
        ? s.mode === "rest"
          ? "Skip rest"
          : "Start now"
        : e.hold
          ? "Done early"
          : e.side && !q.d
            ? "Switch side"
            : "Set done",
      id: e.id,
      left: !!q.d,
      weight: !!e.load && !s.paused && s.mode !== "switch",
    };
  };
  /** Per exercise: done, under way or to come. */
  const bars = (s: State | null) =>
    d.x.map((_, i) =>
      s && S.every((q, k) => q.i !== i || s.log[k]) ? "on" : s && !s.ended && S[s.k].i === i ? "now" : "",
    );
  return {
    S,
    all,
    left,
    timed,
    kg,
    goal,
    finish,
    pause,
    advance,
    previous,
    skip,
    more,
    reps,
    setKg,
    stepKg,
    begin,
    asleep,
    again,
    log,
    sets,
    minutes,
    setsLine,
    say,
    bars,
  };
}
/** Whether what was kept still fits the session: the same exercises, sets and last times. */
export const sameSession = (a: FollowData, b: FollowData) =>
  a.id === b.id && JSON.stringify([a.x, a.last]) === JSON.stringify([b.x, b.last]);
