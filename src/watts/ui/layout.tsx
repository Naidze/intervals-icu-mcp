// Page shell for Watts Next: header with navigation, shared styles (incl. zone colours for graphs).

import { SportIcon, type SportSign } from "../workouts/sporticon.js";
import { FILM_JS } from "../account/film.js";
import { HOVER_JS } from "../workouts/graph.js";
import { RING_JS } from "./cards.js";
import { InstallPop } from "./installpop.js";
import { HeadTags } from "./pwa.js";
import { PAGES_JS } from "../pagecache.js";
import { skelSrc } from "./skeleton.js";
import { html, Raw, render, type Child } from "../../jsx.js";
import { TssPop } from "./cards.js";
import { FIGURE_V } from "../figure/figure.gen.js";
import { TAILWIND_CSS } from "../styles/tailwind.gen.js";

/** The 3D athlete's script. Its files are looked up beside it and are kept at /watts-next/athlete (public/), so on
 * Watts Next's own domain, where pages are at the root, the script is asked for there too (address.ts). */
export const figureSrc = (base: string) => `${base || "/watts-next"}/figure.js?v=${FIGURE_V}`;

// Main navigation: a side nav on wide screens (grouped, with the next ride under it) and a bottom tab bar on
// phones. Settings sits at the foot of the side nav. On phones the rider picks four tabs (Settings, Phone tabs);
// the fifth is More, a sheet with every other page and Settings.
const ICONS: Record<string, Child> = {
  "": (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </>
  ),
  "/plan": (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2.5" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </>
  ),
  "/calendar": (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2.5" />
      <path d="M8 3v4M16 3v4M8 12h.01M12 12h.01M16 12h.01M8 16.5h.01M12 16.5h.01" />
    </>
  ),
  "/workouts": <path d="M4 20v-6M9 20V8M14 20v-9M19 20V4" />,
  "/progress": (
    <>
      <path d="M3 17l6-6 4 4 8-8" />
      <path d="M15 7h6v6" />
    </>
  ),
  "/coach": <path d="M21 12a8 8 0 0 1-11.8 7L4 20.5l1.5-4.6A8 8 0 1 1 21 12z" />,
  "/readiness": <path d="M3 12h4l2.5-6 5 12 2.5-6h4" />,
  "/about-you": (
    <>
      <circle cx="12" cy="12" r="3" />
      <circle cx="4.5" cy="6" r="2" />
      <circle cx="19.5" cy="6" r="2" />
      <circle cx="4.5" cy="18" r="2" />
      <circle cx="19.5" cy="18" r="2" />
      <path d="M6.3 7l3.2 3.2M17.7 7l-3.2 3.2M6.3 17l3.2-3.2M17.7 17l-3.2-3.2" />
    </>
  ),
  "/profile": (
    <>
      <path d="M12 3l8.5 6.2-3.2 10H6.7l-3.2-10z" />
      <path d="M12 8l4 3-1.5 4.5h-4L8.5 11z" />
    </>
  ),
  "/learn": (
    <>
      <path d="M12 6.5C10 5 7 4.5 3.5 4.5v13c3.5 0 6.5.5 8.5 2 2-1.5 5-2 8.5-2v-13C17 4.5 14 5 12 6.5z" />
      <path d="M12 6.5v13" />
    </>
  ),
  "/settings": (
    <>
      <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
      <circle cx="16" cy="7" r="2" />
      <circle cx="10" cy="17" r="2" />
    </>
  ),
};
const NAME: Record<string, string> = {
  "": "Today",
  "/plan": "Plan",
  "/calendar": "Calendar",
  "/workouts": "Workouts",
  "/progress": "Progress",
  "/profile": "Athlete profile",
  "/coach": "Coach",
  "/readiness": "Readiness",
  "/about-you": "About you",
  "/learn": "Learn",
  "/settings": "Settings",
};
const SIDE: [string, string[]][] = [
  ["Training", ["", "/plan", "/calendar", "/workouts"]],
  ["You", ["/readiness", "/progress", "/profile", "/about-you"]],
  ["Help", ["/coach", "/learn"]],
];
/** Pages a phone tab can show, in the order the More sheet lists them. */
export const TAB_PAGES = [
  "",
  "/plan",
  "/coach",
  "/readiness",
  "/progress",
  "/profile",
  "/workouts",
  "/calendar",
  "/about-you",
  "/learn",
];
/** The phone tabs before a rider picks their own: the third (middle) one is raised. More is always fifth. */
export const DEFAULT_TABS = ["", "/plan", "/coach", "/progress"];
/** Four distinct tab pages from what was saved; anything missing or unknown falls back to the defaults. */
export function cleanTabs(saved: unknown): string[] {
  const out: string[] = [];
  for (const p of Array.isArray(saved) ? saved : [])
    if (TAB_PAGES.includes(p) && !out.includes(p) && out.length < 4) out.push(p);
  for (const p of [...DEFAULT_TABS, ...TAB_PAGES]) if (out.length < 4 && !out.includes(p)) out.push(p);
  return out;
}
export const tabName = (p: string) => NAME[p];
/** The tabs as shown: without a plan there is no Plan tab, and the next page that has no tab takes its place. The saved
 * pick stays as it is, so Plan is back in the same spot once there's a plan. */
