// This week as seven bars, as tall as each day's load and in the colour of its main zone, on Today and the Plan tab.
import { Pressable, View } from "react-native";
import type { TodayData } from "../../src/watts/phone/apptypes";
import { useTheme, zone } from "../theme";
import { Heading, T } from "./parts";
import { Badge } from "./score";
import { SportSign } from "./sign";

export function Week({ of: w, onPick }: { of: NonNullable<TodayData["week"]>; onPick: (date: string) => void }) {
  const t = useTheme();
  return (
    <>
      <Heading more={`· ${w.title} · ${w.text}`}>This week</Heading>
      <View style={{ flexDirection: "row", gap: 6 }}>
        {w.days.map((d) => {
          const faded = { opacity: d.past ? 0.5 : 1 };
          return (
            <Pressable
              key={d.date}
              onPress={() => onPick(d.date)}
              accessibilityRole="button"
              accessibilityLabel={`${d.day} ${d.number}: ${d.name}${d.done ? ", done" : d.missed ? ", missed" : ""}${d.score ? `, score ${d.score}` : ""}`}
              style={({ pressed }) => ({ flex: 1, alignItems: "center", gap: 4, opacity: pressed ? 0.6 : 1 })}
            >
              <View style={[{ height: 72, justifyContent: "flex-end", alignSelf: "stretch" }, faded]}>
                <View
                  style={
                    !d.height
                      ? { height: 3, borderRadius: 2, backgroundColor: t.line }
                      : {
                          height: `${d.height}%`,
                          borderRadius: 6,
                          ...(d.missed
                            ? { borderWidth: 1.5, borderStyle: "dashed", borderColor: t.muted }
                            : { backgroundColor: d.zone ? zone(t, d.zone) : t.muted + "8c" }),
                        }
                  }
                />
              </View>
              <View style={[{ height: 18 }, faded]}>
                <SportSign s={d.sign} color={d.today ? t.accent : t.muted} size={18} />
              </View>
              <View
                style={[
                  {
                    paddingHorizontal: 6,
                    paddingVertical: 1,
                    borderRadius: 99,
                    backgroundColor: d.today ? t.accent : undefined,
                  },
                  faded,
                ]}
              >
                <T
                  kind="small"
                  maxFontSizeMultiplier={1.15}
                  color={d.today ? t.accentInk : t.muted}
                  style={{ fontSize: 12, lineHeight: 18, fontWeight: "600" }}
                >
                  {d.day}
                </T>
              </View>
              <View style={{ alignItems: "center", gap: 3 }}>
                <T
                  kind="small"
                  maxFontSizeMultiplier={1.15}
                  color={d.done ? t.accent : d.missed ? t.err : t.muted}
                  style={{ fontSize: 12, lineHeight: 17, fontWeight: d.done || d.missed ? "700" : "400" }}
                >
                  {d.done ? "✓" : d.missed ? "✕" : d.text}
                </T>
                {d.score ? (
                  <View style={faded}>
                    <Badge of={d.score} tone={d.tone} />
                  </View>
                ) : null}
              </View>
              {d.more ? (
                <T kind="small" maxFontSizeMultiplier={1.15} style={[{ fontSize: 11, lineHeight: 14 }, faded]}>
                  +{d.more}
                </T>
              ) : null}
            </Pressable>
          );
        })}
      </View>
    </>
  );
}
