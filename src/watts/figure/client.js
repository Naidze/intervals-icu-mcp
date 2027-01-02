// The athlete on the page (figure.js, loaded only where there's one to show):
//   <canvas data-still="goblet">                       a still picture in a list, fetched when it scrolls into view
//   <div data-stage='["goblet","rdl"]'> <canvas> ...   the moving one you can turn; several take turns
// Buttons inside the stage: data-look, data-view, data-speed. The look and man or woman are the rider's settings
// (WN_LOOK, WN_BODY, written into the page by the router). Man or woman is asked once in <dialog id="bodyask">.
//
// The moving one is the realistic athlete (real/, about 1 MB, loaded after the page; until then its still picture
// shows). The pictures of skin and clothes come last: on a slow connection, and in the Muscles look, it's plain grey. Where it can't be had (no WebGL 2, no connection) the simple figure (body.ts, stage.js) takes over.
import { bounds, build, jointsAt } from "./body.ts";
import { MOVES, roundOf } from "./poses.ts";
import { stage } from "./stage.js";
import { LIGHT, pixels } from "./real/frame.js";
import PLACES from "./real/places.json";

// Beside this script: athlete/, with a version so browsers keep the files for good (scripts/build-figure.mjs).
const HERE = document.currentScript?.src || location.href;
const file = (name) => new URL(`athlete/${name}?v=${ATHLETE_V}`, HERE).href;
const read = () => {
  try {
    return JSON.parse(localStorage.getItem("wn-figure") || "{}");
  } catch {
    return {};
  }
};
// `look`: athlete (dressed), muscles (plain grey) or glow (a figure of light). The account's look counts;
// this browser's copy is for riders who picked one before it was a setting (`muscles: true`: from before there was Glow).
const LOOKS = ["athlete", "muscles", "glow"],
  mine = (o) => (LOOKS.includes(o.look) ? o.look : o.muscles ? "muscles" : "athlete");
const pref = {
  look: LOOKS.includes(window.WN_LOOK) ? window.WN_LOOK : mine(read()),
  woman: window.WN_BODY === "woman",
  get muscles() {
    return this.look === "muscles";
  },
};
const save = () => {
  try {
    localStorage.setItem("wn-figure", JSON.stringify({ look: pref.look }));
  } catch {}
};
// One after the other, so the last tap is what stays.
let sent = Promise.resolve();
const tell = (first) =>
  (sent = sent.then(
    () =>
      window.WN_FIGURE &&
      fetch(window.WN_FIGURE, {
        method: "POST",
        credentials: "same-origin",
        keepalive: true,
        body: new URLSearchParams({ look: pref.look, ask: "1", ...(first ? { first: "1" } : {}) }),
      }).catch(() => {}),
  ));
if (window.WN_LOOK) save();
else if (window.WN_LOOK === "" && pref.look !== "athlete") {
  // Picked in this browser before it was a setting: now it is one. In Settings the page doesn't know it yet.
  tell(true);
  for (const b of document.querySelectorAll(".looks button"))
    b.setAttribute("aria-pressed", String(b.value === pref.look));
  const name = document.querySelector("#figure summary em");
  if (name) name.textContent += `, ${pref.look}`;
}
const reduced = matchMedia("(prefers-reduced-motion:reduce)").matches;
const dark = matchMedia("(prefers-color-scheme:dark)");