export function shownTabs(tabs: string[], hasPlan: boolean): string[] {
  if (hasPlan) return tabs;
  const spare = TAB_PAGES.find((p) => p !== "/plan" && !tabs.includes(p))!;
  return tabs.map((p) => (p === "/plan" ? spare : p));
}
/** What More lists: every page without a tab, and Settings. */
export const moreTabs = (shown: string[], hasPlan: boolean) => [
  ...TAB_PAGES.filter((p) => !shown.includes(p) && (hasPlan || p !== "/plan")),
  "/settings",
];
/** The highlighted page: without a plan, the goal form (opened from Today) counts as Today. */
const shownActive = (active: string, hasPlan: boolean) => (!hasPlan && active === "/plan" ? "" : active);
/** The side nav's links sit between these, so the router can leave Plan out for a rider without one. */
export const SIDE_START = "<!--wn-side-->";
export const SIDE_END = "<!--/wn-side-->";
/** The phone tab bar and its More sheet sit between these, so the router can swap in a rider's own tabs. */
export const TABS_START = "<!--wn-tabs-->";
export const TABS_END = "<!--/wn-tabs-->";
/** Whether the 3D athlete is a man or a woman, on pages that show it; filled in by the router too. */
export const FIGURE_SLOT = "<!--wn-figure-->";
/** Where the side nav's "Next ride" card goes; filled in by the router (withNextRide, index.ts). */
export const NEXT_SLOT = "<!--wn-next-->";

// A card of actions, one tappable row each: a bold title, a line on what it does, and a › (the "Other options" list).
// items: { action (form URL), fields ({ name: value } hidden inputs), title, sub, danger, confirm (text shown on a
// first tap; the second tap submits), attrs (extra form attributes) }. Falsy items are left out.
// A title or sub given as a string is HTML built the old way (already escaped).
export interface Action {
  action: string;
  fields?: Record<string, string | number>;
  title: Child;
  sub?: Child;
  danger?: boolean;
  confirm?: string;
  attrs?: Record<string, string>;
}
const asHtml = (x: Child) => (typeof x === "string" ? <Raw html={x} /> : x);

/** A row on a page without cards: what it does on the left, one short button on the right (styles/components/rows.css). */
export function ActRow({
  title,
  sub,
  button,
  href,
  action,
  fields = {},
  label,
}: {
  title: Child;
  sub?: Child;
  button: string;
  href?: string;
  action?: string;
  fields?: Record<string, string>;
  label?: string;
}) {
  const text = (
    <span>
      <b>{title}</b>
      {sub ? <small>{sub}</small> : null}
    </span>
  );
  if (href)
    return (
      <div class="actrow">
        {text}
        <a class="btn ghost small" href={href} aria-label={label}>
          {button}
        </a>
      </div>
    );
  return (
    <form class="actrow" method="post" action={action}>
      {Object.entries(fields).map(([k, v]) => (
        <input type="hidden" name={k} value={v} />
      ))}
      {text}
      <button class="ghost small" type="submit" aria-label={label}>
        {button}
      </button>
    </form>
  );
}
/** For pages with rows that open: a link to one (/readiness#hrv, /settings#garmin) opens it. */
export const OPEN_JS = `
(function () {
  function o() {
    var e = location.hash && document.getElementById(location.hash.slice(1));
    if (e && e.tagName === "DETAILS") {
      for (var p = e; p; p = p.parentElement && p.parentElement.closest("details")) p.open = true;
      e.scrollIntoView();
    }
  }
  addEventListener("hashchange", o);
  o();
})();
`;

