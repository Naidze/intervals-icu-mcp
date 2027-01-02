// Connecting Garmin: its own page in the browser; what it brings back is handed in with this phone's sign-in.
import { useState } from "react";
import type { Send } from "../../src/watts/phone/apptypes";
import { fetchCode } from "./browser";
import { NOT_SAMPLE } from "./plan";
import { SAMPLE, useSession } from "./session";

const WRONG: Record<string, string> = { denied: "You didn't allow access on Garmin, so nothing was connected." };
export function useGarmin(send: (s: Send) => Promise<unknown>, say: (text: string) => void) {
  const { token } = useSession(),
    [away, setAway] = useState(false);
  const garmin = async () => {
    if (token === SAMPLE) return say(NOT_SAMPLE);
    setAway(true);
    try {
      const got = await fetchCode("/garmin/app", "garmin");
      if (got?.code) await send({ do: "garmin", way: "finish", code: got.code, secret: got.secret });
      else if (got) say(WRONG[got.err] || "Garmin didn't complete the connection. Try again in a minute.");
    } catch {
      say("The browser didn't open. Try again.");
    } finally {
      setAway(false);
    }
  };
  return { garmin, away };
}
