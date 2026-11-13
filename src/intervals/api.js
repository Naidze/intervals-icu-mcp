// Intervals.icu REST API client.

export const API_BASE = "https://intervals.icu/api/v1";

export async function intervals(apiKey, path, init = {}) {
  const res = await fetch(API_BASE + path, {
    ...init,
    headers: {
      Authorization: "Basic " + btoa("API_KEY:" + apiKey),
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Intervals.icu ${res.status}: ${text.slice(0, 500)}`);
  return text ? JSON.parse(text) : null;
}
