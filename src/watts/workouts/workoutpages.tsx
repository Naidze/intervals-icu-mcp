// The workout library (/workouts) and one workout (/workouts/<id>), as JSX with Tailwind.

import { dayLabel } from "../days.js";
import { SportIcon } from "./sporticon.js";
import { DATE_RE, addDays } from "../../util.js";
import { PowerGraph, longDur, summaryLine } from "./graph.js";
import type { Child } from "../../jsx.js";
import { wattsPage } from "../ui/layout.js";
import { TssTip } from "../ui/cards.js";
import { fuelFor } from "./fuel.js";
import { Hero, HeroStats, WorkoutFolds } from "../ui/pageparts.js";
import { fmtPace, paceAt, sportOf, unitsFor, unitsOf } from "./sport.js";
import { aboutFor, categoriesFor, flatten, libraryFor } from "./workouts.js";
import type { Plan, Workout } from "../../types.js";

interface PageCtx {
  base: string;
  url: URL;
  owner: unknown;
  athlete?: { timezone?: string } | null;
  ftp: number | null;
  thr?: any;
}

/** "Pick your account first" note for a rider who hasn't picked an Intervals.icu account yet. */
export const NeedOwner = ({ base }: { base: string }) => (
  <div class="flash">
    Pick which Intervals.icu account to train with in <a href={`${base}/settings`}>Settings</a>.
  </div>
);

export const LENGTHS: [string, string, number, number][] = [
  ["short", "Under 50 min", 0, 50],
  ["medium", "50-75 min", 50, 76],
  ["long", "75-120 min", 76, 121],
  ["xl", "Over 2 h", 121, 1e9],
];

// Each type's dot has the colour of the zone its hard part is in, like the graphs below. No dot for tests.
export const CAT_ZONE: Record<string, number> = {
  recovery: 1,
  endurance: 2,
  tempo: 3,
  sweetspot: 3,
  threshold: 4,
  vo2max: 5,
  anaerobic: 6,
  sprint: 7,
  openers: 5,
  walkrun: 1,
  easy: 2,
  long: 2,
  steady: 3,
  race: 4,
  hills: 5,
  speed: 6,
};

// A filter link. data-chip: the search script keeps ?q= in its address.
export const Pick = ({ href, on, zone, children }: { href: string; on: boolean; zone?: number; children: Child }) => (
  <a href={href} data-chip="" style={zone ? `--dot:var(--z${zone})` : undefined} aria-current={on ? "page" : undefined}>
    {children}
  </a>
);

// Search text: lower case, "×" typed as "x", accents and punctuation dropped, so "2x20" finds "Tempo 2×20".
export const fold = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/×/g, "x")
    .replace(/[^a-z0-9%.\- ]+/g, " ");
export const words = (t: string) => fold(t).split(/\s+/).filter(Boolean);
// What a card can be found by: its name, its type and what it's about.
export const haystack = (w: any, cats: { id: string; name: string }[]) =>
  fold(`${w.name} ${cats.find((c) => c.id === w.cat)?.name || ""} ${w.about || ""}`);
// A card matches when every word typed is somewhere in its text.
export const matches = (hay: string, ws: string[]) => ws.every((x) => hay.includes(x));

