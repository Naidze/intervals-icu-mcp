// The pages of the app and which of them have a tab at the bottom: the rider's own pick, the same as on the website
// (Settings, Phone tabs). Kept on the phone, so the app opens with them.
import type { Href } from "expo-router";
import { useSyncExternalStore } from "react";
import type { BarTabs } from "../../src/watts/phone/apptypes";
import { pref, setPref } from "./prefs";

interface Page {
  name: string;
  /** Its file in app/(tabs), and where that opens. */
  file: string;
  tab: Href;
  /** Over the tabs with a way back, for who has no tab for it. */
  alone: Href;
}
/** By the website's path. */
export const PAGES: Record<string, Page> = {
  "/": { name: "Today", file: "index", tab: "/", alone: "/page/today" },
  "/plan": { name: "Plan", file: "plan", tab: "/plan", alone: "/page/plan" },
  "/coach": { name: "Coach", file: "coach", tab: "/coach", alone: "/page/coach" },
  "/progress": { name: "Progress", file: "progress", tab: "/progress", alone: "/page/progress" },
  "/readiness": { name: "Readiness", file: "readiness-tab", tab: "/readiness-tab", alone: "/readiness" },
  "/profile": { name: "Athlete profile", file: "profile-tab", tab: "/profile-tab", alone: "/profile" },
  "/workouts": { name: "Workouts", file: "workouts-tab", tab: "/workouts-tab", alone: "/library" },
  "/calendar": { name: "Calendar", file: "calendar-tab", tab: "/calendar-tab", alone: "/calendar" },
  "/about-you": { name: "About you", file: "about-tab", tab: "/about-tab", alone: "/about" },
  "/learn": { name: "Learn", file: "learn-tab", tab: "/learn-tab", alone: "/learn" },
};
const DEFAULT: BarTabs = {
  bar: ["/", "/plan", "/coach", "/progress"],
  more: ["/readiness", "/profile", "/workouts", "/calendar", "/about-you", "/learn", "/settings"],
};

let now: BarTabs = pref("tabs") || DEFAULT;
const told = new Set<() => void>();
/** null: back to the ones everyone starts with. keep: for the next time the app opens too. */
export function setTabs(to: BarTabs | null, keep = true) {
  const bar = (to || DEFAULT).bar.filter((p) => PAGES[p]),
    next = bar.length ? { bar, more: (to || DEFAULT).more } : DEFAULT;
  if (JSON.stringify(next) === JSON.stringify(now)) return;
  now = next;
  if (keep) setPref("tabs", to && next);
  told.forEach((f) => f());
}
export const useBar = () =>
  useSyncExternalStore(
    (f) => (told.add(f), () => void told.delete(f)),
    () => now,
    () => now,
  );
/** Where a page opens: at its tab, or over the tabs with a way back. */
export const placeOf = (page: string, params: Record<string, string> = {}): Href =>
  ({ pathname: now.bar.includes(page) ? PAGES[page].tab : PAGES[page].alone, params }) as Href;
