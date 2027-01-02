// Skeletons in the browser (skel.js, on every page with the navigation). A tapped link shows the next page's shape
// first, then opens it. The shape is that page as this phone last showed it (trace.js, kept here in localStorage:
// positions and sizes only, no text), else the sample rider's page (shapes.json).
//
// The order matters: iPhones may stop drawing the old page once the next one is loading. A page with a kept copy
// (pagecache.ts) opens at once, so it gets none; the copy is looked up as the finger goes down, so the tap itself never
// waits for it. This file loads after the page's own scripts, so a link a page handles itself is left alone.
import { BLOCK, trace } from "./trace.js";
import SHAPES from "./shapes.json";

const BASE = new URL(document.currentScript.src).pathname.replace(/\/skel\.js$/, "");
const STORE = "wn-skel",
  KEEP = 40,
  WAITING = ".skw,#snap-wait,#refreshing,.busy,[popover]:popover-open";
const main = document.querySelector("main");
const pad = (n) => String(n).padStart(2, "0");

// The kind of page behind an address (undefined: a link that loads the plain way). A page of which there are many
// (a day, a workout) is also remembered by its own address.
const PAGE =
  /^\/(plan|calendar|coach|readiness|progress|profile|settings|about-you|learn|setup|suggest\/setup|plan\/(?:new|week|thisweek|strength|whatif))$/;
const ONE = /^\/workouts\/(?:(session|exercise)\/)?[a-z0-9-]+$/;
function kindOf(path, search) {
  const p = path.replace(/(.)\/$/, "$1");
  if (p === "/") return "today";
  if (PAGE.test(p)) return p.slice(1);
  if (p === "/year") return "year";
  if (/^\/year\/\d+$/.test(p)) return STORY;
  if (p === "/workouts") return /[?&]s=(strength|mobility)/.test(search) ? "gym" : "workouts";
  if (p === "/workouts/exercises") return "exercises";
  if (/^\/workouts\/build(\/|$)/.test(p)) return "build";
  const d = /^\/day\/(\d{4}-\d{2}-\d{2})$/.exec(p),
    n = new Date();
  if (d) return d[1] < `${n.getFullYear()}-${pad(n.getMonth() + 1)}-${pad(n.getDate())}` ? "past" : "day";
  const w = ONE.exec(p);
  if (w) return w[1] || "workout";
}
// A year's story covers the whole screen, so what shows first is its dark stage, not a shape of the page.
const STORY = "story";
const MANY = /^(past|day|workout|session|exercise)$/;

const width = () => {
  const s = getComputedStyle(main);
  return Math.round(main.getBoundingClientRect().width - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight));
};
function saved() {
  try {
    const l = JSON.parse(localStorage.getItem(STORE));
    return Array.isArray(l) ? l : [];
  } catch {
    return [];
  }
}
function shapeFor(kind, path) {
  const W = width(),
    mine = saved(),
    own = (k) => mine.find((s) => s.k === k && s.w === W);
  return own(path) || own(kind) || SHAPES[W < 560 ? "phone" : "wide"][kind];
}
const CLASS = ["sk-x", "sk-b", "sk-c", "sk-l", "sk-f"];
function draw({ w, h: tall, f, r }, from = 0) {
  const s = width() / w,
    still = [],
    pulse = [];
  let end = 0;
  for (let i = 0; i < r.length; i += 6) {
    let [k, x, y, a, h, rad] = r.slice(i, i + 6);
    if (y < from) continue;
    // A circle stays one: only its place moves with the width.
    if (k === BLOCK && a === h) x = Math.round(x * s + (x > w / 2 ? a * s - a : 0));
    else ((x = Math.round(x * s)), (a = Math.round(a * s)));
    y += (f && y >= f ? innerHeight - tall : 0) - from;
    end = Math.max(end, y + h);
    (k > BLOCK ? still : pulse).push(
      `<i class="${CLASS[k]}" style="left:${x}px;top:${y}px;width:${a}px;height:${h}px;border-radius:${rad}px"></i>`,
    );
  }
  return `<div class="sk-box" style="height:${end}px" aria-hidden="true">${still.join("")}<div class="sk-pulse">${pulse.join("")}</div></div>`;
}

let to = "",
  box = null,
  was = 0,
  pre = {};
