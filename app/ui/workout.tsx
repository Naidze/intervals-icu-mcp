// What Today and any other day have in common: the lines on top, the figures, a workout's rows that open.
import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
import type { Sign, Where, WorkoutData } from "../../src/watts/phone/apptypes";
import { useGo } from "../lib/go";
import { useTheme } from "../theme";
import { Flash, Fold, PAD, T } from "./parts";
import { SportSign } from "./sign";
import { Steps } from "./steps";

/** Whose data it is: Garmin asks for its name by the title. */
export const Credit = ({ children, style }: { children: string; style?: object }) => (
  <T kind="small" style={[{ marginTop: 4 }, style]}>
    {children}
  </T>
);
/** The top of a screen: a quiet line, the title, a sentence, and a figure on the right. */
export function Head({
  line,
  title,
  text,
  credit,
  side = null,
  sign = null,
}: {
  line: string;
  title: string;
  text: string;
  credit?: string;
  side?: ReactNode;
  sign?: Sign;
}) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", gap: 16 }}>
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 4 }}>
          <SportSign s={sign} color={t.accent} size={22} />
          <T kind="note" style={{ flexShrink: 1 }}>
            {line}
          </T>
        </View>
        <T kind="title" accessibilityRole="header">
          {title}
        </T>
        {credit ? <Credit>{credit}</Credit> : null}
        {text ? <T style={{ marginTop: 10 }}>{text}</T> : null}
      </View>
      {side}
    </View>
  );
}

export const Score = ({ of, name = "Score" }: { of: string; name?: string }) =>
  of ? (
    <View accessible accessibilityLabel={`${name} ${of}`} style={{ alignItems: "flex-end", paddingTop: 24 }}>
      <T
        kind="title"
        maxFontSizeMultiplier={1.3}
        style={{ fontSize: 37, lineHeight: 40, letterSpacing: -1.1, fontVariant: ["tabular-nums"] }}
      >
        {of}
      </T>
      <T kind="small">{name}</T>
    </View>
  ) : null;

/** The figures under a graph. */
export function Stats({
  of,
  line = false,
}: {
  of: { value: string; name: string; tone?: string }[];
  /** Under them, where no row follows with its own. */ line?: boolean;
}) {
  const t = useTheme(),
    band: Record<string, string> = { go: t.zones[2], ease: t.zones[3], rest: t.zones[5], up: t.accent };
  return of.length ? (
    <View
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        columnGap: 12,
        rowGap: 12,
        justifyContent: "space-between",
        paddingVertical: 18,
        borderBottomWidth: line ? 1 : 0,
        borderBottomColor: t.line,
      }}
    >
      {of.map((s) => (
        <View key={s.name} accessible>
          <T kind="big" color={s.tone && band[s.tone]}>
            {s.value}
          </T>
          <T kind="small">{s.name}</T>
        </View>
      ))}
    </View>
  ) : null;
}

/** A finished ride's or run's figures, in columns. */
export const Numbers = ({ of }: { of: { value: string; name: string }[] }) =>
  of.length ? (
    <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: 12 }}>
      {of.map((x) => (
        <View key={x.name} accessible style={{ width: "33.3%" }}>
          <T kind="head" style={{ fontVariant: ["tabular-nums"] }}>
            {x.value}
          </T>
          <T kind="small" style={{ fontSize: 12 }}>
            {x.name}
          </T>
        </View>
      ))}
    </View>
  ) : null;

export function Fuel({ children }: { children: string }) {
  const t = useTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        gap: 10,
        padding: 12,
        paddingVertical: 10,
        borderRadius: 10,
        backgroundColor: t.zones[3] + "2e",
      }}
    >
      <T kind="small" color={t.ink} style={{ fontSize: 11, fontWeight: "700", letterSpacing: 0.5 }}>
        FUEL
      </T>
      <T kind="small" color={t.ink} style={{ flex: 1 }}>
        {children}
      </T>
    </View>
  );
}
export const WorkoutFolds = ({
  w,
  fuel = true,
}: {
  w: Pick<WorkoutData, "about" | "steps" | "fuel" | "hints">;
  fuel?: boolean;
}) => (
  <>
    <Fold name="Workout steps" hint={w.hints?.steps}>
      {w.about ? (
        <T kind="small" style={{ marginBottom: 12 }}>
          {w.about}
        </T>
      ) : null}
      <Steps of={w.steps} />
    </Fold>
    {fuel && w.fuel.length ? (
      <Fold name="Fuel" hint={w.hints?.fuel}>
        <Fuel>{w.fuel.join(" ")}</Fuel>
      </Fold>
    ) : null}
  </>
);

/** What went wrong; a tap takes it away. */
export function Trouble({ text, onClose }: { text: string; onClose: () => void }) {
  const t = useTheme();
  if (!text) return null;
  return (
    <Pressable
      onPress={onClose}
      accessibilityRole="button"
      accessibilityHint="Closes this message"
      style={{ marginHorizontal: PAD, marginVertical: 8, padding: 14, borderRadius: 12, backgroundColor: t.soft }}
    >
      <T kind="note" color={t.err} accessibilityLiveRegion="polite">
        {text}
      </T>
    </Pressable>
  );
}

/** What a tap just did. */
export function Said({ text, see }: { text: string; /** Where it went. */ see?: Where }) {
  const go = useGo();
  return text ? (
    <View style={{ marginBottom: 20 }}>
      <Flash button={see?.button} onPress={see && (() => go(see.open))}>
        {text}
      </Flash>
    </View>
  ) : null;
}

/** Nothing to show yet: why, and maybe a button. */
export const Wait = ({ title, text, children }: { title: string; text: string; children?: ReactNode }) => (
  <View style={{ padding: PAD, paddingTop: 90, gap: 14 }}>
    <T kind="title" accessibilityRole="header">
      {title}
    </T>
    <T>{text}</T>
    {children}
  </View>
);
