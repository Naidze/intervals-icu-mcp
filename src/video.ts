// Videos in public/, a part at a time. Cloudflare's static files always answer with the whole file, and Safari (so every
// browser on an iPhone) only plays a video whose server can send parts. wrangler.toml sends just these addresses here
// (run_worker_first); every other file in public/ goes out without the Worker.

import type { Env } from "./types.js";

const VIDEO = /^\/watts-next\/welcome\/[a-z-]+\.mp4$/;

/** The answer to a request for a video, or null for anything else. */
export async function video(request: Request, env: Env): Promise<Response | null> {
  const url = new URL(request.url);
  if (!env.ASSETS || !VIDEO.test(url.pathname) || (request.method !== "GET" && request.method !== "HEAD")) return null;
  const file = await env.ASSETS.fetch(new Request(url, { method: "GET" }));
  if (!file.ok) return file;
  const all = await file.arrayBuffer();
  const headers = new Headers({
    "content-type": "video/mp4",
    "accept-ranges": "bytes",
    "cache-control": "public, max-age=31536000, immutable",
  });
  const send = (body: ArrayBuffer | Uint8Array | null, status: number, length: number) => {
    headers.set("content-length", String(length));
    return new Response(request.method === "HEAD" ? null : body, { status, headers });
  };
  // "bytes=0-1", "bytes=500-" or "bytes=-500" (the last 500). Anything else gets the whole file, as the standard allows.
  const m = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") || "");
  if (!m || (!m[1] && !m[2]) || (m[1] && m[2] && +m[2] < +m[1])) return send(all, 200, all.byteLength);
  const size = all.byteLength;
  const from = m[1] ? +m[1] : Math.max(0, size - +m[2]);
  const to = m[1] && m[2] ? Math.min(+m[2], size - 1) : size - 1;
  if (from > to) {
    headers.set("content-range", `bytes */${size}`);
    return send(null, 416, 0);
  }
  headers.set("content-range", `bytes ${from}-${to}/${size}`);
  return send(new Uint8Array(all, from, to - from + 1), 206, to - from + 1);
}
