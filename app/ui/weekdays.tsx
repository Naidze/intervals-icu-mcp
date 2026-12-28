// One week of the plan: its name with arrows to the weeks beside it, and a line for each session.
import { Pressable, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import type { PlanLine, PlanWeek } from "../../src/watts/apptypes";
import { useTheme } from "../theme";
import { Section, T } from "./parts";
import { SportSign } from "./sign";

function Arrow({ to, off, onPress }: { to: "back" | "on"; off: boolean; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} disabled={off} accessibilityRole="button" accessibilityLabel={to === "on" ? "Next week" : "Week before"} accessibilityState={{ disabled: off }} style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: t.soft, opacity: off ? 0.35 : pressed ? 0.6 : 1 })}>
      <Svg width={18} height={18} viewBox="0 0 24 24"><Path d={to === "on" ? "M9 5l7 7-7 7" : "M15 5l-7 7 7 7"} stroke={t.ink} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg>
    </Pressable>
  );
}

export const WeekHead = ({ w, onMove, first, last }: { w: PlanWeek; onMove: (by: 1 | -1) => void; first: boolean; last: boolean }) => (
  <Section style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
    <View style={{ flex: 1 }} accessibilityLiveRegion="polite">
      <T kind="big" accessibilityRole="header">{w.title}{w.current ? <T kind="note">  now</T> : null}</T>
      <T kind="note">{w.text}</T>
      <T kind="note">{w.total}</T>
    </View>
    <Arrow to="back" off={first} onPress={() => onMove(-1)} />
    <Arrow to="on" off={last} onPress={() => onMove(1)} />
  </Section>
);

const MARKS = { done: "Done", missed: "Missed", changed: "Changed" };
export function DayLines({ of, onPick }: { of: PlanLine[]; onPick: (date: string) => void }) {
  const t = useTheme();
  return (
    <View style={{ marginHorizontal: -10 }}>
      {of.map((l, i) => {
        const quiet = l.kind === "rest" || l.kind === "off" || l.kind === "skipped", [day, ...date] = l.day.split(" ");
        return (
          <Pressable key={i} onPress={() => onPick(l.date)} accessibilityRole="button" accessibilityLabel={[l.day, l.name, l.text, l.mark && MARKS[l.mark], l.score].filter(Boolean).join(", ")} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 12, backgroundColor: l.today || pressed ? t.soft : undefined })}>
            <View style={{ width: 52 }}>
              {l.day ? <><T kind="note" color={t.ink} maxFontSizeMultiplier={1.2} style={{ fontWeight: "600", lineHeight: 19 }}>{day}</T><T kind="small" maxFontSizeMultiplier={1.2}>{date.join(" ")}</T></> : null}
            </View>
            <View style={{ width: 22, opacity: quiet || l.past ? 0.6 : 1 }}><SportSign s={l.sign} color={t.ink} size={22} /></View>
            <View style={{ flex: 1, opacity: l.past ? 0.7 : 1 }}>
              <T kind={quiet ? "note" : "strong"} style={quiet ? undefined : { fontSize: 16, lineHeight: 21 }}>{l.name}</T>
              {l.text ? <T kind="small">{l.text}</T> : null}
            </View>
            {l.score ? <T kind="strong">{l.score}</T> : null}
            {l.mark === "changed" ? <T kind="small">changed</T> : l.mark ? <T kind="strong" color={l.mark === "done" ? t.accent : t.err}>{l.mark === "done" ? "✓" : "✕"}</T> : null}
          </Pressable>
        );
      })}
    </View>
  );
}
