// The follow-along screen: one session, set by set. Holds and rests count down and move on by themselves; a set of
// reps waits for "Set done". Everything runs in the browser; the server hears about it once, at the end (finishGym
// in gym.ts). Where you are is kept in this browser, so a locked phone or a closed page loses nothing.
import { gymItems, gymMinutes, mobilityHow, warmUpOf, type GymKind, type GymSession } from "./gym.js";
import { Stage } from "./gympages.js";
import { wattsPage } from "../ui/layout.js";
import type { FollowData } from "../phone/apptypes.js";
import type { Kit } from "./exercises.js";
import { inPairs } from "./gymtext.js";
import { keyOf, nextWeight, stepAt, takesWeight, type Weights } from "./gymlog.js";

const Switch = ({ id, title, sub }: { id: string; title: string; sub: string }) => (
  <label class="actrow f-switch">
    <span>
      <b>{title}</b>
      <small id={`${id}-sub`}>{sub}</small>
    </span>
    <input type="checkbox" role="switch" id={id} />
  </label>
);

/** The session as the screen needs it, here and in the phone app (librarydata.ts). */
export function followData(
  s: GymSession,
  kit: Kit[] | null,
  today: string,
  picked: string[] | undefined,
  weights: Weights,
): FollowData {
  const items = gymItems(s, kit || [], picked),
    warm = warmUpOf(s);
  return {
    id: s.id,
    n: s.n,
    date: today,
    kind: s.kind,
    min: gymMinutes(s, items),
    how: s.physio
      ? "Do them the way your physio showed you."
      : s.kind === "mobility"
        ? mobilityHow(items)
        : `${warm ? `Warm up for ${warm} minutes first. ` : ""}Stop each set when you could still do two more with good form.`,
    x: items.map(({ x, sets, reps, rest, note }) => ({
      id: x.id,
      n: x.n,
      sets,
      reps,
      rest,
      note,
      hold: +x.hold,
      side: +x.side,
      cue: x.cue,
      load: +takesWeight(x, s),
      each: +inPairs(x),
      bar: +(stepAt(x, 1) > 1),
    })),
    // Last time, and the weight to start with.
    last: items.map(({ x, reps }) => (x.mob ? null : nextWeight(x, reps, weights[keyOf(x)], today, !!s.physio))),
  };
}
/** Under Save, once it's done. */
export const saveText = (kind: GymKind) =>
  kind === "strength"
    ? "Marks it done today. If your watch recorded it too, the sets go onto that activity on Intervals.icu."
    : "Marks it done today. Your watch's recording still comes in as usual.";

