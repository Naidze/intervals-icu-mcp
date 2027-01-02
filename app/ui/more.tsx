// More: a sheet over the page you're on with every page that has no tab, as on the website (Tabs in src/watts/ui/layout.tsx).
import { useEffect, useRef, useState } from "react";
import {
  Animated,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { type Href, useRouter } from "expo-router";
import { placeOf, useBar } from "../lib/tabs";
import { useTheme } from "../theme";
import { T } from "./parts";
import { PageSign, SIGNED } from "./pagesign";

/** The settings from the start, or at a part. */
const settings = (at: string): Href => ({ pathname: "/settings", params: at ? { part: at } : {} });
/** Pulled down this far, or this fast (points a millisecond), it closes. */
const FAR = 80,
  FAST = 0.8;

export function More({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useTheme(),
    router = useRouter(),
    pages = useBar().more.filter((p) => SIGNED[p]),
    still = useReducedMotion(),
    { bottom } = useSafeAreaInsets(),
    { height } = useWindowDimensions();
  // shown: still there while it slides away. up: 0 below the screen, 1 in place. pull: how far a finger has it down.
  const [shown, setShown] = useState(open),
    up = useRef(new Animated.Value(0)).current,
    pull = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (open) {
      pull.setValue(0);
      setShown(true);
    }
    const move = Animated.timing(up, {
      toValue: open ? 1 : 0,
      duration: still ? 0 : open ? 260 : 180,
      useNativeDriver: true,
    });
    move.start(({ finished }) => {
      if (finished && !open) setShown(false);
    });
    return () => move.stop();
  }, [open, still]);
  const go = (to: Href) => {
    onClose();
    router.navigate(to);
  };
  const close = useRef(onClose);
  close.current = onClose;
  const finger = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => g.dy > 8 && g.dy > Math.abs(g.dx),
      onPanResponderMove: (_, g) => pull.setValue(Math.max(0, g.dy)),
      onPanResponderRelease: (_, g) =>
        g.dy > FAR || g.vy > FAST
          ? close.current()
          : Animated.spring(pull, { toValue: 0, bounciness: 0, useNativeDriver: true }).start(),
      onPanResponderTerminate: () =>
        Animated.spring(pull, { toValue: 0, bounciness: 0, useNativeDriver: true }).start(),
    }),
  ).current;
  return (
    <Modal
      visible={shown}
      transparent
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
    >
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(0,0,0,0.5)", opacity: up }]} />
      <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" />
      <Animated.View
        {...finger.panHandlers}
        accessibilityViewIsModal
        style={[
          styles.sheet,
          {
            maxHeight: height * 0.8,
            backgroundColor: t.card,
            borderColor: t.line,
            paddingBottom: bottom + 12,
            transform: [
              {
                translateY: Animated.add(up.interpolate({ inputRange: [0, 1], outputRange: [height * 0.6, 0] }), pull),
              },
            ],
          },
        ]}
      >
        <View style={[styles.grab, { backgroundColor: t.line }]} />
        <ScrollView bounces={false} style={{ flexGrow: 0 }}>
          {pages.map((p, i) => (
            <Pressable
              key={p}
              onPress={() => go(p === "/settings" ? settings("") : placeOf(p))}
              accessibilityRole="link"
              style={({ pressed }) => [
                styles.row,
                { borderBottomColor: t.line, borderBottomWidth: i < pages.length - 1 ? 1 : 0 },
                pressed && { opacity: 0.6 },
              ]}
            >
              <PageSign page={p} size={22} color={t.muted} />
              <T kind="strong" style={{ flex: 1, fontSize: 16, lineHeight: 24 }}>
                {SIGNED[p].name}
              </T>
              <T color={t.muted} accessible={false} style={{ fontSize: 20 }}>
                ›
              </T>
            </Pressable>
          ))}
          <Pressable
            onPress={() => go(settings("tabs"))}
            accessibilityRole="link"
            style={({ pressed }) => [styles.edit, pressed && { opacity: 0.6 }]}
          >
            <T kind="note" style={{ fontSize: 14, lineHeight: 21, textDecorationLine: "underline" }}>
              Change your tabs
            </T>
          </Pressable>
        </ScrollView>
      </Animated.View>
    </Modal>
  );
}
const styles = StyleSheet.create({
  sheet: {
    width: "100%",
    maxWidth: 560,
    alignSelf: "center",
    paddingTop: 8,
    paddingHorizontal: 16,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    borderWidth: 1,
    borderBottomWidth: 0,
  },
  grab: { width: 36, height: 4, borderRadius: 2, alignSelf: "center", marginBottom: 12 },
  edit: { alignSelf: "center", paddingTop: 16, paddingBottom: 4, paddingHorizontal: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 14, paddingHorizontal: 4 },
});