/**
 * On every page: a section that opens off the screen goes to the top of it (opening one can close another above it and
 * pull it up). One whose name is still in view leaves the page where it is, and so do menus that open over the page.
 * The section's scroll margin says where the screen starts, under the header; 8px of it is air.
 * wnUp(summary, y) does that for a section opened by a script; y: where its summary was before. It moves from there.
 */
const UP_JS = `
(function () {
  window.wnUp = function (h, y) {
    var d = h.parentNode,
      t = d.getBoundingClientRect().top;
    if (t >= parseFloat(getComputedStyle(d).scrollMarginTop) - 8 && t < innerHeight) return;
    scrollBy({ top: h.getBoundingClientRect().top - y, behavior: "instant" });
    d.scrollIntoView({
      block: "start",
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  };
  document.addEventListener("click", function (e) {
    var h = e.target.closest("details > summary");
    if (!h || h.parentNode.open) return;
    var y = h.getBoundingClientRect().top;
    requestAnimationFrame(function () {
      var d = h.parentNode,
        n = h.nextElementSibling;
      if (d.open && !(n && getComputedStyle(n).position === "absolute")) wnUp(h, y);
    });
  });
})();
`;

/** The same row, opening what's inside it instead of doing something right away. */
export const OpenRow = ({
  title,
  sub,
  button,
  id,
  open = false,
  children,
}: {
  title: Child;
  sub?: Child;
  button: string;
  id?: string;
  open?: boolean;
  children: Child;
}) => (
  <details class="actx" id={id} open={open}>
    <summary class="actrow">
      <span>
        <b>{title}</b>
        {sub ? <small>{sub}</small> : null}
      </span>
      <i class="btn ghost small">{button}</i>
    </summary>
    {children}
  </details>
);

export function ActionList({ items }: { items: (Action | null | undefined | false | "")[] }) {
  const rows = items.filter(Boolean) as Action[];
  if (!rows.length) return null;
  return (
    <div class="card actions">
      {rows.map((a) => (
        <form method="post" action={a.action} {...(a.attrs || {})}>
          {Object.entries(a.fields || {}).map(([k, v]) => (
            <input type="hidden" name={k} value={String(v)} />
          ))}
          <button
            class={"act" + (a.danger ? " danger" : "")}
            type="submit"
            onclick={
              a.confirm
                ? `return this.dataset.armed?true:(this.dataset.armed=1,this.querySelector('b').textContent=${JSON.stringify(a.confirm)},false)`
                : undefined
            }
          >
            <span>
              <b>{asHtml(a.title)}</b>
              {a.sub ? <small>{asHtml(a.sub)}</small> : null}
            </span>
            <i aria-hidden="true">›</i>
          </button>
        </form>
      ))}
    </div>
  );
}

