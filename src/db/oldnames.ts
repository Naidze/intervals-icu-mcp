// Until December 2026 the records' names began with "train:", now with "watts:". In the database nothing carries that
// part of the name. What was saved in Workers KV before keeps its old name: it's read when there's none by the new
// one, and deleted along with it. Goes when the KV copy of the database does (KV_BACKUP, store.ts).

import { kvOnly } from "./schema.js";

const NOW = "watts:", OLD = "train:";
const oldName = (key: string) => (typeof key === "string" && key.startsWith(NOW) && !kvOnly(key) ? OLD + key.slice(NOW.length) : null);

const wrapped = new WeakMap<object, any>();
export function withOldNames(kv: any) {
  if (!kv) return kv;
  if (!wrapped.has(kv)) wrapped.set(kv, wrap(kv));
  return wrapped.get(kv);
}

const wrap = (kv: any) => ({
  async get(key: string, type?: any) {
    const v = await kv.get(key, type), old = oldName(key);
    return v == null && old ? kv.get(old, type) : v;
  },
  getWithMetadata: (...a: any[]) => kv.getWithMetadata(...a),
  put: (...a: any[]) => kv.put(...a),
  async delete(key: string) {
    const old = oldName(key);
    await Promise.all([kv.delete(key), old && kv.delete(old)]);
  },
  // First the new names, then the old ones, given as new. A record under both names comes twice.
  async list({ prefix = "", cursor, ...opts }: any = {}) {
    const inOld = String(cursor || "").startsWith(OLD), at = inOld ? cursor.slice(OLD.length) : cursor;
    const page = await kv.list({ ...opts, prefix: inOld ? OLD + prefix.slice(NOW.length) : prefix, ...(at ? { cursor: at } : {}) });
    const more = page.list_complete ? null : page.cursor;
    if (inOld) return { ...page, keys: page.keys.map((k: any) => ({ ...k, name: NOW + k.name.slice(OLD.length) })), cursor: more && OLD + more };
    return prefix.startsWith(NOW) && !more ? { ...page, list_complete: false, cursor: OLD } : page;
  },
});
