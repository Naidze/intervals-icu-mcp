// A browser for the tests: keeps the cookies a sign-in with Intervals.icu sets (src/intervals/oauth.ts) and sends them
// back. `fresh(fn)` runs fn as another browser, one that has none of them.
export function browser() {
  let jar = new Map();
  return {
    over:
      (fetch) =>
      async (request, ...rest) => {
        const mine = [...jar].map(([k, v]) => `${k}=${v}`),
          sent = request.headers.get("cookie");
        if (mine.length) {
          request = new Request(request);
          request.headers.set("cookie", [sent, ...mine].filter(Boolean).join("; "));
        }
        const res = await fetch(request, ...rest);
        for (const c of res.headers.getSetCookie()) {
          const [, name, value] = c.match(/^(__Host-icu_[^=]+)=([^;]*)/) || [];
          if (name) jar.set(name, value);
        }
        return res;
      },
    async fresh(fn) {
      const kept = jar;
      jar = new Map();
      try {
        return await fn();
      } finally {
        jar = kept;
      }
    },
  };
}
