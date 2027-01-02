// Apple Health on this iPhone: asking for it, and sending the nights (lib/nights.ts) to the server (src/watts/readiness/apple.ts), which
// uses them where Garmin and Intervals.icu have nothing.
import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";
import { sendHealth } from "./api";
import { DAYS, nightsOf, type Raw } from "./nights";
import { pref, setPref } from "./prefs";

const native =
  Platform.OS === "ios"
    ? requireOptionalNativeModule<{
        available: () => boolean;
        ask: () => Promise<void>;
        read: (since: number) => Promise<Raw>;
      }>("AppleHealth")
    : null;
export const CAN = !!native?.available();

/** Two days more than are kept, so the first night is whole. */
const read = async () => nightsOf(await native!.read(Date.now() - (DAYS + 2) * 864e5), Date.now());
/** Shows Apple's page the first time, and reads. */
export async function connect() {
  await native!.ask();
  return read();
}
export const connected = () => setPref("health", { on: true });
export const forgetHealth = () => {
  sent = "";
  setPref("health", null);
};

let sent = "";
const WAIT = 4000;
/** Before Today is asked for: last night, when there's something new. Never keeps Today waiting for long, and never fails. */
export async function sendNights(token: string) {
  if (!CAN || !pref("health")?.on) return;
  const send = async () => {
    const nights = await read(),
      now = JSON.stringify(nights);
    if (now === sent) return;
    const x = await sendHealth<{ state: "on" | "off" }>(token, nights, true);
    if (x.state === "off") forgetHealth();
    else if (x.state === "on") sent = now;
  };
  // A locked phone doesn't let anyone read Apple Health: the next time then.
  await Promise.race([send().catch(() => null), new Promise((r) => setTimeout(r, WAIT))]);
}