// Filters the cards as the rider types (after a short pause), keeps ?q= in the address and the chip links, no reload.
export const searchJs = (unit: string) => `
(function () {
  var f = document.getElementById("wkq");
  if (!f) return;
  var i = f.querySelector("input[name=q]"),
    x = f.querySelector(".wkx"),
    t;
  function fold(s) {
    return s
      .normalize("NFD")
      .replace(/[\\u0300-\\u036f]/g, "")
      .toLowerCase()
      .replace(/\\u00d7/g, "x")
      .replace(/[^a-z0-9%.\\- ]+/g, " ");
  }
  function run() {
    var v = i.value.trim(),
      ws = fold(v).split(/\\s+/).filter(Boolean),
      k = 0,
      n = document.getElementById("wkn"),
      e = document.getElementById("wke");
    document.querySelectorAll("a.wk[data-q]").forEach(function (c) {
      var h = c.getAttribute("data-q"),
        ok = ws.every(function (w) {
          return h.indexOf(w) >= 0;
        });
      c.hidden = !ok;
      if (ok) k++;
    });
    n.textContent = k + " ${unit}" + (k === 1 ? "" : "s");
    e.hidden = k > 0;
    e.textContent = v ? "Nothing matches “" + v + "”." : "Nothing matches. Try another filter.";
    x.hidden = !v;
    var u = new URL(location.href);
    v ? u.searchParams.set("q", v) : u.searchParams.delete("q");
    history.replaceState(null, "", u);
    document.querySelectorAll("a[data-chip]").forEach(function (a) {
      var h = new URL(a.href);
      v ? h.searchParams.set("q", v) : h.searchParams.delete("q");
      a.href = h.pathname + h.search;
    });
  }
  i.addEventListener("input", function () {
    clearTimeout(t);
    t = setTimeout(run, 200);
  });
  document.addEventListener("wn-list", run);
  f.addEventListener("submit", function (ev) {
    ev.preventDefault();
    clearTimeout(t);
    run();
    i.blur();
  });
  x.addEventListener("click", function () {
    i.value = "";
    run();
    i.focus();
  });
})();
`;

// Library layout the rider picked: list (1 column on a phone), grid (2) or small grid (3). Kept in this browser only.
const VIEWS: [string, string, Child][] = [
  [
    "list",
    "List",
    <>
      <rect x="4" y="4.5" width="16" height="6" rx="1.5" />
      <rect x="4" y="13.5" width="16" height="6" rx="1.5" />
    </>,
  ],
  [
    "grid",
    "Grid",
    <>
      <rect x="4" y="4" width="7" height="7" rx="1.5" />
      <rect x="13" y="4" width="7" height="7" rx="1.5" />
      <rect x="4" y="13" width="7" height="7" rx="1.5" />
      <rect x="13" y="13" width="7" height="7" rx="1.5" />
    </>,
  ],
  [
    "dense",
    "Small grid",
    <>{[4, 10, 16].flatMap((y) => [4, 10, 16].map((x) => <rect x={x} y={y} width="4.4" height="4.4" rx="1" />))}</>,
  ],
];
export const ViewToggle = () => (
  <div class="wkview" role="group" aria-label="Layout">
    {VIEWS.map(([id, label, icon]) => (
      <button
        type="button"
        data-view={id}
        aria-label={label}
        title={label}
        aria-pressed={id === "list" ? "true" : "false"}
      >
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          {icon}
        </svg>
      </button>
    ))}
  </div>
);
// Set before the cards paint, so a saved grid doesn't flash as a list first.
export const VIEW_EARLY_JS = `
try {
  var v = localStorage.getItem("wn-libview");
  if (v === "grid" || v === "dense") document.getElementById("wkgrid").setAttribute("data-view", v);
} catch (e) {}
`;
export const VIEW_JS = `
(function () {
  var g = document.getElementById("wkgrid"),
    bs = [].slice.call(document.querySelectorAll(".wkview button"));
  if (!g) return;
  function set(v) {
    g.setAttribute("data-view", v);
    bs.forEach(function (b) {
      b.setAttribute("aria-pressed", b.getAttribute("data-view") === v ? "true" : "false");
    });
  }
  set(g.getAttribute("data-view"));
  bs.forEach(function (b) {
    b.addEventListener("click", function () {
      var v = b.getAttribute("data-view");
      set(v);
      try {
        localStorage.setItem("wn-libview", v);
      } catch (e) {}
    });
  });
})();
`;

