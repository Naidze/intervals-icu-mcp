// How wide a graph's place is. The phone says it in onLayout, but on a tab that was made while another one was open that word
// can be zero or never come, and the graph stayed empty. So it's also read right after every drawing.
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { type LayoutChangeEvent, useWindowDimensions, type ViewInstance } from "react-native";

/** [the width, what its View gets]. edges: it goes from edge to edge of the screen, so it can be drawn at once. */
export function useWidth(edges = false) {
  const ref = useRef<ViewInstance>(null),
    screen = useWindowDimensions().width,
    [w, setW] = useState(0);
  const set = useCallback((now?: number) => {
    if (now) setW((was) => (Math.abs(was - now) < 0.5 ? was : now));
  }, []);
  useLayoutEffect(() => set(ref.current?.getBoundingClientRect?.().width));
  return [
    w || (edges ? screen : 0),
    { ref, onLayout: (e: LayoutChangeEvent) => set(e.nativeEvent.layout.width) },
  ] as const;
}
