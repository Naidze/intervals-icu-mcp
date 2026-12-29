// A page as a tab: nothing above it, so it starts below the clock.
import type { ReactNode } from "react";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTheme } from "../theme";

export const Tabbed = ({ children }: { children: ReactNode }) => <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: useTheme().bg }}>{children}</SafeAreaView>;
