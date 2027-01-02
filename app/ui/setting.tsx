// What a setting opens to: the parts the server lists (Setting in src/watts/phone/apptypes.ts), in the sizes of the website's Settings.
import { useState } from "react";
import { Alert, Image, Pressable, StyleSheet, TextInput, View } from "react-native";
import { SvgXml } from "react-native-svg";
import type { Field, Look, Send, Setting } from "../../src/watts/phone/apptypes";
import { useGo } from "../lib/go";
import { LEFT } from "../lib/signs";
import { useTheme } from "../theme";
import { BarPreview } from "./bar";
import { ActionRow, Button, Chevron, Section, T } from "./parts";
import { Line, Option } from "./option";
import { Select } from "./select";
import { LOOK_PICS, still } from "./stills";
import { useUnfold } from "./unfold";

interface Act {
  /** Resolves to whether it was taken. */
  send: (s: Send) => Promise<boolean>;
  busy: boolean;
  /** Starts connecting Garmin. */
  garmin: () => void;
  /** The brand of the device guide to open, "dev-garmin". */
  part?: string;
}

export const Settings = ({ of, ...act }: { of: Setting[] } & Act) => (
  // A line parts a row from what's above it, so rows stand close; the first needs none.
  <View>
    {of.map((s, i) => (
      <View key={i + s.kind} style={{ marginTop: i && !(s.kind === "row" && of[i - 1].kind === "row") ? 12 : 0 }}>
        <One s={s} first={!i} {...act} />
      </View>
    ))}
  </View>
);

