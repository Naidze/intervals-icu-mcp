// "Your 2026": the year as a full-screen story, as the website's player (yearPage in src/watts/progress/year.tsx, yearstory.ts).
// A tap goes on, on the left third back; a sideways swipe does the same, a swipe down closes it.
import { type Href, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { GestureDetector, useCompetingGestures, usePanGesture, useTapGesture } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";
import { Trouble } from "../../lib/api";
import { yearCards } from "../../lib/drawn";
import { save, share } from "../../lib/pictures";
import { useYear } from "../../lib/share";
import { useTheme } from "../../theme";
import { Drawing, Path2D, render } from "../../ui/drawing";
import { T } from "../../ui/parts";

const W = 1080,
  H = 1920,
  BAR = 68;
/** A card takes this long to draw itself, the rider type longer. While the year is read, that shows at least FIRST. */
const MS = 1900,
  TYPE_MS = 3000,
  FIRST = 900;

/** Milliseconds since `key` changed, drawing by drawing; stops at `until`. */
function useClock(key: unknown, until: number, off: boolean) {
  const [now, setNow] = useState({ key, ms: 0 });
  useEffect(() => {
    if (off) return;
    let raf = 0;
    const from = performance.now(),
      go = () => {
        const ms = Math.min(until, performance.now() - from);
        setNow({ key, ms });
        if (ms < until) raf = requestAnimationFrame(go);
      };
    raf = requestAnimationFrame(go);
    return () => cancelAnimationFrame(raf);
  }, [key, until, off]);
  return off ? until : now.key === key ? now.ms : 0;
}

export default function Year() {
  const { year } = useLocalSearchParams<{ year: string }>(),
    { data, trouble, load } = useYear(year),
    router = useRouter(),
    still = useReducedMotion();
  const { width, height } = useWindowDimensions(),
    { top, bottom } = useSafeAreaInsets(),
    wide = Math.min(width, ((height - BAR - top - bottom) * W) / H);
  const [at, setAt] = useState(0),
    [round, setRound] = useState(0),
    [waited, setWaited] = useState(still),
    [said, setSaid] = useState(""),
    [busy, setBusy] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setWaited(true), FIRST);
    return () => clearTimeout(t);
  }, []);
  const cards = data?.state === "plan" && waited ? data.cards : null,
    wrong = trouble || (data && data.state !== "plan" ? data.text : ""),
    few = /not enough training|still to come|sample/.test(wrong);
  const art = useMemo(() => yearCards(year, still, Path2D), [year, still]),
    card = cards?.[at],
    until = card ? (card.id === "type" ? TYPE_MS : MS) : 60000;
  const ms = useClock(card ? `${at} ${round}` : "wait", until, still || !!wrong);
  const of = useMemo(
    () => ({
      width: W,
      height: H,
      draw: (on: Parameters<typeof art.draw>[0]) =>
        card ? art.draw(on, card, ms / until) : art.wait(on, still ? 0 : ms),
    }),
    [art, card, ms, until, still],
  );

  const leave = () => (router.canGoBack() ? router.back() : router.replace("/" as Href));
  const show = (i: number) => {
    setSaid("");
    setAt(i);
    setRound((r) => r + 1);
  };
  const go = (by: number) => {
    if (cards && at + by >= 0 && at + by < cards.length) show(at + by);
  };
  // Each card comes in a little.
  const come = useSharedValue(1),
    coming = useAnimatedStyle(() => ({
      opacity: 0.35 + 0.65 * come.value,
      transform: [{ scale: 0.975 + 0.025 * come.value }],
    }));
  useEffect(() => {
    if (!card || still) return;
    come.value = 0;
    come.value = withTiming(1, { duration: 320 });
  }, [card, round, still]);
  const swipe = usePanGesture({
    disableReanimated: true,
    maxPointers: 1,
    minDistance: 20,
    onDeactivate: ({ translationX: x, translationY: y, canceled }) => {
      if (canceled) return;
      if (y > 110 && y > Math.abs(x) * 1.5) leave();
      else if (Math.abs(x) > 45) go(x < 0 ? 1 : -1);
    },
  });
  const tap = useTapGesture({ disableReanimated: true, onActivate: (e) => go(e.x < wide / 3 ? -1 : 1) });

  const act = async (
    what: string,
    wrong: string,
    out: (name: string, base64: string) => Promise<unknown>,
    done?: string,
  ) => {
    if (!card) return;
    setBusy(what);
    try {
      await out(
        `watts-next-${year}-${card.id}.png`,
        render({ width: W, height: H, draw: (on) => art.draw(on, card, 1) }),
      );
      if (done) setSaid(done);
    } catch (e) {
      setSaid(e instanceof Trouble ? e.message : wrong);
    } finally {
      setBusy("");
    }
  };
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: "#070909",
        paddingTop: top,
        paddingBottom: bottom,
        alignItems: "center",
        justifyContent: "center",
      }}
      onAccessibilityEscape={leave}
    >
      <View style={{ width: wide, height: (wide * H) / W }}>
        <GestureDetector gesture={useCompetingGestures(swipe, tap)}>
          <View
            collapsable={false}
            accessible
            accessibilityRole="adjustable"
            accessibilityLabel={
              wrong || (card ? `Card ${at + 1} of ${cards!.length}. ${card.say}` : "Adding up your year")
            }
            accessibilityActions={[
              { name: "increment", label: "Next card" },
              { name: "decrement", label: "Previous card" },
            ]}
            onAccessibilityAction={(e) => go(e.nativeEvent.actionName === "increment" ? 1 : -1)}
          >
            {wrong ? (
              <View style={{ width: wide, height: (wide * H) / W, borderRadius: 16, backgroundColor: "#1c2325" }} />
            ) : (
              <Animated.View style={coming}>
                <Drawing of={of} wide={wide} round={16} />
              </Animated.View>
            )}
          </View>
        </GestureDetector>
        {cards ? (
          <View pointerEvents="none" style={styles.dashes}>
            {cards.map((c, i) => (
              <View key={c.id} style={[styles.dash, i <= at && { backgroundColor: "#fff" }]} />
            ))}
          </View>
        ) : null}
        <Pressable
          onPress={leave}
          accessibilityRole="button"
          accessibilityLabel="Close"
          style={({ pressed }) => [styles.close, pressed && { opacity: 0.6 }]}
        >
          <View style={styles.x}>
            <Svg width={20} height={20} viewBox="0 0 24 24">
              <Path d="M6 6l12 12M18 6L6 18" stroke="#fff" strokeWidth={2.4} strokeLinecap="round" />
            </Svg>
          </View>
        </Pressable>
        {wrong ? (
          <View
            pointerEvents="box-none"
            style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center", gap: 18, padding: 32 }]}
          >
            <T color="#f4f6f5" style={{ textAlign: "center" }}>
              {wrong}
            </T>
            {few ? null : <Act label="Try again" main onPress={load} />}
          </View>
        ) : null}
      </View>
      <View
        style={{
          width: wide,
          height: BAR,
          paddingHorizontal: 14,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "flex-end",
          gap: 10,
        }}
      >
        <T
          kind="small"
          color="#b9c2c0"
          maxFontSizeMultiplier={1.2}
          style={{ flex: 1, fontSize: 14 }}
          accessibilityLiveRegion="polite"
        >
          {said}
        </T>
        {cards && at === cards.length - 1 ? <Act label="Again" onPress={() => show(0)} /> : null}
        {few ? null : (
          <Act
            label="Save"
            off={!card || !!busy}
            onPress={() =>
              act("save", "The picture couldn't be made. Take a screenshot instead.", save, "Saved to your photos.")
            }
          />
        )}
        {few ? null : (
          <Act
            label="Share"
            main
            off={!card || !!busy}
            onPress={() => act("share", "Sharing didn't work here. Save the card and post it from your photos.", share)}
          />
        )}
      </View>
    </View>
  );
}