// active: the nav path that is current ("" for Today), or null for pages without nav (sign-in).
// Sheets (More, and the popup in installpop.tsx): close on a tap outside. Safari on iPhone doesn't light-dismiss a popover when the tap lands on
// something that isn't clickable (or on the backdrop), so do it by hand: any press outside the sheet's box closes it,
// and the click that follows is swallowed so the tap doesn't also open a link under the dimmed page.
const SHEET_JS = `
(function () {
  var eat = 0;
  if (!HTMLElement.prototype.hidePopover) return;
  document.addEventListener(
    "pointerdown",
    function (e) {
      var s = document.querySelector(".sheet:popover-open");
      if (!s) return;
      if (e.target.closest && e.target.closest('[popovertarget="more-sheet"]')) return;
      var r = s.getBoundingClientRect();
      if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) return;
      e.preventDefault();
      s.hidePopover();
      eat = Date.now();
    },
    true,
  );
  document.addEventListener(
    "click",
    function (e) {
      if (Date.now() - eat < 600) {
        eat = 0;
        e.preventDefault();
        e.stopPropagation();
      }
    },
    true,
  );
})();
`;
// Forms with data-busy (a JSON list of status texts; data-busy-ai when the AI coach is picked) show a
// full-screen "working" overlay while the server builds, cycling through the texts, and can't be sent twice.
// The page behind the overlay can't scroll while it's up (html.busy-lock).
// The form goes out with fetch, not as a page load: iPhones stop updating a page while a load it started is waiting, so
// the bar and the texts stood still. The answer is a stream of news (live.ts): "say" is shown at once and takes the
// first text's place in the cycle. If the form can't be sent this way it is posted as usual; if the
// connection drops after the server has it, the rider goes to Today rather than sending it twice.
const BUSY_JS = `
(function () {
  document.addEventListener("submit", function (e) {
    var f = e.target;
    if (!f || !f.dataset || !f.dataset.busy) return;
    if (f.dataset.sent) {
      e.preventDefault();
      return;
    }
    f.dataset.sent = "1";
    var ai = f.dataset.busyAi && f.elements.builder && f.elements.builder.value === "ai";
    var t;
    try {
      t = JSON.parse(ai ? f.dataset.busyAi : f.dataset.busy);
    } catch (x) {
      t = ["Working…"];
    }
    var o = document.createElement("div");
    o.className = "busy";
    o.setAttribute("role", "status");
    o.setAttribute("aria-live", "polite");
    o.innerHTML =
      '<div class="busy-in"><div class="spin"></div><h2></h2><p></p><div class="busy-bar"><i></i></div></div>';
    o.querySelector("h2").textContent = t[0];
    document.body.appendChild(o);
    document.documentElement.classList.add("busy-lock");
    var p = o.querySelector("p"),
      l = t.slice(1),
      i = 0,
      said = 0,
      tick;
    p.textContent = l[0] || "";
    function show(x) {
      if (x === p.textContent) return;
      p.style.opacity = 0;
      setTimeout(function () {
        p.textContent = x;
        p.style.opacity = 1;
      }, 300);
    }
    function cycle() {
      clearInterval(tick);
      tick = setInterval(function () {
        if (l.length) show(l[++i % l.length]);
      }, 2400);
    }
    function say(x) {
      if (said) l[0] = x;
      else l.unshift(x);
      said = 1;
      i = 0;
      show(x);
      clearInterval(tick);
      clearTimeout(say.t);
      say.t = setTimeout(cycle, 2400);
    }
    function stop() {
      clearInterval(tick);
      clearTimeout(say.t);
    }
    cycle();
    var b = e.submitter,
      d = null;
    try {
      d = new URLSearchParams(new FormData(f));
      if (b && b.name) d.append(b.name, b.value);
    } catch (x) {}
    addEventListener("pageshow", function (ev) {
      if (ev.persisted) {
        stop();
        o.remove();
        document.documentElement.classList.remove("busy-lock");
        delete f.dataset.sent;
        f.querySelectorAll("button[type=submit]").forEach(function (b) {
          b.disabled = false;
        });
      }
    });
    setTimeout(function () {
      f.querySelectorAll("button[type=submit]").forEach(function (b) {
        b.disabled = true;
      });
    }, 0);
    if (!d || !window.fetch || !window.TextDecoder) return;
    e.preventDefault();
    var home = "",
      ended = 0;
    function clean(then) {
      var c = navigator.serviceWorker && navigator.serviceWorker.controller,
        go = function () {
          if (go) {
            go = null;
            then();
          }
        };
      if (!c) return go();
      var m = new MessageChannel();
      m.port1.onmessage = function () {
        go && go();
      };
      c.postMessage({ wn: "forget" }, [m.port2]);
      setTimeout(function () {
        go && go();
      }, 300);
    }
    function open(to) {
      ended = 1;
      clean(function () {
        var u = new URL(to, location.href);
        if (u.href.split("#")[0] === location.href.split("#")[0]) {
          history.replaceState(null, "", u.href);
          location.reload();
        } else location.href = u.href;
      });
    }
    function news(x) {
      if (x.home) home = x.home;
      if (x.say) say(x.say);
      if (x.go) open(x.go);
      if (x.html) {
        ended = 1;
        stop();
        clean(function () {
          document.documentElement.classList.remove("busy-lock");
          document.open();
          document.write(x.html);
          document.close();
          scrollTo(0, 0);
        });
      }
    }
    function plain() {
      if (b && b.name) {
        var h = document.createElement("input");
        h.type = "hidden";
        h.name = b.name;
        h.value = b.value;
        f.appendChild(h);
      }
      HTMLFormElement.prototype.submit.call(f);
    }
    function lost() {
      if (ended) return;
      if (home) open(home);
      else plain();
    }
    fetch((b && b.getAttribute("formaction")) || f.getAttribute("action") || location.href, {
      method: "POST",
      body: d,
      credentials: "same-origin",
      cache: "no-store",
      headers: { accept: "application/x-ndjson" },
    })
      .then(function (r) {
        if ((r.headers.get("content-type") || "").indexOf("ndjson") < 0 || !r.body) {
          return r.redirected
            ? open(r.url)
            : r.text().then(function () {
                open(location.href);
              });
        }
        var rd = r.body.getReader(),
          dec = new TextDecoder(),
          s = "";
        return (function next() {
          return rd.read().then(function (x) {
            s += dec.decode(x.value || new Uint8Array(), { stream: !x.done });
            var a = s.split("\\n");
            s = a.pop();
            a.forEach(function (q) {
              if (q) news(JSON.parse(q));
            });
            if (x.done) lost();
            else return next();
          });
        })();
      })
      .catch(lost);
  });
})();
`;

