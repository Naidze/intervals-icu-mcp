// A section that opens off the screen goes to the top of it: opening one can close another above it and pull it up. One whose
// name is still in view leaves the page where it is. The same rule as the website's (UP_JS in src/watts/ui/layout.tsx).
import { createContext, type ReactNode, type RefObject, useContext, useEffect, useMemo, useRef } from "react";
import type { ScrollViewInstance, ViewInstance } from "react-native";
import { useReducedMotion } from "react-native-reanimated";

const Page = createContext<{ scroll: RefObject<ScrollViewInstance | null>; bar: number } | null>(null);

/** Around the rows that open. bar: how much of the list's top is under something that stays there. */
export function Unfolds({
  scroll,
  bar = 0,
  children,
}: {
  scroll: RefObject<ScrollViewInstance | null>;
  bar?: number;
  children: ReactNode;
}) {
  return <Page.Provider value={useMemo(() => ({ scroll, bar }), [scroll, bar])}>{children}</Page.Provider>;
}

/** For a row that opens: `row` goes on its outside (with collapsable={false}), and `press` is called when it's tapped. */
export function useUnfold(open: boolean) {
  const page = useContext(Page),
    still = useReducedMotion(),
    row = useRef<ViewInstance>(null),
    was = useRef(open),
    before = useRef<number | null>(null);
  // y: where the row starts in the list; offset: how far the list is scrolled; height: how much of it is seen.
  const measure = (then: (y: number, offset: number, height: number) => void) => {
    const list = page?.scroll.current,
      inner = list?.getInnerViewRef();
    if (list && inner)
      row.current?.measureInWindow((_x, y) =>
        inner.measureInWindow((_x2, start) =>
          list.measureInWindow((_x3, top, _w, height) => then(y - start, top - start, height)),
        ),
      );
  };
  const press = () => {
    if (!open)
      measure((y, offset) => {
        before.current = y - offset;
      });
  };
  useEffect(() => {
    const opened = open && !was.current;
    was.current = open;
    if (!opened) return;
    const frame = requestAnimationFrame(() =>
      measure((y, offset, height) => {
        const at = y - offset,
          list = page?.scroll.current,
          from = before.current;
        before.current = null;
        if (at >= (page?.bar || 0) && at < height) return;
        // First back to where it was tapped, then it moves up from there.
        if (from !== null) list?.scrollTo({ y: Math.max(0, y - from), animated: false });
        requestAnimationFrame(() => list?.scrollTo({ y: Math.max(0, y - (page?.bar || 0) - 8), animated: !still }));
      }),
    );
    return () => cancelAnimationFrame(frame);
  }, [open]);
  return { row, press };
}
