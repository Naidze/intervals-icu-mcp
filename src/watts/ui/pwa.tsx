// Lets Watts Next be added to a phone's home screen as an app: web manifest, icons and a small service worker.
// These are served without sign-in (they hold nothing private). The service worker
// keeps copies of pages so a tap opens them at once (pagecache.ts), shows an "offline" page when there is no
// connection, and shows the coach's
// notifications (push.ts), which open their page when tapped.

import { WATTS_HOST } from "../../config.js";
import { render } from "../../jsx.js";
import { OFFLINE_CSS } from "../../styles/styles.gen.js";
import { SW_PAGES } from "../pagecache.js";
import { FIGURE_JS } from "../figure/figure.gen.js";
import { SKEL_JS } from "../skel/skel.gen.js";
import { ICON_180, ICON_192, ICON_512 } from "./icons.js";

// Icons are cached for a week, so a new drawing needs a new address: raise this when the icon changes.
export const ICON_V = "?v=2";
const BG = "#f4f5f2"; // matches the light page background in layout.js

// What a chat shows when a Watts Next link is shared: chat apps read the sign-in page, so this says nothing about the
// rider. The picture needs a full address, and is one static file (public/watts-next/link-preview.jpg, 1200×630).
const ABOUT = "A cycling and running plan that adapts to your recovery every morning.";
// Facebook and Messenger keep a picture by its address, a failed one too: raise PICTURE_V when it changes or got stuck.
const PICTURE_V = "?v=2";
const PICTURE = `https://${WATTS_HOST}/watts-next/link-preview.jpg${PICTURE_V}`;

// <head> tags for every page. theme: the status bar's colour, where it isn't the page background.
// home: the signed-out page, which is what chat apps get for every address: og:url makes them all one link.
export const HeadTags = ({ base, theme, home = false }: { base: string; theme?: string; home?: boolean }) => (
  <>
    <meta name="description" content={ABOUT} />
    <meta property="og:type" content="website" />
    {home ? <meta property="og:url" content={`https://${WATTS_HOST}/`} /> : null}
    <meta property="og:site_name" content="Watts Next" />
    <meta property="og:title" content="Watts Next" />
    <meta property="og:description" content={ABOUT} />
    <meta property="og:image" content={PICTURE} />
    <meta property="og:image:type" content="image/jpeg" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="Watts Next: know your next workout" />
    <meta name="twitter:card" content="summary_large_image" />
    <link rel="manifest" href={`${base}/manifest.webmanifest`} />
    <link rel="icon" type="image/png" sizes="192x192" href={`${base}/icon-192.png${ICON_V}`} />
    <link rel="apple-touch-icon" href={`${base}/apple-touch-icon.png${ICON_V}`} />
    <meta name="theme-color" content={theme || BG} media="(prefers-color-scheme: light)" />
    <meta name="theme-color" content={theme || "#121414"} media="(prefers-color-scheme: dark)" />
    <meta name="mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-title" content="Watts Next" />
    <meta name="apple-mobile-web-app-status-bar-style" content="default" />
    <script
      dangerouslySetInnerHTML={{
        __html: `
if ("serviceWorker" in navigator)
  addEventListener("load", () => navigator.serviceWorker.register("${base}/sw.js", { scope: "${base}/" }).catch(() => {}));
`,
      }}
    />
  </>
);