export function followPage(
  base: string,
  s: GymSession,
  kit: Kit[] | null,
  today: string,
  picked: string[] | undefined,
  canSave: boolean,
  weights: Weights = {},
) {
  const data = {
    ...followData(s, kit, today, picked, weights),
    save: canSave,
    to: `${base}/workouts/session/${s.id}/done`,
    back: `${base}/workouts/session/${s.id}`,
  };
  const ids = [...new Set(data.x.map((x) => x.id).filter(Boolean))];
  return wattsPage(
    base,
    s.n,
    <div class="follow" id="follow" data-view="start">
      <div class="f-top">
        <button type="button" class="f-end" id="f-end">
          End
        </button>
        <span id="f-pos" class="muted"></span>
      </div>
      <div class="f-bars" aria-hidden="true">
        {data.x.map(() => (
          <i></i>
        ))}
      </div>
      <div role="status">
        <h1 id="f-h">{s.n}</h1>
        <p class="lead" id="f-sub"></p>
      </div>
      {ids.length ? <Stage ids={ids.slice(0, 1)} label="The exercise" /> : null}
      <div class="f-nums">
        <div class="f-count" id="f-count">
          <button type="button" class="f-pm" id="f-rm" aria-label="One rep less">
            −
          </button>
          <span class="f-num">
            <b id="f-n" role="timer"></b> <span id="f-u"></span>
          </span>
          <button type="button" class="f-pm" id="f-rp" aria-label="One rep more">
            +
          </button>
        </div>
        <div class="f-kg" id="f-kg" hidden>
          <button type="button" class="f-pm" id="f-km" aria-label="Less weight">
            −
          </button>
          <label>
            <input
              id="f-w"
              type="text"
              inputmode="decimal"
              autocomplete="off"
              enterkeyhint="done"
              maxlength={6}
              placeholder="0"
              aria-label="Weight in kilograms"
            />
            <span id="f-wu">kg</span>
          </label>
          <button type="button" class="f-pm" id="f-kp" aria-label="More weight">
            +
          </button>
        </div>
      </div>
      <p class="f-cue" id="f-cue"></p>
      <ol class="cues f-do" id="f-do" aria-label="How to do it" hidden></ol>
      <div id="f-opts">
        <Switch id="f-awake" title="Keep screen on" sub="Until you finish." />
        <Switch id="f-sound" title="Sound" sub="Beeps when a hold or a rest ends." />
      </div>
      <div class="f-btns">
        <button type="button" id="f-a"></button>
        <button type="button" id="f-b">
          Start
        </button>
      </div>
      <div class="f-skip">
        <button type="button" id="f-prev">
          Previous
        </button>
        <button type="button" id="f-more">
          +15 s
        </button>
        <button type="button" id="f-next">
          Skip exercise
        </button>
      </div>
      <div class="f-fin">
        <div class="flash err" id="f-err" role="alert" hidden></div>
        <dl class="gymsets" id="f-sum"></dl>
        <div id="f-rpe">
          <h2>How hard was it?</h2>
          <p class="note">1 is very easy, 10 is all you had. You can leave it out.</p>
          <div class="f-rpes" role="group" aria-label="Effort">
            {Array.from({ length: 10 }, (_, i) => (
              <button type="button" data-rpe={i + 1} aria-pressed="false">
                {i + 1}
              </button>
            ))}
          </div>
        </div>
        {canSave ? (
          <div class="actrow" id="f-save">
            <span>
              <b>Save</b>
              <small>{saveText(s.kind)}</small>
            </span>
            <button type="button" class="ghost small">
              Save
            </button>
          </div>
        ) : null}
        <div class="actrow" id="f-on">
          <span>
            <b>Not finished?</b>
            <small>Go on where you stopped.</small>
          </span>
          <button type="button" class="ghost small">
            Go on
          </button>
        </div>
        <div class="actrow" id="f-drop">
          <span>
            <b>Leave it</b>
            <small>Nothing is saved.</small>
          </span>
          <button type="button" class="ghost small">
            Discard
          </button>
        </div>
      </div>
      <script
        type="application/json"
        id="f-data"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }}
      />
      <script dangerouslySetInnerHTML={{ __html: FOLLOW_JS }} />
    </div>,
    { active: "/workouts" },
  );
}

