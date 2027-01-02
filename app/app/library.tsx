// The library over another screen, to pick something for a day: wattsnext://library?s=run&day=2026-12-30
import { useLocalSearchParams } from "expo-router";
import type { Sport } from "../lib/library";
import { Library } from "../ui/library";

export default function Pick() {
  const { s = "ride", day = "", type = "" } = useLocalSearchParams<{ s?: Sport; day?: string; type?: string }>();
  return (
    <Library
      start={(["ride", "run", "strength", "mobility"] as const).find((x) => x === s) || "ride"}
      day={/^\d{4}-\d{2}-\d{2}$/.test(day) ? day : ""}
      type={type}
    />
  );
}
