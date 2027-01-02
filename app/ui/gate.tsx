// A new rider's way in, on Today: what to agree to, then that they're on the list; as the website's two pages
// (src/watts/account/consent.tsx, waitingPage). The words come from the server (src/watts/account/gate.ts).
import { useState } from "react";
import { Alert, Image, Pressable, StyleSheet, TextInput, View } from "react-native";
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from "react-native-svg";
import type { Gate as Data } from "../../src/watts/phone/apptypes";
import { sendGate, Trouble } from "../lib/api";
import { useGo } from "../lib/go";
import { NOT_SAMPLE } from "../lib/plan";
import { SAMPLE, useSession } from "../lib/session";
import { useTheme } from "../theme";
import { ActionRow, Button, PAD, T } from "./parts";

export const GREEN = "#1f7a5a",
  DEEP = "#14513b";

/** onNext: something changed, or "Check again": Today is asked for once more. */
export function Gate({ of: g, onNext, busy }: { of: Data; onNext: () => Promise<unknown>; busy: boolean }) {
  const t = useTheme(),
    go = useGo(),
    { token, leave } = useSession(),
    [on, setOn] = useState<string[]>([]),
    [email, setEmail] = useState(g.mail?.email || ""),
    [mine, setMine] = useState(false),
    [wrong, setWrong] = useState("");
  const post = async (what: Record<string, string>) => {
    if (!token || token === SAMPLE) return setWrong(NOT_SAMPLE);
    setMine(true);
    setWrong("");
    try {
      if ((await sendGate(token, what)).state === "left") return leave();
      await onNext();
    } catch (e) {
      setWrong(e instanceof Trouble ? e.message : "Something went wrong. Try again.");
    } finally {
      setMine(false);
    }
  };
  const all = !!g.boxes?.length && g.boxes.every((b) => on.includes(b.id));
  const next = () =>
    g.boxes
      ? all
        ? post({ do: "agree", ...Object.fromEntries(on.map((x) => [x, "1"])) })
        : setWrong("Watts Next needs all three to work.")
      : void onNext();
  const drop = () =>
    Alert.alert(g.remove.title, g.remove.ask, [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => post({ do: "delete" }) },
    ]);
  const error = wrong ? (
    <T kind="strong" color={t.err} accessibilityLiveRegion="polite" style={{ marginTop: 12 }}>
      {wrong}
    </T>
  ) : null;
  return (
    <View>
      <View style={{ backgroundColor: DEEP, paddingHorizontal: PAD, paddingTop: 20, paddingBottom: 32 }}>
        <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
          <Defs>
            <LinearGradient id="gate" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={GREEN} />
              <Stop offset="1" stopColor={DEEP} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#gate)" />
        </Svg>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <Image
            source={require("../assets/icon.png")}
            style={styles.icon}
            accessibilityIgnoresInvertColors
            accessible={false}
          />
          <T kind="big" color="#fff">
            Watts Next
          </T>
        </View>
        <T accessibilityRole="header" color="#fff" maxFontSizeMultiplier={1.3} style={styles.title}>
          {g.title}
        </T>
        <T color="#dcefe6" style={{ marginTop: 12, fontSize: 18, lineHeight: 26 }}>
          {g.text}
        </T>
      </View>
      <View style={{ paddingHorizontal: PAD, paddingTop: 24 }}>
        {g.uses?.map((u, i) => (
          <View
            key={u.name}
            style={{ paddingTop: i ? 16 : 0, paddingBottom: 16, borderBottomWidth: 1, borderBottomColor: t.line }}
          >
            <T kind="strong" style={{ fontSize: 16 }}>
              {u.name}
            </T>
            <T kind="note" style={{ marginTop: 2 }}>
              {u.text}
            </T>
          </View>
        ))}
        {g.question ? (
          <T
            accessibilityRole="header"
            style={{
              marginTop: 32,
              marginBottom: 4,
              fontSize: 22,
              lineHeight: 28,
              fontWeight: "700",
              letterSpacing: -0.4,
            }}
          >
            {g.question}
          </T>
        ) : null}
        {g.boxes?.map((b) => {
          const is = on.includes(b.id);
          return (
            <Pressable
              key={b.id}
              onPress={() => {
                setWrong("");
                setOn(is ? on.filter((x) => x !== b.id) : [...on, b.id]);
              }}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: is }}
              accessibilityLabel={b.text}
              style={({ pressed }) => ({
                flexDirection: "row",
                gap: 14,
                paddingVertical: 12,
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <View
                style={[
                  styles.box,
                  { borderColor: is ? t.accent : t.muted, backgroundColor: is ? t.accent : undefined },
                ]}
              >
                {is ? (
                  <Svg width={14} height={11} viewBox="0 0 13 10">
                    <Path
                      d="M1.5 5l3.5 3.5L11.5 1.5"
                      fill="none"
                      stroke={t.accentInk}
                      strokeWidth={2.2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </Svg>
                ) : null}
              </View>
              <T style={{ flex: 1 }}>{b.text}</T>
            </Pressable>
          );
        })}
        {error}
        <View style={{ marginTop: 16, alignItems: "flex-start" }}>
          <Button main label={g.button} onPress={next} busy={mine || busy} />
        </View>
        {g.note ? (
          <T kind="note" style={{ marginTop: 14 }}>
            {g.note}
          </T>
        ) : null}
        {g.links ? (
          <View style={{ flexDirection: "row", gap: 20, marginTop: 6 }}>
            {g.links.map((l) => (
              <T
                key={l.open}
                kind="note"
                color={t.accent}
                accessibilityRole="link"
                onPress={() => go(l.open)}
                style={{ textDecorationLine: "underline", paddingVertical: 8 }}
              >
                {l.text}
              </T>
            ))}
          </View>
        ) : null}
        {g.mail ? (
          <View style={{ marginTop: 32, gap: 10 }}>
            <T kind="strong" accessibilityRole="header" style={{ fontSize: 18 }}>
              {g.mail.title}
            </T>
            <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
              <TextInput
                value={email}
                onChangeText={setEmail}
                placeholder="you@example.com"
                placeholderTextColor={t.muted}
                accessibilityLabel="Email address"
                keyboardType="email-address"
                autoComplete="email"
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="done"
                style={[styles.input, { borderColor: t.line, backgroundColor: t.card, color: t.ink }]}
              />
              <Button
                label={g.mail.email ? "Save" : "Email me"}
                onPress={() => post({ do: "email", email })}
                disabled={mine || email.trim() === g.mail.email}
              />
            </View>
            <T kind="small">{g.mail.note}</T>
          </View>
        ) : null}
        <View style={{ marginTop: 36 }}>
          <ActionRow
            title={g.remove.title}
            text={g.remove.text}
            button={g.remove.button}
            onPress={drop}
            disabled={mine}
          />
          <ActionRow
            title="Sign out"
            text={
              g.boxes ? "You're asked again when you sign in." : "Your request stays, so you can sign in again later."
            }
            button="Sign out"
            onPress={leave}
          />
        </View>
      </View>
    </View>
  );
}
const styles = StyleSheet.create({
  icon: { width: 42, height: 42, borderRadius: 11, borderWidth: 1, borderColor: "rgba(255,255,255,0.35)" },
  title: { marginTop: 28, fontSize: 36, lineHeight: 40, fontWeight: "700", letterSpacing: -1 },
  box: { width: 24, height: 24, borderRadius: 6, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  input: { flex: 1, minWidth: 0, minHeight: 46, borderRadius: 10, borderWidth: 1, paddingHorizontal: 12, fontSize: 16 },
});