function One({ s, first, send, busy, garmin, part }: { s: Setting; first: boolean } & Act) {
  const t = useTheme(),
    go = useGo();
  switch (s.kind) {
    case "note":
      return (
        <T kind="small" color={s.tone === "good" ? t.accent : s.tone === "bad" ? t.err : s.ink ? t.ink : undefined}>
          <Line of={s} />
        </T>
      );
    case "choice":
      return (
        <View accessibilityRole="radiogroup" style={{ gap: 8 }}>
          {s.title ? (
            <T kind="head" accessibilityRole="header">
              {s.title}
            </T>
          ) : null}
          <View style={{ gap: 8, flexDirection: s.across ? "row" : "column" }}>
            {s.options.map((o) =>
              o.body ? (
                <Body
                  key={o.name}
                  name={o.name}
                  body={o.body}
                  look={o.look}
                  on={o.on}
                  disabled={busy}
                  onPress={() => {
                    if (!o.on) send(o.send);
                  }}
                />
              ) : (
                <Option
                  key={o.name}
                  name={o.name}
                  text={o.text}
                  on={o.on}
                  disabled={busy || !!o.off}
                  faint={!!o.off}
                  wide={!!s.across}
                  onPress={() => {
                    if (!o.on) send(o.send);
                  }}
                />
              ),
            )}
          </View>
        </View>
      );
    case "pick": {
      // What can't be picked now isn't offered; the note below says why.
      const can = s.options.filter((o) => !o.off || o.on);
      // On the iPhone the third tab has its own button (lib/signs.ts); the server doesn't know which phone asks.
      const label = LEFT && s.options[0]?.send.do === "tabs" && "t2" in s.options[0].send ? "On the left" : s.label;
      if (s.beside)
        return (
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 16 }}>
            <T kind="strong" style={{ flexShrink: 1 }}>
              {label}
            </T>
            <View style={{ width: 190 }}>
              <Select
                bare
                wide
                label={label}
                options={can.map((o) => o.name)}
                at={can.findIndex((o) => o.on)}
                onPick={(i) => {
                  if (!can[i].off) send(can[i].send);
                }}
                disabled={busy}
              />
            </View>
          </View>
        );
      return (
        <Select
          label={s.label}
          options={can.map((o) => o.name)}
          at={can.findIndex((o) => o.on)}
          onPick={(i) => {
            if (!can[i].off) send(can[i].send);
          }}
          disabled={busy}
        />
      );
    }
    case "form":
      return <Form key={JSON.stringify(s.fields.map((f) => f.value))} s={s} send={send} busy={busy} />;
    case "zones":
      return <Zones key={JSON.stringify(s.rows.map((r) => r.of.map((x) => x.value)))} s={s} send={send} busy={busy} />;
    case "row":
      return <Row s={s} first={first} send={send} busy={busy} garmin={garmin} />;
    case "tabs":
      return <BarPreview of={s.of} />;
    case "garmin":
      return (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 4 }}>
          <Image
            source={require("../assets/garmin-connect.png")}
            style={{ width: 40, height: 40 }}
            accessible={false}
          />
          <View style={{ flex: 1 }}>
            <T kind="strong">{s.title}</T>
            <T kind="small">{s.text}</T>
          </View>
          {s.connect ? <Button label={s.connect} name="Connect Garmin" onPress={garmin} busy={busy} /> : null}
        </View>
      );
    case "devices":
      return (
        <View>
          {s.of.map((d, i) => (
            <View
              key={d.name}
              style={{
                flexDirection: "row",
                gap: 14,
                paddingVertical: 12,
                borderTopWidth: i ? 1 : 0,
                borderTopColor: t.line,
              }}
            >
              <View
                accessible={false}
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 11,
                  borderWidth: 1,
                  borderColor: t.line,
                  backgroundColor: t.card,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {d.icon ? (
                  <SvgXml xml={d.icon} width={24} height={24} color={t.ink} strokeWidth={2.8} />
                ) : (
                  <T kind="strong" style={{ fontSize: 17 }}>
                    {d.name.slice(0, 1).toUpperCase()}
                  </T>
                )}
              </View>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: "row", gap: 16 }}>
                  <T kind="strong" style={{ flex: 1 }}>
                    {d.name}
                  </T>
                  {d.when ? (
                    <T kind="small" style={{ fontSize: 14, lineHeight: 22 }}>
                      {d.when}
                    </T>
                  ) : null}
                </View>
                <T kind="small">{d.text}</T>
              </View>
            </View>
          ))}
        </View>
      );
    case "steps":
      return (
        <View style={{ gap: 8 }}>
          {s.of.map((x, i) => (
            <View key={i} style={{ flexDirection: "row", gap: 8 }}>
              <T kind="strong" color={t.muted} style={{ width: 18 }}>
                {i + 1}.
              </T>
              <T kind="text" style={{ flex: 1 }}>
                <Line of={x} />
              </T>
            </View>
          ))}
        </View>
      );
    case "button":
      return (
        <View style={{ alignItems: "flex-start" }}>
          <Button
            main
            compact
            label={s.label}
            onPress={() => {
              if (s.send) send(s.send);
              go(s.open);
            }}
          />
        </View>
      );
    case "guide":
      return <Guide of={s.of} send={send} busy={busy} garmin={garmin} part={part} />;
    default:
      return null; // from a newer server
  }
}

function Row({ s, first, send, busy, garmin }: { s: Extract<Setting, { kind: "row" }>; first: boolean } & Act) {
  const go = useGo(),
    [open, setOpen] = useState(false);
  const press = () => {
    if (s.inside) return setOpen(!open);
    if (s.open) return go(s.open);
    const it = () => {
      if (s.send) send(s.send);
    };
    if (s.ask)
      Alert.alert(s.ask.title, s.ask.text, [
        { text: "Cancel", style: "cancel" },
        { text: s.button, style: "destructive", onPress: it },
      ]);
    else it();
  };
  const button = (
    <Button
      label={s.button}
      name={s.label || `${s.button}: ${s.title}`}
      main={s.main}
      compact
      onPress={press}
      disabled={busy}
    />
  );
  const side = s.form ? (
    <View style={{ flexDirection: "row", gap: 12 }}>
      <Button
        label={s.form.folded || s.form.button}
        name={`${s.form.folded || s.form.button}: ${s.title}`}
        compact
        onPress={() => setOpen(!open)}
        disabled={busy}
      />
      {button}
    </View>
  ) : (
    button
  );
  return (
    <View>
      <ActionRow bare={first} title={s.title} text={s.text} side={side} />
      {s.form && open ? (
        <View style={{ paddingTop: 12 }}>
          <Form s={{ ...s.form, folded: undefined }} send={send} busy={busy} />
        </View>
      ) : null}
      {s.inside && open ? (
        <View style={{ paddingBottom: 12 }}>
          <Settings of={s.inside} send={send} busy={busy} garmin={garmin} />
        </View>
      ) : null}
    </View>
  );
}

