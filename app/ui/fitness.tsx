// Fitness from today to the goal: the plan as it is (dashed) and with a change, the changed days shaded.
import { useState } from "react";
import { View } from "react-native";
import Svg, { Circle, Line, Polyline, Rect } from "react-native-svg";
import type { SeasonData } from "../../src/watts/apptypes";
import { useTheme } from "../theme";
import { T } from "./parts";

const H = 190, TOP = 26, LEFT = 30, RIGHT = 10;
export function FitnessLines({ c }: { c: NonNullable<SeasonData["sim"]>["chart"] }) {
  const t = useTheme(), [w, setW] = useState(0), last = c.plan.length - 1, high = Math.max(c.high, c.low + 15);
  const x = (i: number) => LEFT + (i / Math.max(1, last)) * (w - LEFT - RIGHT), y = (v: number) => TOP + (1 - (v - c.low) / (high - c.low)) * (H - TOP - 8);
  const line = (l: number[]) => l.map((v, i) => `${x(i)},${y(v)}`).join(" ");
  const step = high - c.low <= 20 ? 5 : high - c.low <= 45 ? 10 : 20, grid: number[] = [];
  for (let v = Math.ceil(c.low / step) * step; v <= high; v += step) grid.push(v);
  const middle = c.band ? (x(c.band.from) + x(c.band.to)) / 2 : 0;
  const key = (name: string, dashed: boolean) => (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
      <Svg width={18} height={4}><Line x1={0} x2={18} y1={2} y2={2} stroke={dashed ? t.muted : t.accent} strokeWidth={dashed ? 2 : 3} strokeDasharray={dashed ? "4 3" : undefined} /></Svg>
      <T kind="small">{name}</T>
    </View>
  );
  return (
    <View style={{ marginTop: 6 }}>
      <View style={{ height: H }} onLayout={(e) => setW(e.nativeEvent.layout.width)} accessible accessibilityRole="image" accessibilityLabel={c.label}>
        {w ? (
          <>
            <Svg width={w} height={H}>
              {c.band ? <Rect x={x(c.band.from)} y={TOP - 4} width={Math.max(4, x(c.band.to) - x(c.band.from))} height={H - TOP - 4} rx={4} fill={t.soft} /> : null}
              {grid.map((v) => <Line key={v} x1={LEFT} x2={w - RIGHT} y1={y(v)} y2={y(v)} stroke={t.line} strokeWidth={1} />)}
              <Polyline points={line(c.plan)} fill="none" stroke={t.muted} strokeWidth={2} strokeDasharray="5 4" strokeLinejoin="round" />
              <Polyline points={line(c.change)} fill="none" stroke={t.accent} strokeWidth={3} strokeLinejoin="round" />
              <Circle cx={x(last)} cy={y(c.plan[last])} r={4} fill={t.muted} />
              <Circle cx={x(last)} cy={y(c.change[last])} r={5.5} fill={t.accent} />
            </Svg>
            {grid.map((v) => <T key={v} kind="small" maxFontSizeMultiplier={1.1} style={{ position: "absolute", left: 0, top: y(v) - 9 }}>{v}</T>)}
            {c.band ? <T kind="small" numberOfLines={1} color={t.ink} maxFontSizeMultiplier={1.1} style={{ position: "absolute", top: 0, left: Math.max(LEFT, Math.min(w - 110, middle - 55)), width: 110, textAlign: middle - 55 < LEFT ? "left" : middle + 55 > w ? "right" : "center", fontWeight: "600" }}>{c.band.label}</T> : null}
          </>
        ) : null}
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-between", paddingLeft: LEFT }}><T kind="small">{c.from}</T><T kind="small">{c.to}</T></View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 18, marginTop: 10 }}>{key("With your change", false)}{key("Plan as it is", true)}</View>
    </View>
  );
}
