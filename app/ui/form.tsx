// The parts of a form (FormPart in src/watts/phone/apptypes.ts), in the sizes of the website's goal page.
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import type { FormPart, When } from "../../src/watts/phone/apptypes";
import { useGo } from "../lib/go";
import { useTheme } from "../theme";
import { DateField } from "./calendar";
import { Choice } from "./choice";
import { Line, Option } from "./option";
import { ActionRow, Card, Section, T } from "./parts";
import { Select } from "./select";
import { Sideways } from "./sideways";
import { Tick } from "./tick";
import { useWidth } from "./width";

export type Values = Record<string, string>;
export const holds = (when: When | undefined, v: Values) =>
  !when || when.some((x) => Object.entries(x).every(([k, is]) => v[k] === is));

interface Fill {
  values: Values;
  set: (name: string, value: string) => void;
}
export const Parts = ({ of, inCard = false, ...fill }: { of: FormPart[]; inCard?: boolean } & Fill) => {
  const shown = of.filter((p) => holds(p.when, fill.values));
  return shown.map((p, i) => (
    <View
      key={`${p.kind}${"name" in p ? p.name : ""}${of.indexOf(p)}`}
      style={{ marginTop: i ? space(shown[i - 1], p, inCard) : 0 }}
    >
      <Part p={p} {...fill} />
    </View>
  ));
};
/** What stands between two parts: a title keeps to what it's about, rows share their lines. */
const ROWS = new Set(["either", "row", "switch", "stages"]);
const space = (before: FormPart, p: FormPart, inCard: boolean) =>
  p.kind === "title"
    ? inCard
      ? 16
      : 28
    : before.kind === "title"
      ? p.kind === "note"
        ? 4
        : 8
      : p.kind === "card"
        ? 12
        : ROWS.has(p.kind) && ROWS.has(before.kind)
          ? 0
          : p.kind === "text" || p.kind === "date"
            ? 14
            : 12;

function Part({ p, values, set }: { p: FormPart } & Fill) {
  const t = useTheme(),
    go = useGo();
  switch (p.kind) {
    case "card":
      return (
        <Card>
          <Parts of={p.of} inCard values={values} set={set} />
        </Card>
      );
    case "title":
      return (
        <T kind="head" accessibilityRole="header" style={p.small ? { fontSize: 16 } : null}>
          {p.text}
        </T>
      );
    case "note":
      return (
        <T kind="small" style={{ fontSize: 13, lineHeight: 20 }}>
          <Line of={p} />
        </T>
      );
    case "one":
      return (
        <View
          accessibilityRole="radiogroup"
          style={{ flexDirection: p.across ? "row" : "column", flexWrap: p.across ? "wrap" : "nowrap", gap: 8 }}
        >
          {p.options.map((o) => {
            const one = (
              <Option
                key={o.value}
                name={o.title}
                text={o.text}
                on={values[p.name] === o.value}
                onPress={() => set(p.name, o.value)}
              />
            );
            return p.across ? (
              <View key={o.value} style={{ flexBasis: "45%", flexGrow: 1 }}>
                {one}
              </View>
            ) : (
              one
            );
          })}
        </View>
      );
    case "days":
      return (
        <View style={{ flexDirection: p.wide ? "column" : "row", flexWrap: p.wide ? "nowrap" : "wrap", gap: 8 }}>
          {p.rows.map((r) => (
            <View
              key={r.name}
              style={[
                p.wide ? null : { flexBasis: "45%", flexGrow: 1, maxWidth: "48.8%" },
                { gap: 4 },
                r.fixed != null && { opacity: 0.5 },
              ]}
            >
              <T kind="small" accessible={false} style={{ fontWeight: "600" }}>
                {r.label}
                {r.note ? (
                  <T kind="small" color={t.accent} style={{ fontWeight: "500" }}>
                    {"  " + r.note}
                  </T>
                ) : null}
              </T>
              <Select
                bare
                label={r.label}
                options={r.fixed != null ? [r.fixed] : r.options.map((o) => o.title)}
                at={r.fixed != null ? 0 : r.options.findIndex((o) => o.value === values[r.name])}
                onPick={(i) => set(r.name, r.options[i].value)}
                disabled={r.fixed != null}
                wide
              />
            </View>
          ))}
        </View>
      );
    case "ticks": {
      const on = new Set((values[p.name] || "").split(",").filter(Boolean));
      const flip = (x: string) => {
        if (!on.delete(x)) on.add(x);
        set(
          p.name,
          p.options
            .map((o) => o.value)
            .filter((v) => on.has(v))
            .join(","),
        );
      };
      return (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {p.options.map((o) => (
            <Tick key={o.value} name={o.title} on={on.has(o.value)} onPress={() => flip(o.value)} />
          ))}
        </View>
      );
    }
    case "text":
      return (
        <View style={{ gap: 6 }}>
          <T kind="strong" accessible={false}>
            {p.label}
          </T>
          <TextInput
            value={values[p.name]}
            onChangeText={(x) => set(p.name, x)}
            placeholder={p.hint}
            placeholderTextColor={t.muted}
            accessibilityLabel={p.label}
            maxLength={p.most}
            returnKeyType="done"
            style={[styles.input, { borderColor: t.line, backgroundColor: t.bg, color: t.ink }]}
          />
        </View>
      );
    case "date":
      return (
        <DateField label={p.label} value={values[p.name]} min={p.min} max={p.max} onPick={(d) => set(p.name, d)} />
      );
    case "share":
      return <Share p={p} value={Number(values[p.name])} onPick={(n) => set(p.name, String(n))} />;
    case "either":
      return (
        <Section style={styles.row}>
          <T kind="strong" style={{ flex: 1 }}>
            {p.title}
          </T>
          <Choice
            options={p.options.map((o) => [o.value, o.title] as const)}
            value={values[p.name]}
            onPick={(x) => set(p.name, x)}
          />
        </Section>
      );
    case "switch": {
      const on = values[p.name] === "1";
      return (
        <Pressable
          onPress={() => set(p.name, on ? "" : "1")}
          accessibilityRole="switch"
          accessibilityState={{ checked: on }}
          accessibilityLabel={p.title}
          accessibilityHint={p.text}
        >
          <Section style={styles.row}>
            <View style={{ flex: 1 }}>
              <T kind="strong">{p.title}</T>
              <T kind="small">{p.text}</T>
            </View>
            <View
              style={{
                width: 46,
                height: 28,
                borderRadius: 14,
                padding: 3,
                alignItems: on ? "flex-end" : "flex-start",
                backgroundColor: on ? t.accent : t.muted + "73",
              }}
            >
              <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: "#fff" }} />
            </View>
          </Section>
        </Pressable>
      );
    }
    case "row":
      return <ActionRow title={p.title} text={p.text} button={p.button} onPress={() => go(p.open)} />;
    case "stages":
      return (
        <View>
          {p.rows.map((r) => (
            <Section key={r.when + r.title} style={{ flexDirection: "row", gap: 16, paddingVertical: 10 }}>
              <T kind="note" style={{ width: 116, fontSize: 14 }}>
                {r.when}
              </T>
              <View style={{ flex: 1 }}>
                <T kind="strong" style={{ fontWeight: "700" }}>
                  {r.title}
                </T>
                <T kind="small">{r.text}</T>
              </View>
            </Section>
          ))}
        </View>
      );
    default:
      return null; // from a newer server
  }
}

