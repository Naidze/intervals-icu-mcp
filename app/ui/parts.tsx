// Small things every screen uses, in the website's sizes (src/watts/styles).
import { type ReactNode, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, type TextProps, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { useTheme } from "../theme";

/** The space at the sides of a screen. */
export const PAD = 16;

type Kind = "title" | "big" | "head" | "body" | "text" | "strong" | "note" | "small";
const QUIET = new Set<Kind>(["note", "small"]);
/** Text in one of the app's sizes; it grows with the phone's own text size. */
export function T({ kind = "body", color, style, ...rest }: TextProps & { kind?: Kind; color?: string }) {
  const t = useTheme();
  return <Text {...rest} style={[text[kind], { color: color || (QUIET.has(kind) ? t.muted : t.ink) }, style]} />;
}
const text = StyleSheet.create({
  title: { fontSize: 28, lineHeight: 33, fontWeight: "700", letterSpacing: -0.56 },
  big: { fontSize: 20, lineHeight: 25, fontWeight: "700", letterSpacing: -0.2, fontVariant: ["tabular-nums"] },
  head: { fontSize: 17, lineHeight: 25, fontWeight: "700" },
  body: { fontSize: 17, lineHeight: 24 },
  text: { fontSize: 15, lineHeight: 22 },
  strong: { fontSize: 15, lineHeight: 22, fontWeight: "600" },
  note: { fontSize: 15, lineHeight: 22 },
  small: { fontSize: 13, lineHeight: 19 },
});

/** main: the one thing to do on a screen. compact: the main one of a few, as low as the others beside it. */
export function Button({
  label,
  onPress,
  main = false,
  compact = false,
  busy = false,
  disabled = false,
  icon,
  name,
}: {
  label: string;
  onPress: () => void;
  main?: boolean;
  compact?: boolean;
  busy?: boolean;
  disabled?: boolean;
  icon?: ReactNode;
  /** What a screen reader says, where the word alone isn't enough. */ name?: string;
}) {
  const t = useTheme(),
    tall = main && !compact,
    color = main ? t.accentInk : t.ink;
  return (
    <Pressable
      onPress={onPress}
      disabled={busy || disabled}
      hitSlop={tall ? 0 : { top: 6, bottom: 6, left: 4, right: 4 }}
      accessibilityRole="button"
      accessibilityLabel={name}
      accessibilityState={{ busy, disabled: busy || disabled }}
      style={({ pressed }) => [
        styles.button,
        main ? { backgroundColor: t.accent, borderColor: t.accent } : { borderColor: t.line },
        tall && styles.tall,
        (pressed || disabled) && { opacity: 0.6 },
      ]}
    >
      {busy ? (
        <ActivityIndicator size="small" color={color} />
      ) : (
        <>
          {icon}
          <T kind="strong" color={color} style={tall ? { fontSize: 17 } : { fontSize: 14, lineHeight: 21 }}>
            {label}
          </T>
        </>
      )}
    </Pressable>
  );
}

/** A thin line above, then what's in it. */
export function Section({ children, style }: { children: ReactNode; style?: object }) {
  const t = useTheme();
  return <View style={[{ borderTopWidth: 1, borderTopColor: t.line, paddingVertical: 14 }, style]}>{children}</View>;
}

/** A line of text and one button. */
export const Row = ({
  children,
  button,
  onPress,
  disabled,
}: {
  children: ReactNode;
  button: string;
  onPress: () => void;
  disabled?: boolean;
}) => (
  <Section style={[styles.row, { paddingVertical: 12 }]}>
    <T kind="small" style={{ flex: 1 }}>
      {children}
    </T>
    <Button label={button} onPress={onPress} disabled={disabled} />
  </Section>
);

/** What a row does in two lines, then its button; with children the button opens them. */
export function ActionRow({
  title,
  text,
  button,
  onPress,
  disabled,
  side,
  bare = false,
  children,
}: {
  title: string;
  text?: string;
  button?: string;
  /** Without the line above. */ bare?: boolean;
  onPress?: () => void;
  disabled?: boolean;
  /** Instead of the button. */ side?: ReactNode;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Section style={bare ? { borderTopWidth: 0, paddingTop: 4 } : undefined}>
      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          <T kind="strong">{title}</T>
          {text ? <T kind="small">{text}</T> : null}
        </View>
        {side ||
          (button ? (
            <Button
              label={button}
              name={`${button}: ${title}`}
              onPress={onPress || (() => setOpen(!open))}
              disabled={disabled}
            />
          ) : null)}
      </View>
      {children && open ? <View style={{ paddingTop: 14, paddingBottom: 6 }}>{children}</View> : null}
    </Section>
  );
}

/** A row that opens. lead: what stands instead of the name. */
export function Fold({
  name,
  hint,
  lead,
  start = false,
  bare = false,
  children,
}: {
  name: string;
  hint?: string;
  lead?: ReactNode;
  /** Open from the start. */ start?: boolean;
  /** Without the line above. */ bare?: boolean;
  children: ReactNode;
}) {
  const t = useTheme(),
    [open, setOpen] = useState(start);
  return (
    <Section style={{ paddingVertical: 0, ...(bare && { borderTopWidth: 0 }) }}>
      <Pressable
        onPress={() => setOpen(!open)}
        accessibilityRole="button"
        accessibilityLabel={hint ? `${name}, ${hint}` : name}
        accessibilityState={{ expanded: open }}
        style={({ pressed }) => [styles.fold, pressed && { opacity: 0.6 }]}
      >
        <View style={{ flex: 1 }}>{lead || <T kind="strong">{name}</T>}</View>
        {hint ? (
          <T kind="small" style={{ flexShrink: 1, textAlign: "right" }}>
            {hint}
          </T>
        ) : null}
        <Chevron up={open} color={t.muted} />
      </Pressable>
      {open ? <View style={{ paddingBottom: 14 }}>{children}</View> : null}
    </Section>
  );
}
export const Chevron = ({ up = false, color }: { up?: boolean; color: string }) => (
  <Svg width={12} height={8} viewBox="0 0 12 8" style={{ transform: [{ rotate: up ? "180deg" : "0deg" }] }}>
    <Path
      d="M1 1.5l5 5 5-5"
      fill="none"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

/** The heading of a part of the screen, with something quieter after it. */
export const Heading = ({ children, more }: { children: ReactNode; more?: string }) => (
  <T kind="head" accessibilityRole="header" style={{ marginTop: 28, marginBottom: 10 }}>
    {children}
    {more ? (
      <T kind="small" style={{ fontSize: 14, lineHeight: 21, fontWeight: "500" }}>
        {" "}
        {more}
      </T>
    ) : null}
  </T>
);

/** A box that stands apart: a session, an offer, a result. */
export function Card({ children, style }: { children: ReactNode; style?: object }) {
  const t = useTheme();
  return (
    <View
      style={[{ backgroundColor: t.card, borderWidth: 1, borderColor: t.line, borderRadius: 14, padding: 16 }, style]}
    >
      {children}
    </View>
  );
}
/** News about the day, in a low box, maybe with a button. */
export const Flash = ({
  children,
  button,
  onPress,
  disabled,
}: {
  children: ReactNode;
  button?: string;
  onPress?: () => void;
  disabled?: boolean;
}) => (
  <Card style={[styles.row, { borderRadius: 10, paddingVertical: 10, paddingHorizontal: 14 }]}>
    <T kind="text" style={{ flex: 1 }} accessibilityLiveRegion="polite">
      {children}
    </T>
    {button && onPress ? <Button label={button} onPress={onPress} disabled={disabled} /> : null}
  </Card>
);

const styles = StyleSheet.create({
  button: {
    minHeight: 37,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: "row",
    gap: 5,
    alignItems: "center",
    justifyContent: "center",
  },
  tall: { minHeight: 52, paddingHorizontal: 22, borderRadius: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 16 },
  fold: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 47, paddingVertical: 8 },
});
