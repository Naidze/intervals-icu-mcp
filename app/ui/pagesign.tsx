// The website's sign and name for each page (ICONS and NAME in src/watts/ui/layout.tsx).
import Svg, { Path } from "react-native-svg";

const ring = (x: number, y: number, r: number) =>
  `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0 ${r} ${r} 0 1 0 ${-2 * r} 0`;
export const SIGNED: Record<string, { name: string; d: string }> = {
  "/": {
    name: "Today",
    d:
      ring(12, 12, 4) +
      "M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4",
  },
  "/plan": {
    name: "Plan",
    d: "M5.5 5h13A2.5 2.5 0 0 1 21 7.5v11a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 18.5v-11A2.5 2.5 0 0 1 5.5 5zM3 10h18M8 3v4M16 3v4",
  },
  "/coach": { name: "Coach", d: "M21 12a8 8 0 0 1-11.8 7L4 20.5l1.5-4.6A8 8 0 1 1 21 12z" },
  "/readiness": { name: "Readiness", d: "M3 12h4l2.5-6 5 12 2.5-6h4" },
  "/progress": { name: "Progress", d: "M3 17l6-6 4 4 8-8M15 7h6v6" },
  "/profile": { name: "Athlete profile", d: "M12 3l8.5 6.2-3.2 10H6.7l-3.2-10zM12 8l4 3-1.5 4.5h-4L8.5 11z" },
  "/workouts": { name: "Workouts", d: "M4 20v-6M9 20V8M14 20v-9M19 20V4" },
  "/calendar": {
    name: "Calendar",
    d: "M5.5 5h13A2.5 2.5 0 0 1 21 7.5v11a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 18.5v-11A2.5 2.5 0 0 1 5.5 5zM8 3v4M16 3v4M8 12h.01M12 12h.01M16 12h.01M8 16.5h.01M12 16.5h.01",
  },
  "/about-you": {
    name: "About you",
    d:
      ring(12, 12, 3) +
      ring(4.5, 6, 2) +
      ring(19.5, 6, 2) +
      ring(4.5, 18, 2) +
      ring(19.5, 18, 2) +
      "M6.3 7l3.2 3.2M17.7 7l-3.2 3.2M6.3 17l3.2-3.2M17.7 17l-3.2-3.2",
  },
  "/learn": {
    name: "Learn",
    d: "M12 6.5C10 5 7 4.5 3.5 4.5v13c3.5 0 6.5.5 8.5 2 2-1.5 5-2 8.5-2v-13C17 4.5 14 5 12 6.5zM12 6.5v13",
  },
  "/settings": { name: "Settings", d: "M4 7h10M18 7h2M4 17h4M12 17h8" + ring(16, 7, 2) + ring(10, 17, 2) },
  more: { name: "More", d: ring(5, 12, 1.6) + ring(12, 12, 1.6) + ring(19, 12, 1.6) },
};
export const PageSign = ({ page, size, color }: { page: string; size: number; color: string }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path
      d={SIGNED[page]?.d || ""}
      fill="none"
      stroke={color}
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);