let C;
function theme() {
  const probe = document.createElement("i");
  probe.style.color = "var(--bg)";
  document.body.append(probe);
  const bg = getComputedStyle(probe)
      .color.match(/[\d.]+/g)
      .slice(0, 3)
      .map((v) => v / 255),
    dk = bg[0] < 0.5;
  probe.remove();
  const page = `rgb(${bg.map((v) => Math.round(v * 255)).join()})`;
  C = {
    skin: [0.8, 0.56, 0.41],
    shirt: [0.17, 0.62, 0.46],
    shorts: [0.2, 0.27, 0.42],
    shoe: [0.93, 0.93, 0.91],
    white: [0.95, 0.95, 0.93],
    eye: [0.16, 0.1, 0.08],
    hair: [0.24, 0.16, 0.12],
    lip: [0.66, 0.36, 0.3],
    main: dk ? [0.918, 0.29, 0.227] : [0.812, 0.208, 0.153],
    help: [0.96, 0.62, 0.16],
    body: dk ? [0.47, 0.5, 0.5] : [0.66, 0.69, 0.69],
    muscle: dk ? [0.62, 0.65, 0.65] : [0.82, 0.84, 0.84],
    prop: [0.29, 0.5, 0.88],
    prop2: [0.22, 0.38, 0.7],
    metal: [0.62, 0.65, 0.68],
    wall: dk ? [0.3, 0.33, 0.33] : [0.78, 0.8, 0.78],
    shadow: bg.map((v) => (dk ? v * 0.45 : v * 0.88)),
    gloss: 0.05,
    dark: dk,
    page: dk ? page : null,
  };
}
const boxes = {};
// The whole movement for the one that moves, just the pose for a still picture.
const box = (id, turns) => (boxes[id + !!turns] ||= bounds(MOVES[id], turns ? undefined : [MOVES[id].at ?? 0.5]));
const viewOf = (id) => MOVES[id].view || [0.5, 0.16];
// The camera for a still picture: as close as the pose fits from that side.
const camera = (id, yaw, pitch, turns) => {
  const b = box(id, turns),
    wide = turns ? Math.max(b.w, b.d) : Math.abs(Math.cos(yaw)) * b.w + Math.abs(Math.sin(yaw)) * b.d;
  const deep = Math.abs(Math.sin(yaw)) * b.w + Math.abs(Math.cos(yaw)) * b.d;
  return {
    yaw,
    pitch,
    at: b.at,
    w: wide * 1.04,
    h: turns
      ? Math.max(b.h, b.h * Math.cos(pitch) + deep * Math.sin(pitch)) * 1.04
      : (b.h * Math.cos(pitch) + deep * Math.sin(pitch)) * 1.04,
  };
};
const ratio = () => Math.min(2, devicePixelRatio || 1);

// ---------- still pictures: files, made with scripts/athlete/stills.mjs ----------
const pictures = {};
// `look`: only the ones to choose from in Settings, which have their own pictures.
const picture = (id, woman, look = "athlete") =>
  (pictures[id + woman + look] ||= new Promise((ok) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => ok(null);
    img.src = file(
      look === "athlete"
        ? `stills/${woman ? "woman" : "man"}/${id}.webp`
        : `looks/${woman ? "woman" : "man"}-${look}.webp`,
    );
  }));
const isWoman = (cv) => (cv.dataset.body ? cv.dataset.body === "woman" : pref.woman);
async function still(cv) {
  const id = cv.dataset.still,
    woman = isWoman(cv);
  if (!MOVES[id]) return;
  const img = await picture(id, woman, cv.dataset.in),
    w = Math.round(cv.clientWidth * ratio()),
    h = Math.round(cv.clientHeight * ratio());
  if (!w || !h || isWoman(cv) !== woman) return;
  if (!img) return simple(cv, w, h);
  const k = Math.min(w / img.width, h / img.height) * 0.98,
    c = cv.getContext("2d");
  cv.width = w;
  cv.height = h;
  c.imageSmoothingQuality = "high";
  c.drawImage(img, (w - img.width * k) / 2, (h - img.height * k) / 2, img.width * k, img.height * k);
  cv.dataset.done = `${w}`;
}
// No picture: the simple figure, one hidden drawing surface for all of them.
let painter;
function simple(cv, w, h) {
  const id = cv.dataset.still;
  if (painter === undefined) painter = stage((simple.cv = document.createElement("canvas")));
  if (!painter) return;
  const x = MOVES[id],
    [yaw, pitch] = viewOf(id);
  painter(
    build(x, x.at ?? 0.5, C, yaw, { muscles: pref.muscles && !cv.dataset.body, woman: isWoman(cv) }),
    camera(id, yaw, pitch),
    { ...C, gloss: pref.muscles ? 0.16 : 0.05 },
    w,
    h,
  );
  cv.width = w;
  cv.height = h;
  cv.getContext("2d").drawImage(simple.cv, 0, 0);
  cv.dataset.done = `${w}`;
}
const seen = new Set();
const queue = [];
let busy = 0;
// A few per frame, so scrolling a long list stays smooth.
const work = () => {
  const until = performance.now() + 12;
  while (queue.length && performance.now() < until) still(queue.shift());
  busy = queue.length ? requestAnimationFrame(work) : 0;
};
const want = (cv) => {
  if (!queue.includes(cv)) queue.push(cv);
  busy ||= requestAnimationFrame(work);
};
const watch = new IntersectionObserver(
  (es) => es.forEach((e) => (e.isIntersecting ? (seen.add(e.target), want(e.target)) : seen.delete(e.target))),
  { rootMargin: "300px" },
);
// The list changed its layout: the pictures have another size.
const sizes = new ResizeObserver((es) =>
  es.forEach(
    ({ target: t }) =>
      seen.has(t) && t.dataset.done && Math.abs(+t.dataset.done - t.clientWidth * ratio()) > 2 && want(t),
  ),
);

