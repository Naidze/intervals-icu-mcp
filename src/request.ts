// Requests to other services (Intervals.icu, Garmin): a time limit, and one more try for a read that failed on their side.

const LIMIT_MS = 20000;
const AGAIN_MS = 600,
  AGAIN_MAX = 2000;
const busy = (status: number) => status === 429 || status >= 500;

type Options = { ms?: number; signal?: AbortSignal | null; again?: boolean };
export type Answer = { status: number; ok: boolean; headers: Headers | undefined; text: string };

/** The answer with its text read. Throws "<service> didn't answer ..." when it takes too long or can't be reached.
 *  signal: also stops when the caller does. again: whether to try twice (default: only what changes nothing). */
export async function ask(
  service: string,
  url: string,
  init: RequestInit = {},
  { ms = LIMIT_MS, signal, again = !init.method || init.method === "GET" }: Options = {},
): Promise<Answer> {
  const limit = AbortSignal.timeout(ms);
  const once = async (): Promise<Answer & { wait: number }> => {
    const res = await fetch(url, { ...init, signal: signal ? AbortSignal.any([limit, signal]) : limit });
    const after = Number(res.headers?.get?.("retry-after"));
    return {
      status: res.status,
      ok: res.ok,
      headers: res.headers,
      text: await res.text(),
      wait: after > 0 ? after * 1000 : AGAIN_MS,
    };
  };
  const stopped = () => limit.aborted || !!signal?.aborted;
  try {
    const first = await once().catch((e) => {
      if (!again || stopped()) throw e;
      return null;
    });
    // Asked to wait longer than a page can: that answer is the answer.
    if (first && (!again || !busy(first.status) || first.wait > AGAIN_MAX)) return first;
    await new Promise((r) => setTimeout(r, first?.wait ?? AGAIN_MS));
    if (first && stopped()) return first;
    return await once().catch((e) => {
      if (first) return first;
      throw e;
    });
  } catch (e: any) {
    if (stopped()) throw new Error(`${service} didn't answer in time.`);
    throw new Error(`${service} didn't answer: ${String(e?.message || e).slice(0, 200)}`);
  }
}
