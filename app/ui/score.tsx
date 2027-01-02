// A finished workout: its score, the debrief, rep by rep, and what the score and Garmin's training effect say.
import { Fragment } from "react";
import { View } from "react-native";
import Svg, { Path } from "react-native-svg";
import type { DebriefLines, Effect, WorkoutData } from "../../src/watts/phone/apptypes";
import { tone, useTheme, zone } from "../theme";
import { Pin } from "./graph";
import { T } from "./parts";

/** The score as a small badge, for lists. */
export function Badge({ of, tone }: { of: string; tone?: string }) {
  const t = useTheme();
  return (
    <View
      style={{
        borderRadius: 5,
        paddingHorizontal: 4,
        paddingVertical: 1,
        backgroundColor: tone === "hi" ? t.accent : tone === "mid" ? zone(t, 4) : t.err,
      }}
    >
      <T
        kind="small"
        maxFontSizeMultiplier={1.15}
        color={tone === "hi" ? t.accentInk : tone === "mid" ? "#222222" : t.card}
        style={{ fontSize: 11, lineHeight: 14, fontWeight: "700" }}
      >
        {of}
      </T>
    </View>
  );
}

const TROPHY =
  "M8 4h8v6a4 4 0 0 1-8 0zM8 6H4.5v1A3.5 3.5 0 0 0 8 10.5M16 6h3.5v1a3.5 3.5 0 0 1-3.5 3.5M12 14v4M8.5 20h7M10 18h4";
/** What a ride was the best for in a long time. */
export function Bests({ of }: { of?: string[] }) {
  const t = useTheme();
  return of?.length ? (
    <View style={{ gap: 8 }}>
      {of.map((line) => {
        const [what, watts] = line.split(" · ");
        return (
          <View
            key={line}
            accessible
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              paddingVertical: 10,
              paddingHorizontal: 14,
              borderRadius: 12,
              backgroundColor: t.accent + "24",
            }}
          >
            <Svg width={22} height={22} viewBox="0 0 24 24">
              <Path
                d={TROPHY}
                fill="none"
                stroke={t.accent}
                strokeWidth={1.8}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </Svg>
            <T kind="strong" style={{ flex: 1 }}>
              {what}
            </T>
            <T kind="strong" color={t.accent} style={{ fontWeight: "700" }}>
              {watts}
            </T>
          </View>
        );
      })}
    </View>
  ) : null;
}

/** What stood out, numbered as on the graph; the last ride like it; one tip. */
export function Debrief({ d, reps = false }: { d: DebriefLines; /** With the reps in between. */ reps?: boolean }) {
  const t = useTheme();
  return (
    <View style={{ marginTop: 18, marginBottom: 16 }}>
      <View style={{ gap: 12 }}>
        <Bests of={d.highlights} />
        {d.moments.map((m, i) => (
          <View key={i} style={{ flexDirection: "row", gap: 12 }}>
            <Pin n={i + 1} of={m.tone} />
            <View style={{ flex: 1 }}>
              <T kind="strong">{m.title}</T>
              <T kind="small" style={{ fontSize: 14, lineHeight: 21 }}>
                {m.text}
              </T>
            </View>
          </View>
        ))}
      </View>
      {reps && d.reps ? (
        <>
          <Sub text={d.reps.target}>Rep by rep</Sub>
          <Reps of={d.reps} />
        </>
      ) : null}
      {d.last ? (
        <>
          <Sub text={d.last.text}>{d.last.title}</Sub>
          <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 28, rowGap: 12 }}>
            {d.last.rows.map((r) => (
              <View key={r.name} accessible>
                <T kind="big" color={r.better ? t.accent : t.ink} style={{ fontSize: 19 }}>
                  {r.value}
                </T>
                <T kind="small">{r.name}</T>
              </View>
            ))}
          </View>
        </>
      ) : null}
      <T kind="text" style={{ marginTop: 20 }}>
        {d.tip}
      </T>
    </View>
  );
}
const Sub = ({ children, text }: { children: string; text: string }) => (
  <T kind="strong" accessibilityRole="header" style={{ marginTop: 22, marginBottom: 10, fontWeight: "700" }}>
    {children}
    <T kind="small" style={{ fontWeight: "400" }}>
      {"  "}
      {text}
    </T>
  </T>
);

