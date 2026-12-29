// The outside of a page. As a tab it has nothing above it, so it starts below the clock.
import { cloneElement, type ReactElement, type ReactNode } from "react";
import { Platform, type ScrollViewProps, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ScrollViewMarker } from "react-native-screens/experimental";
import { barScroll } from "../lib/bar";
import { useTheme } from "../theme";

export function Frame({ tab, children }: { tab: boolean; children: ReactNode }) {
  const style = { flex: 1, backgroundColor: useTheme().bg };
  return tab ? <SafeAreaView edges={["top"]} style={style}>{children}</SafeAreaView> : <View style={style}>{children}</View>;
}

/** Around a tab's own list, and nothing else: tells Apple's bar that this is what scrolls, so it shrinks and grows with it. */
export function Scrolls({ tab = true, children: list }: { tab?: boolean; children: ReactElement<ScrollViewProps> }) {
  if (!tab || Platform.OS !== "ios") return list;
  const own = list.props.onScroll;
  return <ScrollViewMarker style={{ flex: 1 }}>{cloneElement(list, { scrollEventThrottle: 16, onScroll: (e) => { barScroll(e); own?.(e); } })}</ScrollViewMarker>;
}
