// Where a screen needs a plan and there is none: the ways to start, as on the website's first page. And what was just done.
import { Linking, View } from "react-native";
import type { NoToday } from "../../src/watts/phone/apptypes";
import { SITE } from "../lib/api";
import { useGo } from "../lib/go";
import { useTold } from "../lib/told";
import { Ask } from "./ask";
import { Button, Card, Flash, PAD, T } from "./parts";
import { Trouble, Wait } from "./workout";

export function Without({ of, title }: { of: NoToday; title: string }) {
  const go = useGo(),
    s = of.start;
  if (!s)
    return (
      <Wait title={title} text={of.text}>
        <Button main label="Open watts-next.cc" onPress={() => Linking.openURL(SITE)} />
      </Wait>
    );
  return (
    <View style={{ paddingHorizontal: PAD, paddingTop: 24 }}>
      <T kind="title" accessibilityRole="header">
        {s.title}
      </T>
      {s.card ? (
        <View style={{ marginTop: 16 }}>
          <Ask of={s.card} send={() => {}} busy={false} />
        </View>
      ) : null}
      <T kind="note" style={{ marginTop: s.card ? 0 : 6, marginBottom: 18 }}>
        {s.text}
      </T>
      <View style={{ gap: 12 }}>
        {s.ways.map((w) => (
          <Card key={w.open} style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
            <T kind="note" style={{ flex: 1, fontSize: 14, lineHeight: 21 }}>
              <T kind="strong" style={{ fontSize: 14, fontWeight: "700" }}>
                {w.bold}
              </T>{" "}
              {w.text}
            </T>
            <Button label={w.button} onPress={() => go(w.open)} />
          </Card>
        ))}
      </View>
    </View>
  );
}

/** On top of the screen a form led to. */
export function Told() {
  const { word, clear } = useTold();
  if (!word) return null;
  return word.bad ? (
    <Trouble text={word.text} onClose={clear} />
  ) : (
    <View style={{ marginHorizontal: PAD, marginVertical: 8 }}>
      <Flash>{word.text}</Flash>
    </View>
  );
}
