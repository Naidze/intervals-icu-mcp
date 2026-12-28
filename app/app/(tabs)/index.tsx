// Today: how you are (Morning), the workout (Before) and what you did (After). The server says what and in which words
// (src/watts/todaydata.ts); this file only lays it out.
import { useLocalSearchParams } from "expo-router";
import { type ReactNode, useEffect, useState } from "react";
import { ActivityIndicator, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Switch, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { Moment, TodayData } from "../../../src/watts/apptypes";
import { SITE } from "../../lib/api";
import { samples, useToday } from "../../lib/today";
import { useTheme } from "../../theme";
import { Feel } from "../../ui/feel";
import { Graph, Legend } from "../../ui/graph";
import { Button, Fold, Row, Section, T } from "../../ui/parts";
import { Ring } from "../../ui/ring";
import { SportSign } from "../../ui/sign";
import { Spark, Stages } from "../../ui/spark";
import { Steps } from "../../ui/steps";
import { Week } from "../../ui/week";
import { Zones } from "../../ui/zones";

type Send = ReturnType<typeof useToday>["send"];
const PAD = 20;

export default function Today() {
  const t = useTheme(), { day, setDay, busy, updating, trouble, clear, load, send, isSample } = useToday();
  const asked = useLocalSearchParams<{ moment?: Moment }>().moment;
  const [pulled, setPulled] = useState(false);
  // The rider's own pick holds until the day itself moves on (a ride came in, a new day).
  const plan = day?.state === "plan" ? day : null, key = plan ? plan.date + plan.moment : "";
  const [pick, setPick] = useState<{ key: string; to: Moment } | null>(null);
  const moment = plan?.workout ? (pick?.key === key && pick.to) || plan.moment : null;
  const go = (to: Moment) => {
    // The sample has two days: one with the ride to come, one with it done.
    if (isSample) {
      const next = to === "after" ? samples.after : samples.before;
      setDay(next);
      setPick({ key: next.date + next.moment, to });
    } else setPick({ key, to });
  };
  useEffect(() => {
    if (isSample && asked) go(asked);
  }, [isSample, asked]);
  const pull = async () => {
    setPulled(true);
    await load();
    setPulled(false);
  };

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: t.bg }}>
      {trouble ? (
        <Pressable onPress={clear} accessibilityRole="button" accessibilityHint="Closes this message" style={{ marginHorizontal: PAD, marginVertical: 8, padding: 14, borderRadius: 12, backgroundColor: t.soft }}>
          <T kind="note" color={t.err} accessibilityLiveRegion="polite">{trouble}</T>
        </Pressable>
      ) : null}
      <ScrollView contentContainerStyle={{ paddingBottom: 110 }} refreshControl={<RefreshControl refreshing={pulled} onRefresh={pull} tintColor={t.muted} />}>
        {!day ? (
          busy ? <ActivityIndicator style={{ marginTop: 160 }} color={t.muted} /> : <Wait title="Today" text="Pull down to try again." />
        ) : day.state !== "plan" ? (
          <Wait title={day.state === "none" ? "No plan yet" : day.state === "waiting" ? "Almost there" : "One more step"} text={"text" in day ? day.text : ""}>
            <Button main label="Open watts-next.cc" onPress={() => Linking.openURL(SITE)} />
          </Wait>
        ) : (
          <Day d={day} moment={moment} go={go} send={send} busy={busy || updating} updating={updating || (busy && !pulled)} trouble={trouble} />
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const Wait = ({ title, text, children }: { title: string; text: string; children?: ReactNode }) => (
  <View style={{ padding: PAD, paddingTop: 90, gap: 14 }}>
    <T kind="title" accessibilityRole="header">{title}</T>
    <T>{text}</T>
    {children}
  </View>
);

function Day({ d, moment, go, send, busy, updating, trouble }: { trouble: string; d: TodayData; moment: Moment | null; go: (m: Moment) => void; send: Send; busy: boolean; updating: boolean }) {
  const t = useTheme(), w = d.workout, noun = w?.sport === "run" ? "run" : "ride";
  const morning = moment === "morning", before = moment === "before", after = moment === "after";
  return (
    <View style={{ paddingHorizontal: PAD }}>
      {w ? (
        <View accessibilityRole="tablist" style={{ flexDirection: "row", gap: 24, marginTop: 6 }}>
          {([["morning", "Morning"], ["before", `Before you ${noun}`], ["after", "After"]] as const).map(([m, name]) => (
            <Pressable key={m} onPress={() => go(m)} accessibilityRole="tab" accessibilityState={{ selected: m === moment }} style={{ minHeight: 44, justifyContent: "center", borderBottomWidth: 2, borderBottomColor: m === moment ? t.accent : "transparent" }}>
              <T kind="strong" maxFontSizeMultiplier={1.2} color={m === moment ? t.ink : t.muted}>{name}</T>
            </Pressable>
          ))}
        </View>
      ) : null}
      {/* Always there, so nothing jumps when it comes and goes. */}
      <View style={{ height: 30, flexDirection: "row", alignItems: "center", gap: 8 }} accessibilityLiveRegion="polite">
        {updating ? <><ActivityIndicator size="small" color={t.muted} /><T kind="small">Working out your day…</T></> : null}
      </View>

      {!w && d.off ? <Head line={d.day} title={d.off.title} text={d.off.text} sign={d.off.sign} /> : null}
      {morning ? <Head line={d.day} title={d.ready.title} text={d.ready.text} side={d.ready.score != null ? <Ring score={d.ready.score} step={d.ready.tier} /> : null} /> : null}
      {morning && w ? (
        <Pressable onPress={() => go(w.done ? "after" : "before")} accessibilityRole="button" style={({ pressed }) => [{ opacity: pressed ? 0.6 : 1 }]}>
          <Section style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
            <View style={{ flex: 1 }}>
              <T kind="small">{w.done ? "Done today" : "Today"}</T>
              <T kind="strong">{w.name}</T>
              <T kind="small">{w.summary}</T>
            </View>
            <View style={{ width: 130 }}><Graph g={w.graph} height={40} small label="" /></View>
          </Section>
        </Pressable>
      ) : null}
      {before && w ? (
        <>
          <Head line={[d.day, w.line].filter(Boolean).join(" · ")} title={w.name} text={w.text} sign={w.sport} />
          {w.feel ? <T kind="note" style={{ marginTop: -8, marginBottom: 14 }}>{w.feel}</T> : null}
          <View style={{ marginHorizontal: -PAD }}><Graph g={w.done ? { ...w.graph, ride: undefined, hr: undefined } : w.graph} height={210} label={`${w.name}: ${w.summary}`} /></View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 16, rowGap: 12, justifyContent: "space-between", paddingVertical: 16 }}>
            {w.stats.map((s) => <Stat key={s.name} {...s} />)}
          </View>
        </>
      ) : null}
      {after && w ? (
        w.done ? (
          <>
            <Head line={w.done.line} title={w.name} text={w.done.text} sign={w.sport} side={w.done.score ? <View style={{ alignItems: "flex-end" }}><T kind="title">{w.done.score}</T><T kind="small">Score</T></View> : null} />
            <View style={{ marginHorizontal: -PAD }}><Graph g={w.graph} height={210} label={`${w.name}, as you did it`} /></View>
            <Legend g={w.graph} run={noun === "run"} />
            {w.done.numbers.length ? (
              <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: 14, marginTop: 20 }}>
                {w.done.numbers.map((x) => <View key={x.name} accessible style={{ width: "33.3%" }}><T kind="head" style={{ fontVariant: ["tabular-nums"] }}>{x.value}</T><T kind="small">{x.name}</T></View>)}
              </View>
            ) : null}
            {w.done.note ? <T kind="note" style={{ marginTop: 14 }}>{w.done.note}</T> : null}
            <View style={{ height: 18 }} />
            {w.done.zones ? <Fold name="Time in zones" hint={w.done.zones.hint}><Zones of={w.done.zones.parts} /></Fold> : null}
          </>
        ) : (
          <Head line={d.day} title={noun === "run" ? "Not run yet" : "Not ridden yet"} text={`Your ${noun} shows up here once it's on Intervals.icu, with its score and how it compared with ${w.name}.`} />
        )
      ) : null}

      {morning || !w ? <CheckIn d={d} send={send} busy={busy} trouble={trouble} /> : null}
      {after ? null : d.offers.map((o) => <Row key={o.text} button={o.button} onPress={() => send(o.send)} disabled={busy}>{o.text}</Row>)}
      {d.rate.filter((r) => (r.day === "Today" ? after || !w : morning || !w)).map((r) => <Rate key={r.text + r.day} r={r} send={send} busy={busy} />)}
      {d.note ? (
        <Section style={{ flexDirection: "row", gap: 14 }}>
          <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: t.accent, alignItems: "center", justifyContent: "center" }}><T kind="strong" maxFontSizeMultiplier={1} color={t.accentInk}>C</T></View>
          <View style={{ flex: 1, gap: 6 }}>
            <T>{d.note.text}</T>
            {d.note.stale ? <T kind="note">Your plan changed since this note. The coach is updating it.</T> : null}
          </View>
        </Section>
      ) : null}
      {before && w ? (
        <>
          <Fold name="Workout steps">
            {w.about ? <T kind="note" style={{ marginBottom: 16 }}>{w.about}</T> : null}
            <Steps of={w.steps} />
          </Fold>
          {w.fuel.length ? <Fold name="Fuel">{w.fuel.map((f) => <T key={f} kind="note" style={{ marginBottom: 8 }}>{f}</T>)}</Fold> : null}
        </>
      ) : null}
      {d.others.length ? (
        <Section style={{ gap: 14 }}>
          <T kind="strong">Also today</T>
          {d.others.map((o, i) => (
            <View key={i} style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
              <SportSign s={o.sign} color={t.ink} size={22} />
              <View style={{ flex: 1 }}><T kind="strong" style={{ fontSize: 16 }}>{o.name}</T><T kind="note">{o.text}</T></View>
              {o.done ? <T kind="strong" color={t.accent} accessibilityLabel="Done">✓</T> : null}
            </View>
          ))}
        </Section>
      ) : null}
      {d.week ? (
        <Section>
          <T kind="strong">This week</T>
          <T kind="note">{d.week.title} · {d.week.text}</T>
          <Week days={d.week.days} />
        </Section>
      ) : null}
      <Section style={{ flexDirection: "row", gap: 14 }}>
        <View style={{ flex: 1 }}><T kind="strong">{d.goal.name}</T><T kind="note">{d.goal.text}</T></View>
        <T kind="note">{d.goal.left}</T>
      </Section>
    </View>
  );
}

