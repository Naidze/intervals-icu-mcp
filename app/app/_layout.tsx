import { router, Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { type ComponentProps, useEffect } from "react";
import { useGo } from "../lib/go";
import { renewAddress, useTapped } from "../lib/push";
import { SAMPLE, SessionProvider, useSession } from "../lib/session";
import { useTheme } from "../theme";
import { BackBar } from "../ui/back";

/** A day or an exercise opened by a link still has the tabs under it, so there's a way back. */
export const unstable_settings = { anchor: "(tabs)" };

/** A screen on top of the tabs: only the way back above it. */
const BACK: ComponentProps<typeof Stack.Screen>["options"] = { headerShown: true, header: ({ navigation }) => <BackBar onBack={() => (navigation.canGoBack() ? navigation.goBack() : router.replace("/"))} /> };

function Screens() {
  const { token } = useSession(), t = useTheme(), mine = token && token !== SAMPLE ? token : null;
  useTapped(!!mine, useGo());
  useEffect(() => {
    if (mine) renewAddress(mine);
  }, [mine]);
  if (token === undefined) return null; // reading the keychain, a blink
  return (
    <>
      <StatusBar style={token ? "auto" : "light"} />{/* welcome is dark green, in light mode too */}
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: t.bg } }}>
        <Stack.Protected guard={!!token} redirectTo={{ name: "welcome" }}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="day/[date]" options={BACK} />
          <Stack.Screen name="library" options={BACK} />
          <Stack.Screen name="workout/[id]" options={BACK} />
          <Stack.Screen name="session/[id]" options={BACK} />
          <Stack.Screen name="follow/[id]" options={{ gestureEnabled: false }} />
          <Stack.Screen name="season" options={BACK} />
          <Stack.Screen name="form/[id]" options={BACK} />
          <Stack.Screen name="readiness" options={BACK} />
          <Stack.Screen name="profile" options={BACK} />
          <Stack.Screen name="settings" options={BACK} />
          <Stack.Screen name="notifications" options={BACK} />
        </Stack.Protected>
        <Stack.Protected guard={!token} redirectTo={{ name: "(tabs)" }}>
          <Stack.Screen name="welcome" />
        </Stack.Protected>
        <Stack.Screen name="exercise/[id]" options={BACK} />
        <Stack.Screen name="sample" />
      </Stack>
    </>
  );
}

export default function Layout() {
  return (
    <SessionProvider>
      <Screens />
    </SessionProvider>
  );
}
