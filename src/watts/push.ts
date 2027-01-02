// Web Push: notifications on the rider's phone or computer, sent by the Worker itself (no service or package needed).
// The browser gives each device an address at its own push service (Apple, Google, Mozilla, Microsoft) and two keys.
// A message is encrypted for that device alone (RFC 8291, aes128gcm), so the push service can't read it, and signed
// with this site's own key pair (VAPID, RFC 8292). The phone app's messages go another way: apns.ts (iPhone), fcm.ts (Android).
//
// KV: watts:push (per rider) = { subs: [device], prefs, sent, pending }; watts:vapid (shared) = the site's key pair,
// made the first time someone opens Settings and stored encrypted like the other credentials. What gets sent, and
// when, is in notify.ts. Nothing here writes to KV on an ordinary page visit (the free plan's daily write limit).

import { WATTS_HOST } from "../config.js";
import { sendApns } from "./apns.js";
import { sendFcm } from "./fcm.js";
import { openSecret, sealSecret } from "../util.js";
import { updateRecord } from "./record.js";
import type { Env } from "../types.js";

export type Phone = "ios" | "android";
export interface PushSub {
  /** The address at the browser's push service, or "apns:<token>" or "fcm:<token>" for the phone app (then without keys). */
  endpoint: string;
  p256dh?: string;
  auth?: string;
  /** The phone app; its messages go through apns.ts or fcm.ts. */
  app?: Phone;
  /** Hash of the session that turned it on, so signing out on that device ends its notifications. */
  sid?: string;
  at: string;
  /** Turned on at watts-next.cc. The others are from the old address (see addDevice). */
  home?: true;
}
// The first three are on unless turned off; the others (reminders.ts) are off until the rider turns them on.
export const FIRST_KINDS = ["change", "best", "week"] as const;
export const MORE_KINDS = [
  "done",
  "tonight",
  "big",
  "missed",
  "ready",
  "warn",
  "event",
  "phase",
  "mile",
  "mob",
] as const;
export type Kind = (typeof FIRST_KINDS)[number] | (typeof MORE_KINDS)[number];
export interface PushRecord {
  subs: PushSub[];
  /** Kinds the rider turned off (of FIRST_KINDS). */
  off?: Kind[];
  /** Kinds the rider turned on (of MORE_KINDS). */
  on?: Kind[];
  /** The hour of the reminder of today's workout (REMIND_AT unless picked). */
  hour?: number;
  /** How many reminders (reminders.ts) went out on a day, and whether the morning one did. */
  day?: { date: string; n: number; morning?: true; sessions?: string[] };
  /** What was last sent of each kind, so nothing is sent twice. */
  sent?: Partial<Record<Kind, string>>;
  /** A changed workout held back until the morning (notify.ts). */
  pending?: { date: string; workoutId: string | null; msg: Message };
  /** The day to ask whether Garmin's email with the export is in (history.tsx); asked for, so no switch in Settings. */
  mail?: string;
}
export interface Message {
  title: string;
  body: string;
  /** Page to open, inside Watts Next ("/day/2026-12-22"). */
  path: string;
  /** A later message with the same tag replaces the earlier one on the phone. */
  tag: string;
}

const PUSH_KEY = "watts:push";
const VAPID_KEY = "watts:vapid";
export const MAX_DEVICES = 5;
// Who runs this site, for the push services (they ask for a web or mail address).
const SUBJECT = "https://" + WATTS_HOST;

export const loadPush = async (env: Env): Promise<PushRecord> => {
  const rec = await env.USERS.get<PushRecord>(PUSH_KEY, "json").catch(() => null);
  return rec?.subs ? rec : { ...rec, subs: [] };
};
/** Change the record. `change` works on it in place and may run again on a newer one (record.ts); false: leave it. */
export const updatePush = (env: Env, change: (rec: PushRecord) => void | false) =>
  updateRecord<PushRecord>(env, PUSH_KEY, (saved) => {
    const rec: PushRecord = saved?.subs ? saved : { ...saved, subs: [] };
    return change(rec) === false ? undefined : rec;
  });

