// The coach's and your messages, and the workout the coach shows before it's saved. Looks as on the website (chat.css, cards.tsx).
import { useRouter } from "expo-router";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Image, Pressable, ScrollView, StyleSheet, View } from "react-native";
import type { ChatLine, ChatMessage, DraftData } from "../../src/watts/apptypes";
import { useTheme } from "../theme";
import { Graph } from "./graph";
import { Button, T } from "./parts";
import { SportSign } from "./sign";
import { Steps } from "./steps";
import { still } from "./stills";

function Bubble({ mine = false, error = false, wide = false, children }: { mine?: boolean; error?: boolean; wide?: boolean; children: ReactNode }) {
  const t = useTheme();
  return (
    <View style={[styles.bubble, wide ? { alignSelf: "stretch" } : { maxWidth: "85%", alignSelf: mine ? "flex-end" : "flex-start" }, mine ? { backgroundColor: t.accent, borderBottomRightRadius: 4 } : { backgroundColor: t.card, borderWidth: 1, borderColor: error ? t.err : t.line, borderBottomLeftRadius: 4 }]}>
      {children}
    </View>
  );
}

function Lines({ of, color }: { of: ChatLine[]; color?: string }) {
  const t = useTheme();
  return of.map((l, i) => {
    const text = (
      <T key={i} selectable color={color} style={[styles.text, l.mark ? { flex: 1 } : { marginTop: i ? 8 : 0 }]}>
        {l.words.map((w, j) => (w.bold || w.italic || w.code ? <T key={j} color={color} style={[styles.text, w.bold && { fontWeight: "700" }, w.italic && { fontStyle: "italic" }, w.code && { fontFamily: "Menlo", fontSize: 14, backgroundColor: t.soft }]}>{w.text}</T> : w.text))}
      </T>
    );
    return l.mark ? <View key={i} style={{ flexDirection: "row", gap: 8, marginTop: i ? 4 : 0 }}><T color={color} style={styles.text}>{l.mark}</T>{text}</View> : text;
  });
}

const Again = ({ onPress }: { onPress: () => void }) => {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" hitSlop={8} style={({ pressed }) => [styles.again, { borderColor: t.err }, pressed && { opacity: 0.6 }]}><T kind="small" color={t.err}>Retry</T></Pressable>
  );
};

/** Your message. */
export function Said({ text, photo }: { text: string; photo?: string }) {
  const t = useTheme();
  return (
    <Bubble mine>
      {photo ? <Image source={{ uri: photo }} style={[styles.photo, text ? { marginBottom: 6 } : null]} resizeMode="cover" accessibilityLabel="Workout photo" /> : null}
      {text || !photo ? <T selectable color={t.accentInk} style={styles.text}>{text || "Workout photo"}</T> : null}
    </Bubble>
  );
}

export const Failed = ({ text, onAgain }: { text: string; onAgain?: () => void }) => {
  const t = useTheme();
  return <Bubble error><T color={t.err} style={styles.text} accessibilityLiveRegion="polite">{text}</T>{onAgain ? <Again onPress={onAgain} /> : null}</Bubble>;
};

export interface CardTaps { save: (id: string, date: string) => void; cancel: (id: string) => void; busy: boolean; onOpen: () => void }
export function Msg({ m, onAgain, card }: { m: ChatMessage; onAgain?: () => void; card: CardTaps }) {
  const t = useTheme(), c = m.card;
  if (m.mine) return <Said text={m.lines.flatMap((l) => l.words.map((w) => w.text)).join("")} photo={m.photo} />;
  return (
    <Bubble error={m.error} wide={!!c && c.status !== "cancelled"}>
      <Lines of={m.lines} color={m.error ? t.err : undefined} />
      {m.notes.map((n) => <T key={n} style={styles.note} color={m.error ? t.err : t.muted}>{n}</T>)}
      {onAgain ? <Again onPress={onAgain} /> : null}
      {c ? <Card c={c} {...card} /> : null}
    </Bubble>
  );
}

