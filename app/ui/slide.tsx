// A slider: a finger on it, or a tap (.lrange on the website).
import { View } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { useTheme } from "../theme";
import { Sideways } from "./sideways";
import { useWidth } from "./width";

const THUMB = 28;
/** bands: the zones' colours from easy to hard, instead of how far it is. */
export function Slide({
  label,
  text,
  value,
  min,
  max,
  step = 1,
  bands = false,
  onPick,
}: {
  label: string;
  text: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  bands?: boolean;
  onPick: (n: number) => void;
}) {
  const t = useTheme(),
    [w, box] = useWidth(),
    at = max > min ? (value - min) / (max - min) : 0;
  const to = (n: number) => {
      const x = Math.min(max, Math.max(min, min + Math.round((n - min) / step) * step));
      if (x !== value) onPick(x);
    },
    go = (x: number) => to(min + ((x - THUMB / 2) / (w - THUMB)) * (max - min));
  return (
    <Sideways
      onDrag={go}
      onTap={go}
      {...box}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ text }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={(e) => to(value + (e.nativeEvent.actionName === "increment" ? step : -step))}
      style={{ height: 44, justifyContent: "center", marginTop: 4 }}
    >
      <View pointerEvents="none" style={{ height: 8, borderRadius: 4, backgroundColor: t.line, overflow: "hidden" }}>
        {bands && w ? (
          <Svg width={w} height={8}>
            <Defs>
              <LinearGradient id="bands" x1="0" y1="0" x2="1" y2="0">
                {[2, 3, 4, 5].map((z, i) => (
                  <Stop key={z} offset={i / 3} stopColor={t.zones[z]} />
                ))}
              </LinearGradient>
            </Defs>
            <Rect width={w} height={8} fill="url(#bands)" />
          </Svg>
        ) : (
          <View style={{ width: `${at * 100}%`, height: 8, backgroundColor: t.accent }} />
        )}
      </View>
      {w ? (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            left: at * (w - THUMB),
            width: THUMB,
            height: THUMB,
            borderRadius: THUMB / 2,
            backgroundColor: "#fff",
            borderWidth: 4,
            borderColor: t.accent,
            boxShadow: "0 1px 4px rgba(0,0,0,0.3)",
          }}
        />
      ) : null}
    </Sideways>
  );
}
