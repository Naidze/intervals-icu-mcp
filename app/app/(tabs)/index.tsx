// Today: how you are (Morning), the workout (Before) and what you did (After). The server says what and in which words
// (src/watts/today/todaydata.ts); this file only lays it out.
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  type ScrollViewInstance,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { Moment, TodayData, WorkoutData } from "../../../src/watts/phone/apptypes";
import { SITE } from "../../lib/api";
import { dailySample, samples, useToday } from "../../lib/today";
import { UNDER_BAR } from "../../lib/bar";
import { useTheme } from "../../theme";
import { SampleBar } from "../../ui/back";
import { TypingDots } from "../../ui/chat";
import { CheckIn } from "../../ui/checkin";
import { Daily } from "../../ui/daily";
import { useGo } from "../../lib/go";
import { Gate, GREEN } from "../../ui/gate";
import { Graph, HeroGraph, Legend } from "../../ui/graph";
import { Button, Card, Flash, Fold, PAD, Row, Section, T } from "../../ui/parts";
import { Ring } from "../../ui/ring";
import { Week } from "../../ui/week";
import { Debrief, Result } from "../../ui/score";
import { Besides, InsteadButtons, OfferRow, Tip } from "../../ui/session";
import { SportSign } from "../../ui/sign";
import { Ask, Question } from "../../ui/ask";
import { Story } from "../../ui/story";
import { Credit, Fuel, Head, Numbers, Score, Stats, Trouble, Wait, WorkoutFolds } from "../../ui/workout";
import { Choice } from "../../ui/choice";
import { Told, Without } from "../../ui/without";
import { Swipe } from "../../ui/swipe";
import { Scrolls } from "../../ui/tabbed";
import { Zones } from "../../ui/zones";

type Send = ReturnType<typeof useToday>["send"];
const MOMENTS: Moment[] = ["morning", "before", "after"];

export default function Today() {
  const router = useRouter();
  const t = useTheme(),
    { day, setDay, busy, updating, trouble, clear, load, send, isSample } = useToday();
  const asked = useLocalSearchParams<{ moment?: Moment | "daily" }>().moment;
  const [pulled, setPulled] = useState(false),
    scroll = useRef<ScrollViewInstance>(null),
    y = useRef(0),
    above = useRef(0);
  const gate = day && "gate" in day ? day.gate : undefined;
  // The rider's own pick holds until the day itself moves on (a ride came in, a new day).
  const plan = day?.state === "plan" ? day : null,
    key = plan ? plan.date + plan.moment : "";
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
    if (isSample && asked === "daily") return setDay(dailySample);
    if (!asked || asked === "daily" || !plan) return;
    go(asked);
    if (!isSample) router.setParams({ moment: undefined });
  }, [isSample, asked, !!plan]);
  // Another moment starts at its top, not halfway down.
  const turn = (to: Moment) => {
    go(to);
    if (y.current > above.current) scroll.current?.scrollTo({ y: above.current, animated: false });
  };
  const pull = async () => {
    setPulled(true);
    await load();
    setPulled(false);
  };

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: gate ? GREEN : t.bg }}>
      <SampleBar />
      <Trouble text={trouble} onClose={clear} />
      <Told />
      <Scrolls>
        <ScrollView
          ref={scroll}
          style={{ backgroundColor: t.bg }}
          stickyHeaderIndices={moment ? [1] : undefined}
          onScroll={(e) => {
            y.current = e.nativeEvent.contentOffset.y;
          }}
          scrollEventThrottle={32}
          contentContainerStyle={{ paddingBottom: UNDER_BAR }}
          refreshControl={<RefreshControl refreshing={pulled} onRefresh={pull} tintColor={t.muted} />}
        >
          {!day ? (
            busy ? (
              <ActivityIndicator style={{ marginTop: 160 }} color={t.muted} />
            ) : (
              <Wait title="Today" text="Pull down to try again." />
            )
          ) : day.state === "daily" ? (
            <Daily d={day} send={send} busy={busy} trouble={trouble} />
          ) : day.state === "none" ? (
            <Without of={day} title="No plan yet" />
          ) : day.state !== "plan" && gate ? (
            <Gate key={day.state} of={gate} onNext={load} busy={busy} />
          ) : day.state !== "plan" ? (
            <Wait
              title={day.state === "waiting" ? "Almost there" : "One more step"}
              text={"text" in day ? day.text : ""}
            >
              <Button main label="Open watts-next.cc" onPress={() => Linking.openURL(SITE)} />
            </Wait>
          ) : (
            // The moments stay at the top while the page scrolls, so their row is a child of the list itself.
            [
              <Top
                key="top"
                d={day}
                send={send}
                busy={busy || updating}
                updating={updating || (busy && !pulled)}
                onHeight={(h) => {
                  above.current = h;
                }}
              />,
              day.workout ? (
                <Moments d={day} key="moments" run={day.workout.sport === "run"} at={moment} onPick={turn} />
              ) : null,
              <Day key="day" d={day} moment={moment} go={turn} send={send} busy={busy || updating} trouble={trouble} />,
            ]
          )}
        </ScrollView>
      </Scrolls>
    </SafeAreaView>
  );
}

