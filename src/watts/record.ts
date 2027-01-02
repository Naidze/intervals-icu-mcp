// Changing a stored record without undoing what someone else changed in it meanwhile (a second phone, the webhook, the
// morning update). A record is saved only when what's stored is still what it was made from; otherwise the change is made
// again on the newer one.

import type { Env } from "../types.js";

/** Save `text` when `before` (null: nothing) is what's stored now. False when it isn't. */
export async function swap(
  env: Env,
  key: string,
  text: string,
  before: string | null,
  opts?: { expirationTtl?: number },
): Promise<boolean> {
  const store = env.USERS as any;
  if (store.swap) return store.swap(key, text, before, opts);
  // Workers KV (previews) can't compare and save in one go: this only makes the gap small.
  if (((await store.get(key)) ?? null) !== before) return false;
  await store.put(key, text, opts);
  return true;
}

const TRIES = 5;
/**
 * Read a JSON record, change it, save it. `change` gets the record (null: none) and returns what to save, or undefined to
 * leave it. It may run more than once, so it does nothing else. Returns what was saved, or undefined.
 */
export async function updateRecord<T = any>(
  env: Env,
  key: string,
  change: (rec: T | null) => T | undefined | Promise<T | undefined>,
  opts?: { expirationTtl?: number },
): Promise<T | undefined> {
  for (let i = 0; i < TRIES; i++) {
    const before = (await env.USERS.get(key)) ?? null;
    const next = await change(before == null ? null : JSON.parse(before));
    if (next === undefined) return undefined;
    const text = JSON.stringify(next);
    if (text === before || (await swap(env, key, text, before, opts))) return next;
  }
  throw new Error(`Too many changes at once: ${key.split(":").slice(0, 2).join(":")} wasn't saved.`);
}