function Card({ c, save, cancel, busy, onOpen }: { c: DraftData } & CardTaps) {
  const t = useTheme(), [open, setOpen] = useState(false), [date, setDate] = useState(c.date), [days, setDays] = useState(false);
  useEffect(() => setDate(c.date), [c.date]);
  const line = [styles.card, { borderTopColor: t.line }];
  if (c.status === "cancelled")
    return (
      <View style={[line, { flexDirection: "row", gap: 16, marginTop: 8, paddingTop: 8 }]}>
        <T kind="small" numberOfLines={1} style={{ flexShrink: 1, flexGrow: 1, textDecorationLine: "line-through" }}>{c.name}</T>
        <T kind="small">Not saved</T>
      </View>
    );
  if (c.status === "saved")
    return (
      <View style={[line, { paddingTop: 0 }]}>
        <Pressable onPress={() => { onOpen(); setOpen(!open); }} accessibilityRole="button" accessibilityState={{ expanded: open }} style={({ pressed }) => [{ flexDirection: "row", gap: 12, paddingTop: 12, paddingBottom: open ? 12 : 2 }, pressed && { opacity: 0.6 }]}>
          <T kind="strong" color={t.accent} accessibilityLabel="Saved">✓</T>
          <View style={{ flex: 1 }}>
            <Name c={c} />
            <T kind="small">{c.saved}</T>
            {c.more ? <T kind="small">{c.more}</T> : null}
          </View>
        </Pressable>
        {open ? <Inside c={c} /> : null}
      </View>
    );
  return (
    <View style={line}>
      <Name c={c} />
      <T kind="note" style={{ marginBottom: 12 }}>{c.text}</T>
      <Inside c={c} />
      {c.error ? <T kind="note" color={t.err} style={{ marginTop: 10 }} accessibilityLiveRegion="polite">{c.error}</T> : null}
      {c.status === "replaced" ? <T kind="note" style={{ marginTop: 12, fontWeight: "600" }}>{c.say}</T> : null}
      {c.status === "pending" && !c.days.length ? <T kind="note" style={{ marginTop: 12 }}>{c.say}</T> : null}
      {c.status === "pending" ? (
        <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8, marginTop: 14 }}>
          <View style={{ flex: 1, gap: 4 }}>
            {c.days.length ? (
              <>
                <T kind="small">Day</T>
                <Pressable onPress={() => setDays(!days)} accessibilityRole="button" accessibilityLabel={`Day: ${c.days.find((x) => x.date === date)?.day}`} accessibilityState={{ expanded: days }} style={[styles.day, { borderColor: days ? t.accent : t.line, backgroundColor: t.bg }]}>
                  <T numberOfLines={1} style={{ fontSize: 16 }}>{c.days.find((x) => x.date === date)?.day}</T>
                </Pressable>
              </>
            ) : null}
          </View>
          <Button label="Cancel" onPress={() => cancel(c.id)} disabled={busy} />
          {c.days.length ? <Button main compact label="Save" onPress={() => save(c.id, date)} disabled={busy} /> : null}
        </View>
      ) : null}
      {days ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ marginHorizontal: -14, marginTop: 10 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 14 }}>
          {c.days.map((x) => <Button key={x.date} label={x.day} on={x.date === date} onPress={() => { setDate(x.date); setDays(false); }} />)}
        </ScrollView>
      ) : null}
      {c.status === "pending" && c.days.length ? <T style={styles.hint} color={t.muted}>{c.say}</T> : null}
    </View>
  );
}

function Name({ c }: { c: DraftData }) {
  const t = useTheme();
  return <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}><SportSign s={c.sign} color={t.ink} size={18} /><T kind="strong" accessibilityRole="header" style={{ fontSize: 16, flexShrink: 1 }}>{c.name}</T></View>;
}

function Inside({ c }: { c: DraftData }) {
  const t = useTheme(), router = useRouter();
  return (
    <>
      {c.graph ? <View style={{ marginBottom: 16 }}><Graph g={c.graph} height={150} label={`${c.name}: ${c.text}`} /></View> : null}
      <Steps of={c.steps} />
      {c.exercises.map((x, i) => {
        const picture = x.id ? still(x.id) : null;
        return (
          <Pressable key={i} disabled={!x.id} onPress={() => router.push(`/exercise/${x.id}`)} accessibilityRole={x.id ? "button" : "text"} style={({ pressed }) => [styles.exercise, { borderTopColor: t.line, opacity: pressed ? 0.6 : 1 }]}>
            {picture ? <Image source={picture} style={{ width: 64, height: 68 }} resizeMode="contain" accessible={false} /> : c.exercises.some((y) => y.id) ? <View style={[styles.letter, { backgroundColor: t.soft }]}><T kind="strong" color={t.muted}>{x.name[0]}</T></View> : null}
            <View style={{ flex: 1 }}>
              <T kind="strong" style={{ fontSize: 16 }}>{x.name}</T>
              {x.text ? <T kind="small">{x.text}</T> : null}
              {x.said ? <T kind="small" color={t.ink}>“{x.said}”</T> : null}
            </View>
            {x.id ? <T color={t.muted} accessible={false}>›</T> : null}
          </Pressable>
        );
      })}
    </>
  );
}

/** The coach is writing. */
export function Typing({ photo }: { photo: boolean }) {
  const t = useTheme(), clock = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    let on = true, run: Animated.CompositeAnimation | null = null;
    AccessibilityInfo.isReduceMotionEnabled().then((still) => {
      if (still || !on) return;
      run = Animated.loop(Animated.timing(clock, { toValue: 1, duration: 1200, useNativeDriver: true }));
      run.start();
    });
    return () => {
      on = false;
      run?.stop();
    };
  }, [clock]);
  return (
    <Bubble>
      <View accessible accessibilityLabel={photo ? "Reading your photo" : "Coach is typing"} accessibilityLiveRegion="polite" style={{ flexDirection: "row", alignItems: "center", gap: 5, height: 23 }}>
        {[0, 0.125, 0.25].map((late) => {
          const at = [late, late + 0.3, late + 0.6, 1], move = (from: number, to: number) => clock.interpolate({ inputRange: [0, ...(late ? at : at.slice(1))], outputRange: late ? [from, from, to, from, from] : [from, to, from, from] });
          return <Animated.View key={late} style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: t.muted, opacity: move(0.35, 1), transform: [{ translateY: move(0, -3) }] }} />;
        })}
        {photo ? <T kind="small" style={{ marginLeft: 6 }}>Reading your photo</T> : null}
      </View>
    </Bubble>
  );
}

const styles = StyleSheet.create({
  bubble: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 14 },
  text: { fontSize: 16, lineHeight: 23 },
  note: { fontSize: 12, lineHeight: 17, marginTop: 6 },
  hint: { fontSize: 12, lineHeight: 17, marginTop: 8 },
  photo: { width: 220, height: 165, maxWidth: "100%", borderRadius: 10 },
  again: { alignSelf: "flex-start", marginTop: 8, paddingHorizontal: 12, paddingVertical: 5, borderWidth: 1, borderRadius: 999 },
  card: { marginTop: 12, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth },
  day: { height: 44, borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, justifyContent: "center" },
  exercise: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth },
  letter: { width: 64, height: 64, borderRadius: 12, alignItems: "center", justifyContent: "center" },
});
