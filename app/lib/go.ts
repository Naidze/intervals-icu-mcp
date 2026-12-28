// Where a button leads that opens something instead of doing it. The server gives the website's path (`open` in
// apptypes.ts); what the app has itself opens here, the rest in the browser.
import { useRouter } from "expo-router";
import { useCallback } from "react";
import { Linking } from "react-native";
import { SITE } from "./api";

export function useGo() {
  const router = useRouter();
  return useCallback((open: string) => {
    const [path, query = ""] = open.split("?");
    if (path === "/coach") return router.navigate({ pathname: "/coach", params: { ask: decodeURIComponent(query.replace(/^ask=/, "").replace(/\+/g, " ")) } });
    if (open === "/settings#notifications") return router.push("/notifications");
    if (open === "/" || open === "/plan") return router.navigate(open);
    const date = open.match(/^\/day\/(\d{4}-\d{2}-\d{2})$/)?.[1];
    if (date) return router.push({ pathname: "/day/[date]", params: { date } });
    const q = new URLSearchParams(query), forDay = q.get("for") || "";
    if (path === "/workouts") return router.push({ pathname: "/library", params: { s: q.get("s") || "ride", day: forDay } });
    const [, kind, id, start] = path.match(/^\/workouts\/(?!exercise|build)(session\/)?([a-z0-9-]+)(\/go)?$/) || [];
    if (id && start) return router.push({ pathname: "/follow/[id]", params: { id } });
    if (id) return router.push({ pathname: kind ? "/session/[id]" : "/workout/[id]", params: { id, day: forDay } });
    const exercise = path.match(/^\/workouts\/exercise\/([a-z0-9]+)$/)?.[1];
    if (exercise) return router.push({ pathname: "/exercise/[id]", params: { id: exercise } });
    Linking.openURL(SITE + open);
  }, [router]);
}
