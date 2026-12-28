// How today's readiness came about: wattsnext://readiness?part=hrv opens one of its rows.
import { useLocalSearchParams } from "expo-router";
import { NumbersPage } from "../ui/page";

export default function Readiness() {
  return <NumbersPage name="readiness" title="Readiness" part={useLocalSearchParams<{ part?: string }>().part} />;
}
