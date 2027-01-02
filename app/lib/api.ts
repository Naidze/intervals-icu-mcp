// Everything the app asks the server (src/watts/phone/api.ts).
import { Platform } from "react-native";
import type {
  AboutData,
  BuildData,
  BuildDef,
  Built,
  CalendarData,
  ChatData,
  DailyData,
  DayData,
  ExerciseData,
  FormPage,
  FormSent,
  HealthData,
  LearnData,
  LibraryData,
  NoToday,
  PageData,
  PlanData,
  PushData,
  SeasonData,
  Send,
  SessionData,
  SettingsData,
  SetupData,
  ShareData,
  TabsData,
  TodayData,
  WorkoutPageData,
  YearData,
  YearsData,
} from "../../src/watts/phone/apptypes";
import type { Night } from "./nights";
import { setLook } from "./look";
import { setTabs } from "./tabs";

export const SITE = "https://watts-next.cc";
const API = SITE + "/api/v1/";
// The AI coach may look at the day again after a check-in: up to 25 seconds there.
const TIMEOUT = 45000;
// The coach takes up to 50 seconds, and a photo has to get there first.
const COACH_TIMEOUT = 70000;

/** Something to tell the rider. offline: the server couldn't be reached. */
export class Trouble extends Error {
  constructor(
    message: string,
    readonly offline = false,
  ) {
    super(message);
  }
}

async function ask<T>(
  path: string,
  token: string | null,
  method = "GET",
  data?: unknown,
  patience = TIMEOUT,
): Promise<T> {
  const stop = new AbortController(),
    timer = setTimeout(() => stop.abort(), patience);
  let res: Response;
  try {
    res = await fetch(API + path, {
      method,
      signal: stop.signal,
      credentials: "omit",
      headers: {
        accept: "application/json",
        "x-app": Platform.OS,
        ...(token ? { authorization: "Bearer " + token } : {}),
        ...(data ? { "content-type": "application/json" } : {}),
      },
      ...(data ? { body: JSON.stringify(data) } : {}),
    });
  } catch {
    throw new Trouble("Can't reach Watts Next. Check your connection.", true);
  } finally {
    clearTimeout(timer);
  }
  const answer = await res.json().catch(() => null);
  // "signedout", "waiting" and so on are answers, not failures.
  if (answer && (res.ok || answer.state)) {
    if (answer.tabs) setTabs(answer.tabs); // the rider's tabs changed, or a plan came or went
    if (answer.athlete) setLook(answer.athlete);
    return answer as T;
  }
  throw new Trouble(answer?.error || "Something went wrong on our side. Try again in a minute.");
}

export type Today = TodayData | DailyData | NoToday;
export const getToday = (token: string) => ask<Today>("today", token);
export const tap = (token: string, send: Send) => ask<Today>("today", token, "POST", send);
/** A new rider's way in: agreeing, the address for "You're in", deleting it all. */
export const sendGate = (token: string, what: Record<string, string>) =>
  ask<{ state: string }>("gate", token, "POST", what);
export const getPlan = (token: string) => ask<PlanData | NoToday>("plan", token);
export const getDay = (token: string, date: string) => ask<DayData | NoToday>("day/" + date, token);
/** m: an earlier month to have too. */
export const getCalendar = (token: string, m = "") => ask<CalendarData | NoToday>("calendar" + (m && "?m=" + m), token);
export const getSeason = (token: string, asked: Record<string, string>) =>
  ask<SeasonData | NoToday>("season?" + new URLSearchParams(asked).toString(), token);
export const getForm = (token: string, id: string) => ask<FormPage | NoToday>("form/" + id, token);
/** The AI coach takes up to a minute to build a plan. */
export const sendForm = (token: string, id: string, values: Record<string, string>) =>
  ask<FormSent | FormPage | NoToday>("form/" + id, token, "POST", values, 100000);
export const getSettings = (token: string) => ask<SettingsData | NoToday>("settings", token);
export const getTabs = (token: string) => ask<TabsData | NoToday>("tabs", token);
export const getSetup = (token: string) => ask<SetupData | NoToday>("setup", token);
export const getLearn = (token: string, sport: string) =>
  ask<LearnData | NoToday>("learn" + (sport && "?s=" + sport), token);
/** page: "readiness", "progress" or "profile?s=run". */
export const getPage = (token: string, page: string) => ask<PageData | NoToday>(page, token);
export const getAbout = (token: string) => ask<AboutData | NoToday>("about", token);
export const getHealth = (token: string) => ask<HealthData | NoToday>("health", token);
/** quiet: only whether it's still on comes back. */
export const sendHealth = <T = HealthData | NoToday>(token: string, nights: Record<string, Night>, quiet = false) =>
  ask<T>("health", token, "POST", { do: "nights", nights, ...(quiet ? { quiet: 1 } : {}) });
export const getPush = (token: string) => ask<PushData | NoToday>("push", token);
export const getExercise = (token: string, id: string) => ask<ExerciseData | NoToday>("exercise/" + id, token);
export const getLibrary = (token: string, sport: string) => ask<LibraryData | NoToday>("library?s=" + sport, token);
export const getWorkout = (token: string, id: string) => ask<WorkoutPageData | NoToday>("workout/" + id, token);
export const getSession = (token: string, id: string) => ask<SessionData | NoToday>("session/" + id, token);
export const deleteSession = (token: string, id: string) =>
  ask<{ state: "gone"; text: string } | NoToday>("session/" + id, token, "POST", { do: "delete" });
/** id "": a new one, of that kind. */
export const getBuild = (token: string, id: string, kind: string) =>
  ask<BuildData | NoToday>(id ? "build/" + id : "build?s=" + kind, token);
export const saveBuild = (token: string, def: BuildDef) => ask<Built | NoToday>("build", token, "POST", { def });
/** id "": the planned one. */
export const getShare = (token: string, date: string, id: string) =>
  ask<ShareData | NoToday>(`share/${date}${id ? "/" + id : ""}`, token);
export const getYears = (token: string) => ask<YearsData | NoToday>("years", token);
export const getYear = (token: string, year: string) => ask<YearData | NoToday>("year/" + year, token);
export const change = <T>(path: string, token: string, send: Send) => ask<T | NoToday>(path, token, "POST", send);
export const getCoach = (token: string) => ask<ChatData | NoToday>("coach", token);
export interface Message {
  text: string;
  cid: string;
  photo?: string;
  thumb?: string;
  retry?: boolean;
}
export const askCoach = (token: string, m: Message) =>
  ask<ChatData | NoToday>("coach", token, "POST", { do: "ask", ...m }, COACH_TIMEOUT);
/** Whether that message has its answer. */
export const answered = (token: string, cid: string) =>
  ask<{ done: boolean }>("coach/reply?cid=" + cid, token).then((r) => r.done);
export const updateDone = (token: string, since: number) =>
  ask<{ done: boolean }>("status?since=" + since, token).then((r) => r.done);
export const lookForNews = (token: string) => ask<{ changed: boolean }>("check", token, "POST").then((r) => r.changed);
export const tradeCode = (code: string, verifier: string) =>
  ask<{ token: string }>("session", null, "POST", { code, verifier }).then((r) => r.token);
export const signOut = (token: string) => ask("session", token, "DELETE");