// The types scroll sideways on a phone: start with the picked one in view.
export const CATS_JS = `
(function () {
  var c = document.getElementById("wkcats"),
    a = c.querySelector("[aria-current]");
  if (a) c.scrollLeft = a.offsetLeft - (c.clientWidth - a.offsetWidth) / 2;
})();
`;
// Another type or length changes the list in place: the page is fetched and its list, count and links put into this one,
// so nothing flashes. With the types stuck to the top it goes to the new list's start, right below them; else it stays as
// far down as it was (a short list gets room under it, or it couldn't). "wn-list" tells the other scripts there's a new
// list. If the page can't be fetched, or isn't the list (signed out), the link opens the plain way.
export const SWAP_JS = `
(function () {
  var c = document.getElementById("wkcats"),
    g = document.getElementById("wkgrid"),
    got = {},
    k = 0;
  if (!c || !g || !window.DOMParser) return;
  function one(d, q) {
    return d.querySelector(q);
  }
  function chips(d) {
    return [].slice.call(d.querySelectorAll("#wkcats a"));
  }
  function stuckAt() {
    c.style.position = "static";
    var y = c.getBoundingClientRect().top + scrollY;
    c.style.position = "";
    return Math.ceil(y - parseFloat(getComputedStyle(c).top));
  }
  function get(u) {
    return (
      got[u] ||
      (got[u] = fetch(u, { credentials: "same-origin" })
        .then(function (r) {
          if (!r.ok || r.redirected) throw 0;
          return r.text();
        })
        .catch(function (e) {
          delete got[u];
          throw e;
        }))
    );
  }
  function mark(a) {
    chips(document).forEach(function (x) {
      x === a ? x.setAttribute("aria-current", "page") : x.removeAttribute("aria-current");
    });
    c.scrollTo({
      left: a.offsetLeft - (c.clientWidth - a.offsetWidth) / 2,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  }
  function put(t, u) {
    var d = new DOMParser().parseFromString(t, "text/html"),
      ng = one(d, "#wkgrid"),
      nc = chips(d),
      oc = chips(document);
    if (!ng || nc.length !== oc.length) throw 0;
    var y = scrollY,
      at = stuckAt(),
      stuck = y >= at,
      m = one(document, ".wkfind .wklen"),
      nm = one(d, ".wkfind .wklen"),
      b = one(document, ".wkblurb"),
      nb = one(d, ".wkblurb"),
      bar = one(document, ".wkbar"),
      back = one(document, ".kitmenu input[name=back]"),
      nback = one(d, ".kitmenu input[name=back]"),
      now;
    oc.forEach(function (x, i) {
      x.href = nc[i].href;
      if (nc[i].hasAttribute("aria-current")) now = x;
    });
    if (now && !now.hasAttribute("aria-current")) mark(now);
    if (m && nm) {
      var foc = m.contains(document.activeElement);
      m.replaceWith(nm);
      if (foc) one(nm, "summary").focus({ preventScroll: true });
    } else if (m) m.remove();
    else if (nm) one(document, ".wkfind").append(nm);
    if (b) b.remove();
    if (nb) bar.before(nb);
    one(bar, ".note").innerHTML = one(d, ".wkbar .note").innerHTML;
    if (back && nback) back.value = nback.value;
    g.replaceChildren.apply(g, [].slice.call(ng.childNodes));
    history.replaceState(null, "", u);
    document.dispatchEvent(new Event("wn-list"));
    document.dispatchEvent(new Event("wn:stills"));
    g.style.paddingBottom = "";
    var to = stuck ? at : Math.min(y, at),
      room = to + innerHeight - g.getBoundingClientRect().bottom - scrollY;
    if (to > 0 && room > 0) g.style.paddingBottom = Math.ceil(room) + "px";
    scrollTo({ top: to, behavior: "instant" });
  }
  function chip(e) {
    var a = e.target.closest && e.target.closest("a[data-chip]");
    return a && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && !e.button ? a : null;
  }
  document.addEventListener(
    "pointerdown",
    function (e) {
      var a = chip(e);
      if (a && e.pointerType !== "touch") get(a.href).catch(function () {});
    },
    { passive: true },
  );
  document.addEventListener("click", function (e) {
    var a = chip(e);
    if (!a || e.defaultPrevented) return;
    e.preventDefault();
    var u = a.href,
      n = ++k;
    if (c.contains(a)) mark(a);
    else a.closest("details").open = false;
    g.classList.add("wait");
    get(u)
      .then(function (t) {
        if (n !== k) return;
        put(t, u);
        g.classList.remove("wait");
      })
      .catch(function () {
        if (n === k) location.href = u;
      });
  });
  addEventListener("pageshow", function (e) {
    if (e.persisted) g.classList.remove("wait");
  });
})();
`;
// The length and equipment menus close on a tap outside it or Escape.
export const LEN_JS = `
(function () {
  function open() {
    return document.querySelectorAll("details.wklen[open]");
  }
  document.addEventListener("click", function (e) {
    open().forEach(function (m) {
      if (!m.contains(e.target)) m.open = false;
    });
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape")
      open().forEach(function (m) {
        m.open = false;
        m.querySelector("summary").focus();
      });
  });
})();
`;

