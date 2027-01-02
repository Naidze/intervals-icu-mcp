// Garmin Connect Personal API (per member, added at /garmin): token exchange and GET requests.

// Each member can add their own Personal API key at /garmin; only their own connector gets the Garmin tools.
import { ask } from "../request.js";
import { openSecret } from "../util.js";
import type { Env } from "../types.js";

const GARMIN_BASE = "https://personal.connectapi.garmin.com";
export const garminTokenKey = (athleteId: string) => "garmin_token:" + athleteId;

function jwtExp(tok: string) {
  try {
    const p = JSON.parse(atob(tok.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return typeof p.exp === "number" ? p.exp * 1000 : null;
  } catch {
    return null;
  }
}

const tokenRequest = (apiKey: string) =>
  fetch(GARMIN_BASE + "/personalapitoken-service/personal-api/personal-api-key/token", {
    method: "POST",
    headers: { Authorization: "ApiKey " + apiKey, Accept: "application/json, text/plain, */*" },
    signal: AbortSignal.timeout(15000),
  }).catch((e: any) => ({ status: 504, ok: false, text: async () => String(e?.message || e) }));

export async function garminExchange(apiKey: string) {
  let res = await tokenRequest(apiKey);
  // Garmin's gateway sometimes times out (502/503/504): try once more after a short wait.
  if (res.status >= 502 && res.status <= 504) {
    await new Promise((r) => setTimeout(r, 1500));
    res = await tokenRequest(apiKey);
  }
  const text = await res.text();
  // 404: Garmin says no key with that id exists (deleted in Garmin Connect, or mistyped).
  if (res.status === 401 || res.status === 403 || (res.status === 404 && /does not exist|NotFound/i.test(text))) {
    throw new Error(
      "Garmin rejected the API key (wrong, expired or deleted). Create a new one in Garmin Connect and add it at /garmin or in Watts Next Settings.",
    );
  }
  if (res.status >= 500) {
    throw new Error(
      `Garmin's sign-in service didn't answer (${res.status}). That's on Garmin's side: try again in a minute or two. A key you only just created can take a few minutes to start working.`,
    );
  }
  if (!res.ok) throw new Error(`Garmin token request failed (${res.status}): ${text.slice(0, 200)}`);
  let token = text.trim();
  try {
    const j = JSON.parse(text);
    token = typeof j === "string" ? j : j.access_token || j.accessToken || j.token || j.jwt || "";
  } catch {}
  token = String(token).replace(/^"|"$/g, "");
  if (!token) throw new Error("Garmin returned no access token.");
  return { token, exp: jwtExp(token) || Date.now() + 23 * 3600e3 };
}

// g: { apiKey, athleteId, savedAt }, and tokenKey when its token is cached somewhere else (Watts Next).
const cacheKey = (g: any) => g.tokenKey || garminTokenKey(g.athleteId);

export async function garminToken(env: Env, g: any, force = false) {
  if (!force) {
    const c = await env.USERS.get<any>(cacheKey(g), "json");
    if (c && c.token && c.forKey === g.savedAt && c.exp - Date.now() > 10 * 60e3) return c.token;
  }
  const t = await garminExchange((await openSecret(env, g.apiKey)) as string);
  await env.USERS.put(cacheKey(g), JSON.stringify({ ...t, forKey: g.savedAt }));
  return t.token;
}

export async function garminGet(env: Env, g: any, path: string) {
  const get = (token: string, accept = "application/json") =>
    ask("Garmin", GARMIN_BASE + path, { headers: { Authorization: "Bearer " + token, Accept: accept } });
  let res = await get(await garminToken(env, g));
  if (res.status === 401) res = await get(await garminToken(env, g, true));
  if (res.status === 406) res = await get(await garminToken(env, g), "*/*");
  const { text } = res;
  if (res.status === 404) {
    throw new Error(
      `Garmin has no data at ${path} (404). Some data, e.g. VO2max, training readiness and training status, isn't in the Personal API.`,
    );
  }
  if (!res.ok) throw new Error(`Garmin ${res.status}: ${text.slice(0, 300)}`);
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}
