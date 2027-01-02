// What a single ride goes by, when it isn't what the rider's setting says.
//
// Riders with a power meter only indoors (a smart trainer): indoor rides go by power, outdoor rides by heart rate.
// The setting (watts:rideby, owner.ts) says where they mostly ride; plan.rideAt has the days they said otherwise and,
// once a ride is done, where it really was. plan.rideIn and plan.rideBy come with the plan (sync.ts setRideTargets).
//
// Riders with power on every ride can set one ride to heart rate (or back to watts) too: the same plan.rideAt, where
// "in" means by power and "out" by heart rate. It then says nothing about where the ride is.

import type { Day } from "../types.js";

export type Place = "in" | "out";

/** Where that day's ride is with power only indoors; for others what they set that ride to, or null: as their setting says. */
export const placeOn = (plan: any, date: Day): Place | null =>
  plan?.rideAt?.[date] || (!plan?.rideIn ? null : plan.rideBy === "hr" ? "out" : "in");

/** What that day's ride goes by. */
export function rideByOn(plan: any, date: Day): "power" | "hr" {
  const at = placeOn(plan, date);
  return at ? (at === "in" ? "power" : "hr") : plan?.rideBy === "hr" ? "hr" : "power";
}

/** The rider's numbers (owner.ts thresholds) for a ride there. */
export const thrAt = (thr: any, at: Place | null | undefined) =>
  thr && typeof thr === "object" && at ? { ...thr, rideBy: at === "in" ? "power" : "hr" } : thr;
/** ... and for that day's ride on the plan. */
export const thrOn = (thr: any, plan: any, date: Day) => thrAt(thr, placeOn(plan, date));
