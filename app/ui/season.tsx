// The whole plan as bars: one a week, as tall as its load, in the colour of its phase. A tap or a finger moved across
// them picks a week.
import { useRef, useState } from "react";
import { type GestureResponderEvent, View } from "react-native";
import type { PlanData } from "../../src/watts/apptypes";
import { type Theme, useTheme, zone } from "../theme";
import { T } from "./parts";

const ZONES: Record<string, number> = { base: 2, build: 3, peak: 5, taper: 4 };
export const phaseColor = (t: Theme, id: string) => (ZONES[id] ? zone(t, ZONES[id]) : t.accent);

export function Season({ p, at, onPick }: { p: PlanData; at: number; onPick: (i: number) => void }) {
  const t = useTheme(), width = useRef(1), n = p.weeks.length, [touched, setTouched] = useState(false);
  const pick = (e: GestureResponderEvent) => onPick(Math.max(0, Math.min(n - 1, Math.floor((e.nativeEvent.locationX / width.current) * n))));
  // Phases that follow each other, with how many weeks each has.
  const runs = p.weeks.reduce<{ id: string; n: number }[]>((l, w) => (l[l.length - 1]?.id === w.phase ? (l[l.length - 1].n++, l) : [...l, { id: w.phase, n: 1 }]), []);
  return (
    <View>
      <View
        onLayout={(e) => (width.current = e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={(e) => { setTouched(true); pick(e); }}
        onResponderMove={pick}
        onResponderRelease={() => setTouched(false)}
        onResponderTerminate={() => setTouched(false)}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Weeks of the plan"
        accessibilityValue={{ text: `${p.weeks[at].title}, ${p.weeks[at].text}, ${p.weeks[at].total}` }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={(e) => onPick(Math.max(0, Math.min(n - 1, at + (e.nativeEvent.actionName === "increment" ? 1 : -1))))}
        style={{ height: 130 }}
      >
        <View pointerEvents="none" style={{ flex: 1, flexDirection: "row" }}>
          {p.weeks.map((w, i) => (
            <View key={w.n} style={{ flex: 1, paddingHorizontal: n > 26 ? 1 : 2, justifyContent: "flex-end", borderRadius: 6, backgroundColor: i === at ? t.soft : undefined }}>
              <View style={{ height: `${w.height}%`, borderRadius: 4, backgroundColor: phaseColor(t, w.phase), opacity: i === at ? 1 : w.past ? 0.35 : touched ? 0.6 : 0.8 }} />
              <View style={{ height: 8, justifyContent: "flex-end", alignItems: "center" }}>{w.current ? <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: t.ink }} /> : null}</View>
            </View>
          ))}
        </View>
      </View>
      <View style={{ flexDirection: "row", marginTop: 6 }}>
        {runs.map((r, i) => (
          <View key={i} style={{ flex: r.n, borderTopWidth: 3, borderTopColor: phaseColor(t, r.id), marginHorizontal: 1, paddingTop: 4 }}>
            <T kind="small" numberOfLines={1} maxFontSizeMultiplier={1.15} style={{ fontSize: 12 }}>{p.phases.find((x) => x.id === r.id)?.name}</T>
          </View>
        ))}
      </View>
    </View>
  );
}
