// "Save as an app" popup on Today, for riders who have Watts Next open in a browser.
//
// Chrome, Edge and Samsung Internet say when the page can be installed (beforeinstallprompt): the button then opens the
// browser's own question. iPhones and iPads have nothing like it, a page can only say where to tap, so there the popup
// shows the steps. Browsers with neither (Firefox, Safari on a Mac, a page opened inside Facebook or Instagram) get no popup.
//
// Never in the app itself. "Not now" keeps it away for 30 days, and after the third time for good, like saving the app
// or "Done" does. That is kept on this device only (localStorage "wn-install"), because the app is per device too.
// It needs the manifest link in the page's head: the portfolio demo leaves that out, so it has no popup.

import { ICON_V } from "./pwa.js";

const SHARE = (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.9"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path d="M12 15V3M8 6.5L12 3l4 3.5M8 10H6v11h12V10h-2" />
  </svg>
);

export function InstallPop({ base }: { base: string }) {
  return (
    <>
      <div id="install-pop" popover class="sheet inst" role="dialog" aria-labelledby="inst-h" tabindex={-1}>
        <div class="inst-top">
          <img src={`${base}/icon-192.png${ICON_V}`} alt="" width="52" height="52" loading="lazy" />
          <div>
            <h2 id="inst-h">Save Watts Next as an app</h2>
            <p class="inst-touch">
              Open it from your home screen, full screen, and let your coach send you notifications.
            </p>
            <p class="inst-desk">Open it from your desktop, in its own window.</p>
          </div>
        </div>
        <ol class="inst-ios">
          <li class="inst-dots">
            <span>
              Tap <b>•••</b> next to the address, then <b>Share</b> {SHARE}
            </span>
          </li>
          <li class="inst-share">
            <span>
              Tap <b>Share</b> {SHARE} in your browser's bar or menu
            </span>
          </li>
          <li>
            <span>
              Scroll down and tap <b>Add to Home Screen</b>
            </span>
          </li>
          <li>
            <span>
              Tap <b>Add</b>, open Watts Next from there and sign in once
            </span>
          </li>
        </ol>
        <div class="inst-go">
          <button type="button" id="inst-yes">
            Save as an app
          </button>
          <button type="button" class="ghost" id="inst-no">
            Not now
          </button>
        </div>
      </div>
      <script dangerouslySetInnerHTML={{ __html: INSTALL_JS }} />
    </>
  );
}

// The browser's event can come late: Chrome waits until you've spent some time on the site. A popup in the middle of
// reading is a nuisance, so after 8 seconds it waits for the next visit, where the event comes at once.
const INSTALL_JS = `
(function () {
  var s = document.getElementById("install-pop"),
    K = "wn-install",
    DAY = 864e5,
    t0 = Date.now(),
    ask = null,
    kept = 0,
    n = navigator,
    ua = n.userAgent;
  if (
    !s ||
    !s.showPopover ||
    !document.querySelector("link[rel=manifest]") ||
    n.standalone ||
    matchMedia("(display-mode: standalone)").matches
  )
    return;
  function read() {
    try {
      return JSON.parse(localStorage.getItem(K)) || {};
    } catch (e) {
      return {};
    }
  }
  function save(x) {
    kept = 1;
    try {
      localStorage.setItem(K, JSON.stringify(x));
    } catch (e) {}
  }
  function done() {
    save({ done: 1 });
  }
  function later() {
    var c = (read().no || 0) + 1;
    save(c > 2 ? { done: 1 } : { no: c, until: Date.now() + 30 * DAY });
  }
  function quiet() {
    var r = read();
    return r.done || r.until > Date.now();
  }
  function shut() {
    if (s.matches(":popover-open")) s.hidePopover();
  }
  function show() {
    if (kept || quiet() || s.matches(":popover-open")) return;
    var a = document.activeElement;
    if (
      document.hidden ||
      (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) ||
      document.querySelector(".busy,.skel-go,[popover]:popover-open")
    )
      return setTimeout(show, 2000);
    s.showPopover();
    s.focus({ preventScroll: true });
  }
  function soon() {
    if (document.readyState === "complete") setTimeout(show, 1200);
    else
      addEventListener("load", function () {
        setTimeout(show, 1200);
      });
  }
  s.addEventListener("toggle", function (e) {
    if (e.newState === "closed" && !kept) later();
  });
  document.getElementById("inst-no").onclick = shut;
  document.getElementById("inst-yes").onclick = function () {
    if (!ask) {
      done();
      return shut();
    }
    var p = ask;
    ask = null;
    kept = 1;
    shut();
    p.prompt();
    p.userChoice.then(function (c) {
      c.outcome === "accepted" ? done() : later();
    });
  };
  addEventListener("appinstalled", function () {
    done();
    shut();
  });
  var ipad = n.platform === "MacIntel" && n.maxTouchPoints > 1;
  if (/iPhone|iPod|iPad/.test(ua) || ipad) {
    if (!/Safari\\//.test(ua)) return;
    var v = /Version\\/(\\d+)/.exec(ua);
    s.classList.add("ios");
    if (v && +v[1] >= 26 && /iPhone|iPod/.test(ua)) s.classList.add("dots");
    document.getElementById("inst-yes").textContent = "Done";
    return soon();
  }
  addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    ask = e;
    if (Date.now() - t0 < 8000) soon();
  });
})();
`;
