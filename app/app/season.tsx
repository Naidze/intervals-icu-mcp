// What if…? A change to the season and where it leaves fitness on race day (src/watts/seasondata.ts).
import { useRef, useState } from "react";
import { ActivityIndicator, RefreshControl, ScrollView, type ScrollViewInstance, View } from "react-native";
import type { SeasonData, Send } from "../../src/watts/apptypes";
import { useSeason } from "../lib/plan";
import { useTheme } from "../theme";
import { FitnessLines } from "../ui/fitness";
import { ActionRow, Button, Fold, PAD, T } from "../ui/parts";
import { Head, Said, Stats, Trouble, Wait } from "../ui/workout";

export default function SeasonScreen() {
  const t = useTheme(), { data, busy, trouble, clear, load, send, look } = useSeason(), [pulled, setPulled] = useState(false), top = useRef<ScrollViewInstance>(null);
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
      <ScrollView ref={top} contentContainerStyle={{ paddingBottom: 60 }} refreshControl={<RefreshControl refreshing={pulled} onRefresh={pull} tintColor={t.muted} />}>
        {!data ? (
          busy ? <ActivityIndicator style={{ marginTop: 120 }} color={t.muted} /> : <Wait title="No answer" text="Pull down to try again." />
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
function WhatIf({ d, look, act, busy }: { d: SeasonData; look: (ask: Ask) => void; act: (s: Send) => void; busy: boolean }) {
  const s = d.sim;
  return (
    <View style={{ paddingHorizontal: PAD, paddingTop: 8 }}>
      <Said text={d.message} />
      <Head line="What if…?" title={d.title} text={d.text} />
      {s ? (
        <>
          <Pills of={s.changes} onPick={look} />
          {s.fields.map((f) => <View key={f.name} style={{ marginTop: 14, gap: 6 }}><T kind="note">{f.name}</T><Pills of={f.options} onPick={look} /></View>)}
          {s.note ? <T kind="note" style={{ marginTop: 12 }}>{s.note}</T> : null}
          <T kind="strong" style={{ marginTop: 24 }}>{s.chart.title}</T>
          <FitnessLines c={s.chart} />
          <T kind="note" style={{ marginTop: 18 }}>{s.at}</T>
          <Stats of={s.stats} />
          <T style={{ marginBottom: 18 }}>{s.say}</T>
          {s.apply ? <ActionRow {...s.apply} onPress={() => act(s.apply!.send)} disabled={busy} /> : null}
          {s.weeks.length ? (
            <Fold name="What changes in the plan" hint={`${s.weeks.length} ${s.weeks.length === 1 ? "week" : "weeks"}`}>
              {s.weeks.map((w) => (
                <View key={w.name} style={{ flexDirection: "row", alignItems: "center", minHeight: 48 }}>
                  <View style={{ flex: 1 }}><T kind="strong" style={{ fontSize: 16 }}>{w.name}</T><T kind="small">{w.day}</T></View>
                  <View style={{ alignItems: "flex-end" }}><T kind="note" color={undefined}>{w.rides}</T><T kind="small">{w.time}</T></View>
                </View>
              ))}
            </Fold>
          ) : null}
        </>
      ) : null}
      {d.now.map((a) => <ActionRow key={a.title + a.text} title={a.title} text={a.text} button={a.button} onPress={() => act(a.send)} disabled={busy} />)}
      {d.counts ? <T kind="small" style={{ marginTop: 8 }}>{d.counts}</T> : null}
    </View>
  );
}

/** One of many, in a row that scrolls sideways and starts at the picked one. */
function Pills({ of, onPick }: { of: { name: string; on: boolean; ask: Ask }[]; onPick: (ask: Ask) => void }) {
  const row = useRef<ScrollViewInstance>(null), placed = useRef(false);
  return (
    <ScrollView ref={row} horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -PAD, flexGrow: 0 }} contentContainerStyle={{ gap: 8, paddingHorizontal: PAD }}>
      {of.map((o) => (
        <View
          key={o.name}
          onLayout={o.on ? (e) => {
            if (!placed.current) row.current?.scrollTo({ x: Math.max(0, e.nativeEvent.layout.x - PAD), animated: false });
            placed.current = true;
          } : undefined}
        >
          <Button label={o.name} on={o.on} onPress={() => { if (!o.on) onPick(o.ask); }} />
        </View>
      ))}
    </ScrollView>
  );
}
