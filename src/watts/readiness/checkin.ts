// The morning check-in: how the rider feels, one a day.

import type { Day, Env } from "../../types.js";

const checkinKey = (day: Day) => "watts:checkin:" + day;
export const getCheckin = (env: Env, day: Day) =>
  env.USERS.get<{ feel?: number; sick?: boolean; slept?: number }>(checkinKey(day), "json");
export const putCheckin = (env: Env, day: Day, c: any) =>
  env.USERS.put(checkinKey(day), JSON.stringify(c), { expirationTtl: 60 * 86400 });