// The back link of a workout, session or exercise returns to its list as it was left (filter, length, search), not to
// the item's own type. Each list notes its address in this tab; the item's page points its back link there. Without a
// note (opened from Today, say) the link keeps going to the item's type.
// (The path stands apart in the key: the portfolio demo, on the same domain, swaps it for its own.)
const listKey = (base: string, list: string) => `"wn-list:"+${JSON.stringify(base)}+${JSON.stringify(":" + list)}`;
/** Goes on a list page, after the filters. `all`: the back link's text when no type is picked. */
export const listNoteJs = (base: string, list: string, all: string) => `
(function () {
  var n;
  function name() {
    var a = document.querySelector("#wkcats [aria-current]");
    n = a && a !== a.parentNode.firstElementChild ? a.textContent : ${JSON.stringify(all)};
  }
  function note() {
    try {
      sessionStorage.setItem(${listKey(base, list)}, JSON.stringify({ u: location.pathname + location.search, n: n }));
    } catch (e) {}
  }
  name();
  note();
  document.addEventListener("click", note, true);
  document.addEventListener("wn-list", function () {
    name();
    note();
  });
})();
`;
/** "← Core": back to the list, `href` and `name` being the item's own type. A day being picked for only stays if this page has it too. */
export const ListBack = ({ base, list, href, name }: { base: string; list: string; href: string; name: string }) => (
  <>
    <a class="back" id="lback" href={href}>
      ← {name}
    </a>
    <script
      dangerouslySetInnerHTML={{
        __html: `
(function () {
  try {
    var o = JSON.parse(sessionStorage.getItem(${listKey(base, list)}) || "null"),
      a = document.getElementById("lback");
    if (!o) return;
    var u = new URL(o.u, location.origin),
      d = u.searchParams.get("for");
    if (d && d !== new URLSearchParams(location.search).get("for")) u.searchParams.delete("for");
    a.href = u.pathname + u.search;
    a.textContent = "← " + o.n;
  } catch (e) {}
})();
`,
      }}
    />
  </>
);