/** What stands above the moments. */
function Top({
  d,
  updating,
  onHeight,
  ...act
}: {
  d: TodayData;
  send: Send;
  busy: boolean;
  updating: boolean;
  onHeight: (h: number) => void;
}) {
  const t = useTheme();
  return (
    <View onLayout={(e) => onHeight(e.nativeEvent.layout.height)} style={{ paddingHorizontal: PAD }}>
      {/* Always there, so nothing jumps when it comes and goes. */}
      <View style={{ height: 24, flexDirection: "row", alignItems: "center", gap: 8 }} accessibilityLiveRegion="polite">
        {updating ? (
          <>
            <ActivityIndicator size="small" color={t.muted} />
            <T kind="small">Working out your day…</T>
          </>
        ) : null}
      </View>
      {d.story ? <Story of={d.story} {...act} /> : null}
      <Ask of={d.asks?.top} {...act} />
      <Ask of={d.asks?.test} {...act} />
    </View>
  );
}

function Moments({
  d,
  run,
  at,
  onPick,
}: {
  d: TodayData;
  run: boolean;
  at: Moment | null;
  onPick: (m: Moment) => void;
}) {
  const c = d.ready.checkin;
  const completed = {
    morning: !!(c.feel || c.sick),
    before: !!d.workout?.done,
    after: !!d.workout?.done && !d.rate.some((r) => r.send.date === d.date),
  };
  const t = useTheme(),
    name = { morning: "Morning", before: `Before you ${run ? "run" : "ride"}`, after: "After" };
  return (
    <View
      accessibilityRole="tablist"
      style={{ flexDirection: "row", gap: 14, paddingHorizontal: PAD, paddingBottom: 8, backgroundColor: t.bg }}
    >
      {MOMENTS.map((m) => (
        <Pressable
          key={m}
          onPress={() => onPick(m)}
          hitSlop={4}
          accessibilityRole="tab"
          accessibilityLabel={name[m] + (completed[m] ? ", completed" : "")}
          accessibilityState={{ selected: m === at }}
          style={{
            flexShrink: 1,
            minHeight: 40,
            justifyContent: "center",
            borderBottomWidth: 2,
            borderBottomColor: m === at ? t.accent : "transparent",
          }}
        >
          <T kind="strong" maxFontSizeMultiplier={1.2} color={m === at ? t.ink : t.muted}>
            {name[m]}
            {completed[m] ? <T color={t.accent}> ✓</T> : null}
          </T>
        </Pressable>
      ))}
    </View>
  );
}

