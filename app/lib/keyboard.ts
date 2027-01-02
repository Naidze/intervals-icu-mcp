import { type RefObject, useEffect, useState } from "react";
import { Keyboard, LayoutAnimation, Platform, type ViewInstance } from "react-native";

/** How far the keyboard comes up over the bottom of that view. */
export function useKeyboard(view: RefObject<ViewInstance | null>) {
  const [over, setOver] = useState(0);
  useEffect(() => {
    const ios = Platform.OS === "ios";
    const subs = [
      Keyboard.addListener(ios ? "keyboardWillChangeFrame" : "keyboardDidShow", (e) =>
        view.current?.measureInWindow((_x, y, _w, h) => {
          if (ios && e.duration)
            LayoutAnimation.configureNext({ duration: e.duration, update: { duration: e.duration, type: "keyboard" } });
          setOver(Math.max(0, y + h - e.endCoordinates.screenY));
        }),
      ),
      ...(ios ? [] : [Keyboard.addListener("keyboardDidHide", () => setOver(0))]),
    ];
    return () => subs.forEach((s) => s.remove());
  }, [view]);
  return over;
}