// ---------- the one that moves ----------
const webgl2 = () => {
  try {
    return !!document.createElement("canvas").getContext("webgl2");
  } catch {
    return false;
  }
};
function show(el) {
  let ids = JSON.parse(el.dataset.stage).filter((id) => MOVES[id]);
  const cv = el.querySelector("canvas"),
    hint = el.querySelector("[data-hint]"),
    name = el.querySelector("[data-name]");
  const names = JSON.parse(el.dataset.names || "[]");
  if (!ids.length) {
    el.classList.add("no3d");
    return null;
  }
  // `real`: the realistic athlete, `draw`: the simple figure, neither while the first is on its way.
  let real = null,
    draw = null,
    sharp = 2,
    rich = true,
    slow = 0,
    frames = 0;
  let n = 0,
    id = ids[0],
    speed = reduced ? 0 : 1,
    t = 0,
    last = 0,
    [yaw, pitch] = viewOf(id),
    go = null,
    vel = 0,
    drag = null,
    dirty = true,
    on = true,
    held = false,
    flip = 1;
  const phase = () => (reduced && !t ? (MOVES[id].at ?? 0.5) : (t / roundOf(MOVES[id])) % 1);
  const paint = () => {
    const k = Math.min(sharp, ratio()),
      w = Math.round(cv.clientWidth * k),
      h = Math.round(cv.clientHeight * k),
      cam = camera(id, yaw, pitch, true);
    if (!w || !h) return;
    if (real) {
      real.at(id, phase(), pref.muscles);
      real.draw(cam, w, h);
    } else if (draw)
      draw(build(MOVES[id], phase(), C, yaw, pref), cam, { ...C, gloss: pref.muscles ? 0.16 : 0.05 }, w, h);
    else return;
    cv.style.background = cv.style.filter = "";
    if (el.classList.contains("loading")) {
      el.classList.remove("loading");
      if (hint) hint.textContent = turnHint;
    }
  };
  // The still picture, laid exactly where the athlete will stand, so nothing jumps when it starts to move.
  const poster = () => {
    if (real || draw) return;
    const who = pref.woman ? "woman" : "man",
      place = PLACES[who][id],
      w = cv.clientWidth,
      h = cv.clientHeight;
    let at = "center / contain";
    if (place && w && h) {
      const k = pixels(camera(id, yaw, pitch, true), w, h, PLACES[who].scale),
        [x, y, wide, high] = place.map((v) => v * k);
      at = `${w / 2 + x}px ${h / 2 + y}px / ${wide}px ${high}px`;
    }
    // On the way to the Glow look, the picture in blue.
    cv.style.filter = pref.look === "glow" ? "grayscale(1) brightness(.6) sepia(1) hue-rotate(180deg) saturate(6)" : "";
    cv.style.background = `url("${file(`stills/${who}/${id}.webp`)}") ${at} no-repeat`;
  };
  const fallBack = () => {
    draw = stage(cv);
    el.classList.remove("glow");
    if (!draw) el.classList.add("no3d");
    dirty = true;
  };
  const load = async () => {
    if (!webgl2()) return fallBack();
    try {
      const { studio } = await import(file("athlete.js")),
        s = await studio(cv, pref.woman ? "woman" : "man", { file, jointsAt, moves: MOVES });
      light(s);
      if (!pref.muscles) await Promise.race([s.clothes().catch(() => {}), new Promise((ok) => setTimeout(ok, 2500))]);
      real = s;
      if (!t) t = (MOVES[id].at ?? 0.5) * roundOf(MOVES[id]); // goes on from the pose in the still picture
      wear();
      dirty = true;
    } catch (e) {
      console.warn("3D athlete:", e);
      if (!real) fallBack();
    }
  };
  const light = (s) => {
    s.dark(C.dark);
    s.glow(pref.look === "glow" ? LIGHT : null, C.page);
  };
  // The right person, dressed unless only the muscles are wanted.
  const wear = async () => {
    try {
      await real.wear(pref.woman ? "woman" : "man");
      dirty = true;
      if (!pref.muscles) await real.clothes();
      dirty = true;
    } catch (e) {
      console.warn("3D athlete:", e);
    }
  };
  // A phone that can't keep up draws no darker folds, then fewer pixels, then no moving shadow.
  const pace = (dt) => {
    if (!real || !speed) return;
    slow += dt;
    if (++frames < 45) return;
    if (slow / frames > 0.036)
      rich && pref.look !== "glow"
        ? ((rich = false), real.plain())
        : sharp > 1
          ? (sharp = sharp > 1.5 ? 1.5 : 1)
          : real.simple();
    slow = frames = 0;
  };
  const pressed = () => {
    el.classList.toggle("glow", pref.look === "glow" && !draw);
    for (const b of el.querySelectorAll("[data-look]"))
      b.setAttribute("aria-pressed", String(b.dataset.look === pref.look));
    for (const b of el.querySelectorAll("[data-speed]"))
      b.setAttribute("aria-pressed", String(+b.dataset.speed === speed));
  };
  // Several exercises: each plays a couple of rounds, then the next.
  const next = () => {
    n = (n + 1) % ids.length;
    id = ids[n];
    t = 0;
    if (!held) [yaw, pitch] = viewOf(id);
    if (name) name.textContent = names[n] || "";
    poster();
    dirty = true;
  };
  // The follow-along screen says what to show: { id, run, mirror } (mirror: the left side works, not the right).
  const told = () => {
    const now = JSON.parse(el.dataset.now || "null");
    if (!now || !MOVES[now.id]) return;
    if (now.id !== id) {
      ids = [(id = now.id)];
      t = 0;
      held = false;
      go = null;
      vel = 0;
      [yaw, pitch] = viewOf(id);
      poster();
    }
    speed = now.run && !reduced ? 1 : 0;
    flip = now.mirror ? -1 : 1;
    cv.style.transform = now.mirror ? "scaleX(-1)" : "";
    dirty = true;
  };
  el.addEventListener("wn:show", told);
  told();
  poster();
  // Until it can be turned: a small ring on the picture, and the hint says why.
  const ring = document.createElement("i"),
    turnHint = hint?.textContent;
  ring.className = "stage-load";
  cv.after(ring);
  el.classList.add("loading");
  if (hint) hint.textContent = "Loading 3D";
  load();
  const loop = (now) => {
    if (!on) return;
    const dt = Math.max(0, Math.min(0.1, (now - last) / 1000));
    last = now;
    if (real || draw) t += dt * speed;
    pace(dt);
    if (ids.length > 1 && !drag && t > Math.max(4, roundOf(MOVES[id]))) next();
    if (go) {
      const k = Math.min(1, dt * 7);
      yaw += (go[0] - yaw) * k;
      pitch += (go[1] - pitch) * k;
      dirty = true;
      if (Math.abs(go[0] - yaw) + Math.abs(go[1] - pitch) < 0.002) go = null;
    } else if (!drag && Math.abs(vel) > 0.0004) {
      yaw += vel;
      vel *= 0.93;
      dirty = true;
    }
    if (speed || dirty) {
      dirty = false;
      paint();
    }
    requestAnimationFrame(loop);
  };
  const turn = (dy, dp) => {
    yaw += dy;
    pitch = Math.max(-0.12, Math.min(1.45, pitch + dp));
    dirty = held = true;
    if (hint) hint.style.opacity = "0";
  };
  cv.addEventListener("pointerdown", (e) => {
    drag = [e.clientX, e.clientY];
    go = null;
    vel = 0;
    cv.setPointerCapture(e.pointerId);
  });
  cv.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const dx = e.clientX - drag[0],
      dy = e.clientY - drag[1];
    drag = [e.clientX, e.clientY];
    vel = -dx * 0.0095 * flip;
    turn(vel, dy * 0.007);
  });
  for (const k of ["pointerup", "pointercancel"]) cv.addEventListener(k, () => (drag = null));
  cv.addEventListener("keydown", (e) => {
    const k = { ArrowLeft: [-0.2, 0], ArrowRight: [0.2, 0], ArrowUp: [0, 0.12], ArrowDown: [0, -0.12] }[e.key];
    if (!k) return;
    e.preventDefault();
    go = null;
    turn(k[0] * flip, k[1]);
  });
  el.addEventListener("click", (e) => {
    const b = e.target.closest("button"),
      d = b && b.dataset;
    if (!d) return;
    if (d.look) pref.look = d.look;
    else if (d.speed) speed = +d.speed;
    else if (d.view) {
      const v = d.view.split(",").map(Number),
        full = 2 * Math.PI;
      go = [v[0] + Math.round((yaw - v[0]) / full) * full, v[1]];
      vel = 0;
      held = true;
      return;
    } else return;
    if (d.look) {
      real ? (light(real), wear()) : poster();
      save();
      tell();
    }
    pressed();
    dirty = true;
  });
  new ResizeObserver(() => {
    poster();
    dirty = true;
  }).observe(cv);
  // Off screen or in another tab it rests.
  const start = (v) => {
    if (v === on && last) return;
    on = v;
    last = performance.now();
    if (on) requestAnimationFrame(loop);
  };
  new IntersectionObserver((es) => start(es[es.length - 1].isIntersecting)).observe(cv);
  pressed();
  const redraw = () => {
    dirty = true;
    pressed();
    if (!real) return poster();
    light(real);
    wear();
  };
  return {
    redraw,
    ready: () => !!real,
    set: (i, p, y, q) => {
      id = i;
      speed = 0;
      t = p * roundOf(MOVES[i]);
      go = null;
      vel = 0;
      if (y != null) {
        yaw = y;
        pitch = q;
      } else [yaw, pitch] = viewOf(i);
      paint();
    },
  };
}

