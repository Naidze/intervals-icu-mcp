// While the server builds something: over the whole screen, with lines that take turns and a bar that slows down, as on the website.
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Animated, Easing, Modal, View } from "react-native";
import { useTheme } from "../theme";
import { T } from "./parts";

const TURN_MS = 2400;
export function Busy({ on, lines }: { on: boolean; lines: string[] }) {
  const t = useTheme(),
    [title, ...rest] = lines,
    [i, setI] = useState(0),
    bar = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!on) return;
    setI(0);
    bar.setValue(0);
    const run = Animated.timing(bar, {
        toValue: 1,
        duration: 60000,
        easing: Easing.out(Easing.poly(4)),
        useNativeDriver: true,
      }),
      tick = setInterval(() => setI((n) => n + 1), TURN_MS);
    run.start();
    return () => {
      clearInterval(tick);
      run.stop();
    };
  }, [on, bar]);
  return (
    <Modal visible={on} transparent animationType="fade" onRequestClose={() => {}}>
      <View
        style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24, backgroundColor: t.bg + "f0" }}
        accessibilityLiveRegion="polite"
        accessibilityViewIsModal
      >
        <View style={{ width: "100%", maxWidth: 320 }}>
          <ActivityIndicator size="large" color={t.accent} />
          <T kind="big" style={{ marginTop: 18, marginBottom: 6, textAlign: "center" }}>
            {title}
          </T>
          <T kind="note" style={{ minHeight: 66, textAlign: "center" }}>
            {rest.length ? rest[i % rest.length] : ""}
          </T>
          <View style={{ height: 4, borderRadius: 2, overflow: "hidden", backgroundColor: t.muted + "40" }}>
            <Animated.View
              style={{ height: 4, backgroundColor: t.accent, transformOrigin: "left", transform: [{ scaleX: bar }] }}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}
