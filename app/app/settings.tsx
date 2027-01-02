// Settings, as on the website (src/watts/account/settingsapp.ts): what is set, and a row opens to change it. What only the owner sees
// opens there.
import Constants from "expo-constants";
import { useLocalSearchParams } from "expo-router";
import { useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  RefreshControl,
  ScrollView,
  type ScrollViewInstance,
  View,
  type ViewInstance,
} from "react-native";
import type { Send, SettingsData } from "../../src/watts/phone/apptypes";
import { useGarmin } from "../lib/garmin";
import { useGo } from "../lib/go";
import { useSettings } from "../lib/plan";
import { SAMPLE, useSession } from "../lib/session";
import { useTheme, zone } from "../theme";
import { ActionRow, Button, Chevron, Heading, PAD, Section, T } from "../ui/parts";
import { Settings as Inside } from "../ui/setting";
import { Unfolds, useUnfold } from "../ui/unfold";
import { Trouble } from "../ui/workout";

type Row = SettingsData["groups"][number]["rows"][number];

/** part: the row to open and scroll to. */
export default function Settings() {
  const { part } = useLocalSearchParams<{ part?: string }>();
  const t = useTheme(),
    { token, leave } = useSession(),
    { data, busy, trouble, say, clear, load, send } = useSettings(),
    go = useGo(),
    sample = token === SAMPLE;
  const [pulled, setPulled] = useState(false),
    [open, setOpen] = useState<string | null>(part || null);
  const scroll = useRef<ScrollViewInstance>(null),
    page = useRef<ViewInstance>(null),
    went = useRef(false);
  // Where each section starts, for the bar under the title: it stays on screen, and marks the section being read.
  const starts = useRef<Record<string, number>>({}),
    top = useRef(0),
    [on, setOn] = useState("Training"),
    tapped = useRef(false);
  const place = (title: string) => (e: LayoutChangeEvent) => {
    starts.current[title] = e.nativeEvent.layout.y;
  };
  const jump = (title: string) => {
    tapped.current = true;
    setOn(title);
    scroll.current?.scrollTo({ y: top.current + (starts.current[title] ?? 0) - BAR, animated: true });
  };
  const read = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (tapped.current) return;
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent,
      y = contentOffset.y + BAR + 24 - top.current,
      all = Object.entries(starts.current).sort((a, b) => a[1] - b[1]);
    const end = contentOffset.y + layoutMeasurement.height >= contentSize.height - 4;
    const now = end && contentOffset.y > 0 ? all.at(-1) : all.filter(([, at]) => at <= y).at(-1) || all[0];
    if (now) setOn(now[0]);
  };
  const out = () =>
    sample
      ? leave()
      : Alert.alert("Sign out?", "Your plan and data stay on Watts Next.", [
          { text: "Cancel", style: "cancel" },
          { text: "Sign out", style: "destructive", onPress: leave },
        ]);
  const pull = async () => {
    setPulled(true);
    await load();
    setPulled(false);
  };
  const act = async (s: Send) => !!(await send(s));
  const { garmin, away } = useGarmin(send, say);
  const d = data?.state === "plan" ? data : null,
    all = { send: act, busy: busy || away, garmin };
  const arrive = (row: ViewInstance) => {
    if (went.current || !page.current) return;
    went.current = true;
    row.measureLayout(page.current, (_x, y) =>
      setTimeout(() => scroll.current?.scrollTo({ y: top.current + y - BAR - 8, animated: true }), 350),
    ); // once the screen has slid in
  };
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Trouble text={trouble} onClose={clear} />
      <ScrollView
        ref={scroll}
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        stickyHeaderIndices={d ? [1] : undefined}
        onScroll={read}
        scrollEventThrottle={32}
        onScrollBeginDrag={() => {
          tapped.current = false;
        }}
        contentContainerStyle={{ paddingBottom: 60 }}
        refreshControl={<RefreshControl refreshing={pulled} onRefresh={pull} tintColor={t.muted} />}
      >
        <View style={{ paddingHorizontal: PAD, paddingTop: 8 }}>
          {d ? (
            <T kind="note" style={{ marginBottom: 4 }}>
              {d.who}
            </T>
          ) : null}
          <T kind="title" accessibilityRole="header">
            Settings
          </T>
        </View>
        {d ? <Bar names={[...d.groups.map((g) => g.title), "Account"]} on={on} onPick={jump} /> : null}
        <View
          ref={page}
          collapsable={false}
          onLayout={(e) => {
            top.current = e.nativeEvent.layout.y;
          }}
          style={{ paddingHorizontal: PAD, marginTop: d ? -10 : 0 }}
        >
          <Unfolds scroll={scroll} bar={BAR}>
            {d ? (
              d.groups.map((g) => (
                <View key={g.title} onLayout={place(g.title)}>
                  <Heading more={g.sub}>{g.title}</Heading>
                  {g.rows.map((r) =>
                    r.button ? (
                      <ActionRow
                        key={r.name}
                        title={r.name}
                        text={r.text}
                        button={r.button}
                        onPress={() => (r.send ? act(r.send) : go(r.open))}
                        disabled={busy}
                      />
                    ) : (
                      <Value
                        key={r.name}
                        r={r}
                        open={!!r.id && open === r.id}
                        onPress={() => (r.inside && r.id ? setOpen(open === r.id ? null : r.id) : go(r.open))}
                        arrive={part && r.id === part ? arrive : undefined}
                      >
                        <Outcome of={d.said} id={r.id} />
                        <Inside of={r.inside || []} {...all} />
                      </Value>
                    ),
                  )}
                </View>
              ))
            ) : busy ? (
              <ActivityIndicator style={{ marginVertical: 60 }} color={t.muted} />
            ) : data && "text" in data ? (
              <T style={{ marginTop: 14 }}>{data.text}</T>
            ) : (
              <T kind="note" style={{ marginTop: 14 }}>
                Pull down to try again.
              </T>
            )}
          </Unfolds>
          <View onLayout={place("Account")}>
            <Heading>Account</Heading>
          </View>
          <Outcome of={d?.said} id="account" />
          <ActionRow
            title={sample ? "Sign in" : "Sign out"}
            text={sample ? "You're looking at a sample day." : "Otherwise you stay signed in on this phone."}
            button={sample ? "Sign in" : "Sign out"}
            onPress={out}
          />
          <Inside of={(d?.account || []).filter((x) => x.kind !== "note" && !(x.kind === "row" && x.ask))} {...all} />
          <ActionRow
            title="Terms and privacy"
            text={
              d?.account?.find((x) => x.kind === "note")?.text || "What you agree to, and what happens with your data."
            }
            side={
              <View style={{ flexDirection: "row", gap: 8 }}>
                <Button label="Terms" onPress={() => go("/terms")} />
                <Button label="Privacy" onPress={() => go("/privacy")} />
              </View>
            }
          />
          <Inside of={(d?.account || []).filter((x) => x.kind === "row" && !!x.ask)} {...all} />
          <Section>
            <T kind="small">This is version {Constants.expoConfig?.version} of the app.</T>
          </Section>
        </View>
      </ScrollView>
    </View>
  );
}

