// Step 1 of the app: the 3D athlete on a real phone. Every exercise, both bodies, two looks, and how smoothly it runs.
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, useState } from "react";
import { FlatList, Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { EXERCISES, exerciseById, needsText } from "../src/watts/exercises";
import { Athlete, type Look, type Who } from "./figure/Athlete";
import { type Theme, useTheme } from "./theme";

const SPEEDS = [[0, "Pause"], [0.5, "Slow"], [1, "Normal"]] as const;

function Pick<T extends string | number>({ options, value, onPick, theme }: { options: readonly (readonly [T, string])[]; value: T; onPick: (v: T) => void; theme: Theme }) {
  return (
    <View style={[styles.pick, { backgroundColor: theme.soft }]}>
      {options.map(([v, label]) => (
        <Pressable key={v} onPress={() => onPick(v)} accessibilityRole="button" accessibilityState={{ selected: v === value }} style={[styles.option, v === value && { backgroundColor: theme.card }]}>
          <Text style={{ color: v === value ? theme.ink : theme.muted, fontWeight: "600", fontSize: 14 }}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

function Screen() {
  const theme = useTheme(), list = useRef<FlatList>(null);
  const [id, setId] = useState("goblet"), [who, setWho] = useState<Who>("man"), [look, setLook] = useState<Look>("athlete"), [speed, setSpeed] = useState(1), [fps, setFps] = useState(0);
  const x = exerciseById(id)!;
  // wattsnext://exercise/pullup?who=woman&look=muscles
  useEffect(() => {
    const open = (url?: string | null) => {
      const m = /exercise\/(\w+)/.exec(url || ""), has = (s: string) => url!.includes(s);
      if (!m || !exerciseById(m[1])) return;
      setId(m[1]);
      setWho(has("who=woman") ? "woman" : "man");
      setLook(has("look=muscles") ? "muscles" : "athlete");
    };
    Linking.getInitialURL().then(open);
    const sub = Linking.addEventListener("url", (e) => open(e.url));
    return () => sub.remove();
  }, []);
  useEffect(() => {
    list.current?.scrollToIndex({ index: EXERCISES.indexOf(x), viewPosition: 0.5, animated: true });
  }, [x]);

  return (
    <SafeAreaView style={[styles.page, { backgroundColor: theme.bg }]}>
      <StatusBar style="auto" />
      <Text style={[styles.title, { color: theme.ink }]} numberOfLines={1}>{x.n}</Text>
      <Text style={[styles.sub, { color: theme.muted }]}>{needsText(x)}</Text>
      <Athlete id={id} who={who} look={look} speed={speed} theme={theme} onPace={setFps} style={styles.stage} />
      <Text style={[styles.pace, { color: theme.muted }]}>{speed && fps ? `${fps} frames a second` : "Drag to turn"}</Text>
      <View style={styles.row}>
        <Pick theme={theme} value={who} onPick={setWho} options={[["man", "Man"], ["woman", "Woman"]]} />
        <Pick theme={theme} value={look} onPick={setLook} options={[["athlete", "Athlete"], ["muscles", "Muscles"]]} />
      </View>
      <View style={styles.row}><Pick theme={theme} value={speed} onPick={setSpeed} options={SPEEDS} /></View>
      <FlatList
        ref={list}
        horizontal
        data={EXERCISES}
        keyExtractor={(e) => e.id}
        showsHorizontalScrollIndicator={false}
        style={styles.list}
        contentContainerStyle={styles.chips}
        onScrollToIndexFailed={({ index, averageItemLength }) => list.current?.scrollToOffset({ offset: index * averageItemLength, animated: false })}
        renderItem={({ item }) => (
          <Pressable onPress={() => setId(item.id)} accessibilityRole="button" accessibilityState={{ selected: item.id === id }} style={[styles.chip, { borderColor: theme.line, backgroundColor: theme.card }, item.id === id && { backgroundColor: theme.accent, borderColor: theme.accent }]}>
            <Text style={{ color: item.id === id ? theme.accentInk : theme.ink, fontSize: 15 }}>{item.n}</Text>
          </Pressable>
        )}
      />
    </SafeAreaView>
  );
}

export default function App() {
  return <SafeAreaProvider><Screen /></SafeAreaProvider>;
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  title: { fontSize: 28, fontWeight: "700", marginHorizontal: 20, marginTop: 12 },
  sub: { fontSize: 15, marginHorizontal: 20, marginTop: 2 },
  stage: { flex: 1 },
  pace: { textAlign: "center", fontSize: 13, marginBottom: 12, fontVariant: ["tabular-nums"] },
  row: { flexDirection: "row", gap: 12, marginHorizontal: 20, marginBottom: 12 },
  pick: { flex: 1, flexDirection: "row", borderRadius: 12, padding: 3 },
  option: { flex: 1, minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: 9 },
  list: { flexGrow: 0, marginBottom: 8 },
  chips: { paddingHorizontal: 20, gap: 8 },
  chip: { minHeight: 44, justifyContent: "center", paddingHorizontal: 16, borderRadius: 22, borderWidth: 1 },
});
