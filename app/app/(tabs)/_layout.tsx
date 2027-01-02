// The tabs at the bottom, in the phone's own bar: Apple's glass on the iPhone, which shrinks while a page scrolls down.
import { usePathname } from "expo-router";
import { NativeTabs } from "expo-router/native-tabs";
import { useEffect, useMemo, useState } from "react";
import { Platform } from "react-native";
import { onMore, openMore } from "../../lib/more";
import { useLoadTabs } from "../../lib/plan";
import { PAGES, useBar } from "../../lib/tabs";
import { LEFT, SIGNS } from "../../lib/signs";
import { useTheme } from "../../theme";
import { More } from "../../ui/more";

/** The More sheet, on its own: opening it must not draw the bar again, or the bar's signs flicker. */
function Sheet() {
  const [open, setOpen] = useState(false),
    path = usePathname();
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
      <NativeTabs.Trigger
        key={p}
        name={PAGES[p].file}
        prominent={i === 2}
        disableAutomaticContentInsets={p === "/coach" && Platform.OS === "ios"}
      >
        <NativeTabs.Trigger.Icon {...SIGNS[p]} />
        <NativeTabs.Trigger.Label>{PAGES[p].name}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    )),
    // Disabled: a tap is told but goes nowhere, and the sheet comes up over this page.
    <NativeTabs.Trigger
      key="more"
      name="more"
      disabled
      listeners={{
        tabPress: () => {
          if (Platform.OS !== "web") openMore();
        },
      }}
    >
      <NativeTabs.Trigger.Icon {...SIGNS.more} />
      <NativeTabs.Trigger.Label>More</NativeTabs.Trigger.Label>
    </NativeTabs.Trigger>,
  ];
  return LEFT ? tabs.reverse() : tabs;
};

export default function Tabs() {
  const t = useTheme(),
    { bar } = useBar();
  useLoadTabs();
  // Android would otherwise colour the bar after the phone's wallpaper, and name only the tab you're on. The iPhone's glass bar needs no colour.
  const drawn = useMemo(
    () => (
      <NativeTabs
        minimizeBehavior="onScrollDown"
        labelVisibilityMode="labeled"
        tintColor={t.accent}
        {...(LEFT && { unstable_nativeProps: { direction: "rtl" } })}
        {...(Platform.OS === "android" && { backgroundColor: t.card, indicatorColor: t.soft, rippleColor: t.soft })}
      >
        {tabsOf(bar)}
      </NativeTabs>
    ),
    [bar, t],
  );
  return (
    <>
      {drawn}
      <Sheet />
    </>
  );
}
