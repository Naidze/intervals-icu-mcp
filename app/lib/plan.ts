// The plan, its days, the season simulator and the settings: asked for when their screen comes up, and again when something changed elsewhere in the app.
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert } from "react-native";
import type {
  AboutData,
  CalendarData,
  DayData,
  ExerciseData,
  HealthData,
  Left,
  NoToday,
  PlanData,
  PushData,
  SeasonData,
  Send,
  SettingsData,
  TabsData,
} from "../../src/watts/phone/apptypes";
import rest from "../sample-more.json";
import sample from "../sample-plan.json";
import {
  change,
  getAbout,
  getCalendar,
  getDay,
  getExercise,
  getHealth,
  getPlan,
  getPush,
  getSeason,
  getSettings,
  getTabs,
  lookForNews,
  Trouble,
} from "./api";
import { changed, changes } from "./changes";
import { keep, kept } from "./kept";
import { SAMPLE, useSession } from "./session";
import { during } from "./wait";

const AGAIN_MS = 60000;
const samples = sample as unknown as {
  plan: PlanData;
  days: Record<string, DayData>;
  season: Record<string, SeasonData>;
};
const more = rest as unknown as {
  settings: SettingsData;
  push: PushData;
  health: HealthData;
  about: AboutData;
  calendar: CalendarData;
  exercise: Record<string, ExerciseData>;
};
export const NOT_SAMPLE = "This is a sample day. Sign in to use it with your own training.";

/** A screen of its own from the server, and the taps on it. */
export function useAsked<T extends { state: string }>(
  first: () => T | null,
  get: (token: string) => Promise<T | NoToday>,
  post: (token: string, s: Send) => Promise<T | NoToday>,
  got?: (x: T, token: string, again: () => void) => void,
  /** Asked for again only after this long, whatever was changed. */ lasts?: number,
) {
  const { token, leave } = useSession(),
    isSample = token === SAMPLE;
  const [data, setData] = useState<T | NoToday | null>(first),
    [busy, setBusy] = useState(false),
    [trouble, setTrouble] = useState("");
  // Only the newest question counts. seen: the changes elsewhere this answer already has.
  const turn = useRef(0),
    at = useRef(0),
    seen = useRef(-1);
  const ask = useCallback(
    async (question: () => Promise<T | NoToday>, tapped = false): Promise<T | null> => {
      const mine = ++turn.current;
      setBusy(true);
      try {
        const before = changes(),
          x = await question();
        if (tapped) changed();
        if (mine !== turn.current) return null;
        setTrouble("");
        if (x.state === "signedout") return (leave(), null);
        setData(x);
        seen.current = tapped ? changes() : before;
        at.current = Date.now();
        return x.state === "plan" ? (x as T) : null;
      } catch (e) {
        if (tapped) changed(); // it may have been done all the same
        if (mine === turn.current) setTrouble(e instanceof Trouble ? e.message : "Something went wrong. Try again.");
        return null;
      } finally {
        if (mine === turn.current) setBusy(false);
      }
    },
    [leave],
  );
  const now = useRef({ get, post, got });
  now.current = { get, post, got };
  const load = useCallback(async () => {
    if (!token || isSample) return;
    const x = await ask(() => now.current.get(token));
    if (x) now.current.got?.(x, token, () => void ask(() => now.current.get(token)));
  }, [token, isSample, ask]);
  const send = useCallback(
    async (s: Send) =>
      isSample
        ? (setTrouble(NOT_SAMPLE), null)
        : token
          ? ask(() => during(s, (x) => now.current.post(token, x)), true)
          : null,
    [token, isSample, ask],
  );
  useFocusEffect(
    useCallback(() => {
      if ((!lasts && seen.current !== changes()) || Date.now() - at.current > (lasts || AGAIN_MS)) load();
    }, [load, lasts]),
  );
  useEffect(() => () => void turn.current++, []);
  return { data, busy, trouble, say: setTrouble, clear: () => setTrouble(""), show: setData, load, send, isSample };
}

export function usePlan() {
  const { token } = useSession();
  return useAsked<PlanData>(
    () => (token === SAMPLE ? samples.plan : kept("plan")),
    getPlan,
    (t, s) => change<PlanData>("plan", t, s),
    (x, t, again) => {
      keep("plan", x);
      if (x.check)
        lookForNews(t)
          .then((news) => {
            if (news) {
              changed();
              again();
            }
          })
          .catch(() => null);
    },
  );
}

