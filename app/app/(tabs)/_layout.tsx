// The tabs at the bottom, in the phone's own bar: Apple's glass on the iPhone, which shrinks while a page scrolls down.
import { usePathname } from "expo-router";
import { NativeTabs, type NativeTabsTriggerIconProps } from "expo-router/native-tabs";
import { useEffect, useMemo, useState } from "react";
import { Platform } from "react-native";
import { onMore, openMore } from "../../lib/more";
import { useLoadTabs } from "../../lib/plan";
import { PAGES, useBar } from "../../lib/tabs";
import { useTheme } from "../../theme";
import { More } from "../../ui/more";

/** Each page's sign in the bar: Apple's (SF Symbols) and Google's (Material). */
const SIGNS: Record<string, NativeTabsTriggerIconProps> = {
  "/": { sf: { default: "sun.max", selected: "sun.max.fill" }, md: "sunny" },
  "/plan": { sf: "calendar", md: "calendar_month" },
  "/coach": { sf: { default: "bubble.left", selected: "bubble.left.fill" }, md: "chat" },
  "/progress": { sf: "chart.line.uptrend.xyaxis", md: "trending_up" },
  "/readiness": { sf: "waveform.path.ecg", md: "vital_signs" },
  "/profile": { sf: { default: "pentagon", selected: "pentagon.fill" }, md: "pentagon" },
  "/workouts": { sf: { default: "chart.bar", selected: "chart.bar.fill" }, md: "bar_chart" },
  "/about-you": { sf: "point.3.connected.trianglepath.dotted", md: "hub" },
  "/learn": { sf: { default: "book", selected: "book.fill" }, md: "menu_book" },
};

/** Apple puts the prominent tab after the others and has no setting for its side. The bar laid out from right to left, with
 *  the tabs in turned order, has it on the left and the rest as they were. Only from iOS 27, where there is one. */
const LEFT = Platform.OS === "ios" && Number.parseInt(String(Platform.Version), 10) >= 27;

/** The More sheet, on its own: opening it must not draw the bar again, or the bar's signs flicker. */
function Sheet() {
  const [open, setOpen] = useState(false), path = usePathname();
  useEffect(() => onMore(() => setOpen(true)), []);
  // A tapped notification or link opens its page under the sheet.
  useEffect(() => setOpen(false), [path]);
  return <More open={open} onClose={() => setOpen(false)} />;
}

const tabsOf = (bar: string[]) => {
  const tabs = [
    ...bar.map((p, i) => (
      // prominent: from iOS 27 the middle tab stands on glass of its own, which stays while the bar is small.
      // The coach's message box stands on the bar, so it works out the room there itself.
      <NativeTabs.Trigger key={p} name={PAGES[p].file} prominent={i === 2} disableAutomaticContentInsets={p === "/coach" && Platform.OS === "ios"}>
        <NativeTabs.Trigger.Icon {...SIGNS[p]} />
        <NativeTabs.Trigger.Label>{PAGES[p].name}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    )),
    // Disabled: a tap is told but goes nowhere, and the sheet comes up over this page.
    <NativeTabs.Trigger key="more" name="more" disabled listeners={{ tabPress: () => { if (Platform.OS !== "web") openMore(); } }}>
      <NativeTabs.Trigger.Icon sf="ellipsis" md="more_horiz" />
      <NativeTabs.Trigger.Label>More</NativeTabs.Trigger.Label>
    </NativeTabs.Trigger>,
  ];
  return LEFT ? tabs.reverse() : tabs;
};

export default function Tabs() {
  const t = useTheme(), { bar } = useBar();
  useLoadTabs();
  // Android would otherwise colour the bar after the phone's wallpaper. The iPhone's glass bar needs no colour.
  const drawn = useMemo(() => (
    <NativeTabs minimizeBehavior="onScrollDown" tintColor={t.accent} {...(LEFT && { unstable_nativeProps: { direction: "rtl" } })} {...(Platform.OS === "android" && { backgroundColor: t.card, indicatorColor: t.soft, rippleColor: t.soft })}>
      {tabsOf(bar)}
    </NativeTabs>
  ), [bar, t]);
  return <>{drawn}<Sheet /></>;
}