/** The sections, as the website's bar. */
const BAR = 52;
function Bar({ names, on, onPick }: { names: string[]; on: string; onPick: (name: string) => void }) {
  const t = useTheme();
  return (
    <View style={{ backgroundColor: t.bg }}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 6, paddingHorizontal: PAD, paddingTop: 10, paddingBottom: 8 }}
      >
        {names.map((n) => (
          <Pressable
            key={n}
            onPress={() => onPick(n)}
            hitSlop={{ top: 8, bottom: 8 }}
            accessibilityRole="button"
            accessibilityState={{ selected: n === on }}
            style={{
              minHeight: 34,
              justifyContent: "center",
              paddingHorizontal: 12,
              borderRadius: 999,
              borderWidth: 1,
              borderColor: n === on ? t.ink : t.line,
              backgroundColor: n === on ? t.ink : t.card,
            }}
          >
            <T kind="small" color={n === on ? t.bg : t.muted} maxFontSizeMultiplier={1.3} style={{ fontWeight: "600" }}>
              {n}
            </T>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

/** What came of a change, where it was made. */
function Outcome({ of, id }: { of: SettingsData["said"]; id?: string }) {
  const t = useTheme();
  return of && of.id === id ? (
    <T kind="text" color={of.bad ? t.err : t.accent} accessibilityLiveRegion="polite" style={{ marginBottom: 12 }}>
      {of.text}
    </T>
  ) : null;
}

/** One setting and what it's on; it opens to change it. */
function Value({
  r,
  open,
  onPress,
  arrive,
  children,
}: {
  r: Row;
  open: boolean;
  onPress: () => void;
  arrive?: (row: ViewInstance) => void;
  children: React.ReactNode;
}) {
  const t = useTheme(),
    opens = !!r.inside,
    { row, press } = useUnfold(open);
  return (
    <Section style={{ paddingVertical: 0 }}>
      <View
        ref={row}
        collapsable={false}
        onLayout={
          arrive &&
          (() => {
            if (row.current) arrive(row.current);
          })
        }
      >
        <Pressable
          onPress={() => {
            press();
            onPress();
          }}
          accessibilityRole={opens ? "button" : "link"}
          accessibilityLabel={`${r.name}: ${r.value}`}
          accessibilityState={opens ? { expanded: open } : undefined}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
            minHeight: 54,
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <T kind="strong" style={{ flex: 1, fontSize: 16 }}>
            {r.name}
          </T>
          {r.tone ? (
            <View
              style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: zone(t, r.tone === "good" ? 3 : 5) }}
            />
          ) : null}
          <T kind="note" style={{ flexShrink: 1, textAlign: "right" }}>
            {r.value}
          </T>
          {opens ? (
            <Chevron up={open} color={t.muted} />
          ) : (
            <T kind="note" accessible={false}>
              ›
            </T>
          )}
        </Pressable>
        {open ? <View style={{ paddingTop: 4, paddingBottom: 18 }}>{children}</View> : null}
      </View>
    </Section>
  );
}
