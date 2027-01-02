// The parts of a page the server describes (Block in src/watts/phone/apptypes.ts), one under the other.
import { useState } from "react";
import { type LayoutChangeEvent, Pressable, View } from "react-native";
import type { Block, MetricData, Send } from "../../src/watts/phone/apptypes";
import { useGo } from "../lib/go";
import { painted, useTheme } from "../theme";
import { Chart } from "./chart";
import { ActionRow, Button, Card, Chevron, Fold, Heading, Section, T } from "./parts";
import { Spark } from "./spark";
import { Credit, Stats } from "./workout";

export interface Acts {
  send: (s: Send) => unknown;
  busy: boolean;
  /** The row to open from the start, and where it is once it's there. */
  part?: string;
  onPart?: (y: number) => void;
}
export const Blocks = ({ of, ...acts }: { of: Block[] } & Acts) => (
  <>
    {of.map((b, i) => (
      <One key={i} b={b} previous={of[i - 1]} {...acts} />
    ))}
  </>
);

function One({ b, previous, ...acts }: { b: Block; previous?: Block } & Acts) {
  const t = useTheme(),
    go = useGo();
  switch (b.kind) {
    case "chart":
      return <Chart c={b.chart} />;
    case "stats":
      return <Stats of={b.of} line={b.line} />;
    case "heading":
      return <Title b={b} />;
    case "text":
      return (
        <T kind="text" style={{ fontSize: 16, lineHeight: 23, marginBottom: 14 }}>
          {b.text}
        </T>
      );
    case "note":
      return (
        <T kind="note" style={{ marginTop: 10, marginBottom: 10 }}>
          {b.text}
        </T>
      );
    case "small":
      return (
        <T kind="small" style={{ marginTop: previous ? 10 : 0, marginBottom: 4, lineHeight: 19 }}>
          {b.text}
        </T>
      );
    case "label":
      return (
        <T kind="small" style={{ marginTop: 16, marginBottom: 4, fontWeight: "600" }}>
          {b.text}
        </T>
      );
    case "credit":
      return <Credit style={{ marginTop: -6, marginBottom: 10 }}>{b.text}</Credit>;
    case "reasons":
      return <Reasons of={b.of} />;
    case "metric":
      return <Metric m={b.of} {...acts} />;
    case "parts":
      return (
        <>
          <Bar of={b.of} height={16} />
          <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 14, rowGap: 4, marginTop: 8 }}>
            {b.of.map((p) => (
              <View key={p.name} accessible style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                <View style={{ width: 9, height: 9, borderRadius: 2, backgroundColor: painted(t, p.paint) }} />
                <T kind="small" color={t.ink}>
                  {p.name}{" "}
                  <T kind="small" color={t.ink} style={{ fontWeight: "700" }}>
                    {p.value}
                  </T>{" "}
                  <T kind="small">{Math.round(p.share * 100)}%</T>
                </T>
              </View>
            ))}
          </View>
        </>
      );
    case "row":
      return <TapRow b={b} {...acts} />;
    case "action":
      return <ActionRow title={b.title} text={b.text} button={b.button} onPress={() => go(b.open)} />;
    case "fold": {
      const fold = (
        <Fold name={b.name} hint={b.hint} bare={b.card}>
          <Blocks of={b.inside} {...acts} />
        </Fold>
      );
      return b.card ? <Card style={{ marginTop: 16, paddingVertical: 4 }}>{fold}</Card> : fold;
    }
    case "card":
      return (
        <Card>
          {b.title ? (
            <T kind="head" accessibilityRole="header" style={{ marginBottom: 10 }}>
              {b.title}
            </T>
          ) : null}
          {b.text ? (
            <T kind="text" style={{ fontSize: 16, lineHeight: 23, marginBottom: 14 }}>
              {b.text}
            </T>
          ) : null}
          <Blocks of={b.inside} {...acts} />
        </Card>
      );
    case "lines":
      return (
        <>
          {b.of.map((x, i) => (
            <View
              key={i}
              accessible
              style={{
                flexDirection: "row",
                gap: 16,
                paddingTop: i || (previous?.kind === "stats" && previous.line) ? 12 : 0,
                paddingBottom: i < b.of.length - 1 ? 12 : 0,
                borderTopWidth: i ? 1 : 0,
                borderTopColor: t.line,
              }}
            >
              <View style={{ flex: 1 }}>
                <T kind="strong" style={{ fontSize: 16, fontWeight: "700" }}>
                  {x.name}
                  {x.beside ? (
                    <T kind="small" style={{ fontWeight: "400" }}>
                      {"  "}
                      {x.beside}
                    </T>
                  ) : null}
                </T>
                <T kind="small" style={{ fontSize: 14, lineHeight: 21, marginTop: 2 }}>
                  {x.text}
                </T>
              </View>
              <View style={{ alignItems: "flex-end", gap: 4 }}>
                {x.mark ? (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <View
                      style={[
                        { width: 9, height: 9, borderRadius: 5 },
                        x.mark.hollow
                          ? { borderWidth: 1.5, borderStyle: "dashed", borderColor: painted(t, x.mark.paint) }
                          : { backgroundColor: painted(t, x.mark.paint) },
                      ]}
                    />
                    <T kind="strong" style={{ fontSize: 14 }}>
                      {x.mark.text}
                    </T>
                  </View>
                ) : null}
                {x.big ? (
                  <T kind="head" style={{ fontSize: 18, fontVariant: ["tabular-nums"] }}>
                    {x.big}
                  </T>
                ) : null}
                {x.small ? (
                  <T kind="small" style={{ fontVariant: ["tabular-nums"] }}>
                    {x.small}
                  </T>
                ) : null}
              </View>
            </View>
          ))}
        </>
      );
    case "swaps":
      return (
        <>
          {b.of.map((x) => (
            <Pressable
              key={x.day}
              onPress={() => go(x.open)}
              accessibilityRole="link"
              style={({ pressed }) => ({
                flexDirection: "row",
                gap: 8,
                paddingVertical: 9,
                borderTopWidth: 1,
                borderTopColor: t.line,
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <T kind="note" style={{ width: 92 }}>
                {x.day}
              </T>
              <View style={{ flex: 1 }}>
                <T kind="strong" color={t.accent}>
                  {x.name}
                </T>
                <T kind="small">{x.text}</T>
              </View>
            </Pressable>
          ))}
        </>
      );
    default:
      return null; // from a newer server
  }
}

/** A heading, and maybe an i that explains a word in it. */
function Title({ b }: { b: Extract<Block, { kind: "heading" }> }) {
  const t = useTheme(),
    [open, setOpen] = useState(false),
    a = b.about;
  if (!a) return <Heading more={b.more && `· ${b.more}`}>{b.title}</Heading>;
  return (
    <>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View style={{ flexShrink: 1 }}>
          <Heading more={b.more && `· ${b.more}`}>{b.title}</Heading>
        </View>
        <Pressable
          onPress={() => setOpen(!open)}
          hitSlop={13}
          accessibilityRole="button"
          accessibilityLabel={a.title}
          accessibilityState={{ expanded: open }}
          style={{
            marginTop: 18,
            width: 18,
            height: 18,
            borderRadius: 9,
            borderWidth: 1,
            borderColor: open ? t.accent : t.muted,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <T
            kind="small"
            maxFontSizeMultiplier={1}
            color={open ? t.accent : t.muted}
            style={{ fontSize: 11, lineHeight: 14, fontWeight: "700" }}
          >
            i
          </T>
        </Pressable>
      </View>
      {open ? (
        <Card style={{ marginBottom: 14, gap: 8 }}>
          <T kind="strong">{a.title}</T>
          {a.text.map((x) => (
            <T key={x} kind="small">
              {x}
            </T>
          ))}
        </Card>
      ) : null}
    </>
  );
}

/** Why the score is what it is. */
export function Reasons({ of }: { of: { text: string; good: boolean }[] }) {
  const t = useTheme();
  return of.length ? (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 12 }}>
      {of.map((r) => (
        <View
          key={r.text}
          style={{
            flexDirection: "row",
            gap: 4,
            paddingHorizontal: 10,
            paddingVertical: 3,
            borderRadius: 99,
            backgroundColor: t.soft,
          }}
        >
          <T
            kind="small"
            color={r.good ? t.accent : t.zones[5]}
            accessibilityLabel={r.good ? "Good:" : "Holds you back:"}
          >
            {r.good ? "↑" : "↓"}
          </T>
          <T kind="small" color={t.ink} style={{ flexShrink: 1 }}>
            {r.text}
          </T>
        </View>
      ))}
    </View>
  ) : null;
}

function TapRow({ b, send, busy }: { b: Extract<Block, { kind: "row" }> } & Acts) {
  const go = useGo(),
    [mine, setMine] = useState(false);
  const tap = async () => {
    if (!b.send) return b.open && go(b.open);
    setMine(true);
    await send(b.send);
    setMine(false);
  };
  return (
    <Section
      style={{ marginTop: 14, paddingTop: 12, paddingBottom: 0, flexDirection: "row", alignItems: "center", gap: 16 }}
    >
      <T kind="small" style={{ flex: 1 }}>
        {b.text}
      </T>
      <Button main={b.main} compact label={b.button} onPress={tap} busy={mine} disabled={busy && !!b.send} />
    </Section>
  );
}

function Bar({ of, height }: { of: { share: number; paint: Parameters<typeof painted>[1] }[]; height: number }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", gap: 2, height, borderRadius: 6, overflow: "hidden" }}>
      {of.map((p, i) =>
        p.share ? <View key={i} style={{ flex: p.share, backgroundColor: painted(t, p.paint) }} /> : null,
      )}
    </View>
  );
}

