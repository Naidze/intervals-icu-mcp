// This week as seven bars, as tall as each day's load and in the colour of its main zone.
import { Pressable, View } from "react-native";
import type { TodayData } from "../../src/watts/apptypes";
import { useTheme, zone } from "../theme";
import { T } from "./parts";
import { SportSign } from "./sign";

export function Week({ days, onPick }: { days: NonNullable<TodayData["week"]>["days"]; onPick: (date: string) => void }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", gap: 6, marginTop: 14 }}>
      {days.map((d) => (
        <Pressable key={d.date} onPress={() => onPick(d.date)} accessibilityRole="button" accessibilityLabel={`${d.day} ${d.number}: ${d.name}${d.done ? ", done" : d.missed ? ", missed" : ""}`} style={({ pressed }) => ({ flex: 1, alignItems: "center", gap: 6, paddingVertical: 8, borderRadius: 12, backgroundColor: d.today || pressed ? t.soft : undefined })}>
          <View style={{ height: 72, justifyContent: "flex-end", alignSelf: "stretch", paddingHorizontal: 6 }}>
            <View style={{ height: d.height ? `${d.height}%` : 4, borderRadius: 5, backgroundColor: d.height ? (d.zone ? zone(t, d.zone) : t.accent) : t.line, opacity: d.past ? 0.45 : 1 }} />
          </View>
          <View style={{ opacity: d.past ? 0.6 : 1, minHeight: 18 }}><SportSign s={d.sign} color={t.ink} size={18} /></View>
          <T kind="small" maxFontSizeMultiplier={1.15} color={d.today ? t.ink : t.muted} style={{ fontWeight: "600" }}>{d.day}</T>
          <T kind="small" maxFontSizeMultiplier={1.15} color={d.done ? t.accent : d.missed ? t.err : t.muted} style={{ fontWeight: d.done || d.missed ? "700" : "400" }}>{d.done ? "✓" : d.missed ? "✕" : d.text}</T>
        </Pressable>
      ))}
    </View>
  );
}
