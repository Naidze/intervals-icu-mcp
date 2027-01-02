// The whole plan as bars from edge to edge, as on the website: one a week, as tall as its load, in the colour of its
// phase, with a line for each phase under them.
import { View } from "react-native";
import Svg, { Defs, G, Line, LinearGradient, Rect, Stop } from "react-native-svg";
import type { PlanData } from "../../src/watts/phone/apptypes";
import { type Theme, useTheme, zone } from "../theme";
import { PAD, T } from "./parts";
import { useWidth } from "./width";

const ZONES: Record<string, number> = { base: 2, build: 3, peak: 5, taper: 4 };
export const phaseColor = (t: Theme, id: string) => (ZONES[id] ? zone(t, ZONES[id]) : t.accent);

const H = 180,
  TOP = 26,
  EDGE = 4,
  FOOT = 2;
export function Season({ p }: { p: PlanData }) {
  const t = useTheme(),
    [w, box] = useWidth(true),
    n = p.weeks.length,
    slot = (w - 2 * EDGE) / n,
    gap = n > 26 ? 2 : 3.5;
  // Phases that follow each other, with how many weeks each has.
  const runs = p.weeks.reduce<{ id: string; n: number }[]>(
    (l, x) => (l[l.length - 1]?.id === x.phase ? (l[l.length - 1].n++, l) : [...l, { id: x.phase, n: 1 }]),
    [],
  );
  const now = p.weeks.findIndex((x) => x.current),
    bar = (i: number) => ({ x: EDGE + i * slot + gap / 2, h: (p.weeks[i].height / 100) * (H - TOP - FOOT) }),
    top = (i: number) => H - FOOT - bar(i).h;
  const middle = now >= 0 ? bar(now).x + (slot - gap) / 2 : 0;
  // "Now" stands above the bars beside it, so that they don't run through the word.
  const word =
    now >= 0 ? Math.max(0, Math.min(...[now - 1, now, now + 1].filter((i) => i >= 0 && i < n).map(top)) - 24) : 0;
  const label = { position: "absolute", fontWeight: "600" } as const;
  return (
    <View style={{ marginHorizontal: -PAD, marginTop: 20 }}>
      <View
        style={{ height: H }}
        {...box}
        accessible
        accessibilityRole="image"
        accessibilityLabel={`${n} weeks${now >= 0 ? `, now in week ${p.weeks[now].n}` : ""}: ${runs.map((r) => `${r.n} of ${p.phases.find((x) => x.id === r.id)?.name.toLowerCase()}`).join(", ")}`}
      >
        {w ? (
          <>
            <Svg width={w} height={H}>
              <Defs>
                {p.phases.map((x) => (
                  <LinearGradient key={x.id} id={x.id} x1="0" y1="0" x2="0" y2="1">
                    <Stop offset="0" stopColor={phaseColor(t, x.id)} />
                    <Stop offset="1" stopColor={phaseColor(t, x.id)} stopOpacity={0.15} />
                  </LinearGradient>
                ))}
              </Defs>
              {p.weeks.map((x, i) => (
                <G key={x.n} opacity={x.past ? 0.42 : 1}>
                  <Rect x={bar(i).x} y={top(i)} width={slot - gap} height={bar(i).h} rx={3} fill={`url(#${x.phase})`} />
                </G>
              ))}
              {now >= 0 ? (
                <>
                  <Line x1={middle} x2={middle} y1={word + 21} y2={top(now)} stroke={t.muted} strokeWidth={1} />
                  <Rect
                    x={bar(now).x - 1}
                    y={top(now) - 1}
                    width={slot - gap + 2}
                    height={bar(now).h + 2}
                    rx={4}
                    fill="none"
                    stroke={t.ink}
                    strokeWidth={2}
                  />
                </>
              ) : null}
            </Svg>
            {now >= 0 ? (
              <T
                kind="small"
                color={t.ink}
                maxFontSizeMultiplier={1.15}
                style={[
                  label,
                  { width: 44, textAlign: "center", top: word, left: Math.max(EDGE, Math.min(w - 48, middle - 22)) },
                ]}
              >
                Now
              </T>
            ) : null}
            {p.race && now !== n - 1 ? (
              <T kind="small" color={t.ink} maxFontSizeMultiplier={1.15} style={[label, { right: EDGE, top: 0 }]}>
                Race
              </T>
            ) : null}
          </>
        ) : null}
      </View>
      <View style={{ flexDirection: "row", marginTop: 6, paddingHorizontal: EDGE }}>
        {runs.map((r, i) => (
          <View key={i} style={{ flex: r.n, paddingHorizontal: 1 }}>
            <View style={{ height: 3, backgroundColor: phaseColor(t, r.id) }} />
            <T kind="small" numberOfLines={1} maxFontSizeMultiplier={1.15} style={{ fontSize: 12, marginTop: 5 }}>
              {p.phases.find((x) => x.id === r.id)?.name}
            </T>
          </View>
        ))}
      </View>
    </View>
  );
}