// st: k = the step (one side of one set), mode = ready | work | rest | switch, end = when the countdown ends (clock
// time, so a locked phone doesn't slow it down), left = what was left when paused, act = active time so far,
// r = reps of this set when changed, kg = the weight per exercise, log = [reps or seconds, kg] per step done, t0 = start.
const FOLLOW_JS = String.raw`
(function () {
  var D = JSON.parse(document.getElementById("f-data").textContent),
    $ = function (i) {
      return document.getElementById(i);
    },
    root = $("follow"),
    fig = root.querySelector("[data-stage]"),
    KEY = "wn-follow",
    OPT = "wn-follow-opt",
    MAX = 6 * 3600e3;
  var S = [];
  D.x.forEach(function (x, i) {
    for (var s = 1; s <= x.sets; s++) for (var d = 0; d < (x.side ? 2 : 1); d++) S.push({ i: i, s: s, d: d });
  });
  var sig = JSON.stringify([D.x, D.last]),
    st = null,
    rpe = 0,
    shown = "",
    beat = 0,
    ended = false;
  function get(k) {
    try {
      return JSON.parse(localStorage.getItem(k) || "null");
    } catch (e) {
      return null;
    }
  }
  function put(k, v) {
    try {
      v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v));
    } catch (e) {}
  }
  var opt = Object.assign({ awake: true, sound: true }, get(OPT));
  function now() {
    return Date.now();
  }
  function secs(n) {
    return n < 60 ? String(n) : Math.floor(n / 60) + ":" + String(n % 60).padStart(2, "0");
  }

  // Sound: made on the first tap, or phones refuse it. Plays over your music.
  var ac = null;
  function sound() {
    if (!opt.sound) return;
    try {
      if (navigator.audioSession) navigator.audioSession.type = "transient";
      ac = ac || new (window.AudioContext || window.webkitAudioContext)();
      if (ac.state !== "running") ac.resume();
    } catch (e) {}
  }
  function beep(f, len) {
    if (navigator.vibrate && len > 0.2)
      try {
        navigator.vibrate(200);
      } catch (e) {}
    if (!opt.sound || !ac) return;
    try {
      var o = ac.createOscillator(),
        g = ac.createGain(),
        t = ac.currentTime;
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.3, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      o.connect(g);
      g.connect(ac.destination);
      o.start(t);
      o.stop(t + len + 0.05);
    } catch (e) {}
  }

  // The screen: held from Start to the end. The browser lets go when the page is hidden, so it's asked again after.
  var lock = null,
    asking = false;
  function awakeSub(t) {
    $("f-awake-sub").textContent = t;
  }
  function awake() {
    var want = opt.awake && st && !ended && !document.hidden && !(st.paused && now() - st.since > 600e3);
    if (!want) {
      if (lock) {
        lock.release().catch(function () {});
        lock = null;
      }
      return;
    }
    if (lock || asking || !navigator.wakeLock) return;
    asking = true;
    navigator.wakeLock.request("screen").then(
      function (l) {
        asking = false;
        lock = l;
        awakeSub("Until you finish.");
        l.addEventListener("release", function () {
          if (lock === l) lock = null;
        });
        awake();
      },
      function () {
        asking = false;
        awakeSub("Your phone didn't allow it. Battery saving can block it.");
      },
    );
  }
  if (!navigator.wakeLock) {
    $("f-awake").disabled = true;
    awakeSub("This browser can't do it. Set your phone's auto-lock to a longer time.");
  }
  [
    ["awake", awake],
    [
      "sound",
      function () {
        sound();
        beep(880, 0.12);
      },
    ],
  ].forEach(function (o) {
    var b = $("f-" + o[0]);
    b.checked = opt[o[0]] && !b.disabled;
    b.onchange = function () {
      opt[o[0]] = b.checked;
      put(OPT, opt);
      o[1]();
    };
  });

  function show(x, run, mirror) {
    if (!fig) return;
    fig.hidden = !x.id;
    if (!x.id) return;
    var v = JSON.stringify({ id: x.id, run: run, mirror: mirror });
    if (fig.dataset.now === v) return;
    fig.dataset.now = v;
    fig.dispatchEvent(new Event("wn:show"));
  }
  function keep() {
    st.seen = now();
    put(KEY, Object.assign({ id: D.id, date: D.date, sig: sig }, st));
  }
  function left() {
    return st.paused ? st.left : st.end - now();
  }
  function timed() {
    return st.mode !== "work" || D.x[S[st.k].i].hold;
  }
  function kg(i) {
    return D.x[i].load ? (st.kg[i] != null ? st.kg[i] : (D.last[i] || {}).kg || 0) : 0;
  }
  function setKg(i, v) {
    v = Math.round(Math.max(0, Math.min(500, v || 0)) * 100) / 100;
    st.kg[i] = v;
    keep();
    weight();
  }
  function goal() {
    return st.r || D.x[S[st.k].i].reps;
  }
  function weight() {
    var i = S[st.k].i,
      x = D.x[i],
      v = kg(i),
      on = !!x.load && !st.paused && st.mode !== "switch";
    $("f-kg").hidden = !on;
    if (!on) return;
    if (document.activeElement !== $("f-w")) $("f-w").value = v ? String(v) : "";
    set("f-wu", x.each ? "kg each" : "kg");
    $("f-km").disabled = !v;
  }
  // What was done, per exercise: [its place, [[reps or seconds, kg] per set]]. Two sides count as one set, the weaker one.
  function log() {
    return D.x
      .map(function (x, i) {
        var by = {};
        S.forEach(function (q, k) {
          if (q.i !== i) return;
          var l = st.done[k] && st.log[k];
          if (!l) {
            by[q.s] = null;
            return;
          }
          if (by[q.s] === null) return;
          by[q.s] = by[q.s] ? [Math.min(by[q.s][0], l[0]), l[1]] : l;
        });
        return [
          i,
          Object.keys(by)
            .map(function (s) {
              return by[s];
            })
            .filter(Boolean),
        ];
      })
      .filter(function (e) {
        return e[1].length;
      });
  }
  function setsLine(x, l) {
    var u = x.each ? "\u00a0kg each" : "\u00a0kg",
      one = l.every(function (q) {
        return q[1] === l[0][1];
      }),
      n = l.map(function (q) {
        return x.hold ? secs(q[0]) + (q[0] < 60 ? " s" : " min") : q[0];
      });
    return one
      ? (n.length > 1 &&
        n.every(function (v) {
          return v === n[0];
        })
          ? n.length + " × " + n[0]
          : n.join(", ")) + (l[0][1] ? " · " + l[0][1] + u : x.hold ? "" : " reps")
      : l
          .map(function (q, j) {
            return n[j] + (q[1] ? "\u00a0×\u00a0" + q[1] + u : "");
          })
          .join(", ");
  }
  function go(k, mode, s) {
    st.k = k;
    st.r = 0;
    st.mode = mode;
    st.tot = s || 0;
    st.left = st.tot * 1000;
    st.end = now() + st.left;
    shown = "";
    if (k >= S.length) return finish();
    keep();
    draw();
  }
  function active() {
    return st.act + (st.paused || ended ? 0 : now() - st.since);
  }
  function pause(p) {
    if (st.paused === p) return;
    if (p) {
      st.left = Math.max(0, st.end - now());
      st.act += now() - st.since;
    } else st.end = now() + st.left;
    st.since = now();
    st.paused = p;
    keep();
    draw();
    awake();
  }
  // This step is over: the other side, a rest, or the next exercise.
  function advance() {
    if (st.mode !== "work") return go(st.k, "work", D.x[S[st.k].i].hold ? D.x[S[st.k].i].reps : 0);
    st.done[st.k] = 1;
    var a = S[st.k],
      b = S[st.k + 1],
      x = D.x[a.i];
    st.log[st.k] = [x.hold ? Math.max(1, Math.min(st.tot, Math.round(st.tot - left() / 1000))) : goal(), kg(a.i)];
    if (!b) return go(st.k + 1, "work");
    if (b.d) return x.hold ? go(st.k + 1, "switch", 5) : go(st.k + 1, "work");
    var r = b.i !== a.i ? Math.max(x.rest, 15) : x.rest;
    r ? go(st.k + 1, "rest", r) : go(st.k + 1, "work", x.hold ? x.reps : 0);
  }
  function skipTo(k) {
    if (k >= S.length) return finish();
    go(k, "rest", 10);
  }
  function sets() {
    var n = {},
      t = 0;
    S.forEach(function (q, k) {
      var id = q.i + ":" + q.s;
      if (!(id in n)) n[id] = 1;
      if (!st.done[k]) n[id] = 0;
    });
    for (var i in n) t += n[i];
    return t;
  }
  var ALL = D.x.reduce(function (t, x) {
    return t + x.sets;
  }, 0);
  function set(id, t) {
    var e = $(id);
    if (e.textContent !== t) e.textContent = t;
  }
  function bars(i) {
    [].forEach.call(root.querySelectorAll(".f-bars i"), function (b, n) {
      var all = S.every(function (q, k) {
        return q.i !== n || (st && st.done[k]);
      });
      b.className = all ? "on" : n === i ? "now" : "";
    });
  }
  function where(q) {
    var x = D.x[q.i];
    return "Set " + q.s + " of " + x.sets + (x.side ? (q.d ? " · left side" : " · right side") : "");
  }
  function dose(x) {
    return x.hold ? secs(x.reps) + (x.reps < 60 ? " s" : " min") : x.reps + " reps";
  }
  // How to do it, as on the exercise's own page: there the whole time, so a rest is for reading what comes next.
  function how(x) {
    var o = $("f-do"),
      v = x ? x.cue.join("\n") : "";
    o.hidden = !v;
    if (o.dataset.now === v) return;
    o.dataset.now = v;
    o.textContent = "";
    if (v)
      x.cue.forEach(function (c) {
        var l = document.createElement("li");
        l.textContent = c;
        o.append(l);
      });
  }
  function draw() {
    var q = S[st.k],
      x = D.x[q.i],
      w = st.mode === "work",
      p = st.paused;
    root.dataset.view = w ? "work" : "rest";
    root.classList.toggle("paused", !!p);
    root.classList.toggle("timed", timed());
    set("f-pos", "Exercise " + (q.i + 1) + " of " + D.x.length);
    bars(q.i);
    set("f-h", w ? x.n : st.mode === "rest" ? "Rest" : st.mode === "switch" ? "Switch side" : "Get ready");
    set(
      "f-sub",
      w
        ? where(q) + (x.note ? " · " + x.note : "")
        : (st.mode === "rest" ? "Next: " : "") + x.n + " · " + where(q).toLowerCase() + " · " + dose(x),
    );
    show(x, !p, !!q.d);
    weight();
    var last = D.last[q.i] && D.last[q.i].text;
    set(
      "f-cue",
      p
        ? "Paused. Take your time."
        : last && q.s === 1 && !q.d && st.mode !== "switch"
          ? last
          : st.mode === "rest" && x.note
            ? x.note
            : "",
    );
    how(x);
    $("f-opts").hidden = !p;
    set("f-a", p ? "Resume" : "Pause");
    set(
      "f-b",
      !w
        ? st.mode === "rest"
          ? "Skip rest"
          : "Start now"
        : x.hold
          ? "Done early"
          : x.side && !q.d
            ? "Switch side"
            : "Set done",
    );
    $("f-prev").disabled = !st.k;
    $("f-more").hidden = st.mode !== "rest";
    count();
  }
  function count() {
    var x = D.x[S[st.k].i];
    var reps = !timed();
    $("f-rm").hidden = $("f-rp").hidden = !reps || st.paused;
    if (reps) {
      set("f-n", String(goal()));
      set("f-u", goal() === 1 ? "rep" : "reps");
      $("f-rm").disabled = goal() < 2;
      return;
    }
    var n = Math.max(0, Math.ceil(left() / 1000));
    set("f-n", secs(n));
    set("f-u", n < 60 ? "s" : "min");
    root.style.setProperty("--f", st.tot ? 1 - Math.max(0, left()) / (st.tot * 1000) : 0);
  }
  setInterval(function () {
    if (!st || ended) return;
    if (now() - beat > 10e3) {
      beat = now();
      keep();
      awake();
    }
    if (st.paused || !timed()) return;
    var l = left(),
      n = Math.ceil(l / 1000);
    if (l <= 0) {
      if (l > -1500) beep(st.mode === "work" ? 660 : 990, 0.45);
      advance();
      return;
    }
    if (n <= 3 && shown !== n && st.tot > 5) {
      beep(660, 0.1);
    }
    shown = n;
    count();
  }, 200);
  function finish() {
    if (!st.paused) st.act += now() - st.since;
    st.since = now();
    st.paused = true;
    ended = true;
    keep();
    awake();
    var n = sets(),
      all = n === ALL,
      m = Math.max(1, Math.round(st.act / 60e3));
    root.dataset.view = "end";
    root.classList.remove("paused");
    set("f-pos", "");
    bars(-1);
    set("f-h", all ? "Well done" : n ? "Stopped early" : "Nothing done yet");
    set("f-sub", n + " of " + ALL + " sets in " + m + " min.");
    $("f-on").hidden = all;
    $("f-rpe").hidden = !n || D.kind !== "strength";
    if ($("f-save")) $("f-save").hidden = !n;
    var sum = $("f-sum");
    sum.textContent = "";
    if (D.kind === "strength")
      log().forEach(function (e) {
        var d = document.createElement("div"),
          a = document.createElement("dt"),
          b = document.createElement("dd");
        a.textContent = D.x[e[0]].n;
        b.textContent = setsLine(D.x[e[0]], e[1]) + (D.x[e[0]].side ? ", each side" : "");
        d.append(a, b);
        sum.append(d);
      });
    $("f-kg").hidden = true;
    how(null);
    if (all) beep(1320, 0.6);
    scrollTo(0, 0);
  }
  function begin(old) {
    sound();
    st = old || { done: [], act: 0, kg: {}, log: {}, t0: now() };
    ended = false;
    st.paused = false;
    st.since = now();
    if (old) {
      st.k = Math.min(st.k, S.length - 1);
      st.end = now() + st.left;
      shown = "";
      keep();
      draw();
    } else go(0, "ready", 5);
    awake();
  }
  function start(old) {
    root.dataset.view = "start";
    $("f-opts").hidden = false;
    set(
      "f-sub",
      old
        ? "You stopped at " + D.x[S[Math.min(old.k, S.length - 1)].i].n + ". " + "Carry on from there?"
        : D.x.length + " exercises, about " + D.min + " min.",
    );
    set("f-cue", D.how);
    set("f-a", old ? "Start over" : "");
    $("f-a").hidden = !old;
    set("f-b", old ? "Carry on" : "Start");
    show(D.x[old ? S[Math.min(old.k, S.length - 1)].i : 0], true, false);
    $("f-b").onclick = function () {
      run();
      begin(old);
    };
    $("f-a").onclick = function () {
      run();
      begin();
    };
  }
  function run() {
    $("f-a").hidden = false;
    $("f-a").onclick = function () {
      sound();
      pause(!st.paused);
    };
    $("f-b").onclick = function () {
      sound();
      if (st.paused) pause(false);
      advance();
    };
  }
  $("f-prev").onclick = function () {
    if (st.paused) pause(false);
    var k = Math.max(0, st.k - 1);
    st.done[k] = 0;
    go(k, "rest", 10);
  };
  $("f-next").onclick = function () {
    if (st.paused) pause(false);
    var i = S[st.k].i,
      k = st.k;
    while (k < S.length && S[k].i === i) k++;
    skipTo(k);
  };
  $("f-more").onclick = function () {
    st.tot += 15;
    if (st.paused) st.left += 15e3;
    else st.end += 15e3;
    keep();
    count();
  };
  $("f-end").onclick = function () {
    if (!st) {
      location.href = D.back;
      return;
    }
    st.left = Math.max(0, st.paused ? st.left : st.end - now());
    finish();
  };
  function rep(d) {
    st.r = Math.max(1, Math.min(500, goal() + d));
    keep();
    count();
  }
  $("f-rm").onclick = function () {
    rep(-1);
  };
  $("f-rp").onclick = function () {
    rep(1);
  };
  function stepKg(d) {
    var i = S[st.k].i,
      x = D.x[i],
      v = kg(i),
      s = x.bar || (d > 0 ? v >= 10 : v > 10) ? 2.5 : 1;
    setKg(i, d > 0 ? v + s : v - s);
    $("f-w").value = kg(i) || "";
  }
  $("f-km").onclick = function () {
    stepKg(-1);
  };
  $("f-kp").onclick = function () {
    stepKg(1);
  };
  $("f-w").oninput = function () {
    var v = parseFloat(this.value.replace(",", "."));
    setKg(S[st.k].i, isFinite(v) ? v : 0);
  };
  $("f-w").onfocus = function () {
    this.select();
  };
  $("f-w").onkeydown = function (e) {
    if (e.key === "Enter") this.blur();
  };
  $("f-w").onblur = function () {
    if (st && !ended) weight();
  };
  function leave(to) {
    put(KEY, null);
    location.replace(to);
  }
  $("f-on").querySelector("button").onclick = function () {
    begin(st);
  };
  $("f-drop").querySelector("button").onclick = function () {
    if (!sets() || confirm("Leave without saving?")) leave(D.back);
  };
  [].forEach.call(root.querySelectorAll("[data-rpe]"), function (b) {
    b.onclick = function () {
      rpe = rpe === +b.dataset.rpe ? 0 : +b.dataset.rpe;
      [].forEach.call(root.querySelectorAll("[data-rpe]"), function (o) {
        o.setAttribute("aria-pressed", String(+o.dataset.rpe === rpe));
      });
    };
  });
  if ($("f-save"))
    $("f-save").querySelector("button").onclick = function () {
      var b = this,
        err = $("f-err");
      b.disabled = true;
      err.hidden = true;
      fetch(D.to, {
        method: "POST",
        credentials: "same-origin",
        body: new URLSearchParams({
          date: D.date,
          min: Math.max(1, Math.round(st.act / 60e3)),
          sets: sets(),
          of: ALL,
          rpe: rpe || "",
          log: D.kind === "strength" || D.last.some(Boolean) ? JSON.stringify(log()) : "",
          from: st.t0,
          at: st.since,
        }),
      })
        .then(function (r) {
          if (!r.ok) throw 0;
          return r.json();
        })
        .then(function (j) {
          leave(j.to);
        })
        .catch(function () {
          b.disabled = false;
          err.textContent = "Couldn't save it. Your session is kept here, so try again when you're back online.";
          err.hidden = false;
        });
    };
  document.addEventListener("visibilitychange", function () {
    if (st && !ended) {
      keep();
      sound();
    }
    awake();
  });
  addEventListener("pagehide", function () {
    if (st && !ended) keep();
  });
  var old = get(KEY);
  if (old && old.id === D.id && old.sig === sig && old.date === D.date && now() - old.seen < MAX) {
    // Closed or reloaded: the time since it was last seen running doesn't count.
    if (!old.paused) {
      old.act += Math.max(0, old.seen - old.since);
      old.left = Math.max(0, old.end - old.seen);
    }
    old.paused = true;
    start(old);
  } else start(null);
})();
`;
