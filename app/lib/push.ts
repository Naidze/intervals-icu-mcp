// Notifications on this phone: asking for them, the address the server sends to (src/watts/messages/apns.ts, fcm.ts), and what a tap opens.
import * as Notifications from "expo-notifications";
import * as SecureStore from "expo-secure-store";
import { useEffect } from "react";
import { Platform } from "react-native";
import { change } from "./api";

export const CAN = Platform.OS !== "web";
const KEY = "push";

// One that comes while the app is open shows too.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

/** Android files messages under a channel, which the rider can turn off in the phone's settings, and only asks once there is one. */
const channel = async () => {
  if (Platform.OS === "android")
    await Notifications.setNotificationChannelAsync("coach", {
      name: "Your coach",
      importance: Notifications.AndroidImportance.HIGH,
    });
};
/** Turned off in the phone's own settings; the app can't ask again. */
export const blocked = async () => {
  if (!CAN) return false;
  // Android says "denied" before anyone was asked too.
  const p = await Notifications.getPermissionsAsync();
  return p.status === "denied" && (p.granted || !p.canAskAgain);
};
/** Asks the rider, the first time. Null: they said no. */
export async function address(): Promise<string | null> {
  await channel();
  const { granted } = await Notifications.requestPermissionsAsync();
  return granted ? String((await Notifications.getDevicePushTokenAsync()).data) : null;
}
export const keepAddress = (a: string) =>
  SecureStore.setItemAsync(KEY, a, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY }).catch(
    () => null,
  );
export const forgetAddress = () => void SecureStore.deleteItemAsync(KEY).catch(() => null);

/** Restore the current sign-in’s registration even when the phone still has the same address. */
export async function renewAddress(token: string) {
  try {
    const was = CAN ? await SecureStore.getItemAsync(KEY) : null;
    if (!was || !(await Notifications.getPermissionsAsync()).granted) return;
    const now = String((await Notifications.getDevicePushTokenAsync()).data);
    // The rider may have switched notifications off while the phone fetched its address.
    if ((await SecureStore.getItemAsync(KEY)) !== was) return;
    await change("push", token, { do: "on", platform: Platform.OS, token: now });
    if (now !== was && (await SecureStore.getItemAsync(KEY)) === was) await keepAddress(now);
  } catch {} // the next start tries again
}

/** Opens a tapped message's page, also when the tap started the app. */
export function useTapped(ready: boolean, go: (open: string) => void) {
  const last = Notifications.useLastNotificationResponse();
  useEffect(() => {
    if (!ready || !last) return;
    const path = last.notification.request.content.data?.path;
    Notifications.clearLastNotificationResponse();
    if (typeof path === "string" && path.startsWith("/")) go(path);
  }, [ready, last, go]);
}
