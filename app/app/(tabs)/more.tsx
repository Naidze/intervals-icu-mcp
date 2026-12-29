// More's tab: a page that has no tab of its own (page: the website's path), so the bar stays under it. A tap on the tab
// itself opens the sheet with all of them (_layout.tsx); who comes here without a page gets the sheet over Today.
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { type ComponentType, useCallback } from "react";
import { openMore } from "../../lib/more";
import { placeOf } from "../../lib/tabs";
import AboutTab from "./about-tab";
import Coach from "./coach";
import Today from "./index";
import LearnTab from "./learn-tab";
import Plan from "./plan";
import ProfileTab from "./profile-tab";
import Progress from "./progress";
import ReadinessTab from "./readiness-tab";
import SettingsTab from "./settings-tab";
import WorkoutsTab from "./workouts-tab";

const OF: Record<string, ComponentType> = { "/": Today, "/plan": Plan, "/coach": Coach, "/progress": Progress, "/readiness": ReadinessTab, "/profile": ProfileTab, "/workouts": WorkoutsTab, "/about-you": AboutTab, "/learn": LearnTab, "/settings": SettingsTab };

export default function More() {
  const { page = "" } = useLocalSearchParams<{ page?: string }>(), router = useRouter(), Page = OF[page];
  useFocusEffect(useCallback(() => {
    if (Page) return;
    router.navigate(placeOf("/"));
    setTimeout(openMore, 400); // moving to another page closes it
  }, [router, Page]));
  return Page ? <Page key={page} /> : null;
}
