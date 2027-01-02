// Every workout, done and ahead, a month at a time: the plan's open their day, the others can be changed or deleted here; as
// the website's page (src/watts/plan/calendarpage.tsx). A tap on a day adds a workout there. Where the website has dragging, a
// tap on a workout that can move asks what to do with it, and then the new day is tapped. m: the month to start on, "2027-02".
import { useLocalSearchParams } from "expo-router";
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
import { Sheet } from "../ui/select";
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
    { data, busy, trouble, clear, load, send, turn } = useCalendar(m);
  const [turned, setTurned] = useState(m),
    [open, setOpen] = useState(""),
    [picked, setPicked] = useState<Item | null>(null), // tapped: what to do with it?
    [all, setAll] = useState(false), // more than the first few of the list
    [moving, setMoving] = useState<Item | null>(null), // its new day is tapped next
    [pulled, setPulled] = useState(false),
    scroll = useRef<ScrollViewInstance>(null),
    page = useRef<ViewInstance>(null),
    rows = useRef<Record<string, ViewInstance | null>>({});
  const d = data?.state === "plan" ? data : null,
    month = d && (turned >= d.first && turned <= d.last ? turned : d.today.slice(0, 7)),
    there = !!d && !!month && (month >= d.today.slice(0, 7) || month === d.month); // an earlier month comes by itself
  const turnTo = (to: string) => {
    setTurned(to);
    setAll(false);
    turn(to);
  };
  // The list under the month: those of the weeks on screen.
  const span = month ? gridOf(month) : ["", ""],
    list = d?.list.filter((w) => w.date >= span[0] && w.date <= span[1]) || [],
    listed = !!d?.heading && span[1] >= d.today;
  // Tapped in the month: on to its row, opened.
  const show = (id: string) => {
    if (d && list.findIndex((w) => w.id === id) >= d.few) setAll(true);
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
    if (s.do === "save") turnTo(String(s.date).slice(0, 7));
    scroll.current?.scrollTo({ y: 0, animated: true });
  };
  const openIt = (w: Item) => (w.id ? show(w.id) : w.open && go(w.open));
  const onDay = (date: string) => {
    if (!d) return;
    if (!moving?.move) return go(`${d.library}for=${date}`);
    setMoving(null);
    if (date !== moving.date) act({ ...moving.move, date });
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
                {moving ? (
                  <View style={[styles.moving, { backgroundColor: t.soft }]} accessibilityLiveRegion="polite">
                    <T kind="text" style={{ flex: 1 }}>
                      Tap the new day for {moving.name}.
                    </T>
                    <Button label="Cancel" onPress={() => setMoving(null)} />
                  </View>
                ) : null}
                <Month
                  d={d}
                  month={month || ""}
                  there={there}
                  turn={turnTo}
                  moving={moving}
                  onDay={onDay}
                  onItem={(w) => (w.move ? setPicked(w) : openIt(w))}
                />
                {d.legend ? (
                  <View style={{ flexDirection: "row", gap: 18, marginTop: 10 }}>
                    <Key text={d.legend.plan} />
                    <Key own text={d.legend.own} />
                  </View>
                ) : null}
                <T kind="small" style={{ marginTop: 8 }}>
                  {d.hint}
                </T>
                {listed ? <Heading>{d.heading}</Heading> : null}
                {listed && !list.length ? (
                  <T kind="note" style={{ marginBottom: 12 }}>
                    {d.empty}
                  </T>
                ) : null}
                {(all ? list : list.slice(0, d.few)).map((w) => (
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
                {!all && list.length > d.few ? (
                  <Section>
                    <Pressable
                      onPress={() => setAll(true)}
                      accessibilityRole="button"
                      style={({ pressed }) => pressed && { opacity: 0.6 }}
                    >
                      <T kind="strong" color={t.accent}>
                        Show {list.length - d.few} more
                      </T>
                    </Pressable>
                  </Section>
                ) : null}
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
      <Sheet title={picked?.name || ""} open={!!picked} onClose={() => setPicked(null)}>
        {picked ? (
          <View style={{ paddingHorizontal: PAD }}>
            <ActionRow
              bare
              title={dayName(picked.date)}
              text="Move it to another day."
              button="Move"
              onPress={() => {
                setMoving(picked);
                setPicked(null);
                scroll.current?.scrollTo({ y: 0, animated: true });
              }}
            />
            <ActionRow
              title={picked.id ? "Change or delete it" : "See the workout"}
              button={picked.id ? "Edit" : "Open"}
              onPress={() => {
                setPicked(null);
                openIt(picked);
              }}
            />
          </View>
        ) : null}
      </Sheet>
    </Frame>
  );
}

/** The whole weeks a month is drawn with: the first day and the last. */
const gridOf = (month: string) => {
  const day = (d: string) => (new Date(d + "T12:00:00Z").getUTCDay() + 6) % 7, // 0 = Monday
    end = addDays(next(month, 1) + "-01", -1);
  return [addDays(month + "-01", -day(month + "-01")), addDays(end, 6 - day(end))];
};

/** The plan's are quiet, the others stand out in green. */
const useChip = (own?: boolean, past = false) => {
  const t = useTheme();
  return own
    ? { backgroundColor: t.accent + (past ? "1f" : "3d"), borderColor: past ? t.accent + "73" : t.accent }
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

interface MonthProps {
  d: CalendarData;
  month: string;
  /** What the month holds is known. */
  there: boolean;
  turn: (m: string) => void;
  moving: Item | null;
  onDay: (date: string) => void;
  onItem: (w: Item) => void;
}
function Month({ d, month, there, turn, moving, onDay, onItem }: MonthProps) {
  const t = useTheme(),
    [start, end] = gridOf(month),
    weeks: string[] = [];
  for (let w = start; w <= end; w = addDays(w, 7)) weeks.push(w);
  const arrow = (by: number, sign: string, name: string) => {
    const to = next(month, by);
    return (
      <View style={{ width: 44 }}>
        {to >= d.first && to <= d.last ? <Button label={sign} name={name} onPress={() => turn(to)} /> : null}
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
      <View style={{ borderBottomWidth: 1, borderBottomColor: t.line, opacity: there ? 1 : 0.5 }}>
        {weeks.map((w) => (
          <View key={w} style={{ borderTopWidth: 1, borderTopColor: t.line }}>
            <View style={{ flexDirection: "row" }}>
              {DAYS.map((_, i) => {
                const x = addDays(w, i);
                return (
                  <Cell
                    key={x}
                    x={x}
                    d={d}
                    out={x.slice(0, 7) !== month}
                    items={there ? d.items.filter((y) => y.date === x) : []}
                    moving={moving}
                    onDay={onDay}
                    onItem={onItem}
                  />
                );
              })}
            </View>
            {there && d.weeks[w] ? (
              <View
                style={styles.week}
                accessible
                accessibilityLabel={`Week of ${dayName(w)}: ${d.weeks[w].join(", ")}`}
              >
                {d.weeks[w].map((x) => (
                  <T key={x} kind="small" maxFontSizeMultiplier={1.3} style={{ fontSize: 12 }}>
                    {x}
                  </T>
                ))}
              </View>
            ) : null}
          </View>
        ))}
      </View>
    </>
  );
}

interface CellProps extends Pick<MonthProps, "d" | "moving" | "onDay" | "onItem"> {
  x: string;
  items: Item[];
  /** A day of the month before or after. */
  out: boolean;
}
function Cell({ x, d, out, items, moving, onDay, onItem }: CellProps) {
  const t = useTheme(),
    now = x === d.today,
    past = x < d.today;
  return (
    <Pressable
      onPress={() => onDay(x)}
      disabled={past}
      accessible={!past}
      accessibilityRole="button"
      accessibilityLabel={moving ? `Move it to ${dayName(x)}` : `Add a workout on ${dayName(x)}`}
      style={({ pressed }) => [
        styles.day,
        styles.cell,
        pressed && { backgroundColor: t.soft },
        !!moving && !past && x !== moving.date && { backgroundColor: t.accent + "1f" },
      ]}
    >
      <View style={[styles.number, now && { backgroundColor: t.accent }, (past || (out && !now)) && { opacity: 0.5 }]}>
        <T
          kind="small"
          maxFontSizeMultiplier={1.3}
          color={now ? t.accentInk : t.ink}
          style={now && { fontWeight: "700" }}
        >
          {Number(x.slice(8))}
        </T>
      </View>
      {items.map((w, i) => (
        // While one is being moved, a tap on another means its day.
        <Chip
          key={i}
          w={w}
          past={past}
          note={d.legend?.own}
          onPress={moving ? (past ? undefined : () => onDay(x)) : w.id || w.open ? () => onItem(w) : undefined}
        />
      ))}
    </Pressable>
  );
}

function Chip({ w, past, note, onPress }: { w: Item; past: boolean; note?: string; onPress?: () => void }) {
  const t = useTheme(),
    chip = useChip(w.own, past),
    fade = past ? 0.5 : 1, // all but the mark
    named = useWindowDimensions().width >= 700; // a tablet has room for the name
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole="button"
      accessibilityLabel={`${dayName(w.date)}: ${w.name}${w.mark ? `, ${w.mark}` : ""}${w.own && note ? `, ${note.toLowerCase()}` : ""}`}
      style={({ pressed }) => [
        styles.chip,
        chip,
        named && { justifyContent: "flex-start", gap: 5 },
        pressed && { opacity: 0.6 },
      ]}
    >
      {w.sign ? (
        <View style={{ flexShrink: 0, opacity: fade }}>
          <SportSign s={w.sign} color={t.ink} size={18} />
        </View>
      ) : null}
      {w.sign && !named ? null : (
        <T
          kind="small"
          numberOfLines={named ? 2 : 1}
          maxFontSizeMultiplier={1.2}
          color={t.ink}
          style={{ flexShrink: 1, fontSize: 12, lineHeight: 16, opacity: fade }}
        >
          {w.name}
        </T>
      )}
      {w.mark ? (
        <T
          kind="small"
          maxFontSizeMultiplier={1.1}
          color={w.mark === "done" ? t.accent : t.err}
          style={{ fontSize: 12, lineHeight: 16, fontWeight: "700" }}
        >
          {w.mark === "done" ? "✓" : "✕"}
        </T>
      ) : null}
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
  cell: { minHeight: 68, paddingTop: 4, paddingBottom: 6, paddingHorizontal: 2 },
  week: { flexDirection: "row", justifyContent: "flex-end", gap: 12, paddingHorizontal: 4, paddingBottom: 6 },
  moving: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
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
    gap: 2,
    paddingHorizontal: 2,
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
