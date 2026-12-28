// Time in zones: a bar per zone, for power (or pace) and for heart rate.
import { View } from "react-native";
import type { TodayData } from "../../src/watts/apptypes";
import { useTheme, zone } from "../theme";
import { T } from "./parts";

type Parts = NonNullable<NonNullable<NonNullable<TodayData["workout"]>["done"]>["zones"]>["parts"];
export function Zones({ of }: { of: Parts }) {
  const t = useTheme();
  return (
    <View style={{ gap: 22 }}>
      {of.map((p) => (
        <View key={p.title} style={{ gap: 12 }}>
          <T kind="strong" style={{ fontSize: 15 }}>{p.title}</T>
          {p.rows.map((r) => (
            <View key={r.name} accessible style={{ gap: 5, opacity: r.bar ? 1 : 0.55 }}>
              <View style={{ flexDirection: "row", gap: 10 }}>
                <T kind="note" color={t.ink} style={{ fontWeight: "700", width: 26 }}>{r.name}</T>
                <T kind="note" style={{ flex: 1 }}>{r.range}</T>
                <T kind="note" color={t.ink} style={{ fontWeight: "600" }}>{r.time}</T>
                <T kind="note" style={{ minWidth: 40, textAlign: "right" }}>{r.share}</T>
              </View>
              <View style={{ height: 6, borderRadius: 3, backgroundColor: t.soft }}>
                {r.bar ? <View style={{ height: 6, borderRadius: 3, width: `${Math.max(1, r.bar * 100)}%`, backgroundColor: zone(t, r.zone) }} /> : null}
              </View>
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}