const THUMB = 26;
/** A slider in tens, its words under it. */
function Share({
  p,
  value,
  onPick,
}: {
  p: Extract<FormPart, { kind: "share" }>;
  value: number;
  onPick: (n: number) => void;
}) {
  const t = useTheme(),
    [w, box] = useWidth(),
    at = (value - p.min) / (p.max - p.min);
  const go = (x: number) => {
    const n = Math.min(
      p.max,
      Math.max(p.min, p.min + Math.round((((x - THUMB / 2) / (w - THUMB)) * (p.max - p.min)) / 10) * 10),
    );
    if (n !== value) onPick(n);
  };
  const words = `${value}${p.words[0]} · ${100 - value}${p.words[1]}`;
  return (
    <View style={{ marginTop: 4 }}>
      <T kind="strong" accessible={false}>
        {p.label}
      </T>
      <Sideways
        onDrag={go}
        onTap={go}
        {...box}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={p.label}
        accessibilityValue={{ min: p.min, max: p.max, now: value, text: words }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={(e) =>
          onPick(Math.min(p.max, Math.max(p.min, value + (e.nativeEvent.actionName === "increment" ? 10 : -10))))
        }
        style={{ height: 44, justifyContent: "center" }}
      >
        <View pointerEvents="none" style={{ height: 6, borderRadius: 3, backgroundColor: t.soft, overflow: "hidden" }}>
          <View style={{ width: `${at * 100}%`, height: 6, backgroundColor: t.accent }} />
        </View>
        {w ? (
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              left: at * (w - THUMB),
              width: THUMB,
              height: THUMB,
              borderRadius: THUMB / 2,
              backgroundColor: "#fff",
              borderWidth: 1,
              borderColor: t.line,
              boxShadow: "0 1px 4px rgba(0,0,0,0.3)",
            }}
          />
        ) : null}
      </Sideways>
      <T kind="small" style={{ fontSize: 14 }}>
        {words}
      </T>
    </View>
  );
}
const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 16 },
  input: { minHeight: 46, borderRadius: 10, borderWidth: 1, paddingHorizontal: 12, fontSize: 16 },
});
