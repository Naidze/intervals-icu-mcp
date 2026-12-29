// When the tab bar is small. Apple's bar shrinks by itself as a page scrolls down, but on the way up it only grows back
// near the top. Not letting it be small for a moment, as soon as a page goes up, brings it back at once.
import { useSyncExternalStore } from "react";
import type { NativeScrollEvent, NativeSyntheticEvent } from "react-native";

/** The room a page leaves at its end, so its last lines stand clear of the tab bar. */
export const UNDER_BAR = 110;

let may = true, down = false, y = 0, rest: ReturnType<typeof setTimeout>;
const told = new Set<() => void>();
function allow(to: boolean) {
  if (to === may) return;
  may = to;
  told.forEach((f) => f());
}
/** Every tab's list tells how it scrolls (Scrolls in ui/tabbed.tsx). */
export function barScroll({ nativeEvent: e }: NativeSyntheticEvent<NativeScrollEvent>) {
  // Pulled past an end isn't scrolling.
  const n = Math.max(0, Math.min(e.contentOffset.y, e.contentSize.height - e.layoutMeasurement.height)), by = n - y;
  if (Math.abs(by) < 3) return;
  y = n;
  if (by > 0) {
    down = true;
    allow(true);
  } else if (down) {
    down = false;
    allow(false);
  }
  // Allowed again before the next finger comes down, so that one shrinks it from its start.
  clearTimeout(rest);
  rest = setTimeout(() => allow(true), 400);
}
/** Whether the bar may be small now. */
export const useMayShrink = () => useSyncExternalStore((f) => (told.add(f), () => void told.delete(f)), () => may, () => may);
