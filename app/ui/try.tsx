// What a lesson holds (LearnPart in src/watts/phone/apptypes.ts): sentences, something to try, questions; in the sizes of the
// website's Learn page (styles/components/learn.css).
import { type ReactNode, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Svg, { Circle, Line as Rule, Path } from "react-native-svg";
import type { LearnPart, LearnZone } from "../../src/watts/phone/apptypes";
import { goodWeek, hours, pace, ranges, restWeek, tss, type Verdict } from "../lib/learn";
import { useTheme, zone } from "../theme";
import { Line } from "./option";
import { Button, T } from "./parts";
import { Quiz } from "./quiz";
import { Slide } from "./slide";
import { useWidth } from "./width";

type Of<K extends LearnPart["kind"]> = { p: Extract<LearnPart, { kind: K }> };
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
  INK = "#17191a";
const NUM = { fontVariant: ["tabular-nums" as const] };

export const Lines = ({ of }: { of: LearnPart[] }) => (
  <View>
    {of.map((p, i) => (
      <View
        key={i}
        style={{
          marginTop: !i
            ? 0
            : p.kind === "quiz"
              ? of[i - 1].kind === "text"
                ? 14
                : 24
              : p.kind === "text" && of[i - 1].kind === "text"
                ? 10
                : 16,
        }}
      >
        <One p={p} />
      </View>
    ))}
  </View>
);
function One({ p }: { p: LearnPart }) {
  switch (p.kind) {
    case "text":
      return (
        <T kind="text">
          <Line of={p} />
        </T>
      );
    case "quiz":
      return <Quiz of={p} />;
    case "talk":
      return <Talk p={p} />;
    case "wellness":
      return <Wellness p={p} />;
    case "zones":
      return <Zones p={p} />;
    case "test":
      return <Test p={p} />;
    case "threshold":
      return <Threshold p={p} />;
    case "tss":
      return <Load p={p} />;
    case "rest":
      return <Rest p={p} />;
    case "ride":
      return <Ride p={p} />;
    case "week":
      return <Week p={p} />;
    case "guess":
      return <Guess p={p} />;
    default:
      return null; // from a newer server
  }
}

/** tag: over its title. */
function Box({ tag = "Try it", title, children }: { tag?: string; title?: string; children: ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ padding: 16, borderRadius: 14, borderWidth: 1, borderColor: t.line, backgroundColor: t.card }}>
      <T kind="small" color={t.accent} style={{ fontWeight: "600" }}>
        {tag}
      </T>
      {title ? (
        <T kind="text" style={{ fontWeight: "600", marginBottom: 14 }}>
          {title}
        </T>
      ) : null}
      {children}
    </View>
  );
}
const Note = ({ children, style }: { children: ReactNode; style?: object }) => (
  <T kind="note" style={[{ fontSize: 14, lineHeight: 21 }, style]}>
    {children}
  </T>
);
/** What it comes to. low: at least this high, so nothing below it jumps. */
function Out({
  tone = "",
  name,
  text,
  low = 48,
}: Partial<Pick<Verdict, "tone">> & { name: string; text: string; low?: number }) {
  const t = useTheme();
  return (
    <T kind="text" style={{ minHeight: low }} accessibilityLiveRegion="polite">
      {name ? (
        <T
          kind="text"
          color={tone === "ok" ? t.accent : tone === "no" ? t.zones[4] : t.ink}
          style={{ fontWeight: "700" }}
        >
          {name}{" "}
        </T>
      ) : null}
      {text}
    </T>
  );
}
const Ends = ({ of }: { of: string[] }) => (
  <View accessible={false} style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
    {of.map((x) => (
      <T key={x} kind="small">
        {x}
      </T>
    ))}
  </View>
);
/** One of a few, across the box. */
function Pick({
  label,
  names,
  at,
  onPick,
}: {
  label: string;
  names: string[];
  at: number;
  onPick: (i: number) => void;
}) {
  const t = useTheme();
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={{ flexDirection: "row", gap: 4, padding: 4, borderRadius: 12, backgroundColor: t.soft }}
    >
      {names.map((n, i) => (
        <Pressable
          key={n}
          onPress={() => onPick(i)}
          accessibilityRole="radio"
          accessibilityState={{ checked: i === at }}
          style={{
            flex: 1,
            minHeight: 39,
            paddingHorizontal: 4,
            borderRadius: 9,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: i === at ? t.accent : undefined,
          }}
        >
          <T
            kind="small"
            color={i === at ? t.accentInk : t.ink}
            maxFontSizeMultiplier={1.2}
            style={{ fontSize: 14, fontWeight: "600", textAlign: "center" }}
          >
            {n}
          </T>
        </Pressable>
      ))}
    </View>
  );
}
const Big = ({ name, value, unit }: { name: string; value: string; unit: string }) => (
  <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 12 }}>
    <T kind="text" style={[{ flexShrink: 1 }, NUM]}>
      {name}
    </T>
    <T kind="text" style={[{ fontSize: 24, lineHeight: 31, fontWeight: "700" }, NUM]}>
      {value}
      {unit}
    </T>
  </View>
);
/** The zones as bars to tap. on: the ones in full colour; miss: tapped, and wrong. */
function Bars({
  zones,
  on,
  miss,
  onPick,
}: {
  zones: LearnZone[];
  on: number | null;
  miss?: number | null;
  onPick: (i: number) => void;
}) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", gap: 6, height: 120, marginBottom: 14 }}>
      {zones.map((z, i) => (
        <Pressable
          key={i}
          onPress={() => onPick(i)}
          accessibilityRole="button"
          accessibilityLabel={`Zone ${i + 1}, ${z.name}`}
          accessibilityState={{ selected: on === i }}
          style={{ flex: 1, justifyContent: "flex-end" }}
        >
          <View
            style={{
              height: `${Math.round(34 + (66 * i) / (zones.length - 1))}%`,
              borderRadius: 8,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: on === i ? zone(t, z.c) : zone(t, z.c) + "61",
              borderWidth: miss === i ? 2 : 0,
              borderColor: t.zones[4],
            }}
          >
            <T
              kind="small"
              color={on === i ? INK : t.ink}
              maxFontSizeMultiplier={1.2}
              style={{ fontSize: 14, fontWeight: "700" }}
            >
              Z{i + 1}
            </T>
          </View>
        </Pressable>
      ))}
    </View>
  );
}

