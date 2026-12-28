// Fitness, weekly load and the rider's numbers.
import { SafeAreaView } from "react-native-safe-area-context";
import { useTheme } from "../../theme";
import { NumbersPage } from "../../ui/page";

export default function Progress() {
  return <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: useTheme().bg }}><NumbersPage name="progress" title="Progress" tab /></SafeAreaView>;
}
