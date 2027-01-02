// About you (/about-you): what the AI coach knows about the rider. On top a 3D knowledge graph (KG_JS): "You" in
// the middle, six branches round it (brain.ts BRANCHES) and every fact as a node on its branch: the ones the rider
// typed, the ones the coach remembered from chat and the ones the plan says (hollow dots). Below it the same facts
// as cards per branch, where they can be removed, and a form to tell the coach something new.

import type { Env } from "../types.js";
import type { AboutData, Paint } from "./apptypes.js";
import { wattsPage } from "./layout.js";
import {
  BRANCHES,
  MAX_FACTS,
  MAX_FACT_LEN,
  addFact,
  loadBrain,
  planFacts,
  removeFact,
  saveBrain,
  type Brain,
  type BranchId,
} from "./brain.js";

const redirect = (to: string) => new Response(null, { status: 303, headers: { location: to } });

// Branch colours: the zone colours, so the map matches the rest of the app in light and dark mode.
export const COLOR: Record<BranchId, Paint> = {
  goals: "z5",
  training: "z2",
  health: "z6",
  life: "z4",
  likes: "z3",
  gear: "z1",
};
/** A branch's facts: what the plan says, then what the rider and the coach added. */
const factsOf = (id: BranchId, brain: Brain, fromPlan: ReturnType<typeof planFacts>) => [
  ...fromPlan.filter((f) => f.branch === id).map((f) => ({ text: f.text, plan: true as const })),
  ...brain.facts.filter((f) => f.branch === id).map((f) => ({ text: f.text, by: f.by, id: f.id })),
];

const SAYS = {
  text: "What your coach knows about you. It reads this before every chat answer, daily note and plan change. Tell it something here, or just mention it in the chat.",
  tip: "Drag to turn it, tap a dot to read it.",
  heading: "Everything your coach knows",
  ask: "Tell your coach something",
  hint: "e.g. My left knee hurts on long climbs",
  pick: "Branch: pick for me",
  note: `Up to ${MAX_FACTS} things. Facts marked "plan" come from your plan and Intervals.icu; change those in Plan or Settings.`,
};

