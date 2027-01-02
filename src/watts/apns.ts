// Notifications to the phone app on an iPhone, straight to Apple's push service (APNs) with the site's own key. Off
// until its three secrets are there: APNS_KEY (the text of the .p8 file), APNS_KEY_ID and APNS_TEAM_ID.
//
// Unlike a browser's messages (push.ts) these aren't encrypted for the phone alone: Apple can read them, as it can any
// app's. The privacy page says so.

import type { Message } from "./push.js";
import type { Env } from "../types.js";

const APP_ID = "cc.wattsnext.app";
// An app from TestFlight or the store has an address at the first, one put on the phone by Xcode at the second. The
// address doesn't tell which.
const HOSTS = ["api.push.apple.com", "api.sandbox.push.apple.com"];

export const apnsReady = (env: Env) => !!(env.APNS_KEY && env.APNS_KEY_ID && env.APNS_TEAM_ID);
/** An iPhone's address: hex. Apple says its length can change. */
export const isToken = (x: unknown): x is string =>
  typeof x === "string" && /^[0-9a-f]{64,200}$/i.test(x) && x.length % 2 === 0;

const b64url = (b: Uint8Array) =>
  btoa(String.fromCharCode(...b))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
const part = (o: unknown) => b64url(new TextEncoder().encode(JSON.stringify(o)));

// Apple wants the same pass used for 20 to 60 minutes.
const PASS_MS = 40 * 60000;
let pass: { text: string; at: number; of: string } | null = null;
async function passFor(env: Env, now = Date.now()) {
  const of = `${env.APNS_KEY_ID}.${env.APNS_TEAM_ID}.${env.APNS_KEY}`;
  if (pass?.of === of && now - pass.at < PASS_MS) return pass.text;
  // Pasted into Cloudflare, the file can lose its line breaks.
  const der = Uint8Array.from(atob(env.APNS_KEY!.replace(/-----[^-]+-----|\\n|\s/g, "")), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const text = `${part({ alg: "ES256", kid: env.APNS_KEY_ID!.trim() })}.${part({ iss: env.APNS_TEAM_ID!.trim(), iat: Math.floor(now / 1000) })}`;
  const sig = new Uint8Array(
    await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(text)),
  );
  pass = { text: `${text}.${b64url(sig)}`, at: now, of };
  return pass.text;
}

/** "gone": the app isn't on that phone any more, or its notifications have a new address. */
export async function sendApns(
  env: Env,
  token: string,
  msg: Message,
  { ttl = 12 * 3600 }: { ttl?: number } = {},
): Promise<"ok" | "gone" | "failed"> {
  if (!apnsReady(env)) return "failed";
  try {
    const headers = {
      authorization: "bearer " + (await passFor(env)),
      "apns-topic": APP_ID,
      "apns-push-type": "alert",
      "apns-priority": "10", // now, not when it suits the battery: they go with an hour of the day
      "apns-expiration": String(Math.floor(Date.now() / 1000) + ttl),
      "apns-collapse-id": msg.tag,
    };
    // `body` is where the app's notifications library looks for what isn't shown.
    const body = JSON.stringify({
      aps: { alert: { title: msg.title, body: msg.body }, sound: "default" },
      body: { path: msg.path },
    });
    for (const host of HOSTS) {
      const res = await fetch(`https://${host}/3/device/${token}`, {
        method: "POST",
        headers,
        body,
        signal: AbortSignal.timeout(8000),
      });
      if (res.ok) return "ok";
      const why = (await res.text().catch(() => "")).slice(0, 200);
      if (res.status === 410) return "gone";
      if (/BadDeviceToken/.test(why)) continue; // the other one's
      console.log(`push refused by ${host}: ${res.status} ${why}`);
      return "failed";
    }
    return "gone";
  } catch (e: any) {
    console.log("push to an iPhone failed:", String(e?.message || e));
    return "failed";
  }
}
