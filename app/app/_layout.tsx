import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SessionProvider, useSession } from "../lib/session";
import { useTheme } from "../theme";

function Screens() {
  const { token } = useSession(), t = useTheme();
  if (token === undefined) return null; // reading the keychain, a blink
  return (
    <Stack screenOptions={{ headerShown: false, headerTintColor: t.accent, headerStyle: { backgroundColor: t.bg }, headerShadowVisible: false, headerTitleStyle: { color: t.ink }, contentStyle: { backgroundColor: t.bg } }}>
      <Stack.Protected guard={!!token} redirectTo={{ name: "welcome" }}>
        <Stack.Screen name="(tabs)" />
      </Stack.Protected>
      <Stack.Protected guard={!token} redirectTo={{ name: "(tabs)" }}>
        <Stack.Screen name="welcome" />
      </Stack.Protected>
      <Stack.Screen name="exercise/[id]" options={{ headerShown: true, title: "", headerBackButtonDisplayMode: "minimal" }} />
      <Stack.Screen name="sample" />
    </Stack>
  );
}

export default function Layout() {
  return (
    <SessionProvider>
      <StatusBar style="auto" />
      <Screens />
    </SessionProvider>
  );
}