// The 3D knowledge graph: "You" in the middle, the branches round it on a sphere, each fact a small node further
// out on its branch's side. Drawn on a canvas with a plain perspective projection (no library): turns slowly on its
// own (not with reduced motion), drag to turn it, tap a node to read it. Data comes from the page (#kg-data).
// kgMap(D, col) → the map itself, without the page: draw it as seen from (ry, rx), which node is at a point, and what to say of
// it. The phone app draws with this code too (app/tools/drawn.mjs).
export const KG_MAP_JS = `
function kgMap(D, col) {
  var N = [],
    L = [],
    W = 0,
    H = 0,
    ry = 0,
    rx = 0;
  function h(s) {
    var x = 2166136261;
    for (var i = 0; i < s.length; i++) {
      x ^= s.charCodeAt(i);
      x = Math.imul(x, 16777619);
    }
    x ^= x >>> 16;
    x = Math.imul(x, 2246822507);
    x ^= x >>> 13;
    x = Math.imul(x, 3266489909);
    x ^= x >>> 16;
    return (x >>> 0) / 4294967296;
  }
  var you = { x: 0, y: 0, z: 0, r: 22, label: "You", kind: "you", c: col("--accent") };
  N.push(you);
  var dirs = [
    [-0.75, 0.55, 0.35],
    [-0.85, -0.1, -0.5],
    [-0.45, -0.7, 0.55],
    [0.75, 0.55, -0.35],
    [0.85, -0.1, 0.5],
    [0.45, -0.7, -0.55],
  ];
  D.branches.forEach(function (b, i) {
    var d = dirs[i % 6],
      l = Math.hypot(d[0], d[1], d[2]),
      R = 1.05,
      n = {
        x: (d[0] / l) * R,
        y: (d[1] / l) * R,
        z: (d[2] / l) * R,
        r: 11,
        label: b.name,
        kind: "branch",
        c: col(b.color),
        b: b,
      };
    N.push(n);
    L.push([you, n, n.c, 2]);
    b.facts.forEach(function (f, j) {
      var a = h(f.text + j) * Math.PI * 2,
        e = (h(f.text + "e") - 0.5) * 1.4,
        ox = Math.cos(a) * Math.cos(e),
        oy = Math.sin(e),
        oz = Math.sin(a) * Math.cos(e),
        k = 0.45 + h(f.text + "k") * 0.3;
      var fx = n.x + (n.x * 0.3 + ox * 0.7) * k,
        fy = n.y + (n.y * 0.3 + oy * 0.7) * k,
        fz = n.z + (n.z * 0.3 + oz * 0.7) * k,
        m = {
          x: fx,
          y: fy,
          z: fz,
          r: f.plan ? 4.5 : 6,
          label: f.text,
          kind: "fact",
          plan: f.plan,
          by: f.by,
          c: n.c,
          branch: b.name,
        };
      N.push(m);
      L.push([n, m, n.c, 1]);
    });
  });
  var P = [];
  for (var i = 0; i < 70; i++) {
    var a1 = h("a" + i) * 6.283,
      a2 = Math.acos(2 * h("b" + i) - 1),
      rr = 0.6 + h("c" + i) * 1.5;
    P.push({ x: rr * Math.sin(a2) * Math.cos(a1), y: rr * Math.cos(a2), z: rr * Math.sin(a2) * Math.sin(a1) });
  }
  var MR = Math.max.apply(
    null,
    N.map(function (n) {
      return Math.hypot(n.x, n.y, n.z);
    }).concat([1.2]),
  );
  function proj(n) {
    var cy = Math.cos(ry),
      sy = Math.sin(ry),
      cx = Math.cos(rx),
      sx = Math.sin(rx);
    var x = n.x * cy + n.z * sy,
      z = -n.x * sy + n.z * cy,
      y = n.y * cx - z * sx;
    z = n.y * sx + z * cx;
    var s = (Math.min(W, H) * 0.42) / MR,
      f = 4 / (4 + z * 0.6);
    n.px = W / 2 + x * s * f;
    n.py = H / 2 - y * s * f;
    n.pz = z;
    n.pf = f;
  }
  function draw(ctx, w, ht, a, b, sel, hover) {
    W = w;
    H = ht;
    ry = a;
    rx = b;
    N.forEach(proj);
    P.forEach(proj);
    var ink = col("--ink"),
      muted = col("--muted"),
      card = col("--card");
    ctx.fillStyle = muted;
    P.forEach(function (p) {
      ctx.globalAlpha = Math.max(0.05, 0.35 - p.pz * 0.2);
      ctx.beginPath();
      ctx.arc(p.px, p.py, 1.3 * p.pf, 0, 7);
      ctx.fill();
    });
    L.slice()
      .sort(function (a, b) {
        return b[0].pz + b[1].pz - (a[0].pz + a[1].pz);
      })
      .forEach(function (l) {
        var d = (l[0].pz + l[1].pz) / 2;
        ctx.globalAlpha = Math.max(0.12, 0.55 - d * 0.25);
        ctx.strokeStyle = l[2];
        ctx.lineWidth = l[3] * ((l[0].pf + l[1].pf) / 2);
        ctx.beginPath();
        ctx.moveTo(l[0].px, l[0].py);
        ctx.lineTo(l[1].px, l[1].py);
        ctx.stroke();
      });
    N.slice()
      .sort(function (a, b) {
        return b.pz - a.pz;
      })
      .forEach(function (n) {
        var a = Math.max(0.35, Math.min(1, 1 - n.pz * 0.35)),
          r = n.r * n.pf;
        ctx.globalAlpha = a;
        if (n.kind !== "fact") {
          var g = ctx.createRadialGradient(n.px, n.py, r * 0.5, n.px, n.py, r * 2.6);
          g.addColorStop(0, n.c);
          g.addColorStop(1, "transparent");
          ctx.globalAlpha = a * 0.35;
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(n.px, n.py, r * 2.6, 0, 7);
          ctx.fill();
          ctx.globalAlpha = a;
        }
        ctx.fillStyle = n.plan ? card : n.c;
        ctx.strokeStyle = n.c;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(n.px, n.py, r, 0, 7);
        ctx.fill();
        if (n.plan) ctx.stroke();
        if (n === sel || n === hover) {
          ctx.strokeStyle = ink;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(n.px, n.py, r + 4, 0, 7);
          ctx.stroke();
        }
        var show = n.kind !== "fact" || n === sel || n === hover || false;
        if (show) {
          var t = n.kind === "fact" && n.label.length > 34 ? n.label.slice(0, 32) + "…" : n.label;
          ctx.font =
            (n.kind === "you" ? "700 15px" : n.kind === "branch" ? "650 13px" : "400 12px") +
            " system-ui,-apple-system,sans-serif";
          ctx.textAlign = "center";
          ctx.fillStyle = n.kind === "you" ? col("--accent-ink") : n.kind === "branch" ? ink : muted;
          ctx.fillText(t, n.px, n.kind === "you" ? n.py + 5 : n.py - r - 7);
        }
      });
    ctx.globalAlpha = 1;
  }
  function at(x, y) {
    var best = null,
      bd = 1e9;
    N.forEach(function (n) {
      var d = Math.hypot(n.px - x, n.py - y);
      if (d < Math.max(14, n.r * n.pf + 6) && n.pz < bd) {
        bd = n.pz;
        best = n;
      }
    });
    return best;
  }
  function say(n) {
    return [
      n.label,
      n.kind === "fact"
        ? n.branch +
          (n.plan
            ? " · from your plan"
            : n.by === "coach"
              ? " · the coach remembered this from chat"
              : " · you added this")
        : n.kind === "branch"
          ? n.b.facts.length
            ? n.b.facts.length + (n.b.facts.length === 1 ? " thing" : " things") + " your coach knows"
            : n.b.hint
          : D.count + " things your coach knows about you",
    ];
  }
  return { draw: draw, at: at, say: say };
}
`;
const KG_JS = `
(function () {
  var cv = document.getElementById("kg");
  if (!cv) return;
  var D = JSON.parse(document.getElementById("kg-data").textContent),
    info = document.getElementById("kg-info");
  var ctx = cv.getContext("2d"),
    W = 0,
    H = 0,
    dpr = Math.min(2, window.devicePixelRatio || 1),
    ry = 0.6,
    rx = -0.25,
    auto = !matchMedia("(prefers-reduced-motion: reduce)").matches,
    drag = null,
    sel = null,
    hover = null,
    css = getComputedStyle(document.documentElement);
  ${KG_MAP_JS}
  var map = kgMap(D, function (v) {
    return css.getPropertyValue(v).trim() || "#888";
  });
  function size() {
    var r = cv.getBoundingClientRect();
    W = r.width;
    H = r.height;
    cv.width = W * dpr;
    cv.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function draw() {
    ctx.clearRect(0, 0, W, H);
    map.draw(ctx, W, H, ry, rx, sel, hover);
  }
  function loop() {
    if (auto && !drag && !sel) ry += 0.0035;
    draw();
    requestAnimationFrame(loop);
  }
  function at(e) {
    var r = cv.getBoundingClientRect();
    return map.at(e.clientX - r.left, e.clientY - r.top);
  }
  function tell(n) {
    sel = n;
    info.hidden = !n;
    if (!n) return;
    var s = map.say(n);
    info.querySelector("b").textContent = s[0];
    info.querySelector("span").textContent = s[1];
  }
  cv.addEventListener("pointerdown", function (e) {
    drag = { x: e.clientX, y: e.clientY, ry: ry, rx: rx, moved: false };
    cv.setPointerCapture(e.pointerId);
  });
  cv.addEventListener("pointermove", function (e) {
    if (!drag) {
      var n = at(e);
      hover = n;
      cv.style.cursor = n ? "pointer" : "grab";
      return;
    }
    var dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
    ry = drag.ry + dx * 0.008;
    rx = Math.max(-1.2, Math.min(1.2, drag.rx + dy * 0.006));
  });
  cv.addEventListener("pointerup", function (e) {
    if (drag && !drag.moved) tell(at(e));
    drag = null;
  });
  cv.addEventListener("pointerleave", function () {
    hover = null;
  });
  addEventListener("resize", size);
  size();
  if (window.KG_STILL) {
    draw();
  } else loop();
})();
`;