function Talk({ p }: Of<"talk">) {
  const [at, setAt] = useState(p.at),
    s = p.steps[at];
  return (
    <Box title={p.title}>
      <Bubble>{s.say}</Bubble>
      <Out tone={p.label ? "" : s.ok ? "ok" : "no"} name={s.name} text={s.text} />
      <Slide
        label={p.label ?? "Effort"}
        text={s.name}
        value={at}
        min={0}
        max={p.steps.length - 1}
        bands={!p.label}
        onPick={setAt}
      />
      <Ends of={[p.steps[0].name, p.steps.at(-1)!.name]} />
    </Box>
  );
}
function Bubble({ children }: { children: string }) {
  const t = useTheme();
  return (
    <View
      style={{
        minHeight: 76,
        justifyContent: "center",
        marginBottom: 12,
        paddingVertical: 12,
        paddingHorizontal: 14,
        borderRadius: 16,
        borderBottomLeftRadius: 4,
        backgroundColor: t.soft,
      }}
    >
      <T kind="text" accessibilityLiveRegion="polite">
        {children}
      </T>
    </View>
  );
}

function Zones({ p }: Of<"zones">) {
  const [tab, setTab] = useState(0);
  return (
    <Box title={p.title}>
      <View style={{ gap: 14 }}>
        {p.tabs.length > 1 ? (
          <Pick label="Zones for" names={p.tabs.map((x) => x.name)} at={tab} onPick={setTab} />
        ) : null}
        <ZoneTab key={tab} of={p.tabs[tab]} />
      </View>
    </Box>
  );
}
function ZoneTab({ of }: { of: Extract<LearnPart, { kind: "zones" }>["tabs"][number] }) {
  const [set, setSet] = useState(of.at),
    [k, setK] = useState(1),
    { zones } = of.sets[set],
    z = zones[Math.min(k, zones.length - 1)];
  return (
    <View>
      {of.sets.length > 1 ? (
        <View style={{ marginBottom: 10 }}>
          <Pick
            label="How many zones"
            names={of.sets.map((x) => x.name)}
            at={set}
            onPick={(i) => {
              setSet(i);
              setK(1);
            }}
          />
        </View>
      ) : null}
      <Bars zones={zones} on={k} onPick={setK} />
      <View style={{ minHeight: 94 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}>
          <T kind="text" style={{ fontWeight: "700", flexShrink: 1 }}>
            {z.name}
          </T>
          {z.range ? (
            <T kind="text" style={NUM}>
              {z.range}
            </T>
          ) : null}
        </View>
        <T kind="text">{z.feel}</T>
        <Note>{z.trains}</Note>
      </View>
      {of.notes.map((n) => (
        <Note key={n.text} style={{ marginTop: 6 }}>
          <Line of={n} />
        </Note>
      ))}
    </View>
  );
}

function Test({ p }: Of<"test">) {
  const t = useTheme(),
    [at, setAt] = useState(0),
    secs = (k: number) => p.parts[k].bars.reduce((a, b) => a + b.secs, 0);
  return (
    <Box title={p.title}>
      <View style={{ flexDirection: "row", gap: 4, height: 110, marginBottom: 14 }}>
        {p.parts.map((x, k) => (
          <Pressable
            key={x.name}
            onPress={() => setAt(k)}
            accessibilityRole="button"
            accessibilityLabel={x.name}
            accessibilityState={{ selected: k === at }}
            style={{ flexGrow: secs(k), flexBasis: 0, flexDirection: "row", alignItems: "flex-end", gap: 1 }}
          >
            {x.bars.map((b, i) => (
              <View
                key={i}
                style={{
                  flexGrow: b.secs,
                  flexBasis: 0,
                  height: `${b.high}%`,
                  borderTopLeftRadius: 3,
                  borderTopRightRadius: 3,
                  backgroundColor: k === at ? t.accent : t.muted + "59",
                }}
              />
            ))}
          </Pressable>
        ))}
      </View>
      <Out name={p.parts[at].name} text={p.parts[at].text} low={72} />
      <View style={{ alignItems: "flex-start", marginTop: 8 }}>
        <Button
          label={at === p.parts.length - 1 ? "From the start" : "Next part"}
          onPress={() => setAt((at + 1) % p.parts.length)}
        />
      </View>
    </Box>
  );
}

function Threshold({ p }: Of<"threshold">) {
  const t = useTheme(),
    [n, setN] = useState(p.now),
    slow = p.by === "pace",
    show = slow ? pace(n) : String(n),
    flip = (x: number) => (slow ? p.min + p.max - x : x);
  return (
    <Box title={p.title}>
      <Big name={p.name} value={show} unit={p.unit} />
      <Slide
        label={p.name}
        text={show + p.unit}
        value={flip(n)}
        min={p.min}
        max={p.max}
        onPick={(x) => setN(flip(x))}
      />
      <View style={{ marginTop: 4, marginBottom: 12 }}>
        {ranges(p, n).map((r, i) => (
          <View key={i} accessible style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 5 }}>
            <View
              style={{
                width: 36,
                height: 26,
                borderRadius: 8,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: zone(t, p.colours[i]),
              }}
            >
              <T kind="small" color={INK} maxFontSizeMultiplier={1.2} style={{ fontWeight: "700" }}>
                Z{i + 1}
              </T>
            </View>
            <T kind="text" style={NUM}>
              {r}
              {p.unit}
            </T>
          </View>
        ))}
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 24 }}>
        <Note style={{ flex: 1 }}>{p.note}</Note>
        {n === p.now ? null : (
          <Pressable onPress={() => setN(p.now)} hitSlop={10} accessibilityRole="button">
            <T kind="note" color={t.accent} style={{ fontSize: 14, fontWeight: "500" }}>
              Reset
            </T>
          </Pressable>
        )}
      </View>
    </Box>
  );
}

