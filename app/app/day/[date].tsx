// One day of the plan and what can be done with it (src/watts/today/daydata.ts).
import { useLocalSearchParams } from "expo-router";
import { useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  type ScrollViewInstance,
  View,
} from "react-native";
import type { Action, DayData, Send } from "../../../src/watts/phone/apptypes";
import { useGo } from "../../lib/go";
import { useDay } from "../../lib/plan";
import { useTheme } from "../../theme";
import { Choice } from "../../ui/choice";
import { Graph, HeroGraph, Legend } from "../../ui/graph";
import { ActionRow, Button, Fold, Heading, PAD, Section, T } from "../../ui/parts";
import { Debrief, Reps, Result } from "../../ui/score";
import { Select } from "../../ui/select";
import { Besides, InsteadButtons, OfferRow } from "../../ui/session";
import { Head, Said, Score, Stats, Trouble, Wait, WorkoutFolds } from "../../ui/workout";
import { Zones } from "../../ui/zones";

/** said: what was just done to it, on a workout's page. */
export default function DayScreen() {
  const { date, said } = useLocalSearchParams<{ date: string; said?: string }>();
  return <OneDay key={date + (said || "")} date={date} said={said || ""} />;
}
function OneDay({ date, said }: { date: string; said: string }) {
  const t = useTheme(),
    { data, busy, trouble, clear, load, send, isSample } = useDay(date);
  const [pulled, setPulled] = useState(false),
    top = useRef<ScrollViewInstance>(null);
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
      <ScrollView
        ref={top}
        contentContainerStyle={{ paddingBottom: 60 }}
        refreshControl={<RefreshControl refreshing={pulled} onRefresh={pull} tintColor={t.muted} />}
      >
        {!data ? (
          isSample ? (
            <Wait title="Not in the sample" text="The sample has the days of last week, this week and the next." />
          ) : busy ? (
            <ActivityIndicator style={{ marginTop: 120 }} color={t.muted} />
          ) : (
            <Wait title="No answer" text="Pull down to try again." />
          )
        ) : data.state !== "plan" ? (
          <Wait title="No plan yet" text={data.text} />
        ) : (
          <Day d={data} said={said} act={act} busy={busy} />
        )}
      </ScrollView>
    </View>
  );
}

function Day({ d, said, act, busy }: { d: DayData; said: string; act: (s: Send) => void; busy: boolean }) {
  const go = useGo(),
    w = d.workout,
    done = w?.done,
    open = !!d.swap.length,
    noun = w?.sport === "run" ? "run" : "ride";
  const ask = (a: Action) =>
    a.open
      ? go(a.open)
      : a.sure
        ? Alert.alert(a.title, a.sure, [
            { text: "Cancel", style: "cancel" },
            { text: a.button, style: "destructive", onPress: () => act(a.send) },
          ])
        : act(a.send);
  const row = (a: Action) => (
    <ActionRow
      key={a.title}
      title={a.title}
      text={a.text}
      button={a.button}
      onPress={() => ask(a)}
      disabled={busy && !a.open}
    />
  );
  const alternatives = open ? d.actions.filter((a) => ["run", "ride", "strength"].includes(a.send.do)) : [];
  const mobility = open && d.actions.find((a) => a.open?.startsWith("/workouts?s=mobility&"));
  const rest = d.actions.filter((a) => !alternatives.includes(a) && a !== mobility);
  const options = (["run", "ride", "strength", "mobility"] as const).flatMap((sign) => {
    const send = alternatives.find((a) => a.send.do === sign)?.send ?? (sign === "mobility" ? { do: sign } : null);
    return send ? [{ sign, name: sign[0].toUpperCase() + sign.slice(1), send }] : [];
  });
  return (
    <View style={{ paddingHorizontal: PAD, paddingTop: 8 }}>
      <Said text={d.message || said} />
      <Head
        line={d.head.line}
        title={d.head.title}
        text={d.head.text}
        credit={done?.credit}
        sign={d.head.sign}
        side={done?.score ? <Score of={done.score} /> : null}
      />
      {w ? (
        <>
          {w.feel && !done ? (
            <T kind="note" style={{ marginTop: 8 }}>
              {w.feel}
            </T>
          ) : null}
          {done?.note ? (
            <T kind="small" style={{ fontSize: 14 }}>
              {done.note}
            </T>
          ) : null}
          <HeroGraph g={w.graph} label={done ? `${w.name}, as you did it` : `${w.name}: ${w.summary}`} />
          {done ? (
            <>
              <Legend g={w.graph} run={noun === "run"} />
              <Stats of={done.figures || done.numbers} line={!!done.debrief} />
              {done.debrief ? <Debrief d={done.debrief} /> : null}
              {done.debrief?.reps ? (
                <Fold name="Rep by rep" hint={done.debrief.reps.hint}>
                  <Reps of={done.debrief.reps} />
                </Fold>
              ) : null}
              {done.zones ? (
                <Fold name="Time in zones" hint={done.zones.hint}>
                  <Zones of={done.zones.parts} />
                </Fold>
              ) : null}
              {done.result ? (
                <Fold name={done.result.title} hint={done.result.hint}>
                  <Result of={done.result} />
                </Fold>
              ) : null}
            </>
          ) : (
            <Stats of={w.stats} />
          )}
        </>
      ) : null}
      {w ? <WorkoutFolds w={w} fuel={!done} /> : null}
      <Besides
        title={w ? "Also this day" : "On this day"}
        gym={d.gym}
        others={d.others}
        also={d.also}
        shown={!w}
        send={act}
        busy={busy}
      />
      {d.notes.map((n) => (
        <Section key={n} style={{ paddingVertical: 12 }}>
          <T kind="small">{n}</T>
        </Section>
      ))}
      {d.offers.map((o) => (
        <OfferRow key={o.text} o={o} send={act} busy={busy} />
      ))}
      {open ? (
        <Heading>Change this {noun}</Heading>
      ) : !w && d.actions.length && !d.gym?.length && !d.others.length ? (
        <View style={{ height: 24 }} />
      ) : null}
      {d.choices.map((c) => (
        <ActionRow
          key={c.title}
          title={c.title}
          text={c.text}
          side={
            <Choice
              options={c.options.map((o, i) => [i, o.name] as const)}
              value={c.options.findIndex((o) => o.on)}
              disabled={busy}
              onPick={(i) => {
                if (!c.options[i].on) act(c.options[i].send);
              }}
            />
          }
        />
      ))}
      {open ? (
        <ActionRow title="Swap the workout" text="Similar, shorter, easier or from the library." button="Swap">
          <Swap d={d} act={act} busy={busy} />
        </ActionRow>
      ) : null}
      {open ? (
        <Section style={{ paddingVertical: 12, gap: 8 }}>
          <T kind="small">Replace this {noun} with</T>
          <InsteadButtons options={options} send={act} busy={busy} />
          {mobility ? (
            <Button label={`+ Add mobility after this ${noun}`} onPress={() => ask(mobility)} disabled={busy} />
          ) : null}
        </Section>
      ) : null}
      {d.move.length ? (
        <ActionRow title="Move it" text="To another day." button="Move">
          <Move of={d.move} act={act} busy={busy} />
        </ActionRow>
      ) : null}
      {rest.map(row)}
    </View>
  );
}

