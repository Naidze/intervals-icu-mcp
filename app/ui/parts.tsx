// Small things every screen uses.
import { type ReactNode, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, type TextProps, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { useTheme } from "../theme";

type Kind = "title" | "big" | "head" | "body" | "strong" | "note" | "small";
/** Text in one of the app's sizes; it grows with the phone's own text size. */
export function T({ kind = "body", color, style, ...rest }: TextProps & { kind?: Kind; color?: string }) {
  const t = useTheme();
  return <Text {...rest} style={[text[kind], { color: color || (kind === "note" || kind === "small" ? t.muted : t.ink) }, style]} />;
}
const text = StyleSheet.create({
  title: { fontSize: 32, lineHeight: 37, fontWeight: "700", letterSpacing: -0.6 },
  big: { fontSize: 22, lineHeight: 27, fontWeight: "700", letterSpacing: -0.2 },
  head: { fontSize: 18, lineHeight: 24, fontWeight: "700" },
  body: { fontSize: 17, lineHeight: 25 },
  strong: { fontSize: 17, lineHeight: 23, fontWeight: "600" },
  note: { fontSize: 15, lineHeight: 21 },
  small: { fontSize: 13, lineHeight: 18 },
});

export function Button({ label, onPress, main = false, busy = false, disabled = false }: { label: string; onPress: () => void; main?: boolean; busy?: boolean; disabled?: boolean }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={busy || disabled}
      accessibilityRole="button"
      accessibilityState={{ busy, disabled: busy || disabled }}
      style={({ pressed }) => [styles.button, main ? { backgroundColor: t.accent, minHeight: 52, borderRadius: 14 } : { borderWidth: 1, borderColor: t.line, backgroundColor: t.card }, (pressed || disabled) && { opacity: 0.6 }]}
    >
      {busy ? <ActivityIndicator color={main ? t.accentInk : t.ink} /> : <T kind="strong" color={main ? t.accentInk : t.ink} style={main ? undefined : { fontSize: 15 }}>{label}</T>}
    </Pressable>
  );
}

/** A thin line above, then text on the left and one button on the right. */
export const Row = ({ children, button, onPress, disabled }: { children: ReactNode; button: string; onPress: () => void; disabled?: boolean }) => (
  <Section style={styles.row}>
    <T kind="note" style={{ flex: 1 }}>{children}</T>
    <Button label={button} onPress={onPress} disabled={disabled} />
  </Section>
);

export function Section({ children, style }: { children: ReactNode; style?: object }) {
  const t = useTheme();
  return <View style={[{ borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.line, paddingVertical: 16 }, style]}>{children}</View>;
}

/** A row that opens. */
export function Fold({ name, hint, children }: { name: string; hint?: string; children: ReactNode }) {
  const t = useTheme(), [open, setOpen] = useState(false);
  return (
    <Section style={{ paddingVertical: 0 }}>
      <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }} style={({ pressed }) => [styles.fold, pressed && { opacity: 0.6 }]}>
        <T kind="strong" style={{ flex: 1 }}>{name}</T>
        {hint ? <T kind="note">{hint}</T> : null}
        <Svg width={18} height={18} viewBox="0 0 24 24" style={{ transform: [{ rotate: open ? "180deg" : "0deg" }] }}>
          <Path d="M5 9l7 7 7-7" stroke={t.muted} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" fill="none" />
        </Svg>
      </Pressable>
      {open ? <View style={{ paddingBottom: 16 }}>{children}</View> : null}
    </Section>
  );
}

const styles = StyleSheet.create({
  button: { minHeight: 44, paddingHorizontal: 16, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: 14 },
  fold: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 56 },
});
