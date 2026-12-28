// "Sick or injured": the website's switch, with its words beside it and red when it's on. Drawn here, because each
// phone's own switch has its own size and sits differently in a row.
import { Pressable, View } from "react-native";
import { useTheme } from "../theme";
import { T } from "./parts";

export function SickSwitch({ on, disabled, onChange }: { on: boolean; disabled: boolean; onChange: (on: boolean) => void }) {
  const t = useTheme(), red = t.zones[5];
  return (
    <Pressable
      onPress={() => onChange(!on)}
      disabled={disabled}
      accessibilityRole="switch"
      accessibilityState={{ checked: on, disabled }}
      accessibilityLabel="Sick or injured"
      style={({ pressed }) => ({ alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44, paddingLeft: 10, paddingRight: 14, borderRadius: 12, backgroundColor: on ? red + "2e" : t.soft, opacity: pressed ? 0.6 : 1 })}
    >
      <View style={{ width: 38, height: 23, borderRadius: 12, padding: 2.5, justifyContent: "center", alignItems: on ? "flex-end" : "flex-start", backgroundColor: on ? red : t.muted + "73" }}>
        <View style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: "#fff" }} />
      </View>
      <T kind="note" color={t.ink} style={{ fontWeight: "600" }}>Sick or injured</T>
    </Pressable>
  );
}
