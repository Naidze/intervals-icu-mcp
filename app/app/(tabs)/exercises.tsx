import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { Image, Pressable, SectionList, StyleSheet, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AREAS, EXERCISES, type Exercise, MUSCLE, needsText } from "../../../src/watts/exercises";
import { MOVES } from "../../../src/watts/figure/poses";
import { useTheme } from "../../theme";
import { Choice } from "../../ui/choice";
import { T } from "../../ui/parts";
import { still } from "../../ui/stills";

type Kind = keyof typeof AREAS;
const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const muscles = (x: Exercise) => MOVES[x.id].m.map((m) => MUSCLE[m]).join(", ");
// What a search looks through: also gym shorthand and the Lithuanian names.
const words = new Map(EXERCISES.map((x) => [x.id, plain([x.n, ...x.aka, needsText(x), muscles(x)].join(" "))]));
const groups = (kind: Kind, find: string) => {
  const q = plain(find.trim());
  return AREAS[kind].map(([area, title]) => ({ title, data: EXERCISES.filter((x) => x.mob === (kind === "mobility") && x.area === area && words.get(x.id)!.includes(q)) })).filter((g) => g.data.length);
};

export default function Exercises() {
  const t = useTheme(), router = useRouter(), [find, setFind] = useState(""), [kind, setKind] = useState<Kind>("strength");
  const list = useMemo(() => groups(kind, find), [kind, find]);
  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: t.bg }}>
      <View style={{ paddingHorizontal: 20, paddingBottom: 10 }}>
        <T kind="title" accessibilityRole="header" style={{ marginTop: 12 }}>Exercises</T>
        <TextInput value={find} onChangeText={setFind} placeholder="Name, muscle or equipment" placeholderTextColor={t.muted} clearButtonMode="while-editing" autoCorrect={false} returnKeyType="search" accessibilityLabel="Search exercises" style={{ height: 46, borderRadius: 12, paddingHorizontal: 14, fontSize: 17, marginVertical: 12, color: t.ink, backgroundColor: t.soft }} />
        <View style={{ flexDirection: "row" }}><Choice value={kind} onPick={setKind} options={[["strength", "Strength"], ["mobility", "Mobility"]]} /></View>
      </View>
      <SectionList
        sections={list}
        keyExtractor={(x) => x.id}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        stickySectionHeadersEnabled
        contentContainerStyle={{ paddingBottom: 110 }}
        ListEmptyComponent={<T kind="note" style={{ margin: 20 }}>{groups(kind === "strength" ? "mobility" : "strength", find).length ? `Nothing here, but there is under ${kind === "strength" ? "Mobility" : "Strength"}.` : "No exercise like that."}</T>}
        renderSectionHeader={({ section }) => (
          <View style={{ backgroundColor: t.bg, paddingHorizontal: 20, paddingTop: 14, paddingBottom: 6 }}>
            <T kind="strong" accessibilityRole="header">{section.title} <T kind="note">{section.data.length}</T></T>
          </View>
        )}
        renderItem={({ item, index }) => {
          const picture = still(item.id);
          return (
            <Pressable onPress={() => router.push(`/exercise/${item.id}`)} accessibilityRole="button" style={({ pressed }) => ({ marginHorizontal: 20, paddingVertical: 8, flexDirection: "row", alignItems: "center", gap: 14, borderTopWidth: index ? StyleSheet.hairlineWidth : 0, borderTopColor: t.line, opacity: pressed ? 0.6 : 1 })}>
              <View style={{ width: 76, height: 84, borderRadius: 12, backgroundColor: t.card, overflow: "hidden", alignItems: "center", justifyContent: "center" }}>
                {picture ? <Image source={picture} style={{ width: 70, height: 84 }} resizeMode="contain" accessible={false} /> : null}
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <T kind="strong">{item.n}</T>
                <T kind="note">{muscles(item)}</T>
                <T kind="small">{needsText(item)}</T>
              </View>
            </Pressable>
          );
        }}
      />
    </SafeAreaView>
  );
}
