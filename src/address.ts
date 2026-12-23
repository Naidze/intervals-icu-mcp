// Which address Watts Next or the connector was asked for at, and where their other addresses send people.
//
//   watts-next.cc                    its own domain: everything at the root (base path ""), except /mcp: the connector
//   www.watts-next.cc, wattsnext.cc  send people to the same page on watts-next.cc
//   naidzinavicius.dev/watts-next    where it was. Works as always until WATTS_MOVED is "1"; then its pages send
//                                    people to watts-next.cc, see `moved`
//   <worker>.workers.dev/watts-next  always works as is (previews, and a way in if a domain has trouble)

import { BASE_PATH, MCP_BASE, OLD_HOST, WATTS_ALIASES, WATTS_HOST } from "./config.js";
import type { Env } from "./types.js";

// Where the training coach lives on a shared domain, and where it used to.
export const COACH_PATH = "/watts-next";
const OLD_COACH_PATH = "/train";
const HOME = "https://" + WATTS_HOST;

export const onWattsHost = (url: URL) => url.hostname === WATTS_HOST || WATTS_ALIASES.includes(url.hostname);

const isRead = (request: Request) => request.method === "GET" || request.method === "HEAD";
/** The rest of the path below `prefix` ("/" for the prefix itself), or null when the path is elsewhere. */
const below = (path: string, prefix: string) => (path === prefix ? "/" : path.startsWith(prefix + "/") ? path.slice(prefix.length) : null);

/** A Watts Next request: its base path and the path below it, an answer (a redirect), or null for anything else. */
export function wattsRoute(request: Request, env: Env): { base: string; path: string } | Response | null {
  const url = new URL(request.url);
  if (WATTS_ALIASES.includes(url.hostname) || (url.hostname === WATTS_HOST && url.protocol === "http:")) return Response.redirect(HOME + url.pathname + url.search, isRead(request) ? 301 : 308);
  if (url.hostname === WATTS_HOST) {
    if (connectorRoute(url)) return null;
    const rest = below(url.pathname, COACH_PATH);
    // The 3D athlete's script stays at /watts-next/figure.js here too: its files are beside it (public/watts-next/athlete).
    if (rest === "/figure.js") return { base: "", path: rest };
    // An old path on the new domain.
    if (rest != null) return Response.redirect(HOME + rest + url.search, isRead(request) ? 302 : 308);
    return { base: "", path: url.pathname };
  }
  for (const pre of ["", BASE_PATH]) {
    const base = pre + COACH_PATH;
    const path = below(url.pathname, base);
    if (path != null) return (env.WATTS_MOVED === "1" && url.hostname === OLD_HOST && moved(request, path, url.search)) || { base, path };
    // Its first address (/train): pages and links redirect to the next one. The webhook still works there, so an
    // Intervals.icu app that still points at the old URL keeps sending rides until it's updated.
    const old = below(url.pathname, pre + OLD_COACH_PATH);
    if (old === "/webhook" && request.method === "POST") return { base, path: old };
    if (old != null) return Response.redirect(url.origin + base + old + url.search, isRead(request) ? 301 : 308);
  }
  return null;
}

/** A connector request: its base path and the path below it; null for Watts Next's pages on its own domain.
 *  On watts-next.cc everything of the connector is below /mcp, apart from the documents that say where its sign-in is,
 *  which RFC 8414 and RFC 9728 place at the domain root (/.well-known/oauth-.../mcp). */
export function connectorRoute(url: URL): { base: string; path: string } | null {
  if (url.hostname === WATTS_HOST) {
    const doc = url.pathname.match(/^(\/\.well-known\/(?:oauth-protected-resource|oauth-authorization-server|openid-configuration))(?:\/mcp)?\/?$/);
    if (doc) return { base: MCP_BASE, path: doc[1] };
    const rest = below(url.pathname, MCP_BASE);
    return rest == null ? null : { base: MCP_BASE, path: rest === "/" ? "/mcp" : rest };
  }
  const rest = below(url.pathname, BASE_PATH);
  return rest ? { base: BASE_PATH, path: rest } : { base: "", path: url.pathname };
}

// What the app on a phone's home screen and its notifications need from the address they were installed at. A service
// worker can't be updated through a redirect, so these keep answering there. /storage says nothing about anyone.
const STAYS = /^\/(sw\.js|manifest\.webmanifest|figure\.js|offline|storage|[a-z0-9-]+\.png)$/;
// Answers a page still open at the old address asks for behind the scenes, not pages.
const ASKED = /^\/(coach\/reply|refresh\/status)$/;

// At the old address once Watts Next has moved: opening a page goes to the same page at the new one. Null: answer here
// as before (the webhook, and forms on a page that was open during the move; what they lead to is a page again).
function moved(request: Request, path: string, search: string) {
  if (!isRead(request) || STAYS.test(path) || ASKED.test(path)) return null;
  const mode = request.headers.get("sec-fetch-mode");
  // Asked for by a script: the service worker checking its copy of a page (pagecache.ts). An answer it can't keep makes
  // it forget its copies and load the page again, which then goes to the new address.
  if (mode && mode !== "navigate") return new Response("Watts Next has moved to " + HOME, { status: 410, headers: { "cache-control": "no-store" } });
  return new Response(null, { status: 302, headers: { location: HOME + path + search, "cache-control": "no-store" } });
}
