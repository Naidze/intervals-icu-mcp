// The pages of the app and which of them have a tab at the bottom: the rider's own pick, the same as on the website
// (Settings, Phone tabs). Kept on the phone, so the app opens with them.
import type { Href } from "expo-router";
import { useSyncExternalStore } from "react";
import type { BarTabs } from "../../src/watts/apptypes";
import { pref, setPref } from "./prefs";

interface Page {
  name: string;
  /** Its file in app/(tabs), and where that opens. */
  file: string;
  tab: Href;
}
/** By the website's path. */
export const PAGES: Record<string, Page> = {
  "/": { name: "Today", file: "index", tab: "/" },
  "/plan": { name: "Plan", file: "plan", tab: "/plan" },
  "/coach": { name: "Coach", file: "coach", tab: "/coach" },
  "/progress": { name: "Progress", file: "progress", tab: "/progress" },
  "/readiness": { name: "Readiness", file: "readiness-tab", tab: "/readiness-tab" },
  "/profile": { name: "Athlete profile", file: "profile-tab", tab: "/profile-tab" },
  "/workouts": { name: "Workouts", file: "workouts-tab", tab: "/workouts-tab" },
  "/about-you": { name: "About you", file: "about-tab", tab: "/about-tab" },
  "/learn": { name: "Learn", file: "learn-tab", tab: "/learn-tab" },
  "/settings": { name: "Settings", file: "settings-tab", tab: "/settings-tab" },
};
const DEFAULT: BarTabs = { bar: ["/", "/plan", "/coach", "/progress"], more: ["/readiness", "/profile", "/workouts", "/about-you", "/learn", "/settings"] };

let now: BarTabs = pref("tabs") || DEFAULT;
const told = new Set<() => void>();
/** null: back to the ones everyone starts with. keep: for the next time the app opens too. */
export function setTabs(to: BarTabs | null, keep = true) {
  const bar = (to || DEFAULT).bar.filter((p) => PAGES[p]), next = bar.length ? { bar, more: (to || DEFAULT).more } : DEFAULT;
  if (JSON.stringify(next) === JSON.stringify(now)) return;
  now = next;
  if (keep) setPref("tabs", to && next);
  told.forEach((f) => f());
}
export const useBar = () => useSyncExternalStore((f) => (told.add(f), () => void told.delete(f)), () => now, () => now);
/** Where a page opens with the bar under it: at its own tab, or in More's. */
export const placeOf = (page: string, params: Record<string, string> = {}): Href =>
  now.bar.includes(page) ? ({ pathname: PAGES[page].tab, params } as Href) : { pathname: "/more", params: { page, ...params } };