export async function aboutPage({ env, base, athlete }: any, plan: any, msg = "") {
  const brain = await loadBrain(env);
  return wattsPage(base, "About you", <About base={base} brain={brain} plan={plan} athlete={athlete} msg={msg} />, {
    active: "/about-you",
  });
}

function About({
  base,
  brain,
  plan,
  athlete,
  msg,
}: {
  base: string;
  brain: Brain;
  plan: any;
  athlete: any;
  msg: string;
}) {
  const fromPlan = planFacts(plan, athlete);
  const count = brain.facts.length + fromPlan.length;
  const kgData = JSON.stringify({
    count,
    branches: BRANCHES.map((b) => ({
      name: b.name,
      hint: b.hint,
      color: "--" + COLOR[b.id],
      facts: factsOf(b.id, brain, fromPlan),
    })),
  });
  const Branch = ({ b }: { b: (typeof BRANCHES)[number] }) => {
    const mine = brain.facts.filter((f) => f.branch === b.id);
    const auto = fromPlan.filter((f) => f.branch === b.id);
    return (
      <section class="mm-br" style={`--c:var(--${COLOR[b.id]})`} aria-label={b.name}>
        <h2>
          <i aria-hidden="true"></i>
          {b.name}
        </h2>
        {mine.length || auto.length ? (
          <ul>
            {auto.map((f) => (
              <li class="auto">
                <span>{f.text}</span>
                <em>plan</em>
              </li>
            ))}
            {mine.map((f) => (
              <li>
                <span>{f.text}</span>
                {f.by === "coach" ? <em>coach</em> : null}
                <form method="post" action={`${base}/about-you`}>
                  <input type="hidden" name="del" value={f.id} />
                  <button type="submit" class="mm-x" aria-label={`Remove: ${f.text}`} title="Remove">
                    ×
                  </button>
                </form>
              </li>
            ))}
          </ul>
        ) : (
          <p class="mm-hint">{b.hint}</p>
        )}
      </section>
    );
  };
  return (
    <>
      <h1>About you</h1>
      <p class="sub">{SAYS.text}</p>
      {msg ? <p class="err">{msg}</p> : null}
      <div class="card kg">
        <canvas id="kg" role="img" aria-label={`A 3D map of the ${count} things your coach knows about you`}></canvas>
        <p class="kg-tip">{SAYS.tip}</p>
        <div class="kg-info" id="kg-info" hidden>
          <b></b>
          <span></span>
        </div>
      </div>
      <script
        type="application/json"
        id="kg-data"
        dangerouslySetInnerHTML={{ __html: kgData.replace(/</g, "\\u003c") }}
      />
      <h2 class="kg-h">{SAYS.heading}</h2>
      <div class="mm">
        {BRANCHES.map((b) => (
          <Branch b={b} />
        ))}
      </div>
      <form class="card mm-add" method="post" action={`${base}/about-you`}>
        <label for="fact">{SAYS.ask}</label>
        <input id="fact" name="fact" maxlength={MAX_FACT_LEN} required placeholder={SAYS.hint} autocomplete="off" />
        <div class="cardfoot">
          <select name="branch" aria-label="Where it goes">
            <option value="">{SAYS.pick}</option>
            {BRANCHES.map((b) => (
              <option value={b.id}>{b.name}</option>
            ))}
          </select>
          <button type="submit" class="ghost">
            Add
          </button>
        </div>
        <p class="note">{SAYS.note}</p>
      </form>
      <script dangerouslySetInnerHTML={{ __html: KG_JS }} />
    </>
  );
}