function Load({ p }: Of<"tss">) {
  const t = useTheme(),
    [mins, setMins] = useState(60),
    [k, setK] = useState(0),
    n = tss(mins, p.of[k]);
  return (
    <Box title={p.title}>
      <Big name={hours(mins)} value={String(n)} unit=" TSS" />
      <View
        accessible={false}
        style={{
          height: 12,
          marginTop: 8,
          marginBottom: 4,
          borderRadius: 6,
          backgroundColor: t.line,
          overflow: "hidden",
        }}
      >
        <View style={{ width: `${Math.min(100, n / 2)}%`, height: 12, backgroundColor: t.accent }} />
        <View style={{ position: "absolute", left: "50%", width: 2, height: 12, backgroundColor: t.card }} />
      </View>
      <Ends of={["0", "100 = an hour all-out", "200"]} />
      <View style={{ marginTop: 16 }}>
        <Pick label="Effort" names={["Easy", "Steady", "Hard"]} at={k} onPick={setK} />
      </View>
      <Slide label="Length" text={hours(mins)} value={mins} min={20} max={120} step={10} onPick={setMins} />
      <Ends of={["20 min", "2 h"]} />
    </Box>
  );
}

function Rest({ p }: Of<"rest">) {
  const t = useTheme(),
    [rest, setRest] = useState(DAYS.map(() => false)),
    [w, box] = useWidth(),
    r = restWeek(rest),
    c = r.tone === "no" ? t.zones[4] : t.accent;
  const at = r.line.map((v, i) => [
      Math.round((i * 272) / 7) + 2,
      Math.round(48 - Math.max(-7, Math.min(4, v)) * (v < 0 ? 6 : 10)),
    ]),
    [x, y] = at[7];
  return (
    <Box title={p.title}>
      <View {...box}>
        {w ? (
          <Svg width={w} height={(w * 96) / 280} viewBox="0 0 280 96">
            <Rule x1={0} x2={280} y1={48} y2={48} stroke={t.line} strokeWidth={1.5} />
            <Path
              d={"M" + at.map((q) => q.join(" ")).join("L")}
              fill="none"
              stroke={c}
              strokeWidth={3}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            <Circle cx={x} cy={y} r={4.5} fill={c} />
          </Svg>
        ) : null}
      </View>
      <View style={{ flexDirection: "row", gap: 4, marginTop: 8, marginBottom: 14 }}>
        {DAYS.map((d, i) => (
          <Pressable
            key={d}
            onPress={() => setRest(rest.map((x, k) => (k === i ? !x : x)))}
            accessibilityRole="button"
            accessibilityLabel={`${d}: ${rest[i] ? "rest" : "hard"}`}
            style={{
              flex: 1,
              alignItems: "center",
              gap: 4,
              paddingVertical: 6,
              borderRadius: 10,
              backgroundColor: t.soft,
            }}
          >
            <View style={{ height: 40, justifyContent: "flex-end" }}>
              <View
                style={{
                  width: 14,
                  height: rest[i] ? 6 : 36,
                  borderRadius: 4,
                  backgroundColor: zone(t, rest[i] ? 1 : 5),
                }}
              />
            </View>
            <T kind="small" maxFontSizeMultiplier={1.2} color={t.ink} style={{ fontWeight: "600" }}>
              {d[0]}
            </T>
          </Pressable>
        ))}
      </View>
      <Out {...r} />
      <Note style={{ marginTop: 8 }}>{p.note}</Note>
    </Box>
  );
}