const Figures = ({ power, more }: { power: string; more: string }) => (
  <>
    <T kind="strong" style={{ minWidth: 52, fontSize: 14, textAlign: "right", fontVariant: ["tabular-nums"] }}>
      {power}
    </T>
    <T kind="small" style={{ minWidth: 62, textAlign: "right", fontVariant: ["tabular-nums"] }}>
      {more}
    </T>
  </>
);
export function Reps({ of }: { of: NonNullable<DebriefLines["reps"]> }) {
  const t = useTheme(),
    at = (x: number) => `${Math.round(x * 1000) / 10}%` as const;
  return (
    <View style={{ gap: 8 }}>
      {of.rows.map((r) => (
        <Fragment key={r.name}>
          {r.set ? (
            <View
              accessible
              style={{ flexDirection: "row", alignItems: "center", gap: 10, marginTop: r === of.rows[0] ? 0 : 10 }}
            >
              <T kind="strong" style={{ flex: 1, fontSize: 14 }}>
                {r.set.name}
              </T>
              <Figures power={r.set.power} more={r.set.more} />
            </View>
          ) : null}
          <View accessible style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <T kind="small" style={{ width: 34 }}>
              {r.name}
            </T>
            <View style={{ flex: 1, height: 10, borderRadius: 5, backgroundColor: t.soft }}>
              <View style={{ height: 10, borderRadius: 5, width: at(r.bar), backgroundColor: tone(t, r.tone) }} />
              <View
                style={{
                  position: "absolute",
                  top: -3,
                  bottom: -3,
                  width: 2,
                  left: at(of.mark),
                  backgroundColor: t.ink,
                }}
              />
            </View>
            <Figures power={r.power} more={r.more} />
          </View>
        </Fragment>
      ))}
    </View>
  );
}

export function EffectBars({ of }: { of: Effect }) {
  const t = useTheme();
  return (
    <View style={{ gap: 3 }}>
      <T kind="small" style={{ marginBottom: 2 }}>
        <T kind="small" style={{ fontWeight: "700" }}>
          {of.title}
        </T>
        {of.text ? ` · ${of.text}` : ""}
      </T>
      {of.rows.map((r, i) => (
        <View
          key={r.name}
          accessible
          accessibilityLabel={`${r.name} ${r.value}, ${r.word}`}
          style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
        >
          <T kind="small" style={{ width: 72 }}>
            {r.name}
          </T>
          <View style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: t.soft }}>
            <View
              style={{
                height: 8,
                borderRadius: 4,
                width: `${Math.round(r.share * 100)}%`,
                backgroundColor: zone(t, i ? 5 : 3),
              }}
            />
          </View>
          <T kind="strong" style={{ fontSize: 13, width: 24, textAlign: "right" }}>
            {r.value}
          </T>
        </View>
      ))}
    </View>
  );
}

/** The score, the training effect and the rider's own rating, one under the other. */
export const Result = ({ of }: { of: NonNullable<NonNullable<WorkoutData["done"]>["result"]> }) => (
  <View style={{ gap: 16 }}>
    {of.score ? (
      <View>
        <T kind="text">
          <T kind="strong" style={{ fontWeight: "700" }}>
            {of.score.title}
          </T>{" "}
          {of.score.text}
        </T>
        <T kind="small">{of.score.detail}</T>
      </View>
    ) : null}
    {of.effect ? <EffectBars of={of.effect} /> : null}
    {of.rated ? <T kind="small">{of.rated}</T> : null}
  </View>
);
