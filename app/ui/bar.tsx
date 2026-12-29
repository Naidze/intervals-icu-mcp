// The tab bar, as on the website (.tabs in shell.css): it floats over the page, with the third tab raised, and shrinks to
// icons while the page scrolls down (lib/bar.ts). More is always last, and lights up on a page without a tab.
// On iOS 26 and later it's made of Apple's own glass; elsewhere it has the card's colour, as on the website.
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from "expo-glass-effect";
import { useEffect } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { shrink, useSmall } from "../lib/bar";
import { useBar } from "../lib/tabs";
import { useTheme } from "../theme";
import { PageSign, SIGNED } from "./pagesign";
import { T } from "./parts";

const GLASS = isLiquidGlassAvailable() && isGlassEffectAPIAvailable();

/** at: the page that's showing, by the website's path. */
export function TabBar({ at, onPick, onMore }: { at: string; onPick: (page: string) => void; onMore: () => void }) {
  const t = useTheme(), { bar } = useBar(), { bottom } = useSafeAreaInsets(), small = useSmall(), still = useReducedMotion(), s = useSharedValue(0);
  useEffect(() => shrink(false), [at]);
  useEffect(() => { s.set(withTiming(small ? 1 : 0, { duration: still ? 0 : 250 })); }, [small, still]);
  const frame = useAnimatedStyle(() => ({ left: 12 + 44 * s.get(), right: 12 + 44 * s.get(), height: 64 - 12 * s.get() }));
  const word = useAnimatedStyle(() => ({ height: 14 * (1 - s.get()), marginTop: 3 * (1 - s.get()), opacity: 1 - s.get() }));
  const disc = useAnimatedStyle(() => ({ width: 50 - 6 * s.get(), height: 50 - 6 * s.get(), marginTop: -26 + 12 * s.get() }));
  const on = bar.includes(at) ? at : "more";
  return (
    <Animated.View accessibilityRole="tablist" style={[styles.bar, { bottom: bottom + 10 }, GLASS ? null : [styles.card, { backgroundColor: t.card, borderColor: t.line }], frame]}>
      {GLASS ? <GlassView isInteractive colorScheme={t.dark ? "dark" : "light"} style={[StyleSheet.absoluteFill, styles.glass]} /> : null}
      {[...bar, "more"].map((p, i) => {
        const mid = i === 2 && p !== "more", color = p === on ? t.accent : mid || GLASS ? t.ink : t.muted;
        return (
          <Pressable key={p} onPress={() => (p === "more" ? onMore() : onPick(p))} accessibilityRole="tab" accessibilityLabel={SIGNED[p].name} accessibilityState={{ selected: p === on }} hitSlop={mid ? { top: 18 } : undefined} style={({ pressed }) => [styles.tab, pressed && { opacity: 0.6 }]}>
            {mid ? (
              <Animated.View style={[styles.disc, { backgroundColor: t.accent, borderColor: GLASS ? "transparent" : t.bg, boxShadow: `0 6px 18px ${t.accent}66` }, disc]}><PageSign page={p} size={22} color={t.accentInk} /></Animated.View>
            ) : <PageSign page={p} size={22} color={color} />}
            <Animated.View style={[styles.word, word]}><T kind="small" color={color} numberOfLines={1} maxFontSizeMultiplier={1} style={styles.name}>{SIGNED[p].name}</T></Animated.View>
          </Pressable>
        );
      })}
    </Animated.View>
  );
}

/** The bar in small, for the settings. */
export function BarPreview({ of }: { of: { page: string; name: string }[] }) {
  const t = useTheme();
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ flexDirection: "row", paddingTop: 18, paddingBottom: 10, paddingHorizontal: 4, borderWidth: 1, borderColor: t.line, borderRadius: 12, backgroundColor: t.bg }}>
      {[...of, { page: "more", name: "More" }].map((p, i) => (
        <View key={p.page} style={{ flex: 1, minWidth: 0, alignItems: "center", gap: 3 }}>
          {i === 2 ? <View style={{ width: 40, height: 40, marginTop: -14, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: t.accent }}><PageSign page={p.page} size={20} color={t.accentInk} /></View> : <PageSign page={p.page} size={22} color={t.muted} />}
          <T kind="small" color={i === 2 ? t.ink : t.muted} numberOfLines={1} maxFontSizeMultiplier={1.2} style={{ fontSize: 11, lineHeight: 15, fontWeight: "600" }}>{p.name}</T>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { position: "absolute", flexDirection: "row", paddingVertical: 7, paddingHorizontal: 3 },
  card: { borderWidth: 1, borderRadius: 28, boxShadow: "0 10px 30px rgba(0, 0, 0, 0.18)" },
  glass: { borderRadius: 32 },
  tab: { flex: 1, minWidth: 0, alignItems: "center", justifyContent: "center" },
  disc: { borderRadius: 25, borderWidth: 4, alignItems: "center", justifyContent: "center" },
  word: { maxWidth: "100%", overflow: "hidden" },
  name: { fontSize: 11, lineHeight: 14, fontWeight: "600" },
});
