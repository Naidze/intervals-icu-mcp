// One exercise, shown by the 3D athlete. wattsnext://exercise/pullup?who=woman&look=muscles
import { Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { exerciseById, needsText } from "../../../src/watts/exercises";
import { Athlete, type Look, type Who } from "../../figure/Athlete";
import { useTheme } from "../../theme";
import { Choice } from "../../ui/choice";
import { T } from "../../ui/parts";

const SPEEDS = [[0, "Pause"], [0.5, "Slow"], [1, "Normal"]] as const;

export default function Exercise() {
  const theme = useTheme(), q = useLocalSearchParams<{ id: string; who?: string; look?: string }>();
  const [who, setWho] = useState<Who>(q.who === "woman" ? "woman" : "man"), [look, setLook] = useState<Look>(q.look === "muscles" ? "muscles" : "athlete"), [speed, setSpeed] = useState(1);
  const x = exerciseById(q.id);
  if (!x) return <View style={{ padding: 20 }}><T>There's no exercise by that name.</T></View>;
  return (
    <SafeAreaView edges={["bottom"]} style={{ flex: 1, backgroundColor: theme.bg }}>
      <Stack.Screen options={{ title: x.n }} />
      <T kind="note" style={{ textAlign: "center" }}>{needsText(x)}</T>
      <Athlete id={x.id} who={who} look={look} speed={speed} theme={theme} style={{ flex: 1 }} />
      <T kind="small" style={{ textAlign: "center", marginBottom: 12 }}>Drag to turn</T>
      <View style={styles.row}>
        <Choice value={who} onPick={setWho} options={[["man", "Man"], ["woman", "Woman"]]} />
        <Choice value={look} onPick={setLook} options={[["athlete", "Athlete"], ["muscles", "Muscles"]]} />
      </View>
      <View style={styles.row}><Choice value={speed} onPick={setSpeed} options={SPEEDS} /></View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: 12, marginHorizontal: 20, marginBottom: 12 },
});
