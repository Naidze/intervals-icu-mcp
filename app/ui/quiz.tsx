// Questions one after the other: the next one opens once this one has an answer (Questions in src/watts/learn/learntry.tsx).
import { useState } from "react";
import { Pressable, View } from "react-native";
import type { Quiz as Of } from "../../src/watts/phone/apptypes";
import { useTheme } from "../theme";
import { Button, T } from "./parts";

export function Quiz({ of: { name, across, of }, onAnswer }: { of: Of; onAnswer?: () => void }) {
  const t = useTheme(),
    [at, setAt] = useState(0),
    [mine, setMine] = useState<number | null>(null),
    x = of[at],
    said = mine == null ? null : x.a[mine];
  return (
    <View>
      <T kind="small" color={t.accent} style={{ fontWeight: "600" }}>
        {of.length > 1 ? `${name} ${at + 1} of ${of.length}` : name}
      </T>
      {x.facts ? (
        <T kind="text" style={{ marginBottom: 6 }}>
          {x.facts}
        </T>
      ) : null}
      <T kind="text" style={{ fontWeight: "600", marginBottom: 10 }}>
        {x.q}
      </T>
      <View style={{ flexDirection: across ? "row" : "column", gap: 8 }}>
        {x.a.map((a, i) => {
          const right = said && a.right;
          return (
            <Pressable
              key={a.text}
              onPress={() => {
                if (mine == null) onAnswer?.();
                setMine(i);
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: mine === i }}
              accessibilityLabel={right ? `${a.text}, right` : a.text}
              style={({ pressed }) => ({
                flex: across ? 1 : undefined,
                flexDirection: "row",
                gap: 6,
                justifyContent: across ? "center" : "space-between",
                paddingVertical: 12,
                paddingHorizontal: 14,
                borderWidth: 1,
                borderRadius: 12,
                borderColor: right ? t.accent : mine === i ? t.zones[4] : t.line,
                backgroundColor: right ? t.accent + "1f" : t.card,
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <T kind="text" style={{ flexShrink: 1, fontWeight: "500" }}>
                {a.text}
              </T>
              {right ? (
                <T kind="text" color={t.accent} style={{ fontWeight: "700" }}>
                  ✓
                </T>
              ) : null}
            </Pressable>
          );
        })}
      </View>
      {said ? (
        <T kind="text" style={{ marginTop: 12 }} accessibilityLiveRegion="polite">
          <T kind="text" style={{ fontWeight: "700" }}>
            {said.right ? "Right." : "Not quite."}
          </T>{" "}
          {said.say}
        </T>
      ) : null}
      {said && at < of.length - 1 ? (
        <View style={{ alignItems: "flex-start", marginTop: 14 }}>
          <Button
            label={`Next ${name.toLowerCase()}`}
            onPress={() => {
              setAt(at + 1);
              setMine(null);
            }}
          />
        </View>
      ) : null}
    </View>
  );
}
