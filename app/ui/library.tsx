// The workout library: rides, runs, strength and mobility sessions, and every exercise. As the website's lists
// (src/watts/workouts/workoutpages.tsx, gympages.tsx): search, length and type filter what's already here.
import { useRouter } from "expo-router";
import { memo, type ReactNode, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  type FlatListInstance,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import Svg, { Path, Rect } from "react-native-svg";
import type { KitData, LibraryData, LibraryItem, Send } from "../../src/watts/phone/apptypes";
import { AREAS, EXERCISES, type Kit, MUSCLE, needsText } from "../../src/watts/strength/exercises";
import { MOVES } from "../../src/watts/figure/poses";
import { dayName } from "../lib/days";
import { useGo } from "../lib/go";
import { type Sport, useLibrary } from "../lib/library";
import { pref, setPref, type View as Layout } from "../lib/prefs";
import { UNDER_BAR } from "../lib/bar";
import { useTheme, zone } from "../theme";
import { Choice } from "./choice";
import { Picture } from "./exercise";
import { Graph } from "./graph";
import { KitPick } from "./kit";
import { Chevron, Flash, PAD, T } from "./parts";
import { Options, Sheet } from "./select";
import { Frame, Scrolls } from "./tabbed";
import { Trouble, Wait } from "./workout";

const SPORTS = [
  ["ride", "Cycling"],
  ["run", "Running"],
  ["strength", "Strength"],
  ["mobility", "Mobility"],
] as const;
const COLUMNS: Record<Layout, number> = { list: 1, grid: 2, dense: 3 };
/** Lower case, "×" as "x", accents and other signs dropped (fold in workoutpages.tsx). */
const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/×/g, "x")
    .replace(/[^a-z0-9%.\- ]+/g, " ");
const muscles = (id: string) => MOVES[id].m.map((m) => MUSCLE[m]).join(", ");

/** day: a workout is being picked for it. type: picked from the start. tab: it's one of the tabs. */
export function Library({
  start = "ride",
  day = "",
  type = "",
  tab = false,
}: {
  start?: Sport;
  day?: string;
  type?: string;
  tab?: boolean;
}) {
  const [sport, setSport] = useState<Sport>(start),
    [layout, setLayout] = useState<Layout>(() => pref("view") || "list");
  const pick = (v: Layout) => {
    setLayout(v);
    setPref("view", v);
  };
  return (
    <List
      key={sport}
      asTab={tab}
      sport={sport}
      onSport={setSport}
      layout={layout}
      onLayout={pick}
      day={day}
      type={sport === start ? type : ""}
    />
  );
}

type Card = LibraryItem & { picture?: true };
type Row = "types" | "bar" | "none" | (Card | "build")[];
interface Shown {
  unit: string;
  note: string;
  search: string;
  types: LibraryData["types"];
  list: Card[];
  order?: string[];
}

/** The exercises are the app's own, so they're here without a connection too. */
function exercisesFor(kind: "strength" | "mobility", kit?: KitData): Shown {
  const has = new Set(kit?.options.filter((o) => o.on).map((o) => o.id));
  return {
    unit: kind === "mobility" ? "move" : "exercise",
    note: "working muscles in red",
    search: kind === "mobility" ? "Search moves" : "Search exercises",
    types: AREAS[kind].map(([id, name]) => ({ id, name })),
    list: EXERCISES.filter((x) => x.mob === (kind === "mobility")).map((x) => ({
      id: x.id,
      name: x.n,
      text: muscles(x.id),
      more: "",
      in: [x.area],
      length: "",
      open: "/workouts/exercise/" + x.id,
      picture: true,
      ...(x.kit.length && !x.kit.every((k: Kit) => has.has(k)) ? { needs: needsText(x).toLowerCase() } : {}),
      find: fold([x.n, ...x.aka, AREAS[kind].find((a) => a[0] === x.area)![1], needsText(x), muscles(x.id)].join(" ")),
    })),
  };
}

