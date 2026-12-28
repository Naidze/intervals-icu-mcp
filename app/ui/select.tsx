// A field with one of many answers: a tap brings the list up from the bottom of the screen.
import { useState } from "react";
import { FlatList, Modal, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../theme";
import { Chevron, T } from "./parts";

const ROW = 52;
export function Select({ label, options, at, onPick, disabled, bare = false }: { label: string; /** Without its label above, as wide as its answer. */ bare?: boolean; options: string[]; at: number; onPick: (i: number) => void; disabled?: boolean }) {
  const t = useTheme(), [open, setOpen] = useState(false), { bottom } = useSafeAreaInsets();
  return (
    <View style={bare ? null : { flex: 1, gap: 6 }}>
      {bare ? null : <T kind="small" style={{ fontWeight: "600" }}>{label}</T>}
      <Pressable onPress={() => setOpen(true)} disabled={disabled} accessibilityRole="button" accessibilityLabel={`${label}: ${options[at] || "not picked"}`} style={({ pressed }) => [styles.field, { borderColor: t.line, backgroundColor: t.card, opacity: pressed || disabled ? 0.6 : 1 }]}>
        <T kind="text" numberOfLines={1} style={{ flex: bare ? undefined : 1, fontSize: 16 }}>{options[at]}</T>
        <Chevron color={t.muted} />
      </Pressable>
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <Pressable style={{ flex: 1 }} onPress={() => setOpen(false)} accessibilityRole="button" accessibilityLabel="Close" />
        <View style={[styles.sheet, { backgroundColor: t.card, borderColor: t.line, paddingBottom: bottom + 8 }]} accessibilityViewIsModal>
          <T kind="head" accessibilityRole="header" style={{ padding: 16, paddingBottom: 8 }}>{label}</T>
          <FlatList
            data={options}
            keyExtractor={(x, i) => i + x}
            getItemLayout={(_, i) => ({ length: ROW, offset: ROW * i, index: i })}
            initialScrollIndex={Math.max(0, at - 2)}
            renderItem={({ item, index }) => (
              <Pressable onPress={() => { setOpen(false); if (index !== at) onPick(index); }} accessibilityRole="button" accessibilityState={{ selected: index === at }} style={({ pressed }) => [styles.option, { borderTopColor: t.line }, pressed && { backgroundColor: t.soft }]}>
                <T kind="text" numberOfLines={1} style={{ flex: 1, fontSize: 16, fontWeight: index === at ? "600" : "400" }}>{item}</T>
                {index === at ? <T kind="strong" color={t.accent}>✓</T> : null}
              </Pressable>
            )}
          />
        </View>
      </Modal>
    </View>
  );
}
const styles = StyleSheet.create({
  field: { minHeight: 46, flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: 12, paddingRight: 14, borderRadius: 10, borderWidth: 1 },
  sheet: { maxHeight: "60%", borderTopLeftRadius: 18, borderTopRightRadius: 18, borderWidth: 1, borderBottomWidth: 0 },
  option: { height: ROW, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, borderTopWidth: 1 },
});
