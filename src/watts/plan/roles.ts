// What a session of the plan is called by its part in the week: "Key session", "Long run".

import { isFocused } from "./plan.js";
import { isCheck } from "../workouts/starttest.js";
import { ABILITY } from "../progress/profile.js";
import { workoutById } from "../workouts/workouts.js";
import type { Plan, Session } from "../../types.js";

export function focusNote(plan: Plan, s: Session) {
  if (!isFocused(s)) return "";
  const target = ABILITY[s.focus.id ?? plan.focus?.id];
  if (!target) return "";
  if (s.status === "done") return `You completed the suggested workout for ${target.about}.`;
  const noun = target.sport === "run" ? "run" : "ride";
  return `This one trains your weak spot, ${target.about}. It took the place of ${workoutById(s.focus.from)?.name || `another key ${noun}`}.`;
}

const ROLE: Record<string, string> = {
  quality: "Key session",
  long: "Long ride",
  easy: "Easy",
  endurance: "Endurance",
  openers: "Openers",
  test: "FTP test",
};
const RUN_ROLE: Record<string, string> = {
  ...ROLE,
  long: "Long run",
  endurance: "Easy",
  openers: "Shakeout",
  test: "Threshold test",
};
// A session's role name: runs have their own names ("Long run", "Threshold test").
export const roleName = (plan: any, s: Session, w: any) =>
  (s.start
    ? "First test"
    : isCheck(s.workoutId)
      ? "Zone check"
      : isFocused(s)
        ? "Weak spot"
        : w?.sport === "run"
          ? RUN_ROLE[s.role!]
          : ROLE[s.role!]) || "";

const SPORT_ROLE = new Set(["Key session", "Easy", "Endurance"]);
/** The role with its sport, for the line over a title: "Key ride", "Easy run" ("Long run" says it already). */
export const roleSport = (plan: any, s: Session, w: any) => {
  const r = roleName(plan, s, w);
  return SPORT_ROLE.has(r) ? `${r.replace(" session", "")} ${w?.sport === "run" ? "run" : "ride"}` : r;
};
