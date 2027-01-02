// A small box to tick, as the website's .chk.
import { Pressable, StyleSheet, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { useTheme } from "../theme";
import { T } from "./parts";

export function Tick({ name, on, onPress }: { name: string; on: boolean; onPress: () => void }) {
  const t = useTheme(),
    c = t.zones[4];
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      accessibilityLabel={name}
      style={({ pressed }) => [
        styles.tick,
        { borderColor: on ? c : t.line, backgroundColor: on ? c + "1a" : undefined, opacity: pressed ? 0.6 : 1 },
      ]}
    >
      <View style={[styles.box, { borderColor: on ? t.accent : t.muted, backgroundColor: on ? t.accent : undefined }]}>
        {on ? (
          <Svg width={9} height={7} viewBox="0 0 13 10">
            <Path
              d="M1.5 5l3.5 3.5L11.5 1.5"
              fill="none"
              stroke={t.accentInk}
              strokeWidth={2.6}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </Svg>
        ) : null}
      </View>
      <T kind="strong" style={{ fontSize: 14, lineHeight: 21 }}>
        {name}
      </T>
    </Pressable>
  );
}
const styles = StyleSheet.create({
  tick: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  box: { width: 13, height: 13, borderRadius: 3, borderWidth: 1, alignItems: "center", justifyContent: "center" },
});
