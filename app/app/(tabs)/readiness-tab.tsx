// Readiness, for a rider who gave it a tab (Settings, Phone tabs). Opened from elsewhere it's app/readiness.tsx.
import { NumbersPage } from "../../ui/page";
import { Tabbed } from "../../ui/tabbed";

export default function ReadinessTab() {
  return <Tabbed><NumbersPage name="readiness" title="Readiness" tab /></Tabbed>;
}
