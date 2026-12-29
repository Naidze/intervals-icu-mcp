// Who is signed in: the session is kept in the phone's keychain (Android: Keystore), nowhere else.
import * as SecureStore from "expo-secure-store";
import { createContext, type ReactNode, use, useEffect, useState } from "react";
import { signOut, tradeCode, Trouble } from "./api";
import { fetchCode } from "./browser";
import { forgetHealth } from "./health";
import { forget } from "./kept";
import { forgetAddress } from "./push";
import { setLook } from "./look";
import { setTabs } from "./tabs";

const KEY = "session";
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
    const got = await fetchCode("/login/intervals", "signin");
    if (!got) return;
    if (!got.code) throw new Trouble(WHY[got.err] || "Signing in didn't work. Try again.");
    const fresh = await tradeCode(got.code, got.secret);
    await SecureStore.setItemAsync(KEY, fresh, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY });
    setToken(fresh);
  };
  const leave = () => {
    if (token && token !== SAMPLE) signOut(token).catch(() => null);
    SecureStore.deleteItemAsync(KEY).catch(() => null);
    forget();
    forgetAddress();
    forgetHealth();
    setTabs(null);
    setLook(null);
    setToken(null);
  };
  return <Context value={{ token, signIn, leave, look: () => setToken(SAMPLE) }}>{children}</Context>;
}
