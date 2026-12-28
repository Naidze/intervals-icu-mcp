// Who is signed in: the session is kept in the phone's keychain (Android: Keystore), nowhere else.
import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import * as WebBrowser from "expo-web-browser";
import { createContext, type ReactNode, use, useEffect, useState } from "react";
import { signOut, SITE, tradeCode, Trouble } from "./api";
import { forget } from "./kept";
import { forgetAddress } from "./push";

const KEY = "session", BACK = "wattsnext://signin";
/** Stands in for a session while someone looks at the sample day. */
export const SAMPLE = "sample";

interface Session {
  /** undefined: not read yet. */
  token: string | null | undefined;
  signIn: () => Promise<void>;
  leave: () => void;
  look: () => void;
}
const Context = createContext<Session>(null!);
export const useSession = () => use(Context);

const WHY: Record<string, string> = {
  denied: "You didn't allow access on Intervals.icu, so you aren't signed in.",
  waiting: "Watts Next is full at the moment. Try again later.",
};

export function SessionProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>();
  useEffect(() => {
    SecureStore.getItemAsync(KEY).then(setToken, () => setToken(null));
  }, []);

  const signIn = async () => {
    // Only this app can use what the browser brings back: it proves itself with this secret (src/watts/appcode.ts).
    const verifier = [...Crypto.getRandomBytes(32)].map((b) => b.toString(16).padStart(2, "0")).join("");
    const challenge = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier);
    const r = await WebBrowser.openAuthSessionAsync(`${SITE}/login/intervals?app=${challenge}`, BACK);
    if (r.type !== "success") return; // closed by the rider
    const q = new URL(r.url).searchParams, code = q.get("code");
    if (!code) throw new Trouble(WHY[q.get("err") || ""] || "Signing in didn't work. Try again.");
    const fresh = await tradeCode(code, verifier);
    await SecureStore.setItemAsync(KEY, fresh, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY });
    setToken(fresh);
  };
  const leave = () => {
    if (token && token !== SAMPLE) signOut(token).catch(() => null);
    SecureStore.deleteItemAsync(KEY).catch(() => null);
    forget();
    forgetAddress();
    setToken(null);
  };
  return <Context value={{ token, signIn, leave, look: () => setToken(SAMPLE) }}>{children}</Context>;
}
