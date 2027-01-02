// About you: what the coach knows about the rider, as a map and as lists, and telling it more (src/watts/coach/aboutpage.tsx).
import { useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, TextInput, View } from "react-native";
import type { AboutData, Send } from "../../src/watts/phone/apptypes";
import { useAbout } from "../lib/plan";
import { UNDER_BAR } from "../lib/bar";
import { painted, useTheme } from "../theme";
import { KnowledgeMap } from "../ui/map";
import { Button, Card, PAD, T } from "../ui/parts";
import { Select } from "../ui/select";
import { Frame, Scrolls } from "../ui/tabbed";
import { Trouble, Wait } from "../ui/workout";

export default function About({
  tab = false,
}: {
  /** It's one of the tabs, with the bar over its end. */ tab?: boolean;
}) {
  const t = useTheme(),
    { data, busy, trouble, clear, load, send } = useAbout(),
    [pulled, setPulled] = useState(false),
    [past, setPast] = useState(false);
  const pull = async () => {
    setPulled(true);
    await load();
    setPulled(false);
  };
  const d = data?.state === "plan" ? data : null;
  return (
    <Frame tab={tab}>
      <Trouble text={trouble} onClose={clear} />
      <Scrolls tab={tab}>
        <ScrollView
          automaticallyAdjustKeyboardInsets
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          onScroll={(e) => setPast(e.nativeEvent.contentOffset.y > 620)}
          scrollEventThrottle={32}
          contentContainerStyle={{
            paddingHorizontal: PAD,
            paddingTop: tab ? 20 : 8,
            paddingBottom: tab ? UNDER_BAR : 60,
          }}
          refreshControl={<RefreshControl refreshing={pulled} onRefresh={pull} tintColor={t.muted} />}
        >
          {d ? (
            <>
              <T kind="title" accessibilityRole="header">
                {d.title}
              </T>
              <T kind="note" style={{ marginTop: 6, marginBottom: 16 }}>
                {d.text}
              </T>
              <KnowledgeMap of={d} tip={d.tip} off={past} />
              <T kind="head" accessibilityRole="header" style={{ marginTop: 24, marginBottom: 10 }}>
                {d.heading}
              </T>
              <View style={{ gap: 12 }}>
                {d.branches.map((b) => (
                  <Branch key={b.id} b={b} send={send} busy={busy} />
                ))}
              </View>
              <Tell d={d} send={send} busy={busy} />
            </>
          ) : data ? (
            <Wait title="About you" text={(data as { text: string }).text} />
          ) : busy ? (
            <ActivityIndicator style={{ marginTop: 120 }} color={t.muted} />
          ) : (
            <Wait title="No answer" text="Pull down to try again." />
          )}
        </ScrollView>
      </Scrolls>
    </Frame>
  );
}

type Act = { send: (s: Send) => Promise<unknown>; busy: boolean };
function Branch({ b, send, busy }: { b: AboutData["branches"][number] } & Act) {
  const t = useTheme(),
    color = painted(t, b.color);
  return (
    <View
      style={{
        backgroundColor: t.card,
        borderWidth: 1,
        borderLeftWidth: 3,
        borderColor: t.line,
        borderLeftColor: color,
        borderRadius: 12,
        paddingVertical: 12,
        paddingHorizontal: 14,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 8 }}>
        <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: color }} />
        <T kind="strong" accessibilityRole="header" style={{ fontWeight: "700" }}>
          {b.name}
        </T>
      </View>
      {b.facts.length ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {b.facts.map((f) => (
            <View
              key={f.text}
              style={[
                styles.fact,
                { backgroundColor: f.remove ? color + "24" : t.soft, paddingRight: f.remove ? 6 : 11 },
              ]}
            >
              <T kind="small" color={f.remove ? t.ink : t.muted} style={{ flexShrink: 1, lineHeight: 18 }}>
                {f.text}
              </T>
              {f.tag ? (
                <T kind="small" style={styles.tag}>
                  {f.tag}
                </T>
              ) : null}
              {f.remove ? (
                <Pressable
                  onPress={() => send(f.remove!)}
                  disabled={busy}
                  hitSlop={{ top: 10, bottom: 10, left: 4, right: 8 }}
                  accessibilityRole="button"
                  accessibilityLabel={`Remove: ${f.text}`}
                  style={({ pressed }) => [styles.x, (pressed || busy) && { opacity: 0.5 }]}
                >
                  <T kind="small" style={{ fontSize: 16, lineHeight: 22 }}>
                    ×
                  </T>
                </Pressable>
              ) : null}
            </View>
          ))}
        </View>
      ) : (
        <T kind="small">{b.hint}</T>
      )}
    </View>
  );
}

function Tell({ d, send, busy }: { d: AboutData } & Act) {
  const t = useTheme(),
    [fact, setFact] = useState(""),
    [at, setAt] = useState(0);
  const add = async () => {
    if (fact.trim() && (await send({ do: "add", fact: fact.trim(), branch: at ? d.branches[at - 1].id : "" }))) {
      setFact("");
      setAt(0);
    }
  };
  return (
    <Card style={{ marginTop: 12 }}>
      <T kind="strong" accessible={false}>
        {d.ask}
      </T>
      <TextInput
        value={fact}
        onChangeText={setFact}
        onSubmitEditing={add}
        placeholder={d.hint}
        placeholderTextColor={t.muted}
        accessibilityLabel={d.ask}
        maxLength={d.most}
        returnKeyType="done"
        style={[styles.input, { borderColor: t.line, backgroundColor: t.bg, color: t.ink }]}
      />
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginTop: 12 }}>
        <View style={{ flex: 1 }}>
          <Select
            bare
            wide
            label="Where it goes"
            options={[d.pick, ...d.branches.map((b) => b.name)]}
            at={at}
            onPick={setAt}
          />
        </View>
        <Button label="Add" onPress={add} busy={busy && !!fact} disabled={!fact.trim()} />
      </View>
      <T kind="small" style={{ marginTop: 12 }}>
        {d.note}
      </T>
    </Card>
  );
}
const styles = StyleSheet.create({
  fact: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    maxWidth: "100%",
    paddingVertical: 5,
    paddingLeft: 11,
    borderRadius: 16,
  },
  tag: { fontSize: 10, lineHeight: 14, fontWeight: "600", letterSpacing: 0.4, textTransform: "uppercase" },
  x: { width: 22, height: 22, alignItems: "center", justifyContent: "center" },
  input: { marginTop: 6, minHeight: 46, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, fontSize: 16 },
});
