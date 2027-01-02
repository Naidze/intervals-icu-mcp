// What if…? A change to the season and where it leaves fitness on race day (src/watts/plan/seasondata.ts).
import { useRef, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, type ScrollViewInstance, View } from "react-native";
import type { Action, SeasonData, Send } from "../../src/watts/phone/apptypes";
import { useSeason } from "../lib/plan";
import { useTheme } from "../theme";
import { FitnessLines } from "../ui/fitness";
import { Button, Card, Fold, Heading, PAD, T } from "../ui/parts";
import { Select } from "../ui/select";
import { Said, Trouble, Wait } from "../ui/workout";

export default function SeasonScreen() {
  const t = useTheme(),
    { data, busy, trouble, clear, load, send, look } = useSeason(),
    [pulled, setPulled] = useState(false),
    top = useRef<ScrollViewInstance>(null);
  const pull = async () => {
    setPulled(true);
    await load();
    setPulled(false);
  };
  const act = async (s: Send) => {
    if (await send(s)) top.current?.scrollTo({ y: 0, animated: true });
  };
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Trouble text={trouble} onClose={clear} />
      <ScrollView
        ref={top}
        contentContainerStyle={{ paddingBottom: 60 }}
        refreshControl={<RefreshControl refreshing={pulled} onRefresh={pull} tintColor={t.muted} />}
      >
        {!data ? (
          busy ? (
            <ActivityIndicator style={{ marginTop: 120 }} color={t.muted} />
          ) : (
            <Wait title="No answer" text="Pull down to try again." />
          )
        ) : data.state !== "plan" ? (
          <Wait title="Nothing to change" text={data.text} />
        ) : (
          <WhatIf d={data} look={look} act={act} busy={busy} />
        )}
      </ScrollView>
    </View>
  );
}

type Ask = Record<string, string>;
function WhatIf({
  d,
  look,
  act,
  busy,
}: {
  d: SeasonData;
  look: (ask: Ask) => void;
  act: (s: Send) => void;
  busy: boolean;
}) {
  const t = useTheme(),
    s = d.sim,
    at = (l: { on: boolean }[]) => l.findIndex((o) => o.on);
  return (
    <View style={{ paddingHorizontal: PAD, paddingTop: 8 }}>
      <Said text={d.message} />
      <T kind="title" accessibilityRole="header">
        {d.title}
      </T>
      <T kind="note" style={{ marginTop: 10, marginBottom: 20 }}>
        {d.text}
      </T>
      {s ? (
        <>
          <Card>
            <View
              style={{
                flexDirection: "row",
                justifyContent: "space-between",
                alignItems: "baseline",
                gap: 12,
                marginBottom: 6,
              }}
            >
              <T kind="head">{s.chart.title}</T>
              <T kind="small" numberOfLines={1} style={{ flexShrink: 1, fontSize: 14 }}>
                {s.chart.goal}
              </T>
            </View>
            <FitnessLines c={s.chart} />
          </Card>
          <Heading>What if…</Heading>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {s.changes.map((o) => (
              <Pressable
                key={o.name}
                onPress={() => {
                  if (!o.on) look(o.ask);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: o.on }}
                style={({ pressed }) => ({
                  minHeight: 41,
                  paddingHorizontal: 16,
                  justifyContent: "center",
                  borderRadius: 999,
                  borderWidth: 1,
                  borderColor: o.on ? t.accent : t.line,
                  backgroundColor: o.on ? t.accent : t.card,
                  opacity: pressed ? 0.6 : 1,
                })}
              >
                <T kind="strong" color={o.on ? t.accentInk : t.ink} style={{ fontSize: 14 }}>
                  {o.name}
                </T>
              </Pressable>
            ))}
          </View>
          {s.fields.length ? (
            <View style={{ flexDirection: "row", gap: 12, marginTop: 14 }}>
              {s.fields.map((f) => (
                <Select
                  key={f.name}
                  label={f.name}
                  options={f.options.map((o) => o.name)}
                  at={at(f.options)}
                  onPick={(i) => look(f.options[i].ask)}
                  disabled={busy}
                />
              ))}
            </View>
          ) : null}
          {s.note ? (
            <T kind="small" style={{ marginTop: 10 }}>
              {s.note}
            </T>
          ) : null}
          <Card style={{ marginTop: 16, paddingBottom: s.weeks.length ? 2 : 16 }}>
            <View
              style={{
                alignSelf: "flex-start",
                borderRadius: 99,
                paddingHorizontal: 9,
                paddingVertical: 1,
                backgroundColor: t.soft,
              }}
            >
              <T kind="small" style={{ fontSize: 12, fontWeight: "600" }}>
                {s.at}
              </T>
            </View>
            <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12, marginVertical: 10 }}>
              {s.stats.map((x) => (
                <View key={x.name} accessible>
                  <T kind="big">{x.value}</T>
                  <T kind="small" style={{ fontSize: 12, letterSpacing: 0.5 }}>
                    {x.name.toUpperCase()}
                  </T>
                </View>
              ))}
            </View>
            <T kind="text">{s.say}</T>
            {s.weeks.length ? (
              <View style={{ marginTop: 14 }}>
                <Fold
                  name="What changes in the plan"
                  hint={`${s.weeks.length} ${s.weeks.length === 1 ? "week" : "weeks"}`}
                >
                  {s.weeks.map((w, i) => (
                    <View
                      key={w.name}
                      accessible
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        paddingVertical: 8,
                        borderTopWidth: i ? 1 : 0,
                        borderTopColor: t.line,
                      }}
                    >
                      <View style={{ flex: 1 }}>
                        <T kind="strong">{w.name}</T>
                        <T kind="small">{w.day}</T>
                      </View>
                      <View style={{ alignItems: "flex-end" }}>
                        <T kind="text">{w.rides}</T>
                        <T kind="small">{w.time}</T>
                      </View>
                    </View>
                  ))}
                </Fold>
              </View>
            ) : null}
          </Card>
          {s.apply ? <Offer a={s.apply} main act={act} busy={busy} /> : null}
        </>
      ) : null}
      {d.now.map((a) => (
        <Offer key={a.title + a.text} a={a} act={act} busy={busy} />
      ))}
      {d.counts ? (
        <T kind="small" style={{ marginTop: 10 }}>
          {d.counts}
        </T>
      ) : null}
    </View>
  );
}

const Offer = ({ a, main, act, busy }: { a: Action; main?: boolean; act: (s: Send) => void; busy: boolean }) => (
  <Card style={{ marginTop: 12, flexDirection: "row", alignItems: "center", gap: 16 }}>
    <View style={{ flex: 1 }}>
      <T kind="strong">{a.title}</T>
      <T kind="small">{a.text}</T>
    </View>
    <Button
      main={main}
      compact
      label={a.button}
      name={`${a.button}: ${a.title}`}
      onPress={() => act(a.send)}
      disabled={busy}
    />
  </Card>
);