// Phone tabs shrink to icons while scrolling down and come back on the way up (or near the top). Not on the coach
// chat, where the message box sits right above the tabs.
const TABS_JS = `
(function () {
  if (document.querySelector(".composer")) return;
  var d = document.documentElement,
    y = 0;
  addEventListener(
    "scroll",
    function () {
      var n = Math.max(0, Math.min(scrollY, d.scrollHeight - innerHeight));
      if (n < 40 || n < y - 6) d.classList.remove("tabs-min");
      else if (n > y + 6) d.classList.add("tabs-min");
      else return;
      y = n;
    },
    { passive: true },
  );
})();
`;

// iOS 26 can keep its idea of the screen from while the keyboard was open (WebKit bugs 297779 and 300523):
// - visualViewport.offsetTop stays above 0: everything fixed sits too high, the header off the top. With nobody typing
//   and no zoom, a 1 px scroll there and back asks Safari to line up again, and until it does the bars are moved down by
//   the difference (html.vv-off in shell.css).
// - the screen's height stays short by the keyboard: whatever hangs from the bottom edge floats mid-screen. So in the
//   home screen app the tabs and the More sheet are placed from the top (html.vv-app), with the full height: the
//   tallest seen since the app was opened (kept over page changes, as the bug is), once it's short by over 100 px.
const VIEW_JS = `
(function () {
  var v = window.visualViewport,
    d = document.documentElement,
    t = 0,
    tried = 0,
    full = 0,
    wide = 0,
    gap = 0;
  if (!v) return;
  function typing() {
    var a = document.activeElement;
    return (
      !!a &&
      (a.isContentEditable ||
        a.tagName === "TEXTAREA" ||
        (a.tagName === "INPUT" && !/^(range|checkbox|radio|button|submit|file|color|hidden)$/.test(a.type)))
    );
  }
  function size() {
    var h = d.clientHeight;
    gap = 0;
    if (!navigator.standalone) return;
    var w = d.clientWidth,
      k = "wn-full-" + w;
    h = Math.max(h, innerHeight);
    if (w !== wide) {
      wide = w;
      full = 0;
      try {
        full = +sessionStorage.getItem(k) || 0;
      } catch (e) {}
    }
    if (h > full && h <= Math.max(screen.width, screen.height)) {
      full = h;
      try {
        sessionStorage.setItem(k, h);
      } catch (e) {}
    }
    if (full - h > 100) h = full;
    gap = h - d.clientHeight;
    d.style.setProperty("--scr", h + "px");
    d.classList.add("vv-app");
  }
  function fix() {
    size();
    var o = v.offsetTop,
      off = o > 1 && Math.abs(v.scale - 1) < 0.01 && !typing();
    d.classList.toggle("vv-off", off);
    if (!off) {
      tried = 0;
      return;
    }
    d.style.setProperty("--vv-top", o + "px");
    d.style.setProperty("--vv-end", o + gap + "px");
    if (!tried) {
      tried = 1;
      var n = scrollY > 0 ? -1 : 1;
      scrollBy({ top: n, behavior: "instant" });
      requestAnimationFrame(function () {
        scrollBy({ top: -n, behavior: "instant" });
      });
    }
  }
  function soon() {
    clearTimeout(t);
    t = setTimeout(fix, 150);
  }
  function now() {
    if (d.classList.contains("vv-off")) fix();
    soon();
  }
  size();
  v.addEventListener("resize", now);
  v.addEventListener("scroll", now);
  addEventListener("scroll", now, { passive: true });
  ["resize", "pageshow", "focusin", "focusout"].forEach(function (e) {
    addEventListener(e, now);
  });
  document.addEventListener("visibilitychange", now);
})();
`;