function Day({
  d,
  moment,
  go,
  send,
  busy,
  trouble,
}: {
  trouble: string;
  d: TodayData;
  moment: Moment | null;
  go: (m: Moment) => void;
  send: Send;
  busy: boolean;
}) {
  const t = useTheme(),
    router = useRouter(),
    open = useGo(),
    w = d.workout,
    noun = w?.sport === "run" ? "run" : "ride",
    act = { send, busy };
  const note = moment && d.notesByMoment ? d.notesByMoment[moment] : d.note;
  const morning = moment === "morning",
    before = moment === "before",
    after = moment === "after";
  // Putting another workout in today's place stands apart from the rows that do something small.
  const swaps = d.offers.filter((o) => o.send.do === "set"),
    rows = d.offers.filter((o) => o.send.do !== "set");
  return (
    <View style={{ paddingHorizontal: PAD, paddingTop: w ? 12 : 0 }}>
      <Swipe at={moment ? MOMENTS.indexOf(moment) : 0} of={w ? MOMENTS.length : 1} onTo={(i) => go(MOMENTS[i])}>
        {!w && d.off ? <Head line={d.day} title={d.off.title} text={d.off.text} sign={d.off.sign} /> : null}
        {morning ? (
          <Head
            line={d.day}
            title={d.ready.title}
            text={d.ready.text}
            credit={d.ready.credit}
            side={d.ready.score != null ? <Ring score={d.ready.score} step={d.ready.tier} /> : null}
          />
        ) : null}
        {morning && w ? (
          <Pressable
            onPress={() => go(w.done ? "after" : "before")}
            accessibilityRole="button"
            style={({ pressed }) => ({ marginTop: 24, opacity: pressed ? 0.6 : 1 })}
          >
            <Section style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                  <SportSign s={w.sport} color={t.accent} size={20} />
                  <T kind="small">{w.done ? "Done today" : "Today"}</T>
                </View>
                <T kind="strong" style={{ fontWeight: "700" }}>
                  {w.name}
                </T>
                <T kind="small">{w.summary}</T>
              </View>
              <View style={{ width: "32%" }}>
                <Graph g={w.graph} height={48} small label="" />
              </View>
            </Section>
          </Pressable>
        ) : null}
        {before && w ? (
          <>
            <Head line={[d.day, w.line].filter(Boolean).join(" · ")} title={w.name} text={w.text} sign={w.sport} />
            {w.feel ? (
              <T kind="note" style={{ marginTop: 8 }}>
                {w.feel}
              </T>
            ) : null}
            <HeroGraph g={w.graph} ride={false} label={`${w.name}: ${w.summary}`} />
            <Stats of={w.stats} line={!!note && !w.credit} />
            {w.credit ? <Credit style={{ marginTop: -8, marginBottom: 12 }}>{w.credit}</Credit> : null}
            {w.fuel.length ? <Fuel>{w.fuel.join(" ")}</Fuel> : null}
            {d.choices?.map((c) => (
              <Section key={c.title} style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
                <T kind="small" style={{ flex: 1 }}>
                  {c.text}
                </T>
                <Choice
                  options={c.options.map((o, i) => [i, o.name] as const)}
                  value={c.options.findIndex((o) => o.on)}
                  disabled={busy}
                  onPick={(i) => {
                    if (!c.options[i].on) send(c.options[i].send);
                  }}
                />
              </Section>
            ))}
          </>
        ) : null}
        {after && w ? (
          w.done ? (
            <>
              <Head
                line={w.done.line}
                title={w.name}
                text={w.done.text}
                credit={w.done.credit}
                sign={w.sport}
                side={w.done.score ? <Score of={w.done.score} /> : null}
              />
              <HeroGraph g={w.graph} label={`${w.name}, as you did it`} />
              <Legend g={w.graph} run={noun === "run"} />
            </>
          ) : (
            <Head
              line={d.day}
              title={noun === "run" ? "Not run yet" : "Not ridden yet"}
              text={`Your ${noun} shows up here once it's on Intervals.icu, with its score and how it compared with ${w.name}.${d.also?.open ? " Already did it? Add it to the plan below." : ""}`}
            />
          )
        ) : null}

        {!after && swaps.length ? (
          <View style={{ gap: 12, marginTop: w ? 4 : 20, marginBottom: 20 }}>
            {swaps.map((o) => (
              <Flash key={o.text} button={o.button} onPress={() => send(o.send)} disabled={busy}>
                {o.text}
              </Flash>
            ))}
          </View>
        ) : null}
        {before || !w ? (
          <View style={{ marginTop: !w && rows.length ? 20 : 0 }}>
            {rows.map((o) => (
              <OfferRow key={o.text} o={o} {...act} />
            ))}
          </View>
        ) : null}
        {!w ? <Besides title="Also today" gym={d.gym} others={[]} {...act} /> : null}
        {morning ? <CheckIn d={d} send={send} busy={busy} trouble={trouble} /> : null}

        {note ? (
          <View style={{ flexDirection: "row", gap: 12, marginVertical: 20 }}>
            <View
              style={{
                width: 28,
                height: 28,
                borderRadius: 14,
                backgroundColor: t.accent,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <T kind="small" maxFontSizeMultiplier={1} color={t.accentInk} style={{ fontWeight: "700" }}>
                C
              </T>
            </View>
            <View style={{ flex: 1, gap: 6 }}>
              {note.stale ? (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }} accessibilityLiveRegion="polite">
                  <TypingDots />
                  <T style={{ flex: 1 }}>Coach is reviewing your updated plan…</T>
                </View>
              ) : (
                <T style={{ fontSize: 16 }}>{note.text}</T>
              )}
              <T
                kind="strong"
                color={t.accent}
                accessibilityRole="link"
                onPress={() => open("/coach")}
                style={{ fontSize: 14, alignSelf: "flex-start" }}
              >
                Ask your coach →
              </T>
            </View>
          </View>
        ) : null}

        <Ask of={d.asks?.lesson} {...act} />
        <Question of={d.asks?.question} {...act} />

        {morning ? <Extras d={d} send={send} busy={busy} /> : null}
        {before && w ? (
          <>
            <WorkoutFolds w={w} fuel={false} />
            {d.change ? (
              <Row button="Change" onPress={() => router.push(`/day/${d.date}`)}>
                {d.change}
              </Row>
            ) : null}
            {d.instead ? (
              <Section style={{ paddingVertical: 12, gap: 8 }}>
                <T kind="small">{d.instead.text}</T>
                <InsteadButtons options={d.instead.options} send={send} busy={busy} />
              </Section>
            ) : null}
          </>
        ) : null}
        {after && w?.done ? <Done d={d} w={w} done={w.done} send={send} busy={busy} /> : null}

        {w ? (
          <Besides title="Also today" gym={d.gym} others={d.others} also={d.also} {...act} />
        ) : (
          <Besides title="Also today" others={d.others} also={d.also} shown={d.also?.open} {...act} />
        )}
        {!w ? (
          <>
            {d.tip ? <Tip title="If you like" of={d.tip} {...act} /> : null}
            <Section
              style={{
                marginTop: 24,
                paddingTop: 20,
                paddingBottom: 0,
                flexDirection: "row",
                gap: 16,
                alignItems: "center",
              }}
            >
              {d.ready.score != null ? <Ring score={d.ready.score} step={d.ready.tier} size={64} /> : null}
              <View style={{ flex: 1 }}>
                <T kind="head">{d.ready.title}</T>
                {d.ready.credit ? <Credit style={{ marginTop: 0 }}>{d.ready.credit}</Credit> : null}
                <T kind="note" style={{ lineHeight: 21 }}>
                  {d.ready.text}
                </T>
              </View>
            </Section>
            <CheckIn d={d} send={send} busy={busy} trouble={trouble} />
            <Extras d={d} send={send} busy={busy} />
            {d.rate
              .filter((r) => r.day === "Today")
              .map((r) => (
                <Rate key={r.text} r={r} send={send} busy={busy} />
              ))}
          </>
        ) : null}

        {d.week ? <Week of={d.week} onPick={(date) => router.push(`/day/${date}`)} /> : null}
        <Pressable
          onPress={() => open("/plan")}
          accessibilityRole="link"
          style={({ pressed }) => ({ marginTop: 24, opacity: pressed ? 0.6 : 1 })}
        >
          <Section style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
            <View style={{ flex: 1 }}>
              <T kind="strong">{d.goal.name}</T>
              <T kind="small">{d.goal.text}</T>
            </View>
            <T kind="small">{d.goal.left} ›</T>
          </Section>
        </Pressable>
      </Swipe>
    </View>
  );
}

