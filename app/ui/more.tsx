// More: a sheet over the page you're on with every page that has no tab, as on the website (Tabs in src/watts/layout.tsx).
import { useEffect, useRef, useState } from "react";
import { Animated, Modal, PanResponder, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";
import { useGo } from "../lib/go";
import { useTheme } from "../theme";
import { T } from "./parts";

const PAGES: { name: string; open: string; icon: string }[] = [
  { name: "Readiness", open: "/readiness", icon: "M3 12h4l2.5-6 5 12 2.5-6h4" },
  { name: "Athlete profile", open: "/profile", icon: "M12 3l8.5 6.2-3.2 10H6.7l-3.2-10zM12 8l4 3-1.5 4.5h-4L8.5 11z" },
  { name: "Workouts", open: "/workouts", icon: "M4 20v-6M9 20V8M14 20v-9M19 20V4" },
  { name: "About you", open: "/about-you", icon: "M9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0M2.5 6a2 2 0 1 0 4 0 2 2 0 1 0-4 0M17.5 6a2 2 0 1 0 4 0 2 2 0 1 0-4 0M2.5 18a2 2 0 1 0 4 0 2 2 0 1 0-4 0M17.5 18a2 2 0 1 0 4 0 2 2 0 1 0-4 0M6.3 7l3.2 3.2M17.7 7l-3.2 3.2M6.3 17l3.2-3.2M17.7 17l-3.2-3.2" },
  { name: "Learn", open: "/learn", icon: "M12 6.5C10 5 7 4.5 3.5 4.5v13c3.5 0 6.5.5 8.5 2 2-1.5 5-2 8.5-2v-13C17 4.5 14 5 12 6.5zM12 6.5v13" },
  { name: "Settings", open: "/settings", icon: "M4 7h10M18 7h2M4 17h4M12 17h8M14 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0M8 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0" },
];
/** Pulled down this far, or this fast (points a millisecond), it closes. */
const FAR = 80, FAST = 0.8;

export function More({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useTheme(), go = useGo(), still = useReducedMotion(), { bottom } = useSafeAreaInsets(), { height } = useWindowDimensions();
  // shown: still there while it slides away. up: 0 below the screen, 1 in place. pull: how far a finger has it down.
  const [shown, setShown] = useState(open), up = useRef(new Animated.Value(0)).current, pull = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (open) {
      pull.setValue(0);
      setShown(true);
    }
    const move = Animated.timing(up, { toValue: open ? 1 : 0, duration: still ? 0 : open ? 260 : 180, useNativeDriver: true });
    move.start(({ finished }) => { if (finished && !open) setShown(false); });
    return () => move.stop();
  }, [open, still]);
  const close = useRef(onClose);
  close.current = onClose;
  const finger = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => g.dy > 8 && g.dy > Math.abs(g.dx),
    onPanResponderMove: (_, g) => pull.setValue(Math.max(0, g.dy)),
    onPanResponderRelease: (_, g) => (g.dy > FAR || g.vy > FAST ? close.current() : Animated.spring(pull, { toValue: 0, bounciness: 0, useNativeDriver: true }).start()),
    onPanResponderTerminate: () => Animated.spring(pull, { toValue: 0, bounciness: 0, useNativeDriver: true }).start(),
  })).current;
  return (
    <Modal visible={shown} transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(0,0,0,0.5)", opacity: up }]} />
      <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" />
      <Animated.View {...finger.panHandlers} accessibilityViewIsModal style={[styles.sheet, { maxHeight: height * 0.8, backgroundColor: t.card, borderColor: t.line, paddingBottom: bottom + 12, transform: [{ translateY: Animated.add(up.interpolate({ inputRange: [0, 1], outputRange: [height * 0.6, 0] }), pull) }] }]}>
        <View style={[styles.grab, { backgroundColor: t.line }]} />
        <ScrollView bounces={false} style={{ flexGrow: 0 }}>
          {PAGES.map((p, i) => (
            <Pressable key={p.name} onPress={() => { onClose(); go(p.open); }} accessibilityRole="link" style={({ pressed }) => [styles.row, { borderBottomColor: t.line, borderBottomWidth: i < PAGES.length - 1 ? 1 : 0 }, pressed && { opacity: 0.6 }]}>
              <Svg width={22} height={22} viewBox="0 0 24 24"><Path d={p.icon} fill="none" stroke={t.muted} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" /></Svg>
              <T kind="strong" style={{ flex: 1, fontSize: 16, lineHeight: 24 }}>{p.name}</T>
              <T color={t.muted} accessible={false} style={{ fontSize: 20 }}>›</T>
            </Pressable>
          ))}
        </ScrollView>
      </Animated.View>
    </Modal>
  );
}
const styles = StyleSheet.create({
  sheet: { width: "100%", maxWidth: 560, alignSelf: "center", paddingTop: 8, paddingHorizontal: 16, borderTopLeftRadius: 18, borderTopRightRadius: 18, borderWidth: 1, borderBottomWidth: 0 },
  grab: { width: 36, height: 4, borderRadius: 2, alignSelf: "center", marginBottom: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 14, paddingHorizontal: 4 },
});
