// An exercise in the session builder, and picking more from the library; as the website's page (buildPage in
// src/watts/strength/gympages.tsx).
import { useMemo, useState } from "react";
import { Modal, Pressable, SectionList, StyleSheet, TextInput, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { BuildData } from "../../src/watts/phone/apptypes";
import { dose, fold, held, type Item, type Move, secs, step, STEPS } from "../lib/build";
import { useTheme } from "../theme";
import { Picture } from "./exercise";
import { Button, Chevron, T } from "./parts";
import { Tick } from "./tick";
import { useUnfold } from "./unfold";

export function Field({
  label,
  hint,
  value,
  onChange,
  most,
  name = label,
  focus = false,
}: {
  label?: string;
  name?: string;
  hint?: string;
  value: string;
  onChange: (v: string) => void;
  most: number;
  focus?: boolean;
}) {
  const t = useTheme();
  return (
    <View style={{ gap: 6 }}>
      {label ? (
        <T kind="strong" accessible={false}>
          {label}
        </T>
      ) : null}
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={hint}
        placeholderTextColor={t.muted}
        accessibilityLabel={name}
        maxLength={most}
        autoFocus={focus}
        returnKeyType="done"
        style={[styles.input, { borderColor: t.line, backgroundColor: t.card, color: t.ink }]}
      />
    </View>
  );
}

function Stepper({
  name,
  value,
  by,
  words,
  onPick,
}: {
  name: string;
  value: number;
  by: (typeof STEPS)["sets"];
  words?: (n: number) => string;
  onPick: (n: number) => void;
}) {
  const t = useTheme(),
    press = (up: boolean) => onPick(step(value, by, up));
  const button = (up: boolean) => (
    <Pressable
      onPress={() => press(up)}
      accessibilityRole="button"
      accessibilityLabel={`${up ? "More" : "Less"}: ${name}`}
      hitSlop={4}
      style={({ pressed }) => [
        styles.step,
        { borderColor: t.line, backgroundColor: t.card, opacity: pressed ? 0.6 : 1 },
      ]}
    >
      <T style={{ fontSize: 20 }}>{up ? "+" : "−"}</T>
    </Pressable>
  );
  return (
    <View style={{ flexDirection: "row", alignItems: "center" }}>
      <T kind="strong" style={{ flex: 1 }}>
        {name}
      </T>
      {button(false)}
      <T
        kind="strong"
        style={{ width: 84, textAlign: "center", fontVariant: ["tabular-nums"] }}
        accessibilityLiveRegion="polite"
      >
        {words ? words(value) : value}
      </T>
      {button(true)}
    </View>
  );
}

export function BuildItem({
  of: o,
  x,
  who,
  note,
  open,
  onOpen,
  onChange,
  onMove,
  onRemove,
}: {
  of: Item;
  x?: Move;
  who: BuildData["who"];
  note: string;
  open: boolean;
  onOpen: () => void;
  onChange: (to: Partial<Item>) => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
}) {
  const t = useTheme(),
    hold = held(o, x),
    name = x ? x.name : o.n || "Your exercise",
    { row, press } = useUnfold(open);
  return (
    <View ref={row} collapsable={false} style={{ borderTopWidth: 1, borderTopColor: t.line }}>
      <Pressable
        onPress={() => {
          press();
          onOpen();
        }}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}
      >
        {x ? (
          <View style={{ width: 84 }}>
            <Picture id={x.id} who={who || "man"} height={68} />
          </View>
        ) : (
          <View style={[styles.letter, { backgroundColor: t.soft }]}>
            <T kind="note" style={{ fontSize: 17, fontWeight: "600" }}>
              {(o.n || "?")[0].toUpperCase()}
            </T>
          </View>
        )}
        <View style={{ flex: 1 }}>
          <T kind="strong">{name}</T>
          <T kind="small">
            {dose(o, x)}
            {o.note ? ` · ${o.note}` : ""}
          </T>
        </View>
        <View style={{ marginHorizontal: 4 }}>
          <Chevron up={open} color={t.muted} />
        </View>
      </Pressable>
      {open ? (
        <View style={{ gap: 12, paddingTop: 4, paddingBottom: 18 }}>
          {x ? null : (
            <Field
              name="Exercise name"
              hint="Exercise name"
              value={o.n || ""}
              most={60}
              focus={!o.n}
              onChange={(n) => onChange({ n })}
            />
          )}
          <Stepper name="Sets" value={o.sets} by={STEPS.sets} onPick={(sets) => onChange({ sets })} />
          <Stepper
            name={hold ? "Hold" : "Reps"}
            value={o.reps}
            by={hold ? STEPS.hold : STEPS.reps}
            words={hold ? secs : undefined}
            onPick={(reps) => onChange({ reps })}
          />
          <Stepper
            name="Rest"
            value={o.rest}
            by={STEPS.rest}
            words={(n) => (n ? secs(n) : "none")}
            onPick={(rest) => onChange({ rest })}
          />
          {x ? null : (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              <Tick
                name="Held for time"
                on={!!o.hold}
                onPress={() => onChange({ hold: !o.hold, reps: o.hold ? 10 : 30 })}
              />
              <Tick name="Each side" on={!!o.side} onPress={() => onChange({ side: !o.side })} />
            </View>
          )}
          <Field name="Note" hint={note} value={o.note || ""} most={140} onChange={(v) => onChange({ note: v })} />
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Button label="Up" name={`Move ${name} up`} onPress={() => onMove(-1)} />
            <Button label="Down" name={`Move ${name} down`} onPress={() => onMove(1)} />
            <View style={{ flex: 1 }} />
            <Button label="Remove" name={`Remove ${name}`} onPress={onRemove} />
          </View>
        </View>
      ) : null}
    </View>
  );
}

