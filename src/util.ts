// Small shared helpers: hashing, tokens, HTML escaping, dates, number formatting, tool schema bits.

import type { Day, Env } from "./types.js";

export const DATE_PROP = { type: "string", description: "YYYY-MM-DD" };
export const READ_ONLY = { readOnlyHint: true };

export const daysApart = (a: Day, b: Day) => Math.round((Date.parse(b) - Date.parse(a)) / 86400e3);
export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function timingSafeEqual(a: unknown, b: unknown): boolean {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** A cookie of the request, or "". */
export function cookieOf(request: Request, name: string): string {
  const pair = (request.headers.get("cookie") || "").split(/;\s*/).find((c) => c.startsWith(name + "="));
  return pair ? pair.slice(name.length + 1) : "";
}

// Form posts must come from this site. Browsers always say where a post from another site comes from.
export function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  return !origin || origin === new URL(request.url).origin;
}

export function escapeHtml(s: unknown): string {
  return String(s).replace(
    /[&<>"']/g,
    (c) => (({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }) as Record<string, string>)[c],
  );
}

const DAY_MS = 864e5;
export const isoDay = (d: number | string | Date): Day => new Date(d).toISOString().slice(0, 10);
export const addDays = (day: Day, n: number): Day => isoDay(Date.parse(day + "T00:00:00Z") + n * DAY_MS);
const daysBetween = (a: Day, b: Day): number =>
  Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / DAY_MS);

export function checkRange(oldest: string, newest: string, maxDays: number): void {
  if (!DATE_RE.test(oldest || "") || !DATE_RE.test(newest || "")) throw new Error("dates must be YYYY-MM-DD");
  const span = daysBetween(oldest, newest);
  if (span < 0) throw new Error("oldest must be on or before newest");
  if (span > maxDays) throw new Error(`range too long (max ${maxDays} days)`);
}

export const num = (v: unknown): number | null => (typeof v === "number" && isFinite(v) ? v : null);
export const r0 = (v: unknown): number | null => (num(v) == null ? null : Math.round(v as number));
export const r1 = (v: unknown): number | null => (num(v) == null ? null : Math.round((v as number) * 10) / 10);
export const r2 = (v: unknown): number | null => (num(v) == null ? null : Math.round((v as number) * 100) / 100);
export const hm = (secs: number | null | undefined): string | null => {
  if (num(secs) == null) return null;
  const m = Math.round(secs! / 60);
  return m >= 60 ? `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}` : `${m}m`;
};

// Join "label value" parts, skipping missing values.
export const parts = (...items: [string, unknown][]): string =>
  items
    .filter(([, v]) => v != null && v !== "")
    .map(([k, v]) => (k ? `${k} ${v}` : v))
    .join(" · ");

// ISO dates in text for people: "Wed 2026-12-02" / "on 2026-12-02" read as "Wed 2 Dec", or "today" / "tomorrow" /
// "yesterday" when `today` is given (leave it out for text that is kept and read on later days).
export function plainDates(text: unknown, today?: Day): string {
  const label = (d: Day) =>
    new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    });
  const rel = (d: Day) =>
    !today
      ? null
      : d === today
        ? "today"
        : d === addDays(today, 1)
          ? "tomorrow"
          : d === addDays(today, -1)
            ? "yesterday"
            : null;
  return String(text || "").replace(
    /\b(on\s+)?(?:(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*,?\s+)?(\d{4}-\d{2}-\d{2})\b/g,
    (m, on, d) => rel(d) || (on || "") + label(d),
  );
}

// Secrets at rest (Garmin keys): AES-GCM with a key derived from the CREDENTIALS_KEY Cloudflare secret, so the
// values in KV are unreadable without the Worker's secret. Sealed values look like "enc:v1:<base64 iv+ciphertext>".
// Without CREDENTIALS_KEY nothing is stored: saving a credential fails instead of leaving it readable. Only an empty
// CREDENTIALS_KEY ("", the tests' choice) stores values as they are. Plain values are always read back as they are.
const SEALED = "enc:v1:";
const aesKeys = new Map<string, CryptoKey>();
async function aesKey(secret: string): Promise<CryptoKey> {
  if (!aesKeys.has(secret)) {
    const raw = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("intervals-mcp credentials\n" + secret));
    aesKeys.set(secret, await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]));
  }
  return aesKeys.get(secret)!;
}
const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export async function sealSecret(
  env: Pick<Env, "CREDENTIALS_KEY"> | null | undefined,
  text: string | null | undefined,
) {
  if (text == null || env?.CREDENTIALS_KEY === "") return text;
  if (!env?.CREDENTIALS_KEY) throw new Error("Nothing was saved: the CREDENTIALS_KEY secret isn't set in Cloudflare.");
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      await aesKey(env.CREDENTIALS_KEY),
      new TextEncoder().encode(text),
    ),
  );
  const out = new Uint8Array(iv.length + ct.length);
  out.set(iv);
  out.set(ct, iv.length);
  return SEALED + b64(out);
}

export const isSealed = (value: unknown): value is string => typeof value === "string" && value.startsWith(SEALED);
export async function openSecret(env: Pick<Env, "CREDENTIALS_KEY"> | null | undefined, value: unknown) {
  if (!isSealed(value)) return value;
  if (!env?.CREDENTIALS_KEY)
    throw new Error("A stored key is encrypted, but the CREDENTIALS_KEY secret isn't set in Cloudflare.");
  const all = unb64(value.slice(SEALED.length));
  try {
    const pt = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: all.slice(0, 12) },
      await aesKey(env.CREDENTIALS_KEY),
      all.slice(12),
    );
    return new TextDecoder().decode(pt);
  } catch {
    throw new Error(
      "A stored key couldn't be decrypted: CREDENTIALS_KEY changed since it was saved. Add the key again.",
    );
  }
}

// Where in the code it happened, for the log: the first lines of the stack, without its message (which may be long).
export const whereOf = (e: any) =>
  (String(e?.stack || "").match(/^\s*at .+$/gm) || [])
    .slice(0, 4)
    .map((l) => l.trim())
    .join(" < ");

/** To another page, after a form or when this one has nothing to show. */
export const redirect = (to: string, headers = {}) =>
  new Response(null, { status: 303, headers: { location: to, ...headers } });

export const b64url = (b: Uint8Array | ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(b)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

/** "a, b and c" */
export const listed = (xs: string[]) =>
  xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}` : xs[0] || "";
export const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
