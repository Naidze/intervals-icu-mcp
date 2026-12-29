// The settings with the tab bar under them, from More. at: the part to open, "tabs"; n: asked for again, it starts over.
import { useLocalSearchParams } from "expo-router";
import { Tabbed } from "../../ui/tabbed";
import Settings from "../settings";

export default function SettingsTab() {
  const { at, n } = useLocalSearchParams<{ at?: string; n?: string }>();
  return <Tabbed><Settings key={n} tab at={at} /></Tabbed>;
}
