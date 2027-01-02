// The website's colours (src/watts/styles/components/theme.css).
import { useColorScheme } from "react-native";
import type { Paint } from "../src/watts/phone/apptypes";

const light = {
  dark: false,
  bg: "#f4f5f2",
  card: "#ffffff",
  ink: "#17191a",
  muted: "#676d70",
  line: "#e1e3de",
  soft: "#eceee9",
  accent: "#1f7a5a",
  accentInk: "#ffffff",
  err: "#b3261e",
  zones: ["#9aa0a6", "#4a7fe0", "#3aa565", "#e2b52b", "#ec8432", "#d9473f", "#b56ad8"],
  hr: "#d9473f",
};
const dark: typeof light = {
  dark: true,
  bg: "#121414",
  card: "#1b1e1e",
  ink: "#eceeec",
  muted: "#9aa19f",
  line: "#2d3231",
  soft: "#242828",
  accent: "#5cc49a",
  accentInk: "#0d1a14",
  err: "#ff8a80",
  zones: ["#6f767b", "#5b8ff0", "#4cb977", "#e9c03f", "#f39447", "#e9594f", "#b56ad8"],
  hr: "#ff8a80",
};
export type Theme = typeof light;
export const useTheme = (): Theme => (useColorScheme() === "dark" ? dark : light);
/** The colour of a power zone, 1 to 7. */
export const zone = (t: Theme, z: number) => t.zones[Math.min(7, Math.max(1, z)) - 1];
/** How a moment of the ride went. */
export const tone = (t: Theme, of: "good" | "ok" | "watch") => zone(t, { good: 3, ok: 4, watch: 5 }[of]);
/** Readiness and check-in go from worn out (red) to fresh (blue): 1 to 5. */
export const tier = (t: Theme, n: number) => zone(t, 7 - n);
/** Deep, light, REM and awake. */
export const SLEEP = { deep: "#2f4fb5", light: "#6d9cf0", rem: "#b07be6", awake: "#e88aa8" };
/** A colour the server names. */
export const painted = (t: Theme, p: Paint): string =>
  (p in SLEEP ? SLEEP[p as keyof typeof SLEEP] : /^z\d$/.test(p) ? zone(t, Number(p[1])) : t[p as "ink"]) || t.muted;
