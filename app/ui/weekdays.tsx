// Weeks of the plan as rows that open, with a line for each session.
import { Pressable, View } from "react-native";
import type { PlanLine, PlanWeek } from "../../src/watts/phone/apptypes";
import { useTheme, zone } from "../theme";
import { Fold, T } from "./parts";
import { phaseColor } from "./season";
import { Badge } from "./score";
import { SportSign } from "./sign";

export function Week({ w, onPick }: { w: PlanWeek; onPick: (date: string) => void }) {
  const t = useTheme();
  const lead = (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: phaseColor(t, w.phase) }} />
      <T kind="strong">{w.title}</T>
      <T kind="small" numberOfLines={1} style={{ flexShrink: 1, fontSize: 14 }}>
        {w.text}
      </T>
    </View>
  );
  return (
    <Fold name={`${w.title}, ${w.text}`} hint={w.total} lead={lead}>
      <DayLines of={w.lines} onPick={onPick} />
    </Fold>
  );
}

const MARKS = { done: "Done", missed: "Missed", changed: "Changed" };
function DayLines({ of, onPick }: { of: PlanLine[]; onPick: (date: string) => void }) {
  const t = useTheme(),
    small = { fontSize: 14, lineHeight: 20 } as const;
  return (
    <View>
      {of.map((l, i) => {
        const quiet = l.kind === "rest" || l.kind === "off" || l.kind === "skipped",
          color = l.today ? t.accent : l.kind === "strength" ? zone(t, 5) : quiet ? t.muted : t.ink;
        return (
          <Pressable
            key={i}
            onPress={() => onPick(l.date)}
            accessibilityRole="button"
            accessibilityLabel={[l.day, l.today && "today", l.name, l.text, l.mark && MARKS[l.mark], l.score]
              .filter(Boolean)
              .join(", ")}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              minHeight: 32,
              paddingVertical: 5,
              opacity: pressed ? 0.6 : l.past ? 0.5 : 1,
            })}
          >
            <View style={{ width: 38, alignItems: "center", paddingRight: 6 }}>
              {l.score ? (
                <Badge of={l.score} tone={l.tone} />
              ) : l.mark === "done" || l.mark === "missed" ? (
                <T kind="strong" color={l.mark === "done" ? t.accent : t.err} style={{ fontSize: 13 }}>
                  {l.mark === "done" ? "✓" : "✕"}
                </T>
              ) : null}
            </View>
            <T kind="small" numberOfLines={1} maxFontSizeMultiplier={1.2} style={{ width: 84 }}>
              {l.day}
            </T>
            <SportSign s={l.sign} color={t.muted} size={17} />
            <T
              kind="small"
              color={color}
              style={[small, { flex: 1, marginLeft: 5 }, quiet ? { fontStyle: "italic" } : { fontWeight: "600" }]}
            >
              {l.name}
              {l.mark === "changed" ? (
                <T kind="small" style={{ fontSize: 12, fontWeight: "400" }}>
                  {"  changed"}
                </T>
              ) : null}
            </T>
            <T kind="small" style={{ marginLeft: 8 }}>
              {l.total ?? ""}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}
