// The 3D map of what the coach knows, drawn by the website's own code (kgMap in lib/drawn.js): it turns slowly by itself, a
// finger turns it, and a tap on a dot says what it is.
import { useIsFocused } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg";
import type { AboutData, Paint } from "../../src/watts/phone/apptypes";
import { kgMap, type MapNode } from "../lib/drawn";
import { painted, useTheme } from "../theme";
import { Drawing } from "./drawing";
import { T } from "./parts";
import { Sideways } from "./sideways";

const HIGH = 440;
/** Radians a second; every frame is a new picture, so half of them do. */
const TURN = 0.21,
  EVERY = 30;

/** off: out of sight, so it needn't turn. */
export function KnowledgeMap({
  of,
  tip,
  off,
}: {
  of: Pick<AboutData, "count" | "branches">;
  tip: string;
  off: boolean;
}) {
  const t = useTheme(),
    here = useIsFocused(),
    still = useReducedMotion();
  const [wide, setWide] = useState(0),
    [turned, setTurned] = useState({ ry: 0.6, rx: -0.25 }),
    [held, setHeld] = useState(false),
    [sel, setSel] = useState<MapNode | null>(null);
  const from = useRef(turned),
    now = useRef(turned);
  now.current = turned;
  const map = useMemo(
    () =>
      kgMap({ count: of.count, branches: of.branches }, (name) =>
        name === "--accent-ink" ? t.accentInk : painted(t, name.replace("--", "") as Paint),
      ),
    [of, t],
  );
  useEffect(() => setSel(null), [of]);
  const turns = here && !still && !off && !held && !sel;
  useEffect(() => {
    if (!turns) return;
    let last = performance.now(),
      raf = requestAnimationFrame(function go(at) {
        raf = requestAnimationFrame(go);
        if (at - last < EVERY) return;
        const by = (Math.min(200, at - last) / 1000) * TURN;
        last = at;
        setTurned((x) => ({ ...x, ry: x.ry + by }));
      });
    return () => cancelAnimationFrame(raf);
  }, [turns]);
  // Drawn twice as fine for the browser's canvas; the phone draws it sharp at any size.
  const sketch = useMemo(
    () => ({
      width: wide * 2,
      height: HIGH * 2,
      draw: (on: { getContext: (kind: "2d") => any }) => {
        const c = on.getContext("2d");
        c.save();
        c.scale(2, 2);
        map.draw(c, wide, HIGH, turned.ry, turned.rx, sel);
        c.restore();
      },
    }),
    [map, wide, turned, sel],
  );
  const said = sel && map.say(sel);
  return (
    <View
      onLayout={(e) => setWide(Math.max(0, e.nativeEvent.layout.width - 2))}
      style={{
        height: HIGH + 2,
        borderWidth: 1,
        borderColor: t.line,
        borderRadius: 14,
        overflow: "hidden",
        backgroundColor: t.card,
      }}
    >
      <Svg width={wide} height={HIGH} style={{ position: "absolute" }}>
        <Defs>
          <RadialGradient id="glow" cx="50%" cy="45%" rx="46%" ry="46%">
            <Stop offset="0" stopColor={t.accent} stopOpacity={0.12} />
            <Stop offset="1" stopColor={t.accent} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width={wide} height={HIGH} fill="url(#glow)" />
      </Svg>
      <Sideways
        accessible
        accessibilityRole="image"
        accessibilityLabel={`A 3D map of the ${of.count} things your coach knows about you`}
        onDown={() => {
          from.current = now.current;
        }}
        onHold={() => setHeld(true)}
        onDrag={(_x, dx, dy) =>
          setTurned({
            ry: from.current.ry + dx * 0.008,
            rx: Math.max(-1.2, Math.min(1.2, from.current.rx + dy * 0.006)),
          })
        }
        onGone={() => setHeld(false)}
        onTap={(x, y) => setSel(map.at(x, y))}
      >
        {wide ? <Drawing of={sketch} wide={wide} /> : null}
      </Sideways>
      <T
        kind="small"
        pointerEvents="none"
        style={{ position: "absolute", top: 12, left: 16, fontSize: 12, lineHeight: 17 }}
      >
        {tip}
      </T>
      {said ? (
        <View
          pointerEvents="none"
          accessibilityLiveRegion="polite"
          style={{
            position: "absolute",
            left: 12,
            right: 12,
            bottom: 12,
            gap: 2,
            paddingVertical: 10,
            paddingHorizontal: 14,
            borderWidth: 1,
            borderColor: t.line,
            borderRadius: 12,
            backgroundColor: t.card + "eb",
          }}
        >
          <T kind="strong" style={{ fontSize: 14, lineHeight: 20, fontWeight: "700" }}>
            {said[0]}
          </T>
          <T kind="small" style={{ fontSize: 12, lineHeight: 17 }}>
            {said[1]}
          </T>
        </View>
      ) : null}
    </View>
  );
}