// The top of the green in welcome.css, for the phone's status bar.
const WELCOME_GREEN = "#1f7a5a";

interface PageOpts {
  active?: string | null;
  status?: number;
  headers?: Record<string, string>;
  /** The green welcome pages (welcomepage.tsx): full width, with their own top instead of the header. */
  welcome?: boolean;
  /** Today: may offer to save Watts Next as an app (installpop.tsx). */
  install?: boolean;
}

const Drawing = ({ children }: { children: Child }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.9"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    {children}
  </svg>
);
const Icon = ({ p }: { p: string }) => <Drawing>{ICONS[p]}</Drawing>;
const MoreIcon = () => (
  <Drawing>
    <circle cx="5" cy="12" r="1.6" />
    <circle cx="12" cy="12" r="1.6" />
    <circle cx="19" cy="12" r="1.6" />
  </Drawing>
);
function NavLink({ base, p, active, cls = "" }: { base: string; p: string; active: string; cls?: string }) {
  const on = p === active;
  return (
    <a
      href={`${base}${p || "/"}`}
      class={`${cls}${on ? " on" : ""}`.trim() || undefined}
      {...(on ? { "aria-current": "page" } : {})}
    >
      <Icon p={p} />
      <span>{NAME[p]}</span>
    </a>
  );
}
/** The side nav's links as HTML, with the markers the router looks for. */
export function sideHtml(base: string, active: string, hasPlan = true) {
  const links = SIDE.map(([sec, ps]) => (
    <>
      <div class="sn-sec">{sec}</div>
      {ps
        .filter((p) => hasPlan || p !== "/plan")
        .map((p) => (
          <NavLink base={base} p={p} active={shownActive(active, hasPlan)} />
        ))}
    </>
  ));
  return SIDE_START + render(<>{links}</>) + SIDE_END;
}
function SideNav({ base, active }: { base: string; active: string }) {
  return (
    <aside class="snav" aria-label="Main">
      <a class="brand" href={`${base}/`}>
        <i></i>Watts Next
      </a>
      <Raw html={sideHtml(base, active)} />
      <Raw html={NEXT_SLOT} />
      <div class="sn-foot">
        <NavLink base={base} p="/settings" active={active} />
      </div>
    </aside>
  );
}
// Phone tabs: the rider's four (the middle one raised), then More. More lights up on a page that has no tab of its own.
function Tabs({ base, active, tabs, hasPlan }: { base: string; active: string; tabs: string[]; hasPlan: boolean }) {
  const rest = moreTabs(tabs, hasPlan);
  const moreOn = !tabs.includes(active);
  return (
    <>
      <nav class="tabs" aria-label="Main" data-active={active}>
        {tabs.map((p, i) => (
          <NavLink base={base} p={p} active={active} cls={i === 2 ? "mid" : ""} />
        ))}
        <button type="button" class={`tab${moreOn ? " on" : ""}`} popovertarget="more-sheet" aria-label="More">
          <MoreIcon />
          <span>More</span>
        </button>
      </nav>
      <div id="more-sheet" popover class="sheet" aria-label="More">
        <div class="sheet-grab" aria-hidden="true"></div>
        <div class="sheet-list">
          {rest.map((p) => (
            <a
              href={`${base}${p || "/"}`}
              class={p === active ? "on" : undefined}
              {...(p === active ? { "aria-current": "page" } : {})}
            >
              <Icon p={p} />
              <span>{NAME[p]}</span>
              <i aria-hidden="true">›</i>
            </a>
          ))}
        </div>
        <a class="sheet-edit" href={`${base}/settings#tabs`}>
          Change your tabs
        </a>
      </div>
    </>
  );
}
/** The phone tabs as HTML, with the markers the router looks for. */
export const tabsHtml = (base: string, active: string, tabs: string[] = DEFAULT_TABS, hasPlan = true) =>
  TABS_START +
  render(<Tabs base={base} active={shownActive(active, hasPlan)} tabs={shownTabs(tabs, hasPlan)} hasPlan={hasPlan} />) +
  TABS_END;
