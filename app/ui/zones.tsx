// Time in zones: a bar per zone, for power (or pace) and for heart rate.
import { View } from "react-native";
import type { TodayData } from "../../src/watts/phone/apptypes";
import { useTheme, zone } from "../theme";
import { T } from "./parts";

type Parts = NonNullable<NonNullable<NonNullable<TodayData["workout"]>["done"]>["zones"]>["parts"];
export function Zones({ of }: { of: Parts }) {
  const t = useTheme();
  return (
    <View style={{ gap: 18 }}>
      {of.map((p) => (
        <View key={p.title} style={{ gap: 8 }}>
          <T kind="small" style={{ fontWeight: "600" }}>
            {p.title}
          </T>
          {p.rows.map((r) => (
            <View key={r.name} accessible style={{ gap: 4 }}>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <T
                  kind="small"
                  color={r.bar ? t.ink : t.muted}
                  style={{ fontWeight: r.bar ? "700" : "400", width: 22 }}
                >
                  {r.name}
                </T>
                <T kind="small" style={{ flex: 1 }}>
                  {r.range}
                </T>
                <T kind="small" color={t.ink} style={{ fontWeight: "600", fontVariant: ["tabular-nums"] }}>
                  {r.time}
                </T>
                <T kind="small" style={{ minWidth: 36, textAlign: "right", fontVariant: ["tabular-nums"] }}>
                  {r.share}
                </T>
              </View>
              <View style={{ height: 8, borderRadius: 4, backgroundColor: t.soft }}>
                {r.bar ? (
                  <View
                    style={{
                      height: 8,
                      borderRadius: 4,
                      width: `${Math.max(1, r.bar * 100)}%`,
                      backgroundColor: zone(t, r.zone),
                    }}
                  />
                ) : null}
              </View>
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}