/** A day; after a move it's the day the workout went to. */
export function useDay(from: string) {
  const { token } = useSession(),
    date = useRef(from);
  return useAsked<DayData>(
    () => (token === SAMPLE ? samples.days[from] || null : null),
    (t) => getDay(t, date.current),
    async (t, s) => {
      const x = await change<DayData>("day/" + date.current, t, s);
      if (x.state === "plan") date.current = x.date;
      return x;
    },
  );
}

/** The workouts ahead and done, moving them and changing those that aren't the plan's. turn: to an earlier month, which the
 *  server is asked for. */
export function useCalendar(start = "") {
  const { token } = useSession(),
    month = useRef(start);
  const calendar = useAsked<CalendarData>(
    () => (token === SAMPLE ? more.calendar : null),
    (t) => getCalendar(t, month.current),
    (t, s) => change<CalendarData>("calendar", t, { ...s, m: month.current }),
  );
  const { data, load } = calendar;
  const turn = useCallback(
    (m: string) => {
      month.current = m;
      if (data?.state === "plan" && m < data.today.slice(0, 7) && m !== data.month) load();
    },
    [data, load],
  );
  return { ...calendar, turn };
}

/** What a change would do to the season. try: another change, as the server wrote it. */
export function useSeason() {
  const { token } = useSession(),
    asked = useRef<Record<string, string>>({});
  const season = useAsked<SeasonData>(
    () => (token === SAMPLE ? samples.season.off : null),
    (t) => getSeason(t, asked.current),
    async (t, s) => {
      const x = await change<SeasonData>("season", t, s);
      asked.current = {};
      return x;
    },
  );
  const { isSample, load, show, say } = season;
  const look = useCallback(
    (ask: Record<string, string>) => {
      if (isSample)
        return Object.keys(ask).length === 1 && samples.season[ask.do] ? show(samples.season[ask.do]) : say(NOT_SAMPLE);
      asked.current = ask;
      load();
    },
    [isSample, load, show, say],
  );
  return { ...season, look };
}

/** What is set, and changing it. With their data deleted the rider is signed out here too. */
export function useSettings() {
  const { token, leave } = useSession();
  return useAsked<SettingsData>(
    () => (token === SAMPLE ? more.settings : null),
    getSettings,
    async (t, s) => {
      const x = await change<SettingsData | Left>("settings", t, s);
      if (x.state !== "left") return x;
      leave();
      Alert.alert(x.text);
      return { state: "signedout", text: x.text };
    },
  );
}

/** Asks for the rider's tabs as the app opens; what comes back goes to lib/tabs.ts (ask in api.ts). */
export const useLoadTabs = () => useAsked<TabsData>(() => null, getTabs, getTabs);

/** The coach's notifications: on this phone, and which ones. */
export function usePush() {
  const { token } = useSession();
  return useAsked<PushData>(
    () => (token === SAMPLE ? more.push : null),
    getPush,
    (t, s) => change<PushData>("push", t, s),
  );
}

/** What the coach knows about the rider. */
export function useAbout() {
  const { token } = useSession();
  return useAsked<AboutData>(
    () => (token === SAMPLE ? more.about : null),
    getAbout,
    (t, s) => change<AboutData>("about", t, s),
  );
}

/** Apple Health: whether it's connected, and what came in (lib/health.ts). */
export function useHealth() {
  const { token } = useSession();
  return useAsked<HealthData>(
    () => (token === SAMPLE ? more.health : null),
    getHealth,
    (t, s) => change<HealthData>("health", t, s),
  );
}

/** What the server knows about an exercise; without it the page shows the rest. */
export function useExercise(id: string): ExerciseData | null {
  const { token } = useSession(),
    [data, setData] = useState<ExerciseData | null>(token === SAMPLE ? more.exercise[id] || null : null);
  useEffect(() => {
    if (!token || token === SAMPLE) return;
    let on = true;
    getExercise(token, id)
      .then((x) => {
        if (on && x.state === "plan") setData(x);
      })
      .catch(() => null);
    return () => {
      on = false;
    };
  }, [token, id]);
  return data;
}
