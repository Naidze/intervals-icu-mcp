// The plan: the goal, a bar for every week, this week, and the weeks to open (src/watts/plan/plandata.ts).
import { useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";
import type { PlanData } from "../../../src/watts/phone/apptypes";
import { useGo } from "../../lib/go";
import { usePlan } from "../../lib/plan";
import { UNDER_BAR } from "../../lib/bar";
import { useTheme } from "../../theme";
import { SampleBar } from "../../ui/back";
import { ActionRow, Button, Flash, Fold, Heading, PAD, Row, T } from "../../ui/parts";
import { phaseColor, Season } from "../../ui/season";
import { Week as Bars } from "../../ui/week";
import { Week } from "../../ui/weekdays";
import { Told, Without } from "../../ui/without";
import { Scrolls } from "../../ui/tabbed";
import { Head, Stats, Trouble, Wait } from "../../ui/workout";

export default function PlanScreen() {
  const t = useTheme(),
    { data, busy, trouble, clear, load, send } = usePlan(),
    [pulled, setPulled] = useState(false);
  const pull = async () => {
    setPulled(true);
    await load();
    setPulled(false);
  };
  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: t.bg }}>
      <SampleBar />
      <Trouble text={trouble} onClose={clear} />
      <Told />
      <Scrolls>
        <ScrollView
          contentContainerStyle={{ paddingBottom: UNDER_BAR }}
          refreshControl={<RefreshControl refreshing={pulled} onRefresh={pull} tintColor={t.muted} />}
        >
          {!data ? (
            busy ? (
              <ActivityIndicator style={{ marginTop: 160 }} color={t.muted} />
            ) : (
              <Wait title="Plan" text="Pull down to try again." />
            )
          ) : data.state !== "plan" ? (
            <Without of={data} title="No plan yet" />
          ) : (
            <Plan p={data} send={send} busy={busy} />
          )}
        </ScrollView>
      </Scrolls>
    </SafeAreaView>
  );
}

