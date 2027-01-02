// What Today asks or tells beside the day itself (AppCard in src/watts/phone/apptypes.ts): the next step of the setup guide, news, a
// lesson, what a test found, the question of the day.
import { useState } from "react";
import { Pressable, View } from "react-native";
import type { AppCard, Asks, CardAction, Send } from "../../src/watts/phone/apptypes";
import { change } from "../lib/api";
import { useGo } from "../lib/go";
import { SAMPLE, useSession } from "../lib/session";
import { useTheme } from "../theme";
import { Line } from "./option";
import { Button, Section, T } from "./parts";
import { Progress } from "./progress";
import { Quiz } from "./quiz";

type Act = { send: (s: Send) => void; busy: boolean };
/** Words to tap. */
const Words = ({
  label,
  color,
  onPress,
  disabled,
}: {
  label: string;
  color?: string;
  onPress: () => void;
  disabled?: boolean;
}) => (
  <Pressable
    onPress={onPress}
    disabled={disabled}
    hitSlop={10}
    accessibilityRole="button"
    style={({ pressed }) => ({ opacity: pressed || disabled ? 0.6 : 1 })}
  >
    <T kind="note" color={color} style={{ fontSize: 14, fontWeight: "500" }}>
      {label}
    </T>
  </Pressable>
);

export function Ask({ of: c, send, busy }: { of?: AppCard | null } & Act) {
  const t = useTheme(),
    go = useGo();
  if (!c) return null;
  const press = (a: CardAction) => () => {
    if (a.send) send(a.send);
    if (a.open) go(a.open);
  };
  const Act = ({ of: a }: { of: CardAction }) =>
    a.kind === "quiet" ? (
      <Words label={a.label} onPress={press(a)} disabled={busy} />
    ) : (
      <Button
        label={a.label}
        name={a.name}
        main={a.kind === "main"}
        compact
        onPress={press(a)}
        disabled={busy && !!a.send}
      />
    );
  return (
    <View
      style={{
        marginBottom: 24,
        padding: 16,
        borderRadius: 14,
        borderWidth: c.plain ? 1 : 0,
        borderColor: t.line,
        backgroundColor: c.plain ? t.card : t.accent + "17",
      }}
    >
      {c.eyebrow ? <T kind="small">{c.eyebrow}</T> : null}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 16, marginBottom: c.progress ? 8 : 4 }}>
        <T kind="head" accessibilityRole="header" style={{ flex: 1, fontSize: 18 }}>
          {c.title}
        </T>
        {c.top ? <Act of={c.top} /> : null}
      </View>
      {c.progress ? (
        <View style={{ marginBottom: 14 }}>
          <Progress of={c.progress} />
        </View>
      ) : null}
      {c.next ? (
        <T kind="text" style={{ fontSize: 16, fontWeight: "700", marginBottom: 2 }}>
          {c.next}
        </T>
      ) : null}
      {c.big ? (
        <T
          kind="text"
          style={{ fontSize: 40, lineHeight: 46, fontWeight: "700", marginBottom: 8, fontVariant: ["tabular-nums"] }}
        >
          {c.big}
        </T>
      ) : null}
      {c.lines.map((l) => (
        <T
          kind="text"
          key={l.text}
          color={l.bad ? t.err : c.next ? t.muted : undefined}
          style={{ marginBottom: 8, ...(c.next ? { fontSize: 14, lineHeight: 21 } : {}) }}
        >
          <Line of={l} />
        </T>
      ))}
      {c.link ? (
        <View style={{ paddingVertical: 4 }}>
          <Words label={c.link.text} color={t.accent} onPress={() => go(c.link!.open)} />
        </View>
      ) : null}
      {c.rows?.map((r) => (
        <Section key={r.title} style={{ flexDirection: "row", alignItems: "center", gap: 16, paddingVertical: 10 }}>
          <View style={{ flex: 1 }}>
            <T kind="strong">{r.title}</T>
            <T kind="small">{r.text}</T>
          </View>
          <Act of={r.action} />
        </Section>
      ))}
      {/* A lesson's buttons stand apart below a line, as in the website's cards. */}
      {!c.actions.length ? null : c.plain ? (
        <Section
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            marginTop: 10,
            paddingTop: 12,
            paddingBottom: 0,
          }}
        >
          {c.actions.map((a) => (
            <Act key={a.label} of={a} />
          ))}
        </Section>
      ) : (
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, marginTop: 4 }}>
          {c.actions.map((a) => (
            <Act key={a.label} of={a} />
          ))}
        </View>
      )}
    </View>
  );
}

/** The question of the day. It stays until Today is opened again, though it counts as answered at once. */
export function Question({ of, send, busy }: { of?: Asks["question"] } & Act) {
  const t = useTheme(),
    go = useGo(),
    { token } = useSession(),
    [mine, setMine] = useState<Asks["question"]>(null),
    q = mine || of;
  if (!q) return null;
  return (
    <View
      style={{
        marginBottom: 24,
        marginTop: 24,
        padding: 16,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: t.line,
        backgroundColor: t.card,
      }}
    >
      <Quiz
        of={q.quiz}
        onAnswer={() => {
          setMine(q);
          if (token && token !== SAMPLE) change("today", token, q.done).catch(() => null);
        }}
      />
      <Section
        style={{
          flexDirection: "row",
          justifyContent: "space-between",
          marginTop: 14,
          paddingTop: 12,
          paddingBottom: 0,
        }}
      >
        <Words label={q.link.text} color={t.accent} onPress={() => go(q.link.open)} />
        <Words
          label={q.off.label}
          onPress={() => {
            setMine(null);
            send(q.off.send!);
          }}
          disabled={busy}
        />
      </Section>
    </View>
  );
}
