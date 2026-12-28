// One page view, fewer Workers KV round trips. Opening Today used to read KV about a dozen times one after another
// (session, rider record, owner record, Claude key, athlete info, the plan and its 4 settings, Garmin data, then
// the plan and the phone tabs again for the side nav). A read that isn't in the nearby Cloudflare cache goes to
// KV's central store, ~100-200 ms each, so after a few minutes away the page waited 1-2 s before any HTML.
//
// For a GET request, readCache keeps each key's text for the rest of that request: the same key is read once,
// and keys the page will need can be asked for together up front (prefetch, below). A write or delete of a key forgets
// it. Once the answer is ready (end), every read goes straight to KV again, so jobs still running in the
// background (waitUntil) see what other requests wrote since.

type Text = Promise<string | null>;

export function readCache(kv: any) {
  const memo = new Map<string, Text>();
  let live = true;
  const text = (key: string): Text => {
    let p = memo.get(key);
    if (!p) {
      p = Promise.resolve(kv.get(key)).catch((e: any) => {
        memo.delete(key);
        throw e;
      });
      memo.set(key, p);
    }
    return p;
  };
  const cached = {
    // kvquiet.ts keeps its notes per rider space: the same scope as the store underneath.
    get scope() {
      return kv.scope;
    },
    // Only with the database; Settings asks whether it's there (canEndSessions in auth.ts).
    get endSessions() {
      return kv.endSessions?.bind(kv);
    },
    // Only with the database too (garminlink.ts). A page view doesn't read what this deletes.
    get dropKinds() {
      return kv.dropKinds?.bind(kv);
    },
    get(key: string, type?: any) {
      const t = typeof type === "string" ? type : type == null ? "text" : null;
      if (!live || (t !== "text" && t !== "json")) return kv.get(key, type);
      const p = text(key);
      // Each caller gets its own parsed copy (pages change the plan object they're given).
      return t === "json" ? p.then((s) => (s == null ? null : JSON.parse(s))) : p;
    },
    getWithMetadata: (...a: any[]) => kv.getWithMetadata(...a),
    list: (...a: any[]) => kv.list(...a),
    async put(key: string, ...rest: any[]) {
      memo.delete(key);
      try {
        return await kv.put(key, ...rest);
      } finally {
        memo.delete(key);
      }
    },
    async delete(key: string) {
      memo.delete(key);
      try {
        return await kv.delete(key);
      } finally {
        memo.delete(key);
      }
    },
  };
  return {
    kv: cached,
    end() {
      live = false;
      memo.clear();
    },
  };
}

// Start reading these keys now, all at once, through `store` (a rider's scoped store names their keys): a later
// get of one waits for this read instead of making its own. Does nothing useful without readCache underneath.
export function prefetch(store: any, keys: string[]) {
  for (const k of keys) Promise.resolve(store?.get(k)).catch(() => null);
}
