// What a session of the plan is called by its part in the week: "Key session", "Long run".

import { isFocused } from "./plan.js";
import { isCheck } from "./starttest.js";
import type { Session } from "../types.js";

const ROLE: Record<string, string> = { quality: "Key session", long: "Long ride", easy: "Easy", endurance: "Endurance", openers: "Openers", test: "FTP test" };
const RUN_ROLE: Record<string, string> = { ...ROLE, long: "Long run", endurance: "Easy", openers: "Shakeout", test: "Threshold test" };
// A session's role name: runs have their own names ("Long run", "Threshold test").
export const roleName = (plan: any, s: Session, w: any) => (s.start ? "First test" : isCheck(s.workoutId) ? "Zone check" : isFocused(s) ? "Weak spot" : w?.sport === "run" ? RUN_ROLE[s.role!] : ROLE[s.role!]) || "";

const SPORT_ROLE = new Set(["Key session", "Easy", "Endurance"]);
/** The role with its sport, for the line over a title: "Key ride", "Easy run" ("Long run" says it already). */
export const roleSport = (plan: any, s: Session, w: any) => {
  const r = roleName(plan, s, w);
  return SPORT_ROLE.has(r) ? `${r.replace(" session", "")} ${w?.sport === "run" ? "run" : "ride"}` : r;
};
