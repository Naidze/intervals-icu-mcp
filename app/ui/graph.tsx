// The day's workout as blocks: big across the screen, or small beside its name. With the ride's power and heart rate on
// top once it's done.
import { View } from "react-native";
import Svg, { Defs, G, LinearGradient, Polygon, Polyline, Stop } from "react-native-svg";
import type { GraphData, Tone } from "../../src/watts/phone/apptypes";
import { tone, useTheme, zone } from "../theme";
import { PAD, T } from "./parts";
import { useWidth } from "./width";

const PIN = 24;
/** The debrief's numbers over the graph, moved apart where they'd cover each other. */
function Pins({ of, w }: { of: NonNullable<GraphData["pins"]>; w: number }) {
  const at: number[] = [];
  [...of].sort((a, b) => a.x - b.x).forEach((p, i) => at.push(Math.max(p.x * w, 14, i ? at[i - 1] + PIN + 4 : 0)));
  for (let i = at.length - 1, last = w - 14; i >= 0; i--) last = (at[i] = Math.min(at[i], last)) - PIN - 4;
  return (
    <View style={{ height: 26 }}>
      {[...of]
        .sort((a, b) => a.x - b.x)
        .map((p, i) => (
          <View key={p.n} style={{ position: "absolute", left: at[i] - PIN / 2 }}>
            <Pin n={p.n} of={p.tone} />
          </View>
        ))}
    </View>
  );
}
export function Pin({ n, of }: { n: number; of: Tone }) {
  const t = useTheme();
  return (
    <View
      style={{
        width: PIN,
        height: PIN,
        borderRadius: PIN / 2,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: tone(t, of),
      }}
    >
      <T kind="small" color="#121414" maxFontSizeMultiplier={1.1} style={{ fontWeight: "700" }}>
        {n}
      </T>
    </View>
  );
}

/** The big one, from edge to edge. */
export function HeroGraph({ g, label, ride = true }: { g: GraphData; label: string; ride?: boolean }) {
  const [w, box] = useWidth(true),
    pins = ride ? g.pins : undefined;
  return (
    <View style={{ marginHorizontal: -PAD, marginTop: 20 }} {...box}>
      {pins?.length ? <View style={{ height: 26 }}>{w ? <Pins of={pins} w={w} /> : null}</View> : null}
      <Graph g={ride ? g : { ...g, ride: undefined, hr: undefined }} height={190} label={label} />
    </View>
  );
}

export function Graph({
  g,
  height,
  small = false,
  label,
}: {
  g: Pick<GraphData, "blocks"> & Partial<GraphData>;
  height: number;
  small?: boolean;
  label: string;
}) {
  const t = useTheme(),
    [w, box] = useWidth(!small);
  const top = small ? 1 : 21.5,
    h = height - top;
  const y = (v: number) => top + h - v * h;
  const line = (points: [number, number][]) => points.map(([px, py]) => `${px * w},${y(py)}`).join(" ");
  return (
    <View style={{ height }} {...box} accessible accessibilityRole="image" accessibilityLabel={label}>
      {w ? (
        <Svg width={w} height={height}>
          {small ? null : (
            <Defs>
              {t.zones.map((c, i) => (
                <LinearGradient key={i} id={`z${i + 1}`} x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0" stopColor={c} />
                  <Stop offset="1" stopColor={c} stopOpacity={0.12} />
                </LinearGradient>
              ))}
            </Defs>
          )}
          {g.blocks.map((b, i) => {
            const x0 = b.x0 * w,
              x1 = Math.max(x0 + 0.8, b.x1 * w - (small ? 0 : 0.3));
            return (
              <Polygon
                key={i}
                points={`${x0},${height} ${x0},${y(b.y0)} ${x1},${y(b.y1)} ${x1},${height}`}
                fill={small ? zone(t, b.zone) : `url(#z${b.zone})`}
                opacity={b.skip ? 0.3 : 1}
              />
            );
          })}
          {small ? null : (
            <G fill="none" strokeLinejoin="round">
              {g.hr?.map((l, i) => (
                <Polyline key={"h" + i} points={line(l)} stroke={t.hr} strokeWidth={1.4} opacity={0.8} />
              ))}
              {g.ride?.map((l, i) => (
                <Polyline key={"r" + i} points={line(l)} stroke={t.ink} strokeWidth={1.6} opacity={0.85} />
              ))}
            </G>
          )}
        </Svg>
      ) : null}
      {small || !w
        ? null
        : g.tags?.map((tag) => (
            <T
              key={tag.text}
              kind="small"
              color={t.ink}
              maxFontSizeMultiplier={1.3}
              style={{
                position: "absolute",
                left: Math.min(tag.x, 0.88) * w + 1,
                top: y(tag.y) - 20,
                fontWeight: "600",
              }}
            >
              {tag.text}
            </T>
          ))}
    </View>
  );
}

/** What the two lines are. */
export function Legend({ g, run }: { g: GraphData; run: boolean }) {
  const t = useTheme();
  const key = (color: string, name: string, line = true) => (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      <View
        style={
          line
            ? { width: 14, height: 2, backgroundColor: color }
            : { width: 11, height: 11, borderRadius: 3, backgroundColor: color, opacity: 0.32 }
        }
      />
      <T kind="small">{name}</T>
    </View>
  );
  if (!g.ride && !g.hr) return null;
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 16, rowGap: 4, marginTop: 12, marginBottom: 4 }}>
      {g.ride ? key(t.ink, `Your ${run ? "pace" : "power"} (30 s average)`) : null}
      {g.hr ? key(t.hr, "Heart rate") : null}
      {g.blocks.some((b) => b.skip) ? key(t.ink, "Not ridden", false) : null}
    </View>
  );
}
