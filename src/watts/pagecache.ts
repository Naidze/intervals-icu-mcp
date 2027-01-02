// Pages that open at once: the service worker (pwa.tsx) keeps a copy of the pages you've opened, and of the ones your
// tabs lead to. A tap shows the copy straight away while the page is asked for again behind it; the page on screen
// is swapped only when something on it changed.
//
//   what is kept     GET pages the router marks with KEEP_HEADER (index.ts, keepable): signed in, no query string,
//                    not in the middle of an update. On this device only (Cache Storage).
//   when it's used   for an hour, on the same day; older ones wait for the network as before
//   when it goes     any POST (a change, a check-in, a chat message, signing out) forgets every copy, and so does an
//                    answer that isn't a kept page (signed out) and a check that found a new ride or readiness

/** On signed-in pages: "1" when the service worker may keep a copy, "no" when it may not. */
export const KEEP_HEADER = "x-wn-keep";
/** On requests for a page nobody has opened yet: the router then starts no background work for it. */
export const WARM_HEADER = "x-wn-warm";
/** The Cache Storage the copies are in, and the header with when each was kept (read by skeleton.tsx too). */
export const PAGES_CACHE = "wn-pages";
export const AT_HEADER = "x-wn-at";
/** Marks the script that looks for new rides after a page shows. It isn't part of what the page says, so copies are
 * compared without it, and it runs once the page is known to be fresh. */
export const LIVE_ATTR = "data-live";

/** Part of the service worker: page loads, and what makes the kept copies out of date. B (base path) and OFF
 * (offline page) come from pwa.tsx. ep counts the times everything was forgotten: an answer asked for before that is
 * never kept. */
export const SW_PAGES = `
const P = "${PAGES_CACHE}",
  KEEP = "${KEEP_HEADER}",
  AT = "${AT_HEADER}",
  HOUR = 36e5,
  WARM_AGE = 6e5,
  MAX = 40,
  LIVE = /<script ${LIVE_ATTR}>([\\s\\S]*?)<\\/script>/;
const loads = new Map(),
  shown = new Map(),
  swapped = new Set();
let ep = 0;
const forget = () => {
    ep++;
    return caches.delete(P);
  },
  live = (t) => (t.match(LIVE) || [])[1] || "",
  bare = (t) => t.replace(LIVE, "");
async function drop(path) {
  await (await caches.open(P)).delete(path);
}
async function kept(path, max) {
  const r = await (await caches.open(P)).match(path);
  if (!r) return null;
  const at = +r.headers.get(AT),
    n = Date.now();
  return n >= at && n - at < max && new Date(at).toDateString() === new Date(n).toDateString() ? r : null;
}
async function keep(path, text, from, n) {
  const h = new Headers(from);
  h.set(AT, String(Date.now()));
  h.delete("content-encoding");
  h.delete("content-length");
  let c = await caches.open(P);
  if ((await c.keys()).length >= MAX) {
    await caches.delete(P);
    c = await caches.open(P);
  }
  if (n !== ep) return;
  await c.put(path, new Response(text, { headers: h }));
  if (n !== ep) await drop(path);
}
function load(path, warm) {
  if (loads.has(path)) return loads.get(path);
  const n = ep,
    l = (async () => {
      const r = await fetch(path, {
        credentials: "same-origin",
        cache: "no-store",
        headers: warm ? { "${WARM_HEADER}": "1" } : {},
      });
      if (r.status >= 500) return { down: 1 };
      const k = r.ok && !r.redirected && r.headers.get(KEEP);
      if (!k) {
        if (n === ep) await forget();
        return { gone: 1 };
      }
      if (k !== "1") {
        await drop(path);
        return { gone: 1, next: 1 };
      }
      const text = await r.text();
      await keep(path, text, r.headers, n);
      return { text, headers: r.headers, old: n !== ep };
    })()
      .catch(() => ({ down: 1 }))
      .finally(() => loads.delete(path));
  loads.set(path, l);
  return l;
}
async function check(path, was) {
  const f = await load(path);
  if (f.down || f.old) return {};
  return f.gone || bare(f.text) !== was ? { changed: 1 } : { live: live(f.text) };
}
function show(e, path, text, headers, fresh) {
  const t = bare(text),
    job = fresh ? Promise.resolve({ live: live(text) }) : check(path, t);
  shown.set(path, job);
  e.waitUntil(job);
  return new Response(t, { headers });
}
// Phones drop idle connections, and the first request on a dropped one fails. A page is asked for a second time then; a
// form isn't, since the server may have it already.
const again = (r) => fetch(r).catch(() => new Promise((ok) => setTimeout(ok, 400)).then(() => fetch(r)));
const off = async (r) => {
  const a = await caches.match(OFF);
  return r.method === "GET"
    ? a
    : new Response((await a.text()).replace("<body>", '<body class="sent">'), { headers: a.headers });
};
async function page(e) {
  const r = e.request,
    u = new URL(r.url),
    path = u.pathname;
  shown.delete(path);
  if (r.method !== "GET") {
    await forget().catch(() => {});
    try {
      return await fetch(r);
    } finally {
      await forget().catch(() => {});
    }
  }
  if (u.search) {
    await drop(path).catch(() => {});
    return again(r);
  }
  const hit = await kept(path, HOUR).catch(() => null);
  if (hit) return show(e, path, await hit.text(), hit.headers, swapped.delete(path));
  if (loads.has(path)) {
    const f = await loads.get(path);
    if (f.text && !f.old) return show(e, path, f.text, f.headers);
  }
  const n = ep,
    a = await again(r);
  if (a.ok && a.headers.get(KEEP) === "1") {
    const c = a.clone();
    e.waitUntil(
      c
        .text()
        .then((t) => keep(path, t, c.headers, n))
        .catch(() => {}),
    );
  }
  return a;
}
async function warm(paths) {
  for (const p of paths)
    if (!(await kept(p, WARM_AGE))) {
      const f = await load(p, 1);
      if (f.down || (f.gone && !f.next)) return;
    }
}
self.addEventListener("fetch", (e) => {
  const r = e.request,
    u = new URL(r.url);
  if ((u.pathname + "/").startsWith(B + "/mcp/")) return;
  if (r.mode === "navigate") return e.respondWith(page(e).catch(() => off(r)));
  if (r.method === "GET" || u.origin !== self.location.origin || !u.pathname.startsWith(B + "/")) return;
  if (u.pathname === B + "/rides/check")
    return e.respondWith(
      fetch(r).then(async (a) => {
        const o = await a
          .clone()
          .json()
          .catch(() => null);
        if (o && o.changed) await forget();
        return a;
      }),
    );
  e.waitUntil(forget());
});
self.addEventListener("message", (e) => {
  const m = e.data || {};
  if (m.wn === "shown" && shown.has(m.path))
    e.waitUntil(
      shown
        .get(m.path)
        .then(
          (o) =>
            e.source && e.source.postMessage({ wn: "fresh", path: m.path, changed: !!o.changed, live: o.live || "" }),
        ),
    );
  if (m.wn === "forget") e.waitUntil(forget().then(() => e.ports[0] && e.ports[0].postMessage(1)));
  if (m.wn === "swap") {
    swapped.add(m.path);
    if (e.ports[0]) e.ports[0].postMessage(1);
  }
  if (m.wn === "warm" && Array.isArray(m.paths))
    e.waitUntil(
      warm(m.paths.filter((p) => typeof p === "string" && p.startsWith(B + "/")).slice(0, 8)).catch(() => {}),
    );
});
`;

