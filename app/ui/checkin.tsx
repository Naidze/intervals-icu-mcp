// How the rider slept and feels, and the numbers of the night beside it.
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import type { Send, TodayData } from "../../src/watts/phone/apptypes";
import { useGo } from "../lib/go";
import { painted, useTheme } from "../theme";
import { Reasons } from "./blocks";
import { Choice } from "./choice";
import { Feel } from "./feel";
import { Button, Section, T } from "./parts";
import { SickSwitch } from "./sick";
import { Spark, Stages } from "./spark";

export function CheckIn({
  d,
  send,
  busy,
  trouble,
}: {
  trouble: string;
  d: Pick<TodayData, "ready"> & { workout: unknown };
  send: (s: Send) => void;
  busy: boolean;
}) {
  const t = useTheme(),
    go = useGo(),
    { checkin: c, stats, reasons, notes, updated, wait } = d.ready;
  const [slept, setSlept] = useState(c.slept);
  useEffect(() => setSlept(c.slept), [c.slept]);
  const save = (more: object) =>
    send({
      do: "checkin",
      ...(c.feel ? { feel: c.feel } : {}),
      ...(slept ? { slept } : {}),
      sick: c.sick ? 1 : 0,
      ...(c.wait ? { wait: c.wait } : {}),
      ...more,
    });
  return (
    <>
      <Section style={{ gap: 8, paddingVertical: 12, marginTop: d.workout ? 0 : 16 }}>
        {c.sleeps ? (
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
              marginBottom: 6,
            }}
          >
            <T kind="small">How did you sleep?</T>
            {/* Asked before the feel, so on its own it isn't saved yet. */}
            <Choice
              options={c.sleeps.map((word, i) => [i + 1, word] as const)}
              value={slept || 0}
              disabled={busy}
              onPick={(n) => {
                setSlept(n);
                if (c.feel || c.sick) save({ slept: n });
              }}
            />
          </View>
        ) : null}
        <Feel value={c.feel} words={c.feelings} disabled={busy} trouble={trouble} onPick={(feel) => save({ feel })} />
        <SickSwitch on={c.sick} disabled={busy} onChange={(sick) => save({ sick: sick ? 1 : 0 })} />
      </Section>
      {stats.length ? (
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            borderRadius: 12,
            overflow: "hidden",
            backgroundColor: t.card,
            borderWidth: 1,
            borderColor: t.line,
          }}
        >
          {stats.map((s, i) => (
            <Pressable
              key={s.id}
              onPress={() => go(s.open || "/readiness")}
              accessibilityRole="link"
              accessibilityLabel={`${s.name} ${s.value} ${s.unit}`}
              style={({ pressed }) => ({
                opacity: pressed ? 0.6 : 1,
                width: "33.33%",
                minHeight: 50,
                justifyContent: "space-between",
                paddingHorizontal: 10,
                paddingVertical: 6,
                borderLeftWidth: i % 3 ? 1 : 0,
                borderTopWidth: i > 2 ? 1 : 0,
                borderColor: t.line,
              })}
            >
              <T kind="small" numberOfLines={1} maxFontSizeMultiplier={1.15} style={{ fontSize: 11.5, lineHeight: 15 }}>
                {s.name}
              </T>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 5, flexShrink: 1 }}>
                  <View
                    style={{
                      width: 6,
                      height: 6,
                      borderRadius: 3,
                      backgroundColor: s.tone === "good" ? t.zones[2] : s.tone === "bad" ? t.zones[4] : t.muted,
                    }}
                  />
                  <T
                    kind="strong"
                    maxFontSizeMultiplier={1.15}
                    numberOfLines={1}
                    style={{ flexShrink: 1, lineHeight: 20, fontWeight: "700" }}
                  >
                    {s.value}
                    <T kind="small" maxFontSizeMultiplier={1.15} style={{ fontSize: 11, fontWeight: "500" }}>
                      {" "}
                      {s.unit}
                    </T>
                  </T>
                </View>
                {s.stages ? (
                  <Stages of={s.stages} />
                ) : s.line ? (
                  <Spark of={s.line} color={painted(t, s.paint || "ink")} />
                ) : null}
              </View>
            </Pressable>
          ))}
        </View>
      ) : null}
      <Reasons of={reasons} />
      {notes.map((n) => (
        <T key={n} kind="small" style={{ marginTop: 8 }}>
          {n}
        </T>
      ))}
      <Section style={{ marginTop: 14, paddingVertical: 12, flexDirection: "row", alignItems: "center", gap: 16 }}>
        <T kind="small" style={{ flex: 1 }}>
          {updated ? `Updated ${updated}. ` : ""}
          {c.sleeps ? "New training on Intervals.icu?" : "New sleep or HRV data?"}
          {stats.length ? (
            <T
              kind="small"
              color={t.accent}
              accessibilityRole="link"
              onPress={() => go("/readiness")}
              style={{ fontWeight: "600" }}
            >
              {" All\u00a0details"}
            </T>
          ) : null}
        </T>
        <Button label="Refresh" onPress={() => send({ do: "refresh", ...(wait ? { wait } : {}) })} disabled={busy} />
      </Section>
    </>
  );
}