/** Cycling, Running, Strength or Mobility: which library is on screen. */
export const SportSwitch = ({
  base,
  on,
  forDay,
}: {
  base: string;
  on: "ride" | "run" | "strength" | "mobility";
  forDay: string;
}) => (
  <nav class="wksport" aria-label="Library">
    {(
      [
        ["ride", "Cycling"],
        ["run", "Running"],
        ["strength", "Strength"],
        ["mobility", "Mobility"],
      ] as const
    ).map(([id, name]) => {
      const q = new URLSearchParams([
        ...(id === "ride" ? [] : [["s", id]]),
        ...(forDay ? [["for", forDay]] : []),
      ]).toString();
      return (
        <a href={`${base}/workouts${q ? "?" + q : ""}`} aria-current={id === on ? "page" : undefined}>
          <SportIcon s={id} quiet />
          {name}
        </a>
      );
    })}
  </nav>
);
/** The search box over a library; the hidden fields keep the other filters. */
export const SearchBox = ({
  action,
  placeholder,
  value,
  keep,
}: {
  action: string;
  placeholder: string;
  value: string;
  keep: Record<string, string>;
}) => (
  <form id="wkq" method="get" action={action} role="search" class="relative m-0 flex-1 min-w-0">
    {Object.entries(keep).map(([k, v]) => (v ? <input type="hidden" name={k} value={v} /> : null))}
    <svg
      class="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted pointer-events-none"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2.2"
      stroke-linecap="round"
      aria-hidden="true"
    >
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
    <input
      type="search"
      name="q"
      value={value}
      placeholder={placeholder}
      aria-label={placeholder}
      autocomplete="off"
      enterkeyhint="search"
      class="!py-2 !pl-9 !pr-9 !rounded-full !bg-card [&::-webkit-search-cancel-button]:appearance-none"
    />
    <button
      type="button"
      class="wkx absolute right-1.5 top-1/2 -translate-y-1/2 !p-0 w-7 h-7 !rounded-full !bg-transparent !text-muted text-[18px] leading-none hover:!text-ink"
      aria-label="Clear search"
      hidden={!value}
    >
      ×
    </button>
  </form>
);

/** What the workouts of a library are said in. */
export const unitText = (sport: string, thr: any) =>
  sport === "ride"
    ? thr?.rideBy === "hr"
      ? "by heart rate; short sprints and bursts by feel"
      : "power in % of FTP"
    : thr?.pace
      ? `threshold ${fmtPace(paceAt(100, thr.pace))}/km`
      : "pace in % of threshold";

