// The website's colours (src/watts/styles/components/theme.css).
import { useColorScheme } from "react-native";

const light = { dark: false, bg: "#f4f5f2", card: "#ffffff", ink: "#17191a", muted: "#676d70", line: "#e1e3de", soft: "#eceee9", accent: "#1f7a5a", accentInk: "#ffffff", err: "#b3261e" };
const dark: typeof light = { dark: true, bg: "#121414", card: "#1b1e1e", ink: "#eceeec", muted: "#9aa19f", line: "#2d3231", soft: "#242828", accent: "#5cc49a", accentInk: "#0d1a14", err: "#ff8a80" };
export type Theme = typeof light;
export const useTheme = (): Theme => (useColorScheme() === "dark" ? dark : light);