function Head({ line, title, text, side = null, sign = null }: { line: string; title: string; text: string; side?: ReactNode; sign?: Parameters<typeof SportSign>[0]["s"] }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 14, paddingBottom: 18 }}>
      <View style={{ flex: 1, gap: 4 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}><SportSign s={sign} color={t.muted} size={18} /><T kind="note" style={{ flexShrink: 1 }}>{line}</T></View>
        <T kind="title" accessibilityRole="header">{title}</T>
        {text ? <T>{text}</T> : null}
      </View>
      {side}
    </View>
  );
}

const Stat = ({ value, name }: { value: string; name: string }) => <View accessible><T kind="big" style={{ fontVariant: ["tabular-nums"] }}>{value}</T><T kind="small">{name}</T></View>;

function CheckIn({ d, send, busy, trouble }: { trouble: string; d: TodayData; send: Send; busy: boolean }) {
  const t = useTheme(), { checkin: c, stats, reasons, notes, updated, title, text, score, tier } = d.ready;
  const [slept, setSlept] = useState(c.slept);
  useEffect(() => setSlept(c.slept), [c.slept]);
  const save = (more: object) => send({ do: "checkin", ...(c.feel ? { feel: c.feel } : {}), ...(slept ? { slept } : {}), sick: c.sick ? 1 : 0, ...more });
  return (
    <>
      {d.workout ? null : (
        <Section style={{ flexDirection: "row", gap: 16, alignItems: "center" }}>
          {score != null ? <Ring score={score} step={tier} size={76} /> : null}
          <View style={{ flex: 1 }}><T kind="head">{title}</T><T kind="note">{text}</T></View>
        </Section>
      )}
      <Section style={{ gap: 14 }}>
        {c.sleeps ? (
          <View style={{ gap: 8 }}>
            <T kind="note">How did you sleep?</T>
            <View style={{ flexDirection: "row", gap: 8 }}>
              {c.sleeps.map((word, i) => (
                <Pressable
                  key={word}
                  disabled={busy}
                  // Asked before the feel, so on its own it isn't saved yet.
                  onPress={() => { setSlept(i + 1); if (c.feel || c.sick) save({ slept: i + 1 }); }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: slept === i + 1 }}
                  style={{ flex: 1, minHeight: 44, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: slept === i + 1 ? t.accent : t.soft }}
                >
                  <T kind="note" color={slept === i + 1 ? t.accentInk : t.ink} style={{ fontWeight: "600" }}>{word}</T>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}
        <Feel value={c.feel} words={c.feelings} disabled={busy} trouble={trouble} onPick={(feel) => save({ feel })} />
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 44 }}>
          <T kind="note" color={t.ink}>Sick or injured</T>
          <Switch style={{ alignSelf: "center" }} value={c.sick} disabled={busy} onValueChange={(sick) => save({ sick: sick ? 1 : 0 })} trackColor={{ true: t.accent, false: undefined }} accessibilityLabel="Sick or injured" />
        </View>
      </Section>
      {stats.length ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", borderRadius: 14, backgroundColor: t.card, borderWidth: StyleSheet.hairlineWidth, borderColor: t.line, paddingVertical: 6, marginBottom: 14 }}>
          {stats.map((s) => (
            <View key={s.id} accessible style={{ width: "33.3%", paddingLeft: 12, paddingRight: 8, paddingVertical: 8 }}>
              <T kind="small" numberOfLines={1} maxFontSizeMultiplier={1.15}>{s.name}</T>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: s.tone === "good" ? t.zones[2] : s.tone === "bad" ? t.zones[4] : t.zones[0] }} />
                <T kind="head" maxFontSizeMultiplier={1.15} numberOfLines={1} style={{ flexShrink: 1, fontSize: 17 }}>{s.value}<T kind="small" maxFontSizeMultiplier={1.15} style={{ fontSize: 12 }}> {s.unit}</T></T>
                {s.stages ? <Stages of={s.stages} /> : s.line ? <Spark of={s.line} color={{ sleep: t.zones[1], hrv: t.accent, rhr: t.hr, load: t.zones[4] }[s.id] || t.ink} /> : null}
              </View>
            </View>
          ))}
        </View>
      ) : null}
      {reasons.length ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 16 }}>
          {reasons.map((r) => (
            <View key={r.text} style={{ flexDirection: "row", gap: 6, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, backgroundColor: t.soft }}>
              <T kind="note" color={r.good ? t.accent : t.zones[4]} accessibilityLabel={r.good ? "Good:" : "Holds you back:"}>{r.good ? "↑" : "↓"}</T>
              <T kind="note" color={t.ink} style={{ flexShrink: 1 }}>{r.text[0].toUpperCase() + r.text.slice(1)}</T>
            </View>
          ))}
        </View>
      ) : null}
      {notes.map((n) => <T key={n} kind="note" style={{ marginBottom: 14 }}>{n}</T>)}
      <Row button="Refresh" onPress={() => send({ do: "refresh" })} disabled={busy}>{updated ? `Updated ${updated}. ` : ""}{c.sleeps ? "New training on Intervals.icu?" : "New sleep or HRV data?"}</Row>
    </>
  );
}

function Rate({ r, send, busy }: { r: TodayData["rate"][number]; send: Send; busy: boolean }) {
  const t = useTheme();
  return (
    <Section style={{ gap: 8 }}>
      <View><T kind="strong">{r.text}</T><T kind="note">{r.day} · 1 = very easy, 10 = all-out</T></View>
      {/* One row: narrow, but the whole height and the gaps between can be tapped. */}
      <View style={{ flexDirection: "row", marginHorizontal: -2 }}>
        {Array.from({ length: 10 }, (_, i) => (
          <Pressable key={i} disabled={busy} onPress={() => send({ ...r.send, rpe: i + 1 })} accessibilityRole="button" accessibilityLabel={`${i + 1} of 10`} style={({ pressed }) => ({ flex: 1, height: 44, paddingHorizontal: 2, justifyContent: "center", opacity: pressed ? 0.6 : 1 })}>
            <View style={{ height: 34, borderRadius: 9, alignItems: "center", justifyContent: "center", backgroundColor: t.soft }}>
              <T kind="note" color={t.ink} maxFontSizeMultiplier={1.2} style={{ fontWeight: "600" }}>{i + 1}</T>
            </View>
          </Pressable>
        ))}
      </View>
    </Section>
  );
}