/** What you did, part by part. */
function Done({
  d,
  w,
  done,
  send,
  busy,
}: {
  d: TodayData;
  w: WorkoutData;
  done: NonNullable<WorkoutData["done"]>;
  send: Send;
  busy: boolean;
}) {
  const go = useGo(),
    b = done.debrief,
    act = { send, busy };
  return (
    <>
      {b ? (
        <>
          <Debrief d={b} reps />
          <Row button="Ask" onPress={() => go("/coach?ask=" + encodeURIComponent(b.ask))}>
            Want to go deeper? Your coach has these numbers.
          </Row>
        </>
      ) : null}
      {d.tip ? <Tip title="If you like" of={d.tip} {...act} /> : null}
      <Section style={{ paddingTop: 16, paddingBottom: 16, gap: 10 }}>
        <T kind="small" style={{ fontSize: 12, fontWeight: "600", letterSpacing: 0.5 }}>
          {w.sport === "run" ? "YOUR RUN" : "YOUR RIDE"}
        </T>
        <Numbers of={done.numbers} />
        {done.also ? <T kind="small">{done.also}</T> : null}
      </Section>
      {done.result ? (
        <Section style={{ paddingVertical: 16 }}>
          <Result of={done.result} />
        </Section>
      ) : null}
      {done.zones ? (
        <Fold name="Time in zones" hint={done.zones.hint}>
          <Zones of={done.zones.parts} />
        </Fold>
      ) : null}
      {done.note ? (
        <Section style={{ paddingVertical: 12 }}>
          <T kind="small">{done.note}</T>
        </Section>
      ) : null}
      {d.rate
        .filter((r) => r.day === "Today")
        .map((r) => (
          <Rate key={r.text} r={r} send={send} busy={busy} />
        ))}
      {d.after?.map((o) => (
        <OfferRow key={o.button} o={o} {...act} />
      ))}
    </>
  );
}

