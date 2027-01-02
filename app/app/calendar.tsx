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
import { Graph } from "../ui/graph";
import { Seg } from "../ui/seg";
import { Sheet } from "../ui/select";
import { ActionRow, Button, PAD, Section, T } from "../ui/parts";
import { SportSign } from "../ui/sign";
import { Frame, Scrolls } from "../ui/tabbed";
import { Unfolds } from "../ui/unfold";
import { Said, Trouble, Wait } from "../ui/workout";

type Item = CalendarData["items"][number];
type Kind = CalendarData["views"][number]["id"];

export default function Calendar({
  tab = false,
}: {
  /** It's one of the tabs, with the bar over its end. */ tab?: boolean;
}) {
  const t = useTheme(),
    go = useGo(),
    { m = "" } = useLocalSearchParams<{ m?: string }>(),
    { data, busy, trouble, clear, load, send, turn } = useCalendar(m);
  const [turned, setTurned] = useState(m && m + "-01"), // a day of what's on screen
    [view, setView] = useState<Kind>("month"),
    [open, setOpen] = useState(""), // being changed, under the calendar
    [picked, setPicked] = useState<Item | null>(null), // tapped: what to do with it?
    [moving, setMoving] = useState<Item | null>(null), // its new day is tapped next
    [pulled, setPulled] = useState(false),
    scroll = useRef<ScrollViewInstance>(null),
    arrive = useRef(false);
  const d = data?.state === "plan" ? data : null,
    day = d ? (within(d, turned) ? turned : d.today) : "",
    there = !!d && (day.slice(0, 7) >= d.today.slice(0, 7) || day.slice(0, 7) === d.month), // an earlier month comes by itself
    what = picked?.workout ? d?.workouts[picked.workout] : null,
    edited = d?.list.find((w) => w.id === open);
  const turnTo = (to: string) => {
    setTurned(to);
    setOpen("");
    turn(to.slice(0, 7));
  };
  // Tapped in the calendar: what to change shows under it. Once it's laid out, the page goes there.
  const show = (id: string) => {
    arrive.current = id !== open;
    setOpen(id);
  };
  const arrived = (y: number) => {
    if (!arrive.current) return;
    arrive.current = false;
    setTimeout(() => scroll.current?.scrollTo({ y: y + 8, animated: true }), 300); // the sheet is gone by then
  };
  const pull = async () => {
    setPulled(true);
    await load();
    setPulled(false);
  };
  const act = async (s: Send) => {
    if (!(await send(s))) return;
    setOpen("");
    if (s.do === "save") turnTo(String(s.date));
    scroll.current?.scrollTo({ y: 0, animated: true });
  };
  const onDay = (date: string) => {
    if (!d) return;
    if (!moving?.move) return go(`${d.library}for=${date}`);
    setMoving(null);
    if (date !== moving.date) act({ ...moving.move, date });
  };
  const seen = (of: CalendarData): SeenProps => ({
    d: of,
    look: { view, day },
    there,
    moving,
    onDay,
    onItem: (w) => (w.move || !w.id ? setPicked(w) : show(w.id)),
  });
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
              <View>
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
                <Seg
                  label="View"
                  wide
                  options={d.views.map((x) => [x.id, x.name] as const)}
                  value={view}
                  onPick={(v) => {
                    setView(v);
                    setOpen("");
                  }}
                />
                <Turn d={d} look={{ view, day }} turn={turnTo} />
                {view === "month" || view === "two" ? <Weeks {...seen(d)} /> : <Days {...seen(d)} />}
                {d.legend ? (
                  <View style={{ flexDirection: "row", gap: 18, marginTop: 10 }}>
                    <Key text={d.legend.plan} />
                    <Key own text={d.legend.own} />
                  </View>
                ) : null}
                <T kind="small" style={{ marginTop: 8, marginBottom: 16 }}>
                  {view === "month" || view === "two" ? d.hint : d.plus}
                </T>
                {edited ? (
                  <View onLayout={(e) => arrived(e.nativeEvent.layout.y)} style={{ marginTop: 24 }}>
                    <Change
                      key={edited.id}
                      w={edited}
                      d={d}
                      send={act}
                      busy={busy}
                      onClose={() => {
                        setOpen("");
                        scroll.current?.scrollTo({ y: 0, animated: true });
                      }}
                    />
                  </View>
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
            <T kind="small" style={{ marginTop: -6, marginBottom: 12 }}>
              {[dayName(picked.date), picked.sub, picked.mark === "done" && "Done"].filter(Boolean).join(" · ")}
            </T>
            {what ? (
              <View style={{ marginBottom: 12 }}>
                <Graph g={{ blocks: what.graph.blocks }} height={64} small label={`Graph of ${picked.name}`} />
              </View>
            ) : null}
            {what?.text || picked.about ? (
              <T kind="text" style={{ marginBottom: 8 }}>
                {what?.text || picked.about}
              </T>
            ) : null}
            {picked.move ? (
              <ActionRow
                bare
                title="Move to another day"
                button="Move"
                onPress={() => {
                  setMoving(picked);
                  if (view === "day") setView("week"); // other days to tap
                  setPicked(null);
                  scroll.current?.scrollTo({ y: 0, animated: true });
                }}
              />
            ) : null}
            <ActionRow
              title={picked.id ? "Change or delete it" : "See everything about it"}
              button={picked.id ? "Edit" : "Open"}
              onPress={() => {
                setPicked(null);
                if (picked.id) show(picked.id);
                else if (picked.open) go(picked.open);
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

const mondayOf = (day: string) => addDays(day, -((new Date(day + "T12:00:00Z").getUTCDay() + 6) % 7));
interface Look {
  view: Kind;
  day: string;
}
/** The days on screen, the first and the last. */
const spanOf = ({ view, day }: Look) =>
  view === "month"
    ? gridOf(day.slice(0, 7))
    : view === "day"
      ? [day, day]
      : [mondayOf(day), addDays(mondayOf(day), view === "two" ? 13 : 6)];
const within = (d: CalendarData, day: string) => day.slice(0, 7) >= d.first && day.slice(0, 7) <= d.last;
const titleOf = (look: Look) => {
  const [from, to] = spanOf(look);
  return look.view === "month"
    ? nameOf(look.day.slice(0, 7))
    : look.view === "day"
      ? dayName(from)
      : `${dayName(from).slice(4)} – ${dayName(to).slice(4)}`;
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

/** What's on screen, between the arrows to the one before and after. */
function Turn({ d, look, turn }: { d: CalendarData; look: Look; turn: (day: string) => void }) {
  const arrow = (by: number, sign: string, name: string) => {
    const m = next(look.day.slice(0, 7), by),
      to =
        look.view === "month"
          ? m === d.today.slice(0, 7)
            ? d.today
            : m + "-01"
          : addDays(look.day, by * { two: 14, week: 7, day: 1 }[look.view]);
    return (
      <View style={{ width: 44 }}>
        {within(d, to) ? <Button label={sign} name={name} onPress={() => turn(to)} /> : null}
      </View>
    );
  };
  return (
    <View style={{ flexDirection: "row", alignItems: "center", marginVertical: 12 }}>
      {arrow(-1, "‹", "Previous")}
      <T
        kind="head"
        accessibilityRole="header"
        accessibilityLiveRegion="polite"
        style={{ flex: 1, textAlign: "center" }}
      >
        {titleOf(look)}
      </T>
      {arrow(1, "›", "Next")}
    </View>
  );
}

interface SeenProps {
  d: CalendarData;
  look: Look;
  /** What the days hold is known. */
  there: boolean;
  moving: Item | null;
  onDay: (date: string) => void;
  onItem: (w: Item) => void;
}
/** A month or two weeks: a row a week, with its hours and TSS. */
function Weeks({ d, look, there, moving, onDay, onItem }: SeenProps) {
  const t = useTheme(),
    [start, end] = spanOf(look),
    weeks: string[] = [];
  for (let w = start; w <= end; w = addDays(w, 7)) weeks.push(w);
  return (
    <>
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
                    out={look.view === "month" && x.slice(0, 7) !== look.day.slice(0, 7)}
                    times={look.view === "two"}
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

/** A week or a day: the days under each other, with everything about their workouts. */
function Days({ d, look, there, moving, onDay, onItem }: SeenProps) {
  const t = useTheme(),
    [start, end] = spanOf(look),
    week = look.view === "week",
    days: string[] = [];
  for (let x = start; x <= end; x = addDays(x, 1)) days.push(x);
  return (
    <>
      {week && there && d.weeks[start] ? (
        <T kind="small" style={{ marginTop: -6, marginBottom: 12, textAlign: "center" }}>
          {d.weeks[start].join(" · ")}
        </T>
      ) : null}
      <View style={{ borderBottomWidth: 1, borderBottomColor: t.line, opacity: there ? 1 : 0.5 }}>
        {days.map((x) => {
          const past = x < d.today,
            now = x === d.today,
            items = there ? d.items.filter((y) => y.date === x) : [],
            target = !!moving && !past; // a tap anywhere on the day means it
          const inside = (
            <>
              {week ? (
                <View accessible accessibilityLabel={dayName(x)} style={{ width: 40, opacity: past ? 0.5 : 1 }}>
                  <T kind="small" maxFontSizeMultiplier={1.2} style={{ fontSize: 12, textAlign: "center" }}>
                    {dayName(x).slice(0, 3)}
                  </T>
                  <View style={[styles.date, now && { backgroundColor: t.accent }]}>
                    <T kind="strong" maxFontSizeMultiplier={1.2} color={now ? t.accentInk : t.ink}>
                      {Number(x.slice(8))}
                    </T>
                  </View>
                </View>
              ) : null}
              <View style={{ flex: 1, gap: 6 }}>
                {there && !items.length ? <T kind="note">{past ? d.none.past : d.none.ahead}</T> : null}
                {items.map((w, i) => (
                  <Line
                    key={i}
                    w={w}
                    past={past}
                    note={d.legend?.own}
                    onPress={
                      moving ? (past ? undefined : () => onDay(x)) : w.id || w.open ? () => onItem(w) : undefined
                    }
                  />
                ))}
              </View>
              {past || moving ? null : (
                <Button label="+" name={`Add a workout on ${dayName(x)}`} onPress={() => onDay(x)} />
              )}
            </>
          );
          return target ? (
            <Pressable
              key={x}
              onPress={() => onDay(x)}
              accessibilityRole="button"
              accessibilityLabel={`Move it to ${dayName(x)}`}
              style={[
                styles.row,
                { borderTopColor: t.line },
                x !== moving?.date && { backgroundColor: t.accent + "1f" },
              ]}
            >
              {inside}
            </Pressable>
          ) : (
            <View key={x} style={[styles.row, { borderTopColor: t.line }]}>
              {inside}
            </View>
          );
        })}
      </View>
    </>
  );
}

const spoken = (w: Item, note?: string) =>
  [`${dayName(w.date)}: ${w.name}`, w.time, w.mark, w.own && note?.toLowerCase()].filter(Boolean).join(", ");

/** A workout in a week or a day. */
function Line({ w, past, note, onPress }: ChipProps) {
  const t = useTheme(),
    chip = useChip(w.own, past),
    fade = past ? 0.5 : 1;
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole="button"
      accessibilityLabel={spoken(w, note)}
      style={({ pressed }) => [styles.line, chip, pressed && { opacity: 0.6 }]}
    >
      {w.sign ? (
        <View style={{ opacity: fade }}>
          <SportSign s={w.sign} color={t.ink} size={20} />
        </View>
      ) : null}
      <View style={{ flex: 1, opacity: fade }}>
        <T kind="strong">{w.name}</T>
        {w.sub ? <T kind="small">{w.sub}</T> : null}
      </View>
      {w.mark ? <Mark w={w} size={16} /> : null}
    </Pressable>
  );
}
function Mark({ w, size }: { w: Item; size: number }) {
  const t = useTheme();
  return (
    <T
      kind="small"
      maxFontSizeMultiplier={1.1}
      color={w.mark === "done" ? t.accent : t.err}
      style={{ fontSize: size, lineHeight: size + 4, fontWeight: "700" }}
    >
      {w.mark === "done" ? "✓" : "✕"}
    </T>
  );
}

interface CellProps extends Pick<SeenProps, "d" | "moving" | "onDay" | "onItem"> {
  x: string;
  items: Item[];
  /** A day of the month before or after. */
  out: boolean;
  /** How long each takes, too. */
  times: boolean;
}
function Cell({ x, d, out, times, items, moving, onDay, onItem }: CellProps) {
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
          timed={times}
          onPress={moving ? (past ? undefined : () => onDay(x)) : w.id || w.open ? () => onItem(w) : undefined}
        />
      ))}
    </Pressable>
  );
}

interface ChipProps {
  w: Item;
  past: boolean;
  note?: string;
  onPress?: () => void;
}
function Chip({ w, past, note, timed, onPress }: ChipProps & { timed: boolean }) {
  const t = useTheme(),
    chip = useChip(w.own, past),
    fade = past ? 0.5 : 1, // all but the mark
    named = useWindowDimensions().width >= 700; // a tablet has room for the name
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole="button"
      accessibilityLabel={spoken(w, note)}
      style={({ pressed }) => [
        styles.chip,
        chip,
        named && { justifyContent: "flex-start", gap: 5 },
        timed && { flexWrap: "wrap", paddingVertical: 3 },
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
      {w.mark ? <Mark w={w} size={12} /> : null}
      {timed && w.time ? (
        <T
          kind="small"
          maxFontSizeMultiplier={1.1}
          style={{
            width: named ? undefined : "100%",
            textAlign: "center",
            fontSize: 11,
            lineHeight: 14,
            opacity: fade,
          }}
        >
          {w.time}
        </T>
      ) : null}
    </Pressable>
  );
}

interface EditProps {
  w: CalendarData["list"][number];
  d: CalendarData;
  send: (s: Send) => void;
  busy: boolean;
}
function Change({ onClose, ...props }: EditProps & { onClose: () => void }) {
  const t = useTheme(),
    { w } = props;
  return (
    <Section>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 16, marginBottom: 14 }}>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <SportSign s={w.sign} color={t.ink} />
            <T kind="strong" style={{ flexShrink: 1 }}>
              {w.name}
            </T>
          </View>
          <T kind="small">{w.sub}</T>
        </View>
        <Button label="Close" name={`Close: ${w.name}`} onPress={onClose} />
      </View>
      {w.locked ? <T kind="note">{w.locked}</T> : <Edit {...props} />}
    </Section>
  );
}

function Edit({ w, d, send, busy }: EditProps) {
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
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 68, paddingVertical: 8, borderTopWidth: 1 },
  date: {
    minWidth: 30,
    height: 30,
    borderRadius: 15,
    alignSelf: "center",
    alignItems: "center",
    justifyContent: "center",
  },
  line: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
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
