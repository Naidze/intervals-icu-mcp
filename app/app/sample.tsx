// wattsnext://sample?moment=after (or ?to=plan, ?to=season, ?to=notifications, ?to=coach, ?to=day/2026-12-16, ?tabs=/workouts,/,/learn,/coach): the sample day, for screenshots and for trying the app without an account.
import { type Href, Redirect, useLocalSearchParams } from "expo-router";
import { useEffect } from "react";
import { shrink } from "../lib/bar";
import { SAMPLE, useSession } from "../lib/session";
import { PAGES, placeOf, setTabs } from "../lib/tabs";
import { during } from "../lib/wait";

export default function Sample() {
  const { token, look } = useSession(), { moment, to, ask, tabs, wait, small } = useLocalSearchParams<{ moment?: string; to?: string; ask?: string; tabs?: string; wait?: string; small?: string }>();
  useEffect(() => {
    if (!token) look();
    // ?tabs=/workouts,/,/learn,/coach: with those at the bottom.
    if (token === SAMPLE) setTabs(tabs ? { bar: tabs.split(","), more: Object.keys(PAGES).filter((p) => !tabs.split(",").includes(p)).concat("/settings") } : null, false);
    // ?wait=Refreshing today|Working out your readiness…: the loading screen, for a photo.
    if (token === SAMPLE && wait) void during({ do: "", wait: wait.replaceAll("|", "\n") }, () => new Promise((r) => setTimeout(r, 9000)));
    // ?small=1: the tab bar as it is while a page scrolls down, a moment later.
    if (token === SAMPLE && small) setTimeout(() => shrink(true), 3000);
  }, [token]);
  // Someone who is signed in stays signed in.
  if (token === SAMPLE && to === "coach") return <Redirect href={placeOf("/coach", ask ? { ask } : {})} />;
  const page = Object.keys(PAGES).find((p) => PAGES[p].tab === `/${to}`);
  if (token === SAMPLE && page) return <Redirect href={placeOf(page)} />;
  if (token === SAMPLE && to && /^(plan|season|notifications|health|about|page\/(today|plan|coach|progress)|settings|more|progress|readiness|profile|library|years|setup|learn|form\/[a-z]+|build\/[a-z0-9-]+|year\/\d{4}|share\/[\d-]{10}|(workout|session|follow)\/[a-z0-9-]+|day\/[\d-]{10})$/.test(to)) return <Redirect href={`/${to}` as Href} />;
  return token ? <Redirect href={{ pathname: "/", params: token === SAMPLE && moment ? { moment } : {} }} /> : null;
}
