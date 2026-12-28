// What Today and any other day have in common: the lines on top, a workout's numbers and folds, what else the day holds.
import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
import type { Offer, Send, Sign, TodayData, WorkoutData } from "../../src/watts/apptypes";
import { useTheme } from "../theme";
import { Button, Fold, PAD, Section, T } from "./parts";
import { SportSign } from "./sign";
import { Steps } from "./steps";

export function Head({ line, title, text, side = null, sign = null }: { line: string; title: string; text: string; side?: ReactNode; sign?: Sign }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 14, paddingBottom: 18 }}>
      <View style={{ flex: 1, gap: 4 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}><SportSign s={sign} color={t.muted} size={18} /><T kind="note" style={{ flexShrink: 1 }}>{line}</T></View>
        <T kind="title" accessibilityRole="header">{title}</T>
        {text ? <T>{text}</T> : null}
      </View>
      {side}
    </View>
  );
}

export const Score = ({ of }: { of: string }) => (of ? <View accessible style={{ alignItems: "flex-end" }}><T kind="title">{of}</T><T kind="small">Score</T></View> : null);

export const Stats = ({ of }: { of: { value: string; name: string }[] }) => (
  <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 16, rowGap: 12, justifyContent: "space-between", paddingVertical: 16 }}>
    {of.map((s) => <View key={s.name} accessible><T kind="big" style={{ fontVariant: ["tabular-nums"] }}>{s.value}</T><T kind="small">{s.name}</T></View>)}
  </View>
);

/** A finished ride's or run's figures, three to a row. */
export const Numbers = ({ of }: { of: { value: string; name: string }[] }) =>
  of.length ? (
    <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: 14, marginTop: 20 }}>
      {of.map((x) => <View key={x.name} accessible style={{ width: "33.3%" }}><T kind="head" style={{ fontVariant: ["tabular-nums"] }}>{x.value}</T><T kind="small">{x.name}</T></View>)}
    </View>
  ) : null;

export const WorkoutFolds = ({ w, fuel = true }: { w: WorkoutData; fuel?: boolean }) => (
  <>
    <Fold name="Workout steps">
      {w.about ? <T kind="note" style={{ marginBottom: 16 }}>{w.about}</T> : null}
      <Steps of={w.steps} />
    </Fold>
    {fuel && w.fuel.length ? <Fold name="Fuel">{w.fuel.map((f) => <T key={f} kind="note" style={{ marginBottom: 8 }}>{f}</T>)}</Fold> : null}
  </>
);

export function Others({ title, of, send, busy }: { title: string; of: (TodayData["others"][number] & { offer?: Offer })[]; send?: (s: Send) => void; busy?: boolean }) {
  const t = useTheme();
  if (!of.length) return null;
  return (
    <Section style={{ gap: 14 }}>
      <T kind="strong">{title}</T>
      {of.map((o, i) => (
        <View key={i} style={{ gap: 8 }}>
          <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
            <SportSign s={o.sign} color={t.ink} size={22} />
            <View style={{ flex: 1 }}><T kind="strong" style={{ fontSize: 16 }}>{o.name}</T><T kind="note">{o.text}</T></View>
            {o.done ? <T kind="strong" color={t.accent} accessibilityLabel="Done">✓</T> : null}
          </View>
          {o.offer && send ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
              <T kind="small" style={{ flex: 1 }}>{o.offer.text}</T>
              <Button label={o.offer.button} onPress={() => send(o.offer!.send)} disabled={busy} />
            </View>
          ) : null}
        </View>
      ))}
    </Section>
  );
}

/** What went wrong; a tap takes it away. */
export function Trouble({ text, onClose }: { text: string; onClose: () => void }) {
  const t = useTheme();
  if (!text) return null;
  return (
    <Pressable onPress={onClose} accessibilityRole="button" accessibilityHint="Closes this message" style={{ marginHorizontal: PAD, marginVertical: 8, padding: 14, borderRadius: 12, backgroundColor: t.soft }}>
      <T kind="note" color={t.err} accessibilityLiveRegion="polite">{text}</T>
    </Pressable>
  );
}

/** What a tap just did. */
export function Said({ text }: { text: string }) {
  const t = useTheme();
  return text ? <View style={{ padding: 14, borderRadius: 12, backgroundColor: t.soft, marginBottom: 16 }}><T kind="note" color={t.ink} accessibilityLiveRegion="polite">{text}</T></View> : null;
}

/** Nothing to show yet: why, and maybe a button. */
export const Wait = ({ title, text, children }: { title: string; text: string; children?: ReactNode }) => (
  <View style={{ padding: PAD, paddingTop: 90, gap: 14 }}>
    <T kind="title" accessibilityRole="header">{title}</T>
    <T>{text}</T>
    {children}
  </View>
);
