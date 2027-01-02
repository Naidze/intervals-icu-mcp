// "How do you feel?": a slider with five stops. Letting go saves; the words under it can be tapped too.
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { type Theme, tier, useTheme } from "../theme";
import { T } from "./parts";
import { Sideways } from "./sideways";
import { useWidth } from "./width";

const THUMB = 28;
const colour = (t: Theme, n: number) => (n === 5 ? t.accent : tier(t, n));
export function Feel({
  value,
  words,
  onPick,
  disabled,
  trouble,
}: {
  trouble: string;
  value: number | null;
  words: string[];
  onPick: (n: number) => void;
  disabled: boolean;
}) {
  const t = useTheme(),
    [w, box] = useWidth(),
    [at, setAt] = useState<number | null>(value);
  // Also back to what is saved once saving is over, or when it failed.
  useEffect(() => setAt(value), [value, disabled, trouble]);
  const stop = (x: number) => Math.min(5, Math.max(1, Math.round(((x - THUMB / 2) / (w - THUMB)) * 4) + 1));
  const pick = (x: number | null) => {
    if (x === null) return setAt(value);
    setAt(stop(x));
    onPick(stop(x));
  };
  const n = at ?? 3,
    c = at ? colour(t, at) : t.muted,
    x = ((n - 1) / 4) * (w - THUMB);
  return (
    <View>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <T kind="small">How do you feel?</T>
        <T
          kind="note"
          color={at ? c : t.muted}
          style={at ? { fontWeight: "700" } : { fontSize: 14, fontWeight: "500" }}
        >
          {at ? words[at - 1] : "Slide to pick"}
        </T>
      </View>
      <Sideways
        off={disabled}
        onDrag={(x) => setAt(stop(x))}
        onDrop={pick}
        onTap={pick}
        {...box}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="How do you feel"
        accessibilityValue={{ min: 1, max: 5, now: at ?? undefined, text: at ? words[at - 1] : "Not set" }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={(e) =>
          disabled || onPick(Math.min(5, Math.max(1, n + (e.nativeEvent.actionName === "increment" ? 1 : -1))))
        }
        style={{ height: 44, justifyContent: "center" }}
      >
        <View pointerEvents="none" style={{ height: 8, borderRadius: 4, backgroundColor: t.soft, overflow: "hidden" }}>
          {at && w ? (
            <Svg width={w} height={8}>
              <Defs>
                <LinearGradient id="feel" x1="0" y1="0" x2="1" y2="0">
                  {[1, 2, 3, 4, 5].map((k) => (
                    <Stop key={k} offset={(k - 1) / 4} stopColor={colour(t, k)} />
                  ))}
                </LinearGradient>
              </Defs>
              <Rect width={w} height={8} fill="url(#feel)" />
            </Svg>
          ) : null}
        </View>
        {w ? (
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              left: x,
              width: THUMB,
              height: THUMB,
              borderRadius: THUMB / 2,
              backgroundColor: "#fff",
              borderWidth: 4,
              borderColor: c,
              boxShadow: "0 1px 4px rgba(0,0,0,0.3)",
            }}
          />
        ) : null}
      </Sideways>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        {words.map((word, i) => (
          <Pressable
            key={word}
            disabled={disabled}
            onPress={() => {
              setAt(i + 1);
              onPick(i + 1);
            }}
            accessibilityRole="button"
            hitSlop={8}
            style={{
              minHeight: 24,
              justifyContent: "center",
              flex: i % 4 ? 1.2 : 1,
              alignItems: i === 0 ? "flex-start" : i === 4 ? "flex-end" : "center",
            }}
          >
            <T
              kind="small"
              maxFontSizeMultiplier={1.2}
              color={at === i + 1 ? c : t.muted}
              style={{ fontSize: 12.5, fontWeight: "600" }}
            >
              {word}
            </T>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
