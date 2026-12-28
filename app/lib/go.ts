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
    const exercise = path.match(/^\/workouts\/exercise\/([a-z0-9]+)$/)?.[1];
    if (exercise) return router.push({ pathname: "/exercise/[id]", params: { id: exercise } });
    Linking.openURL(SITE + open);
  }, [router]);
}
