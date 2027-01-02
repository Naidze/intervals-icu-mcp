// The lessons, with something to try and a few questions in each, then practice; as the website's page (src/watts/learn/learn.tsx).
// part: the lesson to open, "zones".
import { useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, ScrollView, type ScrollViewInstance, View, type ViewInstance } from "react-native";
import type { LearnData } from "../../src/watts/phone/apptypes";
import { useLearn } from "../lib/learn";
import { UNDER_BAR } from "../lib/bar";
import { useTheme } from "../theme";
import { Choice } from "../ui/choice";
import { Lesson } from "../ui/lesson";
import { ActionRow, Button, Heading, PAD, T } from "../ui/parts";
import { Progress } from "../ui/progress";
import { Lines } from "../ui/try";
import { Frame, Scrolls } from "../ui/tabbed";
import { Unfolds } from "../ui/unfold";
import { Trouble, Wait } from "../ui/workout";

export default function Learn({
  tab = false,
}: {
  /** It's one of the tabs, with the bar over its end. */ tab?: boolean;
}) {
  const t = useTheme(),
    { part } = useLocalSearchParams<{ part?: string }>(),
    { data, busy, trouble, clear, load, send, turn, isSample } = useLearn();
  const d = data?.state === "plan" ? data : null;
  return (
    <Frame tab={tab}>
      <Trouble text={d ? trouble : ""} onClose={clear} />
      {d ? (
        <Page tab={tab} d={d} part={part} turn={turn} send={send} busy={busy} isSample={isSample} />
      ) : data ? (
        <Wait title="Learn" text={(data as { text: string }).text} />
      ) : trouble ? (
        <Wait title="No answer" text={trouble}>
          <Button label="Try again" onPress={load} />
        </Wait>
      ) : (
        <ActivityIndicator style={{ marginTop: 120 }} color={t.muted} />
      )}
    </Frame>
  );
}

/** Cycling / Running, which stays at the top. */
const BAR = 62;
function Page({
  tab,
  d,
  part,
  turn,
  send,
  busy,
  isSample,
}: { tab: boolean; d: LearnData; part?: string; isSample: boolean } & Pick<
  ReturnType<typeof useLearn>,
  "turn" | "send" | "busy"
>) {
  const t = useTheme(),
    all = d.groups.flatMap((g) => g.lessons),
    scroll = useRef<ScrollViewInstance>(null),
    page = useRef<ViewInstance>(null),
    rows = useRef<Record<string, ViewInstance | null>>({});
  // Ticked here at once; `todo` are the ones the server doesn't know yet.
  const [read, setRead] = useState<string[]>([]),
    did = (id: string) => read.includes(id) || !!all.find((x) => x.id === id)?.done,
    done = all.filter((x) => did(x.id)).length;
  const [open, setOpen] = useState<string | null>(() => part || all.find((x) => !x.done)?.id || null);
  const to = (id: string) =>
    setTimeout(() => {
      if (page.current)
        rows.current[id]?.measureLayout(page.current, (_x, y) =>
          scroll.current?.scrollTo({ y: Math.max(0, y - 60), animated: false }),
        );
    }, 60);
  useEffect(() => {
    if (part) to(part);
  }, []);
  const after = (id: string) => {
    const i = all.findIndex((x) => x.id === id);
    return [...all.slice(i + 1), ...all.slice(0, i)].find((x) => !did(x.id));
  };
  const finish = (id: string) => {
    const now = [...read, id],
      next = after(id);
    setRead(now);
    if (!isSample) void send({ do: "read", ids: now.filter((x) => !all.find((l) => l.id === x)?.done).join(",") });
    setOpen(next?.id || null);
    if (!next) scroll.current?.scrollTo({ y: 0, animated: true });
  };
  const flip = (id: string) => setOpen(open === id ? null : id);
  return (
    <Unfolds scroll={scroll} bar={BAR}>
      <Scrolls tab={tab}>
        <ScrollView
          ref={scroll}
          stickyHeaderIndices={[1]}
          contentContainerStyle={{ paddingBottom: tab ? UNDER_BAR : 60 }}
        >
          <View style={{ paddingHorizontal: PAD, paddingTop: tab ? 20 : 8 }}>
            <T kind="title" accessibilityRole="header">
              {d.title}
            </T>
          </View>
          <View style={{ paddingHorizontal: PAD, paddingTop: 12, paddingBottom: 8, backgroundColor: t.bg }}>
            <Choice
              options={
                [
                  ["ride", "Cycling"],
                  ["run", "Running"],
                ] as const
              }
              value={d.sport}
              onPick={turn}
              disabled={busy}
              wide
            />
          </View>
          <View ref={page} collapsable={false} style={{ paddingHorizontal: PAD }}>
            <T kind="note" style={{ marginTop: 4, marginBottom: 16 }}>
              {done === all.length ? d.allDone : d.text}
            </T>
            <Progress
              of={{ done, of: all.length, text: `${done} of ${all.length} done` }}
              on={all.map((x) => did(x.id))}
            />
            {d.groups.map((g) => (
              <View key={g.title}>
                <Heading>{g.title}</Heading>
                {g.lessons.map((x) => {
                  const next = after(x.id);
                  return (
                    <View
                      key={x.id + d.sport}
                      ref={(v) => {
                        rows.current[x.id] = v;
                      }}
                      collapsable={false}
                    >
                      <Lesson
                        mark={all.indexOf(x) + 1}
                        title={x.title}
                        done={did(x.id)}
                        open={open === x.id}
                        onPress={() => flip(x.id)}
                      >
                        <Lines of={x.parts} />
                        {did(x.id) ? null : (
                          <View style={{ marginTop: 20 }}>
                            <ActionRow
                              title={next ? `Next: ${next.title}` : "That's the last one"}
                              button="Done"
                              onPress={() => finish(x.id)}
                            />
                          </View>
                        )}
                      </Lesson>
                    </View>
                  );
                })}
              </View>
            ))}
            <Heading>{d.practice.title}</Heading>
            <T kind="small">{d.practice.text}</T>
            {d.practice.of.map((x) => (
              <Lesson
                key={x.id + d.sport}
                icon={x.icon}
                title={x.title}
                open={open === "p-" + x.id}
                onPress={() => flip("p-" + x.id)}
              >
                <Lines of={x.parts} />
              </Lesson>
            ))}
            <View style={{ marginTop: 28 }}>
              <ActionRow
                title={d.today.title}
                text={d.today.text}
                button={d.today.button}
                onPress={() => send(d.today.send)}
                disabled={busy}
              />
            </View>
          </View>
        </ScrollView>
      </Scrolls>
    </Unfolds>
  );
}