/** On every page with the navigation: asks whether the copy on screen is still right and swaps it when it isn't (never
 * while you're typing, a sheet is open, you've pressed a button or a list was changed in place), marks a tapped tab at once, and has the pages the
 * tabs lead to fetched ahead (again after a page saved something by itself, "wn-saved"). Does nothing without the service worker. */
export const PAGES_JS = `
(function () {
  var sw = navigator.serviceWorker,
    path = location.pathname,
    off = 0;
  document.addEventListener("click", function (e) {
    var t = e.target.closest && e.target.closest("a,button");
    if (!t) return;
    if (t.tagName === "BUTTON") {
      if (!t.hasAttribute("popovertarget")) off = 1;
      return;
    }
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || !t.closest("nav.tabs")) return;
    var was = document.querySelector("nav.tabs .on");
    if (was) was.classList.remove("on");
    t.classList.add("on");
    addEventListener(
      "pageshow",
      function (ev) {
        if (ev.persisted) {
          t.classList.remove("on");
          if (was) was.classList.add("on");
        }
      },
      { once: true },
    );
  });
  document.addEventListener(
    "submit",
    function () {
      off = 1;
    },
    true,
  );
  document.addEventListener("wn-list", function () {
    off = 1;
  });
  if (!sw || !sw.controller) return;
  function held() {
    var a = document.activeElement;
    return (
      (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) ||
      document.querySelector(".busy,.skel-go,[popover]:popover-open") ||
      [].some.call(
        document.querySelectorAll("main textarea,main input[type=text],main input[type=search]"),
        function (i) {
          return i.value !== i.defaultValue;
        },
      )
    );
  }
  function swap() {
    if (off) return;
    if (held()) return setTimeout(swap, 1000);
    var c = new MessageChannel(),
      go = function () {
        if (go) {
          go = null;
          if (!off) location.reload();
        }
      };
    c.port1.onmessage = function () {
      go && go();
    };
    sw.controller.postMessage({ wn: "swap", path: path }, [c.port2]);
    setTimeout(function () {
      go && go();
    }, 300);
  }
  sw.addEventListener("message", function (e) {
    var m = e.data || {};
    if (m.wn !== "fresh" || m.path !== path) return;
    if (m.changed) swap();
    else if (m.live) {
      var s = document.createElement("script");
      s.textContent = m.live;
      document.body.appendChild(s);
    }
  });
  if (sw.startMessages) sw.startMessages();
  sw.controller.postMessage({ wn: "shown", path: path });
  function warm() {
    var l = [];
    document.querySelectorAll("nav.tabs a,.snav a").forEach(function (a) {
      var p = a.pathname;
      if (a.getClientRects().length && p !== path && !/\\/(settings|day\\/.*)$/.test(p) && l.indexOf(p) < 0) l.push(p);
    });
    if (l.length && sw.controller) sw.controller.postMessage({ wn: "warm", paths: l });
  }
  addEventListener("load", function () {
    setTimeout(warm, 600);
  });
  document.addEventListener("wn-saved", function () {
    sw.controller && sw.controller.postMessage({ wn: "forget" });
    clearTimeout(warm.t);
    warm.t = setTimeout(warm, 600);
  });
})();
`;
