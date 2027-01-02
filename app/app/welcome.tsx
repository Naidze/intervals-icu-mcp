// The way in: the top of the website's welcome page (src/watts/account/welcomepage.tsx), in its green, light or dark.
import { useState } from "react";
import { ActivityIndicator, Image, Linking, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { SITE, Trouble } from "../lib/api";
import { useSession } from "../lib/session";
import { useTheme } from "../theme";
import { T } from "../ui/parts";

const PALE = "#dcefe6",
  DEEP = "#14513b";
const SHOTS = {
  dark: require("../../public/watts-next/welcome/today-dark.webp"),
  light: require("../../public/watts-next/welcome/today-light.webp"),
};
export default function Welcome() {
  const t = useTheme(),
    { signIn, look } = useSession(),
    { top } = useSafeAreaInsets();
  const [busy, setBusy] = useState(false),
    [trouble, setTrouble] = useState("");
  const go = async () => {
    setBusy(true);
    setTrouble("");
    await signIn().catch((e) => setTrouble(e instanceof Trouble ? e.message : "Signing in didn't work. Try again."));
    setBusy(false);
  };
  const link = (name: string, path: string) => (
    <T
      kind="small"
      color={PALE}
      accessibilityRole="link"
      onPress={() => Linking.openURL(SITE + path)}
      style={styles.link}
    >
      {name}
    </T>
  );
  return (
    <View style={{ flex: 1, backgroundColor: DEEP }}>
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
        <Defs>
          <LinearGradient id="green" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#1f7a5a" />
            <Stop offset="1" stopColor={DEEP} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#green)" />
      </Svg>
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingTop: top + 24, paddingHorizontal: 20 }} bounces={false}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <Image
            source={require("../assets/icon.png")}
            style={styles.icon}
            accessibilityIgnoresInvertColors
            accessible={false}
          />
          <T kind="big" color="#fff">
            Watts Next
          </T>
        </View>
        <T accessibilityRole="header" color="#fff" maxFontSizeMultiplier={1.3} style={styles.title}>
          Know your{" "}
          <T color="#ffd34d" maxFontSizeMultiplier={1.3} style={styles.title}>
            next
          </T>
          {"\u00a0"}workout
        </T>
        <T color={PALE} style={{ marginTop: 16, fontSize: 19, lineHeight: 27 }}>
          A cycling and running plan that adapts to you every morning.
        </T>
        {trouble ? (
          <View style={styles.trouble}>
            <T kind="strong" color="#b3261e" accessibilityLiveRegion="polite">
              {trouble}
            </T>
          </View>
        ) : null}
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            columnGap: 20,
            rowGap: 6,
            marginTop: 28,
          }}
        >
          <Pressable
            onPress={go}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel="Sign in with Intervals.icu"
            accessibilityState={{ busy }}
            style={({ pressed }) => [styles.go, pressed && { opacity: 0.8 }]}
          >
            {busy ? (
              <ActivityIndicator color={DEEP} />
            ) : (
              <T kind="strong" color={DEEP} style={{ fontSize: 17 }}>
                Sign in with Intervals.icu
              </T>
            )}
          </Pressable>
          <Pressable onPress={look} accessibilityRole="button" hitSlop={6} style={{ paddingVertical: 12 }}>
            <T kind="strong" color="#fff" style={styles.link}>
              Look around a sample day
            </T>
          </Pressable>
        </View>
        <T kind="small" color={PALE} style={{ marginTop: 16, fontSize: 14, lineHeight: 21 }}>
          Signing in lets Watts Next read and change your training, sleep and recovery data on Intervals.icu, to plan
          your training. AI companies process some of it. You're asked to agree before it's used.{" "}
          {link("Privacy policy", "/privacy")} · {link("Terms of use", "/terms")}
        </T>
        <View style={styles.phone}>
          <Image
            source={t.dark ? SHOTS.dark : SHOTS.light}
            style={styles.shot}
            accessible
            accessibilityLabel="Today in Watts Next: ready to train, 84 out of 100, with a sweet spot ride planned"
          />
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  icon: { width: 42, height: 42, borderRadius: 11, borderWidth: 1, borderColor: "rgba(255,255,255,0.35)" },
  title: { marginTop: 36, fontSize: 43, lineHeight: 46, fontWeight: "700", letterSpacing: -1.3 },
  trouble: { marginTop: 24, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 10, backgroundColor: "#fff" },
  go: {
    minHeight: 54,
    minWidth: 250,
    paddingHorizontal: 22,
    borderRadius: 12,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
  link: { textDecorationLine: "underline", textDecorationColor: "rgba(255,255,255,0.5)" },
  phone: {
    width: 300,
    height: 400,
    alignSelf: "center",
    marginTop: 40,
    overflow: "hidden",
    borderTopLeftRadius: 42,
    borderTopRightRadius: 42,
  },
  // The picture is 390 by 800; the black edge is the phone's.
  shot: { width: 300, height: 598, borderWidth: 9, borderColor: "#0c0f0e", borderRadius: 42 },
});
