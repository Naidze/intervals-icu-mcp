// A finger that goes sideways on something: turning the athlete, reading a graph, a slider. The phone itself decides whose
// finger it is (react-native-gesture-handler), so once it's ours the page doesn't scroll under it, however it goes on.
// Up or down first scrolls the page. The swipe back starts at the screen's left edge only (fullScreenGestureEnabled in
// app/_layout.tsx).
import type { ReactNode, Ref } from "react";
import { View, type ViewInstance, type ViewProps } from "react-native";
import { GestureDetector, useCompetingGestures, usePanGesture, useTapGesture } from "react-native-gesture-handler";

/** Sideways this far (points) makes it ours, up or down this far first the page's. A list starts to scroll at about 10. */
const OURS = 5,
  PAGE = 12;

interface Props extends ViewProps {
  ref?: Ref<ViewInstance>;
  children?: ReactNode;
  off?: boolean;
  /** The finger is down; nobody knows yet where it goes. */
  onDown?: (x: number) => void;
  /** It goes sideways: from here on it's ours. */
  onHold?: () => void;
  /** Where it is in the view, and how far it went since onDown. */
  onDrag: (x: number, dx: number, dy: number) => void;
  /** Let go after going sideways; null when the phone took the finger away (a call). */
  onDrop?: (x: number | null) => void;
  /** The finger is gone, whatever it did. */
  onGone?: () => void;
  onTap?: (x: number, y: number) => void;
}
export function Sideways({ children, off = false, onDown, onHold, onDrag, onDrop, onGone, onTap, ...view }: Props) {
  const pan = usePanGesture({
    disableReanimated: true,
    enabled: !off,
    maxPointers: 1,
    activeOffsetX: [-OURS, OURS],
    failOffsetY: [-PAGE, PAGE],
    onBegin: (e) => onDown?.(e.x),
    onActivate: () => onHold?.(),
    onUpdate: (e) => onDrag(e.x, e.translationX, e.translationY),
    onDeactivate: (e) => onDrop?.(e.canceled ? null : e.x),
    onFinalize: () => onGone?.(),
  });
  const tap = useTapGesture({
    disableReanimated: true,
    enabled: !off && !!onTap,
    maxDistance: PAGE,
    maxDuration: 3000,
    onActivate: (e) => onTap?.(e.x, e.y),
  });
  return (
    <GestureDetector gesture={useCompetingGestures(pan, tap)}>
      <View collapsable={false} {...view}>
        {children}
      </View>
    </GestureDetector>
  );
}