/** Under the coach's note in the morning: Garmin's new thresholds, rides of the last days without a rating. */
function Extras({ d, send, busy }: { d: TodayData; send: Send; busy: boolean }) {
  const t = useTheme(),
    o = d.thresholds;
  return (
    <>
      {o ? (
        <Card style={{ marginVertical: 16 }}>
          <T kind="head" style={{ fontSize: 16, marginBottom: 4 }}>
            {o.title}
          </T>
          {o.rows.map((r, i) => (
            <View
              key={r.name}
              accessible
              style={{
                flexDirection: "row",
                gap: 10,
                paddingVertical: 6,
                borderTopWidth: i ? 1 : 0,
                borderTopColor: t.line,
              }}
            >
              <T kind="strong" style={{ width: 56, fontWeight: "700" }}>
                {r.name}
              </T>
              <View style={{ flex: 1 }}>
                <T kind="text">
                  <T kind="note" style={{ textDecorationLine: "line-through" }}>
                    {r.was}
                  </T>{" "}
                  →{" "}
                  <T kind="strong" style={{ fontWeight: "700" }}>
                    {r.now}
                  </T>
                </T>
                <T kind="small">{r.from}</T>
              </View>
            </View>
          ))}
          <T kind="small" style={{ marginTop: 8 }}>
            {o.text}
          </T>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 14 }}>
            <Button main compact label={o.button} onPress={() => send(o.send)} disabled={busy} />
            <Button label="Not now" onPress={() => send(o.skip)} disabled={busy} />
          </View>
        </Card>
      ) : null}
      {d.rate
        .filter((r) => r.day !== "Today")
        .map((r) => (
          <Rate key={r.text + r.day} r={r} send={send} busy={busy} />
        ))}
    </>
  );
}

function Rate({ r, send, busy }: { r: TodayData["rate"][number]; send: Send; busy: boolean }) {
  const t = useTheme();
  return (
    <Card style={{ marginVertical: 16, gap: 10 }}>
      <View>
        <T kind="strong" style={{ fontWeight: "700" }}>
          {r.text}
        </T>
        <T kind="small">{r.day} · 1 = very easy, 10 = all-out</T>
      </View>
      {/* One row: narrow, but the whole height and the gaps between can be tapped. */}
      <View style={{ flexDirection: "row", marginHorizontal: -2 }}>
        {Array.from({ length: 10 }, (_, i) => (
          <Pressable
            key={i}
            disabled={busy}
            onPress={() => send({ ...r.send, rpe: i + 1 })}
            accessibilityRole="button"
            accessibilityLabel={`${i + 1} of 10`}
            style={({ pressed }) => ({
              flex: 1,
              height: 44,
              paddingHorizontal: 2,
              justifyContent: "center",
              opacity: pressed ? 0.6 : 1,
            })}
          >
            <View
              style={{
                height: 34,
                borderRadius: 10,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: t.soft,
              }}
            >
              <T kind="strong" maxFontSizeMultiplier={1.2} style={{ fontSize: 14 }}>
                {i + 1}
              </T>
            </View>
          </Pressable>
        ))}
      </View>
    </Card>
  );
}
