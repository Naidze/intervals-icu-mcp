// The tiny graphs beside a number: its last two weeks, or last night's sleep stages as a ring.
import { View } from "react-native";
import Svg, { Path, Polyline } from "react-native-svg";
import { SLEEP } from "../theme";
import { useWidth } from "./width";

export function Spark({ of, color, height: H = 18 }: { of: [number, number][][]; color: string; height?: number }) {
  const [w, box] = useWidth();
  return (
    <View style={{ flex: 1, minWidth: 18, height: H }} {...box}>
      {w ? (
        <Svg width={w} height={H}>
          {of.map((l, i) => (
            <Polyline
              key={i}
              points={l.map(([x, y]) => `${1 + x * (w - 2)},${2 + (1 - y) * (H - 4)}`).join(" ")}
              fill="none"
              stroke={color}
              strokeWidth={1.6}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ))}
        </Svg>
      ) : null}
    </View>
  );
}

const COLOURS = Object.values(SLEEP),
  SIZE = 22,
  R = 8;
/** Deep, light, REM and awake, clockwise from the top. */
export function Stages({ of }: { of: number[] }) {
  const all = of.reduce((a, b) => a + b, 0);
  if (!all) return null;
  const at = (v: number) => `${SIZE / 2 + R * Math.sin(v * 2 * Math.PI)} ${SIZE / 2 - R * Math.cos(v * 2 * Math.PI)}`;
  let from = 0;
  return (
    <Svg width={SIZE} height={SIZE} style={{ marginLeft: "auto" }}>
      {of.map((v, i) => {
        const a = from + 0.015,
          b = (from += v / all) - 0.0001;
        return b > a ? (
          <Path
            key={i}
            d={`M ${at(a)} A ${R} ${R} 0 ${b - a > 0.5 ? 1 : 0} 1 ${at(b)}`}
            stroke={COLOURS[i]}
            strokeWidth={5}
            fill="none"
          />
        ) : null;
      })}
    </Svg>
  );
}