function Plan({ p, send, busy }: { p: PlanData; send: ReturnType<typeof usePlan>["send"]; busy: boolean }) {
  const t = useTheme(),
    router = useRouter(),
    go = useGo(),
    [menu, setMenu] = useState(false);
  const day = (date: string) => router.push(`/day/${date}`),
    at = p.weeks.findIndex((w) => w.current),
    weeks = (n: number) => `${n} ${n === 1 ? "week" : "weeks"}`;
  const past = p.weeks.filter((w) => w.past),
    coming = p.weeks.filter((w) => !w.past && !w.current),
    next = coming.slice(0, 4),
    later = coming.slice(4);
  const undo = p.offers.filter((o) => o.send.do !== "sync"),
    sync = p.actions ? [] : p.offers.filter((o) => o.send.do === "sync");
  const pencil = (
    <Pressable
      onPress={() => setMenu(!menu)}
      accessibilityRole="button"
      accessibilityLabel="Change the plan"
      accessibilityState={{ expanded: menu }}
      hitSlop={6}
      style={({ pressed }) => ({
        width: 38,
        height: 38,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: menu ? t.accent : t.line,
        alignItems: "center",
        justifyContent: "center",
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <Svg width={17} height={17} viewBox="0 0 24 24">
        <Path
          d="M4 20l1-4.5L16.5 4a2.1 2.1 0 0 1 3 0l.5.5a2.1 2.1 0 0 1 0 3L8.5 19 4 20zM14 6.5l3.5 3.5"
          fill="none"
          stroke={t.ink}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </Pressable>
  );
  return (
    <View style={{ paddingHorizontal: PAD, paddingTop: 20 }}>
      {undo.map((o) => (
        <View key={o.text} style={{ marginBottom: 20 }}>
          <Flash button={o.button} onPress={() => send(o.send)} disabled={busy}>
            {o.text}
          </Flash>
        </View>
      ))}
      <View style={{ zIndex: 1 }}>
        <Head line={p.goal.line} title={p.goal.name} text={p.goal.text} side={p.menu?.length ? pencil : null} />
        {menu ? (
          <View
            accessibilityRole="menu"
            style={{
              position: "absolute",
              top: 44,
              right: 0,
              width: 260,
              borderRadius: 14,
              borderWidth: 1,
              borderColor: t.line,
              backgroundColor: t.card,
              boxShadow: "0 12px 32px rgba(0,0,0,0.3)",
            }}
          >
            {p.menu!.map((m, i) => (
              <Pressable
                key={m.name}
                onPress={() => {
                  setMenu(false);
                  go(m.open);
                }}
                accessibilityRole="menuitem"
                style={({ pressed }) => ({
                  paddingVertical: 11,
                  paddingHorizontal: 16,
                  borderTopWidth: i ? 1 : 0,
                  borderTopColor: t.line,
                  opacity: pressed ? 0.6 : 1,
                })}
              >
                <T kind="strong">{m.name}</T>
                <T kind="small">{m.text}</T>
              </Pressable>
            ))}
          </View>
        ) : null}
      </View>
      <Season p={p} />
      <Stats of={p.stats} />
      <ActionRow
        title="What if…?"
        text={`See what time off or other hours do to ${p.race ? "race day" : "your fitness"}.`}
        button="Try it"
        onPress={() => router.push("/season")}
      />
      {p.now ? (
        <>
          <Bars of={p.now} onPick={day} />
          <View style={{ height: 14 }} />
        </>
      ) : null}
      {at >= 0 ? <Week w={p.weeks[at]} onPick={day} /> : null}
      {next.length ? <Heading>Coming up</Heading> : null}
      {next.map((w) => (
        <Week key={w.n} w={w} onPick={day} />
      ))}
      {later.length ? (
        <Fold name="Later weeks" hint={weeks(later.length)}>
          {later.map((w) => (
            <Week key={w.n} w={w} onPick={day} />
          ))}
        </Fold>
      ) : null}
      {past.length ? (
        <Fold name="Earlier weeks" hint={weeks(past.length)}>
          {past.map((w) => (
            <Week key={w.n} w={w} onPick={day} />
          ))}
        </Fold>
      ) : null}
      <Fold name="About this plan" hint={p.about.hint}>
        {p.about.text.map((x) => (
          <T key={x} kind="small" style={{ fontSize: 14, lineHeight: 21, marginBottom: 12 }}>
            {x}
          </T>
        ))}
        <View style={{ gap: 10 }}>
          {p.phases.map((x) => (
            <View key={x.id} style={{ flexDirection: "row", gap: 10 }}>
              <View
                style={{ width: 10, height: 10, borderRadius: 5, marginTop: 6, backgroundColor: phaseColor(t, x.id) }}
              />
              <T kind="small" style={{ flex: 1, fontSize: 14, lineHeight: 21 }}>
                <T kind="strong" style={{ fontSize: 14, fontWeight: "700" }}>
                  {x.name}
                </T>{" "}
                {x.text}
              </T>
            </View>
          ))}
        </View>
      </Fold>
      {p.changes.length ? (
        <Fold name="Recent changes" hint={`${p.changes.length} ${p.changes.length === 1 ? "change" : "changes"}`}>
          <View style={{ gap: 8 }}>
            {p.changes.map((c, i) => (
              <View key={i} accessible style={{ flexDirection: "row" }}>
                <T kind="small" style={{ width: 82, lineHeight: 20 }}>
                  {c.day}
                </T>
                <T kind="small" color={t.ink} style={{ flex: 1, fontSize: 14, lineHeight: 20 }}>
                  {c.text}
                </T>
              </View>
            ))}
          </View>
        </Fold>
      ) : null}
      {p.daily ? (
        <Fold name="Daily adjustments" hint={p.daily.hint}>
          <T kind="small" style={{ fontSize: 14, lineHeight: 21, marginBottom: 12 }}>
            {p.daily.text}
          </T>
          <View style={{ alignItems: "flex-start" }}>
            <Button label={p.daily.button} onPress={() => send(p.daily!.send)} disabled={busy} />
          </View>
        </Fold>
      ) : null}
      {p.actions?.map((a) => (
        <ActionRow
          key={a.title}
          title={a.title}
          text={a.text}
          button={a.button}
          onPress={() =>
            a.open
              ? go(a.open)
              : a.sure
                ? Alert.alert(a.title, a.sure, [
                    { text: "Cancel", style: "cancel" },
                    { text: a.button, style: "destructive", onPress: () => send(a.send) },
                  ])
                : send(a.send)
          }
          disabled={busy && !a.open}
        />
      ))}
      {sync.map((o) => (
        <Row key={o.text} button={o.button} onPress={() => send(o.send)} disabled={busy}>
          {o.text}
        </Row>
      ))}
    </View>
  );
}
