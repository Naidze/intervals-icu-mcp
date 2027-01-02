// What the plan worked out from data Garmin sent (garminsent.ts). It's marked `sent` where it's saved: the done session
// matched to an activity only Garmin had, that activity's own card, a day's run total, and today's readiness.
// Taken out of the plan when the rider disconnects Garmin and after 60 days, and never in a backup: the privacy policy
// promises all three for what Garmin sent.

import { addDays } from "../../util.js";
import type { Day, Plan } from "../../types.js";

export const KEEP_DAYS = 60;

/** The plan without it, or undefined when there's none. A session stays done, with the rider's own rating: only the
 *  figures go. before: only what's older than that day. */
export function withoutSent(plan: Plan | null, before?: Day): Plan | undefined {
  if (!plan) return undefined;
  const p: Plan = structuredClone(plan),
    old = (d: Day) => !before || d < before;
  const gone = new Set<string>();
  let n = 0;
  for (const s of (p.weeks || []).flatMap((w) => w.sessions || [])) {
    if (!s.actual?.sent || !old(s.date)) continue;
    for (const id of s.actual.ids || []) gone.add(id);
    delete s.actual;
    n++;
  }
  for (const [d, list] of Object.entries(p.extras || {})) {
    const keep = list.filter((x) => !(x.sent && old(d)));
    if (keep.length === list.length) continue;
    for (const x of list) if (x.sent && x.id) gone.add(x.id);
    n++;
    if (keep.length) p.extras![d] = keep;
    else delete p.extras![d];
  }
  for (const days of [p.lifts, p.runs] as (Record<Day, any> | undefined)[]) {
    for (const [d, x] of Object.entries(days || {})) if (x?.sent && old(d)) (delete days![d], n++);
  }
  // The rider's choices about those activities.
  for (const days of [p.picked, p.liftMain] as (Record<Day, any> | undefined)[]) {
    for (const [d, id] of Object.entries(days || {})) if (gone.has(id)) delete days![d];
  }
  for (const [d, ids] of Object.entries(p.unmatched || {})) {
    const keep = ids.filter((id) => !gone.has(id));
    if (keep.length) p.unmatched![d] = keep;
    else delete p.unmatched![d];
  }
  // Today's readiness and the coach's note about it: worked out again on the next visit, from what's left.
  if (p.readiness?.sent && old(p.readiness.date)) {
    if (p.note?.date === p.readiness.date) delete p.note;
    delete p.readiness;
    delete p.adaptedOn;
    n++;
  }
  return n ? p : undefined;
}

/** What's past its 60 days. Changes the plan it's given. */
export function dropOldSent(plan: Plan, today: Day) {
  const p = withoutSent(plan, addDays(today, -KEEP_DAYS));
  if (p) Object.assign(plan, { weeks: p.weeks, extras: p.extras, lifts: p.lifts, runs: p.runs });
}
