// The outside of a page. As a tab it has nothing above it, so it starts below the clock.
import type { ReactElement, ReactNode } from "react";
import { Platform, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ScrollViewMarker } from "react-native-screens/experimental";
import { useTheme } from "../theme";
import { SampleBar } from "./back";

export function Frame({ tab, children }: { tab: boolean; children: ReactNode }) {
  const style = { flex: 1, backgroundColor: useTheme().bg };
  return tab ? (
    <SafeAreaView edges={["top"]} style={style}>
      <SampleBar />
      {children}
    </SafeAreaView>
  ) : (
    <View style={style}>{children}</View>
  );
}

/** Around a tab's own list, and nothing else: tells Apple's bar that this is what scrolls, so it shrinks with it. */
export const Scrolls = ({ tab = true, children }: { tab?: boolean; children: ReactElement }) =>
  tab && Platform.OS === "ios" ? <ScrollViewMarker style={{ flex: 1 }}>{children}</ScrollViewMarker> : <>{children}</>;
