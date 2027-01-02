// What the rider has at home or in the gym: ticked, then saved for every session.
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import type { KitData, Send } from "../../src/watts/phone/apptypes";
import { useTheme } from "../theme";
import { Button, PAD, T } from "./parts";

export function KitPick({ of, busy, onSave }: { of: KitData; busy: boolean; onSave: (s: Send) => void }) {
  const t = useTheme(),
    [on, setOn] = useState(() => new Set(of.options.filter((o) => o.on).map((o) => o.id)));
  const flip = (id: string) =>
    setOn((was) => {
      const now = new Set(was);
      if (!now.delete(id)) now.add(id);
      return now;
    });
  return (
    <>
      <T kind="note" style={{ paddingHorizontal: PAD, marginBottom: 4 }}>
        {of.text}
      </T>
      <ScrollView style={{ flexShrink: 1 }}>
        {of.options.map((o) => (
          <Pressable
            key={o.id}
            onPress={() => flip(o.id)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on.has(o.id) }}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: 12,
              minHeight: 44,
              paddingHorizontal: PAD,
              opacity: pressed ? 0.6 : 1,
            })}
          >
            <View
              style={{
                width: 20,
                height: 20,
                borderRadius: 5,
                borderWidth: on.has(o.id) ? 0 : 1.5,
                borderColor: t.muted,
                backgroundColor: on.has(o.id) ? t.accent : "transparent",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {on.has(o.id) ? (
                <Svg width={13} height={10} viewBox="0 0 13 10">
                  <Path
                    d="M1.5 5l3.5 3.5L11.5 1.5"
                    fill="none"
                    stroke={t.accentInk}
                    strokeWidth={2.2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </Svg>
              ) : null}
            </View>
            <T kind="strong">{o.name}</T>
          </Pressable>
        ))}
      </ScrollView>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 16,
          marginTop: 4,
          paddingVertical: 10,
          marginHorizontal: PAD,
          borderTopWidth: 1,
          borderTopColor: t.line,
        }}
      >
        <T kind="small" style={{ flex: 1 }}>
          {on.size ? "Saved for every session." : "Nothing ticked: no equipment."}
        </T>
        <Button label="Save" busy={busy} onPress={() => onSave({ do: "kit", kit: [...on].join(",") })} />
      </View>
    </>
  );
}