/** A button on the dark, in light mode too. */
function Act({
  label,
  onPress,
  main = false,
  off = false,
}: {
  label: string;
  onPress: () => void;
  main?: boolean;
  off?: boolean;
}) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityState={{ disabled: off }}
      style={({ pressed }) => [
        styles.act,
        main ? { backgroundColor: t.accent, borderColor: t.accent } : { borderColor: "rgba(255,255,255,0.3)" },
        (off || pressed) && { opacity: 0.4 },
      ]}
    >
      <T
        kind="strong"
        color={main ? t.accentInk : "#f4f6f5"}
        maxFontSizeMultiplier={1.2}
        style={{ fontSize: 14, lineHeight: 21 }}
      >
        {label}
      </T>
    </Pressable>
  );
}
const styles = StyleSheet.create({
  dashes: { position: "absolute", top: 12, left: 14, right: 14, flexDirection: "row", gap: 4 },
  dash: {
    flex: 1,
    height: 3,
    borderRadius: 2,
    backgroundColor: "rgba(255,255,255,0.35)",
    boxShadow: "0 0 2px rgba(0,0,0,0.35)",
  },
  close: {
    position: "absolute",
    top: 24,
    right: 8,
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  x: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.32)",
  },
  act: {
    minHeight: 37,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
});
