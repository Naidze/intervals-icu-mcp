// The phone's own tab bar in small, for the settings: drawn as app/(tabs)/_layout.tsx has it, with Today open.
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from "expo-glass-effect";
import { SymbolView } from "expo-symbols";
import { Platform, StyleSheet, View } from "react-native";
import { LEFT, SIGNS } from "../lib/signs";
import { useTheme } from "../theme";
import { PageSign } from "./pagesign";
import { T } from "./parts";

const GLASS = isLiquidGlassAvailable() && isGlassEffectAPIAvailable(),
  DROID = Platform.OS === "android";
interface Tab {
  page: string;
  name: string;
}

export function BarPreview({ of }: { of: Tab[] }) {
  const t = useTheme(),
    all = [...of, { page: "more", name: "More" }];
  // From iOS 27 the third tab stands on glass of its own, on the left.
  const own = LEFT && of.length > 2 ? all[2] : null,
    rest = own ? all.filter((p) => p !== own) : all;
  const sign = ({ page }: Tab, size: number, on: boolean) => {
    const color = on ? t.accent : t.ink,
      s = SIGNS[page];
    if (!s || Platform.OS === "web") return <PageSign page={page} size={size} color={color} />;
    return (
      <SymbolView
        name={{ ios: on ? s.sf.selected : s.sf.default, android: s.md }}
        size={size}
        tintColor={color}
        weight="medium"
      />
    );
  };
  const back = (r: number) =>
    GLASS ? (
      <GlassView colorScheme={t.dark ? "dark" : "light"} style={[StyleSheet.absoluteFill, { borderRadius: r }]} />
    ) : (
      <View
        style={[
          StyleSheet.absoluteFill,
          { borderRadius: r, backgroundColor: t.card, borderWidth: DROID ? 0 : 1, borderColor: t.line },
        ]}
      />
    );
  return (
    <View
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
    >
      {own ? (
        <View style={styles.own}>
          {back(29)}
          {sign(own, 24, false)}
        </View>
      ) : null}
      <View style={[styles.bar, DROID && { height: 68 }]}>
        {back(DROID ? 12 : 29)}
        {rest.map((p, i) => (
          <View key={p.page} style={styles.tab}>
            {!i && !DROID ? (
              <View style={[StyleSheet.absoluteFill, { borderRadius: 25, backgroundColor: t.soft }]} />
            ) : null}
            <View style={DROID ? [styles.pill, !i && { backgroundColor: t.soft }] : styles.sign}>
              {sign(p, DROID ? 22 : 23, !i)}
            </View>
            <T
              kind="small"
              color={i ? t.ink : t.accent}
              numberOfLines={1}
              maxFontSizeMultiplier={1}
              style={DROID ? styles.word : styles.name}
            >
              {p.name}
            </T>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  own: { width: 58, height: 58, alignItems: "center", justifyContent: "center" },
  bar: { flex: 1, height: 58, flexDirection: "row", padding: 4 },
  tab: { flex: 1, minWidth: 0, alignItems: "center", justifyContent: "center", gap: 1 },
  sign: { height: 26, justifyContent: "center" },
  name: { fontSize: 10, lineHeight: 12, fontWeight: "600" },
  pill: { width: 52, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  word: { fontSize: 12, lineHeight: 16, fontWeight: "500" },
});
