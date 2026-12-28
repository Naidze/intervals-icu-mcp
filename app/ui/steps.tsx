// The workout's steps, one line each, with repeats together.
import { View } from "react-native";
import type { StepLine } from "../../src/watts/apptypes";
import { useTheme, zone } from "../theme";
import { T } from "./parts";

export function Steps({ of }: { of: StepLine[] }) {
  const t = useTheme();
  return (
    <View style={{ gap: 12 }}>
      {of.map((s, i) =>
        "reps" in s ? (
          <View key={i} style={{ gap: 10 }}>
            <T kind="note"><T kind="strong">{s.reps}× </T>{s.text}</T>
            <View style={{ paddingLeft: 14, borderLeftWidth: 2, borderLeftColor: t.line }}><Steps of={s.steps} /></View>
          </View>
        ) : (
          <View key={i} style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
            <View style={{ width: 5, alignSelf: "stretch", borderRadius: 3, overflow: "hidden" }}>
              {s.zones.map((z, j) => <View key={j} style={{ flex: 1, backgroundColor: zone(t, z) }} />)}
            </View>
            <View style={{ flex: 1 }}>
              <T kind="strong" style={{ fontSize: 16 }}>{s.name}</T>
              <T kind="note">{s.text}</T>
            </View>
            <T kind="strong" style={{ fontSize: 16 }}>{s.target}</T>
          </View>
        )
      )}
    </View>
  );
}
