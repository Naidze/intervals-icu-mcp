// "Your 2026 is ready", on Today with a plan and without one.
import { View } from "react-native";
import type { Send, TodayData } from "../../src/watts/phone/apptypes";
import { useGo } from "../lib/go";
import { useTheme } from "../theme";
import { Button, Card, T } from "./parts";

export function Story({
  of,
  send,
  busy,
}: {
  of: NonNullable<TodayData["story"]>;
  send: (s: Send) => void;
  busy: boolean;
}) {
  const t = useTheme(),
    go = useGo();
  return (
    <Card style={{ marginBottom: 20, gap: 4, borderWidth: 0, backgroundColor: t.accent + "1a" }}>
      <T kind="small" color={t.ink}>
        {of.line}
      </T>
      <T kind="head">{of.title}</T>
      <T kind="text">{of.text}</T>
      <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
        <Button main compact label={of.button} onPress={() => go(of.open)} />
        <Button label="No thanks" onPress={() => send(of.no)} disabled={busy} />
      </View>
    </Card>
  );
}