/** The same page for the phone app (api.ts). */
export async function aboutData({ env, athlete }: any, plan: any): Promise<AboutData> {
  const brain = await loadBrain(env),
    fromPlan = planFacts(plan, athlete);
  return {
    state: "plan",
    title: "About you",
    ...SAYS,
    most: MAX_FACT_LEN,
    count: brain.facts.length + fromPlan.length,
    branches: BRANCHES.map((b) => ({
      id: b.id,
      name: b.name,
      hint: b.hint,
      color: COLOR[b.id],
      facts: factsOf(b.id, brain, fromPlan).map((f) =>
        "plan" in f
          ? { ...f, tag: "plan" }
          : {
              text: f.text,
              by: f.by,
              ...(f.by === "coach" ? { tag: "coach" } : {}),
              remove: { do: "remove", id: f.id },
            },
      ),
    })),
  };
}

/** Adds a fact (fact, branch) or removes one (del). Answers with what's wrong, in a sentence. */
export async function changeAbout(
  env: Env,
  { del, fact, branch }: { del?: unknown; fact?: unknown; branch?: unknown },
): Promise<string> {
  const brain = await loadBrain(env);
  if (del) {
    if (removeFact(brain, String(del))) await saveBrain(env, brain);
    return "";
  }
  const { error } = addFact(brain, String(branch || ""), fact, "you");
  if (!error) await saveBrain(env, brain);
  return error || "";
}

// POST /about-you: add a fact (fact, branch) or remove one (del).
export async function aboutPost(ctx: any, form: any, plan: any) {
  const error = await changeAbout(ctx.env, {
    del: form.get("del"),
    fact: form.get("fact"),
    branch: form.get("branch"),
  });
  return error ? aboutPage(ctx, plan, error) : redirect(ctx.base + "/about-you");
}
