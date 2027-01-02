// The past years, as the website's page (pastYearsPage in src/watts/progress/year.tsx).
import { ActivityIndicator, ScrollView, View } from "react-native";
import { useGo } from "../lib/go";
import { useYears } from "../lib/share";
import { useTheme } from "../theme";
import { ActionRow, Button, PAD, T } from "../ui/parts";
import { Wait } from "../ui/workout";

export default function Years() {
  const t = useTheme(),
    go = useGo(),
    { data, trouble, load } = useYears(),
    d = data?.state === "plan" ? data : null;
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: PAD, paddingTop: 8, paddingBottom: 60 }}>
        {d ? (
          <>
            <T kind="title" accessibilityRole="header" style={{ marginBottom: 12 }}>
              {d.title}
            </T>
            {d.list.map((y) => (
              <ActionRow key={y.title} title={y.title} text={y.text} button={y.button} onPress={() => go(y.open)} />
            ))}
            {d.text ? <T kind="note">{d.text}</T> : null}
          </>
        ) : trouble || data ? (
          <Wait title="No answer" text={trouble || (data as { text: string }).text}>
            <Button label="Try again" onPress={load} />
          </Wait>
        ) : (
          <ActivityIndicator style={{ marginTop: 120 }} color={t.muted} />
        )}
      </ScrollView>
    </View>
  );
}