/** The rider has a device signed up and wants this kind. */
export const wants = (rec: PushRecord, kind: Kind) => rec.subs.length > 0 && isOn(rec, kind);
export const isOn = (rec: PushRecord, kind: Kind) =>
  (FIRST_KINDS as readonly string[]).includes(kind) ? !rec.off?.includes(kind) : !!rec.on?.includes(kind);
export const REMIND_AT = 17;
export const REMIND_HOURS = [6, 21]; // the first and last hour to pick from

// ---------- bytes ----------

const utf8 = (s: string) => new TextEncoder().encode(s);
export const b64url = (b: Uint8Array) =>
  btoa(String.fromCharCode(...b))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
export const unb64url = (s: string) =>
  Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
function join(...parts: Uint8Array[]) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

// ---------- the site's key pair ----------

interface Vapid {
  /** Public key as the browser wants it: the uncompressed point, base64url. */
  pub: string;
  key: JsonWebKey;
}

// create: make the pair when there's none (or when CREDENTIALS_KEY changed and the old one can't be read; devices
// then sign up again the next time Settings is opened on them).
export async function vapid(env: Env, create = false): Promise<Vapid | null> {
  const saved = await env.USERS.get<any>(VAPID_KEY, "json");
  if (saved) {
    const key = await openSecret(env, saved.key).catch(() => null);
    if (key) return { pub: saved.pub, key: JSON.parse(String(key)) };
  }
  if (!create) return null;
  const pair = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
    "verify",
  ])) as CryptoKeyPair;
  const key = (await crypto.subtle.exportKey("jwk", pair.privateKey)) as JsonWebKey;
  const pub = b64url(new Uint8Array((await crypto.subtle.exportKey("raw", pair.publicKey)) as ArrayBuffer));
  await env.USERS.put(VAPID_KEY, JSON.stringify({ pub, key: await sealSecret(env, JSON.stringify(key)) }));
  return { pub, key };
}

async function authorization(v: Vapid, endpoint: string, now = Date.now()) {
  const part = (o: unknown) => b64url(utf8(JSON.stringify(o)));
  const text = `${part({ typ: "JWT", alg: "ES256" })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: SUBJECT })}`;
  const { kty, crv, x, y, d } = v.key;
  const key = await crypto.subtle.importKey(
    "jwk",
    { kty, crv, x, y, d },
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
  const sig = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, utf8(text)));
  return `vapid t=${text}.${b64url(sig)}, k=${v.pub}`;
}

// ---------- encryption (RFC 8291) ----------

async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, bytes: number) {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, bytes * 8));
}

