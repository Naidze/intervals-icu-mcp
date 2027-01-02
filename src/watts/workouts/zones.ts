// Time in zones of a finished ride, run or session: how long power and heart rate spent in each zone, as
// Intervals.icu worked it out from every second of it (so short sprints count, unlike in the 30 s trace).
//
// The numbers come with the activity list every ride check already reads, and are kept in the plan beside the
// session: no extra request or KV write. backfillZones reads them once for workouts done before this existed.

import { intervals } from "../../intervals/api.js";
import { withTimeout } from "../timeout.js";
import { allSessions } from "../plan/planweeks.js";
import { zonesFor } from "./sport.js";
import type { Day, Plan } from "../../types.js";

/** p, h: seconds in each power / heart rate zone. pTop: top of each power zone in W; hTop: in bpm (last: no top). */
export interface Zones {
  p?: number[];
  pTop?: number[];
  h?: number[];
  hTop?: number[];
}

const secs = (v: any) => (Number.isFinite(v) && v > 0 ? Math.round(v) : 0);
const some = (list: number[]) => list.some((v) => v > 0);
const POWER_ZONES = zonesFor("ride").length;

export function zonesOf(a: any): Zones | null {
  const out: Zones = {};
  if (Array.isArray(a?.icu_zone_times)) {
    // Z1, Z2... in order; "SS" (sweet spot) overlaps Z3 and Z4, so it isn't a zone of its own.
    const all = a.icu_zone_times.filter((z: any) => /^Z\d+$/.test(z?.id || "")).map((z: any) => secs(z.secs));
    // Zones a rider added above Z7 count as Z7.
    const p = [
      ...all.slice(0, POWER_ZONES - 1),
      ...(all.length >= POWER_ZONES ? [all.slice(POWER_ZONES - 1).reduce((t: number, v: number) => t + v, 0)] : []),
    ];
    if (some(p)) {
      out.p = p;
      if (a.icu_ftp > 0 && Array.isArray(a.icu_power_zones) && a.icu_power_zones.length >= p.length)
        out.pTop = a.icu_power_zones.slice(0, p.length - 1).map((pct: number) => Math.floor((pct * a.icu_ftp) / 100));
    }
  }
  if (Array.isArray(a?.icu_hr_zone_times)) {
    const h = a.icu_hr_zone_times.map(secs);
    if (some(h)) {
      out.h = h;
      if (Array.isArray(a.icu_hr_zones) && a.icu_hr_zones.length >= h.length)
        out.hTop = a.icu_hr_zones.slice(0, h.length - 1).map(Math.round);
    }
  }
  return out.p || out.h ? out : null;
}

/** Keeps the zones of every done workout found in the activities. (Extra sessions get theirs in adapt.ts daySessions.) */
export function applyZones(plan: Plan, acts: any) {
  if (!Array.isArray(acts)) return;
  const byId = new Map(acts.filter((a) => a?.id).map((a) => [a.id, a]));
  for (const s of allSessions(plan)) {
    const z = s.status === "done" && s.actual?.ids?.[0] ? zonesOf(byId.get(s.actual.ids[0])) : null;
    if (z) s.actual!.zones = z;
  }
}

/** Heart rate time in the rider's own zones (tops: hrmodels.ts ownTops) instead of the ones Intervals.icu counted in.
 *  Exact when each of their limits is one of Intervals.icu's too; else from the 30 s heart rate trace (a straight line
 *  between its points), scaled to the same total. Left as it is when there's no trace to count again from. */
export function inOwnZones(z: Zones | null | undefined, tops: number[] | null | undefined, trace: any): Zones | null {
  if (!z?.h || !tops?.length) return z || null;
  const limits = tops.slice(0, -1);
  const zoneAt = (bpm: number) => {
    const i = limits.findIndex((t) => bpm <= t);
    return i < 0 ? limits.length : i;
  };
  const h = tops.map(() => 0);
  if (z.hTop && limits.every((t) => z.hTop!.includes(t)))
    z.h.forEach((s, i) => (h[i < z.hTop!.length ? zoneAt(z.hTop![i]) : limits.length] += s));
  else {
    const t: number[] = trace?.h || [],
      N = 10;
    for (let i = 0; i < t.length; i++) {
      if (!(t[i] > 0)) continue;
      const next = t[i + 1] > 0 ? t[i + 1] : t[i];
      for (let k = 0; k < N; k++) h[zoneAt(Math.round(t[i] + ((next - t[i]) * k) / N))]++;
    }
    const n = h.reduce((a, v) => a + v, 0),
      total = z.h.reduce((a, v) => a + v, 0);
    if (!n) return z;
    h.forEach((v, i) => (h[i] = Math.round((v * total) / n)));
  }
  return { ...z, h, hTop: limits };
}

const FIELDS = "id,icu_ftp,icu_zone_times,icu_power_zones,icu_hr_zone_times,icu_hr_zones";
// Which reading of older workouts a plan has had. 2: power in seven zones (before, Z7 was added to Z6).
const FILLED = 2;
const stale = (z: Zones | null | undefined) => !z || z.p?.length === 6;
/** Once per plan: the zones of workouts and sessions older than the week every ride check reads. */
export async function backfillZones(owner: any, plan: Plan, today: Day, timeoutMs = 5000) {
  if (plan.zonesFilled === FILLED) return;
  const missing = [
    ...allSessions(plan)
      .filter((s) => s.status === "done" && s.actual?.ids?.length && stale(s.actual.zones))
      .map((s) => s.date),
    ...Object.entries(plan.extras || {})
      .filter(([, l]: [string, any]) => l.some((x: any) => x.id && stale(x.zones)))
      .map(([d]) => d),
  ].sort();
  if (missing.length) {
    const acts = await withTimeout(
      intervals(owner.cred, `/athlete/0/activities?oldest=${missing[0]}&newest=${today}&fields=${FIELDS}`),
      timeoutMs,
      "zones",
    ).catch(() => null);
    if (!Array.isArray(acts)) return; // tried again on the next ride check
    applyZones(plan, acts);
    const byId = new Map(acts.map((a: any) => [a.id, a]));
    for (const list of Object.values(plan.extras || {}) as any[][])
      for (const x of list) {
        const z = stale(x.zones) && x.id ? zonesOf(byId.get(x.id)) : null;
        if (z) x.zones = z;
      }
  }
  plan.zonesFilled = FILLED;
}
