// Changing the rider's thresholds in Intervals.icu: the FTP and threshold heart rate of the Ride settings, and the pace and
// heart rate of the Run settings. A new threshold heart rate also goes to every sport that had the ride's old one
// (Intervals.icu often keeps one for all). Heart rate zones stay as they are.

import { intervals } from "../../intervals/api.js";

const putSettings = (cred: string, id: any, body: any) =>
  intervals(cred, `/athlete/0/sport-settings/${id}`, { method: "PUT", body: JSON.stringify(body) }).catch((e) => {
    if (/Intervals\.icu 40[13]/.test(String(e?.message)) || /no longer accepts/.test(String(e?.message)))
      throw Object.assign(new Error("scope"), { scope: true });
    throw e;
  });
/** Threshold pace (m/s) and heart rate of the Run settings. Without Run settings only Watts Next keeps the pace. */
export async function applyRunThresholds(
  cred: string,
  { pace = null, lthr = null }: { pace?: number | null; lthr?: number | null },
) {
  const list = await intervals(cred, "/athlete/0/sport-settings");
  const run = (Array.isArray(list) ? list : []).find((s: any) => (s.types || []).includes("Run"));
  if (run) return putSettings(cred, run.id, { ...(pace ? { threshold_pace: pace } : {}), ...(lthr ? { lthr } : {}) });
  if (!pace) throw new Error("No Run settings in Intervals.icu");
}

// Write the values to Intervals.icu. Returns "ftp" | "lthr" | "both"; throws { scope: true } when the
// sign-in doesn't allow changing settings.
export async function applyThresholds(cred: string, { ftp = null, lthr = null }: any) {
  const list = await intervals(cred, "/athlete/0/sport-settings");
  const all = Array.isArray(list) ? list : [];
  const ride = all.find((s) => (s.types || []).includes("Ride"));
  if (!ride) throw new Error("No Ride settings in Intervals.icu");
  const put = (s: any, body: any) => putSettings(cred, s.id, body);
  if (ftp) await put(ride, { ftp });
  if (lthr) {
    const old = ride.lthr;
    const same = all.filter((s) => s.id === ride.id || (old && s.lthr === old));
    for (const s of same) await put(s, { lthr });
  }
  return ftp && lthr ? "both" : ftp ? "ftp" : "lthr";
}
