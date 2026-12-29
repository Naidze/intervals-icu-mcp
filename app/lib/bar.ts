// The tab bar's size: it shrinks to icons while a page scrolls down and comes back on the way up or near the top, as on
// the website (TABS_JS in src/watts/layout.tsx). A page under the bar hands its scrolling to `barScroll`.
import { useSyncExternalStore } from "react";
import type { NativeScrollEvent, NativeSyntheticEvent } from "react-native";

/** The room a page leaves for the bar at its end. */
export const UNDER_BAR = 140;
/** From the screen's safe end up to right above the bar. */
export const BAR_TOP = 82;

let small = false, y = 0;
const told = new Set<() => void>();
export function shrink(to: boolean) {
  if (!to) y = 0;
  if (to === small) return;
  small = to;
  told.forEach((f) => f());
}
export function barScroll({ nativeEvent: e }: NativeSyntheticEvent<NativeScrollEvent>) {
  const n = Math.max(0, Math.min(e.contentOffset.y, e.contentSize.height - e.layoutMeasurement.height));
  if (n < 40 || n < y - 6) shrink(false);
  else if (n > y + 6) shrink(true);
  else return;
  y = n;
}
export const useSmall = () => useSyncExternalStore((f) => (told.add(f), () => void told.delete(f)), () => small, () => small);
