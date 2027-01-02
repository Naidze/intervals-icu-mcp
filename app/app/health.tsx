// Apple Health: what is read from it, connecting and turning it off (src/watts/readiness/apple.ts). Only on iPhones.
import { useState } from "react";
import { ActivityIndicator, Linking, RefreshControl, ScrollView, View } from "react-native";
import type { HealthData } from "../../src/watts/phone/apptypes";
import { sendHealth, Trouble as Failed } from "../lib/api";
import { changed } from "../lib/changes";
import { CAN, connect, connected, forgetHealth } from "../lib/health";
import { NOT_SAMPLE, useHealth } from "../lib/plan";
import { SAMPLE, useSession } from "../lib/session";
import { useTheme } from "../theme";
import { ActionRow, Button, PAD, Section, T } from "../ui/parts";
import { Said, Trouble, Wait } from "../ui/workout";

export default function Health() {
  const t = useTheme(),
    { token } = useSession(),
    { data, busy, trouble, clear, say, show, load, send } = useHealth();
  const [asking, setAsking] = useState(false),
    [pulled, setPulled] = useState(false);
  // Pressing Connect after reading what for is the rider's yes; Apple asks about each number next.
  const turnOn = async () => {
    if (!token || token === SAMPLE) return say(NOT_SAMPLE);
    if (!CAN) return say("Apple Health isn't on this device.");
    setAsking(true);
    try {
      const x = await sendHealth(token, await connect());
      if (x.state === "plan") {
        connected();
        changed();
      }
      show(x as HealthData);
    } catch (e) {
      say(e instanceof Failed ? e.message : "Apple Health didn't answer. Unlock your phone and try again.");
    } finally {
      setAsking(false);
    }
  };
  const turnOff = async () => {
    if (!(await send({ do: "off" }))) return;
    forgetHealth();
    changed();
  };
  const pull = async () => {
    setPulled(true);
    await (data?.state === "plan" && data.on ? turnOn() : load());
    setPulled(false);
  };
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Trouble text={trouble} onClose={clear} />
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: PAD, paddingTop: 8, paddingBottom: 60 }}
        refreshControl={<RefreshControl refreshing={pulled} onRefresh={pull} tintColor={t.muted} />}
      >
        {!data ? (
          busy ? (
            <ActivityIndicator style={{ marginTop: 120 }} color={t.muted} />
          ) : (
            <Wait title="No answer" text="Pull down to try again." />
          )
        ) : data.state !== "plan" ? (
          <Wait title="Apple Health" text={(data as { text: string }).text} />
        ) : (
          <>
            <Said text={data.message} />
            <T kind="title" accessibilityRole="header">
              {data.title}
            </T>
            <T kind="note" style={{ marginTop: 6, marginBottom: 16 }}>
              {data.text}
            </T>
            {data.rows.map((r) => (
              <Section
                key={r.name}
                style={{ flexDirection: "row", alignItems: "center", gap: 16, paddingVertical: 12 }}
              >
                <View style={{ flex: 1 }}>
                  <T kind="strong">{r.name}</T>
                  <T kind="small">{r.text}</T>
                </View>
                {r.value ? (
                  <T kind="strong" style={{ fontVariant: ["tabular-nums"] }}>
                    {r.value}
                  </T>
                ) : null}
              </Section>
            ))}
            {data.on ? (
              <>
                {data.empty ? (
                  <Section style={{ paddingVertical: 12 }}>
                    <T kind="text">{data.empty}</T>
                    <View style={{ alignItems: "flex-start", marginTop: 10 }}>
                      <Button label="Open Health" onPress={() => Linking.openURL("x-apple-health://")} />
                    </View>
                  </Section>
                ) : null}
                <Section style={{ paddingVertical: 12 }}>
                  <T kind="small">{data.when}</T>
                </Section>
                <ActionRow title="Turn off" text={data.off} button="Turn off" onPress={turnOff} disabled={busy} />
              </>
            ) : (
              <Section style={{ paddingTop: 14, gap: 14 }}>
                <T kind="text">{data.agree}</T>
                <T kind="small">{data.when}</T>
                <Button main label="Connect" busy={asking} onPress={turnOn} />
              </Section>
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}
