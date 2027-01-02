// What's under a row of tabs, turned to the next or the one before with a finger that goes sideways over it. What has its
// own use for such a finger (a slider, ui/sideways.tsx) takes it first.
import { type ReactNode, useEffect, useRef } from "react";
import { useWindowDimensions } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";

/** Sideways this far (points) it's a swipe, later than a slider's; up or down this far first it's the page's. */
const OURS = 14,
  PAGE = 12;
/** Let go after this far, or going this fast (points a second), it turns. */
const FAR = 70,
  FAST = 500;

/** at: which of the `of` is showing. onTo: turned to another. */
export function Swipe({
  at,
  of,
  onTo,
  children,
}: {
  at: number;
  of: number;
  onTo: (at: number) => void;
  children: ReactNode;
}) {
  const { width } = useWindowDimensions(),
    still = useReducedMotion(),
    x = useSharedValue(0),
    leaving = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(leaving.current), []);
  const pan = usePanGesture({
    disableReanimated: true,
    enabled: of > 1,
    maxPointers: 1,
    activeOffsetX: [-OURS, OURS],
    failOffsetY: [-PAGE, PAGE],
    // Nothing on that side: it gives a little and comes back.
    onUpdate: (e) => {
      if (!still) x.set((e.translationX < 0 ? at < of - 1 : at > 0) ? e.translationX : e.translationX / 5);
    },
    onDeactivate: (e) => {
      const way = e.translationX < 0 ? 1 : -1,
        to = at + way,
        fast = e.velocityX * -way;
      if (e.canceled || to < 0 || to >= of || fast < -FAST || (Math.abs(e.translationX) < FAR && fast < FAST))
        return void x.set(withTiming(0, { duration: 180 }));
      if (still) return onTo(to);
      x.set(withTiming(-way * width, { duration: 140 }));
      clearTimeout(leaving.current);
      leaving.current = setTimeout(() => {
        onTo(to);
        x.set(way * width);
        x.set(withTiming(0, { duration: 200 }));
      }, 150);
    },
  });
  const moved = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));
  return (
    <GestureDetector gesture={pan}>
      <Animated.View collapsable={false} style={moved}>
        {children}
      </Animated.View>
    </GestureDetector>
  );
}
