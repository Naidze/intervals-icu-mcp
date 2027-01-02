// The workout library (src/watts/workouts/librarydata.ts): its four lists, a ride or run, a strength or mobility session.
import type { LibraryData, SessionData, WorkoutPageData } from "../../src/watts/phone/apptypes";
import sample from "../sample-library.json";
import { change, getLibrary, getSession, getWorkout } from "./api";
import { useAsked } from "./plan";
import { SAMPLE, useSession } from "./session";

export type Sport = LibraryData["sport"];
const samples = sample as unknown as {
  library: Record<Sport, LibraryData>;
  workout: Record<string, WorkoutPageData>;
  session: Record<string, SessionData>;
};
// As they last were, while the app is open: a list or a session opens at once the second time.
const lists = new Map<string, LibraryData>(),
  sessions = new Map<string, SessionData>();
const noted = <T extends { state: string }>(map: Map<string, any>, key: string, x: T) => (
  x.state === "plan" && map.set(key, x),
  x
);

/** One of the lists; give its screen a key, each sport has its own. The rides and runs hardly ever change. */
export function useLibrary(sport: Sport) {
  const { token } = useSession(),
    key = token + sport;
  return useAsked<LibraryData>(
    () => (token === SAMPLE ? samples.library[sport] : lists.get(key) || null),
    async (t) => noted(lists, key, await getLibrary(t, sport)),
    async (t, s) => noted(lists, key, await change<LibraryData>("library", t, { ...s, s: sport })),
    undefined,
    sport === "ride" || sport === "run" ? 3600e3 : undefined,
  );
}
export function useWorkout(id: string) {
  const { token } = useSession();
  return useAsked<WorkoutPageData>(
    () => (token === SAMPLE ? samples.workout[id] || null : null),
    (t) => getWorkout(t, id),
    (t, s) => change<WorkoutPageData>("workout/" + id, t, s),
  );
}
export function useGymSession(id: string) {
  const { token } = useSession(),
    key = token + id;
  return useAsked<SessionData>(
    () => (token === SAMPLE ? samples.session[id] || null : sessions.get(key) || null),
    async (t) => noted(sessions, key, await getSession(t, id)),
    async (t, s) => noted(sessions, key, await change<SessionData>("session/" + id, t, s)),
  );
}
