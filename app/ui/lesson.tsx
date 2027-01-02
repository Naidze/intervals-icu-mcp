// A step of the setup guide or a lesson: a numbered row that opens (.lsn on the website).
import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { useTheme } from "../theme";
import { Chevron, T } from "./parts";
import { useUnfold } from "./unfold";

export function Lesson({
  mark,
  icon,
  title,
  text,
  done,
  open,
  onPress,
  children,
}: {
  /** Its number. */ mark?: number;
  icon?: string;
  title: string;
  text?: string;
  done?: boolean;
  open: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  const t = useTheme(),
    c = done ? t.accentInk : t.muted,
    { row, press } = useUnfold(open);
  return (
    <View ref={row} collapsable={false} style={{ borderBottomWidth: 1, borderBottomColor: t.line }}>
      <Pressable
        onPress={() => {
          press();
          onPress();
        }}
        accessibilityRole="button"
        accessibilityLabel={[title, text, done && !text ? "Done" : ""].filter(Boolean).join(", ")}
        accessibilityState={{ expanded: open }}
        style={({ pressed }) => ({
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
          paddingVertical: 14,
          opacity: pressed ? 0.6 : 1,
        })}
      >
        <View
          style={{
            width: 26,
            height: 26,
            borderRadius: 13,
            borderWidth: 1.5,
            borderColor: done ? t.accent : t.muted + "8c",
            backgroundColor: done ? t.accent : undefined,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {icon ? (
            <Svg width={14} height={14} viewBox="0 0 16 16">
              <Path d={icon} fill="none" stroke={c} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
            </Svg>
          ) : (
            <T kind="small" color={c} maxFontSizeMultiplier={1.2} style={{ fontWeight: "700", lineHeight: 17 }}>
              {done ? "✓" : mark}
            </T>
          )}
        </View>
        <View style={{ flex: 1 }}>
          <T kind="text" style={{ fontWeight: "600" }}>
            {title}
          </T>
          {text ? (
            <T kind="small" style={{ fontSize: 14, lineHeight: 21 }}>
              {text}
            </T>
          ) : null}
        </View>
        <Chevron up={open} color={t.muted} />
      </Pressable>
      {open ? <View style={{ paddingTop: 2, paddingBottom: 24 }}>{children}</View> : null}
    </View>
  );
}
