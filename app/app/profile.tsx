// Strengths and weak spots: wattsnext://profile?s=run is the running side.
import { useLocalSearchParams } from "expo-router";
import { NumbersPage } from "../ui/page";

export default function Profile() {
  const { s } = useLocalSearchParams<{ s?: string }>();
  return <NumbersPage name="profile" title="Athlete profile" side={s === "run" || s === "ride" ? s : ""} />;
}
