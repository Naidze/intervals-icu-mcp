import { Pressable, View } from "react-native";
import { useTheme } from "../theme";
import { T } from "./parts";

/** One of a few, side by side. wide: over the whole width. */
export function Seg<V extends string>({
  label,
  options,
  value,
  onPick,
  wide = false,
}: {
  label: string;
  options: readonly (readonly [V, string])[];
  value: V;
  onPick: (v: V) => void;
  wide?: boolean;
}) {
  const t = useTheme();
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={{ flexDirection: "row", padding: 3, borderRadius: 10, backgroundColor: t.soft }}
    >
      {options.map(([v, name]) => (
        <Pressable
          key={v}
          onPress={() => onPick(v)}
          hitSlop={{ top: 6, bottom: 6 }}
          accessibilityRole="radio"
          accessibilityState={{ checked: v === value }}
          style={[
            { paddingVertical: 6, paddingHorizontal: 14, borderRadius: 8 },
            wide && { flex: 1, paddingHorizontal: 4, alignItems: "center" },
            v === value && { backgroundColor: t.card, boxShadow: "0 1px 2px rgba(0,0,0,0.12)" },
          ]}
        >
          <T
            kind="small"
            color={v === value ? t.ink : t.muted}
            maxFontSizeMultiplier={1.2}
            style={{ fontSize: 14, lineHeight: 21, fontWeight: "600" }}
          >
            {name}
          </T>
        </Pressable>
      ))}
    </View>
  );
}
