import Constants from "expo-constants";
import { Alert, Linking, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { SITE } from "../../lib/api";
import { SAMPLE, useSession } from "../../lib/session";
import { useTheme } from "../../theme";
import { Button, Row, T } from "../../ui/parts";

export default function Account() {
  const t = useTheme(), { token, leave } = useSession(), sample = token === SAMPLE;
  const out = () => (sample ? leave() : Alert.alert("Sign out?", "Your plan and data stay on Watts Next.", [{ text: "Cancel", style: "cancel" }, { text: "Sign out", style: "destructive", onPress: leave }]));
  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 12, paddingBottom: 110 }}>
        <T kind="title" accessibilityRole="header" style={{ marginBottom: 18 }}>Account</T>
        <Row button="Open" onPress={() => Linking.openURL(SITE)}>Your plan, the coach and all settings are on the website for now. They come to the app step by step.</Row>
        <Row button={sample ? "Sign in" : "Sign out"} onPress={out}>{sample ? "You're looking at a sample day." : "Signed in with Intervals.icu on this phone."}</Row>
        <View style={{ flexDirection: "row", gap: 20, marginTop: 8 }}>
          <T kind="note" color={t.accent} onPress={() => Linking.openURL(SITE + "/privacy")}>Privacy</T>
          <T kind="note" color={t.accent} onPress={() => Linking.openURL(SITE + "/terms")}>Terms</T>
          <T kind="note">Version {Constants.expoConfig?.version}</T>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