/** How to connect each brand, one open at a time. */
function Guide({ of, part, ...act }: { of: Extract<Setting, { kind: "guide" }>["of"] } & Act) {
  const [open, setOpen] = useState(part || "");
  return (
    <View>
      {of.map((d) => (
        <Brand key={d.id} d={d} open={open === d.id} onPress={() => setOpen(open === d.id ? "" : d.id)} {...act} />
      ))}
    </View>
  );
}

function Brand({
  d,
  open,
  onPress,
  ...act
}: { d: Extract<Setting, { kind: "guide" }>["of"][number]; open: boolean; onPress: () => void } & Act) {
  const t = useTheme(),
    { row, press } = useUnfold(open);
  return (
    <Section style={{ paddingVertical: 0 }}>
      <View ref={row} collapsable={false}>
        <Pressable
          onPress={() => {
            press();
            onPress();
          }}
          accessibilityRole="button"
          accessibilityLabel={`${d.name}, ${d.text}`}
          accessibilityState={{ expanded: open }}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
            minHeight: 50,
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <T kind="strong" style={{ flex: 1, fontSize: 16 }}>
            {d.name}
          </T>
          <T kind="small" color={d.on ? t.accent : undefined} style={d.on ? { fontWeight: "600" } : undefined}>
            {d.text}
          </T>
          <Chevron up={open} color={t.muted} />
        </Pressable>
        {open ? (
          <View style={{ paddingBottom: 16 }}>
            <Settings of={d.inside} {...act} />
          </View>
        ) : null}
      </View>
    </Section>
  );
}

/** Man or woman, or one of the looks, drawn. */
function Body({
  name,
  body,
  look,
  on,
  disabled,
  onPress,
}: {
  name: string;
  body: "man" | "woman";
  look?: Look;
  on: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const t = useTheme(),
    pic = look && look !== "athlete" ? LOOK_PICS[body][look] : still("goblet", body);
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="radio"
      accessibilityState={{ checked: on, disabled }}
      accessibilityLabel={name}
      style={({ pressed }) => ({
        flex: 1,
        alignItems: "center",
        gap: 8,
        paddingVertical: on ? 11 : 12,
        borderRadius: 14,
        borderWidth: on ? 2 : 1,
        borderColor: on ? t.accent : t.line,
        backgroundColor: t.card,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      {pic ? (
        <Image
          source={pic}
          style={{ width: look ? 100 : 130, height: 130, borderRadius: 10 }}
          resizeMode={look && look !== "athlete" ? "cover" : "contain"}
          accessible={false}
        />
      ) : null}
      <T kind="strong">{name}</T>
    </Pressable>
  );
}

function Input({
  f,
  value,
  onChange,
  narrow,
}: {
  f: Pick<Field, "label" | "kind" | "hint">;
  value: string;
  onChange: (v: string) => void;
  /** In a table, without its label above. */ narrow?: boolean;
}) {
  const t = useTheme(),
    number = f.kind === "number",
    secret = f.kind === "secret";
  const box = (
    <TextInput
      value={value}
      onChangeText={onChange}
      placeholder={f.hint}
      placeholderTextColor={t.muted}
      accessibilityLabel={f.label}
      secureTextEntry={secret}
      autoCapitalize="none"
      autoCorrect={false}
      autoComplete="off"
      spellCheck={false}
      keyboardType={number ? "number-pad" : secret ? "default" : "numbers-and-punctuation"}
      returnKeyType="done"
      maxFontSizeMultiplier={1.4}
      style={[
        styles.input,
        { borderColor: t.line, backgroundColor: t.card, color: t.ink },
        narrow && { width: 72, minHeight: 38, paddingHorizontal: 8 },
      ]}
    />
  );
  return narrow ? (
    box
  ) : (
    <View style={{ flex: 1, gap: 6 }}>
      <T kind="strong" accessible={false}>
        {f.label}
      </T>
      {box}
    </View>
  );
}

function Form({ s, send, busy }: { s: Extract<Setting, { kind: "form" }>; send: Act["send"]; busy: boolean }) {
  const [vals, setVals] = useState<Record<string, string>>(() =>
      Object.fromEntries(s.fields.map((f) => [f.name, f.value || ""])),
    ),
    [open, setOpen] = useState(!s.folded);
  const set = (k: string, v: string) => setVals((x) => ({ ...x, [k]: v }));
  if (!open)
    return (
      <View style={{ alignItems: "flex-start" }}>
        <Button label={s.folded!} onPress={() => setOpen(true)} />
      </View>
    );
  const button = (
    <Button
      label={s.button}
      onPress={() => {
        send({ ...s.send, ...Object.fromEntries(Object.entries(vals).map(([k, v]) => [k, v.trim()])) });
      }}
      disabled={busy || s.fields.some((f) => !vals[f.name].trim())}
      main
      compact
    />
  );
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 10 }}>
        {s.fields.map((f) =>
          f.kind === "pick" ? (
            <Select
              key={f.name}
              label={f.label}
              options={(f.options || []).map((o) => o.name)}
              at={(f.options || []).findIndex((o) => o.value === vals[f.name])}
              onPick={(i) => set(f.name, f.options![i].value)}
            />
          ) : (
            <Input key={f.name} f={f} value={vals[f.name]} onChange={(v) => set(f.name, v)} />
          ),
        )}
        {s.foot ? null : <View style={{ height: 46, justifyContent: "center" }}>{button}</View>}
      </View>
      {s.note ? <T kind="small">{s.note}</T> : null}
      {s.foot ? (
        <Section style={styles.foot}>
          <T kind="small" style={{ flex: 1 }}>
            {s.foot}
          </T>
          {button}
        </Section>
      ) : null}
    </View>
  );
}

