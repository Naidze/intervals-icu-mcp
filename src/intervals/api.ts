// Intervals.icu REST API client.
//
// A credential is either a personal API key (a string, sent as Basic auth) or an OAuth access token from
// "Connect Intervals.icu" ({ token }, sent as a Bearer token). Member records hold one or both, see credOf in users.js.

import { ask } from "../request.js";

export const API_BASE = "https://intervals.icu/api/v1";

/** An Intervals.icu credential: a member's API key, or an OAuth access token. */
export type Cred = string | { token: string };

export function authHeader(cred: Cred) {
  if (cred && typeof cred === "object" && cred.token) return "Bearer " + cred.token;
  return "Basic " + btoa("API_KEY:" + cred);
}

// The error for a refused request. A refused OAuth token means the member disconnected the app (or it lacks a scope).
export function apiError(cred: any, status: number, text: any) {
  if (status === 401 && cred && typeof cred === "object") {
    const message =
      "Intervals.icu no longer accepts this connection (the app may have been disconnected in Intervals.icu settings). Connect Intervals.icu again on the join page.";
    return Object.assign(new Error(message), { status });
  }
  return Object.assign(new Error(`Intervals.icu ${status}: ${String(text).slice(0, 500)}`), { status });
}

/** signal in init: stops the request when the caller has stopped waiting. */
export async function intervals(cred: Cred, path: string, { signal, ...init }: any = {}) {
  const headers = { Authorization: authHeader(cred), "Content-Type": "application/json", ...(init.headers || {}) };
  const { ok, status, text } = await ask(
    "Intervals.icu",
    API_BASE + path,
    { ...init, headers },
    { signal, again: /^(GET|DELETE)$/.test(init.method || "GET") },
  );
  if (!ok) throw apiError(cred, status, text);
  return text ? JSON.parse(text) : null;
}
