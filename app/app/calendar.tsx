// Every workout ahead, a month at a time: the plan's open their day, the others can be moved, changed or deleted here; as the
// website's page (src/watts/plan/calendarpage.tsx). m: the month to start on, "2027-02".
import { useLocalSearchParams, useRouter } from "expo-router";
import { useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
  type ViewInstance,
} from "react-native";
import type { CalendarData, Send } from "../../src/watts/phone/apptypes";
import { UNDER_BAR } from "../lib/bar";
import { addDays, dayName } from "../lib/days";
import { useGo } from "../lib/go";
import { useCalendar } from "../lib/plan";
import { useTheme } from "../theme";
import { Field } from "../ui/builder";
import { DateField, DAYS, nameOf, next } from "../ui/calendar";
import { ActionRow, Button, Heading, PAD, Section, T } from "../ui/parts";
import { SportSign } from "../ui/sign";
import { Frame, Scrolls } from "../ui/tabbed";
import { Unfolds, useUnfold } from "../ui/unfold";
import { Said, Trouble, Wait } from "../ui/workout";

type Item = CalendarData["items"][number];

export default function Calendar({
  tab = false,
}: {
  /** It's one of the tabs, with the bar over its end. */ tab?: boolean;
}) {
  const t = useTheme(),
    go = useGo(),
    { m = "" } = useLocalSearchParams<{ m?: string }>(),
    { data, busy, trouble, clear, load, send } = useCalendar();
  const [turned, setTurned] = useState(m),
    [open, setOpen] = useState(""),
    [pulled, setPulled] = useState(false),
    scroll = useRef<ScrollViewInstance>(null),
    page = useRef<ViewInstance>(null),
    rows = useRef<Record<string, ViewInstance | null>>({});
  const d = data?.state === "plan" ? data : null,
    first = d?.today.slice(0, 7) || "",
    month = d && turned >= first && turned <= d.last ? turned : first;
  // Tapped in the month: on to its row, opened.
  const show = (id: string) => {
    setOpen(id);
    setTimeout(() => {
      if (page.current)
        rows.current[id]?.measureLayout(page.current, (_x, y) => scroll.current?.scrollTo({ y, animated: true }));
    }, 60);
  };
  const pull = async () => {
    setPulled(true);
    await load();
    setPulled(false);
  };
  const act = async (s: Send) => {
    if (!(await send(s))) return;
    setOpen("");
    if (s.do === "save") setTurned(String(s.date).slice(0, 7));
    scroll.current?.scrollTo({ y: 0, animated: true });
  };
  return (
    <Frame tab={tab}>
      <Trouble text={trouble} onClose={clear} />
      <Unfolds scroll={scroll}>
        <Scrolls tab={tab}>
          <ScrollView
            ref={scroll}
            automaticallyAdjustKeyboardInsets
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            contentContainerStyle={{
              paddingHorizontal: PAD,
              paddingTop: tab ? 20 : 8,
              paddingBottom: tab ? UNDER_BAR : 60,
            }}
            refreshControl={<RefreshControl refreshing={pulled} onRefresh={pull} tintColor={t.muted} />}
          >
            {d ? (
              <View ref={page} collapsable={false}>
                <T kind="title" accessibilityRole="header" style={{ marginBottom: 12 }}>
                  Calendar
                </T>
                <Said text={d.message} />
                {d.trouble ? (
                  <T kind="note" color={t.err} style={{ marginBottom: 12 }}>
                    {d.trouble}
                  </T>
                ) : null}
                <Month d={d} month={month} turn={setTurned} onOpen={show} />
                {d.legend ? (
                  <View style={{ flexDirection: "row", gap: 18, marginTop: 10 }}>
                    <Key text={d.legend.plan} />
                    <Key own text={d.legend.own} />
                  </View>
                ) : null}
                {d.heading ? <Heading>{d.heading}</Heading> : null}
                {d.empty ? (
                  <T kind="note" style={{ marginBottom: 12 }}>
                    {d.empty}
                  </T>
                ) : null}
                {d.list.map((w) => (
                  <View
                    key={w.id}
                    ref={(v) => {
                      rows.current[w.id] = v;
                    }}
                    collapsable={false}
                  >
                    <Row
                      w={w}
                      d={d}
                      open={open === w.id}
                      onOpen={() => setOpen(open === w.id ? "" : w.id)}
                      send={act}
                      busy={busy}
                    />
                  </View>
                ))}
                <ActionRow title={d.add.title} text={d.add.text} button={d.add.button} onPress={() => go(d.add.open)} />
              </View>
            ) : data ? (
              <Wait title="Calendar" text={(data as { text: string }).text} />
            ) : busy ? (
              <ActivityIndicator style={{ marginTop: 120 }} color={t.muted} />
            ) : (
              <Wait title="No answer" text="Pull down to try again." />
            )}
          </ScrollView>
        </Scrolls>
      </Unfolds>
    </Frame>
  );
}

