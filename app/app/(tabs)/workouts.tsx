// The workout library as a tab.
import { SafeAreaView } from "react-native-safe-area-context";
import { useTheme } from "../../theme";
import { Library } from "../../ui/library";

export default function Workouts() {
  return <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: useTheme().bg }}><Library /></SafeAreaView>;
}
