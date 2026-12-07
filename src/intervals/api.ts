// Intervals.icu REST API client.
//
// A credential is either a personal API key (a string, sent as Basic auth) or an OAuth access token from
// "Connect Intervals.icu" ({ token }, sent as a Bearer token). Member records hold one or both, see credOf in users.js.

export const API_BASE = "https://intervals.icu/api/v1";

export function authHeader(cred) {
  if (cred && typeof cred === "object" && cred.token) return "Bearer " + cred.token;
  return "Basic " + btoa("API_KEY:" + cred);
}

// The error for a refused request. A refused OAuth token means the member disconnected the app (or it lacks a scope).
export function apiError(cred, status, text) {
  if (status === 401 && cred && typeof cred === "object") {
    return new Error("Intervals.icu no longer accepts this connection (the app may have been disconnected in Intervals.icu settings). Connect Intervals.icu again on the join page.");
  }
  return new Error(`Intervals.icu ${status}: ${String(text).slice(0, 500)}`);
}

export async function intervals(cred, path, init: any = {}) {
  const res = await fetch(API_BASE + path, {
    ...init,
    headers: {
      Authorization: authHeader(cred),
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
  });
  const text = await res.text();
  if (!res.ok) throw apiError(cred, res.status, text);
  return text ? JSON.parse(text) : null;
}
