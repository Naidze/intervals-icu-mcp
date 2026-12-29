import { usePathname } from "expo-router";
import { NativeTabs } from "expo-router/native-tabs";
import { useEffect, useState } from "react";
import { Platform } from "react-native";
import { onMore } from "../../lib/more";
import { useTheme } from "../../theme";
import { More } from "../../ui/more";

export default function Tabs() {
  const t = useTheme(), [more, setMore] = useState(false);
  const path = usePathname();
  useEffect(() => onMore(() => setMore(true)), []);
  // A tapped notification or link opens its page under the sheet.
  useEffect(() => { if (path !== "/" && path !== "/more") setMore(false); }, [path]);
  return (
    <>
      {/* Android would otherwise colour the bar after the phone's wallpaper. The iPhone's glass bar needs no colour. */}
      <NativeTabs tintColor={t.accent} {...(Platform.OS === "android" && { backgroundColor: t.card, indicatorColor: t.soft, rippleColor: t.soft })}>
        <NativeTabs.Trigger name="index">
          <NativeTabs.Trigger.Icon sf={{ default: "sun.max", selected: "sun.max.fill" }} md="sunny" />
          <NativeTabs.Trigger.Label>Today</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="plan">
          <NativeTabs.Trigger.Icon sf="calendar" md="calendar_month" />
          <NativeTabs.Trigger.Label>Plan</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        {/* Its message box stands on the bar, so it works out the room there itself. */}
        <NativeTabs.Trigger name="coach" disableAutomaticContentInsets={Platform.OS === "ios"}>
          <NativeTabs.Trigger.Icon sf={{ default: "bubble.left", selected: "bubble.left.fill" }} md="chat" />
          <NativeTabs.Trigger.Label>Coach</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="progress">
          <NativeTabs.Trigger.Icon sf="chart.line.uptrend.xyaxis" md="trending_up" />
          <NativeTabs.Trigger.Label>Progress</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        {/* Disabled: a tap is told but goes nowhere, and the sheet comes up over this page. */}
        <NativeTabs.Trigger name="more" disabled listeners={{ tabPress: () => { if (Platform.OS !== "web") setMore(true); } }}>
          <NativeTabs.Trigger.Icon sf="ellipsis" md="more_horiz" />
          <NativeTabs.Trigger.Label>More</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
      </NativeTabs>
      <More open={more} onClose={() => setMore(false)} />
    </>
  );
}