/** The plan's are quiet, the others stand out in green. */
const useChip = (own?: boolean) => {
  const t = useTheme();
  return own
    ? { backgroundColor: t.accent + "3d", borderColor: t.accent }
    : { backgroundColor: t.soft, borderColor: t.soft };
};
function Key({ text, own }: { text: string; own?: boolean }) {
  const chip = useChip(own);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      <View style={[{ width: 14, height: 14, borderRadius: 4, borderWidth: 1 }, chip]} />
      <T kind="small">{text}</T>
    </View>
  );
}

function Month({
  d,
  month,
  turn,
  onOpen,
}: {
  d: CalendarData;
  month: string;
  turn: (m: string) => void;
  onOpen: (id: string) => void;
}) {
  const t = useTheme(),
    start = month + "-01",
    gap = (new Date(start + "T12:00:00Z").getUTCDay() + 6) % 7,
    end = addDays(next(month, 1) + "-01", -1);
  const cells = Array.from({ length: Math.ceil((gap + Number(end.slice(8))) / 7) * 7 }, (_, i) =>
    addDays(start, i - gap),
  );
  const arrow = (by: number, sign: string, name: string) => {
    const to = next(month, by);
    return (
      <View style={{ width: 44 }}>
        {to >= d.today.slice(0, 7) && to <= d.last ? (
          <Button label={sign} name={name} onPress={() => turn(to)} />
        ) : null}
      </View>
    );
  };
  return (
    <>
      <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 12 }}>
        {arrow(-1, "‹", "Previous month")}
        <T
          kind="head"
          accessibilityRole="header"
          accessibilityLiveRegion="polite"
          style={{ flex: 1, textAlign: "center" }}
        >
          {nameOf(month)}
        </T>
        {arrow(1, "›", "Next month")}
      </View>
      <View style={{ flexDirection: "row" }} accessible={false}>
        {DAYS.map((x) => (
          <T
            key={x}
            kind="small"
            maxFontSizeMultiplier={1.2}
            style={[styles.day, { fontSize: 12, fontWeight: "600", textAlign: "center", paddingBottom: 6 }]}
          >
            {x}
          </T>
        ))}
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", borderBottomWidth: 1, borderBottomColor: t.line }}>
        {cells.map((x) => {
          const here = x.slice(0, 7) === month,
            now = x === d.today;
          return (
            <View
              key={x}
              style={[styles.day, styles.cell, { borderTopColor: t.line }, x < d.today && { opacity: 0.5 }]}
            >
              {here ? (
                <>
                  <View style={[styles.number, now && { backgroundColor: t.accent }]}>
                    <T
                      kind="small"
                      maxFontSizeMultiplier={1.3}
                      color={now ? t.accentInk : t.ink}
                      style={now && { fontWeight: "700" }}
                    >
                      {Number(x.slice(8))}
                    </T>
                  </View>
                  {d.items
                    .filter((w) => w.date === x)
                    .map((w, i) => (
                      <Chip key={i} w={w} note={d.legend?.own} onOpen={onOpen} />
                    ))}
                </>
              ) : null}
            </View>
          );
        })}
      </View>
    </>
  );
}

