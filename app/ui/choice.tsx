// A few options side by side, one of them picked.
import { Pressable, StyleSheet, View } from "react-native";
import { useTheme } from "../theme";
import { T } from "./parts";

export function Choice<V extends string | number>({ options, value, onPick }: { options: readonly (readonly [V, string])[]; value: V; onPick: (v: V) => void }) {
  const t = useTheme();
  return (
    <View style={[styles.box, { backgroundColor: t.soft }]}>
      {options.map(([v, label]) => (
        <Pressable key={v} onPress={() => onPick(v)} accessibilityRole="button" accessibilityState={{ selected: v === value }} style={[styles.option, v === value && { backgroundColor: t.card }]}>
          <T kind="note" color={v === value ? t.ink : t.muted} style={{ fontWeight: "600" }}>{label}</T>
        </Pressable>
      ))}
    </View>
  );
}
const styles = StyleSheet.create({
  box: { flex: 1, flexDirection: "row", borderRadius: 12, padding: 3 },
  option: { flex: 1, minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: 9 },
});
