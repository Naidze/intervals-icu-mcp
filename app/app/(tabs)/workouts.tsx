// Every exercise the 3D athlete can show, as the website's list of them (exercisesPage in src/watts/gympages.tsx).
import { useRouter } from "expo-router";
import { useMemo, useRef, useState } from "react";
import { FlatList, type FlatListInstance, Pressable, ScrollView, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";
import { AREAS, EXERCISES, type Exercise, MUSCLE, needsText } from "../../../src/watts/exercises";
import { MOVES } from "../../../src/watts/figure/poses";
import { useTheme } from "../../theme";
import { Choice } from "../../ui/choice";
import { Picture } from "../../ui/exercise";
import { PAD, T } from "../../ui/parts";

type Kind = keyof typeof AREAS;
const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const muscles = (x: Exercise) => MOVES[x.id].m.map((m) => MUSCLE[m]).join(", ");
// What a search looks through: also gym shorthand and the Lithuanian names.
const words = new Map(EXERCISES.map((x) => [x.id, plain([x.n, ...x.aka, needsText(x), muscles(x)].join(" "))]));
const find = (kind: Kind, area: string, search: string) => {
  const q = plain(search.trim()).split(/\s+/);
  return EXERCISES.filter((x) => x.mob === (kind === "mobility") && (!area || x.area === area) && q.every((w) => words.get(x.id)!.includes(w)));
};

export default function Exercises() {
  const t = useTheme(), router = useRouter(), [search, setSearch] = useState(""), [kind, setKind] = useState<Kind>("strength"), [area, setArea] = useState("");
  const list = useMemo(() => find(kind, area, search), [kind, area, search]), top = useRef<FlatListInstance>(null);
  const other = kind === "strength" ? "mobility" : "strength", unit = kind === "mobility" ? "move" : "exercise";
  // Another list starts at its top.
  const start = () => top.current?.scrollToOffset({ offset: 0, animated: false });
  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: t.bg }}>
      <View style={{ paddingHorizontal: PAD, paddingTop: 20, gap: 14 }}>
        <T kind="title" accessibilityRole="header">Exercises</T>
        <Choice value={kind} onPick={(k) => { setKind(k); setArea(""); start(); }} options={[["strength", "Strength"], ["mobility", "Mobility"]]} signs={["strength", "mobility"]} />
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10, height: 42, paddingLeft: 14, paddingRight: 8, borderRadius: 999, borderWidth: 1, borderColor: t.line, backgroundColor: t.card }}>
          <Svg width={15} height={15} viewBox="0 0 24 24"><Path d="M11 4a7 7 0 1 1 0 14 7 7 0 0 1 0-14zM16.2 16.2L21 21" fill="none" stroke={t.muted} strokeWidth={2.4} strokeLinecap="round" /></Svg>
          <TextInput value={search} onChangeText={(x) => { setSearch(x); start(); }} placeholder="Name, muscle or equipment" placeholderTextColor={t.muted} clearButtonMode="while-editing" autoCorrect={false} returnKeyType="search" accessibilityLabel="Search exercises" style={{ flex: 1, height: 42, padding: 0, fontSize: 16, color: t.ink }} />
        </View>
      </View>
      <ScrollView key={kind} horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ flexGrow: 0, flexShrink: 0 }} contentContainerStyle={{ gap: 6, paddingHorizontal: PAD, paddingTop: 10, paddingBottom: 8 }}>
        {[["", "All"], ...AREAS[kind]].map(([id, name]) => {
          const on = id === area;
          return (
            <Pressable key={id} onPress={() => { setArea(id); start(); }} hitSlop={{ top: 6, bottom: 6 }} accessibilityRole="button" accessibilityState={{ selected: on }} style={{ minHeight: 34, paddingHorizontal: 12, justifyContent: "center", borderRadius: 999, borderWidth: 1, borderColor: on ? t.ink : t.line, backgroundColor: on ? t.ink : t.card }}>
              <T kind="small" color={on ? t.bg : t.muted} maxFontSizeMultiplier={1.3} style={{ fontWeight: "600" }}>{name}</T>
            </Pressable>
          );
        })}
      </ScrollView>
      <FlatList
        ref={top}
        data={list}
        keyExtractor={(x) => x.id}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: PAD, paddingBottom: 110, gap: 12 }}
        ListHeaderComponent={<T kind="small" style={{ paddingTop: 6 }}>{list.length} {unit}{list.length === 1 ? "" : "s"} · working muscles in red</T>}
        ListEmptyComponent={<T kind="note">{find(other, "", search).length ? `Nothing here, but there is under ${other === "mobility" ? "Mobility" : "Strength"}.` : "No exercise like that."}</T>}
        renderItem={({ item }) => (
          <Pressable onPress={() => router.push(`/exercise/${item.id}`)} accessibilityRole="link" style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 14, padding: 8, paddingRight: 14, borderRadius: 14, borderWidth: 1, borderColor: t.line, backgroundColor: t.card, opacity: pressed ? 0.6 : 1 })}>
            <View style={{ width: 96 }}><Picture id={item.id} height={84} /></View>
            <View style={{ flex: 1 }}>
              <T kind="strong">{item.n}</T>
              <T kind="small">{muscles(item)}{item.kit.length ? <T kind="small" color={t.ink}> · needs {needsText(item).toLowerCase()}</T> : null}</T>
            </View>
          </Pressable>
        )}
      />
    </SafeAreaView>
  );
}
