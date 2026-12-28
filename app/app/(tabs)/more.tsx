// Every page without a tab, as in the website's More (src/watts/layout.tsx).
import { Pressable, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";
import { useGo } from "../../lib/go";
import { useTheme } from "../../theme";
import { PAD, T } from "../../ui/parts";

const PAGES: { name: string; open: string; icon: string; /** Only on the website, for now. */ web?: true }[] = [
  { name: "Readiness", open: "/readiness", icon: "M3 12h4l2.5-6 5 12 2.5-6h4" },
  { name: "Athlete profile", open: "/profile", icon: "M12 3l8.5 6.2-3.2 10H6.7l-3.2-10zM12 8l4 3-1.5 4.5h-4L8.5 11z" },
  { name: "Workouts", open: "/workouts", icon: "M4 20v-6M9 20V8M14 20v-9M19 20V4" },
  { name: "About you", open: "/about-you", web: true, icon: "M9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0M2.5 6a2 2 0 1 0 4 0 2 2 0 1 0-4 0M17.5 6a2 2 0 1 0 4 0 2 2 0 1 0-4 0M2.5 18a2 2 0 1 0 4 0 2 2 0 1 0-4 0M17.5 18a2 2 0 1 0 4 0 2 2 0 1 0-4 0M6.3 7l3.2 3.2M17.7 7l-3.2 3.2M6.3 17l3.2-3.2M17.7 17l-3.2-3.2" },
  { name: "Learn", open: "/learn", web: true, icon: "M12 6.5C10 5 7 4.5 3.5 4.5v13c3.5 0 6.5.5 8.5 2 2-1.5 5-2 8.5-2v-13C17 4.5 14 5 12 6.5zM12 6.5v13" },
  { name: "Settings", open: "/settings", icon: "M4 7h10M18 7h2M4 17h4M12 17h8M14 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0M8 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0" },
];

export default function More() {
  const t = useTheme(), go = useGo();
  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: PAD, paddingTop: 20, paddingBottom: 110 }}>
        <T kind="title" accessibilityRole="header" style={{ marginBottom: 12 }}>More</T>
        {PAGES.map((p) => (
          <Pressable key={p.name} onPress={() => go(p.open)} accessibilityRole="link" accessibilityHint={p.web ? "Opens watts-next.cc" : undefined} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 14, minHeight: 54, borderBottomWidth: 1, borderBottomColor: t.line, opacity: pressed ? 0.6 : 1 })}>
            <Svg width={22} height={22} viewBox="0 0 24 24"><Path d={p.icon} fill="none" stroke={t.muted} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" /></Svg>
            <View style={{ flex: 1 }}><T kind="strong" style={{ fontSize: 16 }}>{p.name}</T></View>
            <T kind="note" accessible={false}>{p.web ? "↗" : "›"}</T>
          </Pressable>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}
