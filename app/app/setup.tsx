// The setup guide: devices, numbers, Garmin, the coach's key, notifications; as the website's page (src/watts/account/setup.tsx).
// part: the step to open, "history", or a brand of the device guide, "dev-garmin".
import { useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, RefreshControl, ScrollView, type ScrollViewInstance, View } from "react-native";
import type { Send, SetupData } from "../../src/watts/phone/apptypes";
import { useGarmin } from "../lib/garmin";
import { useGo } from "../lib/go";
import { useSetup } from "../lib/learn";
import { useTheme } from "../theme";
import { Lesson } from "../ui/lesson";
import { Button, Heading, PAD, Section, T } from "../ui/parts";
import { Progress } from "../ui/progress";
import { Settings as Inside } from "../ui/setting";
import { Unfolds } from "../ui/unfold";
import { Trouble, Wait } from "../ui/workout";

export default function Setup() {
  const t = useTheme(),
    { part } = useLocalSearchParams<{ part?: string }>(),
    all = useSetup(),
    { data, busy, trouble, clear, load } = all,
    [pulled, setPulled] = useState(false),
    scroll = useRef<ScrollViewInstance>(null);
  const pull = async () => {
    setPulled(true);
    await load();
    setPulled(false);
  };
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Trouble text={data ? trouble : ""} onClose={clear} />
      <ScrollView
        ref={scroll}
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        contentContainerStyle={{ paddingHorizontal: PAD, paddingTop: 8, paddingBottom: 60 }}
        refreshControl={<RefreshControl refreshing={pulled} onRefresh={pull} tintColor={t.muted} />}
      >
        {data?.state === "plan" ? (
          <Unfolds scroll={scroll}>
            <Page key={part || ""} d={data} part={part || ""} {...all} />
          </Unfolds>
        ) : data ? (
          <Wait title="Setup guide" text={(data as { text: string }).text} />
        ) : trouble && !busy ? (
          <Wait title="No answer" text={trouble}>
            <Button label="Try again" onPress={load} />
          </Wait>
        ) : (
          <ActivityIndicator style={{ marginTop: 120 }} color={t.muted} />
        )}
      </ScrollView>
    </View>
  );
}

function Page({
  d,
  part,
  send,
  say,
  busy,
}: { d: SetupData; part: string } & Pick<ReturnType<typeof useSetup>, "send" | "say" | "busy">) {
  const t = useTheme(),
    go = useGo(),
    brand = part.startsWith("dev-") ? part : "",
    { garmin, away } = useGarmin(send, say);
  const next = d.steps.find((s) => s.open)?.id,
    [open, setOpen] = useState<string | null>(
      d.steps.find((s) => s.at === (brand ? "connect" : part))?.id || next || null,
    );
  // A step that's done now gives way to the next one.
  const did = d.steps.filter((s) => s.done).length,
    [had, setHad] = useState(did);
  useEffect(() => {
    if (did > had && d.steps.find((s) => s.id === open)?.done && !d.said) setOpen(next || null);
    setHad(did);
  }, [did]);
  const act = { send: async (s: Send) => !!(await send(s)), busy: busy || away, garmin };
  // The guide links to its own steps too.
  const lead = (to: string) => {
    const s = to.startsWith("/setup#") && d.steps.find((x) => x.at === to.slice(7));
    if (s) setOpen(s.id);
    else go(to);
  };
  return (
    <>
      <T kind="title" accessibilityRole="header">
        {d.title}
      </T>
      <T kind="note" style={{ marginTop: 6, marginBottom: 16 }}>
        {d.text}
      </T>
      <Progress of={d.progress} />
      <View style={{ marginTop: 12 }}>
        {d.steps.map((s, i) => (
          <Lesson
            key={s.id}
            mark={i + 1}
            title={s.title}
            text={s.text}
            done={s.done}
            open={open === s.id}
            onPress={() => setOpen(open === s.id ? null : s.id)}
          >
            {d.said?.id === s.id ? (
              <T
                kind="text"
                color={d.said.bad ? t.err : t.accent}
                style={{ marginBottom: 12 }}
                accessibilityLiveRegion="polite"
              >
                {d.said.text}
              </T>
            ) : null}
            <Inside of={s.inside} {...act} part={brand} />
            {s.skip ? (
              <View style={{ alignItems: "flex-start", marginTop: 16 }}>
                <Button label={s.skip.label} onPress={() => send(s.skip!.send)} disabled={busy} />
              </View>
            ) : null}
          </Lesson>
        ))}
      </View>
      {d.seen?.rows.length ? (
        <View style={{ marginTop: 4 }}>
          <Heading>{d.seen.title}</Heading>
          {d.seen.rows.map((r) => (
            <Section key={r.title} style={{ flexDirection: "row", gap: 12 }}>
              <View
                accessible={false}
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: 12,
                  borderWidth: 1.5,
                  borderColor: r.ok ? t.accent : t.zones[4],
                  backgroundColor: r.ok ? t.accent : undefined,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <T
                  kind="small"
                  color={r.ok ? t.accentInk : t.zones[4]}
                  maxFontSizeMultiplier={1.2}
                  style={{ fontWeight: "700", lineHeight: 17 }}
                >
                  {r.ok ? "✓" : "!"}
                </T>
              </View>
              <View style={{ flex: 1 }}>
                <T kind="strong">{r.title}</T>
                {r.text ? <T kind="small">{r.text}</T> : null}
              </View>
              {r.open ? (
                <View style={{ alignSelf: "center" }}>
                  <Button label={r.button!} name={`${r.button}: ${r.title}`} onPress={() => lead(r.open!)} />
                </View>
              ) : null}
            </Section>
          ))}
        </View>
      ) : null}
    </>
  );
}
