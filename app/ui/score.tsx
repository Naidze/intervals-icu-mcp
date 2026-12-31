// A finished workout: its score, the debrief, rep by rep, and what the score and Garmin's training effect say.
import { View } from "react-native";
import type { DebriefLines, Effect, WorkoutData } from "../../src/watts/apptypes";
import { tone, useTheme, zone } from "../theme";
import { Pin } from "./graph";
import { T } from "./parts";

/** The score as a small badge, for lists. */
export function Badge({ of, tone }: { of: string; tone?: string }) {
  const t = useTheme();
  return (
    <View style={{ borderRadius: 5, paddingHorizontal: 4, paddingVertical: 1, backgroundColor: tone === "hi" ? t.accent : tone === "mid" ? zone(t, 4) : t.err }}>
      <T kind="small" maxFontSizeMultiplier={1.15} color={tone === "hi" ? t.accentInk : tone === "mid" ? "#222222" : t.card} style={{ fontSize: 11, lineHeight: 14, fontWeight: "700" }}>{of}</T>
    </View>
  );
}

/** What stood out, numbered as on the graph; the last ride like it; one tip. */
export function Debrief({ d, reps = false }: { d: DebriefLines; /** With the reps in between. */ reps?: boolean }) {
  const t = useTheme();
  return (
    <View style={{ marginTop: 18, marginBottom: 16 }}>
      <View style={{ gap: 12 }}>
        {d.highlights?.map((line) => <T key={line} kind="strong" color={t.accent}>{line}</T>)}
        {d.moments.map((m, i) => (
          <View key={i} style={{ flexDirection: "row", gap: 12 }}>
            <Pin n={i + 1} of={m.tone} />
            <View style={{ flex: 1 }}><T kind="strong">{m.title}</T><T kind="small" style={{ fontSize: 14, lineHeight: 21 }}>{m.text}</T></View>
          </View>
        ))}
      </View>
      {reps && d.reps ? <><Sub text={d.reps.target}>Rep by rep</Sub><Reps of={d.reps} /></> : null}
      {d.last ? (
        <>
          <Sub text={d.last.text}>{d.last.title}</Sub>
          <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 28, rowGap: 12 }}>
            {d.last.rows.map((r) => <View key={r.name} accessible><T kind="big" color={r.better ? t.accent : t.ink} style={{ fontSize: 19 }}>{r.value}</T><T kind="small">{r.name}</T></View>)}
          </View>
        </>
      ) : null}
      <T kind="text" style={{ marginTop: 20 }}>{d.tip}</T>
    </View>
  );
}
const Sub = ({ children, text }: { children: string; text: string }) => <T kind="strong" accessibilityRole="header" style={{ marginTop: 22, marginBottom: 10, fontWeight: "700" }}>{children}<T kind="small" style={{ fontWeight: "400" }}>  {text}</T></T>;

export function Reps({ of }: { of: NonNullable<DebriefLines["reps"]> }) {
  const t = useTheme(), at = (x: number) => `${Math.round(x * 1000) / 10}%` as const;
  return (
    <View style={{ gap: 8 }}>
      {of.rows.map((r) => (
        <View key={r.name} accessible style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <T kind="small" style={{ width: 34 }}>{r.name}</T>
          <View style={{ flex: 1, height: 10, borderRadius: 5, backgroundColor: t.soft }}>
            <View style={{ height: 10, borderRadius: 5, width: at(r.bar), backgroundColor: tone(t, r.tone) }} />
            <View style={{ position: "absolute", top: -3, bottom: -3, width: 2, left: at(of.mark), backgroundColor: t.ink }} />
          </View>
          <T kind="strong" style={{ minWidth: 52, fontSize: 14, textAlign: "right", fontVariant: ["tabular-nums"] }}>{r.power}</T>
          <T kind="small" style={{ minWidth: 62, textAlign: "right", fontVariant: ["tabular-nums"] }}>{r.more}</T>
        </View>
      ))}
    </View>
  );
}

export function EffectBars({ of }: { of: Effect }) {
  const t = useTheme();
  return (
    <View style={{ gap: 3 }}>
      <T kind="small" style={{ marginBottom: 2 }}><T kind="small" style={{ fontWeight: "700" }}>{of.title}</T>{of.text ? ` · ${of.text}` : ""}</T>
      {of.rows.map((r, i) => (
        <View key={r.name} accessible accessibilityLabel={`${r.name} ${r.value}, ${r.word}`} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <T kind="small" style={{ width: 72 }}>{r.name}</T>
          <View style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: t.soft }}><View style={{ height: 8, borderRadius: 4, width: `${Math.round(r.share * 100)}%`, backgroundColor: zone(t, i ? 5 : 3) }} /></View>
          <T kind="strong" style={{ fontSize: 13, width: 24, textAlign: "right" }}>{r.value}</T>
        </View>
      ))}
    </View>
  );
}

/** The score, the training effect and the rider's own rating, one under the other. */
export const Result = ({ of }: { of: NonNullable<NonNullable<WorkoutData["done"]>["result"]> }) => (
  <View style={{ gap: 16 }}>
    {of.score ? <View><T kind="text"><T kind="strong" style={{ fontWeight: "700" }}>{of.score.title}</T> {of.score.text}</T><T kind="small">{of.score.detail}</T></View> : null}
    {of.effect ? <EffectBars of={of.effect} /> : null}
    {of.rated ? <T kind="small">{of.rated}</T> : null}
  </View>
);