function Chip({ w, note, onOpen }: { w: Item; note?: string; onOpen: (id: string) => void }) {
  const t = useTheme(),
    router = useRouter(),
    chip = useChip(w.own),
    named = useWindowDimensions().width >= 700; // a tablet has room for the name
  return (
    <Pressable
      onPress={() => (w.id ? onOpen(w.id) : router.push({ pathname: "/day/[date]", params: { date: w.date } }))}
      disabled={w.own && !w.id}
      accessibilityRole="button"
      accessibilityLabel={`${dayName(w.date)}: ${w.name}${w.own && note ? `, ${note.toLowerCase()}` : ""}`}
      style={({ pressed }) => [
        styles.chip,
        chip,
        named && { justifyContent: "flex-start", gap: 5 },
        pressed && { opacity: 0.6 },
      ]}
    >
      {w.sign ? (
        <View style={{ flexShrink: 0 }}>
          <SportSign s={w.sign} color={t.ink} size={18} />
        </View>
      ) : null}
      {w.sign && !named ? null : (
        <T
          kind="small"
          numberOfLines={named ? 2 : 1}
          maxFontSizeMultiplier={1.2}
          color={t.ink}
          style={{ flexShrink: 1, fontSize: 12, lineHeight: 16 }}
        >
          {w.name}
        </T>
      )}
    </Pressable>
  );
}

interface RowProps {
  w: CalendarData["list"][number];
  d: CalendarData;
  open: boolean;
  onOpen: () => void;
  send: (s: Send) => void;
  busy: boolean;
}
function Row({ w, d, open, onOpen, send, busy }: RowProps) {
  const t = useTheme(),
    { row, press } = useUnfold(open);
  return (
    <View ref={row} collapsable={false}>
      <Section>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <SportSign s={w.sign} color={t.ink} />
              <T kind="strong" style={{ flexShrink: 1 }}>
                {w.name}
              </T>
            </View>
            <T kind="small">{w.sub}</T>
          </View>
          <Button
            label={open ? "Close" : "Edit"}
            name={`${open ? "Close" : "Edit"}: ${w.name}`}
            onPress={() => {
              press();
              onOpen();
            }}
          />
        </View>
        {open ? (
          <View style={{ paddingTop: 14, paddingBottom: 6 }}>
            {w.locked ? <T kind="note">{w.locked}</T> : <Edit w={w} d={d} send={send} busy={busy} />}
          </View>
        ) : null}
      </Section>
    </View>
  );
}

function Edit({ w, d, send, busy }: Omit<RowProps, "open" | "onOpen">) {
  const t = useTheme(),
    [date, setDate] = useState(w.date),
    [name, setName] = useState(w.name),
    [text, setText] = useState(w.text),
    [sure, setSure] = useState(false);
  return (
    <View style={{ gap: 14 }}>
      <DateField label="Day" value={date} min={d.today} today={d.today} onPick={setDate} disabled={busy} />
      <Field label="Name" value={name} most={200} onChange={setName} />
      <View style={{ gap: 6 }}>
        <T kind="strong" accessible={false}>
          Steps and notes
        </T>
        <TextInput
          multiline
          scrollEnabled={false}
          value={text}
          onChangeText={setText}
          accessibilityLabel="Steps and notes"
          autoCorrect={false}
          style={[
            styles.text,
            {
              minHeight: Math.max(4, text.split("\n").length + 1) * 22 + 22,
              borderColor: t.line,
              backgroundColor: t.card,
              color: t.ink,
            },
          ]}
        />
        <T kind="small">{d.steps}</T>
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <Button
          main
          compact
          label="Save"
          disabled={busy}
          onPress={() => send({ do: "save", id: w.id, date, name, text })}
        />
        <Button
          label={sure ? "Tap again to delete" : "Delete"}
          disabled={busy}
          onPress={() => (sure ? send({ do: "delete", id: w.id }) : setSure(true))}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  day: { width: `${100 / 7}%` },
  cell: { minHeight: 68, paddingTop: 4, paddingBottom: 6, paddingHorizontal: 2, borderTopWidth: 1 },
  number: {
    minWidth: 24,
    height: 24,
    borderRadius: 12,
    alignSelf: "center",
    alignItems: "center",
    justifyContent: "center",
  },
  chip: {
    minHeight: 30,
    marginTop: 3,
    paddingHorizontal: 5,
    borderRadius: 7,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  text: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    lineHeight: 22,
    textAlignVertical: "top",
  },
});
