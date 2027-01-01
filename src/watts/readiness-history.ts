import { updateRecord } from "./record.js";
import type { Env } from "../types.js";
import type { readinessV2 } from "./readiness-v2.js";

export type Comparison = {
  date: string;
  at: string;
  source: string;
  usedCheckin?: boolean;
  // Keep the original field name so existing morning readings remain usable.
  shadow: ReturnType<typeof readinessV2>;
};

// First post-sleep, pre-activity score. Keep the earliest result across concurrent
// refreshes. The comparison cache is also cleared on Garmin disconnect.
export function saveComparison(env: Env, row: Comparison) {
  return updateRecord<Comparison>(env, "watts:comparison:" + row.date,
    old => old ? undefined : row, { expirationTtl: 60 * 86400 });
}
