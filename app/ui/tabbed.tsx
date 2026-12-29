// The outside of a page. As a tab it has nothing above it, so it starts below the clock. The list is its first and direct
// child: Apple's bar looks only a few views deep for what scrolls, and without finding it, it doesn't shrink.
import type { ReactNode } from "react";
import { View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTheme } from "../theme";

export function Frame({ tab, children }: { tab: boolean; children: ReactNode }) {
  const style = { flex: 1, backgroundColor: useTheme().bg };
  return tab ? <SafeAreaView edges={["top"]} style={style}>{children}</SafeAreaView> : <View style={style}>{children}</View>;
}
