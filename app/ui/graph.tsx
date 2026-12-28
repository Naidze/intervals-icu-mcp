// The day's workout as blocks: big across the screen, or small beside its name. With the ride's power and heart rate on
// top once it's done.
import { useState } from "react";
import { View } from "react-native";
import Svg, { Defs, G, Line, LinearGradient, Polygon, Polyline, Stop } from "react-native-svg";
import type { GraphData } from "../../src/watts/apptypes";
import { useTheme, zone } from "../theme";
import { T } from "./parts";

export function Graph({ g, height, small = false, label }: { g: GraphData; height: number; small?: boolean; label: string }) {
  const t = useTheme(), [w, setW] = useState(0);
  const top = small ? 0 : 26, h = height - top;
  const y = (v: number) => top + h - v * h;
  const line = (points: [number, number][]) => points.map(([px, py]) => `${px * w},${y(py)}`).join(" ");
  return (
    <View style={{ height }} onLayout={(e) => setW(e.nativeEvent.layout.width)} accessible accessibilityRole="image" accessibilityLabel={label}>
      {w ? (
        <Svg width={w} height={height}>
          <Defs>
            {t.zones.map((c, i) => (
              <LinearGradient key={i} id={`z${i + 1}`} x1="0" y1={top} x2="0" y2={height} gradientUnits="userSpaceOnUse">
                <Stop offset="0" stopColor={c} />
                <Stop offset="1" stopColor={c} stopOpacity={0.15} />
              </LinearGradient>
            ))}
          </Defs>
          {g.blocks.map((b, i) => {
            const x0 = b.x0 * w, x1 = Math.max(x0 + 0.8, b.x1 * w - (small ? 0 : 1));
            return <Polygon key={i} points={`${x0},${height} ${x0},${y(b.y0)} ${x1},${y(b.y1)} ${x1},${height}`} fill={small ? zone(t, b.zone) : `url(#z${b.zone})`} opacity={b.skip ? 0.3 : 1} />;
          })}
          {small ? null : (
            <G fill="none" strokeLinejoin="round">
              <Line x1={0} x2={w} y1={y(g.ref)} y2={y(g.ref)} stroke={t.muted} strokeWidth={1} strokeDasharray="3 5" opacity={0.6} />
              {g.hr?.map((l, i) => <Polyline key={"h" + i} points={line(l)} stroke={t.hr} strokeWidth={1.6} />)}
              {g.ride?.map((l, i) => <Polyline key={"r" + i} points={line(l)} stroke={t.ink} strokeWidth={2} />)}
            </G>
          )}
        </Svg>
      ) : null}
      {/* Under the ride's own line they couldn't be read. */}
      {small || !w || g.ride ? null : g.tags.map((tag) => (
        <T key={tag.text} kind="small" color={t.ink} maxFontSizeMultiplier={1.3} style={{ position: "absolute", left: Math.min(tag.x * w + 2, w - 70), top: y(tag.y) - 21, fontWeight: "700" }}>{tag.text}</T>
      ))}
    </View>
  );
}

/** What the two lines are. */
export function Legend({ g, run }: { g: GraphData; run: boolean }) {
  const t = useTheme();
  const key = (color: string, name: string) => (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
      <View style={{ width: 16, height: 3, borderRadius: 2, backgroundColor: color }} />
      <T kind="small">{name}</T>
    </View>
  );
  if (!g.ride && !g.hr) return null;
  return (
    <View style={{ flexDirection: "row", gap: 18, marginTop: 12 }}>
      {g.ride ? key(t.ink, run ? "Your pace" : "Your power") : null}
      {g.hr ? key(t.hr, "Heart rate") : null}
    </View>
  );
}
