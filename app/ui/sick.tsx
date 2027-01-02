// "Sick or injured": the website's switch, with its words beside it and red when it's on. Drawn here, because each
// phone's own switch has its own size and sits differently in a row.
import { Pressable, View } from "react-native";
import { useTheme } from "../theme";
import { T } from "./parts";

export function SickSwitch({
  on,
  disabled,
  onChange,
}: {
  on: boolean;
  disabled: boolean;
  onChange: (on: boolean) => void;
}) {
  const t = useTheme(),
    red = t.zones[5];
  return (
    <Pressable
      onPress={() => onChange(!on)}
      disabled={disabled}
      accessibilityRole="switch"
      accessibilityState={{ checked: on, disabled }}
      accessibilityLabel="Sick or injured"
      hitSlop={8}
      style={({ pressed }) => ({
        alignSelf: "flex-start",
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        minHeight: 32,
        paddingLeft: 8,
        paddingRight: 12,
        borderRadius: 10,
        backgroundColor: on ? red + "2e" : t.soft,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <View
        style={{
          width: 30,
          height: 18,
          borderRadius: 9,
          padding: 2,
          justifyContent: "center",
          alignItems: on ? "flex-end" : "flex-start",
          backgroundColor: on ? red : t.muted + "73",
        }}
      >
        <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: "#fff" }} />
      </View>
      <T kind="note" color={t.ink} style={{ fontSize: 14, fontWeight: "600" }}>
        Sick or injured
      </T>
    </Pressable>
  );
}