// `fixed` (tests): the sender's one-off key pair and salt, random otherwise.
export async function encrypt(
  text: string,
  sub: { p256dh: string; auth: string },
  fixed: { pair: CryptoKeyPair; salt: Uint8Array } | null = null,
) {
  const theirs = unb64url(sub.p256dh);
  const pair =
    fixed?.pair ||
    ((await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as CryptoKeyPair);
  const salt = fixed?.salt || crypto.getRandomValues(new Uint8Array(16));
  const ours = new Uint8Array((await crypto.subtle.exportKey("raw", pair.publicKey)) as ArrayBuffer);
  const their = await crypto.subtle.importKey("raw", theirs, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(
    await crypto.subtle.deriveBits({ name: "ECDH", public: their } as any, pair.privateKey, 256),
  );
  const ikm = await hkdf(unb64url(sub.auth), shared, join(utf8("WebPush: info\0"), theirs, ours), 32);
  const cek = await hkdf(salt, ikm, utf8("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, utf8("Content-Encoding: nonce\0"), 12);
  const aes = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  // One record: the text and a 2 that marks it as the last.
  const body = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, aes, join(utf8(text), Uint8Array.of(2))),
  );
  return join(salt, Uint8Array.of(0, 0, 16, 0, ours.length), ours, body);
}

// ---------- devices ----------

// Only the browsers' own push services: the Worker posts to this address, so it can't be just any URL.
const HOSTS = [
  /^fcm\.googleapis\.com$/,
  /(^|\.)push\.apple\.com$/,
  /(^|\.)push\.services\.mozilla\.com$/,
  /(^|\.)notify\.windows\.com$/,
];
export function validSub(x: any): x is { endpoint: string; keys: { p256dh: string; auth: string } } {
  try {
    const u = new URL(String(x?.endpoint));
    if (u.protocol !== "https:" || u.port || u.href.length > 1000 || !HOSTS.some((h) => h.test(u.hostname)))
      return false;
    const key = unb64url(String(x.keys?.p256dh));
    return key.length === 65 && key[0] === 4 && unb64url(String(x.keys?.auth)).length === 16;
  } catch {
    return false;
  }
}

export async function addDevice(
  env: Env,
  x: { endpoint: string; keys: { p256dh: string; auth: string } },
  sid: string | null,
  home = false,
) {
  // The same phone at the old address is another device to the browser and would show everything twice. There's no
  // telling which one it was, so the oldest from the same push service (Apple, Google...) goes.
  const host = (s: { endpoint: string }) => new URL(s.endpoint).hostname;
  const sub: PushSub = {
    endpoint: x.endpoint,
    p256dh: x.keys.p256dh,
    auth: x.keys.auth,
    ...(sid ? { sid } : {}),
    ...(home ? { home } : {}),
    at: new Date().toISOString(),
  };
  await updatePush(env, (rec) => {
    const twin =
      home && !rec.subs.some((s) => s.endpoint === x.endpoint)
        ? rec.subs.find((s) => !s.home && host(s) === host(x))
        : null;
    rec.subs = [...rec.subs.filter((s) => s.endpoint !== sub.endpoint && s !== twin), sub].slice(-MAX_DEVICES);
  });
}
/** The phone app with this sign-in. Its address changes now and then; the one from before goes. */
export async function addApp(env: Env, app: Phone, token: string, sid: string) {
  const sub: PushSub = {
    endpoint: app === "ios" ? "apns:" + token.toLowerCase() : "fcm:" + token,
    app,
    sid,
    home: true,
    at: new Date().toISOString(),
  };
  await updatePush(env, (rec) => {
    if (rec.subs.some((s) => s.endpoint === sub.endpoint && s.sid === sid)) return false;
    rec.subs = [...rec.subs.filter((s) => s.endpoint !== sub.endpoint && !(s.app && s.sid === sid)), sub].slice(
      -MAX_DEVICES,
    );
  });
}
// Forget the devices that match (one turned off here, or the one signing out). Writes only when there is one.
export async function dropDevices(env: Env, match: (s: PushSub) => boolean) {
  await updatePush(env, (rec) => {
    const keep = rec.subs.filter((s) => !match(s));
    if (keep.length === rec.subs.length) return false;
    rec.subs = keep;
  });
}

type Outcome = "ok" | "gone" | "failed";
interface SendOptions {
  ttl?: number;
  urgent?: boolean;
}
/** Send to these devices, browsers and phone apps; what became of each, in their order. */
export async function sendAll(env: Env, subs: PushSub[], msg: Message, opts: SendOptions = {}): Promise<Outcome[]> {
  const v = subs.some((s) => !s.app) ? await vapid(env) : null;
  return Promise.all(
    subs.map((s) =>
      s.app === "android"
        ? sendFcm(env, s.endpoint.slice("fcm:".length), msg, opts)
        : s.app
          ? sendApns(env, s.endpoint.slice("apns:".length), msg, opts)
          : v
            ? sendTo(v, s, msg, opts)
            : "failed",
    ),
  );
}

// Send to one browser: "ok", "gone" (the browser dropped it, or it signed up with an older key pair) or "failed".
async function sendTo(
  v: Vapid,
  sub: PushSub,
  msg: Message,
  { ttl = 12 * 3600, urgent = false }: SendOptions,
): Promise<Outcome> {
  try {
    const res = await fetch(sub.endpoint, {
      method: "POST",
      headers: {
        Authorization: await authorization(v, sub.endpoint),
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
        TTL: String(ttl),
        Urgency: urgent ? "high" : "normal",
      },
      body: await encrypt(JSON.stringify(msg), { p256dh: sub.p256dh || "", auth: sub.auth || "" }),
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) return "ok";
    const why = (await res.text().catch(() => "")).slice(0, 200);
    console.log(`push refused by ${new URL(sub.endpoint).hostname}: ${res.status} ${why}`);
    return res.status === 404 || res.status === 410 || /VapidPkHashMismatch/.test(why) ? "gone" : "failed";
  } catch (e: any) {
    console.log("push failed:", String(e?.message || e));
    return "failed";
  }
}