/** A small copy of the tab bar, for the Phone tabs card in Settings. */
export function TabsPreview({ tabs }: { tabs: string[] }) {
  return (
    <div class="tabprev" aria-hidden="true">
      {tabs.map((p, i) => (
        <span class={i === 2 ? "mid" : undefined}>
          <Icon p={p} />
          <span>{NAME[p]}</span>
        </span>
      ))}
      <span>
        <MoreIcon />
        <span>More</span>
      </span>
    </div>
  );
}
/** The side nav's "Next ride" card: the next planned session from today on. */
export function NextRide({
  base,
  sport,
  href,
  label,
  when,
  name,
  sub,
}: {
  base: string;
  sport: SportSign;
  href: string;
  label: string;
  when: string;
  name: string;
  sub: string;
}) {
  return (
    <a class="sn-next" href={base + href}>
      <span class="nx-k">{label}</span>
      <span class="nx-t">{when}</span>
      <span class="nx-n">
        <SportIcon s={sport} quiet />
        {name}
      </span>
      {sub ? <span class="nx-s">{sub}</span> : null}
    </a>
  );
}

// The page shell: head (PWA tags, all CSS), header with navigation, the page, and the shared scripts.
// inner: JSX, or an HTML string from a page still built the old way.
export function wattsPage(
  base: string,
  title: string,
  inner: Child,
  { active = null, status = 200, headers = {}, welcome = false, install = false }: PageOpts = {},
) {
  const body = html(inner);
  const page = (
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no" />
        <meta name="robots" content="noindex" />
        <title>{title} · Watts Next</title>
        <HeadTags base={base} theme={welcome ? WELCOME_GREEN : undefined} home={welcome} />
        <style dangerouslySetInnerHTML={{ __html: TAILWIND_CSS }} />
      </head>
      <body class={welcome ? "welcome" : active == null ? undefined : "has-nav"}>
        {active == null ? null : <SideNav base={base} active={active} />}
        {welcome ? null : (
          <header class="top">
            <div class="bar-in">
              <a class="brand" href={`${base}/`}>
                <i></i>Watts Next
              </a>
            </div>
          </header>
        )}
        <main>
          <Raw html={body} />
        </main>
        {active == null ? null : <Raw html={tabsHtml(base, active)} />}
        {active == null ? null : <script dangerouslySetInnerHTML={{ __html: SHEET_JS }} />}
        {install ? <InstallPop base={base} /> : null}
        {body.includes('popovertarget="tss-pop"') ? <TssPop /> : null}
        <script dangerouslySetInnerHTML={{ __html: BUSY_JS }} />
        {body.includes("<details") ? <script dangerouslySetInnerHTML={{ __html: UP_JS }} /> : null}
        {active == null ? null : <script dangerouslySetInnerHTML={{ __html: TABS_JS }} />}
        {active == null ? null : <script dangerouslySetInnerHTML={{ __html: VIEW_JS }} />}
        {active == null ? null : <script dangerouslySetInnerHTML={{ __html: PAGES_JS }} />}
        {active == null ? null : <script src={skelSrc(base)} defer />}
        {/data-st(ill|age)=/.test(body) ? <Raw html={FIGURE_SLOT} /> : null}
        {/data-st(ill|age)=/.test(body) ? <script src={figureSrc(base)} defer /> : null}
        {body.includes('class="hov"') ? <script dangerouslySetInnerHTML={{ __html: HOVER_JS }} /> : null}
        {body.includes('class="w-film"') ? <script dangerouslySetInnerHTML={{ __html: FILM_JS }} /> : null}
        {body.includes('class="ring ') ? <script dangerouslySetInnerHTML={{ __html: RING_JS }} /> : null}
      </body>
    </html>
  );
  return new Response("<!doctype html>" + render(page), {
    status,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "x-frame-options": "DENY",
      ...headers,
    },
  });
}
