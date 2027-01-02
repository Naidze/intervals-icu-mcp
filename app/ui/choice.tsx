// A few options side by side in a pill, one of them picked.
import { Pressable, StyleSheet, View } from "react-native";
import { useTheme } from "../theme";
import { T } from "./parts";
import { SportSign } from "./sign";
import type { Sign } from "../../src/watts/phone/apptypes";

/** wide: across the screen. signs: a sport's sign before its name. */
export function Choice<V extends string | number>({
  options,
  value,
  onPick,
  wide = false,
  disabled = false,
  signs,
}: {
  options: readonly (readonly [V, string])[];
  value: V;
  onPick: (v: V) => void;
  wide?: boolean;
  disabled?: boolean;
  signs?: readonly Sign[];
}) {
  const t = useTheme();
  return (
    <View style={[styles.box, { backgroundColor: t.card, borderColor: t.line }, wide && { alignSelf: "stretch" }]}>
      {options.map(([v, label], i) => {
        const on = v === value,
          color = on ? t.bg : t.muted;
        return (
          <Pressable
            key={v}
            onPress={() => onPick(v)}
            disabled={disabled}
            hitSlop={{ top: 6, bottom: 6 }}
            accessibilityRole="button"
            accessibilityState={{ selected: on, disabled }}
            style={[styles.option, wide && { flex: 1, paddingHorizontal: 4 }, on && { backgroundColor: t.ink }]}
          >
            {signs ? <SportSign s={signs[i]} color={color} size={16} /> : null}
            <T kind="small" color={color} numberOfLines={1} maxFontSizeMultiplier={1.3} style={{ fontWeight: "600" }}>
              {label}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}
const styles = StyleSheet.create({
  box: { flexDirection: "row", alignSelf: "flex-start", borderRadius: 999, borderWidth: 1, padding: 2 },
  option: {
    minHeight: 32,
    paddingHorizontal: 12,
    flexDirection: "row",
    gap: 5,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 999,
  },
});
