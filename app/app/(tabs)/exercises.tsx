import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { FlatList, Pressable, StyleSheet, TextInput } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { EXERCISES, needsText } from "../../../src/watts/exercises";
import { useTheme } from "../../theme";
import { T } from "../../ui/parts";

export default function Exercises() {
  const t = useTheme(), router = useRouter(), [find, setFind] = useState("");
  const list = useMemo(() => EXERCISES.filter((x) => `${x.n} ${needsText(x)}`.toLowerCase().includes(find.trim().toLowerCase())), [find]);
  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: t.bg }}>
      <FlatList
        data={list}
        keyExtractor={(x) => x.id}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 110 }}
        ListHeaderComponent={
          <>
            <T kind="title" accessibilityRole="header" style={{ marginTop: 12 }}>Exercises</T>
            <TextInput value={find} onChangeText={setFind} placeholder="Search" placeholderTextColor={t.muted} clearButtonMode="while-editing" autoCorrect={false} returnKeyType="search" accessibilityLabel="Search exercises" style={{ height: 46, borderRadius: 12, paddingHorizontal: 14, fontSize: 17, marginVertical: 14, color: t.ink, backgroundColor: t.soft }} />
          </>
        }
        ListEmptyComponent={<T kind="note">No exercise by that name.</T>}
        renderItem={({ item }) => (
          <Pressable onPress={() => router.push(`/exercise/${item.id}`)} accessibilityRole="button" style={({ pressed }) => ({ minHeight: 60, justifyContent: "center", borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.line, opacity: pressed ? 0.6 : 1 })}>
            <T kind="strong">{item.n}</T>
            <T kind="note">{needsText(item)}</T>
          </Pressable>
        )}
      />
    </SafeAreaView>
  );
}
