import { useState } from "react";
import { Image, Linking, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { SITE, Trouble } from "../lib/api";
import { useSession } from "../lib/session";
import { useTheme } from "../theme";
import { Button, T } from "../ui/parts";

export default function Welcome() {
  const t = useTheme(), { signIn, look } = useSession();
  const [busy, setBusy] = useState(false), [trouble, setTrouble] = useState("");
  const go = async () => {
    setBusy(true);
    setTrouble("");
    await signIn().catch((e) => setTrouble(e instanceof Trouble ? e.message : "Signing in didn't work. Try again."));
    setBusy(false);
  };
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg, padding: 24 }}>
      <View style={{ flex: 1, justifyContent: "center", gap: 14 }}>
        <Image source={require("../assets/icon.png")} style={{ width: 72, height: 72, borderRadius: 16, marginBottom: 10 }} accessibilityIgnoresInvertColors />
        <T kind="title" accessibilityRole="header">Know what to train today</T>
        <T color={t.muted}>Your plan follows your sleep, your heart rate and how you feel.</T>
      </View>
      <View style={{ gap: 12 }}>
        {trouble ? <T kind="note" color={t.err} accessibilityLiveRegion="polite">{trouble}</T> : null}
        <Button main label="Sign in with Intervals.icu" onPress={go} busy={busy} />
        <Button label="See a sample day" onPress={look} />
        <T kind="small" style={{ textAlign: "center", marginTop: 4 }}>
          By signing in you agree to the <T kind="small" color={t.accent} onPress={() => Linking.openURL(SITE + "/terms")}>terms</T> and the <T kind="small" color={t.accent} onPress={() => Linking.openURL(SITE + "/privacy")}>privacy policy</T>.
        </T>
      </View>
    </SafeAreaView>
  );
}