/** A number, what it means today and its tiny graph; it opens to the whole one. */
function Metric({ m, ...acts }: { m: MetricData } & Acts) {
  const t = useTheme(),
    opens = m.inside.length > 0,
    [open, setOpen] = useState(opens && acts.part === m.id);
  const place =
    acts.part === m.id && acts.onPart ? (e: LayoutChangeEvent) => acts.onPart!(e.nativeEvent.layout.y) : undefined;
  return (
    <View onLayout={place} style={{ borderTopWidth: 1, borderTopColor: t.line }}>
      <Pressable
        disabled={!opens}
        onPress={() => setOpen(!open)}
        accessible
        accessibilityRole={opens ? "button" : undefined}
        accessibilityLabel={`${m.name}: ${m.value} ${m.unit}. ${m.text}`}
        accessibilityState={opens ? { expanded: open } : undefined}
        style={({ pressed }) => ({
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
          minHeight: 62,
          paddingVertical: 10,
          opacity: pressed ? 0.6 : 1,
        })}
      >
        <View style={{ flex: 1 }}>
          <T kind="strong" style={{ fontSize: 16 }}>
            {m.name}
          </T>
          {m.text ? (
            <T kind="small" style={{ lineHeight: 18 }}>
              {m.text}
            </T>
          ) : null}
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
          {m.tone != null ? (
            <View
              style={{
                width: 7,
                height: 7,
                borderRadius: 4,
                backgroundColor: m.tone === "good" ? t.zones[2] : m.tone === "bad" ? t.zones[4] : t.muted,
              }}
            />
          ) : null}
          <T kind="big" maxFontSizeMultiplier={1.3} style={{ letterSpacing: 0 }}>
            {m.value}
            {m.unit ? (
              <T kind="small" maxFontSizeMultiplier={1.3} style={{ fontWeight: "500" }}>
                {" "}
                {m.unit}
              </T>
            ) : null}
          </T>
        </View>
        <View style={{ width: 76, height: 30, flexDirection: m.parts ? "column" : "row", justifyContent: "center" }}>
          {m.parts ? (
            <Bar of={m.parts} height={10} />
          ) : m.line ? (
            <Spark of={m.line} color={painted(t, m.paint || "accent")} height={30} />
          ) : null}
        </View>
        <View style={{ width: 12 }}>{opens ? <Chevron up={open} color={t.muted} /> : null}</View>
      </Pressable>
      {open ? (
        <View style={{ paddingTop: 6, paddingBottom: 20 }}>
          <Blocks of={m.inside} send={acts.send} busy={acts.busy} />
        </View>
      ) : null}
    </View>
  );
}