function Ride({ p }: Of<"ride">) {
  const t = useTheme(),
    [w, box] = useWidth(),
    H = 128,
    y = (v: number) => (1 - v) * H,
    line = p.line.map((v, i) => `${((i / (p.line.length - 1)) * w).toFixed(1)} ${y(v).toFixed(1)}`).join("L");
  return (
    <Box tag={p.tag} title={p.title}>
      <View
        {...box}
        accessible
        accessibilityRole="image"
        accessibilityLabel={p.label}
        style={{ height: 150, paddingTop: 22, marginBottom: 6 }}
      >
        {p.parts.map((x, i) => (
          <View
            key={i}
            style={{
              position: "absolute",
              top: 0,
              bottom: 0,
              left: `${x.x * 100}%`,
              width: `${x.wide * 100}%`,
              minWidth: 18,
              borderRadius: 6,
              backgroundColor: t.ink + "1c",
              alignItems: "center",
            }}
          >
            <T kind="small" color={t.ink} maxFontSizeMultiplier={1.2} style={{ fontWeight: "700", lineHeight: 22 }}>
              {"ABC"[i]}
            </T>
          </View>
        ))}
        {w ? (
          <Svg width={w} height={H}>
            <Path d={`M0 ${H}L${line}L${w} ${H}Z`} fill={t.accent} fillOpacity={0.16} />
            <Path d={`M${line}`} fill="none" stroke={t.accent} strokeWidth={1.6} strokeLinejoin="round" />
            <Rule x1={0} x2={w} y1={y(p.dash)} y2={y(p.dash)} stroke={t.muted} strokeDasharray="4 4" />
          </Svg>
        ) : null}
      </View>
      <Ends of={p.foot} />
    </Box>
  );
}

