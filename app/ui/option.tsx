// What forms and settings are made of: one answer of a few, and text with links in it.
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { type Marked } from "../../src/watts/phone/apptypes";
import { marks } from "../../src/watts/strength/marked";
import { useGo } from "../lib/go";
import { useTheme } from "../theme";
import { T } from "./parts";

/** Text with words in it that stand out or lead somewhere. */
export function Line({ of }: { of: Marked }): ReactNode {
  const go = useGo();
  return marks(of).map((m, i) =>
    m.open ? (
      <Text key={i} accessibilityRole="link" onPress={() => go(m.open!)} style={{ textDecorationLine: "underline" }}>
        {m.text}
      </Text>
    ) : m.bold ? (
      <Text key={i} style={{ fontWeight: "700" }}>
        {m.text}
      </Text>
    ) : (
      m.text
    ),
  );
}

/** One answer of a few, with its dot. */
export function Option({
  name,
  text,
  on,
  disabled = false,
  faint = false,
  wide = false,
  onPress,
}: {
  name: string;
  text?: string;
  on: boolean;
  disabled?: boolean;
  faint?: boolean;
  wide?: boolean;
  onPress: () => void;
}) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="radio"
      accessibilityState={{ checked: on, disabled }}
      accessibilityLabel={text ? `${name}. ${text}` : name}
      style={({ pressed }) => [
        styles.option,
        wide && { flex: 1 },
        {
          borderColor: on ? t.accent : t.line,
          backgroundColor: on ? t.accent + "14" : undefined,
          opacity: faint ? 0.55 : pressed ? 0.6 : 1,
        },
      ]}
    >
      <View style={[styles.dot, { borderColor: on ? t.accent : t.muted }]}>
        {on ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: t.accent }} /> : null}
      </View>
      <View style={{ flex: 1 }}>
        <T kind="strong">{name}</T>
        {text ? <T kind="small">{text}</T> : null}
      </View>
    </Pressable>
  );
}
const styles = StyleSheet.create({
  option: {
    flexDirection: "row",
    gap: 10,
    alignItems: "flex-start",
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  dot: {
    width: 16,
    height: 16,
    marginTop: 3,
    borderRadius: 8,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
});