/** The library from the bottom of the screen; it stays open while things are added. */
export function PickMoves({
  open,
  onClose,
  of,
  who,
  onAdd,
}: {
  open: boolean;
  onClose: () => void;
  of: BuildData["library"];
  who: BuildData["who"];
  onAdd: (x: Move) => void;
}) {
  const t = useTheme(),
    { bottom } = useSafeAreaInsets(),
    { height } = useWindowDimensions(),
    [search, setSearch] = useState(""),
    [now, setNow] = useState<Set<string>>(new Set());
  const found = useMemo(() => {
    const words = fold(search).split(/\s+/).filter(Boolean);
    return of
      .map((s) => ({ name: s.name, data: s.list.filter((x) => words.every((w) => x.q.includes(w))) }))
      .filter((s) => s.data.length);
  }, [of, search]);
  const close = () => {
    setNow(new Set());
    setSearch("");
    onClose();
  };
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={close}>
      <Pressable style={{ flex: 1 }} onPress={close} accessibilityRole="button" accessibilityLabel="Close" />
      <View
        style={[styles.sheet, { height: Math.min(height * 0.86, 820), backgroundColor: t.card, borderColor: t.line }]}
        accessibilityViewIsModal
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
            paddingVertical: 14,
            paddingHorizontal: 16,
            borderBottomWidth: 1,
            borderBottomColor: t.line,
          }}
        >
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search"
            placeholderTextColor={t.muted}
            accessibilityLabel="Search exercises"
            clearButtonMode="while-editing"
            autoCorrect={false}
            returnKeyType="search"
            style={[styles.input, { flex: 1, borderColor: t.line, backgroundColor: t.bg, color: t.ink }]}
          />
          <Button label="Done" onPress={close} />
        </View>
        <SectionList
          sections={found}
          keyExtractor={(x) => x.id}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          stickySectionHeadersEnabled={false}
          automaticallyAdjustKeyboardInsets
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: bottom + 16 }}
          renderSectionHeader={({ section }) => (
            <T kind="strong" accessibilityRole="header" style={{ marginTop: 18, marginBottom: 8, fontWeight: "700" }}>
              {section.name}
            </T>
          )}
          ListEmptyComponent={
            <T kind="note" style={{ marginTop: 18 }}>
              Nothing matches. Close this and type your own.
            </T>
          }
          renderItem={({ item: x }) => (
            <Pressable
              onPress={() => {
                onAdd(x);
                setNow(new Set(now).add(x.id));
              }}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.row,
                { borderTopWidth: 1, borderTopColor: t.line },
                pressed && { opacity: 0.6 },
              ]}
            >
              <View style={{ width: 84 }}>
                <Picture id={x.id} who={who || "man"} height={68} />
              </View>
              <View style={{ flex: 1 }}>
                <T kind="strong">{x.name}</T>
                <T kind="small">{x.text}</T>
              </View>
              <T kind="small" color={now.has(x.id) ? t.muted : t.accent} style={{ fontSize: 14, fontWeight: "600" }}>
                {now.has(x.id) ? "Added" : "Add"}
              </T>
            </Pressable>
          )}
        />
      </View>
    </Modal>
  );
}
const styles = StyleSheet.create({
  input: { minHeight: 46, borderRadius: 10, borderWidth: 1, paddingHorizontal: 12, fontSize: 16 },
  step: { width: 44, height: 40, borderRadius: 10, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 8 },
  letter: {
    width: 40,
    height: 40,
    borderRadius: 20,
    marginHorizontal: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  sheet: {
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    borderWidth: 1,
    borderBottomWidth: 0,
    overflow: "hidden",
  },
});