export function manifest(base: string) {
  return {
    id: base + "/",
    name: "Watts Next",
    short_name: "Watts Next",
    description: "Your personal cycling training plan.",
    start_url: base + "/",
    scope: base + "/",
    display: "standalone",
    orientation: "portrait",
    background_color: BG,
    theme_color: BG,
    icons: [
      { src: base + "/icon-192.png" + ICON_V, sizes: "192x192", type: "image/png", purpose: "any" },
      { src: base + "/icon-512.png" + ICON_V, sizes: "512x512", type: "image/png", purpose: "any" },
      { src: base + "/icon-512.png" + ICON_V, sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}

const VERSION = "watts-v1";

function serviceWorker(base: string) {
  return `
const B = ${JSON.stringify(base)},
  C = ${JSON.stringify(VERSION)},
  OFF = ${JSON.stringify(base + "/offline")};
self.addEventListener("install", (e) => {
  e.waitUntil(
    caches
      .open(C)
      .then((c) => c.add(OFF))
      .then(() => self.skipWaiting()),
  );
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((k) => Promise.all(k.filter((x) => x !== C).map((x) => caches.delete(x))))
      .then(() => self.clients.claim()),
  );
});
${SW_PAGES}
self.addEventListener("push", (e) => {
  let m = {};
  try {
    m = e.data.json();
  } catch {}
  e.waitUntil(
    self.registration.showNotification(m.title || "Watts Next", {
      body: m.body || "",
      tag: m.tag || undefined,
      renotify: !!m.tag,
      icon: B + "/icon-192.png${ICON_V}",
      data: { path: m.path || "/" },
    }),
  );
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const u = new URL(B + ((e.notification.data || {}).path || "/"), self.location.origin).href;
  e.waitUntil(
    self.clients.matchAll({ type: "window" }).then(async (l) => {
      for (const c of l)
        try {
          await c.focus();
          if (await c.navigate(u)) return;
        } catch {}
      return self.clients.openWindow(u);
    }),
  );
});
`;
}

// The same page comes up when a request failed though the phone is online: then it says that. "Try again" opens the page
// that failed, or after a form (class "sent", pagecache.ts) the page the form was on.
const OFFLINE_JS = `
(function () {
  var q = function (s) {
      return document.querySelector(s);
    },
    sent = document.body.className === "sent",
    from = "";
  if (navigator.onLine) {
    document.title = "No answer · Watts Next";
    q("h1").textContent = "That didn't get through";
    q("p").textContent = "You're online, but Watts Next didn't answer. It usually works the second time.";
  }
  if (sent) q("p").textContent += " Check whether your last change was saved.";
  try {
    var u = new URL(sent ? document.referrer : location.href);
    if (u.origin === location.origin) from = u.pathname + u.search;
  } catch (e) {}
  if (from) q("a").href = from;
})();
`;

const Offline = ({ base }: { base: string }) => (
  <html lang="en">
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no" />
      <title>Offline · Watts Next</title>
      <style dangerouslySetInnerHTML={{ __html: OFFLINE_CSS }} />
    </head>
    <body>
      <div>
        <h1>You're offline</h1>
        <p>Watts Next needs a connection to load your plan.</p>
        <p>
          <a href={`${base}/`}>Try again</a>
        </p>
      </div>
      <script dangerouslySetInnerHTML={{ __html: OFFLINE_JS }} />
    </body>
  </html>
);

function png(b64: string) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Response(bytes, { headers: { "content-type": "image/png", "cache-control": "public, max-age=604800" } });
}

// Returns a Response for the app files, or null when the path is something else.
export function pwaResponse(base: string, path: string, method: string) {
  if (method !== "GET" && method !== "HEAD") return null;
  if (path === "/manifest.webmanifest")
    return new Response(JSON.stringify(manifest(base)), {
      headers: { "content-type": "application/manifest+json", "cache-control": "public, max-age=3600" },
    });
  if (path === "/sw.js")
    return new Response(serviceWorker(base), {
      headers: {
        "content-type": "text/javascript; charset=utf-8",
        "cache-control": "no-cache",
        "service-worker-allowed": base + "/",
      },
    });
  // The 3D athlete (figure/): its address carries a version, so browsers keep it for good.
  if (path === "/figure.js")
    return new Response(FIGURE_JS, {
      headers: {
        "content-type": "text/javascript; charset=utf-8",
        "cache-control": "public, max-age=31536000, immutable",
      },
    });
  // The skeletons (skeleton.tsx), the same way.
  if (path === "/skel.js")
    return new Response(SKEL_JS, {
      headers: {
        "content-type": "text/javascript; charset=utf-8",
        "cache-control": "public, max-age=31536000, immutable",
      },
    });
  if (path === "/offline")
    return new Response("<!doctype html>" + render(<Offline base={base} />), {
      headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" },
    });
  if (path === "/icon-192.png") return png(ICON_192);
  if (path === "/icon-512.png") return png(ICON_512);
  if (path === "/apple-touch-icon.png") return png(ICON_180);
  return null;
}
