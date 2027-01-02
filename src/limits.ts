// What anyone can ask for without being signed in, and that costs something or could be used for guessing: sign-ins, app
// registrations, invite codes and the admin token. At most so many a minute from one address.
//
// Counted by Cloudflare (the binding RATE in wrangler.toml and wrangler.mcp.toml), at no cost and without KV writes, for
// each of its locations by itself. Without the binding (previews, tests) nothing is limited.

import type { Env } from "./types.js";

// Whoever has an IPv6 address has a whole /64 of them.
const network = (ip: string) => (ip.includes(":") ? ip.split("::")[0].split(":").slice(0, 4).join(":") : ip);

/** An answer when this address asked too often, else null. what: each thing is counted by itself. */
export async function tooMany(request: Request, env: Env, what: string): Promise<Response | null> {
  const ip = request.headers.get("cf-connecting-ip");
  if (!env.RATE || !ip) return null;
  // The counter not answering is no reason to keep people out.
  const { success } = await env.RATE.limit({ key: `${what}:${network(ip)}` }).catch(() => ({ success: true }));
  if (success) return null;
  return new Response("Too many tries. Wait a minute and try again.", {
    status: 429,
    headers: { "retry-after": "60", "cache-control": "no-store" },
  });
}