export function libraryPage({ base, url, owner, ftp, thr = ftp }: PageCtx) {
  const U = unitsOf(thr);
  const sport = url.searchParams.get("s") === "run" ? "run" : "ride";
  const cats = categoriesFor(sport);
  const c = url.searchParams.get("c") || "";
  const cat = cats.find((x) => x.id === c);
  const len = LENGTHS.find((x) => x[0] === url.searchParams.get("d"));
  const forDay = DATE_RE.test(url.searchParams.get("for") || "") ? url.searchParams.get("for") : "";
  const lib = libraryFor(sport);
  const list: { w: any; hay: string }[] = lib
    .filter((w: any) => (!cat || w.cat === cat.id) && (!len || (w.duration / 60 >= len[2] && w.duration / 60 < len[3])))
    .sort((a: any, b: any) => (cat ? a.level - b.level || a.duration - b.duration : 0))
    .map((w: any) => ({ w, hay: haystack(w, cats) }));
  // Every card for the picked chips is sent; the ones that don't match the search are hidden, so typing can bring them back without a reload.
  const search = (url.searchParams.get("q") || "").trim().slice(0, 60);
  const ws = words(search);
  const shown = list.filter((x: { hay: string }) => matches(x.hay, ws)).length;
  const q = (cc?: string, dd?: string) => {
    const p = new URLSearchParams();
    if (sport === "run") p.set("s", "run");
    if (cc) p.set("c", cc);
    if (dd) p.set("d", dd);
    if (forDay) p.set("for", forDay);
    if (search) p.set("q", search);
    const t = p.toString();
    return `${base}/workouts${t ? "?" + t : ""}`;
  };
  const unit = unitText(sport, thr);
  return wattsPage(
    base,
    "Workouts",
    <>
      {owner ? null : <NeedOwner base={base} />}
      <div class="wkhead">
        <h1>Workouts</h1>
        <SportSwitch base={base} on={sport} forDay={forDay || ""} />
      </div>
      {sport === "run" && !thr?.pace ? (
        <div class="flash">
          Paces show once Watts Next knows your threshold pace. Set it in Intervals.icu (Settings, Run) or{" "}
          <a href={`${base}/settings#pace`}>in Watts Next settings</a>.
        </div>
      ) : null}
      {forDay ? <div class="flash">Pick a workout for {dayLabel(forDay)}.</div> : null}
      <div class="wkfind">
        <SearchBox
          action={`${base}/workouts`}
          placeholder={sport === "run" ? "Search runs" : "Search workouts"}
          value={search}
          keep={{ s: sport === "run" ? "run" : "", c: cat?.id || "", d: len?.[0] || "", for: forDay || "" }}
        />
        <details class="wklen">
          <summary class={len ? "on" : ""}>{len ? len[1] : "Length"}</summary>
          <nav aria-label="Length">
            <Pick href={q(cat?.id, "")} on={!len}>
              Any length
            </Pick>
            {LENGTHS.map((x) => (
              <Pick href={q(cat?.id, x[0])} on={len === x}>
                {x[1]}
              </Pick>
            ))}
          </nav>
        </details>
      </div>
      <nav class="wkcats" id="wkcats" aria-label="Type">
        <Pick href={q("", len?.[0])} on={!cat}>
          All
        </Pick>
        {cats.map((x) => (
          <Pick href={q(x.id, len?.[0])} on={cat === x} zone={CAT_ZONE[x.id]}>
            {x.name}
          </Pick>
        ))}
      </nav>
      <script dangerouslySetInnerHTML={{ __html: CATS_JS }} />
      {cat ? (
        <p class="note wkblurb">
          {aboutFor({ sport, about: cat.blurb, aboutHr: (cat as any).blurbHr }, unitsFor(sport, thr))}
        </p>
      ) : null}
      <div class="wkbar">
        <p class="note">
          <span id="wkn">
            {shown} workout{shown === 1 ? "" : "s"}
          </span>{" "}
          · {unit}
        </p>
        <ViewToggle />
      </div>
      <div class="wkgrid" id="wkgrid" data-view="list">
        <script dangerouslySetInnerHTML={{ __html: VIEW_EARLY_JS }} />
        {list.map(({ w, hay }: { w: any; hay: string }) => (
          <a
            data-q={hay}
            hidden={!matches(hay, ws)}
            class="wk block no-underline bg-card border border-solid border-line rounded-[14px] transition-[border-color] duration-150 hover:border-accent"
            href={`${base}/workouts/${w.id}${forDay ? "?for=" + forDay : ""}`}
          >
            <h3>{w.name}</h3>
            <div class="wkmeta">
              {longDur(w.duration)} · {w.tss} TSS<span class="wklvl"> · level {w.level}</span>
            </div>
            <PowerGraph steps={w.steps} units={U(w)} compact />
          </a>
        ))}
        <p class="note" id="wke" hidden={shown > 0}>
          {search ? `Nothing matches \u201c${search}\u201d.` : "Nothing matches. Try another filter."}
        </p>
      </div>
      <script
        dangerouslySetInnerHTML={{
          __html:
            searchJs("workout") +
            SWAP_JS +
            VIEW_JS +
            LEN_JS +
            listNoteJs(base, sport, sport === "run" ? "All runs" : "All rides"),
        }}
      />
    </>,
    { active: "/workouts" },
  );
}

// How far a run comes to at the rider's threshold pace (m/s), in km with one decimal.
export const runKm = (w: Workout, speed: number) =>
  Math.round(
    flatten(w.steps).reduce(
      (m: number, x: any) => m + (x.d * speed * (x.p != null ? x.p : (x.from + x.to) / 2)) / 100,
      0,
    ) / 100,
  ) / 10;

