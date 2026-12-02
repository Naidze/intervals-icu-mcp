// Garmin Connect Personal API (per member, added at /garmin): token exchange and GET requests.

// Each member can add their own Personal API key at /garmin; only their own connector gets the Garmin tools.
const GARMIN_BASE = "https://personal.connectapi.garmin.com";
export const garminTokenKey = (athleteId) => "garmin_token:" + athleteId;

function jwtExp(tok) {
  try {
    const p = JSON.parse(atob(tok.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return typeof p.exp === "number" ? p.exp * 1000 : null;
  } catch {
    return null;
  }
}

export async function garminExchange(apiKey) {
  const res = await fetch(GARMIN_BASE + "/personalapitoken-service/personal-api/personal-api-key/token", {
    method: "POST",
    headers: { Authorization: "ApiKey " + apiKey, Accept: "application/json, text/plain, */*" },
  });
  const text = await res.text();
  if (res.status === 401 || res.status === 403) {
    throw new Error("Garmin rejected the API key (wrong, expired or revoked). Create a new one in Garmin Connect and add it at /garmin or in Watts Next Settings.");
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

export async function garminToken(env, g, force = false) {
  if (!force) {
    const c = await env.USERS.get(garminTokenKey(g.athleteId), "json");
    if (c && c.token && c.forKey === g.savedAt && c.exp - Date.now() > 10 * 60e3) return c.token;
  }
  const t = await garminExchange(g.apiKey);
  await env.USERS.put(garminTokenKey(g.athleteId), JSON.stringify({ ...t, forKey: g.savedAt }));
  return t.token;
}

export async function garminGet(env, g, path) {
  const get = (token, accept = "application/json") => fetch(GARMIN_BASE + path, { headers: { Authorization: "Bearer " + token, Accept: accept } });
  let res = await get(await garminToken(env, g));
  if (res.status === 401) res = await get(await garminToken(env, g, true));
  if (res.status === 406) res = await get(await garminToken(env, g), "*/*");
  const text = await res.text();
  if (res.status === 404) {
    throw new Error(`Garmin has no data at ${path} (404). Some data, e.g. VO2max, training readiness and training status, isn't in the Personal API.`);
  }
  if (!res.ok) throw new Error(`Garmin ${res.status}: ${text.slice(0, 300)}`);
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}
