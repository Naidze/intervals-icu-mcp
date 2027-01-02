// A graph the server worked out (ChartData in src/watts/phone/apptypes.ts): boxes, lines and dots, the words around them, and what
// a finger on it reads.
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import Svg, { Circle, Defs, G, Line, LinearGradient, Path, Polyline, Rect, Stop } from "react-native-svg";
import type { ChartData } from "../../src/watts/phone/apptypes";
import { painted, useTheme } from "../theme";
import { PAD, T } from "./parts";
import { Sideways } from "./sideways";
import { useWidth } from "./width";

/** Room for the numbers on the left. */
const LEFT = 30;
/** Around the drawing, so dots at the edge stay whole. */
const OUT = 8;
/** How long the numbers stay after the finger is gone. */
const STAY_MS = 2500;
const LABEL = 96;

export function Chart({ c }: { c: ChartData }) {
  const t = useTheme(),
    [w, box] = useWidth(c.wide && !c.scale),
    [at, setAt] = useState<number | null>(null);
  const h = c.height,
    X = (x: number) => x * w,
    Y = (y: number) => (1 - y) * h,
    color = (p: Parameters<typeof painted>[1]) => painted(t, p);
  const side = c.wide ? PAD : 0,
    tall = !!c.under?.some((u) => u.strong);
  const path = (l: [number, number][]) => l.map(([x, y]) => `${X(x)},${Y(y)}`).join(" ");

  // A tap or a finger moving sideways reads the nearest point; up and down still scrolls the page.
  const now = useRef({ w, points: c.points || [] }),
    gone = useRef<ReturnType<typeof setTimeout>>(undefined);
  now.current = { w, points: c.points || [] };
  useEffect(() => () => clearTimeout(gone.current), []);
  const see = (px: number) => {
    const { w, points } = now.current;
    clearTimeout(gone.current);
    if (!w || !points.length) return;
    if (points[0].until != null) {
      const index = points.findIndex((p) => px < p.until! * w);
      setAt(index < 0 ? points.length - 1 : index);
      return;
    }
    setAt(points.reduce((best, p, i) => (Math.abs(p.x * w - px) < Math.abs(points[best].x * w - px) ? i : best), 0));
  };
  const leave = () => {
    clearTimeout(gone.current);
    gone.current = setTimeout(() => setAt(null), STAY_MS);
  };
  const read = at != null ? c.points?.[at] : null;

  return (
    <View style={[{ marginTop: 8 }, c.wide && { marginTop: 20, marginHorizontal: -PAD }]}>
      {c.head ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 8, paddingHorizontal: side }}>
          {c.head.paint ? (
            <View
              style={{ width: 11, height: 11, borderRadius: 3, backgroundColor: color(c.head.paint), opacity: 0.34 }}
            />
          ) : null}
          <T kind="small">{c.head.text}</T>
        </View>
      ) : null}
      <View style={{ marginLeft: c.scale ? LEFT : 0 }}>
        <Sideways
          off={!c.points?.length}
          onDown={see}
          onDrag={see}
          onGone={leave}
          style={{ height: h }}
          {...box}
          accessible
          accessibilityRole="image"
          accessibilityLabel={c.label}
        >
          {w ? (
            <View pointerEvents="none" style={{ position: "absolute", left: -OUT, top: -OUT }}>
              <Svg width={w + 2 * OUT} height={h + 2 * OUT}>
                <Defs>
                  {c.lines?.map((l, i) =>
                    l.fill ? (
                      <LinearGradient key={i} id={`f${i}`} x1="0" y1="0" x2="0" y2="1">
                        <Stop offset="0" stopColor={color(l.paint)} stopOpacity={l.fill} />
                        <Stop offset="1" stopColor={color(l.paint)} stopOpacity={0.07} />
                      </LinearGradient>
                    ) : null,
                  )}
                </Defs>
                <G x={OUT} y={OUT}>
                  {c.rules?.map((r, i) => (
                    <Line
                      key={"r" + i}
                      x1={0}
                      x2={w}
                      y1={Y(r.y)}
                      y2={Y(r.y)}
                      stroke={color(r.paint || "line")}
                      strokeWidth={1}
                      strokeDasharray={r.dash ? "3 4" : undefined}
                    />
                  ))}
                  {c.boxes?.map((b, i) => (
                    <Rect
                      key={"b" + i}
                      x={X(b.x0)}
                      y={Y(b.y1)}
                      width={Math.max(2, X(b.x1) - X(b.x0))}
                      height={Math.max(0, Y(b.y0) - Y(b.y1))}
                      rx={b.round}
                      fill={color(b.paint)}
                      opacity={b.alpha ?? 1}
                    />
                  ))}
                  {c.lines?.map((l, i) =>
                    l.pieces.map((p, k) => (
                      <G key={`l${i}-${k}`}>
                        {l.fill && p.length ? (
                          <Path
                            d={`M${X(p[0][0])},${h} L${path(p).replace(/ /g, " L")} L${X(p[p.length - 1][0])},${h} Z`}
                            fill={`url(#f${i})`}
                          />
                        ) : null}
                        <Polyline
                          points={path(p)}
                          fill="none"
                          stroke={color(l.paint)}
                          strokeWidth={l.width}
                          strokeLinejoin="round"
                          strokeDasharray={l.dash ? "5 4" : undefined}
                        />
                      </G>
                    )),
                  )}
                  {c.dots?.map((d, i) => (
                    <G key={"d" + i} opacity={d.alpha ?? 1}>
                      {d.ring ? (
                        <Circle cx={X(d.x)} cy={Y(d.y)} r={d.size / 2 + 2} fill={d.ring === "card" ? t.card : t.bg} />
                      ) : null}
                      {d.hollow ? (
                        <Circle
                          cx={X(d.x)}
                          cy={Y(d.y)}
                          r={d.size / 2}
                          fill={t.card}
                          stroke={color(d.paint)}
                          strokeWidth={1.3}
                          strokeDasharray="2 2"
                        />
                      ) : (
                        <Circle cx={X(d.x)} cy={Y(d.y)} r={d.size / 2} fill={color(d.paint)} />
                      )}
                    </G>
                  ))}
                  {read ? (
                    <Line x1={X(read.x)} x2={X(read.x)} y1={0} y2={h} stroke={t.muted} strokeWidth={1} opacity={0.6} />
                  ) : null}
                </G>
              </Svg>
            </View>
          ) : null}
          {w
            ? c.tags?.map((g, i) => (
                <T
                  key={i}
                  kind="small"
                  color={color(g.paint || "ink")}
                  maxFontSizeMultiplier={1.15}
                  numberOfLines={1}
                  pointerEvents="none"
                  style={[
                    { position: "absolute", lineHeight: 17, fontWeight: g.paint === "muted" ? "400" : "600" },
                    g.edge
                      ? { left: X(g.x), top: (1 - g.y) * (h - 17) }
                      : { left: X(g.x) - 30, width: 60, textAlign: "center", top: Y(g.y) - 20 },
                  ]}
                >
                  {g.text}
                </T>
              ))
            : null}
          {c.scale?.map((s) => (
            <T
              key={s.text}
              kind="small"
              maxFontSizeMultiplier={1.1}
              numberOfLines={1}
              pointerEvents="none"
              style={{ position: "absolute", left: -LEFT, top: Y(s.y) - 8, fontSize: 12, lineHeight: 16 }}
            >
              {s.text}
            </T>
          ))}
          {read ? (
            <View
              pointerEvents="none"
              style={[
                {
                  position: "absolute",
                  top: 4,
                  maxWidth: "80%",
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: t.line,
                  backgroundColor: t.card,
                  paddingVertical: 7,
                  paddingHorizontal: 10,
                  boxShadow: "0 4px 14px rgba(0,0,0,0.12)",
                },
                read.x > 0.5 ? { right: w - X(read.x) + 10 } : { left: X(read.x) + 10 },
              ]}
            >
              <T kind="small" color={t.ink} style={{ fontWeight: "700" }}>
                {read.title}
              </T>
              {read.rows.map((r) => (
                <View key={r.name} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  {r.paint ? (
                    <View style={{ width: 9, height: 9, borderRadius: 3, backgroundColor: color(r.paint) }} />
                  ) : null}
                  <T kind="small" style={{ flexShrink: 1 }}>
                    {r.name}
                  </T>
                  <T kind="small" color={t.ink} style={{ fontWeight: "700" }}>
                    {r.value}
                  </T>
                </View>
              ))}
            </View>
          ) : null}
        </Sideways>
        {c.under ? (
          <View accessible={false} style={{ height: tall ? 60 : 20, marginTop: tall ? 8 : 6, marginHorizontal: side }}>
            {w
              ? c.under.map((u, i) => {
                  // Under its place in the drawing; the first and last line up with the edges.
                  const first = u.x === 0,
                    last = u.x === 1,
                    align = first ? "left" : last ? "right" : "center";
                  return (
                    <View
                      key={i}
                      style={[
                        { position: "absolute", width: LABEL },
                        first ? { left: 0 } : last ? { right: 0 } : { left: X(u.x) - side - LABEL / 2 },
                      ]}
                    >
                      {u.strong ? (
                        <T
                          kind="small"
                          color={t.ink}
                          maxFontSizeMultiplier={1.15}
                          style={{ textAlign: align, fontSize: 15, lineHeight: 20, fontWeight: "700" }}
                        >
                          {u.strong}
                        </T>
                      ) : null}
                      <T
                        kind="small"
                        maxFontSizeMultiplier={1.15}
                        numberOfLines={1}
                        style={{ textAlign: align, fontSize: 12, lineHeight: 17 }}
                      >
                        {u.text}
                      </T>
                      {u.more ? (
                        <T
                          kind="small"
                          maxFontSizeMultiplier={1.15}
                          style={{ textAlign: align, fontSize: 12, lineHeight: 17 }}
                        >
                          {u.more}
                        </T>
                      ) : null}
                    </View>
                  );
                })
              : null}
          </View>
        ) : null}
      </View>
      {c.legend ? (
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            columnGap: 16,
            rowGap: 4,
            marginTop: 8,
            marginBottom: 4,
            paddingHorizontal: side,
          }}
        >
          {c.legend.map((l) => (
            <View key={l.text} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <View
                style={[
                  { width: 11, height: 11, borderRadius: 3 },
                  l.hollow
                    ? { borderWidth: 1.5, borderStyle: "dashed", borderColor: color(l.paint) }
                    : { backgroundColor: color(l.paint) },
                ]}
              />
              <T kind="small">{l.text}</T>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}
