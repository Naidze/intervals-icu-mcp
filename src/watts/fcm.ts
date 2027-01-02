// Notifications to the phone app on Android, through Google's Firebase Cloud Messaging. Off until its secret is there:
// FCM_KEY, the text of the key file of the Firebase project's service account (Settings, Service accounts).
//
// As with Apple's (apns.ts), Google can read these messages. The privacy page says so.

import type { Message } from "./push.js";
import type { Env } from "../types.js";

interface Account {
  project_id: string;
  client_email: string;
  private_key: string;
}
function account(env: Env): Account | null {
  try {
    const a = JSON.parse(env.FCM_KEY || "");
    return /^[a-z0-9-]+$/.test(a.project_id) && a.client_email && a.private_key ? a : null;
  } catch {
    return null;
  }
}
export const fcmReady = (env: Env) => !!account(env);
/** An Android phone's address. Google doesn't say how long it can be. */
export const isFcmToken = (x: unknown): x is string => typeof x === "string" && /^[\w:-]{20,1000}$/.test(x);

const b64url = (b: Uint8Array) =>
  btoa(String.fromCharCode(...b))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
const part = (o: unknown) => b64url(new TextEncoder().encode(JSON.stringify(o)));

// Google's pass is good for an hour.
const TOKEN_URL = "https://oauth2.googleapis.com/token";
let pass: { text: string; until: number; of: string } | null = null;
async function passFor(a: Account, now = Date.now()) {
  if (pass?.of === a.private_key && now < pass.until) return pass.text;
  const der = Uint8Array.from(atob(a.private_key.replace(/-----[^-]+-----|\\n|\s/g, "")), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, [
    "sign",
  ]);
  const at = Math.floor(now / 1000);
  const text = `${part({ alg: "RS256", typ: "JWT" })}.${part({ iss: a.client_email, scope: "https://www.googleapis.com/auth/firebase.messaging", aud: TOKEN_URL, iat: at, exp: at + 3600 })}`;
  const sig = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(text)));
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${text}.${b64url(sig)}`,
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Google's sign-in said ${res.status}`);
  const got = await res.json<{ access_token: string; expires_in: number }>();
  pass = { text: got.access_token, until: now + (got.expires_in - 300) * 1000, of: a.private_key };
  return pass.text;
}

/** "gone": the app isn't on that phone any more, or its notifications have a new address. */
export async function sendFcm(
  env: Env,
  token: string,
  msg: Message,
  { ttl = 12 * 3600 }: { ttl?: number } = {},
): Promise<"ok" | "gone" | "failed"> {
  const a = account(env);
  if (!a) return "failed";
  try {
    // Only data: then the app's notifications library shows it itself (`message` is the text, `body` what isn't shown),
    // and a tap opens its page the same way whether the app was open or not. A later one with the same tag replaces it.
    const data = {
      title: msg.title,
      message: msg.body,
      body: JSON.stringify({ path: msg.path }),
      tag: msg.tag,
      channelId: "coach",
    };
    const res = await fetch(`https://fcm.googleapis.com/v1/projects/${a.project_id}/messages:send`, {
      method: "POST",
      headers: { authorization: "Bearer " + (await passFor(a)), "content-type": "application/json" },
      body: JSON.stringify({ message: { token, data, android: { priority: "HIGH", ttl: `${ttl}s` } } }),
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) return "ok";
    const why = (await res.text().catch(() => "")).slice(0, 1000);
    if (/UNREGISTERED/.test(why)) return "gone";
    if (res.status === 401) pass = null;
    console.log(`push refused by Google: ${res.status} ${why.slice(0, 200)}`);
    return "failed";
  } catch (e: any) {
    console.log("push to an Android phone failed:", String(e?.message || e));
    return "failed";
  }
}
