// Everything the app asks the server (src/watts/api.ts).
import type { DayData, NoToday, PlanData, SeasonData, Send, TodayData } from "../../src/watts/apptypes";

export const SITE = "https://watts-next.cc";
const API = SITE + "/api/v1/";
// The AI coach may look at the day again after a check-in: up to 25 seconds there.
const TIMEOUT = 45000;

/** Something to tell the rider. offline: the server couldn't be reached. */
export class Trouble extends Error {
  constructor(message: string, readonly offline = false) {
    super(message);
  }
}

async function ask<T>(path: string, token: string | null, method = "GET", data?: unknown): Promise<T> {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), TIMEOUT);
  let res: Response;
  try {
    res = await fetch(API + path, {
      method,
      signal: stop.signal,
      credentials: "omit",
      headers: { accept: "application/json", ...(token ? { authorization: "Bearer " + token } : {}), ...(data ? { "content-type": "application/json" } : {}) },
      ...(data ? { body: JSON.stringify(data) } : {}),
    });
  } catch {
    throw new Trouble("Can't reach Watts Next. Check your connection.", true);
  } finally {
    clearTimeout(timer);
  }
  const answer = await res.json().catch(() => null);
  // "signedout", "waiting" and so on are answers, not failures.
  if (answer && (res.ok || answer.state)) return answer as T;
  throw new Trouble(answer?.error || "Something went wrong on our side. Try again in a minute.");
}

export type Today = TodayData | NoToday;
export const getToday = (token: string) => ask<Today>("today", token);
export const tap = (token: string, send: Send) => ask<Today>("today", token, "POST", send);
export const getPlan = (token: string) => ask<PlanData | NoToday>("plan", token);
export const getDay = (token: string, date: string) => ask<DayData | NoToday>("day/" + date, token);
export const getSeason = (token: string, asked: Record<string, string>) => ask<SeasonData | NoToday>("season?" + new URLSearchParams(asked).toString(), token);
export const change = <T>(path: string, token: string, send: Send) => ask<T | NoToday>(path, token, "POST", send);
export const updateDone = (token: string, since: number) => ask<{ done: boolean }>("status?since=" + since, token).then((r) => r.done);
export const lookForNews = (token: string) => ask<{ changed: boolean }>("check", token, "POST").then((r) => r.changed);
export const tradeCode = (code: string, verifier: string) => ask<{ token: string }>("session", null, "POST", { code, verifier }).then((r) => r.token);
export const signOut = (token: string) => ask("session", token, "DELETE");