function Week({ p }: Of<"week">) {
  const t = useTheme(),
    [days, setDays] = useState(p.start),
    [w, box] = useWidth(),
    r = goodWeek(days, p.tss, p.fit),
    hard = t.zones[4],
    WORD = ["rest", "easy", "hard"],
    HIGH = ["8%", "50%", "100%"] as const,
    C = [t.line, zone(t, 2), hard];
  const path = (l: number[]) =>
    "M" +
    l
      .map(
        (v, i) =>
          `${Math.round((i * 276) / 7 + 2)} ${(69 - ((Math.max(12, Math.min(62, v)) - 12) / 50) * 66).toFixed(1)}`,
      )
      .join("L");
  const Stat = ({ name, value, c }: { name: string; value: string; c?: string }) => (
    <View accessible style={{ flex: 1 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
        {c ? <View style={{ width: 10, height: 3, borderRadius: 2, backgroundColor: c }} /> : null}
        <T kind="small">{name}</T>
      </View>
      <T kind="text" style={[{ fontWeight: "600" }, NUM]}>
        {value}
      </T>
    </View>
  );
  return (
    <Box title={p.title}>
      <View style={{ flexDirection: "row", gap: 6, marginBottom: 12 }}>
        {DAYS.map((d, i) => (
          <Pressable
            key={d}
            onPress={() => setDays(days.map((x, k) => (k === i ? (x + 2) % 3 : x)))}
            accessibilityRole="button"
            accessibilityLabel={`${d}: ${WORD[days[i]]}`}
            style={{ flex: 1, alignItems: "center", gap: 2 }}
          >
            <View
              style={{
                width: "100%",
                height: 84,
                justifyContent: "flex-end",
                borderRadius: 8,
                backgroundColor: t.soft,
              }}
            >
              <View style={{ height: HIGH[days[i]], borderRadius: 8, backgroundColor: C[days[i]] }} />
            </View>
            <T kind="small" color={t.ink} maxFontSizeMultiplier={1.2} style={{ fontWeight: "600" }}>
              {WORD[days[i]]}
            </T>
            <T kind="small" maxFontSizeMultiplier={1.2} style={{ fontSize: 12, lineHeight: 16 }}>
              {d}
            </T>
          </Pressable>
        ))}
      </View>
      <Out {...r} low={72} />
      <View
        {...box}
        style={{ marginVertical: 6 }}
        accessible
        accessibilityRole="image"
        accessibilityLabel="Fitness and tiredness through the week"
      >
        {w ? (
          <Svg width={w} height={(w * 72) / 280} viewBox="0 0 280 72">
            <Path d={path(r.tired)} fill="none" stroke={hard} strokeWidth={2.5} strokeLinejoin="round" />
            <Path d={path(r.fit)} fill="none" stroke={t.accent} strokeWidth={2.5} strokeLinejoin="round" />
          </Svg>
        ) : null}
      </View>
      <View style={{ flexDirection: "row", gap: 8, marginTop: 8, marginBottom: 10 }}>
        <Stat name="Fitness" value={`${Math.round(r.fit[0])} to ${Math.round(r.fit[7])}`} c={t.accent} />
        <Stat name="Tiredness" value={`${Math.round(r.tired[0])} to ${Math.round(r.tired[7])}`} c={hard} />
        <Stat name="Week's TSS" value={String(Math.round(r.tss))} />
      </View>
      <Note>{p.note}</Note>
    </Box>
  );
}

function Guess({ p }: Of<"guess">) {
  // All of them come by once, in any order, before one comes back.
  const bag = useRef<number[]>([]);
  const next = (last: number) => {
    if (!bag.current.length)
      bag.current = p.clues
        .map((_, i) => i)
        .filter((i) => i !== last)
        .map((i) => [Math.random(), i])
        .sort((a, b) => a[0] - b[0])
        .map((x) => x[1]);
    return bag.current.pop()!;
  };
  const [at, setAt] = useState(() => next(-1)),
    [mine, setMine] = useState<number | null>(null),
    { text, zone: right } = p.clues[at],
    z = p.zones[right];
  return (
    <Box tag={p.title}>
      <Bubble>{text}</Bubble>
      <Bars zones={p.zones} on={mine == null ? null : right} miss={mine !== right ? mine : null} onPick={setMine} />
      {mine == null ? (
        <Out name="" text="Tap the zone it fits." low={72} />
      ) : (
        <Out
          tone={mine === right ? "ok" : "no"}
          name={mine === right ? "Right." : `A bit ${mine < right ? "harder" : "easier"} than that.`}
          text={`It's Z${right + 1}, ${z.name}. ${z.feel}`}
          low={72}
        />
      )}
      <View style={{ alignItems: "flex-start", marginTop: 10 }}>
        <Button
          label="Another one"
          onPress={() => {
            setAt(next(at));
            setMine(null);
          }}
        />
      </View>
    </Box>
  );
}
function Wellness({ p }: Of<"wellness">) {
  const t = useTheme();
  const [mode, setMode] = useState(0),
    [at, setAt] = useState(p.at);
  const scene = p.scenes[mode],
    point = scene.points[at];
  const colors = { accent: t.accent, warm: "#e48a42", ink: t.ink, muted: t.muted };
  return (
    <Box title={p.title}>
      {p.toggles ? (
        <View style={{ flexDirection: "row", gap: 4 }}>
          {p.toggles.map((name, i) => {
            const selected = !!(mode & (1 << i));
            return (
              <Pressable
                key={name}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => setMode((m) => m ^ (1 << i))}
                style={{
                  flex: 1,
                  minHeight: 44,
                  alignItems: "center",
                  justifyContent: "center",
                  borderRadius: 10,
                  backgroundColor: selected ? t.accent : t.soft,
                }}
              >
                <T kind="small" color={selected ? t.accentInk : t.ink}>
                  {name}
                </T>
              </Pressable>
            );
          })}
        </View>
      ) : (
        <Pick label={p.title} names={p.scenes.map((s) => s.name)} at={mode} onPick={setMode} />
      )}
      <View style={{ marginTop: 16, flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" }}>
        <T kind="text" style={[NUM, { fontWeight: "700", fontSize: 24, lineHeight: 31 }]}>
          {point.value}
        </T>
        <T kind="small">{point.detail}</T>
      </View>
      <Note>Example · {scene.legend}</Note>
      <View
        style={{ marginTop: 10, marginBottom: 12, paddingBottom: p.toggles ? 0 : 32, marginLeft: scene.ticks ? 30 : 0 }}
      >
        <View style={{ width: "100%", aspectRatio: 308 / 140 }}>
          {scene.ticks?.map((n, i) => (
            <View
              key={n}
              style={{ position: "absolute", left: -34, width: 30, top: `${(10 + 60 * i) / 1.4}%`, marginTop: -9 }}
            >
              <T kind="small" style={{ textAlign: "right", fontSize: 12 }}>
                {n}
              </T>
            </View>
          ))}
          <Svg width="100%" height="100%" viewBox="0 0 308 140">
            {!p.toggles && <Path d="M0 10H308 M0 70H308 M0 130H308" stroke={t.line} fill="none" />}
            {scene.layers.map((l, i) => (
              <Path
                key={i}
                d={l.d}
                opacity={l.opacity ?? 1}
                strokeWidth={3}
                strokeLinejoin="round"
                strokeLinecap="round"
                fill={l.fill ? colors[l.color] : "none"}
                stroke={l.fill ? "none" : colors[l.color]}
              />
            ))}
            {scene.points.map((pt, i) =>
              pt.y == null ? null : (
                <Circle
                  key={i}
                  cx={22 + 44 * i}
                  cy={pt.y}
                  r={at === i ? 7 : 4}
                  fill={t.card}
                  stroke={colors[scene.layers[scene.layers.length - 1].color]}
                  strokeWidth={at === i ? 4 : 2}
                />
              ),
            )}
          </Svg>
        </View>
        {!p.toggles && (
          <View style={[StyleSheet.absoluteFill, { flexDirection: "row" }]}>
            {scene.points.map((pt, i) => (
              <Pressable
                key={i}
                accessibilityRole="button"
                accessibilityState={{ selected: at === i }}
                accessibilityLabel={[pt.label, pt.value, pt.detail].join(", ")}
                onPress={() => setAt(i)}
                style={{
                  flex: 1,
                  alignItems: "center",
                  justifyContent: "flex-end",
                  borderRadius: 10,
                  backgroundColor: i === at ? t.accent + "19" : undefined,
                  paddingBottom: 4,
                }}
              >
                <T kind="small" color={i === at ? t.accent : t.ink} style={{ fontWeight: "600", fontSize: 13 }}>
                  {pt.label}
                </T>
              </Pressable>
            ))}
          </View>
        )}
      </View>
      <Out name="" text={point.note} low={68} />
    </Box>
  );
}
