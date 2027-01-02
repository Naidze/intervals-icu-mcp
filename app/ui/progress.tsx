// How far you are: a bar in pieces, and the words beside it.
import { View } from "react-native";
import type { Progress as Of } from "../../src/watts/phone/apptypes";
import { useTheme } from "../theme";
import { T } from "./parts";

/** on: which pieces are filled, when it isn't the first ones. */
export function Progress({ of, on }: { of: Of; on?: boolean[] }) {
  const t = useTheme();
  return (
    <View accessible accessibilityLabel={of.text} style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
      <View style={{ flex: 1, flexDirection: "row", gap: 4 }}>
        {Array.from({ length: of.of }, (_, i) => (
          <View
            key={i}
            style={{
              flex: 1,
              height: 6,
              borderRadius: 3,
              backgroundColor: (on ? on[i] : i < of.done) ? t.accent : t.line,
            }}
          />
        ))}
      </View>
      <T kind="small" style={{ fontSize: 14, fontVariant: ["tabular-nums"] }}>
        {of.text}
      </T>
    </View>
  );
}
