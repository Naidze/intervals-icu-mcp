// One day of the plan and what can be done with it (src/watts/daydata.ts).
import { useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, RefreshControl, ScrollView, type ScrollViewInstance, View } from "react-native";
import type { Action, DayData, Send } from "../../../src/watts/apptypes";
import { useDay } from "../../lib/plan";
import { useTheme } from "../../theme";
import { Choice } from "../../ui/choice";
import { Graph, Legend } from "../../ui/graph";
import { ActionRow, Button, Fold, PAD, Row, Section, T } from "../../ui/parts";
import { Head, Numbers, Others, Said, Score, Stats, Trouble, Wait, WorkoutFolds } from "../../ui/workout";
import { Zones } from "../../ui/zones";

export default function DayScreen() {
  const t = useTheme(), { date } = useLocalSearchParams<{ date: string }>(), { data, busy, trouble, clear, load, send, isSample } = useDay(date);
  const [pulled, setPulled] = useState(false), top = useRef<ScrollViewInstance>(null);
  const pull = async () => {
    setPulled(true);
    await load();
    setPulled(false);
  };
  // What was done, and the day as it is now, are at the top.
  const act = async (s: Send) => {
    if (await send(s)) top.current?.scrollTo({ y: 0, animated: true });
  };
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Trouble text={trouble} onClose={clear} />
      <ScrollView ref={top} contentContainerStyle={{ paddingBottom: 60 }} refreshControl={<RefreshControl refreshing={pulled} onRefresh={pull} tintColor={t.muted} />}>
        {!data ? (
          isSample ? <Wait title="Not in the sample" text="The sample has the days of last week, this week and the next." /> : busy ? <ActivityIndicator style={{ marginTop: 120 }} color={t.muted} /> : <Wait title="No answer" text="Pull down to try again." />
        ) : data.state !== "plan" ? (
          <Wait title="No plan yet" text={data.text} />
        ) : (
          <Day d={data} act={act} busy={busy} />
        )}
      </ScrollView>
    </View>
  );
}

function Day({ d, act, busy }: { d: DayData; act: (s: Send) => void; busy: boolean }) {
  const w = d.workout, done = w?.done;
  const ask = (a: Action) => (a.sure ? Alert.alert(a.title, a.sure, [{ text: "Cancel", style: "cancel" }, { text: a.button, style: "destructive", onPress: () => act(a.send) }]) : act(a.send));
  return (
    <View style={{ paddingHorizontal: PAD, paddingTop: 8 }}>
      <Said text={d.message} />
      <Head line={d.head.line} title={d.head.title} text={d.head.text} sign={d.head.sign} side={done?.score ? <Score of={done.score} /> : null} />
      {w ? (
        <>
          {w.feel && !done ? <T kind="note" style={{ marginTop: -8, marginBottom: 14 }}>{w.feel}</T> : null}
          <View style={{ marginHorizontal: -PAD }}><Graph g={w.graph} height={200} label={done ? `${w.name}, as you did it` : `${w.name}: ${w.summary}`} /></View>
          {done ? (
            <>
              <Legend g={w.graph} run={w.sport === "run"} />
              <Numbers of={done.numbers} />
              {done.note ? <T kind="note" style={{ marginTop: 14 }}>{done.note}</T> : null}
              <View style={{ height: 18 }} />
              {done.zones ? <Fold name="Time in zones" hint={done.zones.hint}><Zones of={done.zones.parts} /></Fold> : null}
            </>
          ) : (
            <Stats of={w.stats} />
          )}
        </>
      ) : null}
      {d.offers.map((o) => <Row key={o.text} button={o.button} onPress={() => act(o.send)} disabled={busy}>{o.text}</Row>)}
      {d.notes.map((n) => <Section key={n}><T kind="note">{n}</T></Section>)}
      {w ? <WorkoutFolds w={w} fuel={!done} /> : null}
      <Others title={w ? "Also that day" : "On this day"} of={d.others} send={act} busy={busy} />
      {d.choices.map((c) => (
        <Section key={c.title} style={{ gap: 10 }}>
          <View><T kind="strong">{c.title}</T><T kind="note">{c.text}</T></View>
          <Choice options={c.options.map((o, i) => [i, o.name] as const)} value={c.options.findIndex((o) => o.on)} onPick={(i) => { if (!busy && !c.options[i].on) act(c.options[i].send); }} />
        </Section>
      ))}
      {d.swap.length ? <Fold name="Another workout" text="Shorter, easier, harder or much the same"><Swap groups={d.swap} act={act} busy={busy} /></Fold> : null}
      {d.move.length ? (
        <Fold name="Another day" text="Move it, or swap two days">
          {d.move.map((m) => (
            <View key={m.day} style={{ flexDirection: "row", alignItems: "center", gap: 14, minHeight: 56 }}>
              <View style={{ flex: 1 }}><T kind="strong" style={{ fontSize: 16 }}>{m.day}</T><T kind="small">{m.text}</T></View>
              <Button label={m.text.startsWith("Swap") ? "Swap" : "Move"} onPress={() => act(m.send)} disabled={busy} />
            </View>
          ))}
        </Fold>
      ) : null}
      {d.actions.map((a) => <ActionRow key={a.title} title={a.title} text={a.text} button={a.button} onPress={() => ask(a)} disabled={busy} />)}
    </View>
  );
}

function Swap({ groups, act, busy }: { groups: DayData["swap"]; act: (s: Send) => void; busy: boolean }) {
  const t = useTheme(), [pick, setPick] = useState(0), group = groups[Math.min(pick, groups.length - 1)];
  useEffect(() => setPick(0), [groups]);
  return (
    <View style={{ gap: 6 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -PAD }} contentContainerStyle={{ gap: 8, paddingHorizontal: PAD, paddingBottom: 6 }}>
        {groups.map((g, i) => <Button key={g.title} label={g.title} onPress={() => setPick(i)} on={g === group} />)}
      </ScrollView>
      {group.list.map((x) => (
        <View key={x.id} style={{ paddingVertical: 10, gap: 8, borderBottomWidth: 1, borderBottomColor: t.soft }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
            <View style={{ flex: 1 }}><T kind="strong" style={{ fontSize: 16 }}>{x.name}</T><T kind="small">{x.text}</T></View>
            <Button label="Pick" onPress={() => act(x.send)} disabled={busy} />
          </View>
          <Graph g={x.graph} height={36} small label="" />
        </View>
      ))}
    </View>
  );
}
