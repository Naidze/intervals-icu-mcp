// Going to a page of ours in the phone's browser and coming back with a code. Only this app can use the code: it proves
// itself with the secret whose hash it sent along (src/watts/phone/appcode.ts).
import * as Crypto from "expo-crypto";
import * as WebBrowser from "expo-web-browser";
import { SITE } from "./api";

/** path: "/login/intervals". back: "signin", the wattsnext:// address the page ends on. Null: closed by the rider. */
export async function fetchCode(
  path: string,
  back: string,
): Promise<{ code: string | null; err: string; secret: string } | null> {
  const secret = [...Crypto.getRandomBytes(32)].map((b) => b.toString(16).padStart(2, "0")).join("");
  const challenge = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, secret);
  const r = await WebBrowser.openAuthSessionAsync(`${SITE}${path}?app=${challenge}`, "wattsnext://" + back);
  if (r.type !== "success") return null;
  const q = new URL(r.url).searchParams;
  return { code: q.get("code"), err: q.get("err") || "", secret };
}
