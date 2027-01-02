// Where a button leads that opens something instead of doing it. The server gives the website's path (`open` in
// apptypes.ts); what the app has itself opens here, the rest in the browser.
import { useRouter } from "expo-router";
import { useCallback } from "react";
import { Linking } from "react-native";
import { SITE } from "./api";
import { PAGES, placeOf } from "./tabs";

/** The website's forms the app draws itself (app/form/[id].tsx). */
const FORMS: Record<string, string> = {
  "/plan/new": "plan",
  "/plan/week": "week",
  "/plan/nextweek": "nextweek",
  "/plan/thisweek": "thisweek",
  "/plan/strength": "strength",
  "/suggest/setup": "daily",
};

export function useGo() {
  const router = useRouter();
  return useCallback(
    (open: string) => {
      const [address, part] = open.split("#"),
        [path, query = ""] = address.split("?");
      if (open.startsWith("https://")) return void Linking.openURL(open);
      if (path === "/coach")
        return router.navigate(
          placeOf("/coach", { ask: decodeURIComponent(query.replace(/^ask=/, "").replace(/\+/g, " ")) }),
        );
      if (open === "/settings#notifications") return router.push("/notifications");
      if (open === "/settings#apple") return router.push("/health");
      if (open === "/#checkin") return router.navigate(placeOf("/", { moment: "morning" }));
      // With a part of it asked for, a page opens over the tabs; as it is, on its tab if it has one.
      if (path in PAGES && !query && (!part || path === "/progress")) return router.navigate(placeOf(path));
      if (path === "/calendar")
        return router.push({ pathname: "/calendar", params: { m: new URLSearchParams(query).get("m") || "" } });
      if (path === "/readiness") return router.push({ pathname: "/readiness", params: part ? { part } : {} });
      if (path === "/profile")
        return router.push({ pathname: "/profile", params: { s: new URLSearchParams(query).get("s") || "" } });
      if (path === "/settings" && part !== "manage" && part !== "hook")
        return router.push({ pathname: "/settings", params: part ? { part } : {} });
      if (path === "/setup") return router.push({ pathname: "/setup", params: part ? { part } : {} });
      if (path === "/learn") return router.push({ pathname: "/learn", params: part ? { part } : {} });
      const form = FORMS[path];
      if (form) return router.push({ pathname: "/form/[id]", params: { id: form } });
      if (path === "/plan/whatif") return router.push("/season");
      const date = open.match(/^\/day\/(\d{4}-\d{2}-\d{2})$/)?.[1];
      if (date) return router.push({ pathname: "/day/[date]", params: { date } });
      const [, shared, which = ""] = path.match(/^\/share\/(\d{4}-\d{2}-\d{2})(?:\/([\w-]+))?$/) || [];
      if (shared) return router.push({ pathname: "/share/[date]", params: { date: shared, id: which } });
      if (path === "/year") return router.push("/years");
      const year = path.match(/^\/year\/(20\d\d)$/)?.[1];
      if (year) return router.push({ pathname: "/year/[year]", params: { year } });
      const q = new URLSearchParams(query),
        forDay = q.get("for") || "";
      if (path === "/workouts")
        return router.push({ pathname: "/library", params: { s: q.get("s") || "ride", day: forDay } });
      const [, build, of = "new"] = path.match(/^\/workouts\/(build)(?:\/([a-z0-9-]+))?$/) || [];
      if (build) return router.push({ pathname: "/build/[id]", params: { id: of, s: q.get("s") || "" } });
      const [, kind, id, start] = path.match(/^\/workouts\/(?!exercise|build)(session\/)?([a-z0-9-]+)(\/go)?$/) || [];
      if (id && start) return router.push({ pathname: "/follow/[id]", params: { id } });
      if (id) return router.push({ pathname: kind ? "/session/[id]" : "/workout/[id]", params: { id, day: forDay } });
      const exercise = path.match(/^\/workouts\/exercise\/([a-z0-9]+)$/)?.[1];
      if (exercise) return router.push({ pathname: "/exercise/[id]", params: { id: exercise } });
      Linking.openURL(SITE + open);
    },
    [router],
  );
}