function Move({ of, act, busy }: { of: DayData["move"]; act: (s: Send) => void; busy: boolean }) {
  const [at, setAt] = useState(0),
    m = of[Math.min(at, of.length - 1)];
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 10 }}>
      <Select label="Move to" options={of.map((x) => `${x.day} · ${x.text}`)} at={at} onPick={setAt} disabled={busy} />
      <View style={{ height: 46, justifyContent: "center" }}>
        <Button
          main
          compact
          label={m.text.startsWith("Swap") ? "Swap" : "Move"}
          name={`${m.text.startsWith("Swap") ? "Swap with" : "Move to"} ${m.day}`}
          onPress={() => act(m.send)}
          disabled={busy}
        />
      </View>
    </View>
  );
}

function Swap({ d, act, busy }: { d: DayData; act: (s: Send) => void; busy: boolean }) {
  const t = useTheme(),
    go = useGo();
  return (
    <View style={{ gap: 18 }}>
      {d.library ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
          <T kind="small" style={{ flex: 1 }}>
            None of these? Pick any workout from the library.
          </T>
          <Button label="Browse library" onPress={() => go(d.library!)} />
        </View>
      ) : null}
      {d.swap.map((g) => (
        <View key={g.title}>
          <T
            kind="small"
            accessibilityRole="header"
            style={{ fontSize: 12, fontWeight: "600", letterSpacing: 0.5, marginBottom: 8 }}
          >
            {g.title.toUpperCase()}
          </T>
          <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 10 }}>
            {g.list.map((x) => (
              <Pressable
                key={x.id}
                onPress={() => act(x.send)}
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel={`Use ${x.name}, ${x.text}`}
                style={({ pressed }) => ({
                  width: "48.5%",
                  padding: 12,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: t.line,
                  backgroundColor: t.card,
                  opacity: pressed || busy ? 0.6 : 1,
                })}
              >
                <T kind="strong" style={{ fontSize: 14, lineHeight: 19 }}>
                  {x.name}
                </T>
                <T kind="small" style={{ fontSize: 12, lineHeight: 17, marginBottom: 8 }}>
                  {x.text}
                </T>
                <View style={{ marginTop: "auto", borderRadius: 6, overflow: "hidden", backgroundColor: t.soft }}>
                  <Graph g={x.graph} height={28} small label="" />
                </View>
              </Pressable>
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}