theme();
const stages = [...document.querySelectorAll("[data-stage]")].map(show).filter(Boolean);
const look = () => {
  for (const cv of document.querySelectorAll("canvas[data-still]")) {
    watch.observe(cv);
    sizes.observe(cv);
  }
};
look();
// The session builder adds pictures as you go.
document.addEventListener("wn:stills", look);

// Never chosen: man or woman and then the look, asked once (and in Settings from then on).
const ask = document.getElementById("bodyask");
if (ask && ask.showModal && stage(document.createElement("canvas"))) {
  let later = false;
  try {
    later = !!localStorage.getItem("wn-body-later");
  } catch {}
  if (!later) ask.showModal();
  ask.addEventListener("click", (e) => {
    const b = e.target.closest("button[value]");
    if (!b) return e.target === ask && ask.close();
    if (b.name === "look") {
      pref.look = b.value;
      stages.forEach((s) => s.redraw());
      save();
      tell();
      return ask.close();
    }
    pref.woman = b.value === "woman";
    stages.forEach((s) => s.redraw());
    seen.forEach(want);
    fetch(ask.dataset.save, {
      method: "POST",
      credentials: "same-origin",
      body: new URLSearchParams({ body: b.value, ask: "1" }),
    }).catch(() => {});
    ask.dataset.done = "1";
    // Then the look, on the one just chosen. Closed without choosing it stays Athlete.
    const [who, how] = ask.querySelectorAll(":scope > div");
    if (!how || pref.look !== "athlete") return ask.close();
    how.querySelectorAll("canvas").forEach((cv) => (cv.dataset.body = b.value));
    who.hidden = true;
    how.hidden = false;
    ask.setAttribute("aria-label", how.firstElementChild.textContent);
    ask.removeAttribute("aria-labelledby");
    how.firstElementChild.focus();
  });
  // Closed without choosing: not asked again in this browser.
  ask.addEventListener("close", () => {
    try {
      if (!ask.dataset.done) localStorage.setItem("wn-body-later", "1");
    } catch {}
  });
}
// Back to a page the browser kept as it was: the look may have been changed since.
addEventListener("pageshow", (e) => {
  const look = mine(read());
  if (!e.persisted || look === pref.look) return;
  pref.look = look;
  stages.forEach((s) => s.redraw());
});
dark.addEventListener("change", () => {
  theme();
  stages.forEach((s) => s.redraw());
  seen.forEach(want);
});
