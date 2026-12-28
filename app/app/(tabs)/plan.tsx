// The plan: the goal, a bar for every week, and the days of the week that's picked (src/watts/plandata.ts).
import { useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Linking, Pressable, RefreshControl, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { PlanData } from "../../../src/watts/apptypes";
import { SITE } from "../../lib/api";
import { usePlan } from "../../lib/plan";
import { useTheme } from "../../theme";
import { ActionRow, Button, Fold, PAD, Row, T } from "../../ui/parts";
import { phaseColor, Season } from "../../ui/season";
import { DayLines, WeekHead } from "../../ui/weekdays";
import { Head, Stats, Trouble, Wait } from "../../ui/workout";

export default function PlanScreen() {
  const t = useTheme(), { data, busy, trouble, clear, load, send } = usePlan(), [pulled, setPulled] = useState(false);
  const pull = async () => {
    setPulled(true);
    await load();
    setPulled(false);
  };
  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: t.bg }}>
      <Trouble text={trouble} onClose={clear} />
      <ScrollView contentContainerStyle={{ paddingBottom: 110 }} refreshControl={<RefreshControl refreshing={pulled} onRefresh={pull} tintColor={t.muted} />}>
        {!data ? (
          busy ? <ActivityIndicator style={{ marginTop: 160 }} color={t.muted} /> : <Wait title="Plan" text="Pull down to try again." />
        ) : data.state !== "plan" ? (
          <Wait title="No plan yet" text={data.text}><Button main label="Open watts-next.cc" onPress={() => Linking.openURL(SITE)} /></Wait>
        ) : (
          <Plan p={data} send={send} busy={busy} />
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Plan({ p, send, busy }: { p: PlanData; send: ReturnType<typeof usePlan>["send"]; busy: boolean }) {
  const t = useTheme(), router = useRouter(), now = Math.max(0, p.weeks.findIndex((w) => w.current));
  const [picked, setPicked] = useState<number | null>(null), at = Math.min(picked ?? now, p.weeks.length - 1), week = p.weeks[at];
  return (
    <View style={{ paddingHorizontal: PAD, paddingTop: 20 }}>
      <Head line={p.goal.line} title={p.goal.name} text={p.goal.text} />
      <Season p={p} at={at} onPick={setPicked} />
      <Stats of={p.stats} />
      <WeekHead w={week} onMove={(by) => setPicked(at + by)} first={at === 0} last={at === p.weeks.length - 1} />
      <DayLines of={week.lines} onPick={(date) => router.push(`/day/${date}`)} />
      <View style={{ height: 24 }} />
      <ActionRow title="What if…?" text={`See what time off or other hours do to ${p.race ? "race day" : "your fitness"}.`} button="Try it" onPress={() => router.push("/season")} />
      {p.offers.map((o) => <Row key={o.text} button={o.button} onPress={() => send(o.send)} disabled={busy}>{o.text}</Row>)}
      <Fold name="About this plan" hint={p.about.hint}>
        {p.about.text.map((x) => <T key={x} kind="note" style={{ marginBottom: 14 }}>{x}</T>)}
        <View style={{ gap: 12 }}>
          {p.phases.map((x) => (
            <View key={x.id} style={{ flexDirection: "row", gap: 12 }}>
              <View style={{ width: 5, borderRadius: 3, backgroundColor: phaseColor(t, x.id) }} />
              <View style={{ flex: 1 }}><T kind="strong" style={{ fontSize: 16 }}>{x.name}</T><T kind="note">{x.text}</T></View>
            </View>
          ))}
        </View>
      </Fold>
      {p.changes.length ? (
        <Fold name="Recent changes" hint={String(p.changes.length)}>
          <View style={{ gap: 12 }}>{p.changes.map((c, i) => <View key={i}><T kind="small">{c.day}</T><T kind="note" color={t.ink}>{c.text}</T></View>)}</View>
        </Fold>
      ) : null}
    </View>
  );
}
