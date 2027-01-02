// A page of the rider's numbers: its top, then the blocks the server sent (src/watts/readiness/numbersdata.ts).
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, RefreshControl, ScrollView, type ScrollViewInstance, View } from "react-native";
import type { NoToday } from "../../src/watts/phone/apptypes";
import { type PageName, usePage } from "../lib/pages";
import { UNDER_BAR } from "../lib/bar";
import { useTheme } from "../theme";
import { Blocks } from "./blocks";
import { Choice } from "./choice";
import { PAD, T } from "./parts";
import { Ring } from "./ring";
import { Without } from "./without";
import { Frame, Scrolls } from "./tabbed";
import { Head, Said, Score, Trouble, Wait } from "./workout";

/** part: the row to open and scroll to. side: "run", for the profile. tab: it's one of the tabs, with the bar over its end. */
export function NumbersPage({
  name,
  title,
  part,
  side,
  tab = false,
}: {
  name: PageName;
  title: string;
  part?: string;
  side?: string;
  tab?: boolean;
}) {
  const t = useTheme(),
    { data, busy, trouble, clear, load, send, turn, none } = usePage(name, side),
    [pulled, setPulled] = useState(false);
  const scroll = useRef<ScrollViewInstance>(null),
    top = useRef(0),
    rest = useRef(0),
    went = useRef(false);
  const pull = async () => {
    setPulled(true);
    await load();
    setPulled(false);
  };
  const act = async (s: Parameters<typeof send>[0]) => {
    if (await send(s)) scroll.current?.scrollTo({ y: 0, animated: true });
  };
  const d = data?.state === "plan" ? data : null,
    h = d?.head;
  const [dismissed, setDismissed] = useState<typeof d>(null);
  useEffect(() => {
    if (!d?.transient) return;
    const timer = setTimeout(() => setDismissed(d), 5000);
    return () => clearTimeout(timer);
  }, [d]);
  return (
    <Frame tab={tab}>
      <Trouble text={trouble} onClose={clear} />
      <Scrolls tab={tab}>
        <ScrollView
          ref={scroll}
          stickyHeaderIndices={d?.sides ? [1] : undefined}
          contentContainerStyle={{ paddingBottom: tab ? UNDER_BAR : 60 }}
          refreshControl={<RefreshControl refreshing={pulled} onRefresh={pull} tintColor={t.muted} />}
        >
          {!data ? (
            busy ? (
              <ActivityIndicator style={{ marginTop: 160 }} color={t.muted} />
            ) : (
              <Wait title={title} text="Pull down to try again." />
            )
          ) : !d || !h ? (
            <Without of={data as NoToday} title={title} />
          ) : (
            // Which side is shown stays at the top while the page scrolls, as on the website, so it's a child of the list itself.
            [
              <View key="top" style={{ paddingHorizontal: PAD, paddingTop: tab ? 20 : 8 }}>
                {dismissed !== d && <Said text={d.message} />}
                {d.sides ? (
                  <T kind="title" accessibilityRole="header">
                    {h.title}
                  </T>
                ) : (
                  <Head
                    line={h.line}
                    title={h.title}
                    text={h.text}
                    credit={h.credit}
                    side={
                      h.ring ? (
                        <Ring score={h.ring.score} step={h.ring.tier} />
                      ) : h.score ? (
                        <Score of={h.score.value} name={h.score.name} />
                      ) : null
                    }
                  />
                )}
              </View>,
              d.sides ? (
                <View
                  key="sides"
                  style={{ paddingHorizontal: PAD, paddingTop: 12, paddingBottom: 8, backgroundColor: t.bg }}
                >
                  <Choice
                    wide
                    options={d.sides.map((s, i) => [i, s.name] as const)}
                    value={d.sides.findIndex((s) => s.on)}
                    onPick={(i) => {
                      if (!d.sides![i].on) turn(d.sides![i].ask);
                    }}
                  />
                </View>
              ) : null,
              <View
                key="rest"
                style={{ paddingHorizontal: PAD }}
                onLayout={(e) => {
                  rest.current = e.nativeEvent.layout.y;
                }}
              >
                {d.sides ? (
                  <T kind="note" style={{ marginTop: 6, marginBottom: 14 }}>
                    {h.text}
                  </T>
                ) : null}
                {d.wait ? (
                  none ? (
                    <T kind="note" style={{ marginTop: 20 }}>
                      {d.wait.none}
                    </T>
                  ) : (
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginTop: 20 }}>
                      <ActivityIndicator color={t.muted} />
                      <T kind="note" style={{ flex: 1 }}>
                        {d.wait.text}
                      </T>
                    </View>
                  )
                ) : null}
                <View
                  onLayout={(e) => {
                    top.current = e.nativeEvent.layout.y;
                  }}
                >
                  <Blocks
                    of={d.blocks}
                    send={act}
                    busy={busy}
                    part={part}
                    onPart={(y) => {
                      if (went.current) return;
                      went.current = true;
                      setTimeout(
                        () =>
                          scroll.current?.scrollTo({
                            y: rest.current + top.current + y - (d.sides ? 66 : 12),
                            animated: true,
                          }),
                        350,
                      ); // once the screen has slid in
                    }}
                  />
                </View>
              </View>,
            ]
          )}
        </ScrollView>
      </Scrolls>
    </Frame>
  );
}
