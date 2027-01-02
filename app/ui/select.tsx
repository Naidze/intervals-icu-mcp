// A field with one of many answers: a tap brings the list up from the bottom of the screen.
import { type ReactNode, useRef, useState } from "react";
import { FlatList, type FlatListInstance, Modal, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../theme";
import { Chevron, T } from "./parts";

const ROW = 52;
/** Something that comes up from the bottom of the screen; a tap above closes it. */
export function Sheet({
  title,
  open,
  onClose,
  children,
}: {
  title: string;
  open: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const t = useTheme(),
    { bottom } = useSafeAreaInsets();
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" />
      <View
        style={[styles.sheet, { backgroundColor: t.card, borderColor: t.line, paddingBottom: bottom + 8 }]}
        accessibilityViewIsModal
      >
        <T kind="head" accessibilityRole="header" style={{ padding: 16, paddingBottom: 8 }}>
          {title}
        </T>
        {children}
      </View>
    </Modal>
  );
}
/** One of many, in a sheet. */
export function Options({ options, at, onPick }: { options: string[]; at: number; onPick: (i: number) => void }) {
  const t = useTheme(),
    list = useRef<FlatListInstance>(null);
  return (
    <FlatList
      ref={list}
      data={options}
      keyExtractor={(x, i) => i + x}
      getItemLayout={(_, i) => ({ length: ROW, offset: ROW * i, index: i })}
      // Android can leave blank rows above an initialScrollIndex when the list fits.
      onLayout={({ nativeEvent: { layout } }) => {
        const height = layout.height;
        if (height <= 0 || options.length * ROW <= height) return;
        const above = Math.min(2 * ROW, height - ROW);
        const offset = Math.min(at * ROW - above, options.length * ROW - height);
        if (offset > 0) list.current?.scrollToOffset({ offset, animated: false });
      }}
      renderItem={({ item, index }) => (
        <Pressable
          onPress={() => onPick(index)}
          accessibilityRole="button"
          accessibilityState={{ selected: index === at }}
          style={({ pressed }) => [styles.option, { borderTopColor: t.line }, pressed && { backgroundColor: t.soft }]}
        >
          <T kind="text" numberOfLines={1} style={{ flex: 1, fontSize: 16, fontWeight: index === at ? "600" : "400" }}>
            {item}
          </T>
          {index === at ? (
            <T kind="strong" color={t.accent}>
              ✓
            </T>
          ) : null}
        </Pressable>
      )}
    />
  );
}

export function Select({
  label,
  options,
  at,
  onPick,
  disabled,
  bare = false,
  wide = !bare,
}: {
  label: string;
  /** Without its label above, as wide as its answer. */ bare?: boolean;
  /** As wide as there is room. */ wide?: boolean;
  options: string[];
  at: number;
  onPick: (i: number) => void;
  disabled?: boolean;
}) {
  const t = useTheme(),
    [open, setOpen] = useState(false);
  return (
    <View style={bare ? null : { flex: 1, gap: 6 }}>
      {bare ? null : <T kind="strong">{label}</T>}
      <Pressable
        onPress={() => setOpen(true)}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${options[at] || "not picked"}`}
        style={({ pressed }) => [
          styles.field,
          {
            borderColor: t.line,
            backgroundColor: bare && wide ? t.bg : t.card,
            opacity: pressed || disabled ? 0.6 : 1,
          },
        ]}
      >
        <T
          kind="text"
          numberOfLines={1}
          style={{ flex: wide ? 1 : undefined, fontSize: 16, fontWeight: bare && wide ? "600" : "400" }}
        >
          {options[at]}
        </T>
        <Chevron color={t.muted} />
      </Pressable>
      <Sheet title={label} open={open} onClose={() => setOpen(false)}>
        <Options
          options={options}
          at={at}
          onPick={(i) => {
            setOpen(false);
            if (i !== at) onPick(i);
          }}
        />
      </Sheet>
    </View>
  );
}
const styles = StyleSheet.create({
  field: {
    minHeight: 46,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingLeft: 12,
    paddingRight: 14,
    borderRadius: 10,
    borderWidth: 1,
  },
  sheet: { maxHeight: "70%", borderTopLeftRadius: 18, borderTopRightRadius: 18, borderWidth: 1, borderBottomWidth: 0 },
  option: {
    height: ROW,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    borderTopWidth: 1,
  },
});
