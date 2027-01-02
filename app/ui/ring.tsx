// Readiness from 0 to 100 as a ring in five steps; the step the score is in is bright, and a tick marks the score.
import { View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { tier, useTheme } from "../theme";
import { T } from "./parts";

const STEPS = [0, 25, 45, 65, 85, 100];
export function Ring({ score, step, size = 96 }: { score: number; step: number; size?: number }) {
  const t = useTheme(),
    r = size / 2 - 6,
    c = size / 2;
  const at = (v: number) => {
    const a = (v / 100) * 2 * Math.PI;
    return `${c + r * Math.sin(a)} ${c - r * Math.cos(a)}`;
  };
  const arc = (a: number, b: number) => `M ${at(a)} A ${r} ${r} 0 ${b - a > 50 ? 1 : 0} 1 ${at(b)}`;
  return (
    <View
      accessible
      accessibilityLabel={`Readiness ${score} of 100`}
      style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}
    >
      <Svg width={size} height={size} style={{ position: "absolute" }}>
        {[1, 2, 3, 4, 5].map((n) => (
          <Path
            key={n}
            d={arc(STEPS[n - 1] + 0.7, STEPS[n] - 0.7)}
            stroke={tier(t, n)}
            strokeWidth={9}
            fill="none"
            opacity={n === step ? 1 : 0.22}
          />
        ))}
        <Path
          d={arc(Math.max(0, score - 1.1), Math.min(99.9, score + 1.1))}
          stroke={t.ink}
          strokeWidth={9}
          fill="none"
        />
      </Svg>
      <T
        maxFontSizeMultiplier={1.1}
        color={tier(t, step)}
        style={{ fontSize: size * 0.29, lineHeight: size * 0.36, fontWeight: "700", fontVariant: ["tabular-nums"] }}
      >
        {score}
      </T>
    </View>
  );
}