const UseRow = ({ title, note, action, button }: { title: string; note: Child; action: string; button: string }) => (
  <div class="actrow">
    <span>
      <b>{title}</b>
      <small>{note}</small>
    </span>
    <button class="ghost small" type="submit" formaction={action}>
      {button}
    </button>
  </div>
);

export function workoutPage(
  { base, url, owner, ftp, thr = ftp }: PageCtx,
  w: Workout,
  today: string,
  msg = "",
  plan: Plan | null = null,
) {
  const U = unitsOf(thr);
  const sent = url.searchParams.get("sent");
  const sport = sportOf(w);
  const cat = categoriesFor(sport).find((c) => c.id === w.cat);
  const forDay = DATE_RE.test(url.searchParams.get("for") || "") ? url.searchParams.get("for") : today;
  const fuel = fuelFor(w);
  return wattsPage(
    base,
    w.name,
    <div class="tday">
      <ListBack
        base={base}
        list={sport}
        href={`${base}/workouts?${sport === "run" ? "s=run&" : ""}c=${w.cat}`}
        name={cat!.name}
      />
      {msg ? (
        <div class="flash err">{msg}</div>
      ) : sent && DATE_RE.test(sent) ? (
        <div class="flash ok">
          Added to your Intervals.icu calendar on {dayLabel(sent)}.{" "}
          <a href={`${base}/calendar?m=${sent.slice(0, 7)}`}>Open calendar</a>
        </div>
      ) : null}
      <Hero
        eyebrow={
          <>
            <SportIcon s={sport} />
            {`${cat!.name} · Level ${w.level} of 10`}
          </>
        }
        title={w.name}
      >
        <p class="lead">
          {summaryLine(w, U(w))}. {aboutFor(w, U(w))}
        </p>
      </Hero>
      <PowerGraph steps={w.steps} units={U(w)} hero="hw" />
      <HeroStats
        items={[
          [longDur(w.duration), "Duration"],
          sport === "run" && thr?.pace
            ? [`≈ ${runKm(w, thr.pace)} km`, "Distance"]
            : fuel?.per
              ? [fuel.per, "Carbs"]
              : null,
          [
            w.tss,
            <>
              TSS
              <TssTip />
            </>,
          ],
          [(w.if as number).toFixed(2), "Intensity"],
        ]}
      />
      <WorkoutFolds w={w} units={U(w)} about={false} />
      {plan || owner ? (
        // One date, then a row per action. The buttons post the same form to different places (formaction).
        <form method="post" action={plan ? `${base}/plan/put` : `${base}/workouts/${w.id}/send`}>
          <h2>Use this workout</h2>
          <input type="hidden" name="action" value="set" />
          <input type="hidden" name="workout" value={w.id} />
          <div class="actrow">
            <label for="d">Day</label>
            <input id="d" type="date" name="date" value={plan ? forDay! : today} min={addDays(today, -1)} required />
          </div>
          {plan ? (
            <UseRow
              title="Put on my plan"
              note={`Replaces that day's ${sport === "run" ? "workout" : "ride"} and updates your calendar.`}
              action={`${base}/plan/put`}
              button="Use"
            />
          ) : null}
          {owner ? (
            <UseRow
              title={plan ? "Only add to calendar" : "Add to calendar"}
              note="Goes to Intervals.icu, then on to Zwift, Garmin or Wahoo. Sending it again for the same day replaces it."
              action={`${base}/workouts/${w.id}/send`}
              button="Send"
            />
          ) : null}
        </form>
      ) : null}
      {owner ? null : <NeedOwner base={base} />}
    </div>,
    { active: "/workouts", status: msg ? 502 : 200 },
  );
}

export const workoutNotFound = (base: string) =>
  wattsPage(
    base,
    "Not found",
    <>
      <h1>Workout not found</h1>
      <p class="sub">
        <a href={`${base}/workouts`}>Back to workouts</a>
      </p>
    </>,
    { active: "/workouts", status: 404 },
  );
