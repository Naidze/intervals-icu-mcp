// What is set, as on the website's Settings page (src/watts/settingsdata.ts). Changing it happens there for now, notifications
// aside: a row opens the page at that setting.
import Constants from "expo-constants";
import { useState } from "react";
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { SettingsData } from "../../../src/watts/apptypes";
import { useGo } from "../../lib/go";
import { useSettings } from "../../lib/plan";
import { SAMPLE, useSession } from "../../lib/session";
import { useTheme, zone } from "../../theme";
import { ActionRow, Button, Heading, PAD, Section, T } from "../../ui/parts";
import { Trouble } from "../../ui/workout";

export default function Account() {
  const t = useTheme(), { token, leave } = useSession(), { data, busy, trouble, clear, load } = useSettings(), go = useGo(), sample = token === SAMPLE, [pulled, setPulled] = useState(false);
  const out = () => (sample ? leave() : Alert.alert("Sign out?", "Your plan and data stay on Watts Next.", [{ text: "Cancel", style: "cancel" }, { text: "Sign out", style: "destructive", onPress: leave }]));
  const pull = async () => {
    setPulled(true);
    await load();
    setPulled(false);
  };
  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: t.bg }}>
      <Trouble text={trouble} onClose={clear} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: PAD, paddingTop: 20, paddingBottom: 110 }} refreshControl={<RefreshControl refreshing={pulled} onRefresh={pull} tintColor={t.muted} />}>
        {data?.state === "plan" ? <T kind="note" style={{ marginBottom: 4 }}>{data.who}</T> : null}
        <T kind="title" accessibilityRole="header">Settings</T>
        {data?.state === "plan" ? data.groups.map((g) => (
          <View key={g.title}>
            <Heading more={g.sub}>{g.title}</Heading>
            {g.rows.map((r) => (r.button ? <ActionRow key={r.name} title={r.name} text={r.text} button={r.button} onPress={() => go(r.open)} /> : <Value key={r.name} r={r} onPress={() => go(r.open)} />))}
          </View>
        )) : busy ? <ActivityIndicator style={{ marginVertical: 60 }} color={t.muted} /> : null}
        <Heading>Account</Heading>
        <ActionRow title={sample ? "Sign in" : "Sign out"} text={sample ? "You're looking at a sample day." : "Otherwise you stay signed in on this phone."} button={sample ? "Sign in" : "Sign out"} onPress={out} />
        <ActionRow title="Terms and privacy" text="What you agree to, and what happens with your data." side={<View style={{ flexDirection: "row", gap: 8 }}><Button label="Terms" onPress={() => go("/terms")} /><Button label="Privacy" onPress={() => go("/privacy")} /></View>} />
        <Section><T kind="small">Most settings open on watts-next.cc. This is version {Constants.expoConfig?.version} of the app.</T></Section>
      </ScrollView>
    </SafeAreaView>
  );
}

/** One setting and what it's on. */
function Value({ r, onPress }: { r: SettingsData["groups"][number]["rows"][number]; onPress: () => void }) {
  const t = useTheme();
  return (
    <Section style={{ paddingVertical: 0 }}>
      <Pressable onPress={onPress} accessibilityRole="link" accessibilityLabel={`${r.name}: ${r.value}`} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 54, opacity: pressed ? 0.6 : 1 })}>
        <T kind="strong" style={{ flex: 1, fontSize: 16 }}>{r.name}</T>
        {r.tone ? <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: zone(t, r.tone === "good" ? 3 : 5) }} /> : null}
        <T kind="note">{r.value}</T>
        <T kind="note" accessible={false}>›</T>
      </Pressable>
    </Section>
  );
}
