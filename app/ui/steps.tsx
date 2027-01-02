// The workout's steps, one line each; the ones that repeat together in a box with how often.
import { View } from "react-native";
import type { StepLine } from "../../src/watts/phone/apptypes";
import { useTheme, zone } from "../theme";
import { T } from "./parts";

export function Steps({ of, deep = 0 }: { of: StepLine[]; /** Boxes around it. */ deep?: number }) {
  const t = useTheme();
  return (
    <View>
      {of.map((s, i) => {
        if ("reps" in s)
          return (
            <View
              key={i}
              style={{
                marginVertical: deep ? 6 : 8,
                paddingHorizontal: 12,
                paddingTop: 10,
                paddingBottom: 4,
                borderRadius: 12,
                backgroundColor: deep % 2 ? t.card : t.soft,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <View style={{ borderRadius: 99, paddingHorizontal: 9, paddingVertical: 1, backgroundColor: t.ink }}>
                  <T kind="small" color={t.bg} style={{ fontWeight: "700" }}>
                    {s.reps}×
                  </T>
                </View>
                <T kind="small" style={{ flex: 1 }}>
                  {s.text}
                </T>
              </View>
              <Steps of={s.steps} deep={deep + 1} />
            </View>
          );
        const before = of[i - 1],
          line = i > 0 && !("reps" in before);
        return (
          <View
            key={i}
            accessible
            style={{
              flexDirection: "row",
              gap: 12,
              alignItems: "center",
              paddingVertical: 8,
              borderTopWidth: line ? 1 : 0,
              borderTopColor: t.line,
            }}
          >
            <View style={{ width: 4, alignSelf: "stretch", borderRadius: 4, overflow: "hidden" }}>
              {s.zones.map((z, j) => (
                <View key={j} style={{ flex: 1, backgroundColor: zone(t, z) }} />
              ))}
            </View>
            <View style={{ flex: 1 }}>
              <T kind="strong">{s.name}</T>
              <T kind="small">{s.text}</T>
            </View>
            <T kind="strong" style={{ fontVariant: ["tabular-nums"] }}>
              {s.target}
            </T>
          </View>
        );
      })}
    </View>
  );
}