/** The top of each heart rate zone, to change by hand. */
function Zones({ s, send, busy }: { s: Extract<Setting, { kind: "zones" }>; send: Act["send"]; busy: boolean }) {
  const t = useTheme(),
    [vals, setVals] = useState<Record<string, string>>(() =>
      Object.fromEntries(s.rows.flatMap((r) => r.of.map((x) => [x.name, String(x.value)]))),
    );
  return (
    <View>
      <View style={styles.zone}>
        {s.heads.map((h, i) => (
          <T
            key={h}
            kind="small"
            maxFontSizeMultiplier={1.2}
            style={[{ fontWeight: "500" }, i ? { width: 76 } : { flex: 1 }]}
          >
            {h}
          </T>
        ))}
      </View>
      {s.rows.map((r) => (
        <View key={r.name} style={[styles.zone, { borderTopWidth: 1, borderTopColor: t.line, paddingVertical: 6 }]}>
          <View style={{ flex: 1 }}>
            <T kind="text" style={{ fontSize: 14 }}>
              <T kind="strong" style={{ fontSize: 14 }}>
                {r.name}
              </T>{" "}
              {r.title}
            </T>
            {r.text ? <T kind="small">{r.text}</T> : null}
          </View>
          {r.of.map((x) => (
            <View key={x.name} style={{ width: 76 }}>
              <Input
                narrow
                f={{ label: x.label, kind: "number" }}
                value={vals[x.name]}
                onChange={(v) => setVals((o) => ({ ...o, [x.name]: v }))}
              />
            </View>
          ))}
        </View>
      ))}
      <Section style={[styles.foot, { marginTop: 6 }]}>
        <T kind="small" style={{ flex: 1 }}>
          {s.foot}
        </T>
        <Button
          label={s.button}
          onPress={() => {
            send({ ...s.send, ...vals });
          }}
          disabled={busy}
          main
          compact
        />
      </Section>
    </View>
  );
}

const styles = StyleSheet.create({
  input: { minHeight: 46, borderRadius: 10, borderWidth: 1, paddingHorizontal: 12, fontSize: 16 },
  foot: { flexDirection: "row", alignItems: "center", gap: 16, paddingTop: 12, paddingBottom: 0 },
  zone: { flexDirection: "row", alignItems: "center", gap: 8, paddingBottom: 6 },
});
