// What every page handler gets, and the small things they share.

import { LIVE_ATTR } from "./pagecache.js";
import { type Plan } from "../types.js";
import { READY_CHECK_MS } from "./daily.js";
import { garminSnapshot, putSnapshot } from "./garminready.js";
import { withTimeout } from "./timeout.js";
import type { Env } from "../types.js";

/** One request of a signed-in rider. */
export interface Visit {
  request: any;
  env: Env;
  base: string;
  path: string;
  exec: any;
  url: URL;
  method: string;
  owner: any;
  athlete: any;
  ctx: any;
  today: string;
}

export const redirect = (to: string, headers = {}) =>
  new Response(null, { status: 303, headers: { location: to, ...headers } });

export const localDay = (tz: any, d = new Date()) => {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(
      d,
    );
  } catch {
    return d.toISOString().slice(0, 10);
  }
};

// What failed, for the owner (alerts.ts).
export const DAILY = "Updating a plan for today",
  MORNING = "The morning update of a plan";

// A page shown from the saved plan asks /rides/check for new rides after it loads, and reloads when one came in.
// With ?ready=1 (Today, the Readiness page) it also reads the latest Garmin / Intervals.icu data for today's
// readiness (no AI, at most every 5 min), and the page reloads when readiness changed.
// snap: the page shows Garmin's numbers (Readiness), so it reloads when any of those changed too.
// Never twice within a minute: a page read back from KV can lag behind what the check saved.
// A page still waiting for its first Garmin data (id="snap-wait") says so when the check brings none.
const RIDES_JS = (base: any, ready = false, snap = false) =>
  `
fetch("${base}/rides/check${ready ? "?ready=1" : ""}${snap ? (ready ? "&" : "?") + "snap=1" : ""}", { method: "POST", credentials: "same-origin", cache: "no-store" })
  .then(function (r) {
    return r.json();
  })
  .then(function (o) {
    if (!o.changed || document.querySelector(".busy,.skel-go")) return none();
    var k = "wn-reload:" + location.pathname,
      t = 0;
    try {
      t = +sessionStorage.getItem(k) || 0;
      sessionStorage.setItem(k, Date.now());
    } catch (e) {}
    if (Date.now() - t > 6e4) location.reload();
    else none();
  })
  .catch(none);
function none() {
  var w = document.getElementById("snap-wait");
  if (w) {
    w.className = "note";
    w.textContent = w.dataset.none;
  }
}
`;

export async function ridesCheck(res: any, base: any, ready = false, snap = false) {
  res = await res;
  const html = (await res.text()).replace(
    "</body>",
    `<script ${LIVE_ATTR}>${RIDES_JS(base, ready, snap)}</script></body>`,
  );
  return new Response(html, { status: res.status, headers: res.headers });
}

// Whether Garmin's numbers on the Readiness page need reading on their own: there are none for today yet, or they're
// over 5 minutes old and today has no readiness (whose own check, readyCheckDue, reads them too). The snapshot's own
// time isn't enough to go by: it is only saved when the numbers change (kvquiet.ts), so it often looks old.
export const snapDue = (plan: Plan | null, snap: any, today: string) =>
  !snap || (plan?.readiness?.date !== today && !(Date.now() - Date.parse(snap.at || "") < READY_CHECK_MS));

// The same for Intervals.icu's numbers, which a rider without a plan also gets the score from. With a plan, today's
// readiness brings them; until that is there they're read on their own.
export const icuDue = (plan: Plan | null, snap: any, icu: any, today: string) =>
  (!plan || (!snap && plan.readiness?.date !== today)) && !(Date.now() - Date.parse(icu?.at || "") < READY_CHECK_MS);

export async function readSnapshot(env: Env, owner: any, today: string) {
  const snap = await garminSnapshot(env, owner, today, (p, f) => withTimeout(p, 8000, "data").catch(() => f)).catch(
    () => null,
  );
  if (snap) await putSnapshot(env, today, snap).catch(() => null);
  return snap;
}