function kept(u) {
  const sw = navigator.serviceWorker;
  if (u.search || !sw || !sw.controller || !window.caches) return Promise.resolve(false);
  const look = caches
    .open(PAGES_CACHE)
    .then((c) => c.match(u.pathname))
    .then((r) => {
      if (!r) return false;
      const at = +r.headers.get(AT_HEADER),
        n = Date.now();
      return n - at < 36e5 && new Date(at).toDateString() === new Date(n).toDateString();
    });
  return Promise.race([look, new Promise((ok) => setTimeout(ok, 150, false))]).catch(() => false);
}
function undo() {
  to = "";
  if (!box) return;
  box.remove();
  box = null;
  main.classList.remove("skel-on");
  scrollTo(0, was);
}
function show(shape) {
  if (box) box.remove();
  else was = scrollY;
  document.querySelectorAll("[popover]").forEach((p) => {
    try {
      p.hidePopover();
    } catch {}
  });
  box = document.createElement("div");
  box.className = "skel-go";
  box.setAttribute("role", "status");
  box.innerHTML =
    '<span class="sr">Loading</span>' + (shape === STORY ? '<div class="yrwait"><i></i></div>' : draw(shape));
  main.classList.add("skel-on");
  main.prepend(box);
  scrollTo(0, 0);
}
const linkOf = (e) => e.target.closest && e.target.closest("a[href]");

if (main) {
  document.addEventListener(
    "pointerdown",
    (e) => {
      const a = linkOf(e);
      if (!a) return;
      const o = (pre = { h: a.href, p: kept(new URL(a.href, location.href)) });
      o.p.then((ok) => (o.ok = ok));
    },
    { passive: true },
  );
  document.addEventListener("click", (e) => {
    const a = linkOf(e);
    if (
      !a ||
      e.defaultPrevented ||
      e.button ||
      e.metaKey ||
      e.ctrlKey ||
      e.shiftKey ||
      e.altKey ||
      a.target ||
      a.hasAttribute("download")
    )
      return;
    const u = new URL(a.href, location.href);
    if (
      u.origin !== location.origin ||
      u.pathname === location.pathname ||
      (u.pathname + "/").indexOf(BASE + "/") !== 0
    )
      return;
    const path = u.pathname.slice(BASE.length) || "/",
      kind = kindOf(path, u.search),
      o = pre.h === a.href ? pre : {};
    pre = {};
    if (!kind) return;
    if (o.ok) return undo();
    const shape = kind === STORY ? STORY : shapeFor(kind, path);
    if (!shape) return;
    e.preventDefault();
    const h = (to = u.href);
    const open = (ok) => {
      if (to !== h) return;
      let gone = 0;
      const go = () => {
        if (!gone++ && to === h) location.href = h;
      };
      if (ok) return go();
      show(shape);
      requestAnimationFrame(() => setTimeout(go, 0));
      setTimeout(go, 120);
      setTimeout(() => to === h && undo(), 25000);
    };
    if (o.ok === false) open(false);
    else (o.p || kept(u)).then(open);
  });
  addEventListener("pageshow", (e) => e.persisted && undo());

  // A part of this page still on its way: <div class="skw" data-skel="readiness"> gets that page below its title.
  document.querySelectorAll("[data-skel]").forEach((d) => {
    const s = shapeFor(d.dataset.skel);
    if (s) d.innerHTML = draw(s, s.c);
  });

  // Remember how this page looks, once it's quiet and before anything on it was used.
  let used = 0;
  for (const k of ["click", "input"]) document.addEventListener(k, () => (used = 1), { capture: true, once: true });
  const remember = () => {
    const path = location.pathname.slice(BASE.length) || "/",
      kind = kindOf(path, location.search);
    if (
      !kind ||
      kind === STORY ||
      used ||
      box ||
      location.hash ||
      (scrollY && !document.querySelector(".composer")) ||
      document.querySelector(WAITING)
    )
      return;
    const t = trace(main);
    if (t.r.length < 30) return;
    const add = [{ k: kind, ...t }, ...(MANY.test(kind) ? [{ k: path, ...t }] : [])];
    try {
      localStorage.setItem(
        STORE,
        JSON.stringify([...add, ...saved().filter((s) => !add.some((n) => n.k === s.k && n.w === s.w))].slice(0, KEEP)),
      );
    } catch {}
  };
  addEventListener("load", () =>
    setTimeout(() => (window.requestIdleCallback ? requestIdleCallback(remember, { timeout: 2000 }) : remember()), 700),
  );
}
