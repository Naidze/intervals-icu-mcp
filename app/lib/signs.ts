// What the phone's own tab bar shows, for the bar itself and for its picture in the settings.
import type { AndroidSymbol, SFSymbol } from "expo-symbols";
import { Platform } from "react-native";

/** Each page's sign in the bar: Apple's (SF Symbols) and Google's (Material). */
export const SIGNS: Record<string, { sf: { default: SFSymbol; selected: SFSymbol }; md: AndroidSymbol }> = {
  "/": { sf: { default: "sun.max", selected: "sun.max.fill" }, md: "sunny" },
  "/plan": { sf: { default: "calendar", selected: "calendar" }, md: "calendar_month" },
  "/coach": { sf: { default: "bubble.left", selected: "bubble.left.fill" }, md: "chat" },
  "/progress": {
    sf: { default: "chart.line.uptrend.xyaxis", selected: "chart.line.uptrend.xyaxis" },
    md: "trending_up",
  },
  "/readiness": { sf: { default: "waveform.path.ecg", selected: "waveform.path.ecg" }, md: "vital_signs" },
  "/profile": { sf: { default: "pentagon", selected: "pentagon.fill" }, md: "pentagon" },
  "/workouts": { sf: { default: "chart.bar", selected: "chart.bar.fill" }, md: "bar_chart" },
  "/calendar": { sf: { default: "calendar.badge.clock", selected: "calendar.badge.clock" }, md: "event" },
  "/about-you": {
    sf: { default: "point.3.connected.trianglepath.dotted", selected: "point.3.connected.trianglepath.dotted" },
    md: "hub",
  },
  "/learn": { sf: { default: "book", selected: "book.fill" }, md: "menu_book" },
  more: { sf: { default: "ellipsis", selected: "ellipsis" }, md: "more_horiz" },
};

/** Apple puts the prominent tab after the others and has no setting for its side. The bar laid out from right to left, with
 *  the tabs in turned order, has it on the left and the rest as they were. Only from iOS 27, where there is one. */
export const LEFT = Platform.OS === "ios" && Number.parseInt(String(Platform.Version), 10) >= 27;