function List({
  asTab,
  sport,
  onSport,
  layout,
  onLayout,
  day,
  type: first,
}: {
  asTab: boolean;
  sport: Sport;
  onSport: (s: Sport) => void;
  layout: Layout;
  onLayout: (v: Layout) => void;
  day: string;
  type: string;
}) {
  const t = useTheme(),
    go = useGo(),
    router = useRouter(),
    { data, busy, trouble, clear, load, send } = useLibrary(sport);
  const gym = sport === "strength" || sport === "mobility",
    d = data?.state === "plan" ? data : null;
  const [moves, setMoves] = useState(false),
    [search, setSearch] = useState(""),
    [type, setType] = useState(first),
    [length, setLength] = useState(""),
    [sheet, setSheet] = useState<"" | "length" | "kit">(""),
    [pulled, setPulled] = useState(false);
  const exercises = useMemo(() => (gym ? exercisesFor(sport, d?.kit) : null), [gym, sport, d?.kit]),
    of: Shown | null = moves ? exercises : d;

  const found = useMemo(() => {
    if (!of) return [];
    const words = fold(search).split(/\s+/).filter(Boolean);
    const list = of.list.filter(
      (x) =>
        (!type || x.in.includes(type)) &&
        (moves || !length || x.length === length) &&
        words.every((w) => x.find.includes(w)),
    );
    // One type goes from easy to hard.
    if (!type || !of.order) return list;
    const at = new Map(of.order.map((id, i) => [id, i]));
    return list.sort((a, b) => at.get(a.id)! - at.get(b.id)!);
  }, [of, moves, search, type, length]);

  // With the types stuck to the top, another pick starts right below them; else the list stays where it is.
  const list = useRef<FlatListInstance>(null),
    y = useRef(0),
    head = useRef(0);
  const filter = (set: () => void) => {
    set();
    if (y.current > head.current) list.current?.scrollToOffset({ offset: head.current, animated: false });
  };
  const pull = async () => {
    setPulled(true);
    await load();
    setPulled(false);
  };

  const columns = COLUMNS[layout],
    picked = of?.types.find((x) => x.id === type),
    long = d?.lengths.find((l) => l.id === length);
  const build = d?.build && !moves && !type && !length ? d.build : null;
  const cards: (Card | "build")[] = [...(build ? ["build" as const] : []), ...found];
  const rows = Array.from({ length: Math.ceil(cards.length / columns) }, (_, i) =>
    cards.slice(i * columns, (i + 1) * columns),
  );
  const forDay = day ? `?for=${day}` : "",
    gap = { list: 12, grid: 10, dense: 8 }[layout];

  const tab = (on: boolean, name: string, n: number | undefined, press: () => void) => (
    <Pressable
      onPress={press}
      hitSlop={8}
      accessibilityRole="tab"
      accessibilityState={{ selected: on }}
      style={{
        paddingTop: 4,
        paddingBottom: 6,
        borderBottomWidth: 2,
        borderBottomColor: on ? t.accent : "transparent",
      }}
    >
      <T kind="strong" color={on ? t.ink : t.muted}>
        {name}
        {n ? (
          <T kind="small" style={{ fontWeight: "500" }}>
            {" "}
            {n}
          </T>
        ) : null}
      </T>
    </Pressable>
  );
  const switchTo = (on: boolean) => {
    if (on !== moves) {
      setMoves(on);
      setType("");
    }
  };

  const top = (
    <View
      style={{ paddingHorizontal: PAD, paddingTop: asTab ? 20 : 8 }}
      onLayout={(e) => void (head.current = e.nativeEvent.layout.height)}
    >
      <T kind="title" accessibilityRole="header" style={{ marginBottom: 12 }}>
        Workouts
      </T>
      <Choice wide value={sport} onPick={onSport} options={SPORTS} signs={SPORTS.map((s) => s[0])} />
      <View style={{ height: 14 }} />
      {gym ? (
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
          <View style={{ flexDirection: "row", gap: 20 }}>
            {tab(!moves, "Sessions", d?.list.length, () => switchTo(false))}
            {tab(moves, sport === "mobility" ? "Moves" : "Exercises", exercises!.list.length, () => switchTo(true))}
          </View>
          {d?.kit ? (
            <Pressable
              onPress={() => setSheet("kit")}
              hitSlop={10}
              accessibilityRole="button"
              style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
            >
              <T kind="small" style={{ fontSize: 14, fontWeight: "600" }}>
                Equipment
              </T>
              <Chevron color={t.muted} />
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {d?.notice ? (
        <View style={{ marginBottom: 14 }}>
          <Flash button={d.notice.button} onPress={() => go(d.notice!.open)}>
            {d.notice.text}
          </Flash>
        </View>
      ) : null}
      {day ? (
        <View style={{ marginBottom: 14 }}>
          <Flash>{`Pick a ${gym ? "session" : "workout"} for ${dayName(day)}.`}</Flash>
        </View>
      ) : null}
      <View style={{ flexDirection: "row", gap: 8 }}>
        <View style={[styles.search, { borderColor: t.line, backgroundColor: t.card }]}>
          <Svg width={16} height={16} viewBox="0 0 24 24" style={{ flexShrink: 0 }}>
            <Path
              d="M11 4a7 7 0 1 1 0 14 7 7 0 0 1 0-14zM16.5 16.5L20 20"
              fill="none"
              stroke={t.muted}
              strokeWidth={2.2}
              strokeLinecap="round"
            />
          </Svg>
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder={of?.search || "Search"}
            placeholderTextColor={t.muted}
            clearButtonMode="while-editing"
            autoCorrect={false}
            returnKeyType="search"
            accessibilityLabel={of?.search || "Search"}
            style={{ flex: 1, minWidth: 0, height: 42, padding: 0, fontSize: 16, color: t.ink }}
          />
        </View>
        {d && !moves ? (
          <Pressable
            onPress={() => setSheet("length")}
            accessibilityRole="button"
            accessibilityLabel={`Length: ${long?.name || "any"}`}
            style={({ pressed }) => [
              styles.length,
              { borderColor: long ? t.ink : t.line, backgroundColor: t.card, opacity: pressed ? 0.6 : 1 },
            ]}
          >
            <T kind="small" color={long ? t.ink : t.muted} style={{ fontSize: 14, fontWeight: "600" }}>
              {long?.short || "Length"}
            </T>
            <Chevron color={long ? t.ink : t.muted} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
  const types = (
    <View style={{ backgroundColor: t.bg }}>
      <ScrollView
        key={String(moves)}
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ gap: 6, paddingHorizontal: PAD, paddingTop: 10, paddingBottom: 8 }}
      >
        {[{ id: "", name: "All", zone: undefined }, ...(of?.types || [])].map((x) => {
          const on = x.id === type;
          return (
            <Pressable
              key={x.id}
              onPress={() => filter(() => setType(x.id))}
              hitSlop={{ top: 6, bottom: 6 }}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              style={[styles.type, { borderColor: on ? t.ink : t.line, backgroundColor: on ? t.ink : t.card }]}
            >
              {x.zone ? (
                <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: zone(t, x.zone) }} />
              ) : null}
              <T kind="small" color={on ? t.bg : t.muted} maxFontSizeMultiplier={1.3} style={{ fontWeight: "600" }}>
                {x.name}
              </T>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
  const bar = of ? (
    <View style={{ paddingHorizontal: PAD, paddingTop: 4, paddingBottom: 12 }}>
      {picked?.about ? (
        <T kind="note" style={{ marginBottom: 10 }}>
          {picked.about}
        </T>
      ) : null}
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <T kind="small" style={{ flex: 1 }} accessibilityLiveRegion="polite">
          {found.length} {of.unit}
          {found.length === 1 ? "" : "s"} · {picked?.note || of.note}
        </T>
        <Layouts on={layout} onPick={onLayout} />
      </View>
    </View>
  ) : (
    <View />
  );

  // The rows after the top: the types (they stick), the count, then the cards.
  const all: Row[] = of ? ["types", "bar", ...(found.length ? [] : ["none" as const]), ...rows] : [];
  const nothing = () => {
    const there = moves
      ? ""
      : gym &&
          exercises!.list.some((x) =>
            fold(search)
              .split(/\s+/)
              .filter(Boolean)
              .every((w) => x.find.includes(w)),
          ) &&
          search.trim()
        ? ` It's under ${sport === "mobility" ? "Moves" : "Exercises"}.`
        : "";
    return (
      <T kind="note" style={{ paddingHorizontal: PAD, paddingBottom: 12 }}>
        {search.trim() ? `Nothing matches “${search.trim()}”.${there}` : "Nothing matches. Try another filter."}
      </T>
    );
  };
  return (
    <Frame tab={asTab}>
      <Trouble text={trouble} onClose={clear} />
      <Scrolls tab={asTab}>
        <FlatList
          ref={list}
          data={all as Row[]}
          extraData={[type, layout, t, of]}
          keyExtractor={(x, i) => (typeof x === "string" ? x : `${layout}${i}`)}
          stickyHeaderIndices={of ? [1] : undefined}
          removeClippedSubviews={false} // else Android crashes when the list arrives: the types become sticky, and it loses count of what's inside
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          initialNumToRender={8}
          windowSize={7}
          scrollEventThrottle={64}
          onScroll={(e) => {
            y.current = e.nativeEvent.contentOffset.y;
          }}
          contentContainerStyle={{ paddingBottom: asTab ? UNDER_BAR : 60 }}
          refreshControl={<RefreshControl refreshing={pulled} onRefresh={pull} tintColor={t.muted} />}
          ListHeaderComponent={top}
          ListEmptyComponent={
            data && data.state !== "plan" ? (
              <View style={{ padding: PAD }}>
                <T kind="note">{data.text}</T>
              </View>
            ) : busy ? (
              <ActivityIndicator style={{ marginTop: 80 }} color={t.muted} />
            ) : (
              <Wait title="No answer" text="Pull down to try again." />
            )
          }
          renderItem={({ item: x }) =>
            x === "types" ? (
              types
            ) : x === "bar" ? (
              bar
            ) : x === "none" ? (
              nothing()
            ) : typeof x === "string" ? null : (
              <View style={{ flexDirection: "row", gap, paddingHorizontal: PAD, paddingBottom: gap }}>
                {x.map((c: Card | "build") =>
                  c === "build" ? (
                    <Build key="build" of={build!} layout={layout} onPress={() => go(build!.open)} />
                  ) : (
                    <WorkoutCard
                      key={c.id}
                      of={c}
                      layout={layout}
                      onOpen={() =>
                        c.picture
                          ? router.push({ pathname: "/exercise/[id]", params: { id: c.id } })
                          : go(c.open + forDay)
                      }
                    />
                  ),
                )}
                {x.length < columns
                  ? Array.from({ length: columns - x.length }, (_, i) => (
                      <View key={i} style={[styles.card, SIZE[layout].pad, { borderColor: "transparent" }]} />
                    ))
                  : null}
              </View>
            )
          }
        />
      </Scrolls>
      {d ? (
        <>
          <Sheet title="Length" open={sheet === "length"} onClose={() => setSheet("")}>
            <Options
              options={["Any length", ...d.lengths.map((l) => l.name)]}
              at={d.lengths.findIndex((l) => l.id === length) + 1}
              onPick={(i) => {
                setSheet("");
                filter(() => setLength(d.lengths[i - 1]?.id || ""));
              }}
            />
          </Sheet>
          {d.kit ? (
            <Sheet title="Equipment" open={sheet === "kit"} onClose={() => setSheet("")}>
              <KitPick
                of={d.kit}
                busy={busy}
                onSave={async (s: Send) => {
                  await send(s);
                  setSheet("");
                }}
              />
            </Sheet>
          ) : null}
        </>
      ) : null}
    </Frame>
  );
}

const SIZE: Record<
  Layout,
  { pad: object; name: object; meta: object; graph: number; stills: number; still: number; exercise: number }
> = {
  list: {
    pad: { padding: 14, paddingBottom: 10, borderRadius: 14 },
    name: { fontSize: 15, lineHeight: 22 },
    meta: { fontSize: 13, lineHeight: 20, marginBottom: 10 },
    graph: 56,
    stills: 4,
    still: 84,
    exercise: 84,
  },
  grid: {
    pad: { padding: 12, paddingBottom: 10, borderRadius: 12 },
    name: { fontSize: 14, lineHeight: 17.5 },
    meta: { fontSize: 12, lineHeight: 18, marginBottom: 8 },
    graph: 44,
    stills: 2,
    still: 72,
    exercise: 124,
  },
  dense: {
    pad: { padding: 9, paddingBottom: 8, borderRadius: 10 },
    name: { fontSize: 12.5, lineHeight: 15.6, minHeight: 31.2 },
    meta: { fontSize: 11, lineHeight: 16.5, marginBottom: 6 },
    graph: 34,
    stills: 1,
    still: 72,
    exercise: 88,
  },
};
const WorkoutCard = memo(
  function WorkoutCard({ of: x, layout, onOpen }: { of: Card; layout: Layout; onOpen: () => void }) {
    const t = useTheme(),
      s = SIZE[layout],
      dense = layout === "dense",
      more = dense ? "" : x.more;
    const meta = (
      <T kind="small" style={[s.meta, x.picture && { marginBottom: 0 }]}>
        {x.text}
        {more ? ` · ${more}` : ""}
        {x.needs ? (
          <T kind="small" color={t.ink} style={[s.meta, { marginBottom: 0 }]}>
            {dense ? "\n" : " · "}needs {x.needs}
          </T>
        ) : null}
      </T>
    );
    const name = (
      <T kind="strong" numberOfLines={dense ? 2 : undefined} style={[s.name, { fontWeight: "700" }]}>
        {x.name}
      </T>
    );
    const box = ({ pressed }: { pressed: boolean }) => [
      styles.card,
      s.pad,
      { borderColor: t.line, backgroundColor: t.card, opacity: pressed ? 0.6 : 1 },
    ];
    if (x.picture && layout === "list")
      return (
        <Pressable
          onPress={onOpen}
          accessibilityRole="link"
          style={(p) => [
            box(p),
            { flexDirection: "row", alignItems: "center", gap: 14, padding: 8, paddingRight: 14, paddingBottom: 8 },
          ]}
        >
          <View style={{ width: 96 }}>
            <Picture id={x.id} height={84} />
          </View>
          <View style={{ flex: 1 }}>
            {name}
            {meta}
          </View>
        </Pressable>
      );
    return (
      <Pressable onPress={onOpen} accessibilityRole="link" style={box}>
        {x.picture ? (
          <View style={{ marginBottom: 8 }}>
            <Picture id={x.id} height={s.exercise} />
          </View>
        ) : null}
        {name}
        {x.picture && dense ? null : meta}
        {x.blocks ? (
          <View style={{ marginTop: "auto", borderRadius: dense ? 4 : 6, overflow: "hidden", backgroundColor: t.soft }}>
            <Blocks of={x.blocks} height={s.graph} />
          </View>
        ) : null}
        {x.stills?.length ? (
          <View style={{ marginTop: "auto", flexDirection: "row", gap: 4 }}>
            {x.stills.slice(0, s.stills).map((id) => (
              <View key={id} style={{ flex: 1 }}>
                <Picture id={id} height={s.still} />
              </View>
            ))}
          </View>
        ) : null}
      </Pressable>
    );
  },
  (a, b) => a.of === b.of && a.layout === b.layout,
);
const Blocks = ({ of, height }: { of: NonNullable<LibraryItem["blocks"]>; height: number }) => (
  <Graph
    small
    height={height}
    label=""
    g={{ blocks: of.map(([x1, y0, y1, z], i) => ({ x0: i ? of[i - 1][0] : 0, x1, y0, y1, zone: z })) }}
  />
);

function Build({
  of,
  layout,
  onPress,
}: {
  of: NonNullable<LibraryData["build"]>;
  layout: Layout;
  onPress: () => void;
}) {
  const t = useTheme(),
    dense = layout === "dense";
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="link"
      accessibilityHint="Opens the website"
      style={({ pressed }) => [
        styles.card,
        SIZE[layout].pad,
        {
          borderColor: t.line,
          backgroundColor: t.card,
          opacity: pressed ? 0.6 : 1,
          alignItems: "center",
          gap: dense ? 8 : 14,
          justifyContent: dense ? "center" : "flex-start",
          flexDirection: dense ? "column" : "row",
        },
      ]}
    >
      <View
        style={{
          width: 40,
          height: 40,
          borderRadius: 20,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: t.soft,
        }}
      >
        <T color={t.accent} style={{ fontSize: 22, lineHeight: 28 }}>
          +
        </T>
      </View>
      <View style={dense ? null : { flex: 1 }}>
        <T
          kind="strong"
          style={[dense && { fontSize: 12.5, lineHeight: 16, textAlign: "center" }, { fontWeight: "700" }]}
        >
          {of.title}
        </T>
        {dense ? null : <T kind="small">{of.text}</T>}
      </View>
    </Pressable>
  );
}

const ICONS: [Layout, string, ReactNode][] = [
  [
    "list",
    "List",
    [
      [4, 4.5, 16, 6],
      [4, 13.5, 16, 6],
    ],
  ],
  [
    "grid",
    "Grid",
    [
      [4, 4, 7, 7],
      [13, 4, 7, 7],
      [4, 13, 7, 7],
      [13, 13, 7, 7],
    ],
  ],
  ["dense", "Small grid", [4, 10, 16].flatMap((y) => [4, 10, 16].map((x) => [x, y, 4.4, 4.4]))],
].map(([id, name, boxes]) => [
  id as Layout,
  name as string,
  (boxes as number[][]).map(([x, y, w, h], i) => <Rect key={i} x={x} y={y} width={w} height={h} rx={1.5} />),
]);
/** One, two or three beside each other. */
function Layouts({ on, onPick }: { on: Layout; onPick: (v: Layout) => void }) {
  const t = useTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        gap: 2,
        padding: 2,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: t.line,
        backgroundColor: t.card,
      }}
    >
      {ICONS.map(([id, name, boxes]) => (
        <Pressable
          key={id}
          onPress={() => onPick(id)}
          hitSlop={{ top: 8, bottom: 8 }}
          accessibilityRole="button"
          accessibilityLabel={name}
          accessibilityState={{ selected: on === id }}
          style={{
            width: 32,
            height: 28,
            borderRadius: 999,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: on === id ? t.ink : "transparent",
          }}
        >
          <Svg width={16} height={16} viewBox="0 0 24 24" fill={on === id ? t.bg : t.muted}>
            {boxes}
          </Svg>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  search: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    height: 44,
    paddingLeft: 12,
    paddingRight: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
  length: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    height: 44,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
  },
  type: {
    minHeight: 34,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
  },
  card: { flex: 1, minWidth: 0, borderWidth: 1 },
});
