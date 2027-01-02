// The loading screen's news. Its script (BUSY_JS in layout.tsx) sends the form with fetch and asks for LIVE_TYPE; the
// answer is then a stream of JSON lines instead of a redirect:
//   {"home": "/"}              at once: the server has the form (and where to go if the connection drops)
//   {"say": "..."}             what is happening now, e.g. that a backup AI took over (env.say, ai.ts)
//   {}                         every few seconds, so the phone doesn't give up on a quiet connection
//   {"go": "/?made=1"}         done: the page to open, or
//   {"html": "..."}            done: a page to show in place (a form with an error)
// Two things come with it: iPhones stop updating a page while a sent form waits for its answer, which froze the bar and
// the texts, and the request stays open while the AI works, so a backup has time to answer (daily.ts LIVE_BUDGET_MS).
// Without the script the form posts as usual and gets the redirect.

import type { Env } from "../../types.js";

export const LIVE_TYPE = "application/x-ndjson";
export const wantsLive = (request: Request) =>
  request.method === "POST" && (request.headers.get("accept") || "").includes(LIVE_TYPE);

const BEAT_MS = 5000;

/** Runs a form's own handler and streams its news. onError makes the answer for a handler that threw. */
export function liveAnswer(
  env: Env,
  home: string,
  run: (env: Env) => Promise<Response>,
  onError: (e: any) => Promise<Response>,
  exec: any = null,
) {
  const enc = new TextEncoder(),
    pipe = new TransformStream<Uint8Array, Uint8Array>(undefined, undefined, { highWaterMark: 64 }),
    out = pipe.writable.getWriter();
  let open = true;
  // The rider may have closed the page: the work goes on, the news goes nowhere.
  const send = (o: any) => {
    if (open) out.write(enc.encode(JSON.stringify(o) + "\n")).catch(() => (open = false));
  };
  send({ home });
  const beat = setInterval(() => send({}), BEAT_MS);
  const job = (async () => {
    try {
      const res = await run({ ...env, say: (text: string) => send({ say: text }) }).catch(onError);
      const to = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
      if (to) send({ go: to });
      else if ((res.headers.get("content-type") || "").startsWith("text/html")) send({ html: await res.text() });
      else send({ go: home });
    } catch {
      send({ go: home });
    } finally {
      clearInterval(beat);
      if (open) await out.close().catch(() => {});
      open = false;
    }
  })();
  exec?.waitUntil?.(job);
  return new Response(pipe.readable, {
    headers: {
      "content-type": LIVE_TYPE,
      "cache-control": "no-store, no-transform",
      "x-content-type-options": "nosniff",
    },
  });
}
